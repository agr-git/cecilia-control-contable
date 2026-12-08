// Aprobación automática por política (docs/prd.md, flujo 2), en palabras. Funciones puras.
// En pantalla no se dice «política de aprobación automática»: se dice «Se aprueba solo cuando…».
import { centavos, formatoPesos } from "./dinero";
import { esModulo, NOMBRE_MODULO, type ClaveModulo } from "./permisos";
import { plural, type Veredicto } from "./veredicto";

// Los módulos que admiten aprobación automática. La nómina no: pide dos pasos y dos personas. Planeación y
// migración no producen documentos contables.
export const MODULOS_CON_POLITICA: readonly ClaveModulo[] = ["compras", "egresos", "conciliacion", "inventarios", "impuestos"];

export interface Politica {
  modulo: string;
  confirmaciones_minimas: number;
  tope_centavos: string | number | bigint;
}

const veces = (n: number): string => (n === 1 ? "1 vez" : `${n} veces`);

// «se aprueba solo cuando sale de una regla confirmada a mano al menos 3 veces, el proveedor es conocido y el total no pasa de $ 2.000.000»
export function condicionDePolitica(p: Politica): string {
  const tope = formatoPesos(centavos(BigInt(p.tope_centavos)));
  return `se aprueba solo cuando sale de una regla confirmada a mano al menos ${veces(p.confirmaciones_minimas)}, el proveedor es conocido y el total no pasa de ${tope}`;
}

export function fraseDePolitica(p: Politica): string {
  return `${esModulo(p.modulo) ? NOMBRE_MODULO[p.modulo] : p.modulo}: ${condicionDePolitica(p)}`;
}

// Lo que nunca se aprueba solo, aunque cumpla lo demás. Va escrito junto a cada política.
export const NUNCA_SE_APRUEBA_SOLO = [
  "lo que trae una cuenta sugerida por el historial o por el modelo",
  "lo que trae algo distinto o una corrección hecha a mano",
  "una nota crédito",
  "lo que volvió de World Office",
  "la nómina",
] as const;

export type PropuestaValidada = { ok: true; modulo: ClaveModulo; confirmaciones: number; topeCentavos: bigint } | { ok: false; mensaje: string };

// Lo que escribe el contador en el formulario, validado. El tope va en pesos enteros.
export function validarPropuesta(entrada: { modulo: string; confirmaciones: number; topePesos: number }): PropuestaValidada {
  if (!esModulo(entrada.modulo) || !MODULOS_CON_POLITICA.includes(entrada.modulo)) {
    return { ok: false, mensaje: entrada.modulo === "nomina" ? "La nómina no se aprueba sola: pide dos pasos y dos personas." : "Ese módulo no se aprueba solo." };
  }
  if (!Number.isInteger(entrada.confirmaciones) || entrada.confirmaciones < 1 || entrada.confirmaciones > 100) {
    return { ok: false, mensaje: "Escribe cuántas veces debe haberse aprobado a mano la regla: un número entero entre 1 y 100." };
  }
  if (!Number.isSafeInteger(entrada.topePesos) || entrada.topePesos < 1 || entrada.topePesos > 1_000_000_000_000) {
    return { ok: false, mensaje: "Escribe el tope en pesos enteros, sin puntos ni comas: por ejemplo 2000000." };
  }
  return { ok: true, modulo: entrada.modulo, confirmaciones: entrada.confirmaciones, topeCentavos: BigInt(entrada.topePesos) * 100n };
}

// ---------- R55 · «Se aprueba solo» en la limpieza visual (maquetas/limpieza/_partes/70-ajustes.js) ----------

/** La frase de veredicto de la pantalla (regla 1): nada rige, o cuántas condiciones están activas. */
export function veredictoDeAprobacion(activas: number): Veredicto {
  if (activas <= 0) return { tono: "transito", frase: "Hoy nada se aprueba solo.", complemento: "Todo espera revisión." };
  return { tono: "bien", frase: `${plural(activas, "condición activa", "condiciones activas")}.` };
}

/** «Se aprobó solo en octubre»: «Nada», o cuántos documentos y por cuánto. */
export function seAproboSoloEnPalabras(delMes: { documentos: number; centavos: bigint | number | string }): string {
  if (delMes.documentos <= 0) return "Nada";
  return `${plural(delMes.documentos, "documento", "documentos")} · ${formatoPesos(centavos(BigInt(delMes.centavos)))}`;
}

export const HOJAS_DE_APROBACION = ["nunca", "proponer", "ya-no"] as const;
export type HojaDeAprobacion = (typeof HOJAS_DE_APROBACION)[number];

/** La hoja que pide la dirección (?panel=nunca, proponer o ya-no). */
export function hojaDeAprobacion(busqueda: { panel?: string }): HojaDeAprobacion | null {
  const pedida = busqueda.panel ?? "";
  return (HOJAS_DE_APROBACION as readonly string[]).includes(pedida) ? (pedida as HojaDeAprobacion) : null;
}
