"use client";

// La invitación y la contraseña nueva. Lee el enlace del fragmento una vez, lo quita de la dirección (para que no
// quede en el historial) y pregunta al servidor qué enlace es. La contraseña se crea una sola vez, con «Mostrar» y la
// regla de 8 caracteres; la invitación pide además «Leí cómo se usan mis datos» (texto en borrador, D35).
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { crearContrasena, leer, type EnlaceEnPantalla, type EstadoDelEnlace } from "@/app/entrar/acciones";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { AvisoDeIngreso } from "./aviso";
import { CampoContrasena } from "./campo-contrasena";

const INICIAL: EstadoDelEnlace = { tipo: "inicial" };

function NoSirve() {
  return (
    <>
      <h1 className="text-2xl font-semibold text-balance">Este enlace ya no sirve</h1>
      <AvisoDeIngreso tipo="atencion" titulo="El enlace venció o ya se usó.">
        Los enlaces sirven una sola vez y duran 24 horas. Pídele a la dueña uno nuevo.
      </AvisoDeIngreso>
      <Link href="/ingreso" className={cn(buttonVariants({ variant: "outline" }), "h-11 w-full")}>
        Ya tengo contraseña: ingresar
      </Link>
    </>
  );
}

// Se abrió /entrar sin el enlace (o se recargó la página después de leerlo): no se sabe si el enlace sirve.
function SinEnlace() {
  return (
    <>
      <h1 className="text-2xl font-semibold text-balance">Abre otra vez el enlace completo</h1>
      <AvisoDeIngreso tipo="info" titulo="Esta dirección no trae el enlace.">
        Abre otra vez el enlace que te mandó la dueña, tal como llegó. Si ya creaste tu contraseña, ingresa con ella.
      </AvisoDeIngreso>
      <Link href="/ingreso" className={cn(buttonVariants({ variant: "outline" }), "h-11 w-full")}>
        Ingresar
      </Link>
    </>
  );
}

function SinAcceso() {
  return (
    <>
      <h1 className="text-2xl font-semibold text-balance">No tienes acceso</h1>
      <AvisoDeIngreso tipo="info" titulo="La dueña te quitó el acceso.">
        Si crees que es un error, habla con ella: te lo puede devolver.
      </AvisoDeIngreso>
      <Link href="/ingreso" className={cn(buttonVariants({ variant: "outline" }), "h-11 w-full")}>
        Ingresar con otra cuenta
      </Link>
    </>
  );
}

export function AceptarEnlace() {
  const leidoDelFragmento = useRef<string | null>(null);
  const [enlace, setEnlace] = useState<string | null>(null);
  const [leido, setLeido] = useState<EnlaceEnPantalla | null>(null);
  const [estado, accion, enviando] = useActionState(crearContrasena, INICIAL);

  useEffect(() => {
    // El efecto puede correr dos veces (modo estricto de React): el enlace se toma del fragmento solo la primera.
    if (leidoDelFragmento.current === null) {
      leidoDelFragmento.current = window.location.hash.slice(1);
      window.history.replaceState(null, "", window.location.pathname);
    }
    const delFragmento = leidoDelFragmento.current;
    setEnlace(delFragmento);
    if (delFragmento === "") {
      setLeido({ tipo: "no-sirve" });
      return;
    }
    let vigente = true;
    leer(delFragmento)
      .then((r) => vigente && setLeido(r))
      .catch(() => vigente && setLeido({ tipo: "no-sirve" }));
    return () => {
      vigente = false;
    };
  }, []);

  if (estado.tipo === "no-sirve") return <NoSirve />;
  if (estado.tipo === "sin-acceso") return <SinAcceso />;
  if (!leido || enlace === null) {
    return (
      <>
        <h1 className="text-2xl font-semibold">Revisando tu enlace…</h1>
        <p role="status" className="text-sm text-muted-foreground">
          Un momento.
        </p>
        <noscript>
          <p>Para crear tu contraseña, activa JavaScript en el navegador.</p>
        </noscript>
      </>
    );
  }
  if (enlace === "") return <SinEnlace />;
  if (leido.tipo === "no-sirve") return <NoSirve />;
  if (leido.tipo === "sin-acceso") return <SinAcceso />;

  const invitacion = leido.enlace === "invitacion";
  return (
    <>
      <h1 className="text-2xl font-semibold text-balance">{invitacion ? `Te invitaron a ${leido.empresa}` : "Crea tu contraseña nueva"}</h1>
      <p>
        {invitacion ? (
          <>
            {leido.quienInvita ? `${leido.quienInvita} te invitó` : "Te invitaron"} como <b>{leido.rol}</b>
            {leido.sede ? (
              <>
                {" "}
                en <b>{leido.sede}</b>
              </>
            ) : null}
            . Crea tu contraseña para entrar.
          </>
        ) : (
          "La dueña te mandó este enlace para que crees una contraseña nueva. La anterior deja de servir."
        )}
      </p>
      {estado.tipo === "invalido" ? (
        <AvisoDeIngreso tipo="problema" titulo="Falta algo para entrar." vuelta={estado.vuelta} id="aviso-del-enlace">
          {estado.mensaje}
        </AvisoDeIngreso>
      ) : null}
      {estado.tipo === "error" ? (
        <AvisoDeIngreso tipo="problema" titulo="No se pudo crear la contraseña.">
          Puede ser la conexión. Vuelve a intentarlo; si no funciona, pídele a la dueña un enlace nuevo.
        </AvisoDeIngreso>
      ) : null}
      <form action={accion} className="flex flex-col gap-4" aria-busy={enviando} onSubmit={(e) => enviando && e.preventDefault()}>
        <input type="hidden" name="enlace" value={enlace} />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="correo-del-enlace">Tu correo</Label>
          <Input id="correo-del-enlace" name="correo" type="email" autoComplete="username" value={leido.correo} readOnly className="h-11" />
        </div>
        <CampoContrasena
          nombre="contrasena"
          etiqueta={invitacion ? "Crea tu contraseña" : "Tu contraseña nueva"}
          autocompletar="new-password"
          minimo={8}
          ayuda="Mínimo 8 caracteres. Puedes pegarla desde tu gestor de contraseñas."
          invalido={estado.tipo === "invalido" && estado.campo === "contrasena"}
          describe={estado.tipo === "invalido" && estado.campo === "contrasena" ? "aviso-del-enlace" : undefined}
        />
        {invitacion ? (
          <>
            <details className="group rounded-xl border border-border bg-card">
              <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 text-sm font-medium">
                <span>Cómo usamos tus datos</span>
                <ChevronDown aria-hidden="true" className="ml-auto size-4 shrink-0 motion-safe:transition-transform group-open:rotate-180" />
              </summary>
              <div className="flex flex-col gap-2 border-t border-border px-3 py-2 text-sm">
                <p className="text-muted-foreground">Texto en borrador, sin revisión legal.</p>
                <p>
                  {leido.empresa} guarda tu nombre, tu correo y lo que haces en la plataforma para llevar la contabilidad de las sedes. Lo ven la dueña y quienes ella autorice. No lo
                  vendemos ni lo usamos para otra cosa. Puedes pedir que lo corrijamos escribiendo a la dueña.
                </p>
              </div>
            </details>
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                name="aviso"
                value="si"
                required
                aria-invalid={(estado.tipo === "invalido" && estado.campo === "aviso") || undefined}
                aria-describedby={estado.tipo === "invalido" && estado.campo === "aviso" ? "aviso-del-enlace" : undefined}
                className="size-5 accent-primary"
              />
              <span>Leí cómo se usan mis datos</span>
            </label>
          </>
        ) : null}
        <Button type="submit" className="h-11 w-full" aria-disabled={enviando || undefined}>
          {enviando ? "Creando tu contraseña…" : invitacion ? "Crear mi contraseña y entrar" : "Guardar y entrar"}
        </Button>
      </form>
    </>
  );
}
