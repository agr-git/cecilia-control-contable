// Motor de cruce, compartido por egresos y conciliación. Funciones puras: sin red, sin reloj y sin base.
// Cruza una partida con sus candidatas en este orden:
//   1. referencia igual;
//   2. valor igual (dentro de la tolerancia) y fecha dentro de la ventana;
//   3. la suma exacta de dos o tres candidatas del mismo grupo (un pago que cubre varias facturas de un proveedor).
// La ventana y la tolerancia son parámetros de quien llama (cruce.ventana_dias y cruce.tolerancia).
// Dos partidas idénticas no son un duplicado: se distinguen por su contador de ocurrencia (`numerarOcurrencias`).
import { restar, sumar, type Centavos } from "./dinero";

export interface Partida {
  id: string;
  fecha: string; // AAAA-MM-DD
  valor: Centavos;
  referencia: string; // vacía: no tiene
  grupo?: string; // con quién se puede sumar: el proveedor
}

export interface OpcionesDeCruce {
  ventanaDias: number | null; // nula: la fecha no limita el cruce por valor
  tolerancia: Centavos; // diferencia de valor que todavía cuenta como «valor igual»
  maximoEnSuma?: number; // cuántas candidatas puede cubrir una partida; por defecto, tres
  // Entre candidatas igual de buenas por valor: la de fecha más cercana (un movimiento del banco) o la más antigua
  // (una factura por pagar). Por defecto, la más cercana.
  preferir?: "cercana" | "antigua";
  pasos?: readonly Paso[]; // por defecto, los tres y en su orden
}

export type Paso = "referencia" | "valor" | "suma";

export interface Cruce {
  tipo: "referencia" | "valor" | "suma";
  candidatas: Partida[];
  diferencia: Centavos; // valor de la partida menos el de sus candidatas
}

const MILISEGUNDOS_POR_DIA = 86_400_000;

// Días de calendario de `desde` a `hasta`; negativo si `hasta` es anterior.
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / MILISEGUNDOS_POR_DIA);
}

const magnitud = (valor: bigint): bigint => (valor < 0n ? -valor : valor);
const referenciaDe = (partida: Partida): string => partida.referencia.trim().toUpperCase();
const enVentana = (a: Partida, b: Partida, ventana: number | null): boolean => ventana === null || Math.abs(diasEntre(a.fecha, b.fecha)) <= ventana;

// La mejor candidata: menor diferencia de valor, después la fecha (la más cercana o la más antigua) y después
// la primera de la lista.
function mejor(partida: Partida, candidatas: readonly Partida[], preferir: "cercana" | "antigua" = "cercana"): Partida | undefined {
  const lejania = (c: Partida): number => (preferir === "antigua" ? diasEntre("2000-01-01", c.fecha) : Math.abs(diasEntre(partida.fecha, c.fecha)));
  let elegida: Partida | undefined;
  for (const candidata of candidatas) {
    if (!elegida) {
      elegida = candidata;
      continue;
    }
    const [dNueva, dActual] = [magnitud(partida.valor - candidata.valor), magnitud(partida.valor - elegida.valor)];
    if (dNueva < dActual || (dNueva === dActual && lejania(candidata) < lejania(elegida))) elegida = candidata;
  }
  return elegida;
}

function porReferencia(partida: Partida, candidatas: readonly Partida[], opciones: OpcionesDeCruce): Cruce | null {
  const referencia = referenciaDe(partida);
  if (referencia === "") return null;
  const elegida = mejor(partida, candidatas.filter((c) => referenciaDe(c) === referencia), opciones.preferir);
  return elegida ? { tipo: "referencia", candidatas: [elegida], diferencia: restar(partida.valor, elegida.valor) } : null;
}

function porValor(partida: Partida, candidatas: readonly Partida[], opciones: OpcionesDeCruce): Cruce | null {
  const elegida = mejor(partida, candidatas.filter((c) => magnitud(partida.valor - c.valor) <= opciones.tolerancia && enVentana(partida, c, opciones.ventanaDias)), opciones.preferir);
  return elegida ? { tipo: "valor", candidatas: [elegida], diferencia: restar(partida.valor, elegida.valor) } : null;
}

// La primera combinación de dos candidatas, y si no hay, de tres (hasta `maximoEnSuma`), que suma exactamente el valor.
function porSuma(partida: Partida, candidatas: readonly Partida[], opciones: OpcionesDeCruce): Cruce | null {
  if (partida.grupo === undefined) return null;
  const delGrupo = candidatas.filter((c) => c.grupo === partida.grupo && enVentana(partida, c, opciones.ventanaDias));
  const maximo = Math.min(opciones.maximoEnSuma ?? 3, delGrupo.length);
  const buscar = (desde: number, faltan: number, acumulado: bigint, elegidas: Partida[]): Partida[] | null => {
    if (faltan === 0) return acumulado === partida.valor ? elegidas : null;
    for (let k = desde; k <= delGrupo.length - faltan; k += 1) {
      const candidata = delGrupo[k];
      if (!candidata) continue;
      const hallada = buscar(k + 1, faltan - 1, acumulado + candidata.valor, [...elegidas, candidata]);
      if (hallada) return hallada;
    }
    return null;
  };
  for (let cuantas = 2; cuantas <= maximo; cuantas += 1) {
    const hallada = buscar(0, cuantas, 0n, []);
    if (hallada) return { tipo: "suma", candidatas: hallada, diferencia: restar(partida.valor, sumar(...hallada.map((c) => c.valor))) };
  }
  return null;
}

const PASOS: readonly Paso[] = ["referencia", "valor", "suma"];
const FUNCION_DE_PASO: Record<Paso, (partida: Partida, candidatas: readonly Partida[], opciones: OpcionesDeCruce) => Cruce | null> = {
  referencia: porReferencia,
  valor: porValor,
  suma: porSuma,
};

// Una partida contra sus candidatas. Nulo: no cruza.
// Por referencia cruza aunque el valor difiera: `diferencia` lo dice, y quien llama decide si cabe en su tolerancia.
export function cruzar(partida: Partida, candidatas: readonly Partida[], opciones: OpcionesDeCruce): Cruce | null {
  for (const paso of opciones.pasos ?? PASOS) {
    const cruce = FUNCION_DE_PASO[paso](partida, candidatas, opciones);
    if (cruce) return cruce;
  }
  return null;
}

// Varias partidas contra las mismas candidatas, cada candidata una sola vez. Va por pasos: primero todas las
// referencias, después los valores y después las sumas, para que una partida no se lleve por valor la candidata
// que otra nombra. Dentro de cada paso, en el orden en que llegan. Devuelve el cruce de cada partida por su `id`.
export function cruzarTodas(partidas: readonly Partida[], candidatas: readonly Partida[], opciones: OpcionesDeCruce): Map<string, Cruce> {
  const cruces = new Map<string, Cruce>();
  const libres = [...candidatas];
  for (const paso of opciones.pasos ?? PASOS) {
    for (const partida of partidas) {
      if (cruces.has(partida.id)) continue;
      const cruce = FUNCION_DE_PASO[paso](partida, libres, opciones);
      if (!cruce) continue;
      cruces.set(partida.id, cruce);
      for (const usada of cruce.candidatas) libres.splice(libres.indexOf(usada), 1);
    }
  }
  return cruces;
}

// El contador de ocurrencia de cada fila entre las que tienen su misma llave: 1, 2, 3… en el orden en que llegan.
export function numerarOcurrencias<T>(filas: readonly T[], llave: (fila: T) => string): number[] {
  const vistas = new Map<string, number>();
  return filas.map((fila) => {
    const n = (vistas.get(llave(fila)) ?? 0) + 1;
    vistas.set(llave(fila), n);
    return n;
  });
}
