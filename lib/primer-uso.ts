// Primer uso guiado: quién ya vio sus primeros pasos. Sin fila en `primeros_usos`, todavía no los ha visto.
// Cada quien escribe solo su fila: lo decide la base.
import type { SupabaseClient } from "@supabase/supabase-js";

type Resultado = { ok: true } | { ok: false; mensaje: string };

export async function primerUsoPendiente(cliente: SupabaseClient, perfilId: string): Promise<boolean> {
  const { data, error } = await cliente.from("primeros_usos").select("perfil_id").eq("perfil_id", perfilId).maybeSingle();
  // Si no se pudo leer, no se insiste con la guía: se puede abrir desde la ayuda.
  return !error && !data;
}

export async function marcarPrimerUso(cliente: SupabaseClient, perfilId: string): Promise<Resultado> {
  const { error } = await cliente.from("primeros_usos").upsert({ perfil_id: perfilId, visto_en: new Date().toISOString() }, { onConflict: "perfil_id" });
  return error ? { ok: false, mensaje: "No se pudo guardar que ya viste tus primeros pasos." } : { ok: true };
}

// Para volver a verlo desde la ayuda.
export async function repetirPrimerUso(cliente: SupabaseClient, perfilId: string): Promise<Resultado> {
  const { error } = await cliente.from("primeros_usos").delete().eq("perfil_id", perfilId);
  return error ? { ok: false, mensaje: "No se pudo volver a abrir tus primeros pasos." } : { ok: true };
}
