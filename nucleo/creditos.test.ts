// R32 · El alta del crédito desde la pantalla: lo que escribe la persona se vuelve datos del alta, o un error que dice
// qué corregir. Sin red ni base.
import { describe, expect, it } from "vitest";
import { leerAltaDeCredito, tasaDesdePorcentaje } from "./creditos";

describe("la tasa mensual se escribe en porcentaje", () => {
  it("«1,45» es 0.0145; «2» es 0.02; «0,9» es 0.009", () => {
    expect(tasaDesdePorcentaje("1,45")).toBe("0.0145");
    expect(tasaDesdePorcentaje("2")).toBe("0.02");
    expect(tasaDesdePorcentaje("0,9")).toBe("0.009");
    expect(tasaDesdePorcentaje("1.45 %")).toBe("0.0145");
  });
  it("lo que no es un porcentaje entre 0 y 100 no pasa", () => {
    for (const malo of ["", "0", "abc", "100", "1,2,3", "-1"]) expect(tasaDesdePorcentaje(malo), malo).toBeNull();
  });
});

describe("el alta del crédito", () => {
  const bien = { numero: " cr-4410-0326 ", banco: "900200001", sede: "11111111-1111-4111-8111-111111111111", valor: "60.000.000", tasa: "1,45", plazo: "36", desembolso: "2026-03-13" };

  it("lee los datos en centavos y la tasa como decimal", () => {
    expect(leerAltaDeCredito(bien)).toEqual({ ok: true, alta: { numero: "CR-4410-0326", banco: "900200001", sede: bien.sede, valorCentavos: 6_000_000_000n, tasaMensual: "0.0145", plazo: 36, desembolso: "2026-03-13" } });
  });

  it("cada dato malo dice qué corregir", () => {
    const error = (cambio: Partial<typeof bien>): string => {
      const r = leerAltaDeCredito({ ...bien, ...cambio });
      return r.ok ? "" : r.error;
    };
    expect(error({ numero: "" })).toContain("número del crédito");
    expect(error({ banco: "banco" })).toContain("NIT");
    expect(error({ sede: "" })).toContain("sede");
    expect(error({ valor: "0" })).toContain("valor");
    expect(error({ valor: "12,5" })).toContain("valor");
    expect(error({ tasa: "" })).toContain("tasa");
    expect(error({ plazo: "0" })).toContain("cuotas");
    expect(error({ plazo: "3,5" })).toContain("cuotas");
    expect(error({ desembolso: "13/03/2026" })).toContain("fecha");
    expect(error({ desembolso: "2026-02-30" })).toContain("fecha");
  });
});
