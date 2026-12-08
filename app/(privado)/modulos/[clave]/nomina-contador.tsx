// R19 · Nómina del contador (DR-20, N7, N8; la maqueta, «Contador · nómina»): por sede, su estado y «Validar y pasar
// a la dueña» (la variante «Te la devolvió la dueña» con su motivo), y las novedades que reportaron las sedes con
// «Incluir», «Preguntarle a la sede» o «Descartar». Es la presentación propia de Nómina dentro de la única pantalla de
// módulo (decisión 0003). Sin montos en las novedades: horas o días. El aviso «Cálculo sin validar por un contador» lo
// pone la pantalla del módulo, arriba.
// R58 · Limpia (maqueta 86-modulos.js, lado «después»): «Por sede», una fila por sede con su estado y «Validar y pasar
// a la dueña» cuando hay algo por validar («Dos pasos», en su «?»); «Novedades de las sedes», una fila por novedad, y
// «Incluir», «Descartar» y «Preguntarle a la sede» en su panel; las prestaciones (en el mes que tocan) y la seguridad
// social, una fila cada una con su resultado y el detalle en su panel. Los paneles llegan cerrados en el HTML (los
// recorridos los leen sin JavaScript) y se abren también con ?panel=<clave>. Ninguna acción ni cálculo cambia.
import { comoSePaga, porcentajeDeLaNovedad } from "@/motores/nomina/extras";
import type { ParametroEntrada } from "@/motores/tipos";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ChevronRight } from "lucide-react";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { Button } from "@/components/ui/button";
import { Estado, EstadoQuieto } from "@/components/estado";
import { BotonDePanel, Panel } from "@/components/panel";
import { NO_LA_LIQUIDA } from "@/motores/nomina/novedades";
import { fechaLarga, mesLargo } from "@/nucleo/calendario";
import { estadoDeLaNomina, novedadEnPalabras } from "@/nucleo/contador";
import { EstadoDeNomina } from "./estado-de-nomina";
import { sinRol } from "@/nucleo/inicio";
import { validarNomina } from "../../_ciclo/acciones";
import { descartarNovedad, incluirNovedad, preguntarPorNovedad } from "./acciones-nomina";
import { PrestacionesDelMes } from "./prestaciones";
import { SeguridadSocialDelMes } from "./seguridad-social";

const texto = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
const VOLVER = "/modulos/nomina";
const SIN_DECIDIR = new Set(["reportada", "con_pregunta"]);
const ESTADO_DE_NOVEDAD: Record<string, string> = { reportada: "Por decidir", con_pregunta: "Le preguntaste a la sede", incluida: "Incluida", descartada: "Descartada" };


export async function NominaDelContador({ cliente, mes, sedes, pedido, cerrar }: { cliente: SupabaseClient; mes: string; sedes: { id: string; nombre: string }[]; pedido: string | null; cerrar: string }) {
  const [{ data: documentos, error: e1 }, { data: devueltas, error: e2 }, { data: novedades, error: e3 }, { data: periodos, error: e4 }, { data: tarifas }] = await Promise.all([
    // R38: el estado de cada sede es el de su nómina mensual; las prestaciones del mes van en su propia sección.
    cliente.from("documentos").select("id, sede_id, estado, validado_en, creado_en, llave_origen, tipo:explicacion->>tipo").eq("modulo", "nomina").eq("periodo", mes).neq("estado", "descartado").order("creado_en", { ascending: false }),
    cliente.from("traspasos").select("id, objeto_id, de_perfil, nota, creado_en").eq("tipo", "devolver_nomina").eq("estado", "abierto"),
    cliente.from("novedades_nomina").select("id, sede_id, periodo, empleado, tipo, fecha, minutos, dias, nota, pregunta, respuesta, estado, reportada_en, jornada, dominical_o_festivo").or(`periodo.eq.${mes},estado.in.(reportada,con_pregunta)`).order("fecha").limit(300),
    cliente.from("periodos").select("sede_id, estado").eq("modulo", "nomina").eq("mes", mes),
    // #52: las tarifas de horas, para decir junto a la novedad el porcentaje que rige en su fecha. Sin ellas, no se dice.
    cliente.from("parametros").select("clave, valor, unidad, vigente_desde, estado").or("clave.like.nomina.hora_extra%,clave.like.nomina.recargo%,clave.eq.nomina.festivos"),
  ]);
  const parametrosDeHoras = (tarifas ?? []) as ParametroEntrada[];
  // «Se paga como hora extra nocturna en festivo, con el 165 %»; sin porcentaje si la fecha no es domingo ni festivo y la
  // sede dijo recargo dominical (lo decide quien liquida).
  const conPorcentaje = (pago: string | null, n: { tipo: string; jornada: string | null; fecha: string }): string | null => {
    const porcentaje = pago && !pago.includes(", pero ") ? porcentajeDeLaNovedad(n, parametrosDeHoras) : null;
    if (!pago || !porcentaje) return pago;
    const [antes, ...despues] = pago.split(":");
    return `${antes}, ${porcentaje}${despues.length > 0 ? `:${despues.join(":")}` : ""}`;
  };
  // Sin los periodos, un mes cerrado parecería abierto y ofrecería validar: también es un error de lectura.
  if (e1 || e2 || e3 || e4) {
    return <p className="rounded-xl border border-destructive-border bg-destructive-surface p-4 text-sm text-destructive">No se pudo leer la nómina de las sedes. Vuelve a cargar la página en un momento.</p>;
  }
  const nombreDe = async (id: string): Promise<string> => {
    const { data } = await cliente.rpc("nombre_en_la_empresa", { p_perfil: id });
    return typeof data === "string" ? data : "";
  };
  const deQuien = new Map(await Promise.all([...new Set((devueltas ?? []).map((d) => texto(d.de_perfil)))].map(async (id) => [id, await nombreDe(id)] as const)));
  const conNovedades = [...new Set((novedades ?? []).map((n) => texto(n.sede_id)))];
  const empleados = new Map<string, string>();
  await Promise.all(conNovedades.map(async (sede) => {
    const { data } = await cliente.rpc("empleados_de_mi_sede", { p_sede: sede });
    for (const e of (data ?? []) as Record<string, unknown>[]) empleados.set(`${sede}|${texto(e.identificacion)}`, texto(e.nombre));
  }));
  const nombreDeSede = new Map(sedes.map((s) => [s.id, s.nombre]));
  const cerradas = new Set((periodos ?? []).filter((p) => p.estado === "cerrado").map((p) => texto(p.sede_id)));

  const porSede = sedes.map((s) => {
    // R38: sin las prestaciones (las de la plataforma, por su llave, y los pagos de la historia, por su tipo).
    const doc = (documentos ?? []).find((d) => texto(d.sede_id) === s.id && !texto(d.llave_origen).startsWith("prestaciones:") && !["prima", "cesantias"].includes(texto(d.tipo)));
    const devuelta = doc ? (devueltas ?? []).find((t) => texto(t.objeto_id) === texto(doc.id)) : undefined;
    const sinDecidir = (novedades ?? []).filter((n) => texto(n.sede_id) === s.id && texto(n.periodo) === mes && SIN_DECIDIR.has(texto(n.estado))).length;
    const e = estadoDeLaNomina({
      documento: doc ? { id: texto(doc.id), estado: texto(doc.estado), validadoEn: doc.validado_en ? texto(doc.validado_en) : null } : null,
      devuelta: devuelta ? { de: deQuien.get(texto(devuelta.de_perfil)) || "La dueña", cuando: texto(devuelta.creado_en), motivo: texto(devuelta.nota) } : null,
      novedadesSinDecidir: sinDecidir,
      mesCerrado: cerradas.has(s.id),
    });
    return { s, doc, e, devuelta: Boolean(devuelta), sinDecidir };
  });
  const listaDeNovedades = (novedades ?? []).map((n) => ({
    id: texto(n.id), sede: nombreDeSede.get(texto(n.sede_id)) ?? "", empleado: empleados.get(`${texto(n.sede_id)}|${texto(n.empleado)}`) || "Empleado sin nombre" /* nunca la cédula */, periodo: texto(n.periodo),
    que: novedadEnPalabras({ tipo: texto(n.tipo), minutos: n.minutos === null ? null : Number(n.minutos), dias: n.dias === null ? null : texto(n.dias) }), tipo: texto(n.tipo),
    fecha: texto(n.fecha), nota: texto(n.nota), pregunta: texto(n.pregunta), respuesta: texto(n.respuesta), estado: texto(n.estado),
    // R37: cómo se paga, por la jornada que dijo la sede y el domingo o festivo que dedujo la base.
    pago: conPorcentaje(
      comoSePaga({ tipo: texto(n.tipo), jornada: n.jornada === null || n.jornada === undefined ? null : texto(n.jornada), fecha: texto(n.fecha), dominical_o_festivo: n.dominical_o_festivo === true }),
      { tipo: texto(n.tipo), jornada: n.jornada === null || n.jornada === undefined ? null : texto(n.jornada), fecha: texto(n.fecha) },
    ),
  }));
  // Con novedades sin decidir no se valida (se decide primero): ese botón queda inactivo con su razón y no es el primario.
  const primeraParaValidar = porSede.find((x) => x.e.accion === "validar" && x.sinDecidir === 0)?.s.id;

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="por-sede" id="devuelta" className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <h2 id="por-sede" className="text-base font-semibold">
            Por sede<span className="sr-only"> · {mesLargo(mes)}</span>
          </h2>
          <AyudaAlTocar titulo="Dos pasos">
            <p>Tú la validas; la dueña la autoriza. No puede ser la misma persona.</p>
            <p>La nómina solo la ven quienes tienen su permiso: la dueña y tú.</p>
          </AyudaAlTocar>
        </div>
        <ul aria-label="Nómina por sede" className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
          {porSede.map(({ s, doc, e, devuelta, sinDecidir }) => (
            <li key={s.id} data-fila="" data-sede-nomina={s.id} className="flex flex-col gap-1 py-2 pr-3 pl-4">
              <div className="flex min-h-10 flex-wrap items-center gap-x-2.5 gap-y-1.5">
                <h3 className="min-w-0 flex-[1_1_7rem] font-semibold">{s.nombre}</h3>
                <EstadoDeNomina e={e} />
                {e.accion === "validar" && doc && sinDecidir > 0 ? (
                  <Button type="button" size="sm" variant="outline" aria-disabled="true" aria-describedby={`validar-ayuda-${s.id}`} className="min-h-11 cursor-not-allowed opacity-60 md:min-h-8">
                    Validar y pasar a la dueña
                  </Button>
                ) : e.accion === "validar" && doc ? (
                  <form action={validarNomina}>
                    <input type="hidden" name="documento" value={texto(doc.id)} />
                    <input type="hidden" name="volver" value={VOLVER} />
                    <BotonDeEnvio size="sm" variant={s.id === primeraParaValidar ? "default" : "outline"} className="min-h-11 md:min-h-8" enEspera="Validando…">
                      Validar y pasar a la dueña
                    </BotonDeEnvio>
                  </form>
                ) : null}
                {doc ? (
                  <a href={`/documentos/${texto(doc.id)}`} aria-label={`Ver la liquidación de ${s.nombre}`} className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm text-primary underline underline-offset-4 md:min-h-8">
                    Ver
                  </a>
                ) : null}
              </div>
              {/* La devuelta trae el motivo de la dueña: a la vista. Lo demás lo dice el estado. */}
              {devuelta ? <p className="text-sm">{e.detalle}</p> : <p className="sr-only">{e.detalle}</p>}
              {e.accion === "validar" && doc && sinDecidir > 0 ? (
                <a id={`validar-ayuda-${s.id}`} href="#novedades" className="inline-flex min-h-11 w-fit items-center text-xs text-primary underline underline-offset-4 md:min-h-6">
                  Primero decide {sinDecidir === 1 ? "su novedad" : `sus ${sinDecidir} novedades`}
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="novedades-t" id="novedades" className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <h2 id="novedades-t" className="text-base font-semibold">
            Novedades de las sedes{listaDeNovedades.length > 0 ? <> <span className="cifra font-semibold text-muted-foreground">{listaDeNovedades.length}</span></> : null}
          </h2>
          <AyudaAlTocar titulo="Novedades de las sedes">
            <p>Las reporta cada sede desde Mi sede: qué pasó, a quién, qué día y cuántas horas o días, sin montos. Las que incluyes entran a la liquidación como si vinieran en el archivo de novedades. {NO_LA_LIQUIDA}</p>
          </AyudaAlTocar>
        </div>
        {listaDeNovedades.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">Ninguna sede reportó novedades de {mesLargo(mes)} y no queda ninguna por decidir.</p>
        ) : (
          <>
            <ul aria-label="Novedades de nómina de las sedes" className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
              {listaDeNovedades.map((n) => {
                const porDecidir = SIN_DECIDIR.has(n.estado);
                return (
                  <li key={n.id} data-fila="" data-novedad={n.id}>
                    <BotonDePanel panel={`novedad-${n.id}`} className="flex min-h-12 w-full cursor-pointer items-center gap-x-3 px-4 py-2 text-left hover:bg-accent focus-visible:-outline-offset-2">
                      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="flex min-w-0 flex-[1_1_12rem] flex-col">
                          <span className="font-semibold">{sinRol(n.empleado)}</span>
                          <span className="text-xs text-muted-foreground">
                            {" "}{n.sede}{n.periodo !== mes ? ` · ${mesLargo(n.periodo)}` : ""} · {n.que}
                          </span>
                        </span>{" "}
                        {/* «Por decidir» va en el número del título; la píldora solo dice lo distinto (la maqueta). */}
                        {n.estado === "reportada" && !n.respuesta ? <span className="sr-only">Por decidir</span> : porDecidir ? <Estado tipo="transito">{n.respuesta && n.estado === "reportada" ? "Respondió la sede" : ESTADO_DE_NOVEDAD[n.estado]}</Estado> : <EstadoQuieto tipo={n.estado === "incluida" ? "bien" : "transito"}>{ESTADO_DE_NOVEDAD[n.estado] ?? n.estado}</EstadoQuieto>}
                      </span>
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    </BotonDePanel>
                  </li>
                );
              })}
            </ul>
            {listaDeNovedades.map((n) => {
              const id = `novedad-${n.id}`;
              const ver = pedido === id;
              const porDecidir = SIN_DECIDIR.has(n.estado);
              return (
                <Panel
                  key={ver ? `${id}-abierto` : id}
                  id={id}
                  abierto={ver}
                  cerrar={cerrar}
                  titulo={n.que}
                  subtitulo={`${sinRol(n.empleado)} · ${n.sede}${n.periodo !== mes ? ` · ${mesLargo(n.periodo)}` : ""}`}
                  pie={
                    porDecidir ? (
                      <>
                        <form action={incluirNovedad} className="flex">
                          <input type="hidden" name="novedad" value={n.id} />
                          <input type="hidden" name="volver" value={VOLVER} />
                          <BotonDeEnvio className="min-h-11 flex-1" enEspera="Incluyendo…" aria-label={`Incluir: ${n.que}, ${sinRol(n.empleado)}`}>
                            Incluir
                          </BotonDeEnvio>
                        </form>
                        <form action={descartarNovedad} className="flex">
                          <input type="hidden" name="novedad" value={n.id} />
                          <input type="hidden" name="volver" value={VOLVER} />
                          <BotonDeEnvio variant="outline" className="min-h-11 flex-1" enEspera="Descartando…" aria-label={`Descartar: ${n.que}, ${sinRol(n.empleado)}`}>
                            Descartar
                          </BotonDeEnvio>
                        </form>
                      </>
                    ) : undefined
                  }
                >
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                    <dt className="text-muted-foreground">Cuándo</dt>
                    <dd>{fechaLarga(n.fecha).replace(/ de \d{4}$/, "")}</dd>
                    <dt className="text-muted-foreground">Estado</dt>
                    <dd>{n.respuesta && n.estado === "reportada" ? "Respondió la sede" : ESTADO_DE_NOVEDAD[n.estado] ?? n.estado}</dd>
                    {n.nota ? (
                      <>
                        <dt className="text-muted-foreground">Nota</dt>
                        <dd>«{n.nota}»</dd>
                      </>
                    ) : null}
                    {n.pago ? (
                      <>
                        <dt className="text-muted-foreground">Cómo se paga</dt>
                        <dd>{n.pago}.</dd>
                      </>
                    ) : null}
                    {n.pregunta ? (
                      <>
                        <dt className="text-muted-foreground">Preguntaste</dt>
                        <dd>«{n.pregunta}»</dd>
                      </>
                    ) : null}
                    {n.respuesta ? (
                      <>
                        <dt className="text-muted-foreground">La sede respondió</dt>
                        <dd className="font-medium">«{n.respuesta}»</dd>
                      </>
                    ) : null}
                  </dl>
                  {(n.tipo === "incapacidad" || n.tipo === "vacaciones") && n.estado !== "descartada" ? <p className="text-warning-foreground">No entra al cálculo de hoy: regístrala a mano en World Office.</p> : null}
                  {porDecidir ? (
                    <details>
                      <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm text-primary underline underline-offset-4 md:min-h-6">Preguntarle a la sede</summary>
                      <form action={preguntarPorNovedad} className="mt-2 flex flex-col gap-2">
                        <input type="hidden" name="novedad" value={n.id} />
                        <input type="hidden" name="volver" value={VOLVER} />
                        <label htmlFor={`pregunta-${n.id}`} className="text-xs font-medium">Tu pregunta para {n.sede}</label>
                        <textarea id={`pregunta-${n.id}`} name="pregunta" required minLength={3} maxLength={280} rows={2} autoComplete="off" aria-describedby={`pregunta-ayuda-${n.id}`} className="min-h-24 rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm" />
                        <p id={`pregunta-ayuda-${n.id}`} className="text-xs text-muted-foreground">Le aparece en Mi sede. Pídele que no escriba diagnósticos.</p>
                        <BotonDeEnvio size="sm" variant="outline" className="min-h-11 w-fit md:min-h-8" enEspera="Enviando…">
                          Mandarle la pregunta
                        </BotonDeEnvio>
                      </form>
                    </details>
                  ) : null}
                </Panel>
              );
            })}
          </>
        )}
      </section>

      <PrestacionesDelMes
        cliente={cliente} mes={mes} sedes={sedes} cerradas={cerradas} pedido={pedido} cerrar={cerrar}
        devueltas={new Map((devueltas ?? []).map((t) => [texto(t.objeto_id), { de: deQuien.get(texto(t.de_perfil)) || "La dueña", cuando: texto(t.creado_en), motivo: texto(t.nota) }] as const))}
      />

      {/* R39: la planilla PILA de cada sede contra lo que calculó la nómina. */}
      <SeguridadSocialDelMes cliente={cliente} mes={mes} sedes={sedes} pedido={pedido} cerrar={cerrar} />
    </div>
  );
}
