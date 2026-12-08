// Recibo del bien (R3, decisión 0005 b) punto 4): la sede confirma en «Mi sede» lo que llegó de una compra que
// World Office causó desde la DIAN. Es un dato de la plataforma: la API de World Office no expone los eventos RADIAN,
// así que aquí solo se sabe si la sede confirmó o si falta. Registrar, deshacer y revisar pasan por funciones de la
// base (supabase/migrations/97_recibo_del_bien.sql), que validan quién, la ventana de 5 s y abren o resuelven
// «Sin recibo del bien» y «Recibido distinto a lo facturado». Aquí solo están las llamadas y la lectura.
import type { SupabaseClient } from "@supabase/supabase-js";
import { hoy } from "../nucleo/tiempo";

export interface RenglonPorConfirmar {
  id: string; // el id del renglón en World Office
  descripcion: string;
  cantidad: string;
  unidad: string;
}

export interface CompraPorConfirmar {
  documento_id: string;
  id_wo: number;
  sede_id: string;
  proveedor: string;
  factura: string;
  fecha: string;
  total_centavos: string;
  forma_pago: string; // código de World Office, o vacío si no se conoce
  renglones: RenglonPorConfirmar[];
}

export interface ReciboVigente {
  id: string;
  como: "todo" | "distinto";
  quien: string; // nombre de quien confirmó, si quien consulta puede leerlo; si no, vacío
  registrado_por: string | null;
  cuando: string; // instante ISO
  nota: string;
  diferencias: { descripcion: string; facturada: string; recibida: string; diferencia: string }[];
}

export type ResultadoDeRecibo = { ok: true; id: string; hasta: string; diferencias: number } | { ok: false; mensaje: string; codigo?: string };

const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
const PROPIOS = new Set(["42501", "CC011", "CC013", "22023"]);

function mensajeDe(error: { code?: string; message?: string }, porOmision: string): string {
  return error.message && PROPIOS.has(error.code ?? "") && !/permission denied|row-level security/i.test(error.message) ? error.message : porOmision;
}

function renglonesDe(explicacion: unknown): RenglonPorConfirmar[] {
  const datos = ((explicacion ?? {}) as { datos?: Record<string, unknown> }).datos ?? {};
  try {
    const lista = JSON.parse(texto(datos["renglones_wo"]) || "[]") as Record<string, unknown>[];
    return Array.isArray(lista) ? lista.map((r) => ({ id: texto(r["id"]), descripcion: texto(r["descripcion"]), cantidad: texto(r["cantidad"]), unidad: texto(r["unidad"]) })) : [];
  } catch {
    return [];
  }
}

export function proveedorDe(explicacion: unknown, tercero: unknown): string {
  const campos = ((explicacion ?? {}) as { campos?: { campo?: string; valor?: string }[] }).campos ?? [];
  // El campo dice «Aseo Total S.A.S. (NIT 900100010)»: en Mi sede basta el nombre.
  return texto(campos.find((c) => c.campo === "Proveedor")?.valor).replace(/\s*\(NIT [^)]*\)$/, "") || texto(tercero);
}

// Las facturas de compra que causó World Office, con sede, que quien consulta puede ver (la colaboradora, solo las de
// su sede, por la seguridad por fila) y que todavía no tienen recibo vigente. Las más antiguas primero.
// R20: `otraVez` (el número de World Office de una compra cuyo recibo le devolvieron a la sede) la deja en la lista
// aunque ya tenga recibo: confirmarla otra vez reemplaza el anterior (recibo_registrar, 97).
export async function pendientesDeRecibo(cliente: SupabaseClient, filtro: { sede?: string; otraVez?: number } = {}): Promise<CompraPorConfirmar[]> {
  let consulta = cliente
    .from("documentos")
    .select("id, sede_id, fecha, tercero, total_centavos, llave_origen, explicacion")
    .eq("modulo", "compras")
    .eq("tipo_documento", "FC")
    .like("llave_origen", "wo:%")
    .not("estado", "in", "(descartado,reversado)")
    .order("fecha")
    .order("id")
    .limit(200);
  if (filtro.sede) consulta = consulta.eq("sede_id", filtro.sede);
  const { data: documentos, error } = await consulta;
  if (error || !documentos || documentos.length === 0) return [];
  const ids = documentos.map((d) => Number(texto(d.llave_origen).slice(3)));
  const { data: recibos } = await cliente.from("recibos_bien").select("id_wo").in("id_wo", ids).is("deshecho_en", null).is("reemplazado_por", null);
  const confirmadas = new Set((recibos ?? []).map((r) => Number(r.id_wo)));
  return documentos
    .map((d) => {
      const datos = ((d.explicacion ?? {}) as { datos?: Record<string, unknown> }).datos ?? {};
      return {
        documento_id: texto(d.id), id_wo: Number(texto(d.llave_origen).slice(3)), sede_id: texto(d.sede_id), proveedor: proveedorDe(d.explicacion, d.tercero),
        factura: texto(datos["numero"]), fecha: texto(d.fecha), total_centavos: texto(d.total_centavos), forma_pago: texto(datos["forma_pago"]), renglones: renglonesDe(d.explicacion),
      };
    })
    .filter((c) => (c.id_wo === filtro.otraVez || !confirmadas.has(c.id_wo)) && c.renglones.length > 0);
}

// El recibo vigente de una compra, o null si la sede no ha confirmado (o quien consulta no puede verlo).
export async function reciboDeLaCompra(cliente: SupabaseClient, idWo: number): Promise<ReciboVigente | null> {
  const { data } = await cliente
    .from("recibos_bien")
    .select("id, como, registrado_por, registrado_en, nota, diferencias")
    .eq("id_wo", idWo)
    .is("deshecho_en", null)
    .is("reemplazado_por", null)
    .maybeSingle();
  if (!data) return null;
  const registradoPor = data.registrado_por ? texto(data.registrado_por) : null;
  const { data: perfil } = registradoPor ? await cliente.from("perfiles").select("nombre").eq("id", registradoPor).maybeSingle() : { data: null };
  // R18: la auxiliar no lee perfiles; el nombre, sin el rol, sale de la función de la base (migración 108).
  const { data: enLaEmpresa } = registradoPor && !perfil ? await cliente.rpc("nombre_en_la_empresa", { p_perfil: registradoPor }) : { data: null };
  const quien = texto(perfil?.nombre) || (typeof enLaEmpresa === "string" ? enLaEmpresa.replace(/\s*\([^)]*\)\s*$/, "") : "");
  return {
    id: texto(data.id), como: data.como === "distinto" ? "distinto" : "todo", quien, registrado_por: registradoPor,
    cuando: texto(data.registrado_en), nota: texto(data.nota),
    diferencias: (Array.isArray(data.diferencias) ? data.diferencias : []).map((d: Record<string, unknown>) => ({
      descripcion: texto(d["descripcion"]), facturada: texto(d["facturada"]), recibida: texto(d["recibida"]), diferencia: texto(d["diferencia"]),
    })),
  };
}

// «Llegó todo» o «Llegó distinto», con la cantidad recibida de cada renglón por su id de World Office.
export async function registrarRecibo(
  cliente: SupabaseClient,
  entrada: { documento: string; como: "todo" | "distinto"; cantidades?: Record<string, string>; nota?: string; hoy?: string },
): Promise<ResultadoDeRecibo> {
  const { data, error } = await cliente.rpc("recibo_registrar", {
    p_documento: entrada.documento, p_como: entrada.como, p_cantidades: entrada.cantidades ?? {}, p_nota: entrada.nota ?? "", p_hoy: entrada.hoy ?? hoy(),
  });
  if (error) return { ok: false, mensaje: mensajeDe(error, "No se pudo guardar lo que llegó."), ...(error.code ? { codigo: error.code } : {}) };
  const d = (data ?? {}) as { id?: string; deshacer_hasta?: string; diferencias?: number };
  return { ok: true, id: texto(d.id), hasta: texto(d.deshacer_hasta), diferencias: Number(d.diferencias ?? 0) };
}

export async function deshacerRecibo(cliente: SupabaseClient, recibo: string, dia: string = hoy()): Promise<{ ok: true } | { ok: false; mensaje: string; codigo?: string }> {
  const { error } = await cliente.rpc("recibo_deshacer", { p_recibo: recibo, p_hoy: dia });
  if (error) return { ok: false, mensaje: mensajeDe(error, "No se pudo deshacer."), ...(error.code ? { codigo: error.code } : {}) };
  return { ok: true };
}

// Si un recibo todavía se puede deshacer: lo pregunta «Deshacer» cada segundo. Devuelve por qué no, o nada.
export async function porQueYaNoSeDeshace(cliente: SupabaseClient, recibo: string): Promise<string | null> {
  const { data } = await cliente.from("recibos_bien").select("deshecho_en, reemplazado_por").eq("id", recibo).maybeSingle();
  if (!data) return null;
  if (data.reemplazado_por) return "Ya se registró otro recibo que reemplaza a este.";
  return null;
}

// Abre «Sin recibo del bien» y «Recibido distinto a lo facturado» donde aplique, y resuelve lo que ya no aplica.
// Lo corre «Procesar» de compras; pide revisar compras de todas las sedes.
export async function revisarRecibos(cliente: SupabaseClient, dia: string = hoy()): Promise<{ ok: true; abiertas: number; resueltas: number } | { ok: false; mensaje: string }> {
  const { data, error } = await cliente.rpc("recibos_revisar", { p_hoy: dia });
  if (error) return { ok: false, mensaje: mensajeDe(error, "No se pudieron revisar los recibos del bien.") };
  const d = (data ?? {}) as { abiertas?: number; resueltas?: number };
  return { ok: true, abiertas: Number(d.abiertas ?? 0), resueltas: Number(d.resueltas ?? 0) };
}
