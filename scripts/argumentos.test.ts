// R48 · Los argumentos de `pnpm capturas` (--solo, --presupuesto) y de scripts/capturas-maqueta.ts. Puras: sin aplicación.
import { describe, expect, it } from "vitest";
import { argumentoDe, clavesDeSolo, pasaElFiltro } from "./_argumentos";

const argv = (...a: string[]) => ["node", "scripts/capturas.ts", ...a];

describe("argumentos de las capturas", () => {
  it("lee el valor de una opción, o nada", () => {
    expect(argumentoDe(argv("http://localhost:3001", "--salida", "x/y"), "--salida")).toBe("x/y");
    expect(argumentoDe(argv("--salida"), "--salida")).toBeUndefined();
    expect(argumentoDe(argv("--salida", "--presupuesto"), "--salida")).toBeUndefined();
    expect(argumentoDe(argv(), "--salida")).toBeUndefined();
  });

  it("--solo: claves separadas por coma, sin espacios ni vacías; sin --solo, null", () => {
    expect(clavesDeSolo(argv("--solo", "panel, cierre,,duena-bandeja"))).toEqual(["panel", "cierre", "duena-bandeja"]);
    expect(clavesDeSolo(argv("--solo=panel,cierre"))).toEqual(["panel", "cierre"]);
    expect(clavesDeSolo(argv("--presupuesto"))).toBeNull();
    expect(() => clavesDeSolo(argv("--solo"))).toThrow(/--solo/);
  });

  it("una pantalla pasa el filtro por su clave, por persona-clave o por la persona entera", () => {
    expect(pasaElFiltro(null, "duena", "panel")).toBe(true);
    expect(pasaElFiltro(["panel"], "duena", "panel")).toBe(true);
    expect(pasaElFiltro(["duena-bandeja"], "auxiliar", "bandeja")).toBe(false);
    expect(pasaElFiltro(["duena-bandeja"], "duena", "bandeja")).toBe(true);
    expect(pasaElFiltro(["contador"], "contador", "salida")).toBe(true);
    expect(pasaElFiltro(["cierre"], "duena", "panel")).toBe(false);
  });
});
