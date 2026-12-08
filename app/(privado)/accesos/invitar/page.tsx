import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { SinPermiso } from "@/components/sin-permiso";
import { Esqueleto } from "@/components/esqueleto";
import { textoDe, type Parametros } from "@/components/avisos";
import { FormularioDeInvitacion } from "@/components/accesos/invitar";
import { sesionDePantalla } from "@/lib/sesion";

export const metadata: Metadata = { title: "Invitar a una persona" };

// R15 · Invitar (DR-07). `?sede=` llega desde «Abrir una sede»: la sede nueva viene marcada (DR-11).
async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/accesos");
  if (!pantalla.permitida) return <SinPermiso titulo="Personas y accesos" duena={pantalla.duena} />;
  const parametros = await searchParams;
  const { data } = await pantalla.cliente.from("sedes").select("id, nombre").eq("activa", true).order("nombre");
  const sedes = (data ?? []).map((s) => ({ id: String(s.id), nombre: String(s.nombre) }));
  const pedida = textoDe(parametros.sede);
  return (
    <>
      <Link href="/accesos" className="inline-flex min-h-11 items-center gap-1 self-start text-sm text-muted-foreground underline-offset-4 hover:underline">
        <ChevronLeft aria-hidden="true" className="size-4" />
        Personas y accesos
      </Link>
      <FormularioDeInvitacion sedes={sedes} sedeMarcada={sedes.some((s) => s.id === pedida) ? pedida : null} />
    </>
  );
}

export default function Invitar({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto filas={6} />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
