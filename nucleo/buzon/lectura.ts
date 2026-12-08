// R41.5 · Lo que dice la tarjeta «Buzón de recepción» sobre cómo se lee (tasks/r41.5-planilla-por-correo.md, punto 4).
// Sale de lo anotado en buzon_registro (el origen lo pone la base), nunca de una variable de configuración. Pura: la
// hora de ahora llega como argumento.
import { fechaHoraLarga } from "../calendario";

export const LEE_SOLA = "Se lee sola cada día a las 6:00 a. m.";
export const LEE_A_MANO = "Se lee cuando alguien oprime «Leer el buzón».";
// [S] Martina: «se lee sola» solo si hubo una lectura sola que funcionó en los dos últimos días.
const VENTANA_MS = 48 * 3600_000;

export interface LecturaAnotada {
  origen: "a_mano" | "sola";
  ok: boolean;
  leido_en: string; // instante ISO
  error: string;
  nombre: string | null; // quién la hizo, si fue a mano
}

// Lo que anota la lectura sola sin buzón (lib/buzon/leer.ts, SIN_BUZON), dicho para la pantalla.
const SIN_BUZON_ANOTADO = "Sin buzón configurado.";
function razon(error: string): string {
  const t = error.trim();
  if (!t) return "la lectura falló; oprime «Leer el buzón» otra vez.";
  if (t === SIN_BUZON_ANOTADO) return "el correo de recepción todavía no está conectado; mientras tanto, oprime «Leer el buzón».";
  return t.charAt(0).toLowerCase() + t.slice(1);
}

export function comoSeLee(lecturas: readonly LecturaAnotada[], ahora: string): { como: string; ultima: string | null; error: string | null } {
  const ordenadas = lecturas.filter((l) => Number.isFinite(Date.parse(l.leido_en))).sort((a, b) => Date.parse(b.leido_en) - Date.parse(a.leido_en));
  const sola = ordenadas.some((l) => l.origen === "sola" && l.ok && Date.parse(ahora) - Date.parse(l.leido_en) <= VENTANA_MS);
  const ultima = ordenadas[0];
  if (!ultima) return { como: LEE_A_MANO, ultima: null, error: null };
  const quien = ultima.origen === "sola" ? "sola" : `por ${ultima.nombre?.trim() || "una persona"}`;
  return {
    como: sola ? LEE_SOLA : LEE_A_MANO,
    ultima: `Última lectura: ${fechaHoraLarga(ultima.leido_en)}, ${quien}`,
    error: ultima.ok ? null : `No se pudo leer: ${razon(ultima.error)}`,
  };
}
