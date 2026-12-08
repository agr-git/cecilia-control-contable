"use client";

import { useEffect } from "react";

// R50 · Las tarjetas de «Cierre por sede» llegan plegadas del servidor (en el teléfono van plegadas, regla 5). En
// escritorio, al cargar, se abren las que lo piden (`data-abre-en-escritorio`), para que las sedes lado a lado se lean
// como cuadrícula. Sin JavaScript se quedan plegadas y su contenido sigue en el HTML. `aLaVista`: el id de la tarjeta
// que pidió la dirección (/cierre/<sede>), que se trae a la vista una vez.
export function AbrirEnEscritorio({ aLaVista }: { aLaVista?: string }) {
  useEffect(() => {
    if (window.matchMedia("(min-width: 48rem)").matches) {
      for (const d of document.querySelectorAll<HTMLDetailsElement>("details[data-abre-en-escritorio]")) d.open = true;
    }
    if (aLaVista) document.getElementById(aLaVista)?.scrollIntoView({ block: "start" });
    // Solo al cargar: después, lo que la persona pliega o abre se queda como lo dejó.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
