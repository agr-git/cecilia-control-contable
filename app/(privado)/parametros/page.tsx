import { SinPermiso } from "@/components/sin-permiso";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, ChevronRight, Lock, Pencil, Plus, TriangleAlert } from "lucide-react";
import { Esqueleto } from "@/components/esqueleto";
import { EstadoQuieto } from "@/components/estado";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { BuscadorDeParametros } from "@/components/buscador-de-parametros";
import { BotonDePanel, EnlaceAPanel, Panel } from "@/components/panel";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { sesionDePantalla } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { fechaLarga } from "@/nucleo/calendario";
import { direccionDePanel, panelPedido } from "@/nucleo/direccion-de-panel";
import {
  GRUPOS_DE_DECISIONES,
  GRUPOS_FIJOS,
  clavesDelFormulario,
  esDecisionDeLaEmpresa,
  grupoDeParametro,
  historiaDeParametro,
  nombreDeParametro,
  normalizarBusqueda,
  unaFilaPorParametro,
  valorCorto,
  valorEnPantalla,
  type GrupoDeParametros,
  type VigenciaGuardada,
} from "@/nucleo/parametros";
import type { Rol } from "@/nucleo/permisos";
import { hoy } from "@/nucleo/tiempo";
import { agregarParametro } from "./acciones";

export const metadata: Metadata = { title: "Parámetros" };

// Tarifas y valores legales, cada uno con su vigencia, su norma y su estado. Un valor no se edita ni se borra:
// se agrega otro con fecha de inicio, y cada documento usa el que regía en su fecha.
// R54 · Limpieza visual (maquetas/limpieza/_partes/80-parametros.js, lado «después»; reglas 7, 8 y 12): un buscador y
// los grupos; a la vista, las decisiones de la empresa; nómina, impuestos y cuentas en «Ver los fijos». Cada parámetro
// es una fila con su nombre y el valor que rige hoy; lo demás (nombre técnico, fecha, fuente, estado y los valores
// anteriores) va en su panel, que se abre por dirección (?panel=parametro-<clave>) y solo entonces lo pinta el
// servidor. Un solo botón arriba (L1): la dueña cambia una decisión; el contador agrega cualquier valor. El formulario
// y la acción son los de antes, en un panel que llega siempre en el HTML.

const RUTA = "/parametros";
const TEXTO_DE_ENTRADA = "Tarifas y valores legales, con la fecha desde la que rigen y la norma que los respalda. Un valor no se edita: se agrega otro con su fecha de inicio, y cada documento usa el que regía en su fecha.";
const SIN_VALIDAR = "Ningún valor fue validado por un contador";
const PANEL_AGREGAR = "agregar";
const PREFIJO_PANEL = "parametro-";

function EstadoDeVigencia({ estado }: { estado: string }) {
  return estado === "verificado" ? <EstadoQuieto tipo="bien">Verificado</EstadoQuieto> : <EstadoQuieto tipo="atencion">Supuesto</EstadoQuieto>;
}

// Una fila: nombre y valor que rige hoy. El toque abre el panel del parámetro.
function FilaDeParametro({ fila, href }: { fila: VigenciaGuardada; href: string }) {
  const nombre = nombreDeParametro(fila.clave);
  return (
    <li data-parametro={fila.clave} data-buscar={normalizarBusqueda(`${nombre} ${fila.clave}`)}>
      <EnlaceAPanel href={href} clave={`${PREFIJO_PANEL}${fila.clave}`} className="flex min-h-12 items-center gap-3 px-4 py-2 hover:bg-accent focus-visible:bg-accent">
        <span className="min-w-0 flex-1 text-pretty">{nombre}</span>{" "}
        <b className="shrink-0 text-right font-semibold tabular-nums [overflow-wrap:anywhere]">{valorCorto(fila.valor, fila.unidad)}</b>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </EnlaceAPanel>
    </li>
  );
}

// Un grupo plegado, con su conteo.
// Llega abierto si trae la fila del panel pedido: al cerrar el panel, el foco vuelve a esa fila, que se ve.
function Grupo({ grupo, filas, aPanel, abierta }: { grupo: GrupoDeParametros; filas: VigenciaGuardada[]; aPanel: (clave: string) => string; abierta: string }) {
  if (filas.length === 0) return null;
  return (
    <details data-grupo={grupo.nombre} open={filas.some((f) => f.clave === abierta)} className="group/grupo border-t border-border first-of-type:border-t-0">
      <summary className="flex min-h-12 cursor-pointer items-center gap-2.5 px-4 py-2 hover:bg-accent">
        <span className="flex-1 text-sm font-semibold">{grupo.nombre}</span>{" "}
        <span className="text-sm text-muted-foreground tabular-nums">{filas.length}</span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-open/grupo:rotate-180" />
      </summary>
      <ul className="flex flex-col divide-y divide-border border-t border-border">
        {filas.map((f) => (
          <FilaDeParametro key={f.clave} fila={f} href={aPanel(`${PREFIJO_PANEL}${f.clave}`)} />
        ))}
      </ul>
    </details>
  );
}

// El panel de un parámetro: el valor que rige, desde cuándo, su fuente, su estado, quién lo cambia y los demás valores.
function PanelDeParametro({ filas, clave, dia, rol, cerrar }: { filas: VigenciaGuardada[]; clave: string; dia: string; rol: Rol; cerrar: string }) {
  const { rige, otras } = historiaDeParametro(filas, clave, dia);
  const grupo = grupoDeParametro(clave);
  const fijo = grupo.zona === "fijo";
  const puedeAgregar = rol === "contador" || (rol === "dueno" && !fijo);
  const agregar = `${RUTA}?panel=${PANEL_AGREGAR}&clave=${encodeURIComponent(clave)}`;
  return (
    <Panel
      id="parametro"
      abridor={`${PREFIJO_PANEL}${clave}`}
      abierto
      cerrar={cerrar}
      titulo={nombreDeParametro(clave)}
      subtitulo={fijo ? grupo.nombre : "Decisión de la empresa"}
      pie={
        puedeAgregar ? (
          <Link href={agregar} scroll={false} className={buttonVariants({ variant: "outline" })}>
            {rol === "dueno" ? "Cambiar este valor" : "Agregar un valor con fecha de inicio"}
          </Link>
        ) : undefined
      }
    >
      {rige ? (
        <>
          <p className="cifra-grande text-xl font-bold tabular-nums">{valorCorto(rige.valor, rige.unidad)}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5">
            <dt className="text-muted-foreground">Rige desde</dt>
            <dd>
              {fechaLarga(rige.vigente_desde)} <span className="text-muted-foreground">· Rige hoy</span>
            </dd>
            {rige.unidad === "tasa" ? (
              <>
                <dt className="text-muted-foreground">Valor guardado</dt>
                <dd className="tabular-nums">{rige.valor}</dd>
              </>
            ) : null}
            <dt className="text-muted-foreground">Fuente</dt>
            <dd className="text-pretty">{rige.fuente}</dd>
            <dt className="text-muted-foreground">Estado</dt>
            <dd>
              <EstadoDeVigencia estado={rige.estado} />
            </dd>
            <dt className="text-muted-foreground">Quién lo cambia</dt>
            <dd className="text-pretty">
              {fijo ? (
                <span className="inline-flex items-start gap-1.5">
                  <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <span>Es fijo: lo pone {grupo.nombre === "Cuentas contables" ? "el plan de cuentas" : "la norma"}. Si cambia, el contador agrega el valor nuevo.</span>
                </span>
              ) : rol === "contador" ? (
                "Tú o la dueña, con un valor nuevo y su fecha de inicio."
              ) : (
                "Tú o el contador, con un valor nuevo y su fecha de inicio."
              )}
            </dd>
          </dl>
        </>
      ) : (
        <p>Todavía no rige: su primer valor empieza a regir más adelante.</p>
      )}
      {otras.length > 0 ? (
        <details data-otros-valores="" className="group/otros rounded-lg border border-border" open={!rige}>
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 font-medium hover:bg-accent">
            <span className="flex-1">Otros valores ({otras.length})</span>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-open/otros:rotate-180" />
          </summary>
          <ul className="flex flex-col divide-y divide-border border-t border-border">
            {otras.map(({ fila, situacion }) => (
              <li key={fila.id} className="flex flex-col gap-0.5 px-3 py-2">
                <span className="flex flex-wrap items-center gap-2">
                  <b className="font-semibold tabular-nums">{valorEnPantalla(fila.valor, fila.unidad)}</b> <EstadoDeVigencia estado={fila.estado} />
                </span>
                <span className="text-[0.8125rem] text-muted-foreground">
                  {fechaLarga(fila.vigente_desde)} · {situacion}
                </span>
                <span className="text-[0.8125rem] text-pretty">{fila.fuente}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <p className="text-xs text-muted-foreground">Nombre técnico: {clave}</p>
    </Panel>
  );
}

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  // R7: el auxiliar contable los ve y no los agrega (la base tampoco lo deja: parametros_agregar).
  const pantalla = await sesionDePantalla(RUTA);
  if (!pantalla.permitida) return <SinPermiso titulo={"Parámetros"} duena={pantalla.duena} />;
  const { cliente, perfil } = pantalla;
  const parametros = await searchParams;
  const { data } = await cliente.from("parametros").select("id, clave, valor, unidad, vigente_desde, fuente, estado").order("clave").order("vigente_desde").limit(2000);
  const filas: VigenciaGuardada[] = (data ?? []).map((p) => ({ id: String(p.id), clave: String(p.clave), valor: String(p.valor), unidad: String(p.unidad), vigente_desde: String(p.vigente_desde).slice(0, 10), fuente: String(p.fuente ?? ""), estado: String(p.estado) }));
  const dia = hoy();
  const rol = perfil.rol as Rol;
  const claves = [...new Set(filas.map((f) => f.clave))];
  const unaPorClave = unaFilaPorParametro(filas, dia);
  const decisiones = unaPorClave.filter((f) => esDecisionDeLaEmpresa(f.clave));
  const fijos = unaPorClave.filter((f) => !esDecisionDeLaEmpresa(f.clave));
  const enLista = clavesDelFormulario(claves, rol);
  const agrega = rol === "contador" || rol === "dueno";

  // Quien llega desde Impuestos o desde una sede recién abierta trae escrito el parámetro que falta (?clave=…), y el
  // formulario llega abierto. Si la clave no está en la lista de quien llega, va escrita en «O uno nuevo».
  const pedida = /^[a-z0-9_.]{3,60}$/.test(textoDe(parametros.clave)) ? textoDe(parametros.clave) : "";
  const panel = panelPedido(parametros);
  const claveDelPanel = panel?.startsWith(PREFIJO_PANEL) ? panel.slice(PREFIJO_PANEL.length) : "";
  const panelDeParametro = claveDelPanel !== "" && claves.includes(claveDelPanel) ? claveDelPanel : "";
  const error = textoDe(parametros.error);
  // Un error al agregar vuelve con el formulario abierto y el error dentro de él (lo escrito no vuelve: la acción es la misma).
  const formularioAbierto = agrega && (panel === PANEL_AGREGAR || pedida !== "" || error !== "");
  const busqueda = Object.fromEntries(Object.entries(parametros).filter(([k]) => k !== "aviso" && k !== "error" && k !== "clave"));
  const aPanel = (clave: string): string => direccionDePanel(RUTA, busqueda, clave);
  const sinPanel = direccionDePanel(RUTA, busqueda, null);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">Parámetros</h1>
          <AyudaAlTocar titulo="Parámetros">
            <p>{TEXTO_DE_ENTRADA}</p>
            {rol === "dueno" ? <p>Las decisiones de la empresa las cambias tú. Lo que fija la norma o el plan de cuentas lo mantiene el contador.</p> : null}
            {rol === "contador" ? <p>Las decisiones de la empresa las cambian tú o la dueña. Lo que fija la norma o el plan de cuentas, en «Ver los fijos», lo mantienes tú.</p> : null}
            {rol === "auxiliar" ? <p>Como auxiliar contable ves los valores y desde cuándo rigen, pero no los agregas: un valor nuevo lo agrega el contador.</p> : null}
          </AyudaAlTocar>
        </div>
        {agrega ? (
          <BotonDePanel panel={PANEL_AGREGAR} className={cn(buttonVariants({ variant: "outline" }), "gap-2 font-semibold")}>
            {rol === "dueno" ? <Pencil aria-hidden="true" /> : <Plus aria-hidden="true" />}
            {rol === "dueno" ? "Cambiar una decisión" : "Agregar un valor"}
          </BotonDePanel>
        ) : null}
      </div>

      <Avisos aviso={textoDe(parametros.aviso)} error={agrega ? "" : error} />

      {/* Regla 12: el aviso de honestidad queda a la vista, en una franja, con su «?». No se pliega. */}
      <div data-franja="sin-validar" className="flex items-center gap-2.5 rounded-xl border border-warning-border bg-warning px-4 py-3 text-warning-foreground">
        <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
        <b className="flex-1 text-sm font-semibold">{SIN_VALIDAR}</b>
        <AyudaAlTocar titulo={SIN_VALIDAR}>
          <p>«Supuesto» quiere decir que es el valor de uso corriente o un ejemplo, y que nadie lo comparó contra la norma para este proyecto. Antes de usarlo en un cálculo real se contrasta con el texto de la norma.</p>
        </AyudaAlTocar>
      </div>

      <div id="lista-de-parametros" className="flex flex-col gap-4">
        <BuscadorDeParametros raiz="lista-de-parametros" />

        <section data-zona="decisiones" aria-labelledby="decisiones" className="overflow-hidden rounded-xl border border-border bg-card">
          <h2 id="decisiones" className="flex items-center gap-2 px-4 pt-3 pb-2 text-base font-semibold">
            Decisiones de la empresa{" "}
            <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-muted px-1.5 text-xs font-semibold text-muted-foreground tabular-nums">{decisiones.length}</span>
          </h2>
          {GRUPOS_DE_DECISIONES.map((g) => (
            <Grupo key={g.nombre} grupo={g} filas={decisiones.filter((f) => grupoDeParametro(f.clave) === g)} aPanel={aPanel} abierta={panelDeParametro} />
          ))}
        </section>

        {fijos.length > 0 ? (
          <details data-zona="fijos" open={fijos.some((f) => f.clave === panelDeParametro)} className="group/fijos overflow-hidden rounded-xl border border-border bg-card">
            <summary className="flex min-h-12 cursor-pointer items-center gap-2.5 px-4 py-2 text-muted-foreground hover:bg-accent">
              <Lock aria-hidden="true" className="size-4 shrink-0" />
              <span className="flex-1 text-sm font-medium">Ver los fijos</span>{" "}
              <span className="text-sm tabular-nums">{fijos.length}</span>
              <ChevronDown aria-hidden="true" className="size-4 shrink-0 motion-safe:transition-transform group-open/fijos:rotate-180" />
            </summary>
            <p className="border-t border-border px-4 py-2.5 text-[0.8125rem]">Los pone la norma o el plan de cuentas. Los mantiene el contador.</p>
            {GRUPOS_FIJOS.map((g) => (
              <Grupo key={g.nombre} grupo={g} filas={fijos.filter((f) => grupoDeParametro(f.clave) === g)} aPanel={aPanel} abierta={panelDeParametro} />
            ))}
          </details>
        ) : null}
      </div>

      {agrega ? (
        <Panel
          id={PANEL_AGREGAR}
          abierto={formularioAbierto}
          cerrar={formularioAbierto ? sinPanel : undefined}
          titulo={rol === "dueno" ? "Cambiar una decisión de la empresa" : "Agregar un valor con fecha de inicio"}
        >
          {error ? <Avisos aviso="" error={error} /> : null}
          <details className="group/que rounded-lg border border-border">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 font-medium hover:bg-accent">
              <span className="flex-1">Qué pasa con el valor anterior</span>
              <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-open/que:rotate-180" />
            </summary>
            <p className="border-t border-border px-3 py-2 text-[0.8125rem]">Rige para los documentos fechados desde ese día. Los documentos anteriores no cambian y el valor anterior queda en la lista.</p>
          </details>
          <form action={agregarParametro} className="grid gap-4">
            <div className="flex flex-col gap-1">
              <Label htmlFor="clave">Parámetro</Label>
              <NativeSelect id="clave" name="clave" defaultValue={enLista.includes(pedida) ? pedida : ""} className="w-full">
                <NativeSelectOption value="">Elige un parámetro</NativeSelectOption>
                {enLista.map((clave) => (
                  <NativeSelectOption key={clave} value={clave}>
                    {nombreDeParametro(clave)} ({clave})
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="clave_nueva">O uno nuevo, para un municipio o un producto</Label>
              <Input id="clave_nueva" name="clave_nueva" maxLength={60} autoComplete="off" spellCheck={false} autoCapitalize="none" placeholder="ica.tarifa.63001…" defaultValue={pedida !== "" && !enLista.includes(pedida) ? pedida : ""} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="valor">Valor</Label>
              <Input id="valor" name="valor" required maxLength={200} autoComplete="off" aria-describedby="valor-ayuda" placeholder="0.009 o 1750905…" />
              <p id="valor-ayuda" className="text-xs text-muted-foreground">Una tarifa, como 0.009; o pesos enteros, como 1750905.</p>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="vigente_desde">Rige desde</Label>
              <Input id="vigente_desde" name="vigente_desde" type="date" required />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="fuente">Norma o fuente que lo respalda</Label>
              <Input id="fuente" name="fuente" required minLength={5} maxLength={300} autoComplete="off" aria-describedby="fuente-ayuda" placeholder="Acuerdo 1083 de 2025, art. 3…" />
              <p id="fuente-ayuda" className="text-xs text-muted-foreground">Por ejemplo: Acuerdo municipal 1083 de 2025, artículo 3.</p>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="estado">Estado</Label>
              <NativeSelect id="estado" name="estado" defaultValue="supuesto" aria-describedby="estado-ayuda" className="w-full">
                <NativeSelectOption value="supuesto">Supuesto</NativeSelectOption>
                <NativeSelectOption value="verificado">Verificado contra la norma</NativeSelectOption>
              </NativeSelect>
              <p id="estado-ayuda" className="text-xs text-muted-foreground">«Supuesto»: nadie lo comparó contra la norma. «Verificado»: se comparó con el texto de la norma.</p>
            </div>
            <BotonDeEnvio enEspera="Agregando…">Agregar la vigencia</BotonDeEnvio>
          </form>
        </Panel>
      ) : null}

      {panelDeParametro ? <PanelDeParametro filas={filas} clave={panelDeParametro} dia={dia} rol={rol} cerrar={sinPanel} /> : null}
    </>
  );
}

// La página en sí no espera datos: el contenido llega dentro de su propio límite de espera.
export default function PaginaDeParametros({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
