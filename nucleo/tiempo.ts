// Tiempo. Las marcas se guardan en UTC; el periodo contable se calcula en hora de Bogotá.
// Bogotá es UTC-5 todo el año: Colombia no usa horario de verano desde 1993.

const DESFASE_BOGOTA_MS = -5 * 60 * 60 * 1000;

export type Periodo = `${number}-${string}`; // "2026-10"
export type Fecha = `${number}-${string}-${string}`; // "2026-10-31"

type Variables = Record<string, string | undefined>;

function enBogota(instante: Date | string): Date {
  const fecha = typeof instante === "string" ? new Date(instante) : instante;
  const ms = fecha.getTime();
  if (Number.isNaN(ms)) throw new RangeError(`Instante inválido: ${String(instante)}`);
  // Se desplaza el instante y se leen sus campos en UTC: así no depende de la zona de la máquina.
  return new Date(ms + DESFASE_BOGOTA_MS);
}

export function fechaEnBogota(instante: Date | string): Fecha {
  return enBogota(instante).toISOString().slice(0, 10) as Fecha;
}

// La única función de periodo de la aplicación.
export function periodoDe(instante: Date | string): Periodo {
  return enBogota(instante).toISOString().slice(0, 7) as Periodo;
}

// La fecha de hoy en Bogotá. Si FECHA_DEMO está definida, manda: el demo muestra siempre los mismos días de atraso.
export function hoy(variables: Variables = process.env, reloj: Date = new Date()): Fecha {
  const fija = variables.FECHA_DEMO;
  if (fija === undefined || fija === "") return fechaEnBogota(reloj);

  const valida =
    /^\d{4}-\d{2}-\d{2}$/.test(fija) &&
    !Number.isNaN(Date.parse(`${fija}T00:00:00Z`)) &&
    new Date(`${fija}T00:00:00Z`).toISOString().slice(0, 10) === fija;
  if (!valida) {
    throw new RangeError(`FECHA_DEMO debe ser una fecha AAAA-MM-DD que exista; llegó «${fija}»`);
  }
  return fija as Fecha;
}

// R21: el instante de «ahora» con el reloj del demo, para las lecturas que comparan contra una hora (te_toca_a_ti:
// una invitación que vence mañana no sale como vencida). Sin FECHA_DEMO es el reloj; con ella, ese día del demo a la
// misma hora de Bogotá. Pura: el reloj y las variables entran como argumentos.
export function ahora(variables: Variables = process.env, reloj: Date = new Date()): string {
  const fija = variables.FECHA_DEMO;
  if (fija === undefined || fija === "") return reloj.toISOString();
  const dia = hoy(variables, reloj);
  const real = fechaEnBogota(reloj);
  const dias = Math.round((Date.parse(`${dia}T00:00:00Z`) - Date.parse(`${real}T00:00:00Z`)) / 86_400_000);
  return new Date(reloj.getTime() + dias * 86_400_000).toISOString();
}


// #73 (D97, salida a, aprobada por Alejo el 02/12/2026): la ventana de un mes para leer lo subido, en instantes UTC
// (el mes de Bogotá empieza a las 05:00 UTC). En el demo, lo subido se lee con el «ahora» del demo: la base guarda la
// hora real, así que lo que se sube después del día del demo cae en el mes del demo, que no tiene fin (`hasta: null`).
// Sin FECHA_DEMO, cada mes va de su primer día al del mes siguiente, como siempre. Pura.
export function ventanaDelMes(mes: string, variables: Variables = process.env, reloj: Date = new Date()): { desde: string; hasta: string | null } {
  const [a = 0, m = 1] = mes.split("-").map(Number);
  const desde = new Date(Date.UTC(a, m - 1, 1, 5)).toISOString();
  const fija = variables.FECHA_DEMO;
  if (fija !== undefined && fija !== "" && hoy(variables, reloj).slice(0, 7) === mes) return { desde, hasta: null };
  return { desde, hasta: new Date(Date.UTC(a, m, 1, 5)).toISOString() };
}
