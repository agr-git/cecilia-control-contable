import type { ReactNode } from "react";
import { CalendarX, CircleCheck, CircleDot, Clock, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TonoDeVeredicto, Veredicto as DatosDelVeredicto } from "@/nucleo/veredicto";

// R48 · La frase de veredicto (regla 1): icono, frase en negrilla y complemento. La frase la arma nucleo/veredicto.ts.
// El icono lleva el color del estado; el texto, el normal (nunca solo color: la frase lo dice).
const ICONO: Record<TonoDeVeredicto, LucideIcon> = {
  bien: CircleCheck,
  problema: CalendarX,
  atencion: TriangleAlert,
  transito: Clock,
  revisar: CircleDot,
};
const COLOR: Record<TonoDeVeredicto, string> = {
  bien: "text-success-foreground",
  problema: "text-destructive",
  atencion: "text-warning-foreground",
  transito: "text-muted-foreground",
  revisar: "text-revisar-foreground",
};

export function Veredicto({ veredicto, icono, className, children }: { veredicto: DatosDelVeredicto; icono?: LucideIcon; className?: string; children?: ReactNode }) {
  const Icono = icono ?? ICONO[veredicto.tono];
  return (
    // Un <div> y no un <p>: el «?» que puede ir dentro es un <details>, que no cabe en un párrafo.
    <div className={cn("flex items-start gap-2 text-base leading-snug", className)}>
      <Icono aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0", COLOR[veredicto.tono])} />
      <span>
        <b className="font-semibold">{veredicto.frase}</b>
        {veredicto.complemento ? ` ${veredicto.complemento}` : null}
        {children ? <> {children}</> : null}
      </span>
    </div>
  );
}
