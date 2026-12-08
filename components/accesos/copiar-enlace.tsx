"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { copiarEnlaceNuevo, type EstadoDelEnlace } from "@/app/(privado)/accesos/acciones";
import { EnlaceListo } from "./enlace-listo";

// R15 · «Copiar un enlace nuevo» y «Copiar un enlace nuevo para entrar» (DR-10): el enlace vuelve como estado de la
// acción y se muestra aquí una sola vez; no viaja en la dirección.
export function CopiarEnlace({ persona, texto, principal = false }: { persona: string; texto: string; principal?: boolean }) {
  const [estado, accion] = useActionState<EstadoDelEnlace, FormData>(copiarEnlaceNuevo, { tipo: "inicio" });
  if (estado.tipo === "listo") {
    return (
      <div className="flex w-full flex-col gap-2 rounded-lg border border-success-border bg-success px-4 py-3">
        <p className="text-sm font-medium text-success-foreground">Copia este enlace y mándaselo por WhatsApp. Vence en 24 horas y sirve una sola vez. El anterior ya no sirve.</p>
        <EnlaceListo enlace={estado.enlace} enfocar />
      </div>
    );
  }
  return (
    <form action={accion} className="flex flex-col gap-2">
      <input type="hidden" name="persona" value={persona} />
      <Boton texto={texto} principal={principal} />
      {estado.tipo === "error" ? (
        <p role="alert" className="text-sm text-destructive">
          {estado.mensaje}
        </p>
      ) : null}
    </form>
  );
}

function Boton({ texto, principal }: { texto: string; principal: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={principal ? "default" : "outline"} disabled={pending} aria-busy={pending || undefined} className="h-auto min-h-11 md:min-h-9 gap-2 whitespace-normal text-left">
      <Copy aria-hidden="true" />
      {pending ? "Creando el enlace…" : texto}
    </Button>
  );
}
