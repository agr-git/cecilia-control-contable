// El hilo de comentarios de un documento. Solo corre en el servidor, con la sesión de quien lee o escribe.
// Lo lee y escribe en él quien puede ver el documento (la dueña, el contador y el colaborador de esa sede con
// permiso sobre ese módulo): lo decide la base (comentarios_leer y comentarios_escribir, en 20_accesos.sql).
// Un comentario no se edita ni se borra.
import type { SupabaseClient } from "@supabase/supabase-js";

export const LARGO_MAXIMO_DE_COMENTARIO = 2000;

export interface Comentario {
  id: string;
  autor: string; // el nombre de quien escribió, si quien lee puede ver su perfil
  autor_id: string | null;
  texto: string;
  creado_en: string;
}

export async function comentariosDe(cliente: SupabaseClient, documento: string): Promise<Comentario[]> {
  const { data } = await cliente.from("comentarios").select("id, autor, texto, creado_en").eq("documento_id", documento).order("creado_en").order("id").limit(500);
  const filas = data ?? [];
  if (filas.length === 0) return [];
  // Los nombres salen de una función de la base que solo responde por quienes escribieron en un documento que
  // quien pregunta puede ver: un colaborador no lee los perfiles de los demás, pero sí con quién está hablando.
  const { data: autores } = await cliente.rpc("autores_de_comentarios", { p_documento: documento });
  const nombreDe = new Map<string, string>(((autores ?? []) as { id: string; nombre: string }[]).map((a) => [String(a.id), String(a.nombre)]));
  return filas.map((c) => ({
    id: String(c.id), autor_id: c.autor === null ? null : String(c.autor), autor: nombreDe.get(String(c.autor)) ?? "Alguien que ya no está",
    texto: String(c.texto), creado_en: String(c.creado_en),
  }));
}

export async function comentar(cliente: SupabaseClient, perfil: { id: string; empresa_id: string }, documento: string, texto: string): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  const limpio = texto.trim();
  if (limpio === "") return { ok: false, mensaje: "Escribe el comentario antes de enviarlo." };
  if (limpio.length > LARGO_MAXIMO_DE_COMENTARIO) return { ok: false, mensaje: "El comentario es demasiado largo: máximo dos mil letras." };

  const { error } = await cliente.from("comentarios").insert({ empresa_id: perfil.empresa_id, documento_id: documento, autor: perfil.id, texto: limpio });
  if (error) return { ok: false, mensaje: "No se pudo guardar el comentario. Solo comenta quien puede ver el documento." };
  await cliente.from("bitacora").insert({ empresa_id: perfil.empresa_id, quien: perfil.id, accion: "documento.comentar", entidad: "documentos", entidad_id: documento, detalle: {} });
  return { ok: true };
}
