"use client";

import { useRef, useSyncExternalStore } from "react";
import { Search } from "lucide-react";
import { normalizarBusqueda } from "@/nucleo/parametros";

// R54 · El buscador de Parámetros filtra en el sitio, por nombre o por nombre técnico (regla 8). No pide nada al
// servidor: muestra las filas que coinciden, abre sus grupos (y «Ver los fijos» si hace falta) y esconde el resto.
// Al borrar la búsqueda, todo vuelve como llegó: los grupos plegados. Sin JavaScript no hace nada y la página se lee
// igual, plegable por plegable, y el buscador no se muestra (está en el HTML, escondido, hasta que hay JavaScript).
const sinSuscripcion = () => () => {};

export function BuscadorDeParametros({ raiz }: { raiz: string }) {
  const sinResultados = useRef<HTMLParagraphElement>(null);
  const listo = useSyncExternalStore(sinSuscripcion, () => true, () => false);

  const filtrar = (valor: string) => {
    const r = document.getElementById(raiz);
    if (!r) return;
    const termino = normalizarBusqueda(valor);
    let total = 0;
    for (const grupo of r.querySelectorAll<HTMLDetailsElement>("details[data-grupo]")) {
      let n = 0;
      for (const fila of grupo.querySelectorAll<HTMLElement>("li[data-parametro]")) {
        const coincide = termino === "" || (fila.dataset.buscar ?? "").includes(termino);
        fila.hidden = !coincide;
        if (coincide) n += 1;
      }
      grupo.hidden = n === 0;
      grupo.open = termino !== "" && n > 0;
      total += n;
    }
    for (const zona of r.querySelectorAll<HTMLElement>("[data-zona]")) {
      const conFilas = [...zona.querySelectorAll<HTMLDetailsElement>("details[data-grupo]")].some((g) => !g.hidden);
      zona.hidden = !conFilas;
      if (zona instanceof HTMLDetailsElement) zona.open = termino !== "" && conFilas;
    }
    // La región de estado queda siempre en la página y solo cambia su texto: así el lector de pantalla lo anuncia.
    if (sinResultados.current) sinResultados.current.textContent = termino !== "" && total === 0 ? "Ningún parámetro se llama así." : "";
  };

  return (
    <div className="flex flex-col gap-2" hidden={!listo}>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          aria-label="Buscar un parámetro"
          placeholder="Buscar un parámetro…"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => filtrar(e.currentTarget.value)}
          className="h-11 w-full rounded-lg border border-input bg-card pr-3 pl-9 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-10 md:text-sm"
        />
      </div>
      <p ref={sinResultados} className="text-sm text-muted-foreground empty:hidden" role="status" aria-live="polite" />
    </div>
  );
}
