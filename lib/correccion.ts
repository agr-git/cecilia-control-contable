// Corrección que enseña (docs/prd.md, flujo 5), vista desde el servidor: después de corregir la cuenta o el
// centro de costo de un renglón, ofrece guardar el cambio como regla, dice a cuántos documentos por revisar
// aplicaría y, si se acepta, crea la regla, procesa otra vez esos documentos y deja bitácora.
// La regla y la cuenta de pendientes las calcula nucleo/correccion.ts; aquí se lee y se escribe con la sesión
// de quien corrige. Solo aplica a compras: es el módulo cuyas cuentas salen de reglas por proveedor e ítem.
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizar } from "../motores/lectura";
import { devolverAFuente } from "../nucleo/ciclo";
import { pendientesDeLaRegla, razonDeLaExcepcion, reglaDeLaCorreccion, type DocumentoPendiente, type ReglaNueva } from "../nucleo/correccion";
import type { Modelo } from "./modelo";
import { procesarModulo } from "./procesar";

export interface Oferta {
  linea: string;
  item: string;
  regla: ReglaNueva; // para todas las sedes
  pendientes: number; // documentos por revisar que cambiaría, en todas las sedes
  pendientesEnLaSede: number; // los mismos, si la regla se guarda solo para la sede del documento
}

interface Leido {
  documento: { id: string; sede_id: string; tercero: string };
  centroDeLaSede: string;
  ofertas: (Oferta & { paraLaSede: ReglaNueva; idsDePendientes: string[]; idsEnLaSede: string[] })[];
  reglas: { id: string; condicion: Record<string, unknown>; resultado: Record<string, unknown> }[];
}

const texto = (valor: unknown): string => (typeof valor === "string" ? valor : valor === null || valor === undefined ? "" : String(valor));
const objeto = (valor: unknown): Record<string, unknown> => (typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {});

async function leer(cliente: SupabaseClient, documentoId: string): Promise<Leido | null> {
  const { data: doc } = await cliente.from("documentos").select("id, modulo, sede_id, tercero, estado").eq("id", documentoId).maybeSingle();
  if (!doc || doc.modulo !== "compras" || doc.estado !== "en_revision" || !doc.tercero) return null;
  const [{ data: lineas }, { data: sede }, { data: reglas }, { data: pendientes }] = await Promise.all([
    cliente.from("lineas").select("id, descripcion, cuenta, centro_costo, explicacion").eq("documento_id", documentoId).order("orden"),
    cliente.from("sedes").select("centro_costo_wo").eq("id", doc.sede_id).maybeSingle(),
    cliente.from("reglas").select("id, condicion, resultado").eq("modulo", "compras").eq("activa", true).order("creada_en").order("id").limit(1000),
    cliente.from("documentos").select("id, tercero, sede_id, estado, numero, fuente_id").eq("modulo", "compras").eq("estado", "en_revision").eq("tercero", doc.tercero).order("fecha").order("id").limit(1000),
  ]);
  const ids = (pendientes ?? []).map((d) => texto(d.id));
  const lineasDe = new Map<string, DocumentoPendiente["lineas"]>();
  for (let k = 0; k < ids.length; k += 100) {
    const { data } = await cliente.from("lineas").select("documento_id, descripcion, cuenta, centro_costo").in("documento_id", ids.slice(k, k + 100)).order("orden").limit(5000);
    for (const l of data ?? []) {
      const lista = lineasDe.get(texto(l.documento_id)) ?? [];
      lista.push({ descripcion: texto(l.descripcion), cuenta: texto(l.cuenta), centro_costo: l.centro_costo === null ? null : texto(l.centro_costo) });
      lineasDe.set(texto(l.documento_id), lista);
    }
  }
  const documentos: DocumentoPendiente[] = (pendientes ?? []).map((d) => ({
    id: texto(d.id), tercero: d.tercero === null ? null : texto(d.tercero), sede_id: texto(d.sede_id), estado: texto(d.estado),
    numero: d.numero === null ? null : Number(d.numero), fuente_id: d.fuente_id === null ? null : texto(d.fuente_id), lineas: lineasDe.get(texto(d.id)) ?? [],
  }));

  const activas = (reglas ?? []).map((r) => ({ id: texto(r.id), condicion: objeto(r.condicion), resultado: objeto(r.resultado) }));
  const delProveedor = activas.filter((r) => r.condicion.proveedor === doc.tercero);
  const centroDeLaSede = texto(sede?.centro_costo_wo);
  const documento = { id: texto(doc.id), sede_id: texto(doc.sede_id), tercero: texto(doc.tercero) };

  const ofertas: Leido["ofertas"] = [];
  for (const l of lineas ?? []) {
    const explicacion = objeto(l.explicacion);
    const antes = objeto(explicacion.antes);
    if (explicacion.origen !== "correccion" || typeof antes.origen !== "string") continue;
    const item = normalizar(texto(l.descripcion));
    // La retención la hereda de la regla que cubría el renglón: la del ítem, o la general del proveedor.
    const anterior = delProveedor.find((r) => typeof r.condicion.item === "string" && normalizar(r.condicion.item) === item) ?? delProveedor.find((r) => r.condicion.item === undefined || r.condicion.item === null);
    const retencion = anterior && typeof anterior.resultado.retencion === "string" ? anterior.resultado.retencion : null;
    const linea = {
      descripcion: texto(l.descripcion), cuenta: texto(l.cuenta), centro_costo: l.centro_costo === null ? null : texto(l.centro_costo),
      antes: { origen: antes.origen, cuenta: texto(antes.cuenta), centro_costo: antes.centro_costo === null || antes.centro_costo === undefined ? null : texto(antes.centro_costo) },
    };
    const regla = reglaDeLaCorreccion({ documento, linea, centroDeLaSede, retencionAnterior: retencion, soloEstaSede: false });
    const paraLaSede = reglaDeLaCorreccion({ documento, linea, centroDeLaSede, retencionAnterior: retencion, soloEstaSede: true });
    if (!regla || !paraLaSede) continue;
    // Si la regla ya está guardada (para todas las sedes o para esta), no se ofrece otra vez.
    const yaEsta = delProveedor.some((r) =>
      typeof r.condicion.item === "string" && normalizar(r.condicion.item) === item && (r.condicion.sede === undefined || r.condicion.sede === null || r.condicion.sede === documento.sede_id)
      && r.resultado.cuenta === regla.resultado.cuenta && (r.resultado.centro_costo ?? null) === (regla.resultado.centro_costo ?? null));
    if (yaEsta) continue;
    const deTodas = pendientesDeLaRegla(regla, documentos, documento.id);
    const deLaSede = pendientesDeLaRegla(paraLaSede, documentos, documento.id);
    ofertas.push({ linea: texto(l.id), item: texto(l.descripcion), regla, paraLaSede, pendientes: deTodas.length, pendientesEnLaSede: deLaSede.length, idsDePendientes: deTodas.map((d) => d.id), idsEnLaSede: deLaSede.map((d) => d.id) });
  }
  return { documento, centroDeLaSede, ofertas, reglas: activas };
}

// Qué reglas se pueden guardar a partir de las correcciones de este documento, y a cuántos pendientes aplicaría cada una.
export async function ofertasDeRegla(cliente: SupabaseClient, documentoId: string): Promise<Oferta[]> {
  const leido = await leer(cliente, documentoId);
  return (leido?.ofertas ?? []).map(({ linea, item, regla, pendientes, pendientesEnLaSede }) => ({ linea, item, regla, pendientes, pendientesEnLaSede }));
}

// `porRevisar`: de los procesados otra vez, cuántos salieron por revisar; `enAtencion`: los que quedaron en «Necesita
// atención», con su número y su razón (#78).
export type ReglaGuardada =
  | { ok: true; regla: string; pendientes: number; reprocesados: number; porRevisar: number; enAtencion: { numero: string; razon: string }[]; avisos: string[] }
  | { ok: false; mensaje: string };

// Guarda la corrección de una línea como regla, procesa otra vez los documentos por revisar que cambia y deja bitácora.
export async function guardarComoRegla(
  cliente: SupabaseClient, perfil: { id: string; empresa_id: string }, documentoId: string, lineaId: string, soloEstaSede: boolean, opciones: { modelo?: Modelo | null } = {},
): Promise<ReglaGuardada> {
  const leido = await leer(cliente, documentoId);
  const oferta = leido?.ofertas.find((o) => o.linea === lineaId);
  if (!leido || !oferta) return { ok: false, mensaje: "Esa corrección ya no se puede guardar como regla: el documento cambió, o la regla ya existe." };
  const regla = soloEstaSede ? oferta.paraLaSede : oferta.regla;
  const ids = soloEstaSede ? oferta.idsEnLaSede : oferta.idsDePendientes;
  const item = normalizar(regla.condicion.item);

  // Una regla anterior del mismo proveedor, el mismo ítem y el mismo alcance deja de regir: la nueva la reemplaza.
  const reemplazadas = leido.reglas.filter((r) =>
    r.condicion.proveedor === regla.condicion.proveedor && typeof r.condicion.item === "string" && normalizar(r.condicion.item) === item
    && (texto(r.condicion.sede) || null) === (regla.condicion.sede ?? null));
  if (reemplazadas.length > 0) {
    const { error } = await cliente.from("reglas").update({ activa: false }).in("id", reemplazadas.map((r) => r.id));
    if (error) return { ok: false, mensaje: "No se pudo reemplazar la regla anterior. Hace falta permiso de aprobar en todas las sedes." };
  }
  const creada = await cliente.from("reglas").insert({ empresa_id: perfil.empresa_id, modulo: "compras", condicion: regla.condicion, resultado: regla.resultado, origen: "correccion", creada_por: perfil.id }).select("id").maybeSingle();
  if (creada.error || !creada.data) return { ok: false, mensaje: "No se pudo crear la regla. Hace falta permiso de aprobar en todas las sedes." };

  const devueltos = await devolverAFuente(cliente, ids, `Se procesa otra vez con la regla nueva de «${regla.condicion.item}»`);
  const avisos = [...new Set(devueltos.fallidos.map((f) => f.motivo))];
  let porRevisar = 0;
  const enAtencion: { numero: string; razon: string }[] = [];
  if (devueltos.devueltos.length > 0) {
    const procesado = await procesarModulo(cliente, "compras", {}, opciones);
    if (!procesado.ok) avisos.push(procesado.mensaje);
    else avisos.push(...procesado.avisos);
    // #78: qué pasó de verdad con cada uno: salió por revisar, o quedó en «Necesita atención».
    const { data: deVuelta } = await cliente.from("documentos").select("fuente_id").in("id", devueltos.devueltos);
    const fuentes = [...new Set((deVuelta ?? []).map((d) => texto(d.fuente_id)).filter(Boolean))];
    if (fuentes.length > 0) {
      const [nuevos, abiertas] = await Promise.all([
        cliente.from("documentos").select("id", { count: "exact", head: true }).in("fuente_id", fuentes).eq("estado", "en_revision"),
        cliente.from("excepciones").select("motivo, detalle").in("fuente_id", fuentes).eq("estado", "abierta"),
      ]);
      porRevisar = nuevos.count ?? 0;
      for (const e of abiertas.data ?? []) {
        const detalle = objeto(e.detalle);
        enAtencion.push({ numero: texto(detalle.factura) || "Una compra", razon: razonDeLaExcepcion(texto(e.motivo), detalle) });
      }
    }
  }
  await cliente.from("bitacora").insert({
    empresa_id: perfil.empresa_id, quien: perfil.id, accion: "regla.crear", entidad: "reglas", entidad_id: texto(creada.data.id),
    detalle: {
      modulo: "compras", origen: "una corrección", tercero: regla.condicion.proveedor, item: regla.condicion.item, cuenta: regla.resultado.cuenta,
      ...(regla.resultado.centro_costo ? { centro_de_costo: regla.resultado.centro_costo } : {}),
      alcance: soloEstaSede ? "solo la sede del documento" : "todas las sedes", pendientes: ids.length, reprocesados: devueltos.devueltos.length,
    },
  });
  return { ok: true, regla: texto(creada.data.id), pendientes: ids.length, reprocesados: devueltos.devueltos.length, porRevisar, enAtencion, avisos };
}
