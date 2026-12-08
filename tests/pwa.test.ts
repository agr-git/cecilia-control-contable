// La plataforma instalable en el teléfono (R5, «Instalable y con cámara (PWA)»): lo que un navegador pide
// para ofrecer «Instalar» o «Agregar a la pantalla de inicio». Sin base ni red: lee archivos.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import { config } from "@/proxy";

const RAIZ = join(import.meta.dirname, "..");
const PUBLICO = join(RAIZ, "public");
const HEX = /^#[0-9a-fA-F]{6}$/;
const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Ancho y alto del encabezado IHDR, que en un PNG válido va justo después de la firma.
function medidasPng(ruta: string): { ancho: number; alto: number } {
  const datos = readFileSync(ruta);
  expect(datos.subarray(0, 8).equals(FIRMA_PNG), `${ruta} no tiene la firma PNG`).toBe(true);
  expect(datos.subarray(12, 16).toString("latin1")).toBe("IHDR");
  return { ancho: datos.readUInt32BE(16), alto: datos.readUInt32BE(20) };
}

describe("manifiesto de la aplicación", () => {
  const m = manifest();

  it("tiene nombre, nombre corto, inicio, alcance y se abre como aplicación", () => {
    expect(m.name).toBeTruthy();
    expect(m.short_name).toBeTruthy();
    expect(m.description).toBeTruthy();
    expect(m.start_url).toBe("/");
    expect(m.scope).toBe("/");
    expect(m.display).toBe("standalone");
    expect(m.lang).toBe("es-CO");
  });

  it("usa colores hex", () => {
    expect(m.theme_color).toMatch(HEX);
    expect(m.background_color).toMatch(HEX);
  });

  it.each([
    ["192x192", "any"],
    ["512x512", "any"],
    ["512x512", "maskable"],
  ])("trae un ícono PNG de %s con propósito %s que existe y mide eso", (tamano, proposito) => {
    const icono = (m.icons ?? []).find((i) => i.sizes === tamano && (i.purpose ?? "any") === proposito);
    expect(icono, `falta el ícono ${tamano} ${proposito}`).toBeDefined();
    expect(icono!.type).toBe("image/png");
    expect(icono!.src.startsWith("/")).toBe(true);
    const ruta = join(PUBLICO, icono!.src);
    expect(existsSync(ruta), `${icono!.src} no está en public/`).toBe(true);
    const lado = Number(tamano.split("x")[0]);
    expect(medidasPng(ruta)).toEqual({ ancho: lado, alto: lado });
  });
});

describe("service worker", () => {
  const ruta = join(PUBLICO, "sw.js");

  it("existe y atiende install, activate y fetch", () => {
    expect(existsSync(ruta)).toBe(true);
    const codigo = readFileSync(ruta, "utf8");
    for (const evento of ["install", "activate", "fetch"]) {
      expect(codigo).toMatch(new RegExp(`addEventListener\\(\\s*["']${evento}["']`));
    }
  });

  it("no guarda nada en caché: sin modo sin conexión", () => {
    expect(readFileSync(ruta, "utf8")).not.toMatch(/caches\./);
  });

  it("se registra desde el layout raíz", () => {
    const layout = readFileSync(join(RAIZ, "app", "layout.tsx"), "utf8");
    expect(layout).toMatch(/<RegistrarSw\s*\/>/);
  });
});

describe("el proxy deja pasar lo que se pide sin sesión", () => {
  // El matcher de Next es una expresión de path-to-regexp; esta tiene la forma «/(…)», que equivale a la
  // misma expresión regular anclada.
  const patrones = config.matcher.map((p) => new RegExp(`^${p}$`));
  const pasaPorElProxy = (ruta: string) => patrones.some((r) => r.test(ruta));

  it.each(["/manifest.webmanifest", "/sw.js", "/iconos/icono-192.png", "/iconos/icono-maskable-512.png"])(
    "%s no pasa por el proxy",
    (ruta) => {
      expect(pasaPorElProxy(ruta)).toBe(false);
    },
  );

  it("las páginas siguen pasando por el proxy", () => {
    expect(pasaPorElProxy("/mi-sede")).toBe(true);
    expect(pasaPorElProxy("/")).toBe(true);
  });
});
