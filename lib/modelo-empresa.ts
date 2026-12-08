// R9: el modelo de lenguaje de la empresa de quien navega, o nulo. Solo en el servidor.
// Primero se mira la configuración sin la llave, con la sesión: si está apagado (lo de por omisión), no se toca
// nada más y no se llama a nadie. Si está activo, la llave la descifra `modelo_para_llamar` con la llave de servicio,
// solo para armar el cliente de esta llamada: nunca se guarda en memoria, ni se devuelve, ni se imprime.
import type { SupabaseClient } from "@supabase/supabase-js";
import { CONFIGURACION_POR_OMISION, elegirModelo, type ConfiguracionDelModelo, type LecturaDeFotos, type Proveedor, type UsoDelModelo } from "../nucleo/modelo-config";
import { modeloDesdeEleccion, type Modelo } from "./modelo";
import { lectorLocal, lectorLocalDisponible } from "./soportes/lector-local";
import { clienteDeServicio } from "./supabase/servidor";

// Lo que ve la pantalla: sin la llave.
export interface ConfiguracionVisible {
  activo: boolean;
  proveedor: Proveedor;
  direccion_base: string | null;
  nombre_modelo: string | null;
  tiene_llave: boolean;
  llave_final: string | null;
  llave_puesta_por: string | null;
  llave_puesta_en: string | null;
  usar_llave_demo: boolean;
  lectura_fotos: LecturaDeFotos;
}

const texto = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const proveedorDe = (v: unknown): Proveedor => (v === "compatible_openai" ? "compatible_openai" : "anthropic");
const lecturaDe = (v: unknown): LecturaDeFotos => (v === "local" || v === "modelo" ? v : "apagado");

export async function configuracionVisible(cliente: SupabaseClient): Promise<ConfiguracionVisible> {
  const { data } = await cliente.rpc("modelo_configuracion");
  const f = ((Array.isArray(data) ? data[0] : data) ?? {}) as Record<string, unknown>;
  return {
    activo: f.activo === true, proveedor: proveedorDe(f.proveedor), direccion_base: texto(f.direccion_base), nombre_modelo: texto(f.nombre_modelo),
    tiene_llave: f.tiene_llave === true, llave_final: texto(f.llave_final), llave_puesta_por: texto(f.llave_puesta_por), llave_puesta_en: texto(f.llave_puesta_en),
    usar_llave_demo: f.usar_llave_demo === true, lectura_fotos: lecturaDe(f.lectura_fotos),
  };
}

// La configuración con la llave descifrada, para llamar. Solo el servidor, con la llave de servicio.
async function configuracionParaLlamar(cliente: SupabaseClient): Promise<ConfiguracionDelModelo | null> {
  const { data: empresa } = await cliente.rpc("mi_empresa");
  if (typeof empresa !== "string" || empresa === "") return null;
  let servicio: SupabaseClient;
  try {
    servicio = clienteDeServicio();
  } catch {
    return null; // sin la llave de servicio en el entorno no hay cómo descifrar: sin modelo
  }
  const { data, error } = await servicio.rpc("modelo_para_llamar", { p_empresa: empresa });
  if (error) return null;
  const f = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
  if (!f) return null;
  return {
    ...CONFIGURACION_POR_OMISION, activo: f.activo === true, proveedor: proveedorDe(f.proveedor), direccion_base: texto(f.direccion_base), nombre_modelo: texto(f.nombre_modelo),
    llave: texto(f.llave), usar_llave_demo: f.usar_llave_demo === true, lectura_fotos: lecturaDe(f.lectura_fotos),
  };
}

export async function modeloDeLaEmpresa(cliente: SupabaseClient, uso: UsoDelModelo): Promise<Modelo | null> {
  const visible = await configuracionVisible(cliente);
  if (!visible.activo) return null;
  if (uso === "leer_foto" && visible.lectura_fotos !== "modelo") return null;
  const config = await configuracionParaLlamar(cliente);
  return modeloDesdeEleccion(elegirModelo(config, { MODELO_DE_LENGUAJE: process.env.MODELO_DE_LENGUAJE, ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY }, uso));
}

// Quién lee la foto de un soporte: nadie (lo de por omisión), el lector local sin llave o el modelo de la empresa.
export async function lectorDeFotos(cliente: SupabaseClient): Promise<Modelo | null> {
  const visible = await configuracionVisible(cliente);
  if (visible.lectura_fotos === "local") return lectorLocalDisponible() ? lectorLocal() : null;
  if (visible.lectura_fotos === "modelo") return modeloDeLaEmpresa(cliente, "leer_foto");
  return null;
}
