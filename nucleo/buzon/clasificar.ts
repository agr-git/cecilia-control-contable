// Clasificación de un correo del buzón de recepción, por script (R4; decisión 0005, c y d). Función pura.
//   · factura electrónica: trae al menos un XML de factura o nota crédito (suelto o dentro del ZIP), que se lee con
//     motores/compras/ubl.ts. Los PDF que vienen con ella son su representación gráfica, no un soporte aparte. No se
//     causa: solo sirve para cruzarla con lo que World Office causó («No llegó a World Office»).
//   · soporte no electrónico: sin XML de factura, pero con PDF o imagen (cuenta de cobro, recibo, servicio público).
//     Cada archivo queda como fuente para R5.
//   · otro: publicidad, respuestas, lo que no trae ni lo uno ni lo otro. Queda archivado y se puede reclasificar.
//   · planilla de seguridad social (R41.5): el correo del operador de PILA, reconocido por remitente y asunto según
//     los operadores del parámetro (nucleo/buzon/planilla.ts). No es un soporte: no guarda el contenido de ningún
//     adjunto ni el cuerpo, solo si es confirmación o pago, el número de planilla y la fecha. Va antes que las demás.
import { createHash } from "node:crypto";
import { leerUbl } from "../../motores/compras/ubl";
import type { AdjuntoLeido, ClaseDeAdjunto, MensajeLeido } from "./mime";
import { reconocerPlanilla, type OperadorPila, type PlanillaDelCorreo } from "./planilla";

export type ClaseDeCorreo = "factura_electronica" | "soporte" | "otro" | "planilla_pila";

export interface FacturaDelCorreo {
  tipo: "FC" | "NCC";
  numero: string; // tal como lo trae el XML, por ejemplo «DT-1151»
  prefijo: string; // en mayúsculas, sin guiones
  consecutivo: string; // sin ceros a la izquierda
  cufe: string;
  fecha: string; // AAAA-MM-DD, la de emisión
  total_centavos: string; // lo que declara a pagar
  proveedor: { identificacion: string; nombre: string };
  archivo: string;
}

export interface SoporteDelCorreo {
  nombre: string;
  mime: string;
  clase: "pdf" | "imagen";
  base64: string;
  huella: string;
}

export interface CorreoClasificado {
  huella: string; // Message-ID más los adjuntos: lo que no deja guardar dos veces el mismo correo
  message_id: string;
  remitente: string;
  asunto: string;
  recibido_en: string | null; // instante ISO: la fecha de llegada al buzón si se conoce, si no la del encabezado
  clase: ClaseDeCorreo;
  motivo: string; // por qué quedó en esa clase, en palabras
  facturas: FacturaDelCorreo[];
  soportes: SoporteDelCorreo[];
  adjuntos: { nombre: string; mime: string; clase: ClaseDeAdjunto; bytes: number; huella: string; de_zip: string | null }[];
  texto: string; // el cuerpo, recortado: sirve para reclasificar un «otro» como soporte. Vacío en la planilla.
  planilla: PlanillaDelCorreo | null; // R41.5: solo en la clase planilla_pila
}

// «DT-1151» → DT y 1151; «SETP990000002» → SETP y 990000002. El consecutivo son los dígitos del final.
export function partirNumero(numero: string): { prefijo: string; consecutivo: string } {
  const limpio = numero.trim().toUpperCase();
  const partes = /^(.*?)(\d+)$/.exec(limpio);
  if (!partes) return { prefijo: limpio.replace(/[^A-Z0-9]/g, ""), consecutivo: "" };
  return { prefijo: (partes[1] ?? "").replace(/[^A-Z0-9]/g, ""), consecutivo: (partes[2] ?? "").replace(/^0+(?=\d)/, "") };
}

const TOPE_DE_TEXTO = 4000;

export function clasificar(m: MensajeLeido, recibidoEn: string | null = null, operadores: readonly OperadorPila[] = []): CorreoClasificado {
  const planilla = reconocerPlanilla(m, operadores);
  const facturas: FacturaDelCorreo[] = [];
  const motivosXml: string[] = [];
  for (const a of m.adjuntos.filter((x) => x.clase === "xml")) {
    const lectura = leerUbl(a.datos.toString("utf8").replace(/^﻿/, ""));
    if (!lectura.legible) {
      motivosXml.push(`${a.nombre}: ${lectura.motivo}`);
      continue;
    }
    const d = lectura.documento;
    const { prefijo, consecutivo } = partirNumero(d.numero);
    facturas.push({
      tipo: d.clase === "nota_credito" ? "NCC" : "FC", numero: d.numero, prefijo, consecutivo, cufe: d.cufe, fecha: d.fecha,
      total_centavos: d.totales.a_pagar.toString(), proveedor: { identificacion: d.proveedor.identificacion, nombre: d.proveedor.nombre }, archivo: a.nombre,
    });
  }
  // La misma factura dos veces en un correo (el XML suelto y dentro del ZIP) cuenta una vez.
  const unicas = facturas.filter((f, k) => facturas.findIndex((g) => g.cufe === f.cufe && g.numero === f.numero) === k);

  const sueltos = (clase: "pdf" | "imagen"): AdjuntoLeido[] => m.adjuntos.filter((a) => a.clase === clase);
  const archivos = [...sueltos("pdf"), ...sueltos("imagen")].filter((a, k, todos) => todos.findIndex((b) => b.huella === a.huella) === k);
  const zipsDanados = m.adjuntos.filter((a) => a.clase === "zip" && a.motivo).map((a) => `${a.nombre}: ${a.motivo ?? ""}`);

  let clase: ClaseDeCorreo;
  let motivo: string;
  if (planilla) {
    clase = "planilla_pila";
    motivo = planilla.tipo === "pago"
      ? `Del operador de seguridad social (${planilla.operador}): el pago de la planilla${planilla.numero ? ` N.º ${planilla.numero}` : ""}. No es un soporte de compra.`
      : `Del operador de seguridad social (${planilla.operador}): la confirmación de una planilla. No es un soporte de compra.`;
  } else if (unicas.length > 0) {
    clase = "factura_electronica";
    motivo = unicas.length === 1 ? `Trae el XML de ${unicas[0]?.tipo === "NCC" ? "la nota crédito" : "la factura"} ${unicas[0]?.numero ?? ""}.` : `Trae ${unicas.length} XML de factura electrónica.`;
  } else if (archivos.length > 0) {
    clase = "soporte";
    motivo = `Sin factura electrónica; trae ${archivos.length === 1 ? "un archivo" : `${archivos.length} archivos`} (PDF o imagen) para revisar como soporte.`;
  } else {
    clase = "otro";
    const porQue = [...motivosXml.map((x) => `XML que no es factura electrónica (${x})`), ...zipsDanados.map((x) => `ZIP que no se pudo abrir (${x})`)];
    motivo = porQue.length > 0 ? `Sin factura ni soporte: ${porQue.join("; ")}.` : m.adjuntos.length === 0 ? "Sin adjuntos: queda archivado." : "Sus adjuntos no son factura, PDF ni imagen: queda archivado.";
  }

  const huellas = m.adjuntos.filter((a) => !a.deZip).map((a) => a.huella).sort();
  // Sin Message-ID, la huella sale del remitente, el asunto, la fecha y el texto: el mismo correo da la misma.
  const identidad = m.messageId !== "" ? m.messageId : `${m.remitente}|${m.asunto}|${m.fecha ?? ""}|${m.texto}`;
  const huella = createHash("sha256").update(`${identidad}|${huellas.join(",")}`, "utf8").digest("hex");

  return {
    huella, message_id: m.messageId, remitente: m.remitente.slice(0, 200), asunto: m.asunto.slice(0, 300), recibido_en: recibidoEn ?? m.fecha,
    clase, motivo,
    facturas: planilla ? [] : unicas,
    soportes: clase === "soporte" ? archivos.map((a) => ({ nombre: a.nombre.slice(0, 120), mime: a.mime, clase: a.clase === "imagen" ? "imagen" : "pdf", base64: a.datos.toString("base64"), huella: a.huella })) : [],
    adjuntos: m.adjuntos.map((a) => ({ nombre: a.nombre.slice(0, 120), mime: a.mime, clase: a.clase, bytes: a.datos.length, huella: a.huella, de_zip: a.deZip ?? null })),
    texto: planilla ? "" : m.texto.slice(0, TOPE_DE_TEXTO),
    planilla,
  };
}
