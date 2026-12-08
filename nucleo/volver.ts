// R14 · S10 (DR-10): la sesión vencida vuelve a donde estaba. `?volver=` solo acepta una ruta de esta aplicación:
// empieza por una sola barra y su primer tramo es una pantalla de app/(privado). Así no hay redirecciones abiertas.
// Regla pura, sin red.

// Las pantallas con sesión (las carpetas de app/(privado); una prueba comprueba que coinciden).
export const RUTAS_PROPIAS = [
  "accesos",
  "aprobacion",
  "ayuda",
  "bandeja",
  "bitacora",
  "cierre",
  "de-las-sedes",
  "documentos",
  "inicio",
  "limites",
  "mi-sede",
  "migracion",
  "modelo",
  "modulos",
  "panel",
  "parametros",
  "salida",
  "sedes",
  "tu-dia",
] as const;

const BASE = "http://aplicacion.invalid";

export function volverSeguro(valor: unknown): string | null {
  if (typeof valor !== "string" || valor.length === 0 || valor.length > 512) return null;
  // Solo una ruta relativa a la raíz: ni esquema, ni «//», ni barras invertidas, ni espacios ni controles.
  if (!valor.startsWith("/") || valor.startsWith("//") || /[\\\s\u0000-\u001f\u007f]/.test(valor)) return null;
  let url: URL;
  try {
    url = new URL(valor, BASE);
  } catch {
    return null;
  }
  if (url.origin !== BASE) return null;
  const primero = url.pathname.split("/")[1] ?? "";
  if (!(RUTAS_PROPIAS as readonly string[]).includes(primero)) return null;
  return `${url.pathname}${url.search}`;
}
