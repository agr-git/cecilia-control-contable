// Reintento de una llamada a Supabase que puede fallar de paso (R16). Puro: la espera se inyecta.
// Justo después de sembrar, el servicio de autenticación de Supabase a veces agota su conexión
// a la base y responde 504; un ingreso que espera y vuelve a pedir sale bien.

export type FallaConEstado = { status?: number; code?: string };

/** 5xx, 429 y las fallas sin estado (red) son pasajeras; un 4xx (contraseña mala, por ejemplo) no. */
export function esFallaPasajera(error: FallaConEstado): boolean {
  const s = error.status;
  return s === undefined || s === 0 || s === 429 || s >= 500;
}

export async function conReintentos<T extends { error: FallaConEstado | null }>(
  llamar: () => Promise<T>,
  { esperasMs, dormir }: { esperasMs: readonly number[]; dormir: (ms: number) => Promise<void> },
): Promise<T> {
  let r = await llamar();
  for (const ms of esperasMs) {
    if (!r.error || !esFallaPasajera(r.error)) return r;
    await dormir(ms);
    r = await llamar();
  }
  return r;
}

export const ESPERAS_DEL_INGRESO_MS = [5_000, 10_000, 20_000, 30_000] as const;
export const dormir = (ms: number) => new Promise<void>((listo) => setTimeout(listo, ms));
