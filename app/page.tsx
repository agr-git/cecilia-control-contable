import { Suspense } from "react";
import { redirect } from "next/navigation";
import { sesion } from "@/lib/sesion";
import { inicioDe } from "@/nucleo/permisos";

// La raíz no muestra nada: manda a cada rol a su pantalla de inicio.
async function Destino(): Promise<never> {
  const { perfil } = await sesion();
  redirect(inicioDe(perfil.rol));
}

export default function Inicio() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-muted-foreground">Cargando…</p>}>
      <Destino />
    </Suspense>
  );
}
