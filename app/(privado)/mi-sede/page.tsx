import { SinPermiso } from "@/components/sin-permiso";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Camera, ChevronRight, CircleCheck, Clock, CornerUpLeft, FileWarning, ListChecks, MessageCircle, PackageCheck, Paperclip, Users, Wallet, type LucideIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Anuncio } from "@/components/anuncio";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { Esqueleto } from "@/components/esqueleto";
import { Estado, EstadoQuieto } from "@/components/estado";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Plegable } from "@/components/plegable";
import { PorDondeEmpiezo } from "@/components/por-donde-empiezo";
import { leerPantallaMiSede } from "@/lib/mi-sede";
import { accesoDe } from "@/nucleo/acceso";
import { FilasDePedidos, HojasDePedidos, resumenDePedidos } from "@/components/planeacion/pedidos";
import { direccionDePanel, panelPedido } from "@/nucleo/direccion-de-panel";
import { sesionDePantalla } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { AYUDA } from "@/nucleo/ayuda";
import { msHasta } from "@/nucleo/deshacer";
import { Deshacer, FocoAlCargar } from "@/components/deshacer";
import { confirmarRecibo, deshacerReciboReciente, porQueYaNoSeDeshaceElRecibo, porQueYaNoSeRetira, retirarCargaReciente, terminarPrimerUso } from "../_ciclo/acciones";
import { fechaHoraLarga, mesLargo } from "@/nucleo/calendario";
import { repartoDeTeFalta, resumenDeConPlazo } from "@/nucleo/mi-sede-limpia";
import { fechaCorta } from "@/nucleo/panel";
import { loQueMande, numeroDeTeFalta, tareasDeMiSede, tituloDeTeFalta, type IconoDeTarea, type Tarea } from "@/nucleo/mi-sede";
import { hoy } from "@/nucleo/tiempo";

export const metadata: Metadata = { title: "Mi sede" };

const ICONO: Record<IconoDeTarea, LucideIcon> = { devuelto: CornerUpLeft, caja: Wallet, archivo: FileWarning, compra: PackageCheck, pregunta: MessageCircle, novedad: Users, soporte: Camera };
const ES_UUID = /^[0-9a-f-]{36}$/i;
const conMayuscula = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
// El nombre del saludo, como la maqueta («Hola, Luz Dary»): con tres palabras o más, las dos primeras; si no, la
// primera [S: «María López Restrepo» saldría «María López»; no hay un campo de nombre corto].
function nombreCorto(nombre: string): string {
  const palabras = nombre.replace(/\s*\([^)]*\)\s*$/, "").trim().split(/\s+/);
  return (palabras.length >= 3 ? palabras.slice(0, 2) : palabras.slice(0, 1)).join(" ") || nombre;
}

function Titulo({ sede }: { sede: string }) {
  return <h1 className="text-2xl font-bold tracking-tight">{sede ? `Mi sede: ${sede}` : "Mi sede"}</h1>;
}

// Una fila de «Te falta hoy» (la maqueta de la limpieza): título, el porqué en una línea, estado y un solo botón (dos en
// «Lo que llegó»). En el teléfono el botón va debajo, a lo ancho; en escritorio, a la derecha. Solo la primera lleva el
// botón índigo y se destaca.
function FilaDeTarea({ tarea, primaria }: { tarea: Tarea; primaria: boolean }) {
  const Icono = ICONO[tarea.icono];
  const clase = cn(buttonVariants({ variant: primaria ? "default" : "outline", size: "lg" }), "h-auto min-h-12 whitespace-normal py-2 text-center md:min-h-10");
  return (
    <li
      className={cn(
        // El estado lo dice la píldora; el borde, neutro (DESIGN.md: el color de estado, solo en el estado).
        "flex flex-col gap-3 rounded-xl border border-border bg-card p-4 md:flex-row md:items-center md:justify-between",
        primaria && "shadow-(--shadow-foco)",
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <Icono aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div className="flex min-w-0 flex-col gap-1">
          <strong className="text-base font-semibold break-words">{tarea.titulo}</strong>
          <p className="text-[0.8125rem] break-words text-muted-foreground">{tarea.porque}</p>
          {tarea.cuenta ? (
            <Estado tipo={tarea.estado.tipo} className="mt-0.5 self-start">{tarea.estado.texto}</Estado>
          ) : (
            <EstadoQuieto tipo={tarea.estado.tipo} icono={Clock} className="mt-0.5 self-start">{tarea.estado.texto}</EstadoQuieto>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 md:shrink-0 md:flex-nowrap">
        {tarea.llegoTodo ? (
          <form action={confirmarRecibo} className="flex-auto basis-36 md:basis-auto">
            <input type="hidden" name="documento" value={tarea.llegoTodo.documento} />
            <input type="hidden" name="como" value="todo" />
            <input type="hidden" name="proveedor" value={tarea.llegoTodo.proveedor} />
            <input type="hidden" name="volver" value="/mi-sede" />
            <BotonDeEnvio enEspera="Guardando…" variant={primaria ? "default" : "outline"} size="lg" className={cn(clase, "w-full gap-2")} {...(primaria ? { "data-primario": "" } : {})}>
              <CircleCheck aria-hidden="true" className="size-5" />
              Llegó todo<span className="sr-only"> de {tarea.llegoTodo.proveedor}</span>
            </BotonDeEnvio>
          </form>
        ) : (
          <Link href={tarea.boton.href} className={cn(clase, "flex-auto basis-36 md:flex-none md:basis-auto")} {...(primaria ? { "data-primario": "" } : {})}>
            {tarea.boton.texto}
            <span className="sr-only">: {tarea.titulo}</span>
          </Link>
        )}
        {tarea.segundo ? (
          <Link href={tarea.segundo.href} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 flex-auto basis-36 whitespace-normal py-2 text-center md:min-h-10 md:basis-auto")}>
            {tarea.segundo.texto}
            <span className="sr-only"> de {tarea.llegoTodo?.proveedor ?? ""}</span>
          </Link>
        ) : null}
      </div>
    </li>
  );
}

// R36: una sugerencia calculada hace más de siete días ya no es «de esta semana»: se dice.
const calculadaHaceMucho = (generada: string, hoy: string): boolean => Date.parse(`${hoy}T00:00:00-05:00`) - Date.parse(generada) > 7 * 86_400_000;

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/mi-sede");
  if (!pantalla.permitida) return <SinPermiso titulo={"Mi sede"} duena={pantalla.duena} />;
  const { cliente, perfil, vista } = pantalla;
  const parametros = await searchParams;
  const fecha = hoy();
  if (!perfil.sede_id) {
    return (
      <>
        <Titulo sede="" />
        <div className="flex flex-col gap-2 rounded-xl border bg-card border-border p-4 text-sm">
          <p className="font-semibold">Tu usuario no tiene una sede asignada.</p>
          <p className="text-muted-foreground">Sin sede no hay nada que cargar. Pídele a la dueña que te la asigne en Personas y accesos.</p>
        </div>
      </>
    );
  }

  // R36: «Lo que te toca pedir esta semana», si la persona ve la planeación de su sede (permiso «ver», R26).
  const vePlaneacion = accesoDe(perfil.rol, pantalla.permisos).puede("ver", "planeacion", perfil.sede_id);
  // R46: la guía, la sede, los módulos, el pedido y lo que falta, en dos vueltas a lo sumo (lib/mi-sede.ts).
  const lectura = await leerPantallaMiSede(cliente, { perfilId: perfil.id, sedeId: perfil.sede_id, hoy: fecha, vePlaneacion });
  const guiaPendiente = !vista && (lectura.guiaPendiente || typeof parametros.guia === "string");
  const { sede, modulos, pedido, leido } = lectura;
  if (!sede || !leido.ok) {
    return (
      <>
        <Titulo sede={sede?.nombre ?? ""} />
        <div role="alert" className="flex flex-col gap-2 rounded-xl border border-destructive-border bg-destructive-surface p-4 text-sm">
          <p className="font-semibold text-destructive">No se pudo leer lo que te falta hoy.</p>
          <p>Nada se perdió. Vuelve a cargar la página en un momento.</p>
          <div>
            <Link href="/mi-sede" className={buttonVariants({ variant: "outline" })}>
              Cargar otra vez
            </Link>
          </div>
        </div>
      </>
    );
  }
  const d = leido.datos;
  const tareas = tareasDeMiSede(d.filas, {
    hoy: fecha,
    sede: sede.nombre,
    compras: d.compras.map((c) => ({ documento: c.documento_id, proveedor: c.proveedor, fecha: c.fecha, totalCentavos: c.total_centavos })),
    archivos: d.archivos,
    documentos: d.documentos,
    reportaNovedades: true,
    ...(d.auxiliar ? { auxiliar: d.auxiliar } : {}),
    ...(d.contador ? { contador: d.contador } : {}),
  });
  const numero = numeroDeTeFalta(tareas);
  const mandado = loQueMande(d.mande, { hoy: fecha, ...(d.auxiliar ? { auxiliar: d.auxiliar } : {}), ...(d.contador ? { contador: d.contador } : {}), proveedores: d.proveedores });
  const subeSoportes = modulos.includes("compras");

  // La confirmación de una carga o de lo que llegó: llega en la dirección, con «Deshacer» mientras corre su ventana.
  const aviso = textoDe(parametros.aviso);
  const restanteMs = msHasta(textoDe(parametros.hasta));
  const recibido = /recibido, sin procesar/i.test(aviso);
  const carga = textoDe(parametros.carga);
  const cargada = ES_UUID.test(carga) && restanteMs > 0 ? carga : null;
  const recibo = textoDe(parametros.recibo);
  const confirmado = ES_UUID.test(recibo) && aviso !== "";
  const reciboReciente = confirmado && restanteMs > 0 ? recibo : null;
  const foco = textoDe(parametros.foco);

  const { hoy: deHoy, conPlazo, primaria: clavePrimaria, subirEsPrincipal } = repartoDeTeFalta(tareas);
  // «Por dónde empiezo» (M3, A): el primer paso se marca con los datos (no le falta nada hoy); los otros dos, al visitarlos.
  const pasos = (AYUDA.colaborador.porDondeEmpiezo ?? []).map((p, i) =>
    i === 0 ? { titulo: p.titulo, href: p.ruta, hecho: numero === 0, soloConDatos: true } : { titulo: p.titulo, href: p.ruta, hecho: false },
  );
  const mesEnPalabras = conMayuscula(mesLargo(d.mes));
  // M4, A: en contorno mientras haya un pendiente con botón índigo; si no, es el principal.
  const subir = (fijo: boolean) => (
    <Link
      href="/mi-sede/subir"
      className={cn(buttonVariants({ variant: subirEsPrincipal ? "default" : "outline", size: "lg" }), "h-auto min-h-12 w-full gap-2 whitespace-normal py-2.5 text-center text-base md:min-h-10 md:w-auto")}
      {...(subirEsPrincipal && fijo ? { "data-primario": "" } : {})}
    >
      <Paperclip aria-hidden="true" className="size-5" />
      Subir un recibo o una factura en papel
    </Link>
  );

  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Hola, {nombreCorto(perfil.nombre)}</h1>
            <AyudaAlTocar titulo="Mi sede">
              <p>«Te falta hoy» es tu lista corta, con lo más urgente arriba. Lo que tiene plazo va en «Con plazo», debajo.</p>
              <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
                {d.mesCerrado ? (
                  <>
                    <EstadoQuieto tipo="bien">{mesEnPalabras}: cerrado</EstadoQuieto>
                    <span>Lo cerró el contador.</span>
                  </>
                ) : (
                  <>
                    <EstadoQuieto tipo="transito" icono={Clock}>{mesEnPalabras}: en cierre</EstadoQuieto>
                    <span>Lo cierra el contador cuando las 7 partes estén listas.</span>
                  </>
                )}
              </p>
            </AyudaAlTocar>
          </div>
          <p className="text-sm text-muted-foreground">
            Sede {sede.nombre} · {fechaCorta(fecha)}
          </p>
        </div>
        {subeSoportes ? <div className="hidden shrink-0 md:block">{subir(false)}</div> : null}
      </div>

      {recibido ? (
        <section aria-labelledby="recibido" className="aparece flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-(--shadow-foco)">
          <h2 id="recibido" tabIndex={-1} className="flex items-center gap-2 text-lg font-semibold">
            <Clock aria-hidden="true" className="size-5 text-muted-foreground" />
            Recibido, sin procesar
          </h2>
          <p className="text-sm break-words">{aviso}</p>
          {cargada ? (
            <Deshacer sinMarco texto={`Recibido, sin procesar. ${aviso}`} accion={retirarCargaReciente} campos={{ fuente: cargada, volver: "/mi-sede" }} etiqueta="Deshacer la carga" restanteMs={restanteMs} vencido="Ya no se puede deshacer: pasaron los 5 segundos. Si no era ese archivo, avísale al contador." focoAlVencer="recibido" consultar={porQueYaNoSeRetira.bind(null, cargada)} />
          ) : (
            <Anuncio texto={`Recibido, sin procesar. ${aviso}`} />
          )}
        </section>
      ) : null}
      {confirmado ? (
        <section aria-labelledby="confirmado" className="aparece flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-(--shadow-foco)">
          <h2 id="confirmado" tabIndex={-1} className="flex items-center gap-2 text-lg font-semibold">
            <PackageCheck aria-hidden="true" className="size-5 text-success-foreground" />
            Recibido en la sede
          </h2>
          <p className="text-sm break-words">{aviso}</p>
          {reciboReciente ? (
            <Deshacer sinMarco texto={aviso} accion={deshacerReciboReciente} campos={{ recibo: reciboReciente, volver: "/mi-sede" }} etiqueta="Deshacer lo que confirmaste" restanteMs={restanteMs} vencido="Ya no se puede deshacer: pasaron los 5 segundos. Si te equivocaste, avísale a la auxiliar." focoAlVencer="confirmado" consultar={porQueYaNoSeDeshaceElRecibo.bind(null, reciboReciente)} />
          ) : (
            <Anuncio texto={aviso} />
          )}
        </section>
      ) : null}
      <Avisos aviso={recibido || confirmado ? "" : aviso} error={textoDe(parametros.error)} />
      {foco === "te-falta" || foco === "por-confirmar" ? <FocoAlCargar id="te-falta" /> : null}

      {guiaPendiente && pasos.length > 0 ? <PorDondeEmpiezo pasos={pasos} cerrar={terminarPrimerUso} guia="mi-sede" seMarcaAlVisitar /> : null}

      <section aria-labelledby="te-falta" className="flex flex-col gap-2.5">
        <h2 id="te-falta" tabIndex={-1} className="flex scroll-mt-4 items-center gap-2 text-lg font-semibold">
          {numero > 0 ? <ListChecks aria-hidden="true" className="size-5" /> : <CircleCheck aria-hidden="true" className="size-5 text-success-foreground" />}
          {tituloDeTeFalta(numero)}
          {numero > 0 ? (
            <span className="inline-flex min-w-7 items-center justify-center rounded-full bg-foreground px-2 text-sm font-semibold text-background tabular-nums">
              <span className="sr-only">: </span>
              {numero}
            </span>
          ) : null}
        </h2>
        {deHoy.length > 0 ? (
          <ul className="flex flex-col gap-2.5">
            {deHoy.map((t) => (
              <FilaDeTarea key={t.clave} tarea={t} primaria={t.clave === clavePrimaria} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Cuando llegue una compra a tu sede o alguien te pregunte algo, aparece aquí.</p>
        )}
      </section>

      {conPlazo.length > 0 ? (
        <Plegable titulo="Con plazo" resumen={resumenDeConPlazo(conPlazo)} data-plegable="con-plazo">
          <ul className="-mx-4 -my-3 flex flex-col divide-y divide-border">
            {conPlazo.map((t) => {
              const Icono = ICONO[t.icono];
              return (
                <li key={t.clave}>
                  <Link href={t.boton.href} className="flex min-h-12 items-center gap-3 px-4 py-2.5 hover:bg-accent focus-visible:-outline-offset-2">
                    <Icono aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-medium break-words">{t.titulo}</span>
                      <span className="text-[0.8125rem] break-words text-muted-foreground">{t.porque}</span>
                    </span>
                    <span className="shrink-0 font-medium text-primary">
                      {t.boton.texto}
                      <span className="sr-only">: {t.titulo}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Plegable>
      ) : null}

      {vePlaneacion ? (
        <section aria-labelledby="pedir">
          <Plegable idTitulo="pedir" titulo="Lo que te toca pedir esta semana" resumen={pedido ? `${resumenDePedidos(pedido.filas)}${calculadaHaceMucho(pedido.generado_en, fecha) ? " · calculado hace más de una semana" : ""}` : "Sin calcular"} abierto={(panelPedido(parametros) ?? "").startsWith("pedido-") || (pedido !== null && calculadaHaceMucho(pedido.generado_en, fecha))} data-plegable="pedir">
            {pedido ? (
              <>
                <div className="flex items-start gap-2 text-[0.8125rem] text-muted-foreground">
                  <p className="flex-1">
                    {calculadaHaceMucho(pedido.generado_en, fecha) ? <span className="font-medium text-foreground">Es lo último que se calculó y tiene más de una semana: pídele a la dueña o al contador que la calcule otra vez. </span> : null}
                    Calculado el {fechaHoraLarga(pedido.generado_en)}
                  </p>
                  <AyudaAlTocar titulo="Lo que te toca pedir esta semana">
                    <p>Por proveedor, con lo que se consumió en las últimas semanas y lo que hay en la sede. El costo es el promedio: el precio lo confirma el proveedor.</p>
                  </AyudaAlTocar>
                </div>
                <FilasDePedidos filas={pedido.filas} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Todavía no hay sugerencia de compra para tu sede. La calcula la dueña o el contador en Planeación, con el conteo y las ventas.</p>
            )}
          </Plegable>
          {pedido ? <HojasDePedidos filas={pedido.filas} sede={sede.nombre} abierto={panelPedido(parametros)} cerrar={direccionDePanel("/mi-sede", parametros, null)} /> : null}
        </section>
      ) : null}

      <section aria-labelledby="mandaste">
      <Plegable idTitulo="mandaste" titulo="Lo que mandaste hace poco" resumen={String(mandado.length)} data-plegable="mandaste">
        <ul className="-mx-4 -my-3 flex flex-col divide-y divide-border">
          {mandado.length === 0 ? (
            <li className="px-4 py-3 text-sm text-muted-foreground">No mandaste nada en las últimas dos semanas. Lo que subas, confirmes o cuadres aparece aquí, con quién lo tiene.</li>
          ) : (
            mandado.slice(0, 3).map((m) => (
              <li key={m.clave} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5">
                <div className="min-w-0 flex-[1_1_12rem]">
                  <p className="text-sm break-words">
                    <span className="font-medium">{m.titulo}</span>
                    <span className="text-muted-foreground"> · {m.cuando}</span>
                  </p>
                  <p className="text-xs break-words text-muted-foreground">{m.detalle}</p>
                </div>
                {m.estado.tipo === "bien" ? <EstadoQuieto tipo="bien" className="shrink-0">{m.estado.texto}</EstadoQuieto> : <Estado tipo={m.estado.tipo} className="shrink-0">{m.estado.texto}</Estado>}
              </li>
            ))
          )}
          <li>
            <Link href="/mi-sede/cargaste" className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 font-medium text-primary hover:bg-accent focus-visible:-outline-offset-2">
              <span>
                Ver todo<span className="sr-only"> lo que cargaste</span>
              </span>
              <ChevronRight aria-hidden="true" className="size-4" />
            </Link>
          </li>
        </ul>
      </Plegable>
      </section>

      {/* M4, A: en el teléfono, fijo abajo; al final del contenido, así que al llegar abajo no tapa nada. */}
      {subeSoportes ? (
        <div data-barra-fija="" className="zona-segura-abajo sticky bottom-0 z-10 -mx-4 mt-auto -mb-8 border-t border-border bg-background/95 px-4 pt-2 backdrop-blur-sm md:hidden">
          {subir(true)}
        </div>
      ) : null}
    </>
  );
}

// La página en sí no espera datos: el contenido llega dentro de su propio límite de espera.
export default function MiSede({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Mi sede" />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
