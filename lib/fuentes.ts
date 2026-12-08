// Carga de una fuente (un archivo de soporte) por una sede. Solo corre en el servidor.
// La escribe la sesión de quien carga: la base decide si puede (permiso de cargar en esa sede y ese módulo).
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { moduloDe } from "../motores/registro";

export const TAMANO_MAXIMO = 900_000; // caracteres; una factura electrónica pesa unos pocos miles

export interface DatosDeFuente {
  sede_id: string | null; // nula: fuente de toda la empresa (R31), solo para los tipos que lo declaran
  modulo: string;
  tipo: string;
  nombre: string;
  contenido: string;
  periodo: string;
}

// `cargadaEn`: la hora de la base. Desde ahí corre la ventana para retirarla (nucleo/deshacer.ts).
export type ResultadoDeCarga = { ok: true; id: string; ocurrencia: number; cargadaEn: string } | { ok: false; mensaje: string };

const LLAVE_REPETIDA = "23505";

export async function cargarFuente(cliente: SupabaseClient, perfil: { id: string; empresa_id: string }, datos: DatosDeFuente): Promise<ResultadoDeCarga> {
  const modulo = moduloDe(datos.modulo);
  const fuente = modulo?.fuentes.find((f) => f.tipo === datos.tipo);
  if (!modulo || !fuente) return { ok: false, mensaje: "Ese tipo de archivo no se carga en este módulo." };
  // R31: lo que es de toda la empresa va sin sede; lo demás, con la suya.
  const sede = fuente.deLaEmpresa ? null : datos.sede_id;
  if (!fuente.deLaEmpresa && !sede) return { ok: false, mensaje: "Elige la sede del archivo." };
  const contenido = datos.contenido.replace(/^﻿/, "");
  if (contenido.trim() === "") return { ok: false, mensaje: "El archivo está vacío." };
  if (contenido.length > TAMANO_MAXIMO) return { ok: false, mensaje: "El archivo es demasiado grande para un soporte." };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(datos.periodo)) return { ok: false, mensaje: "No se reconoció el mes del archivo." };
  const nombre = datos.nombre.trim().replace(/[\\/]/g, "-").slice(0, 120) || `${fuente.tipo}.${fuente.formato}`;

  // La misma fuente no entra dos veces sin que se note: la segunda carga lleva ocurrencia 2, y el motor decide qué hacer.
  const huella = createHash("sha256").update(contenido, "utf8").digest("hex");
  const { count } = await cliente.from("fuentes").select("id", { count: "exact", head: true }).eq("huella", huella);
  let ocurrencia = (count ?? 0) + 1;

  for (let intento = 0; intento < 5; intento += 1, ocurrencia += 1) {
    const { data, error } = await cliente
      .from("fuentes")
      .insert({ empresa_id: perfil.empresa_id, sede_id: sede, modulo: datos.modulo, periodo: datos.periodo, tipo: fuente.tipo, nombre, formato: fuente.formato, contenido, huella, ocurrencia, cargada_por: perfil.id })
      .select("id, cargada_en")
      .maybeSingle();
    if (!error && data) {
      await cliente.from("bitacora").insert({ empresa_id: perfil.empresa_id, quien: perfil.id, accion: "fuente.cargar", entidad: "fuentes", entidad_id: data.id, detalle: { modulo: datos.modulo, archivo: nombre } });
      return { ok: true, id: String(data.id), ocurrencia, cargadaEn: String(data.cargada_en) };
    }
    // Otra sede ya cargó el mismo archivo con esa ocurrencia (y quien carga no la ve): se prueba la siguiente.
    if (error?.code !== LLAVE_REPETIDA) return { ok: false, mensaje: sede === null
      ? `No se pudo cargar el archivo. ${fuente.nombre.replace(/ \(toda la empresa\)$/, "")} es de toda la empresa: lo carga quien puede cargar en ${modulo.nombre} en todas las sedes.`
      : "No se pudo cargar el archivo. Revisa que tengas permiso de cargar en esta sede y este módulo." };
  }
  return { ok: false, mensaje: "Ese archivo ya se cargó varias veces." };
}

// «Deshacer» de una carga (fase 3, decisión 0004): retira el archivo si todavía no se procesó, dentro de la ventana
// y solo si lo pide quien lo cargó. Lo decide la base (ciclo_retirar_fuente), que deja el rastro en la bitácora.
export async function retirarCarga(cliente: SupabaseClient, fuente: string): Promise<{ ok: true } | { ok: false; mensaje: string; codigo?: string }> {
  const { error } = await cliente.rpc("ciclo_retirar_fuente", { p_fuente: fuente });
  if (!error) return { ok: true };
  const propio = error.code === "CC011" || error.code === "42501";
  return { ok: false, mensaje: propio && error.message && !/permission denied|row-level security/i.test(error.message) ? error.message : "No se pudo retirar el archivo.", ...(error.code ? { codigo: error.code } : {}) };
}

// En qué quedó una carga: si alguien ya la procesó, el botón «Deshacer» sobra.
export async function estadoDeCarga(cliente: SupabaseClient, fuente: string): Promise<"pendiente" | "procesada" | "retirada"> {
  const { data } = await cliente.from("fuentes").select("estado").eq("id", fuente).maybeSingle();
  if (!data) return "retirada";
  return data.estado === "pendiente" ? "pendiente" : "procesada";
}
