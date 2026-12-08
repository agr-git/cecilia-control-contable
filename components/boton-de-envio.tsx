"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

// R16: un botón de formulario que no se puede oprimir dos veces mientras la acción corre (un segundo envío borraría el
// «Deshacer» del primero). Sin JavaScript, el formulario se envía igual.
export function BotonDeEnvio({ children, enEspera, ...props }: ComponentProps<typeof Button> & { enEspera: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" aria-disabled={pending || undefined} disabled={pending} {...props}>
      {pending ? enEspera : children}
    </Button>
  );
}

// R46: para un formulario con varios botones de enviar que comparten el campo «grupo» (la Bandeja). Mientras la acción
// corre, todos quedan quietos y solo el oprimido dice que está en espera («Aprobando…»): antes, de 0,5 a 1,3 s sin
// ninguna señal (docs/velocidad.md). React manda el botón oprimido en el FormData (new FormData(form, submitter)).
// No se deshabilita (un botón deshabilitado pierde el foco y quien usa teclado o lector de pantalla queda en la página):
// queda con aria-disabled y un segundo clic no envía otra vez, como en BotonDeEnvio.
export function BotonDeGrupo({ children, enEspera, grupo, onClick, ...props }: Omit<ComponentProps<typeof Button>, "name" | "value"> & { enEspera: string; grupo?: string }) {
  const { pending, data } = useFormStatus();
  const oprimido = pending && (data?.get("grupo") ?? null) === (grupo ?? null);
  return (
    <Button
      type="submit"
      {...(grupo !== undefined ? { name: "grupo", value: grupo } : {})}
      aria-disabled={pending || undefined}
      onClick={(evento) => {
        if (pending) evento.preventDefault();
        else onClick?.(evento);
      }}
      {...props}
    >
      {oprimido ? enEspera : children}
    </Button>
  );
}
