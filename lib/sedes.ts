// Abrir una sede, con la sesión de quien la abre. Solo corre en el servidor.
// Todo lo hace la función `sede_abrir` de la base, en un solo paso: crea la sede, copia las reglas propias de la
// sede elegida, abre sus periodos y deja bitácora. La base rechaza a quien no sea la dueña.
import type { SupabaseClient } from "@supabase/supabase-js";
import { validarSede, type SedeCruda } from "../nucleo/sedes";

export type ResultadoDeAbrir =
  | {
      ok: true;
      id: string;
      nombre: string;
      reglasCopiadas: number; // las propias de la sede de origen
      reglasGenerales: number; // las de toda la empresa: valen para la sede nueva sin copiarlas
      meses: string[];
      parametroDeIca: string;
      sinTarifaDeIca: boolean;
      faltanEnWorldOffice: string[]; // el centro de costo o la bodega que no están en el catálogo traído de World Office
    }
  | { ok: false; mensaje: string };

export async function abrirSede(cliente: SupabaseClient, cruda: SedeCruda): Promise<ResultadoDeAbrir> {
  const revisada = validarSede(cruda);
  if (!revisada.ok) return revisada;
  const sede = revisada.datos;

  const { data, error } = await cliente.rpc("sede_abrir", {
    p_nombre: sede.nombre, p_municipio: sede.municipio, p_codigo_municipio: sede.codigo_municipio, p_centro_costo: sede.centro_costo_wo, p_bodega: sede.bodega_wo,
    p_cuentas: sede.cuentas_bancarias, p_datafonos: sede.datafonos, p_hereda_de: sede.hereda_de, p_origen_ventas: sede.origen_ventas, p_tiene_aviso: sede.tiene_aviso,
  });
  if (error) {
    if (error.code === "42501") return { ok: false, mensaje: "Solo la dueña abre una sede." };
    if (error.code === "CC010" || error.code === "23505") return { ok: false, mensaje: `Ya hay una sede con el nombre ${sede.nombre}. Elige otro nombre.` };
    if (error.code === "CC009") return { ok: false, mensaje: error.message };
    return { ok: false, mensaje: "No se pudo abrir la sede. No quedó nada a medias: intenta otra vez." };
  }
  const respuesta = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  const id = String(respuesta.id ?? "");
  if (id === "") return { ok: false, mensaje: "No se pudo abrir la sede. No quedó nada a medias: intenta otra vez." };

  // Dos avisos que no impiden abrir: la tarifa de ICA del municipio y los equivalentes en World Office.
  const parametroDeIca = `ica.tarifa.${sede.codigo_municipio}`;
  const [{ data: tarifa }, { data: catalogo }] = await Promise.all([
    cliente.from("parametros").select("id").eq("clave", parametroDeIca).limit(1),
    cliente.from("catalogo_wo").select("tipo, codigo").in("tipo", ["centro_costo", "bodega"]).in("codigo", [sede.centro_costo_wo, sede.bodega_wo]),
  ]);
  const enCatalogo = (tipo: string, codigo: string): boolean => (catalogo ?? []).some((c) => c.tipo === tipo && c.codigo === codigo);
  const faltanEnWorldOffice = [
    ...(enCatalogo("centro_costo", sede.centro_costo_wo) ? [] : [`el centro de costo ${sede.centro_costo_wo}`]),
    ...(enCatalogo("bodega", sede.bodega_wo) ? [] : [`la bodega ${sede.bodega_wo}`]),
  ];

  return {
    ok: true, id, nombre: String(respuesta.nombre ?? sede.nombre),
    reglasCopiadas: Number(respuesta.reglas_copiadas ?? 0), reglasGenerales: Number(respuesta.reglas_generales ?? 0),
    meses: Array.isArray(respuesta.meses) ? respuesta.meses.map(String) : [],
    parametroDeIca, sinTarifaDeIca: (tarifa ?? []).length === 0, faltanEnWorldOffice,
  };
}

// --- R27 · La lista de sedes, editar una y dejar de operarla (D116 [S]) ----------------------------------------------
// En pantalla nunca dice «cerrar» (choca con el cierre del mes): «Dejar de operar la sede», «No opera desde el …» y
// «Volver a operar». La base decide (migración 131): solo la dueña, nunca en vista.

export interface CambioDeMunicipio {
  desde: string; // AAAA-MM-01
  municipio: string;
  codigo_municipio: string;
}

export interface SedeDeLaLista {
  id: string;
  nombre: string;
  municipio: string; // el de cuando se abrió
  codigoMunicipio: string;
  centroCosto: string;
  bodega: string;
  tieneAviso: boolean;
  cerradaDesde: string | null; // AAAA-MM-DD
  cambiosDeMunicipio: CambioDeMunicipio[];
}

const textoDe = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

export async function leerSedes(cliente: SupabaseClient): Promise<SedeDeLaLista[]> {
  const [{ data: sedes }, { data: cambios }] = await Promise.all([
    cliente.from("sedes").select("id, nombre, municipio, codigo_municipio, centro_costo_wo, bodega_wo, tiene_aviso, cerrada_desde").eq("activa", true).order("nombre"),
    cliente.from("sedes_municipios").select("sede_id, desde, municipio, codigo_municipio").order("desde"),
  ]);
  return (sedes ?? []).map((s) => ({
    id: textoDe(s.id),
    nombre: textoDe(s.nombre),
    municipio: textoDe(s.municipio),
    codigoMunicipio: textoDe(s.codigo_municipio),
    centroCosto: textoDe(s.centro_costo_wo),
    bodega: textoDe(s.bodega_wo),
    tieneAviso: s.tiene_aviso === true,
    cerradaDesde: s.cerrada_desde ? textoDe(s.cerrada_desde).slice(0, 10) : null,
    cambiosDeMunicipio: (cambios ?? [])
      .filter((c) => textoDe(c.sede_id) === textoDe(s.id))
      .map((c) => ({ desde: textoDe(c.desde).slice(0, 10), municipio: textoDe(c.municipio), codigo_municipio: textoDe(c.codigo_municipio) })),
  }));
}

type Con<T> = ({ ok: true } & T) | { ok: false; mensaje: string };
const DE_LA_BASE = (codigo: string | undefined): boolean => /^CC\d{3}$/.test(codigo ?? "");
const mensaje = (error: { code?: string; message: string }, otro: string): string =>
  DE_LA_BASE(error.code) ? error.message : error.code === "42501" ? "Solo la dueña cambia una sede." : otro;
const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/;

export interface DatosDeSede {
  nombre: string;
  tiene_aviso: boolean;
  municipio: string;
  codigo_municipio: string;
  desde: string; // AAAA-MM-01, solo si el municipio cambia
}

export async function editarSede(cliente: SupabaseClient, sedeId: string, datos: DatosDeSede): Promise<Con<{ nombre: string }>> {
  const desde = datos.desde.trim();
  if (desde !== "" && !ES_FECHA.test(desde)) return { ok: false, mensaje: "Elige desde qué mes cuenta el municipio nuevo." };
  const { error } = await cliente.rpc("sede_editar", {
    p_sede: sedeId, p_nombre: datos.nombre, p_tiene_aviso: datos.tiene_aviso, p_municipio: datos.municipio, p_codigo_municipio: datos.codigo_municipio.trim(), p_desde: desde === "" ? null : desde,
  });
  if (error) return { ok: false, mensaje: mensaje(error, "No se pudo guardar la sede. Intenta otra vez.") };
  return { ok: true, nombre: datos.nombre.trim() };
}

// Lo que queda pendiente de la sede antes de confirmar que deja de operar.
export interface PendientesDeLaSede {
  porEnviar: number; // documentos en revisión o aprobados, sin enviar
  mesesSinCerrar: string[]; // AAAA-MM con algún módulo abierto, hasta el mes de la fecha
  soloDeEstaSede: string[]; // nombres de quienes solo tienen acceso a esta sede: lo pierden desde ese día
  ultimoEnviado: string | null; // AAAA-MM-DD: la fecha tiene que ser después
}

export async function pendientesDeLaSede(cliente: SupabaseClient, sedeId: string, desde: string): Promise<PendientesDeLaSede> {
  const mes = desde.slice(0, 7);
  const [{ count: porEnviar }, { data: periodos }, { data: permisos }, { data: personas }, { data: ultimo }] = await Promise.all([
    cliente.from("documentos").select("id", { count: "exact", head: true }).eq("sede_id", sedeId).in("estado", ["en_revision", "aprobado"]),
    cliente.from("periodos").select("mes").eq("sede_id", sedeId).eq("estado", "abierto").lte("mes", mes).limit(500),
    cliente.from("permisos").select("perfil_id, sede_id").limit(5000),
    cliente.rpc("personas_de_la_empresa"),
    cliente.rpc("sede_ultimo_enviado", { p_sede: sedeId }),
  ]);
  const sedesDe = new Map<string, Set<string | null>>();
  for (const p of permisos ?? []) {
    const id = textoDe(p.perfil_id);
    const lista = sedesDe.get(id) ?? new Set<string | null>();
    lista.add(p.sede_id === null ? null : textoDe(p.sede_id));
    sedesDe.set(id, lista);
  }
  const solo = ((personas ?? []) as { perfil_id: string; nombre: string; rol: string; activo: boolean }[])
    .filter((p) => p.activo && p.rol !== "dueno")
    .filter((p) => {
      const suyas = sedesDe.get(textoDe(p.perfil_id));
      return suyas !== undefined && suyas.size === 1 && suyas.has(sedeId);
    })
    .map((p) => textoDe(p.nombre));
  return {
    porEnviar: porEnviar ?? 0,
    mesesSinCerrar: [...new Set((periodos ?? []).map((p) => textoDe(p.mes)))].sort(),
    soloDeEstaSede: solo,
    ultimoEnviado: ultimo ? textoDe(ultimo).slice(0, 10) : null,
  };
}

export async function dejarDeOperar(cliente: SupabaseClient, sedeId: string, desde: string): Promise<Con<{ desde: string }>> {
  if (!ES_FECHA.test(desde)) return { ok: false, mensaje: "Elige desde qué día deja de operar." };
  const { error } = await cliente.rpc("sede_dejar_de_operar", { p_sede: sedeId, p_desde: desde });
  if (error) return { ok: false, mensaje: mensaje(error, "No se pudo guardar. La sede sigue operando.") };
  return { ok: true, desde };
}

export async function volverAOperar(cliente: SupabaseClient, sedeId: string): Promise<Con<object>> {
  const { error } = await cliente.rpc("sede_volver_a_operar", { p_sede: sedeId });
  if (error) return { ok: false, mensaje: mensaje(error, "No se pudo guardar. Intenta otra vez.") };
  return { ok: true };
}
