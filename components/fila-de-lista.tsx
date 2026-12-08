import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { BotonDePanel } from "@/components/panel";
import { cn } from "@/lib/utils";

// R48 · Filas de una línea (reglas 7 y 9). Tres variantes:
// - FilaDeLista: quién, cuánto, de dónde y por qué, con la acción a la derecha. En el teléfono el estado baja a una
//   segunda línea; en escritorio, todo en una.
// - FilaCambiar: «nombre, valor actual, Cambiar». «Cambiar» abre una hoja con un solo dato (por dirección).
// - FilaDeLectura: lo que no se puede cambiar, con contraste normal y sin controles grises.
// Van dentro de una lista (<ul className="divide-y">): cada una es un <li>. Si el valor es largo (un correo), baja a
// una segunda línea a la derecha en lugar de apretar el nombre. R51: el nombre guarda el 30 % (no el 45 %),
// para que «Nombre · Circunvalar · Cambiar» quepa en una línea a 390 px, como la maqueta.
export function FilaDeLista({
  quien,
  cuanto,
  deDonde,
  porque,
  estado,
  accion,
  className,
}: {
  quien: ReactNode;
  cuanto?: ReactNode;
  deDonde?: ReactNode;
  porque?: ReactNode;
  estado?: ReactNode;
  accion?: ReactNode;
  className?: string;
}) {
  // En el orden en que se lee (quién, cuánto, de dónde y por qué). En el teléfono: quién, cuánto y la acción arriba; de
  // dónde y por qué, y el estado, debajo. En escritorio, una línea.
  return (
    <li data-fila="" className={cn("flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 md:flex-nowrap", className)}>
      <span className="order-1 min-w-0 flex-1 truncate font-medium md:flex-none">{quien}</span>
      {cuanto ? <span className="order-2 font-semibold tabular-nums md:order-3">{cuanto}</span> : null}
      {deDonde || porque ? (
        <span className="order-4 basis-full truncate text-sm text-muted-foreground md:order-2 md:min-w-0 md:flex-1 md:basis-auto">
          {deDonde}
          {deDonde && porque ? " · " : null}
          {porque}
        </span>
      ) : null}
      {estado ? (
        <span data-estado="" className="order-5 basis-full md:order-4 md:basis-auto">
          {estado}
        </span>
      ) : null}
      {accion ? <span className="order-3 shrink-0 md:order-5">{accion}</span> : null}
    </li>
  );
}

export function FilaCambiar({ nombre, detalle, valor, href, clave, className }: { nombre: string; detalle?: ReactNode; valor: ReactNode; href: string; clave?: string; className?: string }) {
  return (
    // R55 (revisión): una sola línea también a 390 px con la letra nueva; el nombre se parte en dos si hace falta.
    <li data-fila="" className={cn("flex min-h-12 items-center gap-x-3 px-4 py-2", className)}>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium">{nombre}</span>
        {detalle ? <span className="text-xs text-muted-foreground"> {detalle}</span> : null}
      </span>{" "}
      <span className="ml-auto min-w-0 max-w-[60%] text-right font-semibold tabular-nums [overflow-wrap:anywhere]">{valor}</span>{" "}
      <Link href={href} scroll={false} data-panel-abre={clave ?? ""} className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-1 text-sm font-medium text-primary underline underline-offset-4 hover:bg-accent md:min-h-8">
        Cambiar<span className="sr-only">: {nombre}</span>
      </Link>
    </li>
  );
}

export function FilaDeLectura({ nombre, detalle, valor, ayuda, className }: { nombre: string; detalle?: ReactNode; valor: ReactNode; ayuda?: ReactNode; className?: string }) {
  return (
    <li data-fila="" className={cn("flex min-h-12 flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2", className)}>
      <div className="flex min-w-[30%] flex-1 flex-col">
        {/* R55: el «?» va junto al nombre (un <details>: por eso un <div> y no un <span>). */}
        <div className="flex items-center gap-1.5 font-medium">
          {nombre}
          {ayuda}
        </div>
        {detalle ? <span className="text-xs"> {detalle}</span> : null}
      </div>{" "}
      <span className="ml-auto text-right font-semibold tabular-nums [overflow-wrap:anywhere]">{valor}</span>
    </li>
  );
}

// R55 · Una fila que abre un panel que ya está en la página («Lo que puede y lo que no ›», «Nunca se aprueba solo · 5
// fijos ›»): toda la fila es el botón. El panel también se abre por dirección (?panel=…), sin JavaScript.
export function FilaQueAbre({ panel, nombre, detalle, valor, icono, className }: { panel: string; nombre: string; detalle?: ReactNode; valor?: ReactNode; icono?: ReactNode; className?: string }) {
  return (
    <li data-fila="" className={className}>
      <BotonDePanel panel={panel} className="flex min-h-12 w-full cursor-pointer items-center gap-x-3 px-4 py-2 text-left hover:bg-accent focus-visible:-outline-offset-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2 font-medium">
            {icono}
            {nombre}
          </span>
          {detalle ? <span className="text-xs text-muted-foreground"> {detalle}</span> : null}
        </span>{" "}
        {valor !== undefined ? <span className="shrink-0 text-right whitespace-nowrap text-muted-foreground tabular-nums">{valor}</span> : null}
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </BotonDePanel>
    </li>
  );
}

// R58 · Como FilaQueAbre, pero el valor (un resultado largo: «1 no cuadra · 2 sin planilla», «$ 4.512.300 · falta
// $ 312.000») baja a su propia línea si no cabe al lado del nombre, y el detalle parte un nombre de archivo sin espacios:
// en 320 px no desborda (el patrón de R57, reportes.tsx).
export function FilaQueAbreYParte({ panel, nombre, detalle, valor, icono, className }: { panel: string; nombre: string; detalle?: ReactNode; valor?: ReactNode; icono?: ReactNode; className?: string }) {
  return (
    <li data-fila="" className={className}>
      <BotonDePanel panel={panel} className="flex min-h-12 w-full cursor-pointer items-center gap-x-3 px-4 py-2 text-left hover:bg-accent focus-visible:-outline-offset-2">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className="flex min-w-0 flex-[1_1_10rem] flex-col">
            <span className="flex items-center gap-2 font-medium">
              {icono}
              {nombre}
            </span>
            {detalle ? <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]"> {detalle}</span> : null}
          </span>{" "}
          {valor !== undefined ? <span className="ml-auto min-w-0 text-right text-muted-foreground tabular-nums">{valor}</span> : null}
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </BotonDePanel>
    </li>
  );
}
