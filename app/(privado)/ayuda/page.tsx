import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { Esqueleto } from "@/components/esqueleto";
import { FilaQueAbre } from "@/components/fila-de-lista";
import { Panel } from "@/components/panel";
import { buttonVariants } from "@/components/ui/button";
import { textoDe, type Parametros } from "@/components/avisos";
import { sesion } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { AYUDA, ESTADOS_EN_PALABRAS, type Paso } from "@/nucleo/ayuda";
import { filasDeComoFunciona, filasDeTuTrabajo } from "@/nucleo/ayuda-limpia";
import { reabrirPrimerUso } from "../_ciclo/acciones";
import { ElCamino, LoQueLeLlega, QuienHaceQue } from "./quien-hace-que";

export const metadata: Metadata = { title: "Ayuda" };

// R62 · Ayuda limpia (maqueta 91-pestanas.js, ayudaDespues): el párrafo de entrada en «?»; arriba «Tu manual» y «Lo que
// la plataforma no hace»; para la dueña, sus tres momentos en filas; «Tu trabajo» y «Cómo funciona» en filas, cada una
// con su panel. Los paneles viven en la página (su texto llega en el HTML del servidor) y también se abren por
// dirección (?panel=<clave>). El contenido es el de siempre (nucleo/ayuda.ts y nucleo/quien-hace-que.ts).
function Pasos({ pasos, numerados = false }: { pasos: Paso[]; numerados?: boolean }) {
  const Lista = numerados ? "ol" : "ul";
  return (
    <Lista className={cn("flex flex-col gap-2.5 pl-5", numerados ? "list-decimal" : "list-disc")}>
      {pasos.map((paso) => (
        <li key={paso.que}>
          {paso.que}{" "}
          {paso.ruta ? (
            <Link href={paso.ruta} className="font-medium text-primary underline underline-offset-4">
              Ir a {paso.pantalla ?? "la pantalla"}
            </Link>
          ) : null}
        </li>
      ))}
    </Lista>
  );
}

// La cifra de una fila, con su unidad para el lector de pantalla («La primera vez, 4 pasos»).
function Cuenta({ n, unidad }: { n: number; unidad: string }) {
  return (
    <b className="font-semibold text-foreground">
      {n}
      <span className="sr-only"> {unidad}</span>
    </b>
  );
}
const UNIDAD: Record<string, string> = { "quien-hace-que": "acciones", camino: "pasos", palabras: "palabras", "a-quien-acudir": "casos", "ten-presente": "puntos" };

const LISTA = "flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card";

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const { perfil, vista } = await sesion();
  const parametros = await searchParams;
  const pagina = AYUDA[perfil.rol];
  const pedido = textoDe(parametros.panel);
  // Un panel pedido por dirección llega abierto y se cierra volviendo a /ayuda; otra `key`, para que se pueda
  // volver a abrir con la fila después de cerrarlo (R56).
  const comoPanel = (id: string) => ({ id, abierto: pedido === id, cerrar: pedido === id ? "/ayuda" : undefined });
  const llave = (id: string) => (pedido === id ? `${id}-pedido` : id);
  const trabajo = filasDeTuTrabajo(pagina);
  const comoFunciona = filasDeComoFunciona(pagina);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* El «?» junto al título, fuera del h1 (como Aprobación y Mi sede). */}
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">Ayuda</h1>
          <AyudaAlTocar titulo="Para qué es esta ayuda">
            <p className="font-medium">{pagina.titulo}</p>
            <p>{pagina.paraQue}</p>
          </AyudaAlTocar>
        </div>
        {/* R12 (DR-15): Límites vive dentro de Ayuda, con su ruta de siempre. R44: el manual del rol. */}
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/ayuda/manual" data-slot="button" className={cn(buttonVariants({ variant: "outline" }), "min-h-11 md:min-h-9")}>
            Tu manual
          </Link>
          <Link href="/limites" data-slot="button" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11 whitespace-normal text-primary md:min-h-9")}>
            Lo que la plataforma no hace
          </Link>
        </div>
      </div>

      {/* R16: lo que hace la dueña, en tres momentos, arriba de todo (paso 10 del recorrido). */}
      {pagina.momentos ? (
        <ul data-momentos="" aria-label="Tus momentos" className={LISTA}>
          {pagina.momentos.flatMap((m) => (m.ruta ? [{ ...m, ruta: m.ruta }] : [])).map((m) => (
            <li key={m.titulo} data-fila="">
              <Link href={m.ruta} className="flex min-h-12 items-center gap-x-3 px-4 py-2 hover:bg-accent focus-visible:-outline-offset-2">
                <span className="min-w-0 flex-1 font-medium">{m.titulo}</span>
                <span className="shrink-0 text-right text-sm font-medium text-primary">Ir a {m.pantalla ?? "la pantalla"}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <section aria-labelledby="tu-trabajo" className="flex flex-col gap-2.5">
        <h2 id="tu-trabajo" className="text-lg font-semibold">
          Tu trabajo
        </h2>
        <ul className={LISTA}>
          {trabajo.map((f) => (
            <FilaQueAbre key={f.clave} panel={f.clave} nombre={f.titulo} valor={<Cuenta n={f.cuenta} unidad={f.cuenta === 1 ? "paso" : "pasos"} />} />
          ))}
        </ul>
      </section>

      <section aria-labelledby="como-funciona" className="flex flex-col gap-2.5">
        <h2 id="como-funciona" className="text-lg font-semibold">
          Cómo funciona
        </h2>
        <ul className={LISTA}>
          {comoFunciona.map((f) => (
            <FilaQueAbre key={f.clave} panel={f.clave} nombre={f.titulo} valor={f.cuenta === undefined ? undefined : <Cuenta n={f.cuenta} unidad={UNIDAD[f.clave] ?? ""} />} />
          ))}
        </ul>
      </section>

      {trabajo.map((f) => (
        <Panel
          {...comoPanel(f.clave)}
          key={llave(f.clave)}
          titulo={f.titulo}
          subtitulo={f.descripcion}
          pie={
            // «Volver a ver mis primeros pasos», en el panel de «La primera vez» (no se ofrece mirando como otra persona).
            f.clave === "primera-vez" && !vista ? (
              <form action={reabrirPrimerUso}>
                <BotonDeEnvio variant="outline" enEspera="Abriendo…" className="min-h-11 w-full whitespace-normal md:min-h-9">
                  Volver a ver mis primeros pasos
                </BotonDeEnvio>
              </form>
            ) : undefined
          }
        >
          <Pasos pasos={f.pasos} numerados={f.clave === "primera-vez"} />
        </Panel>
      ))}

      <Panel {...comoPanel("quien-hace-que")} key={llave("quien-hace-que")} titulo="Quién hace qué" subtitulo="Lo que puedes hacer tú. Lo hace cumplir la plataforma: lo que dice «No» no se puede hacer.">
        <QuienHaceQue rol={perfil.rol} />
      </Panel>
      <Panel {...comoPanel("camino")} key={llave("camino")} titulo="El camino de un documento" subtitulo="Con sus vueltas">
        <ElCamino />
      </Panel>
      <Panel {...comoPanel("le-llega")} key={llave("le-llega")} titulo="Lo que le llega a cada uno">
        <LoQueLeLlega rol={perfil.rol} />
      </Panel>
      <Panel {...comoPanel("palabras")} key={llave("palabras")} titulo="Qué significa cada palabra" subtitulo="Las pantallas usan siempre estas mismas palabras, y el estado va escrito: no depende del color.">
        <dl className="flex flex-col gap-3">
          {ESTADOS_EN_PALABRAS.map((estado) => (
            <div key={estado.palabra} className="flex flex-col gap-0.5">
              <dt className="font-semibold">{estado.palabra}</dt>
              <dd>{estado.significa}</dd>
              <dd className="text-xs text-muted-foreground">{estado.donde}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Panel {...comoPanel("a-quien-acudir")} key={llave("a-quien-acudir")} titulo="A quién acudir" subtitulo="Si es sobre un documento, lo mejor es preguntar en sus «Comentarios»: la pregunta queda junto a lo que se pregunta.">
        <dl className="flex flex-col gap-3">
          {pagina.aQuienAcudir.map((fila) => (
            <div key={fila.caso} className="flex flex-col gap-0.5">
              <dt className="font-semibold">{fila.caso}</dt>
              <dd>{fila.quien}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Panel {...comoPanel("ten-presente")} key={llave("ten-presente")} variante="corto" titulo="Ten presente">
        <ul className="flex list-disc flex-col gap-2 pl-5">
          {pagina.ojo.map((linea) => (
            <li key={linea}>{linea}</li>
          ))}
        </ul>
      </Panel>
    </>
  );
}

export default function Ayuda({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Ayuda" />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
