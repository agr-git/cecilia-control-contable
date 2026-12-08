import Link from "next/link";
import { ChevronDown, Footprints } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Paso } from "@/nucleo/ayuda";

// Primer uso guiado: los primeros pasos del rol, uno a la vez, sobre su pantalla de inicio. Es una franja de una
// línea que acompaña sin tapar el trabajo (auditoría M3; decisión por omisión del 21/11/2026): se abre al tocarla, o
// ya abierta si la persona viene de «Paso siguiente». Aparece hasta que oprime «Entendido», y se vuelve a abrir
// desde la ayuda. Funciona sin JavaScript: cada paso es un enlace.
export function PrimerUso({
  pasos,
  paso,
  ruta,
  terminar,
  abierta = false,
}: {
  pasos: readonly Paso[];
  paso: number;
  ruta: string;
  terminar: (formulario: FormData) => Promise<void>;
  abierta?: boolean;
}) {
  if (pasos.length === 0) return null;
  const k = Math.min(Math.max(1, Number.isInteger(paso) ? paso : 1), pasos.length);
  const actual = pasos[k - 1];
  if (!actual) return null;
  return (
    <details open={abierta} className="group rounded-xl border border-border bg-card">
      <summary className="flex min-h-11 items-center gap-2 px-3 py-2 text-sm">
        <Footprints aria-hidden="true" className="size-4 shrink-0 text-primary" />
        <span className="font-medium">
          Tus primeros pasos · paso {k} de {pasos.length}
        </span>
        <span className="ml-auto flex items-center gap-1 text-muted-foreground">
          <span className="group-open:hidden">Ver el paso</span>
          <span className="hidden group-open:inline">Plegar</span>
          <ChevronDown aria-hidden="true" className="size-4 motion-safe:transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <div className="flex flex-col gap-3 border-t border-border px-3 pt-3 pb-3">
        <p className="max-w-prose text-sm">{actual.que}</p>
        <div className="flex flex-wrap gap-2">
          {actual.ruta && actual.ruta !== ruta ? (
            <Link href={actual.ruta} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Ir a {actual.pantalla ?? "la pantalla"}
            </Link>
          ) : null}
          {k > 1 ? (
            <Link href={`${ruta}?guia=${k - 1}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Paso anterior
            </Link>
          ) : null}
          {k < pasos.length ? (
            <Link href={`${ruta}?guia=${k + 1}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Paso siguiente
            </Link>
          ) : null}
          <form action={terminar}>
            <Button type="submit" variant="ghost" size="sm">
              Entendido, no mostrar más
            </Button>
          </form>
        </div>
        <p className="text-xs text-muted-foreground">Se vuelven a abrir desde «Ayuda».</p>
      </div>
    </details>
  );
}
