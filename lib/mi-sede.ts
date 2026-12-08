// R17 · Lo que lee Mi sede del colaborador, con su sesión (la seguridad por fila decide qué ve): te_falta_hoy(),
// lo_que_mande() y quien_atiende() (migraciones 108 y 115), las compras por confirmar con su detalle y los archivos
// que la sede debe cargar en el mes. Ordenar y poner palabras es nucleo/mi-sede.ts. Solo corre en el servidor.
import type { SupabaseClient } from "@supabase/supabase-js";
import { primerUsoPendiente } from "@/lib/primer-uso";
import { pendientesDeRecibo, proveedorDe, type CompraPorConfirmar } from "@/lib/recibos";
import { pesos } from "@/nucleo/palabras";
import { pendientesDeSede } from "@/nucleo/panel";
import { fechaEnBogota, periodoDe } from "@/nucleo/tiempo";
import type { ArchivoEsperado, FilaMande, FilaTeFalta } from "@/nucleo/mi-sede";

const DIA_MS = 86_400_000;
export const DIAS_DE_LO_QUE_MANDASTE = 14;
// R46: el tope de filas de la API (max_rows de PostgREST, 1000 en Supabase): si una lectura llega a él, pudo cortarse.
const TOPE_DE_FUENTES = 1000;
const mesesAntes = (periodo: string, n: number): string => {
  const [a, m] = periodo.split("-").map(Number) as [number, number];
  const total = a * 12 + (m - 1) - n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
};

export interface SedeDelColaborador {
  id: string;
  nombre: string;
  creada_en: string | null;
  origen_ventas: string | null;
}

export async function sedeDelColaborador(cliente: SupabaseClient, sede: string): Promise<SedeDelColaborador | null> {
  const { data, error } = await cliente.from("sedes").select("id, nombre, creada_en, origen_ventas").eq("id", sede).maybeSingle();
  if (error || !data) return null;
  return { id: String(data.id), nombre: String(data.nombre), creada_en: data.creada_en ? String(data.creada_en) : null, origen_ventas: data.origen_ventas ? String(data.origen_ventas) : null };
}

// Los módulos donde esta persona carga, en su sede.
export async function modulosDondeCarga(cliente: SupabaseClient, perfil: string, sede: string): Promise<string[]> {
  const { data } = await cliente.from("permisos").select("modulo, sede_id").eq("perfil_id", perfil).eq("accion", "cargar");
  return [...new Set((data ?? []).filter((p) => p.sede_id === null || p.sede_id === sede).map((p) => String(p.modulo)))];
}

// R36: la última sugerencia de compra de la sede (Planeación), para «Lo que te toca pedir esta semana». La base solo la
// deja leer a quien tiene «ver» de Planeación en esa sede (reportes_leer, tiene_permiso). Nulo si no hay o no se pudo leer.
export interface PedidoDeLaSede {
  periodo: string;
  generado_en: string;
  filas: Record<string, string>[];
}
export async function sugerenciaDeCompra(cliente: SupabaseClient, sede: string): Promise<PedidoDeLaSede | null> {
  const { data, error } = await cliente.from("reportes").select("periodo, generado_en, filas").eq("modulo", "planeacion").eq("sede_id", sede).order("periodo", { ascending: false }).order("generado_en", { ascending: false }).limit(1);
  const fila = data?.[0];
  if (error || !fila || !Array.isArray(fila.filas)) return null;
  const filas = (fila.filas as unknown[])
    .filter((f): f is Record<string, unknown> => typeof f === "object" && f !== null && !Array.isArray(f))
    .map((f) => Object.fromEntries(Object.entries(f).map(([clave, valor]) => [clave, typeof valor === "string" ? valor : ""])));
  return { periodo: String(fila.periodo), generado_en: String(fila.generado_en), filas };
}

// Quien atiende un rol en la empresa (migración 115); nulo si no se pudo leer.
export async function quienAtiende(cliente: SupabaseClient, rol: "auxiliar" | "contador"): Promise<string | null> {
  const { data, error } = await cliente.rpc("quien_atiende", { p_rol: rol });
  return error || typeof data !== "string" ? null : data;
}

export interface MiSede {
  filas: FilaTeFalta[];
  compras: CompraPorConfirmar[];
  archivos: ArchivoEsperado[];
  documentos: Map<string, string>;
  mande: FilaMande[];
  proveedores: Map<string, string>;
  auxiliar: string | null;
  contador: string | null;
  mes: string;
  mesCerrado: boolean;
}

// Todo lo de la pantalla en una vuelta. Si te_falta_hoy() falla, falla todo: la pantalla dice que no pudo leer, y nunca
// «No te falta nada» (issue #1).
export async function leerMiSede(
  cliente: SupabaseClient,
  // R46: `armar`, si viene, trae la sede y los módulos leídos al mismo tiempo (leerPantallaMiSede); para leer basta el id.
  entrada: { sede: SedeDelColaborador; modulos: readonly string[]; hoy: string; armar?: () => Promise<{ sede: SedeDelColaborador | null; modulos: readonly string[] }> },
): Promise<{ ok: true; datos: MiSede } | { ok: false }> {
  const { hoy } = entrada;
  let { sede, modulos } = entrada;
  const desde = new Date(Date.parse(`${hoy}T00:00:00Z`) - DIAS_DE_LO_QUE_MANDASTE * DIA_MS).toISOString().slice(0, 10);
  const desdeDelAnio = mesesAntes(hoy.slice(0, 7), 12);
  const [falta, mande, compras, periodos, auxiliar, contador, todasLasFuentes] = await Promise.all([
    cliente.rpc("te_falta_hoy", { p_hoy: hoy }),
    cliente.rpc("lo_que_mande", { p_desde: desde }),
    pendientesDeRecibo(cliente, { sede: sede.id }),
    cliente.from("periodos").select("mes, estado, modulo").eq("sede_id", sede.id),
    quienAtiende(cliente, "auxiliar"),
    quienAtiende(cliente, "contador"),
    // R46: las fuentes de la sede de los últimos doce meses, en la misma vuelta (índice fuentes_por_sede); abajo se
    // toman las del mes de la sede, que sale de los periodos. Si ese mes es más viejo, o la lectura llegó al tope de
    // filas de la API, se leen otra vez solo las del mes, como antes: el resultado es siempre el mismo.
    cliente.from("fuentes").select("modulo, tipo, estado, periodo").eq("sede_id", sede.id).gte("periodo", desdeDelAnio).order("periodo").limit(TOPE_DE_FUENTES),
  ]);
  // Sin leer los periodos no se sabe el mes; sin las fuentes, qué archivo falta: mejor decir que no se pudo leer.
  if (falta.error || periodos.error) return { ok: false };
  if (entrada.armar) {
    const armado = await entrada.armar();
    if (!armado.sede) return { ok: false };
    ({ sede, modulos } = { sede: armado.sede, modulos: armado.modulos });
  }
  // R26 (#6): lo que llegó lo confirma quien tiene «cargar» en compras de la sede (recibo_registrar, migración 97). A
  // quien no, no se le ofrece: ni la tarea ni el botón (te_falta_hoy tampoco la trae desde la migración 129).
  const confirma = modulos.includes("compras");
  const filas = ((falta.data ?? []) as FilaTeFalta[])
    .filter((f) => confirma || f.tipo !== "compra_por_confirmar")
    .map((f) => ({ ...f, detalle: (f.detalle ?? {}) as Record<string, unknown> }));

  // El mes de la sede: el abierto más viejo (el que está en cierre); si no hay abierto, el de hoy.
  const filasPeriodo = (periodos.data ?? []) as { mes: string; estado: string; modulo: string }[];
  const abiertos = [...new Set(filasPeriodo.filter((p) => p.estado === "abierto").map((p) => String(p.mes)))].sort();
  const mes = abiertos[0] ?? periodoDe(new Date(`${hoy}T12:00:00Z`));
  const delMes = filasPeriodo.filter((p) => p.mes === mes);
  const mesCerrado = delMes.length > 0 && delMes.every((p) => p.estado === "cerrado");

  // Lo que la sede debe cargar en el mes (el conteo de inventario, el extracto): lo atrasado cuenta; lo demás, con plazo.
  if (todasLasFuentes.error) return { ok: false };
  const delAnio = (todasLasFuentes.data ?? []) as { modulo: string; tipo: string; estado: string; periodo: string }[];
  const otraVez = mes < desdeDelAnio || delAnio.length >= TOPE_DE_FUENTES
    ? await cliente.from("fuentes").select("modulo, tipo, estado").eq("sede_id", sede.id).eq("periodo", mes)
    : null;
  if (otraVez?.error) return { ok: false };
  const fuentes = otraVez ? ((otraVez.data ?? []) as { modulo: string; tipo: string; estado: string }[]) : delAnio.filter((f) => f.periodo === mes).map(({ modulo, tipo, estado }) => ({ modulo, tipo, estado }));
  const archivos = pendientesDeSede({
    modulos: modulos.filter((m) => m !== "compras"),
    periodo: mes,
    hoy,
    fuentes,
    ventasDeWorldOffice: sede.origen_ventas === "wo_pos",
    ...(sede.creada_en ? { abiertaEl: fechaEnBogota(sede.creada_en) } : {}),
  }).filter((p) => p.estado !== "cargado").map((p) => ({ modulo: p.modulo, tipo: p.tipo, nombre: p.nombre, corte: p.corte, estado: p.estado, diasDeAtraso: p.diasDeAtraso }));

  // Cómo se nombra el documento de una pregunta («Ferretería El Tornillo · $ 45.000») y el proveedor de lo que llegó
  // distinto, por el id de World Office de la compra. R46: las dos lecturas salen juntas.
  const conPregunta = [...new Set(filas.filter((f) => f.tipo === "pregunta" && f.objeto_id).map((f) => String(f.objeto_id)))];
  const filasMande = mande.error ? [] : ((mande.data ?? []) as FilaMande[]).map((f) => ({ ...f, detalle: (f.detalle ?? {}) as Record<string, unknown> }));
  const idsWo = filasMande.filter((f) => f.objeto === "recibo").map((f) => `wo:${String(f.detalle.id_wo)}`);
  const [deLasPreguntas, deLoQueLlego] = await Promise.all([
    conPregunta.length > 0 ? cliente.from("documentos").select("id, tercero, total_centavos, explicacion").in("id", conPregunta) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    idsWo.length > 0 ? cliente.from("documentos").select("llave_origen, tercero, explicacion").in("llave_origen", idsWo) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);
  const documentos = new Map<string, string>();
  for (const d of deLasPreguntas.data ?? []) documentos.set(String(d.id), `${proveedorDe(d.explicacion, d.tercero)} · ${pesos(String(d.total_centavos ?? "0"))}`);
  const proveedores = new Map<string, string>();
  for (const d of deLoQueLlego.data ?? []) proveedores.set(String(d.llave_origen).slice(3), proveedorDe(d.explicacion, d.tercero));

  return { ok: true, datos: { filas, compras: confirma ? compras : [], archivos, documentos, mande: filasMande, proveedores, auxiliar, contador, mes, mesCerrado } };
}

// R46 · Todo lo que lee la pantalla Mi sede, en dos vueltas a lo sumo: la guía de primer uso, la sede, los módulos donde
// carga, el pedido de la semana y lo que le falta hoy salen juntos. Lo que falta no espera a la sede ni a los módulos:
// se lee con el id de la sede y se arma cuando llegan. Antes iban de 5 a 6 vueltas en serie (docs/velocidad.md).
export async function leerPantallaMiSede(cliente: SupabaseClient, entrada: { perfilId: string; sedeId: string; hoy: string; vePlaneacion: boolean }): Promise<{
  guiaPendiente: boolean;
  sede: SedeDelColaborador | null;
  modulos: string[];
  pedido: PedidoDeLaSede | null;
  leido: { ok: true; datos: MiSede } | { ok: false };
}> {
  const { perfilId, sedeId, hoy, vePlaneacion } = entrada;
  const sede = sedeDelColaborador(cliente, sedeId);
  const modulos = modulosDondeCarga(cliente, perfilId, sedeId);
  // leerMiSede solo usa el id de la sede para leer; la sede y los módulos los necesita al armar, después de leer.
  const leido = leerMiSede(cliente, {
    sede: { id: sedeId, nombre: "", creada_en: null, origen_ventas: null },
    modulos: [],
    hoy,
    armar: async () => ({ sede: await sede, modulos: await modulos }),
  });
  const [guiaPendiente, s, m, pedido, l] = await Promise.all([primerUsoPendiente(cliente, perfilId), sede, modulos, vePlaneacion ? sugerenciaDeCompra(cliente, sedeId) : Promise.resolve(null), leido]);
  return { guiaPendiente, sede: s, modulos: m, pedido, leido: s ? l : { ok: false } };
}
