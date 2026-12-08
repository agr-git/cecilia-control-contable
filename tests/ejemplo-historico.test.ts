// R42 · Los archivos de ejemplo que se descargan en /migracion (public/ejemplos/historico-movimiento.csv y, desde R43,
// saldos-iniciales-nube.csv) son los de la exportación de prueba con la semilla fija: si el simulador cambia,
// `pnpm ejemplos` los vuelve a escribir. No toca la base.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { leerMovimiento, leerSaldos } from "../nucleo/historico";
import { archivosDeLaExportacion } from "../simulador/historico";
import { generarMes } from "../simulador/index";

const exportacion = archivosDeLaExportacion(generarMes().exportacionDelEscritorio);
const de = (nombre: string): string => exportacion.find((a) => a.nombre === nombre)?.contenido ?? "";

describe("los archivos de ejemplo del histórico", () => {
  it("el movimiento es el de la exportación de prueba, se lee sin rechazos y no pasa de 20.000 renglones", () => {
    const enDisco = readFileSync("public/ejemplos/historico-movimiento.csv", "utf8");
    expect(enDisco).toBe(de("movimiento.csv"));
    expect(enDisco.startsWith("# Exportación de prueba, ficticia")).toBe(true);
    const leido = leerMovimiento(enDisco);
    if (!leido.legible) throw new Error(leido.motivo);
    expect(leido.rechazados).toEqual([]);
    expect(leido.renglones).toBeLessThanOrEqual(20_000);
    // Datos ficticios: ningún correo fuera del dominio .test ni un NIT que no sea de la siembra.
    expect(enDisco).not.toMatch(/@(?!\w+\.test)/);
  });

  it("los saldos iniciales de la nube son los de la exportación de prueba y se leen con el contrato de R23 (R43)", () => {
    const enDisco = readFileSync("public/ejemplos/saldos-iniciales-nube.csv", "utf8");
    expect(enDisco).toBe(de("saldos-iniciales-nube.csv"));
    const leido = leerSaldos(enDisco);
    expect(leido.legible && leido.saldos.length).toBeGreaterThan(10);
  });
});
