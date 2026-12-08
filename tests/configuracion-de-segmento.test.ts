// #69 · Con `cacheComponents: true` (next.config.ts), `next build` se detiene si una ruta exporta la configuración de
// segmento `dynamic`, `revalidate` o `fetchCache` (Next 16, guía «migrating-to-cache-components»). `next dev` no la
// revisa, así que la falla solo se veía al desplegar en Vercel. Esta prueba la ve sin compilar.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const raiz = fileURLToPath(new URL("..", import.meta.url));

function archivos(carpeta: string): string[] {
  return readdirSync(carpeta).flatMap((nombre) => {
    const ruta = join(carpeta, nombre);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return /\.(ts|tsx|js|jsx|mjs)$/.test(nombre) ? [ruta] : [];
  });
}

describe("configuración de segmento compatible con cacheComponents (#69)", () => {
  it("next.config.ts sigue con cacheComponents: true", () => {
    expect(readFileSync(join(raiz, "next.config.ts"), "utf8")).toMatch(/cacheComponents:\s*true/);
  });

  it("ningún archivo de app/ exporta dynamic, revalidate ni fetchCache", () => {
    const prohibida = /^\s*export\s+const\s+(dynamic|revalidate|fetchCache)\b/m;
    const conConfiguracion = archivos(join(raiz, "app"))
      .filter((ruta) => prohibida.test(readFileSync(ruta, "utf8")))
      .map((ruta) => relative(raiz, ruta));
    expect(conConfiguracion).toEqual([]);
  });
});
