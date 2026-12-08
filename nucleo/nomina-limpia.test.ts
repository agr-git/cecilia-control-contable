// R58 · Nómina limpia (maqueta 86-modulos.js, lado «después»): lo que dice la fila de «Seguridad social» y la de cada
// prestación. Escrita antes que nucleo/nomina-limpia.ts.
import { describe, expect, it } from "vitest";
import { centavos } from "./dinero";
import { lineaDeArchivosCargados, resumenDePrestacion, resumenDeSeguridadSocial, type EstadoDePlanilla } from "./nomina-limpia";

const c = (pesos: number) => centavos(BigInt(pesos) * 100n);

describe("R58: la fila de «Seguridad social»", () => {
  const sin: EstadoDePlanilla = { planilla: false, error: false, cruce: null };
  const cuadra: EstadoDePlanilla = { planilla: true, error: false, cruce: { cuadra: true } };
  const noCuadra: EstadoDePlanilla = { planilla: true, error: false, cruce: { cuadra: false } };
  const conError: EstadoDePlanilla = { planilla: true, error: true, cruce: null };
  const sinCruzar: EstadoDePlanilla = { planilla: true, error: false, cruce: null };

  it("todas las sedes igual: una palabra", () => {
    expect(resumenDeSeguridadSocial([sin, sin, sin], false)).toEqual({ texto: "Sin planilla", tono: "transito" });
    expect(resumenDeSeguridadSocial([cuadra, cuadra], false)).toEqual({ texto: "Cuadra", tono: "bien" });
    expect(resumenDeSeguridadSocial([noCuadra], false)).toEqual({ texto: "No cuadra", tono: "atencion" });
  });

  it("sedes distintas: cuántas en cada estado, lo que necesita atención primero", () => {
    expect(resumenDeSeguridadSocial([cuadra, noCuadra, sin], false)).toEqual({ texto: "1 no cuadra · 1 cuadra · 1 sin planilla", tono: "atencion" });
    expect(resumenDeSeguridadSocial([conError, sinCruzar, sin, sin], false)).toEqual({ texto: "1 con error · 1 sin cruzar · 2 sin planilla", tono: "atencion" });
    expect(resumenDeSeguridadSocial([cuadra, sin], false)).toEqual({ texto: "1 cuadra · 1 sin planilla", tono: "transito" });
  });

  it("si llegó el pago por correo, lo dice; sin sedes, solo eso", () => {
    expect(resumenDeSeguridadSocial([sin, sin, sin], true)).toEqual({ texto: "Sin planilla · llegó el pago", tono: "transito" });
    expect(resumenDeSeguridadSocial([], false)).toEqual({ texto: "Sin sedes con nómina", tono: "transito" });
  });
});

describe("R58: la fila de cada prestación", () => {
  it("lo liquidado en todas las sedes y lo que falta o sobra contra lo provisionado", () => {
    expect(resumenDePrestacion([{ total: c(1_000_000), diferencia: c(20_000) }, { total: c(500_000), diferencia: c(-5_000) }])).toEqual({ cifra: "$ 1.500.000", diferencia: "falta $ 15.000", tono: "atencion" });
    expect(resumenDePrestacion([{ total: c(800_000), diferencia: c(-30_000) }])).toEqual({ cifra: "$ 800.000", diferencia: "sobra $ 30.000", tono: "atencion" });
    expect(resumenDePrestacion([{ total: c(800_000), diferencia: c(0) }])).toEqual({ cifra: "$ 800.000", diferencia: "sin diferencia", tono: "bien" });
    expect(resumenDePrestacion([])).toEqual({ cifra: "$ 0", diferencia: "nada que liquidar", tono: "transito" });
  });
});

describe("R58: la fila de «Archivos cargados» de Nómina", () => {
  it("cuántos hay en cada estado, lo que tiene error primero", () => {
    expect(lineaDeArchivosCargados(["procesada", "procesada"])).toBe("2 procesados");
    expect(lineaDeArchivosCargados(["procesada"])).toBe("1 procesado");
    expect(lineaDeArchivosCargados(["pendiente", "procesada", "con_error", "pendiente"])).toBe("1 con error · 2 sin procesar · 1 procesado");
    expect(lineaDeArchivosCargados([])).toBe("Ninguno");
  });
});
