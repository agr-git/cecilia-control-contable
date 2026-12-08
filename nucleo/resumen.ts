// Resumen semanal de la dueña: cinco líneas. Funciones puras.
// Las cifras llegan ya consultadas (lib/resumen.ts). Aquí se escriben en palabras, y se decide si una
// redacción del modelo de lenguaje se puede mostrar: solo si conserva los mismos números, línea por línea.
import { z } from "zod";
import { centavos, formatoPesos } from "./dinero";
import { comoJson } from "./sugerencias";

export const VERSION_PROMPT_RESUMEN = "resumen-semanal-v1";

export interface CifrasDelResumen {
  sedes: { nombre: string; diasDeAtraso: number }[];
  dias: number; // de cuántos días hacia atrás es «la semana»
  enviados: { documentos: number; centavos: string };
  // `politicas`: bajo cuáles se aprobó, cada una en palabras de pantalla; si no se aprobó nada, las que rigen hoy.
  aprobadosSolos: { documentos: number; centavos: string; politicas: string[] };
  atencion: { abiertas: number; masViejas: { motivo: string; sede: string; modulo: string; dias: number }[] };
  decision: { nominasPorAutorizar: number; politicasPorActivar: number };
}

const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;
const enLista = (partes: readonly string[]): string => (partes.length <= 1 ? partes.join("") : `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1] ?? ""}`);
const pesos = (valor: string): string => formatoPesos(centavos(BigInt(valor || "0")));

// La versión sin redactar: es la que se muestra si el modelo no responde o si su texto no pasa la revisión.
export function lineasDelResumen(c: CifrasDelResumen): string[] {
  const alDia = c.sedes.filter((s) => s.diasDeAtraso === 0);
  const atrasadas = c.sedes.filter((s) => s.diasDeAtraso > 0);
  const sedes = [
    `Sedes al día: ${alDia.length} de ${c.sedes.length}${alDia.length > 0 ? ` (${enLista(alDia.map((s) => s.nombre))})` : ""}.`,
    ...atrasadas.map((s) => `${s.nombre} lleva ${plural(s.diasDeAtraso, "día", "días")} de atraso.`),
  ].join(" ");

  const enviado = c.enviados.documentos === 0
    ? `Enviado a World Office en los últimos ${c.dias} días: nada todavía.`
    : `Enviado a World Office en los últimos ${c.dias} días: ${plural(c.enviados.documentos, "documento", "documentos")} por ${pesos(c.enviados.centavos)}.`;

  // En pantalla no se dice «política»: cada una llega ya escrita como «Compras: se aprueba solo cuando…».
  const reglas = c.aprobadosSolos.politicas.join("; ");
  const solo = c.aprobadosSolos.documentos === 0
    ? `Se aprobó solo: nada. ${c.aprobadosSolos.politicas.length === 0 ? "Ningún módulo se aprueba solo todavía." : `Rige esto: ${reglas}.`}`
    : `Se aprobó solo: ${plural(c.aprobadosSolos.documentos, "documento", "documentos")} por ${pesos(c.aprobadosSolos.centavos)}${c.aprobadosSolos.politicas.length > 0 ? ` (${reglas})` : ""}.`;

  const atencion = c.atencion.abiertas === 0
    ? "Necesita atención: nada abierto."
    : `Necesita atención: ${plural(c.atencion.abiertas, "caso abierto", "casos abiertos")}. ${c.atencion.masViejas.length === 1 ? "El más viejo" : "Los más viejos"}: ${c.atencion.masViejas.map((x) => `${x.motivo} en ${x.sede} (${x.modulo}), hace ${plural(x.dias, "día", "días")}`).join("; ")}.`;

  const esperan = [
    c.decision.nominasPorAutorizar > 0 ? `${plural(c.decision.nominasPorAutorizar, "nómina", "nóminas")} por autorizar` : "",
    c.decision.politicasPorActivar > 0 ? `${plural(c.decision.politicasPorActivar, "propuesta de «Se aprueba solo»", "propuestas de «Se aprueba solo»")} por activar` : "",
  ].filter((p) => p !== "");
  const decision = esperan.length === 0 ? "Espera tu decisión: nada por ahora." : `Espera tu decisión: ${enLista(esperan)}.`;

  return [sedes, enviado, solo, atencion, decision];
}

// Lo que se le pide al modelo: redactar, no calcular. Solo recibe las cinco líneas, que son cifras agregadas.
export function peticionDeResumen(lineas: readonly string[]): { sistema: string; usuario: string } {
  return {
    sistema: [
      "Redactas el resumen semanal para la dueña de una cadena de restaurantes, que no es contadora.",
      "Recibes cinco líneas con cifras ya calculadas. Devuelve las mismas cinco líneas, en el mismo orden, en español llano y sin tecnicismos.",
      "No cambies, quites ni agregues ningún número, monto, nombre de sede ni cantidad. No saques conclusiones ni des consejos.",
    ].join(" "),
    usuario: lineas.map((l, k) => `${k + 1}. ${l}`).join("\n"),
  };
}

export const ESQUEMA_JSON_DE_RESUMEN = {
  type: "object",
  properties: { lineas: { type: "array", items: { type: "string" }, description: "Las cinco líneas redactadas, en el mismo orden" } },
  required: ["lineas"],
  additionalProperties: false,
} as const;

const EsquemaDeResumen = z.strictObject({ lineas: z.array(z.string().trim().min(1).max(600)).length(5) });

// Los números de una línea, sin separadores de miles: «$ 123.456.000» y «123456000» son el mismo.
function numerosDe(linea: string): string[] {
  return (linea.match(/\d[\d.]*/g) ?? []).map((n) => n.replace(/\./g, "")).filter((n) => n !== "").sort();
}

// La redacción del modelo se muestra solo si trae cinco líneas y cada una conserva exactamente los números de
// la suya. Si no, se descarta entera y se muestra la versión sin redactar.
export function redaccionValida(original: readonly string[], respuesta: unknown): string[] | null {
  const leida = EsquemaDeResumen.safeParse(comoJson(respuesta));
  if (!leida.success || original.length !== 5) return null;
  for (const [k, linea] of leida.data.lineas.entries()) {
    if (numerosDe(linea).join(",") !== numerosDe(original[k] ?? "").join(",")) return null;
  }
  return leida.data.lineas;
}
