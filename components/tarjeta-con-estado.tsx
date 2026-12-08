import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Estado, type TipoDeEstado } from "@/components/estado";
import { cn } from "@/lib/utils";

// R48 · Tarjeta con estado (reglas 4 y 6): cabecera con nombre, píldora de estado (la de components/estado.tsx), una
// cifra en negrilla de 14 o 16 px (no la plantilla del número grande que prohíbe DESIGN.md) y flecha para plegar lo
// demás. Lo plegado llega en el HTML del servidor. Sin nada que plegar, es una tarjeta quieta.
export function TarjetaConEstado({
  nombre,
  estado,
  cifra,
  detalle,
  abierta = false,
  className,
  children,
}: {
  nombre: ReactNode;
  estado: { tipo: TipoDeEstado; texto: ReactNode };
  cifra?: { etiqueta?: ReactNode; valor: ReactNode };
  /** Una línea corta bajo el nombre («Falta: Caja, Nómina y 5 más»). */
  detalle?: ReactNode;
  abierta?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const cabeza = (
    <>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-base font-semibold">{nombre}</span>
          <Estado tipo={estado.tipo}>{estado.texto}</Estado>
        </span>
        {detalle ? <span className="text-sm text-muted-foreground">{detalle}</span> : null}
      </span>
      {cifra ? (
        <span className="flex flex-col items-end text-right">
          {cifra.etiqueta ? <span className="text-xs text-muted-foreground">{cifra.etiqueta}</span> : null}
          <span className="text-base font-semibold tabular-nums">{cifra.valor}</span>
        </span>
      ) : null}
    </>
  );
  if (!children) return <div className={cn("flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3", className)}>{cabeza}</div>;
  return (
    <details open={abierta} className={cn("group/tarjeta rounded-xl border border-border bg-card", className)}>
      <summary className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-4 py-3 hover:bg-accent">
        {cabeza}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-open/tarjeta:rotate-180" />
      </summary>
      <div className="flex flex-col gap-2.5 border-t border-border px-4 py-3">{children}</div>
    </details>
  );
}
