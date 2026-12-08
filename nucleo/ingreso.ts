// R11 · N4: el bloqueo por intentos (DR-10; arquitectura-de-datos.md, sección 3). Supabase limita por dirección IP;
// esto limita por cuenta. Regla pura: los intentos y «ahora» llegan como argumentos. El servidor la aplica antes de
// llamar a signInWithPassword y anota el resultado después (R14).
import { createHash, randomBytes } from "node:crypto";
import { fechaHoraLarga } from "./calendario";

// SUPUESTO [S]: 5 intentos fallidos en 15 minutos bloquean la cuenta 15 minutos.
export const INTENTOS_PARA_BLOQUEAR = 5;
export const MINUTOS_DE_VENTANA = 15;
export const MINUTOS_DE_BLOQUEO = 15;

export interface Intento {
  exito: boolean;
  en: string; // instante ISO
}

const MINUTO_MS = 60_000;

// Hasta cuándo está bloqueada la cuenta (instante ISO), o null si puede intentar. Un acierto reinicia la cuenta.
export function bloqueadoHasta(intentos: readonly Intento[], ahora: string): string | null {
  const ordenados = intentos.map((i) => ({ exito: i.exito, ms: Date.parse(i.en) })).sort((a, b) => a.ms - b.ms);
  const ultimoAcierto = ordenados.reduce((k, i, n) => (i.exito ? n : k), -1);
  const fallidos = ordenados.slice(ultimoAcierto + 1).filter((i) => !i.exito).map((i) => i.ms);
  let hasta: number | null = null;
  for (let k = INTENTOS_PARA_BLOQUEAR - 1; k < fallidos.length; k += 1) {
    const quinto = fallidos[k] as number;
    const primero = fallidos[k - (INTENTOS_PARA_BLOQUEAR - 1)] as number;
    if (quinto - primero <= MINUTOS_DE_VENTANA * MINUTO_MS) hasta = Math.max(hasta ?? 0, quinto + MINUTOS_DE_BLOQUEO * MINUTO_MS);
  }
  if (hasta === null || hasta <= Date.parse(ahora)) return null;
  return new Date(hasta).toISOString();
}

// La cuenta que guarda la tabla intentos_de_ingreso: la huella SHA-256 del correo en minúsculas y sin espacios.
// El correo en claro no se guarda.
export function cuentaDeCorreo(correo: string): string {
  return createHash("sha256").update(correo.trim().toLowerCase()).digest("hex");
}

// R14 · Cuántos intentos le quedan a la cuenta antes de esperar: los fallidos desde el último acierto, dentro de la
// ventana de 15 minutos que termina «ahora».
export function intentosQueQuedan(intentos: readonly Intento[], ahora: string): number {
  const fin = Date.parse(ahora);
  const ordenados = intentos.map((i) => ({ exito: i.exito, ms: Date.parse(i.en) })).sort((a, b) => a.ms - b.ms);
  const ultimoAcierto = ordenados.reduce((k, i, n) => (i.exito ? n : k), -1);
  const fallidos = ordenados.slice(ultimoAcierto + 1).filter((i) => !i.exito && fin - i.ms <= MINUTOS_DE_VENTANA * MINUTO_MS).length;
  return Math.max(0, INTENTOS_PARA_BLOQUEAR - fallidos);
}

// R14 · La contraseña que crea la persona: 8 caracteres o más (DR-10). Supabase guarda hasta 72 bytes; con 72
// caracteres de un byte no se corta nada [S: los caracteres con tilde ocupan dos].
export const MINIMO_DE_CONTRASENA = 8;
export function validarContrasenaNueva(contrasena: unknown): string | null {
  const texto = typeof contrasena === "string" ? contrasena : "";
  if (texto.trim().length < MINIMO_DE_CONTRASENA) return "Usa al menos 8 caracteres.";
  if (Buffer.byteLength(texto, "utf8") > 72) return "Usa 72 caracteres o menos.";
  return null;
}

// R14 · N2: el enlace para entrar. 32 bytes al azar en base64url (43 caracteres). La base guarda solo su huella.
export function nuevoEnlace(): { enlace: string; huella: string } {
  const enlace = randomBytes(32).toString("base64url");
  return { enlace, huella: huellaDeEnlace(enlace) };
}
export function huellaDeEnlace(enlace: string): string {
  return createHash("sha256").update(enlace).digest("hex");
}
export function formaDeEnlace(enlace: unknown): enlace is string {
  return typeof enlace === "string" && /^[A-Za-z0-9_-]{43}$/.test(enlace);
}

// La versión del texto «Cómo usamos tus datos» que acepta la invitada (DR-13, D85). Borrador sin revisión legal (D35).
export const VERSION_DEL_AVISO_DE_DATOS = "2026-11-borrador";

// D90 (Alejo, 24/11/2026): a quién le escribe la dueña que olvidó su contraseña. Soporte genera el enlace con
// `pnpm enlace` después de comprobar quién es.
export const CORREO_DE_SOPORTE = "flow.fernandez@autonomia.tech";

// D92 (Alejo, 24/11/2026): lo que ve, en su próximo ingreso, quien puso una contraseña nueva con un enlace que copió
// la dueña. `quien` viene de mi_aviso_de_enlace() («Patricia Gómez (dueña)»); `usadoEn`, el instante en que se usó.
export function avisoDelEnlaceDeLaDuena(a: { quien: string; usadoEn: string }): { titulo: string; texto: string } {
  const nombre = a.quien.replace(/\s*\([^)]*\)\s*$/, "").trim();
  return {
    titulo: `Tu contraseña se cambió con un enlace que copió ${nombre ? `${nombre}, la dueña` : "la dueña"}`,
    texto: `Fue el ${fechaHoraLarga(a.usadoEn).replace(/\.$/, "")}. Si no fuiste tú, cámbiala con un enlace nuevo y escríbele a soporte, a ${CORREO_DE_SOPORTE}.`,
  };
}
