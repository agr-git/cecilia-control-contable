// Vista como otro rol: la dueña mira la plataforma como la ve un contador, un auxiliar o un colaborador, sin cambiar de
// sesión y sin poder actuar. Entrar y salir quedan en la bitácora, a nombre de la dueña. Usa la sesión de verdad
// (sesionReal): es lo único que la dueña puede oprimir en la vista.
// R15: es una ruta (POST con un formulario normal, respuesta 303), no una acción de servidor. Una acción que pone la
// cookie y redirige hace que Next pinte el destino dentro de la misma respuesta, como un envío, y la guarda de la vista
// (lib/sesion.ts) lo detenía. Así, el navegador recibe la cookie y pide la pantalla siguiente con un GET.
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { sesionReal } from "@/lib/sesion";
import { anotarVista, COOKIE_DE_VISTA } from "@/lib/vista";
import { esRolMirable, inicioDe, NOMBRE_ROL } from "@/nucleo/permisos";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function leerMirado(id: string) {
  const { cliente, perfil } = await sesionReal();
  if (perfil.rol !== "dueno") return { cliente, perfil, otro: null };
  if (!ES_UUID.test(id) || id === perfil.id) return { cliente, perfil, otro: null };
  const { data: otro } = await cliente.from("perfiles").select("id, empresa_id, nombre, rol, sede_id, activo").eq("id", id).maybeSingle();
  if (!otro || otro.activo !== true || otro.empresa_id !== perfil.empresa_id || !esRolMirable(otro.rol)) return { cliente, perfil, otro: null };
  const { data: sede } = otro.sede_id ? await cliente.from("sedes").select("nombre").eq("id", otro.sede_id).maybeSingle() : { data: null };
  return { cliente, perfil, otro: { id: String(otro.id), nombre: String(otro.nombre), rol: otro.rol, sede: sede?.nombre ? String(sede.nombre) : null } };
}

const ir = (peticion: Request, ruta: string): NextResponse => NextResponse.redirect(new URL(ruta, peticion.url), 303);
const conMensaje = (ruta: string, clave: "aviso" | "error", texto: string): string => `${ruta}?${new URLSearchParams({ [clave]: texto }).toString()}`;

// Solo desde la misma aplicación: un formulario de otro sitio no abre ni cierra la vista.
function mismoOrigen(peticion: Request): boolean {
  const origen = peticion.headers.get("origin");
  if (!origen) return peticion.headers.get("sec-fetch-site") === "same-origin";
  try {
    return new URL(origen).host === (peticion.headers.get("x-forwarded-host") ?? peticion.headers.get("host"));
  } catch {
    return false;
  }
}

export async function POST(peticion: Request): Promise<Response> {
  if (!mismoOrigen(peticion)) return new Response("Origen no permitido.", { status: 403 });
  const formulario = await peticion.formData();
  const que = String(formulario.get("que") ?? "entrar");

  if (que === "salir") {
    const { cliente, perfil, otro } = await leerMirado((await cookies()).get(COOKIE_DE_VISTA)?.value ?? "");
    if (otro) await anotarVista(cliente, perfil, { ...otro, rol: NOMBRE_ROL[otro.rol] }, "salir");
    // Vuelve a la ficha de la persona que miraba (DR-09).
    const respuesta = ir(peticion, conMensaje(otro ? `/accesos/${otro.id}` : perfil.rol === "dueno" ? "/accesos" : inicioDe(perfil.rol), "aviso", "Volviste a ser tú."));
    respuesta.cookies.delete(COOKIE_DE_VISTA);
    return respuesta;
  }

  const { cliente, perfil, otro } = await leerMirado(String(formulario.get("usuario") ?? ""));
  if (perfil.rol !== "dueno") return ir(peticion, inicioDe(perfil.rol));
  if (!otro) return ir(peticion, conMensaje("/accesos", "error", "Solo se puede ver la plataforma como un contador, un auxiliar contable o un colaborador activo."));
  // Sin rastro no hay vista: primero la bitácora.
  const rastro = await anotarVista(cliente, perfil, { ...otro, rol: NOMBRE_ROL[otro.rol] }, "entrar");
  if (!rastro.ok) return ir(peticion, conMensaje(`/accesos/${otro.id}`, "error", rastro.mensaje));
  const respuesta = ir(peticion, inicioDe(otro.rol));
  respuesta.cookies.set(COOKIE_DE_VISTA, otro.id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60, secure: new URL(peticion.url).protocol === "https:" });
  return respuesta;
}
