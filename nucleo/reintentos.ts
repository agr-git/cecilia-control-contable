// Reintentos hacia World Office (B9): espera creciente y tope. Función pura: el reloj llega como dato.
// Un documento sin confirmar no se reenvía a ciegas: primero se pregunta a World Office si ya lo tiene
// (nucleo/ciclo.ts, verificarInciertos). Esto solo decide cuándo preguntar y cuándo dejar de insistir.

export const TECHO_DE_ESPERA_MS = 3_600_000; // una hora
export const ESPERA_BASE_MS = 30_000; // supuesto: medio minuto tras la primera falla
export const TOPE_DE_INTENTOS = 4; // supuesto: cuatro fallas seguidas y se pide atención

// Tras n fallas seguidas se espera base · 2^(n−1), hasta el techo.
export function esperaTrasFallos(fallos: number, esperaBaseMs: number): number {
  if (fallos <= 0 || esperaBaseMs <= 0) return 0;
  return Math.min(esperaBaseMs * 2 ** Math.min(fallos - 1, 30), TECHO_DE_ESPERA_MS);
}

export type Decision = { accion: "consultar" } | { accion: "esperar"; hasta: string } | { accion: "agotado" };

export function decidirReintento(datos: { fallos: number; ultimoFallo: string | null; ahora: string; esperaBaseMs: number; tope: number }): Decision {
  if (datos.fallos >= datos.tope) return { accion: "agotado" };
  if (datos.ultimoFallo === null) return { accion: "consultar" };
  const listo = Date.parse(datos.ultimoFallo) + esperaTrasFallos(datos.fallos, datos.esperaBaseMs);
  return Date.parse(datos.ahora) >= listo ? { accion: "consultar" } : { accion: "esperar", hasta: new Date(listo).toISOString() };
}
