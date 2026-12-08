"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, X } from "lucide-react";
import { cerrarAyudasAbiertas, cerrarPanelesAbiertos } from "@/components/capas";
import { cn } from "@/lib/utils";

// R48 · Panel lateral, que en el teléfono es hoja inferior (reglas 9 y 11). Es un <dialog> nativo, no el Dialog de
// Base UI: el de Base UI monta su contenido al abrir y en un portal, así que no llega en el HTML del servidor, y los
// recorridos leen las páginas sin JavaScript (docs/limpieza.md, «La forma de abrir los paneles»). showModal() da lo
// demás: foco atrapado (lo de fuera queda inerte), Escape cierra y el fondo se oscurece.
// Dos maneras de abrirlo:
// - Con su contenido ya en la página (formularios fijos, ayudas largas): <BotonDePanel panel="id">.
// - Por dirección (?panel=<clave>), para el detalle por fila: el servidor lo pinta abierto (`abierto`) y «Cerrar» es un
//   enlace a la misma pantalla sin ?panel (`cerrar`). El enlace que lo abre es <EnlaceAPanel>. Con JavaScript la
//   dirección cambia sin recargar; sin JavaScript es un enlace y el panel llega abierto.
// En escritorio, el detalle va a la derecha (440 px) y lo corto al centro (460 px, `variante="corto"`). En el teléfono
// todo sube desde abajo, hasta el 88 % del alto. Nunca una hoja sobre otra.

const abridores = new Map<string, HTMLElement>();

function devolverFoco(clave: string) {
  const guardado = abridores.get(clave);
  abridores.delete(clave);
  const destino = guardado?.isConnected ? guardado : document.querySelector<HTMLElement>(`[data-panel-abre="${CSS.escape(clave)}"]`);
  destino?.focus({ preventScroll: true });
}

export function Panel({
  id,
  titulo,
  subtitulo,
  pie,
  variante = "lado",
  abierto = false,
  cerrar,
  textoCerrar = "Cerrar",
  abridor,
  cuerpoEnfocable = false,
  className,
  children,
  ...datos
}: {
  id: string;
  titulo: ReactNode;
  subtitulo?: ReactNode;
  /** Una o dos acciones fijas abajo. */
  pie?: ReactNode;
  variante?: "lado" | "corto";
  /** Por dirección: el servidor lo pide abierto. */
  abierto?: boolean;
  /** Por dirección: la misma pantalla sin ?panel. */
  cerrar?: string;
  /** La palabra del botón de salir (R51: en Sedes, «Volver»; allí nunca se dice «cerrar», D116). */
  textoCerrar?: string;
  /** La clave del enlace que lo abrió (`data-panel-abre`), si no es el id (R52: un panel «documento» para todas las filas). */
  abridor?: string;
  /** El cuerpo recibe el foco con Tab: para un cuerpo de solo texto que puede desbordar (R52, los casos; axe, «scrollable-region-focusable»). */
  cuerpoEnfocable?: boolean;
  className?: string;
  children: ReactNode;
  /** Marcas para las pruebas y las capturas (`data-panel-parte`, …; R50). */
  [dato: `data-${string}`]: string | undefined;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const reabriendo = useRef(false);
  const enlaceCerrar = useRef<HTMLAnchorElement>(null);
  const porEnlace = useRef(false);
  const porDireccion = cerrar !== undefined;

  // Abierto por dirección: llega con `open` (se ve sin JavaScript) y aquí se vuelve modal.
  useEffect(() => {
    const d = ref.current;
    if (!d || !abierto) return;
    cerrarAyudasAbiertas();
    cerrarPanelesAbiertos(d);
    if (!d.matches(":modal")) {
      // close() avisa con «close» después, en otra tarea: ese aviso no es un cierre de la persona y se ignora.
      if (d.open) {
        reabriendo.current = true;
        d.close();
      }
      d.showModal();
    }
  }, [abierto]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const alCerrar = () => {
      if (reabriendo.current) {
        reabriendo.current = false;
        return;
      }
      // Cerrado con Escape o con un toque en el fondo: la dirección pierde ?panel por el mismo enlace de «Cerrar»
      // (navegación del lado del cliente, sin recargar).
      if (porDireccion && !porEnlace.current) enlaceCerrar.current?.click();
      porEnlace.current = false;
      devolverFoco(abridor ?? id);
    };
    d.addEventListener("close", alCerrar);
    return () => d.removeEventListener("close", alCerrar);
  }, [id, abridor, porDireccion]);

  // «Volver» lleva la flecha hacia atrás; la X es de «Cerrar» (R51).
  const IconoDeSalir = textoCerrar === "Cerrar" ? X : ChevronLeft;
  const botonCerrar = "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-[0.8125rem] text-muted-foreground hover:bg-accent hover:text-foreground md:min-h-9";
  return (
    <dialog
      {...datos}
      ref={ref}
      id={id}
      data-panel=""
      data-por-direccion={porDireccion ? "" : undefined}
      open={abierto || undefined}
      aria-labelledby={`${id}-titulo`}
      // Un toque en el fondo (fuera de la hoja) cierra.
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className={cn(
        "fixed inset-x-0 top-auto bottom-0 z-50 m-0 h-auto max-h-[88dvh] w-full max-w-full flex-col rounded-t-2xl border-0 bg-card p-0 text-card-foreground shadow-lg backdrop:bg-foreground/40 open:flex",
        variante === "lado"
          ? "md:inset-y-0 md:right-0 md:left-auto md:h-dvh md:max-h-dvh md:w-[440px] md:rounded-none"
          : "md:inset-0 md:m-auto md:h-fit md:max-h-[80dvh] md:w-[460px] md:rounded-2xl",
        className,
      )}
    >
      <header className="flex items-start gap-3 border-b border-border px-4 pt-4 pb-3">
        <h2 id={`${id}-titulo`} className="flex-1 text-base leading-snug font-semibold">
          {titulo}
          {subtitulo ? <span className="block text-xs font-medium text-muted-foreground">{subtitulo}</span> : null}
        </h2>
        {porDireccion ? (
          <Link
            ref={enlaceCerrar}
            href={cerrar}
            replace
            scroll={false}
            className={botonCerrar}
            onClick={() => {
              porEnlace.current = true;
              if (ref.current?.open) ref.current.close();
              else porEnlace.current = false;
            }}
          >
            <IconoDeSalir aria-hidden="true" className="size-4" />
            {textoCerrar}
          </Link>
        ) : (
          <button type="button" className={botonCerrar} onClick={() => ref.current?.close()}>
            <IconoDeSalir aria-hidden="true" className="size-4" />
            {textoCerrar}
          </button>
        )}
      </header>
      <div tabIndex={cuerpoEnfocable ? 0 : undefined} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-4 text-sm">
        {children}
      </div>
      {pie ? <footer className="flex flex-wrap gap-2 border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] *:flex-1">{pie}</footer> : null}
    </dialog>
  );
}

/** Abre un panel cuyo contenido ya está en la página. */
export function BotonDePanel({ panel, primario = false, className, children }: { panel: string; /** R62: el botón principal de la pantalla (`data-primario`). */ primario?: boolean; className?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-controls={panel}
      data-panel-abre={panel}
      data-primario={primario ? "" : undefined}
      className={className}
      onClick={(e) => {
        const d = document.getElementById(panel);
        if (!(d instanceof HTMLDialogElement)) return;
        cerrarAyudasAbiertas();
        cerrarPanelesAbiertos(d);
        abridores.set(panel, e.currentTarget);
        if (!d.open) d.showModal();
      }}
    >
      {children}
    </button>
  );
}

/** Abre un panel por dirección: un enlace a la misma pantalla con ?panel=<clave> (nucleo/direccion-de-panel.ts). */
export function EnlaceAPanel({ href, clave, className, children }: { href: string; clave: string; className?: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      data-panel-abre={clave}
      className={className}
      onClick={(e) => {
        abridores.set(clave, e.currentTarget);
      }}
    >
      {children}
    </Link>
  );
}
