// R61 · Mi sede limpia (tasks/r61-limpieza-mi-sede.md; maqueta maquetas/limpieza/_partes/89-colaboradora.js): cuál
// pendiente lleva el botón índigo, cuáles van a «Con plazo», cuándo «Subir un recibo» es el principal y el veredicto de
// «Lo que cargaste» con qué bloque abre solo (regla 13). Escritas antes que nucleo/mi-sede-limpia.ts.
import { describe, expect, it } from "vitest";
import { tareasDeMiSede, type ContextoMiSede, type FilaTeFalta } from "./mi-sede";
import { plieguesDeLoQueCargaste, repartoDeTeFalta, resumenDeConPlazo, veredictoDeLoQueCargaste } from "./mi-sede-limpia";

const HOY = "2026-11-10";
const caja = (fecha: string): FilaTeFalta => ({ tipo: "caja_sin_cuadrar", objeto: "dia", objeto_id: null, sede_id: "s", fecha, creado_en: null, detalle: {} });
const compra: FilaTeFalta = { tipo: "compra_por_confirmar", objeto: "documento", objeto_id: "d-aseo", sede_id: "s", fecha: "2026-10-30", creado_en: "2026-10-30T15:00:00Z", detalle: {} };
const devuelto: FilaTeFalta = { tipo: "traspaso", objeto: "soporte", objeto_id: "s-1", sede_id: "s", fecha: null, creado_en: "2026-11-10T13:55:00Z", detalle: { traspaso: "t-1", de_nombre: "Natalia Restrepo", motivo: "valor_ilegible" } };
const CTX: ContextoMiSede = {
  hoy: HOY,
  sede: "Circunvalar",
  compras: [{ documento: "d-aseo", proveedor: "Aseo Total S.A.S.", fecha: "2026-10-30", totalCentavos: "123970000" }],
  archivos: [{ modulo: "inventarios", tipo: "conteo", nombre: "Conteo de inventario de noviembre", corte: "2026-11-30", estado: "falta", diasDeAtraso: 0 }],
  documentos: new Map(),
  reportaNovedades: true,
};

describe("R61 · «Te falta hoy» y «Con plazo»", () => {
  it("lo que tiene plazo (el conteo y las novedades) sale de «Te falta hoy» y va a «Con plazo», ordenado por fecha", () => {
    const r = repartoDeTeFalta(tareasDeMiSede([compra, caja("2026-11-01"), caja("2026-11-02"), devuelto], CTX));
    expect(r.hoy.map((t) => t.clave)).toEqual(["traspaso:t-1", "caja", "compra:d-aseo"]);
    expect(r.conPlazo.map((t) => t.clave)).toEqual(["novedades", "esperado:inventarios:conteo"]);
  });

  it("solo el primero de «Te falta hoy» lleva el botón índigo; «Subir un recibo» va en contorno", () => {
    const r = repartoDeTeFalta(tareasDeMiSede([compra, caja("2026-11-01"), devuelto], CTX));
    expect(r.primaria).toBe("traspaso:t-1");
    expect(r.subirEsPrincipal).toBe(false);
  });

  it("sin nada para hoy no hay botón índigo en la lista: «Subir un recibo» pasa a ser el principal", () => {
    const r = repartoDeTeFalta(tareasDeMiSede([], CTX));
    expect(r.hoy).toEqual([]);
    expect(r.primaria).toBeNull();
    expect(r.subirEsPrincipal).toBe(true);
    expect(r.conPlazo.length).toBe(2);
  });

  it("un archivo atrasado no tiene plazo: se queda en «Te falta hoy»", () => {
    const atrasado = { ...CTX, archivos: [{ ...CTX.archivos[0]!, corte: "2026-11-05", estado: "atrasado" as const, diasDeAtraso: 5 }], reportaNovedades: false };
    const r = repartoDeTeFalta(tareasDeMiSede([], atrasado));
    expect(r.hoy.map((t) => t.clave)).toEqual(["esperado:inventarios:conteo"]);
    expect(r.conPlazo).toEqual([]);
    expect(r.primaria).toBe("esperado:inventarios:conteo");
  });

  it("la cabecera de «Con plazo»: cuántos y el más cercano", () => {
    const r = repartoDeTeFalta(tareasDeMiSede([], CTX));
    expect(resumenDeConPlazo(r.conPlazo)).toBe("2 · el más cercano, 25 nov.");
    expect(resumenDeConPlazo(r.conPlazo.slice(1))).toBe("1 · plazo 30 nov.");
    expect(resumenDeConPlazo([])).toBe("");
  });
});

describe("R61 · el veredicto de «Lo que cargaste»", () => {
  it("un archivo con error: lo dice y dónde cargarlo otra vez; el bloque de archivos abre solo (regla 13)", () => {
    const v = veredictoDeLoQueCargaste({ mes: "2026-10", conError: ["Conciliación bancaria"], sinProcesar: 1, archivos: 3, mandado: 3, soportes: 2 });
    expect(v).toEqual({ tono: "problema", frase: "1 archivo con error.", complemento: "Sácalo otra vez y cárgalo en Conciliación bancaria." });
    expect(plieguesDeLoQueCargaste({ conError: 1, mandado: 3 })).toEqual({ mandado: false, archivos: true, soportes: false });
  });

  it("dos con error, de dos módulos: «en su módulo»", () => {
    const v = veredictoDeLoQueCargaste({ mes: "2026-10", conError: ["Conciliación bancaria", "Inventarios"], sinProcesar: 0, archivos: 4, mandado: 0, soportes: 0 });
    expect(v).toEqual({ tono: "problema", frase: "2 archivos con error.", complemento: "Sácalos otra vez y cárgalos en su módulo." });
  });

  it("sin errores pero con archivos sin procesar: en tránsito, sin nada que hacer; abre «Lo que mandaste»", () => {
    expect(veredictoDeLoQueCargaste({ mes: "2026-10", conError: [], sinProcesar: 2, archivos: 3, mandado: 1, soportes: 0 })).toEqual({ tono: "transito", frase: "2 archivos sin procesar.", complemento: "No tienes que hacer nada más." });
    expect(plieguesDeLoQueCargaste({ conError: 0, mandado: 1 })).toEqual({ mandado: true, archivos: false, soportes: false });
  });

  it("todo procesado, y el mes vacío", () => {
    expect(veredictoDeLoQueCargaste({ mes: "2026-10", conError: [], sinProcesar: 0, archivos: 3, mandado: 2, soportes: 1 })).toEqual({ tono: "bien", frase: "Ningún archivo con error en octubre de 2026." });
    expect(veredictoDeLoQueCargaste({ mes: "2026-11", conError: [], sinProcesar: 0, archivos: 0, mandado: 0, soportes: 0 })).toEqual({ tono: "transito", frase: "No cargaste nada en noviembre de 2026." });
    expect(plieguesDeLoQueCargaste({ conError: 0, mandado: 0 })).toEqual({ mandado: false, archivos: false, soportes: false });
  });
});
