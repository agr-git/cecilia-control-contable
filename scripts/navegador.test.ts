// A230 · El espacio de más después de la «t» y la «f» en las capturas (encargo del 01/12/2026, pedido de Alejo).
// Causa: Chromium sin pantalla en Linux redondea el avance de cada letra a un píxel entero (la «t» de Figtree, de
// 6,2 px, se dibuja con 7). No es de la aplicación: un navegador de verdad (teléfono, Mac, Windows) ubica las
// letras con fracciones. Con `--font-render-hinting=none` el Chromium de las capturas también lo hace.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { chromium } from "@playwright/test";
import { describe, expect, it } from "vitest";
import { ARGUMENTOS_DE_LA_LETRA, lanzarNavegador } from "./_navegador";

// Todo lo que dibuja una imagen o un video de la aplicación o de la maqueta.
const LANZADORES = ["scripts/capturas.ts", "scripts/capturas-maqueta.ts", "scripts/manual.ts", "videos/grabar/comun.ts", "videos/grabar/explorar.ts"];

describe("A230 · la letra de las capturas y los videos, sin el redondeo de Chromium sin pantalla", () => {
  it("el navegador compartido se lanza sin el ajuste de la letra a la rejilla", () => {
    expect(ARGUMENTOS_DE_LA_LETRA).toContain("--font-render-hinting=none");
  });

  it.each(LANZADORES)("%s lanza el navegador con lanzarNavegador, no con chromium.launch", (archivo) => {
    const codigo = readFileSync(archivo, "utf8");
    expect(codigo).toMatch(/lanzarNavegador\(/);
    expect(codigo).not.toMatch(/chromium\.launch\(/);
  });

  // Necesita el Chromium de Playwright instalado (no lo trae un clon recién instalado) y una letra web: el redondeo
  // no pasa con la letra del sistema, sí con una cargada por @font-face, como las de next/font. Sirve la Geist que
  // trae next.
  const hayChromium = (() => {
    try {
      return existsSync(chromium.executablePath());
    } catch {
      return false;
    }
  })();
  const letraWeb = join(dirname(createRequire(import.meta.url).resolve("next/package.json")), "dist/next-devtools/server/font/geist-latin.woff2");

  it.skipIf(!hayChromium || !existsSync(letraWeb))("con el navegador compartido, las letras quedan en posiciones con fracciones, como en un navegador de verdad", async () => {
    const navegador = await lanzarNavegador();
    try {
      const pagina = await navegador.newPage();
      const datos = readFileSync(letraWeb).toString("base64");
      await pagina.setContent(
        `<style>@font-face { font-family: Web; src: url(data:font/woff2;base64,${datos}) format("woff2"); font-weight: 100 900 }</style>` +
          `<p style="font: 600 16px Web; white-space: nowrap">Autorizar 1 nómina de octubre · World Office · Soportes</p>`,
      );
      await pagina.evaluate(() => document.fonts.ready);
      const posiciones = await pagina.evaluate(() => {
        const nodo = document.querySelector("p")!.firstChild as Text;
        const xs: number[] = [];
        for (let i = 0; i < nodo.length; i++) {
          const rango = document.createRange();
          rango.setStart(nodo, i);
          rango.setEnd(nodo, i + 1);
          xs.push(rango.getBoundingClientRect().left);
        }
        return xs;
      });
      const conFraccion = posiciones.filter((x) => Math.abs(x - Math.round(x)) > 0.01);
      // Con el ajuste a la rejilla (el defecto), todas caen en un píxel entero.
      expect(conFraccion.length).toBeGreaterThan(posiciones.length / 2);
    } finally {
      await navegador.close();
    }
  });
});
