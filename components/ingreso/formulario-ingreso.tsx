"use client";

// Ingresar con correo y contraseña (DR-10, S9). El error no dice qué campo falló. Con 5 intentos fallidos en 15
// minutos, la cuenta espera 15 minutos (nucleo/ingreso.ts). Funciona también sin JavaScript (acción del servidor).
import Link from "next/link";
import { useActionState, useId } from "react";
import { ingresar, type EstadoDelIngreso } from "@/app/ingreso/acciones";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { AvisoDeIngreso } from "./aviso";
import { CampoContrasena } from "./campo-contrasena";

const INICIAL: EstadoDelIngreso = { tipo: "inicial" };

export function FormularioDeIngreso({ volver, correoInicial = "" }: { volver: string | null; correoInicial?: string }) {
  const [estado, accion, enviando] = useActionState(ingresar, INICIAL);
  const idCorreo = useId();
  const idAviso = useId();

  if (estado.tipo === "intentos") {
    return (
      <div className="flex flex-col gap-4">
        <AvisoDeIngreso tipo="atencion" titulo="Hiciste 5 intentos." vuelta={estado.vuelta}>
          Por seguridad, espera 15 minutos o pídele a la dueña un enlace nuevo.
        </AvisoDeIngreso>
        <Link href="/ingreso?vista=olvide" className={cn(buttonVariants({ variant: "outline" }), "h-11 w-full")}>
          No recuerdo mi contraseña
        </Link>
      </div>
    );
  }

  const correo = estado.tipo === "no-coinciden" || estado.tipo === "error" ? estado.correo : correoInicial;
  const noCoinciden = estado.tipo === "no-coinciden";
  return (
    <div className="flex flex-col gap-4">
      {noCoinciden ? (
        <AvisoDeIngreso tipo="problema" titulo="El correo o la contraseña no coinciden." vuelta={estado.vuelta} id={idAviso}>
          Revisa los dos y vuelve a intentarlo.{" "}
          {estado.quedan === 1 ? "Te queda 1 intento antes de esperar 15 minutos." : `Te quedan ${estado.quedan} intentos antes de esperar 15 minutos.`}
        </AvisoDeIngreso>
      ) : null}
      {estado.tipo === "error" ? (
        <AvisoDeIngreso tipo="problema" titulo="No se pudo ingresar." vuelta={estado.vuelta} id={idAviso}>
          Puede ser la conexión. Vuelve a intentarlo en un momento.
        </AvisoDeIngreso>
      ) : null}
      <form
        action={accion}
        className="flex flex-col gap-4"
        aria-busy={enviando}
        onSubmit={(e) => {
          // Sin `disabled`: el botón conserva el foco mientras envía; un segundo envío se ignora.
          if (enviando) e.preventDefault();
        }}
      >
        {volver ? <input type="hidden" name="volver" value={volver} /> : null}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={idCorreo}>Correo</Label>
          <Input
            id={idCorreo}
            name="correo"
            type="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={320}
            defaultValue={correo}
            aria-invalid={noCoinciden || undefined}
            aria-describedby={noCoinciden || estado.tipo === "error" ? idAviso : undefined}
            className="h-11"
          />
        </div>
        <CampoContrasena nombre="contrasena" etiqueta="Contraseña" autocompletar="current-password" invalido={noCoinciden} describe={noCoinciden || estado.tipo === "error" ? idAviso : undefined} />
        <Button type="submit" className="h-11 w-full" aria-disabled={enviando || undefined}>
          {enviando ? "Ingresando…" : "Ingresar"}
        </Button>
        <span className="sr-only" role="status">
          {enviando ? "Ingresando…" : ""}
        </span>
      </form>
      <Link href="/ingreso?vista=olvide" className="inline-flex min-h-11 items-center self-start text-sm font-medium text-primary underline underline-offset-4 hover:no-underline md:min-h-6">
        ¿Olvidaste tu contraseña?
      </Link>
    </div>
  );
}
