// R22 · Entrar como una persona sembrada, como en la vida real: el correo y la contraseña de prueba en el formulario
// de /ingreso. Ya no hay botones por persona (se fueron «Usuarios de prueba»). La contraseña sale solo de
// DEMO_PASSWORD (D112 [S]): nunca se imprime, ni en un error.
// Sirve a los recorridos (Playwright y el navegador sin JavaScript de tests/_navegador.ts), a `pnpm capturas` y a
// los guiones de videos/grabar.
import type { Page } from "@playwright/test";
import { USUARIOS } from "../simulador/catalogo";

// El correo de una persona sembrada, por su nombre («Cecilia Marulanda») o por su correo, tal cual.
export function correoDe(quien: string): string {
  if (quien.includes("@")) return quien.trim();
  const persona = USUARIOS.find((u) => u.nombre === quien || u.nombre.startsWith(`${quien} (`));
  if (!persona) throw new Error(`No hay una persona sembrada que se llame «${quien}»`);
  return persona.correo;
}

export function contrasenaDePrueba(): string {
  const valor = process.env.DEMO_PASSWORD;
  if (!valor) throw new Error("Falta DEMO_PASSWORD en .env.local");
  return valor;
}

// En un navegador de verdad: abre /ingreso (o la ruta que se le dé, con su ?volver=), llena el formulario y espera a
// salir de /ingreso.
export async function entrarEnPagina(pagina: Page, base: string, quien: string, { ruta = "/ingreso", espera = 60_000 }: { ruta?: string; espera?: number } = {}): Promise<void> {
  await pagina.goto(new URL(ruta, base).toString(), { timeout: espera });
  await pagina.getByLabel("Correo").fill(correoDe(quien));
  await pagina.getByLabel("Contraseña", { exact: true }).fill(contrasenaDePrueba());
  await pagina.getByRole("button", { name: "Ingresar", exact: true }).click();
  await pagina.waitForURL((url) => !url.pathname.startsWith("/ingreso"), { timeout: espera });
}
