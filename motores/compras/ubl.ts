// Lector de factura de compra y nota crédito en UBL 2.1 (el formato de la factura electrónica).
// Lee el documento suelto (`Invoice`, `CreditNote`) o dentro del sobre `AttachedDocument`, que lo trae como texto.
// Nunca lanza: lo que no es una factura sale como «ilegible» con su motivo.
// Los montos se leen como texto y se pasan a centavos partiendo el texto: nunca pasan por punto flotante.
import { XMLParser } from "fast-xml-parser";
import { centavos, sumar, type Centavos } from "../../nucleo/dinero";

export interface RenglonUbl {
  descripcion: string;
  cantidad: string; // tal como viene escrita
  valor: Centavos; // LineExtensionAmount: sin IVA
  iva: Centavos; // suma de TaxTotal/TaxAmount del renglón
  porcentaje: string | null; // tal como viene escrito, por ejemplo «19.00»
}

export interface DocumentoUbl {
  clase: "factura" | "nota_credito";
  numero: string;
  cufe: string; // CUFE de la factura o CUDE de la nota
  fecha: string; // AAAA-MM-DD
  proveedor: { nombre: string; identificacion: string; digito_verificacion: string | null };
  renglones: RenglonUbl[];
  // Lo que el documento declara en su encabezado, para compararlo con la suma de los renglones.
  totales: { renglones: Centavos; impuestos: Centavos; a_pagar: Centavos };
  referencia: { numero: string; cufe: string } | null; // la factura que corrige una nota crédito
}

export type LecturaUbl = { legible: true; documento: DocumentoUbl } | { legible: false; motivo: string };

const lector = new XMLParser({
  removeNSPrefix: true,
  parseTagValue: false,
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
});

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

// Lo que puede venir una o varias veces se trata siempre como arreglo.
function lista(valor: unknown): unknown[] {
  if (valor === undefined || valor === null) return [];
  return Array.isArray(valor) ? (valor as unknown[]) : [valor];
}

// Baja por la ruta de etiquetas; si una etiqueta se repite, sigue por la primera.
function ruta(nodo: unknown, ...etiquetas: string[]): unknown {
  let actual: unknown = nodo;
  for (const etiqueta of etiquetas) {
    const primero = lista(actual)[0];
    if (!esObjeto(primero)) return undefined;
    actual = primero[etiqueta];
  }
  return actual;
}

// El texto de una etiqueta: con atributos llega como objeto con «#text»; sin atributos, como texto.
function texto(nodo: unknown): string | null {
  const primero = lista(nodo)[0];
  if (typeof primero === "string") return primero.trim() === "" ? null : primero.trim();
  if (esObjeto(primero)) {
    const interno = primero["#text"];
    if (typeof interno === "string" && interno.trim() !== "") return interno.trim();
  }
  return null;
}

function atributo(nodo: unknown, nombre: string): string | null {
  const primero = lista(nodo)[0];
  if (!esObjeto(primero)) return null;
  const valor = primero[`@_${nombre}`];
  return typeof valor === "string" && valor.trim() !== "" ? valor.trim() : null;
}

// «280000.00» → 28.000.000 centavos. Admite más decimales solo si son ceros; si no, el monto no es legible.
export function montoACentavos(escrito: string): Centavos | null {
  const partes = /^(-?)(\d+)(?:\.(\d+))?$/.exec(escrito.trim());
  if (!partes) return null;
  const [, signo, entero = "0", fraccion = ""] = partes;
  if (!/^0*$/.test(fraccion.slice(2))) return null;
  const magnitud = BigInt(entero) * 100n + BigInt(fraccion.slice(0, 2).padEnd(2, "0"));
  return centavos(signo === "-" ? -magnitud : magnitud);
}

function monto(nodo: unknown): Centavos | null {
  const escrito = texto(nodo);
  return escrito === null ? null : montoACentavos(escrito);
}

function analizar(xml: string): Record<string, unknown> | null {
  try {
    const arbol: unknown = lector.parse(xml);
    return esObjeto(arbol) ? arbol : null;
  } catch {
    return null;
  }
}

const ilegible = (motivo: string): LecturaUbl => ({ legible: false, motivo });

export function leerUbl(contenido: string): LecturaUbl {
  let arbol = analizar(contenido);
  if (!arbol) return ilegible("El archivo no es un XML que se pueda leer");

  // El sobre trae la factura completa como texto en la descripción del adjunto.
  if (arbol["AttachedDocument"] !== undefined) {
    let embebido: Record<string, unknown> | null = null;
    for (const adjunto of lista(ruta(arbol, "AttachedDocument", "Attachment"))) {
      for (const descripcion of lista(ruta(adjunto, "ExternalReference", "Description"))) {
        const interno = texto(descripcion);
        const leido = interno === null ? null : analizar(interno);
        if (leido && (leido["Invoice"] !== undefined || leido["CreditNote"] !== undefined)) embebido ??= leido;
      }
    }
    if (!embebido) return ilegible("El sobre AttachedDocument no trae una factura ni una nota crédito adentro");
    arbol = embebido;
  }

  const esNota = arbol["Invoice"] === undefined && arbol["CreditNote"] !== undefined;
  const raiz = lista(esNota ? arbol["CreditNote"] : arbol["Invoice"])[0];
  if (!esObjeto(raiz)) return ilegible("El archivo no es una factura ni una nota crédito (no tiene raíz Invoice ni CreditNote)");

  const numero = texto(raiz["ID"]);
  if (numero === null) return ilegible("El documento no trae número (cbc:ID)");
  const cufe = texto(raiz["UUID"]);
  if (cufe === null) return ilegible("El documento no trae CUFE o CUDE (cbc:UUID)");
  const fecha = texto(raiz["IssueDate"]);
  if (fecha === null || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return ilegible("El documento no trae una fecha de emisión válida (cbc:IssueDate)");

  const parte = ruta(raiz, "AccountingSupplierParty", "Party");
  const identificacionNodo = ruta(parte, "PartyTaxScheme", "CompanyID");
  const identificacion = texto(identificacionNodo);
  if (identificacion === null) return ilegible("El documento no trae la identificación del proveedor");
  const nombre = texto(ruta(parte, "PartyTaxScheme", "RegistrationName")) ?? texto(ruta(parte, "PartyName", "Name"));
  if (nombre === null) return ilegible("El documento no trae el nombre del proveedor");

  const renglones: RenglonUbl[] = [];
  for (const linea of lista(raiz[esNota ? "CreditNoteLine" : "InvoiceLine"])) {
    const valor = monto(ruta(linea, "LineExtensionAmount"));
    if (valor === null) return ilegible(`El renglón ${renglones.length + 1} no trae un valor que se pueda leer`);
    const impuestos: Centavos[] = [];
    let porcentaje: string | null = null;
    for (const impuesto of lista(ruta(linea, "TaxTotal"))) {
      const valorImpuesto = monto(ruta(impuesto, "TaxAmount"));
      if (valorImpuesto === null) return ilegible(`El renglón ${renglones.length + 1} trae un impuesto que no se puede leer`);
      impuestos.push(valorImpuesto);
      porcentaje ??= texto(ruta(impuesto, "TaxSubtotal", "TaxCategory", "Percent"));
    }
    renglones.push({
      descripcion: texto(ruta(linea, "Item", "Description")) ?? texto(ruta(linea, "Item", "Name")) ?? `Renglón ${renglones.length + 1}`,
      cantidad: texto(ruta(linea, esNota ? "CreditedQuantity" : "InvoicedQuantity")) ?? "",
      valor,
      iva: sumar(...impuestos),
      porcentaje,
    });
  }
  if (renglones.length === 0) return ilegible("El documento no trae renglones");

  const totalRenglones = monto(ruta(raiz, "LegalMonetaryTotal", "LineExtensionAmount"));
  const aPagar = monto(ruta(raiz, "LegalMonetaryTotal", "PayableAmount"));
  if (totalRenglones === null || aPagar === null) return ilegible("El documento no trae sus totales (cac:LegalMonetaryTotal)");
  const impuestosDeclarados: Centavos[] = [];
  for (const impuesto of lista(raiz["TaxTotal"])) {
    const valorImpuesto = monto(ruta(impuesto, "TaxAmount"));
    if (valorImpuesto === null) return ilegible("El documento trae un total de impuestos que no se puede leer");
    impuestosDeclarados.push(valorImpuesto);
  }

  const referida = ruta(raiz, "BillingReference", "InvoiceDocumentReference");
  const referencia = esNota && referida !== undefined
    ? { numero: texto(ruta(referida, "ID")) ?? "", cufe: texto(ruta(referida, "UUID")) ?? "" }
    : null;

  return {
    legible: true,
    documento: {
      clase: esNota ? "nota_credito" : "factura",
      numero,
      cufe,
      fecha,
      proveedor: { nombre, identificacion, digito_verificacion: atributo(identificacionNodo, "schemeID") },
      renglones,
      totales: { renglones: totalRenglones, impuestos: sumar(...impuestosDeclarados), a_pagar: aPagar },
      referencia,
    },
  };
}
