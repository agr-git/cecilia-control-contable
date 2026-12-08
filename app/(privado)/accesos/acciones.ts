"use server";

// R15 · Personas y accesos (DR-06 a DR-10). Las acciones solo ponen la sesión, leen el formulario y deciden a dónde
// volver; la lógica está en lib/personas.ts y la base decide si se puede.
// El enlace para entrar vuelve como estado de la acción (useActionState): no viaja en la dirección, no se escribe en
// la bitácora ni en la consola, y al recargar ya no está (se muestra una sola vez).
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import {
  cambiarNomina,
  cambiarRol,
  completarEliminaciones,
  deshacerEliminarPersona,
  devolverAcceso,
  editarPersona,
  eliminarPersona,
  eliminarInvitacion,
  enlaceNuevo,
  guardarMatrizDe,
  invitarPersona,
  quitarAcceso,
  restaurarInvitacion,
  type CampoDeInvitacion,
} from "@/lib/personas";
import { exigirRol } from "@/lib/sesion";
import { clienteDeServicio } from "@/lib/supabase/servidor";
import { VENTANA_EN_LA_BASE_S } from "@/nucleo/deshacer";
import { esAccion, esModulo, esRol, type PermisoNuevo } from "@/nucleo/permisos";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const texto = (f: FormData, campo: string): string => {
  const v = f.get(campo);
  return typeof v === "string" ? v : "";
};
const textos = (f: FormData, campo: string): string[] => f.getAll(campo).filter((v): v is string => typeof v === "string");
const hasta = (): string => new Date(Date.now() + VENTANA_EN_LA_BASE_S * 1000).toISOString();

function aLaFicha(id: string, parametros: Record<string, string> = {}): never {
  const q = new URLSearchParams(parametros).toString();
  redirect(`/accesos/${id}${q ? `?${q}` : ""}`);
}

// La dirección de la aplicación, para armar el enlace que la dueña copia. El enlace va en el fragmento (#): el
// navegador no lo manda al servidor (R14).
async function direccionDeEntrar(enlace: string): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const protocolo = h.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? "http" : "https");
  return `${protocolo}://${host}/entrar#${enlace}`;
}

// --- Invitar ---------------------------------------------------------------------------------------------------------

export type EstadoDeInvitacion =
  | { tipo: "inicio" }
  | { tipo: "error"; mensaje: string; campo?: CampoDeInvitacion; valores: Record<string, string | string[]> }
  | { tipo: "lista"; enlace: string; resumen: string; id: string };

export async function crearInvitacion(_previo: EstadoDeInvitacion, formulario: FormData): Promise<EstadoDeInvitacion> {
  const { cliente, perfil } = await exigirRol("dueno");
  const rol = texto(formulario, "rol");
  const datos = {
    nombre: texto(formulario, "nombre"),
    correo: texto(formulario, "correo"),
    rol: esRol(rol) ? rol : "colaborador",
    sedes: textos(formulario, "sedes").filter((s) => ES_UUID.test(s)),
    modulos: textos(formulario, "modulos").filter(esModulo),
    nomina: texto(formulario, "nomina") === "si",
  } as const;
  const r = await invitarPersona({ cliente, admin: clienteDeServicio(), empresaId: perfil.empresa_id }, { ...datos, sedes: [...datos.sedes], modulos: [...datos.modulos] });
  if (!r.ok) {
    return {
      tipo: "error",
      mensaje: r.mensaje,
      ...(r.campo ? { campo: r.campo } : {}),
      valores: { nombre: datos.nombre, correo: datos.correo, rol: datos.rol, sedes: [...datos.sedes], modulos: [...datos.modulos], nomina: datos.nomina ? "si" : "" },
    };
  }
  return { tipo: "lista", enlace: await direccionDeEntrar(r.enlace), resumen: r.resumen, id: r.id };
}

// --- Un enlace nuevo (invitación pendiente o vencida, o contraseña olvidada) -----------------------------------------

export type EstadoDelEnlace = { tipo: "inicio" } | { tipo: "error"; mensaje: string } | { tipo: "listo"; enlace: string };

export async function copiarEnlaceNuevo(_previo: EstadoDelEnlace, formulario: FormData): Promise<EstadoDelEnlace> {
  const { cliente } = await exigirRol("dueno");
  const persona = texto(formulario, "persona");
  if (!ES_UUID.test(persona)) return { tipo: "error", mensaje: "No se reconoció a la persona." };
  const r = await enlaceNuevo({ cliente }, persona);
  if (!r.ok) return { tipo: "error", mensaje: r.mensaje };
  return { tipo: "listo", enlace: await direccionDeEntrar(r.enlace) };
}

// --- Quitar, devolver, eliminar la invitación --------------------------------------------------------------------------

export async function quitarElAcceso(formulario: FormData): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const persona = texto(formulario, "persona");
  if (!ES_UUID.test(persona)) redirect("/accesos");
  const r = await quitarAcceso({ cliente }, persona);
  if (!r.ok) aLaFicha(persona, { error: r.mensaje });
  aLaFicha(persona, { quitado: hasta() });
}

export async function devolverElAcceso(formulario: FormData): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const persona = texto(formulario, "persona");
  if (!ES_UUID.test(persona)) redirect("/accesos");
  const r = await devolverAcceso({ cliente }, persona);
  if (!r.ok) aLaFicha(persona, { error: r.mensaje });
  aLaFicha(persona, { aviso: `${r.nombre} puede entrar otra vez.` });
}

export async function eliminarLaInvitacion(formulario: FormData): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const persona = texto(formulario, "persona");
  if (!ES_UUID.test(persona)) redirect("/accesos");
  const r = await eliminarInvitacion({ cliente }, persona);
  if (!r.ok) aLaFicha(persona, { error: r.mensaje });
  redirect(`/accesos?${new URLSearchParams({ eliminada: r.enlaceId, persona, hasta: hasta() }).toString()}`);
}

export async function deshacerEliminarInvitacion(formulario: FormData): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const enlace = texto(formulario, "enlace");
  const persona = texto(formulario, "persona");
  if (!ES_UUID.test(enlace) || !ES_UUID.test(persona)) redirect("/accesos");
  const r = await restaurarInvitacion({ cliente }, enlace);
  if (!r.ok) redirect(`/accesos?${new URLSearchParams({ error: r.mensaje }).toString()}`);
  aLaFicha(persona, { aviso: "Deshiciste la eliminación: la invitación y su enlace sirven otra vez." });
}

// --- Nómina, matriz fina y rol ----------------------------------------------------------------------------------------

export async function guardarNomina(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await exigirRol("dueno");
  const persona = texto(formulario, "persona");
  if (!ES_UUID.test(persona)) redirect("/accesos");
  const puede = texto(formulario, "nomina") === "si";
  const r = await cambiarNomina({ cliente, empresaId: perfil.empresa_id }, persona, puede);
  if (!r.ok) aLaFicha(persona, { error: r.mensaje });
  aLaFicha(persona, { aviso: puede ? `Ahora ${r.nombre} puede ver la nómina y los salarios.` : `${r.nombre} ya no ve la nómina ni los salarios.` });
}

// La matriz fina: cada casilla marcada es un permiso «módulo|sede|acción» (sede «todas» = todas las sedes).
export async function guardarMatriz(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await exigirRol("dueno");
  const persona = texto(formulario, "persona");
  if (!ES_UUID.test(persona)) redirect("/accesos");
  const marcados: PermisoNuevo[] = [];
  for (const casilla of textos(formulario, "p")) {
    const [modulo, sede, accion] = casilla.split("|");
    if (!esModulo(modulo) || !esAccion(accion) || !sede || (sede !== "todas" && !ES_UUID.test(sede))) continue;
    marcados.push({ modulo, sede_id: sede === "todas" ? null : sede, accion });
  }
  const r = await guardarMatrizDe({ cliente, empresaId: perfil.empresa_id }, persona, marcados);
  if (!r.ok) aLaFicha(persona, { cambiar: "sede", error: "No se guardaron los permisos. Lo que marcaste no cambió: vuelve a intentarlo." });
  aLaFicha(persona, {
    aviso: r.dados + r.quitados === 0 ? "No había cambios que guardar." : `Permisos guardados: ${r.dados} dados y ${r.quitados} quitados. Rigen desde ya.`,
  });
}

export async function guardarRol(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await exigirRol("dueno");
  const persona = texto(formulario, "persona");
  const rol = texto(formulario, "rol");
  const sede = texto(formulario, "sede");
  if (!ES_UUID.test(persona)) redirect("/accesos");
  if (!esRol(rol)) aLaFicha(persona, { cambiar: "rol", error: "Elige un rol." });
  const r = await cambiarRol({ cliente, empresaId: perfil.empresa_id }, persona, rol, ES_UUID.test(sede) ? sede : null);
  if (!r.ok) aLaFicha(persona, { cambiar: "rol", error: r.mensaje });
  aLaFicha(persona, { aviso: "Rol cambiado. Sus permisos pasaron a los del rol nuevo; lo que ya hizo no cambia." });
}

// --- Eliminar a una persona (R27; D106 A, D114) -------------------------------------------------------------------------
// La base le quita el acceso ya y la saca de la lista; su cuenta de Auth se bloquea sola pasada la ventana de deshacer
// (después de responder, con `after`; y, por si el servidor se reinició, otra vez al abrir Personas y accesos).
export async function eliminarLaPersona(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await exigirRol("dueno");
  const persona = texto(formulario, "persona");
  if (!ES_UUID.test(persona)) redirect("/accesos");
  const r = await eliminarPersona({ cliente }, persona);
  if (!r.ok) aLaFicha(persona, { cambiar: "eliminar", error: r.mensaje });
  const espera = Math.max(0, Date.parse(r.hasta) - Date.now()) + 1_000;
  after(async () => {
    await new Promise((listo) => setTimeout(listo, espera));
    await completarEliminaciones(clienteDeServicio(), perfil.empresa_id);
  });
  redirect(`/accesos?${new URLSearchParams({ eliminada_persona: persona, hasta: r.hasta }).toString()}`);
}

export async function deshacerEliminarLaPersona(formulario: FormData): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const persona = texto(formulario, "persona");
  if (!ES_UUID.test(persona)) redirect("/accesos");
  const r = await deshacerEliminarPersona({ cliente }, persona);
  if (!r.ok) redirect(`/accesos?${new URLSearchParams({ error: r.mensaje }).toString()}`);
  aLaFicha(persona, { aviso: `Deshiciste la eliminación: ${r.nombre} quedó como estaba.` });
}

// --- Editar el nombre y el correo (R27 [S]) ---------------------------------------------------------------------------
export async function guardarDatos(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await exigirRol("dueno");
  const persona = texto(formulario, "persona");
  if (!ES_UUID.test(persona)) redirect("/accesos");
  const nombre = texto(formulario, "nombre");
  const correo = texto(formulario, "correo");
  const r = await editarPersona({ cliente, admin: clienteDeServicio(), empresaId: perfil.empresa_id }, persona, { nombre, correo });
  if (!r.ok) aLaFicha(persona, { cambiar: "datos", error: r.mensaje, nombre, correo });
  aLaFicha(persona, { aviso: r.correoCambio ? `Guardaste los datos de ${r.nombre}. Ahora entra con ${correo.trim().toLowerCase()}.` : `Guardaste los datos de ${r.nombre}.` });
}
