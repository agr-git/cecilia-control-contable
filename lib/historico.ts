// R42 · La carga de las exportaciones del escritorio al histórico (módulo 8). Solo corre en el servidor.
// Lee con nucleo/historico.ts (el contrato de R23), guarda el archivo como fuente del módulo migración y, si es el
// movimiento, sus documentos por lotes con historico_guardar_lote (migración 150): cada lote es una transacción con
// documentos enteros, para que la base compruebe el cuadre de cada uno (CC023). Todo con la sesión de quien carga: la
// base decide si puede (la dueña o el contador). El script `pnpm historico` llama lo mismo con la llave de servicio.
// D124 [S]: el histórico vive aquí, de solo lectura; no se sube a World Office Cloud.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { centavos } from "../nucleo/dinero";
import {
  cuadreContraLaNube, documentosParaGuardar, leerMovimiento, leerPartidas, leerSaldos, miles, resumenDeCarga,
  type Busqueda, type Cuadre, type DocumentoParaGuardar, type Numeracion, type SaldoMigrado,
} from "../nucleo/historico";

export const TIPOS_DE_EXPORTACION = {
  historico_movimiento: { nombre: "Movimiento contable (libro auxiliar)", archivo: "historico-movimiento.csv" },
  historico_saldos: { nombre: "Saldos al corte", archivo: "historico-saldos-migrados.csv" },
  historico_partidas_abiertas: { nombre: "Partidas abiertas al corte", archivo: "historico-partidas-abiertas.csv" },
  // R43: los saldos con que World Office Cloud arrancó al corte (el documento SI), con las columnas del archivo de saldos.
  saldos_iniciales_nube: { nombre: "Saldos iniciales de la nube", archivo: "saldos-iniciales-nube.csv" },
} as const;
export type TipoDeExportacion = keyof typeof TIPOS_DE_EXPORTACION;
export const esTipoDeExportacion = (tipo: string): tipo is TipoDeExportacion => Object.hasOwn(TIPOS_DE_EXPORTACION, tipo);

// Volumen con freno (D94): un archivo de unos 20.000 renglones pesa unos 3 MB; el formulario admite 6 MB.
export const TAMANO_MAXIMO_EXPORTACION = 5_000_000; // caracteres
// Documentos por lote: cada lote es una llamada y una transacción. Con 250 documentos (unos 500 a 1.000 renglones) un
// lote tarda poco y no deja una transacción larga abierta en la base.
export const DOCUMENTOS_POR_LOTE = 250;

export type ResultadoDeExportacion =
  | { ok: true; fuente: string; resumen: string; nuevos: number; yaEstaban: number; rechazados: number; reemplazados?: number }
  | { ok: false; mensaje: string; fuente?: string; guardados?: number };

export interface Avance { lote: number; lotes: number; guardados: number; total: number }

// Guarda los documentos ya leídos, por lotes. Se detiene en el primer lote que la base no acepte y dice cuántos quedaron.
export async function guardarDocumentos(
  cliente: SupabaseClient, carga: string, documentos: readonly DocumentoParaGuardar[], alAvanzar?: (avance: Avance) => void,
): Promise<{ ok: true; nuevos: number; yaEstaban: number } | { ok: false; mensaje: string; guardados: number }> {
  let nuevos = 0;
  let yaEstaban = 0;
  const lotes = Math.ceil(documentos.length / DOCUMENTOS_POR_LOTE);
  for (let k = 0; k < lotes; k += 1) {
    const lote = documentos.slice(k * DOCUMENTOS_POR_LOTE, (k + 1) * DOCUMENTOS_POR_LOTE);
    const { data, error } = await cliente.rpc("historico_guardar_lote", { p_carga: carga, p_documentos: lote });
    if (error) {
      const mensaje = error.code === "42501" ? "Solo la dueña o el contador cargan el histórico." : error.code === "CC023" ? "La base encontró un documento descuadrado y no guardó su lote." : "La base no aceptó un lote de documentos.";
      return { ok: false, mensaje: `${mensaje} Quedaron guardados ${nuevos + yaEstaban} de ${documentos.length}; cargar el archivo otra vez no repite los que ya están.`, guardados: nuevos + yaEstaban };
    }
    const respuesta = (data ?? {}) as { nuevos?: number; ya_estaban?: number };
    nuevos += Number(respuesta.nuevos ?? 0);
    yaEstaban += Number(respuesta.ya_estaban ?? 0);
    alAvanzar?.({ lote: k + 1, lotes, guardados: nuevos + yaEstaban, total: documentos.length });
  }
  return { ok: true, nuevos, yaEstaban };
}

// El mes de la fuente: el del último documento (o del corte). La fuente es de toda la empresa.
const mesDe = (fechas: readonly string[]): string | null => [...fechas].sort().at(-1)?.slice(0, 7) ?? null;

export async function cargarExportacion(
  cliente: SupabaseClient,
  perfil: { id: string | null; empresa_id: string },
  datos: { tipo: TipoDeExportacion; nombre: string; contenido: string },
  alAvanzar?: (avance: Avance) => void,
): Promise<ResultadoDeExportacion> {
  const contenido = datos.contenido.replace(/^﻿/, "");
  if (contenido.trim() === "") return { ok: false, mensaje: "El archivo está vacío." };
  if (contenido.length > TAMANO_MAXIMO_EXPORTACION) return { ok: false, mensaje: "El archivo es demasiado grande: pasa de unos 20.000 renglones. Exporta del escritorio por años y cárgalos uno por uno." };

  // Leer y validar antes de guardar nada: un archivo con otras columnas no deja rastro.
  let periodo: string | null;
  let resumen: string;
  let documentos: DocumentoParaGuardar[] = [];
  let saldosNube: ReturnType<typeof saldosParaGuardar> = [];
  let rechazados = 0;
  if (datos.tipo === "historico_movimiento") {
    const leido = leerMovimiento(contenido);
    if (!leido.legible) return { ok: false, mensaje: leido.motivo };
    if (leido.documentos.length === 0) return { ok: false, mensaje: `Ningún documento se puede guardar: ${resumenDeCarga(leido)}` };
    const { data: sedes, error } = await cliente.from("sedes").select("id, centro_costo_wo");
    if (error) return { ok: false, mensaje: "No se pudieron leer las sedes para ubicar los centros de costo." };
    documentos = documentosParaGuardar(leido.documentos, (sedes ?? []).map((s) => ({ id: String(s.id), centro_costo_wo: String(s.centro_costo_wo ?? "") })));
    periodo = mesDe(leido.documentos.map((d) => d.fecha));
    resumen = resumenDeCarga(leido);
    rechazados = leido.rechazados.length;
  } else if (datos.tipo === "historico_saldos" || datos.tipo === "saldos_iniciales_nube") {
    const leido = leerSaldos(contenido);
    if (!leido.legible) return { ok: false, mensaje: leido.motivo };
    periodo = mesDe(leido.saldos.map((s) => s.corte));
    const cortes = [...new Set(leido.saldos.map((s) => s.corte))];
    if (datos.tipo === "saldos_iniciales_nube" && cortes.length > 1) return { ok: false, mensaje: `El archivo trae ${cortes.length} fechas de corte; los saldos iniciales de la nube son a una sola fecha.` };
    saldosNube = saldosParaGuardar(leido.saldos);
    resumen = datos.tipo === "historico_saldos" ? `${leido.saldos.length} saldos al corte.` : `${miles(saldosNube.length)} saldos por cuenta, tercero y centro de costo, al ${(cortes[0] ?? "").split("-").reverse().join("/")}.`;
  } else {
    const leido = leerPartidas(contenido);
    if (!leido.legible) return { ok: false, mensaje: leido.motivo };
    periodo = mesDe(leido.partidas.map((p) => p.fecha));
    resumen = `${leido.partidas.length} ${leido.partidas.length === 1 ? "partida abierta" : "partidas abiertas"} al corte.`;
  }
  if (periodo === null) return { ok: false, mensaje: "El archivo no trae ninguna fila." };

  // La fuente: el archivo tal como llegó. La misma exportación otra vez lleva ocurrencia 2 (como toda fuente).
  const huella = createHash("sha256").update(contenido, "utf8").digest("hex");
  const { count } = await cliente.from("fuentes").select("id", { count: "exact", head: true }).eq("huella", huella);
  const nombre = datos.nombre.trim().replace(/[\\/]/g, "-").slice(0, 120) || TIPOS_DE_EXPORTACION[datos.tipo].archivo;
  let fuente: string | null = null;
  for (let ocurrencia = (count ?? 0) + 1, intento = 0; intento < 5 && fuente === null; intento += 1, ocurrencia += 1) {
    const { data, error } = await cliente.from("fuentes")
      .insert({ empresa_id: perfil.empresa_id, sede_id: null, modulo: "migracion", periodo, tipo: datos.tipo, nombre, formato: "csv", contenido, huella, ocurrencia, cargada_por: perfil.id })
      .select("id").maybeSingle();
    if (!error && data) fuente = String(data.id);
    else if (error?.code !== "23505") return { ok: false, mensaje: "No se pudo cargar el archivo: las exportaciones del escritorio las carga la dueña o el contador." };
  }
  if (fuente === null) return { ok: false, mensaje: "Ese archivo ya se cargó varias veces." };
  await cliente.from("bitacora").insert({ empresa_id: perfil.empresa_id, quien: perfil.id, accion: "fuente.cargar", entidad: "fuentes", entidad_id: fuente, detalle: { modulo: "migracion", archivo: nombre } });

  if (datos.tipo === "saldos_iniciales_nube") {
    const { data, error } = await cliente.rpc("saldos_nube_guardar", { p_carga: fuente, p_saldos: saldosNube });
    if (error) return { ok: false, mensaje: error.code === "42501" ? "Solo la dueña o el contador cargan los saldos iniciales de la nube." : "La base no aceptó los saldos iniciales de la nube.", fuente };
    return { ok: true, fuente, resumen, nuevos: Number((data as { guardados?: number } | null)?.guardados ?? 0), yaEstaban: 0, rechazados: 0, reemplazados: Number((data as { reemplazados?: number } | null)?.reemplazados ?? 0) };
  }
  if (datos.tipo !== "historico_movimiento") return { ok: true, fuente, resumen, nuevos: 0, yaEstaban: 0, rechazados: 0 };
  const guardado = await guardarDocumentos(cliente, fuente, documentos, alAvanzar);
  if (!guardado.ok) return { ok: false, mensaje: guardado.mensaje, fuente, guardados: guardado.guardados };
  return { ok: true, fuente, resumen, nuevos: guardado.nuevos, yaEstaban: guardado.yaEstaban, rechazados };
}

// R43 · Los saldos de la nube como los guarda saldos_nube_guardar (migración 152): el mismo par de cuenta, tercero y
// centro de costo una sola vez, con su saldo partido en débito o crédito, en centavos como texto.
export function saldosParaGuardar(saldos: readonly SaldoMigrado[]): { fecha_corte: string; cuenta: string; tercero_nit: string; centro_costo: string; saldo_debito_centavos: string; saldo_credito_centavos: string }[] {
  const suma = new Map<string, SaldoMigrado>();
  for (const s of saldos) {
    const llave = [s.corte, s.cuenta, s.tercero_nit, s.centro_costo].join("\u0000");
    const actual = suma.get(llave);
    suma.set(llave, actual ? { ...actual, saldo: centavos(actual.saldo + s.saldo) } : s);
  }
  return [...suma.values()].map((s) => ({
    fecha_corte: s.corte, cuenta: s.cuenta, tercero_nit: s.tercero_nit, centro_costo: s.centro_costo,
    saldo_debito_centavos: (s.saldo > 0n ? s.saldo : 0n).toString(), saldo_credito_centavos: (s.saldo < 0n ? -s.saldo : 0n).toString(),
  }));
}

// Lo que dice la pantalla al terminar: el resumen de la lectura y lo que pasó al guardar.
export function avisoDeCarga(r: Extract<ResultadoDeExportacion, { ok: true }>, tipo: TipoDeExportacion): string {
  if (tipo === "saldos_iniciales_nube") return `${TIPOS_DE_EXPORTACION[tipo].nombre}: ${r.resumen}${(r.reemplazados ?? 0) > 0 ? " Reemplazan los que había a esa fecha." : ""}`;
  if (tipo !== "historico_movimiento") return `${TIPOS_DE_EXPORTACION[tipo].nombre}: ${r.resumen}`;
  const guardados = r.nuevos === 0 ? "Ninguno es nuevo" : `${r.nuevos === 1 ? "Quedó guardado 1" : `Quedaron guardados ${miles(r.nuevos)}`} en el histórico`;
  const ya = r.yaEstaban === 0 ? "" : `; ${miles(r.yaEstaban)} ya ${r.yaEstaban === 1 ? "estaba" : "estaban"} y no se repiten`;
  return `${r.resumen} ${guardados}${ya}.`;
}

// --- La consulta (R42): por tercero, documento, fechas y sede, con la sesión de quien consulta ----------------------
// Cada condición va por un índice de la migración 125 o 150: con el NIT, (empresa, tercero, fecha); con el documento,
// la llave o (empresa, número); con la sede, (empresa, sede, fecha); con solo fechas, (empresa, fecha). El nombre
// primero se busca en historico_terceros (un renglón por tercero) y sigue por sus NIT.
export const TOPE_DE_DOCUMENTOS = 200;

export interface DocumentoEncontrado {
  id: string; tipo_documento: string; prefijo: string; numero: string; fecha: string; tercero_nit: string | null; tercero_nombre: string | null;
  centro_costo: string | null; sede_id: string | null; documento_externo: string | null; anulado: boolean;
}

export async function buscarEnElHistorico(cliente: SupabaseClient, b: Busqueda): Promise<{ documentos: DocumentoEncontrado[]; total: number; error: boolean }> {
  let nits: string[] | null = b.nit ? [b.nit] : null;
  if (b.nombre) {
    const { data, error } = await cliente.from("historico_terceros").select("tercero_nit").ilike("tercero_nombre", `%${b.nombre}%`).limit(50);
    if (error) return { documentos: [], total: 0, error: true };
    nits = [...(nits ?? []), ...(data ?? []).map((t) => String(t.tercero_nit))];
    if (nits.length === 0) return { documentos: [], total: 0, error: false };
  }
  let consulta = cliente.from("historico_documentos")
    .select("id, tipo_documento, prefijo, numero, fecha, tercero_nit, tercero_nombre, centro_costo, sede_id, documento_externo, anulado", { count: "exact" });
  if (nits) consulta = nits.length === 1 ? consulta.eq("tercero_nit", nits[0] ?? "") : consulta.in("tercero_nit", nits);
  if (b.numero) consulta = consulta.eq("numero", b.numero);
  if (b.tipo) consulta = consulta.eq("tipo_documento", b.tipo);
  if (b.prefijo) consulta = consulta.eq("prefijo", b.prefijo);
  if (b.sede) consulta = consulta.eq("sede_id", b.sede);
  if (b.desde) consulta = consulta.gte("fecha", b.desde);
  if (b.hasta) consulta = consulta.lte("fecha", b.hasta);
  const { data, count, error } = await consulta.order("fecha", { ascending: false }).order("tipo_documento").order("numero").limit(TOPE_DE_DOCUMENTOS);
  if (error) return { documentos: [], total: 0, error: true };
  return { documentos: (data ?? []) as DocumentoEncontrado[], total: count ?? 0, error: false };
}

export interface RenglonEncontrado {
  orden: number; fecha: string; cuenta: string; tercero_nit: string | null; tercero_nombre: string | null; centro_costo: string | null;
  sede_id: string | null; detalle: string; debito_centavos: string; credito_centavos: string; documento_cruce: string | null; vencimiento: string | null;
}

// El documento entero, con sus renglones en orden (índice por documento).
export async function documentoDelHistorico(cliente: SupabaseClient, id: string): Promise<{ documento: DocumentoEncontrado; renglones: RenglonEncontrado[] } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [{ data: documento }, { data: renglones }] = await Promise.all([
    cliente.from("historico_documentos").select("id, tipo_documento, prefijo, numero, fecha, tercero_nit, tercero_nombre, centro_costo, sede_id, documento_externo, anulado").eq("id", id).maybeSingle(),
    cliente.from("historico_renglones").select("orden, fecha, cuenta, tercero_nit, tercero_nombre, centro_costo, sede_id, detalle, debito_centavos, credito_centavos, documento_cruce, vencimiento").eq("documento_id", id).order("orden"),
  ]);
  if (!documento) return null;
  return { documento: documento as DocumentoEncontrado, renglones: ((renglones ?? []) as Record<string, unknown>[]).map((r) => ({ ...r, debito_centavos: String(r.debito_centavos), credito_centavos: String(r.credito_centavos) }) as RenglonEncontrado) };
}

// Cuánto hay cargado: documentos y de qué fecha a qué fecha. Sin nada, la pantalla dice qué pedir.
export async function resumenDelHistorico(cliente: SupabaseClient): Promise<{ documentos: number; desde: string | null; hasta: string | null }> {
  const [{ count }, { data: primero }, { data: ultimo }] = await Promise.all([
    cliente.from("historico_documentos").select("id", { count: "exact", head: true }),
    cliente.from("historico_documentos").select("fecha").order("fecha").limit(1),
    cliente.from("historico_documentos").select("fecha").order("fecha", { ascending: false }).limit(1),
  ]);
  return { documentos: count ?? 0, desde: (primero?.[0]?.fecha as string | undefined) ?? null, hasta: (ultimo?.[0]?.fecha as string | undefined) ?? null };
}

// --- R43 · El cuadre contra los saldos iniciales de la nube, con la sesión de quien consulta ---------------------------
// Lee los saldos de la nube (tabla de R25), el saldo del histórico por cuenta y tercero hasta ese corte y la numeración
// por tipo y mes (migración 152), y los cuadra con nucleo/historico.ts. Sin saldos de la nube o sin histórico, dice qué
// falta. Los nombres de los terceros salen de historico_terceros.
export type EstadoDelCuadre =
  | { estado: "falta"; faltaMovimiento: boolean; faltaNube: boolean }
  | { estado: "error" }
  | { estado: "listo"; cuadre: Cuadre; nombres: Map<string, string> };

export async function cuadreDelHistorico(cliente: SupabaseClient, documentosCargados: number): Promise<EstadoDelCuadre> {
  const { data: nube, error } = await cliente.from("saldos_iniciales_nube")
    .select("fecha_corte, cuenta, tercero_nit, centro_costo, saldo_debito_centavos, saldo_credito_centavos")
    .order("fecha_corte", { ascending: false }).order("cuenta").order("tercero_nit").order("centro_costo").limit(20_000);
  if (error) return { estado: "error" };
  const saldos: SaldoMigrado[] = ((nube ?? []) as Record<string, unknown>[]).map((s) => ({
    corte: String(s.fecha_corte), cuenta: String(s.cuenta), tercero_nit: String(s.tercero_nit ?? ""), centro_costo: String(s.centro_costo ?? ""),
    saldo: centavos(BigInt(String(s.saldo_debito_centavos)) - BigInt(String(s.saldo_credito_centavos))),
  }));
  if (saldos.length === 0 || documentosCargados === 0) return { estado: "falta", faltaMovimiento: documentosCargados === 0, faltaNube: saldos.length === 0 };
  const corte = saldos[0]?.corte ?? "";
  const [{ data: historico, error: e1 }, { data: numeracion, error: e2 }] = await Promise.all([
    cliente.rpc("historico_por_cuenta_y_tercero", { p_corte: corte }),
    cliente.rpc("historico_numeracion"),
  ]);
  if (e1 || e2) return { estado: "error" };
  const porCuenta = ((historico ?? []) as { cuenta: string; tercero_nit: string; saldo_centavos: number | string }[]).map((h) => ({ cuenta: h.cuenta, tercero_nit: h.tercero_nit, saldo: centavos(BigInt(String(h.saldo_centavos))) }));
  const numeros = ((numeracion ?? []) as Numeracion[]).map((n) => ({ tipo_documento: n.tipo_documento, prefijo: n.prefijo, mes: n.mes, numeros: n.numeros }));
  const nits = [...new Set([...porCuenta.map((h) => h.tercero_nit), ...saldos.map((s) => s.tercero_nit)].filter((n) => n !== ""))];
  const { data: terceros } = nits.length === 0 ? { data: [] } : await cliente.from("historico_terceros").select("tercero_nit, tercero_nombre").in("tercero_nit", nits);
  const nombres = new Map(((terceros ?? []) as { tercero_nit: string; tercero_nombre: string }[]).filter((t) => t.tercero_nombre !== "").map((t) => [t.tercero_nit, t.tercero_nombre]));
  return { estado: "listo", cuadre: cuadreContraLaNube(porCuenta, saldos, numeros, nombres), nombres };
}
