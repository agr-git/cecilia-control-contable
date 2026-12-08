import { SinPermiso } from "@/components/sin-permiso";
import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Check, ChevronDown, ChevronRight, Clock, Compass, Keyboard } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { AbrirPorAncla } from "@/components/abrir-por-ancla";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Esqueleto } from "@/components/esqueleto";
import { Estado, EstadoQuieto } from "@/components/estado";
import { FilaQueAbre } from "@/components/fila-de-lista";
import { EnlaceAPanel, Panel } from "@/components/panel";
import { Plegable } from "@/components/plegable";
import { Tecla } from "@/components/tecla";
import { Veredicto } from "@/components/veredicto";
import { primerUsoPendiente } from "@/lib/primer-uso";
import { sesionDePantalla } from "@/lib/sesion";
import { leerDeLasSedes, leerTuDia, type Distinta, type TuDia } from "@/lib/tu-dia";
import { cn } from "@/lib/utils";
import { AYUDA } from "@/nucleo/ayuda";
import { fechaLarga } from "@/nucleo/calendario";
import { direccionDePanel, panelPedido, type Busqueda } from "@/nucleo/direccion-de-panel";
import { hoy } from "@/nucleo/tiempo";
import { horaCorta, pasoAbierto, pasosDelDia, type Paso } from "@/nucleo/tu-dia";
import { terminarPrimerUso } from "../_ciclo/acciones";

// R18 · «Tu día» de la auxiliar contable (DR-19). R59 · Limpio, como la maqueta de la limpieza visual
// (maquetas/limpieza/_partes/88-auxiliar.js, «Tu día»; docs/limpieza.md): una sola lista de cinco pasos; el que sigue
// viene abierto con su botón y tocar otro lo abre (?paso=n, sin JavaScript). Debajo, «Devuelto por World Office» a la
// vista (una fila que abre su panel), «Esperando a otros» plegado con su número y, la primera vez, una fila «Tus
// primeros pasos» que abre los cinco (M2, A: la auxiliar no lleva «Por dónde empiezo»). Ningún paso se bloquea, y no
// cambia nada de lo que se lee ni de lo que hace cada paso: solo dónde se ve.
export const metadata: Metadata = { title: "Tu día" };

const primerNombre = (nombre: string): string => nombre.replace(/\s*\([^)]*\)\s*$/, "").trim().split(/\s+/)[0] ?? nombre;
const sinAnio = (fecha: string): string => fechaLarga(fecha).replace(/ de \d{4}$/, "");
const boton = (primario: boolean): string => cn(buttonVariants({ variant: primario ? "default" : "outline", size: "lg" }), "h-auto min-h-11 whitespace-normal py-2 text-center md:min-h-10");
const NUMERO = "cifra inline-flex min-w-6 items-center justify-center rounded-full bg-muted px-1.5 text-xs font-semibold text-muted-foreground";

// Una lista de cosas por hacer dentro de un paso (lo distinto, lo de las sedes): quién, y su porqué debajo.
function TablaDeDistintas({ filas }: { filas: Distinta[] }) {
  return (
    <ul aria-label="Lo distinto, por revisar" className="flex flex-col divide-y divide-border">
      {filas.map((d) => (
        <li key={d.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2 first:pt-0 last:pb-0">
          <span className="flex min-w-0 flex-[1_1_12rem] flex-col">
            <Link href={`/documentos/${d.id}`} className="inline-flex min-h-11 items-center font-medium break-words underline-offset-4 hover:underline md:min-h-6">
              {d.proveedor}
            </Link>
            <span className={cn("text-xs break-words", d.sugerido ? "text-sugerido-foreground" : "text-warning-foreground")}>
              {d.sede} · {d.porque}
            </span>
          </span>
          <span className="cifra ml-auto text-sm">{d.total}</span>
        </li>
      ))}
    </ul>
  );
}

// Lo del paso abierto: lo que hay que hacer y su botón, sin repetir el título (ya está en la cabecera del paso).
async function CuerpoDelPaso({ n, datos, cliente, yo, fecha }: { n: Paso["n"]; datos: TuDia; cliente: Parameters<typeof leerDeLasSedes>[0]; yo: string; fecha: string }) {
  const h = datos.hechos;
  const quedan = Math.max(0, h.enviar.limite - h.enviar.usados);
  switch (n) {
    case 1:
      return (
        <>
          <ul className="flex flex-col gap-1 text-sm">
            <li>World Office: {h.leer.worldOffice ? `leído hoy a las ${horaCorta(h.leer.worldOffice)}` : "todavía no lo has leído hoy"}.</li>
            <li>Buzón: {h.leer.buzonSola ? `hecho a las ${horaCorta(h.leer.buzonSola)} (sola)` : h.leer.buzon ? `leído hoy a las ${horaCorta(h.leer.buzon)}${h.leer.buzonTrajoNuevos ? ", con correos nuevos" : ""}` : "todavía no lo has leído hoy"}.</li>
          </ul>
          <div className="flex flex-wrap gap-2">
            <Link href="/modulos/compras" className={boton(true)} data-primario="">
              1. Compras
            </Link>
            <Link href="/modulos/egresos" className={boton(false)}>
              2. Egresos
            </Link>
            <Link href="/modulos/conciliacion" className={boton(false)}>
              3. Conciliación bancaria
            </Link>
          </div>
        </>
      );
    case 2:
      return (
        <>
          <p className="text-sm text-muted-foreground">
            {h.coinciden > 0 ? `${h.coinciden === 1 ? "1 documento coincide" : `${h.coinciden} documentos coinciden`} con su regla. ` : ""}Se aprueban juntos, con 5 segundos para deshacer.
          </p>
          <div>
            <Link href="/bandeja#coinciden" className={boton(true)} data-primario="">
              Abrir la bandeja para aprobarlos
            </Link>
          </div>
        </>
      );
    case 3:
      return (
        <>
          {datos.distintas.length > 0 ? <TablaDeDistintas filas={datos.distintas.slice(0, 4)} /> : <p className="text-sm text-muted-foreground">Lo distinto está en la bandeja.</p>}
          {datos.distintas.length > 4 ? <p className="text-xs text-muted-foreground">Y {datos.distintas.length - 4} más en la bandeja.</p> : null}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {datos.distintas[0] ? (
              <Link href={`/documentos/${datos.distintas[0].id}`} className={boton(true)} data-primario="">
                Revisar el primero<span className="sr-only">: {datos.distintas[0].proveedor}</span>
              </Link>
            ) : null}
            <Link href="/bandeja" className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-4 md:min-h-6">
              Abrir la bandeja
            </Link>
          </div>
          <p className="hidden flex-wrap items-center gap-1 text-xs text-muted-foreground md:flex">
            <Keyboard aria-hidden="true" className="size-4" />
            En la bandeja: <Tecla>J</Tecla> y <Tecla>K</Tecla> para moverte, <Tecla>A</Tecla> aprueba.
          </p>
        </>
      );
    case 4: {
      const sedes = await leerDeLasSedes(cliente, { yo, hoy: fecha });
      const filas = sedes.ok
        ? [
            ...sedes.datos.delContador.map((c) => ({ clave: `c-${c.id}`, titulo: `${c.titulo} · ${c.sede}`, que: `Te lo devolvió ${c.quien || "el contador"}${c.nota ? `: «${c.nota}»` : ""}`, href: c.href, boton: "Revisar" })),
            ...sedes.datos.nuevos.map((n) => ({ clave: `n-${n.id}`, titulo: `${n.titulo} · ${n.sede}`, que: `${n.quien || "La sede"}, ${sinAnio(n.cuando.slice(0, 10))} · ${n.completo ? "con proveedor y valor" : "sin proveedor o sin valor"}`, href: n.href, boton: n.completo ? "Revisar" : "Completar" })),
            ...sedes.datos.dijeron.map((d) => ({ clave: `d-${d.id}`, titulo: `${d.titulo} · ${d.sede}`, que: `${d.quien || "La sede"} dijo que llegó distinto${d.nota ? `: «${d.nota}»` : ""}`, href: d.href, boton: "Revisar" })),
          ]
        : [];
      return !sedes.ok ? (
        <p className="text-sm text-destructive">No se pudo leer lo que mandaron las sedes. Ábrelo en «De las sedes» en un momento.</p>
      ) : (
        <>
          {filas.length === 0 ? (
            <p className="text-sm">Lo que mandaron está en «De las sedes».</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {filas.slice(0, 4).map((f) => (
                <li key={f.clave} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                  <span className="min-w-0 flex-[1_1_12rem] text-sm">
                    <strong className="block font-semibold break-words">{f.titulo}</strong>
                    <span className="block text-xs break-words text-muted-foreground">{f.que}</span>
                  </span>
                  <Link href={f.href} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-h-11 md:min-h-8")}>
                    {f.boton}
                    <span className="sr-only">: {f.titulo}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div>
            <Link href="/de-las-sedes" className={boton(true)} data-primario="">
              Abrir De las sedes
            </Link>
          </div>
        </>
      );
    }
    case 5:
      return (
        <>
          <p className="text-sm">
            {h.enviar.porEnviar > 0 ? `${h.enviar.porEnviar === 1 ? "1 documento aprobado espera" : `${h.enviar.porEnviar} documentos aprobados esperan`} para salir hacia World Office.` : "Nada aprobado por enviar."}
            {h.enviar.devueltos > 0 ? ` World Office devolvió ${h.enviar.devueltos === 1 ? "1" : h.enviar.devueltos}: se corrigen y se envían otra vez.` : ""}
          </p>
          <p className="text-sm font-semibold">Quedan {quedan} de {h.enviar.limite} documentos este mes.</p>
          <div>
            <Link href="/salida" className={boton(true)} data-primario="">
              Ir a Por enviar a World Office
            </Link>
          </div>
        </>
      );
  }
}

// Los cinco pasos, en una sola lista: cada uno con su número (o su marca) y su estado en una línea; el abierto, con
// lo suyo debajo. La cabecera de cada paso es un enlace a ?paso=n: lo abre sin JavaScript.
function Pasos({ pasos, abierto, actual, cuerpo }: { pasos: Paso[]; abierto: Paso["n"] | null; actual: Paso["n"] | null; cuerpo: ReactNode }) {
  return (
    <ol aria-label="Tu día, en orden" data-ancla="pasos" className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
      {pasos.map((p) => {
        const hecho = p.estado === "hecho";
        const sigue = p.n === actual;
        const esAbierto = p.n === abierto;
        return (
          <li key={p.n} data-paso={p.n} data-abierto={esAbierto ? "" : undefined} className={cn(esAbierto && "bg-toca/40")}>
            <Link
              href={`/tu-dia?paso=${p.n}`}
              scroll={false}
              aria-current={sigue ? "step" : undefined}
              aria-expanded={esAbierto}
              className="flex min-h-14 items-center gap-3 px-4 py-2.5 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:-outline-offset-2"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold tabular-nums",
                  hecho ? "border border-success-border bg-success text-success-foreground" : sigue ? "bg-primary text-primary-foreground" : "border border-input text-muted-foreground",
                )}
              >
                {hecho ? <Check className="size-4" /> : p.n}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span id={esAbierto ? "paso-actual" : undefined} className="font-semibold">
                  <span className="sr-only">Paso {p.n}{hecho ? ", hecho" : sigue ? ", el que sigue" : p.estado === "nada" ? ", nada que hacer" : ""}: </span>
                  {p.titulo}
                </span>
                <small className={cn("text-[0.8125rem] break-words", sigue ? "text-foreground" : "text-muted-foreground")}>{p.detalle}</small>
              </span>
              {esAbierto ? null : <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
            </Link>
            {esAbierto ? (
              <section aria-labelledby="paso-actual" className="flex flex-col gap-3 px-4 pt-0.5 pb-4 md:pl-14">
                {cuerpo}
              </section>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/tu-dia");
  if (!pantalla.permitida) return <SinPermiso titulo={"Tu día"} duena={pantalla.duena} />;
  const { cliente, perfil, vista } = pantalla;
  const parametros = await searchParams;
  const fecha = hoy();
  // R46: la guía de primer uso y Tu día, en la misma vuelta.
  const [pendienteDeGuia, lectura] = await Promise.all([vista ? Promise.resolve(false) : primerUsoPendiente(cliente, perfil.id), leerTuDia(cliente, { hoy: fecha, yo: perfil.id })]);
  const guiaPendiente = !vista && (pendienteDeGuia || typeof parametros.guia === "string");
  const encabezado = (
    <div className="flex flex-col gap-0.5">
      {/* El «?» al lado del título, fuera del h1: el título dice solo «Hola, Natalia». */}
      <div className="flex items-center gap-1">
        <h1 className="text-2xl font-bold tracking-tight">Hola, {primerNombre(perfil.nombre)}</h1>
        <AyudaAlTocar titulo="Tu día">
          <p>Son cinco pasos en orden: leer lo nuevo, aprobar lo que coincide, revisar lo distinto, lo que mandan las sedes y enviar a World Office.</p>
          <p>Toca un paso para abrirlo. El que sigue ya viene abierto. Ninguno se bloquea.</p>
        </AyudaAlTocar>
      </div>
      <p className="text-sm text-muted-foreground">{sinAnio(fecha)} · todas las sedes</p>
    </div>
  );

  if (!lectura.ok) {
    return (
      <>
        {encabezado}
        <section aria-labelledby="sin-leer" className="flex flex-col gap-2 rounded-xl border border-destructive-border bg-destructive-surface p-4 text-sm">
          <h2 id="sin-leer" className="font-semibold text-destructive">No se pudo leer tu día</h2>
          <p>La base de pruebas no respondió. Nada se aprobó ni se perdió. Vuelve a cargar en un momento, o abre la bandeja directamente.</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/tu-dia" className={boton(false)}>Cargar otra vez</Link>
            <Link href="/bandeja" className={boton(false)}>Abrir la bandeja</Link>
          </div>
        </section>
      </>
    );
  }
  const datos = lectura.datos;
  const { pasos, actual } = pasosDelDia(datos.hechos);
  const abierto = pasoAbierto(actual, parametros.paso);
  const busqueda = parametros as Busqueda;
  const pedido = panelPedido(busqueda);
  const cerrar = direccionDePanel("/tu-dia", busqueda, null);
  const quedan = Math.max(0, datos.hechos.enviar.limite - datos.hechos.enviar.usados);
  const devuelta = datos.devueltas?.find((d) => pedido === `devuelto-${d.id}`);

  return (
    <>
      {/* #necesita-atencion y #esperando-a-otros abren su plegable (las capturas y un enlace guardado). */}
      <AbrirPorAncla />
      {encabezado}
      <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />
      {actual === null ? (
        <Veredicto veredicto={{ tono: "bien", frase: "Terminaste tu día.", complemento: `Nada por leer, aprobar, revisar ni enviar. Quedan ${quedan} de ${datos.hechos.enviar.limite} documentos este mes.` }} />
      ) : null}
      <Pasos pasos={pasos} abierto={abierto} actual={actual} cuerpo={abierto === null ? null : <CuerpoDelPaso n={abierto} datos={datos} cliente={cliente} yo={perfil.id} fecha={fecha} />} />

      <section aria-labelledby="devuelto-wo" className="flex flex-col gap-2">
        <h2 id="devuelto-wo" tabIndex={-1} className="flex items-center gap-2 text-base font-semibold">
          Devuelto por World Office
          {datos.devueltas && datos.devueltas.length > 0 ? <span className={NUMERO}>{datos.devueltas.length}</span> : null}
        </h2>
        {datos.devueltas === null ? (
          <p className="text-sm text-destructive">No se pudo leer lo que devolvió World Office. Vuelve a cargar en un momento.</p>
        ) : datos.devueltas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nada devuelto por World Office.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {datos.devueltas.map((d) => (
              <li key={d.id} data-fila="">
                <EnlaceAPanel href={direccionDePanel("/tu-dia", busqueda, `devuelto-${d.id}`)} clave={`devuelto-${d.id}`} className="flex min-h-12 items-center gap-3 px-4 py-2 hover:bg-accent focus-visible:-outline-offset-2">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-medium break-words">{d.titulo}{d.sede ? ` · ${d.sede}` : ""}</span>
                    <span className="text-xs break-words text-destructive">«{d.frase}»</span>
                  </span>
                  <Estado tipo="problema" className="shrink-0">{d.codigo ? `Código ${d.codigo}` : "Devuelto"}</Estado>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                </EnlaceAPanel>
              </li>
            ))}
          </ul>
        )}
        {devuelta ? (
          <Panel
            id={`devuelto-${devuelta.id}`}
            abierto
            cerrar={cerrar}
            titulo={`${devuelta.titulo}${devuelta.sede ? ` · ${devuelta.sede}` : ""}`}
            subtitulo="Devuelto por World Office"
            pie={
              <Link href={`/documentos/${devuelta.id}`} className={cn(buttonVariants({ variant: "default" }), "min-h-11 md:min-h-9")}>
                Abrir el documento
              </Link>
            }
          >
            <Estado tipo="problema" className="self-start">{devuelta.codigo ? `Código ${devuelta.codigo}` : "Devuelto"}</Estado>
            <p className="text-sm">«{devuelta.frase}».</p>
            <p className="text-sm">Qué sigue: {devuelta.accion.charAt(0).toLowerCase()}{devuelta.accion.slice(1)}.</p>
          </Panel>
        ) : null}
      </section>

      <section aria-labelledby="esperando">
        <Plegable id="esperando-a-otros" idTitulo="esperando" titulo="Esperando a otros" resumen={datos.esperando === null ? "—" : <b className="font-semibold text-foreground">{datos.esperando.length}</b>}>
          {datos.esperando === null ? (
            <p className="text-sm text-destructive">No se pudo leer lo que espera a otros. Vuelve a cargar en un momento.</p>
          ) : datos.esperando.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nada espera a otra persona. Lo que devuelvas a una sede o le preguntes a alguien aparece aquí hasta que responda.</p>
          ) : (
            <ul className="-mx-4 -my-3 flex flex-col divide-y divide-border">
              {datos.esperando.map((e) => (
                <li key={e.clave}>
                  <Link href={e.href} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 hover:bg-accent">
                    <span className="flex min-w-0 flex-[1_1_12rem] flex-col">
                      <span className="text-sm font-medium break-words">{e.titulo}{e.sede ? ` · ${e.sede}` : ""}</span>
                      <span className="text-xs break-words text-muted-foreground">{e.que}</span>
                    </span>
                    {e.estado === "Espera a la sede" ? <Estado tipo="atencion" icono={Clock}>{e.estado}</Estado> : <EstadoQuieto tipo="transito">{e.estado}</EstadoQuieto>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Plegable>
      </section>

      {guiaPendiente ? (
        <section aria-label="Tus primeros pasos">
          <ul className="overflow-hidden rounded-xl border border-border bg-card">
            <FilaQueAbre panel="primeros-pasos" nombre="Tus primeros pasos" icono={<Compass aria-hidden="true" className="size-4 text-primary" />} />
          </ul>
          <Panel
            key={typeof parametros.guia === "string" ? "primeros-pasos-abierto" : "primeros-pasos"}
            id="primeros-pasos"
            abierto={typeof parametros.guia === "string"}
            cerrar={typeof parametros.guia === "string" ? "/tu-dia" : undefined}
            titulo="Tus primeros pasos"
            subtitulo="Cinco pasos, en orden. Se vuelven a abrir desde «Ayuda»."
            pie={
              <form action={terminarPrimerUso}>
                <Button type="submit" variant="outline" className="min-h-11 w-full md:min-h-9">
                  Entendido, no mostrar más
                </Button>
              </form>
            }
          >
            <ol className="flex list-decimal flex-col gap-2.5 pl-5 text-sm">
              {AYUDA[perfil.rol].primerosPasos.map((p, i) => (
                <li key={i}>
                  {p.que}
                  {p.ruta && p.ruta !== "/tu-dia" ? (
                    <>
                      {" "}
                      <Link href={p.ruta} className="text-primary underline underline-offset-4">
                        Ir a {p.pantalla ?? "la pantalla"}
                      </Link>
                    </>
                  ) : null}
                </li>
              ))}
            </ol>
          </Panel>
        </section>
      ) : null}
    </>
  );
}

// La página en sí no espera datos: el contenido llega dentro de su propio límite de espera.
export default function TuDiaPagina({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Tu día" />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
