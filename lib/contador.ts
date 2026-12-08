// R19 · Lo que lee el inicio del contador (DR-20; arquitectura-de-datos.md, la tabla del contador), con su sesión: la
// seguridad por fila decide qué ve. te_toca_a_ti() y esperando_a_otros() (migración 108) traen lo que le pasaron y lo
// que espera a otros; las excepciones abiertas, «Necesita atención»; el cierre del mes de trabajo, sus sedes. Ordenar y
// poner palabras es de nucleo/contador.ts y nucleo/grupos.ts. Solo corre en el servidor.
import type { SupabaseClient } from "@supabase/supabase-js";
import { agruparPorMotivo, type CasoAbierto, type GrupoDeAtencion } from "@/nucleo/grupos";
import { esperandoAlContador, teTocaAlContador, type CosaDelContador, type FilaEspera, type ItemEspera, type ItemTeToca } from "@/nucleo/contador";
import type { FilaTeToca } from "@/nucleo/inicio";
import { leerExplicacion, pesos, soporteDe, tipoEnPantalla } from "@/nucleo/palabras";
import { leerCierre } from "./cierre";
import { leerTeToca } from "./inicio";
import { cosas as cosasDeLasSedes } from "./tu-dia";

const texto = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
const TOPE_DE_CASOS = 2000; // «Necesita atención» de toda la empresa; más que esto no cabe en una pantalla

type Cierre = Awaited<ReturnType<typeof leerCierre>>;

export interface InicioDelContador {
  teToca: { items: ItemTeToca[]; error: boolean };
  atencion: { grupos: GrupoDeAtencion[]; total: number; error: boolean };
  espera: { items: ItemEspera[]; error: boolean };
  cierre: Cierre | null;
}

// Un documento en una lista: el proveedor (o el tipo y su número), la sede, el total y su enlace.
export async function cosasDe(cliente: SupabaseClient, ids: readonly string[], sedes: ReadonlyMap<string, string>): Promise<Map<string, CosaDelContador>> {
  const unicos = [...new Set(ids.filter((x) => x !== ""))];
  const salida = new Map<string, CosaDelContador>();
  for (let k = 0; k < unicos.length; k += 100) {
    const { data } = await cliente.from("documentos").select("id, sede_id, modulo, periodo, tipo_documento, tercero, total_centavos, explicacion").in("id", unicos.slice(k, k + 100));
    for (const d of data ?? []) {
      const campos = leerExplicacion(d.explicacion).campos;
      const proveedor = (campos.find((c) => c.campo === "Proveedor")?.valor ?? "").replace(/\s*\(NIT [^)]*\)$/, "");
      const titulo = texto(d.modulo) === "nomina" ? "Nómina" : proveedor || texto(d.tercero) || `${tipoEnPantalla(texto(d.tipo_documento))} ${soporteDe(campos)}`.trim();
      salida.set(`documento:${texto(d.id)}`, { titulo, sede: sedes.get(texto(d.sede_id)) ?? "", total: pesos(d.total_centavos), href: `/documentos/${texto(d.id)}` });
    }
  }
  return salida;
}

async function leerEspera(cliente: SupabaseClient): Promise<FilaEspera[]> {
  const { data, error } = await cliente.rpc("esperando_a_otros");
  if (error) throw new Error("No se pudo leer lo que espera a otros.");
  return ((data ?? []) as Record<string, unknown>[]).map((f) => ({
    tipo: texto(f.tipo), objeto: texto(f.objeto), objeto_id: texto(f.objeto_id), sede_id: f.sede_id ? texto(f.sede_id) : null, creado_en: texto(f.creado_en),
    detalle: (typeof f.detalle === "object" && f.detalle !== null ? f.detalle : {}) as Record<string, unknown>,
  }));
}

async function leerCasos(cliente: SupabaseClient, sedes: ReadonlyMap<string, string>, pasados: ReadonlySet<string>): Promise<CasoAbierto[]> {
  const { data, error } = await cliente.from("excepciones").select("id, motivo, modulo, sede_id, creada_en, documento_id").eq("estado", "abierta").order("creada_en").limit(TOPE_DE_CASOS);
  if (error) throw new Error("No se pudo leer lo que necesita atención.");
  const docs = [...new Set((data ?? []).map((x) => texto(x.documento_id)).filter((x) => x !== ""))];
  const montos = new Map<string, bigint>();
  for (let k = 0; k < docs.length; k += 100) {
    const { data: totales } = await cliente.from("documentos").select("id, total_centavos").in("id", docs.slice(k, k + 100));
    for (const t of totales ?? []) if (t.total_centavos !== null && t.total_centavos !== undefined) montos.set(texto(t.id), BigInt(texto(t.total_centavos)));
  }
  return (data ?? []).map((x) => {
    const documentoId = x.documento_id ? texto(x.documento_id) : null;
    return {
      id: texto(x.id), motivo: texto(x.motivo), modulo: texto(x.modulo), sedeId: x.sede_id ? texto(x.sede_id) : null, sede: x.sede_id ? sedes.get(texto(x.sede_id)) ?? "" : "Toda la empresa",
      creadaEn: texto(x.creada_en), montoCentavos: documentoId ? montos.get(documentoId) ?? null : null, documentoId, pasadoPorLaAuxiliar: documentoId !== null && pasados.has(documentoId),
    };
  });
}

// Las cajas que esperan a la sede: lo que el cierre dice que falta cuadrar (nucleo/cierre.ts).
function cajasQueEsperan(cierre: Cierre | null): { id: string; sede: string; dias: number }[] {
  return (cierre?.filas ?? [])
    .filter((f) => !f.cerrada && f.celdas.caja.estado !== "al_dia" && f.celdas.caja.estado !== "cerrado" && f.celdas.caja.detalle.some((l) => /^Falta: cuadrar la caja/.test(l)))
    .map((f) => ({ id: f.sede.id, sede: f.sede.nombre, dias: f.celdas.caja.diasDeAtraso }));
}

export async function leerInicioDelContador(cliente: SupabaseClient, mes: string, hoy: string): Promise<InicioDelContador> {
  const [teToca, espera, cierre, { data: todas }] = await Promise.all([
    leerTeToca(cliente).then((filas) => ({ filas, error: false }), () => ({ filas: [] as FilaTeToca[], error: true })),
    leerEspera(cliente).then((filas) => ({ filas, error: false }), () => ({ filas: [] as FilaEspera[], error: true })),
    leerCierre(cliente, mes, hoy).catch(() => null),
    cliente.from("sedes").select("id, nombre"),
  ]);
  const sedes = new Map((todas ?? []).map((s) => [texto(s.id), texto(s.nombre)]));
  const pasados = new Set(teToca.filas.filter((f) => f.tipo === "traspaso" && texto(f.detalle.tipo) === "pasar_al_contador" && f.objeto === "documento").map((f) => f.objeto_id));
  const delInicio = [...teToca.filas, ...espera.filas];
  const ids = delInicio.filter((f) => f.objeto === "documento").map((f) => f.objeto_id);
  // Un recibo del bien o un soporte que le pasaron lleva a su compra o a Compras (lib/tu-dia.ts).
  const otras = delInicio.filter((f) => f.objeto === "recibo" || f.objeto === "soporte").map((f) => ({ objeto: f.objeto, id: f.objeto_id }));
  const [deDocumentos, deLasSedes, casos] = await Promise.all([
    cosasDe(cliente, ids, sedes),
    otras.length > 0 ? cosasDeLasSedes(cliente, otras, sedes).catch(() => new Map<string, CosaDelContador>()) : Promise.resolve(new Map<string, CosaDelContador>()),
    leerCasos(cliente, sedes, pasados).then((c) => ({ c, error: false }), () => ({ c: [] as CasoAbierto[], error: true })),
  ]);
  const cosas = new Map([...deDocumentos, ...deLasSedes]);
  return {
    teToca: { items: teTocaAlContador(teToca.filas, { sedes, cosas }), error: teToca.error },
    atencion: { grupos: agruparPorMotivo(casos.c, hoy), total: casos.c.length, error: casos.error },
    espera: { items: esperandoAlContador(espera.filas, { sedes, cosas, cajas: cajasQueEsperan(cierre) }), error: espera.error },
    cierre,
  };
}
