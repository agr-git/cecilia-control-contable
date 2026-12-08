// Leer el buzón de recepción (R4) y revisar «No llegó a World Office». Corre en el servidor, con la sesión de quien
// lee: la base decide si puede (quien revisa compras de todas las sedes) y guarda cada correo una sola vez.
// Lo usan `pnpm buzon`, «Leer el buzón» en Compras, «Procesar» de compras y el demo. Nunca escribe la clave.
// R41.5: la lectura sola (`pnpm buzon --diaria` y /api/buzon/diaria) entra con la llave de servicio y la empresa
// explícita; la base la anota «sola». Cada lectura, también la que falla, queda en buzon_registro.
import type { SupabaseClient } from "@supabase/supabase-js";
import { clasificar } from "../../nucleo/buzon/clasificar";
import { operadoresDeParametros, PREFIJO_DEL_OPERADOR } from "../../nucleo/buzon/planilla";
import { leerMensaje } from "../../nucleo/buzon/mime";
import { formatoPesos, centavos } from "../../nucleo/dinero";
import { hoy as hoyEnBogota } from "../../nucleo/tiempo";
import { cruzarBuzonConWo, diasDeEspera, llaveDeFactura, PARAMETRO_DIAS, type CompraEnWo, type FacturaEnBuzon } from "../../motores/compras/no-llego";
import { buzonDelEntorno, leerBuzon, type DatosDelBuzon, type MensajeTraido } from "./imap";

const BUZON = "recepcion";
const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
const PROPIOS = new Set(["42501", "CC014", "22023"]);
const mensajeDe = (error: { code?: string; message?: string }, porOmision: string): string =>
  error.message && PROPIOS.has(error.code ?? "") && !/permission denied|row-level security/i.test(error.message) ? error.message : porOmision;

export type PorClase = { factura_electronica: number; soporte: number; otro: number; planilla_pila: number };
const CLASES = ["factura_electronica", "soporte", "otro", "planilla_pila"] as const;

export type ResultadoDelBuzon =
  | { ok: true; nuevos: number; repetidos: number; porClase: PorClase; fuentes: number; noLlegaron: number; llegaron: number; quedanMas: boolean }
  | { ok: false; mensaje: string };

// Cómo se dice una lectura en pantalla y en la terminal.
export function resumenDelBuzon(r: Extract<ResultadoDelBuzon, { ok: true }>): string {
  const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  if (r.nuevos === 0) {
    const base = "No llegó nada nuevo al buzón.";
    return r.noLlegaron + r.llegaron === 0 ? base : `${base}${r.noLlegaron > 0 ? ` ${plural(r.noLlegaron, "factura no llegó", "facturas no llegaron")} a World Office.` : ""}${r.llegaron > 0 ? ` ${plural(r.llegaron, "factura ya llegó", "facturas ya llegaron")} a World Office.` : ""}`;
  }
  const partes = [
    `${plural(r.nuevos, "correo nuevo", "correos nuevos")} en el buzón: ${plural(r.porClase.factura_electronica, "factura electrónica", "facturas electrónicas")}, ${plural(r.porClase.soporte, "soporte", "soportes")} sin factura electrónica${r.porClase.planilla_pila > 0 ? `, ${plural(r.porClase.planilla_pila, "correo de la planilla de seguridad social", "correos de la planilla de seguridad social")}` : ""} y ${plural(r.porClase.otro, "otro", "otros")}.`,
  ];
  if (r.noLlegaron > 0) partes.push(`${plural(r.noLlegaron, "factura no llegó", "facturas no llegaron")} a World Office: mírala${r.noLlegaron === 1 ? "" : "s"} en «Necesita atención».`);
  if (r.llegaron > 0) partes.push(`${plural(r.llegaron, "factura ya llegó", "facturas ya llegaron")} a World Office.`);
  if (r.quedanMas) partes.push("Quedan más correos: léelo otra vez.");
  return partes.join(" ");
}

async function revisaTodas(cliente: SupabaseClient): Promise<boolean> {
  const { data } = await cliente.rpc("tiene_permiso", { modulo: "compras", sede: null, accion: "aprobar" });
  return data === true;
}

export interface OpcionesDelBuzon {
  hoy?: string;
  tope?: number;
  registrar?: (linea: string) => void;
  // R41.5: solo la lectura sola, con la llave de servicio. Con una sesión no se da: la empresa es la de quien lee.
  empresa?: string;
}

// Anota la lectura en buzon_registro. Si no se puede anotar, se dice en el registro de la terminal y sigue: la
// lectura ya quedó (o ya falló) y lo que dice la pantalla es lo último anotado.
async function anotar(cliente: SupabaseClient, r: { ok: boolean; nuevos: number; porClase: PorClase | null; error: string }, opciones: OpcionesDelBuzon): Promise<void> {
  const { error } = await cliente.rpc("buzon_anotar_lectura", {
    p_buzon: BUZON, p_ok: r.ok, p_nuevos: r.nuevos, p_por_clase: r.porClase ?? {}, p_error: r.error, ...(opciones.empresa ? { p_empresa: opciones.empresa } : {}),
  });
  if (error) opciones.registrar?.(`buzón: no se pudo anotar la lectura (${error.code ?? "sin código"})`);
}

export async function leerElBuzon(cliente: SupabaseClient, datos: DatosDelBuzon, opciones: OpcionesDelBuzon = {}): Promise<ResultadoDelBuzon> {
  const r = await leerYGuardar(cliente, datos, opciones);
  if (r.ok || r.anotar) await anotar(cliente, r.ok ? { ok: true, nuevos: r.nuevos, porClase: r.porClase, error: "" } : { ok: false, nuevos: 0, porClase: null, error: r.mensaje }, opciones);
  if (r.ok) return r;
  return { ok: false, mensaje: r.mensaje };
}

async function leerYGuardar(cliente: SupabaseClient, datos: DatosDelBuzon, opciones: OpcionesDelBuzon): Promise<Extract<ResultadoDelBuzon, { ok: true }> | { ok: false; mensaje: string; anotar: boolean }> {
  const empresa = opciones.empresa;
  // Antes de conectarse: quien no puede guardar no abre el buzón (y no se anota: no tiene cómo).
  if (!empresa && !(await revisaTodas(cliente))) return { ok: false, anotar: false, mensaje: "El buzón de la empresa lo lee quien revisa las compras de todas las sedes." };
  // Con la llave de servicio no hay seguridad por fila que filtre la empresa: se filtra aquí. Sin ella, la que sobra.
  const lecturas = cliente.from("buzon_lecturas").select("uidvalidity, ultimo_uid").eq("buzon", BUZON);
  const delOperador = cliente.from("parametros").select("clave, valor, vigente_desde").like("clave", `${PREFIJO_DEL_OPERADOR}%`);
  const [{ data: estado }, { data: parametros }] = await Promise.all([
    (empresa ? lecturas.eq("empresa_id", empresa) : lecturas).maybeSingle(),
    empresa ? delOperador.eq("empresa_id", empresa) : delOperador,
  ]);
  const operadores = operadoresDeParametros((parametros ?? []).map((p) => ({ clave: texto(p.clave), valor: texto(p.valor), vigente_desde: texto(p.vigente_desde) })), opciones.hoy ?? hoyEnBogota());

  const total = { nuevos: 0, repetidos: 0, fuentes: 0, porClase: { factura_electronica: 0, soporte: 0, otro: 0, planilla_pila: 0 } as PorClase };
  let alGuardar = "";
  const guardar = async (lote: MensajeTraido[], uidvalidity: number): Promise<boolean> => {
    const mensajes = [];
    for (const m of lote) {
      const c = clasificar(await leerMensaje(m.fuente), m.recibidoEn, operadores);
      mensajes.push({ ...c, uid: m.uid, facturas: c.facturas.map((f) => ({ ...f, llave: llaveDeFactura(f) })) });
    }
    const { data, error } = await cliente.rpc("buzon_guardar", { p_buzon: BUZON, p_uidvalidity: uidvalidity, p_ultimo_uid: Math.max(...lote.map((m) => m.uid)), p_mensajes: mensajes, ...(empresa ? { p_empresa: empresa } : {}) });
    if (error) {
      alGuardar = mensajeDe(error, `No se pudieron guardar los correos del buzón (${error.code ?? "sin código"}).`);
      return false;
    }
    const d = (data ?? {}) as { nuevos?: number; repetidos?: number; fuentes?: number; por_clase?: Partial<PorClase> };
    total.nuevos += d.nuevos ?? 0;
    total.repetidos += d.repetidos ?? 0;
    total.fuentes += d.fuentes ?? 0;
    for (const k of CLASES) total.porClase[k] += d.por_clase?.[k] ?? 0;
    return true;
  };
  const leido = await leerBuzon(datos, { ultimoUid: Number(estado?.ultimo_uid ?? 0), uidvalidity: estado ? Number(estado.uidvalidity) : null }, guardar, { tope: opciones.tope, registrar: opciones.registrar });
  if (!leido.ok) return { ok: false, anotar: true, mensaje: alGuardar || leido.mensaje };

  const cruce = await revisarNoLlegados(cliente, opciones.hoy, empresa);
  if (!cruce.ok) return { ...cruce, anotar: true };
  return { ok: true, ...total, noLlegaron: cruce.abiertas, llegaron: cruce.resueltas, quedanMas: leido.quedanMas };
}

// R41.5 · La lectura sola, la del trabajo programado: con la llave de servicio y la empresa del buzón (la única, o
// la de BUZON_EMPRESA_NIT si hay varias). Sin las variables del buzón anota «sin buzón configurado» y no falla.
export const SIN_BUZON = "Sin buzón configurado.";
export type ResultadoDeLaLecturaSola = (Extract<ResultadoDelBuzon, { ok: true }> & { sinBuzon?: false }) | { ok: true; sinBuzon: true; mensaje: string } | { ok: false; mensaje: string };

export async function empresaDeLaLecturaSola(servicio: SupabaseClient, variables: Record<string, string | undefined> = process.env): Promise<{ ok: true; empresa: string } | { ok: false; mensaje: string }> {
  const nit = variables.BUZON_EMPRESA_NIT?.trim();
  const { data, error } = await servicio.from("empresas").select("id, nit").limit(50);
  if (error) return { ok: false, mensaje: `No se pudo leer la empresa del buzón (${error.code ?? "sin código"}).` };
  const sinDv = (v: string) => v.replace(/\D/g, "").slice(0, 9);
  const candidatas = (data ?? []).filter((e) => !nit || sinDv(texto(e.nit)) === sinDv(nit));
  if (candidatas.length !== 1) return { ok: false, mensaje: nit ? "Ninguna empresa tiene el NIT de BUZON_EMPRESA_NIT." : "Hay más de una empresa: falta BUZON_EMPRESA_NIT para saber de cuál es el buzón." };
  return { ok: true, empresa: texto(candidatas[0]?.id) };
}

export async function leerElBuzonSolo(servicio: SupabaseClient, opciones: OpcionesDelBuzon & { variables?: Record<string, string | undefined>; datos?: DatosDelBuzon | null } = {}): Promise<ResultadoDeLaLecturaSola> {
  const variables = opciones.variables ?? process.env;
  const empresa = opciones.empresa ? { ok: true as const, empresa: opciones.empresa } : await empresaDeLaLecturaSola(servicio, variables);
  if (!empresa.ok) return empresa;
  const datos = opciones.datos === undefined ? buzonDelEntorno(variables) : opciones.datos;
  if (!datos) {
    await anotar(servicio, { ok: false, nuevos: 0, porClase: null, error: SIN_BUZON }, { ...opciones, empresa: empresa.empresa });
    return { ok: true, sinBuzon: true, mensaje: SIN_BUZON };
  }
  return leerElBuzon(servicio, datos, { ...opciones, empresa: empresa.empresa });
}

// La API devuelve como máximo mil filas por consulta (con `.limit(10000)` también): con los catorce meses del demo hay
// más de tres mil compras leídas y las de octubre quedaban por fuera del cruce (R11). Se piden por páginas.
const PAGINA_DE_COMPRAS = 1000;
async function comprasLeidasDeWo(cliente: SupabaseClient, empresa?: string): Promise<{ data: Record<string, unknown>[]; error: { code?: string } | null }> {
  const data: Record<string, unknown>[] = [];
  for (let desde = 0; ; desde += PAGINA_DE_COMPRAS) {
    const consulta = cliente.from("compras_wo").select("id_wo, tipo, proveedor, prefijo_externo, numero_externo, cufe:datos->>cufe");
    const { data: pagina, error } = await (empresa ? consulta.eq("empresa_id", empresa) : consulta)
      .order("id_wo").range(desde, desde + PAGINA_DE_COMPRAS - 1);
    if (error) return { data, error };
    data.push(...(pagina ?? []));
    if ((pagina ?? []).length < PAGINA_DE_COMPRAS) return { data, error: null };
  }
}

// El cruce del buzón con las compras leídas de World Office, y lo que abre o cierra. Lo corre también «Procesar» de
// compras: una compra que World Office causó después (reprocesada) cierra su «No llegó a World Office».
export async function revisarNoLlegados(cliente: SupabaseClient, dia: string = hoyEnBogota(), empresa?: string): Promise<{ ok: true; abiertas: number; resueltas: number; esperando: number } | { ok: false; mensaje: string }> {
  // R41.5: con la llave de servicio no hay seguridad por fila que filtre la empresa: se filtra aquí.
  const correos = cliente.from("buzon_mensajes").select("id, recibido_dia, asunto, facturas").eq("clase", "factura_electronica");
  const dias = cliente.from("parametros").select("clave, valor, unidad, vigente_desde, estado, fuente").eq("clave", PARAMETRO_DIAS);
  const [mensajes, compras, parametros] = await Promise.all([
    (empresa ? correos.eq("empresa_id", empresa) : correos).order("recibido_dia").limit(5000),
    comprasLeidasDeWo(cliente, empresa),
    empresa ? dias.eq("empresa_id", empresa) : dias,
  ]);
  const error = mensajes.error ?? compras.error ?? parametros.error;
  if (error) return { ok: false, mensaje: `No se pudo revisar el buzón contra World Office (${error.code ?? "sin código"}).` };

  const asuntoDe = new Map<string, string>();
  const facturas: FacturaEnBuzon[] = (mensajes.data ?? []).flatMap((m) => {
    asuntoDe.set(texto(m.id), texto(m.asunto));
    return (Array.isArray(m.facturas) ? m.facturas : []).map((f: Record<string, unknown>) => {
      const proveedor = (f.proveedor ?? {}) as { identificacion?: string; nombre?: string };
      return {
        mensaje_id: texto(m.id), tipo: f.tipo === "NCC" ? "NCC" : "FC", proveedor: { identificacion: texto(proveedor.identificacion), nombre: texto(proveedor.nombre) },
        numero: texto(f.numero), prefijo: texto(f.prefijo), consecutivo: texto(f.consecutivo), cufe: texto(f.cufe), fecha: texto(f.fecha),
        total_centavos: texto(f.total_centavos) || "0", recibida_dia: texto(m.recibido_dia),
      } satisfies FacturaEnBuzon;
    });
  });
  if (facturas.length === 0) return { ok: true, abiertas: 0, resueltas: 0, esperando: 0 };
  const enWo: CompraEnWo[] = (compras.data ?? []).map((c: Record<string, unknown>) => ({
    id_wo: Number(c.id_wo), tipo: texto(c.tipo), proveedor: texto(c.proveedor), prefijo_externo: texto(c.prefijo_externo), numero_externo: texto(c.numero_externo), cufe: texto(c.cufe),
  }));
  const params = (parametros.data ?? []).map((p) => ({ clave: texto(p.clave), valor: texto(p.valor), unidad: texto(p.unidad), vigente_desde: texto(p.vigente_desde), estado: p.estado === "verificado" ? "verificado" as const : "supuesto" as const, fuente: texto(p.fuente) }));
  const r = cruzarBuzonConWo({ facturas, compras: enWo, hoy: dia, dias: diasDeEspera(params, dia) });

  const fecha = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : d);
  const faltan = r.faltan.map(({ factura: f, llave, dias }) => ({
    llave,
    detalle: {
      proveedor: f.proveedor.nombre, nit: f.proveedor.identificacion, tipo: f.tipo === "NCC" ? "Nota crédito" : "Factura", fecha_de_la_factura: fecha(f.fecha),
      total: formatoPesos(centavos(BigInt(/^-?\d+$/.test(f.total_centavos) ? f.total_centavos : "0"))), llego_al_buzon: fecha(f.recibida_dia), dias_sin_llegar: String(dias),
      correo: asuntoDe.get(f.mensaje_id) ?? "",
    },
  }));
  const { data, error: alAplicar } = await cliente.rpc("buzon_aplicar_cruce", { p_faltan: faltan, p_llegaron: r.llegaron.map((x) => ({ llave: x.llave, id_wo: x.id_wo })), ...(empresa ? { p_empresa: empresa } : {}) });
  if (alAplicar) return { ok: false, mensaje: mensajeDe(alAplicar, `No se pudo revisar el buzón contra World Office (${alAplicar.code ?? "sin código"}).`) };
  const d = (data ?? {}) as { abiertas?: number; resueltas?: number };
  return { ok: true, abiertas: d.abiertas ?? 0, resueltas: d.resueltas ?? 0, esperando: r.esperando.length };
}

export async function reclasificarMensaje(cliente: SupabaseClient, mensaje: string, clase: "soporte" | "otro"): Promise<{ ok: true; fuentes: number } | { ok: false; mensaje: string }> {
  const { data, error } = await cliente.rpc("buzon_reclasificar", { p_mensaje: mensaje, p_clase: clase });
  if (error) return { ok: false, mensaje: mensajeDe(error, "No se pudo reclasificar ese correo.") };
  return { ok: true, fuentes: Number((data as { fuentes?: number } | null)?.fuentes ?? 0) };
}
