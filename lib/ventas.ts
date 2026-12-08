// R6 · Lee las ventas del mes y arma el cierre de caja (decisión 0005, e). Corre en el servidor, con la sesión de quien
// procesa conciliación o inventarios.
//   · Las sedes con World Office POS: listarDocumentoVenta por tipo (parámetro ventas.codigo_documento_pos) y fecha, y
//     los renglones de cada venta. La plataforma no escribe ninguna venta. Leer no gasta cupo.
//   · Las sedes con otro POS: el archivo de su punto de venta que subió la sede (fuente de inventarios «ventas»). A esas
//     no se les pregunta nada a World Office.
// Todo queda en ventas_pos, sin duplicar. Las ventas nuevas de World Office POS dejan además una fuente de inventarios
// con las ventas por plato (las mismas columnas que cargaba la sede): inventarios, planeación e impuestos no cambian.
// La traducción es pura y vive en nucleo/ventas.ts; el cierre de caja, en motores/caja/motor.ts.
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { filtro, paginacion, type Conector } from "../conector-wo/cliente";
import { espejoDe, rangoDelMes, type Espejo } from "../nucleo/compras-wo";
import { centavos, tasa } from "../nucleo/dinero";
import { csvDeVentasPorPlato, mediosDePago, tarjetaPorDia, ventaLeidaDe, ventasDelArchivo, type OrigenVentas, type VentaPos } from "../nucleo/ventas";
import { cierreDeCaja, type ResultadoCaja, type SedeDeCaja } from "../motores/caja/motor";
import { parametroVigente } from "../motores/lectura";
import type { ParametroEntrada } from "../motores/tipos";

const POR_PAGINA = 50;
const TOPE_DE_PAGINAS = 100; // cinco mil ventas de un mes
const EN_PARALELO = 8;

export type ResultadoDeLeerVentas =
  | { ok: true; leidas: number; nuevas: number; deWorldOffice: number; deArchivo: number }
  | { ok: false; mensaje: string };

function porQue(tipo: string): string {
  switch (tipo) {
    case "sin_autorizacion":
      return "World Office no aceptó la llave de conexión (WO_API_TOKEN): no se pudieron leer las ventas del POS.";
    case "incierto":
      return "World Office no respondió a tiempo al leer las ventas del POS: inténtalo otra vez.";
    default:
      return "World Office no dejó leer las ventas del POS de este mes.";
  }
}

export type SedeDeVentas = SedeDeCaja;

export async function sedesDeVentas(cliente: SupabaseClient): Promise<SedeDeVentas[]> {
  const { data } = await cliente.from("sedes").select("id, nombre, centro_costo_wo, bodega_wo, codigo_municipio, origen_ventas").eq("activa", true).order("nombre").limit(200);
  return (data ?? []).map((s) => ({
    id: String(s.id), nombre: String(s.nombre), centro_costo_wo: String(s.centro_costo_wo), bodega_wo: String(s.bodega_wo), codigo_municipio: String(s.codigo_municipio),
    origen_ventas: (s.origen_ventas === "wo_pos" ? "wo_pos" : "otro_pos") as OrigenVentas,
  }));
}

export async function parametrosDe(cliente: SupabaseClient, claves: readonly string[]): Promise<ParametroEntrada[]> {
  const { data } = await cliente.from("parametros").select("clave, valor, unidad, vigente_desde, estado").in("clave", [...claves]).limit(500);
  return (data ?? []).map((p) => ({ clave: String(p.clave), valor: String(p.valor), unidad: String(p.unidad), vigente_desde: String(p.vigente_desde).slice(0, 10), estado: p.estado === "verificado" ? "verificado" : "supuesto" }));
}

// Las llamadas a World Office, sin la base: el listado del mes y los renglones de cada venta.
export async function ventasDeWo(conector: Conector, espejo: Espejo, periodo: string, codigo: string, sedePorCentro: (centro: string) => string | null): Promise<{ ok: true; ventas: VentaPos[] } | { ok: false; mensaje: string }> {
  const [desde, hasta] = rangoDelMes(periodo);
  // SUPUESTO: que World Office filtre por fecha con ENTRE. Igual se descarta lo que no es del mes.
  const filtros = [filtro("documentoTipo.codigoDocumento", codigo), { ...filtro("fecha", desde, "ENTRE", "FECHA"), valor2: hasta }];
  const filas: Record<string, unknown>[] = [];
  for (let numero = 0; numero < TOPE_DE_PAGINAS; numero += 1) {
    const pagina = await conector.listar("listarDocumentoVenta", paginacion(filtros, numero, POR_PAGINA));
    if (pagina.tipo !== "pagina") return { ok: false, mensaje: porQue(pagina.tipo) };
    filas.push(...pagina.filas.filter((f) => String(f.fecha ?? "").slice(0, 7) === periodo && f.senAnulado !== true));
    if (numero + 1 >= pagina.paginas) break;
  }
  const ventas: VentaPos[] = [];
  for (let k = 0; k < filas.length; k += EN_PARALELO) {
    const grupo = filas.slice(k, k + EN_PARALELO);
    const respuestas = await Promise.all(grupo.map((f) => conector.renglones(Number(f.id))));
    for (const [j, renglones] of respuestas.entries()) {
      if (renglones.tipo !== "pagina") return { ok: false, mensaje: porQue(renglones.tipo) };
      const fila = grupo[j];
      if (fila) ventas.push(ventaLeidaDe(fila, renglones.filas, espejo, sedePorCentro));
    }
  }
  return { ok: true, ventas };
}

const fin = (periodo: string): string => rangoDelMes(periodo)[1];

// Lee las ventas de un mes de las sedes visibles (o solo de `soloSedes`) y las guarda. Sin conector, solo lee los
// archivos de las sedes con otro POS.
export async function leerVentas(cliente: SupabaseClient, conector: Conector | null, periodo: string, soloSedes?: readonly string[]): Promise<ResultadoDeLeerVentas> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) return { ok: false, mensaje: "El mes a leer no tiene la forma AAAA-MM." };
  const sedes = (await sedesDeVentas(cliente)).filter((s) => !soloSedes || soloSedes.includes(s.id));
  const parametros = await parametrosDe(cliente, ["ventas.codigo_documento_pos", "impoconsumo.tarifa"]);
  const leidas: VentaPos[] = [];
  let deWorldOffice = 0;

  // 1. World Office POS
  const conPos = sedes.filter((s) => s.origen_ventas === "wo_pos");
  if (conPos.length > 0 && conector) {
    const { data: filasDelEspejo, error } = await cliente.from("catalogo_wo").select("tipo, codigo, id_wo, datos").not("id_wo", "is", null).limit(10000);
    if (error) return { ok: false, mensaje: `No se pudo leer el catálogo de World Office (${error.code ?? "sin código"}).` };
    const codigo = parametroVigente(parametros, fin(periodo), "ventas.codigo_documento_pos")?.valor ?? "FV";
    const deWo = await ventasDeWo(conector, espejoDe(filasDelEspejo ?? []), periodo, codigo, (centro) => conPos.find((s) => s.centro_costo_wo === centro)?.id ?? null);
    if (!deWo.ok) return deWo;
    // Solo las de sedes que usan World Office POS. Una venta sin sede conocida no se guarda: no se sabe de quién es.
    const propias = deWo.ventas.filter((v) => v.sede_id !== null);
    leidas.push(...propias);
    deWorldOffice = propias.length;
  }

  // 2. Otro POS: el archivo que subió la sede
  const conArchivo = sedes.filter((s) => s.origen_ventas === "otro_pos");
  let deArchivo = 0;
  if (conArchivo.length > 0) {
    const { data: archivos } = await cliente.from("fuentes").select("id, sede_id, contenido, ocurrencia")
      .eq("modulo", "inventarios").eq("tipo", "ventas").eq("periodo", periodo).in("sede_id", conArchivo.map((s) => s.id)).eq("ocurrencia", 1).limit(200);
    for (const archivo of archivos ?? []) {
      const lectura = ventasDelArchivo(String(archivo.contenido ?? ""), String(archivo.sede_id));
      if (!lectura.ok) continue; // inventarios dice por qué no se pudo leer
      const delMes = lectura.ventas.filter((v) => v.fecha.slice(0, 7) === periodo).map((v) => ({ ...v, fuente_id: String(archivo.id) }));
      leidas.push(...delMes);
      deArchivo += delMes.length;
    }
  }
  if (leidas.length === 0) return { ok: true, leidas: 0, nuevas: 0, deWorldOffice, deArchivo };

  // 3. Lo que ya estaba no se vuelve a guardar. Las ventas nuevas de World Office POS dejan su fuente de inventarios.
  const ya = new Set<string>();
  const llaves = leidas.map((v) => v.llave);
  for (let k = 0; k < llaves.length; k += 300) {
    const { data } = await cliente.from("ventas_pos").select("llave").in("llave", llaves.slice(k, k + 300));
    for (const f of data ?? []) ya.add(String(f.llave));
  }
  const nuevasDeWo = leidas.filter((v) => v.origen === "wo_pos" && !ya.has(v.llave));
  const tarifa = tasa(parametroVigente(parametros, fin(periodo), "impoconsumo.tarifa")?.valor ?? "0");
  const fuentes = [...new Set(nuevasDeWo.map((v) => v.sede_id ?? ""))].filter((s) => s !== "").map((sede) => {
    const deLaSede = nuevasDeWo.filter((v) => v.sede_id === sede);
    const fechas = deLaSede.map((v) => v.fecha).sort();
    const nombre = sedes.find((s) => s.id === sede)?.nombre ?? "";
    return {
      sede_id: sede, periodo, llaves: deLaSede.map((v) => v.llave), contenido: csvDeVentasPorPlato(deLaSede, tarifa),
      nombre: `Ventas de World Office POS · ${nombre} · ${fechas[0] ?? ""} a ${fechas[fechas.length - 1] ?? ""}`,
    };
  });
  const { data, error } = await cliente.rpc("ventas_guardar_lectura", { p_ventas: leidas.filter((v) => !ya.has(v.llave)), p_fuentes: fuentes });
  if (error) return { ok: false, mensaje: error.message && /^CC\d{3}$|42501/.test(error.code ?? "") ? error.message : `No se pudo guardar la lectura de ventas (${error.code ?? "sin código"}).` };
  const d = (data ?? {}) as { nuevas?: number };
  return { ok: true, leidas: leidas.length, nuevas: d.nuevas ?? 0, deWorldOffice, deArchivo };
}

// Los meses abiertos de conciliación en alguna sede: los que se leen.
export async function mesesAbiertosDeCaja(cliente: SupabaseClient): Promise<string[]> {
  const { data } = await cliente.from("periodos").select("mes").eq("modulo", "conciliacion").eq("estado", "abierto").limit(500);
  return [...new Set((data ?? []).map((p) => String(p.mes)))].sort();
}

export async function leerVentasDeMesesAbiertos(cliente: SupabaseClient, conector: Conector | null): Promise<ResultadoDeLeerVentas> {
  const total = { leidas: 0, nuevas: 0, deWorldOffice: 0, deArchivo: 0 };
  for (const mes of await mesesAbiertosDeCaja(cliente)) {
    const r = await leerVentas(cliente, conector, mes);
    if (!r.ok) return r;
    total.leidas += r.leidas;
    total.nuevas += r.nuevas;
    total.deWorldOffice += r.deWorldOffice;
    total.deArchivo += r.deArchivo;
  }
  return { ok: true, ...total };
}

// --- Lo que ya está leído: ventas, arqueos y el cierre de caja -------------------------------------

export function ventaDeFila(f: Record<string, unknown>): VentaPos {
  return {
    llave: String(f.llave), origen: f.origen === "wo_pos" ? "wo_pos" : "otro_pos", id_wo: f.id_wo === null || f.id_wo === undefined ? null : Number(f.id_wo),
    sede_id: f.sede_id === null || f.sede_id === undefined ? null : String(f.sede_id), fecha: String(f.fecha).slice(0, 10), numero: String(f.numero ?? ""), terminal: String(f.terminal ?? ""),
    forma_pago: String(f.forma_pago ?? ""), base: String(f.base_centavos), impoconsumo: String(f.impoconsumo_centavos), propina: String(f.propina_centavos), total: String(f.total_centavos),
    renglones: Array.isArray(f.renglones) ? (f.renglones as VentaPos["renglones"]) : [],
  };
}

// R46: las páginas de mil se piden de cinco en cinco a la vez (antes, una detrás de otra: un mes de ventas eran varias
// vueltas en serie, docs/velocidad.md). Mismas filas y mismo orden: se juntan en el orden de las páginas y se para en la
// primera que llega incompleta. Pide a lo sumo cuatro páginas vacías de más.
const POR_PAGINA_DE_LA_BASE = 1000;
const PAGINAS_A_LA_VEZ = 5;
export async function todasLasFilas<T>(consulta: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; desde < 50_000; desde += POR_PAGINA_DE_LA_BASE * PAGINAS_A_LA_VEZ) {
    const inicios = Array.from({ length: PAGINAS_A_LA_VEZ }, (_, k) => desde + k * POR_PAGINA_DE_LA_BASE).filter((d) => d < 50_000);
    const paginas = await Promise.all(inicios.map((d) => Promise.resolve(consulta(d, d + POR_PAGINA_DE_LA_BASE - 1))));
    for (const { data } of paginas) {
      filas.push(...(data ?? []));
      if (!data || data.length < POR_PAGINA_DE_LA_BASE) return filas;
    }
  }
  return filas;
}
const todas = todasLasFilas;

export async function ventasDelMes(cliente: SupabaseClient, periodo: string): Promise<VentaPos[]> {
  const filas = await todas<Record<string, unknown>>((a, b) => cliente.from("ventas_pos").select("llave, origen, id_wo, sede_id, fecha, numero, terminal, forma_pago, base_centavos, impoconsumo_centavos, propina_centavos, total_centavos, renglones").eq("periodo", periodo).order("llave").range(a, b));
  return filas.map(ventaDeFila);
}

// El cierre de caja de un mes con lo que la sesión puede ver. `hoy` en hora de Bogotá.
// Las ventas de otro POS que la sede ya subió pero nadie ha pasado a ventas_pos todavía también cuentan: la caja de
// la sede no espera a que el contador procese.
export async function cierreDelMes(cliente: SupabaseClient, periodo: string, hoy: string): Promise<ResultadoCaja & { sedes: SedeDeVentas[] }> {
  // R46: las sedes no frenan las ventas, los arqueos ni los parámetros: salen juntos.
  const lasSedes = sedesDeVentas(cliente);
  const delArchivo = async (): Promise<VentaPos[]> => {
    const conArchivo = (await lasSedes).filter((s) => s.origen_ventas === "otro_pos").map((s) => s.id);
    if (conArchivo.length === 0) return [];
    const { data } = await cliente.from("fuentes").select("sede_id, contenido").eq("modulo", "inventarios").eq("tipo", "ventas").eq("periodo", periodo).eq("ocurrencia", 1).in("sede_id", conArchivo).limit(200);
    return (data ?? []).flatMap((f) => {
      const lectura = ventasDelArchivo(String(f.contenido ?? ""), String(f.sede_id));
      return lectura.ok ? lectura.ventas.filter((v) => v.fecha.slice(0, 7) === periodo) : [];
    });
  };
  const juntas = async (): Promise<VentaPos[]> => {
    const [guardadas, subidas] = await Promise.all([ventasDelMes(cliente, periodo), delArchivo()]);
    const llaves = new Set(guardadas.map((v) => v.llave));
    return [...guardadas, ...subidas.filter((v) => !llaves.has(v.llave))];
  };
  const [sedes, ventas, arqueos, parametros] = await Promise.all([
    lasSedes,
    juntas(),
    todas<Record<string, unknown>>((a, b) => cliente.from("arqueos_caja").select("id, sede_id, fecha, contado_centavos, registrado_en, despues_de_ver_la_diferencia").gte("fecha", `${periodo}-01`).lte("fecha", fin(periodo)).order("registrado_en").range(a, b)),
    parametrosDe(cliente, ["ventas.medios_de_pago", "caja.tolerancia_efectivo"]),
  ]);
  const caja = cierreDeCaja({
    sedes, ventas, parametros, periodo, hoy,
    arqueos: arqueos.map((a) => ({ id: String(a.id), sede_id: String(a.sede_id), fecha: String(a.fecha).slice(0, 10), contado: centavos(BigInt(String(a.contado_centavos))), registrado_en: String(a.registrado_en), despues_de_ver_la_diferencia: a.despues_de_ver_la_diferencia === true })),
  });
  return { ...caja, sedes };
}

// Lo que la grilla y Mi sede necesitan de la caja: qué sedes venden con World Office POS y qué días faltan por cuadrar.
export async function estadoDeCajas(cliente: SupabaseClient, periodo: string, hoy: string): Promise<{ ventasDeWorldOffice: string[]; sinCuadrar: { sede_id: string; fecha: string }[] }> {
  const caja = await cierreDelMes(cliente, periodo, hoy);
  return { ventasDeWorldOffice: caja.sedes.filter((s) => s.origen_ventas === "wo_pos").map((s) => s.id), sinCuadrar: caja.sinCuadrar };
}

// R46: una sola vez por petición y por mes (la piden el cierre de la grilla y el resumen de la semana de la dueña).
// `cache` de React vive lo que dura la petición; su llave es el cliente de la sesión, el mes y el día: nunca se
// comparte entre personas ni entre peticiones. Las acciones que la leen antes de escribir (cerrar una sede) no cambian
// la caja, y cuadrar la caja no la lee antes: lo guardado en la petición no queda viejo.
export const estadoDeCajasDeLaPeticion = cache(estadoDeCajas);

// Lo vendido con tarjeta por sede y día de un mes, para el cruce con los datáfonos.
export async function ventasConTarjeta(cliente: SupabaseClient, periodo: string): Promise<{ sede_id: string; fecha: string; valor: ReturnType<typeof centavos> }[]> {
  const [ventas, parametros] = await Promise.all([ventasDelMes(cliente, periodo), parametrosDe(cliente, ["ventas.medios_de_pago"])]);
  const medios = mediosDePago(parametroVigente(parametros, fin(periodo), "ventas.medios_de_pago")?.valor ?? "");
  return tarjetaPorDia(ventas, medios).map((x) => ({ ...x, valor: centavos(x.valor) }));
}

// Registra el efectivo contado de un día.
export async function cuadrarCaja(cliente: SupabaseClient, sede: string, fecha: string, contadoCentavos: bigint, nota: string): Promise<{ ok: true; id: string; corrige: boolean } | { ok: false; mensaje: string }> {
  const { data, error } = await cliente.rpc("caja_cuadrar", { p_sede: sede, p_fecha: fecha, p_contado: contadoCentavos.toString(), p_nota: nota });
  if (error) return { ok: false, mensaje: /^CC\d{3}$|42501/.test(error.code ?? "") ? error.message : `No se pudo registrar el conteo (${error.code ?? "sin código"}).` };
  const d = (data ?? {}) as { id?: string; reemplaza?: string | null };
  return { ok: true, id: String(d.id ?? ""), corrige: d.reemplaza !== null && d.reemplaza !== undefined };
}
