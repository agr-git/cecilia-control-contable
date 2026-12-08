// R15 · Personas y accesos (DR-06 a DR-10; arquitectura-de-datos.md N1 a N3). Solo corre en el servidor.
// Todo pasa con la sesión de la dueña, así que la base decide si puede (solo la dueña, nunca en vista, nunca la última
// dueña). La llave de servicio hace una sola cosa: crear (o deshacer) la cuenta de Auth, sin contraseña.
// El enlace para entrar se devuelve a quien lo pidió para mostrarlo una vez; nunca se escribe en la bitácora, en la
// dirección ni en la consola. La base guarda solo su huella.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { estadoDePersonaDeLaBase, type EstadoDePersona } from "../nucleo/enlaces";
import { nuevoEnlace } from "../nucleo/ingreso";
import { ACCIONES_DEL_ROL, conNominaDe, plantillaDeInvitacion, puedeTenerNomina, sedesEnPalabras } from "../nucleo/personas";
import { MODULOS, NOMBRE_ROL, ROLES, esRol, plantillaDePermisos, type PermisoNuevo, type Rol } from "../nucleo/permisos";
import { accionesDeLaMatriz } from "../nucleo/acceso";
import { guardarPermisos } from "./accesos";
import { VENTANA_EN_LA_BASE_S } from "../nucleo/deshacer";

export interface Dependencias {
  cliente: SupabaseClient; // con la sesión de la dueña
  admin: SupabaseClient; // con la llave de servicio; solo crea o deshace la cuenta
  empresaId: string;
}

type Con<T> = ({ ok: true } & T) | { ok: false; mensaje: string };

const NOMBRE = z.string().trim().min(3, "Escribe el nombre completo.").max(80, "El nombre es muy largo.");
// Versión 1: solo datos ficticios.
const CORREO = z.string().trim().toLowerCase().email("Escribe un correo válido.").endsWith(".test", "En la versión de prueba, solo correos que terminan en .test.");

export const esquemaDeInvitacion = z
  .object({
    nombre: NOMBRE,
    correo: CORREO,
    rol: z.enum(ROLES),
    sedes: z.array(z.string().uuid()),
    modulos: z.array(z.enum(MODULOS)),
    nomina: z.boolean(),
  })
  .refine((d) => d.rol !== "colaborador" || d.sedes.length > 0, { message: "Elige la sede del colaborador.", path: ["sedes"] });

export type DatosDeInvitacion = z.input<typeof esquemaDeInvitacion>;
export type CampoDeInvitacion = "nombre" | "correo" | "rol" | "sedes" | "modulos";
export type ResultadoDeInvitacion =
  | { ok: true; id: string; enlace: string; resumen: string }
  | { ok: false; mensaje: string; campo?: CampoDeInvitacion };

const ES_DE_LA_BASE = (codigo: string | undefined): boolean => /^CC\d{3}$/.test(codigo ?? "");

// Invitar: la cuenta sin contraseña, el perfil y los permisos con la sesión de la dueña, y el enlace de invitación.
export async function invitarPersona(d: Dependencias, datos: DatosDeInvitacion): Promise<ResultadoDeInvitacion> {
  const validado = esquemaDeInvitacion.safeParse(datos);
  if (!validado.success) {
    const issue = validado.error.issues[0];
    const campo = issue?.path[0];
    return { ok: false, mensaje: issue?.message ?? "Revisa los datos.", ...(typeof campo === "string" ? { campo: campo as CampoDeInvitacion } : {}) };
  }
  const v = validado.data;
  const { data: rol } = await d.cliente.rpc("mi_rol");
  if (rol !== "dueno") return { ok: false, mensaje: "Solo la dueña invita." };

  // El correo repetido se dice con el nombre de quien ya lo tiene (la dueña lee toda su empresa).
  // Una persona eliminada no cuenta (D114): su correo se puede invitar otra vez.
  const { data: repetido } = await d.cliente.from("perfiles").select("nombre").eq("correo", v.correo).is("eliminada_en", null).limit(1).maybeSingle();
  if (repetido) return { ok: false, campo: "correo", mensaje: `Ese correo ya es de ${String(repetido.nombre)}. Usa otro o abre su ficha.` };

  const { data: cuenta, error: errorDeCuenta } = await d.admin.auth.admin.createUser({ email: v.correo, email_confirm: true, user_metadata: { nombre: v.nombre } });
  if (errorDeCuenta || !cuenta.user) {
    const existe = errorDeCuenta?.code === "email_exists" || errorDeCuenta?.status === 422;
    return existe
      ? { ok: false, campo: "correo", mensaje: "No se pudo usar ese correo. Usa otro." }
      : { ok: false, mensaje: "No se pudo crear la invitación. Intenta de nuevo." };
  }
  const id = cuenta.user.id;
  const deshacer = async (mensaje: string): Promise<ResultadoDeInvitacion> => {
    await d.admin.auth.admin.deleteUser(id);
    return { ok: false, mensaje };
  };

  const perfil = await d.cliente.from("perfiles").insert({
    id, empresa_id: d.empresaId, nombre: v.nombre, correo: v.correo, rol: v.rol, sede_id: v.rol === "colaborador" ? (v.sedes[0] ?? null) : null,
  });
  if (perfil.error) return deshacer("No se pudo guardar la invitación. Solo la dueña invita.");

  const permisos = plantillaDeInvitacion(v);
  if (permisos.length > 0) {
    const { error } = await d.cliente.from("permisos").insert(permisos.map((p) => ({ ...p, empresa_id: d.empresaId, perfil_id: id })));
    if (error) return deshacer("No se pudieron guardar los permisos de la invitación.");
  }

  const { enlace, huella } = nuevoEnlace();
  const { error: errorDeEnlace } = await d.cliente.rpc("enlace_crear", { p_perfil: id, p_tipo: "invitacion", p_huella: huella });
  if (errorDeEnlace) return deshacer("No se pudo crear el enlace de la invitación.");

  let donde = "";
  if (v.rol === "colaborador") {
    const { data: sedes } = await d.cliente.from("sedes").select("id, nombre").in("id", v.sedes);
    donde = ` en ${sedesEnPalabras(v.sedes, new Map((sedes ?? []).map((s) => [String(s.id), String(s.nombre)])))}`;
  }
  return { ok: true, id, enlace, resumen: `Invitaste a ${v.nombre} como ${NOMBRE_ROL[v.rol]}${donde}.` };
}

// «Copiar un enlace nuevo» (invitación pendiente o vencida) o «Copiar un enlace nuevo para entrar» (contraseña olvidada).
// El tipo lo decide el estado: quien nunca ha usado su invitación recibe otra invitación.
export async function enlaceNuevo(d: Pick<Dependencias, "cliente">, perfilId: string): Promise<Con<{ enlace: string; tipo: "invitacion" | "contrasena"; nombre: string }>> {
  const { data: persona } = await d.cliente.from("perfiles").select("nombre, activo, rol").eq("id", perfilId).maybeSingle();
  if (!persona) return { ok: false, mensaje: "No se encontró a esa persona." };
  if (!persona.activo) return { ok: false, mensaje: "Primero devuélvele el acceso." };
  const { data: usadas } = await d.cliente.from("enlaces_de_acceso").select("id").eq("perfil_id", perfilId).eq("tipo", "invitacion").not("usado_en", "is", null).limit(1);
  const { data: invitaciones } = await d.cliente.from("enlaces_de_acceso").select("id").eq("perfil_id", perfilId).eq("tipo", "invitacion").limit(1);
  const tipo = (invitaciones ?? []).length > 0 && (usadas ?? []).length === 0 ? "invitacion" : "contrasena";
  // Una dueña que olvida su contraseña la recupera por soporte (DR-10): otra dueña no le copia un enlace para entrar
  // como ella. La base también lo niega (112).
  if (tipo === "contrasena" && persona.rol === "dueno") return { ok: false, mensaje: "La contraseña de una dueña se recupera por soporte, no con un enlace de otra dueña." };
  const { enlace, huella } = nuevoEnlace();
  const { error } = await d.cliente.rpc("enlace_crear", { p_perfil: perfilId, p_tipo: tipo, p_huella: huella });
  if (error) return { ok: false, mensaje: error.code === "42501" ? "Solo la dueña copia enlaces para entrar." : "No se pudo crear el enlace. Intenta de nuevo." };
  return { ok: true, enlace, tipo, nombre: String(persona.nombre) };
}

const mensajeDeLaBase = (error: { code?: string; message: string } | null, otro: string): string => (error && ES_DE_LA_BASE(error.code) ? error.message : otro);

async function cambiarActivo(d: Pick<Dependencias, "cliente">, perfilId: string, activo: boolean): Promise<Con<{ nombre: string }>> {
  const { data, error } = await d.cliente.from("perfiles").update({ activo }).eq("id", perfilId).select("nombre");
  if (error || !data || data.length !== 1) return { ok: false, mensaje: mensajeDeLaBase(error, "No se pudo cambiar el acceso. Solo la dueña da y quita accesos.") };
  return { ok: true, nombre: String(data[0]?.nombre ?? "") };
}

// «Quitar el acceso»: efecto inmediato, lo que hizo queda en la bitácora. La última dueña: la base lo niega (CC016).
export const quitarAcceso = (d: Pick<Dependencias, "cliente">, perfilId: string) => cambiarActivo(d, perfilId, false);
// «Devolver el acceso» (y el «Deshacer» de quitar).
export const devolverAcceso = (d: Pick<Dependencias, "cliente">, perfilId: string) => cambiarActivo(d, perfilId, true);

// --- Eliminar a una persona (R27; D106 A, D114 [S]) -------------------------------------------------------------------
// En dos tiempos, porque después de borrar el usuario de Auth no hay vuelta: la base le quita el acceso ya y anota el
// pedido (sale de la lista); durante la ventana de deshacer se puede devolver; pasada la ventana, completarEliminaciones
// bloquea su cuenta de Auth y la base fija `eliminada_en` (migraciones 130 y 132). La última dueña no: CC016.
export async function eliminarPersona(d: Pick<Dependencias, "cliente">, perfilId: string): Promise<Con<{ nombre: string; hasta: string }>> {
  const { data: persona } = await d.cliente.from("perfiles").select("nombre").eq("id", perfilId).maybeSingle();
  const { data, error } = await d.cliente.rpc("persona_eliminar", { p_perfil: perfilId });
  if (error) return { ok: false, mensaje: mensajeDeLaBase(error, "No se pudo eliminar. Solo la dueña elimina a una persona.") };
  return { ok: true, nombre: String(persona?.nombre ?? ""), hasta: new Date(String(data)).toISOString() };
}

// El «Deshacer» de eliminar: dentro de la ventana, vuelve como estaba (con o sin acceso, con sus permisos).
export async function deshacerEliminarPersona(d: Pick<Dependencias, "cliente">, perfilId: string): Promise<Con<{ nombre: string }>> {
  const { data, error } = await d.cliente.rpc("persona_eliminar_deshacer", { p_perfil: perfilId });
  if (error) return { ok: false, mensaje: mensajeDeLaBase(error, "No se pudo deshacer.") };
  return { ok: true, nombre: String(data ?? "") };
}

// Pasada la ventana: bloquea su cuenta de Auth y le cambia el correo a uno que no existe (no puede entrar y el correo
// queda libre para invitarla otra vez), y la base fija `eliminada_en`. La cuenta no se borra: borrarla borraría su
// fila en cascada, y la bitácora perdería su nombre (migración 132, D139). Con la llave de servicio. Se puede correr las
// veces que sea. Devuelve los que completó.
export const correoDeEliminada = (id: string): string => `eliminada-${id}@eliminada.test`;
const BLOQUEO = "876000h"; // cien años

export async function completarEliminaciones(admin: SupabaseClient, empresaId: string): Promise<string[]> {
  const limite = new Date(Date.now() - VENTANA_EN_LA_BASE_S * 1000).toISOString();
  const { data: pendientes } = await admin
    .from("perfiles").select("id").eq("empresa_id", empresaId).not("eliminar_pedido_en", "is", null).is("eliminada_en", null).lt("eliminar_pedido_en", limite).limit(50);
  const hechos: string[] = [];
  for (const p of pendientes ?? []) {
    const id = String(p.id);
    const { error } = await admin.auth.admin.updateUserById(id, { email: correoDeEliminada(id), email_confirm: true, ban_duration: BLOQUEO, user_metadata: {} });
    if (error && error.status !== 404) continue; // se intenta otra vez la próxima
    const { data: listo } = await admin.rpc("persona_eliminar_completar", { p_perfil: id });
    if (listo === true) hechos.push(id);
  }
  return hechos;
}

// --- Editar el nombre y el correo (R27 [S]) ----------------------------------------------------------------------------
const esquemaDeDatos = z.object({ nombre: NOMBRE, correo: CORREO });

export async function editarPersona(d: Dependencias, perfilId: string, datos: { nombre: string; correo: string }): Promise<Con<{ nombre: string; correoCambio: boolean }> & { campo?: "nombre" | "correo" }> {
  const validado = esquemaDeDatos.safeParse(datos);
  if (!validado.success) {
    const issue = validado.error.issues[0];
    return { ok: false, mensaje: issue?.message ?? "Revisa los datos.", ...(issue?.path[0] === "correo" ? { campo: "correo" as const } : { campo: "nombre" as const }) };
  }
  const v = validado.data;
  const { data: rol } = await d.cliente.rpc("mi_rol");
  if (rol !== "dueno") return { ok: false, mensaje: "Solo la dueña cambia los datos de una persona." };
  const { data: antes } = await d.cliente.from("perfiles").select("nombre, correo").eq("id", perfilId).is("eliminada_en", null).maybeSingle();
  if (!antes) return { ok: false, mensaje: "No se encontró a esa persona." };
  if (v.correo !== antes.correo) {
    const { data: repetido } = await d.cliente.from("perfiles").select("nombre").eq("correo", v.correo).is("eliminada_en", null).neq("id", perfilId).limit(1).maybeSingle();
    if (repetido) return { ok: false, campo: "correo", mensaje: `Ese correo ya es de ${String(repetido.nombre)}. Usa otro.` };
    // Primero la cuenta: si Auth no lo acepta, el perfil no cambia.
    const { error } = await d.admin.auth.admin.updateUserById(perfilId, { email: v.correo, email_confirm: true });
    if (error) return { ok: false, campo: "correo", mensaje: "No se pudo usar ese correo. Usa otro." };
  }
  const { data, error } = await d.cliente.from("perfiles").update({ nombre: v.nombre, correo: v.correo }).eq("id", perfilId).select("nombre");
  if (error || !data || data.length !== 1) {
    if (v.correo !== antes.correo) await d.admin.auth.admin.updateUserById(perfilId, { email: String(antes.correo), email_confirm: true });
    return { ok: false, mensaje: mensajeDeLaBase(error, "No se pudieron guardar los datos. Solo la dueña los cambia.") };
  }
  return { ok: true, nombre: v.nombre, correoCambio: v.correo !== antes.correo };
}

// «Eliminar la invitación»: solo si nadie la usó (la base lo hace cumplir).
export async function eliminarInvitacion(d: Pick<Dependencias, "cliente">, perfilId: string): Promise<Con<{ enlaceId: string; nombre: string }>> {
  const { data: vivas } = await d.cliente
    .from("enlaces_de_acceso").select("id").eq("perfil_id", perfilId).eq("tipo", "invitacion").is("usado_en", null).is("eliminado_en", null).is("reemplazado_por", null)
    .order("creado_en", { ascending: false }).limit(1);
  const enlaceId = vivas?.[0]?.id ? String(vivas[0].id) : "";
  if (!enlaceId) return { ok: false, mensaje: "Esta persona no tiene una invitación sin usar." };
  const { error } = await d.cliente.rpc("enlace_eliminar", { p_enlace: enlaceId });
  if (error) return { ok: false, mensaje: mensajeDeLaBase(error, "No se pudo eliminar la invitación.") };
  const { data: persona } = await d.cliente.from("perfiles").select("nombre").eq("id", perfilId).maybeSingle();
  return { ok: true, enlaceId, nombre: String(persona?.nombre ?? "") };
}

// El «Deshacer» de eliminar la invitación: dentro de la ventana, la base la devuelve tal como estaba.
export async function restaurarInvitacion(d: Pick<Dependencias, "cliente">, enlaceId: string): Promise<Con<object>> {
  const { error } = await d.cliente.rpc("enlace_restaurar", { p_enlace: enlaceId });
  if (error) return { ok: false, mensaje: mensajeDeLaBase(error, "No se pudo deshacer.") };
  return { ok: true };
}

async function permisosDe(cliente: SupabaseClient, perfilId: string): Promise<PermisoNuevo[]> {
  const { data } = await cliente.from("permisos").select("modulo, sede_id, accion").eq("perfil_id", perfilId).limit(2000);
  return (data ?? []) as PermisoNuevo[];
}

async function perfilDe(cliente: SupabaseClient, perfilId: string): Promise<{ rol: Rol; nombre: string; sede_id: string | null } | null> {
  const { data } = await cliente.from("perfiles").select("rol, nombre, sede_id").eq("id", perfilId).maybeSingle();
  if (!data || !esRol(data.rol)) return null;
  return { rol: data.rol, nombre: String(data.nombre), sede_id: data.sede_id ? String(data.sede_id) : null };
}

// «Puede ver la nómina y los salarios»: solo al contador.
export async function cambiarNomina(d: Pick<Dependencias, "cliente" | "empresaId">, perfilId: string, puede: boolean): Promise<Con<{ nombre: string }>> {
  const perfil = await perfilDe(d.cliente, perfilId);
  if (!perfil) return { ok: false, mensaje: "No se encontró a esa persona." };
  if (!puedeTenerNomina(perfil.rol)) return { ok: false, mensaje: `Un ${NOMBRE_ROL[perfil.rol].toLowerCase()} no puede tener el permiso de nómina.` };
  const deseados = conNominaDe(perfil.rol, await permisosDe(d.cliente, perfilId), puede);
  const r = await guardarPermisos({ cliente: d.cliente, empresaId: d.empresaId, perfilId, deseados });
  return r.ok ? { ok: true, nombre: perfil.nombre } : { ok: false, mensaje: r.mensaje };
}

// «Cambiar por sede»: lo marcado en la matriz, sin tocar la nómina (tiene su propia casilla).
export async function guardarMatrizDe(d: Pick<Dependencias, "cliente" | "empresaId">, perfilId: string, marcados: readonly PermisoNuevo[]): Promise<Con<{ dados: number; quitados: number }>> {
  const perfil = await perfilDe(d.cliente, perfilId);
  if (!perfil) return { ok: false, mensaje: "No se encontró a esa persona." };
  // La dueña tiene todo; su matriz no se toca (vaciarla la dejaría sin ver los módulos).
  if (perfil.rol === "dueno") return { ok: false, mensaje: "La dueña tiene todo en todas las sedes: su matriz no se cambia." };
  // Solo lo que ofrece la matriz (R26, nucleo/acceso.ts): las acciones que admite su rol y que tienen pantalla. Un
  // colaborador no recibe «aprobar» ni «cerrar» aunque llegue en el formulario. Lo que la matriz no muestra y su rol sí
  // admite (la nómina, que va aparte, o «cargar» en impuestos de la plantilla de la auxiliar) se conserva: guardar no
  // quita en silencio lo que la dueña no vio.
  const ofrece = (p: PermisoNuevo): boolean => p.modulo !== "nomina" && accionesDeLaMatriz(perfil.rol, p.modulo).includes(p.accion);
  const fuera = (await permisosDe(d.cliente, perfilId)).filter((p) => !ofrece(p) && ACCIONES_DEL_ROL[perfil.rol].includes(p.accion));
  const deseados = [...marcados.filter(ofrece), ...fuera];
  const r = await guardarPermisos({ cliente: d.cliente, empresaId: d.empresaId, perfilId, deseados });
  return r.ok ? { ok: true, dados: r.dados, quitados: r.quitados } : { ok: false, mensaje: r.mensaje };
}

// «Cambiar el rol»: los permisos pasan a los del rol nuevo (sin nómina: se da aparte). Lo que ya hizo no cambia.
// A la última dueña la base no la deja cambiar (CC016).
export async function cambiarRol(d: Pick<Dependencias, "cliente" | "empresaId">, perfilId: string, rol: Rol, sede: string | null): Promise<Con<{ nombre: string }>> {
  const perfil = await perfilDe(d.cliente, perfilId);
  if (!perfil) return { ok: false, mensaje: "No se encontró a esa persona." };
  const sedeDelColaborador = rol === "colaborador" ? (sede ?? perfil.sede_id) : null;
  if (rol === "colaborador" && !sedeDelColaborador) return { ok: false, mensaje: "Elige la sede del colaborador." };
  if (sedeDelColaborador) {
    // Antes de cambiar nada: la sede debe ser una sede activa de la empresa (la dueña solo lee las suyas).
    const { data: valida } = await d.cliente.from("sedes").select("id").eq("id", sedeDelColaborador).eq("activa", true).maybeSingle();
    if (!valida) return { ok: false, mensaje: "Elige una sede abierta de tu empresa." };
  }
  const { data, error } = await d.cliente.from("perfiles").update({ rol, sede_id: sedeDelColaborador }).eq("id", perfilId).select("nombre");
  if (error || !data || data.length !== 1) return { ok: false, mensaje: mensajeDeLaBase(error, "No se pudo cambiar el rol. Solo la dueña lo cambia.") };
  const plantilla = rol === "dueno" ? plantillaDePermisos(rol, { sedes: [], modulos: [] }) : plantillaDeInvitacion({ rol, sedes: sedeDelColaborador ? [sedeDelColaborador] : [], modulos: [], nomina: false });
  const r = await guardarPermisos({ cliente: d.cliente, empresaId: d.empresaId, perfilId, deseados: plantilla });
  return r.ok ? { ok: true, nombre: perfil.nombre } : { ok: false, mensaje: r.mensaje };
}

// --- La lista ------------------------------------------------------------------------------------------------------

export interface Persona {
  id: string;
  nombre: string;
  correo: string;
  rol: Rol;
  sedeId: string | null;
  sedes: string; // «Cable», «Todas las sedes»
  activo: boolean;
  estado: EstadoDePersona;
  ultimoIngreso: string | null; // AAAA-MM-DD en Bogotá; nunca la hora
  esTu: boolean;
}

// Solo la dueña recibe filas (personas_de_la_empresa y ultimos_ingresos devuelven cero a cualquier otro y en vista).
export async function leerPersonas(cliente: SupabaseClient): Promise<Persona[]> {
  const [{ data: filas }, { data: ingresos }, { data: sedes }, { data: permisos }, { data: usuario }] = await Promise.all([
    cliente.rpc("personas_de_la_empresa"),
    cliente.rpc("ultimos_ingresos"),
    cliente.from("sedes").select("id, nombre"),
    cliente.from("permisos").select("perfil_id, sede_id").limit(5000),
    cliente.auth.getUser(),
  ]);
  const nombres = new Map((sedes ?? []).map((s) => [String(s.id), String(s.nombre)]));
  const ultimo = new Map<string, string | null>(((ingresos ?? []) as { perfil_id: string; fecha: string | null }[]).map((f) => [String(f.perfil_id), f.fecha ? String(f.fecha) : null]));
  const sedesDe = new Map<string, (string | null)[]>();
  for (const p of (permisos ?? []) as { perfil_id: string; sede_id: string | null }[]) {
    const lista = sedesDe.get(p.perfil_id) ?? [];
    lista.push(p.sede_id);
    sedesDe.set(p.perfil_id, lista);
  }
  const yo = usuario.user?.id ?? "";
  return ((filas ?? []) as { perfil_id: string; nombre: string; correo: string; rol: string; sede_id: string | null; activo: boolean; estado: string; vence_en: string | null }[])
    .filter((f) => esRol(f.rol))
    .map((f) => {
      const rol = f.rol as Rol;
      const suyas = rol === "dueno" ? [null] : rol === "colaborador" && f.sede_id ? [f.sede_id] : (sedesDe.get(f.perfil_id) ?? []);
      return {
        id: String(f.perfil_id),
        nombre: String(f.nombre),
        correo: String(f.correo),
        rol,
        sedeId: f.sede_id ? String(f.sede_id) : null,
        sedes: sedesEnPalabras(suyas, nombres),
        activo: f.activo,
        estado: estadoDePersonaDeLaBase(f.estado, f.vence_en),
        ultimoIngreso: ultimo.get(String(f.perfil_id)) ?? null,
        esTu: String(f.perfil_id) === yo,
      };
    });
}
