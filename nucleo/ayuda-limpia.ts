// R62 · Las cuentas y las frases de Ayuda, «Tu manual» y Novedades limpias (docs/limpieza.md: salen de nucleo/, con
// lo que la pantalla ya lee; ninguna lectura nueva). Pruebas: nucleo/ayuda-limpia.test.ts (A241).
import { ESTADOS_EN_PALABRAS, type Manual, type PaginaDeAyuda, type Paso } from "./ayuda";
import { CAMINO_DE_UN_DOCUMENTO, QUIEN_HACE_QUE } from "./quien-hace-que";
import { TIPOS_DE_NOVEDAD } from "./mi-sede";
import type { Rol } from "./permisos";

export interface FilaDeTuTrabajo {
  clave: "primera-vez" | "cada-dia" | "cada-semana" | "en-el-cierre";
  titulo: string;
  descripcion: string;
  cuenta: number;
  pasos: Paso[];
}

/** «Tu trabajo»: cuatro filas con su número de pasos; cada una abre su panel. */
export function filasDeTuTrabajo(pagina: PaginaDeAyuda): FilaDeTuTrabajo[] {
  const filas: Omit<FilaDeTuTrabajo, "cuenta">[] = [
    { clave: "primera-vez", titulo: "La primera vez", descripcion: "Un recorrido corto, en orden, para conocer tus pantallas.", pasos: pagina.primerosPasos },
    { clave: "cada-dia", titulo: "Cada día", descripcion: "Lo que no debería esperar a mañana.", pasos: pagina.cadaDia },
    { clave: "cada-semana", titulo: "Cada semana", descripcion: "Lo que se revisa una vez por semana.", pasos: pagina.cadaSemana },
    { clave: "en-el-cierre", titulo: "En cada cierre de mes", descripcion: "Lo que deja el mes cerrado.", pasos: pagina.enElCierre },
  ];
  return filas.map((f) => ({ ...f, cuenta: f.pasos.length }));
}

export interface FilaDeComoFunciona {
  clave: "quien-hace-que" | "camino" | "le-llega" | "palabras" | "a-quien-acudir" | "ten-presente";
  titulo: string;
  cuenta?: number;
}

/** «Cómo funciona»: seis filas; «Lo que le llega a cada uno» va sin número (son cuatro roles, no una lista). */
export function filasDeComoFunciona(pagina: PaginaDeAyuda): FilaDeComoFunciona[] {
  return [
    { clave: "quien-hace-que", titulo: "Quién hace qué", cuenta: QUIEN_HACE_QUE.length },
    { clave: "camino", titulo: "El camino de un documento", cuenta: CAMINO_DE_UN_DOCUMENTO.length },
    { clave: "le-llega", titulo: "Lo que le llega a cada uno" },
    { clave: "palabras", titulo: "Qué significa cada palabra", cuenta: ESTADOS_EN_PALABRAS.length },
    { clave: "a-quien-acudir", titulo: "A quién acudir", cuenta: pagina.aQuienAcudir.length },
    { clave: "ten-presente", titulo: "Ten presente", cuenta: pagina.ojo.length },
  ];
}

/** «Quién hace qué» de quien mira (N1, A): las 16 acciones, en el orden de la tabla, con su «Sí» o «No». */
export function loQuePuedeElRol(rol: Rol): { clave: string; que: string; nota?: string; puede: boolean }[] {
  return QUIEN_HACE_QUE.map((a) => ({ clave: a.clave, que: a.que, nota: a.nota, puede: a.quien[rol] }));
}

const contar = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;

export interface ParteDelManual {
  id: "que-haces" | "primer-dia" | "cada-semana" | "cada-mes" | "si-algo-no-cuadra" | "ten-presente";
  titulo: string;
  resumen: string;
}

/** Los bloques plegados de «Tu manual»: las cinco partes, numeradas, y «Ten presente», cada uno con su cuenta. */
export function partesDelManual(m: Manual): ParteDelManual[] {
  return [
    { id: "que-haces", titulo: "1. Qué haces", resumen: contar(m.queHace.puntos.length, "punto", "puntos") },
    { id: "primer-dia", titulo: "2. Tu primer día", resumen: contar(m.primerDia.length, "paso", "pasos") },
    { id: "cada-semana", titulo: "3. Cada semana", resumen: contar(m.cadaSemana.length, "tarea", "tareas") },
    { id: "cada-mes", titulo: "4. Cada mes", resumen: contar(m.cadaMes.length, "tarea", "tareas") },
    { id: "si-algo-no-cuadra", titulo: "5. Si algo no cuadra", resumen: contar(m.siAlgoNoCuadra.length, "caso", "casos") },
    { id: "ten-presente", titulo: "Ten presente", resumen: String(m.tenPresente.length) },
  ];
}

/** La etiqueta de «cuánto» en Novedades: horas o días según lo que pasó; sin saberlo, las dos. */
export function etiquetaDeCuanto(tipo: string | null): string {
  const t = TIPOS_DE_NOVEDAD.find((x) => x.clave === tipo);
  if (!t) return "¿Cuántas horas o días?";
  return t.unidad === "horas" ? "¿Cuántas horas?" : "¿Cuántos días?";
}

/** Las novedades con una pregunta del contador sin responder: suben como «El contador te preguntó» (regla 13). */
export function preguntasDelContador<T extends { estado: string }>(novedades: readonly T[]): T[] {
  return novedades.filter((n) => n.estado === "con_pregunta");
}

const MESES_CORTOS = ["ene.", "feb.", "mar.", "abr.", "may.", "jun.", "jul.", "ago.", "sept.", "oct.", "nov.", "dic."];

/** «Plazo 25 nov.», junto al título de Novedades. */
export function plazoCorto(fecha: string): string {
  return `Plazo ${Number(fecha.slice(8, 10))} ${MESES_CORTOS[Number(fecha.slice(5, 7)) - 1] ?? ""}`;
}
