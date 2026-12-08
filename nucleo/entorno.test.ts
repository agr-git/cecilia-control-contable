import { describe, expect, it } from "vitest";
import { exigirEntorno } from "./entorno";

describe("exigirEntorno", () => {
  it("falla si ENTORNO no está definido", () => {
    expect(() => exigirEntorno({})).toThrow(/ENTORNO/);
  });

  it("falla si ENTORNO está vacío", () => {
    expect(() => exigirEntorno({ ENTORNO: "" })).toThrow(/ENTORNO/);
  });

  it("falla con un valor distinto de pruebas y lo dice", () => {
    expect(() => exigirEntorno({ ENTORNO: "produccion" })).toThrow(/produccion/);
    expect(() => exigirEntorno({ ENTORNO: "produccion" })).toThrow(/pruebas/);
  });

  it("no acepta variantes de escritura", () => {
    expect(() => exigirEntorno({ ENTORNO: "Pruebas" })).toThrow();
    expect(() => exigirEntorno({ ENTORNO: " pruebas " })).toThrow();
  });

  it("devuelve pruebas cuando ENTORNO=pruebas", () => {
    expect(exigirEntorno({ ENTORNO: "pruebas" })).toBe("pruebas");
  });
});
