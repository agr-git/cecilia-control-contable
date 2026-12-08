import { SinPermiso } from "@/components/sin-permiso";
import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Clock, Store } from "lucide-react";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { BotonDePanel, Panel } from "@/components/panel";
import { Veredicto } from "@/components/veredicto";
import { buttonVariants } from "@/components/ui/button";
import { Esqueleto } from "@/components/esqueleto";
import { Estado, EstadoQuieto, ICONO } from "@/components/estado";
import { sesionDePantalla } from "@/lib/sesion";
import { leerDeLasSedes } from "@/lib/tu-dia";
import { cn } from "@/lib/utils";
import { fechaLarga } from "@/nucleo/calendario";
import { direccionDePanel, panelPedido, type Busqueda } from "@/nucleo/direccion-de-panel";
import { hoy } from "@/nucleo/tiempo";
import { veredictoDeLasSedes } from "@/nucleo/tu-dia";
import { textoDe, type Parametros, Avisos } from "@/components/avisos";
import { AvisoDeTraspaso, DevolverALaSede, PasarAlContador, YaLoAtendi } from "@/components/traspasos";

// R18 · «De las sedes» (DR-19): lo que subieron o confirmaron los colaboradores y lo que la auxiliar les devolvió.
// R20 (DR-21): lo nuevo y lo que dijeron se devuelve a la sede o se pasa al contador, con «Deshacer» de 5 s.
// R59 · Limpio, como la maqueta de la limpieza visual (maquetas/limpieza/_partes/88-auxiliar.js, «De las sedes»;
// docs/limpieza.md): la frase de veredicto y una fila por soporte; «Devolver a la sede…» y «Pasar al contador…», en el
// panel de cada uno (ya no se repiten en cada fila). Los paneles van en la página (sus formularios se envían sin
// JavaScript, como antes) y también se abren por dirección (?panel=<clave>). «Cajas», a la vista.
export const metadata: Metadata = { title: "De las sedes" };

const corta = (instante: string): string => (instante ? fechaLarga(instante.slice(0, 10)).replace(/ de \d{4}$/, "") : "");
const boton = cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-11 shrink-0 whitespace-normal py-2 text-center md:min-h-10");
const NUMERO = "cifra inline-flex min-w-6 items-center justify-center rounded-full bg-muted px-1.5 text-xs font-semibold text-muted-foreground";

function Seccion({ id, titulo, n, children, vacio }: { id: string; titulo: string; n?: number; children: ReactNode; vacio?: string }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} tabIndex={-1} className="flex items-center gap-2 text-base font-semibold">
        {titulo}
        {n !== undefined ? <span className={NUMERO}>{n}</span> : null}
      </h2>
      {n === 0 && vacio ? <p className="text-sm text-muted-foreground">{vacio}</p> : <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{children}</ul>}
    </section>
  );
}

// Una fila por soporte: qué es y de qué sede, quién y cuándo, y su razón o su estado. Toda la fila abre su panel.
function Fila({ panel, titulo, quien, razon, estado }: { panel: string; titulo: string; quien: string; razon?: string; estado?: ReactNode }) {
  return (
    <li data-fila="" data-soporte={panel}>
      <BotonDePanel panel={panel} className="flex min-h-12 w-full cursor-pointer items-center gap-x-3 px-4 py-2.5 text-left hover:bg-accent focus-visible:-outline-offset-2">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-semibold break-words">{titulo}</span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted-foreground">
            <span className="break-words">{quien}</span>
            {estado}
          </span>
          {razon ? <span className="text-[0.8125rem] break-words text-warning-foreground">{razon}</span> : null}
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </BotonDePanel>
    </li>
  );
}

// El panel de un soporte: su detalle, sus salidas (devolver, pasar o «Ya lo atendí») y, al pie, abrirlo.
// `vuelta`: lo que trae la dirección al volver de una acción (?devuelto, ?pasado, ?aviso): el panel se monta otra vez,
// cerrado. Sin eso, el que se abrió con showModal() seguía abierto encima del aviso y de su «Deshacer» (A236).
function PanelDeSoporte({ id, pedido, vuelta, cerrar, titulo, quien, detalle, accion, children }: { id: string; pedido: string | null; vuelta: string; cerrar: string; titulo: string; quien: string; detalle: ReactNode; accion: { href: string; texto: string }; children?: ReactNode }) {
  const ver = pedido === id;
  return (
    <Panel
      key={`${ver ? `${id}-abierto` : id}${vuelta ? `-${vuelta}` : ""}`}
      id={id}
      abierto={ver}
      cerrar={ver ? cerrar : undefined}
      titulo={titulo}
      subtitulo={quien}
      pie={
        <Link href={accion.href} className={cn(buttonVariants({ variant: "default" }), "min-h-11 md:min-h-9")}>
          {accion.texto}
          <span className="sr-only">: {titulo}</span>
        </Link>
      }
    >
      <p className="text-sm break-words">{detalle}</p>
      {children ? <div className="flex flex-col items-start gap-3">{children}</div> : null}
    </Panel>
  );
}

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const parametros = await searchParams;
  const pantalla = await sesionDePantalla("/de-las-sedes");
  if (!pantalla.permitida) return <SinPermiso titulo={"De las sedes"} duena={pantalla.duena} />;
  const { cliente, perfil } = pantalla;
  const encabezado = (
    <div className="flex items-center gap-1">
      <h1 className="text-2xl font-bold tracking-tight">De las sedes</h1>
      <AyudaAlTocar titulo="De las sedes">
        <p>Lo que subieron o confirmaron los colaboradores, y lo que les devolviste.</p>
        <p>Toca uno para devolvérselo a la sede o pasárselo al contador; tienes 5 segundos para deshacerlo. Lo devuelto le aparece a la sede arriba, en su Mi sede.</p>
      </AyudaAlTocar>
    </div>
  );
  const lectura = await leerDeLasSedes(cliente, { yo: perfil.id, hoy: hoy() });
  if (!lectura.ok) {
    return (
      <>
        {encabezado}
        <section aria-labelledby="sin-leer" className="flex flex-col gap-2 rounded-xl border border-destructive-border bg-destructive-surface p-4 text-sm">
          <h2 id="sin-leer" className="font-semibold text-destructive">No se pudo leer lo que mandaron las sedes</h2>
          <p>La base de pruebas no respondió. Vuelve a cargar en un momento.</p>
          <div>
            <Link href="/de-las-sedes" className={boton}>Cargar otra vez</Link>
          </div>
        </section>
      </>
    );
  }
  const { nuevos, devueltos, dijeron, delContador, cajas } = lectura.datos;
  const recien = textoDe(parametros.devuelto) || textoDe(parametros.pasado);
  const atrasadas = (cajas ?? []).filter((c) => c.diasSinCuadrar !== null && c.diasSinCuadrar > 0);
  const sinConteos = (cajas ?? []).filter((c) => c.diasSinCuadrar === null);
  const alDia = (cajas ?? []).filter((c) => c.diasSinCuadrar === 0);
  const busqueda = parametros as Busqueda;
  const pedido = panelPedido(busqueda);
  const cerrar = direccionDePanel("/de-las-sedes", busqueda, null);
  const vuelta = recien || textoDe(parametros.aviso) || textoDe(parametros.error);
  const conSede = (titulo: string, sede: string): string => `${titulo}${sede ? ` · ${sede}` : ""}`;

  return (
    <>
      {encabezado}
      <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />
      {recien ? <AvisoDeTraspaso cliente={cliente} yo={perfil.id} id={recien} volver="/de-las-sedes" /> : null}
      <Veredicto icono={Store} veredicto={veredictoDeLasSedes({ nuevos: nuevos.length, dijeron: dijeron.length, delContador: delContador.length, devueltos: devueltos.length })} />

      {delContador.length > 0 ? (
        <Seccion id="del-contador" titulo="Te lo devolvió el contador" n={delContador.length}>
          {delContador.map((c) => (
            <Fila key={c.id} panel={`contador-${c.id}`} titulo={conSede(c.titulo, c.sede)} quien={`${c.quien || "El contador"}, ${corta(c.cuando)}`} razon={c.nota ? `«${c.nota}»` : undefined} />
          ))}
        </Seccion>
      ) : null}
      <Seccion id="nuevo" titulo="Nuevo" n={nuevos.length} vacio="Nada nuevo de las sedes.">
        {nuevos.map((n) => (
          <Fila
            key={n.id}
            panel={`soporte-${n.id}`}
            titulo={conSede(n.titulo, n.sede)}
            quien={`${n.quien || "La sede"}, ${corta(n.cuando)}`}
            razon={n.completo ? undefined : "Sin proveedor o sin valor"}
            estado={n.loTiene ? <EstadoQuieto tipo="transito">{n.loTiene}</EstadoQuieto> : undefined}
          />
        ))}
      </Seccion>
      <Seccion id="devuelto" titulo="Devuelto, espera a la sede" n={devueltos.length} vacio="No has devuelto nada que siga esperando a una sede.">
        {devueltos.map((d) => (
          <Fila key={d.id} panel={`devuelto-${d.id}`} titulo={conSede(d.titulo, d.sede)} quien={d.a || "La sede"} estado={<Estado tipo="atencion" icono={Clock}>Espera a la sede</Estado>} />
        ))}
      </Seccion>
      <Seccion id="dijeron" titulo="Lo que dijeron las sedes" n={dijeron.length} vacio="Ninguna sede dijo que algo llegó distinto.">
        {dijeron.map((d) => (
          <Fila
            key={d.id}
            panel={`recibo-${d.id}`}
            titulo={conSede(d.titulo, d.sede)}
            quien={`${d.quien || "La sede"}, ${corta(d.cuando)}`}
            razon={d.nota ? `«${d.nota}»` : "Llegó distinto"}
            estado={d.loTiene ? <EstadoQuieto tipo="transito">{d.loTiene}</EstadoQuieto> : undefined}
          />
        ))}
      </Seccion>

      {/* Los paneles de cada soporte, en la página: sus formularios se envían también sin JavaScript. */}
      {delContador.map((c) => (
        <PanelDeSoporte key={c.id} id={`contador-${c.id}`} pedido={pedido} vuelta={vuelta} cerrar={cerrar} titulo={conSede(c.titulo, c.sede)} quien={`Te lo devolvió ${c.quien || "el contador"}, ${corta(c.cuando)}`} detalle={c.nota ? `«${c.nota}»` : "Sin nota."} accion={{ href: c.href, texto: "Revisar" }}>
          <YaLoAtendi traspaso={c.id} volver="/de-las-sedes" titulo={c.titulo} />
        </PanelDeSoporte>
      ))}
      {nuevos.map((n) => (
        <PanelDeSoporte
          key={n.id}
          id={`soporte-${n.id}`}
          pedido={pedido}
          vuelta={vuelta}
          cerrar={cerrar}
          titulo={conSede(n.titulo, n.sede)}
          quien={`${n.quien || "La sede"}, ${corta(n.cuando)}`}
          detalle={n.completo ? `Con proveedor y valor${n.total ? ` (${n.total})` : ""}.` : "Sin proveedor o sin valor."}
          accion={{ href: n.href, texto: n.completo ? "Revisar" : "Completar" }}
        >
          {n.loTiene ? (
            <EstadoQuieto tipo="transito">{n.loTiene}</EstadoQuieto>
          ) : (
            <>
              {n.autor ? <DevolverALaSede objeto="soporte" id={n.id} volver="/de-las-sedes" aQuien={n.quien} sufijo={`-${n.id}`} de={n.titulo} /> : null}
              {perfil.rol === "auxiliar" ? <PasarAlContador objeto="soporte" id={n.id} volver="/de-las-sedes" sufijo={`-${n.id}`} de={n.titulo} /> : null}
            </>
          )}
        </PanelDeSoporte>
      ))}
      {devueltos.map((d) => (
        <PanelDeSoporte
          key={d.id}
          id={`devuelto-${d.id}`}
          pedido={pedido}
          vuelta={vuelta}
          cerrar={cerrar}
          titulo={conSede(d.titulo, d.sede)}
          quien={d.a || "La sede"}
          detalle={`Se lo devolviste a ${d.a || "la sede"} el ${corta(d.cuando)}${d.motivo ? `: «${d.motivo}»` : ""}${d.nota ? `. ${d.nota}` : ""}`}
          accion={{ href: d.href, texto: "Ver lo que subió" }}
        >
          <Estado tipo="atencion" icono={Clock}>Espera a la sede</Estado>
        </PanelDeSoporte>
      ))}
      {dijeron.map((d) => (
        <PanelDeSoporte
          key={d.id}
          id={`recibo-${d.id}`}
          pedido={pedido}
          vuelta={vuelta}
          cerrar={cerrar}
          titulo={conSede(d.titulo, d.sede)}
          quien={`${d.quien || "La sede"}, ${corta(d.cuando)}`}
          detalle={`${d.nota ? `«${d.nota}»` : "Llegó distinto"}${d.diferencias.length > 0 ? `. ${d.diferencias.join("; ")}` : ""}`}
          accion={{ href: d.href, texto: "Revisar" }}
        >
          {d.loTiene ? (
            <EstadoQuieto tipo="transito">{d.loTiene}</EstadoQuieto>
          ) : (
            <>
              {d.autor ? <DevolverALaSede objeto="recibo" id={d.id} volver="/de-las-sedes" aQuien={d.quien} sufijo={`-${d.id}`} de={d.titulo} /> : null}
              {perfil.rol === "auxiliar" ? <PasarAlContador objeto="recibo" id={d.id} volver="/de-las-sedes" sufijo={`-${d.id}`} de={d.titulo} /> : null}
            </>
          )}
        </PanelDeSoporte>
      ))}

      <section aria-labelledby="cajas" className="flex flex-col gap-2">
        <h2 id="cajas" className="text-base font-semibold">Cajas</h2>
        {cajas !== null && atrasadas.length + sinConteos.length + alDia.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ninguna sede tiene caja que cuadrar todavía.</p>
        ) : (
        <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {atrasadas.map((c) => {
            const dias = c.diasSinCuadrar ?? 0;
            return (
              <li key={c.sede} className="flex items-center gap-x-3 px-4 py-2.5">
                <span className="flex min-w-0 flex-1 flex-col">
                  <b className="font-semibold">{c.sede}</b>
                  <span className="text-[0.8125rem] text-muted-foreground">
                    {dias === 1 ? "1 día" : `${dias} días`} sin cuadrar · le toca a la sede
                    <span className="sr-only">. Cuadrada hasta el {corta(c.cuadradaHasta ?? "")}; lo ve en Mi sede.</span>
                  </span>
                </span>
                <Estado tipo={dias > 1 ? "problema" : "atencion"} icono={dias > 1 ? ICONO.atrasado : undefined} className="shrink-0">{dias > 1 ? `Atrasada ${dias} días` : "Falta ayer"}</Estado>
              </li>
            );
          })}
          {sinConteos.map((c) => (
            <li key={c.sede} className="flex items-center gap-x-3 px-4 py-2.5">
              <span className="flex min-w-0 flex-1 flex-col">
                <b className="font-semibold">{c.sede}</b>
                <span className="text-[0.8125rem] text-muted-foreground">Sin conteos en las últimas seis semanas · le toca a la sede</span>
              </span>
              <Estado tipo="atencion" className="shrink-0">Sin conteos</Estado>
            </li>
          ))}
          {alDia.length > 0 ? (
            <li className="flex items-center gap-x-3 px-4 py-2.5">
              <span className="flex min-w-0 flex-1 flex-col">
                <b className="font-semibold">{alDia.map((c) => c.sede).join(", ").replace(/, ([^,]*)$/, " y $1")}</b>
                <span className="sr-only">Cuadradas hasta ayer.</span>
              </span>
              <EstadoQuieto tipo="bien" className="shrink-0">Al día</EstadoQuieto>
            </li>
          ) : null}
          {cajas === null ? <li className="px-4 py-2.5 text-sm text-destructive">No se pudieron leer las cajas. Vuelve a cargar en un momento.</li> : null}
        </ul>
        )}
      </section>
    </>
  );
}

export default function DeLasSedes({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="De las sedes" />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
