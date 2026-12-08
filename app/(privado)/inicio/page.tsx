import { SinPermiso } from "@/components/sin-permiso";
import { SelectorDeMeses } from "@/components/selector-de-meses";
import { mesesDeLaPantalla } from "@/lib/meses";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ListChecks, CircleCheck, Hand, TriangleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { AbrirPorAncla } from "@/components/abrir-por-ancla";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Marcas } from "@/components/marcas-de-sede";
import { Plegable } from "@/components/plegable";
import { PorDondeEmpiezo } from "@/components/por-donde-empiezo";
import { Estado, EstadoQuieto, ICONO } from "@/components/estado";
import { Avisos, textoDe } from "@/components/avisos";
import { Esqueleto } from "@/components/esqueleto";
import { leerInicioDelContador } from "@/lib/contador";
import { primerUsoPendiente } from "@/lib/primer-uso";
import { sesionDePantalla } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { AYUDA } from "@/nucleo/ayuda";
import { mesLargo } from "@/nucleo/calendario";
import { porQueNoCierra } from "@/nucleo/cierre";
import { cabeceraDeAtencion, type ItemTeToca } from "@/nucleo/contador";
import type { GrupoDeAtencion } from "@/nucleo/grupos";
import { estadoDeSede, sinRol, type EstadoDeSede } from "@/nucleo/inicio";
import { fechaCorta, marcasDeSede } from "@/nucleo/panel";
import { hoy } from "@/nucleo/tiempo";
import { terminarPrimerUso } from "../_ciclo/acciones";
import { AvisoDeTraspaso, DevolverALaAuxiliar } from "@/components/traspasos";

// R19 · El inicio del contador (DR-20). R59 · Limpio, como la maqueta de la limpieza visual
// (maquetas/limpieza/_partes/84-contador.js; docs/limpieza.md), en una columna: «Por dónde empiezo» en tres pasos (M3,
// A; la primera vez), «Te toca a ti» con el porqué de cada cosa en una línea, «Cierre de {mes}» con una tarjeta por sede
// (la de R49 y R50), y plegados «Necesita atención» («9 tuyos · 6 de la sede · 10 de la auxiliar») y «Esperando a
// otros», con su número. «Te toca a ti», lo que necesita atención y lo que espera son de hoy; el selector de meses
// cambia el cierre (en el teléfono baja junto a él). No cambia qué se lee de la base: solo dónde se ve.
export const metadata: Metadata = { title: "Inicio" };

type Parametros = Promise<Record<string, string | string[] | undefined>>;


function FilaTeToca({ i }: { i: ItemTeToca }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-1">
        <p className="text-sm font-semibold break-words">{i.titulo}</p>
        {i.porque || i.calculoSinValidar ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted-foreground">
            {i.porque ? <span className="break-words">{i.porque}</span> : null}
            {i.calculoSinValidar ? (
              <div className="inline-flex items-center gap-0.5">
                <Estado tipo="atencion" icono={TriangleAlert}>
                  Cálculo sin validar por un contador
                </Estado>
                <AyudaAlTocar titulo="Cálculo sin validar por un contador">
                  {/* Sin enlace: cada fila de «Te toca a ti» lleva uno solo, su botón. Lo que no hace está en «Límites». */}
                  <p>La plataforma calcula la nómina y el ICA con reglas, pero ningún contador ha validado ese cálculo. Revísalo antes de aprobarlo. Este aviso no se quita.</p>
                </AyudaAlTocar>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      <Link href={i.boton.href} className={cn(buttonVariants({ variant: i.primario ? "default" : "outline" }), "min-h-11 shrink-0 md:min-h-9", i.primario && "basis-full md:basis-auto")} {...(i.primario ? { "data-primario": "" } : {})}>
        {i.boton.texto}
      </Link>
      {/* R20 (DR-21): lo que le pasó la auxiliar se le devuelve aquí mismo, con una nota (también un soporte en papel). */}
      {i.devolver ? (
        <div className="basis-full">
          <DevolverALaAuxiliar traspaso={i.devolver.traspaso} volver="/inicio" aQuien={i.devolver.aQuien} sufijo={`-${i.devolver.traspaso}`} />
        </div>
      ) : null}
    </li>
  );
}

function TeToca({ items, error }: { items: ItemTeToca[]; error: boolean }) {
  if (error) {
    return (
      <section aria-labelledby="te-toca" className="flex flex-col gap-2 rounded-xl border border-destructive-border bg-destructive-surface p-4 text-sm">
        <h2 id="te-toca" className="text-base font-semibold text-destructive">
          No se pudo leer lo que te toca
        </h2>
        <p>Vuelve a cargar la página en un momento. Lo demás sí se leyó.</p>
      </section>
    );
  }
  if (items.length === 0) {
    return (
      <section aria-labelledby="te-toca" className="flex flex-col gap-1 rounded-xl border border-border bg-card px-4 py-3">
        <h2 id="te-toca" className="flex items-center gap-2 text-base font-semibold">
          <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-success-foreground" />
          No te toca nada hoy
        </h2>
      </section>
    );
  }
  return (
    <section aria-labelledby="te-toca" className="flex flex-col gap-3 rounded-xl border border-toca-border fondo-toca p-4">
      <h2 id="te-toca" className="flex flex-wrap items-center gap-2 text-base font-semibold text-toca-foreground">
        <Hand aria-hidden="true" className="size-5 shrink-0" />
        Te toca a ti
        <span className="cifra rounded-full bg-toca-foreground px-2 py-0.5 text-xs font-semibold text-toca">{items.length}</span>
      </h2>
      <ul className="flex flex-col divide-y divide-toca-border">
        {items.map((i) => (
          <FilaTeToca key={i.clave} i={i} />
        ))}
      </ul>
    </section>
  );
}

// A dónde lleva un grupo: lo pasado, al primer documento; lo demás, a lo que necesita atención de su módulo.
const destinoDe = (g: GrupoDeAtencion): string => {
  const primero = g.casos[0];
  if (g.pasado && primero?.documentoId) return `/documentos/${primero.documentoId}`;
  return `/modulos/${g.modulo}?pestana=atencion`;
};

// R59 · Plegado, con «9 tuyos · 6 de la sede · 10 de la auxiliar» en la cabecera (cabeceraDeAtencion); al abrir, una
// fila por motivo con su sede, lo más grave, cuántos son y quién actúa.
function NecesitaAtencion({ grupos, error }: { grupos: GrupoDeAtencion[]; error: boolean }) {
  const cabecera = cabeceraDeAtencion(grupos);
  return (
    <section aria-labelledby="atencion">
      <Plegable
        id="necesita-atencion"
        idTitulo="atencion"
        titulo="Necesita atención"
        resumen={
          error ? (
            "No se pudo leer"
          ) : (
            <span>
              {cabecera.texto.split(" · ").map((parte, k) => {
                const [n, ...resto] = parte.split(" ");
                return (
                  <span key={k}>
                    {k > 0 ? " · " : ""}
                    {/^\d+$/.test(n ?? "") ? <b className="font-semibold text-foreground">{n}</b> : n} {resto.join(" ")}
                  </span>
                );
              })}
            </span>
          )
        }
      >
        {error ? (
          <p className="text-sm text-destructive">No se pudo leer lo que necesita atención. Vuelve a cargar la página en un momento.</p>
        ) : grupos.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nada necesita atención. Lo que la auxiliar no pueda resolver, o lo que no cruce, aparece aquí con su motivo.</p>
        ) : (
          <>
            <ul aria-label="Necesita atención, por motivo" className="-mx-4 -mt-3 flex flex-col divide-y divide-border border-b border-border">
              {grupos.map((g) => (
                <li key={g.clave} data-grupo={g.motivo}>
                  <Link href={destinoDe(g)} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 hover:bg-accent">
                    <span className="flex min-w-0 flex-[1_1_12rem] flex-col">
                      <span className="text-sm font-medium break-words">{g.pasado ? `Te lo pasó la auxiliar: ${g.texto}` : g.texto}</span>
                      <span className="text-xs text-muted-foreground">
                        {g.sede} · {g.masGrave}
                      </span>
                    </span>
                    <b className="cifra ml-auto font-semibold">{g.n}<span className="sr-only"> {g.n === 1 ? "caso" : "casos"}</span></b>
                    {g.quien.teToca ? <Estado tipo="revisar">{g.quien.texto}</Estado> : <EstadoQuieto tipo="transito">{g.quien.texto}</EstadoQuieto>}
                  </Link>
                </li>
              ))}
            </ul>
            <Link href="/bandeja?vista=atencion" className="inline-flex min-h-11 items-center self-start text-sm text-primary underline underline-offset-4 md:min-h-6">
              Abrir la bandeja
            </Link>
          </>
        )}
      </Plegable>
    </section>
  );
}

function EstadoDeLaSede({ estado }: { estado: EstadoDeSede }) {
  const icono = estado.icono === "atrasado" ? ICONO.atrasado : estado.icono === "cerrado" ? ICONO.cerrado : estado.icono === "lista" ? ICONO.bien : ICONO.transito;
  return estado.tipo === "problema" ? (
    <Estado tipo="problema" icono={icono}>
      {estado.texto}
    </Estado>
  ) : (
    <EstadoQuieto tipo={estado.tipo} icono={icono}>
      {estado.texto}
    </EstadoQuieto>
  );
}

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/inicio");
  if (!pantalla.permitida) return <SinPermiso titulo="Inicio" duena={pantalla.duena} />;
  const { cliente, perfil, vista } = pantalla;
  const parametros = await searchParams;
  const fecha = hoy();
  const delSelector = await mesesDeLaPantalla(cliente, parametros.mes);
  const mes = delSelector.elegido;
  const [inicio, pendienteDeGuia] = await Promise.all([leerInicioDelContador(cliente, mes, fecha), primerUsoPendiente(cliente, perfil.id)]);
  const filas = (inicio.cierre?.filas ?? []).map((f) => ({ f, e: estadoDeSede(f, { enCurso: mes > delSelector.trabajo }) })).sort((a, b) => a.e.orden - b.e.orden || a.f.sede.nombre.localeCompare(b.f.sede.nombre, "es"));
  const detalleDe = (sede: string): string => `/cierre/${sede}${mes !== delSelector.trabajo ? `?mes=${mes}` : ""}`;
  const nombre = (sinRol(perfil.nombre).split(/\s+/)[0] ?? "").trim();
  const guia = parametros.guia;
  const guiaPendiente = !vista && (pendienteDeGuia || typeof guia === "string");

  const partes = inicio.cierre?.partes ?? [];
  const total = partes.length || 7;
  const selector = <SelectorDeMeses {...delSelector} base="/inicio" />;
  // «Por dónde empiezo» (M3, A): el primer paso se marca con los datos (no le toca nada); los otros dos, al visitarlos.
  const pasos = (AYUDA.contador.porDondeEmpiezo ?? []).map((p, i) =>
    i === 0 ? { titulo: p.titulo, href: p.ruta, hecho: !inicio.teToca.error && inicio.teToca.items.length === 0, soloConDatos: true } : { titulo: p.titulo, href: p.ruta, hecho: false },
  );
  const esperan = inicio.espera.items.length;

  return (
    <>
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{nombre ? `Hola, ${nombre}` : "Inicio"}</h1>
          <p className="text-sm text-muted-foreground">{fechaCorta(fecha)} · todas las sedes</p>
        </div>
        <div data-meses="arriba" className="hidden min-w-0 md:block">
          {selector}
        </div>
      </div>

      {/* #necesita-atencion y #esperando-a-otros abren su plegable (las capturas y un enlace guardado). */}
      <AbrirPorAncla />
      <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />
      {textoDe(parametros.devuelto) ? <AvisoDeTraspaso cliente={cliente} yo={perfil.id} id={textoDe(parametros.devuelto)} volver="/inicio" /> : null}

      {guiaPendiente && pasos.length > 0 ? <PorDondeEmpiezo pasos={pasos} cerrar={terminarPrimerUso} guia="inicio-contador" seMarcaAlVisitar /> : null}

      <TeToca items={inicio.teToca.items} error={inicio.teToca.error} />

      <section aria-labelledby="cierre" className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <h2 id="cierre" className="flex items-center gap-2 text-base font-semibold">
            <ListChecks aria-hidden="true" className="size-4 shrink-0 self-center" />
            Cierre de {mesLargo(mes).replace(/ de \d{4}$/, "")}
          </h2>
          <Link href={`/cierre${mes !== delSelector.trabajo ? `?mes=${mes}` : ""}`} className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-4 md:min-h-6">
            Ver por sede
          </Link>
        </div>
        <div data-meses="sedes" className="min-w-0 md:hidden">
          {selector}
        </div>
        {!inicio.cierre ? (
          <p className="text-sm text-destructive">No se pudo leer el cierre. Vuelve a cargar la página en un momento.</p>
        ) : filas.length === 0 ? (
          <p className="text-sm text-muted-foreground">{mesLargo(mes).replace(/^./, (l) => l.toUpperCase())} todavía no tiene nada para cerrar.</p>
        ) : (
          <ul data-sedes="" className="grid gap-3 md:grid-cols-[repeat(auto-fit,minmax(220px,1fr))] md:items-start">
            {filas.map(({ f, e }) => {
              const falta = porQueNoCierra(f)[0];
              return (
                <li key={f.sede.id} className="overflow-hidden rounded-xl border border-border bg-card">
                  <Link href={detalleDe(f.sede.id)} className="relative flex min-h-12 flex-wrap items-center gap-x-2 gap-y-1.5 py-3 pr-10 pl-4 hover:bg-accent focus-visible:bg-accent">
                    <span className="mr-auto min-w-0 text-base font-semibold break-words">{f.sede.nombre}</span>
                    <EstadoDeLaSede estado={e} />
                    <ChevronRight aria-hidden="true" className="absolute top-4 right-3.5 size-4 text-muted-foreground" />
                    <Marcas tonos={marcasDeSede(partes.map((p) => f.celdas[p.clave]))} />
                    <span className="basis-full text-[0.8125rem] text-muted-foreground">
                      {e.listas} de {total} partes
                      {/* Lo que le falta, para el lector y para quien busca la causa; en pantalla basta el número. */}
                      <span className="sr-only">{f.cerrada ? ". Cerrada: puedes reabrirla con un motivo" : f.lista ? ". Ciérrala desde su pantalla" : falta ? `. ${falta}` : ""}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <NecesitaAtencion grupos={inicio.atencion.grupos} error={inicio.atencion.error} />

      <section aria-labelledby="espera">
        <Plegable id="esperando-a-otros" idTitulo="espera" titulo="Esperando a otros" resumen={inicio.espera.error ? "—" : <b className="font-semibold text-foreground">{esperan}</b>}>
          {inicio.espera.error ? (
            <p className="text-sm text-destructive">No se pudo leer lo que espera a otros. Vuelve a cargar la página en un momento.</p>
          ) : esperan === 0 && !inicio.cierre ? (
            <p className="text-sm text-destructive">No se pudo leer qué cajas esperan a las sedes. Vuelve a cargar la página en un momento.</p>
          ) : esperan === 0 ? (
            <p className="text-sm text-muted-foreground">Nada espera a otra persona.</p>
          ) : (
            <ul className="-mx-4 -my-3 flex flex-col divide-y divide-border">
              {inicio.espera.items.map((i) => (
                <li key={i.clave}>
                  <Link href={i.href} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 hover:bg-accent">
                    <span className="flex min-w-0 flex-[1_1_12rem] flex-col">
                      <span className="text-sm font-medium break-words">{i.titulo}</span>
                      <span className="text-xs break-words text-muted-foreground">{i.porque}</span>
                    </span>
                    <EstadoQuieto tipo="transito" className="shrink-0">
                      {i.estado}
                    </EstadoQuieto>
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Plegable>
      </section>
    </>
  );
}

// La página en sí no espera datos: el contenido llega dentro de su propio límite de espera.
export default function Inicio({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Inicio" />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
