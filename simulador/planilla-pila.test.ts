// R39 · Las planillas PILA ficticias de octubre de 2026: deterministas, iguales a las de docs/pruebas/planillas/,
// legibles por el motor y con las dos diferencias a propósito solo en Cable. Sin base.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cruzarPlanilla, leerPlanilla } from "../motores/nomina/pila";
import { generarMes } from "./index";
import { nominaDeOctubre, planillasDeOctubre } from "./planilla-pila";

const mes = generarMes();
const planillas = planillasDeOctubre(mes);
const nomina = nominaDeOctubre(mes);

describe("las planillas PILA de octubre", () => {
  it("son tres, una por sede, y deterministas", () => {
    expect(planillas.map((p) => [p.sede, p.nombreArchivo])).toEqual([
      ["centro", "planilla-pila-centro-2026-10.csv"],
      ["cable", "planilla-pila-cable-2026-10.csv"],
      ["circunvalar", "planilla-pila-circunvalar-2026-10.csv"],
    ]);
    expect(planillasDeOctubre(generarMes())).toEqual(planillas);
  });

  it("los archivos de docs/pruebas/planillas son exactamente los que se generan", () => {
    for (const p of planillas) expect(readFileSync(join("docs/pruebas/planillas", p.nombreArchivo), "utf8")).toBe(p.contenido);
  });

  it("el motor las lee sin error", () => {
    for (const p of planillas) {
      const leida = leerPlanilla(p.contenido, "2026-10");
      expect(leida.ok, p.sede).toBe(true);
    }
  });

  it("Centro y Circunvalar cuadran; Cable no cuadra en la cocinera (IBC sin extras) y en la última persona (falta)", () => {
    for (const p of planillas) {
      const leida = leerPlanilla(p.contenido, "2026-10");
      if (!leida.ok) throw new Error(leida.motivo);
      const deLaSede = nomina.find((n) => n.sede === p.sede);
      if (!deLaSede) throw new Error(`sin nómina de ${p.sede}`);
      const cruce = cruzarPlanilla(leida.filas, deLaSede.personas, deLaSede.parametros, "2026-10");
      if (p.sede !== "cable") {
        expect(cruce.cuadra, p.sede).toBe(true);
        expect(p.diferencias).toEqual([]);
        continue;
      }
      expect(cruce.cuadra).toBe(false);
      expect(cruce.personasQueNoCuadran).toBe(2);
      const cocinera = deLaSede.personas[1];
      const ultima = deLaSede.personas.at(-1);
      if (!cocinera || !ultima) throw new Error("Cable sin personas");
      expect(cocinera.extras).toBeGreaterThan(0n);
      const deLaCocinera = cruce.diferencias.filter((d) => d.identificacion === cocinera.identificacion);
      expect(deLaCocinera.map((d) => [d.subsistema, d.motivo])).toEqual([["pension", "ibc"], ["salud", "ibc"], ["riesgos", "ibc"], ["caja", "ibc"], ["sena", "ibc"], ["icbf", "ibc"]].filter(([s]) => deLaCocinera.some((d) => d.subsistema === s)));
      for (const s of ["pension", "salud", "riesgos", "caja"]) {
        const d = deLaCocinera.find((x) => x.subsistema === s);
        expect(d?.motivo, s).toBe("ibc");
        expect(d?.razon).toContain("no suma las horas extra");
        expect(d?.ibcPlanilla).toBeLessThan(d?.ibcCalculado ?? 0n);
      }
      const deLaUltima = cruce.diferencias.filter((d) => d.identificacion === ultima.identificacion);
      expect(deLaUltima.map((d) => [d.subsistema, d.motivo])).toEqual([[null, "falta"]]);
      expect(new Set(cruce.diferencias.map((d) => d.identificacion))).toEqual(new Set([cocinera.identificacion, ultima.identificacion]));
      expect(p.diferencias).toHaveLength(2);
    }
  });
});
