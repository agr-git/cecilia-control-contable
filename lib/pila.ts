// R39 · La revisión de seguridad social del mes, por sede, como la ve el contador en Nómina. Lee con la sesión de quien
// mira (la seguridad por fila decide: la planilla solo la leen la dueña y el contador, migración 144) la planilla más
// reciente de cada sede, el comprobante mensual de nómina del periodo y los parámetros; el motor puro
// (motores/nomina/pila.ts) cruza al leer. Nada de esto escribe. Solo corre en el servidor.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ParametroFaltante } from "@/motores/lectura";
import { cruzarPlanilla, leerPlanilla, PLANILLA_PILA, type CruceDePila } from "@/motores/nomina/pila";
import { mesesDeLosDocumentos } from "@/motores/nomina/prestaciones";
import type { ParametroEntrada } from "@/motores/tipos";

const texto = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
const objeto = (v: unknown): Record<string, unknown> => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export interface PlanillaDeLaSede { id: string; nombre: string; cargadaEn: string }
export interface SeguridadSocialDeLaSede {
  sede: { id: string; nombre: string };
  planilla: PlanillaDeLaSede | null; // la más reciente del mes; nula si no se ha cargado
  error: string | null; // la planilla no se pudo leer: el renglón y por qué
  falta: string | null; // no hay con qué cruzar (sin la nómina del mes o sin un parámetro)
  cruce: CruceDePila | null;
}
export type SeguridadSocialDelMes = { ok: true; sedes: SeguridadSocialDeLaSede[] } | { ok: false };

export async function leerSeguridadSocial(cliente: SupabaseClient, mes: string, sedes: readonly { id: string; nombre: string }[]): Promise<SeguridadSocialDelMes> {
  if (sedes.length === 0) return { ok: true, sedes: [] };
  const ids = sedes.map((s) => s.id);
  const [{ data: planillas, error: e1 }, { data: documentos, error: e2 }, { data: filasDeParametros, error: e3 }] = await Promise.all([
    cliente.from("fuentes").select("id, sede_id, nombre, contenido, cargada_en, estado").eq("modulo", "nomina").eq("tipo", PLANILLA_PILA).eq("periodo", mes).in("sede_id", ids).order("cargada_en", { ascending: false }).limit(60),
    cliente.from("documentos").select("sede_id, estado, explicacion").eq("modulo", "nomina").eq("periodo", mes).in("sede_id", ids).neq("estado", "descartado").like("llave_origen", "nomina:%").limit(200),
    cliente.from("parametros").select("clave, valor, unidad, vigente_desde, estado, fuente").order("id").limit(5000),
  ]);
  if (e1 || e2 || e3) return { ok: false };
  const parametros = (filasDeParametros ?? []).map((p): ParametroEntrada => ({ clave: texto(p.clave), valor: texto(p.valor), unidad: texto(p.unidad), vigente_desde: texto(p.vigente_desde), estado: p.estado === "verificado" ? "verificado" : "supuesto", fuente: texto(p.fuente) }));
  const docs = (documentos ?? []).map((d) => ({ sede_id: texto(d.sede_id), estado: texto(d.estado), explicacion: objeto(d.explicacion) }));

  return {
    ok: true,
    sedes: sedes.map((s): SeguridadSocialDeLaSede => {
      const fila = (planillas ?? []).find((p) => texto(p.sede_id) === s.id && texto(p.estado) !== "retirada");
      if (!fila) return { sede: s, planilla: null, error: null, falta: null, cruce: null };
      const planilla = { id: texto(fila.id), nombre: texto(fila.nombre), cargadaEn: texto(fila.cargada_en) };
      const leida = leerPlanilla(texto(fila.contenido), mes);
      if (!leida.ok) return { sede: s, planilla, error: leida.renglon === null || leida.motivo.startsWith("La fila") ? leida.motivo : `Renglón ${String(leida.renglon)}: ${leida.motivo}`, falta: null, cruce: null };
      const delMes = mesesDeLosDocumentos(docs, s.id).find((m) => m.periodo === mes);
      if (!delMes) return { sede: s, planilla, error: null, falta: "La plataforma no tiene la nómina de este mes de la sede: procésala y después se cruza la planilla.", cruce: null };
      try {
        return { sede: s, planilla, error: null, falta: null, cruce: cruzarPlanilla(leida.filas, delMes.personas, parametros, mes) };
      } catch (error) {
        if (!(error instanceof ParametroFaltante)) throw error;
        return { sede: s, planilla, error: null, falta: `Falta un parámetro de nómina (${error.clave}): agrégalo en Parámetros y vuelve aquí.`, cruce: null };
      }
    }),
  };
}
