// Lo que comparten los motores que leen CSV: el lector del archivo, el de parámetros con vigencia y los de montos.
// Funciones puras. El dinero entra como texto de pesos enteros y sale en centavos enteros; nunca punto flotante.
import { dePesos, type Centavos, type ReglaRedondeo } from "../nucleo/dinero";
import type { ParametroEntrada } from "./tipos";

// Un parámetro que no existe o no rige en la fecha. El motor lo atrapa y lo convierte en excepción.
export class ParametroFaltante extends Error {
  constructor(readonly clave: string, readonly razon: string) {
    super(`${clave}: ${razon}`);
  }
}

export type Lector = (clave: string) => string;

// Rige la fila de mayor `vigente_desde` que no pase de la fecha.
export function lectorDeParametros(parametros: readonly ParametroEntrada[], fecha: string): Lector {
  return (clave) => {
    let vigente: ParametroEntrada | undefined;
    for (const parametro of parametros) {
      const desde = parametro.vigente_desde.slice(0, 10);
      if (parametro.clave !== clave || desde > fecha) continue;
      if (!vigente || desde > vigente.vigente_desde.slice(0, 10)) vigente = parametro;
    }
    if (!vigente) throw new ParametroFaltante(clave, `no hay un valor vigente al ${fecha}`);
    return vigente.valor;
  };
}

// La fila que rige en la fecha, con su norma, para citarla junto al cálculo. Misma regla que el lector.
export function parametroVigente(parametros: readonly ParametroEntrada[], fecha: string, clave: string): ParametroEntrada | undefined {
  let vigente: ParametroEntrada | undefined;
  for (const parametro of parametros) {
    const desde = parametro.vigente_desde.slice(0, 10);
    if (parametro.clave !== clave || desde > fecha) continue;
    if (!vigente || desde > vigente.vigente_desde.slice(0, 10)) vigente = parametro;
  }
  return vigente;
}

export function leerEntero(leer: Lector, clave: string): bigint {
  const valor = leer(clave);
  if (!/^\d+$/.test(valor)) throw new ParametroFaltante(clave, `«${valor}» no es un número entero`);
  return BigInt(valor);
}

export function leerTarifa(leer: Lector, clave: string): string {
  const valor = leer(clave);
  if (!/^\d+(?:\.\d+)?$/.test(valor)) throw new ParametroFaltante(clave, `«${valor}» no es una tarifa decimal, como 0.025`);
  return valor;
}

export function leerRedondeo(leer: Lector): ReglaRedondeo {
  const modo = leer("redondeo.modo");
  if (modo !== "mitad_arriba" && modo !== "hacia_abajo" && modo !== "hacia_arriba") {
    throw new ParametroFaltante("redondeo.modo", `«${modo}» no es un modo de redondeo conocido`);
  }
  const multiplo = leerEntero(leer, "redondeo.multiplo");
  if (multiplo <= 0n) throw new ParametroFaltante("redondeo.multiplo", "el múltiplo debe ser mayor que cero");
  return { modo, multiplo };
}

export type Csv = { legible: true; filas: Record<string, string>[] } | { legible: false; motivo: string };

// Una línea de CSV, con comillas dobles opcionales.
function celdas(linea: string): string[] {
  const salida: string[] = [];
  let actual = "";
  let entreComillas = false;
  for (let k = 0; k < linea.length; k += 1) {
    const c = linea[k];
    if (entreComillas) {
      if (c === '"' && linea[k + 1] === '"') {
        actual += '"';
        k += 1;
      } else if (c === '"') entreComillas = false;
      else actual += c;
    } else if (c === '"') entreComillas = true;
    else if (c === ",") {
      salida.push(actual.trim());
      actual = "";
    } else actual += c;
  }
  salida.push(actual.trim());
  return salida;
}

// Lee un CSV con encabezado y exige sus columnas. Las líneas vacías se saltan.
export function leerCsv(contenido: string, columnas: readonly string[]): Csv {
  const lineas = contenido.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  const encabezado = celdas(lineas[0] ?? "").map((c) => c.toLowerCase());
  const faltan = columnas.filter((c) => !encabezado.includes(c));
  if (faltan.length > 0) return { legible: false, motivo: `Al archivo le ${faltan.length === 1 ? "falta la columna" : "faltan las columnas"} ${faltan.join(", ")}. Se esperan: ${columnas.join(", ")}` };
  const filas: Record<string, string>[] = [];
  for (const [k, linea] of lineas.slice(1).entries()) {
    const valores = celdas(linea);
    if (valores.length !== encabezado.length) return { legible: false, motivo: `La fila ${k + 2} trae ${valores.length} columnas y el encabezado ${encabezado.length}` };
    filas.push(Object.fromEntries(encabezado.map((columna, i) => [columna, valores[i] ?? ""])));
  }
  return { legible: true, filas };
}

// Un monto en pesos enteros, con signo opcional, a centavos. Nulo si no es un entero.
export function pesosDe(texto: string): Centavos | null {
  return /^-?\d+$/.test(texto) ? dePesos(BigInt(texto)) : null;
}

export const esFecha = (texto: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(texto) && !Number.isNaN(Date.parse(`${texto}T00:00:00Z`));

// El último día del mes «AAAA-MM». Aritmética de calendario, sin reloj.
export function finDeMes(periodo: string): string {
  const [anio, mes] = periodo.split("-").map(Number);
  const dia = new Date(Date.UTC(anio ?? 2000, mes ?? 1, 0)).getUTCDate();
  return `${periodo}-${String(dia).padStart(2, "0")}`;
}

// Una regla sin sede vale para todas las sedes; una con `condicion.sede`, solo para la suya. Las propias de la sede
// van primero, para que ganen sobre la general. Con ellas una sede nueva hereda las reglas de otra (B7).
export function reglasDeSede<R extends { condicion: Record<string, unknown> }>(reglas: readonly R[], sede: string): R[] {
  const sedeDe = (regla: R): unknown => regla.condicion["sede"];
  const propias = reglas.filter((r) => sedeDe(r) === sede);
  const generales = reglas.filter((r) => sedeDe(r) === undefined || sedeDe(r) === null || sedeDe(r) === "");
  return [...propias, ...generales];
}

// Igualdad de textos sin tildes, en mayúsculas y con espacios simples.
export function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
}
