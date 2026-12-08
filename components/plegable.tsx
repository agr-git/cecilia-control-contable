import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

// R48 · Plegable con resumen: un <details> nativo con título, conteo o cifra en la cabecera y flecha. Lo de dentro
// llega en el HTML del servidor aunque esté cerrado (los recorridos leen las páginas sin JavaScript) y abre al tocar.
// Es el primer nivel de despliegue (regla 11): dentro puede haber un enlace a un panel, nunca otro plegable de capa.
export function Plegable({
  id,
  titulo,
  resumen,
  abierto = false,
  como: Titulo = "h2",
  idTitulo,
  className,
  children,
  ...datos
}: {
  /** El id del plegable, para abrirlo por ancla (R53: `#comentarios`, con AbrirPorAncla). */
  id?: string;
  titulo: ReactNode;
  resumen?: ReactNode;
  abierto?: boolean;
  como?: "h2" | "h3" | "span";
  /** El id del título, para un aria-labelledby de fuera (R49). */
  idTitulo?: string;
  className?: string;
  children: ReactNode;
  /** Marcas para las pruebas y las capturas (`data-saber`, …). */
  [dato: `data-${string}`]: string | undefined;
}) {
  return (
    <details {...datos} id={id} open={abierto} className={cn("group/plegable rounded-xl border border-border bg-card", className)}>
      <summary className="flex min-h-12 cursor-pointer flex-wrap items-center gap-x-2.5 rounded-xl px-4 py-2 hover:bg-accent md:flex-nowrap">
        <Titulo id={idTitulo} className="flex-1 text-base font-semibold">{titulo}</Titulo>
        {resumen ? <span className="order-3 basis-full text-[0.8125rem] text-muted-foreground tabular-nums md:order-none md:basis-auto md:text-sm">{resumen}</span> : null}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-open/plegable:rotate-180" />
      </summary>
      <div className="flex flex-col gap-2.5 border-t border-border px-4 py-3">{children}</div>
    </details>
  );
}
