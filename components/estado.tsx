import type { ReactNode } from "react";
import { CalendarX, Check, CircleCheck, CircleDot, CircleHelp, CircleX, Clock, Lock, Sparkles, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// Vocabulario único de estados (DESIGN.md, «Estados del dominio»): color, icono y texto. Nunca solo color.
export type TipoDeEstado = "revisar" | "atencion" | "sugerido" | "bien" | "problema" | "transito";

export const ICONO: Record<string, LucideIcon> = {
  revisar: CircleDot,
  atencion: TriangleAlert,
  sugerido: Sparkles,
  bien: CircleCheck,
  problema: CircleX,
  transito: Clock,
  atrasado: CalendarX,
  cerrado: Lock,
  aprobado: Check,
  sinConfirmar: CircleHelp,
};

const TEXTO: Record<TipoDeEstado, string> = {
  revisar: "text-revisar-foreground",
  atencion: "text-warning-foreground",
  sugerido: "text-sugerido-foreground",
  bien: "text-success-foreground",
  problema: "text-destructive",
  transito: "text-muted-foreground",
};

// Píldora con fondo: para lo que pide atención o lo que le toca a quien mira. Es un span con clases cortas y no
// el Badge de shadcn: el cierre y la bandeja pintan cientos y el HTML crecía tanto que llegaba partido.
const PILDORA: Record<TipoDeEstado, string> = {
  revisar: "border-revisar-border bg-revisar text-revisar-foreground",
  atencion: "border-warning-border bg-warning text-warning-foreground",
  sugerido: "border-sugerido-border bg-sugerido text-sugerido-foreground",
  bien: "border-success-border bg-success text-success-foreground",
  problema: "border-destructive-border bg-destructive-surface text-destructive",
  transito: "border-border bg-muted text-muted-foreground",
};

export function Estado({ tipo, icono, children, className }: { tipo: TipoDeEstado; icono?: LucideIcon; children: ReactNode; className?: string }) {
  const Icono = icono ?? ICONO[tipo] ?? CircleDot;
  return (
    <span className={cn("inline-flex min-h-6 w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium", PILDORA[tipo], className)}>
      <Icono aria-hidden="true" className="size-3.5 shrink-0" />
      {children}
    </span>
  );
}

// Sin fondo: lo normal no se anuncia (Al día, En World Office, Aprobado, Cerrado). Icono y texto en su color.
export function EstadoQuieto({ tipo, icono, children, className }: { tipo: TipoDeEstado; icono?: LucideIcon; children: ReactNode; className?: string }) {
  const Icono = icono ?? ICONO[tipo] ?? CircleDot;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium", TEXTO[tipo], className)}>
      <Icono aria-hidden="true" className="size-3.5 shrink-0" />
      {children}
    </span>
  );
}

// El estado de un documento por su nombre en pantalla (tabla «Palabras en pantalla» del PRD).
export function tipoDeDocumento(estado: string): { tipo: TipoDeEstado; icono: LucideIcon; conFondo: boolean } {
  switch (estado) {
    case "en_revision":
      return { tipo: "revisar", icono: CircleDot, conFondo: true };
    case "aprobado":
      return { tipo: "transito", icono: Check, conFondo: false };
    case "en_cola":
      return { tipo: "transito", icono: Clock, conFondo: false };
    case "incierto":
      return { tipo: "atencion", icono: CircleHelp, conFondo: true };
    case "confirmado":
      return { tipo: "bien", icono: CircleCheck, conFondo: false };
    case "rechazado":
      return { tipo: "problema", icono: CircleX, conFondo: true };
    default:
      return { tipo: "transito", icono: CircleDot, conFondo: false };
  }
}

export function EstadoDeDocumento({ estado, children }: { estado: string; children: ReactNode }) {
  const { tipo, icono, conFondo } = tipoDeDocumento(estado);
  return conFondo ? (
    <Estado tipo={tipo} icono={icono}>
      {children}
    </Estado>
  ) : (
    <EstadoQuieto tipo={tipo} icono={icono}>
      {children}
    </EstadoQuieto>
  );
}
