// El buzón de recepción de octubre (R4), ficticio: la factura electrónica llega al correo de recepción que la empresa
// registró ante la DIAN, en un ZIP con el XML y su representación gráfica en PDF (docs/investigacion-world-office-
// y-contador.md, §2). Cada factura y nota crédito del mes llega así, también las dos que World Office dejó en «Error
// al crear» (R1). Además llegan dos soportes que no son factura electrónica (una cuenta de cobro en PDF y la foto de
// un recibo de caja menor) y una publicidad sin adjuntos. Todo con dominio .test.
// El servidor IMAP simulado (simulador/buzon-imap.ts) sirve estos correos en las pruebas, en el demo y en
// `pnpm dev:doble`.
import { armarZip } from "../nucleo/buzon/zip";
import type { DocumentoCompra } from "./compras";

export const BUZON_DE_RECEPCION = "recepcion@cecilia.test";
// El UIDVALIDITY fijo del buzón simulado: el mismo en cada arranque, para que el último UID guardado siga valiendo.
export const UIDVALIDITY_DEL_BUZON = 20261001;

export interface AdjuntoDeCorreo {
  nombre: string;
  mime: string;
  datos: Buffer;
}

export interface Correo {
  messageId: string;
  de: string;
  para: string;
  asunto: string;
  fecha: string; // instante ISO en UTC
  texto: string;
  quotedPrintable?: boolean;
  html?: Buffer; // R41.5: el cuerpo solo en HTML, con sus bytes tal cual (el del operador de PILA trae uno mal codificado)
  adjuntos: AdjuntoDeCorreo[];
}

export interface CorreoSembrado {
  uid: number;
  eml: string;
  clase: "factura_electronica" | "soporte" | "otro" | "planilla_pila"; // lo que la clasificación debe decir
  factura?: { numero: string; nit: string }; // la que trae, si es factura electrónica
  planilla?: "confirmacion" | "pago"; // R41.5: si es del operador de PILA
}

// R41.5: el operador de PILA ficticio del demo, como lo siembra el parámetro «buzon.operador_pila.aportes»
// (simulador/parametros.ts). El remitente real de la muestra no entra al repositorio: lo pone Alejo (D158).
export const OPERADOR_PILA_FICTICIO = JSON.stringify({
  nombre: "Operador de Aportes",
  remitente: "aportes@operador-pila.test",
  asunto_confirmacion: "Confirmación de pago de planilla",
  asunto_pago: "Pago Seguridad Social",
  numero: "planilla\\D{0,20}?(\\d{6,})",
});

const CRLF = "\r\n";

// Fecha del encabezado Date en hora de Bogotá (RFC 5322).
function fechaDeCorreo(iso: string): string {
  const d = new Date(new Date(iso).getTime() - 5 * 3600_000);
  const dias = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const meses = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${dias[d.getUTCDay()]}, ${d.getUTCDate()} ${meses[d.getUTCMonth()]} ${d.getUTCFullYear()} ${dos(d.getUTCHours())}:${dos(d.getUTCMinutes())}:${dos(d.getUTCSeconds())} -0500`;
}

// Un encabezado con tildes va en palabra codificada (RFC 2047), en base64 y UTF-8.
function encabezado(valor: string): string {
  return /^[\x20-\x7e]*$/.test(valor) ? valor : `=?UTF-8?B?${Buffer.from(valor, "utf8").toString("base64")}?=`;
}

function base64EnLineas(datos: Buffer): string {
  return (datos.toString("base64").match(/.{1,76}/g) ?? []).join(CRLF);
}

// Quoted-printable (RFC 2045) de un texto en UTF-8, con líneas de hasta 76 caracteres.
export function quotedPrintable(texto: string): string {
  const lineas: string[] = [];
  for (const linea of texto.replace(/\r\n/g, "\n").split("\n")) {
    let codificada = "";
    for (const byte of Buffer.from(linea, "utf8")) {
      codificada += (byte >= 33 && byte <= 126 && byte !== 61) || byte === 32 ? String.fromCharCode(byte) : `=${byte.toString(16).toUpperCase().padStart(2, "0")}`;
    }
    codificada = codificada.replace(/ $/, "=20");
    while (codificada.length > 75) {
      let corte = 75;
      // No partir una secuencia =XX.
      if (codificada[corte - 1] === "=") corte -= 1;
      else if (codificada[corte - 2] === "=") corte -= 2;
      lineas.push(`${codificada.slice(0, corte)}=`);
      codificada = codificada.slice(corte);
    }
    lineas.push(codificada);
  }
  return lineas.join(CRLF);
}

// Arma el correo completo (RFC 5322 con MIME): multipart/mixed si lleva adjuntos.
export function armarCorreo(c: Correo): string {
  const cabeza = [
    `Message-ID: <${c.messageId}>`,
    `Date: ${fechaDeCorreo(c.fecha)}`,
    `From: ${encabezado(c.de)}`,
    `To: ${c.para}`,
    `Subject: ${encabezado(c.asunto)}`,
    "MIME-Version: 1.0",
  ];
  const cuerpoDeTexto = c.html
    ? ["Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", base64EnLineas(c.html)]
    : c.quotedPrintable
    ? ["Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: quoted-printable", "", quotedPrintable(c.texto)]
    : ["Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", base64EnLineas(Buffer.from(c.texto, "utf8"))];
  if (c.adjuntos.length === 0) return [...cabeza, ...cuerpoDeTexto, ""].join(CRLF);
  const frontera = `----=_frontera_${c.messageId.replace(/[^A-Za-z0-9]/g, "").slice(0, 24)}`;
  const partes = [
    [`--${frontera}`, ...cuerpoDeTexto].join(CRLF),
    ...c.adjuntos.map((a) =>
      [
        `--${frontera}`,
        `Content-Type: ${a.mime}; name="${a.nombre}"`,
        "Content-Transfer-Encoding: base64",
        `Content-Disposition: attachment; filename="${a.nombre}"`,
        "",
        base64EnLineas(a.datos),
      ].join(CRLF),
    ),
  ];
  return [...cabeza, `Content-Type: multipart/mixed; boundary="${frontera}"`, "", "Este es un mensaje MIME.", ...partes, `--${frontera}--`, ""].join(CRLF);
}

// Un PDF ficticio y mínimo: lo suficiente para que se reconozca como PDF.
export function pdfFicticio(titulo: string): Buffer {
  return Buffer.from(`%PDF-1.4\n% ${titulo} (documento ficticio)\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n`, "latin1");
}

// Una foto ficticia: la cabecera de un JPEG y un texto.
export function jpegFicticio(titulo: string): Buffer {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]), Buffer.from(` ${titulo} (foto ficticia) `, "utf8"), Buffer.from([0xff, 0xd9])]);
}

// El cuerpo HTML del operador ficticio: la «ú» de «número» en latin1, aunque el correo dice UTF-8, como la muestra.
function cuerpoDelOperador(mensaje: string, numero?: string): Buffer {
  const antes = `<html><head><style>p{font-family:Arial}</style></head><body><p>Se&ntilde;or aportante: Restaurantes Cecilia</p><p>${mensaje}</p>`;
  if (!numero) return Buffer.from(`${antes}<p>Correo ficticio del demo.</p></body></html>`, "utf8");
  return Buffer.concat([Buffer.from(`${antes}<p>Planilla n`, "utf8"), Buffer.from([0xfa]), Buffer.from(`mero <b>${numero}</b></p><p>Correo ficticio del demo.</p></body></html>`, "utf8")]);
}

const dominioDe = (clave: string): string => `${clave.replace(/[^a-z0-9]/g, "")}.test`;

// El correo de una factura o nota crédito: ZIP con el XML y el PDF, como lo manda el facturador del proveedor.
export function correoDeFactura(doc: DocumentoCompra, recibidoEn: string): Correo {
  const nombreZip = `ad${doc.proveedor.nit}${doc.numero.replace(/[^A-Za-z0-9]/g, "")}.zip`;
  const zip = armarZip([
    { nombre: `${doc.numero}.xml`, datos: Buffer.from(doc.xml, "utf8") },
    { nombre: `${doc.numero}.pdf`, datos: pdfFicticio(`${doc.clase === "nota_credito" ? "Nota crédito" : "Factura electrónica"} ${doc.numero}`) },
  ], true);
  const nit = doc.proveedor.nit;
  const clase = doc.clase === "nota_credito" ? "Nota Crédito" : "Factura Electrónica";
  return {
    messageId: `${doc.cufe.slice(0, 24)}@${dominioDe(doc.proveedor.clave)}`,
    de: `${doc.proveedor.nombre} <facturacion@${dominioDe(doc.proveedor.clave)}>`,
    para: BUZON_DE_RECEPCION,
    // El asunto que pide el anexo técnico de la DIAN: NIT;nombre;número;código;nombre del emisor.
    asunto: `${nit};${doc.proveedor.nombre};${doc.numero};${doc.clase === "nota_credito" ? "91" : "01"};${doc.proveedor.nombre}`,
    fecha: recibidoEn,
    texto: `Señores Restaurantes Cecilia:\n\nAdjuntamos la ${clase} ${doc.numero}.\n\nEste correo es ficticio, del demo.`,
    adjuntos: [{ nombre: nombreZip, mime: "application/zip", datos: zip }],
  };
}

// Los correos de octubre, en el orden en que llegaron: cada factura y nota crédito el mismo día de su fecha, a las
// 9 de la mañana en Bogotá, y al final los dos soportes y la publicidad.
export function correosDelBuzon(compras: readonly DocumentoCompra[]): CorreoSembrado[] {
  const ordenadas = compras.slice().sort((a, b) => a.fecha.localeCompare(b.fecha) || a.numero.localeCompare(b.numero));
  const correos: Omit<CorreoSembrado, "uid">[] = ordenadas.map((doc) => ({
    eml: armarCorreo(correoDeFactura(doc, `${doc.fecha}T14:00:00Z`)),
    clase: "factura_electronica",
    factura: { numero: doc.numero, nit: doc.proveedor.nit },
  }));
  correos.push(
    {
      eml: armarCorreo({
        messageId: "cuenta-cobro-octubre-0001@fumigaciones-arango.test",
        de: "Jairo Arango <jairo.arango@fumigaciones-arango.test>",
        para: BUZON_DE_RECEPCION,
        asunto: "Cuenta de cobro fumigación sede Cable octubre",
        fecha: "2026-10-28T16:20:00Z",
        texto: "Buenas tardes. Adjunto la cuenta de cobro por la fumigación de la sede Cable del 27 de octubre. No soy responsable de facturar.\n\nJairo Arango",
        adjuntos: [{ nombre: "cuenta-de-cobro-fumigacion.pdf", mime: "application/pdf", datos: pdfFicticio("Cuenta de cobro: fumigación sede Cable, 180.000 pesos") }],
      }),
      clase: "soporte",
    },
    {
      eml: armarCorreo({
        messageId: "caja-menor-cable-1029@cecilia.test",
        de: "Brayan Giraldo <cable@cecilia.test>",
        para: BUZON_DE_RECEPCION,
        asunto: "Recibo de caja menor: hielo de emergencia",
        fecha: "2026-10-29T22:05:00Z",
        texto: "Va la foto del recibo del hielo que compramos en la tienda de la esquina. Se pagó de la caja menor.",
        adjuntos: [{ nombre: "recibo-hielo.jpg", mime: "image/jpeg", datos: jpegFicticio("Recibo de caja menor: hielo, 24.000 pesos") }],
      }),
      clase: "soporte",
    },
    {
      eml: armarCorreo({
        messageId: "boletin-noviembre@ofertas-gastro.test",
        de: "Ofertas Gastro <boletin@ofertas-gastro.test>",
        para: BUZON_DE_RECEPCION,
        asunto: "¡Promoción de noviembre en menaje!",
        fecha: "2026-10-30T13:00:00Z",
        texto: "Aproveche la promoción de noviembre: platos, vasos y cubiertos con 20 % de descuento. Escríbanos para más información. Correo ficticio del demo.",
        quotedPrintable: true,
        adjuntos: [],
      }),
      clase: "otro",
    },
    // R41.5: el operador de PILA, con la forma de la muestra (solo HTML, adjuntos como application/octet-stream y la
    // tilde de «número» en latin1 aunque el correo dice UTF-8). La confirmación trae un PDF y el pago un ZIP con un
    // PDF; el número de la planilla solo viene en el cuerpo del pago. Los PDF son relleno: no se leen.
    {
      eml: armarCorreo({
        messageId: "confirmacion-planilla-20261007@operador-pila.test",
        de: "Operador de Aportes <aportes@operador-pila.test>",
        para: BUZON_DE_RECEPCION,
        asunto: "Confirmación de pago de planilla",
        fecha: "2026-10-07T14:10:00Z",
        texto: "",
        html: cuerpoDelOperador("Le confirmamos que recibimos el pago de su planilla. Adjuntamos el comprobante en PDF, protegido con el NIT del aportante."),
        adjuntos: [{ nombre: "Comprobante.pdf", mime: "application/octet-stream", datos: pdfFicticio("Comprobante de la planilla (relleno, no se lee)") }],
      }),
      clase: "planilla_pila",
      planilla: "confirmacion",
    },
    {
      eml: armarCorreo({
        messageId: "pago-planilla-00000002@operador-pila.test",
        de: "Operador de Aportes <aportes@operador-pila.test>",
        para: BUZON_DE_RECEPCION,
        asunto: "Pago Seguridad Social",
        fecha: "2026-10-07T14:12:00Z",
        texto: "",
        html: cuerpoDelOperador("Su pago fue exitoso.", "00000002"),
        adjuntos: [{ nombre: "Planilla00000002.zip", mime: "application/octet-stream", datos: armarZip([{ nombre: "Planilla00000002.pdf", datos: pdfFicticio("Planilla 00000002 (relleno, no se lee)") }], true) }],
      }),
      clase: "planilla_pila",
      planilla: "pago",
    },
  );
  return correos.map((c, k) => ({ ...c, uid: k + 1 }));
}
