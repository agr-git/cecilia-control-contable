// R60 · «Por enviar a World Office» limpio (tasks/r60-limpieza-por-enviar-bitacora-y-migracion.md; maqueta
// 91-pestanas.js, salidaDespues): el cupo a la vista con su barra, lo que sube como aviso ámbar (regla 13 de
// docs/diseno/limpieza/03-reglas.md), la fila «Lo que falta por salir este mes», las cinco fichas con su número y cuál
// viene elegida. Puras, sobre lo que la pantalla ya lee (el tope del mes, la proyección y los estados de la cola).
// Casos dorados en nucleo/por-enviar.test.ts.
import { fraseDelCupo } from "../conector-wo/frases";
import type { Proyeccion } from "./cupo";

export type ClaveDeSalida = "enviar" | "sin-confirmar" | "devueltos" | "en-wo" | "reversados";

/** Las cinco fichas, en el orden de la maqueta, con los estados de documento que caen en cada una. */
export const VISTAS_DE_SALIDA: readonly { clave: ClaveDeSalida; nombre: string; estados: readonly string[]; vacio: string }[] = [
  { clave: "enviar", nombre: "Por enviar", estados: ["aprobado", "en_cola"], vacio: "No hay nada por enviar." },
  { clave: "sin-confirmar", nombre: "Sin confirmar", estados: ["incierto"], vacio: "Nada sin confirmar." },
  { clave: "devueltos", nombre: "Devueltos", estados: ["rechazado"], vacio: "Nada devuelto por World Office." },
  { clave: "en-wo", nombre: "En World Office", estados: ["confirmado"], vacio: "Nada en World Office todavía." },
  { clave: "reversados", nombre: "Reversados", estados: ["reversado"], vacio: "Nada reversado." },
];

export type ConteosDeSalida = Record<ClaveDeSalida, number>;

/** El cupo a la vista: la frase de siempre y la barra, que mide lo que queda. */
export function cupoALaVista(usados: number, limite: number): { frase: string; quedan: number; porcentaje: number } {
  const quedan = Math.max(0, limite - usados);
  const porcentaje = limite <= 0 ? 0 : Math.min(100, Math.round((quedan * 100) / limite));
  return { frase: fraseDelCupo(usados, limite).frase, quedan, porcentaje };
}

/** Lo que sube arriba como aviso ámbar (regla 13): el cupo acabado o casi, y lo de este mes que no cabe. */
export function avisosDelCupo(usados: number, limite: number, proyeccion: Proyeccion | null): string[] {
  const avisos: string[] = [];
  const delCupo = fraseDelCupo(usados, limite).aviso;
  if (delCupo) avisos.push(delCupo);
  if (proyeccion && !proyeccion.alcanza) avisos.push(`${proyeccion.frase} Lo que no quepa queda aprobado y espera al mes siguiente, o se digita a mano en World Office.`);
  return avisos;
}

/** La fila «Lo que falta por salir este mes»: cuánto gasta del cupo lo que falta. */
export function resumenDeLoQueFalta(proyeccion: Proyeccion): { cifra: number; texto: string; alcanza: boolean } {
  const n = proyeccion.gasta;
  return { cifra: n, texto: n === 0 ? "nada gasta del cupo" : n === 1 ? "gasta del cupo" : "gastan del cupo", alcanza: proyeccion.alcanza };
}

/** Las cinco fichas con su número y su dirección (?vista=). */
export function fichasDeSalida(conteos: ConteosDeSalida, ruta: string): { clave: ClaveDeSalida; nombre: string; n: number; href: string }[] {
  return VISTAS_DE_SALIDA.map((v) => ({ clave: v.clave, nombre: v.nombre, n: conteos[v.clave], href: `${ruta}?vista=${v.clave}` }));
}

const PIDEN_ATENCION: readonly ClaveDeSalida[] = ["enviar", "sin-confirmar", "devueltos"];

/** La ficha elegida: la que pide la dirección; si no, la primera que pide atención; si ninguna, «Por enviar». */
export function vistaDeSalida(pedida: string | undefined, conteos: ConteosDeSalida): ClaveDeSalida {
  const valida = VISTAS_DE_SALIDA.find((v) => v.clave === pedida);
  if (valida) return valida.clave;
  return PIDEN_ATENCION.find((c) => conteos[c] > 0) ?? "enviar";
}
