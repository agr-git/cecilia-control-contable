// Calendario de cierre: qué fuentes se esperan de cada sede en cada mes y hasta qué día.
// Los días de corte son un supuesto nuestro: el brief no los da. Se cambian aquí.
// Funciones puras: «hoy» llega como argumento (sale de nucleo/tiempo.ts).
import type { ClaveModulo } from "./permisos";
import type { Fecha } from "./tiempo";

export interface FuenteEsperada {
  modulo: ClaveModulo;
  tipo: string; // el valor de fuentes.tipo
  nombre: string; // como se le dice en pantalla
  diaDeCorte: number; // día del mes siguiente al periodo
}

// Compras no tiene una fuente fija: las facturas llegan cuando llegan.
// Planeación e impuestos se calculan con lo que cargan los demás módulos.
// R6 (decisión 0005, f): el extracto bancario ya no es un pendiente de la sede: lo importa World Office para su
// conciliación. Las ventas del mes solo las carga la sede que usa otro punto de venta; las de World Office POS se leen.
// La caja de cada día no es un archivo: la sede la cuadra en Mi sede (nucleo/panel.ts cuenta su atraso).
export const FUENTES_ESPERADAS: readonly FuenteEsperada[] = [
  { modulo: "egresos", tipo: "pagos", nombre: "Pagos del mes", diaDeCorte: 3 },
  { modulo: "nomina", tipo: "novedades", nombre: "Novedades de nómina", diaDeCorte: 1 },
  { modulo: "inventarios", tipo: "ventas", nombre: "Ventas del mes", diaDeCorte: 2 },
  { modulo: "inventarios", tipo: "entradas", nombre: "Entradas de mercancía", diaDeCorte: 2 },
  { modulo: "inventarios", tipo: "conteo", nombre: "Conteo de inventario", diaDeCorte: 2 },
  { modulo: "conciliacion", tipo: "datafono", nombre: "Liquidación del datáfono", diaDeCorte: 5 },
];

export function esperadasDe(modulo: string): FuenteEsperada[] {
  return FUENTES_ESPERADAS.filter((f) => f.modulo === modulo);
}

const dos = (n: number): string => String(n).padStart(2, "0");

// El día `dia` del mes siguiente al periodo «2026-10».
export function fechaDeCorte(periodo: string, dia: number): Fecha {
  const [anio, mes] = periodo.split("-").map(Number);
  if (!anio || !mes || mes < 1 || mes > 12) throw new RangeError(`Periodo inválido: ${periodo}`);
  const siguiente = mes === 12 ? { anio: anio + 1, mes: 1 } : { anio, mes: mes + 1 };
  return `${siguiente.anio}-${dos(siguiente.mes)}-${dos(dia)}` as Fecha;
}

const DIA_MS = 24 * 60 * 60 * 1000;

// Días de calendario de `desde` a `hasta`; negativo si `hasta` es anterior.
export function diasEntre(desde: string, hasta: string): number {
  const a = Date.parse(`${desde}T00:00:00Z`);
  const b = Date.parse(`${hasta}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) throw new RangeError(`Fecha inválida: ${desde} o ${hasta}`);
  return Math.round((b - a) / DIA_MS);
}

export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

// «2026-11-05» → «5 de noviembre de 2026»
export function fechaLarga(fecha: string): string {
  const [anio, mes, dia] = fecha.slice(0, 10).split("-").map(Number);
  const nombre = mes ? MESES[mes - 1] : undefined;
  if (!anio || !dia || !nombre) throw new RangeError(`Fecha inválida: ${fecha}`);
  return `${dia} de ${nombre} de ${anio}`;
}

// Un instante en UTC → «8 de octubre de 2026, 10:00 a. m.», en hora de Bogotá (UTC-5 todo el año).
export function fechaHoraLarga(instante: string): string {
  const ms = Date.parse(instante);
  if (Number.isNaN(ms)) throw new RangeError(`Instante inválido: ${instante}`);
  const local = new Date(ms - 5 * 60 * 60 * 1000).toISOString();
  const hora = Number(local.slice(11, 13));
  const doce = hora % 12 === 0 ? 12 : hora % 12;
  return `${fechaLarga(local.slice(0, 10))}, ${doce}:${local.slice(14, 16)} ${hora < 12 ? "a. m." : "p. m."}`;
}

// «2026-10» → «octubre de 2026»
export function mesLargo(periodo: string): string {
  const [anio, mes] = periodo.split("-").map(Number);
  const nombre = mes ? MESES[mes - 1] : undefined;
  if (!anio || !nombre) throw new RangeError(`Periodo inválido: ${periodo}`);
  return `${nombre} de ${anio}`;
}

// --- R11 · N9 y DR-16: el mes de trabajo y el selector de meses por trimestre ---------------------------------------

const periodoDe = (anio: number, mes: number): string => `${anio}-${dos(mes)}`;
const partes = (periodo: string): { anio: number; mes: number } => {
  const [anio, mes] = periodo.split("-").map(Number);
  if (!anio || !mes || mes < 1 || mes > 12) throw new RangeError(`Periodo inválido: ${periodo}`);
  return { anio, mes };
};

// SUPUESTO [S] (DR-16): el mes de trabajo es el anterior al de hoy, el que se está cerrando. El 10 de enero de 2027
// sigue siendo diciembre de 2026.
export function mesDeTrabajo(hoy: string): string {
  const { anio, mes } = partes(hoy.slice(0, 7));
  return mes === 1 ? periodoDe(anio - 1, 12) : periodoDe(anio, mes - 1);
}

export function trimestreDe(periodo: string): 1 | 2 | 3 | 4 {
  return (Math.floor((partes(periodo).mes - 1) / 3) + 1) as 1 | 2 | 3 | 4;
}

export interface BotonDeMes {
  periodo: string;
  nota: "" | "en cierre" | "en curso" | "todavía no empieza";
  activo: boolean;
}
export interface MesAgrupado {
  periodo: string;
  activo: boolean; // un mes sin datos sale inactivo
}
export interface TrimestreAgrupado {
  numero: 1 | 2 | 3 | 4;
  etiqueta: string; // «T3 2026», en escritorio
  corta: string; // «T3», en el teléfono
  meses: MesAgrupado[];
}
export interface SelectorDeMeses {
  botones: BotonDeMes[];
  trimestres: TrimestreAgrupado[]; // los anteriores del año del mes de trabajo
  anios: { anio: number; trimestres: TrimestreAgrupado[] }[]; // los tres años anteriores más recientes con datos
  antes: number[]; // con más de tres años anteriores, los más viejos van juntos
}

const mesesDelTrimestre = (anio: number, numero: number): string[] => [1, 2, 3].map((k) => periodoDe(anio, (numero - 1) * 3 + k));

// DR-16. Los botones son los tres meses del trimestre del mes de trabajo, más el mes en curso si cae en el trimestre
// siguiente (en enero, cuatro). Los trimestres anteriores del mismo año y los años anteriores van agrupados.
export function selectorDeMeses(hoy: string, mesesConDatos: readonly string[]): SelectorDeMeses {
  const trabajo = mesDeTrabajo(hoy);
  const enCurso = hoy.slice(0, 7);
  const { anio } = partes(trabajo);
  const numero = trimestreDe(trabajo);
  const conDatos = new Set(mesesConDatos);

  const periodos = mesesDelTrimestre(anio, numero);
  if (!periodos.includes(enCurso)) periodos.push(enCurso);
  const botones: BotonDeMes[] = periodos.map((periodo) => {
    if (periodo === trabajo) return { periodo, nota: "en cierre", activo: true };
    if (periodo === enCurso) return { periodo, nota: "en curso", activo: true };
    if (periodo > enCurso) return { periodo, nota: "todavía no empieza", activo: false };
    return { periodo, nota: "", activo: true };
  });

  const agrupar = (a: number, n: number): TrimestreAgrupado => ({
    numero: n as 1 | 2 | 3 | 4, etiqueta: `T${n} ${a}`, corta: `T${n}`,
    meses: mesesDelTrimestre(a, n).map((periodo) => ({ periodo, activo: conDatos.has(periodo) })),
  });
  const trimestres: TrimestreAgrupado[] = [];
  for (let n = 1; n < numero; n += 1) trimestres.push(agrupar(anio, n));

  const aniosAnteriores = [...new Set(mesesConDatos.map((p) => partes(p).anio).filter((a) => a < anio))].sort((a, b) => a - b);
  const recientes = aniosAnteriores.slice(-3);
  const anios = recientes.map((a) => ({
    anio: a,
    trimestres: [1, 2, 3, 4].filter((n) => mesesDelTrimestre(a, n).some((p) => conDatos.has(p))).map((n) => agrupar(a, n)),
  }));
  return { botones, trimestres, anios, antes: aniosAnteriores.slice(0, Math.max(0, aniosAnteriores.length - 3)) };
}

// --- R12 · lo que el selector necesita en la pantalla -----------------------------------------------------------------

const ES_PERIODO = /^\d{4}-(0[1-9]|1[0-2])$/;

// El mes que se mira: el que pide la dirección (?mes=) si es un botón activo o tiene datos; si no, el mes de trabajo.
export function mesElegido(pedido: unknown, hoy: string, mesesConDatos: readonly string[]): string {
  const trabajo = mesDeTrabajo(hoy);
  if (typeof pedido !== "string" || !ES_PERIODO.test(pedido)) return trabajo;
  const { botones } = selectorDeMeses(hoy, mesesConDatos);
  if (botones.some((b) => b.periodo === pedido && b.activo)) return pedido;
  if (pedido <= hoy.slice(0, 7) && mesesConDatos.includes(pedido)) return pedido;
  return trabajo;
}

// Los trimestres con datos de un año, con sus meses (para el panel de «Antes»).
export function trimestresDelAnio(anio: number, mesesConDatos: readonly string[]): TrimestreAgrupado[] {
  const conDatos = new Set(mesesConDatos);
  return [1, 2, 3, 4]
    .filter((n) => mesesDelTrimestre(anio, n).some((p) => conDatos.has(p)))
    .map((n) => ({
      numero: n as 1 | 2 | 3 | 4, etiqueta: `T${n} ${anio}`, corta: `T${n}`,
      meses: mesesDelTrimestre(anio, n).map((periodo) => ({ periodo, activo: conDatos.has(periodo) })),
    }));
}

// La clave del grupo plegado que contiene un mes: «2026-T3», «2025» o «antes»; nulo si el mes es uno de los botones.
export function grupoDelMes(s: SelectorDeMeses, periodo: string): string | null {
  if (s.botones.some((b) => b.periodo === periodo)) return null;
  const { anio } = partes(periodo);
  const t = s.trimestres.find((x) => x.meses.some((m) => m.periodo === periodo));
  if (t) return `${anio}-T${t.numero}`;
  if (s.anios.some((a) => a.anio === anio)) return String(anio);
  if (s.antes.includes(anio)) return "antes";
  return null;
}

// Cuántos toques desde el selector cerrado: uno si es un botón; dos si está en un grupo (abrirlo y elegir).
export function toquesHasta(s: SelectorDeMeses, periodo: string): number {
  if (s.botones.some((b) => b.periodo === periodo && b.activo)) return 1;
  return grupoDelMes(s, periodo) === null ? Number.POSITIVE_INFINITY : 2;
}
