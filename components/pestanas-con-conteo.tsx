import Link from "next/link";
import { cn } from "@/lib/utils";

// R48 · Pestañas con conteo: fichas con nombre y número, que son enlaces (?vista=, ?pestana=: los parámetros que ya
// usa cada pantalla), así funcionan sin JavaScript y se pueden guardar. En el teléfono deslizan de lado sin desbordar
// la página. `n: null` es una pestaña sin número («Todos»).
export type Pestana = { clave: string; nombre: string; n: number | null; href: string };

// R52: `envolver` hace que las fichas pasen a otra línea también en el teléfono (la maqueta de la bandeja, `.chips`):
// así las cinco se ven sin deslizar.
export function PestanasConConteo({ etiqueta, pestanas, actual, envolver = false, className }: { etiqueta: string; pestanas: readonly Pestana[]; actual: string; envolver?: boolean; className?: string }) {
  return (
    <nav aria-label={etiqueta} className={cn(envolver ? null : "-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0", className)}>
      <ul className={cn("flex gap-2", envolver ? "flex-wrap" : "w-max md:w-auto md:flex-wrap")}>
        {pestanas.map((p) => {
          const elegida = p.clave === actual;
          return (
            <li key={p.clave}>
              <Link
                href={p.href}
                scroll={false}
                aria-current={elegida ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-[0.8125rem] whitespace-nowrap md:min-h-9",
                  elegida ? "border-input bg-muted font-semibold text-foreground shadow-[inset_0_-3px_0_var(--primary)]" : "border-border bg-card text-muted-foreground hover:border-primary hover:text-foreground",
                )}
              >
                {p.nombre}
                {p.n === null ? null : <b className="font-semibold text-foreground tabular-nums">{p.n}</b>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
