// Las facturas de compra que egresos ve, con lo que les queda por pagar: su neto (total menos la retención en la
// fuente, lo que quedó en la cuenta de proveedores), menos sus notas crédito, lo ya pagado por un egreso y lo que cruzó
// un anticipo (R30). También las facturas abiertas al corte de la migración (B9). Función pura.
import { CERO, centavos, restar, sumar, type Centavos } from "../../nucleo/dinero";
import { lectorDeParametros } from "../lectura";
import type { DocumentoExistente, EntradaMotor } from "../tipos";

export interface Factura {
  llave: string; // la llave de origen de la factura: su CUFE
  numero: string;
  nit: string;
  sede_id: string;
  fecha: string;
  total: Centavos;
  neto: Centavos; // lo que quedó por pagar al proveedor: total menos retención
  notas: Centavos; // notas crédito que la corrigen
  saldo: Centavos; // neto menos notas y menos lo ya pagado
  partida?: boolean; // viene del archivo histórico: abierta al corte de la migración (B9)
  tarjeta?: string; // R31: la pagó la tarjeta de crédito de la empresa (el corte del extracto)
}

export const texto = (valor: unknown): string => (typeof valor === "string" ? valor : "");
export const objeto = (valor: unknown): Record<string, unknown> => (typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {});
export const magnitud = (valor: bigint): bigint => (valor < 0n ? -valor : valor);
export const campoDe = (doc: DocumentoExistente, campo: string): string => {
  const campos = doc.explicacion["campos"];
  const hallado = Array.isArray(campos) ? campos.map(objeto).find((c) => c["campo"] === campo) : undefined;
  return texto(hallado?.["valor"]);
};

// Lo que un documento movió en la cuenta de proveedores: créditos menos débitos.
export function enProveedores(doc: DocumentoExistente, cuenta: string): Centavos {
  let saldo = 0n;
  for (const linea of doc.lineas ?? []) if (linea.cuenta === cuenta) saldo += linea.credito - linea.debito;
  return centavos(saldo);
}

// Las facturas de compra a la vista, con lo que les queda por pagar.
export function facturasAbiertas(entrada: EntradaMotor): Factura[] {
  const vivos = entrada.existentes.filter((d) => d.estado !== "descartado");
  const cuentaDe = (fecha: string): string | null => {
    try {
      return lectorDeParametros(entrada.parametros, fecha)("cuenta.proveedores");
    } catch {
      return null;
    }
  };
  const facturas: Factura[] = [];
  for (const doc of vivos) {
    if (doc.tipo_documento !== "FC" || !doc.sede_id || !doc.fecha || !doc.tercero || doc.total === undefined) continue;
    const numero = texto(objeto(doc.explicacion["datos"])["numero"]) || campoDe(doc, "Factura");
    const cuenta = cuentaDe(doc.fecha);
    const enCuenta = cuenta === null ? CERO : enProveedores(doc, cuenta);
    const neto = enCuenta > 0n ? enCuenta : doc.total;
    facturas.push({ llave: doc.llave_origen, numero, nit: doc.tercero, sede_id: doc.sede_id, fecha: doc.fecha, total: doc.total, neto, notas: CERO, saldo: neto });
  }
  // Las facturas que quedaron abiertas al corte de la migración: su valor es lo que se debía (B9).
  for (const p of entrada.partidasAbiertas ?? []) {
    facturas.push({ llave: p.llave, numero: p.numero, nit: p.nit, sede_id: p.sede_id, fecha: p.fecha, total: p.valor, neto: p.valor, notas: CERO, saldo: p.valor, partida: true });
  }
  // Una nota crédito le baja el saldo a la factura que corrige.
  for (const doc of vivos) {
    if (doc.tipo_documento !== "NC" || !doc.fecha) continue;
    const factura = facturas.find((f) => f.numero === campoDe(doc, "Factura que corrige") && f.nit === doc.tercero);
    const cuenta = cuentaDe(doc.fecha);
    if (!factura || cuenta === null) continue;
    const devuelto = centavos(-enProveedores(doc, cuenta));
    if (devuelto <= 0n) continue;
    factura.notas = sumar(factura.notas, devuelto);
    factura.saldo = restar(factura.saldo, devuelto);
  }
  // Lo que ya pagaron los egresos propuestos antes, lo que cruzó un anticipo (R30) y lo que pagó la tarjeta (R31).
  for (const doc of vivos) {
    const datos = objeto(doc.explicacion["datos"]);
    const nota = datos["tipo"] === "cruce_anticipo" || datos["tipo"] === "tarjeta_credito";
    if (doc.tipo_documento !== "CE" && !nota) continue;
    if (nota && (doc.estado === "rechazado" || doc.estado === "reversado")) continue;
    const llaves = texto(datos["facturas"]).split(",").filter((l) => l !== "");
    const aplicado = texto(datos["aplicado"]).split(",");
    for (const [k, llave] of llaves.entries()) {
      const factura = facturas.find((f) => f.llave === llave);
      if (factura && /^\d+$/.test(aplicado[k] ?? "")) {
        factura.saldo = restar(factura.saldo, centavos(BigInt(aplicado[k] ?? "0")));
        if (datos["tipo"] === "tarjeta_credito") factura.tarjeta = texto(datos["corte"]);
      }
    }
  }
  return facturas;
}
