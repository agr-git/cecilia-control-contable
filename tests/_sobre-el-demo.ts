// R11: las pruebas de flujo por rol y de lecturas corren sobre `pnpm demo` (el 10 de noviembre, con los catorce meses
// y el trabajo pendiente de cada persona). Cada archivo prepara el demo al empezar y deja la base sembrada al terminar:
// las demás pruebas con base parten del mes recién sembrado.
import { spawnSync } from "node:child_process";

export const correr = (...argumentos: string[]): { codigo: number | null; salida: string } => {
  const corrida = spawnSync("pnpm", argumentos, { encoding: "utf8", env: { ...process.env, ENTORNO: "pruebas" }, timeout: 900_000 });
  return { codigo: corrida.status, salida: `${corrida.stdout}\n${corrida.stderr}` };
};

export function prepararElDemo(): void {
  const r = correr("demo");
  if (r.codigo !== 0) throw new Error(`pnpm demo falló:\n${r.salida.slice(-2000)}`);
}

export function volverALaSiembra(): void {
  const r = correr("sembrar");
  if (r.codigo !== 0) throw new Error(`pnpm sembrar falló:\n${r.salida.slice(-2000)}`);
}

export const HOY = "2026-11-10";
export const AHORA = "2026-11-10T15:00:00Z";
