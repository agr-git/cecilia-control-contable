// Vista como otro rol: la dueña mira la plataforma con los permisos de un contador o de un colaborador, sin
// cambiar de sesión y sin poder actuar. La aplicación manda a la base el encabezado de abajo con cada consulta;
// la base lo atiende solo si la sesión es de una dueña, decide qué se lee con los permisos de la otra persona
// y no deja escribir nada (supabase/migrations/80_confianza.sql). Entrar y salir quedan en la bitácora.
import type { SupabaseClient } from "@supabase/supabase-js";

export const ENCABEZADO_DE_VISTA = "x-ver-como";
// Dónde guarda la aplicación a quién se está mirando: una cookie que el navegador no puede leer desde JavaScript.
export const COOKIE_DE_VISTA = "ver_como";

export interface Mirado {
  id: string;
  nombre: string;
  rol: string;
  sede: string | null; // nombre de su sede, si tiene
}

// Se anota con la sesión de la dueña, sin el encabezado: en la vista no se escribe nada, tampoco la bitácora.
export async function anotarVista(cliente: SupabaseClient, duena: { id: string; empresa_id: string }, mirado: Mirado, que: "entrar" | "salir"): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  const { error } = await cliente.from("bitacora").insert({
    empresa_id: duena.empresa_id, quien: duena.id, accion: `vista.${que}`, entidad: "perfiles", entidad_id: mirado.id,
    detalle: { usuario: mirado.nombre, rol: mirado.rol, ...(mirado.sede ? { sede: mirado.sede } : {}) },
  });
  return error ? { ok: false, mensaje: "No se pudo dejar el rastro en la bitácora." } : { ok: true };
}
