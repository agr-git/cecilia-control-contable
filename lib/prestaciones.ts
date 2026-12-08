// R38 · Las prestaciones del mes, por sede, como las ve el contador en Nómina. Lee con la sesión de quien mira (la
// seguridad por fila decide qué ve) los comprobantes mensuales de nómina del periodo y los parámetros, y el motor puro
// (motores/nomina/prestaciones.ts) liquida al leer. La historia sembrada no se reescribe: su prima, sus intereses y sus
// cesantías salen de aquí. El documento que se guarda lo propone el motor al procesar la nómina del mes que toca.
// Solo corre en el servidor.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ParametroFaltante } from "@/motores/lectura";
import { alertasDe, liquidarPrestacion, mesesDeLaPrestacion, mesesDeLosDocumentos, prestacionesQueTocan, propuestaDePrestacion, type Liquidacion, type Prestacion } from "@/motores/nomina/prestaciones";
import type { DocumentoPropuesto, ParametroEntrada } from "@/motores/tipos";

const texto = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
const objeto = (v: unknown): Record<string, unknown> => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export interface PrestacionDeLaSede {
  liquidacion: Liquidacion;
  propuesta: DocumentoPropuesto | null; // el documento que propone (o propondría) el motor
  guardado: { id: string; estado: string; validadoEn: string | null } | null; // el que ya está en la plataforma, con su llave
  alertas: string[];
}
export interface PrestacionesDeLaSede { sede: { id: string; nombre: string }; prestaciones: PrestacionDeLaSede[]; falta: string | null }
export type PrestacionesDelMes = { ok: true; tocan: Prestacion[]; sedes: PrestacionesDeLaSede[] } | { ok: false };

export async function leerPrestaciones(cliente: SupabaseClient, mes: string, sedes: readonly { id: string; nombre: string }[]): Promise<PrestacionesDelMes> {
  const { data: filasDeParametros, error: e1 } = await cliente.from("parametros").select("clave, valor, unidad, vigente_desde, estado, fuente").order("id").limit(5000);
  if (e1) return { ok: false };
  const parametros = (filasDeParametros ?? []).map((p): ParametroEntrada => ({ clave: texto(p.clave), valor: texto(p.valor), unidad: texto(p.unidad), vigente_desde: texto(p.vigente_desde), estado: p.estado === "verificado" ? "verificado" : "supuesto", fuente: texto(p.fuente) }));
  const tocan = prestacionesQueTocan(mes, parametros);
  if (tocan.length === 0 || sedes.length === 0) return { ok: true, tocan, sedes: [] };

  const periodos = [...new Set([mes, ...tocan.flatMap((p) => mesesDeLaPrestacion(p, mes))])];
  const ids = sedes.map((s) => s.id);
  const [{ data: documentos, error: e2 }, { data: filasDeSedes, error: e3 }] = await Promise.all([
    cliente.from("documentos").select("id, sede_id, periodo, estado, llave_origen, validado_en, explicacion").eq("modulo", "nomina").in("periodo", periodos).in("sede_id", ids).neq("estado", "descartado").limit(2000),
    cliente.from("sedes").select("id, nombre, centro_costo_wo, bodega_wo, codigo_municipio").in("id", ids),
  ]);
  if (e2 || e3) return { ok: false };
  const docs = (documentos ?? []).map((d) => ({ id: texto(d.id), sede_id: texto(d.sede_id), estado: texto(d.estado), llave: texto(d.llave_origen), validadoEn: d.validado_en === null || d.validado_en === undefined ? null : texto(d.validado_en), explicacion: objeto(d.explicacion) }));

  return {
    ok: true, tocan,
    sedes: sedes.map((s) => {
      const fila = (filasDeSedes ?? []).find((x) => texto(x.id) === s.id);
      const sede = { id: s.id, nombre: s.nombre, centro_costo_wo: texto(fila?.centro_costo_wo), bodega_wo: texto(fila?.bodega_wo), codigo_municipio: texto(fila?.codigo_municipio) };
      const meses = mesesDeLosDocumentos(docs, s.id);
      if (meses.length === 0) return { sede: s, prestaciones: [], falta: "La plataforma no tiene la nómina mensual de ese periodo para esta sede." };
      try {
        const prestaciones = tocan.map((prestacion): PrestacionDeLaSede => {
          const liquidacion = liquidarPrestacion(prestacion, mes, meses, parametros);
          const propuesta = propuestaDePrestacion(liquidacion, sede, parametros);
          const llave = `prestaciones:${prestacion}:${sede.centro_costo_wo}:${mes}`;
          const guardado = docs.find((d) => d.llave === llave);
          return { liquidacion, propuesta, guardado: guardado ? { id: guardado.id, estado: guardado.estado, validadoEn: guardado.validadoEn } : null, alertas: alertasDe(liquidacion) };
        });
        return { sede: s, prestaciones, falta: null };
      } catch (error) {
        if (!(error instanceof ParametroFaltante)) throw error;
        return { sede: s, prestaciones: [], falta: `Falta el parámetro ${error.clave} (${error.razon}): agréguelo en Parámetros.` };
      }
    }),
  };
}
