// R9: el lector local de fotos, sin llave. Genera con Pillow recibos ficticios (tirilla de caja, recibo de caja menor y
// cuenta de cobro), con fuentes distintas, giro leve y ruido, y sus valores esperados; los lee con Tesseract y el
// análisis de nucleo/soportes/texto.ts, y mide el acierto por campo. Se salta si no hay Python con Pillow o Tesseract.
//   pnpm vitest run tests/lector-local.test.ts
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { lectorLocal, lectorLocalDisponible, NOMBRE_DEL_LECTOR_LOCAL } from "../lib/soportes/lector-local";
import { leerFoto } from "../lib/soportes/lectura";

const disponible = lectorLocalDisponible();
const CAMPOS = ["proveedor_identificacion", "numero", "fecha", "valor", "iva", "forma_pago"] as const;

interface Esperado { archivo: string; clase: string; datos: Partial<Record<(typeof CAMPOS)[number], string>> }

describe.skipIf(!disponible)("lector local de fotos, sin llave (R9)", () => {
  it("lee los recibos ficticios y su acierto por campo queda medido", async () => {
    const carpeta = mkdtempSync(join(tmpdir(), "recibos-ficticios-"));
    const generado = spawnSync("python3", ["-I", "scripts/ocr/generar.py", carpeta], { encoding: "utf8", timeout: 120_000 });
    expect(generado.status, generado.stderr).toBe(0);
    const esperados = JSON.parse(readFileSync(join(carpeta, "esperado.json"), "utf8")) as Esperado[];
    expect(esperados.length).toBeGreaterThanOrEqual(9);

    const aciertos = new Map<string, { bien: number; total: number }>();
    for (const e of esperados) {
      const base64 = readFileSync(join(carpeta, e.archivo)).toString("base64");
      const lectura = await leerFoto(lectorLocal(), [{ mime: "image/png", base64 }]);
      const datos: Record<string, unknown> = lectura.ok ? { ...lectura.datos } : {};
      if (lectura.ok) expect(lectura.modelo).toBe(NOMBRE_DEL_LECTOR_LOCAL);
      for (const campo of CAMPOS) {
        const esperado = e.datos[campo];
        if (esperado === undefined) continue;
        const cuenta = aciertos.get(campo) ?? { bien: 0, total: 0 };
        cuenta.total += 1;
        if (datos[campo] === esperado) cuenta.bien += 1;
        aciertos.set(campo, cuenta);
      }
    }
    const tabla = CAMPOS.map((c) => {
      const a = aciertos.get(c) ?? { bien: 0, total: 0 };
      return `${c}: ${a.bien} de ${a.total}`;
    });
    console.log(`Acierto del lector local por campo, sobre ${esperados.length} recibos ficticios: ${tabla.join("; ")}`);
    // Lo mínimo para que valga la pena mostrarlo: el total y el NIT se leen en al menos dos de cada tres.
    for (const campo of ["valor", "proveedor_identificacion"] as const) {
      const a = aciertos.get(campo) ?? { bien: 0, total: 1 };
      expect(a.bien / a.total, campo).toBeGreaterThanOrEqual(2 / 3);
    }
  }, 300_000);
});

describe("lector local sin Tesseract", () => {
  it("si falta, se dice no disponible y la lectura no se rompe", async () => {
    const sinTesseract = lectorLocal({ python: "python3-que-no-existe" });
    const lectura = await leerFoto(sinTesseract, [{ mime: "image/png", base64: "iVBORw0KGgo=" }]);
    expect(lectura.ok).toBe(false);
    expect(lectorLocalDisponible({ python: "python3-que-no-existe" })).toBe(false);
  });
});
