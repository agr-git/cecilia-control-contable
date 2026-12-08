// R3: ninguna pantalla dice que se emitió un evento ante la DIAN. La API de World Office no expone los eventos RADIAN
// (030, 032, 033): la plataforma solo sabe si la sede confirmó lo que llegó. Sin base: lee los textos del código que
// llegan a una pantalla (páginas, componentes, ayudas, límites, palabras) y los «Qué sigue» de las migraciones.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AYUDA } from "../nucleo/ayuda";
import { LIMITES } from "../nucleo/limites";

function archivos(carpeta: string, extension: RegExp): string[] {
  return readdirSync(carpeta).flatMap((nombre) => {
    const ruta = join(carpeta, nombre);
    return statSync(ruta).isDirectory() ? archivos(ruta, extension) : extension.test(nombre) ? [ruta] : [];
  });
}

// Afirmar un evento ante la DIAN: «se emitió el 032», «evento enviado», «acuse emitido», «recibo del bien transmitido».
const AFIRMA_UN_EVENTO = /(evento|acuse|032|030|033)[^.\n"`]{0,40}\b(emitid|enviad|transmitid|se emiti|se envi|quedó emitid)|\b(se emitió|emitimos|enviamos|transmitimos)\b[^.\n"`]{0,40}(evento|acuse|032|DIAN)/i;

describe("el recibo del bien no se presenta como un evento ante la DIAN (R3)", () => {
  it("ningún texto de pantalla afirma que se emitió un evento", () => {
    const fuentes = [...archivos("app", /\.tsx?$/), ...archivos("components", /\.tsx$/), "nucleo/ayuda.ts", "nucleo/limites.ts", "nucleo/palabras.ts", "lib/recibos.ts"];
    const hallados = fuentes.flatMap((ruta) => {
      const texto = readFileSync(ruta, "utf8");
      return [...texto.matchAll(new RegExp(AFIRMA_UN_EVENTO, "gi"))].map((m) => `${ruta}: ${m[0]}`);
    });
    expect(hallados).toEqual([]);
  });

  it("los «Qué sigue» del recibo en la base tampoco", () => {
    const migracion = readFileSync("supabase/migrations/97_recibo_del_bien.sql", "utf8");
    expect(migracion).toContain("sin_recibo_del_bien");
    expect(migracion.match(new RegExp(AFIRMA_UN_EVENTO, "gi")) ?? []).toEqual([]);
  });

  it("la ayuda de la sede y los límites dicen qué es el recibo y que el evento no lo ve la plataforma", () => {
    const sede = JSON.stringify(AYUDA.colaborador);
    expect(sede).toMatch(/Llegó todo/);
    const limites = JSON.stringify(LIMITES);
    expect(limites).toMatch(/recibo del bien/i);
    expect(limites).toMatch(/eventos? (RADIAN|ante la DIAN)/i);
  });
});
