"use server";

// R14 · Ingresar (S9) y salir. R22: se fueron los botones por persona (S8); se entra solo con correo y contraseña.
// La lógica está en lib/ingreso.ts; aquí solo los clientes,
// las cookies y la redirección. Nada de esto escribe en la consola: ni el correo ni la contraseña.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ingresarConContrasena, type Dependencias } from "@/lib/ingreso";
import { clienteDeServicio, clienteDeSesion } from "@/lib/supabase/servidor";
import { COOKIE_DE_VISTA } from "@/lib/vista";

export type EstadoDelIngreso =
  | { tipo: "inicial" }
  | { tipo: "no-coinciden"; quedan: number; correo: string; vuelta: number }
  | { tipo: "intentos"; vuelta: number }
  | { tipo: "error"; correo: string; vuelta: number };

async function dependencias(): Promise<Dependencias> {
  return { sesion: await clienteDeSesion(), servicio: clienteDeServicio() };
}

export async function ingresar(_previo: EstadoDelIngreso, formulario: FormData): Promise<EstadoDelIngreso> {
  const correo = String(formulario.get("correo") ?? "").slice(0, 320);
  const resultado = await ingresarConContrasena({ correo, contrasena: formulario.get("contrasena"), volver: formulario.get("volver") }, await dependencias());
  if (resultado.tipo === "ok") {
    // Una sesión nueva empieza sin vista como otra persona.
    (await cookies()).delete(COOKIE_DE_VISTA);
    redirect(resultado.destino);
  }
  if (resultado.tipo === "sin-acceso") redirect("/ingreso?motivo=sin-acceso");
  // `vuelta` cambia en cada respuesta: el aviso vuelve a tomar el foco aunque diga lo mismo.
  const vuelta = Date.now();
  if (resultado.tipo === "no-coinciden") return { tipo: "no-coinciden", quedan: resultado.quedan, correo, vuelta };
  if (resultado.tipo === "error") return { tipo: "error", correo, vuelta };
  return { tipo: "intentos", vuelta };
}

export async function salir(): Promise<void> {
  const cliente = await clienteDeSesion();
  await cliente.auth.signOut();
  (await cookies()).delete(COOKIE_DE_VISTA);
  redirect("/ingreso");
}
