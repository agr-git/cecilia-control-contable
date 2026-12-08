import { Suspense } from "react";
import { Ban, ChevronDown, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import { Esqueleto } from "@/components/esqueleto";
import { EstadoQuieto } from "@/components/estado";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { EnlaceAPanel, Panel } from "@/components/panel";
import { Plegable } from "@/components/plegable";
import type { Parametros } from "@/components/avisos";
import { sesion } from "@/lib/sesion";
import { comoSeLee, LEE_SOLA } from "@/nucleo/buzon/lectura";
import { direccionDePanel, panelPedido } from "@/nucleo/direccion-de-panel";
import { TEXTO_PENDIENTE, bloquesDeLimites, esVerificado, limitesPara, type EstadoDeLoQueSabemos, type PanelDeLimites } from "@/nucleo/limites";

export const metadata: Metadata = { title: "Límites" };

// Qué cubre la versión 1 y qué no, qué se sabe de World Office y los supuestos abiertos. Igual para los cuatro roles.
// R54 · Limpieza visual (maquetas/limpieza/_partes/80-parametros.js, lado «después»): cuatro bloques plegados con su
// conteo. Cada módulo y cada tema de World Office es una fila que abre su panel por dirección (?panel=modulo-<clave> o
// ?panel=wo-<n>); el servidor lo pinta solo entonces. Los textos son los de nucleo/limites.ts, enteros.

const RUTA = "/limites";

function EstadoDeTema({ estado, corto = false }: { estado: EstadoDeLoQueSabemos; corto?: boolean }) {
  return esVerificado(estado) ? <EstadoQuieto tipo="bien">{corto ? "Verificado" : estado}</EstadoQuieto> : <EstadoQuieto tipo="atencion">{estado}</EstadoQuieto>;
}

// El resumen de un bloque, con sus cifras en negrilla (la maqueta); el texto es el de nucleo/limites.ts.
function Resumen({ texto }: { texto: string }) {
  return (
    <>
      {texto.split(/(\d+)/).map((parte, i) =>
        /^\d+$/.test(parte) ? (
          <b key={i} className="font-semibold text-foreground">
            {parte}
          </b>
        ) : (
          parte
        ),
      )}
    </>
  );
}

// El panel de un módulo (lo que hace, lo que no y lo que está en camino) o de un tema de World Office.
function PanelDeLimite({ panel, cerrar }: { panel: PanelDeLimites; cerrar: string }) {
  return (
    <Panel id="limite" abridor={panel.clave} abierto cerrar={cerrar} variante={panel.estado ? "corto" : "lado"} titulo={panel.titulo} subtitulo={panel.estado ? "Qué sabemos de World Office" : "Lo que hace y lo que no"} cuerpoEnfocable>
      {panel.estado ? (
        <div>
          <EstadoDeTema estado={panel.estado} />
        </div>
      ) : null}
      {panel.lineas.map((g) =>
        g.titulo ? (
          // Llegan abiertos y se pliegan: en el teléfono, «No hace» queda a un toque de la cabecera.
          <details key={g.titulo} open className="group/lim rounded-lg border border-border">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 hover:bg-accent">
              <h3 className="flex-1 font-semibold">
                {g.titulo} <span className="font-normal text-muted-foreground tabular-nums">{g.lineas.length}</span>
              </h3>
              <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-open/lim:rotate-180" />
            </summary>
            <ul className="flex list-disc flex-col gap-1.5 border-t border-border py-2 pr-3 pl-8 text-pretty">
              {g.lineas.map((p) => (
                <li key={p.texto}>
                  {p.texto}
                  {p.bloque ? (
                    <>
                      {" "}
                      <span className="text-muted-foreground" data-bloque={p.bloque}>{TEXTO_PENDIENTE}</span>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          </details>
        ) : (
          g.lineas.map((p) => (
            <p key={p.texto} className="text-pretty">
              {p.texto}
            </p>
          ))
        ),
      )}
    </Panel>
  );
}

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const { perfil, cliente } = await sesion();
  const parametros = await searchParams;
  // R41.5: «el buzón se lee a mano» sale solo si lo anotado dice que se lee solo (quien no ve el buzón ve la línea).
  const { data: anotadas } = await cliente.from("buzon_registro").select("origen, ok, leido_en").order("leido_en", { ascending: false }).limit(20);
  const seLeeSolo = comoSeLee((anotadas ?? []).map((l) => ({ origen: l.origen === "sola" ? "sola" as const : "a_mano" as const, ok: l.ok === true, leido_en: String(l.leido_en), error: "", nombre: null })), new Date().toISOString()).como === LEE_SOLA;
  const limites = limitesPara(perfil.rol, { buzonSeLeeSolo: seLeeSolo });
  const bloques = bloquesDeLimites(limites);
  const pedido = panelPedido(parametros);
  const panel = pedido ? bloques.flatMap((b) => b.paneles).find((p) => p.clave === pedido) : undefined;
  const aPanel = (clave: string): string => direccionDePanel(RUTA, {}, clave);

  return (
    <>
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-bold tracking-tight">Límites de esta versión</h1>
        <AyudaAlTocar titulo="Límites de esta versión">
          <p>Qué hace cada módulo y qué no, qué se sabe de World Office y qué es supuesto. Se dice antes de que alguien lo descubra.</p>
          <p>No hay acceso a la API real de World Office ni a un ambiente de pruebas.</p>
        </AyudaAlTocar>
      </div>
      <p className="flex items-start gap-2 text-base leading-snug">
        <Ban aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <b className="font-semibold">Se dice antes de que alguien lo descubra.</b>
      </p>

      {bloques.map((b) => (
        <Plegable key={b.clave} data-limites={b.clave} titulo={b.titulo} resumen={<Resumen texto={b.resumen} />} abierto={b.paneles.some((p) => p.clave === pedido)} idTitulo={b.clave === "modulos" ? "por-modulo" : undefined}>
          <p className="text-[0.8125rem] text-muted-foreground">{b.nota}</p>
          {b.lineas.length > 0 ? (
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-pretty">
              {b.lineas.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          ) : null}
          {b.paneles.length > 0 ? (
            <ul className="-mx-4 -mb-3 flex flex-col divide-y divide-border border-t border-border">
              {b.paneles.map((p) => (
                <li key={p.clave}>
                  <EnlaceAPanel href={aPanel(p.clave)} clave={p.clave} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm hover:bg-accent focus-visible:bg-accent">
                    <span className="min-w-0 flex-1 font-medium text-pretty">{p.titulo}</span>{" "}
                    {p.estado ? <EstadoDeTema estado={p.estado} corto /> : <span className="text-muted-foreground tabular-nums">{p.resumen}</span>}
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  </EnlaceAPanel>
                </li>
              ))}
            </ul>
          ) : null}
        </Plegable>
      ))}

      {panel ? <PanelDeLimite panel={panel} cerrar={RUTA} /> : null}
    </>
  );
}

export default function Limites({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
