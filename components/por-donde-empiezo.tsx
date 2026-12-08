"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { Check, ChevronRight, Compass, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { avanceDePasos, type PasoDeLaGuia } from "@/nucleo/por-donde-empiezo";

// R48 · «Por dónde empiezo» (regla 10): tres pasos que son enlaces al lugar real, su avance («1 de 3»), sus marcas y
// «Cerrar». Vive en el Inicio, no manda a Ayuda. Cómo se marca cada paso (D169, supuesto A): `hecho` lo deduce quien
// llama de los datos que ya lee; con `seMarcaAlVisitar`, el paso también se marca al tocarlo, y eso se guarda en el
// navegador de la persona (se pierde al cambiar de aparato). «Cerrar» es el formulario de `cerrar` (marcarPrimerUso);
// se reabre con lo que ya existe (repetirPrimerUso, desde Ayuda).
const llave = (guia: string) => `por-donde-empiezo:${guia}`;

function leerCrudo(guia: string): string {
  try {
    return window.localStorage.getItem(llave(guia)) ?? "[]";
  } catch {
    return "[]";
  }
}

function comoLista(crudo: string): string[] {
  try {
    const v: unknown = JSON.parse(crudo);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function suscribir(avisar: () => void) {
  window.addEventListener("storage", avisar);
  return () => window.removeEventListener("storage", avisar);
}

export function PorDondeEmpiezo({
  pasos,
  cerrar,
  guia = "inicio",
  seMarcaAlVisitar = false,
  className,
}: {
  pasos: readonly PasoDeLaGuia[];
  cerrar: (formulario: FormData) => void | Promise<void>;
  /** El nombre con que se guardan las visitas en el navegador (uno por rol). */
  guia?: string;
  seMarcaAlVisitar?: boolean;
  className?: string;
}) {
  // Lo del navegador solo se lee después de hidratar: el servidor pinta lo que dicen los datos.
  const crudo = useSyncExternalStore(suscribir, () => (seMarcaAlVisitar ? leerCrudo(guia) : "[]"), () => "[]");
  const visitados = comoLista(crudo);

  const marcados = pasos.map((p) => ({ ...p, hecho: p.hecho || (!p.soloConDatos && visitados.includes(p.href)) }));
  const { hechos, total, sigue, terminado } = avanceDePasos(marcados);
  const visitar = (href: string) => {
    if (!seMarcaAlVisitar) return;
    try {
      const ya = comoLista(leerCrudo(guia));
      if (!ya.includes(href)) window.localStorage.setItem(llave(guia), JSON.stringify([...ya, href]));
    } catch {
      // Sin almacenamiento local el paso no se marca: la guía sigue sirviendo.
    }
  };

  return (
    <section aria-label="Por dónde empiezo" className={cn("flex flex-col gap-2 rounded-xl border border-border bg-card px-4 py-3", className)}>
      <div className="flex items-center gap-2">
        <h2 className="flex flex-1 items-center gap-2 text-base font-semibold">
          <Compass aria-hidden="true" className="size-5 text-primary" />
          Por dónde empiezo
        </h2>
        <span className="text-xs font-semibold text-muted-foreground tabular-nums">
          {hechos} de {total}
        </span>
        <form action={cerrar}>
          <button type="submit" aria-label={terminado ? "Listo: cerrar la guía" : "Cerrar la guía"} className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-[0.8125rem] text-muted-foreground md:min-h-9">
            <X aria-hidden="true" className="size-4" />
            {terminado ? "Listo" : "Cerrar"}
          </button>
        </form>
      </div>
      <ol className="flex flex-col gap-0.5 md:flex-row md:gap-2">
        {marcados.map((p, i) => (
          <li key={p.href} className="md:flex-1">
            <Link
              href={p.href}
              onClick={() => (p.soloConDatos ? undefined : visitar(p.href))}
              className={cn(
                "flex min-h-11 items-center gap-2.5 rounded-lg px-2 py-1 font-medium hover:bg-accent md:border md:border-border md:px-3",
                p.hecho && "text-muted-foreground",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full border text-xs font-bold tabular-nums",
                  p.hecho ? "border-success-border bg-success text-success-foreground" : i === sigue ? "border-primary bg-primary text-primary-foreground" : "border-input text-muted-foreground",
                )}
              >
                {p.hecho ? <Check className="size-3.5" /> : i + 1}
              </span>
              {p.titulo}
              {p.hecho ? <span className="sr-only"> (hecho)</span> : null}
              <ChevronRight aria-hidden="true" className="ml-auto size-4 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
