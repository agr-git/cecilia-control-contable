// Ciclo del documento: las únicas funciones de la aplicación que cambian el estado de un documento.
// Ninguna pantalla cambia un estado directamente: todas pasan por aquí.
// Cada función corre con la identidad de quien la llama (su cliente de Supabase, con su sesión) y delega en
// una función `ciclo_*` de la base (supabase/migrations/30_columna.sql), que valida permiso, estado, cuadre y
// periodo abierto, y deja bitácora en la misma transacción. La base rechaza además cualquier transición que
// no esté en la tabla de docs/tecnico.md, venga de donde venga.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Conector, ResultadoEnvio } from "../conector-wo/cliente";
import { armarSalida, SinCambiosEnWo, SinRutaEnWo, type IdsDeWo } from "../conector-wo/cuerpos";
import { esquemaSalida, type Salida } from "../conector-wo/esquemas";
import { FRASE_SIN_CUPO } from "../conector-wo/frases";
import { FAMILIA_DE } from "../conector-wo/rutas";
import type { ResultadoMotor } from "../motores/tipos";
import { compararConWorldOffice } from "./divergencia";
import { esperaAntesDeEnviar } from "./deshacer";
import { CAMPOS_DE_SOPORTE } from "./palabras";
import { decidirReintento, ESPERA_BASE_MS, TOPE_DE_INTENTOS } from "./reintentos";

// SUPUESTO: el identificador de la empresa en World Office. No se conoce; ver docs/contrato-wo.md.
export const ID_EMPRESA_WO = 1;

export type Resultado = { ok: true } | { ok: false; mensaje: string; codigo?: string };

interface ErrorDeBase {
  code?: string;
  message?: string;
}

// Los mensajes de las funciones del ciclo ya están escritos para la pantalla. Los de Postgres, no.
export function mensajeDe(error: ErrorDeBase | null): string {
  if (!error) return "No se pudo completar la acción.";
  const propio = /^CC\d{3}$/.test(error.code ?? "") || error.code === "P0001";
  const dePostgres = /permission denied|row-level security|violates/i.test(error.message ?? "");
  if (propio && error.message) return error.message;
  if (error.code === "42501") return error.message && !dePostgres ? error.message : "No tienes permiso para hacer eso.";
  return `No se pudo completar la acción (${error.code ?? "sin código"}).`;
}

const resultadoDe = (error: ErrorDeBase | null): Resultado => (error ? { ok: false, mensaje: mensajeDe(error), ...(error.code ? { codigo: error.code } : {}) } : { ok: true });

function enGrupos<T>(lista: readonly T[], tamano: number): T[][] {
  const grupos: T[][] = [];
  for (let k = 0; k < lista.length; k += tamano) grupos.push(lista.slice(k, k + tamano));
  return grupos;
}

const texto = (valor: unknown): string => (typeof valor === "string" ? valor : valor === null || valor === undefined ? "" : String(valor));
const entero = (valor: unknown): bigint => BigInt(typeof valor === "number" ? Math.round(valor) : texto(valor) || "0");

// ---------------------------------------------------------------------------------------------
// De la fuente al documento por revisar
// ---------------------------------------------------------------------------------------------

export interface ResultadoDeGuardar {
  propuestas: number;
  excepciones: number;
  avisos: string[];
}

// Guarda lo que devolvió un motor: documentos por revisar, excepciones y el estado de cada fuente.
export async function guardarResultado(cliente: SupabaseClient, modulo: string, resultado: ResultadoMotor): Promise<{ ok: true; guardado: ResultadoDeGuardar } | { ok: false; mensaje: string }> {
  const propuestas = resultado.propuestas.map((p) => ({
    sede_id: p.sede_id, periodo: p.periodo, fecha: p.fecha, clase: p.clase, tipo_documento: p.tipo_documento, tercero: p.tercero,
    llave_origen: p.llave_origen, fuente_id: p.fuente_id, regla_id: p.regla_id, explicacion: p.explicacion, total_centavos: p.total.toString(),
    lineas: p.lineas.map((l) => ({
      cuenta: l.cuenta, tercero: l.tercero, centro_costo: l.centro_costo, descripcion: l.descripcion,
      debito_centavos: l.debito.toString(), credito_centavos: l.credito.toString(), explicacion: l.explicacion,
    })),
  }));
  const { data, error } = await cliente.rpc("ciclo_guardar_resultado", { p_modulo: modulo, p_propuestas: propuestas, p_excepciones: resultado.excepciones });
  if (error) return { ok: false, mensaje: mensajeDe(error) };
  const d = (data ?? {}) as { propuestas?: number; excepciones?: number; avisos?: unknown };
  return { ok: true, guardado: { propuestas: d.propuestas ?? 0, excepciones: d.excepciones ?? 0, avisos: Array.isArray(d.avisos) ? d.avisos.map(texto) : [] } };
}

// Guarda los reportes de un motor (lo que no es un asiento: la sugerencia de compra, la comparación del
// inventario). Cada uno reemplaza al del mismo módulo, sede, mes y título (R32, migración 139). No pasan por la bandeja ni por la cola.
export async function guardarReportes(cliente: SupabaseClient, modulo: string, reportes: NonNullable<ResultadoMotor["reportes"]>): Promise<Resultado> {
  if (reportes.length === 0) return { ok: true };
  const { error } = await cliente.rpc("ciclo_guardar_reportes", { p_modulo: modulo, p_reportes: reportes });
  return resultadoDe(error);
}

// ---------------------------------------------------------------------------------------------
// Aprobar y encolar
// ---------------------------------------------------------------------------------------------

export interface ResultadoDeLote {
  aprobados: string[];
  // Con código cuando lo hay: SIN_RUTA_EN_WO (no tiene ruta en la API) y CC012 (sin cupo) quedan aprobados.
  fallidos: { id: string; motivo: string; codigo?: string }[];
  // R2: compras causadas por World Office que se aprobaron sin cambios y quedaron allá, sin cola ni cupo.
  revisados?: string[];
  // Con ventana para deshacer (fase 3, decisión 0004): el lote que se deshace y hasta cuándo, en hora de la base.
  lote?: string;
  hasta?: string;
}

export interface OpcionesDeAprobar {
  // Segundos en que la aprobación se puede deshacer (1 a 10). Mientras corren, nada de lo aprobado entra a la
  // cola: lo impide la base. Sin ventana, lo aprobado entra a la cola enseguida, como siempre.
  deshacerSegundos?: number;
}

// El concepto del documento, con lo que la explicación ya dice: «Factura LP-1042 · Carnes La Pradera S.A.S.».
function conceptoDe(doc: { tipo_documento: string; prefijo: string; numero: number; explicacion: unknown }): string {
  const campos = (doc.explicacion as { campos?: { campo?: string; valor?: string }[] } | null)?.campos ?? [];
  // El soporte es la factura, el pago, el movimiento del extracto o la liquidación (nucleo/palabras.ts).
  const soporte = campos.find((c) => (CAMPOS_DE_SOPORTE as readonly string[]).includes(texto(c.campo)));
  const tercero = campos.find((c) => c.campo === "Proveedor");
  const partes = [soporte ? `${texto(soporte.campo)} ${texto(soporte.valor)}` : `${doc.tipo_documento} ${doc.prefijo}-${doc.numero}`, tercero ? texto(tercero.valor) : ""];
  return partes.filter((p) => p !== "").join(" · ").slice(0, 200);
}

// Los id de World Office que piden los cuerpos reales, leídos del espejo catalogo_wo (R1). Un código sin id da 0:
// World Office lo rechaza con su código (supuesto). El id de la empresa, la moneda y el tercero interno son SUPUESTOS.
export function idsDelCatalogo(filas: readonly { tipo: unknown; codigo: unknown; id_wo: unknown; datos?: unknown }[], terceroEmpresa: string | null): IdsDeWo {
  const mapa = new Map<string, { id: number; unidad: string }>();
  for (const f of filas) {
    if (f.id_wo === null || f.id_wo === undefined) continue;
    const datos = (f.datos ?? {}) as { unidad_compra?: unknown; unidad?: unknown };
    mapa.set(`${texto(f.tipo)}:${texto(f.codigo)}`, { id: Number(f.id_wo), unidad: texto(datos.unidad_compra ?? datos.unidad) || "UND" });
  }
  const de = (tipo: string) => (codigo: string): number => mapa.get(`${tipo}:${codigo}`)?.id ?? 0;
  const primero = (tipo: string): number => [...mapa].find(([llave]) => llave.startsWith(`${tipo}:`))?.[1].id ?? 0;
  return {
    // SUPUESTO: lo que escribe la plataforma va a crédito (CREDITO); si no está en el espejo, la primera que haya.
    empresa: ID_EMPRESA_WO, moneda: ID_MONEDA_WO, formaPago: mapa.get("forma_pago:CREDITO")?.id ?? primero("forma_pago"), prefijo: mapa.get("prefijo:PLT")?.id ?? 0,
    terceroInterno: terceroEmpresa ? de("tercero")(terceroEmpresa) : 0,
    tercero: de("tercero"), cuenta: de("cuenta"), centroCosto: de("centro_costo"), bodega: de("bodega"),
    producto: (codigo) => mapa.get(`producto:${codigo}`) ?? { id: 0, unidad: "UND" },
  };
}

// SUPUESTO: el id de la moneda (pesos) en World Office.
export const ID_MONEDA_WO = 1;

// Lee del espejo lo que necesita idsDelCatalogo, con la identidad de quien llama.
export async function leerIdsDeWo(cliente: SupabaseClient): Promise<IdsDeWo> {
  const [{ data: catalogo }, { data: empresa }] = await Promise.all([
    cliente.from("catalogo_wo").select("tipo, codigo, id_wo, datos").not("id_wo", "is", null).limit(5000),
    cliente.from("parametros").select("valor, vigente_desde").eq("clave", "tercero.empresa").order("vigente_desde", { ascending: false }).limit(1),
  ]);
  return idsDelCatalogo(catalogo ?? [], empresa?.[0] ? texto(empresa[0].valor) : null);
}

// La salida exacta hacia World Office, armada desde el documento, sus líneas, su sede y los id del espejo. Lo usan la
// cola y /salida, que la muestra mientras un aprobado espera su ventana para deshacer (fase 3): es la misma salida.
// Falla si el documento no tiene número, tercero o líneas que cuadren, o si su tipo no tiene ruta (SinRutaEnWo).
export function cuerpoDeDocumento(
  doc: { modulo?: unknown; prefijo: unknown; numero: unknown; tipo_documento: unknown; fecha: unknown; tercero: unknown; explicacion: unknown },
  lineas: readonly { cuenta: unknown; tercero: unknown; centro_costo: unknown; descripcion: unknown; debito_centavos: unknown; credito_centavos: unknown }[],
  sede: { centro_costo_wo: string; bodega_wo: string },
  ids: IdsDeWo,
): Salida {
  // Los datos que necesita el cuerpo: el producto y la diferencia de un ajuste de inventario, o el id y los renglones
  // de World Office de una compra causada (R2).
  const crudos = ((doc.explicacion ?? {}) as { datos?: Record<string, unknown> }).datos;
  const datos = crudos ? Object.fromEntries(Object.entries(crudos).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, texto(v)])) : undefined;
  return armarSalida(
    {
      ...(doc.modulo ? { modulo: texto(doc.modulo) } : {}),
      prefijo: texto(doc.prefijo), numero: Number(doc.numero), tipo_documento: texto(doc.tipo_documento), fecha: texto(doc.fecha), tercero: doc.tercero === null ? null : texto(doc.tercero),
      concepto: conceptoDe({ tipo_documento: texto(doc.tipo_documento), prefijo: texto(doc.prefijo), numero: Number(doc.numero), explicacion: doc.explicacion }),
      lineas: lineas.map((l) => ({
        cuenta: texto(l.cuenta), tercero: l.tercero === null ? null : texto(l.tercero), centro_costo: l.centro_costo === null ? null : texto(l.centro_costo),
        descripcion: l.descripcion === null ? null : texto(l.descripcion), debito: entero(l.debito_centavos), credito: entero(l.credito_centavos),
      })),
      ...(datos ? { datos } : {}),
    },
    sede,
    ids,
  );
}

// Arma la salida exacta de cada documento (conector-wo/cuerpos.ts) y la deja en la cola de salida.
// El cambio de estado y la fila de la cola se confirman juntos en la base; la base descuenta el cupo del mes.
// Una compra que World Office causó y que nadie cambió no entra a la cola: queda «en World Office», revisada, sin
// gastar cupo (R2). Solo la que cambió sale, como corrección por editarCompra.
async function encolar(cliente: SupabaseClient, ids: readonly string[]): Promise<{ encolados: string[]; revisados: string[]; fallidos: { id: string; motivo: string; codigo?: string }[] }> {
  const encolados: string[] = [];
  const revisados: string[] = [];
  const sinCambios: string[] = [];
  const fallidos: { id: string; motivo: string; codigo?: string }[] = [];
  const [{ data: sedes }, idsDeWo] = await Promise.all([cliente.from("sedes").select("id, centro_costo_wo, bodega_wo"), leerIdsDeWo(cliente)]);
  const sedeDe = new Map((sedes ?? []).map((s) => [texto(s.id), { centro_costo_wo: texto(s.centro_costo_wo), bodega_wo: texto(s.bodega_wo) }]));

  for (const grupo of enGrupos(ids, 40)) {
    const [{ data: documentos, error: errorDeDocumentos }, { data: lineas, error: errorDeLineas }] = await Promise.all([
      cliente.from("documentos").select("id, modulo, sede_id, prefijo, numero, tipo_documento, fecha, tercero, explicacion").in("id", grupo),
      cliente.from("lineas").select("documento_id, orden, cuenta, tercero, centro_costo, descripcion, debito_centavos, credito_centavos").in("documento_id", grupo).order("orden").limit(5000),
    ]);
    if (errorDeDocumentos || errorDeLineas) {
      for (const id of grupo) fallidos.push({ id, motivo: mensajeDe(errorDeDocumentos ?? errorDeLineas) });
      continue;
    }
    const items: { documento: string; cuerpo: Salida }[] = [];
    for (const id of grupo) {
      const doc = (documentos ?? []).find((d) => d.id === id);
      const sede = doc ? sedeDe.get(texto(doc.sede_id)) : undefined;
      if (!doc || !sede || !doc.prefijo || doc.numero === null) {
        fallidos.push({ id, motivo: "El documento no tiene número o no se pudo leer su sede." });
        continue;
      }
      try {
        const cuerpo = cuerpoDeDocumento(doc, (lineas ?? []).filter((l) => l.documento_id === id), sede, idsDeWo);
        items.push({ documento: id, cuerpo });
      } catch (error) {
        // Un tipo sin ruta en World Office (el gasto bancario, el sobrante de inventario) no sale: queda aprobado.
        if (error instanceof SinCambiosEnWo) sinCambios.push(id);
        else if (error instanceof SinRutaEnWo) fallidos.push({ id, motivo: error.message, codigo: "SIN_RUTA_EN_WO" });
        else fallidos.push({ id, motivo: "No se pudo armar el cuerpo que saldría hacia World Office: falta el tercero, una línea o el documento no cuadra." });
      }
    }
    if (items.length === 0) continue;
    const { data, error } = await cliente.rpc("ciclo_encolar", { p_items: items });
    if (error) {
      for (const item of items) fallidos.push({ id: item.documento, motivo: mensajeDe(error) });
      continue;
    }
    const d = (data ?? {}) as { encolados?: unknown[]; fallidos?: { id?: unknown; motivo?: unknown; codigo?: unknown }[] };
    for (const id of d.encolados ?? []) encolados.push(texto(id));
    for (const f of d.fallidos ?? []) fallidos.push({ id: texto(f.id), motivo: texto(f.motivo), ...(texto(f.codigo) ? { codigo: texto(f.codigo) } : {}) });
  }
  for (const grupo of enGrupos(sinCambios, 100)) {
    const { data, error } = await cliente.rpc("ciclo_revisar_en_wo", { p_documentos: grupo });
    if (error) {
      for (const id of grupo) fallidos.push({ id, motivo: mensajeDe(error), ...(error.code ? { codigo: error.code } : {}) });
      continue;
    }
    const d = (data ?? {}) as { revisados?: unknown[]; fallidos?: { id?: unknown; motivo?: unknown; codigo?: unknown }[] };
    for (const id of d.revisados ?? []) revisados.push(texto(id));
    for (const f of d.fallidos ?? []) fallidos.push({ id: texto(f.id), motivo: texto(f.motivo), ...(texto(f.codigo) ? { codigo: texto(f.codigo) } : {}) });
  }
  return { encolados, revisados, fallidos };
}

export interface ResultadoDeValidar {
  validados: string[];
  fallidos: { id: string; motivo: string }[];
}

// Primer paso de la nómina: quien revisa la valida. No la deja por enviar: falta que la dueña la autorice
// (con `aprobar`), y la base rechaza la aprobación de una nómina sin validar o hecha por la misma persona.
export async function validar(cliente: SupabaseClient, ids: readonly string[]): Promise<ResultadoDeValidar> {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return { validados: [], fallidos: [] };
  const { data, error } = await cliente.rpc("ciclo_validar", { p_documentos: unicos });
  if (error) return { validados: [], fallidos: unicos.map((id) => ({ id, motivo: mensajeDe(error) })) };
  const d = (data ?? {}) as { validados?: unknown[]; fallidos?: { id?: unknown; motivo?: unknown }[] };
  return { validados: (d.validados ?? []).map(texto), fallidos: (d.fallidos ?? []).map((f) => ({ id: texto(f.id), motivo: texto(f.motivo) })) };
}

// Aprueba un lote y lo deja por enviar. El documento que no se puede aprobar dice por qué y no frena al resto.
export async function aprobar(cliente: SupabaseClient, ids: readonly string[], opciones: OpcionesDeAprobar = {}): Promise<ResultadoDeLote> {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return { aprobados: [], fallidos: [] };
  const ventana = Math.max(0, Math.min(10, Math.round(opciones.deshacerSegundos ?? 0)));
  const { data, error } = await cliente.rpc("ciclo_aprobar", { p_documentos: unicos, p_deshacer_s: ventana });
  if (error) return { aprobados: [], fallidos: unicos.map((id) => ({ id, motivo: mensajeDe(error) })) };
  const d = (data ?? {}) as { aprobados?: { id?: unknown }[]; fallidos?: { id?: unknown; motivo?: unknown }[]; lote?: unknown; hasta?: unknown };
  const fallidos = (d.fallidos ?? []).map((f) => ({ id: texto(f.id), motivo: texto(f.motivo) }));
  const aprobados = (d.aprobados ?? []).map((a) => texto(a.id));
  // Con ventana, lo aprobado espera en «aprobado»: el envío lo toma cuando vence (enviarPendientes).
  if (ventana > 0) return { aprobados, fallidos, ...(texto(d.lote) ? { lote: texto(d.lote), hasta: texto(d.hasta) } : {}) };
  const cola = await encolar(cliente, aprobados);
  // Un aprobado que no alcanzó a entrar a la cola queda «aprobado»: el próximo envío lo vuelve a intentar.
  // La compra causada sin cambios cuenta como aprobada: quedó en World Office sin salir (R2).
  return { aprobados: [...cola.encolados, ...cola.revisados], fallidos: [...fallidos, ...cola.fallidos], ...(cola.revisados.length > 0 ? { revisados: cola.revisados } : {}) };
}

export interface ResultadoDeDeshacer {
  revertidos: string[];
  fallidos: { id: string; motivo: string; codigo?: string }[];
}

// Deshace un lote aprobado con ventana: cada documento vuelve a como estaba antes de aprobarlo. Solo quien aprobó
// y solo dentro de la ventana; lo decide la base. Lo que otra llamada ya deshizo no se cuenta.
export async function deshacerAprobacion(cliente: SupabaseClient, lote: string): Promise<ResultadoDeDeshacer> {
  const { data, error } = await cliente.rpc("ciclo_deshacer_aprobacion", { p_lote: lote });
  if (error) return { revertidos: [], fallidos: [{ id: "", motivo: mensajeDe(error), ...(error.code ? { codigo: error.code } : {}) }] };
  const d = (data ?? {}) as { revertidos?: unknown[]; fallidos?: { id?: unknown; motivo?: unknown; codigo?: unknown }[] };
  return {
    revertidos: (d.revertidos ?? []).map(texto),
    fallidos: (d.fallidos ?? []).map((f) => ({ id: texto(f.id), motivo: texto(f.motivo), ...(texto(f.codigo) ? { codigo: texto(f.codigo) } : {}) })),
  };
}

// ---------------------------------------------------------------------------------------------
// Enviar y registrar la respuesta
// ---------------------------------------------------------------------------------------------

export interface ResultadoDeEnvio {
  confirmados: number;
  devueltos: number;
  inciertos: number;
  sinEnviar: number;
  sinCupo: number; // R1: World Office respondió el código de «sin cupo» (WO_CODIGO_SIN_CUPO); siguen por enviar
  revisadas: number; // R2: compras causadas por World Office aprobadas sin cambios: quedaron allá sin enviarse
  avisos: string[];
  // B9: lo que pasó con los sin confirmar antes de enviar (verificarInciertos).
  verificados: number; // World Office ya los tenía: confirmados sin enviarlos otra vez
  reencolados: number; // World Office no los tenía: volvieron a la cola y salieron en este mismo envío
  agotados: number; // superaron el tope: excepción «World Office no responde»
  esperando: number; // su próxima consulta todavía no toca
}

// Cuándo y cuántas veces se insiste (nucleo/reintentos.ts). `ahora` es para las pruebas.
export interface OpcionesDeReintento {
  esperaBaseMs?: number;
  tope?: number;
  ahora?: Date;
  documentos?: readonly string[];
}

export interface ResultadoDeVerificar {
  confirmados: number;
  reencolados: number;
  agotados: number;
  esperando: number;
  sinRespuesta: number;
  reencoladosIds: string[];
  avisos: string[];
}

// La salida guardada en la cola, o null si no tiene la forma del contrato real (una fila de antes de R1).
const salidaDe = (cuerpo: unknown): Salida | null => {
  const leida = esquemaSalida.safeParse(cuerpo);
  return leida.success ? leida.data : null;
};

// Un documento sin confirmar no se reenvía a ciegas: primero se busca en World Office por la marca de su concepto
// (documento contable) o por su prefijo y número externos (compra y salida de almacén).
//   · Si ya lo tiene, queda confirmado con su identificador, sin enviarlo otra vez.
//   · Si no lo tiene, vuelve a la cola con el mismo cuerpo, el mismo prefijo y el mismo número.
//   · Si la consulta tampoco tiene respuesta, cuenta como una falla más.
// Con espera creciente entre fallas y un tope: al superarlo se abre «World Office no responde» y no se insiste
// hasta que alguien la resuelva. La base exige la consulta antes de dejarlo volver a la cola (ciclo_encolar).
export async function verificarInciertos(cliente: SupabaseClient, conector: Conector, opciones: OpcionesDeReintento = {}): Promise<ResultadoDeVerificar> {
  const total: ResultadoDeVerificar = { confirmados: 0, reencolados: 0, agotados: 0, esperando: 0, sinRespuesta: 0, reencoladosIds: [], avisos: [] };
  let consulta = cliente.from("documentos").select("id, version, tipo_documento, prefijo, numero").eq("estado", "incierto").order("actualizado_en").limit(500);
  if (opciones.documentos) consulta = consulta.in("id", [...opciones.documentos]);
  const { data: documentos, error } = await consulta;
  if (error) return { ...total, avisos: [mensajeDe(error)] };
  if (!documentos || documentos.length === 0) return total;
  const ids = documentos.map((d) => texto(d.id));
  const [{ data: cola }, { data: verificaciones }, { data: excepciones }] = await Promise.all([
    cliente.from("cola_salida").select("documento_id, version, intento, estado, cuerpo, creado_en, enviado_en, respondido_en").in("documento_id", ids).order("intento").limit(5000),
    cliente.from("verificaciones_wo").select("documento_id, version, resultado, creado_en").in("documento_id", ids).limit(5000),
    cliente.from("excepciones").select("documento_id, estado, resuelta_en").eq("motivo", "world_office_no_responde").in("documento_id", ids).limit(5000),
  ]);
  const ahora = (opciones.ahora ?? new Date()).toISOString();
  const esperaBaseMs = opciones.esperaBaseMs ?? ESPERA_BASE_MS;
  const tope = opciones.tope ?? TOPE_DE_INTENTOS;

  for (const doc of documentos) {
    const id = texto(doc.id);
    const version = Number(doc.version);
    const suyas = (excepciones ?? []).filter((x) => x.documento_id === id);
    if (suyas.some((x) => x.estado === "abierta")) continue; // alguien tiene que mirarlo primero
    // Una excepción ya resuelta vuelve a dar los intentos: cuentan las fallas posteriores.
    const desde = suyas.map((x) => texto(x.resuelta_en)).filter((t) => t !== "").sort().pop() ?? "";
    const intentos = (cola ?? []).filter((c) => c.documento_id === id && Number(c.version) === version);
    const fallas = [
      ...intentos.filter((c) => c.estado === "incierto").map((c) => texto(c.respondido_en) || texto(c.enviado_en) || texto(c.creado_en)),
      ...(verificaciones ?? []).filter((v) => v.documento_id === id && Number(v.version) === version && v.resultado === "incierto").map((v) => texto(v.creado_en)),
    ].filter((t) => desde === "" || Date.parse(t) > Date.parse(desde));
    const ultimoFallo = fallas.length === 0 ? null : new Date(Math.max(...fallas.map((t) => Date.parse(t)))).toISOString();
    const decision = decidirReintento({ fallos: fallas.length, ultimoFallo, ahora, esperaBaseMs, tope });

    const anotar = async (resultado: string, idWo: string | null, detalle: Record<string, unknown>): Promise<boolean> => {
      const { error: alAnotar } = await cliente.rpc("ciclo_verificar", { p_documento: id, p_resultado: resultado, p_id_wo: idWo, p_detalle: detalle });
      if (alAnotar) total.avisos.push(mensajeDe(alAnotar));
      return !alAnotar;
    };
    if (decision.accion === "esperar") {
      total.esperando += 1;
      continue;
    }
    if (decision.accion === "agotado") {
      if (await anotar("agotado", null, { fallos: fallas.length })) total.agotados += 1;
      continue;
    }

    const salida = salidaDe(intentos[intentos.length - 1]?.cuerpo);
    if (!salida) {
      total.avisos.push("Un documento sin confirmar tiene en la cola un cuerpo de antes del contrato real: revísalo en World Office antes de reenviarlo.");
      continue;
    }
    const respuesta = await conector.buscarEnviado(salida);
    if (respuesta.tipo === "existe") {
      if (await anotar("existe", respuesta.documento.id, {})) total.confirmados += 1;
    } else if (respuesta.tipo === "no_existe") {
      if (!(await anotar("no_existe", null, {}))) continue;
      const { data, error: alEncolar } = await cliente.rpc("ciclo_encolar", { p_items: [{ documento: id, cuerpo: salida }] });
      const d = (data ?? {}) as { encolados?: unknown[]; fallidos?: { motivo?: unknown }[] };
      if (alEncolar || (d.encolados ?? []).length === 0) total.avisos.push(alEncolar ? mensajeDe(alEncolar) : texto(d.fallidos?.[0]?.motivo));
      else {
        total.reencolados += 1;
        total.reencoladosIds.push(id);
      }
    } else {
      if (respuesta.tipo === "sin_autorizacion") total.avisos.push("World Office no aceptó la llave de conexión (WO_API_TOKEN): no se pudo preguntar por los documentos sin confirmar.");
      if (await anotar("incierto", null, { causa: respuesta.tipo === "incierto" ? respuesta.causa : respuesta.tipo })) total.sinRespuesta += 1;
    }
  }
  return total;
}

function registroDe(resultado: ResultadoEnvio): { estado: "confirmado" | "rechazado" | "incierto" | "pendiente"; respuesta: Record<string, unknown>; codigo: string | null; idWo: string | null; sinCupo?: true } {
  switch (resultado.tipo) {
    case "confirmado":
      return { estado: "confirmado", respuesta: { http: resultado.http, cuerpo: resultado.respuesta }, codigo: null, idWo: resultado.id };
    case "ya_recibido":
      // En un reenvío, DUPLICATE_KEY significa que World Office ya lo tenía. El identificador no viene: lo trae la verificación de B9.
      return { estado: "confirmado", respuesta: { http: resultado.http, cuerpo: resultado.respuesta, nota: "World Office ya tenía este documento: el reenvío no lo duplicó." }, codigo: "DUPLICATE_KEY", idWo: null };
    case "rechazado":
      return { estado: "rechazado", respuesta: { http: resultado.http, cuerpo: resultado.respuesta }, codigo: resultado.codigo, idWo: null };
    case "sin_autorizacion":
      return { estado: "pendiente", respuesta: { http: resultado.http, nota: "World Office no aceptó la llave de conexión. El documento no salió." }, codigo: "NO_AUTORIZADO", idWo: null };
    case "sin_cupo":
      // Sin cupo: no es una falla de red. Sigue por enviar, con el código que respondió World Office, hasta el mes
      // siguiente o a mano.
      return { estado: "pendiente", respuesta: { http: resultado.http, cuerpo: resultado.respuesta, nota: FRASE_SIN_CUPO.frase }, codigo: resultado.codigo, idWo: null, sinCupo: true };
    case "incierto":
      return { estado: "incierto", respuesta: { http: resultado.http, causa: resultado.causa, nota: "No se sabe si World Office lo recibió." }, codigo: null, idWo: null };
  }
}

// Envía lo que está por enviar a World Office, con el conector, y registra cada respuesta.
// `documentos` limita el envío a esos documentos; sin él, sale todo lo que quien llama puede enviar.
// Antes de enviar, pregunta por los sin confirmar a los que ya les toca (B9): los que World Office no tiene
// vuelven a la cola y salen en este mismo envío.
export async function enviarPendientes(cliente: SupabaseClient, conector: Conector, opciones: OpcionesDeReintento = {}): Promise<ResultadoDeEnvio> {
  const verificacion = await verificarInciertos(cliente, conector, opciones);
  const total: ResultadoDeEnvio = {
    confirmados: 0, devueltos: 0, inciertos: 0, sinEnviar: 0, sinCupo: 0, revisadas: 0, avisos: [...verificacion.avisos],
    verificados: verificacion.confirmados, reencolados: verificacion.reencolados, agotados: verificacion.agotados, esperando: verificacion.esperando,
  };

  // Lo aprobado que todavía no entró a la cola entra ahora. Si alguno está en su ventana para deshacer, el envío
  // espera a que venza (unos segundos): la base no lo deja entrar antes, y quien aprobó todavía puede deshacerlo.
  const leerSueltos = async () => {
    let sueltos = cliente.from("documentos").select("id, deshacer_hasta").eq("estado", "aprobado").limit(1000);
    if (opciones.documentos) sueltos = sueltos.in("id", [...opciones.documentos]);
    return (await sueltos).data ?? [];
  };
  let aprobados = await leerSueltos();
  const espera = esperaAntesDeEnviar(aprobados.map((d) => (d.deshacer_hasta === null ? null : texto(d.deshacer_hasta))), Date.now());
  if (espera > 0) {
    await new Promise((resolver) => setTimeout(resolver, espera));
    aprobados = await leerSueltos(); // lo deshecho en la espera ya no está aprobado
  }
  if (aprobados.length > 0) {
    let cola = await encolar(cliente, aprobados.map((d) => texto(d.id)));
    // Si el reloj de la base va un poco adelante, alguna ventana sigue abierta: se espera un momento y otra vez.
    const enVentana = cola.fallidos.filter((f) => f.codigo === "CC011").map((f) => f.id);
    if (enVentana.length > 0) {
      await new Promise((resolver) => setTimeout(resolver, 1_200));
      const otraVez = await encolar(cliente, enVentana);
      cola = { encolados: [...cola.encolados, ...otraVez.encolados], revisados: [...cola.revisados, ...otraVez.revisados], fallidos: [...cola.fallidos.filter((f) => f.codigo !== "CC011"), ...otraVez.fallidos] };
    }
    total.revisadas = cola.revisados.length;
    // Lo que no tiene ruta en la API (R1) ya lo explica /salida en su renglón: no es un aviso de este envío.
    for (const f of cola.fallidos) if (f.codigo !== "SIN_RUTA_EN_WO") total.avisos.push(f.motivo);
  }

  let consulta = cliente.from("cola_salida").select("id, documento_id, intento, cuerpo").eq("estado", "pendiente").order("creado_en").limit(1000);
  if (opciones.documentos) consulta = consulta.in("documento_id", [...opciones.documentos]);
  const { data: filas, error } = await consulta;
  if (error) return { ...total, avisos: [...total.avisos, mensajeDe(error)] };

  let sinAutorizacion = false;
  let sinCupo = false;
  const enviarUna = async (fila: { id: unknown; intento: unknown; cuerpo: unknown }): Promise<void> => {
    if (sinAutorizacion || sinCupo) {
      if (sinCupo) total.sinCupo += 1;
      else total.sinEnviar += 1;
      return;
    }
    const { data: tomada, error: errorAlTomar } = await cliente.rpc("ciclo_iniciar_envio", { p_cola: fila.id });
    if (errorAlTomar || tomada === null) return; // otra sesión la envió primero, o ya no está en la cola

    let registro: ReturnType<typeof registroDe>;
    const salida = salidaDe(fila.cuerpo);
    if (!salida) {
      registro = { estado: "rechazado", respuesta: { nota: "El cuerpo guardado no tiene la forma que espera el conector." }, codigo: "CUERPO_INVALIDO", idWo: null };
    } else {
      // Reenvío: el mismo documento ya salió antes en este intento de versión. Ahí DUPLICATE_KEY es «ya recibido».
      const resultado = await conector.enviar(salida, { reenvio: Number(fila.intento) > 1 });
      registro = registroDe(resultado);
      // «Ya recibido» no trae el identificador: se busca por la marca o el número externo (B9).
      if (resultado.tipo === "ya_recibido") {
        const consulta = await conector.buscarEnviado(salida);
        if (consulta.tipo === "existe") registro.idWo = consulta.documento.id;
      }
    }
    const { error: errorAlRegistrar } = await cliente.rpc("ciclo_registrar_respuesta", {
      p_cola: fila.id, p_resultado: registro.estado, p_respuesta: registro.respuesta, p_codigo: registro.codigo, p_id_wo: registro.idWo,
    });
    if (errorAlRegistrar) {
      total.avisos.push(`No se pudo registrar una respuesta de World Office: ${mensajeDe(errorAlRegistrar)}`);
      return;
    }
    if (registro.estado === "confirmado") total.confirmados += 1;
    else if (registro.estado === "rechazado") total.devueltos += 1;
    else if (registro.estado === "incierto") total.inciertos += 1;
    else if (registro.sinCupo) {
      sinCupo = true;
      total.sinCupo += 1;
      total.avisos.push(`${FRASE_SIN_CUPO.frase}. Lo que falta sigue por enviar: ${FRASE_SIN_CUPO.accion.toLowerCase()}.`);
    } else {
      sinAutorizacion = true;
      total.sinEnviar += 1;
      total.avisos.push("World Office no aceptó la llave de conexión (WO_API_TOKEN). Nada salió; los documentos siguen por enviar.");
    }
  };

  // Cuatro a la vez: suficiente para un lote de cincuenta sin saturar a nadie.
  const pendientes = [...(filas ?? [])];
  const trabajador = async (): Promise<void> => {
    for (let fila = pendientes.shift(); fila; fila = pendientes.shift()) await enviarUna(fila);
  };
  await Promise.all([trabajador(), trabajador(), trabajador(), trabajador()]);
  return { ...total, avisos: [...new Set(total.avisos)] };
}

// ---------------------------------------------------------------------------------------------
// Lo confirmado contra lo que World Office tiene hoy (B9)
// ---------------------------------------------------------------------------------------------

export interface ResultadoDeRevision {
  revisados: number;
  iguales: number;
  cambiados: number;
  desaparecidos: number;
  sinRespuesta: number;
  avisos: string[];
}

// R11: los más recientes primero; con catorce meses de historia, los 500 más viejos dejaban fuera lo del mes.
// Pregunta a World Office por cada documento confirmado y lo compara con el cuerpo que salió. Si alguien lo
// cambió o lo borró a mano allá, se abre «cambiado en World Office» (una sola vez por documento). Lo corre una
// persona desde /salida o una prueba; el documento de la plataforma no cambia.
export async function revisarConfirmados(cliente: SupabaseClient, conector: Conector, opciones: { documentos?: readonly string[] } = {}): Promise<ResultadoDeRevision> {
  const total: ResultadoDeRevision = { revisados: 0, iguales: 0, cambiados: 0, desaparecidos: 0, sinRespuesta: 0, avisos: [] };
  let consulta = cliente.from("documentos").select("id, version, tipo_documento, prefijo, numero, id_wo").eq("estado", "confirmado").order("actualizado_en", { ascending: false }).limit(500);
  if (opciones.documentos) consulta = consulta.in("id", [...opciones.documentos]);
  const { data: documentos, error } = await consulta;
  if (error) return { ...total, avisos: [mensajeDe(error)] };
  for (const grupo of enGrupos(documentos ?? [], 60)) {
    const { data: cola } = await cliente.from("cola_salida").select("documento_id, version, intento, cuerpo").in("documento_id", grupo.map((d) => texto(d.id))).order("intento").limit(5000);
    for (const doc of grupo) {
      const id = texto(doc.id);
      const enviado = (cola ?? []).filter((c) => c.documento_id === id && Number(c.version) === Number(doc.version)).pop()?.cuerpo;
      const salida = salidaDe(enviado);
      if (!salida) continue;
      total.revisados += 1;
      // Por el id de World Office, con la consulta de su familia. Sin id (un «ya recibido» que no se encontró), por la marca.
      const respuesta = texto(doc.id_wo) !== "" ? await conector.consultarPorId(FAMILIA_DE[salida.operacion].familia, texto(doc.id_wo)) : await conector.buscarEnviado(salida);
      if (respuesta.tipo !== "existe" && respuesta.tipo !== "no_existe") {
        total.sinRespuesta += 1;
        continue;
      }
      const comparacion = compararConWorldOffice(enviado, respuesta.tipo === "existe" ? respuesta.documento : null);
      if (comparacion.estado === "igual") {
        total.iguales += 1;
        continue;
      }
      const { error: alAnotar } = await cliente.rpc("ciclo_verificar", {
        p_documento: id, p_resultado: comparacion.estado, p_id_wo: null, p_detalle: comparacion.estado === "cambiado" ? { campos: comparacion.campos } : {},
      });
      if (alAnotar) total.avisos.push(mensajeDe(alAnotar));
      else if (comparacion.estado === "cambiado") total.cambiados += 1;
      else total.desaparecidos += 1;
    }
  }
  return total;
}

// ---------------------------------------------------------------------------------------------
// Reverso y reapertura de un periodo (B9)
// ---------------------------------------------------------------------------------------------

// Un documento que ya está en World Office se corrige con un reverso: mismas líneas, débito y crédito cambiados,
// por revisar, con el mismo ciclo. La base decide la fecha (el mes abierto) y deja el original «reversado».
export async function reversar(cliente: SupabaseClient, id: string, motivo: string): Promise<{ ok: true; reverso: string } | { ok: false; mensaje: string; codigo?: string }> {
  const { data, error } = await cliente.rpc("ciclo_reversar", { p_documento: id, p_motivo: motivo });
  if (error) return { ok: false, mensaje: mensajeDe(error), ...(error.code ? { codigo: error.code } : {}) };
  return { ok: true, reverso: texto(data) };
}

// Reabrir un mes cerrado: pide motivo, avisa a la dueña y queda en la bitácora.
export async function reabrirPeriodo(cliente: SupabaseClient, periodo: { sede: string; modulo: string; mes: string; motivo: string }): Promise<Resultado> {
  const { error } = await cliente.rpc("ciclo_reabrir_periodo", { p_sede: periodo.sede, p_modulo: periodo.modulo, p_mes: periodo.mes, p_motivo: periodo.motivo });
  return resultadoDe(error);
}

// ---------------------------------------------------------------------------------------------
// Descartar, reabrir un devuelto y corregir
// ---------------------------------------------------------------------------------------------

export async function descartar(cliente: SupabaseClient, id: string, motivo: string): Promise<Resultado> {
  const { error } = await cliente.rpc("ciclo_descartar", { p_documento: id, p_motivo: motivo });
  return resultadoDe(error);
}

// Un documento devuelto por World Office vuelve a revisión como versión nueva, con la misma llave de origen y el mismo número.
export async function reabrir(cliente: SupabaseClient, id: string): Promise<Resultado> {
  const { error } = await cliente.rpc("ciclo_reabrir", { p_documento: id });
  return resultadoDe(error);
}

export interface Correccion {
  tercero?: string;
  cuentas?: { linea: string; cuenta?: string; centro_costo?: string }[];
}

// Cambia el tercero, o la cuenta o el centro de costo de alguna línea de un documento por revisar. Solo
// identificadores del catálogo; nunca un monto.
export async function corregir(cliente: SupabaseClient, id: string, cambios: Correccion): Promise<Resultado> {
  const { error } = await cliente.rpc("ciclo_corregir", { p_documento: id, p_tercero: cambios.tercero ?? null, p_cuentas: cambios.cuentas ?? [] });
  return resultadoDe(error);
}

// ---------------------------------------------------------------------------------------------
// Excepciones y cierre de periodo
// ---------------------------------------------------------------------------------------------

// El dato que faltaba ya está: la excepción se cierra y su fuente queda pendiente para procesarse otra vez.
export async function resolverExcepcion(cliente: SupabaseClient, id: string): Promise<Resultado> {
  const { error } = await cliente.rpc("ciclo_resolver_excepcion", { p_excepcion: id });
  return resultadoDe(error);
}

export async function descartarExcepcion(cliente: SupabaseClient, id: string, motivo: string): Promise<Resultado> {
  const { error } = await cliente.rpc("ciclo_descartar_excepcion", { p_excepcion: id, p_motivo: motivo });
  return resultadoDe(error);
}

export async function cerrarPeriodo(cliente: SupabaseClient, periodo: { sede: string; modulo: string; mes: string }): Promise<Resultado> {
  const { error } = await cliente.rpc("ciclo_cerrar_periodo", { p_sede: periodo.sede, p_modulo: periodo.modulo, p_mes: periodo.mes });
  return resultadoDe(error);
}

// ---------------------------------------------------------------------------------------------
// Sugerencias del modelo, corrección que enseña y aprobación automática (B8)
// ---------------------------------------------------------------------------------------------

// Lo que se guarda de cada sugerencia pedida al modelo, haya pasado la validación o no.
export interface RegistroDeSugerencia {
  fuente_id: string;
  sede_id: string;
  proveedor: string;
  item: string;
  modelo: string;
  version_prompt: string;
  candidatos: unknown;
  respuesta: unknown;
  valida: boolean;
  razon: string | null;
  // Fase 3: la confianza calculada al sugerir (nucleo/sugerencias.ts). Solo las válidas la traen.
  confianza?: "alta" | "media" | "baja";
  confianza_porque?: string;
}

// Guarda las sugerencias de una corrida y las enlaza con el documento y la línea que salieron de ellas.
export async function guardarSugerencias(cliente: SupabaseClient, modulo: string, registro: readonly RegistroDeSugerencia[]): Promise<Resultado> {
  if (registro.length === 0) return { ok: true };
  const { error } = await cliente.rpc("ciclo_guardar_sugerencias", { p_modulo: modulo, p_sugerencias: registro });
  return resultadoDe(error);
}

// Aprueba solo lo que cumple la política activa del módulo; lo decide la base (politica_motivo). Lo aprobado
// entra a la cola si quien llama puede enviar; si no, queda aprobado y entra con el próximo envío.
export async function aprobarPorPolitica(cliente: SupabaseClient, modulo: string): Promise<{ aprobados: string[]; centavos: string }> {
  const { data, error } = await cliente.rpc("ciclo_aprobar_por_politica", { p_modulo: modulo });
  if (error) return { aprobados: [], centavos: "0" };
  const d = (data ?? {}) as { aprobados?: unknown[]; total_centavos?: unknown };
  const aprobados = (d.aprobados ?? []).map(texto);
  if (aprobados.length > 0) await encolar(cliente, aprobados);
  return { aprobados, centavos: texto(d.total_centavos) || "0" };
}

// Devuelve documentos por revisar a su archivo, para procesarlos otra vez con una regla nueva.
export async function devolverAFuente(cliente: SupabaseClient, ids: readonly string[], motivo: string): Promise<{ devueltos: string[]; fallidos: { id: string; motivo: string }[] }> {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return { devueltos: [], fallidos: [] };
  const { data, error } = await cliente.rpc("ciclo_devolver_a_fuente", { p_documentos: unicos, p_motivo: motivo });
  if (error) return { devueltos: [], fallidos: unicos.map((id) => ({ id, motivo: mensajeDe(error) })) };
  const d = (data ?? {}) as { devueltos?: unknown[]; fallidos?: { id?: unknown; motivo?: unknown }[] };
  return { devueltos: (d.devueltos ?? []).map(texto), fallidos: (d.fallidos ?? []).map((f) => ({ id: texto(f.id), motivo: texto(f.motivo) })) };
}
