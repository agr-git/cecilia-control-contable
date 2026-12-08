"use client";

// Registra el service worker de public/sw.js, que solo deja la plataforma instalable (R5, PWA).
// Se registra siempre, también con `pnpm dev`: el service worker no guarda nada en caché ni intercepta
// respuestas, así que no sirve páginas viejas ni estorba la recarga en caliente, y así la instalación se
// puede probar en el teléfono contra el servidor de desarrollo. No pinta nada.
import { useEffect } from "react";

export function RegistrarSw() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    // `updateViaCache: "none"`: el navegador siempre pide sw.js a la red para ver si cambió.
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Sin service worker la plataforma funciona igual; solo no se ofrece instalarla.
    });
  }, []);
  return null;
}
