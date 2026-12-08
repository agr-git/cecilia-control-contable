import { BotonDeGrupo } from "@/components/boton-de-envio";
import { SinPermiso } from "@/components/sin-permiso";
import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, CircleX, Hand, Inbox, Keyboard } from "lucide-react";
import { AtajosDeBandeja } from "@/components/atajos-de-bandeja";
import { devueltosAMi, type DevueltoAMi } from "@/lib/tu-dia";
import { YaLoAtendi } from "@/components/traspasos";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { ConteoDeMarcados } from "@/components/conteo-de-marcados";
import { Deshacer, FocoAlCargar } from "@/components/deshacer";
import { Esqueleto } from "@/components/esqueleto";
import { InsigniaDeConfianza, peorConfianza } from "@/components/confianza";
import { Estado } from "@/components/estado";
import { puedeAbrir } from "@/components/marco/navegacion";
import { BotonDePanel, EnlaceAPanel, Panel } from "@/components/panel";
import { PestanasConConteo } from "@/components/pestanas-con-conteo";
import { Tecla } from "@/components/tecla";
import { Button, buttonVariants } from "@/components/ui/button";
import { Veredicto } from "@/components/veredicto";
import { fraseDe } from "@/conector-wo/frases";
import { sesionDePantalla } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { FUENTES_QUE_NINGUN_MOTOR_LEE } from "@/motores/registro";
import { fechaLarga, mesLargo } from "@/nucleo/calendario";
import { msHasta } from "@/nucleo/deshacer";
import { direccionDePanel, type Busqueda } from "@/nucleo/direccion-de-panel";
import { panelDeBandeja, pestanasDeBandeja, veredictoDeBandeja, type VistaDeBandeja } from "@/nucleo/grupos";
import { leerExplicacion, loDistinto, motivoEnPantalla, origenEnPantalla, pesos, soporteDe, tipoEnPantalla, type CampoDeExplicacion, type ExplicacionLeida } from "@/nucleo/palabras";
import { esModulo, MODULOS, NOMBRE_MODULO } from "@/nucleo/permisos";
import { faltanPartes } from "@/nucleo/veredicto";
import { aprobarSeleccion, deshacerAprobacionDeLote, preguntarPorSinConfirmar } from "../_ciclo/acciones";
import { leerCierre } from "@/lib/cierre";
import { MODULOS_DEL_CIERRE, PARTES_DEL_CIERRE } from "@/nucleo/cierre";
import { hoy } from "@/nucleo/tiempo";

export const metadata: Metadata = { title: "Bandeja" };

// R52 · La bandeja limpia (regla 9 de docs/diseno/limpieza/03-reglas.md; maqueta 50-bandeja.js, 84-contador.js y
// 88-auxiliar.js): el veredicto, las pestañas con su número y una fila por documento (quién, cuánto, de qué sede y por
// qué llegó). El detalle de cada documento, de cada grupo por regla, de lo que le devolvieron a la auxiliar y de los
// casos de un módulo va en un panel que se pide por dirección (?panel=…) y pinta el servidor: la lista no lleva el
// detalle de todos. Lo demás (lo que la plataforma hizo por su cuenta, los soportes, por módulo, lo que espera a la
// dueña y los atajos), en paneles fijos, con su texto en la página. Lo que coincide con su regla se aprueba en lote
// arriba; lo distinto, uno por uno. La dueña ve primero lo que le toca: sus nóminas ya validadas.

const TOPE = 1000;
const RUTA = "/bandeja";

interface Documento {
  id: string;
  modulo: string;
  sede: string;
  fecha: string;
  tipo: string;
  total: unknown;
  reglaId: string | null;
  estado: string;
  proveedor: string;
  soporte: string;
  distinto: string[];
  sugerido: boolean; // trae una cuenta sugerida por el modelo: la marca no se quita, ni al aprobarlo
  campos: CampoDeExplicacion[];
  sugerencias: ExplicacionLeida["sugerencias"];
  esperaDuena: boolean; // nómina ya validada: el paso que falta es de la dueña
  sinRecibo: boolean; // R3: compra causada por World Office que la sede todavía no confirma; se aprueba igual
}

// R7: «atencion» es lo que necesita atención de todos los módulos. Es un filtro de esta misma bandeja.
type Vista = VistaDeBandeja;
const VISTAS: Vista[] = ["todo", "revisar", "devueltos", "sin-confirmar", "atencion"];

const texto = (valor: unknown): string => (typeof valor === "string" ? valor : valor === null || valor === undefined ? "" : String(valor));
const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;
// La nómina se nombra por su mes («Nómina de octubre»), como la dice la dueña; lo demás, tipo y soporte.
const nombreDe = (doc: Documento): string =>
  doc.modulo === "nomina" && /^\d{4}-\d{2}/.test(doc.fecha) ? `Nómina de ${mesLargo(doc.fecha.slice(0, 7)).replace(/ de \d{4}$/, "")}` : `${tipoEnPantalla(doc.tipo)}${doc.soporte ? ` ${doc.soporte}` : ""}`;
const moduloDe = (modulo: string): string => (esModulo(modulo) ? NOMBRE_MODULO[modulo] : modulo);

// En la fila, el proveedor sin su NIT (el NIT sigue en el panel, en «De dónde salió cada valor»).
const sinNit = (nombre: string): string => nombre.replace(/\s*\(NIT [^)]*\)$/, "");

const enlace = (vista: Vista): string => (vista === "todo" ? RUTA : `${RUTA}?vista=${vista}`);

const CLASE_FILA = "flex min-h-12 min-w-0 flex-1 items-center gap-2 py-2 pr-3 hover:bg-accent focus-visible:bg-accent";
const NUMERO = "cifra inline-flex min-w-6 items-center justify-center rounded-full bg-muted px-1.5 text-xs font-semibold text-muted-foreground";

function Numero({ n, tono }: { n: number; tono?: "toca" }) {
  return <span className={cn(NUMERO, tono === "toca" && "bg-toca-foreground text-background")}>{n}</span>;
}

// Una fila por documento (regla 9): quién, cuánto, de qué sede y por qué llegó. Toda la fila abre su panel por
// dirección; la casilla, a la izquierda, solo en «Distintos».
function FilaDeDocumento({ doc, href, quien, marca, razon, tonoRazon, casilla }: { doc: Documento; href: string; quien: string; marca?: ReactNode; razon?: string; tonoRazon?: "atencion" | "problema" | "suave"; casilla?: boolean }) {
  return (
    <li data-doc={doc.id} data-fila="" className="flex items-stretch">
      {casilla ? (
        // Toda la etiqueta es el blanco del toque: 44 px en el teléfono (DESIGN.md, «Layout»).
        <label className="flex w-11 shrink-0 cursor-pointer items-center justify-center md:w-10">
          <input type="checkbox" name="doc" value={doc.id} aria-label={`Seleccionar ${nombreDe(doc)} de ${doc.proveedor}`} className="size-5 accent-primary md:size-4" />
        </label>
      ) : null}
      <EnlaceAPanel href={href} clave={`doc-${doc.id}`} className={cn(CLASE_FILA, !casilla && "pl-4")}>
        {/* En el teléfono, dos o tres líneas; en escritorio, una: quién | de dónde e insignias | por qué | cuánto (la maqueta). */}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:grid md:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,20rem)_7rem] md:items-center md:gap-x-4">
          <span className="flex items-baseline justify-between gap-3 md:contents">
            <b className="min-w-0 truncate font-semibold md:order-1">{sinNit(quien)}</b>
            <span className="cifra shrink-0 font-semibold md:order-4 md:text-right">{pesos(doc.total)}</span>
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted-foreground md:order-2">
            <span>
              {doc.sede}
              {doc.soporte && quien !== nombreDe(doc) ? ` · ${doc.soporte}` : ""}
            </span>
            {marca}
          </span>
          {razon ? <span className={cn("line-clamp-2 text-[0.8125rem] md:order-3 md:line-clamp-1", tonoRazon === "problema" ? "text-destructive" : tonoRazon === "suave" ? "text-muted-foreground" : "text-warning-foreground")}>{razon}</span> : null}
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </EnlaceAPanel>
    </li>
  );
}

function Insignias({ doc }: { doc: Documento }) {
  if (!doc.sugerido) return null;
  return (
    <>
      <Estado tipo="sugerido">Sugerido</Estado>
      {doc.sugerencias.some((x) => x.confianza === "baja") ? <InsigniaDeConfianza nivel="baja" /> : null}
    </>
  );
}

function TituloDeSeccion({ id, children, n, tono, ayuda, className }: { id: string; children: ReactNode; n: number; tono?: "toca"; ayuda?: ReactNode; className?: string }) {
  return (
    <h2 id={id} tabIndex={-1} className={cn("flex items-center gap-2 text-base font-semibold", className)}>
      {children} <Numero n={n} tono={tono} />
      {ayuda}
    </h2>
  );
}

function Plegado({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="group/pl">
      <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1 font-medium text-primary underline underline-offset-4 md:min-h-7">
        {titulo}
        <ChevronRight aria-hidden="true" className="size-4 motion-safe:transition-transform group-open/pl:rotate-90" />
      </summary>
      <div className="flex flex-col gap-2 pt-2">{children}</div>
    </details>
  );
}

// El panel de un documento (regla 9): la sugerencia, «Por qué esta cuenta», «De dónde salió cada valor» y, fijas
// abajo, una o dos acciones. También en el teléfono, donde antes no había tarjeta.
function PanelDeDocumento({ doc, cerrar, esTuyo, frase }: { doc: Documento; cerrar: string; esTuyo: boolean; frase: { frase: string; accion: string } | null }) {
  const sugerida = doc.campos.find((c) => c.origen === "sugerencia");
  // La de menos confianza manda: si un renglón sugerido tiene confianza baja, el panel lo dice.
  const conConfianza = peorConfianza(doc.sugerencias);
  const solo = `solo-${doc.id}`;
  const visibles = doc.campos.filter((c) => c.origen !== "sugerencia").slice(0, 8);
  const devuelto = doc.estado === "rechazado";
  const sinConfirmar = doc.estado === "incierto";
  const porRevisar = doc.estado === "en_revision";
  const aprobar = (contenido: ReactNode, conId?: boolean) => (
    <form action={aprobarSeleccion} className="flex">
      <input type="hidden" name="ventana" value="1" />
      <input type="hidden" name={`grupo:${solo}`} value={doc.id} />
      <Button type="submit" name="grupo" value={solo} className="w-full" {...(conId ? { id: "usar-sugerida", "data-doc": doc.id, "aria-keyshortcuts": "U" } : {})}>
        {contenido}
      </Button>
    </form>
  );
  const pie = esTuyo ? (
    aprobar("Autorizar la nómina y dejarla por enviar")
  ) : devuelto ? (
    <Link href={`/documentos/${doc.id}`} className={buttonVariants()}>
      Abrir y corregir
    </Link>
  ) : sinConfirmar ? (
    <form action={preguntarPorSinConfirmar} className="flex">
      <input type="hidden" name="documento" value={doc.id} />
      <Button type="submit" className="h-auto min-h-10 w-full whitespace-normal">
        Preguntar a World Office y reintentar si hace falta
      </Button>
    </form>
  ) : porRevisar && doc.sugerido && sugerida ? (
    <>
      {aprobar(
        <>
          Usar esta cuenta y aprobar
          <span aria-hidden="true" className="hidden md:inline">
            <Tecla>U</Tecla>
          </span>
        </>,
        true,
      )}
      <Link id="elegir-otra" href={`/documentos/${doc.id}`} aria-keyshortcuts="E" className={buttonVariants({ variant: "outline" })}>
        Elegir otra cuenta…
        <span aria-hidden="true" className="hidden md:inline">
          <Tecla>E</Tecla>
        </span>
      </Link>
    </>
  ) : porRevisar && !doc.esperaDuena ? (
    aprobar("Aprobar este documento")
  ) : undefined;
  return (
    <Panel id="documento" abridor={`doc-${doc.id}`} data-panel-documento={doc.id} abierto cerrar={cerrar} titulo={nombreDe(doc)} subtitulo={`${moduloDe(doc.modulo)} · Sede ${doc.sede} · ${fechaLarga(doc.fecha)}`} pie={pie}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{doc.proveedor}</span>
        {devuelto ? (
          <Estado tipo="problema">Devuelto por World Office</Estado>
        ) : sinConfirmar ? (
          <Estado tipo="atencion">Sin confirmar</Estado>
        ) : esTuyo ? (
          <Estado tipo="revisar" icono={Hand}>
            Te toca a ti
          </Estado>
        ) : porRevisar ? (
          <Estado tipo="revisar">Por revisar</Estado>
        ) : (
          <Estado tipo="transito">Por enviar a World Office</Estado>
        )}
      </div>
      <p className="cifra cifra-grande text-xl font-bold">{pesos(doc.total)}</p>
      {esTuyo ? (
        <>
          <p>
            <b>Paso 2 de 2.</b> El contador ya la validó. Al autorizarla recibe su número y queda por enviar a World Office.
          </p>
          <div>
            <Estado tipo="atencion">Cálculo sin validar por un contador</Estado>
          </div>
        </>
      ) : null}
      {devuelto && frase ? (
        <>
          <p className="font-semibold text-destructive">{frase.frase}.</p>
          <p>Qué hacer: {frase.accion}.</p>
        </>
      ) : null}
      {sinConfirmar ? <p>Se envió y World Office no alcanzó a responder: no se sabe si lo recibió. Antes de reintentar se le pregunta si ya lo tiene; solo si no lo tiene sale otra vez, con el mismo número.</p> : null}
      {doc.distinto.length > 0 && !esTuyo ? (
        <ul className="flex flex-col gap-1 rounded-lg border border-warning-border bg-warning px-3 py-2 text-warning-foreground">
          {doc.distinto.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      ) : null}
      {doc.sinRecibo ? <p className="text-muted-foreground">Falta que la sede confirme lo que llegó. Se puede aprobar igual; sin el recibo, el mes de la sede no cierra si es a crédito.</p> : null}
      {doc.sugerido && sugerida ? (
        <section aria-label="Sugerido" className="flex flex-col gap-2 rounded-lg border border-sugerido-border bg-sugerido p-3">
          <p className="flex flex-wrap items-center gap-1.5">
            <Estado tipo="sugerido">Sugerido</Estado>
            {conConfianza?.confianza ? <InsigniaDeConfianza nivel={conConfianza.confianza} /> : null}
          </p>
          <p>
            <span className="text-muted-foreground">Cuenta</span>
            <br />
            <b className="font-semibold">{sugerida.valor}</b>
          </p>
          <Plegado titulo="Por qué esta cuenta">
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt className="text-muted-foreground">Origen</dt>
              <dd>{doc.sugerencias.length > 0 && doc.sugerencias.every((x) => x.porHistorial) ? "Sugerido por el historial de lo aprobado; no fija ningún monto" : "Sugerido por el modelo de lenguaje; no fijó ningún monto"}</dd>
              {conConfianza?.confianza ? (
                <>
                  <dt className="text-muted-foreground">Confianza</dt>
                  <dd>{conConfianza.porque}</dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">Por qué</dt>
              <dd>Ninguna regla cubre ese renglón. La marca «Sugerido» no se quita al aprobarlo, y un documento así nunca se aprueba solo.</dd>
            </dl>
          </Plegado>
        </section>
      ) : null}
      {visibles.length > 0 ? (
        <Plegado titulo="De dónde salió cada valor">
          <dl className="flex flex-col divide-y divide-border">
            {visibles.map((c) => (
              <div key={`${c.campo}-${c.valor}`} className="flex flex-col gap-0.5 py-1.5">
                <dt className="text-xs text-muted-foreground">
                  {c.campo} · {origenEnPantalla(c.origen)}
                </dt>
                <dd className="break-words">{c.valor}</dd>
              </div>
            ))}
          </dl>
        </Plegado>
      ) : null}
      <Link href={`/documentos/${doc.id}`} className="inline-flex min-h-11 w-fit items-center font-medium text-primary underline underline-offset-4 md:min-h-7">
        Abrir el documento completo
      </Link>
    </Panel>
  );
}

function PanelDeTraspaso({ t, cerrar }: { t: DevueltoAMi; cerrar: string }) {
  return (
    <Panel
      id="traspaso"
      abridor={`traspaso-${t.id}`}
      data-panel-traspaso={t.id}
      abierto
      cerrar={cerrar}
      titulo={t.titulo}
      subtitulo={t.sede ? `Sede ${t.sede}` : undefined}
      pie={
        <>
          <Link href={t.href} className={buttonVariants()}>
            Abrir y corregir<span className="sr-only">: {t.titulo}</span>
          </Link>
          <YaLoAtendi traspaso={t.id} volver={RUTA} titulo={t.titulo} />
        </>
      }
    >
      <div>
        <Estado tipo="revisar" icono={Hand}>
          Te lo devolvieron
        </Estado>
      </div>
      <p>
        <b className="font-semibold">{t.quien || "El contador"}</b>: «{t.nota}»
      </p>
    </Panel>
  );
}

// Una fila de «Lo demás»: abre su panel fijo, o lleva a otra pantalla.
function FilaDeLoDemas({ clave, nombre, valor, href }: { clave: string; nombre: string; valor: ReactNode; href?: string }) {
  const dentro = (
    <>
      <span className="min-w-0 flex-1 font-medium">{nombre}</span>
      <span className="shrink-0 text-sm text-muted-foreground">{valor}</span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </>
  );
  const clase = "flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left hover:bg-accent focus-visible:bg-accent";
  return (
    <li data-demas={clave} data-fila="">
      {href ? (
        <Link href={href} className={clase}>
          {dentro}
        </Link>
      ) : (
        <BotonDePanel panel={clave} className={clase}>
          {dentro}
        </BotonDePanel>
      )}
    </li>
  );
}

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  // R7: el auxiliar contable trabaja la bandeja cada día; el contador entra a ella y supervisa desde «Necesita atención».
  const pantalla = await sesionDePantalla("/bandeja");
  if (!pantalla.permitida) return <SinPermiso titulo={"Bandeja"} duena={pantalla.duena} />;
  const { cliente, perfil } = pantalla;
  const parametros = await searchParams;
  const vista: Vista = VISTAS.includes(textoDe(parametros.vista) as Vista) ? (textoDe(parametros.vista) as Vista) : "todo";
  // Los primeros pasos van en el inicio de cada rol: R18, la auxiliar en «Tu día»; R19, el contador en /inicio. La
  // bandeja ya no es el inicio de nadie.

  // R46: lo que no depende de los documentos sale con ellos, en la misma vuelta: los soportes en papel (R5) y, para la
  // auxiliar, lo que el contador le devolvió (R20). Antes iban después, uno detrás de otro (docs/velocidad.md).
  const elPapel = Promise.resolve(cliente.from("soportes").select("estado").in("estado", ["por_completar", "por_decidir", "es_factura", "a_mano"]).limit(TOPE));
  const losDevueltos = perfil.rol === "auxiliar" ? devueltosAMi(cliente, perfil.id) : Promise.resolve([] as Awaited<ReturnType<typeof devueltosAMi>>);
  // Si la página sale antes (no se pudo leer), su error no queda suelto; abajo, al esperarla, sigue llegando.
  losDevueltos.catch(() => undefined);
  const [{ data: filas, error }, { data: sedes }, { data: reglas }, { data: terceros }, { data: excepciones }, { data: fuentes }, { data: cola }, { data: periodos }] = await Promise.all([
    cliente.from("documentos").select("id, modulo, sede_id, fecha, tipo_documento, tercero, total_centavos, regla_id, version, estado, explicacion, validado_en, sugerido, aprobacion_automatica, llave_origen").in("estado", ["en_revision", "rechazado", "incierto", "aprobado", "en_cola"]).order("fecha").order("id").limit(TOPE),
    cliente.from("sedes").select("id, nombre").order("nombre"),
    cliente.from("reglas").select("id, condicion, resultado").limit(TOPE),
    cliente.from("catalogo_wo").select("codigo, nombre").eq("tipo", "tercero").limit(TOPE),
    cliente.from("excepciones").select("id, modulo, sede_id, motivo, siguiente_accion, creada_en").eq("estado", "abierta").order("creada_en").limit(TOPE),
    // Los soportes del buzón (R4) no son «sin procesar»: «Procesar» de Compras los pasa a la lista de soportes (R5).
    // R25: tampoco lo que ningún motor lee todavía (motores/registro.ts).
    cliente.from("fuentes").select("modulo, sede_id").eq("estado", "pendiente").neq("tipo", "soporte_buzon").not("tipo", "in", `(${FUENTES_QUE_NINGUN_MOTOR_LEE.join(",")})`).limit(TOPE),
    cliente.from("cola_salida").select("documento_id, codigo_error, creado_en").eq("estado", "rechazado").order("creado_en", { ascending: false }).limit(TOPE),
    // El cierre a la vista (R7): el mes abierto de cada sede y módulo.
    cliente.from("periodos").select("sede_id, modulo, mes, estado").eq("estado", "abierto").order("mes").limit(TOPE),
  ]);

  if (error) {
    return (
      <>
        <h1 className="text-2xl font-bold tracking-tight">Bandeja</h1>
        <div className="flex flex-col gap-2 rounded-xl border border-destructive-border bg-destructive-surface p-4 text-sm">
          <p className="flex items-center gap-2 font-semibold text-destructive">
            <CircleX aria-hidden="true" className="size-4" />
            No se pudo leer la bandeja.
          </p>
          <p>La base de pruebas no respondió. Nada se aprobó ni se perdió. Vuelve a cargar en un momento.</p>
          <div>
            <Link href="/bandeja" className={buttonVariants({ variant: "outline" })}>
              Cargar otra vez
            </Link>
          </div>
        </div>
      </>
    );
  }

  const nombreDeSede = new Map((sedes ?? []).map((s) => [texto(s.id), texto(s.nombre)]));
  const nombreDeTercero = new Map((terceros ?? []).map((t) => [texto(t.codigo), texto(t.nombre)]));
  // R5: los soportes en papel que esperan a quien revisa.
  const { data: delPapel } = await elPapel;
  const soportesPorEstado: Record<string, number> = {};
  for (const s of delPapel ?? []) soportesPorEstado[texto(s.estado)] = (soportesPorEstado[texto(s.estado)] ?? 0) + 1;
  const soportesAbiertos = (delPapel ?? []).length;
  // R3: las facturas de compra que causó World Office y cuya sede todavía no confirma lo que llegó. Se pueden
  // aprobar igual: el recibo no frena la revisión, solo el cierre del mes. La marca va a la vista.
  const idDeCompra = (d: { modulo: unknown; tipo_documento: unknown; llave_origen: unknown }): number | null =>
    d.modulo === "compras" && d.tipo_documento === "FC" && texto(d.llave_origen).startsWith("wo:") ? Number(texto(d.llave_origen).slice(3)) : null;
  const comprasCausadas = (filas ?? []).map(idDeCompra).filter((n): n is number => n !== null);
  // R8: el cierre de cada sede por sus siete partes (nucleo/cierre.ts), del mes abierto más antiguo de esos módulos.
  // R46: se pide aquí, junto con los recibos, y se usa abajo en «Necesita atención».
  const mesDelCierre = (periodos ?? []).filter((p) => (MODULOS_DEL_CIERRE as readonly string[]).includes(texto(p.modulo))).map((p) => texto(p.mes)).sort()[0];
  const [{ data: recibidas }, cierre] = await Promise.all([
    comprasCausadas.length > 0
      ? Promise.resolve(cliente.from("recibos_bien").select("id_wo").in("id_wo", comprasCausadas).is("deshecho_en", null).is("reemplazado_por", null))
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    vista === "atencion" && mesDelCierre ? leerCierre(cliente, mesDelCierre, hoy()) : Promise.resolve(null),
  ]);
  const conRecibo = new Set((recibidas ?? []).map((r) => Number(r.id_wo)));
  const documentos: Documento[] = (filas ?? []).map((d) => {
    const explicacion = leerExplicacion(d.explicacion);
    return {
      id: texto(d.id), modulo: texto(d.modulo), sede: nombreDeSede.get(texto(d.sede_id)) ?? "", fecha: texto(d.fecha), tipo: texto(d.tipo_documento), total: d.total_centavos,
      reglaId: d.regla_id === null ? null : texto(d.regla_id), estado: texto(d.estado),
      proveedor: explicacion.campos.find((c) => c.campo === "Proveedor")?.valor ?? nombreDeTercero.get(texto(d.tercero)) ?? texto(d.tercero),
      soporte: soporteDe(explicacion.campos),
      sugerido: d.sugerido === true,
      campos: explicacion.campos,
      sugerencias: explicacion.sugerencias,
      esperaDuena: texto(d.modulo) === "nomina" && texto(d.estado) === "en_revision" && Boolean(d.validado_en),
      sinRecibo: ((n) => n !== null && !conRecibo.has(n))(idDeCompra(d)),
      distinto: [
        // La nómina no entra a ningún lote: pide dos pasos, y se abre para darlos.
        ...(texto(d.modulo) === "nomina" && texto(d.estado) === "en_revision" ? [d.validado_en ? "Pide dos pasos: ya está validada, falta que la dueña la autorice" : "Pide dos pasos: la valida el contador y después la autoriza la dueña"] : []),
        ...loDistinto({ tipo_documento: texto(d.tipo_documento), version: Number(d.version ?? 1), regla_id: d.regla_id === null ? null : texto(d.regla_id), explicacion: d.explicacion }),
      ],
    };
  });

  const porRevisar = documentos.filter((d) => d.estado === "en_revision");
  const devueltos = documentos.filter((d) => d.estado === "rechazado");
  const sinConfirmar = documentos.filter((d) => d.estado === "incierto");
  const porEnviar = documentos.filter((d) => d.estado === "aprobado" || d.estado === "en_cola");
  const sugeridos = porRevisar.filter((d) => d.sugerido);
  const aprobadosSolos = (filas ?? []).filter((d) => d.aprobacion_automatica === true && (d.estado === "aprobado" || d.estado === "en_cola")).length;
  // Lo dudoso aparte y arriba: primero lo que trae una sugerencia del modelo, después lo demás distinto.
  // Al contador no le toca lo que espera a la dueña (la nómina ya validada): va aparte, en gris (DESIGN.md, «Por revisar» le toca a otro).
  const esperanDuena = perfil.rol !== "dueno" ? porRevisar.filter((d) => d.esperaDuena) : [];
  // R52: a la dueña, sus nóminas ya validadas le salen arriba, en «Te toca a ti» (antes, dentro de «Distintos»).
  const teToca = perfil.rol === "dueno" ? porRevisar.filter((d) => d.esperaDuena) : [];
  const distintos = porRevisar.filter((d) => d.distinto.length > 0 && !esperanDuena.includes(d) && !teToca.includes(d)).sort((a, b) => Number(b.sugerido) - Number(a.sugerido));
  const iguales = porRevisar.filter((d) => d.distinto.length === 0);
  // El último código con que World Office devolvió cada documento.
  const codigoDe = new Map<string, string>();
  for (const fila of cola ?? []) if (!codigoDe.has(texto(fila.documento_id))) codigoDe.set(texto(fila.documento_id), texto(fila.codigo_error));

  // Un grupo por regla: lo que salió de la misma regla se revisa junto.
  const descripcionDeRegla = (id: string): string => {
    const regla = (reglas ?? []).find((r) => r.id === id);
    const condicion = (regla?.condicion ?? {}) as Record<string, unknown>;
    const resultado = (regla?.resultado ?? {}) as Record<string, unknown>;
    const proveedor = typeof condicion.proveedor === "string" ? (nombreDeTercero.get(condicion.proveedor) ?? condicion.proveedor) : "";
    const partes = [proveedor, typeof condicion.item === "string" ? `ítem «${condicion.item}»` : "", typeof condicion.texto === "string" ? `texto «${condicion.texto}»` : ""].filter((p) => p !== "");
    const sede = typeof resultado.sede === "string" ? (nombreDeSede.get(resultado.sede) ?? "") : "";
    return `${partes.join(", ") || "Regla"} → ${sede ? `sede ${sede}` : `cuenta ${texto(resultado.cuenta) || "sin cuenta"}`}`;
  };
  const grupos = new Map<string, { clave: string; modulo: string; regla: string; documentos: Documento[] }>();
  for (const doc of iguales) {
    // Lo que no salió de una regla (egresos, liquidaciones de datáfono) se agrupa por tipo de documento.
    // R2: la compra que World Office ya causó lo dice en su grupo, «Causada por World Office».
    const causada = doc.campos.some((c) => c.campo === "Causada por World Office");
    const clave = `${doc.modulo}-${causada ? "wo-" : ""}${doc.reglaId ?? `sin-regla-${doc.tipo}`}`;
    const titulo = doc.reglaId ? descripcionDeRegla(doc.reglaId) : causada ? `${tipoEnPantalla(doc.tipo)} → cuenta del producto en World Office` : `${tipoEnPantalla(doc.tipo)} → cuentas de los parámetros`;
    const grupo = grupos.get(clave) ?? { clave, modulo: doc.modulo, regla: causada ? `Causada por World Office · ${titulo}` : titulo, documentos: [] };
    grupo.documentos.push(doc);
    grupos.set(clave, grupo);
  }
  const listaDeGrupos = [...grupos.values()].sort((a, b) => b.documentos.length - a.documentos.length || a.regla.localeCompare(b.regla, "es"));

  const resumen = MODULOS.map((modulo) => ({
    modulo,
    porRevisar: porRevisar.filter((d) => d.modulo === modulo).length,
    atencion: (excepciones ?? []).filter((x) => x.modulo === modulo).length,
    sinProcesar: (fuentes ?? []).filter((f) => f.modulo === modulo).length,
  })).filter((r) => r.porRevisar + r.atencion + r.sinProcesar > 0);

  // R7 · «Necesita atención» de todos los módulos, y el cierre del mes de cada sede: qué le falta para cerrar.
  const abiertas = excepciones ?? [];
  const atencionPorModulo = MODULOS.map((modulo) => ({ modulo, casos: abiertas.filter((x) => x.modulo === modulo) })).filter((m) => m.casos.length > 0);
  // «Todo» no incluye «Necesita atención»: esa vista es aparte, con el cierre (R7).
  const ver = (v: Vista): boolean => (vista === "todo" && v !== "atencion") || vista === v;
  // Lo que se acaba de aprobar se puede deshacer mientras corre su ventana (decisión 0004).
  const devueltosAlAuxiliar = await losDevueltos;
  const lote = textoDe(parametros.deshacer);
  const restanteMs = msHasta(textoDe(parametros.hasta));
  const deshacer = /^[0-9a-f-]{36}$/i.test(lote) && restanteMs > 0 ? { lote, restanteMs } : null;

  const busqueda = parametros as unknown as Busqueda;
  const pedido = panelDeBandeja({ panel: textoDe(parametros.panel), doc: textoDe(parametros.doc) });
  // «Cerrar» un panel vuelve a la misma vista, sin ?panel (ni ?doc, la dirección de antes).
  const cerrar = direccionDePanel(RUTA, Object.fromEntries(Object.entries(busqueda).filter(([k]) => k === "vista")), null);
  const aPanel = (clave: string): string => direccionDePanel(RUTA, Object.fromEntries(Object.entries(busqueda).filter(([k]) => k === "vista")), clave);
  const docPedido = pedido?.tipo === "doc" ? documentos.find((d) => d.id === pedido.clave) : undefined;
  const grupoPedido = pedido?.tipo === "grupo" ? listaDeGrupos.find((g) => g.clave === pedido.clave) : undefined;
  const traspasoPedido = pedido?.tipo === "traspaso" ? (devueltosAlAuxiliar ?? []).find((t) => t.id === pedido.clave) : undefined;
  const casosPedidos = pedido?.tipo === "casos" && vista === "atencion" ? atencionPorModulo.find((m) => m.modulo === pedido.clave) : undefined;

  const esDuena = perfil.rol === "dueno";
  const veredicto = veredictoDeBandeja({ rol: perfil.rol, teToca: teToca.length, coinciden: iguales.length, distintos: distintos.length, esperanDuena: esperanDuena.length });
  const pestanas = pestanasDeBandeja({ porRevisar: porRevisar.length, atencion: abiertas.length, devueltos: devueltos.length, sinConfirmar: sinConfirmar.length });
  // M5: «Ver qué se aprueba solo» solo a quien puede abrir esa pantalla (la auxiliar no).
  const veAprobacion = puedeAbrir(perfil.rol, "/aprobacion");
  const hayLoDemas = esperanDuena.length > 0 || sugeridos.length > 0 || aprobadosSolos > 0 || soportesAbiertos > 0 || porEnviar.length > 0 || resumen.length > 0;
  const listasDelCierre = cierre ? cierre.filas.reduce((a, f) => a + f.listas, 0) : 0;
  const partesDelCierre = cierre ? cierre.filas.length * PARTES_DEL_CIERRE.length : 0;
  // El formulario de lo que revisa quien mira: lo que coincide y lo distinto (las nóminas de la dueña van arriba).
  const hayFormulario = ver("revisar") && iguales.length + distintos.length > 0;

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <h1 className="flex items-center gap-1 text-2xl font-bold tracking-tight">
          Bandeja
          <AyudaAlTocar titulo="Bandeja">
            <p>
              {vista === "atencion"
                ? "Lo que la plataforma no supo resolver, de todos los módulos, y lo que le falta a cada sede para cerrar el mes."
                : "Lo que espera revisión, de todos los módulos. La trabaja cada día el auxiliar contable: lo que coincide con su regla se aprueba en lote, arriba; lo distinto se abre uno por uno."}
            </p>
            {esDuena ? <p>A ti solo te toca lo que dice «Te toca a ti».</p> : null}
          </AyudaAlTocar>
        </h1>
        {hayFormulario ? (
          <BotonDePanel panel="atajos" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "hidden text-primary md:inline-flex")}>
            <Keyboard aria-hidden="true" className="size-4" />
            Atajos de teclado
          </BotonDePanel>
        ) : null}
      </div>

      {deshacer ? (
        <>
          <Deshacer
            texto={textoDe(parametros.aviso)}
            accion={deshacerAprobacionDeLote}
            campos={{ lote: deshacer.lote, volver: enlace(vista) }}
            etiqueta="Deshacer la aprobación"
            restanteMs={deshacer.restanteMs}
            vencido="Ya no se puede deshacer: pasaron los 5 segundos. Se envía desde «Por enviar a World Office»."
            focoAlVencer={ver("revisar") ? "por-revisar" : "contenido"}
          />
          <Avisos aviso="" error={textoDe(parametros.error)} />
        </>
      ) : (
        <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />
      )}
      {textoDe(parametros.foco) === "por-revisar" ? <FocoAlCargar id="por-revisar" /> : null}

      <div data-veredicto="">
        <Veredicto veredicto={veredicto} icono={esDuena && teToca.length > 0 ? Hand : veredicto.tono === "transito" ? Inbox : undefined} />
      </div>

      <PestanasConConteo etiqueta="Vistas de la bandeja" pestanas={pestanas} actual={vista} envolver />

      {teToca.length > 0 && (vista === "todo" || vista === "revisar") ? (
        <section data-te-toca="" aria-labelledby="te-toca" className="flex flex-col gap-2">
          <TituloDeSeccion id="te-toca" n={teToca.length} tono="toca" className="text-toca-foreground">
            <Hand aria-hidden="true" className="size-4" />
            Te toca a ti
          </TituloDeSeccion>
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-toca-border fondo-toca">
            {teToca.map((doc) => (
              <FilaDeDocumento key={doc.id} doc={doc} href={aPanel(`doc-${doc.id}`)} quien={nombreDe(doc)} marca={<Estado tipo="revisar" icono={Hand}>Te toca a ti</Estado>} />
            ))}
          </ul>
        </section>
      ) : null}

      {/* R20 (DR-21): lo que el contador le devolvió, con su nombre y su nota. No es «Devueltos» (eso es World Office). */}
      {vista !== "todo" && vista !== "revisar" ? null : devueltosAlAuxiliar === null ? (
        <p className="text-sm text-destructive">No se pudo leer lo que te devolvió el contador. Vuelve a cargar en un momento.</p>
      ) : devueltosAlAuxiliar.length > 0 ? (
        <section data-te-devolvieron="" aria-labelledby="te-lo-devolvio" className="flex flex-col gap-2">
          <TituloDeSeccion id="te-lo-devolvio" n={devueltosAlAuxiliar.length} tono="toca" className="text-toca-foreground">
            <Hand aria-hidden="true" className="size-4" />
            {devueltosAlAuxiliar.length === 1 ? `Te lo devolvió ${devueltosAlAuxiliar[0]?.quien.split(" ")[0] || "el contador"}` : "Te devolvieron"}
          </TituloDeSeccion>
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-toca-border fondo-toca">
            {devueltosAlAuxiliar.map((d) => (
              <li key={d.id} data-traspaso={d.id} data-fila="" className="flex flex-wrap items-center gap-x-2 pr-3">
                <EnlaceAPanel href={aPanel(`traspaso-${d.id}`)} clave={`traspaso-${d.id}`} className={cn(CLASE_FILA, "basis-56 pl-4")}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <b className="font-semibold break-words">
                      {d.titulo}
                      {d.sede ? ` · ${d.sede}` : ""}
                    </b>
                    <span className="text-[0.8125rem] break-words text-toca-foreground">
                      {d.quien || "El contador"}: «{d.nota}»
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                </EnlaceAPanel>
                <span className="pb-2 pl-4 md:pb-0 md:pl-0">
                  <YaLoAtendi traspaso={d.id} volver={RUTA} titulo={d.titulo} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {vista === "atencion" ? (
        <>
          <section data-atencion="" aria-labelledby="atencion" className="flex flex-col gap-2">
            <TituloDeSeccion
              id="atencion"
              n={abiertas.length}
              ayuda={
                <AyudaAlTocar titulo="Necesita atención">
                  <p>Cada caso dice por qué quedó ahí y qué sigue; uno solo no detiene a los demás. Se resuelve en su módulo.</p>
                </AyudaAlTocar>
              }
            >
              Necesita atención
            </TituloDeSeccion>
            {abiertas.length === 0 ? (
              <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">Nada necesita atención en ningún módulo.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                {atencionPorModulo.map(({ modulo, casos }) => (
                  <li key={modulo} data-modulo={modulo} data-fila="">
                    <EnlaceAPanel href={`${RUTA}?vista=atencion&panel=casos-${modulo}`} clave={`casos-${modulo}`} className={cn(CLASE_FILA, "pl-4")}>
                      <span className="min-w-0 flex-1 font-medium">{NOMBRE_MODULO[modulo]}</span>
                      <span className="shrink-0 text-sm text-muted-foreground">
                        <b className="cifra font-semibold text-foreground">{casos.length}</b> {casos.length === 1 ? "caso" : "casos"}
                      </span>
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    </EnlaceAPanel>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <Link data-cierre="" href="/cierre" className="flex min-h-12 items-center gap-3 rounded-xl border border-border bg-card px-4 py-2 hover:bg-accent focus-visible:bg-accent">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium">Cierre del mes</span>
              <span className="text-[0.8125rem] text-muted-foreground">Lo que le falta a cada sede</span>
            </span>
            <span className="shrink-0 text-sm">{cierre && partesDelCierre > 0 ? faltanPartes(listasDelCierre, partesDelCierre).replace(/\.$/, "") : "Sin meses abiertos"}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </Link>
          {casosPedidos ? (
            <Panel
              id="casos"
              cuerpoEnfocable
              abridor={`casos-${casosPedidos.modulo}`}
              data-panel-casos={casosPedidos.modulo}
              abierto
              cerrar={`${RUTA}?vista=atencion`}
              titulo={`${NOMBRE_MODULO[casosPedidos.modulo]} · ${plural(casosPedidos.casos.length, "caso", "casos")}`}
              subtitulo="Necesita atención"
              pie={
                <Link href={`/modulos/${casosPedidos.modulo}?pestana=atencion`} className={buttonVariants()}>
                  Atender en {NOMBRE_MODULO[casosPedidos.modulo]}
                </Link>
              }
            >
              <ul className="flex flex-col divide-y divide-border">
                {casosPedidos.casos.slice(0, 5).map((x) => (
                  <li key={texto(x.id)} className="py-2">
                    <p className="font-medium">{motivoEnPantalla(texto(x.motivo))}</p>
                    <p className="text-muted-foreground">
                      {nombreDeSede.has(texto(x.sede_id)) ? `Sede ${nombreDeSede.get(texto(x.sede_id))}` : "De toda la empresa"}. Qué sigue: {texto(x.siguiente_accion)}
                    </p>
                  </li>
                ))}
              </ul>
              {casosPedidos.casos.length > 5 ? <p className="text-xs text-muted-foreground">Y {plural(casosPedidos.casos.length - 5, "caso más", "casos más")} en el módulo.</p> : null}
            </Panel>
          ) : null}
        </>
      ) : null}

      {ver("devueltos") && devueltos.length > 0 ? (
        <section data-devueltos="" aria-labelledby="devueltos" className="flex flex-col gap-2">
          <TituloDeSeccion
            id="devueltos"
            n={devueltos.length}
            ayuda={
              <AyudaAlTocar titulo="Devuelto por World Office">
                <p>World Office no los recibió. Cada uno dice por qué y qué hacer; al corregirlo sale otra vez con el mismo número, así que no se duplica.</p>
              </AyudaAlTocar>
            }
          >
            <CircleX aria-hidden="true" className="size-4 text-destructive" />
            Devuelto por World Office
          </TituloDeSeccion>
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {devueltos.map((doc) => (
              <FilaDeDocumento key={doc.id} doc={doc} href={aPanel(`doc-${doc.id}`)} quien={doc.proveedor} razon={`${fraseDe(codigoDe.get(doc.id)).frase}.`} tonoRazon="problema" />
            ))}
          </ul>
        </section>
      ) : vista === "devueltos" ? (
        <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">Nada devuelto por World Office. Lo que vuelva aparece aquí con su frase y qué hacer.</p>
      ) : null}

      {ver("sin-confirmar") && sinConfirmar.length > 0 ? (
        <section data-sin-confirmar="" aria-labelledby="sin-confirmar" className="flex flex-col gap-2">
          <TituloDeSeccion
            id="sin-confirmar"
            n={sinConfirmar.length}
            ayuda={
              <AyudaAlTocar titulo="Sin confirmar">
                <p>Se enviaron y World Office no alcanzó a responder: no se sabe si los recibió. Antes de reintentar se le pregunta si ya lo tiene; solo si no lo tiene sale otra vez, con el mismo número.</p>
              </AyudaAlTocar>
            }
          >
            Sin confirmar
          </TituloDeSeccion>
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {sinConfirmar.map((doc) => (
              <FilaDeDocumento key={doc.id} doc={doc} href={aPanel(`doc-${doc.id}`)} quien={doc.proveedor} razon="No se sabe si World Office lo recibió" tonoRazon="suave" />
            ))}
          </ul>
        </section>
      ) : vista === "sin-confirmar" ? (
        <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">Nada sin confirmar: todo lo enviado tiene respuesta de World Office.</p>
      ) : null}

      {ver("revisar") ? (
        porRevisar.length === 0 ? (
          <section aria-labelledby="por-revisar" className="flex flex-col items-start gap-2 rounded-xl border border-border bg-card p-5">
            <Inbox aria-hidden="true" className="size-6 text-muted-foreground" />
            <h2 id="por-revisar" tabIndex={-1} className="text-base font-semibold">
              Por revisar
            </h2>
            <p className="text-sm text-muted-foreground">
              {(fuentes ?? []).length > 0
                ? `No hay documentos por revisar. Hay ${plural((fuentes ?? []).length, "fuente cargada", "fuentes cargadas")} sin procesar: cuando se procesen, sus documentos aparecen aquí.`
                : "No hay documentos por revisar."}
            </p>
            {resumen.find((r) => r.sinProcesar > 0) ? (
              <Link href={`/modulos/${resumen.find((r) => r.sinProcesar > 0)?.modulo ?? "compras"}?pestana=fuentes`} className={buttonVariants({ variant: "outline" })}>
                Ir a procesar lo cargado
              </Link>
            ) : null}
          </section>
        ) : iguales.length + distintos.length === 0 ? null : (
          <form id="bandeja" action={aprobarSeleccion} className="group/bandeja flex flex-col gap-3">
            <input type="hidden" name="ventana" value="1" />
            {iguales.map((doc) => (
              <input key={doc.id} type="hidden" name="grupo:coinciden" value={doc.id} />
            ))}
            {/* R52: lo que coincide no tiene casilla a la vista (sus grupos van en su panel); la T de los atajos las marca. */}
            {iguales.map((doc) => (
              <input key={`c-${doc.id}`} type="checkbox" name="doc" value={doc.id} data-coincide="" hidden tabIndex={-1} aria-hidden="true" />
            ))}
            <TituloDeSeccion id="por-revisar" n={porRevisar.length}>
              Por revisar
            </TituloDeSeccion>

            {/* R18 (DR-19): lo que coincide con su regla, arriba, con un solo botón para aprobarlo todo. L3: para la dueña, en contorno. */}
            {iguales.length > 0 ? (
              <section data-coinciden="" aria-labelledby="coinciden" className="overflow-hidden rounded-xl border border-border bg-card">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                  <h3 id="coinciden" tabIndex={-1} className="min-w-0 flex-1 font-semibold">
                    Coinciden con su regla
                  </h3>
                  <b className="cifra font-semibold">{iguales.length}</b>
                  <BotonDeGrupo grupo="coinciden" enEspera="Aprobando…" variant={esDuena ? "outline" : "default"} {...(esDuena ? {} : { "data-primario": "" })}>
                    Aprobar {iguales.length === 1 ? "este documento" : `las ${iguales.length}`}
                  </BotonDeGrupo>
                </div>
                <details data-grupos="" className="group/grupos border-t border-border">
                  <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-4 py-2 text-sm text-muted-foreground hover:bg-accent">
                    <span className="flex-1">Ver {listaDeGrupos.length === 1 ? "su regla" : `las ${listaDeGrupos.length} reglas`}</span>
                    <ChevronRight aria-hidden="true" className="size-4 motion-safe:transition-transform group-open/grupos:rotate-90" />
                  </summary>
                  <ul className="flex flex-col divide-y divide-border border-t border-border">
                    {listaDeGrupos.map((grupo) => (
                      <li key={grupo.clave} data-grupo={grupo.clave} data-fila="">
                        <EnlaceAPanel href={aPanel(`grupo-${grupo.clave}`)} clave={`grupo-${grupo.clave}`} className={cn(CLASE_FILA, "pl-4")}>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="font-medium break-words">{grupo.regla}</span>
                            <span className="text-[0.8125rem] text-muted-foreground">{moduloDe(grupo.modulo)}</span>
                          </span>
                          <b className="cifra shrink-0 font-semibold">{grupo.documentos.length}</b>
                          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                        </EnlaceAPanel>
                      </li>
                    ))}
                  </ul>
                </details>
              </section>
            ) : null}

            {distintos.length > 0 ? (
              <section aria-labelledby="distintos" data-distintos="" className="flex flex-col gap-2">
                <h3 id="distintos" className="flex items-center gap-2 font-semibold">
                  Distintos <Numero n={distintos.length} />
                  <AyudaAlTocar titulo="Distintos">
                    <p>Conviene abrirlos. Cada uno dice qué trae de distinto. No se marcan solos.</p>
                  </AyudaAlTocar>
                </h3>
                <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                  {distintos.map((doc) => (
                    <FilaDeDocumento key={doc.id} doc={doc} href={aPanel(`doc-${doc.id}`)} quien={doc.proveedor} marca={<Insignias doc={doc} />} razon={doc.distinto[0]} casilla />
                  ))}
                </ul>
              </section>
            ) : null}

            {/* La barra de abajo: sale cuando hay algo marcado (CSS, también sin JavaScript). */}
            <div data-barra="" className="zona-segura-abajo sticky bottom-0 z-10 -mx-4 hidden items-center gap-3 border-t border-border bg-background/95 px-4 pt-3 backdrop-blur-sm group-has-[input:checked]/bandeja:flex md:-mx-8 md:px-8">
              <ConteoDeMarcados formulario="bandeja" />
              <BotonDeGrupo id="aprobar-marcados" enEspera="Aprobando…" className="ml-auto">
                Aprobar los marcados
              </BotonDeGrupo>
            </div>

            {grupoPedido ? (
              <Panel
                id="grupo"
                abridor={`grupo-${grupoPedido.clave}`}
                data-panel-grupo={grupoPedido.clave}
                abierto
                cerrar={cerrar}
                titulo={grupoPedido.regla}
                subtitulo={`${moduloDe(grupoPedido.modulo)} · ${plural(grupoPedido.documentos.length, "documento", "documentos")}`}
                pie={
                  <BotonDeGrupo grupo={grupoPedido.clave} enEspera="Aprobando…">
                    Aprobar {grupoPedido.documentos.length === 1 ? "este documento" : `los ${grupoPedido.documentos.length} de este grupo`}
                  </BotonDeGrupo>
                }
              >
                {grupoPedido.documentos.map((doc) => (
                  <input key={doc.id} type="hidden" name={`grupo:${grupoPedido.clave}`} value={doc.id} />
                ))}
                <p className="text-muted-foreground">{plural(grupoPedido.documentos.length, "documento coincide", "documentos coinciden")} con esta regla, sin nada distinto.</p>
                <ul className="flex flex-col divide-y divide-border">
                  {grupoPedido.documentos.map((doc) => (
                    <li key={doc.id} className="flex items-center justify-between gap-3 py-1.5">
                      <span className="flex min-w-0 flex-col">
                        <Link href={`/documentos/${doc.id}`} className="inline-flex min-h-11 items-center font-medium underline-offset-4 hover:underline md:min-h-0">
                          {nombreDe(doc)}
                        </Link>
                        <span className="text-xs text-muted-foreground">
                          {sinNit(doc.proveedor)} · {doc.sede} · {fechaLarga(doc.fecha).replace(/ de \d{4}$/, "")}
                        </span>
                      </span>
                      <span className="cifra shrink-0 font-semibold">{pesos(doc.total)}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
            ) : null}
            <AtajosDeBandeja formulario="bandeja" boton="aprobar-marcados" />
          </form>
        )
      ) : null}

      {vista === "todo" && hayLoDemas ? (
        <section data-lo-demas="" aria-labelledby="lo-demas" className="overflow-hidden rounded-xl border border-border bg-card">
          <h2 id="lo-demas" className="px-4 pt-3 pb-1 text-base font-semibold">
            Lo demás
          </h2>
          <ul className="flex flex-col divide-y divide-border">
            {esperanDuena.length > 0 ? <FilaDeLoDemas clave="esperan-duena" nombre="Esperan a la dueña" valor={<><b className="cifra font-semibold text-foreground">{esperanDuena.length}</b> {esperanDuena.length === 1 ? "nómina" : "nóminas"}</>} /> : null}
            {sugeridos.length > 0 || aprobadosSolos > 0 ? (
              <FilaDeLoDemas clave="por-su-cuenta" nombre="Lo que la plataforma hizo por su cuenta" valor={<><b className="cifra font-semibold text-foreground">{sugeridos.length}</b> {sugeridos.length === 1 ? "sugerido" : "sugeridos"}</>} />
            ) : null}
            {soportesAbiertos > 0 ? <FilaDeLoDemas clave="soportes" nombre="Soportes en papel" valor={<b className="cifra font-semibold text-foreground">{soportesAbiertos}</b>} /> : null}
            {porEnviar.length > 0 ? <FilaDeLoDemas clave="por-enviar" nombre="Por enviar a World Office" valor={<b className="cifra font-semibold text-foreground">{porEnviar.length}</b>} href="/salida" /> : null}
            {resumen.length > 0 ? <FilaDeLoDemas clave="por-modulo" nombre="Por módulo" valor={plural(resumen.length, "módulo", "módulos")} /> : null}
          </ul>
        </section>
      ) : null}

      {/* Los paneles fijos de «Lo demás» y de los atajos: su texto viaja en la página; se abren con un toque. */}
      {vista === "todo" && esperanDuena.length > 0 ? (
        <Panel id="esperan-duena" titulo="Esperan a la dueña">
          <p className="text-muted-foreground">Nóminas ya validadas. La dueña las autoriza desde su inicio.</p>
          <ul className="flex flex-col divide-y divide-border">
            {esperanDuena.map((doc) => (
              <li key={doc.id} className="flex items-center justify-between gap-3 py-1.5">
                <span className="flex min-w-0 flex-col">
                  <Link href={`/documentos/${doc.id}`} className="inline-flex min-h-11 items-center font-medium underline-offset-4 hover:underline md:min-h-0">
                    {nombreDe(doc)}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    Sede {doc.sede}. {doc.distinto.join(". ")}
                  </span>
                </span>
                <span className="cifra shrink-0 font-semibold">{pesos(doc.total)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
      {vista === "todo" && (sugeridos.length > 0 || aprobadosSolos > 0) ? (
        <Panel
          id="por-su-cuenta"
          titulo="Lo que la plataforma hizo por su cuenta"
          pie={
            veAprobacion ? (
              <Link href="/aprobacion" className={buttonVariants({ variant: "outline" })}>
                Ver qué se aprueba solo
              </Link>
            ) : undefined
          }
        >
          <p>
            {[
              sugeridos.length > 0
                ? sugeridos.every((d) => d.sugerencias.length > 0 && d.sugerencias.every((x) => x.porHistorial))
                  ? `${plural(sugeridos.length, "documento por revisar trae", "documentos por revisar traen")} una cuenta sugerida por el historial de lo aprobado, marcada «Sugerido»: ninguna regla cubría ese renglón, y se eligió la cuenta que personas ya aprobaron para uno igual o parecido. Los montos salen del archivo. Aprobarlo no le quita la marca, y nunca se aprueba solo.`
                  : `${plural(sugeridos.length, "documento por revisar trae", "documentos por revisar traen")} una cuenta sugerida por el modelo, marcada «Sugerido»: ninguna regla cubría ese renglón. El modelo solo eligió una cuenta y un centro de costo del catálogo; los montos salen del archivo. Aprobarlo no le quita la marca, y nunca se aprueba solo.`
                : "",
              aprobadosSolos > 0 ? `${plural(aprobadosSolos, "documento se aprobó solo y está", "documentos se aprobaron solos y están")} por enviar a World Office: ${aprobadosSolos === 1 ? "cumple" : "cumplen"} lo que la dueña activó.` : "",
            ].filter((frase) => frase !== "").join(" ")}
          </p>
        </Panel>
      ) : null}
      {vista === "todo" && soportesAbiertos > 0 ? (
        <Panel
          id="soportes"
          titulo={`Soportes en papel (${soportesAbiertos})`}
          pie={
            <Link href="/modulos/compras?pestana=soportes" className={buttonVariants({ variant: "outline" })}>
              Ver los soportes
            </Link>
          }
        >
          <p className="text-muted-foreground">Recibos, cuentas de cobro y caja menor, con su foto.</p>
          <p>
            {[
              soportesPorEstado.por_completar ? `${plural(soportesPorEstado.por_completar, "por completar", "por completar")}` : "",
              soportesPorEstado.por_decidir ? `${plural(soportesPorEstado.por_decidir, "por decidir cómo se registra", "por decidir cómo se registran")}` : "",
              soportesPorEstado.a_mano ? `${plural(soportesPorEstado.a_mano, "por registrar a mano en World Office", "por registrar a mano en World Office")}` : "",
              soportesPorEstado.es_factura ? `${plural(soportesPorEstado.es_factura, "trae CUFE: es factura electrónica", "traen CUFE: son facturas electrónicas")}` : "",
            ].filter((f) => f !== "").join(" · ")}
          </p>
        </Panel>
      ) : null}
      {vista === "todo" && resumen.length > 0 ? (
        <Panel id="por-modulo" titulo="Por módulo">
          <ul className="flex flex-col divide-y divide-border">
            {resumen.map((r) => (
              <li key={r.modulo} className="flex flex-col gap-0.5 py-2">
                <span className="font-medium">{NOMBRE_MODULO[r.modulo]}</span>
                <span className="flex flex-wrap gap-x-4">
                  <Link href={`/modulos/${r.modulo}?pestana=revisar`} className="inline-flex min-h-11 items-center text-muted-foreground underline-offset-4 hover:text-foreground hover:underline md:min-h-8">
                    <span className="cifra mr-1 text-foreground">{r.porRevisar}</span> por revisar
                  </Link>
                  <Link href={`/modulos/${r.modulo}?pestana=atencion`} className="inline-flex min-h-11 items-center text-muted-foreground underline-offset-4 hover:text-foreground hover:underline md:min-h-8">
                    <span className="cifra mr-1 text-foreground">{r.atencion}</span> {r.atencion === 1 ? "necesita atención" : "necesitan atención"}
                  </Link>
                  <Link href={`/modulos/${r.modulo}?pestana=fuentes`} className="inline-flex min-h-11 items-center text-muted-foreground underline-offset-4 hover:text-foreground hover:underline md:min-h-8">
                    <span className="cifra mr-1 text-foreground">{r.sinProcesar}</span> {r.sinProcesar === 1 ? "fuente sin procesar" : "fuentes sin procesar"}
                  </Link>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Solo aparecen los módulos y las sedes sobre los que tienes permiso.</p>
        </Panel>
      ) : null}
      {hayFormulario ? (
        <Panel id="atajos" variante="corto" titulo="Atajos de teclado">
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2">
            {[
              [["J", "K"], "Moverse"],
              [["X"], "Marcar"],
              [["T"], "Marcar todos los que coinciden"],
              [["A"], "Aprobar los marcados"],
              [["D"], "Devolver a la sede el enfocado"],
              ...(perfil.rol === "auxiliar" ? [[["P"], "Pasar al contador el enfocado"]] : []),
              [["U"], "Usar la cuenta sugerida (documento abierto)"],
              [["E"], "Elegir otra cuenta (documento abierto)"],
            ].map(([teclas, que]) => (
              <div key={String(que)} className="contents">
                <dt className="flex gap-1">
                  {(teclas as string[]).map((t) => (
                    <Tecla key={t}>{t}</Tecla>
                  ))}
                </dt>
                <dd>{que as string}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      ) : null}

      {docPedido ? <PanelDeDocumento doc={docPedido} cerrar={cerrar} esTuyo={esDuena && docPedido.esperaDuena && docPedido.estado === "en_revision"} frase={docPedido.estado === "rechazado" ? fraseDe(codigoDe.get(docPedido.id)) : null} /> : null}
      {traspasoPedido ? <PanelDeTraspaso t={traspasoPedido} cerrar={cerrar} /> : null}
    </>
  );
}

// La página en sí no espera datos: el contenido llega dentro de su propio límite de espera.
export default function Bandeja({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Bandeja" filas={6} />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
