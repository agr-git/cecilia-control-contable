// El aviso de arriba del formulario (maqueta «Ingresar»): color, icono y texto. Recibe el foco al aparecer para que
// el lector de pantalla lo lea primero.
"use client";

import { CircleX, Info, TriangleAlert } from "lucide-react";
import { useEffect, useRef } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function AvisoDeIngreso({
  tipo,
  titulo,
  children,
  enfocar = true,
  vuelta,
  id,
}: {
  tipo: "problema" | "atencion" | "info";
  titulo: string;
  children: React.ReactNode;
  enfocar?: boolean;
  // Cambia en cada respuesta del servidor: el aviso toma el foco otra vez aunque diga lo mismo.
  vuelta?: number;
  id?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (enfocar) ref.current?.focus();
  }, [enfocar, titulo, vuelta]);
  const Icono = tipo === "problema" ? CircleX : tipo === "atencion" ? TriangleAlert : Info;
  return (
    <Alert ref={ref} id={id} tabIndex={-1} role={tipo === "info" ? "status" : "alert"} variant={tipo === "problema" ? "destructive" : tipo === "atencion" ? "atencion" : "default"} className="outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Icono aria-hidden="true" />
      <AlertTitle>{titulo}</AlertTitle>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}
