import { describe, expect, it } from "vitest";
import { accionDeTecla, type EstadoDeBandeja } from "./atajos";

const base: EstadoDeBandeja = { casillas: 5, actual: -1, hayMarcados: false, haySugerida: false, enCampoDeTexto: false, modificador: false };

describe("atajos de la bandeja", () => {
  it("J baja y K sube entre documentos, sin pasarse de los bordes", () => {
    expect(accionDeTecla("j", base)).toEqual({ tipo: "mover", a: 0 });
    expect(accionDeTecla("j", { ...base, actual: 2 })).toEqual({ tipo: "mover", a: 3 });
    expect(accionDeTecla("j", { ...base, actual: 4 })).toEqual({ tipo: "mover", a: 4 });
    expect(accionDeTecla("k", { ...base, actual: 2 })).toEqual({ tipo: "mover", a: 1 });
    expect(accionDeTecla("k", { ...base, actual: 0 })).toEqual({ tipo: "mover", a: 0 });
    expect(accionDeTecla("k", base)).toEqual({ tipo: "mover", a: 0 });
  });

  it("X marca el documento enfocado; sin uno enfocado no hace nada", () => {
    expect(accionDeTecla("x", { ...base, actual: 1 })).toEqual({ tipo: "marcar", indice: 1 });
    expect(accionDeTecla("x", base)).toBeNull();
  });

  it("T marca o desmarca todos", () => {
    expect(accionDeTecla("t", base)).toEqual({ tipo: "todos" });
  });

  it("A aprueba los marcados, solo si hay alguno marcado", () => {
    expect(accionDeTecla("a", { ...base, hayMarcados: true })).toEqual({ tipo: "aprobar" });
    expect(accionDeTecla("a", base)).toBeNull();
  });

  it("U usa la cuenta sugerida y E abre el documento para elegir otra, sobre el documento abierto", () => {
    expect(accionDeTecla("u", { ...base, haySugerida: true })).toEqual({ tipo: "usar-sugerida" });
    expect(accionDeTecla("e", { ...base, haySugerida: true })).toEqual({ tipo: "elegir-otra" });
    // Si el documento abierto no trae una sugerencia, U y E no hacen nada: nunca aprueban otra cosa.
    expect(accionDeTecla("u", base)).toBeNull();
    expect(accionDeTecla("e", base)).toBeNull();
  });

  it("las mayúsculas valen igual", () => {
    expect(accionDeTecla("J", base)).toEqual({ tipo: "mover", a: 0 });
    expect(accionDeTecla("U", { ...base, haySugerida: true })).toEqual({ tipo: "usar-sugerida" });
  });

  it("no hace nada mientras se escribe en un campo, con Ctrl, Cmd o Alt, ni con otras teclas", () => {
    expect(accionDeTecla("j", { ...base, enCampoDeTexto: true })).toBeNull();
    expect(accionDeTecla("u", { ...base, haySugerida: true, enCampoDeTexto: true })).toBeNull();
    expect(accionDeTecla("k", { ...base, modificador: true })).toBeNull();
    expect(accionDeTecla("q", base)).toBeNull();
    expect(accionDeTecla("Enter", base)).toBeNull();
  });

  it("sin documentos en la lista, J, K, X, T y A no hacen nada, pero U y E siguen sobre el documento abierto", () => {
    const vacia = { ...base, casillas: 0 };
    for (const tecla of ["j", "k", "x", "t", "a"]) expect(accionDeTecla(tecla, vacia)).toBeNull();
    expect(accionDeTecla("u", { ...vacia, haySugerida: true })).toEqual({ tipo: "usar-sugerida" });
  });
});

// R20 (DR-19): D devuelve a la sede y P pasa al contador, sobre el documento enfocado (llevan a su salida).
describe("R20 · D y P en la bandeja", () => {
  it("con un documento enfocado, D y P llevan a su salida", () => {
    expect(accionDeTecla("d", { ...base, actual: 2 })).toEqual({ tipo: "traspaso", tecla: "d", indice: 2 });
    expect(accionDeTecla("P", { ...base, actual: 0 })).toEqual({ tipo: "traspaso", tecla: "p", indice: 0 });
  });
  it("sin foco en un documento, o escribiendo, no hacen nada", () => {
    expect(accionDeTecla("d", base)).toBeNull();
    expect(accionDeTecla("p", { ...base, actual: 1, enCampoDeTexto: true })).toBeNull();
    expect(accionDeTecla("d", { ...base, actual: 1, modificador: true })).toBeNull();
  });
});

describe("R52 · la bandeja limpia", () => {
  it("T marca lo que coincide con su regla aunque ninguna casilla se vea (los grupos están en su panel), y A aprueba lo marcado", () => {
    const soloParejos = { ...base, casillas: 0, parejos: 39 };
    expect(accionDeTecla("t", soloParejos)).toEqual({ tipo: "todos" });
    expect(accionDeTecla("a", { ...soloParejos, hayMarcados: true })).toEqual({ tipo: "aprobar" });
    expect(accionDeTecla("a", soloParejos)).toBeNull();
    // Sin casillas que mover, J, K y X siguen sin hacer nada.
    expect(accionDeTecla("j", soloParejos)).toBeNull();
    expect(accionDeTecla("x", soloParejos)).toBeNull();
    expect(accionDeTecla("t", { ...base, casillas: 0, parejos: 0 })).toBeNull();
  });
});
