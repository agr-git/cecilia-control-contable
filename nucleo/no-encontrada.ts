// #39: la página de lo que no se encontró o no se puede ver (app/(privado)/not-found.tsx y app/not-found.tsx).
// La seguridad por fila no deja distinguir «no existe» de «no tienes acceso»: el texto cubre los dos y no dice cuál
// es. Las palabras están en docs/prd.md, «Palabras en pantalla».

export const NO_ENCONTRADA = {
  titulo: "No encontramos esta página",
  texto: "No encontramos esta página, o no tienes acceso a ella.",
  menu: "Lo que puedes abrir está en el menú.",
  inicio: "Volver a Inicio",
  entrar: "Entrar",
} as const;

// A quién pedirla, como «No tienes acceso a esta parte. Pídeselo a …» (components/sin-permiso.tsx). A la dueña no se
// le dice: no se la pide a sí misma.
export function pideselaA(duena: string | null): string {
  return `Si la necesitas, pídesela a ${duena ?? "la dueña"}.`;
}
