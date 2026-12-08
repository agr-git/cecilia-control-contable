// R56 · La plantilla de módulo limpia (tasks/r56-limpieza-plantilla-de-modulo-compras-y-egresos.md; maqueta
// 87-modulos-todos.js): la frase de veredicto de cada pestaña, el resultado de un reporte en su fila y lo que le pasó a
// un anticipo, en una línea. Casos dorados: sin archivos, con archivos por procesar, sin documentos, con casos.
import { describe, expect, it } from "vitest";
import { lineaDelAnticipo, lineaDelArchivo, lineaDelCaso, resultadoDelReporte, veredictoDeAtencion, veredictoDeFuentes, veredictoDeSoportes, veredictoPorRevisar } from "./modulo-limpio";

describe("R56 · veredicto de «Fuentes»", () => {
  it("sin archivos", () => {
    expect(veredictoDeFuentes({ cargados: 0, sinProcesar: 0 })).toEqual({ tono: "transito", frase: "Todavía no hay archivos cargados." });
  });
  it("con archivos por procesar: la frase de siempre", () => {
    expect(veredictoDeFuentes({ cargados: 4, sinProcesar: 3 })).toEqual({ tono: "atencion", frase: "3 archivos esperan que los procesen." });
    expect(veredictoDeFuentes({ cargados: 4, sinProcesar: 1 })).toEqual({ tono: "atencion", frase: "1 archivo espera que lo procesen." });
  });
  it("todo procesado", () => {
    expect(veredictoDeFuentes({ cargados: 2, sinProcesar: 0 })).toEqual({ tono: "bien", frase: "Todo lo cargado ya se procesó." });
  });
  it("Compras: World Office causa; quien revisa las lee", () => {
    expect(veredictoDeFuentes({ cargados: 9, sinProcesar: 0, leeDeWorldOffice: true, lee: true })).toEqual({ tono: "transito", frase: "World Office ya causó las compras.", complemento: "Léelas para revisarlas." });
    expect(veredictoDeFuentes({ cargados: 0, sinProcesar: 0, leeDeWorldOffice: true, lee: false })).toEqual({ tono: "transito", frase: "World Office ya causó las compras.", complemento: "Las lee quien las revisa." });
  });
  it("un módulo que calcula con los archivos de otro", () => {
    expect(veredictoDeFuentes({ cargados: 0, sinProcesar: 0, seCalcula: true })).toEqual({ tono: "transito", frase: "Se calcula, no se carga." });
  });
});

describe("R56 · veredicto de «Por revisar»", () => {
  it("sin documentos ni reportes", () => {
    expect(veredictoPorRevisar({ documentos: 0, reportes: 0 })).toEqual({ tono: "bien", frase: "Nada por revisar." });
  });
  it("con documentos", () => {
    expect(veredictoPorRevisar({ documentos: 30, reportes: 0 })).toEqual({ tono: "revisar", frase: "30 documentos por revisar." });
    expect(veredictoPorRevisar({ documentos: 1, reportes: 0 })).toEqual({ tono: "revisar", frase: "1 documento por revisar." });
  });
  it("los reportes no son documentos: se cuentan aparte", () => {
    expect(veredictoPorRevisar({ documentos: 0, reportes: 3 })).toEqual({ tono: "bien", frase: "Nada por revisar.", complemento: "3 reportes." });
    expect(veredictoPorRevisar({ documentos: 2, reportes: 1 })).toEqual({ tono: "revisar", frase: "2 documentos por revisar.", complemento: "1 reporte." });
  });
  it("los anticipos con su factura, listos para cruzar", () => {
    expect(veredictoPorRevisar({ documentos: 0, reportes: 0, cruces: 2 })).toEqual({ tono: "revisar", frase: "Nada por revisar.", complemento: "2 anticipos listos para cruzar." });
  });
});

describe("R56 · veredicto de «Necesita atención»", () => {
  it("sin casos", () => {
    expect(veredictoDeAtencion({ casos: 0, resuelve: true })).toEqual({ tono: "bien", frase: "Nada necesita atención." });
  });
  it("con casos: quien resuelve y quien no", () => {
    expect(veredictoDeAtencion({ casos: 3, resuelve: true })).toEqual({ tono: "atencion", frase: "3 casos necesitan atención.", complemento: "Cada uno dice qué sigue." });
    expect(veredictoDeAtencion({ casos: 1, resuelve: false })).toEqual({ tono: "atencion", frase: "1 caso necesita atención.", complemento: "Lo resuelve quien aprueba." });
    expect(veredictoDeAtencion({ casos: 2, resuelve: false }).complemento).toBe("Los resuelve quien aprueba.");
  });
});

describe("R56 · veredicto de «Soportes»", () => {
  it("sin soportes abiertos", () => {
    expect(veredictoDeSoportes({ porResolver: 0, esperandoFactura: 0 })).toEqual({ tono: "bien", frase: "Ningún soporte por resolver." });
  });
  it("por resolver y esperando la factura", () => {
    expect(veredictoDeSoportes({ porResolver: 3, esperandoFactura: 1 })).toEqual({ tono: "atencion", frase: "3 soportes por resolver.", complemento: "1 espera la factura." });
    expect(veredictoDeSoportes({ porResolver: 1, esperandoFactura: 0 })).toEqual({ tono: "atencion", frase: "1 soporte por resolver." });
    expect(veredictoDeSoportes({ porResolver: 0, esperandoFactura: 2 })).toEqual({ tono: "transito", frase: "Ningún soporte por resolver.", complemento: "2 esperan la factura." });
  });
});

describe("R56 · el resultado de un reporte en su fila", () => {
  it("cuántas filas dejó el cálculo", () => {
    expect(resultadoDelReporte(0)).toBe("Sin filas");
    expect(resultadoDelReporte(1)).toBe("1 fila");
    expect(resultadoDelReporte(48)).toBe("48 filas");
  });
});

describe("R56 · lo que le pasó a un anticipo, en una línea", () => {
  it("cada estado con su frase y su tono", () => {
    expect(lineaDelAnticipo({ estado: "esperando", factura: "" })).toEqual({ tono: "transito", texto: "Esperando su factura" });
    expect(lineaDelAnticipo({ estado: "factura_llego", factura: "FS-1482" })).toEqual({ tono: "revisar", texto: "Llegó la factura FS-1482" });
    expect(lineaDelAnticipo({ estado: "mes_cerrado", factura: "FS-1482" })).toEqual({ tono: "atencion", texto: "Llegó FS-1482, en un mes cerrado" });
    expect(lineaDelAnticipo({ estado: "factura_en_atencion", factura: "FS-1482" })).toEqual({ tono: "atencion", texto: "Llegó FS-1482, en «Necesita atención» de Compras" });
    expect(lineaDelAnticipo({ estado: "dos_facturas", factura: "FS-1 o FS-2" })).toEqual({ tono: "atencion", texto: "Dos facturas pueden ser la suya" });
    expect(lineaDelAnticipo({ estado: "por_cruzar", factura: "FS-1482" })).toEqual({ tono: "revisar", texto: "Cruce con FS-1482 por aprobar" });
    expect(lineaDelAnticipo({ estado: "cruzado", factura: "FS-1482" })).toEqual({ tono: "bien", texto: "Cruzado con FS-1482" });
  });
});

describe("R56 · la segunda línea de un archivo cargado (12 palabras por fila)", () => {
  it("la sede y cuándo, sin el año; el tipo solo si el módulo recibe varios", () => {
    expect(lineaDelArchivo({ sede: "Cable", tipo: "Compra causada por World Office", cargadaEn: "2026-11-09T21:20:00Z", variosTipos: false })).toBe("Cable · 9 de noviembre, 4:20 p. m.");
    expect(lineaDelArchivo({ sede: null, tipo: "Extracto de la tarjeta", cargadaEn: "2026-11-09T12:02:00Z", variosTipos: true })).toBe("Toda la empresa · Extracto de la tarjeta · 9 de noviembre, 7:02 a. m.");
  });
});

// #72 · «Necesita atención»: la línea de un caso no repite la sede. El detalle de «Sin recibo del bien» trae `sede`, y
// jsonb ordena las llaves por largo, así que era el primer dato («Cable · Cable»).
describe("#72 · la línea de un caso en «Necesita atención»", () => {
  it("«Sin recibo del bien»: la sede una vez y luego la factura", () => {
    const detalle = { sede: "Cable", id_wo: 4521, factura: "FV-1203", proveedor: "Distribuidora La 14", forma_de_pago: "Crédito", dias_sin_recibo: "9" };
    expect(lineaDelCaso("Cable", detalle)).toBe("Cable · FV-1203");
  });
  it("sin sede: «Toda la empresa»; el CUFE no se muestra", () => {
    expect(lineaDelCaso(null, { cufe: "abc", proveedor: "Gas Natural" })).toBe("Toda la empresa · Gas Natural");
  });
  it("sin dato de texto: solo la sede", () => {
    expect(lineaDelCaso("Centro", { sede: "Centro", id_wo: 7 })).toBe("Centro");
  });
});
