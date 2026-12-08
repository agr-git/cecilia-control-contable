// R14 · Ingresar (DR-10, DR-17; maqueta «Ingresar»): correo y contraseña; «¿Olvidaste tu contraseña?»; sin acceso;
// sesión vencida que vuelve a donde estaba (S10). R22: se fueron los botones por persona (S8, DR-14): en pruebas también se
// entra con correo y contraseña, como en la vida real (D112 [S]).
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AvisoDeIngreso } from "@/components/ingreso/aviso";
import { FormularioDeIngreso } from "@/components/ingreso/formulario-ingreso";
import { Identidad } from "@/components/ingreso/identidad";
import { navegacionDe, tituloDe } from "@/components/marco/navegacion";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CORREO_DE_SOPORTE } from "@/nucleo/ingreso";
import { volverSeguro } from "@/nucleo/volver";

export const metadata = { title: "Ingresar" };

type Parametros = Promise<Record<string, string | string[] | undefined>>;

// D90 (Alejo, 24/11/2026): el contacto de soporte para la dueña (DR-10) está en nucleo/ingreso.ts.
const SOPORTE = CORREO_DE_SOPORTE;

// El nombre de la pantalla a la que se vuelve, como lo dice el menú.
function nombreDePantalla(volver: string): string {
  const [ruta = volver, busqueda = ""] = volver.split("?");
  const nombre = tituloDe(navegacionDe("dueno"), ruta, busqueda ? `?${busqueda}` : "");
  if (ruta.startsWith("/documentos/")) return "el documento que tenías abierto";
  return nombre === "Restaurantes Cecilia" ? "la pantalla donde estabas" : nombre;
}

// R22 (D90): nunca «Te enviamos un correo». En el entorno de pruebas los correos son .test y no reciben nada: la
// pantalla lo dice.
function Olvide({ enPruebas }: { enPruebas: boolean }) {
  return (
    <>
      <h1 className="text-2xl font-semibold text-balance">¿Olvidaste tu contraseña?</h1>
      <p>
        Pídele a la dueña un enlace nuevo para entrar. Ella lo copia desde «Personas y accesos» y te lo manda, por ejemplo por WhatsApp. El enlace sirve una sola vez y vence en 24 horas.
      </p>
      {enPruebas ? <p className="text-sm text-muted-foreground">En la versión de prueba no se envía ningún correo: las cuentas son ficticias.</p> : null}
      <details className="group rounded-xl border border-border bg-card">
        <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 text-sm font-medium">
          <span>¿Y si la que olvidó es la dueña?</span>
          <ChevronDown aria-hidden="true" className="ml-auto size-4 shrink-0 motion-safe:transition-transform group-open:rotate-180" />
        </summary>
        <p className="border-t border-border px-3 py-2 text-sm">
          Escríbele a soporte, a <span className="font-medium break-all">{SOPORTE}</span>. Te genera el enlace después de comprobar quién eres.
        </p>
      </details>
      <Link href="/ingreso" className={cn(buttonVariants({ variant: "outline" }), "h-11 w-full")}>
        Volver a ingresar
      </Link>
    </>
  );
}

function SinAcceso() {
  return (
    <>
      <h1 className="text-2xl font-semibold text-balance">No tienes acceso</h1>
      <AvisoDeIngreso tipo="info" titulo="La dueña te quitó el acceso, o tu usuario no está activo." enfocar={false}>
        Lo que hiciste sigue guardado. Si crees que es un error, habla con la dueña: ella te lo puede devolver.
      </AvisoDeIngreso>
      <Link href="/ingreso" className={cn(buttonVariants({ variant: "outline" }), "h-11 w-full")}>
        Ingresar con otra cuenta
      </Link>
    </>
  );
}

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const parametros = await searchParams;
  const motivo = typeof parametros.motivo === "string" ? parametros.motivo : "";
  const volver = volverSeguro(parametros.volver);
  if (parametros.vista === "olvide") return <Olvide enPruebas={process.env.ENTORNO === "pruebas"} />;
  if (motivo === "sin-acceso") return <SinAcceso />;
  const vencida = motivo === "sesion-vencida";
  return (
    <>
      <h1 className="text-2xl font-semibold text-balance">{vencida ? "Ingresa otra vez" : "Ingresar"}</h1>
      {vencida ? (
        <AvisoDeIngreso tipo="info" titulo="Tu sesión se cerró porque pasó mucho tiempo sin uso." enfocar={false}>
          {volver ? `Al ingresar vuelves a ${nombreDePantalla(volver)}.` : "Al ingresar vuelves a tu inicio."}
        </AvisoDeIngreso>
      ) : null}
      <FormularioDeIngreso volver={volver} />
    </>
  );
}

export default function Ingreso({ searchParams }: { searchParams: Parametros }) {
  return (
    <div className="grid min-h-dvh flex-1 grid-rows-[auto_1fr] md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:grid-rows-1">
      <Identidad />
      <main id="contenido" className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-4 py-8">
        <Suspense fallback={<h1 className="text-2xl font-semibold">Ingresar</h1>}>
          <Contenido searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}
