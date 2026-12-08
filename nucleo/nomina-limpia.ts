// R58 · Nómina limpia (docs/limpieza.md; maqueta 86-modulos.js, lado «después»): lo que dice, a la vista, la fila de
// «Seguridad social» y la de cada prestación; el detalle va en su panel. Puras: sin base ni reloj. Solo resumen lo que
// ya cruzó lib/pila.ts o liquidó lib/prestaciones.ts: ninguna cuenta cambia.
import { CERO, formatoPesos, restar, sumar, type Centavos } from "./dinero";

export type TonoDeResumen = "atencion" | "bien" | "transito";

/** Lo que se sabe de la planilla PILA de una sede en el mes (de SeguridadSocialDeLaSede). */
export interface EstadoDePlanilla {
  planilla: boolean;
  error: boolean;
  cruce: { cuadra: boolean } | null;
}

type Clase = "no cuadra" | "con error" | "sin cruzar" | "cuadra" | "sin planilla";
// Lo que necesita atención, primero.
const ORDEN: readonly Clase[] = ["no cuadra", "con error", "sin cruzar", "cuadra", "sin planilla"];
const claseDe = (s: EstadoDePlanilla): Clase => (!s.planilla ? "sin planilla" : s.error ? "con error" : !s.cruce ? "sin cruzar" : s.cruce.cuadra ? "cuadra" : "no cuadra");
const mayuscula = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

/** «Sin planilla · llegó el pago», «Cuadra», «1 no cuadra · 2 sin planilla». */
export function resumenDeSeguridadSocial(sedes: readonly EstadoDePlanilla[], llegoElPago: boolean): { texto: string; tono: TonoDeResumen } {
  const pago = llegoElPago ? " · llegó el pago" : "";
  if (sedes.length === 0) return { texto: `Sin sedes con nómina${pago}`, tono: "transito" };
  const clases = sedes.map(claseDe);
  const cuantas = ORDEN.map((k) => [k, clases.filter((x) => x === k).length] as const).filter(([, n]) => n > 0);
  const tono: TonoDeResumen = clases.some((k) => k === "no cuadra" || k === "con error") ? "atencion" : clases.every((k) => k === "cuadra") ? "bien" : "transito";
  const texto = cuantas.length === 1 ? mayuscula(cuantas[0]?.[0] ?? "") : cuantas.map(([k, n]) => `${n} ${k}`).join(" · ");
  return { texto: `${texto}${pago}`, tono };
}

/** La fila de una prestación: lo liquidado en todas las sedes y lo que falta (va al gasto) o sobra (se reversa). */
export function resumenDePrestacion(liquidaciones: readonly { total: Centavos; diferencia: Centavos }[]): { cifra: string; diferencia: string; tono: TonoDeResumen } {
  const cifra = formatoPesos(sumar(...liquidaciones.map((l) => l.total)));
  if (liquidaciones.length === 0) return { cifra, diferencia: "nada que liquidar", tono: "transito" };
  const d = sumar(...liquidaciones.map((l) => l.diferencia));
  if (d === CERO) return { cifra, diferencia: "sin diferencia", tono: "bien" };
  return { cifra, diferencia: d > 0n ? `falta ${formatoPesos(d)}` : `sobra ${formatoPesos(restar(CERO, d))}`, tono: "atencion" };
}

/** La fila de «Archivos cargados» de Nómina: «2 procesados», «1 con error · 2 sin procesar · 1 procesado». */
export function lineaDeArchivosCargados(estados: readonly string[]): string {
  const partes: [string, string, string][] = [["con_error", "con error", "con error"], ["pendiente", "sin procesar", "sin procesar"], ["procesada", "procesado", "procesados"]];
  const texto = partes.map(([clave, uno, varios]) => {
    const n = estados.filter((e) => e === clave).length;
    return n === 0 ? "" : `${n} ${n === 1 ? uno : varios}`;
  }).filter((t) => t !== "").join(" · ");
  return texto || "Ninguno";
}
