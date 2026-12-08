import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { SinPermiso } from "@/components/sin-permiso";
import { EstadoQuieto } from "@/components/estado";
import { Esqueleto } from "@/components/esqueleto";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { buttonVariants } from "@/components/ui/button";
import { leerSedes } from "@/lib/sedes";
import { sesionDePantalla } from "@/lib/sesion";
import { estadoDeOperacion, municipioDeHoy } from "@/nucleo/sedes";
import { hoy } from "@/nucleo/tiempo";

export const metadata: Metadata = { title: "Sedes" };

// R27 · Las sedes de la empresa: abrir una, editarla, dejarla de operar y volver a operarla (D116 [S]). Nunca dice
// «cerrar»: en Inicio y en el contador, «cerrar» es el cierre del mes.
// R51 · Limpieza visual (maquetas/limpieza/_partes/60-sedes.js): «Abrir una sede» a la vista, una tarjeta por sede con
// su estado y su municipio, y la explicación en el «?». El centro de costo y la bodega, dentro de la sede.
async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/sedes");
  if (!pantalla.permitida) return <SinPermiso titulo="Sedes" duena={pantalla.duena} />;
  const parametros = await searchParams;
  const sedes = await leerSedes(pantalla.cliente);
  const dia = hoy();

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">Sedes</h1>
          <AyudaAlTocar titulo="Sedes">
            <p>Cambia el nombre, el municipio o el aviso de una sede, o deja de operarla. Su historia se sigue viendo.</p>
            <p>Solo la dueña abre una sede. El centro de costo y la bodega deben existir en World Office con ese mismo código.</p>
          </AyudaAlTocar>
        </div>
        <Link href="/sedes/nueva" className={buttonVariants({ variant: "default", className: "gap-2" })}>
          <Plus aria-hidden="true" />
          Abrir una sede
        </Link>
      </div>
      <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />
      {sedes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay sedes todavía. Abre la primera con «Abrir una sede».</p>
      ) : (
        <ul aria-label="Sedes" className="grid gap-3 md:grid-cols-[repeat(auto-fit,minmax(250px,1fr))] md:items-start">
          {sedes.map((s) => {
            const estado = estadoDeOperacion(s.cerradaDesde, dia);
            return (
              <li key={s.id} data-sede={s.id} className="overflow-hidden rounded-xl border border-border bg-card">
                <Link href={`/sedes/${s.id}`} className="relative flex min-h-12 flex-wrap items-center gap-x-2 gap-y-1 py-3 pr-10 pl-4 hover:bg-accent">
                  <span className="sr-only">Ver la sede </span>
                  <span className="mr-auto text-base font-semibold break-words">{s.nombre}</span>{" "}
                  <EstadoQuieto tipo={estado.conFecha ? "transito" : "bien"}>{estado.texto}</EstadoQuieto>{" "}
                  <span className="basis-full text-[0.8125rem] text-muted-foreground">{municipioDeHoy(s, dia).nombre}</span>
                  <ChevronRight aria-hidden="true" className="absolute top-4 right-3.5 size-4 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default function Sedes({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto filas={4} />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
