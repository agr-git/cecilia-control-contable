import Link from "next/link";
import { ChevronDown, ChevronRight, Hand, TriangleAlert, Undo2, User } from "lucide-react";
import { AbrirEnEscritorio } from "@/components/abrir-en-escritorio";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Avisos, textoDe } from "@/components/avisos";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { Estado, EstadoQuieto, ICONO } from "@/components/estado";
import { Marcas } from "@/components/marcas-de-sede";
import { puedeAbrir } from "@/components/marco/navegacion";
import { BotonDePanel, EnlaceAPanel, Panel } from "@/components/panel";
import { SelectorDeMeses } from "@/components/selector-de-meses";
import { SinPermiso } from "@/components/sin-permiso";
import { Button, buttonVariants } from "@/components/ui/button";
import { Veredicto } from "@/components/veredicto";
import { leerCierre, totalesDelCierre } from "@/lib/cierre";
import { equipoDeLaEmpresa } from "@/lib/inicio";
import { mesesDeLaPantalla } from "@/lib/meses";
import { aprobadoSolo } from "@/lib/politicas";
import { sesionDePantalla } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { mesLargo } from "@/nucleo/calendario";
import {
  faltaDeSede,
  lineasDeParte,
  nominaEsperaALaDuena,
  nominasPorAutorizar,
  PARTES_DEL_CIERRE,
  partesEnOrden,
  pildoraDeParte,
  veredictoDeCierre,
  type ClaveParte,
  type FilaDelCierre,
} from "@/nucleo/cierre";
import { FUERA_DE_LA_PLATAFORMA } from "@/nucleo/contador";
import { direccionDePanel, panelPedido, type Busqueda } from "@/nucleo/direccion-de-panel";
import { estadoDeSede, quienActua, type QuienMira, type RolDelEquipo } from "@/nucleo/inicio";
import { pesos } from "@/nucleo/palabras";
import { fechaCorta } from "@/nucleo/panel";
import { NOMBRE_MODULO } from "@/nucleo/permisos";
import { resumenDeSoportes } from "@/nucleo/soportes/panel";
import { hoy } from "@/nucleo/tiempo";
import { cerrarLaSede, reabrirLaSede } from "./[sede]/acciones";

// R50 · «Cierre por sede» limpio (tasks/r50-limpieza-cierre-por-sede.md; maqueta 40-cierre.js y 84-contador.js;
// reglas 1, 5 y 11 de docs/diseno/limpieza/03-reglas.md). Una tarjeta por sede (no la tabla de sedes × partes): nombre,
// estado, «n de 7», las siete marcas y lo que falta escrito. Dentro, las siete partes con lo pendiente primero; cada una
// abre su panel por dirección (?panel=parte-<sede>-<clave>), que pinta el servidor. Lo del contador (cerrar, reabrir y
// «Fuera de la plataforma») va al pie de cada sede, con los mismos formularios y acciones de R19.
// `/cierre/<sede>` pinta esta misma vista con esa sede abierta y a la vista (D172 [S]): la pantalla de una sede y sus
// pestañas de sedes se fundieron con la lista. Las lecturas son las que ya hacían las dos páginas, juntas.

export type Parametros = Promise<Record<string, string | string[] | undefined>>;

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PANEL_DE_PARTE = /^parte-([0-9a-f-]{36})-([a-z]+)$/i;
const mayuscula = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

// Una fila que abre un panel, como las de «Lo que debes saber» del Inicio (R49).
const FILA = "flex min-h-12 w-full items-center gap-x-3 px-4 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent";
const ENLACE = "inline-flex min-h-11 items-center text-primary underline underline-offset-4 md:min-h-6";

// R16 (revisión): la misma salida cuando falla la lectura de las sedes o la del cierre del mes.
function NoSePudoLeer() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Cierre por sede</h1>
      <div className="flex flex-col gap-2 rounded-xl border border-destructive-border bg-destructive-surface p-4 text-sm">
        <p className="font-semibold text-destructive">No se pudo leer el cierre.</p>
        <p>Vuelve a cargar la página en un momento. Lo que ya estaba guardado no se perdió.</p>
        <div>
          <Link data-slot="button" href="/cierre" className={buttonVariants({ variant: "outline" })}>
            Cargar otra vez
          </Link>
        </div>
      </div>
    </>
  );
}

function Pildora({ p }: { p: ReturnType<typeof pildoraDeParte> }) {
  const icono = p.icono ? ICONO[p.icono] : undefined;
  return p.quieta ? (
    <EstadoQuieto tipo={p.tipo} icono={icono}>
      {p.texto}
    </EstadoQuieto>
  ) : (
    <Estado tipo={p.tipo} icono={icono}>
      {p.texto}
    </Estado>
  );
}

// El «?» junto al título: qué significa cada estado, quién cierra el mes y lo que no entra en el cierre.
function AyudaDelCierre({ rol }: { rol: string }) {
  return (
    <AyudaAlTocar titulo="Qué significa cada estado">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="font-semibold">Cerrado</dt>
        <dd>El contador cerró el mes de la sede.</dd>
        <dt className="font-semibold">Lista</dt>
        <dd>A esa parte no le falta nada.</dd>
        <dt className="font-semibold">Con pendientes</dt>
        <dd>Hay algo por cargar, revisar o atender, todavía en plazo.</dd>
        <dt className="font-semibold">Atrasado</dt>
        <dd>Falta algo y ya pasó su fecha de corte.</dd>
      </dl>
      <p>
        {rol === "dueno"
          ? "El mes lo cierra el contador cuando las 7 partes están listas. Tú no tienes que hacer nada más que lo que dice «Te toca a ti»."
          : "Cierras el mes de cada sede al pie de su tarjeta cuando sus 7 partes están listas; si hace falta, la reabres ahí mismo con un motivo."}
      </p>
      <details>
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold underline-offset-4 hover:underline md:min-h-6">Lo que no entra en el cierre</summary>
        <p>
          Planeación de compras no es parte del cierre: sigue en el menú, para planear lo que se compra. Los impuestos nacionales se ven en{" "}
          <Link href="/modulos/impuestos?pestana=empresa" className="text-primary underline underline-offset-4">
            Impuestos de la empresa
          </Link>
          .
        </p>
      </details>
    </AyudaAlTocar>
  );
}

export async function VistaDelCierre({ sedeAbierta, searchParams }: { sedeAbierta?: string; searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/cierre");
  if (!pantalla.permitida) return <SinPermiso titulo="Cierre por sede" duena={pantalla.duena} />;
  const { cliente, perfil } = pantalla;
  const busquedaCompleta = await searchParams;
  const { mes: mesPedido, aviso, error } = busquedaCompleta;
  // Los enlaces a un panel conservan el mes, pero no el aviso de una acción ya vista.
  const busqueda: Busqueda = Object.fromEntries(Object.entries(busquedaCompleta).filter(([k]) => k !== "aviso" && k !== "error"));
  const ruta = sedeAbierta ? `/cierre/${sedeAbierta}` : "/cierre";

  // R16 (revisión): los meses con periodos salen de meses_de_la_empresa(), sin leer todos los periodos.
  const [{ data: sedes, error: errorDeSedes }, delSelector] = await Promise.all([
    cliente.from("sedes").select("id, nombre, creada_en").eq("activa", true).order("nombre"),
    mesesDeLaPantalla(cliente, mesPedido),
  ]);
  const meses = [...delSelector.conDatos].sort().reverse();
  // R12 (DR-16): sin ?mes=, el mes de trabajo, si tiene periodos.
  const mes = meses.includes(delSelector.elegido) ? delSelector.elegido : typeof mesPedido === "string" && delSelector.elegido === mesPedido ? undefined : meses[0];
  const selector = <SelectorDeMeses {...delSelector} base={ruta} />;
  const fecha = hoy();

  if (errorDeSedes) return <NoSePudoLeer />;

  if (!mes) {
    return (
      <>
        <h1 className="text-2xl font-bold tracking-tight">Cierre por sede</h1>
        {meses.length > 0 ? selector : null}
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm">
          <p className="font-semibold">{meses.length > 0 ? `${mayuscula(mesLargo(delSelector.elegido))} todavía no tiene nada para cerrar.` : "Todavía no hay meses para mostrar."}</p>
          <p className="text-muted-foreground">El cierre aparece cuando una sede tiene su primer mes abierto.</p>
        </div>
      </>
    );
  }

  // R5: los soportes en papel del mes; R8: las siete partes de cada sede; lo que se aprobó solo; y quién es quién, para
  // decir quién actúa en cada parte (lo leía la pantalla de una sede, R16).
  const [{ data: delPapel, error: errorDePapel }, cierre, solos, { equipo, conoceLasSedes }] = await Promise.all([
    cliente.from("soportes").select("sede_id, tratamiento, valor_centavos").eq("periodo", mes).neq("estado", "es_factura").limit(2000),
    leerCierre(cliente, mes, fecha).catch(() => null),
    aprobadoSolo(cliente, mes),
    equipoDeLaEmpresa(cliente, perfil.rol as RolDelEquipo),
  ]);
  if (!cierre) return <NoSePudoLeer />;
  const enPapel = resumenDeSoportes(
    (delPapel ?? []).map((s) => ({ sede_id: s.sede_id === null ? null : String(s.sede_id), tratamiento: s.tratamiento === null ? null : String(s.tratamiento), valor_centavos: s.valor_centavos === null ? null : String(s.valor_centavos) })),
    (sedes ?? []).map((s) => ({ id: String(s.id), nombre: String(s.nombre) })),
  );
  const papel = enPapel.reduce((a, f) => ({ cuantos: a.cuantos + f.cuantos, centavos: a.centavos + f.centavos }), { cuantos: 0, centavos: 0n });

  const suma = totalesDelCierre(cierre.entrada);
  const enCurso = mes > delSelector.trabajo;
  const esDuena = perfil.rol === "dueno";
  const esContador = perfil.rol === "contador";
  const mesSolo = mesLargo(mes).replace(/ de \d{4}$/, "");
  const mira: QuienMira = { rol: perfil.rol as RolDelEquipo, yo: perfil.id, equipo, conoceLasSedes };
  const veredicto = veredictoDeCierre(cierre.filas, { mes: mesSolo, enCurso });
  const nominas = esDuena ? nominasPorAutorizar(cierre.filas) : 0;

  // La más urgente primero (R16: el mismo orden y las mismas palabras del inicio).
  const sedesEnOrden = cierre.filas.map((fila) => ({ fila, estado: estadoDeSede(fila, { enCurso }) })).sort((a, b) => a.estado.orden - b.estado.orden);
  const pedida = sedeAbierta && ES_UUID.test(sedeAbierta) ? cierre.filas.find((f) => f.sede.id === sedeAbierta) : undefined;

  // El panel de una parte, pedido por dirección.
  const clavePanel = panelPedido(busqueda);
  const deParte = clavePanel ? PANEL_DE_PARTE.exec(clavePanel) : null;
  const panelFila = deParte ? cierre.filas.find((f) => f.sede.id === deParte[1]) : undefined;
  const panelParte = deParte && panelFila ? PARTES_DEL_CIERRE.find((p) => p.clave === deParte[2]) : undefined;

  const quienDe = (fila: FilaDelCierre, clave: ClaveParte) => quienActua(clave, fila.celdas[clave], fila.sede.id, mira);
  const teTocaEn = (fila: FilaDelCierre): Set<ClaveParte> => new Set(PARTES_DEL_CIERRE.filter((p) => fila.celdas[p.clave].estado !== "al_dia" && fila.celdas[p.clave].estado !== "cerrado" && quienDe(fila, p.clave).teToca).map((p) => p.clave));
  const pildoraDe = (fila: FilaDelCierre, clave: ClaveParte, teToca: Set<ClaveParte>) =>
    pildoraDeParte(fila.celdas[clave], { teToca: teToca.has(clave), esperaALaDuena: esContador && clave === "nomina" && nominaEsperaALaDuena(fila) });

  const totales = [
    { nombre: "por revisar", valor: suma.porRevisar, ruta: "/bandeja" },
    { nombre: suma.necesitanAtencion === 1 ? "necesita atención" : "necesitan atención", valor: suma.necesitanAtencion, ruta: "/bandeja?vista=atencion" },
    { nombre: "por enviar a World Office", valor: suma.porEnviar, ruta: "/salida" },
  ];

  return (
    <>
      <AbrirEnEscritorio aLaVista={pedida ? `sede-${pedida.sede.id}` : undefined} />
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-0.5">
          <h1 className="flex items-center gap-1 text-2xl font-bold tracking-tight">
            Cierre por sede
            <AyudaDelCierre rol={perfil.rol} />
          </h1>
          <p data-fecha="" className="text-sm text-muted-foreground">
            {fechaCorta(fecha)}
          </p>
        </div>
        <div className="min-w-0">{selector}</div>
      </div>

      <Avisos aviso={textoDe(aviso)} error={textoDe(error)} />
      {sedeAbierta && !pedida ? <p className="text-sm">Esa sede no aparece en {mesLargo(mes)}.</p> : null}

      <div data-veredicto="">
        <Veredicto veredicto={veredicto} />
      </div>

      {nominas > 0 ? (
        <section data-te-toca="" aria-labelledby="te-toca" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-toca-border fondo-toca px-4 py-3 text-sm">
          <h2 id="te-toca" className="flex items-center gap-1.5 text-base font-semibold text-toca-foreground">
            <Hand aria-hidden="true" className="size-4 shrink-0" />
            Te toca a ti
          </h2>
          <span className="flex-[1_1_140px]">Autorizar {nominas === 1 ? "1 nómina" : `${nominas} nóminas`}</span>
          <Link data-slot="button" href="/panel" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-h-11 md:min-h-8")}>
            {nominas === 1 ? "Autorizarla en tu inicio" : "Autorizarlas en tu inicio"}
          </Link>
        </section>
      ) : null}

      <ul data-totales="" aria-label="Totales del mes" className="flex flex-wrap gap-2">
        {totales.map((t) => (
          <li key={t.ruta}>
            <Link href={t.ruta} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-sm hover:bg-accent focus-visible:bg-accent md:min-h-9">
              <b className="cifra font-semibold">{t.valor}</b> {t.nombre}
            </Link>
          </li>
        ))}
      </ul>

      <ul data-sedes="" aria-label={`Sedes en ${mesLargo(mes)}`} className="grid gap-3 md:grid-cols-[repeat(auto-fit,minmax(280px,1fr))] md:items-start">
        {sedesEnOrden.map(({ fila, estado }, n) => {
          const teToca = teTocaEn(fila);
          const orden = partesEnOrden(fila, { teToca });
          const pendientes = orden.filter((c) => fila.celdas[c].estado !== "al_dia" && fila.celdas[c].estado !== "cerrado").length;
          const abierta = fila.sede.id === pedida?.sede.id || fila.sede.id === panelFila?.sede.id;
          // La maqueta: la primera sede, si no ha cerrado y el mes es de trabajo, es la tarjeta en foco (la única sombra).
          const enFoco = n === 0 && !fila.cerrada && !enCurso;
          return (
            <li key={fila.sede.id} id={`sede-${fila.sede.id}`} data-sede={fila.sede.id} className="scroll-mt-4">
              <details
                data-tarjeta-sede=""
                data-abre-en-escritorio={fila.cerrada ? undefined : ""}
                open={abierta || undefined}
                data-en-foco={enFoco ? "" : undefined}
                className={cn("group/sede overflow-hidden rounded-xl border border-border bg-card", enFoco && "shadow-(--shadow-foco)")}
              >
                <summary className="relative flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1.5 py-3 pr-10 pl-4 hover:bg-accent [&::-webkit-details-marker]:hidden">
                  <span className="mr-auto min-w-0 text-base font-semibold break-words">{fila.sede.nombre}</span>
                  {estado.tipo === "problema" ? (
                    <Estado tipo="problema" icono={ICONO.atrasado}>
                      {estado.texto}
                    </Estado>
                  ) : (
                    <EstadoQuieto tipo={estado.tipo} icono={fila.cerrada ? ICONO.cerrado : undefined}>
                      {estado.texto}
                    </EstadoQuieto>
                  )}
                  <span data-cuenta="" className="text-xs font-semibold text-muted-foreground tabular-nums">
                    {fila.listas} de {PARTES_DEL_CIERRE.length}
                  </span>
                  <ChevronDown aria-hidden="true" className="absolute top-4 right-3.5 size-4 text-muted-foreground motion-safe:transition-transform group-open/sede:rotate-180" />
                  {/* Cada marca con el tono de la píldora de su parte (la maqueta, 20-datos.js): «Te toca a ti» en índigo; lo cerrado, en verde. */}
                  <Marcas tonos={PARTES_DEL_CIERRE.map((p) => (fila.celdas[p.clave].estado === "cerrado" ? "bien" : pildoraDe(fila, p.clave, teToca).tipo))} />
                  <span data-falta="" className="basis-full text-[0.8125rem] text-muted-foreground">
                    {faltaDeSede(fila, { teToca })}
                  </span>
                </summary>
                <ul data-partes="" aria-label={`Partes del cierre de ${fila.sede.nombre}`} className="divide-y divide-border border-t border-border">
                  {orden.map((clave) => {
                    const parte = PARTES_DEL_CIERRE.find((p) => p.clave === clave)!;
                    return (
                      <li key={clave} data-parte={clave}>
                        <EnlaceAPanel
                          href={direccionDePanel(ruta, busqueda, `parte-${fila.sede.id}-${clave}`)}
                          clave={`parte-${fila.sede.id}-${clave}`}
                          className="grid min-h-12 grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-2 gap-y-1 px-4 py-1.5 text-sm hover:bg-accent focus-visible:bg-accent"
                        >
                          <span className="font-medium">{parte.nombre}</span>
                          <Pildora p={pildoraDe(fila, clave, teToca)} />
                          <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                        </EnlaceAPanel>
                      </li>
                    );
                  })}
                </ul>
                {esContador ? (
                  <div data-pie-contador="" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border bg-muted/50 px-4 py-2.5">
                    {fila.cerrada ? (
                      <BotonDePanel panel={`reabrir-${fila.sede.id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-h-11 md:min-h-8")}>
                        <Undo2 aria-hidden="true" className="size-4" />
                        Reabrir…
                      </BotonDePanel>
                    ) : (
                      <form action={cerrarLaSede} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <input type="hidden" name="sede" value={fila.sede.id} />
                        <input type="hidden" name="mes" value={mes} />
                        {fila.lista ? (
                          <BotonDeEnvio enEspera="Cerrando…" size="sm" className="min-h-11 md:min-h-8">
                            Cerrar {mesSolo} de {fila.sede.nombre}
                          </BotonDeEnvio>
                        ) : (
                          <>
                            <Button type="button" size="sm" variant="outline" aria-disabled="true" aria-describedby={`faltan-${fila.sede.id}`} className="min-h-11 cursor-not-allowed border-transparent bg-muted text-muted-foreground hover:bg-muted md:min-h-8">
                              Cerrar {mesSolo} de {fila.sede.nombre}
                            </Button>
                            <span id={`faltan-${fila.sede.id}`} className="text-xs text-muted-foreground">
                              Faltan {pendientes}
                            </span>
                          </>
                        )}
                      </form>
                    )}
                    <BotonDePanel panel={`fuera-${fila.sede.id}`} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "min-h-11 text-primary md:min-h-8")}>
                      Fuera de la plataforma
                    </BotonDePanel>
                  </div>
                ) : null}
              </details>
            </li>
          );
        })}
      </ul>

      <section data-mas="" aria-labelledby="mas" className="overflow-hidden rounded-xl border border-border bg-card">
        <h2 id="mas" className="px-4 pt-3 pb-1 text-base font-semibold">
          Más de {mesSolo}
        </h2>
        <div className="flex flex-col divide-y divide-border">
          <div data-fila="">
<BotonDePanel panel="papel" className={FILA}>
            <span className="flex-1 font-medium">Soportes en papel</span>
            <span className="text-muted-foreground">
              {errorDePapel ? "No se pudo leer" : papel.cuantos === 0 ? "Ninguno" : (
                <>
                  <b className="cifra font-semibold text-foreground">{papel.cuantos}</b> {papel.cuantos === 1 ? "soporte" : "soportes"} · {pesos(papel.centavos.toString())}
                </>
              )}
            </span>
            <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
          </BotonDePanel>
</div>
          <div data-fila="">
<BotonDePanel panel="solo" className={FILA}>
            <span className="flex-1 font-medium">Se aprobó solo</span>
            <span className="text-muted-foreground">
              {!solos.leido ? "No se pudo leer" : solos.documentos === 0 ? "Nada" : (
                <>
                  <b className="cifra font-semibold text-foreground">{solos.documentos}</b> {solos.documentos === 1 ? "documento" : "documentos"}
                </>
              )}
            </span>
            <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
          </BotonDePanel>
</div>
          <div data-fila="">
<BotonDePanel panel="sin-sede" className={FILA}>
            <span className="flex-1 font-medium">Sin sede todavía</span>
            <span className="text-muted-foreground">
              {suma.deLaEmpresa === 0 ? "Ninguna" : (
                <>
                  <b className="cifra font-semibold text-foreground">{suma.deLaEmpresa}</b> {suma.deLaEmpresa === 1 ? "compra" : "compras"}
                </>
              )}
            </span>
            <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
          </BotonDePanel>
</div>
        </div>
      </section>

      {/* Los paneles fijos de la página: su contenido va en el HTML del servidor aunque estén cerrados. */}
      <Panel id="papel" titulo={`Soportes en papel en ${mesLargo(mes)}`}>
        {errorDePapel ? (
          <p>No se pudo leer los soportes en papel. Vuelve a cargar la página en un momento.</p>
        ) : enPapel.length === 0 ? (
          <p>Ninguno: todo lo de este mes llegó con factura electrónica.</p>
        ) : (
          <ul aria-label="Soportes en papel por sede" className="flex flex-col divide-y divide-border">
            {enPapel.map((f) => (
              <li key={f.sede} className="flex flex-col gap-0.5 py-2">
                <p className="font-semibold">
                  {f.sede}: {f.cuantos} {f.cuantos === 1 ? "soporte" : "soportes"}, por {pesos(f.centavos.toString())}
                </p>
                <p className="text-muted-foreground">{f.porTratamiento.map((g) => `${g.nombre}: ${g.cuantos} (${pesos(g.centavos.toString())})`).join(" · ")}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        id="solo"
        titulo={`Se aprobó solo en ${mesLargo(mes)}`}
        pie={
          puedeAbrir(perfil.rol, "/aprobacion", pantalla.permisos) ? (
            <Link data-slot="button" href="/aprobacion" className={buttonVariants({ variant: "outline" })}>
              Ver qué se aprueba solo
            </Link>
          ) : undefined
        }
      >
        <p>
          {!solos.leido
            ? "No se pudo leer lo que se aprobó solo. Vuelve a cargar la página en un momento."
            : solos.documentos === 0
              ? "Nada: todo lo aprobado de este mes lo aprobó una persona."
              : `${solos.documentos} ${solos.documentos === 1 ? "documento" : "documentos"}, por ${pesos(solos.centavos)}. Cada uno lo dice por dentro y en la bitácora.`}
        </p>
        {solos.politicas.length > 0 ? (
          <ul className="flex list-disc flex-col gap-1 pl-5 text-muted-foreground">
            {solos.politicas.map((frase) => (
              <li key={frase}>{frase}.</li>
            ))}
          </ul>
        ) : null}
      </Panel>

      <Panel
        id="sin-sede"
        titulo="Sin sede todavía"
        pie={
          <Link data-slot="button" href="/bandeja?vista=atencion" className={buttonVariants({ variant: "outline" })}>
            Abrir la bandeja
          </Link>
        }
      >
        <p>
          {suma.deLaEmpresa > 0
            ? `De toda la empresa, sin sede todavía: ${suma.deLaEmpresa} ${suma.deLaEmpresa === 1 ? "compra necesita" : "compras necesitan"} atención. No frenan a ninguna sede.`
            : "Ninguna: toda compra de este mes ya tiene su sede."}
        </p>
      </Panel>

      {esContador
        ? cierre.filas.map((fila) => (
            <div key={fila.sede.id} className="contents">
              <Panel id={`fuera-${fila.sede.id}`} titulo="Fuera de la plataforma" subtitulo={`${fila.sede.nombre} · ${mesLargo(mes)}`}>
                <p className="text-muted-foreground">
                  {fila.cerrada ? "La plataforma no lo hace ni comprobó que se hiciera." : "La plataforma no lo hace ni lo comprueba. Márcalo para no olvidarlo: no se guarda."}
                </p>
                {fila.cerrada ? (
                  // Cerrada, la lista no se marca: marcada diría que se hizo, y la plataforma no lo comprobó.
                  <ul className="flex list-disc flex-col gap-1 pl-5">
                    {FUERA_DE_LA_PLATAFORMA.map((tarea) => (
                      <li key={tarea}>{tarea}</li>
                    ))}
                  </ul>
                ) : (
                  <ul className="flex flex-col">
                    {FUERA_DE_LA_PLATAFORMA.map((tarea, k) => (
                      <li key={tarea}>
                        <label htmlFor={`fuera-${fila.sede.id}-${k}`} className="flex min-h-11 items-center gap-3 md:min-h-9">
                          <input id={`fuera-${fila.sede.id}-${k}`} type="checkbox" className="size-5 shrink-0 accent-primary md:size-4" />
                          {tarea}
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
                <p>
                  <Link href="/limites" className={ENLACE}>
                    Ver lo que la plataforma no hace
                  </Link>
                </p>
              </Panel>
              {fila.cerrada ? (
                <Panel id={`reabrir-${fila.sede.id}`} variante="corto" titulo={`Reabrir ${mesSolo} de ${fila.sede.nombre}`}>
                  <form action={reabrirLaSede} className="flex flex-col gap-3">
                    <input type="hidden" name="sede" value={fila.sede.id} />
                    <input type="hidden" name="mes" value={mes} />
                    <label htmlFor={`motivo-${fila.sede.id}`} className="font-medium">
                      ¿Por qué la reabres?
                    </label>
                    <textarea
                      id={`motivo-${fila.sede.id}`}
                      name="motivo"
                      rows={3}
                      required
                      minLength={3}
                      maxLength={500}
                      autoComplete="off"
                      aria-describedby={`motivo-ayuda-${fila.sede.id}`}
                      className="min-h-24 w-full rounded-lg border border-input bg-background px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-ring md:text-sm"
                    />
                    <p id={`motivo-ayuda-${fila.sede.id}`} className="text-xs text-muted-foreground">
                      La dueña recibe el aviso en su inicio y queda en la bitácora.
                    </p>
                    <BotonDeEnvio enEspera="Reabriendo…" className="min-h-11 w-full md:min-h-9">
                      Reabrir {mesSolo} de {fila.sede.nombre}
                    </BotonDeEnvio>
                  </form>
                </Panel>
              ) : null}
            </div>
          ))
        : null}

      {panelFila && panelParte ? (
        <PanelDeParte
          fila={panelFila}
          clave={panelParte.clave}
          mes={mesLargo(mes)}
          rol={perfil.rol}
          quien={quienDe(panelFila, panelParte.clave)}
          pildora={pildoraDe(panelFila, panelParte.clave, teTocaEn(panelFila))}
          cerrar={direccionDePanel(ruta, busqueda, null)}
        />
      ) : null}
    </>
  );
}

// El panel de una parte, pedido por dirección: su estado, sus líneas, lo que necesita atención, quién actúa y adónde ir.
function PanelDeParte({
  fila,
  clave,
  mes,
  rol,
  quien,
  pildora,
  cerrar,
}: {
  fila: FilaDelCierre;
  clave: ClaveParte;
  mes: string;
  rol: string;
  quien: { texto: string; teToca: boolean };
  pildora: ReturnType<typeof pildoraDeParte>;
  cerrar: string;
}) {
  const parte = PARTES_DEL_CIERRE.find((p) => p.clave === clave)!;
  const celda = fila.celdas[clave];
  const { lineas, atencion } = lineasDeParte(celda);
  const cerrada = celda.estado === "cerrado";
  const lista = celda.estado === "al_dia";
  const autorizar = clave === "nomina" && quien.teToca && rol === "dueno";
  return (
    <Panel
      id="parte"
      data-panel-parte={clave}
      abierto
      cerrar={cerrar}
      titulo={parte.nombre}
      subtitulo={`${fila.sede.nombre} · ${mes}`}
      pie={
        cerrada || lista ? undefined : autorizar ? (
          <Link data-slot="button" href="/panel" className={buttonVariants()}>
            Autorizarla en tu inicio
          </Link>
        ) : (
          <Link data-slot="button" href={`/modulos/${parte.modulo}`} className={buttonVariants({ variant: "outline" })}>
            Abrir {NOMBRE_MODULO[parte.modulo]}
          </Link>
        )
      }
    >
      <div>
        <Pildora p={pildora} />
      </div>
      {cerrada ? (
        <p>{rol === "dueno" ? "Ya no se puede cambiar. Si hay que corregir algo, el contador reabre el mes y te avisa." : "Ya no se puede cambiar. Si hay que corregir algo, el contador reabre el mes y le llega un aviso a la dueña."}</p>
      ) : lista ? (
        <p>A esta parte no le falta nada.</p>
      ) : null}
      {lineas.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {lineas.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : null}
      {atencion.map((l) => (
        <p key={l} className="flex items-start gap-1.5 font-medium text-warning-foreground">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {l}
        </p>
      ))}
      {cerrada || lista ? null : (
        <p className={cn("flex items-center gap-1.5", quien.teToca ? "font-semibold text-toca-foreground" : "text-foreground")}>
          <User aria-hidden="true" className="size-4 shrink-0" />
          {quien.texto}
        </p>
      )}
    </Panel>
  );
}
