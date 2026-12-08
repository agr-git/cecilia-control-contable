// Procesa las fuentes pendientes de un módulo: lee lo que el motor necesita con la sesión de quien procesa,
// corre el motor (función pura) y guarda el resultado por el ciclo. Solo corre en el servidor.
// Quien procesa solo ve y toca lo que sus permisos le dejan: un colaborador procesa lo de su sede.
import type { SupabaseClient } from "@supabase/supabase-js";
import { moduloDe } from "../motores/registro";
import { comprasParaElProveedor, ultimaCompraPorProducto } from "../motores/planeacion/proveedor";
import { conNovedadesDeLaTabla, type NovedadDeLaTabla } from "../motores/nomina/novedades";
import type { CatalogoEntrada, DocumentoExistente, EntradaMotor, FuenteEntrada, LineaExistente, ParametroEntrada, ReglaEntrada, SedeEntrada } from "../motores/tipos";
import { aprobarPorPolitica, guardarReportes, guardarResultado, guardarSugerencias, type RegistroDeSugerencia } from "../nucleo/ciclo";
import type { Modelo } from "./modelo";
import type { Conector } from "../conector-wo/cliente";
import { leerExistencias } from "./existencias";
import { pendientesParaElMotor, sobrantesAprobados } from "./por-digitar";
import { egresosDeWo, leerEgresosDeWo } from "./egresos-wo";
import { prefijosConfigurados } from "./compras-wo";
import { gastosCausadosDeWo, PARAMETRO_PREFIJO_GASTOS } from "./gastos-wo";
import { sugerirRenglones } from "./sugerir";
import { centavos } from "../nucleo/dinero";
import { leerPartidas, partidasParaMotor } from "../nucleo/historico";
import { NOMBRE_MODULO } from "../nucleo/permisos";
import { revisarRecibos } from "./recibos";
import { revisarNoLlegados } from "./buzon/leer";
import { notasDeSoportes, procesarSoportesPendientes, soportesDelBuzon } from "./soportes/servicio";
import { cierreDelMes, leerVentasDeMesesAbiertos, mesesAbiertosDeCaja, ventasConTarjeta } from "./ventas";
import { hoy as hoyEnBogota } from "../nucleo/tiempo";
import { POR_HISTORIAL } from "../nucleo/sugerencias";
import { operaEl } from "../nucleo/sedes";

export type ResultadoDeProcesar =
  // `sugeridas`: cuántos de los propuestos traen una cuenta sugerida por el modelo. `aprobadosSolos`: cuántos cumplieron la política.
  | { ok: true; fuentes: number; propuestas: number; excepciones: number; sugeridas: number; sugeridasPorHistorial?: number; aprobadosSolos: number; avisos: string[]; notas: string[] }
  | { ok: false; mensaje: string };

const PAGINA = 1000;
const texto = (valor: unknown): string => (typeof valor === "string" ? valor : valor === null || valor === undefined ? "" : String(valor));
const objeto = (valor: unknown): Record<string, unknown> => (typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {});
const monto = (valor: unknown) => centavos(BigInt(typeof valor === "number" ? Math.round(valor) : texto(valor) || "0"));

// La API devuelve como máximo mil filas por consulta: se pide por páginas hasta agotar.
async function todas<T>(pagina: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: { code?: string } | null }>): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await pagina(desde, desde + PAGINA - 1);
    if (error) throw new Error(`No se pudo leer lo que el motor necesita (${error.code ?? "sin código"})`);
    filas.push(...(data ?? []));
    if ((data ?? []).length < PAGINA) return filas;
  }
}

// R30: cómo conoce World Office a un documento. La factura de compra, por el número que trajo; lo que salió de la
// plataforma, por su tipo, prefijo y número (el de la marca del concepto), con su id allá si ya lo tiene.
function numeroEnWo(d: Record<string, unknown>): string | null {
  const numero = texto(objeto(objeto(d.explicacion).datos).numero);
  if (texto(d.tipo_documento) === "FC" && numero !== "") return numero;
  if (d.numero === null || d.numero === undefined || texto(d.prefijo) === "") return null;
  const propio = `${texto(d.tipo_documento)} ${texto(d.prefijo)}-${texto(d.numero)}`;
  return texto(d.id_wo) !== "" ? `${propio} (id ${texto(d.id_wo)} en World Office)` : propio;
}

const COLUMNAS_DE_FUENTE = "id, sede_id, modulo, periodo, tipo, nombre, formato, contenido, ocurrencia, cargada_en";
const fuenteDe = (f: Record<string, unknown>): FuenteEntrada => ({
  id: texto(f.id), sede_id: f.sede_id === null ? null : texto(f.sede_id), modulo: texto(f.modulo), periodo: texto(f.periodo), tipo: texto(f.tipo), nombre: texto(f.nombre),
  formato: f.formato === "csv" || f.formato === "json" ? f.formato : "xml", contenido: texto(f.contenido), ocurrencia: Number(f.ocurrencia ?? 1), cargada_en: texto(f.cargada_en),
});

// `opciones.modelo`: el modelo de lenguaje al que se le piden sugerencias para los renglones sin regla. Sin él
// (nulo o ausente) no se llama a nadie: solo se reutilizan las sugerencias ya guardadas.
// Compras (R3): después del motor se revisan los recibos del bien de todas las compras con sede, aunque no haya
// fuentes nuevas: «Sin recibo del bien» depende del día. Lo hace quien revisa compras de todas las sedes; a quien no
// puede, no se le pide.
export async function procesarModulo(cliente: SupabaseClient, clave: string, filtro: { sede?: string } = {}, opciones: { modelo?: Modelo | null; hoy?: string; conector?: Conector | null } = {}): Promise<ResultadoDeProcesar> {
  if (clave === "conciliacion") return procesarConciliacionYCaja(cliente, filtro, opciones);
  // R8: con conector, inventarios lee la existencia de World Office de las sedes con World Office POS: su conteo se
  // compara contra ella. Sin conector (o sin esas sedes), contra la existencia teórica, como antes.
  if (clave === "inventarios" && opciones.conector) {
    const leidas = await leerExistencias(cliente, opciones.conector, opciones.hoy ?? hoyEnBogota());
    if (!leidas.ok) return { ok: false, mensaje: leidas.mensaje };
    // R35: lo que sigue por digitar en World Office se suma a esa existencia, para no proponer otra vez el sobrante.
    const porDigitar = pendientesParaElMotor(await sobrantesAprobados(cliente), leidas.existencias);
    return procesarFuentes(cliente, clave, filtro, opciones, {
      ...(leidas.existencias.length > 0 ? { existenciasDeWorldOffice: leidas.existencias } : {}), ...(porDigitar.length > 0 ? { porDigitar } : {}),
    });
  }
  // R30 (D128, 2e): con conector, egresos lee antes los CE que World Office ya tiene en los meses de los pagos: un pago
  // que ya está allá no se propone otra vez. Si World Office no responde, se propone como antes y se dice.
  if (clave === "egresos" && opciones.conector) {
    const leidos = await leerEgresosDeWo(cliente, opciones.conector);
    const resultado = await procesarFuentes(cliente, clave, filtro, opciones, leidos.ok ? { documentosDeWorldOffice: leidos.egresos } : {});
    return !resultado.ok || leidos.ok ? resultado : { ...resultado, avisos: [...resultado.avisos, leidos.mensaje] };
  }
  const resultado = await procesarFuentes(cliente, clave, filtro, opciones);
  if (!resultado.ok || clave !== "compras") return resultado;
  const { data: revisaTodas } = await cliente.rpc("tiene_permiso", { modulo: "compras", sede: null, accion: "aprobar" });
  if (revisaTodas !== true) return resultado;
  const recibos = await revisarRecibos(cliente, opciones.hoy);
  if (!recibos.ok) return { ...resultado, avisos: [...resultado.avisos, recibos.mensaje] };
  let conRecibos = resultado;
  if (recibos.abiertas > 0) {
    conRecibos = {
      ...resultado, excepciones: resultado.excepciones + recibos.abiertas,
      notas: [...resultado.notas, recibos.abiertas === 1 ? "1 compra necesita el recibo de su sede o llegó distinta a lo facturado." : `${recibos.abiertas} compras necesitan el recibo de su sede o llegaron distintas a lo facturado.`],
    };
  }
  // R4: las facturas del buzón que World Office todavía no causa, y las que ya causó (se cierran solas).
  const buzon = await revisarNoLlegados(cliente, opciones.hoy);
  if (!buzon.ok) return { ...conRecibos, avisos: [...conRecibos.avisos, buzon.mensaje] };
  const notas = [...conRecibos.notas];
  if (buzon.abiertas > 0) notas.push(buzon.abiertas === 1 ? "1 factura del buzón no llegó a World Office." : `${buzon.abiertas} facturas del buzón no llegaron a World Office.`);
  if (buzon.resueltas > 0) notas.push(buzon.resueltas === 1 ? "1 factura del buzón ya llegó a World Office: se cerró sola." : `${buzon.resueltas} facturas del buzón ya llegaron a World Office: se cerraron solas.`);
  // R5: los soportes del buzón pasan a la lista de soportes, y los que tienen tratamiento que sale por la API se
  // agrupan por semana (motores/soportes, función pura).
  const avisos = [...conRecibos.avisos];
  let propuestas = conRecibos.propuestas;
  let excepciones = conRecibos.excepciones + buzon.abiertas;
  const delBuzon = await soportesDelBuzon(cliente);
  if (!delBuzon.ok) avisos.push(delBuzon.mensaje);
  else {
    if (delBuzon.nuevos > 0) notas.push(delBuzon.nuevos === 1 ? "1 soporte del buzón quedó por completar." : `${delBuzon.nuevos} soportes del buzón quedaron por completar.`);
    if (delBuzon.llegaron > 0) notas.push(delBuzon.llegaron === 1 ? "1 factura pedida a un proveedor llegó al buzón: su soporte se cerró solo." : `${delBuzon.llegaron} facturas pedidas llegaron al buzón: sus soportes se cerraron solos.`);
  }
  const soportes = await procesarSoportesPendientes(cliente, opciones.hoy ? { hoy: opciones.hoy } : {});
  if (!soportes.ok) avisos.push(soportes.mensaje);
  else {
    notas.push(...notasDeSoportes(soportes));
    avisos.push(...soportes.avisos);
    propuestas += soportes.propuestas;
    excepciones += soportes.excepciones;
  }
  return { ...conRecibos, propuestas, excepciones, notas, avisos };
}

// R6: conciliación cruza las liquidaciones de datáfono con lo vendido con tarjeta, y arma el cierre de caja de cada mes
// abierto, aunque no haya archivos nuevos: «Caja sin cuadrar» depende del día. Las ventas del archivo de otro POS se
// pasan antes a ventas_pos (las de World Office POS las lee «Procesar», con el conector).
// R33: para la vista del extracto, lo que World Office causó y registró en los meses de los extractos por procesar:
// los gastos bancarios de su conciliación (NC generadas por World Office, con sus asientos) y los CE hechos a mano.
// Leer no gasta cupo. Sin conector o si World Office no responde, la vista lo dice y no inventa lo causado.
async function loQueConciliaWorldOffice(cliente: SupabaseClient, filtro: { sede?: string }, conector: Conector | null | undefined): Promise<Pick<EntradaMotor, "gastosDeWorldOffice" | "lecturaDeGastosDeWo" | "documentosDeWorldOffice" | "lecturaDeEgresosDeWo">> {
  let consulta = cliente.from("fuentes").select("periodo").eq("modulo", "conciliacion").eq("tipo", "extracto").eq("estado", "pendiente");
  if (filtro.sede) consulta = consulta.eq("sede_id", filtro.sede);
  const { data: pendientes, error } = await consulta.limit(500);
  if (error) return { lecturaDeGastosDeWo: "No se pudo saber de qué meses son los extractos por procesar: no se leyó lo que causó World Office." };
  const meses = [...new Set((pendientes ?? []).map((f) => texto(f.periodo)).filter((m) => /^\d{4}-\d{2}$/.test(m)))];
  if (meses.length === 0) return {};
  if (!conector) return { lecturaDeGastosDeWo: "Sin conexión con World Office: no se leyó lo que causó su conciliación del extracto." };
  const gastos = await gastosCausadosDeWo(conector, meses, { prefijos: await prefijosConfigurados(cliente, PARAMETRO_PREFIJO_GASTOS) });
  const { data: catalogo } = await cliente.from("catalogo_wo").select("codigo, id_wo").eq("tipo", "tercero").not("id_wo", "is", null).limit(5000);
  const egresos = await egresosDeWo(conector, new Map((catalogo ?? []).map((c) => [texto(c.id_wo), texto(c.codigo)])), meses);
  return {
    ...(gastos.ok ? { gastosDeWorldOffice: gastos.gastos } : { lecturaDeGastosDeWo: gastos.mensaje }),
    // Sin los CE de World Office, la vista lo dice en su nota (lecturaDeEgresosDeWo) en vez de callarlo.
    ...(egresos.ok ? { documentosDeWorldOffice: egresos.egresos } : { lecturaDeEgresosDeWo: "World Office no dejó leer sus comprobantes de egreso: un pago registrado a mano allá queda «Sin cruzar»." }),
  };
}

async function procesarConciliacionYCaja(cliente: SupabaseClient, filtro: { sede?: string }, opciones: { modelo?: Modelo | null; hoy?: string; conector?: Conector | null }): Promise<ResultadoDeProcesar> {
  const delArchivo = await leerVentasDeMesesAbiertos(cliente, null);
  const meses = await mesesAbiertosDeCaja(cliente);
  const conTarjeta = (await Promise.all(meses.map((m) => ventasConTarjeta(cliente, m)))).flat();
  // R31: las facturas que World Office causó, para que una compra de la tarjeta cuya factura sigue en «Necesita
  // atención» de Compras no se tome por «sin factura». Con la sesión de quien procesa.
  let comprasDeWorldOffice: EntradaMotor["comprasDeWorldOffice"] = [];
  try {
    const leidas = await todas<Record<string, unknown>>((d, h) => cliente.from("compras_wo").select("id_wo, fecha, proveedor, prefijo_externo, numero_externo, valor_total_centavos").eq("tipo", "FC").order("id_wo").range(d, h));
    comprasDeWorldOffice = leidas.map((c) => ({ numero: `${texto(c.prefijo_externo)}-${texto(c.numero_externo)}`, nit: texto(c.proveedor), fecha: texto(c.fecha).slice(0, 10), total: monto(c.valor_total_centavos) }));
  } catch {
    comprasDeWorldOffice = [];
  }
  // R32: los créditos dados de alta y los meses cerrados de conciliación. Con la sesión de quien procesa: quien no ve
  // conciliación en toda la empresa no ve los créditos, y tampoco la tabla del banco (migración 127).
  const [{ data: deAlta }, { data: cerrados }] = await Promise.all([
    cliente.from("creditos").select("numero, banco, sede_id, valor_centavos, tasa_mensual, plazo, desembolso").order("numero").limit(200),
    cliente.from("periodos").select("sede_id, mes").eq("modulo", "conciliacion").eq("estado", "cerrado").limit(2000),
  ]);
  const creditos: EntradaMotor["creditos"] = (deAlta ?? []).map((c) => ({
    numero: texto(c.numero), banco: texto(c.banco), sede_id: texto(c.sede_id), valor: monto(c.valor_centavos), tasa_mensual: texto(c.tasa_mensual), plazo: Number(c.plazo), desembolso: texto(c.desembolso).slice(0, 10),
  }));
  const periodosCerrados = (cerrados ?? []).map((p) => ({ sede_id: texto(p.sede_id), mes: texto(p.mes) }));
  const deWorldOffice = await loQueConciliaWorldOffice(cliente, filtro, opciones.conector);
  const resultado = await procesarFuentes(cliente, "conciliacion", filtro, opciones, { ventasConTarjeta: conTarjeta, comprasDeWorldOffice, creditos, periodosCerrados, ...deWorldOffice });
  if (!resultado.ok) return resultado;
  const avisos = [...resultado.avisos, ...(delArchivo.ok ? [] : [delArchivo.mensaje])];
  const notas = [...resultado.notas];
  let excepciones = resultado.excepciones;
  const dia = opciones.hoy ?? hoyEnBogota();
  for (const mes of meses) {
    const caja = await cierreDelMes(cliente, mes, dia);
    const deLaSede = (sede: string | null): boolean => !filtro.sede || sede === filtro.sede;
    const reportes = caja.reportes.filter((x) => deLaSede(x.sede_id));
    const abiertas = caja.excepciones.filter((x) => deLaSede(x.sede_id));
    if (reportes.length === 0 && abiertas.length === 0) continue;
    const guardado = await guardarResultado(cliente, "conciliacion", { propuestas: [], excepciones: abiertas });
    if (!guardado.ok) {
      avisos.push(`No se pudo guardar el cierre de caja de ${mes}: ${guardado.mensaje}`);
      continue;
    }
    excepciones += guardado.guardado.excepciones;
    const guardados = await guardarReportes(cliente, "conciliacion", reportes);
    if (!guardados.ok) avisos.push(`No se pudo guardar el cierre de caja de ${mes}: ${guardados.mensaje}`);
    const sedes = [...new Set(reportes.map((x) => x.sede_id).filter((x): x is string => x !== null))];
    const { data: cerradas } = await cliente.rpc("caja_cerrar_resueltas", { p_periodo: mes, p_sedes: sedes, p_vigentes: abiertas.map((x) => x.llave) });
    if (reportes.length > 0) notas.push(`Cierre de caja diario: quedó para ${reportes.length === 1 ? "1 sede" : `${reportes.length} sedes`}, en la pestaña «Por revisar».`);
    if (Number(cerradas ?? 0) > 0) notas.push(Number(cerradas) === 1 ? "1 pendiente de caja se cerró solo." : `${Number(cerradas)} pendientes de caja se cerraron solos.`);
  }
  return { ...resultado, excepciones, notas, avisos };
}

async function procesarFuentes(cliente: SupabaseClient, clave: string, filtro: { sede?: string }, opciones: { modelo?: Modelo | null; hoy?: string }, extra: Partial<EntradaMotor> = {}): Promise<ResultadoDeProcesar> {
  const modulo = moduloDe(clave);
  if (!modulo) return { ok: false, mensaje: "Ese módulo todavía no procesa fuentes." };
  const lee = modulo.lee ?? [];

  try {
    // Un módulo sin archivos propios (planeación) lee los de otro, estén procesados o no, y nunca les cambia el estado.
    const prestadas = modulo.fuentesDe;
    if (prestadas) {
      const { data: loVe, error } = await cliente.rpc("tiene_permiso", { modulo: clave, sede: null, accion: "ver" });
      if (error || loVe !== true) return { ok: false, mensaje: `Tu usuario no tiene permiso sobre ${NOMBRE_MODULO[modulo.clave]}.` };
    }
    const pendientes = await todas<Record<string, unknown>>((desde, hasta) => {
      let consulta = cliente.from("fuentes").select(COLUMNAS_DE_FUENTE).eq("modulo", prestadas ?? clave);
      // Solo los tipos que el módulo declara: los soportes del buzón (R4) esperan a R5 aunque sean de compras.
      if (!prestadas) consulta = consulta.eq("estado", "pendiente").in("tipo", modulo.fuentes.map((f) => f.tipo));
      // Con sede, también lo que es de toda la empresa (las recetas). Lo leído de World Office (R2) es de toda la
      // empresa: la sede la decide el motor, así que no se filtra por ella.
      if (filtro.sede && !modulo.leeDeWorldOffice) consulta = prestadas ? consulta.or(`sede_id.eq.${filtro.sede},sede_id.is.null`) : consulta.eq("sede_id", filtro.sede);
      return consulta.order("cargada_en").order("id").range(desde, hasta);
    });
    const vacio: ResultadoDeProcesar = { ok: true, fuentes: 0, propuestas: 0, excepciones: 0, sugeridas: 0, aprobadosSolos: 0, avisos: [], notas: [] };
    // R30: egresos corre aunque no haya archivos nuevos: un anticipo se cruza cuando llega su factura. Si quien procesa no
    // puede cruzar contra todo, sin archivos no hay nada que decirle.
    const sinArchivos = pendientes.length === 0;
    if (sinArchivos && !modulo.procesaSinFuentes) return vacio;

    // Un módulo que cruza contra los documentos de otro necesita verlos completos y al día: quien no los ve
    // cruzaría contra nada, y lo que el otro módulo no ha procesado todavía no existe como documento.
    for (const otro of lee) {
      const { data: losVe, error } = await cliente.rpc("tiene_permiso", { modulo: otro, sede: null, accion: "aprobar" });
      if (error || losVe !== true) {
        if (sinArchivos) return vacio;
        return { ok: false, mensaje: `${NOMBRE_MODULO[modulo.clave]} cruza contra los documentos de ${NOMBRE_MODULO[otro]} de todas las sedes, y tu usuario no los ve completos. Lo procesa quien revisa ${NOMBRE_MODULO[otro]}: el contador.` };
      }
      // Solo lo que ese módulo procesa: los soportes del buzón (R4) esperan a R5 y no frenan a nadie.
      const tiposDelOtro = (moduloDe(otro)?.fuentes ?? []).map((f) => f.tipo);
      const { count, error: errorAlContar } = await cliente.from("fuentes").select("id", { count: "exact", head: true }).eq("modulo", otro).eq("estado", "pendiente").in("tipo", tiposDelOtro);
      if (errorAlContar) throw new Error(`No se pudo leer lo que el motor necesita (${errorAlContar.code ?? "sin código"})`);
      if ((count ?? 0) > 0) {
        if (sinArchivos) return vacio;
        return { ok: false, mensaje: `Primero procesa ${NOMBRE_MODULO[otro]}: tiene ${count === 1 ? "1 archivo" : `${count} archivos`} sin procesar, y ${NOMBRE_MODULO[modulo.clave]} cruza contra sus documentos.` };
      }
      // R2: lo que viene de World Office tiene que estar leído; sin eso no hay contra qué cruzar.
      if (moduloDe(otro)?.leeDeWorldOffice) {
        const { count: leidas, error: alLeer } = await cliente.from("compras_wo").select("id_wo", { count: "exact", head: true }).neq("periodo", "").not("fuente_id", "is", null);
        if (alLeer) throw new Error(`No se pudo leer lo que el motor necesita (${alLeer.code ?? "sin código"})`);
        if ((leidas ?? 0) === 0) {
          if (sinArchivos) return vacio;
          return { ok: false, mensaje: `Primero procesa ${NOMBRE_MODULO[otro]}: todavía no se leyeron de World Office las compras que causó, y ${NOMBRE_MODULO[modulo.clave]} cruza contra ellas.` };
        }
      }
    }

    const [sedes, municipios, catalogo, reglas, parametros, existentesPropios, contexto, notasDeTarjeta, facturasParaLaTarjeta] = await Promise.all([
      todas<Record<string, unknown>>((d, h) => cliente.from("sedes").select("id, nombre, centro_costo_wo, bodega_wo, codigo_municipio, cerrada_desde, tiene_aviso").order("id").range(d, h)),
      // R27: los cambios de municipio de cada sede, desde el día 1 de un mes (el ICA usa el que rige en cada fecha).
      todas<Record<string, unknown>>((d, h) => cliente.from("sedes_municipios").select("sede_id, desde, codigo_municipio").order("sede_id").order("desde").range(d, h)),
      todas<Record<string, unknown>>((d, h) => cliente.from("catalogo_wo").select("tipo, codigo, nombre, datos").order("id").range(d, h)),
      todas<Record<string, unknown>>((d, h) => cliente.from("reglas").select("id, modulo, condicion, resultado, confirmaciones").eq("modulo", clave).eq("activa", true).order("creada_en").order("id").range(d, h)),
      todas<Record<string, unknown>>((d, h) => cliente.from("parametros").select("clave, valor, unidad, vigente_desde, estado, fuente").order("id").range(d, h)),
      // Lo descartado libera su llave de origen: no cuenta como ya propuesto.
      todas<Record<string, unknown>>((d, h) => cliente.from("documentos").select("id, modulo, sede_id, fecha, tercero, total_centavos, llave_origen, estado, tipo_documento, explicacion, prefijo, numero, id_wo").in("modulo", [clave, ...lee]).neq("estado", "descartado").order("fecha").order("id").range(d, h)),
      // Lo que el mismo módulo ya procesó antes, solo para los motores que lo piden.
      modulo.usaContexto
        ? todas<Record<string, unknown>>((d, h) => {
          let consulta = cliente.from("fuentes").select(COLUMNAS_DE_FUENTE).eq("modulo", clave).neq("estado", "pendiente");
          // Con sede, también lo que es de toda la empresa (las recetas de inventarios).
          if (filtro.sede) consulta = consulta.or(`sede_id.eq.${filtro.sede},sede_id.is.null`);
          return consulta.order("cargada_en").order("id").range(d, h);
        })
        : Promise.resolve([] as Record<string, unknown>[]),
      // R31: egresos ve también las notas de la tarjeta de crédito (de conciliación): lo que pagó la tarjeta no se le
      // paga otra vez al proveedor. No va en `lee`, que pediría conciliación procesada antes (y conciliación lee egresos).
      clave === "egresos"
        ? todas<Record<string, unknown>>((d, h) => cliente.from("documentos").select("id, modulo, sede_id, fecha, tercero, total_centavos, llave_origen, estado, tipo_documento, explicacion, prefijo, numero, id_wo").eq("modulo", "conciliacion").eq("tipo_documento", "CC").eq("explicacion->datos->>tipo", "tarjeta_credito").neq("estado", "descartado").order("fecha").order("id").range(d, h))
        : Promise.resolve([] as Record<string, unknown>[]),
      // R31: conciliación lee las facturas de compra (y sus notas crédito) solo si hay un extracto de la tarjeta por
      // procesar: así el datáfono y la caja no esperan a Compras ni piden verlo todo.
      clave === "conciliacion" && pendientes.some((f) => texto(f.tipo) === "extracto_tarjeta")
        ? todas<Record<string, unknown>>((d, h) => cliente.from("documentos").select("id, modulo, sede_id, fecha, tercero, total_centavos, llave_origen, estado, tipo_documento, explicacion, prefijo, numero, id_wo").eq("modulo", "compras").in("tipo_documento", ["FC", "NC"]).neq("estado", "descartado").order("fecha").order("id").range(d, h))
        : Promise.resolve([] as Record<string, unknown>[]),
    ]);
    const existentes = [...existentesPropios, ...notasDeTarjeta, ...facturasParaLaTarjeta];

    // Las líneas de los documentos de los otros módulos: de ahí sale, por ejemplo, el neto por pagar de una factura.
    const lineasDe = new Map<string, LineaExistente[]>();
    if (lee.length > 0) {
      // R30: y las de los anticipos del propio módulo: de ahí sale la cuenta que debitó cada uno.
      const esAnticipo = (d: Record<string, unknown>): boolean => objeto(d.explicacion).anticipo_pendiente !== undefined || objeto(objeto(d.explicacion).datos).anticipo_pendiente !== undefined;
      const deOtros = existentes.filter((d) => texto(d.modulo) !== clave || esAnticipo(d)).map((d) => texto(d.id));
      for (let k = 0; k < deOtros.length; k += 100) {
        const grupo = deOtros.slice(k, k + 100);
        const lineas = await todas<Record<string, unknown>>((d, h) => cliente.from("lineas").select("documento_id, cuenta, tercero, debito_centavos, credito_centavos").in("documento_id", grupo).order("documento_id").order("orden").range(d, h));
        for (const l of lineas) {
          const lista = lineasDe.get(texto(l.documento_id)) ?? [];
          lista.push({ cuenta: texto(l.cuenta), tercero: l.tercero === null ? null : texto(l.tercero), debito: monto(l.debito_centavos), credito: monto(l.credito_centavos) });
          lineasDe.set(texto(l.documento_id), lista);
        }
      }
    }

    const municipiosDe = new Map<string, { desde: string; codigo_municipio: string }[]>();
    for (const m of municipios) {
      const lista = municipiosDe.get(texto(m.sede_id)) ?? [];
      lista.push({ desde: texto(m.desde).slice(0, 10), codigo_municipio: texto(m.codigo_municipio) });
      municipiosDe.set(texto(m.sede_id), lista);
    }

    const diaDeHoy = opciones.hoy ?? hoyEnBogota();
    const entrada: EntradaMotor = {
      fuentes: pendientes.map(fuenteDe),
      // R27: una sede que dejó de operar no sale en la planeación desde esa fecha (hoy en Bogotá). Los demás módulos
      // la siguen recibiendo: su historia se sigue procesando.
      sedes: sedes.filter((s) => clave !== "planeacion" || operaEl(s.cerrada_desde == null ? null : texto(s.cerrada_desde).slice(0, 10), diaDeHoy)).map((s): SedeEntrada => ({ id: texto(s.id), nombre: texto(s.nombre), centro_costo_wo: texto(s.centro_costo_wo), bodega_wo: texto(s.bodega_wo), codigo_municipio: texto(s.codigo_municipio), municipios: municipiosDe.get(texto(s.id)) ?? [], tiene_aviso: s.tiene_aviso === true })),
      catalogo: catalogo.map((c): CatalogoEntrada => ({ tipo: texto(c.tipo), codigo: texto(c.codigo), nombre: texto(c.nombre), datos: objeto(c.datos) })),
      reglas: reglas.map((r): ReglaEntrada => ({ id: texto(r.id), modulo: texto(r.modulo), condicion: objeto(r.condicion), resultado: objeto(r.resultado), confirmaciones: Number(r.confirmaciones ?? 0) })),
      parametros: parametros.map((p): ParametroEntrada => ({ clave: texto(p.clave), valor: texto(p.valor), unidad: texto(p.unidad), vigente_desde: texto(p.vigente_desde), estado: p.estado === "verificado" ? "verificado" : "supuesto", fuente: texto(p.fuente) })),
      existentes: existentes.map((d): DocumentoExistente => ({
        llave_origen: texto(d.llave_origen), estado: texto(d.estado), tipo_documento: texto(d.tipo_documento), explicacion: objeto(d.explicacion),
        modulo: texto(d.modulo), sede_id: texto(d.sede_id), fecha: texto(d.fecha), tercero: d.tercero === null ? null : texto(d.tercero), total: monto(d.total_centavos),
        lineas: lineasDe.get(texto(d.id)) ?? [],
        numero_wo: numeroEnWo(d),
      })),
      ...(modulo.usaContexto ? { contexto: contexto.map(fuenteDe) } : {}),
      ...extra,
    };
    // R40: impuestos lee también el auxiliar por cuenta de World Office (de toda la empresa) para conciliar la retención
    // de ICA practicada a proveedores. Lo lee como contexto: no le cambia el estado, como a los archivos prestados.
    if (clave === "impuestos") {
      const auxiliares = await todas<Record<string, unknown>>((d, h) => cliente.from("fuentes").select(COLUMNAS_DE_FUENTE).eq("modulo", "impuestos").eq("tipo", "auxiliar_cuenta").order("cargada_en").order("id").range(d, h));
      entrada.contexto = [...(entrada.contexto ?? []), ...auxiliares.map(fuenteDe)];
    }
    // Las facturas abiertas al corte de la migración, del archivo histórico (B9). Se leen con la sesión de quien
    // procesa: quien no ve el módulo de migración cruza sin ellas.
    if (modulo.usaPartidasAbiertas) {
      const { data: exportacion } = await cliente.from("fuentes").select("contenido").eq("modulo", "migracion").eq("tipo", "historico_partidas_abiertas").order("cargada_en", { ascending: false }).limit(1);
      const contenido = texto(exportacion?.[0]?.contenido);
      if (contenido !== "") {
        // R42: con el contrato de R23; la sede sale del centro de costo de la partida.
        const leidas = leerPartidas(contenido);
        entrada.partidasAbiertas = leidas.legible ? partidasParaMotor(leidas.partidas, entrada.sedes) : [];
      }
    }

    // El historial de compras (R2): lo que personas aprobaron, con la sede que le quedó a cada compra leída.
    if (modulo.usaHistorial) {
      const revisadas = await todas<Record<string, unknown>>((d, h) => cliente.from("compras_wo").select("proveedor, fecha, sede_id, datos").not("revisada_por", "is", null).order("fecha").order("id_wo").range(d, h));
      entrada.historial = revisadas.flatMap((c) => {
        const renglones = objeto(c.datos).renglones;
        return (Array.isArray(renglones) ? renglones : []).map((r: Record<string, unknown>) => ({
          proveedor: texto(c.proveedor), producto: texto(r.producto), descripcion: texto(r.descripcion), sede_id: texto(c.sede_id),
          cantidad: texto(r.cantidad), valor_unitario: texto(r.valor_unitario), fecha: texto(c.fecha),
        }));
      });
    }

    // R19 (N7): nómina lee también las novedades que el contador incluyó en la plataforma, como filas de su archivo de
    // novedades (motores/nomina/novedades.ts). La fórmula no cambia; con la sesión de quien procesa (la base filtra).
    if (clave === "nomina") {
      const periodos = [...new Set(entrada.fuentes.map((f) => f.periodo))];
      const incluidas = periodos.length === 0 ? [] : await todas<Record<string, unknown>>((d, h) => cliente.from("novedades_nomina").select("id, sede_id, periodo, empleado, tipo, fecha, minutos, dias, jornada").eq("estado", "incluida").in("periodo", periodos).order("fecha").order("id").range(d, h));
      const conTabla = conNovedadesDeLaTabla(entrada.fuentes, entrada.contexto ?? [], incluidas.map((n): NovedadDeLaTabla => ({
        id: texto(n.id), sede_id: texto(n.sede_id), periodo: texto(n.periodo), empleado: texto(n.empleado), tipo: texto(n.tipo), fecha: texto(n.fecha),
        minutos: n.minutos === null || n.minutos === undefined ? null : Number(n.minutos), dias: n.dias === null || n.dias === undefined ? null : texto(n.dias),
        jornada: n.jornada === null || n.jornada === undefined ? null : texto(n.jornada), // R37: de noche, extra o recargo nocturno
      })));
      entrada.fuentes = conTabla.fuentes;
      entrada.contexto = conTabla.contexto;
    }

    // R34: inventarios lee los conteos de aseo y empaques de los meses ya trabajados (conteos_inventario): lo que había al
    // empezar el mes y el consumo de los meses anteriores. Con la sesión de quien procesa (la base filtra por sede).
    if (clave === "inventarios" || clave === "planeacion") {
      const anteriores = await todas<Record<string, unknown>>((d, h) => cliente.from("conteos_inventario").select("sede_id, periodo, fecha, producto, cantidad_milesimas, entradas_milesimas").in("clase", ["aseo", "empaque"]).order("sede_id").order("fecha").order("producto").range(d, h));
      entrada.conteosAnteriores = anteriores.map((c) => ({
        sede_id: texto(c.sede_id), periodo: texto(c.periodo), fecha: texto(c.fecha).slice(0, 10), producto: texto(c.producto),
        cantidad_milesimas: texto(c.cantidad_milesimas), entradas_milesimas: c.entradas_milesimas === null || c.entradas_milesimas === undefined ? null : texto(c.entradas_milesimas),
      }));
    }

    // R36: planeación lee la última compra de cada producto por sede, para sugerir a qué proveedor pedir. Con la sesión de
    // quien procesa (la base filtra). D152 (B): también las que nadie ha revisado, con la sede de su bodega o su centro de
    // costo (comprasParaElProveedor); solo para el proveedor. Al motor llega una por sede y producto.
    if (clave === "planeacion") {
      const compras = await todas<Record<string, unknown>>((d, h) => cliente.from("compras_wo").select("proveedor, fecha, sede_id, datos").order("fecha").order("id_wo").range(d, h));
      const ultimas = ultimaCompraPorProducto(comprasParaElProveedor(compras.map((c) => {
        const renglones = objeto(c.datos).renglones;
        return {
          sede_id: c.sede_id === null || c.sede_id === undefined ? null : texto(c.sede_id), fecha: texto(c.fecha), proveedor: texto(c.proveedor),
          renglones: (Array.isArray(renglones) ? renglones : []).map((r: Record<string, unknown>) => ({ producto: texto(r.producto), bodega: texto(r.bodega), centro_costo: texto(r.centro_costo) })),
        };
      }), entrada.sedes));
      entrada.ultimasCompras = [...ultimas.values()];
    }

    let resultado = modulo.procesar(entrada);
    // Renglones sin regla: el servidor pide una sugerencia (o reutiliza una guardada), la valida contra el
    // esquema y el catálogo, y el motor corre otra vez con las que pasaron. El motor sigue sin llamar a nadie.
    let registro: RegistroDeSugerencia[] = [];
    if ((resultado.porSugerir ?? []).length > 0) {
      const sugeridos = await sugerirRenglones(cliente, opciones.modelo ?? null, resultado.porSugerir ?? [], entrada.catalogo, entrada.sedes);
      registro = sugeridos.registro;
      if (sugeridos.sugerencias.length > 0) resultado = modulo.procesar({ ...entrada, sugerencias: sugeridos.sugerencias });
    }
    // Lo que sale de archivos prestados no nombra el archivo: el estado de una fuente solo lo cambia su módulo.
    if (prestadas) {
      for (const propuesta of resultado.propuestas) propuesta.fuente_id = null;
      for (const excepcion of resultado.excepciones) excepcion.fuente_id = "";
    }
    const guardado = await guardarResultado(cliente, clave, resultado);
    if (!guardado.ok) return { ok: false, mensaje: guardado.mensaje };
    // R30: lo de egresos que no sale de un archivo es el cruce de un anticipo; la base lo nombra «Una fuente».
    if (clave === "egresos") guardado.guardado.avisos = guardado.guardado.avisos.map((a) => a.replace(/^Una fuente no se propuso:/, "El cruce de un anticipo no se propuso:"));
    const reportes = resultado.reportes ?? [];
    const reportesGuardados = await guardarReportes(cliente, clave, reportes);
    if (!reportesGuardados.ok) return { ok: false, mensaje: `No se pudo guardar el reporte: ${reportesGuardados.mensaje}` };
    // Cada sugerencia queda guardada con su modelo, su petición, sus candidatos y su respuesta.
    const sugerenciasGuardadas = await guardarSugerencias(cliente, clave, registro);
    if (!sugerenciasGuardadas.ok) guardado.guardado.avisos.push("No se pudo guardar el registro de las sugerencias del modelo.");
    const conSugerencia = resultado.propuestas.filter((p) => (p.explicacion.sugerencias ?? []).length > 0);
    const sugeridas = conSugerencia.length;
    // R9: las que sugirió solo el historial de lo aprobado (un script), y no un modelo.
    const sugeridasPorHistorial = conSugerencia.filter((p) => (p.explicacion.sugerencias ?? []).every((s) => s.modelo === POR_HISTORIAL)).length;
    // Lo que cumple la política activa del módulo se aprueba solo; lo decide la base.
    const solos = guardado.guardado.propuestas > 0 ? await aprobarPorPolitica(cliente, clave) : { aprobados: [] };

    // Un archivo puede no dejar ni documento ni excepción (todo lo suyo ya estaba propuesto, o todo quedó
    // conciliado): también queda procesado. Los que sí dejaron algo los marca el ciclo, y aquí no se tocan.
    const conSalida = new Set([...resultado.propuestas.map((p) => p.fuente_id), ...resultado.excepciones.map((x) => x.fuente_id)]);
    const ids = prestadas ? [] : pendientes.map((f) => texto(f.id)).filter((id) => !conSalida.has(id));
    for (let k = 0; k < ids.length; k += 100) {
      const { error } = await cliente.from("fuentes").update({ estado: "procesada", procesada_en: new Date().toISOString() }).in("id", ids.slice(k, k + 100)).eq("estado", "pendiente");
      if (error) guardado.guardado.avisos.push("Algún archivo quedó «recibido, sin procesar» aunque ya se leyó: procésalo otra vez.");
    }

    const nota = resultado.reporte && modulo.resumenDeReporte ? modulo.resumenDeReporte(resultado.reporte) : "";
    // Lo que se guardó como reporte, dicho en una frase: qué es y dónde se ve.
    // R33: el extracto y sus gastos bancarios salen juntos, por sede: se dicen en una frase.
    const juntos = ["Extracto del banco", "Gastos bancarios"];
    const sedesDe = (titulo: string): string => [...new Set(reportes.filter((r) => r.titulo === titulo).map((r) => r.sede_id))].sort().join(",");
    const enUna = juntos.every((t) => reportes.some((r) => r.titulo === t)) && sedesDe(juntos[0] ?? "") === sedesDe(juntos[1] ?? "");
    const titulos = [...new Set(reportes.map((r) => r.titulo))].filter((t) => !enUna || t !== juntos[1]);
    const notaDeReportes = titulos.map((titulo) => {
      if (enUna && titulo === juntos[0]) {
        const cuantas = sedesDe(titulo).split(",").length;
        return `${juntos.join(" y ")}: quedaron ${cuantas === 1 ? "para 1 sede" : `para ${cuantas} sedes`}, en la pestaña «Por revisar».`;
      }
      // R33: un mismo reporte puede salir para varios meses de una sede: se cuentan sedes, no reportes.
      const cuantos = new Set(reportes.filter((r) => r.titulo === titulo).map((r) => r.sede_id)).size;
      // R31: el de la tarjeta es de toda la empresa.
      if (reportes.every((r) => r.titulo !== titulo || r.sede_id === null)) return `${titulo}: quedó para toda la empresa, en la pestaña «Por revisar».`;
      return `${titulo}: quedó ${cuantos === 1 ? "para 1 sede" : `para ${cuantos} sedes`}, en la pestaña «Por revisar».`;
    });
    return { ok: true, fuentes: pendientes.length, ...guardado.guardado, sugeridas, sugeridasPorHistorial, aprobadosSolos: solos.aprobados.length, notas: [...(nota === "" ? [] : [nota]), ...notaDeReportes] };
  } catch (error) {
    return { ok: false, mensaje: error instanceof Error ? error.message : "No se pudo procesar." };
  }
}
