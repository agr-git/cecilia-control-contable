// R43 · La exportación de prueba del escritorio (`pnpm migracion:exportar`): determinista, con las columnas de R23
// (docs/migracion/formatos-world-office.md, «El contrato del archivo de carga»), ficticia y dicho en su encabezado, y
// con los saldos iniciales de la nube que traen tres diferencias sembradas a propósito. No toca la base.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COLUMNAS_MOVIMIENTO, COLUMNAS_PARTIDAS, COLUMNAS_SALDOS, leerMovimiento, leerSaldos } from "../nucleo/historico";
import { archivosDeLaExportacion, CUENTA_RECLASIFICADA } from "./historico";
import { generarMes } from "./index";

// La historia del demo: la misma semilla de la siembra.
const generar = () => generarMes().exportacionDelEscritorio;

describe("la exportación de prueba del escritorio (R43)", () => {
  it("es determinista: dos corridas dan los mismos cuatro archivos, byte por byte", () => {
    const a = archivosDeLaExportacion(generar());
    const b = archivosDeLaExportacion(generar());
    expect(a.map((x) => x.nombre)).toEqual(["movimiento.csv", "saldos-al-corte.csv", "partidas-abiertas.csv", "saldos-iniciales-nube.csv"]);
    expect(a).toEqual(b);
  });

  it("cada archivo dice en su encabezado que es ficticio y trae las columnas de R23", () => {
    const columnas = [COLUMNAS_MOVIMIENTO, COLUMNAS_SALDOS, COLUMNAS_PARTIDAS, COLUMNAS_SALDOS];
    archivosDeLaExportacion(generar()).forEach((archivo, k) => {
      const [comentario, encabezado] = archivo.contenido.split("\n");
      expect(comentario, archivo.nombre).toMatch(/^# Exportación de prueba, ficticia/);
      expect(encabezado?.split(";"), archivo.nombre).toEqual([...(columnas[k] ?? [])]);
    });
  });

  it("el movimiento es el del demo y se lee entero, sin problemas; le falta el egreso que no se exportó", () => {
    const h = generar();
    const leido = leerMovimiento(h.movimiento);
    if (!leido.legible) throw new Error(leido.motivo);
    expect(leido.rechazados).toEqual([]);
    expect(leido.renglones).toBeLessThanOrEqual(20_000);
    const { egresoNoExportado } = h.sembradas;
    expect(egresoNoExportado.fecha.slice(0, 4)).toBe("2025");
    const numeros = leido.documentos.filter((d) => d.tipo_documento === "CE").map((d) => Number(d.numero));
    expect(numeros).not.toContain(Number(egresoNoExportado.numero));
    expect(numeros).toContain(Number(egresoNoExportado.numero) - 1);
    expect(numeros).toContain(Number(egresoNoExportado.numero) + 1);
  });

  it("los saldos iniciales de la nube se leen con el contrato de R23 y suman cero, como todo balance", () => {
    const h = generar();
    const nube = leerSaldos(h.saldosNube);
    if (!nube.legible) throw new Error(nube.motivo);
    expect(new Set(nube.saldos.map((s) => s.corte))).toEqual(new Set(["2026-09-30"]));
    expect(nube.saldos.reduce((s, x) => s + x.saldo, 0n)).toBe(0n);
    expect(nube.saldos.every((s) => s.saldo !== 0n)).toBe(true);
    // Las dos diferencias de la nube: el tercero con otro NIT y la cuenta reclasificada.
    const { terceroConOtroNit } = h.sembradas;
    expect(terceroConOtroNit.nitEnLaNube).toBe(`${terceroConOtroNit.nit}4`); // el NIT con su dígito de verificación
    expect(nube.saldos.some((s) => s.tercero_nit === terceroConOtroNit.nit)).toBe(false);
    expect(nube.saldos.some((s) => s.tercero_nit === terceroConOtroNit.nitEnLaNube)).toBe(true);
    expect(nube.saldos.some((s) => s.cuenta === CUENTA_RECLASIFICADA.de)).toBe(false);
    expect(nube.saldos.some((s) => s.cuenta === CUENTA_RECLASIFICADA.a)).toBe(true);
  });

  it("solo usa datos ficticios: correos .test y NIT de la siembra", () => {
    for (const archivo of archivosDeLaExportacion(generar())) expect(archivo.contenido).not.toMatch(/@(?!\w+\.test)/);
  });

  it("el comando está en package.json y en la tabla de comandos de CLAUDE.md, y escribe lo mismo que está en docs/pruebas/migracion/", () => {
    expect(JSON.parse(readFileSync("package.json", "utf8")).scripts["migracion:exportar"]).toBe("tsx scripts/migracion-exportar.ts");
    for (const archivo of archivosDeLaExportacion(generar())) expect(readFileSync(`docs/pruebas/migracion/${archivo.nombre}`, "utf8"), archivo.nombre).toBe(archivo.contenido);
  });
});
