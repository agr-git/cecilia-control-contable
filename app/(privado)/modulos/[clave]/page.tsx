import { SinPermiso } from "@/components/sin-permiso";
import { SelectorDeMeses } from "@/components/selector-de-meses";
import { conMesAdelantado, mesesDeLaPantalla } from "@/lib/meses";
import { Suspense } from "react";
import type { Metadata } from "next";
import { ChevronRight, Plus, TriangleAlert } from "lucide-react";
import { Esqueleto } from "@/components/esqueleto";
import { Estado, EstadoQuieto } from "@/components/estado";
import { navegacionDe, puedeAbrir } from "@/components/marco/navegacion";
import { accesoDe } from "@/nucleo/acceso";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { ElegirModulo } from "@/components/elegir-modulo";
import { FilaQueAbre } from "@/components/fila-de-lista";
import { BotonDePanel, EnlaceAPanel, Panel } from "@/components/panel";
import { PestanasConConteo } from "@/components/pestanas-con-conteo";
import { Veredicto } from "@/components/veredicto";
import { direccionDePanel, panelPedido, type Busqueda } from "@/nucleo/direccion-de-panel";
import { lineaDeArchivosCargados } from "@/nucleo/nomina-limpia";
import { lineaDelArchivo, lineaDelCaso, veredictoDeAtencion, veredictoDeFuentes, veredictoPorRevisar } from "@/nucleo/modulo-limpio";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { sesionDePantalla } from "@/lib/sesion";
import { FUENTES_QUE_NINGUN_MOTOR_LEE, moduloDe } from "@/motores/registro";
import { fechaHoraLarga, fechaLarga, mesLargo } from "@/nucleo/calendario";
import { leerCifrasDelMes } from "@/lib/inicio";
import { cifrasPorSede } from "@/nucleo/panel";
import { ESTADO_DE_FUENTE, humanizar, leerExplicacion, motivoEnPantalla, pesos, soporteDe, terceroDe, tipoEnPantalla } from "@/nucleo/palabras";
import { conParametro, esModulo, NOMBRE_MODULO, type ClaveModulo } from "@/nucleo/permisos";
import { Deshacer, FocoAlCargar } from "@/components/deshacer";
import { msHasta } from "@/nucleo/deshacer";
import { PestanaDeSoportes } from "./soportes";
import { ReportesDelModulo } from "./reportes";
import { reportesConDiferencia, resumenDePlaneacion, veredictoDePlaneacion } from "@/nucleo/resultado-de-reporte";
import { AnticiposDeEgresos } from "./anticipos";
import { CreditosDeConciliacion } from "./creditos";
import { ImpuestosDeLaEmpresa } from "./impuestos-empresa";
import { AuxiliarDeImpuestos } from "./auxiliar-impuestos";
import { NominaDelContador } from "./nomina-contador";
import { PlanillaDelCorreo } from "./seguridad-social";
import { asuntoEnPantalla } from "@/nucleo/buzon/asunto";
import { DevolverNomina } from "@/components/traspasos";
import { salidasDelDocumento } from "@/nucleo/traspasos";
import { hoy } from "@/nucleo/tiempo";
import { CLASES_DE_INVENTARIO, claseDeExcepcion, tieneClase, claseElegida, filasDeLaClase, sinNadaDeLaClase } from "@/nucleo/clases-inventario";
import { comoSeLee } from "@/nucleo/buzon/lectura";
import { cargarSoporte, cerrarMes, descartarLoQueNecesitaAtencion, leerElBuzonDeRecepcion, porQueYaNoSeRetira, procesar, reabrirMes, reclasificarCorreo, reprocesarExcepcion, resolverConRegla, retirarCargaReciente } from "../../_ciclo/acciones";

// R4: la clase de un correo del buzón, en palabras.
const CLASE_DE_CORREO: Record<string, string> = { factura_electronica: "Factura electrónica", soporte: "Soporte sin factura electrónica", otro: "Otro, archivado", planilla_pila: "Planilla de seguridad social" };

// La única pantalla de módulo: sirve para todos. Tres pestañas: fuentes, por revisar y necesita atención.
// Lo que cada quien ve y puede hacer lo decide la base con sus permisos; aquí solo se pinta.
// R56 · La plantilla limpia (docs/limpieza.md; maqueta 87-modulos-todos.js, lado «después»): cada pestaña abre con su
// veredicto (nucleo/modulo-limpio.ts) y un solo botón principal (leer de World Office, calcular, procesar o cargar);
// una fila por archivo, por documento, por reporte y por caso, y lo demás en su panel. Los paneles de la página llegan
// cerrados en el HTML y se abren también con ?panel=<clave> (los recorridos leen sin JavaScript); el del soporte, que
// trae fotos, solo se pinta si se pide. El cierre del mes, al final, en una fila. Las partes propias de Nómina,
// Impuestos, Conciliación, Inventarios y Planeación siguen como estaban, dentro de esta plantilla, hasta R57 y R58
// (R57 y R58 los limpiaron).

export async function generateMetadata({ params }: { params: Promise<{ clave: string }> }): Promise<Metadata> {
  const { clave } = await params;
  return { title: esModulo(clave) ? NOMBRE_MODULO[clave] : "Módulo" };
}

const PESTANAS = [
  { clave: "fuentes", nombre: "Fuentes" },
  { clave: "revisar", nombre: "Por revisar" },
  { clave: "atencion", nombre: "Necesita atención" },
  // R5: solo en Compras, para quien revisa: los soportes que no son factura electrónica.
  { clave: "soportes", nombre: "Soportes" },
  // R8: solo en Impuestos, para el contador y la dueña: los impuestos nacionales a nivel empresa.
  { clave: "empresa", nombre: "Impuestos de la empresa" },
] as const;
type Pestana = (typeof PESTANAS)[number]["clave"];

const TOPE = 300;

// R30: el número del CE que World Office ya tenía para este pago, si lo tenía.
const yaEnWo = (explicacion: unknown): string => {
  const datos = (explicacion as { datos?: Record<string, unknown> } | null)?.datos;
  return typeof datos?.["ya_en_world_office"] === "string" ? datos["ya_en_world_office"] : "";
};

interface Permiso {
  modulo: string;
  sede_id: string | null;
  accion: string;
}

// Las filas de un reporte guardado, leídas sin confiar en su forma: cada fila, un objeto de textos.
function filasDe(filas: unknown): Record<string, string>[] {
  if (!Array.isArray(filas)) return [];
  return filas
    .filter((f): f is Record<string, unknown> => typeof f === "object" && f !== null && !Array.isArray(f))
    .map((f) => Object.fromEntries(Object.entries(f).map(([clave, valor]) => [clave, typeof valor === "string" ? valor : ""])));
}

async function Contenido({ params, searchParams }: { params: Promise<{ clave: string }>; searchParams: Parametros }) {
  const [{ clave }, parametros] = await Promise.all([params, searchParams]);
  if (!esModulo(clave)) notFound();
  const modulo: ClaveModulo = clave;
  const pantalla = await sesionDePantalla(`/modulos/${modulo}`);
  if (!pantalla.permitida) return <SinPermiso titulo={NOMBRE_MODULO[modulo]} duena={pantalla.duena} />;
  const { cliente, perfil } = pantalla;
  const registrado = moduloDe(modulo);
  const pedida = textoDe(parametros.pestana);
  const pestana: Pestana = PESTANAS.some((p) => p.clave === pedida) ? (pedida as Pestana) : "fuentes";
  // R28: «?sede=» muestra solo lo de esa sede (las cifras del inicio de la dueña abren así su módulo).
  const pedidaSede = textoDe(parametros.sede);
  // El filtro va en la consulta (antes del tope de filas); con una sede que no es de la lista no se filtra nada.
  const filtroSede: Record<string, string> = /^[0-9a-f-]{36}$/i.test(pedidaSede) ? { sede_id: pedidaSede } : {};
  const conSede = (destino: string, sede: string | null): string => (sede ? conParametro(destino, "sede", sede) : destino);
  // R12 (DR-16): lo que es de un mes (lo cargado, lo que espera revisión y los reportes) cambia con el selector; lo
  // que necesita atención es de hoy y no cambia [S]. Sin ?mes=, el mes de trabajo.
  // R26: los permisos de la persona en este módulo que su rol admite y que tienen pantalla (nucleo/acceso.ts).
  const acceso = accesoDe(perfil.rol, pantalla.permisos);
  const mios: Permiso[] = pantalla.permisos.filter((p) => p.modulo === modulo && acceso.puede(p.accion, modulo, p.sede_id));
  const puede = (accion: string, sede: string | null): boolean => mios.some((p) => p.accion === accion && (p.sede_id === null || p.sede_id === sede));
  const apruebaEnTodas = mios.some((p) => p.accion === "aprobar" && p.sede_id === null);
  // R5: los soportes por completar o por decidir (solo Compras, solo quien revisa).
  const conSoportes = modulo === "compras" && mios.some((p) => p.accion === "aprobar");
  // R4 y R41.5: el buzón de recepción y cómo se lee, para quien revisa compras de todas las sedes.
  const conBuzon = pestana === "fuentes" && modulo === "compras" && apruebaEnTodas;
  const sinFilas = Promise.resolve({ data: [] as Record<string, unknown>[] });

  // R46: los meses del selector, lo del mes (conMesAdelantado, lib/meses.ts), el buzón y los soportes abiertos salen en
  // la misma vuelta; antes iban uno detrás de otro (docs/velocidad.md, la pantalla de módulo).
  const fecha = hoy();
  const [[delSelector, [{ data: sedes }, { data: deTodas }, { data: documentosDeTodas }, { data: excepcionesDeTodas }, { data: periodos }, { data: reportesDeTodas }]], [{ data: delBuzon }, { data: dePlanilla }, { data: anotadas }], { count: soportesAbiertos }] = await Promise.all([
    conMesAdelantado(mesesDeLaPantalla(cliente, parametros.mes, fecha), parametros.mes, fecha, (m) => Promise.all([
      cliente.from("sedes").select("id, nombre, cerrada_desde").order("nombre"),
      cliente.from("fuentes").select("id, sede_id, tipo, nombre, estado, cargada_en, ocurrencia").match(filtroSede).eq("modulo", modulo).eq("periodo", m).order("cargada_en", { ascending: false }).order("nombre").limit(TOPE),
      cliente.from("documentos").select("id, sede_id, fecha, tipo_documento, tercero, total_centavos, explicacion, version, validado_por, validado_en").match(filtroSede).eq("modulo", modulo).eq("periodo", m).eq("estado", "en_revision").order("fecha").limit(TOPE),
      cliente.from("excepciones").select("id, sede_id, motivo, detalle, siguiente_accion, creada_en, fuente_id, documento_id").match(filtroSede).eq("modulo", modulo).eq("estado", "abierta").order("creada_en").limit(TOPE),
      cliente.from("periodos").select("sede_id, mes, estado").eq("modulo", modulo).order("mes", { ascending: false }).limit(TOPE),
      // Lo que el motor calcula y no es un asiento: la sugerencia de compra, la comparación del inventario.
      cliente.from("reportes").select("id, sede_id, periodo, titulo, nota, filas, generado_en").match(filtroSede).eq("modulo", modulo).eq("periodo", m).order("periodo", { ascending: false }).order("generado_en").limit(TOPE),
    ])),
    conBuzon
      ? Promise.all([
          // R41.5: más los últimos correos del operador de seguridad social, aunque sean más viejos que esos 15 (son
          // pocos al mes y dicen que llegó el pago de la planilla).
          cliente.from("buzon_mensajes").select("id, asunto, remitente, recibido_en, clase").order("recibido_en", { ascending: false }).limit(15),
          cliente.from("buzon_mensajes").select("id, asunto, remitente, recibido_en, clase").eq("clase", "planilla_pila").order("recibido_en", { ascending: false }).limit(4),
          // R41.5: cómo se lee el buzón, según lo anotado (las lecturas de los dos últimos días y la última, con quién).
          cliente.from("buzon_registro").select("origen, ok, leido_en, error, leido_por").order("leido_en", { ascending: false }).limit(20),
        ])
      : Promise.all([sinFilas, sinFilas, sinFilas]),
    conSoportes
      ? cliente.from("soportes").select("id", { count: "exact", head: true }).in("estado", ["por_completar", "por_decidir", "es_factura", "a_mano"])
      : Promise.resolve({ count: 0 }),
  ]);
  const mes = delSelector.elegido;
  const conMes = (destino: string): string => (mes === delSelector.trabajo ? destino : conParametro(destino, "mes", mes));

  const sedeElegida = (sedes ?? []).some((s) => String(s.id) === pedidaSede) ? pedidaSede : null;
  const deLaSede = <T extends { sede_id?: unknown }>(filas: T[] | null): T[] | null => (sedeElegida ? (filas ?? []).filter((f) => String(f.sede_id ?? "") === sedeElegida) : filas);
  // R34: en Inventarios, «?clase=» deja solo lo de una clase de producto: materia prima, aseo o empaques.
  const clase = modulo === "inventarios" ? claseElegida(textoDe(parametros.clase)) : null;
  const conClase = (destino: string, deLaClase: string | null = clase): string => (deLaClase ? conParametro(destino, "clase", deLaClase) : destino);
  const fuentes = deLaSede(deTodas);
  const documentos = clase ? (deLaSede(documentosDeTodas) ?? []).filter((d) => tieneClase(d.explicacion, clase)) : deLaSede(documentosDeTodas);
  const excepciones = clase ? (deLaSede(excepcionesDeTodas) ?? []).filter((x) => claseDeExcepcion(x.detalle) === clase) : deLaSede(excepcionesDeTodas);
  const reportes = deLaSede(reportesDeTodas);
  const ruta = conClase(conSede(`/modulos/${modulo}?pestana=${pestana}`, sedeElegida));
  // R28: la cifra del mes de la sede que trajo aquí desde el inicio de la dueña (ventas en Conciliación bancaria).
  const rubro = ({ conciliacion: "ventas", compras: "compras", nomina: "nomina", impuestos: "ica" } as const)[modulo as "conciliacion" | "compras" | "nomina" | "impuestos"];
  const laSede = (sedes ?? []).find((s) => String(s.id) === sedeElegida);
  const cifraPedida = laSede && rubro
    ? leerCifrasDelMes(cliente, mes).then(
        (filas) => cifrasPorSede({ sedes: [{ id: String(laSede.id), nombre: String(laSede.nombre), cerrada_desde: laSede.cerrada_desde ? String(laSede.cerrada_desde) : null }], filas }).sedes[0]?.[rubro] ?? null,
        () => null,
      )
    : Promise.resolve(null);
  const NOMBRE_DEL_RUBRO = { ventas: "Ventas", compras: "Compras", nomina: "Nómina", ica: "ICA" } as const;

  const sedesDonde = (accion: string) => (sedes ?? []).filter((s) => puede(accion, String(s.id)));
  const nombreDeSede = new Map((sedes ?? []).map((s) => [String(s.id), String(s.nombre)]));
  const dondeCarga = sedesDonde("cargar");
  // R31: lo que es de toda la empresa (el extracto de la tarjeta) solo lo ofrece a quien carga en todas las sedes.
  const cargaEnLaEmpresa = mios.some((p) => p.accion === "cargar" && p.sede_id === null);
  const tiposQueCarga = (registrado?.fuentes ?? []).filter((f) => !f.deLaEmpresa || cargaEnLaEmpresa);
  const dondeCierra = sedesDonde("cerrar");
  const procesa = mios.some((p) => p.accion === "cargar" || p.accion === "aprobar");
  // R25: lo que ningún motor lee todavía no es «sin procesar» (motores/registro.ts).
  const sinProcesar = (fuentes ?? []).filter((f) => f.estado === "pendiente" && !FUENTES_QUE_NINGUN_MOTOR_LEE.includes(String(f.tipo))).length;
  const nombreDeFuente = new Map((fuentes ?? []).map((f) => [String(f.id), String(f.nombre)]));

  // Las cuentas del catálogo, para resolver «proveedor nuevo» y «sin regla». Solo se leen si hacen falta.
  const conRegla = (excepciones ?? []).some((x) => x.motivo === "proveedor_nuevo" || x.motivo === "sin_regla");
  const correos = [...new Map([...(delBuzon ?? []), ...(dePlanilla ?? [])].map((c) => [String(c.id), c])).values()]
    .sort((a, b) => Date.parse(String(b.recibido_en ?? "")) - Date.parse(String(a.recibido_en ?? "")))
    .map((c) => ({ id: String(c.id), asunto: String(c.asunto ?? ""), remitente: String(c.remitente ?? ""), recibido_en: String(c.recibido_en ?? ""), clase: String(c.clase ?? "") }));
  const quienLeyo = String((anotadas ?? [])[0]?.leido_por ?? "");
  // R46: la cifra de la sede, quién leyó el buzón y las cuentas del catálogo, en la misma vuelta.
  const [cifraDeLaSede, { data: lector }, { data: cuentas }] = await Promise.all([
    cifraPedida,
    quienLeyo ? cliente.from("perfiles").select("nombre").eq("id", quienLeyo).maybeSingle() : Promise.resolve({ data: null as Record<string, unknown> | null }),
    pestana === "atencion" && conRegla && apruebaEnTodas
      ? cliente.from("catalogo_wo").select("codigo, nombre").eq("tipo", "cuenta").order("codigo").limit(500)
      : Promise.resolve({ data: [] as { codigo: string; nombre: string }[] }),
  ]);
  const lectura = comoSeLee((anotadas ?? []).map((l) => ({
    origen: l.origen === "sola" ? "sola" as const : "a_mano" as const, ok: l.ok === true, leido_en: String(l.leido_en ?? ""), error: String(l.error ?? ""),
    nombre: String(l.leido_por ?? "") === quienLeyo && lector ? String(lector.nombre ?? "") : null,
  })), new Date().toISOString());

  // El mes en curso de cada sede es el más reciente que tiene abierto.
  const mesAbierto = (sede: string): string | null => (periodos ?? []).find((p) => p.sede_id === sede && p.estado === "abierto")?.mes ?? null;
  // Un módulo sin archivos propios calcula con los de otro (planeación, con los de inventarios).
  const prestadas = registrado?.fuentesDe;
  const losReportes = (reportes ?? [])
    .map((r) => ({ id: String(r.id), sede: r.sede_id === null ? "" : nombreDeSede.get(String(r.sede_id)) ?? "", periodo: String(r.periodo), titulo: String(r.titulo), nota: String(r.nota ?? ""), generado_en: String(r.generado_en), filas: filasDeLaClase(filasDe(r.filas), clase) }))
    .sort((a, b) => b.periodo.localeCompare(a.periodo) || a.sede.localeCompare(b.sede, "es"));
  // La carga recién hecha se puede deshacer durante su ventana (decisión 0004), como en Mi sede.
  const carga = textoDe(parametros.carga);
  const restanteMs = msHasta(textoDe(parametros.hasta));
  const cargada = /^[0-9a-f-]{36}$/i.test(carga) && restanteMs > 0 ? ((fuentes ?? []).find((x) => x.id === carga && x.estado === "pendiente") ?? null) : null;
  // R39: lo que viene de «Cargar la planilla» (su aviso, su error o su «Deshacer») se muestra arriba de la Nómina del contador.
  const avisoArriba = modulo === "nomina" && (cargada?.tipo === "planilla_pila" || textoDe(parametros.de) === "planilla");
  const procesaAqui = Boolean(registrado) && procesa && sinProcesar > 0;
  // R8: los impuestos de la empresa los ven el contador y la dueña.
  const conEmpresa = modulo === "impuestos" && (perfil.rol === "contador" || perfil.rol === "dueno");
  const conteo: Partial<Record<Pestana, number>> = { fuentes: sinProcesar, revisar: (documentos ?? []).length, atencion: (excepciones ?? []).length, soportes: soportesAbiertos ?? 0 };
  const pestanas = PESTANAS.filter((p) => (p.clave !== "soportes" || conSoportes) && (p.clave !== "empresa" || conEmpresa));

  // Los módulos que el rol puede abrir, para pasar de uno a otro sin volver al menú (una sola ruta de módulo).
  const otrosModulos = navegacionDe(perfil.rol, { permisos: pantalla.permisos }).todas.filter((e) => e.ruta.startsWith("/modulos/"));
  // R56 · Los paneles: los de la página (carga, buzón, reportes, casos, anticipos, cierre) llegan cerrados en el HTML y
  // abiertos con ?panel=<clave> (con otra `key` al pedirlo: se monta de nuevo y se abre, también después de cerrarlo); el del soporte solo se pinta si se pide (nucleo/direccion-de-panel.ts).
  const pedido = panelPedido(parametros as Busqueda);
  const busqueda: Busqueda = { pestana, ...(sedeElegida ? { sede: sedeElegida } : {}), ...(clase ? { clase } : {}), ...(mes === delSelector.trabajo ? {} : { mes }) };
  const aPanel = (clave: string): string => direccionDePanel(`/modulos/${modulo}`, busqueda, clave);
  const sinPanel = direccionDePanel(`/modulos/${modulo}`, busqueda, null);
  const losReportesEnPantalla = <ReportesDelModulo modulo={modulo} reportes={losReportes} clase={clase} pedido={pedido} cerrar={sinPanel} />;
  const conTira = otrosModulos.length > 1;
  const descripcion = registrado
    ? registrado.descripcion ??
      (prestadas
        ? `Se calcula con los archivos que cada sede carga en ${NOMBRE_MODULO[prestadas]}. Lo que resulta no es un asiento: no pasa por la bandeja ni sale hacia World Office.`
        : "Los archivos que carga cada sede, lo que quedó por revisar y lo que necesita atención.")
    : "Este módulo todavía no procesa sus archivos: su motor llega en un bloque posterior. Lo cargado se ve aquí.";
  const lineasDelAviso = registrado?.aviso ? registrado.aviso.split(". ") : [];
  const abreElCierre = puedeAbrir(perfil.rol, "/cierre", pantalla.permisos);
  const losAnticipos = modulo === "egresos" && pestana === "revisar";
  const resuelveAlguno = (excepciones ?? []).some((x) => puede("aprobar", x.sede_id === null ? null : String(x.sede_id)));

  // «Archivos cargados»: a la vista, los cinco primeros (los que tienen error o esperan, primero); todos, en su panel.
  const ORDEN_DEL_ARCHIVO: Record<string, number> = { con_error: 0, pendiente: 1 };
  const archivosALaVista = [...(fuentes ?? [])].sort((a, b) => (ORDEN_DEL_ARCHIVO[String(a.estado)] ?? 2) - (ORDEN_DEL_ARCHIVO[String(b.estado)] ?? 2)).slice(0, ARCHIVOS_A_LA_VISTA);
  const filaDeArchivo = (fuente: NonNullable<typeof fuentes>[number], marca: "data-archivo" | "data-archivo-todos") => (
                    <li key={fuente.id} {...{ [marca]: String(fuente.id) }} data-fila="" className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 md:flex-nowrap">
                      <span className="flex min-w-0 flex-1 basis-full flex-col md:basis-auto">
                        <span className="text-sm font-medium break-all">
                          {fuente.nombre}
                          {Number(fuente.ocurrencia) > 1 ? ` (cargado ${String(fuente.ocurrencia)} veces)` : ""}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {lineaDelArchivo({ sede: fuente.sede_id ? (nombreDeSede.get(String(fuente.sede_id)) ?? "") : null, tipo: humanizar(String(fuente.tipo)), cargadaEn: String(fuente.cargada_en), variosTipos: (registrado?.fuentes.length ?? 0) > 1 })}
                        </span>
                      </span>
                      {fuente.estado === "con_error" ? (
                        <Estado tipo="atencion" className="shrink-0">{ESTADO_DE_FUENTE[String(fuente.estado)] ?? String(fuente.estado)}</Estado>
                      ) : (
                        <EstadoQuieto tipo={fuente.estado === "procesada" ? "bien" : "transito"} className="shrink-0">
                          {ESTADO_DE_FUENTE[String(fuente.estado)] ?? String(fuente.estado)}
                        </EstadoQuieto>
                      )}
                    </li>
  );

  return (
    <>
      {/* R56 · La cabecera: el nombre con su «?» (la descripción sale de la vista: el veredicto de cada pestaña dice lo
          que hay), la tira de módulos (fichas en escritorio; lista desplegable en el teléfono) y el mes. */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <h1 className={cn("text-2xl font-bold tracking-tight", conTira && "sr-only md:not-sr-only")}>{NOMBRE_MODULO[modulo]}</h1>
            {conTira ? <ElegirModulo modulos={otrosModulos.map((e) => ({ ruta: conMes(e.ruta), nombre: e.nombre }))} actual={conMes(`/modulos/${modulo}`)} /> : null}
            <AyudaAlTocar titulo={NOMBRE_MODULO[modulo]}>
              <p>{descripcion}</p>
            </AyudaAlTocar>
          </div>
          <SelectorDeMeses {...delSelector} base={ruta} />
        </div>
        {conTira ? (
          <nav aria-label="Módulos" className="hidden md:block">
            <ul className="flex flex-wrap gap-2">
              {otrosModulos.map((e) => {
                const actual = e.ruta === `/modulos/${modulo}`;
                return (
                  <li key={e.ruta}>
                    <Link
                      href={conMes(e.ruta)}
                      aria-current={actual ? "page" : undefined}
                      className={cn(
                        "inline-flex min-h-9 items-center rounded-full border px-3 text-[0.8125rem] whitespace-nowrap",
                        actual ? "border-input bg-muted font-semibold text-foreground shadow-[inset_0_-3px_0_var(--primary)]" : "border-border bg-card text-muted-foreground hover:border-primary hover:text-foreground",
                      )}
                    >
                      {e.nombre}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : null}
        {sedeElegida ? (
          <p className="flex flex-wrap items-center gap-x-2 text-sm">
            <span>
              Solo <strong className="font-semibold">{laSede?.nombre}</strong>.
            </span>
            {rubro && cifraDeLaSede !== null ? (
              <span>
                {NOMBRE_DEL_RUBRO[rubro]} de {mesLargo(mes)}: <strong className="cifra font-semibold">{pesos(cifraDeLaSede)}</strong>.
              </span>
            ) : null}
            <Link href={conMes(`/modulos/${modulo}?pestana=${pestana}`)} className="inline-flex min-h-11 items-center text-primary underline underline-offset-4 md:min-h-6">
              Ver todas las sedes
            </Link>
          </p>
        ) : null}
      </div>

      {/* Regla 12: el aviso de honestidad (Nómina e Impuestos) queda a la vista, en una franja, con su «?». No se pliega. */}
      {lineasDelAviso.length > 0 ? (
        <div data-franja="sin-validar" className="flex items-center gap-2.5 rounded-xl border border-warning-border bg-warning px-4 py-3 text-warning-foreground">
          <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
          <b className="flex-1 text-sm font-semibold">{lineasDelAviso[0]}</b>
          {lineasDelAviso.length > 1 ? (
            <AyudaAlTocar titulo={lineasDelAviso[0] ?? ""}>
              <p>{lineasDelAviso.slice(1).join(". ")}</p>
            </AyudaAlTocar>
          ) : null}
        </div>
      ) : null}

      {!avisoArriba ? null : cargada ? (
        <>
          <Deshacer
            texto={textoDe(parametros.aviso)}
            accion={retirarCargaReciente}
            campos={{ fuente: carga, volver: `/modulos/${modulo}?pestana=fuentes` }}
            etiqueta={`Deshacer la carga de ${String(cargada.nombre)}`}
            restanteMs={restanteMs}
            vencido={cargada.tipo === "planilla_pila" ? "Ya no se puede deshacer: pasaron los 5 segundos. Si no era ese archivo, carga la planilla correcta: el cruce toma la última." : "Ya no se puede deshacer: pasaron los 5 segundos. Si no era ese archivo, avísale al contador."}
            focoAlVencer="contenido"
            consultar={porQueYaNoSeRetira.bind(null, carga)}
          />
          <Avisos aviso="" error={textoDe(parametros.error)} />
        </>
      ) : (
        <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />
      )}

      {/* R41.5: la dueña no tiene la sección «Seguridad social» (D156, C); una línea dice que llegó el pago de la planilla. */}
      {modulo === "nomina" && perfil.rol === "dueno" ? <PlanillaDelCorreo cliente={cliente} mes={mes} /> : null}

      {avisoArriba ? null : cargada ? (
        <>
          <Deshacer
            texto={textoDe(parametros.aviso)}
            accion={retirarCargaReciente}
            campos={{ fuente: carga, volver: `/modulos/${modulo}?pestana=fuentes` }}
            etiqueta={`Deshacer la carga de ${String(cargada.nombre)}`}
            restanteMs={restanteMs}
            vencido={cargada.tipo === "planilla_pila" ? "Ya no se puede deshacer: pasaron los 5 segundos. Si no era ese archivo, carga la planilla correcta: el cruce toma la última." : "Ya no se puede deshacer: pasaron los 5 segundos. Si no era ese archivo, avísale al contador."}
            focoAlVencer="contenido"
            consultar={porQueYaNoSeRetira.bind(null, carga)}
          />
          <Avisos aviso="" error={textoDe(parametros.error)} />
        </>
      ) : (
        <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />
      )}

      {textoDe(parametros.foco) === "contenido" ? <FocoAlCargar id="contenido" /> : null}

      {/* R56 · Las pestañas con su número, como fichas (R48), con las mismas direcciones (?pestana=). */}
      <PestanasConConteo
        envolver
        etiqueta="Pestañas del módulo"
        actual={pestana}
        pestanas={pestanas.map((p) => ({ clave: p.clave, nombre: p.nombre, n: conteo[p.clave] ?? null, href: conMes(conClase(conSede(`/modulos/${modulo}?pestana=${p.clave}`, sedeElegida))) }))}
      />

      {/* R34: Inventarios por clase de producto. Lo que se ve (ajustes, lo que necesita atención y el reporte) es de esa clase. */}
      {modulo === "inventarios" && (pestana === "revisar" || pestana === "atencion") ? (
        <nav aria-label="Clase de producto" className="-mx-1 flex flex-wrap gap-1 px-1">
          {[{ clave: null, nombre: "Todas las clases" }, ...CLASES_DE_INVENTARIO].map((c) => (
            <Link
              key={c.clave ?? "todas"}
              href={conMes(conClase(conSede(`/modulos/${modulo}?pestana=${pestana}`, sedeElegida), c.clave))}
              aria-current={c.clave === clase ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center rounded-lg border px-3 text-sm whitespace-nowrap md:min-h-10",
                c.clave === clase ? "border-primary bg-secondary font-semibold text-foreground" : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {c.nombre}
            </Link>
          ))}
        </nav>
      ) : null}

      {pestana === "soportes" && conSoportes ? <PestanaDeSoportes cliente={cliente} sedes={(sedes ?? []).map((s) => ({ id: String(s.id), nombre: String(s.nombre) }))} hoy={hoy()} apruebaEnTodas={apruebaEnTodas} pedido={pedido} aPanel={aPanel} cerrar={sinPanel} /> : null}
      {pestana === "empresa" && conEmpresa ? <ImpuestosDeLaEmpresa cliente={cliente} mes={(periodos ?? []).map((p) => String(p.mes)).sort().at(-1) ?? hoy().slice(0, 7)} /> : null}
      {pestana === "empresa" && !conEmpresa ? <p className="text-sm text-muted-foreground">Los impuestos de la empresa están en Impuestos, para el contador y la dueña.</p> : null}
      {pestana === "soportes" && !conSoportes ? <p className="text-sm text-muted-foreground">Los soportes sin factura electrónica los revisa el contador. Súbelos desde Mi sede.</p> : null}

      {/* ---------- Fuentes ---------- */}
      {pestana === "fuentes" ? (
        <section aria-label="Fuentes" className="flex flex-col gap-4">
          <div data-veredicto="">
            <Veredicto veredicto={veredictoDeFuentes({ cargados: (fuentes ?? []).length, sinProcesar, leeDeWorldOffice: !prestadas && Boolean(registrado?.leeDeWorldOffice), lee: apruebaEnTodas, seCalcula: Boolean(prestadas) })}>
              {!prestadas && registrado?.leeDeWorldOffice ? (
                <AyudaAlTocar titulo="Compras causadas por World Office">
                  <p>World Office ya causó estas compras desde la DIAN. Al leerlas, cada una queda por revisar con su sede y su centro de costo, o dice por qué necesita atención. Leer no gasta cupo; solo una corrección aprobada se escribe en World Office.</p>
                </AyudaAlTocar>
              ) : prestadas ? (
                <AyudaAlTocar titulo="Cómo se calcula">
                  <p>
                    {(registrado?.lee ?? []).length > 0
                      ? `${registrado?.fuentes.length ? "Además del auxiliar por cuenta de World Office, que se carga abajo, usa" : "Este módulo no recibe archivos propios: usa"} las ventas por plato cargadas en ${NOMBRE_MODULO[prestadas]}, estén procesadas o no, y no les cambia el estado. Además cruza contra los documentos de ${(registrado?.lee ?? []).map((m) => NOMBRE_MODULO[m]).join(" y ")}, que deben estar procesados antes. Calcular otra vez reemplaza el reporte y no propone dos veces el mismo documento.`
                      : `Este módulo no recibe archivos propios: usa las ventas por plato, las recetas, las existencias, las entradas y los conteos cargados en ${NOMBRE_MODULO[prestadas]}, estén procesados o no, y no les cambia el estado. Cada cálculo reemplaza al anterior.`}
                  </p>
                </AyudaAlTocar>
              ) : (fuentes ?? []).length > 0 || dondeCarga.length > 0 ? (
                <AyudaAlTocar titulo="Procesar">
                  <p>Al procesarlos, cada uno queda por revisar o dice por qué necesita atención.</p>
                  <p>Elige el archivo desde el teléfono o el computador. Al cargarlo queda «recibido, sin procesar» y lo ves en la lista de abajo.</p>
                </AyudaAlTocar>
              ) : null}
            </Veredicto>
          </div>

          {/* Un solo botón principal: leer de World Office (Compras), calcular (Planeación), procesar si hay pendientes o,
              si no, cargar. */}
          <div className="flex flex-wrap items-center gap-2">
            {prestadas ? (
              procesa ? (
                <>
                  <form action={procesar}>
                    <input type="hidden" name="modulo" value={modulo} />
                    <input type="hidden" name="volver" value={`/modulos/${modulo}?pestana=revisar`} />
                    <Button type="submit" className="h-auto min-h-11 whitespace-normal md:min-h-9">Calcular con los archivos de {NOMBRE_MODULO[prestadas]}</Button>
                  </form>
                  <Link href={`/modulos/${prestadas}?pestana=fuentes`} className={buttonVariants({ variant: "outline" })}>
                    Ver los archivos de {NOMBRE_MODULO[prestadas]}
                  </Link>
                </>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">Lo calcula quien tenga permiso de cargar o de aprobar en este módulo.</p>
                  <Link href={`/modulos/${prestadas}?pestana=fuentes`} className={buttonVariants({ variant: "outline" })}>
                    Ver los archivos de {NOMBRE_MODULO[prestadas]}
                  </Link>
                </>
              )
            ) : registrado?.leeDeWorldOffice ? (
              apruebaEnTodas ? (
                <form action={procesar}>
                  <input type="hidden" name="modulo" value={modulo} />
                  <input type="hidden" name="volver" value={`/modulos/${modulo}?pestana=fuentes`} />
                  <Button type="submit" className="h-auto min-h-11 whitespace-normal md:min-h-9">Leer de World Office y procesar</Button>
                </form>
              ) : (
                <p className="text-sm text-muted-foreground">Las lee quien revisa las compras de todas las sedes.</p>
              )
            ) : (
              <>
                {procesaAqui ? (
                  <form action={procesar}>
                    <input type="hidden" name="modulo" value={modulo} />
                    <input type="hidden" name="volver" value={`/modulos/${modulo}?pestana=fuentes`} />
                    <Button type="submit">Procesar {sinProcesar} {sinProcesar === 1 ? "archivo pendiente" : "archivos pendientes"}</Button>
                  </form>
                ) : null}
                {registrado && dondeCarga.length > 0 ? (
                  <BotonDePanel panel="cargar" className={buttonVariants({ variant: procesaAqui || (modulo === "nomina" && perfil.rol === "contador") ? "outline" : "default" })}>
                    <Plus aria-hidden="true" />
                    Cargar un archivo
                  </BotonDePanel>
                ) : null}
              </>
            )}
          </div>

          {/* R19 y R58: la nómina del contador (por sede, novedades, prestaciones y seguridad social), después del veredicto
              y del botón de la pestaña. R39: el aviso y «Deshacer» de una planilla van arriba, para que se vean sin bajar. */}
          {modulo === "nomina" && perfil.rol === "contador" ? (
            <NominaDelContador cliente={cliente} mes={mes} sedes={(sedes ?? []).map((s) => ({ id: String(s.id), nombre: String(s.nombre) }))} pedido={pedido} cerrar={sinPanel} />
          ) : null}

          {/* R41: el auxiliar por cuenta de World Office, de toda la empresa, lo carga quien revisa Impuestos de todas las sedes.
              R58: una fila con el último cargado; la explicación y «Cargar otro», en su panel. */}
          {modulo === "impuestos" && perfil.rol !== "colaborador" && mios.some((p) => p.sede_id === null && (p.accion === "aprobar" || p.accion === "cargar")) ? (
            <AuxiliarDeImpuestos cliente={cliente} mes={mes} abierto={pedido === "auxiliar"} cerrar={sinPanel} />
          ) : null}

          {/* Compras: el buzón de recepción, una fila con la última lectura; la lista y los botones, en su panel. */}
          {conBuzon ? (
            <>
              <ul className="flex flex-col rounded-xl border border-border bg-card">
                <FilaQueAbre panel="buzon" nombre="Buzón de recepción" detalle={lectura.ultima ? `${lectura.ultima}.` : "Todavía no se ha leído."} valor={<><b className="font-semibold text-foreground">{correos.length}</b> {correos.length === 1 ? "correo" : "correos"}</>} />
              </ul>
              <Panel
                key={pedido === "buzon" ? "buzon-abierto" : "buzon"}
                id="buzon"
                abierto={pedido === "buzon"}
                cerrar={sinPanel}
                titulo="Buzón de recepción"
                subtitulo={lectura.ultima ? `${lectura.ultima}.` : undefined}
                pie={
                  <form action={leerElBuzonDeRecepcion} className="flex">
                    <input type="hidden" name="volver" value={`/modulos/${modulo}?pestana=fuentes`} />
                    <Button type="submit" className="flex-1">Leer el buzón</Button>
                  </form>
                }
              >
                <AyudaAlTocar titulo="Qué llega al buzón" enSitio>
                  <p>
                    Las facturas electrónicas llegan al correo de recepción de la empresa. Al leer el buzón, cada correo se guarda una sola vez y queda como factura electrónica (se compara con lo que causó World Office: la que no aparece a los 3 días queda en «Necesita atención»), como soporte sin factura electrónica (queda en la lista de abajo, sin procesar todavía), como planilla de seguridad social (el correo del operador: no es un soporte y su archivo se carga en Nómina) o como otro, archivado.
                  </p>
                </AyudaAlTocar>
                <div className="flex flex-col gap-1">
                  <p>{lectura.como}</p>
                  {lectura.error ? <p className="text-destructive break-words">{lectura.error}</p> : null}
                </div>
                {correos.length > 0 ? (
                  <ul className="flex flex-col divide-y divide-border" aria-label="Correos del buzón">
                    {correos.map((c) => {
                      const asunto = asuntoEnPantalla(c.asunto);
                      return (
                        <li key={c.id} className="flex flex-col gap-1 py-2">
                          <p className="font-medium break-words">{asunto.titulo}</p>
                          {asunto.crudo ? <p className="text-xs text-muted-foreground break-all">{asunto.crudo}</p> : null}
                          <p className="text-xs text-muted-foreground break-words">
                            {c.remitente} · {fechaHoraLarga(c.recibido_en)}
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <EstadoQuieto tipo={c.clase === "factura_electronica" ? "bien" : c.clase === "soporte" ? "revisar" : "transito"}>{CLASE_DE_CORREO[c.clase] ?? c.clase}</EstadoQuieto>
                            {/* R41.5: la planilla de seguridad social no es un soporte: no se reclasifica, ni se abre aquí. */}
                            {c.clase !== "factura_electronica" && c.clase !== "planilla_pila" ? (
                              <form action={reclasificarCorreo}>
                                <input type="hidden" name="mensaje" value={c.id} />
                                <input type="hidden" name="clase" value={c.clase === "soporte" ? "otro" : "soporte"} />
                                <input type="hidden" name="volver" value={`/modulos/${modulo}?pestana=fuentes`} />
                                <Button type="submit" variant="ghost" size="sm">{c.clase === "soporte" ? "No es un soporte: archivar" : "Es un soporte"}</Button>
                              </form>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="text-muted-foreground">Todavía no se ha leído ningún correo.</p>
                )}
              </Panel>
            </>
          ) : null}

          {/* «Cargar un archivo»: el mismo formulario de siempre, en una hoja. El contador no lo ve (no carga). */}
          {!prestadas && registrado && dondeCarga.length > 0 && !registrado.leeDeWorldOffice ? (
            <Panel key={pedido === "cargar" ? "cargar-abierto" : "cargar"} id="cargar" variante="corto" abierto={pedido === "cargar"} cerrar={sinPanel} titulo="Cargar un archivo">
              <p className="text-muted-foreground">Elige el archivo desde el teléfono o el computador. Al cargarlo queda «recibido, sin procesar» y lo ves en la lista de abajo.</p>
              <form action={cargarSoporte} className="flex flex-col gap-4">
                <input type="hidden" name="modulo" value={modulo} />
                <input type="hidden" name="volver" value={`/modulos/${modulo}?pestana=fuentes`} />
                {dondeCarga.length === 1 ? (
                  <input type="hidden" name="sede" value={String(dondeCarga[0]?.id ?? "")} />
                ) : (
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="sede">Sede</Label>
                    <NativeSelect id="sede" name="sede" defaultValue={perfil.sede_id ?? String(dondeCarga[0]?.id ?? "")}>
                      {dondeCarga.map((s) => (
                        <NativeSelectOption key={s.id} value={s.id}>
                          {s.nombre}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </div>
                )}
                <div className="flex flex-col gap-1">
                  <Label htmlFor="tipo">Qué es</Label>
                  <NativeSelect id="tipo" name="tipo" defaultValue={tiposQueCarga[0]?.tipo ?? ""}>
                    {tiposQueCarga.map((f) => (
                      <NativeSelectOption key={f.tipo} value={f.tipo}>
                        {f.nombre}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <Label htmlFor="archivo">Archivo</Label>
                  <Input id="archivo" name="archivo" type="file" required accept={[...new Set(registrado.fuentes.map((f) => `.${f.formato}`))].join(",")} />
                </div>
                <Button type="submit" className="self-start">Cargar</Button>
              </form>
            </Panel>
          ) : null}

          {/* R58 · Nómina: «Archivos cargados», una sola fila al final (con «Cierre del mes» debajo); la lista, en su panel. */}
          {!prestadas && modulo === "nomina" && (fuentes ?? []).length > 0 ? (
            <section aria-label="Archivos cargados" className="flex flex-col">
              <ul className="flex flex-col rounded-xl border border-border bg-card">
                <FilaQueAbre panel="archivos" nombre="Archivos cargados" valor={<>{lineaDeArchivosCargados((fuentes ?? []).map((f) => String(f.estado)))}</>} />
              </ul>
              <Panel key={pedido === "archivos" ? "archivos-abierto" : "archivos"} id="archivos" abierto={pedido === "archivos"} cerrar={sinPanel} titulo={`Archivos cargados (${(fuentes ?? []).length})`} cuerpoEnfocable>
                <ul aria-label="Todos los archivos cargados" className="-mx-4 flex flex-col divide-y divide-border">
                  {(fuentes ?? []).map((fuente) => filaDeArchivo(fuente, "data-archivo"))}
                </ul>
              </Panel>
            </section>
          ) : null}

          {/* «Archivos cargados»: una fila por archivo; en el teléfono, el estado baja a una segunda línea. */}
          {!prestadas && !(modulo === "nomina" && (fuentes ?? []).length > 0) ? (
            <section aria-labelledby="archivos" className="flex flex-col gap-2">
              <h2 id="archivos" className="flex items-center gap-2 text-base font-semibold">
                Archivos cargados <span className="cifra font-semibold text-muted-foreground">{(fuentes ?? []).length}</span>
              </h2>
              {(fuentes ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">Todavía no hay archivos cargados en este módulo.</p>
              ) : (
                <>
                  <ul aria-label="Archivos cargados" className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
                    {archivosALaVista.map((fuente) => filaDeArchivo(fuente, "data-archivo"))}
                    {(fuentes ?? []).length > archivosALaVista.length ? <FilaQueAbre panel="archivos" nombre={`Ver los ${(fuentes ?? []).length} archivos`} /> : null}
                  </ul>
                  {(fuentes ?? []).length > archivosALaVista.length ? (
                    <Panel key={pedido === "archivos" ? "archivos-abierto" : "archivos"} id="archivos" abierto={pedido === "archivos"} cerrar={sinPanel} titulo={`Archivos cargados (${(fuentes ?? []).length})`} cuerpoEnfocable>
                      <ul aria-label="Todos los archivos cargados" className="-mx-4 flex flex-col divide-y divide-border">
                        {(fuentes ?? []).map((fuente) => filaDeArchivo(fuente, "data-archivo-todos"))}
                      </ul>
                    </Panel>
                  ) : null}
                </>
              )}
            </section>
          ) : null}
        </section>
      ) : null}

      {/* ---------- Por revisar ---------- */}
      {pestana === "revisar" ? (
        <section aria-label="Por revisar" className="flex flex-col gap-4">
          <div data-veredicto="">
            <Veredicto
              veredicto={
                modulo === "planeacion"
                  ? veredictoDePlaneacion({ ...resumenDePlaneacion(losReportes), calculado: losReportes.length > 0 })
                  : (documentos ?? []).length === 0 && clase && losReportes.length === 0
                    ? { tono: "bien", frase: sinNadaDeLaClase("revisar", clase) }
                    : veredictoPorRevisar({ documentos: (documentos ?? []).length, reportes: losReportes.length, conDiferencia: reportesConDiferencia(modulo, losReportes) })
              }
            />
          </div>
          {modulo === "conciliacion" ? losReportesEnPantalla : null}
          {prestadas && losReportes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no se ha calculado nada. En la pestaña «Fuentes» está el botón para calcular con los archivos de {NOMBRE_MODULO[prestadas]}.</p>
          ) : null}

          {(documentos ?? []).length > 0 ? (
            <section aria-labelledby="documentos" className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <h2 id="documentos" className="text-base font-semibold">
                    Documentos <span className="cifra font-semibold text-muted-foreground">{(documentos ?? []).length}</span>
                  </h2>
                  <AyudaAlTocar titulo="Documentos por revisar">
                    <p>Cada documento dice de dónde salió cada valor. La aprobación en lote está en la bandeja.</p>
                  </AyudaAlTocar>
                </div>
                {mios.some((p) => p.accion === "aprobar") ? (
                  <Link href="/bandeja" className={buttonVariants({ variant: "outline", size: "sm" })}>
                    Aprobar en lote en la bandeja
                  </Link>
                ) : null}
              </div>
              <ul aria-label="Documentos por revisar" className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
                {(documentos ?? []).map((doc) => {
                  const explicacion = leerExplicacion(doc.explicacion);
                  // En la fila, el proveedor sin su NIT (sigue en el documento), como en la bandeja.
                  const proveedor = (terceroDe(explicacion.campos) ?? String(doc.tercero ?? "")).replace(/\s*\(NIT [^)]*\)$/, "");
                  const soporte = soporteDe(explicacion.campos);
                  const devolver = salidasDelDocumento({ rol: perfil.rol, estado: "en_revision", modulo, aprueba: true, autorEsDeLaSede: false, abierto: null, validada: Boolean(doc.validado_en), puedeAutorizar: perfil.rol === "dueno" && String(doc.validado_por ?? "") !== perfil.id }).devolverNomina;
                  return (
                    <li key={doc.id} data-doc={String(doc.id)} data-fila="" className="flex flex-col">
                      <Link href={`/documentos/${String(doc.id)}`} className="flex min-h-12 min-w-0 items-center gap-2 py-2 pr-3 pl-4 hover:bg-accent focus-visible:bg-accent">
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:grid md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_9rem] md:items-center md:gap-x-4">
                          <span className="flex items-baseline justify-between gap-3 md:contents">
                            <b className="min-w-0 truncate font-semibold md:order-1">{proveedor || `${tipoEnPantalla(String(doc.tipo_documento))} ${soporte}`}</b>
                            <span className="cifra shrink-0 font-semibold md:order-3 md:text-right">{pesos(doc.total_centavos)}</span>
                          </span>
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted-foreground md:order-2">
                            <span className="min-w-0">
                              {[nombreDeSede.get(String(doc.sede_id)) ?? "", proveedor ? `${tipoEnPantalla(String(doc.tipo_documento))} ${soporte}`.trim() : "", fechaLarga(String(doc.fecha)).replace(/ de \d{4}$/, "")].filter((t) => t !== "").join(" · ")}
                            </span>
                            {/* R30 (D128, 2e): el pago que World Office ya tiene no se envía otra vez. */}
                            {yaEnWo(doc.explicacion) ? <EstadoQuieto tipo="bien">Ya está en World Office ({yaEnWo(doc.explicacion)})</EstadoQuieto> : null}
                          </span>
                        </span>
                        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                      </Link>
                      {/* R20 (N8, D88): «Verlas» de la dueña: cada nómina validada se autoriza o se le devuelve al contador (R58). */}
                      {devolver ? (
                        <div className="px-4 pb-2">
                          <DevolverNomina documento={String(doc.id)} volver={`/modulos/nomina?pestana=revisar&mes=${mes}`} sufijo={`-${String(doc.id)}`} de={`Nómina de ${nombreDeSede.get(String(doc.sede_id)) ?? "la sede"}`} />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {/* R30: los anticipos a proveedores, con su factura y el saldo que queda al cruzarlos. */}
          {losAnticipos ? <AnticiposDeEgresos cliente={cliente} nombreDeSede={nombreDeSede} cruza={apruebaEnTodas} sede={sedeElegida} pedido={pedido} aPanel={aPanel} cerrar={sinPanel} /> : null}
          {/* R57: Conciliación bancaria, los reportes primero (maqueta 86-modulos.js); los demás, después de los documentos. */}
          {modulo !== "conciliacion" ? losReportesEnPantalla : null}
          {/* R32: los créditos bancarios dados de alta y el alta de uno nuevo, en su panel; su reporte «Créditos» va con los demás. */}
          {modulo === "conciliacion" ? <CreditosDeConciliacion cliente={cliente} nombreDeSede={nombreDeSede} daDeAlta={apruebaEnTodas} abierto={pedido === "creditos"} cerrar={sinPanel} /> : null}
        </section>
      ) : null}

      {/* ---------- Necesita atención ---------- */}
      {pestana === "atencion" ? (
        <section aria-label="Necesita atención" className="flex flex-col gap-4">
          <div data-veredicto="">
            <Veredicto veredicto={(excepciones ?? []).length === 0 && clase ? { tono: "bien", frase: sinNadaDeLaClase("atencion", clase) } : veredictoDeAtencion({ casos: (excepciones ?? []).length, resuelve: resuelveAlguno })} />
          </div>
          {(excepciones ?? []).length === 0 ? null : (
            <ul aria-label="Necesita atención" className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
              {(excepciones ?? []).map((x) => {
                return (
                  <li key={x.id} data-caso={String(x.id)} data-fila="" className="flex">
                    <EnlaceAPanel href={aPanel(`caso-${String(x.id)}`)} clave={`caso-${String(x.id)}`} className="flex min-h-12 min-w-0 flex-1 items-center gap-2 py-2 pr-3 pl-4 hover:bg-accent focus-visible:bg-accent">
                      <TriangleAlert aria-hidden="true" className="size-4 shrink-0 text-warning-foreground" />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:grid md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] md:items-center md:gap-x-4">
                        <b className="min-w-0 font-semibold">{motivoEnPantalla(String(x.motivo))}</b>
                        <span className="truncate text-[0.8125rem] text-muted-foreground">
                          {lineaDelCaso(x.sede_id ? nombreDeSede.get(String(x.sede_id)) ?? "" : null, (x.detalle ?? {}) as Record<string, unknown>)}
                        </span>
                      </span>
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    </EnlaceAPanel>
                  </li>
                );
              })}
            </ul>
          )}
          {(excepciones ?? []).map((x) => {
            // Textos tal cual; una lista de textos (los campos que cambiaron en World Office, B9), separada por comas.
            const detalle = Object.entries((x.detalle ?? {}) as Record<string, unknown>)
              .map(([llave, valor]): [string, unknown] => [llave, Array.isArray(valor) && valor.every((v) => typeof v === "string") ? valor.join(", ") : valor])
              .filter(([llave, valor]) => typeof valor === "string" && valor !== "" && llave !== "cufe");
            const resuelve = puede("aprobar", x.sede_id === null ? null : String(x.sede_id));
            const pideRegla = x.motivo === "proveedor_nuevo" || x.motivo === "sin_regla";
            const conRegla = resuelve && pideRegla && apruebaEnTodas;
            return (
              <Panel
                key={pedido === `caso-${String(x.id)}` ? `${String(x.id)}-abierto` : String(x.id)}
                id={`caso-${String(x.id)}`}
                abierto={pedido === `caso-${String(x.id)}`}
                cerrar={sinPanel}
                titulo={motivoEnPantalla(String(x.motivo))}
                subtitulo={
                  <>
                    {x.documento_id ? (
                      <Link href={`/documentos/${String(x.documento_id)}`} className="text-primary underline underline-offset-4">
                        Ver el documento
                      </Link>
                    ) : (
                      (nombreDeFuente.get(String(x.fuente_id)) ?? (prestadas ? `Archivos de ${NOMBRE_MODULO[prestadas]}` : "Archivo"))
                    )}{" "}
                    · {x.sede_id ? `Sede ${nombreDeSede.get(String(x.sede_id)) ?? ""}` : "Toda la empresa"} · {fechaHoraLarga(String(x.creada_en))}
                  </>
                }
                pie={
                  resuelve ? (
                    <form action={reprocesarExcepcion} className="flex">
                      <input type="hidden" name="excepcion" value={String(x.id)} />
                      <Button type="submit" variant={conRegla ? "outline" : "default"} className="h-auto min-h-11 flex-1 whitespace-normal md:min-h-9">
                        {x.motivo === "no_llego_a_world_office"
                          ? "Revisar si World Office ya la causó"
                          : x.motivo === "sin_recibo_del_bien"
                            ? "Revisar si la sede ya confirmó"
                            : x.motivo === "recibido_distinto"
                              ? "Ya se pidió la nota crédito o se corrigió"
                              : "Ya está corregido: procesar otra vez"}
                      </Button>
                    </form>
                  ) : undefined
                }
              >
                <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
                  {detalle.map(([llave, valor]) => (
                    <div key={llave} className="contents">
                      <dt className="text-muted-foreground">{humanizar(llave)}</dt>
                      <dd className="break-words">{String(valor)}</dd>
                    </div>
                  ))}
                </dl>
                <p className="rounded-lg bg-muted px-3 py-2">
                  <span className="font-medium">Qué sigue: </span>
                  {String(x.siguiente_accion)}
                </p>
                {/* Lo que se resuelve en Parámetros lleva allá, con el parámetro ya escrito (la tarifa de ICA de una sede nueva). */}
                {perfil.rol !== "colaborador" && (x.motivo === "municipio_sin_tarifa" || x.motivo === "parametro_sin_vigencia") && /^[a-z0-9_.]{3,60}$/.test(String((x.detalle as Record<string, unknown> | null)?.parametro ?? "")) ? (
                  <p>
                    <Link href={`/parametros?clave=${String((x.detalle as Record<string, unknown>).parametro)}`} className="text-primary underline underline-offset-4">
                      Agregar ese valor en Parámetros
                    </Link>
                  </p>
                ) : null}

                {conRegla ? (
                  <form action={resolverConRegla} className="flex flex-col gap-3 rounded-lg border p-3">
                    <input type="hidden" name="excepcion" value={String(x.id)} />
                    <div className="flex flex-col gap-1">
                      <Label htmlFor={`cuenta-${String(x.id)}`}>{x.motivo === "proveedor_nuevo" ? "Cuenta para las compras a este proveedor" : "Cuenta para esos renglones"}</Label>
                      <NativeSelect id={`cuenta-${String(x.id)}`} name="cuenta" defaultValue="" required>
                        <NativeSelectOption value="">Elige una cuenta</NativeSelectOption>
                        {(cuentas ?? []).map((c) => (
                          <NativeSelectOption key={c.codigo} value={c.codigo}>
                            {c.codigo} · {c.nombre}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor={`retencion-${String(x.id)}`}>Retención en la fuente</Label>
                      <NativeSelect id={`retencion-${String(x.id)}`} name="retencion" defaultValue="">
                        <NativeSelectOption value="">No se le retiene</NativeSelectOption>
                        <NativeSelectOption value="compras">Por compras</NativeSelectOption>
                        <NativeSelectOption value="servicios">Por servicios</NativeSelectOption>
                      </NativeSelect>
                    </div>
                    <Button type="submit" className="h-auto min-h-11 self-start whitespace-normal md:min-h-9">{x.motivo === "proveedor_nuevo" ? "Agregar el proveedor con su regla y procesar" : "Crear la regla y procesar"}</Button>
                  </form>
                ) : null}

                {resuelve ? (
                  <details className="group">
                    <summary className={buttonVariants({ variant: "ghost", className: "w-fit cursor-pointer" })}>Descartar…</summary>
                    <form action={descartarLoQueNecesitaAtencion} className="mt-2 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="excepcion" value={String(x.id)} />
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <Label htmlFor={`motivo-${String(x.id)}`}>Motivo para descartar</Label>
                        <Input id={`motivo-${String(x.id)}`} name="motivo" required minLength={3} maxLength={200} autoComplete="off" placeholder="Por ejemplo: es la misma factura, cargada dos veces…" />
                      </div>
                      <Button type="submit" variant="outline">
                        Descartar
                      </Button>
                    </form>
                  </details>
                ) : (
                  <p className="text-xs text-muted-foreground">Lo resuelve quien tenga permiso de aprobar en esta sede.</p>
                )}
              </Panel>
            );
          })}
        </section>
      ) : null}

      {/* «Cierre del mes», al final de cada pestaña: una fila que lleva a Cierre por sede (quien puede abrirlo). Cerrar o
          reabrir el mes de este módulo en una sede (quien tiene permiso de cerrar) sigue aquí, en su hoja. */}
      {abreElCierre || dondeCierra.length > 0 ? (
        <ul aria-label="Cierre del mes" className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
          {abreElCierre ? (
            <li data-fila="">
              <Link href={conMes("/cierre")} className="flex min-h-12 items-center gap-x-3 px-4 py-2 hover:bg-accent">
                <span className="flex-1 font-medium">Cierre del mes</span>
                <span className="text-muted-foreground">Por sede</span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ) : null}
          {dondeCierra.length > 0 ? <FilaQueAbre panel="cierre-modulo" nombre={`Cerrar o reabrir ${NOMBRE_MODULO[modulo]}`} valor={dondeCierra.length === 1 ? "1 sede" : `${dondeCierra.length} sedes`} /> : null}
        </ul>
      ) : null}
      {dondeCierra.length > 0 ? (
        <Panel key={pedido === "cierre-modulo" ? "cierre-abierto" : "cierre"} id="cierre-modulo" abierto={pedido === "cierre-modulo"} cerrar={sinPanel} titulo={`Cierre del mes de ${NOMBRE_MODULO[modulo]}`}>
          <p className="text-muted-foreground">Un mes se cierra cuando no queda nada por revisar, por enviar ni que necesite atención. Cerrado, ya no acepta documentos.</p>
          <ul className="flex flex-col gap-3">
            {dondeCierra.map((sede) => {
              const mesDeLaSede = mesAbierto(String(sede.id));
              // B9: el último mes cerrado se puede reabrir, con motivo; la dueña recibe el aviso.
              const cerrado = (periodos ?? []).find((p) => p.sede_id === sede.id && p.estado === "cerrado")?.mes ?? null;
              return (
                <li key={sede.id} className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p>
                      <span className="font-medium">Sede {sede.nombre}</span> · {mesDeLaSede ? `${mesLargo(mesDeLaSede)}, abierto` : "sin mes abierto"}
                    </p>
                    {mesDeLaSede ? (
                      <form action={cerrarMes}>
                        <input type="hidden" name="modulo" value={modulo} />
                        <input type="hidden" name="sede" value={String(sede.id)} />
                        <input type="hidden" name="mes" value={mesDeLaSede} />
                        <input type="hidden" name="volver" value={ruta} />
                        <Button type="submit" variant="outline">
                          Cerrar {mesLargo(mesDeLaSede)} en {sede.nombre}
                        </Button>
                      </form>
                    ) : null}
                  </div>
                  {cerrado ? (
                    <details>
                      <summary className="inline-flex min-h-11 items-center text-muted-foreground underline underline-offset-4 md:min-h-6">Reabrir {mesLargo(cerrado)} en {sede.nombre}</summary>
                      <form action={reabrirMes} className="mt-2 flex flex-col gap-2">
                        <input type="hidden" name="modulo" value={modulo} />
                        <input type="hidden" name="sede" value={String(sede.id)} />
                        <input type="hidden" name="mes" value={cerrado} />
                        <input type="hidden" name="volver" value={ruta} />
                        <Label htmlFor={`reabrir-${String(sede.id)}`}>Motivo para reabrirlo (la dueña recibe el aviso)</Label>
                        <Input id={`reabrir-${String(sede.id)}`} name="motivo" required minLength={3} maxLength={200} placeholder="Por ejemplo: reversar una factura en su propio mes…" autoComplete="off" />
                        <div>
                          <Button type="submit" variant="outline">
                            Reabrir con este motivo
                          </Button>
                        </div>
                      </form>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : null}
    </>
  );
}

// La página en sí no espera datos: el contenido llega dentro de su propio límite de espera.
export default function Modulo({ params, searchParams }: { params: Promise<{ clave: string }>; searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Módulo" />}>
      <Contenido params={params} searchParams={searchParams} />
    </Suspense>
  );
}

// R56: los archivos cargados a la vista; los demás, en «Ver los N archivos» (Compras trae uno por compra leída).
const ARCHIVOS_A_LA_VISTA = 5;

