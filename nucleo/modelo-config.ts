// R9 (decisión 0005, j): el modelo de lenguaje viene apagado. Una empresa lo activa con su propia llave, de cualquier
// proveedor (Anthropic o uno compatible con la API de OpenAI), o, solo con su marca, con la llave de demostración de
// la plataforma. Aquí se decide cuál se usa, sin red, sin base y sin reloj: lib/modelo.ts arma el cliente.
// La llave llega aquí ya descifrada por el servidor (lib/modelo-empresa.ts) y nunca sale hacia el navegador.

export type Proveedor = "anthropic" | "compatible_openai";
export type LecturaDeFotos = "apagado" | "local" | "modelo";
export type UsoDelModelo = "sugerir" | "resumir" | "leer_foto";

export interface ConfiguracionDelModelo {
  activo: boolean;
  proveedor: Proveedor;
  direccion_base: string | null;
  nombre_modelo: string | null;
  llave: string | null; // descifrada: solo existe en el servidor, mientras se llama
  usar_llave_demo: boolean;
  lectura_fotos: LecturaDeFotos;
}

export const CONFIGURACION_POR_OMISION: ConfiguracionDelModelo = {
  activo: false, proveedor: "anthropic", direccion_base: null, nombre_modelo: null, llave: null, usar_llave_demo: false, lectura_fotos: "apagado",
};

// Sugerencias de un modelo barato por proveedor: la pantalla las muestra rotuladas como sugerencia, y la dueña escribe
// el nombre. El de Anthropic es el más pequeño de la familia vigente (docs de modelos de Claude, noviembre de 2026).
// Los de los compatibles son supuesto: cada proveedor cambia sus nombres; se verifican en su documentación.
export const MODELOS_SUGERIDOS = { anthropic: "claude-haiku-5-5", compatible_openai: "gpt-4o-mini" } as const;

export interface ProveedorCompatibleConocido {
  nombre: string;
  direccion: string;
  modelo: string; // sugerencia, supuesto
}
export const COMPATIBLES_CONOCIDOS: readonly ProveedorCompatibleConocido[] = [
  { nombre: "OpenAI", direccion: "https://api.openai.com/v1", modelo: "gpt-4o-mini" },
  { nombre: "Google Gemini (punto compatible)", direccion: "https://generativelanguage.googleapis.com/v1beta/openai", modelo: "gemini-2.0-flash" },
  { nombre: "DeepSeek", direccion: "https://api.deepseek.com/v1", modelo: "deepseek-chat" },
  { nombre: "Groq", direccion: "https://api.groq.com/openai/v1", modelo: "llama-3.1-8b-instant" },
  { nombre: "OpenRouter", direccion: "https://openrouter.ai/api/v1", modelo: "openai/gpt-4o-mini" },
  { nombre: "Ollama en un equipo propio", direccion: "http://localhost:11434/v1", modelo: "llama3.2" },
];

export const NOMBRE_DEL_PROVEEDOR: Record<Proveedor, string> = { anthropic: "Anthropic", compatible_openai: "Compatible con la API de OpenAI" };
export const NOMBRE_DE_LA_LECTURA: Record<LecturaDeFotos, string> = { apagado: "Apagado", local: "Lector local, sin llave", modelo: "Con el modelo" };

export type EleccionDelModelo =
  | { tipo: "ninguno" }
  | { tipo: "grabado" }
  | { tipo: "anthropic"; llave: string; nombre: string; demo: boolean }
  | { tipo: "compatible"; llave: string; direccion: string; nombre: string; demo: false };

export interface EntornoDelModelo {
  MODELO_DE_LENGUAJE?: string | undefined; // «grabado»: respuestas fijas, no llama a nadie (recorridos); «apagado»: nada
  ANTHROPIC_API_KEY?: string | undefined; // la llave de demostración de la plataforma; solo con la marca de la empresa
}

const limpio = (valor: string | null | undefined): string => (valor ?? "").trim();

export function elegirModelo(config: ConfiguracionDelModelo | null, entorno: EntornoDelModelo, uso: UsoDelModelo): EleccionDelModelo {
  const modo = limpio(entorno.MODELO_DE_LENGUAJE).toLowerCase();
  if (modo === "apagado" || !config || !config.activo) return { tipo: "ninguno" };
  if (uso === "leer_foto" && config.lectura_fotos !== "modelo") return { tipo: "ninguno" };
  const llave = config.usar_llave_demo ? limpio(entorno.ANTHROPIC_API_KEY) : limpio(config.llave);
  if (llave === "" && !(modo === "grabado" && config.usar_llave_demo)) return { tipo: "ninguno" };
  if (modo === "grabado") return { tipo: "grabado" };
  // La llave de demostración es de Anthropic: se usa con Anthropic, aunque la empresa haya elegido otro proveedor.
  if (config.usar_llave_demo || config.proveedor === "anthropic") {
    const nombre = config.usar_llave_demo && config.proveedor !== "anthropic" ? "" : limpio(config.nombre_modelo);
    return { tipo: "anthropic", llave, nombre: nombre || MODELOS_SUGERIDOS.anthropic, demo: config.usar_llave_demo };
  }
  const direccion = limpio(config.direccion_base).replace(/\/+$/, "");
  const nombre = limpio(config.nombre_modelo);
  if (direccion === "" || nombre === "") return { tipo: "ninguno" };
  return { tipo: "compatible", llave, direccion, nombre, demo: false };
}

// Lo único de la llave que se muestra: sus últimos cuatro caracteres.
export const finalDeLaLlave = (llave: string): string => llave.trim().slice(-4);

export function validarConfiguracion(c: { proveedor: string; direccion_base: string; nombre_modelo: string; llave: string }): { ok: true } | { ok: false; mensaje: string } {
  if (c.proveedor !== "anthropic" && c.proveedor !== "compatible_openai") return { ok: false, mensaje: "Elige el proveedor del modelo." };
  const llave = c.llave.trim();
  if (llave.length < 16 || /\s/.test(llave)) return { ok: false, mensaje: "La llave parece incompleta: pégala entera." };
  if (c.proveedor === "compatible_openai") {
    const direccion = c.direccion_base.trim();
    if (direccion === "") return { ok: false, mensaje: "Escribe la dirección de la API del proveedor (por ejemplo https://api.openai.com/v1)." };
    if (!/^https?:\/\/[^\s/]+/.test(direccion)) return { ok: false, mensaje: "La dirección de la API empieza por https:// (o http:// si es un equipo propio)." };
    if (c.nombre_modelo.trim() === "") return { ok: false, mensaje: "Escribe el nombre del modelo." };
  }
  return { ok: true };
}

// ---------- R55 · «Modelo de lenguaje» en filas (maquetas/limpieza/_partes/70-ajustes.js) ----------

/** El valor de la fila «La llave y los proveedores»: cuál llave usa. Nunca la llave: a lo sumo, sus cuatro últimos. */
export function llaveEnUnaFila(c: { usar_llave_demo: boolean; tiene_llave: boolean; llave_final: string | null }): string {
  if (c.usar_llave_demo) return "Llave de demostración";
  if (c.tiene_llave) return c.llave_final ? `Terminada en …${c.llave_final}` : "Llave propia";
  return "Sin llave";
}

export type HojaDelModelo = "llave" | "fotos";

/** La hoja que pide la dirección (?panel=llave o fotos; la de antes, ?abrir=llave, sigue sirviendo). */
export function hojaDelModelo(busqueda: { panel?: string; abrir?: string }): HojaDelModelo | null {
  const pedida = busqueda.panel || busqueda.abrir || "";
  return pedida === "llave" || pedida === "fotos" ? pedida : null;
}
