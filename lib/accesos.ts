// Alta de usuario y cambio de permisos. Solo corre en el servidor.
// La llave de servicio hace una sola cosa: crear la cuenta en Auth. El perfil y los permisos se escriben
// con la sesión de quien da el alta, así que es la base la que decide si puede (solo la dueña).
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { diferenciaDePermisos, MODULOS, plantillaDePermisos, ROLES, type PermisoNuevo } from "../nucleo/permisos";

export const esquemaDeAlta = z
  .object({
    nombre: z.string().trim().min(3, "Escribe el nombre completo.").max(80),
    // Versión 1: solo datos ficticios. Las cuentas comparten la contraseña del demo, así que no se admiten correos reales.
    correo: z.string().trim().toLowerCase().email("Escribe un correo válido.").endsWith(".test", "En el demo solo se crean correos ficticios que terminan en .test."),
    rol: z.enum(ROLES),
    sedes: z.array(z.string().uuid()),
    modulos: z.array(z.enum(MODULOS)),
  })
  .refine((d) => d.rol !== "colaborador" || d.sedes.length > 0, { message: "Elige al menos una sede para el colaborador.", path: ["sedes"] });

export type DatosDeAlta = z.input<typeof esquemaDeAlta>;
export type ResultadoDeAlta = { ok: true; id: string; permisos: number } | { ok: false; mensaje: string };

export async function crearUsuario(entrada: {
  cliente: SupabaseClient; // con la sesión de quien da el alta
  admin: SupabaseClient; // con la llave de servicio; solo crea (o deshace) la cuenta
  empresaId: string;
  contrasena: string;
  datos: DatosDeAlta;
}): Promise<ResultadoDeAlta> {
  const validado = esquemaDeAlta.safeParse(entrada.datos);
  if (!validado.success) return { ok: false, mensaje: validado.error.issues[0]?.message ?? "Revisa los datos del formulario." };
  const datos = validado.data;

  // Antes de tocar Auth: ¿quien pide el alta es la dueña? Lo responde la base con su sesión.
  const { data: rol } = await entrada.cliente.rpc("mi_rol");
  if (rol !== "dueno") return { ok: false, mensaje: "Solo la dueña da accesos." };

  const { data: cuenta, error: errorDeCuenta } = await entrada.admin.auth.admin.createUser({
    email: datos.correo,
    password: entrada.contrasena,
    email_confirm: true,
    user_metadata: { nombre: datos.nombre },
  });
  if (errorDeCuenta || !cuenta.user) {
    const repetido = errorDeCuenta?.code === "email_exists" || errorDeCuenta?.status === 422;
    return { ok: false, mensaje: repetido ? "Ya existe un usuario con ese correo." : "No se pudo crear la cuenta. Intenta de nuevo." };
  }
  const id = cuenta.user.id;
  const deshacer = async (mensaje: string): Promise<ResultadoDeAlta> => {
    await entrada.admin.auth.admin.deleteUser(id);
    return { ok: false, mensaje };
  };

  const perfil = await entrada.cliente.from("perfiles").insert({
    id,
    empresa_id: entrada.empresaId,
    nombre: datos.nombre,
    correo: datos.correo,
    rol: datos.rol,
    sede_id: datos.rol === "colaborador" ? (datos.sedes[0] ?? null) : null,
  });
  if (perfil.error) return deshacer("No se pudo guardar el perfil. Solo la dueña da accesos.");

  const permisos = plantillaDePermisos(datos.rol, { sedes: datos.sedes, modulos: datos.modulos });
  if (permisos.length > 0) {
    const { error } = await entrada.cliente.from("permisos").insert(permisos.map((p) => ({ ...p, empresa_id: entrada.empresaId, perfil_id: id })));
    if (error) return deshacer("No se pudieron guardar los permisos.");
  }
  return { ok: true, id, permisos: permisos.length };
}

// Deja los permisos de un usuario iguales a `deseados`: quita lo que sobra y da lo que falta.
// Corre con la sesión de la dueña; cada fila que cambia deja su rastro en la bitácora desde la base.
export async function guardarPermisos(entrada: {
  cliente: SupabaseClient;
  empresaId: string;
  perfilId: string;
  deseados: readonly PermisoNuevo[];
}): Promise<{ ok: true; dados: number; quitados: number } | { ok: false; mensaje: string }> {
  const { data: actuales, error } = await entrada.cliente.from("permisos").select("id, modulo, sede_id, accion").eq("perfil_id", entrada.perfilId);
  if (error) return { ok: false, mensaje: "No se pudieron leer los permisos." };

  const { quitar, dar } = diferenciaDePermisos((actuales ?? []) as (PermisoNuevo & { id: string })[], entrada.deseados);
  if (quitar.length > 0) {
    const borrado = await entrada.cliente.from("permisos").delete().in("id", quitar).select("id");
    if (borrado.error || (borrado.data?.length ?? 0) !== quitar.length) return { ok: false, mensaje: "No se pudieron quitar los permisos. Solo la dueña da accesos." };
  }
  if (dar.length > 0) {
    const nuevo = await entrada.cliente.from("permisos").insert(dar.map((p) => ({ ...p, empresa_id: entrada.empresaId, perfil_id: entrada.perfilId })));
    if (nuevo.error) return { ok: false, mensaje: "No se pudieron dar los permisos. Solo la dueña da accesos." };
  }
  return { ok: true, dados: dar.length, quitados: quitar.length };
}
