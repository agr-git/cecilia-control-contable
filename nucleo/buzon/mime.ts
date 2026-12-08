// Lector MIME del buzón (R4): separa el cuerpo y los adjuntos de un correo y reconoce qué es cada adjunto (ZIP, XML,
// PDF, imagen u otro). Del ZIP saca lo que trae adentro. Usa `mailparser` (aprobado por Alejo, D27), que hace
// multipart, base64, quoted-printable y las palabras codificadas de los encabezados. Sin red, sin reloj y sin base.
import { createHash } from "node:crypto";
import { simpleParser, type AddressObject } from "mailparser";
import { textoDelHtml } from "./planilla";
import { leerZip } from "./zip";

export type ClaseDeAdjunto = "zip" | "xml" | "pdf" | "imagen" | "otro";

export interface AdjuntoLeido {
  nombre: string;
  mime: string;
  clase: ClaseDeAdjunto;
  datos: Buffer;
  huella: string; // sha256 de los bytes
  deZip?: string; // el nombre del ZIP del que salió
  motivo?: string; // por qué no se pudo abrir, si es un ZIP dañado
}

export interface MensajeLeido {
  messageId: string; // sin los signos < >; vacío si el correo no lo trae
  remitente: string;
  asunto: string;
  fecha: string | null; // instante ISO del encabezado Date
  texto: string; // el texto plano; si el correo solo trae HTML (R41.5: el del operador de PILA), el texto de su HTML
  adjuntos: AdjuntoLeido[];
}

const huellaDe = (datos: Buffer): string => createHash("sha256").update(datos).digest("hex");

// Por el contenido primero (los facturadores mandan el ZIP como application/octet-stream) y después por el nombre.
export function claseDe(nombre: string, mime: string, datos: Buffer): ClaseDeAdjunto {
  const n = nombre.toLowerCase();
  const m = mime.toLowerCase();
  if (datos.length >= 4 && datos.readUInt32LE(0) === 0x04034b50) return "zip";
  if (datos.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if ((datos[0] === 0xff && datos[1] === 0xd8) || datos.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "imagen";
  const inicio = datos.subarray(0, 200).toString("utf8").replace(/^﻿/, "").trimStart();
  if (inicio.startsWith("<?xml") || inicio.startsWith("<")) {
    if (n.endsWith(".xml") || m.includes("xml")) return "xml";
  }
  if (n.endsWith(".zip") || m.includes("zip")) return "zip";
  if (n.endsWith(".pdf") || m === "application/pdf") return "pdf";
  if (m.startsWith("image/") || /\.(jpe?g|png|heic|webp|gif)$/.test(n)) return "imagen";
  if (n.endsWith(".xml") || m.includes("xml")) return "xml";
  return "otro";
}

const mimeDe = (nombre: string): string => {
  const n = nombre.toLowerCase();
  if (n.endsWith(".xml")) return "application/xml";
  if (n.endsWith(".pdf")) return "application/pdf";
  if (/\.jpe?g$/.test(n)) return "image/jpeg";
  if (n.endsWith(".png")) return "image/png";
  return "application/octet-stream";
};

function direccion(de: AddressObject | AddressObject[] | undefined): string {
  const primera = Array.isArray(de) ? de[0] : de;
  return primera?.text ?? "";
}

export async function leerMensaje(fuente: Buffer | string): Promise<MensajeLeido> {
  const correo = await simpleParser(fuente, { skipHtmlToText: true, skipTextToHtml: true, skipImageLinks: true, keepCidLinks: true });
  const adjuntos: AdjuntoLeido[] = [];
  for (const a of correo.attachments) {
    if (a.related) continue; // imágenes incrustadas en el cuerpo (firmas, logos): no son adjuntos
    const nombre = (a.filename ?? "").trim() || "adjunto";
    const datos = Buffer.from(a.content);
    const clase = claseDe(nombre, a.contentType ?? "", datos);
    const adjunto: AdjuntoLeido = { nombre, mime: a.contentType ?? "application/octet-stream", clase, datos, huella: huellaDe(datos) };
    adjuntos.push(adjunto);
    if (clase !== "zip") continue;
    const zip = leerZip(datos);
    if (!zip.legible) {
      adjunto.motivo = zip.motivo;
      continue;
    }
    for (const interno of zip.archivos) {
      const nombreInterno = interno.nombre.split("/").pop() ?? interno.nombre;
      adjuntos.push({ nombre: nombreInterno, mime: mimeDe(nombreInterno), clase: claseDe(nombreInterno, mimeDe(nombreInterno), interno.datos), datos: interno.datos, huella: huellaDe(interno.datos), deZip: nombre });
    }
  }
  return {
    messageId: (correo.messageId ?? "").replace(/^<|>$/g, "").trim(),
    remitente: direccion(correo.from),
    asunto: correo.subject ?? "",
    fecha: correo.date && !Number.isNaN(correo.date.getTime()) ? correo.date.toISOString() : null,
    texto: correo.text?.trim() ? correo.text : typeof correo.html === "string" ? textoDelHtml(correo.html) : "",
    adjuntos,
  };
}
