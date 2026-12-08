// R44 · `pnpm manual`: entra con cada rol, toma las capturas de sus pantallas y escribe un PDF por rol. Con la
// aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run scripts/manual.test.ts
// Escribe en una carpeta temporal y la borra al terminar. Sin URL_APP (o sin ENTORNO=pruebas) queda saltada.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { config } from "dotenv";
import { afterAll, describe, expect, it } from "vitest";
import { MANUAL } from "../nucleo/ayuda";
import { ARCHIVO_DEL_MANUAL, escribirManuales, paginasDelPdf } from "./manual";

const URL_APP = process.env.URL_APP ?? "";
const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

describe("pnpm manual, sin la aplicación", () => {
  it("cuenta las páginas de un PDF y nombra un archivo por rol", () => {
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Pages /Count 2 >>\n2 0 obj << /Type /Page >>\n3 0 obj << /Type /Page >>\n");
    expect(paginasDelPdf(pdf)).toBe(2);
    expect(Object.values(ARCHIVO_DEL_MANUAL)).toEqual(["manual-duena.pdf", "manual-contador.pdf", "manual-auxiliar-contable.pdf", "manual-sede.pdf"]);
  });
});

describe.skipIf(!activa)("pnpm manual contra la aplicación (R44)", () => {
  const salida = mkdtempSync(join(tmpdir(), "manual-r44-"));
  afterAll(() => rmSync(salida, { recursive: true, force: true }));

  it(
    "escribe cuatro PDF de más de una página, con las capturas reales de cada rol",
    async () => {
      config({ path: ".env.local", quiet: true });
      const escritos = await escribirManuales({ base: URL_APP, salida });
      expect(escritos.map((e) => e.rol)).toEqual(["dueno", "contador", "auxiliar", "colaborador"]);
      for (const e of escritos) {
        const pdf = readFileSync(e.archivo);
        expect(pdf.subarray(0, 5).toString(), e.rol).toBe("%PDF-");
        expect(paginasDelPdf(pdf), e.rol).toBeGreaterThan(1);
        expect(e.capturas, e.rol).toBeGreaterThanOrEqual(3);
        expect(e.titulo).toBe(MANUAL[e.rol].titulo);
      }
    },
    600_000,
  );
});
