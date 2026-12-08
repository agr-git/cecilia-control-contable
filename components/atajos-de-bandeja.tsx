"use client";

import { useEffect } from "react";
import { accionDeTecla } from "@/nucleo/atajos";
import { teclaDeTraspaso } from "@/nucleo/traspasos";

// Atajos de teclado de la bandeja (nucleo/atajos.ts dice qué hace cada tecla). Sin JavaScript todo sigue
// funcionando con Tab, Espacio y Enter: las casillas y los botones son los del navegador.
// `usar` es el botón «Usar esta cuenta» del documento abierto y `elegir` su enlace «Elegir otra cuenta…».
// R52: el documento abierto va en su panel por dirección (`[data-panel-documento]`), y lo que coincide con su regla
// lleva casillas ocultas (`data-coincide`): T las marca y A aprueba lo marcado, como antes.
export function AtajosDeBandeja({ formulario, boton, usar = "usar-sugerida", elegir = "elegir-otra" }: { formulario: string; boton: string; usar?: string; elegir?: string }) {
  useEffect(() => {
    const alTeclear = (evento: KeyboardEvent): void => {
      const destino = evento.target;
      const enCampoDeTexto =
        destino instanceof HTMLElement &&
        (destino.isContentEditable || destino instanceof HTMLSelectElement || destino instanceof HTMLTextAreaElement || (destino instanceof HTMLInputElement && destino.type !== "checkbox"));
      const forma = document.getElementById(formulario);
      if (!(forma instanceof HTMLFormElement)) return;
      // R52: con un panel abierto (modal), lo de detrás no se toca. En el del documento solo valen U y E, sobre él.
      const modal = document.querySelector("dialog:modal");
      const tecla = evento.key.toLowerCase();
      if (modal && !(modal.matches("[data-panel-documento]") && (tecla === "u" || tecla === "e"))) return;
      // Solo con el foco en la bandeja (o sin foco en nada): una letra suelta en otra parte no aprueba nada (WCAG 2.1.4).
      // R52: el documento abierto va en su panel (fuera del formulario): el foco ahí también cuenta.
      const enElPanel = destino instanceof Element && destino.closest("[data-panel-documento]") !== null;
      if (destino instanceof Node && destino !== document.body && !forma.contains(destino) && !enElPanel) return;
      // Solo lo que está a la vista: las casillas de un lote plegado no reciben el foco ni se marcan a ciegas.
      const casillas = [...forma.querySelectorAll<HTMLInputElement>('input[type="checkbox"][name="doc"]')].filter((c) => c.checkVisibility());
      // R52: lo que coincide con su regla no tiene casilla a la vista (sus grupos van en su panel): T lo marca igual.
      const coinciden = [...forma.querySelectorAll<HTMLInputElement>('input[type="checkbox"][name="doc"][data-coincide]')];
      const botonUsar = document.getElementById(usar);
      // U y E actúan sobre el documento abierto en la tarjeta, y solo si se ve y el foco está en ella o en su renglón:
      // nunca sobre un documento que la persona no tiene delante.
      const tarjeta = botonUsar?.closest("article, dialog");
      const filaAbierta = botonUsar instanceof HTMLButtonElement ? forma.querySelector('input[name="doc"][value="' + (botonUsar.dataset.doc ?? "") + '"]') : null;
      const sugeridaALaVista =
        botonUsar instanceof HTMLButtonElement && botonUsar.checkVisibility() && (document.activeElement === filaAbierta || (tarjeta?.contains(document.activeElement) ?? false));
      const accion = accionDeTecla(evento.key, {
        casillas: casillas.length,
        actual: casillas.indexOf(document.activeElement as HTMLInputElement),
        hayMarcados: casillas.some((c) => c.checked) || coinciden.some((c) => c.checked),
        parejos: coinciden.length,
        haySugerida: sugeridaALaVista,
        enCampoDeTexto,
        modificador: evento.ctrlKey || evento.metaKey || evento.altKey,
      });
      if (!accion) return;
      evento.preventDefault();
      switch (accion.tipo) {
        case "mover":
          casillas[accion.a]?.focus();
          casillas[accion.a]?.scrollIntoView({ block: "nearest" });
          break;
        case "marcar": {
          const casilla = casillas[accion.indice];
          if (casilla) {
            casilla.checked = !casilla.checked;
            casilla.dispatchEvent(new Event("change", { bubbles: true }));
          }
          break;
        }
        case "todos": {
          // T marca lo que coincide con su regla; lo distinto se marca de a uno, después de abrirlo.
          const parejos = [...coinciden, ...casillas.filter((c) => !c.closest("[data-distintos]") && !coinciden.includes(c))];
          const marcar = parejos.some((c) => !c.checked);
          for (const casilla of parejos) casilla.checked = marcar;
          forma.dispatchEvent(new Event("change", { bubbles: true }));
          break;
        }
        case "aprobar": {
          const aprobar = document.getElementById(boton);
          if (aprobar instanceof HTMLButtonElement) forma.requestSubmit(aprobar);
          break;
        }
        case "usar-sugerida":
          if (botonUsar instanceof HTMLButtonElement && botonUsar.form) botonUsar.form.requestSubmit(botonUsar);
          break;
        case "elegir-otra":
          document.getElementById(elegir)?.click();
          break;
        case "traspaso": {
          const ruta = teclaDeTraspaso(accion.tecla, casillas[accion.indice]?.value ?? null);
          if (ruta) window.location.assign(ruta);
          break;
        }
      }
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [formulario, boton, usar, elegir]);

  return null;
}
