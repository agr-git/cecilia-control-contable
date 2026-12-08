// La aprobación automática, en palabras de pantalla, y la validación de lo que propone el contador.
import { describe, expect, it } from "vitest";
import { condicionDePolitica, fraseDePolitica, hojaDeAprobacion, NUNCA_SE_APRUEBA_SOLO, seAproboSoloEnPalabras, validarPropuesta, veredictoDeAprobacion } from "./politicas";

describe("política de aprobación, en palabras", () => {
  it("se dice «se aprueba solo cuando…», con el número de confirmaciones y el tope en pesos", () => {
    expect(fraseDePolitica({ modulo: "compras", confirmaciones_minimas: 3, tope_centavos: "200000000" }))
      .toBe("Compras: se aprueba solo cuando sale de una regla confirmada a mano al menos 3 veces, el proveedor es conocido y el total no pasa de $ 2.000.000");
    expect(condicionDePolitica({ modulo: "egresos", confirmaciones_minimas: 1, tope_centavos: 50_000_000n })).toContain("al menos 1 vez,");
    // El término interno no llega a la pantalla.
    expect(fraseDePolitica({ modulo: "compras", confirmaciones_minimas: 3, tope_centavos: 1 })).not.toMatch(/pol[ií]tica/i);
  });

  it("dice lo que nunca se aprueba solo: la sugerencia del modelo y la nómina, entre otros", () => {
    expect(NUNCA_SE_APRUEBA_SOLO.join(" ")).toContain("sugerida por el historial o por el modelo");
    expect(NUNCA_SE_APRUEBA_SOLO).toContain("la nómina");
  });

  it("una propuesta lleva un módulo que la admite, un número de confirmaciones y un tope en pesos enteros", () => {
    expect(validarPropuesta({ modulo: "compras", confirmaciones: 3, topePesos: 2_000_000 })).toEqual({ ok: true, modulo: "compras", confirmaciones: 3, topeCentavos: 200_000_000n });
    for (const mala of [
      { modulo: "nomina", confirmaciones: 3, topePesos: 2_000_000 },
      { modulo: "planeacion", confirmaciones: 3, topePesos: 2_000_000 },
      { modulo: "compras", confirmaciones: 0, topePesos: 2_000_000 },
      { modulo: "compras", confirmaciones: 2.5, topePesos: 2_000_000 },
      { modulo: "compras", confirmaciones: 3, topePesos: 0 },
      { modulo: "compras", confirmaciones: 3, topePesos: 1999.5 },
      { modulo: "compras", confirmaciones: 3, topePesos: Number.NaN },
    ]) expect(validarPropuesta(mala).ok, JSON.stringify(mala)).toBe(false);
    const deNomina = validarPropuesta({ modulo: "nomina", confirmaciones: 3, topePesos: 1 });
    if (!deNomina.ok) expect(deNomina.mensaje).toContain("nómina");
  });
});

// R55 · «Se aprueba solo» en la limpieza: la frase de veredicto, la fila «Se aprobó solo en …» y la hoja pedida.
describe("R55 · «Se aprueba solo», en filas", () => {
  it("el veredicto: nada rige, o cuántas condiciones están activas", () => {
    expect(veredictoDeAprobacion(0)).toEqual({ tono: "transito", frase: "Hoy nada se aprueba solo.", complemento: "Todo espera revisión." });
    expect(veredictoDeAprobacion(1)).toEqual({ tono: "bien", frase: "1 condición activa." });
    expect(veredictoDeAprobacion(3)).toEqual({ tono: "bien", frase: "3 condiciones activas." });
  });
  it("lo que se aprobó solo en el mes, en una fila", () => {
    expect(seAproboSoloEnPalabras({ documentos: 0, centavos: 0n })).toBe("Nada");
    expect(seAproboSoloEnPalabras({ documentos: 1, centavos: 12_345_600n })).toBe("1 documento · $ 123.456");
    expect(seAproboSoloEnPalabras({ documentos: 4, centavos: 200_000_000n })).toBe("4 documentos · $ 2.000.000");
  });
  it("la hoja pedida por la dirección", () => {
    expect(hojaDeAprobacion({})).toBeNull();
    for (const h of ["nunca", "proponer", "ya-no"]) expect(hojaDeAprobacion({ panel: h })).toBe(h);
    expect(hojaDeAprobacion({ panel: "otra" })).toBeNull();
  });
});
