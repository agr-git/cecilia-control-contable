import type { ReactNode } from "react";

// Una tecla del teclado, para nombrar atajos.
export function Tecla({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-sm border border-border bg-background px-1 font-sans text-xs font-medium text-muted-foreground">{children}</kbd>;
}
