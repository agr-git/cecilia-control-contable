import { Suspense } from "react";
import type { Metadata } from "next";
import { Esqueleto } from "@/components/esqueleto";
import { VistaDelCierre, type Parametros } from "./vista";

// R16: «Cierre por sede» se mudó del inicio de la dueña a su entrada del menú; la abren la dueña y el contador.
// R50: una tarjeta por sede, con sus partes dentro y lo del contador al pie (./vista.tsx).
export const metadata: Metadata = { title: "Cierre por sede" };

// La página en sí no espera datos: el contenido llega dentro de su propio límite de espera.
export default function CierrePorSede({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Cierre por sede" />}>
      <VistaDelCierre searchParams={searchParams} />
    </Suspense>
  );
}
