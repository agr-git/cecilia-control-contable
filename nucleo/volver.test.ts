// R14 · S10: la sesión vencida vuelve a donde estaba, sin redirecciones abiertas. Casos dorados, sin red.
import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RUTAS_PROPIAS, volverSeguro } from "./volver";

describe("?volver= solo con rutas propias (S10)", () => {
  it("acepta una pantalla propia, con su búsqueda", () => {
    expect(volverSeguro("/accesos")).toBe("/accesos");
    expect(volverSeguro("/bandeja?vista=atencion")).toBe("/bandeja?vista=atencion");
    expect(volverSeguro("/documentos/7c1f2b0e-0000-4000-8000-000000000000")).toBe("/documentos/7c1f2b0e-0000-4000-8000-000000000000");
  });

  it("ignora lo que lleva a otro sitio", () => {
    for (const ajena of [
      "https://malo.test/accesos",
      "//malo.test/accesos",
      "/\\malo.test",
      "\\\\malo.test",
      "javascript:alert(1)",
      "/%2F%2Fmalo.test",
      " /accesos",
      "/accesos\n",
      "accesos",
      "",
    ]) {
      expect(volverSeguro(ajena), ajena).toBeNull();
    }
  });

  it("ignora rutas que no son de la aplicación, el ingreso y el enlace", () => {
    expect(volverSeguro("/desconocida")).toBeNull();
    expect(volverSeguro("/ingreso")).toBeNull();
    expect(volverSeguro("/entrar")).toBeNull();
    expect(volverSeguro("/api/doble-wo/x")).toBeNull();
    expect(volverSeguro("/accesos/../api/doble-wo")).toBeNull();
    expect(volverSeguro(undefined)).toBeNull();
    expect(volverSeguro(["/accesos"])).toBeNull();
  });

  it("la lista de rutas propias es la de app/(privado)", () => {
    const carpetas = readdirSync("app/(privado)", { withFileTypes: true })
      // #39: [...ruta] no es una ruta propia: atrapa lo que no existe para verlo dentro del marco.
      .filter((d) => d.isDirectory() && !d.name.startsWith("_") && !d.name.startsWith("["))
      .map((d) => d.name)
      .sort();
    expect([...RUTAS_PROPIAS].sort()).toEqual(carpetas);
  });
});
