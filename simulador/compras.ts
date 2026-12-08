// Facturas de compra y notas crédito en UBL 2.1 simplificado y sin firma. Todo es ficticio.
import { cufeDe, type Azar } from "./azar";
import {
  EMPRESA, ITEM_SIN_REGLA, PERIODO, PLAN_DE_COMPRAS, PRODUCTOS, PROVEEDOR_NUEVO, PROVEEDORES,
  type Producto, type Proveedor, type Sede, type Servicio,
} from "./catalogo";

export interface Renglon {
  descripcion: string;
  codigo: string | null; // código de producto, si es de inventario
  cantidad: number;
  unidad: "kg" | "l" | "und";
  precio: bigint; // pesos por unidad
  iva: number; // por ciento
}

export interface DocumentoCompra {
  clase: "factura" | "nota_credito";
  numero: string;
  cufe: string;
  dia: number;
  fecha: string;
  proveedor: Proveedor;
  sede: Sede;
  renglones: Renglon[];
  base: bigint; // pesos: suma de renglones
  iva: bigint; // pesos
  total: bigint; // pesos: base más IVA
  enSobre: boolean;
  nombre: string; // nombre del archivo
  xml: string;
  referencia?: DocumentoCompra; // la factura que corrige una nota crédito
  marca?: "proveedor_nuevo" | "tercero_falta_en_doble" | "item_sin_regla" | "factura_total_distinto" | "factura_duplicada";
}

export const fechaDe = (dia: number): string => `${PERIODO}-${String(dia).padStart(2, "0")}`;
export const pesos = (valor: bigint): string => `${valor.toString()}.00`;

const UNIDAD_UBL = { kg: "KGM", l: "LTR", und: "NIU" } as const;
const NS = "urn:oasis:names:specification:ubl:schema:xsd";
const DESCUADRE = 10_000n; // pesos que le sobran al total de la factura descuadrada

function escapar(texto: string): string {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function parte(etiqueta: string, nombre: string, nit: string, dv: string): string {
  return `  <cac:${etiqueta}>
    <cac:Party>
      <cac:PartyName><cbc:Name>${escapar(nombre)}</cbc:Name></cac:PartyName>
      <cac:PartyTaxScheme>
        <cbc:RegistrationName>${escapar(nombre)}</cbc:RegistrationName>
        <cbc:CompanyID schemeID="${dv}" schemeName="31">${nit}</cbc:CompanyID>
        <cac:TaxScheme><cbc:ID>01</cbc:ID><cbc:Name>IVA</cbc:Name></cac:TaxScheme>
      </cac:PartyTaxScheme>
    </cac:Party>
  </cac:${etiqueta}>`;
}

function impuesto(base: bigint, valor: bigint, tarifa: number, sangria: string): string {
  return `${sangria}<cac:TaxTotal>
${sangria}  <cbc:TaxAmount currencyID="COP">${pesos(valor)}</cbc:TaxAmount>
${sangria}  <cac:TaxSubtotal>
${sangria}    <cbc:TaxableAmount currencyID="COP">${pesos(base)}</cbc:TaxableAmount>
${sangria}    <cbc:TaxAmount currencyID="COP">${pesos(valor)}</cbc:TaxAmount>
${sangria}    <cac:TaxCategory><cbc:Percent>${tarifa}.00</cbc:Percent><cac:TaxScheme><cbc:ID>01</cbc:ID><cbc:Name>IVA</cbc:Name></cac:TaxScheme></cac:TaxCategory>
${sangria}  </cac:TaxSubtotal>
${sangria}</cac:TaxTotal>`;
}

const valorDe = (r: Renglon): bigint => BigInt(r.cantidad) * r.precio;
const ivaDe = (r: Renglon): bigint => (valorDe(r) * BigInt(r.iva)) / 100n; // exacto: los precios son múltiplos de 100

function armarXml(doc: Omit<DocumentoCompra, "xml">, sobra: bigint): string {
  const esNota = doc.clase === "nota_credito";
  const raiz = esNota ? "CreditNote" : "Invoice";
  const linea = esNota ? "CreditNoteLine" : "InvoiceLine";
  const cantidad = esNota ? "CreditedQuantity" : "InvoicedQuantity";

  const tarifas = [...new Set(doc.renglones.map((r) => r.iva))].filter((t) => t > 0).sort((a, b) => a - b);
  const impuestos = tarifas.map((tarifa) => {
    const deLaTarifa = doc.renglones.filter((r) => r.iva === tarifa);
    return impuesto(deLaTarifa.reduce((s, r) => s + valorDe(r), 0n), deLaTarifa.reduce((s, r) => s + ivaDe(r), 0n), tarifa, "  ");
  });

  // En la factura descuadrada el total declarado no coincide con la suma de los renglones.
  const base = doc.base + sobra;
  const total = doc.total + sobra;

  const renglones = doc.renglones.map((r, k) => `  <cac:${linea}>
    <cbc:ID>${k + 1}</cbc:ID>
    <cbc:${cantidad} unitCode="${UNIDAD_UBL[r.unidad]}">${r.cantidad}</cbc:${cantidad}>
    <cbc:LineExtensionAmount currencyID="COP">${pesos(valorDe(r))}</cbc:LineExtensionAmount>
${r.iva > 0 ? `${impuesto(valorDe(r), ivaDe(r), r.iva, "    ")}\n` : ""}    <cac:Item>
      <cbc:Description>${escapar(r.descripcion)}</cbc:Description>${r.codigo ? `
      <cac:SellersItemIdentification><cbc:ID>${r.codigo}</cbc:ID></cac:SellersItemIdentification>` : ""}
    </cac:Item>
    <cac:Price>
      <cbc:PriceAmount currencyID="COP">${pesos(r.precio)}</cbc:PriceAmount>
      <cbc:BaseQuantity unitCode="${UNIDAD_UBL[r.unidad]}">1</cbc:BaseQuantity>
    </cac:Price>
  </cac:${linea}>`);

  const referencia = doc.referencia
    ? `  <cac:DiscrepancyResponse>
    <cbc:ReferenceID>${doc.referencia.numero}</cbc:ReferenceID>
    <cbc:ResponseCode>1</cbc:ResponseCode>
    <cbc:Description>Devolución parcial de mercancía</cbc:Description>
  </cac:DiscrepancyResponse>
  <cac:BillingReference>
    <cac:InvoiceDocumentReference>
      <cbc:ID>${doc.referencia.numero}</cbc:ID>
      <cbc:UUID schemeName="CUFE-SHA384">${doc.referencia.cufe}</cbc:UUID>
      <cbc:IssueDate>${doc.referencia.fecha}</cbc:IssueDate>
    </cac:InvoiceDocumentReference>
  </cac:BillingReference>
`
    : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<${raiz} xmlns="${NS}:${raiz}-2" xmlns:cac="${NS}:CommonAggregateComponents-2" xmlns:cbc="${NS}:CommonBasicComponents-2">
  <cbc:UBLVersionID>UBL 2.1</cbc:UBLVersionID>
  <cbc:ProfileID>DIAN 2.1: ${esNota ? "Nota Crédito de Factura Electrónica de Venta" : "Factura Electrónica de Venta"}</cbc:ProfileID>
  <cbc:ID>${doc.numero}</cbc:ID>
  <cbc:UUID schemeName="${esNota ? "CUDE-SHA384" : "CUFE-SHA384"}">${doc.cufe}</cbc:UUID>
  <cbc:IssueDate>${doc.fecha}</cbc:IssueDate>
  <cbc:IssueTime>10:00:00-05:00</cbc:IssueTime>
  <cbc:${esNota ? "CreditNoteTypeCode>91</cbc:CreditNoteTypeCode" : "InvoiceTypeCode>01</cbc:InvoiceTypeCode"}>
  <cbc:Note>Documento ficticio para pruebas, sin firma ni validez fiscal.</cbc:Note>
  <cbc:DocumentCurrencyCode>COP</cbc:DocumentCurrencyCode>
  <cbc:LineCountNumeric>${doc.renglones.length}</cbc:LineCountNumeric>
${referencia}${parte("AccountingSupplierParty", doc.proveedor.nombre, doc.proveedor.nit, doc.proveedor.dv)}
${parte("AccountingCustomerParty", EMPRESA.nombre, EMPRESA.nit, EMPRESA.dv)}
${impuestos.length > 0 ? `${impuestos.join("\n")}\n` : ""}  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="COP">${pesos(base)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="COP">${pesos(base)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="COP">${pesos(total)}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="COP">${pesos(total)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
${renglones.join("\n")}
</${raiz}>
`;
}

// La factura real llega dentro de un sobre AttachedDocument, como texto.
function enSobre(doc: Omit<DocumentoCompra, "xml">, factura: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<AttachedDocument xmlns="${NS}:AttachedDocument-2" xmlns:cac="${NS}:CommonAggregateComponents-2" xmlns:cbc="${NS}:CommonBasicComponents-2">
  <cbc:UBLVersionID>UBL 2.1</cbc:UBLVersionID>
  <cbc:ProfileID>Factura Electrónica de Venta</cbc:ProfileID>
  <cbc:ID>${doc.numero}</cbc:ID>
  <cbc:IssueDate>${doc.fecha}</cbc:IssueDate>
  <cbc:DocumentType>Contenedor de Factura Electrónica</cbc:DocumentType>
  <cbc:ParentDocumentID>${doc.numero}</cbc:ParentDocumentID>
  <cac:Attachment>
    <cac:ExternalReference>
      <cbc:MimeCode>text/xml</cbc:MimeCode>
      <cbc:EncodingCode>UTF-8</cbc:EncodingCode>
      <cbc:Description><![CDATA[${factura}]]></cbc:Description>
    </cac:ExternalReference>
  </cac:Attachment>
</AttachedDocument>
`;
}

function renglonDeProducto(producto: Producto, azar: Azar, escala: number): Renglon {
  const cantidad = Math.round((azar.entero(producto.pedido[0], producto.pedido[1]) * escala) / 100);
  // El precio se mueve hasta un 5 % alrededor del costo, en cientos de pesos.
  const cientos = producto.costo / 100;
  const precio = BigInt(Math.max(1, cientos + azar.entero(-Math.floor(cientos / 20), Math.floor(cientos / 20))) * 100);
  return { descripcion: producto.nombre, codigo: producto.codigo, cantidad, unidad: producto.unidadCompra, precio, iva: producto.iva };
}

function renglonDeServicio(servicio: Servicio, azar: Azar): Renglon {
  return {
    descripcion: servicio.descripcion,
    codigo: null,
    cantidad: azar.entero(servicio.cantidad[0], servicio.cantidad[1]),
    unidad: "und",
    precio: BigInt(azar.entero(servicio.precio[0], servicio.precio[1]) * 100),
    iva: servicio.iva,
  };
}

export function generarCompras(azar: Azar, sedes: readonly Sede[]): DocumentoCompra[] {
  const consecutivos = new Map<string, number>();
  const documentos: DocumentoCompra[] = [];

  const cerrar = (
    clase: DocumentoCompra["clase"], proveedor: Proveedor, sede: Sede, dia: number, renglones: Renglon[],
    extra: { marca?: DocumentoCompra["marca"]; referencia?: DocumentoCompra } = {},
  ): DocumentoCompra => {
    const consecutivo = (consecutivos.get(proveedor.clave) ?? 1000 + Number(proveedor.nit.slice(-2)) * 37) + 1;
    consecutivos.set(proveedor.clave, consecutivo);
    const numero = `${clase === "nota_credito" ? "NC" : ""}${proveedor.prefijo}-${consecutivo}`;
    const base = renglones.reduce((s, r) => s + valorDe(r), 0n);
    const iva = renglones.reduce((s, r) => s + ivaDe(r), 0n);
    const sinXml: Omit<DocumentoCompra, "xml"> = {
      clase, numero, dia, fecha: fechaDe(dia), proveedor, sede, renglones, base, iva, total: base + iva,
      cufe: cufeDe(proveedor.nit, numero, fechaDe(dia)),
      enSobre: clase === "factura" && documentos.length % 4 === 1,
      nombre: `${numero}.xml`,
      ...extra,
    };
    const xml = armarXml(sinXml, extra.marca === "factura_total_distinto" ? DESCUADRE : 0n);
    const doc: DocumentoCompra = { ...sinXml, xml: sinXml.enSobre ? enSobre(sinXml, xml) : xml };
    documentos.push(doc);
    return doc;
  };

  const proveedorDe = (clave: string): Proveedor => {
    const proveedor = PROVEEDORES.find((x) => x.clave === clave);
    if (!proveedor) throw new Error(`Proveedor desconocido: ${clave}`);
    return proveedor;
  };
  const productoDe = (codigo: string): Producto => {
    const producto = PRODUCTOS.find((x) => x.codigo === codigo);
    if (!producto) throw new Error(`Producto desconocido: ${codigo}`);
    return producto;
  };

  for (const sede of sedes) {
    const plan = PLAN_DE_COMPRAS[sede.clave];
    plan.forEach((clave, k) => {
      const proveedor = proveedorDe(clave);
      const dia = 2 + Math.floor((k * 27) / plan.length) + azar.entero(0, 1);
      const renglones = [
        ...proveedor.productos.map((codigo) => renglonDeProducto(productoDe(codigo), azar, sede.afluencia)),
        ...proveedor.servicios.map((servicio) => renglonDeServicio(servicio, azar)),
      ];
      // Anomalías que viven en una factura corriente.
      const marca =
        sede.clave === "circunvalar" && clave === "graneros" ? "factura_total_distinto"
        : sede.clave === "cable" && clave === "bebidas" ? "factura_duplicada"
        : undefined;
      cerrar("factura", proveedor, sede, dia, renglones, marca ? { marca } : {});
    });
  }

  const sede = (clave: Sede["clave"]): Sede => {
    const encontrada = sedes.find((s) => s.clave === clave);
    if (!encontrada) throw new Error(clave);
    return encontrada;
  };

  // Proveedor que no está en el catálogo.
  cerrar("factura", PROVEEDOR_NUEVO, sede("centro"), 9, PROVEEDOR_NUEVO.servicios.map((s) => renglonDeServicio(s, azar)), { marca: "proveedor_nuevo" });
  // Proveedor que la plataforma conoce y el servidor doble no.
  const huevos = proveedorDe("huevos");
  cerrar("factura", huevos, sede("centro"), 6, huevos.productos.map((c) => renglonDeProducto(productoDe(c), azar, 100)), { marca: "tercero_falta_en_doble" });
  // Mayorista con reglas por ítem, y un ítem que ninguna regla cubre.
  const mayorista = proveedorDe("mayorista");
  cerrar(
    "factura", mayorista, sede("cable"), 13,
    [...mayorista.productos.map((c) => renglonDeProducto(productoDe(c), azar, 60)), renglonDeServicio(ITEM_SIN_REGLA, azar)],
    { marca: "item_sin_regla" },
  );

  // Dos notas crédito por devolución parcial del primer renglón.
  for (const [claveSede, claveProveedor, devuelto] of [["centro", "carnes", 5], ["cable", "lacteos", 4]] as const) {
    const factura = documentos.find((d) => d.sede.clave === claveSede && d.proveedor.clave === claveProveedor);
    const primero = factura?.renglones[0];
    if (!factura || !primero) throw new Error("Falta la factura de la nota crédito");
    cerrar("nota_credito", factura.proveedor, factura.sede, Math.min(factura.dia + 3, 30), [{ ...primero, cantidad: devuelto }], { referencia: factura });
  }

  return documentos;
}
