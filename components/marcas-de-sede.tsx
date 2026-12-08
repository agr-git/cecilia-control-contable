import { cn } from "@/lib/utils";
import type { TonoDeVeredicto } from "@/nucleo/veredicto";

// R49 · Las siete marcas de una sede, con el color de cada parte (nucleo/panel.ts, marcasDeSede). Decorativas: el
// estado ya está en palabras. R50 las sacó de app/(privado)/panel/page.tsx para usarlas también en «Cierre por sede».
const COLOR_DE_MARCA: Record<TonoDeVeredicto, string> = {
  bien: "bg-success-foreground",
  problema: "bg-destructive",
  atencion: "bg-warning-border", // la maqueta: ámbar claro; decorativa, el estado ya está en palabras
  revisar: "bg-revisar-foreground",
  transito: "bg-muted-foreground/45",
};

export function Marcas({ tonos, className }: { tonos: readonly TonoDeVeredicto[]; className?: string }) {
  return (
    <span aria-hidden="true" data-marcas="" className={cn("flex basis-full gap-[3px]", className)}>
      {tonos.map((t, i) => (
        <span key={i} data-tono={t} className={cn("h-[5px] flex-1 rounded-full", COLOR_DE_MARCA[t])} />
      ))}
    </span>
  );
}
