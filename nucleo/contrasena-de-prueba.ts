// R22 (D129): la contraseña de prueba vive en dos lugares que nadie del equipo puede ver a la vez: DEMO_PASSWORD en
// .env.local y la lista de usuarios de prueba fuera del repositorio. Esto solo dice si coinciden; nunca devuelve
// ni imprime ninguna de las dos. Funciones puras: el texto y el valor llegan como argumentos.
import { timingSafeEqual } from "node:crypto";

export type Comparacion = "coinciden" | "no coinciden" | "falta en la lista" | "falta DEMO_PASSWORD";

// La línea «Contraseña de todos: `…`» (con o sin negrilla).
export function contrasenaDeLaLista(texto: string): string | null {
  const m = /Contrase[ñn]a de todos:\**\s*`([^`]+)`/i.exec(texto);
  return m?.[1] ?? null;
}

export function compararContrasenas(deLaLista: string | null, demo: string | undefined): Comparacion {
  if (!demo) return "falta DEMO_PASSWORD";
  if (deLaLista === null) return "falta en la lista";
  const a = Buffer.from(deLaLista, "utf8");
  const b = Buffer.from(demo, "utf8");
  return a.length === b.length && timingSafeEqual(a, b) ? "coinciden" : "no coinciden";
}
