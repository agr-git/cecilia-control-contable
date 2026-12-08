// R35 · Los sobrantes de inventario aprobados que esperan «Por digitar en World Office» (nucleo/por-digitar.ts, D131
// [S]). Se leen de la base (documentos AI con explicacion.datos.ajuste = sobrantes, aprobados) y su estado se sabe con
// la existencia que World Office da de la bodega de la sede: solo la materia prima de las sedes con World Office POS
// tiene esa lectura (lib/existencias.ts); lo demás sigue por digitar. Leer no escribe nada: no cuenta contra el tope.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Conector } from "../conector-wo/cliente";
import { milesimasDe } from "../motores/inventarios/consumo";
import type { EntradaMotor } from "../motores/tipos";
import { estadoDelSobrante, renglonesDe, type EstadoDelSobrante } from "../nucleo/por-digitar";
import type { Existencias } from "./existencias";

const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

export interface SobrantePorDigitar {
  id: string;
  sede_id: string;
  fecha: string;
  prefijo: string;
  numero: number | null;
  renglones: ReturnType<typeof renglonesDe>;
  // D150 (A): quien aprueba inventarios lo marcó «Ya lo digité en World Office» (sobrantes_digitados); null si no.
  digitadoPor: string | null;
  digitadoEn: string | null;
}

export async function sobrantesAprobados(cliente: SupabaseClient): Promise<SobrantePorDigitar[]> {
  const { data } = await cliente.from("documentos").select("id, sede_id, fecha, prefijo, numero, datos:explicacion->datos")
    .eq("modulo", "inventarios").eq("tipo_documento", "AI").eq("estado", "aprobado").eq("explicacion->datos->>ajuste", "sobrantes").limit(500);
  const ids = (data ?? []).map((d) => texto(d.id));
  const { data: marcas } = ids.length > 0 ? await cliente.from("sobrantes_digitados").select("documento_id, digitado_por, digitado_en").in("documento_id", ids) : { data: [] };
  const marcaDe = new Map((marcas ?? []).map((m) => [texto(m.documento_id), m]));
  return (data ?? []).map((d) => {
    const marca = marcaDe.get(texto(d.id));
    return {
      id: texto(d.id), sede_id: texto(d.sede_id), fecha: texto(d.fecha), prefijo: texto(d.prefijo), numero: d.numero === null ? null : Number(d.numero),
      renglones: renglonesDe((d.datos ?? {}) as Record<string, string>),
      digitadoPor: marca ? (marca.digitado_por === null ? "" : texto(marca.digitado_por)) : null,
      digitadoEn: marca ? texto(marca.digitado_en) : null,
    };
  });
}

// D150 (A): «Ya lo digité en World Office». La base decide si quien oprime puede (aprobar inventarios de la sede) y deja
// quién y cuándo en la bitácora. No escribe nada en World Office ni cambia el documento.
export async function marcarDigitado(cliente: SupabaseClient, documento: string): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  const { error } = await cliente.rpc("inventario_marcar_digitado", { p_documento: documento });
  if (!error) return { ok: true };
  return { ok: false, mensaje: error.code === "42501" || error.code === "CC005" ? error.message : "No se pudo marcar el sobrante como digitado. Intenta otra vez en un momento." };
}

// La existencia leída por sede y producto, en milésimas.
const porSede = (existencias: Existencias): Map<string, Map<string, bigint>> => {
  const mapa = new Map<string, Map<string, bigint>>();
  for (const e of existencias) {
    const deLaSede = mapa.get(e.sede_id) ?? new Map<string, bigint>();
    deLaSede.set(e.producto, milesimasDe(e.cantidad) ?? 0n);
    mapa.set(e.sede_id, deLaSede);
  }
  return mapa;
};

export function estadosDe(sobrantes: readonly SobrantePorDigitar[], existencias: Existencias): Map<string, EstadoDelSobrante> {
  const leidas = porSede(existencias);
  return new Map(sobrantes.map((s) => [s.id, s.digitadoEn !== null ? "digitado" : estadoDelSobrante(s.renglones, leidas.get(s.sede_id) ?? new Map())]));
}

// Lo que el motor suma a la existencia de World Office: los sobrantes que siguen por digitar.
export function pendientesParaElMotor(sobrantes: readonly SobrantePorDigitar[], existencias: Existencias): NonNullable<EntradaMotor["porDigitar"]> {
  const estados = estadosDe(sobrantes, existencias);
  return sobrantes.filter((s) => estados.get(s.id) !== "digitado").flatMap((s) => s.renglones.map((r) => ({ sede_id: s.sede_id, fecha: s.fecha, producto: r.producto, cantidad_milesimas: r.cantidad_milesimas })));
}

// Para /salida: la existencia de solo los productos de los sobrantes, en las sedes con World Office POS. Si World Office
// no responde, no se sabe: queda por digitar.
export async function existenciasDeLosSobrantes(cliente: SupabaseClient, conector: Conector, sobrantes: readonly SobrantePorDigitar[], dia: string): Promise<Existencias> {
  if (sobrantes.length === 0) return [];
  const codigos = [...new Set(sobrantes.flatMap((s) => s.renglones.filter((r) => r.clase === "materia_prima").map((r) => r.producto)))];
  if (codigos.length === 0) return [];
  const [{ data: sedes }, { data: productos }] = await Promise.all([
    cliente.from("sedes").select("id, bodega_wo").eq("origen_ventas", "wo_pos").limit(200),
    cliente.from("catalogo_wo").select("codigo, id_wo").eq("tipo", "producto").in("codigo", codigos).not("id_wo", "is", null),
  ]);
  const bodegas = new Map((sedes ?? []).map((s) => [texto(s.bodega_wo), texto(s.id)]));
  if (bodegas.size === 0) return [];
  const existencias: Existencias = [];
  const leidas = await Promise.all((productos ?? []).map(async (p) => ({ codigo: texto(p.codigo), r: await conector.existencias(Number(p.id_wo)) })));
  for (const { codigo, r } of leidas) {
    if (r.tipo !== "existencias") continue;
    for (const b of r.bodegas) {
      const sede = bodegas.get(b.codigo);
      if (sede) existencias.push({ sede_id: sede, fecha: dia, producto: codigo, cantidad: b.cantidad });
    }
  }
  return existencias;
}
