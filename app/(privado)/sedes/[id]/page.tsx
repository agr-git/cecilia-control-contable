import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Ban, ChevronDown, ChevronLeft, Lock, RotateCcw } from "lucide-react";
import { SinPermiso } from "@/components/sin-permiso";
import { EstadoQuieto } from "@/components/estado";
import { Esqueleto } from "@/components/esqueleto";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { FilaCambiar, FilaDeLectura } from "@/components/fila-de-lista";
import { Panel } from "@/components/panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { leerSedes, pendientesDeLaSede, type SedeDeLaLista } from "@/lib/sedes";
import { sesionDePantalla } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { fechaLarga } from "@/nucleo/calendario";
import { estadoDeOperacion, filasDePendientes, hojaPedida, municipioDeHoy, valoresActuales, type HojaDeSede, type ValoresDeLaSede } from "@/nucleo/sedes";
import { hoy } from "@/nucleo/tiempo";
import { confirmarDejarDeOperar, confirmarVolverAOperar, guardarSede } from "../acciones";

export const metadata: Metadata = { title: "Sedes" };

// R27 · Una sede: sus datos, dejarla de operar y volver a operarla (D116 [S]).
// R51 · Limpieza visual (maquetas/limpieza/_partes/60-sedes.js, regla 7): cada dato en su fila «nombre, valor,
// Cambiar», y cada «Cambiar» abre una hoja con un solo dato. La hoja la pide la dirección (?panel=nombre, municipio,
// aviso u operar; las de antes, ?cambiar=datos y ?cambiar=operar, siguen sirviendo) y la pinta el servidor. Cada hoja
// envía el mismo formulario de R27: los datos que no cambia viajan ocultos con su valor de hoy, así `guardarSede`
// recibe lo mismo que antes. Lo que no se cambia (centro de costo y bodega), en «Ver los fijos».

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const CAMPO = "flex flex-col gap-1";
const OPCION = "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2 has-[:checked]:border-primary";
const CAMPOS: (keyof ValoresDeLaSede)[] = ["nombre", "municipio", "codigo_municipio", "desde", "tiene_aviso"];

function Ocultos({ sede, valores, menos }: { sede: string; valores: ValoresDeLaSede; menos: (keyof ValoresDeLaSede)[] }) {
  return (
    <>
      <input type="hidden" name="sede" value={sede} />
      {CAMPOS.filter((c) => !menos.includes(c)).map((c) => (
        <input key={c} type="hidden" name={c} value={valores[c]} />
      ))}
    </>
  );
}

function ErrorDeLaHoja({ error }: { error: string }) {
  return error ? (
    <p role="alert" className="font-medium text-destructive">
      {error}
    </p>
  ) : null;
}

function PieDeGuardar({ formulario, cerrar }: { formulario: string; cerrar: string }) {
  return (
    <>
      <Button type="submit" form={formulario}>
        Guardar
      </Button>
      <Link href={cerrar} replace scroll={false} className={buttonVariants({ variant: "outline" })}>
        Cancelar
      </Link>
    </>
  );
}

// Una hoja con un solo dato (regla 7): nombre, municipio o aviso a la calle.
function HojaDeDato({ hoja, sede, valores, dia, error, cerrar }: { hoja: Exclude<HojaDeSede, "operar">; sede: SedeDeLaLista; valores: ValoresDeLaSede; dia: string; error: string; cerrar: string }) {
  const formulario = `form-hoja-${hoja}`;
  if (hoja === "nombre") {
    return (
      <Panel id="hoja-nombre" variante="corto" abierto cerrar={cerrar} textoCerrar="Volver" titulo="Cambiar el nombre" subtitulo={sede.nombre} pie={<PieDeGuardar formulario={formulario} cerrar={cerrar} />}>
        <form id={formulario} action={guardarSede} className="flex flex-col gap-3">
          <Ocultos sede={sede.id} valores={valores} menos={["nombre"]} />
          <ErrorDeLaHoja error={error} />
          <div className={CAMPO}>
            <Label htmlFor="sede-nombre">Nombre de la sede</Label>
            <Input id="sede-nombre" name="nombre" required minLength={2} maxLength={40} autoComplete="off" defaultValue={valores.nombre} />
          </div>
        </form>
      </Panel>
    );
  }
  if (hoja === "municipio") {
    return (
      <Panel id="hoja-municipio" variante="corto" abierto cerrar={cerrar} textoCerrar="Volver" titulo="Cambiar el municipio" subtitulo={`${sede.nombre} · cuenta para el ICA`} pie={<PieDeGuardar formulario={formulario} cerrar={cerrar} />}>
        <form id={formulario} action={guardarSede} className="flex flex-col gap-3">
          <Ocultos sede={sede.id} valores={valores} menos={["municipio", "codigo_municipio", "desde"]} />
          <ErrorDeLaHoja error={error} />
          <div className={CAMPO}>
            <Label htmlFor="sede-municipio">Municipio</Label>
            <Input id="sede-municipio" name="municipio" maxLength={60} autoComplete="off" defaultValue={valores.municipio} />
          </div>
          <div className={CAMPO}>
            <Label htmlFor="sede-codigo">Código del municipio (cinco dígitos)</Label>
            <Input id="sede-codigo" name="codigo_municipio" inputMode="numeric" pattern="\d{5}" maxLength={5} autoComplete="off" spellCheck={false} defaultValue={valores.codigo_municipio} />
          </div>
          <div className={CAMPO}>
            <Label htmlFor="sede-desde">Desde qué mes cuenta</Label>
            <Input id="sede-desde" name="desde" type="month" min={dia.slice(0, 7)} defaultValue={valores.desde} />
          </div>
          <details className="group/mes">
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary underline underline-offset-4 md:min-h-6">Por qué se pide el mes</summary>
            <p className="pt-1 text-pretty text-muted-foreground">El ICA se liquida por mes: el municipio nuevo cuenta desde el primer día de ese mes. Un mes que ya terminó su cierre no cambia.</p>
          </details>
        </form>
      </Panel>
    );
  }
  return (
    <Panel id="hoja-aviso" variante="corto" abierto cerrar={cerrar} textoCerrar="Volver" titulo="Aviso a la calle" subtitulo={sede.nombre} pie={<PieDeGuardar formulario={formulario} cerrar={cerrar} />}>
      <form id={formulario} action={guardarSede} className="flex flex-col gap-3">
        <Ocultos sede={sede.id} valores={valores} menos={["tiene_aviso"]} />
        <ErrorDeLaHoja error={error} />
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">¿Tiene aviso a la calle?</legend>
          <label className={OPCION}>
            <input type="radio" name="tiene_aviso" value="si" defaultChecked={valores.tiene_aviso === "si"} className="size-5 accent-primary" />
            <span className="font-medium">Sí, tiene aviso</span>
          </label>
          <label className={OPCION}>
            <input type="radio" name="tiene_aviso" value="no" defaultChecked={valores.tiene_aviso !== "si"} className="size-5 accent-primary" />
            <span className="font-medium">No tiene aviso</span>
          </label>
        </fieldset>
        <p className="text-pretty text-muted-foreground">Para el impuesto de avisos y tableros, que va con el ICA.</p>
      </form>
    </Panel>
  );
}

function siguienteDia(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// «Dejar de operar la sede»: los mismos dos pasos de R27, en una hoja. El primero elige el día (un formulario GET que
// no guarda nada); el segundo muestra los cuatro pendientes en cuatro filas y confirma.
async function HojaDeOperar({ sede, desde, dia, error, cerrar }: { sede: SedeDeLaLista; desde: string; dia: string; error: string; cerrar: string }) {
  const pantalla = await sesionDePantalla("/sedes");
  const p = await pendientesDeLaSede(pantalla.cliente, sede.id, ES_FECHA.test(desde) ? desde : dia);
  const elegida = ES_FECHA.test(desde) ? desde : "";
  const minimo = p.ultimoEnviado ? siguienteDia(p.ultimoEnviado) : dia;
  const antesDeLoEnviado = elegida !== "" && p.ultimoEnviado !== null && elegida <= p.ultimoEnviado;
  const pie =
    elegida === "" || antesDeLoEnviado ? undefined : (
      <>
        <form action={confirmarDejarDeOperar} className="flex basis-full!">
          <input type="hidden" name="sede" value={sede.id} />
          <input type="hidden" name="desde" value={elegida} />
          <Button type="submit" variant="destructive" className="h-auto min-h-11 w-full py-2 leading-snug whitespace-normal md:h-auto md:min-h-9">
            Dejar de operar {sede.nombre} desde el {fechaLarga(elegida)}
          </Button>
        </form>
        <Link href={cerrar} replace scroll={false} className={buttonVariants({ variant: "outline", className: "min-h-11 md:min-h-9" })}>
          No cambiar nada
        </Link>
      </>
    );
  return (
    <Panel id="hoja-operar" variante="corto" abierto cerrar={cerrar} textoCerrar="Volver" titulo={`Dejar de operar ${sede.nombre}`} pie={pie}>
      <ErrorDeLaHoja error={error} />
      <form action={`/sedes/${sede.id}`} method="get" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="panel" value="operar" />
        <div className={cn(CAMPO, "flex-[1_1_150px]")}>
          <Label htmlFor="operar-desde">Desde el día</Label>
          <Input id="operar-desde" name="desde" type="date" min={minimo} required defaultValue={elegida || minimo} />
        </div>
        <Button type="submit" variant="outline" className="min-h-11 md:min-h-9">
          Ver lo que queda pendiente
        </Button>
      </form>
      <details>
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary underline underline-offset-4 md:min-h-6">Qué días se pueden elegir</summary>
        <p className="pt-1 text-pretty text-muted-foreground">
          {p.ultimoEnviado
            ? `Tiene que ser después del ${fechaLarga(p.ultimoEnviado)}: ese día hay un documento ya enviado a World Office.`
            : "No tiene documentos enviados a World Office: puede ser desde hoy."}
        </p>
      </details>
      {elegida !== "" ? (
        <div className="overflow-hidden rounded-xl border border-warning-border bg-warning text-foreground">
          <p className="px-3 pt-2.5 pb-1 font-semibold">Lo que queda pendiente</p>
          <dl data-pendientes="" className="flex flex-col divide-y divide-warning-border">
            {filasDePendientes(p, sede.nombre).map((f) => (
              <div key={f.nombre} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2">
                <dt className="flex-1">{f.nombre}</dt>{" "}
                <dd className="text-right font-semibold [overflow-wrap:anywhere]">{f.valor}</dd>{" "}
                {f.detalle ? <dd className="basis-full text-[0.8125rem]">{f.detalle}</dd> : null}
              </div>
            ))}
          </dl>
        </div>
      ) : null}
      {antesDeLoEnviado && p.ultimoEnviado ? (
        <p role="alert" className="font-medium text-destructive">
          Elige un día después del {fechaLarga(p.ultimoEnviado)}: ese día hay un documento ya enviado a World Office.
        </p>
      ) : null}
    </Panel>
  );
}

async function Contenido({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/sedes");
  if (!pantalla.permitida) return <SinPermiso titulo="Sedes" duena={pantalla.duena} />;
  const { id } = await params;
  if (!ES_UUID.test(id)) notFound();
  const parametros = await searchParams;
  const sede = (await leerSedes(pantalla.cliente)).find((s) => s.id === id);
  if (!sede) notFound();
  const dia = hoy();
  const base = `/sedes/${sede.id}`;
  const m = municipioDeHoy(sede, dia);
  const estado = estadoDeOperacion(sede.cerradaDesde, dia);
  const actuales = valoresActuales(sede, dia);
  const busqueda = Object.fromEntries(["panel", "cambiar", "nombre", "municipio", "codigo_municipio", "desde", "aviso_calle"].map((c) => [c, textoDe(parametros[c], 80)]));
  const hoja = hojaPedida(busqueda, actuales);
  const error = textoDe(parametros.error);
  // Al volver de un error de «Guardar», la hoja abre con lo escrito.
  const escrito: Partial<ValoresDeLaSede> = busqueda.cambiar === "datos" ? Object.fromEntries(Object.entries({ nombre: busqueda.nombre, municipio: busqueda.municipio, codigo_municipio: busqueda.codigo_municipio, desde: busqueda.desde, tiene_aviso: busqueda.aviso_calle }).filter(([, v]) => v)) : {};
  const valores: ValoresDeLaSede = { ...actuales, ...escrito };
  // Con una hoja abierta, el error va dentro de ella (lo de fuera queda inerte).
  const errorDeFuera = hoja && !(hoja === "operar" && sede.cerradaDesde) ? "" : error;

  return (
    <>
      <Link href="/sedes" className="inline-flex min-h-11 items-center gap-1 self-start text-sm text-muted-foreground underline-offset-4 hover:underline">
        <ChevronLeft aria-hidden="true" className="size-4" />
        Sedes
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h1 className="min-w-0 text-2xl font-bold tracking-tight break-words">{sede.nombre}</h1>{" "}
        <EstadoQuieto tipo={estado.conFecha ? "transito" : "bien"}>{estado.texto}</EstadoQuieto>
      </div>
      <Avisos aviso={textoDe(parametros.aviso)} error={errorDeFuera} />

      <section aria-label="Datos de la sede" className="overflow-hidden rounded-xl border border-border bg-card">
        <ul data-datos="" className="flex flex-col divide-y divide-border">
          <FilaCambiar nombre="Nombre" valor={sede.nombre} href={`${base}?panel=nombre`} clave="hoja-nombre" />
          <FilaCambiar
            nombre="Municipio"
            valor={`${m.nombre} (${m.codigo})`}
            detalle={m.proximo ? `Desde el ${fechaLarga(m.proximo.desde)}, ${m.proximo.municipio}` : undefined}
            href={`${base}?panel=municipio`}
            clave="hoja-municipio"
          />
          <FilaCambiar nombre="Aviso a la calle" valor={sede.tieneAviso ? "Sí" : "No"} href={`${base}?panel=aviso`} clave="hoja-aviso" />
        </ul>
        <details data-fijos="" className="group/fijos border-t border-border">
          <summary className="flex min-h-12 cursor-pointer items-center gap-2.5 px-4 py-2 text-muted-foreground hover:bg-accent">
            <Lock aria-hidden="true" className="size-4 shrink-0" />
            <span className="flex-1 font-medium">Ver los fijos</span>{" "}
            <span className="tabular-nums">2</span>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 motion-safe:transition-transform group-open/fijos:rotate-180" />
          </summary>
          <ul className="flex flex-col divide-y divide-border border-t border-border bg-muted/40">
            <FilaDeLectura nombre="Centro de costo en World Office" valor={sede.centroCosto} />
            <FilaDeLectura nombre="Bodega en World Office" valor={sede.bodega} />
          </ul>
          <p className="border-t border-border bg-muted/40 px-4 py-2.5 text-[0.8125rem]">Vienen de World Office: no se cambian aquí.</p>
        </details>
      </section>

      {sede.cerradaDesde ? (
        <section aria-label="Volver a operar" className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-xl border border-border bg-card px-4 py-3.5 text-sm">
          <p className="flex-[1_1_200px] text-pretty">
            {estado.opera
              ? "Desde ese día no acepta documentos y quien solo trabaja en ella pierde el acceso."
              : "No acepta documentos y quien solo trabaja en ella no tiene acceso. Su historia se sigue viendo. Si vuelve a abrir sus puertas, su gente recupera el acceso que tenía."}
          </p>
          <form action={confirmarVolverAOperar}>
            <input type="hidden" name="sede" value={sede.id} />
            <Button type="submit" variant="outline" className="min-h-11 gap-2 md:min-h-9">
              <RotateCcw aria-hidden="true" />
              Volver a operar
            </Button>
          </form>
        </section>
      ) : (
        <div className="flex items-center gap-2">
          <Link href={`${base}?panel=operar`} scroll={false} aria-haspopup="dialog" data-panel-abre="hoja-operar" className={buttonVariants({ variant: "outline", className: "min-h-11 gap-2 border-destructive-border text-destructive md:min-h-9" })}>
            <Ban aria-hidden="true" />
            Dejar de operar la sede
          </Link>
          <AyudaAlTocar titulo="Dejar de operar la sede">
            <p>Antes de confirmar, la pantalla te dice lo que queda pendiente. Lo puedes deshacer con «Volver a operar».</p>
            <p>Su historia se sigue viendo.</p>
          </AyudaAlTocar>
        </div>
      )}

      {hoja && hoja !== "operar" ? <HojaDeDato hoja={hoja} sede={sede} valores={valores} dia={dia} error={error} cerrar={base} /> : null}
      {hoja === "operar" && !sede.cerradaDesde ? <HojaDeOperar sede={sede} desde={textoDe(parametros.desde, 10)} dia={dia} error={error} cerrar={base} /> : null}
    </>
  );
}

export default function Sede({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto filas={5} />}>
      <Contenido params={params} searchParams={searchParams} />
    </Suspense>
  );
}
