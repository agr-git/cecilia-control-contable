"use server";

// R14 · El enlace para entrar (S1, S2; DR-10, DR-13). El enlace llega en el cuerpo de la petición, nunca en la
// dirección: así no queda en los registros del servidor. La huella se calcula en lib/ingreso.ts y no sale de ahí.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { aceptarEnlace, leerEnlace } from "@/lib/ingreso";
import { clienteDeServicio, clienteDeSesion } from "@/lib/supabase/servidor";
import { COOKIE_DE_VISTA } from "@/lib/vista";
import { NOMBRE_ROL } from "@/nucleo/permisos";

export type EnlaceEnPantalla =
  | { tipo: "vivo"; enlace: "invitacion" | "contrasena"; empresa: string; rol: string; sede: string | null; correo: string; quienInvita: string | null }
  | { tipo: "no-sirve" }
  | { tipo: "sin-acceso" };

export async function leer(enlace: string): Promise<EnlaceEnPantalla> {
  const leido = await leerEnlace(enlace, clienteDeServicio());
  if (leido.tipo !== "vivo") return leido;
  return { tipo: "vivo", enlace: leido.enlace, empresa: leido.empresa, rol: NOMBRE_ROL[leido.rol], sede: leido.sede, correo: leido.correo, quienInvita: leido.quienInvita };
}

export type EstadoDelEnlace = { tipo: "inicial"; vuelta?: number } | { tipo: "invalido"; campo: "contrasena" | "aviso"; mensaje: string; vuelta?: number } | { tipo: "no-sirve" } | { tipo: "sin-acceso" } | { tipo: "error" };

export async function crearContrasena(_previo: EstadoDelEnlace, formulario: FormData): Promise<EstadoDelEnlace> {
  const resultado = await aceptarEnlace(
    { enlace: formulario.get("enlace"), contrasena: formulario.get("contrasena"), aviso: formulario.get("aviso") === "si" },
    { sesion: await clienteDeSesion(), servicio: clienteDeServicio() },
  );
  if (resultado.tipo === "ok") {
    (await cookies()).delete(COOKIE_DE_VISTA);
    redirect(resultado.destino);
  }
  return { ...resultado, vuelta: Date.now() } as EstadoDelEnlace;
}
