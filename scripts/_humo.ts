// R29 (issue #5): de dónde toma el humo la dirección del doble. Una dirección http en los argumentos (la de la
// aplicación, como en `pnpm recorrido http://localhost:3001`) manda sobre WO_API_BASE_URL de .env.local, que en el servidor de desarrollo
// apunta a otro puerto; se le suma /api/doble-wo si no lo trae. Sin dirección, WO_API_BASE_URL como antes.
const SUFIJO = "/api/doble-wo";

export function direccionDelDoble(argumentos: readonly string[], variables: Record<string, string | undefined>): string | undefined {
  const dada = argumentos.find((a) => /^https?:\/\/[^\s#]+$/.test(a));
  if (!dada) return variables.WO_API_BASE_URL;
  const limpia = dada.replace(/\/+$/, "");
  return limpia.endsWith(SUFIJO) ? limpia : `${limpia}${SUFIJO}`;
}
