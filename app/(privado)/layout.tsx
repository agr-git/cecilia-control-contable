import { Suspense, type ReactNode } from "react";
import { Eye, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Marco } from "@/components/marco/marco";
import { conNumeroEnInicio, navegacionDe } from "@/components/marco/navegacion";
import { leerMarco } from "@/lib/marco";
import { avisoDelEnlaceDeLaDuena } from "@/nucleo/ingreso";
import { avisoDelEnlaceVisto } from "./_aviso/acciones";
import { misPermisos, sesion } from "@/lib/sesion";
import { inicioDe, NOMBRE_ROL } from "@/nucleo/permisos";
import { salir } from "../ingreso/acciones";

function SaltarAlContenido() {
  return (
    <a
      href="#contenido"
      className="sr-only z-50 rounded-lg border border-border bg-background px-4 text-sm font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:flex focus:h-11 focus:items-center"
    >
      Saltar al contenido
    </a>
  );
}

function AvisoDelEnlace({ enlace, titulo, texto }: { enlace: string; titulo: string; texto: string }) {
  return (
    <div role="status" className="border-b border-warning-border bg-warning text-warning-foreground print:hidden">
      <div className="mx-auto flex w-full max-w-[75rem] flex-wrap items-center justify-between gap-2 px-4 py-2">
        <p className="flex items-start gap-2 text-sm">
          <KeyRound aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            <span className="font-semibold">{titulo}.</span> <span className="text-foreground">{texto}</span>
          </span>
        </p>
        <form action={avisoDelEnlaceVisto}>
          <input type="hidden" name="enlace" value={enlace} />
          <Button type="submit" variant="outline">Entendido</Button>
        </form>
      </div>
    </div>
  );
}

async function MarcoConSesion({ children }: { children: ReactNode }) {
  const { cliente, perfil, vista } = await sesion();
  const nombre = perfil.nombre.trim();
  // El saludo usa el nombre de pila; con tres palabras o más, las dos primeras («Luz Dary Henao» → «Luz Dary»).
  const palabras = nombre.replace(/\s*\(.*\)\s*$/, "").split(/\s+/);
  const corto = (palabras.length >= 3 ? palabras.slice(0, 2) : palabras.slice(0, 1)).join(" ") || nombre;
  // R46: la sede, lo que le toca a la dueña, el aviso del enlace y los permisos, en una sola vuelta (lib/marco.ts).
  const { nombreSede, numero, aviso, permisos } = await leerMarco(cliente, perfil, vista !== null, misPermisos);
  const iniciales = palabras.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
  // En el bloque de la barra, el nombre sin lo que va entre paréntesis: el rol y la sede van debajo.
  const persona = { nombre: palabras.join(" ") || nombre, corto, iniciales, detalle: nombreSede ? `${NOMBRE_ROL[perfil.rol]} · ${nombreSede}` : NOMBRE_ROL[perfil.rol] };
  return (
    <>
      {vista ? (
        // La dueña está mirando como otra persona: se dice arriba de todo, en cada pantalla, y cómo volver.
        <div className="border-b border-warning-border bg-warning text-warning-foreground print:hidden">
          <div className="mx-auto flex w-full max-w-[75rem] flex-wrap items-center justify-between gap-2 px-4 py-2">
            <p className="flex items-start gap-2 text-sm">
              <Eye aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>
                <span className="font-semibold">Estás viendo la plataforma como {perfil.nombre}.</span> <span className="text-foreground">Ves lo mismo que esa persona, con sus permisos. En esta vista no se puede actuar: ningún botón guarda nada. Quedó en la bitácora.</span>
              </span>
            </p>
            <form action="/accesos/vista" method="post">
              <input type="hidden" name="que" value="salir" />
              <Button type="submit">Volver a ser tú</Button>
            </form>
          </div>
        </div>
      ) : null}
      {aviso ? <AvisoDelEnlace enlace={aviso.enlace_id} {...avisoDelEnlaceDeLaDuena({ quien: aviso.quien, usadoEn: aviso.usado_en })} /> : null}
      <Marco nav={conNumeroEnInicio(navegacionDe(perfil.rol, { sede: nombreSede, permisos }), inicioDe(perfil.rol), numero)} persona={persona} inicio={inicioDe(perfil.rol)} salir={salir}>
        {children}
      </Marco>
    </>
  );
}

// Las props se tipan a mano: el tipo global LayoutProps solo existe después de `next typegen`.
export default function MarcoPrivado({ children }: { children: ReactNode }) {
  return (
    <>
      <SaltarAlContenido />
      <Suspense fallback={<p className="p-8 text-sm text-muted-foreground">Cargando…</p>}>
        <MarcoConSesion>{children}</MarcoConSesion>
      </Suspense>
    </>
  );
}
