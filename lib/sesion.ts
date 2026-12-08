// Quién navega. Se lee una vez por petición y siempre en el servidor.
// Esto decide a qué pantalla va cada quien; qué datos ve lo decide la base.
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { puedeAbrir } from "@/components/marco/navegacion";
import type { Permiso } from "@/nucleo/acceso";
import { esAccion, esModulo, esRol, esRolMirable, inicioDe, type Rol } from "@/nucleo/permisos";
import { fechaEnBogota } from "@/nucleo/tiempo";
import { clienteDeSesion } from "./supabase/servidor";
import { COOKIE_DE_VISTA } from "./vista";

export interface Perfil {
  id: string;
  empresa_id: string;
  nombre: string;
  correo: string;
  rol: Rol;
  sede_id: string | null;
}

export interface Sesion {
  cliente: SupabaseClient;
  perfil: Perfil;
  // Si la dueña está mirando como otra persona: `perfil` es el de esa persona, `cliente` lee con sus permisos y
  // no escribe nada, y aquí queda quién mira de verdad. Nulo en una sesión corriente.
  vista: { duena: Perfil } | null;
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLUMNAS = "id, empresa_id, nombre, correo, rol, sede_id, activo";

// La sesión de verdad: quien inició sesión, sin vista. La usan entrar a la vista y salir de ella.
export const sesionReal = cache(async (): Promise<{ cliente: SupabaseClient; perfil: Perfil }> => {
  const cliente = await clienteDeSesion();
  const { data } = await cliente.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) redirect("/ingreso");

  const { data: perfil } = await cliente.from("perfiles").select(COLUMNAS).eq("id", id).maybeSingle();
  if (!perfil || perfil.activo !== true || !esRol(perfil.rol)) redirect("/ingreso?motivo=sin-acceso");

  return {
    cliente,
    perfil: { id: perfil.id, empresa_id: perfil.empresa_id, nombre: perfil.nombre, correo: perfil.correo, rol: perfil.rol, sede_id: perfil.sede_id },
  };
});

// A quién está mirando la dueña, si está mirando a alguien: un contador, un auxiliar o un colaborador activo de su empresa.
async function mirado(real: { cliente: SupabaseClient; perfil: Perfil }): Promise<Perfil | null> {
  if (real.perfil.rol !== "dueno") return null;
  const pedido = (await cookies()).get(COOKIE_DE_VISTA)?.value ?? "";
  if (!ES_UUID.test(pedido) || pedido === real.perfil.id) return null;
  const { data: otro } = await real.cliente.from("perfiles").select(COLUMNAS).eq("id", pedido).maybeSingle();
  if (!otro || otro.activo !== true || otro.empresa_id !== real.perfil.empresa_id || !esRolMirable(otro.rol)) return null;
  return { id: otro.id, empresa_id: otro.empresa_id, nombre: otro.nombre, correo: otro.correo, rol: otro.rol, sede_id: otro.sede_id };
}

export const sesion = cache(async (): Promise<Sesion> => {
  const real = await sesionReal();
  const otro = await mirado(real);
  if (!otro) return { ...real, vista: null };

  // En la vista no se actúa. Un formulario enviado llega como POST (con «next-action», o como formulario sin
  // JavaScript): vuelve a la pantalla con el porqué. Si algo se saltara este aviso, la base tampoco deja escribir.
  const encabezados = await headers();
  const tipo = encabezados.get("content-type") ?? "";
  if (encabezados.get("next-action") || tipo.startsWith("multipart/form-data") || tipo.startsWith("application/x-www-form-urlencoded")) {
    let destino = new URL(inicioDe(otro.rol), "http://local");
    try {
      const origen = new URL(encabezados.get("referer") ?? "");
      if (/^\/[a-z]/.test(origen.pathname)) destino = new URL(`${origen.pathname}${origen.search}`, "http://local");
    } catch {
      // sin dirección de origen: vuelve al inicio de la persona que se mira
    }
    destino.searchParams.delete("aviso");
    destino.searchParams.set("error", `Estás viendo la plataforma como ${otro.nombre}: en esta vista no se puede actuar. Vuelve a tu vista para hacerlo.`);
    redirect(`${destino.pathname}${destino.search}`);
  }
  return { cliente: await clienteDeSesion(otro.id), perfil: otro, vista: { duena: real.perfil } };
});

// R26 (D107 A): los permisos de quien navega (o de quien mira la dueña), leídos una vez por petición con su propio
// cliente: cada quien lee los suyos (permisos_leer). Mandan sobre el menú y la guarda (nucleo/acceso.ts).
export const misPermisos = cache(async (): Promise<Permiso[]> => {
  const { cliente, perfil } = await sesion();
  // R27: un permiso atado a una sede que no opera desde hoy (hora de Bogotá) no cuenta, como en tiene_permiso (131).
  const hoy = fechaEnBogota(new Date().toISOString());
  const [{ data }, { data: sinOperar }] = await Promise.all([
    cliente.from("permisos").select("modulo, sede_id, accion").eq("perfil_id", perfil.id),
    cliente.from("sedes").select("id").lte("cerrada_desde", hoy),
  ]);
  const fuera = new Set((sinOperar ?? []).map((s) => String(s.id)));
  return ((data ?? []) as { modulo: unknown; sede_id: unknown; accion: unknown }[]).flatMap((p) =>
    esModulo(p.modulo) && esAccion(p.accion) && !(typeof p.sede_id === "string" && fuera.has(p.sede_id))
      ? [{ modulo: p.modulo, sede_id: typeof p.sede_id === "string" ? p.sede_id : null, accion: p.accion }]
      : [],
  );
});

// A quién pedirle acceso: el nombre de la dueña (quien_atiende, migración 115); nulo si no se pudo leer.
export async function nombreDeLaDuena(cliente: SupabaseClient): Promise<string | null> {
  const { data, error } = await cliente.rpc("quien_atiende", { p_rol: "dueno" });
  // El nombre sin lo que va entre paréntesis («Cecilia Marulanda (dueña)» → «Cecilia Marulanda»), como en la barra.
  const nombre = typeof data === "string" ? data.replace(/\s*\(.*\)\s*$/, "").trim() : "";
  return error || nombre === "" ? null : nombre;
}

// R12 (S15): la guarda de una pantalla es el menú; R26: el de la persona, con sus permisos. Devuelve la sesión y si
// puede abrir esa ruta; la página muestra «sin permiso» (components/sin-permiso.tsx) cuando no, con el nombre de la
// dueña para pedirle acceso. Las acciones siguen con exigirRol, y los datos los filtra la base.
export async function sesionDePantalla(ruta: string): Promise<Sesion & { permitida: boolean; permisos: Permiso[]; duena: string | null }> {
  const actual = await sesion();
  const permisos = await misPermisos();
  const permitida = puedeAbrir(actual.perfil.rol, ruta, permisos);
  return { ...actual, permitida, permisos, duena: permitida ? null : await nombreDeLaDuena(actual.cliente) };
}

// Para las acciones de un rol: quien no lo tiene vuelve a su propia pantalla de inicio.
export async function exigirRol(...roles: Rol[]): Promise<Sesion> {
  const actual = await sesion();
  if (!roles.includes(actual.perfil.rol)) redirect(inicioDe(actual.perfil.rol));
  return actual;
}
