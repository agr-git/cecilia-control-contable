"use client";

import { useEffect } from "react";
import { cerrarAyudasAbiertas, cerrarPanelesAbiertos } from "@/components/capas";

// R20: las teclas D y P de la bandeja llevan a /documentos/<id>#devolver o #pasar. Si el ancla es un <details>
// plegado, se abre y su primer campo recibe el foco. Sin JavaScript, el enlace igual lleva a la salida.
// R53: si el ancla está dentro de una hoja (<dialog> de components/panel.tsx, como «Más» del documento), primero se
// abre la hoja; si el ancla es la hoja misma (#cambiar-cuenta), se abre ella.
export function AbrirPorAncla() {
  useEffect(() => {
    const abrir = (): void => {
      let id = "";
      try {
        id = decodeURIComponent(window.location.hash.slice(1));
      } catch {
        return;
      }
      if (!id) return;
      const destino = document.getElementById(id);
      const hoja = destino?.closest("dialog[data-panel]");
      if (hoja instanceof HTMLDialogElement && !hoja.open) {
        cerrarAyudasAbiertas();
        cerrarPanelesAbiertos(hoja);
        hoja.showModal();
        if (hoja === destino) hoja.querySelector<HTMLElement>("select, input:not([type=hidden]), textarea")?.focus({ preventScroll: true });
      }
      if (destino instanceof HTMLDetailsElement) {
        destino.open = true;
        destino.querySelector<HTMLElement>("select, input:not([type=hidden]), button")?.focus({ preventScroll: false });
      }
    };
    abrir();
    window.addEventListener("hashchange", abrir);
    return () => window.removeEventListener("hashchange", abrir);
  }, []);
  return null;
}
