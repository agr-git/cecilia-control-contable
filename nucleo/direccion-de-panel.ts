// R48 · El detalle por fila se abre por dirección (?panel=<clave>) y lo pinta el servidor (docs/limpieza.md): así la
// página no manda el detalle de cada fila y el enlace funciona sin JavaScript. Puras: arman y leen la dirección sin
// perder los demás parámetros de la pantalla (?vista=, ?mes=, ?pestana=…).

export type Busqueda = Record<string, string | string[] | undefined>;

export const PARAMETRO_DEL_PANEL = "panel";

/** La dirección de la misma pantalla con el panel `clave` abierto, o sin panel si `clave` es null. */
export function direccionDePanel(ruta: string, busqueda: Busqueda, clave: string | null): string {
  const p = new URLSearchParams();
  for (const [nombre, valor] of Object.entries(busqueda)) {
    if (nombre === PARAMETRO_DEL_PANEL || valor === undefined) continue;
    for (const v of Array.isArray(valor) ? valor : [valor]) p.append(nombre, v);
  }
  if (clave) p.set(PARAMETRO_DEL_PANEL, clave);
  const q = p.toString();
  return q ? `${ruta}?${q}` : ruta;
}

/** La clave del panel que pide la dirección, o null. */
export function panelPedido(busqueda: Busqueda): string | null {
  const v = busqueda[PARAMETRO_DEL_PANEL];
  const clave = Array.isArray(v) ? v[0] : v;
  return clave ? clave : null;
}
