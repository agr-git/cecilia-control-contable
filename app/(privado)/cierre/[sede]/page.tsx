import { Suspense } from "react";
import type { Metadata } from "next";
import { Esqueleto } from "@/components/esqueleto";
import { VistaDelCierre, type Parametros } from "../vista";

// R16: el detalle de una sede; R19: el contador la cierra y la reabre aquí (./acciones.ts).
// R50 (D172 [S]): la pantalla de una sede se fundió con la lista. Esta dirección sigue abriendo esa sede: pinta
// «Cierre por sede» con su tarjeta abierta y a la vista, en el mes pedido. Las acciones vuelven aquí con su aviso.
export const metadata: Metadata = { title: "Cierre por sede" };

async function ConLaSede({ params, searchParams }: { params: Promise<{ sede: string }>; searchParams: Parametros }) {
  const { sede } = await params;
  return <VistaDelCierre sedeAbierta={sede} searchParams={searchParams} />;
}

export default function DetalleDeSede({ params, searchParams }: { params: Promise<{ sede: string }>; searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Cierre por sede" />}>
      <ConLaSede params={params} searchParams={searchParams} />
    </Suspense>
  );
}
