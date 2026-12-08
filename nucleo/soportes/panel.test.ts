// R5 · El resumen de los soportes en papel del mes para el panel de la dueña.
import { describe, expect, it } from "vitest";
import { resumenDeSoportes } from "./panel";

describe("soportes en papel del mes, por sede y por tratamiento", () => {
  it("cuenta y suma por sede y por tratamiento; las sedes sin soportes no salen", () => {
    const filas = resumenDeSoportes([
      { sede_id: "c", tratamiento: "nota_contabilidad", valor_centavos: "2380000" },
      { sede_id: "c", tratamiento: "nota_contabilidad", valor_centavos: "1250000" },
      { sede_id: "c", tratamiento: null, valor_centavos: null },
      { sede_id: "k", tratamiento: "documento_soporte", valor_centavos: "18000000" },
      { sede_id: null, tratamiento: null, valor_centavos: "5" },
    ], [{ id: "c", nombre: "Centro" }, { id: "k", nombre: "Cable" }, { id: "v", nombre: "Circunvalar" }]);
    expect(filas.map((f) => [f.sede, f.cuantos, f.centavos])).toEqual([["Centro", 3, 3630000n], ["Cable", 1, 18000000n]]);
    expect(filas[0]?.porTratamiento.map((g) => [g.nombre, g.cuantos, g.centavos])).toEqual([["Nota de contabilidad", 2, 3630000n], ["Sin decidir todavía", 1, 0n]]);
  });
});
