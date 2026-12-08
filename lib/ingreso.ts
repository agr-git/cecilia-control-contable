// R14 · Ingresar y el enlace para entrar (DR-10, DR-13; arquitectura.md S1, S2, S9 y
// S10; arquitectura-de-datos.md N2 y N4). Sin Next: las acciones de app/ingreso y app/entrar lo llaman con sus
// clientes, y tests/ingreso.test.ts con los suyos. Las reglas están en nucleo/ingreso.ts y nucleo/volver.ts.
// Nunca escribe un correo, una contraseña, un enlace ni su huella en la bitácora ni en la consola.
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  bloqueadoHasta,
  cuentaDeCorreo,
  formaDeEnlace,
  huellaDeEnlace,
  intentosQueQuedan,
  validarContrasenaNueva,
  VERSION_DEL_AVISO_DE_DATOS,
  type Intento,
} from "@/nucleo/ingreso";
import { esRol, inicioDe, type Rol } from "@/nucleo/permisos";
import { volverSeguro } from "@/nucleo/volver";

export interface Dependencias {
  // El cliente con que queda la sesión: en la aplicación, el de las cookies; en las pruebas, uno sin cookies.
  sesion: SupabaseClient;
  // La llave de servicio: el bloqueo por cuenta, leer y usar el enlace, y poner la contraseña.
  servicio: SupabaseClient;
}

export type ResultadoDeIngreso =
  | { tipo: "ok"; destino: string }
  | { tipo: "no-coinciden"; quedan: number }
  | { tipo: "intentos" }
  | { tipo: "sin-acceso" }
  | { tipo: "error" };

const MINUTOS_QUE_SE_LEEN = 30;

// La pantalla a la que llega: la de ?volver= si es propia; si no, el inicio de su rol.
function destinoDe(rol: Rol, volver: unknown): string {
  return volverSeguro(volver) ?? inicioDe(rol);
}

// Después de iniciar sesión: el perfil decide si entra. Sin perfil activo, la sesión se cierra.
// D92: con la sesión ya abierta, la base enciende el aviso del enlace de la dueña (migración 118). `porEnlace`: si
// este ingreso lo hizo un enlace, el que se acaba de usar no se avisa todavía. Si la base no responde, se entra igual.
async function despuesDeEntrar(deps: Dependencias, volver: unknown, porEnlace = false): Promise<ResultadoDeIngreso> {
  const { data, error } = await deps.sesion.rpc("mi_perfil");
  const perfil = (Array.isArray(data) ? data[0] : data) as { rol?: string; activo?: boolean } | null;
  if (error || !perfil || perfil.activo !== true || !esRol(perfil.rol)) {
    await deps.sesion.auth.signOut();
    return error ? { tipo: "error" } : { tipo: "sin-acceso" };
  }
  await Promise.resolve(deps.sesion.rpc("aviso_de_enlace_al_entrar", { p_por_enlace: porEnlace })).catch(() => null);
  return { tipo: "ok", destino: destinoDe(perfil.rol, volver) };
}

async function intentosDe(servicio: SupabaseClient, cuenta: string): Promise<Intento[] | null> {
  const desde = new Date(Date.now() - MINUTOS_QUE_SE_LEEN * 60_000).toISOString();
  const { data, error } = await servicio.from("intentos_de_ingreso").select("exito, creado_en").eq("cuenta", cuenta).gte("creado_en", desde);
  if (error) return null;
  return (data ?? []).map((i: { exito: boolean; creado_en: string }) => ({ exito: i.exito, en: i.creado_en }));
}

// S9: correo y contraseña, con el bloqueo por cuenta antes de preguntarle a Supabase (que limita por IP).
export async function ingresarConContrasena(datos: { correo: unknown; contrasena: unknown; volver?: unknown }, deps: Dependencias): Promise<ResultadoDeIngreso> {
  const correo = typeof datos.correo === "string" ? datos.correo.trim().toLowerCase() : "";
  const contrasena = typeof datos.contrasena === "string" ? datos.contrasena : "";
  const cuenta = cuentaDeCorreo(correo);
  const previos = await intentosDe(deps.servicio, cuenta);
  if (previos === null) return { tipo: "error" };
  if (bloqueadoHasta(previos, new Date().toISOString())) return { tipo: "intentos" };

  const respuesta = correo && contrasena ? await deps.sesion.auth.signInWithPassword({ email: correo, password: contrasena }) : null;
  const error = respuesta ? respuesta.error : { code: "invalid_credentials" };
  // Solo cuenta como intento fallido lo que Supabase rechaza por credenciales. El límite por IP, la red caída o un
  // error del servidor no son culpa de la persona: no se anotan ni bloquean.
  if (error && error.code !== "invalid_credentials") return { tipo: "error" };
  const { data: anotados, error: alAnotar } = await deps.servicio.rpc("ingreso_anotar", { p_cuenta: cuenta, p_exito: !error });
  if (error) {
    const intentos = alAnotar ? previos : ((anotados ?? []) as { exito: boolean; creado_en: string }[]).map((i) => ({ exito: i.exito, en: i.creado_en }));
    const ahora = new Date().toISOString();
    if (bloqueadoHasta(intentos, ahora)) return { tipo: "intentos" };
    return { tipo: "no-coinciden", quedan: intentosQueQuedan(intentos, ahora) };
  }
  return despuesDeEntrar(deps, datos.volver);
}

// --- El enlace para entrar (S1, S2) ------------------------------------------------------------------------------

export type EnlaceLeido =
  | { tipo: "vivo"; enlace: "invitacion" | "contrasena"; empresa: string; rol: Rol; sede: string | null; correo: string; nombre: string; quienInvita: string | null }
  | { tipo: "no-sirve" }
  | { tipo: "sin-acceso" };

interface FilaDeEnlace {
  tipo: "invitacion" | "contrasena";
  vence_en: string;
  usado_en: string | null;
  eliminado_en: string | null;
  reemplazado_por: string | null;
  perfil: { nombre: string; correo: string; rol: string; activo: boolean; sede: { nombre: string } | null; empresa: { nombre: string } | null } | null;
  autor: { nombre: string } | null;
}

// Lee el enlace sin gastarlo, para pintar «Te invitaron…». La huella se calcula aquí y no sale de esta función.
export async function leerEnlace(enlace: unknown, servicio: SupabaseClient): Promise<EnlaceLeido> {
  if (!formaDeEnlace(enlace)) return { tipo: "no-sirve" };
  const { data, error } = await servicio
    .from("enlaces_de_acceso")
    .select(
      "tipo, vence_en, usado_en, eliminado_en, reemplazado_por, perfil:perfiles!enlaces_de_acceso_perfil_id_fkey(nombre, correo, rol, activo, sede:sedes(nombre), empresa:empresas(nombre)), autor:perfiles!enlaces_de_acceso_creado_por_fkey(nombre)",
    )
    .eq("huella", huellaDeEnlace(enlace))
    .maybeSingle();
  const fila = data as FilaDeEnlace | null;
  if (error || !fila || !fila.perfil || !esRol(fila.perfil.rol)) return { tipo: "no-sirve" };
  if (fila.usado_en || fila.eliminado_en || fila.reemplazado_por || Date.parse(fila.vence_en) <= Date.now()) return { tipo: "no-sirve" };
  if (!fila.perfil.activo) return { tipo: "sin-acceso" };
  return {
    tipo: "vivo",
    enlace: fila.tipo,
    empresa: fila.perfil.empresa?.nombre ?? "",
    rol: fila.perfil.rol,
    sede: fila.perfil.sede?.nombre ?? null,
    correo: fila.perfil.correo,
    nombre: fila.perfil.nombre,
    quienInvita: fila.autor?.nombre ?? null,
  };
}

export type ResultadoDelEnlace =
  | { tipo: "ok"; destino: string }
  | { tipo: "no-sirve" }
  | { tipo: "sin-acceso" }
  | { tipo: "invalido"; campo: "contrasena" | "aviso"; mensaje: string }
  | { tipo: "error" };

// Crea la contraseña con el enlace: primero se valida (sin gastar el enlace), después la base lo gasta una sola vez
// (enlace_usar, con la versión del aviso si es invitación), luego se pone la contraseña y se inicia la sesión.
export async function aceptarEnlace(datos: { enlace: unknown; contrasena: unknown; aviso: boolean }, deps: Dependencias): Promise<ResultadoDelEnlace> {
  const leido = await leerEnlace(datos.enlace, deps.servicio);
  if (leido.tipo !== "vivo") return leido;
  const problema = validarContrasenaNueva(datos.contrasena);
  if (problema) return { tipo: "invalido", campo: "contrasena", mensaje: problema };
  if (leido.enlace === "invitacion" && !datos.aviso) return { tipo: "invalido", campo: "aviso", mensaje: "Para entrar, marca «Leí cómo se usan mis datos»." };

  const { data, error } = await deps.servicio.rpc("enlace_usar", {
    p_huella: huellaDeEnlace(datos.enlace as string),
    p_aviso_version: leido.enlace === "invitacion" ? VERSION_DEL_AVISO_DE_DATOS : null,
  });
  if (error) return error.code === "CC018" ? { tipo: "no-sirve" } : { tipo: "error" };
  const perfilId = ((data ?? []) as { perfil_id: string }[])[0]?.perfil_id;
  if (!perfilId) return { tipo: "error" };
  const contrasena = datos.contrasena as string;
  const { error: alPoner } = await deps.servicio.auth.admin.updateUserById(perfilId, { password: contrasena });
  if (alPoner) return { tipo: "error" };
  const { error: alEntrar } = await deps.sesion.auth.signInWithPassword({ email: leido.correo, password: contrasena });
  if (alEntrar) return { tipo: "error" };
  // Con la contraseña nueva, cualquier otra sesión abierta de la persona se cierra.
  await deps.sesion.auth.signOut({ scope: "others" });
  await deps.servicio.rpc("ingreso_anotar", { p_cuenta: cuentaDeCorreo(leido.correo), p_exito: true });
  const resultado = await despuesDeEntrar(deps, null, true);
  return resultado.tipo === "ok" ? resultado : resultado.tipo === "sin-acceso" ? { tipo: "sin-acceso" } : { tipo: "error" };
}
