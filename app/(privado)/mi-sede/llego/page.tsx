import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { Esqueleto } from "@/components/esqueleto";
import { SinPermiso } from "@/components/sin-permiso";
import { pendientesDeRecibo } from "@/lib/recibos";
import { accesoDe } from "@/nucleo/acceso";
import { nombreDeLaDuena, sesionDePantalla } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { fechaLarga } from "@/nucleo/calendario";
import { pesos } from "@/nucleo/palabras";
import { confirmarRecibo } from "../../_ciclo/acciones";

export const metadata: Metadata = { title: "Lo que llegó" };

// La unidad de World Office («UND», «KG», «GAL») como se lee en la sede.
const UNIDADES: Record<string, string> = { UND: "und.", KG: "kg", GAL: "gal.", LB: "lb", LT: "l", PAQ: "paq.", BOL: "bolsas" };
const unidad = (u: string): string => UNIDADES[u.toUpperCase()] ?? u.toLowerCase();

// R17 (DR-18): «Llegó distinto» de una compra por confirmar. «Llegó todo» se hace desde Mi sede, en un toque.
async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/mi-sede/llego");
  const sedeId = pantalla.perfil.sede_id;
  if (!pantalla.permitida || !sedeId) return <SinPermiso titulo="Lo que llegó" duena={pantalla.duena} />;
  const { cliente } = pantalla;
  // R26 (#6): sin «cargar» en compras de su sede, no confirma lo que llegó (la base tampoco lo deja: recibo_registrar).
  if (!accesoDe(pantalla.perfil.rol, pantalla.permisos).puede("cargar", "compras", sedeId)) return <SinPermiso titulo="Lo que llegó" duena={await nombreDeLaDuena(cliente)} />;
  const parametros = await searchParams;
  // R20: lo que le devolvieron (un recibo del bien) se confirma otra vez: se busca su compra por el número de World Office.
  const recibo = textoDe(parametros.recibo);
  // Solo si de verdad se lo devolvieron (un traspaso abierto para ella sobre ese recibo).
  const { data: abierto } = /^[0-9a-f-]{36}$/i.test(recibo)
    ? await cliente.from("traspasos").select("id").eq("objeto", "recibo").eq("objeto_id", recibo).eq("tipo", "devolver_a_la_sede").eq("estado", "abierto").eq("para_perfil", pantalla.perfil.id).maybeSingle()
    : { data: null };
  const { data: devuelto } = abierto ? await cliente.from("recibos_bien").select("id_wo").eq("id", recibo).maybeSingle() : { data: null };
  const otraVez = devuelto ? Number(devuelto.id_wo) : undefined;
  const documento = textoDe(parametros.documento);
  const compra = (await pendientesDeRecibo(cliente, { sede: sedeId, otraVez })).find((c) => (otraVez !== undefined ? c.id_wo === otraVez : c.documento_id === documento));
  const volver = (
    <Link href="/mi-sede" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11 self-start gap-1 px-2 md:min-h-9")}>
      <ChevronLeft aria-hidden="true" className="size-4" />
      Mi sede
    </Link>
  );
  if (!compra) {
    return (
      <>
        {volver}
        <h1 className="text-2xl font-bold tracking-tight">Esa compra ya está confirmada</h1>
        <p className="text-sm">O no es de tu sede. Lo que falta confirmar está en Mi sede, en «Te falta hoy».</p>
      </>
    );
  }
  return (
    <>
      {volver}
      <div className="flex flex-col gap-1">
        <div className="flex items-start gap-2">
          <h1 className="min-w-0 text-2xl font-bold tracking-tight break-words">Lo que llegó de {compra.proveedor}</h1>
          {/* R61 · «Qué pasa después», en un «?» (la maqueta de la limpieza). */}
          <AyudaAlTocar titulo="Qué pasa después" className="mt-1 shrink-0">
            <p>La auxiliar lo ve como «Recibido distinto a lo facturado» y decide con el contador si se pide una nota crédito.</p>
          </AyudaAlTocar>
        </div>
        <p className="text-sm text-muted-foreground">
          Compra del {fechaLarga(compra.fecha)}
          {compra.factura ? ` · factura ${compra.factura}` : ""} · {pesos(compra.total_centavos)}
        </p>
      </div>
      <Avisos aviso="" error={textoDe(parametros.error)} />
      <form action={confirmarRecibo} className="flex flex-col gap-4">
        <input type="hidden" name="documento" value={compra.documento_id} />
        <input type="hidden" name="como" value="distinto" />
        <input type="hidden" name="proveedor" value={compra.proveedor} />
        <input type="hidden" name="volver" value="/mi-sede" />
        <p className="text-sm">Escribe lo que de verdad llegó. Lo demás déjalo igual.</p>
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
          {compra.renglones.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <Label htmlFor={`cantidad-${r.id}`} className="flex min-w-0 flex-col items-start gap-0.5">
                <span className="text-base font-medium break-words">{r.descripcion}</span>
                <span className="text-sm font-normal text-muted-foreground">Dice la factura: {r.cantidad} {unidad(r.unidad)}</span>
              </Label>
              <Input id={`cantidad-${r.id}`} name={`cantidad-${r.id}`} defaultValue={r.cantidad} inputMode="decimal" required pattern="[0-9]+([.,][0-9]+)?" autoComplete="off" className="h-12 w-24 shrink-0 text-right text-base tabular-nums md:h-10" />
            </li>
          ))}
        </ul>
        {/* La nota, plegada: un <details> nativo; el campo se envía aunque esté cerrado. */}
        <details>
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary underline underline-offset-4 md:min-h-8">Contar qué pasó</summary>
          <div className="flex flex-col gap-1.5 pt-2">
            <Label htmlFor="nota-llego">¿Qué pasó? (opcional)</Label>
            <Input id="nota-llego" name="nota" maxLength={280} autoComplete="off" placeholder="Por ejemplo: dos galones llegaron rotos…" className="h-12 text-base md:h-10" />
          </div>
        </details>
        <BotonDeEnvio enEspera="Guardando…" size="lg" className="h-12 w-full text-base md:w-auto md:min-w-60" data-primario="">
          Guardar lo que llegó
        </BotonDeEnvio>
      </form>
    </>
  );
}

export default function Llego({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Lo que llegó" />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
