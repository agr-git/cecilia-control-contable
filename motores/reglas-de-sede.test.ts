import { describe, expect, it } from "vitest";
import { reglasDeSede } from "./lectura";
import type { ReglaEntrada } from "./tipos";

const regla = (id: string, condicion: Record<string, unknown>): ReglaEntrada => ({ id, modulo: "compras", condicion, resultado: { cuenta: "613505" }, confirmaciones: 0 });

describe("reglas propias de una sede", () => {
  const general = regla("general", { proveedor: "900100001" });
  const deCentro = regla("centro", { proveedor: "900100001", sede: "s-centro" });
  const deNorte = regla("norte", { proveedor: "900100001", sede: "s-norte" });

  it("una regla sin sede vale para todas; una con sede, solo para la suya", () => {
    expect(reglasDeSede([general, deCentro, deNorte], "s-cable").map((r) => r.id)).toEqual(["general"]);
    expect(reglasDeSede([general, deCentro, deNorte], "s-norte").map((r) => r.id)).toEqual(["norte", "general"]);
  });

  it("la regla propia de la sede va antes que la general, llegue en el orden que llegue", () => {
    expect(reglasDeSede([general, deCentro], "s-centro").map((r) => r.id)).toEqual(["centro", "general"]);
    expect(reglasDeSede([deCentro, general], "s-centro").map((r) => r.id)).toEqual(["centro", "general"]);
  });

  it("sin reglas de sede no cambia nada: el mismo orden de siempre", () => {
    const otra = regla("otra", { proveedor: "900100002" });
    expect(reglasDeSede([general, otra], "s-centro")).toEqual([general, otra]);
    expect(reglasDeSede([regla("nula", { proveedor: "x", sede: null })], "s-centro")).toHaveLength(1);
  });
});
