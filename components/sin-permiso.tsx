// La pantalla «sin permiso» de la maqueta (S15): lo que el menú de la persona no ofrece, el servidor tampoco lo abre.
// No es un error: dice a quién pedir acceso (R26: «No tienes acceso a esta parte. Pídeselo a <dueña>.»). La guarda es
// puedeAbrir (navegacion.ts), con los permisos de la persona.
import { Lock } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function SinPermiso({ titulo, duena }: { titulo: string; duena: string | null }) {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">{titulo}</h1>
      <Alert>
        <Lock aria-hidden="true" />
        <AlertTitle>No tienes acceso a esta parte. Pídeselo a {duena ?? "la dueña"}.</AlertTitle>
        <AlertDescription>Lo que puedes abrir está en el menú.</AlertDescription>
      </Alert>
    </>
  );
}
