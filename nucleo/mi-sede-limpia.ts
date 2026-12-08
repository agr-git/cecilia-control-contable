// R61 · Mi sede limpia (tasks/r61-limpieza-mi-sede.md; maqueta maquetas/limpieza/_partes/89-colaboradora.js). Cómo se
// reparte lo que ya calcula nucleo/mi-sede.ts: qué queda en «Te falta hoy», qué va plegado en «Con plazo», cuál lleva
// el único botón índigo y cuándo «Subir un recibo» es el principal (M4, A); y la frase de veredicto de «Lo que
// cargaste» con el bloque que abre solo (regla 13). Puras: sin base ni reloj.
import { mesLargo } from "./calendario";
import type { Tarea } from "./mi-sede";
import type { Veredicto } from "./veredicto";

const MESES_CORTOS = ["ene.", "feb.", "mar.", "abr.", "may.", "jun.", "jul.", "ago.", "sept.", "oct.", "nov.", "dic."];
const diaCorto = (fecha: string): string => `${Number(fecha.slice(8, 10))} ${MESES_CORTOS[Number(fecha.slice(5, 7)) - 1] ?? ""}`;

export interface RepartoDeTeFalta {
  /** «Te falta hoy», a la vista: lo devuelto, lo atrasado y lo de hoy (todo lo que cuenta). */
  hoy: Tarea[];
  /** «Con plazo», plegado: lo que todavía no vence (el conteo, las novedades), por fecha. */
  conPlazo: Tarea[];
  /** La clave del único pendiente con botón índigo: el primero de «Te falta hoy». */
  primaria: string | null;
  /** Sin pendiente con botón índigo, «Subir un recibo o una factura en papel» es el principal; si no, va en contorno. */
  subirEsPrincipal: boolean;
}

export function repartoDeTeFalta(tareas: readonly Tarea[]): RepartoDeTeFalta {
  const hoy = tareas.filter((t) => t.urgencia !== "plazo");
  const conPlazo = tareas.filter((t) => t.urgencia === "plazo").sort((a, b) => (a.plazo ?? "").localeCompare(b.plazo ?? ""));
  const primaria = hoy.find((t) => t.cuenta)?.clave ?? null;
  return { hoy, conPlazo, primaria, subirEsPrincipal: primaria === null };
}

/** La cabecera de «Con plazo»: «2 · el más cercano, 25 nov.», «1 · plazo 30 nov.» o nada. */
export function resumenDeConPlazo(conPlazo: readonly Pick<Tarea, "plazo">[]): string {
  const fechas = conPlazo.map((t) => t.plazo ?? "").filter((f) => f !== "").sort();
  if (conPlazo.length === 0) return "";
  const primera = fechas[0];
  if (!primera) return String(conPlazo.length);
  return conPlazo.length === 1 ? `1 · plazo ${diaCorto(primera)}` : `${conPlazo.length} · el más cercano, ${diaCorto(primera)}`;
}

/** La frase de arriba de «Lo que cargaste»: lo que pide atención primero (los archivos con error, con su módulo). */
export function veredictoDeLoQueCargaste(d: { mes: string; conError: readonly string[]; sinProcesar: number; archivos: number; mandado: number; soportes: number }): Veredicto {
  const n = d.conError.length;
  if (n > 0) {
    const modulos = [...new Set(d.conError)];
    return {
      tono: "problema",
      frase: `${n} ${n === 1 ? "archivo" : "archivos"} con error.`,
      complemento: n === 1 ? `Sácalo otra vez y cárgalo en ${modulos[0]}.` : modulos.length === 1 ? `Sácalos otra vez y cárgalos en ${modulos[0]}.` : "Sácalos otra vez y cárgalos en su módulo.",
    };
  }
  if (d.sinProcesar > 0) return { tono: "transito", frase: `${d.sinProcesar} ${d.sinProcesar === 1 ? "archivo" : "archivos"} sin procesar.`, complemento: "No tienes que hacer nada más." };
  if (d.archivos + d.mandado + d.soportes === 0) return { tono: "transito", frase: `No cargaste nada en ${mesLargo(d.mes)}.` };
  return { tono: "bien", frase: `Ningún archivo con error en ${mesLargo(d.mes)}.` };
}

/** Qué bloque de «Lo que cargaste» abre solo: el de archivos si trae un error (regla 13); si no, «Lo que mandaste». */
export function plieguesDeLoQueCargaste(d: { conError: number; mandado: number }): { mandado: boolean; archivos: boolean; soportes: boolean } {
  return { mandado: d.conError === 0 && d.mandado > 0, archivos: d.conError > 0, soportes: false };
}
