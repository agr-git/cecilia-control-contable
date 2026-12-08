// Aprobación automática por política, vista desde el servidor: el contador propone, la dueña activa o apaga, y
// el panel cuenta cuánto se aprobó solo. Quién puede cada cosa lo decide la base (seguridad por fila y
// disparadores de supabase/migrations/80_confianza.sql); qué documento cumple, también (politica_motivo).
import type { SupabaseClient } from "@supabase/supabase-js";
import { aprobarPorPolitica, mensajeDe } from "../nucleo/ciclo";
import { fraseDePolitica, validarPropuesta } from "../nucleo/politicas";

const texto = (valor: unknown): string => (typeof valor === "string" ? valor : valor === null || valor === undefined ? "" : String(valor));

export interface PoliticaLeida {
  id: string;
  modulo: string;
  confirmaciones_minimas: number;
  tope_centavos: string;
  activa: boolean;
  propuesta_por: string; // nombre
  propuesta_en: string;
  activada_por: string; // nombre
  activada_en: string;
  frase: string;
  cumplen: number; // documentos por revisar que hoy la cumplirían
}

// Las políticas que quien mira puede ver, las activas primero y después las más recientes.
export async function listarPoliticas(cliente: SupabaseClient): Promise<PoliticaLeida[]> {
  const [{ data: filas }, { data: perfiles }] = await Promise.all([
    cliente.from("politicas_aprobacion").select("id, modulo, confirmaciones_minimas, tope_centavos, activa, propuesta_por, propuesta_en, activada_por, activada_en").order("activa", { ascending: false }).order("propuesta_en", { ascending: false }).limit(100),
    cliente.from("perfiles").select("id, nombre").limit(1000),
  ]);
  const nombre = new Map((perfiles ?? []).map((p) => [texto(p.id), texto(p.nombre)]));
  // R46: cuántos cumple cada política, todas juntas (antes, una vuelta por política: docs/velocidad.md).
  const cuantos = await Promise.all((filas ?? []).map((f) => Promise.resolve(cliente.rpc("politica_cuantos_cumplen", { p_politica: f.id })).then(({ data }) => data)));
  const lista: PoliticaLeida[] = (filas ?? []).map((f, k) => {
    const cumplen = cuantos[k];
    return {
      id: texto(f.id), modulo: texto(f.modulo), confirmaciones_minimas: Number(f.confirmaciones_minimas), tope_centavos: texto(f.tope_centavos), activa: f.activa === true,
      propuesta_por: nombre.get(texto(f.propuesta_por)) ?? "", propuesta_en: texto(f.propuesta_en), activada_por: nombre.get(texto(f.activada_por)) ?? "", activada_en: texto(f.activada_en),
      frase: fraseDePolitica({ modulo: texto(f.modulo), confirmaciones_minimas: Number(f.confirmaciones_minimas), tope_centavos: texto(f.tope_centavos) }),
      cumplen: typeof cumplen === "number" ? cumplen : 0,
    };
  });
  return lista;
}

export type Propuesta = { ok: true; id: string } | { ok: false; mensaje: string };

// La propone quien aprueba ese módulo en todas las sedes: el contador. Nace sin activar.
export async function proponerPolitica(cliente: SupabaseClient, perfil: { id: string; empresa_id: string }, entrada: { modulo: string; confirmaciones: number; topePesos: number }): Promise<Propuesta> {
  const validada = validarPropuesta(entrada);
  if (!validada.ok) return validada;
  const { data, error } = await cliente
    .from("politicas_aprobacion")
    .insert({ empresa_id: perfil.empresa_id, modulo: validada.modulo, confirmaciones_minimas: validada.confirmaciones, tope_centavos: validada.topeCentavos.toString(), propuesta_por: perfil.id, activa: false })
    .select("id").maybeSingle();
  // R7: lo que niega un disparador por rol llega con 42501 y su frase; lo que niega la política, con la frase de siempre.
  const conFrase = error && (/^CC\d{3}$/.test(error.code ?? "") || (error.code === "42501" && !/row-level security|permission denied/i.test(error.message)));
  if (error || !data) return { ok: false, mensaje: conFrase ? mensajeDe(error) : "No se pudo guardar la propuesta. La propone el contador, que aprueba ese módulo en todas las sedes." };
  return { ok: true, id: texto(data.id) };
}

export type Activacion = { ok: true; modulo: string; aprobados: number; centavos: string } | { ok: false; mensaje: string };

// La activa la dueña. La anterior del mismo módulo deja de regir, y lo que hoy está por revisar y la cumple se aprueba solo.
export async function activarPolitica(cliente: SupabaseClient, perfil: { id: string }, id: string): Promise<Activacion> {
  const { data, error } = await cliente
    .from("politicas_aprobacion").update({ activa: true, activada_por: perfil.id, activada_en: new Date().toISOString() })
    .eq("id", id).eq("activa", false).select("id, modulo");
  if (error) return { ok: false, mensaje: /^CC\d{3}$/.test(error.code ?? "") ? mensajeDe(error) : "No se pudo activar. Solo la dueña activa qué se aprueba solo." };
  const fila = data?.[0];
  if (!fila) return { ok: false, mensaje: "No se activó: solo la dueña activa qué se aprueba solo, y la propuesta no debe estar ya activa." };
  const solos = await aprobarPorPolitica(cliente, texto(fila.modulo));
  return { ok: true, modulo: texto(fila.modulo), aprobados: solos.aprobados.length, centavos: solos.centavos };
}

export async function desactivarPolitica(cliente: SupabaseClient, id: string): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  const { data, error } = await cliente.from("politicas_aprobacion").update({ activa: false }).eq("id", id).eq("activa", true).select("id");
  if (error || !data?.[0]) return { ok: false, mensaje: "No se apagó: solo la dueña lo apaga, y debe estar activo." };
  return { ok: true };
}

export interface AprobadoSolo {
  leido: boolean; // R16: false si la lectura falló; la pantalla dice «No se pudo leer» y no «Nada»
  documentos: number;
  centavos: string;
  politicas: string[]; // bajo qué política, en palabras
}

// Cuánto se aprobó solo entre lo que quien mira puede ver: en un mes contable, o desde un momento dado.
export async function aprobadoSolo(cliente: SupabaseClient, filtro: string | { desde: string }): Promise<AprobadoSolo> {
  let consulta = cliente.from("documentos").select("total_centavos, politica_id").eq("aprobacion_automatica", true).not("estado", "in", "(en_revision,descartado)").limit(5000);
  consulta = typeof filtro === "string" ? consulta.eq("periodo", filtro) : consulta.gte("aprobado_en", filtro.desde);
  const { data, error } = await consulta;
  const filas = data ?? [];
  const ids = [...new Set(filas.map((d) => texto(d.politica_id)).filter((id) => id !== ""))];
  const { data: politicas } = ids.length > 0
    ? await cliente.from("politicas_aprobacion").select("id, modulo, confirmaciones_minimas, tope_centavos").in("id", ids).order("propuesta_en")
    : { data: [] as Record<string, unknown>[] };
  return {
    leido: !error,
    documentos: filas.length,
    centavos: filas.reduce((suma, d) => suma + BigInt(texto(d.total_centavos) || "0"), 0n).toString(),
    politicas: (politicas ?? []).map((p) => fraseDePolitica({ modulo: texto(p.modulo), confirmaciones_minimas: Number(p.confirmaciones_minimas), tope_centavos: texto(p.tope_centavos) })),
  };
}
