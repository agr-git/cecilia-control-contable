// R48 · Una sola capa a la vez (regla 11: nunca una hoja sobre otra). Lo usan el «?» (components/ayuda-al-tocar.tsx)
// y el panel (components/panel.tsx). Solo en el navegador.

/** Cierra los «?» abiertos, salvo `menos`. */
export function cerrarAyudasAbiertas(menos?: Element | null): void {
  for (const d of document.querySelectorAll<HTMLDetailsElement>("details[data-capa][open]")) if (d !== menos) d.open = false;
}

/** Cierra los paneles abiertos en la página (no los abiertos por dirección: esos los cierra el servidor), salvo `menos`. */
export function cerrarPanelesAbiertos(menos?: Element | null): void {
  for (const d of document.querySelectorAll<HTMLDialogElement>("dialog[data-panel][open]:not([data-por-direccion])")) if (d !== menos) d.close();
}
