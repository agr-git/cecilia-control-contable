// R60 · Migración limpia (tasks/r60-limpieza-por-enviar-bitacora-y-migracion.md; maqueta 86-modulos.js,
// migracionDespues): la frase del histórico y el resultado de cada una de sus tres filas (Cuadre, Control de saldos y
// Partidas abiertas al corte), con su tipo de estado. Casos dorados con la exportación de prueba de R43
// (docs/pruebas/migracion/: tres diferencias sembradas). Escritas antes que nucleo/migracion-limpia.ts.
import { describe, expect, it } from "vitest";
import { resultadoDelControl, resultadoDelCuadre, resultadoDePartidas, veredictoDelHistorico } from "./migracion-limpia";

describe("la frase del histórico", () => {
  it("con documentos: cuántos, desde y hasta cuándo, y que es solo consulta", () => {
    expect(veredictoDelHistorico({ documentos: 1084, desde: "2024-01-02", hasta: "2026-09-30" })).toEqual({
      tipo: "bien",
      cifra: "1.084 documentos cargados",
      resto: ", del 2 de enero de 2024 al 30 de septiembre de 2026. Solo consulta.",
    });
  });
  it("uno, en singular", () => {
    expect(veredictoDelHistorico({ documentos: 1, desde: "2025-03-01", hasta: "2025-03-01" }).cifra).toBe("1 documento cargado");
  });
  it("sin nada cargado", () => {
    expect(veredictoDelHistorico({ documentos: 0, desde: null, hasta: null })).toEqual({ tipo: "transito", cifra: "Todavía no hay histórico cargado", resto: ". Lo ven la dueña y el contador." });
  });
});

describe("el resultado del cuadre", () => {
  const listo = (diferencias: number, comparadas = 217) => ({ estado: "listo" as const, cuadre: { cuadra: diferencias === 0, diferencias: Array.from({ length: diferencias }), comparadas, cuadran: comparadas - diferencias } });
  it("la exportación de prueba: 3 diferencias, en ámbar", () => {
    expect(resultadoDelCuadre(listo(3))).toEqual({ tipo: "atencion", texto: "3 diferencias", detalle: "214 de 217 cuentas y terceros cuadran" });
  });
  it("una, en singular; ninguna, «Cuadra»", () => {
    expect(resultadoDelCuadre(listo(1)).texto).toBe("1 diferencia");
    expect(resultadoDelCuadre(listo(0))).toEqual({ tipo: "bien", texto: "Cuadra", detalle: "217 de 217 cuentas y terceros cuadran" });
  });
  it("le falta un archivo o los dos", () => {
    expect(resultadoDelCuadre({ estado: "falta", faltaMovimiento: false, faltaNube: true })).toEqual({ tipo: "transito", texto: "Falta un archivo", detalle: "Faltan los saldos iniciales de la nube" });
    expect(resultadoDelCuadre({ estado: "falta", faltaMovimiento: true, faltaNube: true })).toEqual({ tipo: "transito", texto: "Faltan dos archivos", detalle: "Faltan el movimiento contable y los saldos iniciales de la nube" });
    expect(resultadoDelCuadre({ estado: "falta", faltaMovimiento: true, faltaNube: false }).detalle).toBe("Falta el movimiento contable");
  });
  it("no respondió", () => {
    expect(resultadoDelCuadre({ estado: "error" })).toEqual({ tipo: "problema", texto: "No respondió", detalle: "Recarga la página en un momento" });
  });
});

describe("el resultado del control de saldos", () => {
  it("una cuenta que no cuadra, en ámbar", () => {
    expect(resultadoDelControl({ legible: true, cuentas: 2, noCuadran: 1 })).toEqual({ tipo: "atencion", texto: "1 cuenta no cuadra", detalle: "1 de 2 cuentas cuadra" });
  });
  it("varias, y ninguna", () => {
    expect(resultadoDelControl({ legible: true, cuentas: 9, noCuadran: 3 }).texto).toBe("3 cuentas no cuadran");
    expect(resultadoDelControl({ legible: true, cuentas: 9, noCuadran: 0 })).toEqual({ tipo: "bien", texto: "Todas cuadran", detalle: "9 de 9 cuentas cuadran" });
  });
  it("sin saldos al corte o sin poder leerlos", () => {
    expect(resultadoDelControl({ legible: null, cuentas: 0, noCuadran: 0 })).toEqual({ tipo: "transito", texto: "Sin saldos al corte", detalle: "Carga los saldos al corte para compararlos" });
    expect(resultadoDelControl({ legible: false, cuentas: 0, noCuadran: 0 })).toEqual({ tipo: "problema", texto: "No se pudo leer", detalle: "Los saldos al corte no se pudieron leer" });
  });
});

describe("el resultado de las partidas abiertas", () => {
  it("cuántas y cuántas ya pagadas", () => {
    expect(resultadoDePartidas({ legible: true, partidas: 12, pagadas: 2 })).toEqual({ tipo: "transito", texto: "12", detalle: "12 facturas · 2 pagadas después" });
    expect(resultadoDePartidas({ legible: true, partidas: 1, pagadas: 0 }).detalle).toBe("1 factura");
    expect(resultadoDePartidas({ legible: true, partidas: 3, pagadas: 1 }).detalle).toBe("3 facturas · 1 pagada después");
  });
  it("sin archivo o ilegible", () => {
    expect(resultadoDePartidas({ legible: null, partidas: 0, pagadas: 0 })).toEqual({ tipo: "transito", texto: "Sin archivo", detalle: "Carga las partidas abiertas al corte" });
    expect(resultadoDePartidas({ legible: false, partidas: 0, pagadas: 0 })).toEqual({ tipo: "problema", texto: "No se pudo leer", detalle: "Las partidas abiertas no se pudieron leer" });
  });
});
