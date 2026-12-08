import { SinPermiso } from "@/components/sin-permiso";
import { Suspense } from "react";
import type { Metadata } from "next";
import { ChevronRight, TriangleAlert } from "lucide-react";
import { Esqueleto } from "@/components/esqueleto";
import { Estado, EstadoDeDocumento, EstadoQuieto } from "@/components/estado";
import Link from "next/link";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { BotonDePanel, EnlaceAPanel, Panel } from "@/components/panel";
import { PestanasConConteo } from "@/components/pestanas-con-conteo";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { Button } from "@/components/ui/button";
import { SinCambiosEnWo, SinRutaEnWo } from "@/conector-wo/cuerpos";
import { fraseDe } from "@/conector-wo/frases";
import { sesionDePantalla } from "@/lib/sesion";
import { fechaHoraLarga } from "@/nucleo/calendario";
import { cuerpoDeDocumento, leerIdsDeWo } from "@/nucleo/ciclo";
import { porGrupos } from "@/nucleo/grupos";
import { ESTADO_DE_INTENTO, estadoDeDocumento, leerExplicacion, pesos, soporteDe, terceroDe, tipoEnPantalla } from "@/nucleo/palabras";
import { enviarAWorldOffice, marcarSobranteDigitado, preguntarPorSinConfirmar, revisarLoConfirmado } from "../_ciclo/acciones";
import { crearConector } from "@/conector-wo/cliente";
import { hoy as hoyEnBogota } from "@/nucleo/tiempo";
import { leerProyeccionDelCupo } from "@/lib/cupo";
import { esPorDigitar } from "@/nucleo/cupo";
import { archivoPorDigitar } from "@/nucleo/por-digitar";
import { avisosDelCupo, cupoALaVista, fichasDeSalida, resumenDeLoQueFalta, vistaDeSalida, VISTAS_DE_SALIDA, type ConteosDeSalida } from "@/nucleo/por-enviar";
import { direccionDePanel, panelPedido, type Busqueda } from "@/nucleo/direccion-de-panel";
import { estadosDe, existenciasDeLosSobrantes, sobrantesAprobados } from "@/lib/por-digitar";
import { cn } from "@/lib/utils";

// Cola de salida: cada documento aprobado, con el cuerpo exacto que sale hacia World Office, sus intentos y la respuesta.
// Ningún formato de esta pantalla está verificado contra la API real (docs/contrato-wo.md).
// R60 (limpieza; maqueta 91-pestanas.js, salidaDespues): el cupo con su barra y «Enviar» arriba, «Preguntar…» y
// «Revisar…» en «Más», cinco fichas con su número y una fila por documento de la ficha elegida; los intentos, el cuerpo
// exacto y «Preguntar por este…», en el panel del documento (?panel=doc-<id>). Solo se pintan las filas de la ficha
// elegida (D168, opción A) y solo se leen los intentos de lo que hace falta: lo aprobado (para saber si ya tiene cuerpo)
// y el documento abierto. Nada de lo que sale a World Office cambió.

export const metadata: Metadata = { title: "Por enviar a World Office" };

const RUTA = "/salida";
const TOPE = 400;
const texto = (valor: unknown): string => (typeof valor === "string" ? valor : valor === null || valor === undefined ? "" : String(valor));

// Lo que dice cada ficha de sí misma: va en el «?» de la lista.
const DESCRIPCION: Record<string, string> = {
  enviar: "Aprobados y con su cuerpo listo. Nada entra aquí sin una aprobación registrada.",
  "sin-confirmar":
    "Se enviaron y World Office no alcanzó a responder: no se sabe si los recibió. Antes de reintentar, la plataforma pregunta a World Office si ya lo tiene, por la marca de su número en el concepto (o por su número externo, si es una compra o una salida de almacén); solo si no lo tiene sale otra vez, con la misma marca. Cada vez espera más entre un intento y otro, y tras varios sin respuesta lo pasa a «Necesita atención».",
  devueltos: "Están en la bandeja con su motivo. Se corrigen en una versión nueva, con el mismo número.",
  "en-wo": "World Office los recibió. Ya no se editan ni se borran: se corrigen con un reverso, desde el documento.",
  reversados: "Estaban en World Office y se corrigieron con un documento de reverso, que recorre el mismo camino.",
};

const QUE_SE_SUPO: Record<string, string> = {
  existe: "World Office ya lo tenía: se confirmó al consultarlo, sin enviarlo otra vez",
  no_existe: "World Office no lo tenía: volvió a la cola con el mismo número",
  incierto: "World Office tampoco respondió la pregunta",
  agotado: "Se dejó de insistir: está en «Necesita atención»",
  cambiado: "Alguien lo cambió a mano en World Office: está en «Necesita atención»",
  desaparecido: "Ya no está en World Office: está en «Necesita atención»",
};

const FILA = "flex min-h-12 min-w-0 flex-1 items-center gap-2 py-2 pr-3 pl-4 text-left hover:bg-accent focus-visible:bg-accent focus-visible:-outline-offset-2";
const ENLACE = "inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-4 md:min-h-6";

// R46: «Digitado» o «Por digitar», cuando World Office responde por la existencia (lib/por-digitar.ts). Mientras tanto,
// y si no responde, «Por digitar», como antes.
async function EstadoDelSobrante({ id, sobrantes, existencias }: { id: string; sobrantes: Parameters<typeof estadosDe>[0]; existencias: Promise<Parameters<typeof estadosDe>[1]> }) {
  const digitado = estadosDe(sobrantes, await existencias).get(id) === "digitado";
  return digitado ? <EstadoQuieto tipo="bien">Digitado</EstadoQuieto> : <Estado tipo="transito">Por digitar</Estado>;
}

// Una fila por documento: el número, cuánto y, debajo, qué es, de quién y de qué sede. Toda la fila abre su panel.
function FilaDeDocumento({ doc, href, sede, nota }: { doc: Record<string, unknown>; href: string; sede: string; nota: string | null }) {
  const explicacion = leerExplicacion(doc.explicacion);
  const proveedor = terceroDe(explicacion.campos) ?? "";
  const soporte = soporteDe(explicacion.campos);
  const numero = `${texto(doc.tipo_documento)} ${texto(doc.prefijo)}-${texto(doc.numero)}`;
  return (
    <li data-fila="" data-doc={texto(doc.id)} className="flex items-stretch [content-visibility:auto]">
      <EnlaceAPanel href={href} clave={`doc-${texto(doc.id)}`} className={FILA}>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-baseline justify-between gap-3">
            <b className="min-w-0 truncate font-semibold">{numero}</b>
            <span className="cifra shrink-0 font-semibold">{pesos(doc.total_centavos)}</span>
          </span>
          <span className="truncate text-[0.8125rem] text-muted-foreground">
            {[`${tipoEnPantalla(texto(doc.tipo_documento))}${soporte ? ` ${soporte}` : ""}`, proveedor, sede ? `Sede ${sede}` : ""].filter((x) => x !== "").join(" · ")}
          </span>
          {nota ? <span className="line-clamp-2 text-[0.8125rem] text-warning-foreground">{nota}</span> : null}
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </EnlaceAPanel>
    </li>
  );
}

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/salida");
  if (!pantalla.permitida) return <SinPermiso titulo={"Por enviar a World Office"} duena={pantalla.duena} />;
  const { cliente } = pantalla;
  const parametros = await searchParams;
  const busqueda = parametros as Busqueda;
  const pedido = panelPedido(busqueda);
  const docPedidoId = pedido?.startsWith("doc-") ? pedido.slice(4) : null;

  const [{ data: documentos }, { data: sedes }, idsDeWo, { data: tope }, sobrantes] = await Promise.all([
    cliente.from("documentos").select("id, modulo, sede_id, tipo_documento, prefijo, numero, estado, version, total_centavos, id_wo, explicacion, actualizado_en, fecha, tercero, llave_origen").in("estado", ["aprobado", "en_cola", "incierto", "rechazado", "confirmado", "reversado"]).order("actualizado_en", { ascending: false }).limit(TOPE),
    cliente.from("sedes").select("id, nombre, centro_costo_wo, bodega_wo").order("nombre"),
    leerIdsDeWo(cliente),
    cliente.rpc("tope_del_mes"),
    sobrantesAprobados(cliente),
  ]);
  const usados = tope ? Number((tope as { usados?: unknown }).usados ?? 0) : 0;
  const limite = tope ? Number((tope as { limite?: unknown }).limite ?? 100) : 100;
  // El cupo de World Office del mes en curso, en hora de Bogotá (R1). Lo cuenta la base al entrar a la cola.
  const cupo = tope ? cupoALaVista(usados, limite) : null;
  const docs = documentos ?? [];
  // El documento del panel, si la dirección lo pide y está en la lista.
  const docPedido = docPedidoId ? (docs.find((d) => texto(d.id) === docPedidoId) ?? null) : null;
  // Solo lo aprobado necesita saber si ya tiene fila en la cola (para el cuerpo que saldrá y la cuenta de «Enviar»);
  // los intentos completos, solo el documento abierto. Antes se leían los de los 400 (D168).
  const idsAprobados = docs.filter((d) => d.estado === "aprobado").map((d) => texto(d.id));
  // R35: los sobrantes de inventario aprobados van aparte, «Por digitar en World Office», con su archivo (D131 [S]).
  const porDigitar = docs.filter((d) => d.estado === "aprobado" && esPorDigitar({ tipo_documento: texto(d.tipo_documento), explicacion: d.explicacion }));
  const idsPorDigitar = new Set(porDigitar.map((d) => texto(d.id)));
  // D150 (A): lo que quien aprueba inventarios ya marcó «Ya lo digité en World Office» sale de la lista y de la proyección.
  const marcados = new Set(sobrantes.filter((x) => x.digitadoEn !== null).map((x) => x.id));
  const porDigitarALaVista = porDigitar.filter((d) => !marcados.has(texto(d.id)));
  const sedesPorDigitar = [...new Set(porDigitarALaVista.map((d) => texto(d.sede_id)))];
  const codigos = [...new Set(sobrantes.flatMap((x) => x.renglones.map((r) => r.producto)))];
  // R46: la existencia de los sobrantes se le pregunta a World Office sin esperarla aquí: solo la necesita la marca
  // «Digitado» de cada sobrante, que llega después en su propio Suspense (EstadoDelSobrante).
  // Sin conector (crearConector lanza) o sin respuesta de World Office, no se sabe: siguen por digitar.
  const existencias = Promise.resolve().then(() => existenciasDeLosSobrantes(cliente, crearConector(), sobrantes, hoyEnBogota())).catch(() => [] as Awaited<ReturnType<typeof existenciasDeLosSobrantes>>);

  // Los grupos de 60 se piden todos a la vez (fase 3): mismo resultado y mismo orden que uno tras otro (nucleo/grupos.test.ts).
  const [conFila, intentosDelPedido, verificacionDelPedido, apruebaInventarios, { data: productosDelArchivo }, proyeccion] = await Promise.all([
    porGrupos(idsAprobados, 60, async (grupo): Promise<Record<string, unknown>[]> => (await cliente.from("cola_salida").select("documento_id").in("documento_id", grupo).limit(1000)).data ?? []).then((filas) => new Set(filas.map((f) => texto(f.documento_id)))),
    docPedido ? cliente.from("cola_salida").select("id, documento_id, version, intento, estado, cuerpo, respuesta, codigo_error, respondido_en").eq("documento_id", texto(docPedido.id)).order("version").order("intento").limit(200).then((r) => (r.data ?? []) as Record<string, unknown>[]) : Promise.resolve([] as Record<string, unknown>[]),
    docPedido ? cliente.from("verificaciones_wo").select("documento_id, resultado, creado_en").eq("documento_id", texto(docPedido.id)).order("creado_en").limit(200).then((r) => (r.data ?? []) as Record<string, unknown>[]) : Promise.resolve([] as Record<string, unknown>[]),
    Promise.all(sedesPorDigitar.map(async (sede) => ((await cliente.rpc("tiene_permiso", { modulo: "inventarios", sede, accion: "aprobar" })).data === true ? sede : ""))).then((lista) => new Set(lista.filter((sede) => sede !== ""))),
    codigos.length > 0 ? cliente.from("catalogo_wo").select("codigo, nombre, datos").eq("tipo", "producto").in("codigo", codigos) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    // R35: la proyección del cupo del mes, por sede (D155 (A): la cuenta la base, cupo_por_salir).
    tope
      ? leerProyeccionDelCupo(
        cliente,
        (sedes ?? []).map((x) => ({ id: texto(x.id), nombre: texto(x.nombre) })),
        usados, limite,
      )
      : Promise.resolve(null),
  ]);
  // Lo aprobado que todavía no tiene fila en la cola (espera su ventana para deshacer, decisión 0004): se muestra
  // el cuerpo exacto que saldrá, armado con la misma función que usa la cola.
  const sinCuerpo = idsAprobados.filter((id) => !conFila.has(id));
  const lineasSinCuerpo = await porGrupos(sinCuerpo, 40, async (grupo): Promise<Record<string, unknown>[]> => (await cliente.from("lineas").select("documento_id, orden, cuenta, tercero, centro_costo, descripcion, debito_centavos, credito_centavos").in("documento_id", grupo).order("orden").limit(5000)).data ?? []);
  const sedeParaCuerpo = new Map((sedes ?? []).map((x) => [texto(x.id), { centro_costo_wo: texto(x.centro_costo_wo), bodega_wo: texto(x.bodega_wo) }]));
  const armar = (doc: Record<string, unknown>): { cuerpo: unknown; sinRuta: string | null } => {
    const sede = sedeParaCuerpo.get(texto(doc.sede_id));
    if (!sede || doc.numero === null) return { cuerpo: null, sinRuta: null };
    try {
      return { cuerpo: cuerpoDeDocumento(doc as unknown as Parameters<typeof cuerpoDeDocumento>[0], lineasSinCuerpo.filter((l) => l.documento_id === doc.id) as unknown as Parameters<typeof cuerpoDeDocumento>[1], sede, idsDeWo), sinRuta: null };
    } catch (error) {
      // Lo que no tiene ruta en World Office (el gasto bancario, el sobrante de inventario) no sale: se dice por qué.
      // R2: una compra causada por World Office que no cambió tampoco sale: queda revisada, sin gastar cupo.
      return { cuerpo: null, sinRuta: error instanceof SinRutaEnWo || error instanceof SinCambiosEnWo ? error.message : null };
    }
  };
  const armados = new Map(sinCuerpo.map((id) => [id, armar(docs.find((d) => texto(d.id) === id) ?? {})]));
  const sinRuta = (doc: Record<string, unknown>): string | null => armados.get(texto(doc.id))?.sinRuta ?? null;
  const nombreDeSede = new Map((sedes ?? []).map((s) => [texto(s.id), texto(s.nombre)]));
  // Lo que no tiene ruta en la API no cuenta como «por enviar»: se queda en la lista con su motivo.
  const porEnviar = docs.filter((d) => d.estado === "en_cola" || (d.estado === "aprobado" && !sinRuta(d))).length;
  // R2: compras causadas por World Office aprobadas sin cambios que esperan su ventana o el próximo envío: el envío
  // las deja «En World Office» sin escribir nada allá.
  const revisables = docs.filter((d) => d.estado === "aprobado" && texto(d.llave_origen).startsWith("wo:") && sinRuta(d)).length;
  const sinConfirmar = docs.filter((d) => d.estado === "incierto").length;
  const confirmados = docs.filter((d) => d.estado === "confirmado").length;

  const productos = new Map((productosDelArchivo ?? []).map((p) => [texto(p.codigo), { nombre: texto(p.nombre), unidad: texto(((p.datos ?? {}) as Record<string, unknown>).unidad_compra) }]));
  const sedeCompleta = new Map((sedes ?? []).map((x) => [texto(x.id), { nombre: texto(x.nombre), bodega_wo: texto(x.bodega_wo), centro_costo_wo: texto(x.centro_costo_wo) }]));
  const archivoDe = (doc: Record<string, unknown>): { nombre: string; href: string } | null => {
    const sobrante = sobrantes.find((x) => x.id === texto(doc.id));
    const sede = sedeCompleta.get(texto(doc.sede_id));
    if (!sobrante || !sede || sobrante.renglones.length === 0) return null;
    const archivo = archivoPorDigitar({ fecha: sobrante.fecha, numero: `${sobrante.prefijo}-AI-${sobrante.numero ?? ""}`, sede, renglones: sobrante.renglones, productos });
    // Con la marca de orden de bytes, para que una hoja de cálculo lea bien las tildes.
    return { nombre: archivo.nombre, href: `data:text/csv;charset=utf-8,${encodeURIComponent(`\uFEFF${archivo.contenido}`)}` };
  };

  // Las cinco fichas: cada documento cae en una, salvo los sobrantes, que van en «Por digitar en World Office».
  const deLaFicha = (clave: string): Record<string, unknown>[] => {
    const estados = VISTAS_DE_SALIDA.find((v) => v.clave === clave)?.estados ?? [];
    return docs.filter((d) => estados.includes(texto(d.estado)) && !idsPorDigitar.has(texto(d.id)));
  };
  const conteos = Object.fromEntries(VISTAS_DE_SALIDA.map((v) => [v.clave, deLaFicha(v.clave).length])) as ConteosDeSalida;
  const vista = vistaDeSalida(textoDe(parametros.vista) || undefined, conteos);
  const ficha = VISTAS_DE_SALIDA.find((v) => v.clave === vista) ?? { nombre: "Por enviar", vacio: "No hay nada por enviar." };
  const filas = deLaFicha(vista);
  // La dirección de la pantalla con la ficha elegida, para las fichas, las filas y «Cerrar».
  const conVista: Busqueda = { ...busqueda, vista };
  const cerrar = direccionDePanel(RUTA, conVista, null);
  // Al volver de una acción, los paneles en la página se montan otra vez, cerrados (como en R59).
  const vuelta = textoDe(parametros.aviso) || textoDe(parametros.error) ? "vuelta" : "";
  // Los paneles que viven en la página también se abren por la dirección (?panel=mas, lo-que-falta, por-digitar): así
  // se llega a ellos sin JavaScript y con un enlace. Pedido, se monta otra vez (otra key) y «Cerrar» quita el ?panel.
  const llave = (id: string): string => `${id}${pedido === id ? "-pedido" : ""}${vuelta}`;
  const enPagina = (id: string) => ({ id, abierto: pedido === id, cerrar: pedido === id ? cerrar : undefined });
  const avisos = tope ? avisosDelCupo(usados, limite, proyeccion) : [];
  const falta = proyeccion ? resumenDeLoQueFalta(proyeccion) : null;

  return (
    <>
      <div className="flex items-center gap-1">
        <h1 className="text-2xl font-bold tracking-tight">Por enviar a World Office</h1>
        <AyudaAlTocar titulo="Por enviar a World Office">
          <p>
            La única puerta de salida. De cada documento se ve el cuerpo exacto que sale, cada intento y lo que respondió World Office. Probado contra un servidor doble construido desde la documentación pública:
            ningún formato está verificado contra la API real.
          </p>
        </AyudaAlTocar>
      </div>

      <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />

      {avisos.map((a) => (
        <div key={a} data-sube="cupo" className="flex items-start gap-2.5 rounded-xl border border-warning-border bg-warning px-4 py-3 text-sm text-foreground">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
          <p>{a}</p>
        </div>
      ))}

      <section aria-label="Cupo de World Office" className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-border bg-card px-4 py-3.5">
        <div className="flex min-w-48 flex-1 flex-col gap-1.5">
          {cupo ? (
            <>
              <div className="flex items-center gap-1">
                <p className="font-semibold">{cupo.frase}</p>
                <AyudaAlTocar titulo="El cupo de World Office">
                  <p>World Office procesa hasta ese número de documentos al mes por la API. Lo devuelto no cuenta.</p>
                  <p>
                    Cada documento que sale por la API gasta uno; el ajuste de inventario sale como uno por sede y conteo. El sobrante, el gasto bancario y la compra que World Office ya causó y nadie cambió no gastan. Lo que ya entró a la cola ya está descontado en «Quedan».
                  </p>
                </AyudaAlTocar>
              </div>
              <span aria-hidden="true" className="block h-1.5 max-w-64 overflow-hidden rounded-full bg-muted">
                <span className={cn("block h-full rounded-full", cupo.quedan === 0 ? "bg-warning-foreground" : "bg-muted-foreground")} style={{ width: `${cupo.porcentaje}%` }} />
              </span>
            </>
          ) : (
            <p className="font-semibold">No se pudo leer el cupo de World Office</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {porEnviar > 0 ? (
            <form action={enviarAWorldOffice}>
              <BotonDeEnvio type="submit" enEspera="Enviando a World Office…" className="h-auto min-h-11 whitespace-normal md:min-h-9">
                Enviar {porEnviar} {porEnviar === 1 ? "documento" : "documentos"} a World Office
              </BotonDeEnvio>
            </form>
          ) : revisables > 0 ? (
            <form action={enviarAWorldOffice}>
              <BotonDeEnvio type="submit" enEspera="Enviando…" className="h-auto min-h-11 whitespace-normal md:min-h-9">
                Enviar: {revisables === 1 ? "1 compra queda revisada" : `${revisables} compras quedan revisadas`} en World Office, sin escribir allá
              </BotonDeEnvio>
            </form>
          ) : null}
          {sinConfirmar > 0 || confirmados > 0 ? (
            <BotonDePanel panel="mas" className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium hover:bg-accent md:min-h-9">
              Más
            </BotonDePanel>
          ) : null}
        </div>
      </section>

      {sinConfirmar > 0 || confirmados > 0 ? (
        <Panel key={llave("mas")} {...enPagina("mas")} variante="corto" titulo="Más acciones">
          <ul className="flex flex-col gap-2">
            {sinConfirmar > 0 ? (
              <li>
                <form action={preguntarPorSinConfirmar}>
                  <Button type="submit" variant="outline" className="h-auto min-h-11 w-full justify-start whitespace-normal md:min-h-9">
                    Preguntar a World Office por los sin confirmar
                  </Button>
                </form>
              </li>
            ) : null}
            {confirmados > 0 ? (
              <li>
                <form action={revisarLoConfirmado}>
                  <Button type="submit" variant="outline" className="h-auto min-h-11 w-full justify-start whitespace-normal md:min-h-9">
                    Revisar en World Office lo que ya recibió
                  </Button>
                </form>
              </li>
            ) : null}
          </ul>
          {confirmados > 0 ? (
            <p className="text-xs text-muted-foreground">
              «Revisar en World Office lo que ya recibió» pregunta a World Office por cada documento que ya recibió y lo compara con lo que se envió. Si alguien lo cambió o lo borró a mano allá, aparece en «Necesita atención» de su módulo.
            </p>
          ) : null}
        </Panel>
      ) : null}

      <PestanasConConteo etiqueta="Estado" envolver pestanas={fichasDeSalida(conteos, RUTA)} actual={vista} />

      <section aria-labelledby="lista-salida" className="flex flex-col gap-2">
        <div className="flex items-center gap-1">
          <h2 id="lista-salida" className="text-base font-semibold">
            {ficha.nombre} ({filas.length})
          </h2>
          <AyudaAlTocar titulo={ficha.nombre}>
            <p>{DESCRIPCION[vista]}</p>
          </AyudaAlTocar>
        </div>
        {filas.length === 0 ? (
          <p className="rounded-xl border border-border bg-card px-4 py-6 text-center font-semibold">{ficha.vacio}</p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {filas.map((doc) => {
              const motivo = doc.estado === "aprobado" ? sinRuta(doc) : null;
              return <FilaDeDocumento key={texto(doc.id)} doc={doc} href={direccionDePanel(RUTA, conVista, `doc-${texto(doc.id)}`)} sede={nombreDeSede.get(texto(doc.sede_id)) ?? ""} nota={motivo ? "No sale por la API" : null} />;
            })}
          </ul>
        )}
      </section>

      {falta || porDigitarALaVista.length > 0 ? (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {proyeccion && falta ? (
            <li data-fila="" className="flex">
              <BotonDePanel panel="lo-que-falta" className={cn(FILA, "w-full")}>
                <span className="flex-1 font-medium">Lo que falta por salir este mes</span>
                <span className={cn("text-sm", falta.alcanza ? "text-muted-foreground" : "font-semibold text-warning-foreground")}>
                  <b className="cifra font-semibold text-foreground">{falta.cifra}</b> {falta.texto}
                </span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </BotonDePanel>
            </li>
          ) : null}
          {porDigitarALaVista.length > 0 ? (
            <li data-fila="" className="flex">
              <BotonDePanel panel="por-digitar" className={cn(FILA, "w-full")}>
                <span className="flex-1 font-medium">Por digitar en World Office</span>
                <b className="cifra font-semibold">{porDigitarALaVista.length}</b>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </BotonDePanel>
            </li>
          ) : null}
        </ul>
      ) : null}

      {proyeccion ? (
        <Panel key={llave("lo-que-falta")} {...enPagina("lo-que-falta")} titulo="Lo que falta por salir este mes" subtitulo={proyeccion.frase}>
          {proyeccion.alcanza ? null : (
            <p>
              <Estado tipo="problema">{proyeccion.frase}</Estado> Lo que no quepa queda aprobado y espera al mes siguiente, o se digita a mano en World Office.
            </p>
          )}
          <div tabIndex={0} role="region" aria-label="Lo que falta por salir, por sede" className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Lo que falta por salir este mes, por sede</caption>
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">Sede</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Aprobado por enviar</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">En revisión</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Gasta del cupo</th>
                  <th scope="col" className="py-2 text-right font-medium">Por digitar (no gasta)</th>
                </tr>
              </thead>
              <tbody>
                {proyeccion.sedes.map((f) => (
                  <tr key={f.sede_id} className="border-b border-border last:border-b-0">
                    <th scope="row" className="py-2 pr-3 text-left font-normal">{f.nombre}</th>
                    <td className="cifra py-2 pr-3 text-right">{f.porEnviar}</td>
                    <td className="cifra py-2 pr-3 text-right">{f.enRevision}</td>
                    <td className="cifra py-2 pr-3 text-right font-medium">{f.gasta}</td>
                    <td className="cifra py-2 text-right">{f.porDigitar}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">Cada documento que sale por la API gasta uno; el ajuste de inventario sale como uno por sede y conteo. El sobrante, el gasto bancario y la compra que World Office ya causó y nadie cambió no gastan. Lo que ya entró a la cola ya está descontado en «Quedan».</p>
        </Panel>
      ) : null}

      {porDigitarALaVista.length > 0 ? (
        <Panel key={llave("por-digitar")} {...enPagina("por-digitar")} titulo={`Por digitar en World Office (${porDigitarALaVista.length})`} subtitulo="No gastan cupo">
          <AyudaAlTocar titulo="Por qué se digita a mano" enSitio>
            <p>
              Sobrantes de inventario aprobados. La API de World Office no tiene entrada de almacén: se descarga el archivo y se digita allá como entrada de almacén. No gastan cupo. La plataforma lo da por hecho cuando World Office muestra la existencia o cuando quien aprueba inventarios oprime «Ya lo digité en World Office», que no escribe nada allá.
            </p>
          </AyudaAlTocar>
          <ul className="flex flex-col gap-3">
            {porDigitarALaVista.map((doc) => {
              const archivo = archivoDe(doc);
              return (
                <li key={texto(doc.id)} className="flex flex-col gap-2 border-b border-border pb-3 last:border-b-0 last:pb-0">
                  <p className="min-w-0 text-sm">
                    <Link href={`/documentos/${texto(doc.id)}`} className="font-medium underline underline-offset-4">
                      {texto(doc.tipo_documento)} {texto(doc.prefijo)}-{texto(doc.numero)}
                    </Link>{" "}
                    · {[`${tipoEnPantalla(texto(doc.tipo_documento))} ${soporteDe(leerExplicacion(doc.explicacion).campos)}`.trim(), nombreDeSede.get(texto(doc.sede_id)) ? `Sede ${nombreDeSede.get(texto(doc.sede_id)) ?? ""}` : ""].filter((x) => x !== "").join(" · ")} · <span className="cifra">{pesos(doc.total_centavos)}</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Suspense fallback={<Estado tipo="transito">Por digitar</Estado>}>
                      <EstadoDelSobrante id={texto(doc.id)} sobrantes={sobrantes} existencias={existencias} />
                    </Suspense>
                    {archivo ? (
                      <a href={archivo.href} download={archivo.nombre} className={ENLACE}>
                        Descargar la entrada de almacén<span className="sr-only"> de {texto(doc.prefijo)}-{texto(doc.numero)}</span>
                      </a>
                    ) : (
                      <span className="text-xs text-muted-foreground">Sin archivo: el documento no trae sus renglones. Ábrelo y digita sus productos en World Office.</span>
                    )}
                  </div>
                  {apruebaInventarios.has(texto(doc.sede_id)) ? (
                    <form action={marcarSobranteDigitado}>
                      <input type="hidden" name="documento" value={texto(doc.id)} />
                      <input type="hidden" name="volver" value="/salida" />
                      <Button type="submit" size="sm" className="h-auto min-h-11 whitespace-normal md:min-h-8">
                        Ya lo digité en World Office<span className="sr-only"> ({texto(doc.prefijo)}-{texto(doc.numero)})</span>
                      </Button>
                    </form>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : null}

      {docPedido ? (
        <PanelDelDocumento
          key={`doc-${texto(docPedido.id)}${vuelta}`}
          doc={docPedido}
          cerrar={cerrar}
          sede={nombreDeSede.get(texto(docPedido.sede_id)) ?? ""}
          intentos={intentosDelPedido}
          pregunta={verificacionDelPedido[verificacionDelPedido.length - 1] ?? null}
          armado={armados.get(texto(docPedido.id)) ?? null}
        />
      ) : null}
    </>
  );
}

// El panel de un documento: cuánto, su estado, los intentos y lo último que se supo, el cuerpo exacto (el que saldrá,
// o el que salió y la respuesta) y, si está sin confirmar, «Preguntar por este y reintentar si hace falta».
function PanelDelDocumento({ doc, cerrar, sede, intentos, pregunta, armado }: { doc: Record<string, unknown>; cerrar: string; sede: string; intentos: Record<string, unknown>[]; pregunta: Record<string, unknown> | null; armado: { cuerpo: unknown; sinRuta: string | null } | null }) {
  const explicacion = leerExplicacion(doc.explicacion);
  const proveedor = terceroDe(explicacion.campos) ?? "";
  const soporte = soporteDe(explicacion.campos);
  const numero = `${texto(doc.tipo_documento)} ${texto(doc.prefijo)}-${texto(doc.numero)}`;
  const ultimo = intentos[intentos.length - 1];
  const incierto = doc.estado === "incierto";
  return (
    <Panel
      id="documento"
      abridor={`doc-${texto(doc.id)}`}
      data-panel-documento={texto(doc.id)}
      abierto
      cerrar={cerrar}
      titulo={numero}
      subtitulo={[`${tipoEnPantalla(texto(doc.tipo_documento))}${soporte ? ` ${soporte}` : ""}`, proveedor, sede ? `Sede ${sede}` : ""].filter((x) => x !== "").join(" · ")}
      pie={
        incierto ? (
          <form action={preguntarPorSinConfirmar} className="w-full">
            <input type="hidden" name="documento" value={texto(doc.id)} />
            <Button type="submit" className="h-auto min-h-11 w-full whitespace-normal md:min-h-9">
              Preguntar por este y reintentar si hace falta
            </Button>
          </form>
        ) : undefined
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="cifra text-xl font-bold">{pesos(doc.total_centavos)}</p>
        <EstadoDeDocumento estado={texto(doc.estado)}>{estadoDeDocumento(texto(doc.estado))}</EstadoDeDocumento>
      </div>
      <p>
        {intentos.length === 0 ? "Todavía sin fila en la cola: entra al enviar, cuando vence su ventana para deshacer." : `${intentos.length} ${intentos.length === 1 ? "intento" : "intentos"}. Último: ${ESTADO_DE_INTENTO[texto(ultimo?.estado)] ?? texto(ultimo?.estado)}`}
        {ultimo?.estado === "rechazado" ? `. ${fraseDe(texto(ultimo.codigo_error)).frase}` : ""}
        {ultimo?.respondido_en ? ` · ${fechaHoraLarga(texto(ultimo.respondido_en))}` : ""}
        {doc.id_wo ? ` · identificador en World Office: ${texto(doc.id_wo)}` : ""}
      </p>
      {!ultimo && doc.estado === "aprobado" && armado?.sinRuta ? <p className="text-muted-foreground">No sale por la API: {armado.sinRuta}</p> : null}
      {pregunta ? (
        <p className="text-muted-foreground">
          Última pregunta a World Office: {QUE_SE_SUPO[texto(pregunta.resultado)] ?? texto(pregunta.resultado)} · {fechaHoraLarga(texto(pregunta.creado_en))}
        </p>
      ) : null}
      {!ultimo && doc.estado === "aprobado" && armado?.cuerpo ? (
        <details open>
          <summary className="inline-flex min-h-11 items-center text-sm text-primary underline-offset-4 hover:underline md:min-h-6">Ver el cuerpo exacto que saldrá</summary>
          <pre tabIndex={0} role="region" aria-label="Cuerpo exacto que sale" className="mt-2 max-h-96 overflow-auto rounded-lg border bg-muted/40 p-3 text-xs">{JSON.stringify(armado.cuerpo, null, 2)}</pre>
        </details>
      ) : null}
      {ultimo ? (
        <details open>
          <summary className="inline-flex min-h-11 items-center text-sm text-primary underline-offset-4 hover:underline md:min-h-6">Ver el cuerpo exacto{ultimo.respuesta ? " y la respuesta" : ""}</summary>
          <pre tabIndex={0} role="region" aria-label="Cuerpo exacto que sale" className="mt-2 max-h-96 overflow-auto rounded-lg border bg-muted/40 p-3 text-xs">{JSON.stringify(ultimo.cuerpo, null, 2)}</pre>
          {ultimo.respuesta ? <pre tabIndex={0} role="region" aria-label="Respuesta de World Office" className="mt-2 max-h-60 overflow-auto rounded-lg border bg-muted/40 p-3 text-xs">{JSON.stringify(ultimo.respuesta, null, 2)}</pre> : null}
        </details>
      ) : null}
      <Link href={`/documentos/${texto(doc.id)}`} className={cn(ENLACE, "self-start")}>
        Abrir el documento
      </Link>
    </Panel>
  );
}

// La página en sí no espera datos: el contenido llega dentro de su propio límite de espera.
export default function Salida({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Por enviar a World Office" />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
