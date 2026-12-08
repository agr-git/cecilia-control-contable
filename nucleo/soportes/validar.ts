// R5 · Validación por script de un soporte que no es factura electrónica, sobre lo que leyó el modelo en la foto o lo
// que escribió una persona (tasks/r5-soportes-no-electronicos.md, «Validación por script»). Función pura: sin red,
// sin reloj (el día llega como dato) y sin base.
// La confianza de cada campo la da esta validación, no el modelo: «alta» si cuadra con el catálogo o con la suma;
// «baja» si no hay con qué contrastarlo o no cuadra.
import type { CampoDelSoporte, DatosDelSoporte } from "./tipos";

export interface OtroSoporte {
  id: string;
  huella?: string;
  proveedor?: string;
  numero?: string;
  fecha?: string;
  valor?: string;
}

export interface ContextoDeValidacion {
  hoy: string; // AAAA-MM-DD, en hora de Bogotá
  periodosCerrados: readonly string[]; // meses cerrados de Compras en la sede del soporte
  tarifasIva: readonly string[]; // decimales: "0", "0.05", "0.19" (parámetro)
  toleranciaCentavos: bigint; // redondeo admitido en las sumas
  terceros: readonly { identificacion: string; nombre: string }[];
  otros: readonly OtroSoporte[]; // los demás soportes de la empresa, para los repetidos
  huella: string; // la de la imagen (o del contenido) de este soporte
}

export type ReglaDeValidacion =
  | "nit_digito" | "renglones_no_suman" | "total_no_cuadra" | "tarifa_iva" | "fecha_invalida" | "fecha_futura" | "periodo_cerrado" | "repetido" | "es_factura_electronica";

export interface Validacion {
  regla: ReglaDeValidacion;
  estado: "bien" | "problema";
  mensaje: string;
}

export type CampoQueFalta = "proveedor" | "fecha" | "valor" | "concepto";

export interface ResultadoDeValidacion {
  validaciones: Validacion[];
  confianza: Partial<Record<CampoDelSoporte, "alta" | "baja">>;
  esFactura: boolean;
  completo: boolean;
  faltan: CampoQueFalta[];
}

// Pesos de la DIAN para el dígito de verificación, de derecha a izquierda (módulo 11).
const PESOS = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];

export function digitoDeVerificacion(nit: string): number {
  const digitos = nit.replace(/\D/g, "").split("").reverse();
  const suma = digitos.reduce((total, d, k) => total + Number(d) * (PESOS[k] ?? 0), 0);
  const residuo = suma % 11;
  return residuo >= 2 ? 11 - residuo : residuo;
}

// «800.197.268-4» → número y dígito. Sin guion no se sabe si el último es el dígito: se toma todo como número.
export function partirIdentificacion(texto: string): { numero: string; digito: number | null } {
  const limpio = texto.trim();
  const conGuion = /^([\d.\s]+)-\s*(\d)$/.exec(limpio);
  if (conGuion) return { numero: (conGuion[1] ?? "").replace(/\D/g, ""), digito: Number(conGuion[2]) };
  return { numero: limpio.replace(/\D/g, ""), digito: null };
}

const esFechaValida = (texto: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const fecha = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === texto;
};

const centavosDe = (texto: string | undefined): bigint | null => (texto !== undefined && /^\d+$/.test(texto.trim()) ? BigInt(texto.trim()) : null);
const distancia = (a: bigint, b: bigint): bigint => (a > b ? a - b : b - a);
const sinTildes = (texto: string): string => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

// Una tarifa decimal («0.19») por un monto en centavos, redondeada al centavo, sin punto flotante.
function porTarifa(monto: bigint, tarifa: string): bigint | null {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(tarifa.trim());
  if (!m) return null;
  const decimales = m[2] ?? "";
  const denominador = 10n ** BigInt(decimales.length);
  const numerador = BigInt(`${m[1] ?? "0"}${decimales}`);
  return (monto * numerador * 2n + denominador) / (2n * denominador);
}

export function validarSoporte(datos: DatosDelSoporte, contexto: ContextoDeValidacion): ResultadoDeValidacion {
  const validaciones: Validacion[] = [];
  const confianza: ResultadoDeValidacion["confianza"] = {};
  const anotar = (regla: ReglaDeValidacion, problema: boolean, mensaje: string) => validaciones.push({ regla, estado: problema ? "problema" : "bien", mensaje });

  // Factura electrónica: si trae CUFE o el QR de la DIAN, no es un soporte (se busca en el buzón y en las compras).
  const esFactura = datos.trae_cufe === true || (datos.cufe ?? "").trim() !== "";
  if (esFactura) anotar("es_factura_electronica", true, "Trae CUFE o el código QR de la DIAN: es factura electrónica, no un soporte. Se busca en el buzón y en las compras que causó World Office.");

  // Proveedor: el dígito de verificación, si viene, y el catálogo.
  const identificacion = (datos.proveedor_identificacion ?? "").trim();
  const { numero: nit, digito } = partirIdentificacion(identificacion);
  if (identificacion !== "") {
    const digitoBien = digito === null || digito === digitoDeVerificacion(nit);
    if (digito !== null) anotar("nit_digito", !digitoBien, digitoBien ? "El dígito de verificación del NIT cuadra." : `El dígito de verificación no cuadra: para ${nit} es ${digitoDeVerificacion(nit)}, no ${digito}.`);
    const enCatalogo = contexto.terceros.find((t) => t.identificacion.replace(/\D/g, "") === nit);
    confianza.proveedor_identificacion = digitoBien && (enCatalogo !== undefined || digito !== null) ? "alta" : "baja";
    if ((datos.proveedor_nombre ?? "").trim() !== "") confianza.proveedor_nombre = enCatalogo && sinTildes(enCatalogo.nombre) === sinTildes(datos.proveedor_nombre ?? "") ? "alta" : "baja";
  } else if ((datos.proveedor_nombre ?? "").trim() !== "") {
    confianza.proveedor_nombre = "baja";
  }

  // Sumas: los renglones dan el subtotal, y subtotal más IVA da el total, con tolerancia de redondeo.
  const total = centavosDe(datos.valor);
  const subtotal = centavosDe(datos.subtotal);
  const iva = centavosDe(datos.iva);
  const tolerancia = contexto.toleranciaCentavos;
  let contrastado = false;
  let cuadra = true;
  const renglones = datos.renglones ?? [];
  if (renglones.length > 0) {
    const valores = renglones.map((r) => centavosDe(r.valor));
    const base = subtotal ?? (iva === null ? total : null);
    if (base !== null && valores.every((v) => v !== null)) {
      const suma = valores.reduce<bigint>((a, b) => a + (b ?? 0n), 0n);
      const bien = distancia(suma, base) <= tolerancia;
      anotar("renglones_no_suman", !bien, bien ? "Los renglones suman el subtotal." : "Los renglones no suman el subtotal.");
      contrastado = true;
      cuadra &&= bien;
    }
  }
  if (subtotal !== null && total !== null) {
    const bien = distancia(subtotal + (iva ?? 0n), total) <= tolerancia;
    anotar("total_no_cuadra", !bien, bien ? "El subtotal más el IVA da el total." : "El subtotal más el IVA no da el total.");
    contrastado = true;
    cuadra &&= bien;
    if (iva !== null && iva > 0n) {
      const tarifaBien = contexto.tarifasIva.some((t) => {
        const esperado = porTarifa(subtotal, t);
        return esperado !== null && distancia(esperado, iva) <= tolerancia;
      });
      anotar("tarifa_iva", !tarifaBien, tarifaBien ? "La tarifa de IVA es una de las vigentes." : "El IVA no corresponde a ninguna tarifa vigente.");
      cuadra &&= tarifaBien;
    }
  }
  if (total !== null) confianza.valor = contrastado && cuadra ? "alta" : "baja";
  if (subtotal !== null) confianza.subtotal = contrastado && cuadra ? "alta" : "baja";
  if (iva !== null) confianza.iva = contrastado && cuadra ? "alta" : "baja";

  // Fecha: que exista, que no sea futura y que su mes esté abierto.
  const fecha = (datos.fecha ?? "").trim();
  if (fecha !== "") {
    if (!esFechaValida(fecha)) {
      anotar("fecha_invalida", true, "La fecha no existe.");
      confianza.fecha = "baja";
    } else if (fecha > contexto.hoy) {
      anotar("fecha_futura", true, "La fecha es posterior a hoy.");
      confianza.fecha = "baja";
    } else if (contexto.periodosCerrados.includes(fecha.slice(0, 7))) {
      anotar("periodo_cerrado", true, `El mes ${fecha.slice(0, 7)} ya está cerrado para esta sede.`);
      confianza.fecha = "baja";
    } else {
      confianza.fecha = "alta";
    }
  }

  // Repetido: la misma huella, o el mismo proveedor, número, fecha y valor.
  const repetido = contexto.otros.find((o) => {
    if (contexto.huella !== "" && o.huella === contexto.huella) return true;
    if (!o.proveedor || !o.numero || nit === "" || (datos.numero ?? "") === "") return false;
    return partirIdentificacion(o.proveedor).numero === nit && sinTildes(o.numero) === sinTildes(datos.numero ?? "") && o.fecha === fecha && o.valor === datos.valor;
  });
  if (repetido) anotar("repetido", true, "Ya hay un soporte igual: la misma foto, o el mismo proveedor, número, fecha y valor.");

  const faltan: CampoQueFalta[] = [];
  if (identificacion === "" && (datos.proveedor_nombre ?? "").trim() === "") faltan.push("proveedor");
  if (fecha === "") faltan.push("fecha");
  if (total === null || total === 0n) faltan.push("valor");
  if ((datos.concepto ?? "").trim() === "") faltan.push("concepto");

  return { validaciones, confianza, esFactura, completo: faltan.length === 0, faltan };
}
