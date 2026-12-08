import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, CircleCheck, TriangleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { Esqueleto } from "@/components/esqueleto";
import { SinPermiso } from "@/components/sin-permiso";
import { quienAtiende, sedeDelColaborador } from "@/lib/mi-sede";
import { cierreDelMes } from "@/lib/ventas";
import { queDiceLaCaja } from "@/nucleo/mi-sede";
import { sesionDePantalla } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { hoy } from "@/nucleo/tiempo";
import { cuadrarDias } from "../acciones";

export const metadata: Metadata = { title: "Cuadrar la caja" };

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const diaYMes = (f: string): string => `${Number(f.slice(8, 10))} de ${MESES[Number(f.slice(5, 7)) - 1] ?? ""}`;
// Un mes y algo más caben en una pantalla; lo que pase de ahí sale al guardar estos [S].
const TOPE_DE_DIAS = 62;

const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const fechasDe = (valor: string): string[] => [...new Set(valor.split(",").map((f) => f.trim()).filter((f) => ES_FECHA.test(f)))].sort().slice(0, TOPE_DE_DIAS);

// D95 (Alejo, 24/11/2026, opción B): lo que dijo la caja de cada día que se acaba de contar. Reemplaza el conteo a
// ciegas de R6: el esperado no se ve antes de contar, pero al guardar la sede ve cuánto falta o cuánto sobra. Si
// cuenta otra vez, la base marca el segundo conteo y la auxiliar ve los dos.
async function LoQueContaste({ cliente, sedeId, fechas, hoyEs }: { cliente: Parameters<typeof cierreDelMes>[0]; sedeId: string; fechas: readonly string[]; hoyEs: string }) {
  const meses = [...new Set(fechas.map((f) => f.slice(0, 7)))];
  const [cierres, auxiliar, { data: marcas }] = await Promise.all([
    Promise.all(meses.map((m) => cierreDelMes(cliente, m, hoyEs).catch(() => null))),
    quienAtiende(cliente, "auxiliar"),
    cliente.from("arqueos_caja").select("fecha, despues_de_ver_la_diferencia, registrado_en").eq("sede_id", sedeId).in("fecha", [...fechas]).order("registrado_en", { ascending: false }),
  ]);
  const otraVez = new Map<string, boolean>();
  for (const m of (marcas ?? []) as { fecha: string; despues_de_ver_la_diferencia: boolean }[]) if (!otraVez.has(String(m.fecha).slice(0, 10))) otraVez.set(String(m.fecha).slice(0, 10), m.despues_de_ver_la_diferencia === true);
  const dias = cierres.flatMap((c) => c?.dias ?? []).filter((d) => d.sede_id === sedeId);
  return (
    <section aria-labelledby="lo-que-contaste" className="flex flex-col gap-2">
      <h2 id="lo-que-contaste" tabIndex={-1} className="text-base font-semibold">{fechas.length === 1 ? "Lo que contaste" : `Lo que contaste de ${fechas.length} días`}</h2>
      <ul className="flex flex-col gap-2">
        {fechas.map((f) => {
          const d = dias.find((x) => x.fecha === f);
          if (!d || d.contado === null || d.diferencia === null || (d.estado !== "cuadrada" && d.estado !== "con_diferencia")) {
            // [S] Sin las ventas de ese día todavía no hay con qué comparar: lo compara la auxiliar cuando lleguen.
            return (
              <li key={f} className="rounded-xl border border-border bg-card p-3 text-sm">
                <p className="font-semibold">{diaYMes(f)}: quedó contado.</p>
                <p className="text-muted-foreground">Todavía no están las ventas de ese día. Cuando lleguen, la plataforma lo compara y, si no cuadra, lo revisa la auxiliar.</p>
              </li>
            );
          }
          const r = queDiceLaCaja({ fecha: f, contadoCentavos: d.contado.toString(), diferenciaCentavos: d.diferencia.toString(), estado: d.estado, despuesDeVerLaDiferencia: otraVez.get(f) === true }, auxiliar ? { auxiliar } : {});
          return (
            <li key={f} className={cn("flex items-start gap-3 rounded-xl border bg-card p-3 text-sm", r.tipo === "atencion" ? "border-warning-border" : "border-border")}>
              {r.tipo === "atencion" ? <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-warning-foreground" /> : <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success-foreground" />}
              <div className="flex min-w-0 flex-col gap-1">
                <p className="font-semibold break-words">{fechas.length > 1 ? `${diaYMes(f)}: ` : ""}{r.titulo}</p>
                {r.texto ? <p className="break-words">{r.texto}</p> : null}
                {r.contarOtraVez ? (
                  <Link href={`/mi-sede/caja?otra=${f}`} className={cn(buttonVariants({ variant: "outline" }), "mt-1 min-h-11 self-start md:min-h-9")}>
                    Contar otra vez{fechas.length > 1 ? ` el ${diaYMes(f)}` : ""}
                  </Link>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/mi-sede/caja");
  const sedeId = pantalla.perfil.sede_id;
  if (!pantalla.permitida || !sedeId) return <SinPermiso titulo="Cuadrar la caja" duena={pantalla.duena} />;
  const { cliente } = pantalla;
  const parametros = await searchParams;
  const fecha = hoy();
  const [sede, falta] = await Promise.all([sedeDelColaborador(cliente, sedeId), cliente.rpc("te_falta_hoy", { p_hoy: fecha })]);
  const volverAMi = (
    <Link href="/mi-sede" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11 self-start gap-1 px-2 md:min-h-9")}>
      <ChevronLeft aria-hidden="true" className="size-4" />
      Mi sede
    </Link>
  );
  if (falta.error || !sede) {
    return (
      <>
        {volverAMi}
        <h1 className="text-2xl font-bold tracking-tight">Cuadrar la caja</h1>
        <p role="alert" className="text-sm text-destructive">No se pudo leer qué días faltan. Nada se perdió: vuelve a intentarlo en un momento.</p>
      </>
    );
  }
  const contados = fechasDe(textoDe(parametros.contados));
  const resultado = contados.length > 0 ? <LoQueContaste cliente={cliente} sedeId={sedeId} fechas={contados} hoyEs={fecha} /> : null;
  // D95: «Contar otra vez» un día ya contado (el que no cuadró): un solo campo, y la auxiliar ve los dos conteos.
  const otra = fechasDe(textoDe(parametros.otra)).filter((f) => f < fecha)[0];
  const pendientes = [...new Set(((falta.data ?? []) as { tipo: string; fecha: string | null }[]).filter((f) => f.tipo === "caja_sin_cuadrar" && f.fecha).map((f) => String(f.fecha).slice(0, 10)))].sort().slice(0, TOPE_DE_DIAS);
  const dias = otra ? [otra] : pendientes;
  const ayer = new Date(Date.parse(`${fecha}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const titulo = otra ? `Contar otra vez la caja del ${diaYMes(otra)}` : dias.length === 1 ? (dias[0] === ayer ? "Cuadrar la caja de ayer" : `Cuadrar la caja del ${diaYMes(dias[0] ?? fecha)}`) : `Cuadrar la caja de ${dias.length} días`;
  const origen = sede.origen_ventas === "wo_pos" ? "Las ventas de tu sede llegan de World Office POS: no tienes que cargarlas." : "Las ventas de tu sede salen del archivo de tu punto de venta, que cargas en Inventarios.";

  if (dias.length === 0) {
    return (
      <>
        {volverAMi}
        <h1 className="text-2xl font-bold tracking-tight">Cuadrar la caja</h1>
        <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />
        {resultado}
        <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 text-sm">
          <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success-foreground" />
          <p>La caja está al día. Mañana te pedimos el conteo de hoy.</p>
        </div>
        {contados.length > 0 ? (
          <Link href="/mi-sede" className={cn(buttonVariants({ variant: "default", size: "lg" }), "h-12 self-start")} data-primario="">
            Volver a Mi sede
          </Link>
        ) : null}
      </>
    );
  }

  return (
    <>
      {volverAMi}
      <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{titulo}</h1>
        {/* R61 · La explicación, en un «?» (la maqueta de la limpieza). */}
        <AyudaAlTocar titulo="Cuadrar la caja">
          <p>Cuenta el efectivo de cada día y escribe cuánto había. Al guardar, la plataforma lo compara con lo que vendió en efectivo y te dice si cuadra; si un día no lo contaste todavía, déjalo vacío.</p>
          <p id="como-escribir" className="text-muted-foreground">En pesos, como quieras: 84760 u 84.760.</p>
          <p className="text-muted-foreground">Si no cuadra, puedes contarlo otra vez: el último conteo es el que vale y la auxiliar ve los dos. {origen}</p>
        </AyudaAlTocar>
      </div>
      {resultado}
      <form action={cuadrarDias} className="flex flex-col gap-4">
        <input type="hidden" name="sede" value={sedeId} />
        <p className="text-sm text-muted-foreground">
          {otra
            ? "Cuenta el efectivo otra vez y escribe cuánto hay. La auxiliar ve los dos conteos y que este vino después de ver la diferencia."
            : "Cuánto efectivo había cada día. Si no lo contaste, déjalo vacío."}
        </p>
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
          {dias.map((d) => (
            <li key={d} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <Label htmlFor={`contado-${d}`} className="min-w-0 text-base font-medium">{diaYMes(d)}</Label>
              <Input id={`contado-${d}`} name={`contado-${d}`} inputMode="decimal" autoComplete="off" placeholder="$" aria-describedby="como-escribir" className="h-12 w-36 shrink-0 text-right text-base tabular-nums md:h-10" />
            </li>
          ))}
        </ul>
        {/* La nota, plegada: un <details> nativo; el campo se envía aunque esté cerrado. */}
        <details className="group/nota">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary underline underline-offset-4 md:min-h-8">Agregar una nota</summary>
          <div className="flex flex-col gap-1.5 pt-2">
            <Label htmlFor="nota-caja">Nota (opcional)</Label>
            <Input id="nota-caja" name="nota" maxLength={280} autoComplete="off" placeholder="Por ejemplo: se pagó el hielo con la caja…" className="h-12 text-base md:h-10" />
          </div>
        </details>
        {/* «Guardar» fijo abajo mientras se llenan los días; al final del formulario, así que no tapa el último. */}
        <div data-barra-fija="" className="zona-segura-abajo sticky bottom-0 z-10 -mx-4 -mb-8 border-t border-border bg-background/95 px-4 pt-2 backdrop-blur-sm md:-mx-8 md:-mb-12 md:px-8">
          <BotonDeEnvio enEspera="Guardando…" size="lg" className="h-12 w-full text-base md:h-11" data-primario="">
            {dias.length === 1 ? "Guardar el conteo" : `Guardar los ${dias.length} días`}
          </BotonDeEnvio>
        </div>
      </form>
    </>
  );
}

export default function Caja({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Cuadrar la caja" />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
