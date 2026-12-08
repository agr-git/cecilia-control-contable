// R30 · Los anticipos a proveedores, en «Por revisar» de Egresos: cada uno dice si espera su factura o, cuando llegó,
// con cuál se cruza y el saldo que queda. «Proponer los cruces listos» (uno solo, arriba de la lista: D146) propone las notas (por revisar) con las mismas reglas del motor; se
// aprueba y se envía como cualquier documento. Presentación propia de Egresos dentro de la única pantalla de módulo
// (decisión 0003; D113: sin maquetas nuevas, con los componentes del rediseño).
// R56 (limpieza; maqueta 87-modulos-todos.js): una fila por anticipo con lo que le pasó; el detalle, en su panel
// (en la página, cerrado; ?panel=anticipo-<documento> lo trae abierto: son pocos). La explicación, en el «?».
import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Estado, EstadoQuieto } from "@/components/estado";
import { EnlaceAPanel, Panel } from "@/components/panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { leerAnticipos, type AnticipoEnPantalla } from "@/lib/anticipos";
import { cn } from "@/lib/utils";
import { fechaLarga, mesLargo } from "@/nucleo/calendario";
import { lineaDelAnticipo } from "@/nucleo/modulo-limpio";
import { pesos } from "@/nucleo/palabras";
import { procesar } from "../../_ciclo/acciones";

const TONO = { transito: "text-muted-foreground", revisar: "text-revisar-foreground", atencion: "text-warning-foreground", bien: "text-success-foreground" } as const;

function QueLePasa({ a, cruza }: { a: AnticipoEnPantalla; cruza: boolean }) {
  switch (a.estado) {
    case "esperando":
      return <EstadoQuieto tipo="transito">Esperando su factura</EstadoQuieto>;
    case "factura_llego":
      return (
        <div className="flex flex-col gap-1.5">
          <Estado tipo="revisar">Llegó la factura {a.factura}</Estado>
          <p className="text-sm">Saldo al cruzar: {a.saldoQueQueda}.</p>
          {cruza ? null : <p className="text-xs text-muted-foreground">Lo cruza quien revisa Egresos de todas las sedes: el contador.</p>}
        </div>
      );
    case "mes_cerrado":
      return (
        <div className="flex flex-col gap-1.5">
          <Estado tipo="atencion">Llegó {a.factura}, en un mes cerrado</Estado>
          <p className="text-sm text-muted-foreground">
            {a.periodo ? `${mesLargo(a.periodo)} está cerrado` : "El mes está cerrado"} para esta sede: el cruce se propone cuando se reabra. Saldo al cruzar: {a.saldoQueQueda}.
          </p>
        </div>
      );
    case "factura_en_atencion":
      return (
        <div className="flex flex-col gap-1.5">
          <Estado tipo="atencion">Llegó {a.factura}, en «Necesita atención» de Compras</Estado>
          <p className="text-sm text-muted-foreground">
            World Office ya la causó, pero Compras la tiene por resolver: se cruza cuando se resuelva.{" "}
            <Link href="/modulos/compras?pestana=atencion" className="underline underline-offset-4">Ver en Compras</Link>
          </p>
        </div>
      );
    case "dos_facturas":
      return (
        <div className="flex flex-col gap-1.5">
          <Estado tipo="atencion">Dos facturas pueden ser la suya</Estado>
          <p className="text-sm text-muted-foreground">
            {a.factura}. <Link href="/modulos/egresos?pestana=atencion" className="underline underline-offset-4">Ver en «Necesita atención»</Link>
          </p>
        </div>
      );
    case "por_cruzar":
      return (
        <div className="flex flex-col gap-1.5">
          <Estado tipo="revisar">Cruce con {a.factura} por aprobar</Estado>
          {a.saldoQueQueda ? <p className="text-sm">{a.saldoQueQueda}.</p> : null}
          {a.cruce ? (
            <Link href={`/documentos/${a.cruce}`} className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4 md:min-h-6">Ver el cruce con {a.factura}</Link>
          ) : null}
        </div>
      );
    case "cruzado":
      return <EstadoQuieto tipo="bien">Cruzado con {a.factura}</EstadoQuieto>;
  }
}

export async function AnticiposDeEgresos({ cliente, nombreDeSede, cruza, sede, pedido, aPanel, cerrar }: { cliente: SupabaseClient; nombreDeSede: Map<string, string>; cruza: boolean; sede: string | null; pedido: string | null; aPanel: (clave: string) => string; cerrar: string }) {
  const todos = await leerAnticipos(cliente);
  const anticipos = sede ? todos.filter((a) => a.sede_id === sede) : todos;
  if (anticipos.length === 0) return null;
  return (
    <section aria-labelledby="anticipos" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 id="anticipos" className="text-base font-semibold">
            Anticipos a proveedores <span className="cifra font-semibold text-muted-foreground">{anticipos.length}</span>
          </h2>
          <AyudaAlTocar titulo="Anticipos a proveedores">
            <p>Un pago sin factura queda abierto hasta que llega la factura del mismo proveedor y la misma sede. Al cruzarlos, la nota sale a World Office con la factura y el anticipo a la vista: World Office no recibe por la API a qué factura se cruza.</p>
          </AyudaAlTocar>
        </div>
        {/* D146 (#44): el motor propone todos los cruces listos a la vez; por eso un solo botón, arriba de la lista. */}
        {cruza && anticipos.some((a) => a.estado === "factura_llego") ? (
          <form action={procesar}>
            <input type="hidden" name="modulo" value="egresos" />
            <input type="hidden" name="volver" value="/modulos/egresos?pestana=revisar" />
            <Button type="submit" variant="outline" size="sm">Proponer los cruces listos</Button>
          </form>
        ) : null}
      </div>
      <ul aria-label="Anticipos a proveedores" className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
        {anticipos.map((a) => {
          const linea = lineaDelAnticipo({ estado: a.estado, factura: a.factura ?? "" });
          return (
            <li key={a.llave} data-anticipo={a.documento} data-fila="" className="flex">
              <EnlaceAPanel href={aPanel(`anticipo-${a.documento}`)} clave={`anticipo-${a.documento}`} className="flex min-h-12 min-w-0 flex-1 items-center gap-2 py-2 pr-3 pl-4 hover:bg-accent focus-visible:bg-accent">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:grid md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_minmax(0,18rem)_8rem] md:items-center md:gap-x-4">
                  <span className="flex items-baseline justify-between gap-3 md:contents">
                    <b className="min-w-0 truncate font-semibold md:order-1">{a.proveedor}</b>
                    <span className="cifra shrink-0 font-semibold md:order-4 md:text-right">{pesos(a.valor)}</span>
                  </span>
                  <span className="truncate text-[0.8125rem] text-muted-foreground md:order-2">
                    {[nombreDeSede.get(a.sede_id) ?? "", fechaLarga(a.fecha)].filter((t) => t !== "").join(" · ")}
                  </span>
                  <span className={cn("line-clamp-2 text-[0.8125rem] md:order-3 md:line-clamp-1", TONO[linea.tono])}>{linea.texto}</span>
                </span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </EnlaceAPanel>
            </li>
          );
        })}
      </ul>
      {anticipos.map((a) => (
        <Panel
          key={pedido === `anticipo-${a.documento}` ? `${a.llave}-abierto` : a.llave}
          id={`anticipo-${a.documento}`}
          abierto={pedido === `anticipo-${a.documento}`}
          cerrar={cerrar}
          titulo={`Anticipo a ${a.proveedor}`}
          subtitulo={[nombreDeSede.get(a.sede_id) ?? "", fechaLarga(a.fecha), a.numero].filter((t) => t !== "").join(" · ")}
          pie={<Link href={`/documentos/${a.documento}`} className={buttonVariants({ variant: "outline" })}>Ver el anticipo</Link>}
        >
          <p className="cifra text-xl font-bold">
            {pesos(a.valor)}
            {a.saldo !== a.valor && a.saldo > 0n ? <span className="text-sm font-normal text-muted-foreground"> · quedan {pesos(a.saldo)} por cruzar</span> : null}
          </p>
          <QueLePasa a={a} cruza={cruza} />
        </Panel>
      ))}
    </section>
  );
}
