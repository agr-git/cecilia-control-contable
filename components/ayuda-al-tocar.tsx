"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { X } from "lucide-react";
import { cerrarAyudasAbiertas } from "@/components/capas";
import { cn } from "@/lib/utils";

// R48 · La explicación va en un «?» que se abre al tocar (regla 3). Es un <details> nativo: su texto llega en el HTML
// del servidor (los recorridos lo leen sin JavaScript), abre al tocar o con Enter, nunca con hover, y funciona sin
// JavaScript. Con JavaScript: en el teléfono sube desde abajo y en escritorio sale al centro (regla 11), con fondo;
// Escape, «Cerrar» o un toque fuera lo cierran y el foco vuelve al «?»; abrir uno cierra los demás.
// Dentro de un panel no abre otra capa (`enSitio`): es un «Ver más» que se despliega en el sitio.
// Nada necesario para decidir va aquí: solo la explicación.
const sinSuscripcion = () => () => {};

export function AyudaAlTocar({ titulo, enSitio = false, className, children }: { titulo: string; enSitio?: boolean; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  // Con JavaScript ya en marcha: el fondo y «Cerrar» solo sirven entonces (sin JavaScript, el «?» se cierra tocándolo).
  const listo = useSyncExternalStore(sinSuscripcion, () => true, () => false);

  useEffect(() => {
    if (enSitio) return;
    const d = ref.current;
    if (!d) return;
    const resumen = d.querySelector("summary");
    const alCambiar = () => {
      if (!d.open) return;
      cerrarAyudasAbiertas(d);
      d.querySelector<HTMLElement>("[data-cerrar-ayuda]")?.focus({ preventScroll: true });
    };
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !d.open) return;
      e.preventDefault();
      d.open = false;
      resumen?.focus({ preventScroll: true });
    };
    d.addEventListener("toggle", alCambiar);
    document.addEventListener("keydown", alTeclear);
    return () => {
      d.removeEventListener("toggle", alCambiar);
      document.removeEventListener("keydown", alTeclear);
    };
  }, [enSitio]);

  const cerrar = () => {
    const d = ref.current;
    if (!d) return;
    d.open = false;
    d.querySelector("summary")?.focus({ preventScroll: true });
  };

  if (enSitio) {
    return (
      <details className={cn("group/vermas", className)}>
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary underline underline-offset-4 md:min-h-6">
          <span className="group-open/vermas:hidden">Ver más</span>
          <span className="hidden group-open/vermas:inline">Ver menos</span>
          <span className="sr-only">: {titulo}</span>
        </summary>
        <div className="flex flex-col gap-2 pt-2 text-sm">{children}</div>
      </details>
    );
  }

  return (
    <details ref={ref} data-capa="" className={cn("group/q inline-block align-middle", className)}>
      <summary
        aria-label={`Qué es esto: ${titulo}`}
        className="relative inline-grid size-6 cursor-pointer place-items-center rounded-full border border-input bg-card text-[0.8125rem] leading-none font-bold text-muted-foreground after:absolute after:-inset-2.5 after:content-[''] hover:border-primary hover:text-primary group-open/q:border-primary group-open/q:text-primary"
      >
        ?
      </summary>
      {/* El fondo: un toque fuera cierra. Con teclado, Escape o «Cerrar». */}
      {listo ? <div aria-hidden="true" onClick={cerrar} className="fixed inset-0 z-40 bg-foreground/40" /> : null}
      <div
        role="note"
        aria-label={titulo}
        className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-2xl bg-card text-card-foreground shadow-lg md:inset-auto md:top-1/2 md:left-1/2 md:max-h-[80dvh] md:w-[460px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl"
      >
        <div className="flex items-start gap-3 border-b border-border px-4 pt-4 pb-3">
          <p className="flex-1 text-base leading-snug font-semibold">{titulo}</p>
          {listo ? (
            <button
              type="button"
              data-cerrar-ayuda=""
              onClick={cerrar}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-[0.8125rem] text-muted-foreground md:min-h-9"
            >
              <X aria-hidden="true" className="size-4" />
              Cerrar
            </button>
          ) : null}
        </div>
        <div className="flex flex-col gap-3 overflow-y-auto overscroll-contain px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-sm">{children}</div>
      </div>
    </details>
  );
}
