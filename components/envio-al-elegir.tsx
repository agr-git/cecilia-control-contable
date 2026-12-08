"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { LoaderCircle } from "lucide-react";

// Va dentro del formulario de carga. Con JavaScript, el archivo se envía apenas se elige (sin vista previa: decisión
// por omisión del 21/11/2026) y el botón «Enviar» sobra; sin JavaScript, el botón sigue ahí. Mientras se envía,
// lo dice en una región cortés, que aparece después de la acción.
export function EnvioAlElegir({ campo }: { campo: string }) {
  const ancla = useRef<HTMLSpanElement>(null);
  const { pending } = useFormStatus();
  const [listo, setListo] = useState(false);
  useEffect(() => {
    const forma = ancla.current?.closest("form");
    const entrada = document.getElementById(campo);
    if (!forma || !(entrada instanceof HTMLInputElement)) return;
    forma.dataset.directo = "1";
    setListo(true);
    const alElegir = (): void => {
      if (entrada.files && entrada.files.length > 0) forma.requestSubmit();
    };
    entrada.addEventListener("change", alElegir);
    return () => entrada.removeEventListener("change", alElegir);
  }, [campo]);
  return (
    <span ref={ancla} aria-live="polite" className="flex min-h-5 items-center justify-center gap-2 text-sm text-muted-foreground">
      {listo && pending ? (
        <>
          <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />
          Enviando el archivo…
        </>
      ) : null}
    </span>
  );
}
