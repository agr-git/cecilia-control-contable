// R16 · Lo que lee el inicio de la dueña y el detalle de una sede, con la sesión de quien mira (arquitectura-de-datos.md,
// tabla de la dueña): te_toca_a_ti(), el equipo (quién atiende cada sede), «Lo que debes saber» (el cupo con la fecha
// del demo, lo aprobado solo, por revisar, necesita atención y el mes reabierto mientras siga abierto).
// Ordenar y poner palabras es de nucleo/inicio.ts.
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FilaTeToca, PersonaDelEquipo, RolDelEquipo } from "../nucleo/inicio";
import type { FilaDeCifra } from "../nucleo/panel";
import { juntarReaperturas } from "../nucleo/contador";
import { aprobadoSolo, type AprobadoSolo } from "./politicas";
import { ahora } from "../nucleo/tiempo";

const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
const ROLES = new Set<RolDelEquipo>(["dueno", "contador", "auxiliar", "colaborador"]);

export async function leerTeToca(cliente: SupabaseClient): Promise<FilaTeToca[]> {
  // R21: con la hora del reloj del demo; sin ella la base usa now() y la invitación que vence mañana sale vencida.
  const { data, error } = await cliente.rpc("te_toca_a_ti", { p_ahora: ahora() });
  if (error) throw new Error("No se pudo leer lo que te toca.");
  return ((data ?? []) as Record<string, unknown>[]).map((f) => ({
    tipo: texto(f.tipo),
    objeto: texto(f.objeto),
    objeto_id: texto(f.objeto_id),
    sede_id: f.sede_id === null || f.sede_id === undefined ? null : texto(f.sede_id),
    periodo: f.periodo === null || f.periodo === undefined ? null : texto(f.periodo),
    creado_en: texto(f.creado_en),
    detalle: (typeof f.detalle === "object" && f.detalle !== null ? f.detalle : {}) as Record<string, unknown>,
  }));
}

// R46: una sola vez por petición (el marco y el inicio la piden las dos). `cache` de React vive lo que dura la petición
// y su llave es el cliente de la sesión: nunca se comparte entre personas ni entre peticiones.
export const leerTeTocaDeLaPeticion = cache(leerTeToca);

// Las personas activas de la empresa con su rol y, si quien mira puede leerlas (la dueña), sus sedes y si ya
// entraron. El contador lee los perfiles pero no los permisos de los demás: `conoceLasSedes` es falso.
export async function equipoDeLaEmpresa(cliente: SupabaseClient, rol: RolDelEquipo): Promise<{ equipo: PersonaDelEquipo[]; conoceLasSedes: boolean }> {
  const esDuena = rol === "dueno";
  const [{ data: perfiles }, { data: permisos }, { data: enlaces }] = await Promise.all([
    cliente.from("perfiles").select("id, nombre, rol, activo").eq("activo", true),
    esDuena ? cliente.from("permisos").select("perfil_id, sede_id").not("sede_id", "is", null).limit(5000) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    // Una invitación sin usar (vigente o vencida): esa persona todavía no ha entrado.
    esDuena
      ? cliente.from("enlaces_de_acceso").select("perfil_id").eq("tipo", "invitacion").is("usado_en", null).is("eliminado_en", null).is("reemplazado_por", null)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);
  const sinEntrar = new Set((enlaces ?? []).map((e) => texto(e.perfil_id)));
  const sedes = new Map<string, Set<string>>();
  for (const p of permisos ?? []) {
    const id = texto(p.perfil_id);
    const lista = sedes.get(id) ?? new Set<string>();
    lista.add(texto(p.sede_id));
    sedes.set(id, lista);
  }
  const equipo = (perfiles ?? [])
    .filter((p) => ROLES.has(texto(p.rol) as RolDelEquipo))
    .map((p) => ({ id: texto(p.id), nombre: texto(p.nombre), rol: texto(p.rol) as RolDelEquipo, sedes: [...(sedes.get(texto(p.id)) ?? [])], entro: !sinEntrar.has(texto(p.id)) }));
  return { equipo, conoceLasSedes: esDuena };
}

export interface LoQueDebesSaber {
  cupo: { usados: number; limite: number } | null;
  solo: AprobadoSolo;
  porRevisar: number | null;
  necesitanAtencion: number | null;
  reabiertos: { id: string; texto: string; creado_en: string; reabierto: boolean }[];
}

// «Lo que debes saber» es de hoy (DR-16): no cambia con el mes que se mira. El cupo es el del mes de `hoy`
// (FECHA_DEMO en el demo); lo aprobado solo, el del mes de trabajo; por revisar y lo que necesita atención, todo lo
// abierto, de cualquier mes.
export async function loQueDebesSaber(cliente: SupabaseClient, hoy: string, mesDeTrabajo: string): Promise<LoQueDebesSaber> {
  const [{ data: tope }, solo, { count: porRevisar }, { count: necesitanAtencion }, { data: avisos }] = await Promise.all([
    cliente.rpc("tope_del_mes", { p_hoy: hoy }),
    aprobadoSolo(cliente, mesDeTrabajo),
    cliente.from("documentos").select("id", { count: "exact", head: true }).eq("estado", "en_revision"),
    cliente.from("excepciones").select("id", { count: "exact", head: true }).eq("estado", "abierta"),
    // B9: los avisos para la dueña (un mes reabierto). La base solo le deja leer los de su rol.
    cliente.from("avisos").select("id, texto, entidad, entidad_id, creado_en").order("creado_en", { ascending: false }).limit(20),
  ]);
  // El aviso de un mes reabierto se ve mientras el mes siga abierto.
  const deReabrir = (avisos ?? []).filter((a) => texto(a.entidad) === "periodos" && texto(a.entidad_id) !== "");
  const { data: periodos } = deReabrir.length > 0
    ? await cliente.from("periodos").select("id, estado").in("id", deReabrir.map((a) => texto(a.entidad_id)))
    : { data: [] as Record<string, unknown>[] };
  const abiertos = new Set((periodos ?? []).filter((p) => texto(p.estado) === "abierto").map((p) => texto(p.id)));
  const t = tope as { usados?: unknown; limite?: unknown } | null;
  return {
    cupo: t ? { usados: Number(t.usados ?? 0), limite: Number(t.limite ?? 100) } : null,
    solo,
    porRevisar: porRevisar ?? null,
    necesitanAtencion: necesitanAtencion ?? null,
    // R19: reabrir una sede deja un aviso por parte; la dueña lee uno por sede, mes y motivo.
    reabiertos: juntarReaperturas((avisos ?? [])
      .filter((a) => texto(a.entidad) !== "periodos" || abiertos.has(texto(a.entidad_id)))
      .map((a) => ({ id: texto(a.id), texto: texto(a.texto), creado_en: texto(a.creado_en), reabierto: texto(a.entidad) === "periodos" }))),
  };
}

// R28 · Las cifras del mes de cada sede (ventas, compras, nómina, ICA y lo enviado a World Office): una sola lectura,
// cifras_por_sede (migración 133), con la sesión de quien mira. Sumar y cortar por la fecha en que una sede deja de
// operar es de nucleo/panel.ts (cifrasPorSede).
export async function leerCifrasDelMes(cliente: SupabaseClient, mes: string): Promise<FilaDeCifra[]> {
  const { data, error } = await cliente.rpc("cifras_por_sede", { p_mes: mes });
  if (error) throw new Error("No se pudieron leer las cifras del mes.");
  return ((data ?? []) as Record<string, unknown>[]).map((f) => ({
    sede_id: texto(f.sede_id),
    rubro: texto(f.rubro),
    fecha: texto(f.fecha).slice(0, 10),
    centavos: texto(f.centavos) || "0",
    documentos: Number(f.documentos ?? 0),
  }));
}
