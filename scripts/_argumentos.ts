// R48 · Argumentos compartidos por scripts/capturas.ts y scripts/capturas-maqueta.ts. Puros (scripts/argumentos.test.ts).

/** El valor que sigue a una opción («--salida x»), o undefined si no está o le sigue otra opción. */
export function argumentoDe(argv: readonly string[], nombre: string): string | undefined {
  const i = argv.indexOf(nombre);
  if (i < 0) return undefined;
  const valor = argv[i + 1];
  return valor === undefined || valor.startsWith("--") ? undefined : valor;
}

/** `--solo a,b` o `--solo=a,b`: las claves, sin espacios ni vacías. Sin la opción, null; sin claves, un error. */
export function clavesDeSolo(argv: readonly string[]): string[] | null {
  const pegado = argv.find((a) => a.startsWith("--solo="));
  const crudo = pegado ? pegado.slice("--solo=".length) : argv.includes("--solo") ? argumentoDe(argv, "--solo") : null;
  if (crudo === null) return null;
  const claves = (crudo ?? "").split(",").map((c) => c.trim()).filter(Boolean);
  if (claves.length === 0) throw new Error("--solo necesita claves separadas por coma, por ejemplo --solo panel,cierre,duena-bandeja");
  return claves;
}

/** Con --solo, una pantalla entra si nombran su clave («panel»), persona y clave («duena-panel») o la persona («duena»). */
export function pasaElFiltro(solo: readonly string[] | null, persona: string, pantalla: string): boolean {
  if (!solo) return true;
  return solo.includes(pantalla) || solo.includes(`${persona}-${pantalla}`) || solo.includes(persona);
}
