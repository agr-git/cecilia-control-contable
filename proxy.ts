// Corre antes de cada página: refresca la sesión de Supabase y manda al ingreso a quien no la tiene.
// No decide permisos: eso lo hace la base con seguridad por fila.
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { esRol, inicioDe, rutaDe } from "./nucleo/permisos";
import { volverSeguro } from "./nucleo/volver";

// /entrar: la invitación y la contraseña nueva (R14), con el enlace en el fragmento de la dirección.
// R62 borró la página de muestra de R48 (D173): ya no hay ninguna página pública de desarrollo.
const PUBLICAS = ["/ingreso", "/entrar"];

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const llavePublica = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !llavePublica) return NextResponse.next({ request });

  let respuesta = NextResponse.next({ request });
  const cliente = createServerClient(url, llavePublica, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (lista, encabezados) => {
        for (const { name, value } of lista) request.cookies.set(name, value);
        respuesta = NextResponse.next({ request });
        for (const { name, value, options } of lista) respuesta.cookies.set(name, value, options);
        for (const [nombre, valor] of Object.entries(encabezados ?? {})) respuesta.headers.set(nombre, valor);
      },
    },
  });

  // Valida el token y, si venció, lo renueva y deja las cookies nuevas en la respuesta.
  const { data } = await cliente.auth.getClaims();
  const ruta = request.nextUrl.pathname;
  const publica = PUBLICAS.some((p) => ruta === p || ruta.startsWith(`${p}/`));
  if (!data?.claims && !publica) {
    // R14 · S10: la pantalla donde estaba viaja en ?volver= (el ingreso la valida con nucleo/volver.ts). Si traía
    // una cookie de sesión que ya no sirve, la sesión se cerró: el ingreso lo dice.
    const destino = request.nextUrl.clone();
    destino.pathname = "/ingreso";
    destino.search = "";
    const volver = volverSeguro(`${ruta}${request.nextUrl.search}`);
    if (volver) destino.searchParams.set("volver", volver);
    if (request.cookies.getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"))) destino.searchParams.set("motivo", "sesion-vencida");
    const redireccion = NextResponse.redirect(destino);
    for (const cookie of respuesta.cookies.getAll()) redireccion.cookies.set(cookie);
    return redireccion;
  }

  // La raíz manda a cada rol a su pantalla de inicio. El rol lo responde la base con la sesión de quien entra.
  if (data?.claims && ruta === "/") {
    const { data: rol } = await cliente.rpc("mi_rol");
    const destino = request.nextUrl.clone();
    // El inicio puede traer parámetros (el del contador es un filtro de la bandeja, R7): ruta y búsqueda por separado.
    const inicio = esRol(rol) ? inicioDe(rol) : "/ingreso?motivo=sin-acceso";
    destino.pathname = rutaDe(inicio);
    destino.search = inicio.includes("?") ? inicio.slice(inicio.indexOf("?")) : "";
    const redireccion = NextResponse.redirect(destino);
    // Si la sesión se renovó en esta petición, las cookies nuevas viajan con la redirección.
    for (const cookie of respuesta.cookies.getAll()) redireccion.cookies.set(cookie);
    return redireccion;
  }
  return respuesta;
}

export const config = {
  // Todo menos los archivos estáticos, el servidor doble de World Office, que lleva su propio token, y la lectura sola
  // del buzón (R41.5), que lleva su secreto (CRON_SECRET).
  // El manifiesto y el service worker (R5, PWA) se piden sin sesión: el navegador los busca sin cookies.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|api/doble-wo|api/buzon/diaria|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
