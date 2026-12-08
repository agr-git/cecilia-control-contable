// «Deshacer» de 5 s, sin «¿estás seguro?» (método de Alejo; decisión 0004).
// La persona ve 5 s desde que aparece el botón; la base da 3 más (migraciones 92 y 94), porque la redirección y
// la carga de la página se comen un poco en el teléfono, y la petición tarda en llegar: un toque en el último
// segundo visible todavía alcanza. Funciones puras: el reloj llega como argumento.

export const VENTANA_DESHACER_S = 5;
export const MARGEN_S = 3;
export const VENTANA_EN_LA_BASE_S = VENTANA_DESHACER_S + MARGEN_S;

// Un envío no espera más que esto a que venza una ventana: más de eso, algo raro pasa con el reloj.
const TOPE_DE_ESPERA_MS = 11_000;
// Holgura sobre la hora de la base, por si los relojes no coinciden del todo.
const HOLGURA_MS = 250;

// Cuántos segundos enteros le quedan a la persona para deshacer, según la hora en que vence en la base.
export function segundosParaDeshacer(hasta: string, ahora: number): number {
  const vence = Date.parse(hasta);
  if (Number.isNaN(vence)) return 0;
  return Math.max(0, Math.min(VENTANA_DESHACER_S, Math.ceil((vence - ahora) / 1000) - MARGEN_S));
}

// Cuántos milisegundos le quedan a una ventana que vence en `hasta` (negativo si ya venció o no es una fecha).
export function msHasta(hasta: string, ahora: number = Date.now()): number {
  const vence = Date.parse(hasta);
  return Number.isNaN(vence) ? -1 : vence - ahora;
}

// Cuánto espera un envío antes de tomar lo aprobado: hasta que venza la última ventana que siga abierta.
export function esperaAntesDeEnviar(hastas: readonly (string | null)[], ahora: number): number {
  const abiertas = hastas.map((h) => (h ? Date.parse(h) : Number.NaN)).filter((t) => !Number.isNaN(t) && t > ahora);
  if (abiertas.length === 0) return 0;
  return Math.min(TOPE_DE_ESPERA_MS, Math.max(...abiertas) - ahora + HOLGURA_MS);
}
