// R11 · N9 y DR-16: el mes de trabajo y los meses agrupados por trimestre, con el cambio de año. Sin base.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fechaHoraLarga, grupoDelMes, mesDeTrabajo, mesElegido, selectorDeMeses, toquesHasta, trimestreDe, trimestresDelAnio } from "./calendario";

const CATORCE = ["2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];

describe("el mes de trabajo", () => {
  it("es el mes anterior al de hoy: el que se está cerrando", () => {
    expect(mesDeTrabajo("2026-11-10")).toBe("2026-10");
    expect(mesDeTrabajo("2027-01-10")).toBe("2026-12");
  });
  it("el trimestre de un mes", () => {
    expect(trimestreDe("2026-10")).toBe(4);
    expect(trimestreDe("2026-07")).toBe(3);
    expect(trimestreDe("2026-01")).toBe(1);
  });
});

describe("el selector de meses (DR-16)", () => {
  const s = selectorDeMeses("2026-11-10", CATORCE);

  it("el trimestre del mes de trabajo va como botones: octubre en cierre, noviembre en curso, diciembre todavía no", () => {
    expect(s.botones).toEqual([
      { periodo: "2026-10", nota: "en cierre", activo: true },
      { periodo: "2026-11", nota: "en curso", activo: true },
      { periodo: "2026-12", nota: "todavía no empieza", activo: false },
    ]);
  });

  it("los trimestres anteriores del mismo año van agrupados, cada uno con sus tres meses", () => {
    expect(s.trimestres.map((t) => t.etiqueta)).toEqual(["T1 2026", "T2 2026", "T3 2026"]);
    expect(s.trimestres.map((t) => t.corta)).toEqual(["T1", "T2", "T3"]);
    expect(s.trimestres[2]?.meses.map((m) => m.periodo)).toEqual(["2026-07", "2026-08", "2026-09"]);
    expect(s.trimestres.every((t) => t.meses.every((m) => m.activo))).toBe(true);
  });

  it("los años anteriores van en un botón por año, con sus trimestres; un mes sin datos sale inactivo", () => {
    expect(s.anios.map((a) => a.anio)).toEqual([2025]);
    const t3 = s.anios[0]?.trimestres.find((t) => t.numero === 3);
    expect(t3?.meses).toEqual([
      { periodo: "2025-07", activo: false },
      { periodo: "2025-08", activo: false },
      { periodo: "2025-09", activo: true },
    ]);
    expect(s.anios[0]?.trimestres.map((t) => t.numero)).toEqual([3, 4]);
    expect(s.antes).toEqual([]);
  });

  it("cambio de año: el 10 de enero el mes de trabajo es diciembre, y enero se suma como cuarto botón", () => {
    const enero = selectorDeMeses("2027-01-10", [...CATORCE, "2026-12", "2027-01"]);
    expect(enero.botones.map((b) => [b.periodo, b.nota])).toEqual([
      ["2026-10", ""], ["2026-11", ""], ["2026-12", "en cierre"], ["2027-01", "en curso"],
    ]);
    expect(enero.trimestres.map((t) => t.etiqueta)).toEqual(["T1 2026", "T2 2026", "T3 2026"]);
    expect(enero.anios.map((a) => a.anio)).toEqual([2025]);
  });

  it("con más de tres años anteriores, los más viejos van juntos en «Antes»", () => {
    const muchos = selectorDeMeses("2026-11-10", ["2021-05", "2022-01", "2023-03", "2024-02", "2025-09", "2026-10"]);
    expect(muchos.anios.map((a) => a.anio)).toEqual([2023, 2024, 2025]);
    expect(muchos.antes).toEqual([2021, 2022]);
  });
});

// R12 · lo que el selector necesita de más: el mes elegido desde la dirección, el grupo que lo contiene y los toques.
describe("el selector en la pantalla (R12)", () => {
  const s = selectorDeMeses("2026-11-10", CATORCE);

  it("el mes pedido vale si tiene datos o es un botón activo; si no, el mes de trabajo", () => {
    expect(mesElegido("2025-09", "2026-11-10", CATORCE)).toBe("2025-09");
    expect(mesElegido("2026-11", "2026-11-10", ["2026-10"])).toBe("2026-11");
    expect(mesElegido(undefined, "2026-11-10", CATORCE)).toBe("2026-10");
    expect(mesElegido("2026-12", "2026-11-10", CATORCE)).toBe("2026-10"); // todavía no empieza
    expect(mesElegido("2024-01", "2026-11-10", CATORCE)).toBe("2026-10"); // sin datos
    expect(mesElegido("octubre", "2026-11-10", CATORCE)).toBe("2026-10");
    expect(mesElegido(["2025-09"], "2026-11-10", CATORCE)).toBe("2026-10");
  });

  it("el grupo que contiene el mes elegido: ninguno si es un botón, el trimestre del año, o el año", () => {
    expect(grupoDelMes(s, "2026-10")).toBeNull();
    expect(grupoDelMes(s, "2026-08")).toBe("2026-T3");
    expect(grupoDelMes(s, "2025-09")).toBe("2025");
    const muchos = selectorDeMeses("2026-11-10", ["2021-05", "2022-01", "2023-03", "2024-02", "2025-09", "2026-10"]);
    expect(grupoDelMes(muchos, "2021-05")).toBe("antes");
  });

  it("los trimestres de un año de «Antes», con sus meses", () => {
    expect(trimestresDelAnio(2021, ["2021-05"]).map((t) => [t.numero, t.meses.map((m) => m.activo)])).toEqual([[2, [false, true, false]]]);
  });

  it("cualquier mes con datos queda a dos toques o menos; los del trimestre de trabajo, a uno", () => {
    for (const p of CATORCE) expect(toquesHasta(s, p), p).toBeLessThanOrEqual(2);
    expect(toquesHasta(s, "2026-10")).toBe(1);
    expect(toquesHasta(s, "2025-09")).toBe(2);
  });
});

// #42 (QA de T3): la hora larga termina en «a. m.» o «p. m.»; una plantilla que le pone otro punto deja «a. m..».
describe("la hora larga dentro de una frase", () => {
  it("termina en la abreviatura, con su punto", () => {
    expect(fechaHoraLarga("2026-11-28T09:24:00Z")).toBe("28 de noviembre de 2026, 4:24 a. m.");
  });
  it("ninguna pantalla le pone otro punto detrás («a. m..»)", () => {
    const archivos = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? archivos(join(dir, e.name)) : e.name.endsWith(".tsx") ? [join(dir, e.name)] : []));
    const conPunto = [...archivos("app"), ...archivos("components")].filter((f) => /fechaHoraLarga\((?:[^()]|\([^()]*\))*\)\}\./.test(readFileSync(f, "utf8")));
    expect(conPunto).toEqual([]);
  });
});
