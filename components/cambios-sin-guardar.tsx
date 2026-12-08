"use client";

import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";

// Si la persona cambió una cuenta, un centro de costo o el proveedor en las líneas y no lo guardó, aprobar arriba
// aprobaría lo de antes (son dos formularios). Mientras haya cambios sin guardar, el botón de aprobar no envía y
// la pantalla dice qué hacer. Sin JavaScript no hay aviso: el comportamiento es el de siempre.
export function CambiosSinGuardar({ formulario, boton }: { formulario: string; boton: string }) {
  const [sucio, setSucio] = useState(false);
  useEffect(() => {
    const forma = document.getElementById(formulario);
    const aprobar = document.getElementById(boton);
    if (!(forma instanceof HTMLFormElement) || !(aprobar instanceof HTMLButtonElement)) return;
    const inicial = new URLSearchParams([...new FormData(forma)].map(([k, v]) => [k, String(v)])).toString();
    const alCambiar = (): void => setSucio(new URLSearchParams([...new FormData(forma)].map(([k, v]) => [k, String(v)])).toString() !== inicial);
    const alEnviar = (evento: Event): void => {
      if (aprobar.getAttribute("aria-disabled") === "true") evento.preventDefault();
    };
    forma.addEventListener("change", alCambiar);
    aprobar.form?.addEventListener("submit", alEnviar);
    return () => {
      forma.removeEventListener("change", alCambiar);
      aprobar.form?.removeEventListener("submit", alEnviar);
    };
  }, [formulario, boton]);
  useEffect(() => {
    const aprobar = document.getElementById(boton);
    if (!aprobar) return;
    if (sucio) aprobar.setAttribute("aria-disabled", "true");
    else aprobar.removeAttribute("aria-disabled");
  }, [sucio, boton]);
  return (
    <p aria-live="polite" className="text-sm text-warning-foreground empty:hidden">
      {sucio ? (
        <span className="flex items-start gap-2">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Cambiaste las líneas y no lo has guardado. Guarda la corrección (abajo, en «Líneas») antes de aprobar: si no, se aprueba lo de antes.
        </span>
      ) : null}
    </p>
  );
}
