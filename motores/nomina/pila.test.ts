// R39 · Casos dorados del cruce de la planilla PILA contra lo que calculó la nómina, resueltos a mano.
// AVISO: ningún contador validó estos cálculos (D78). El redondeo es el del Decreto 780 de 2016, art. 3.2.1.5,
// modificado por el Decreto 1990 de 2016: el IBC al peso superior y cada aporte al múltiplo de 100 superior.
// La exoneración es la del Estatuto Tributario, art. 114-1: salud del empleador, SENA e ICBF, para quien devenga menos
// de 10 salarios mínimos.
import { describe, expect, it } from "vitest";
import { centavos, dePesos, type Centavos } from "../../nucleo/dinero";
import type { ParametroEntrada } from "../tipos";
import type { PersonaDelMes } from "./prestaciones";
import { COLUMNAS_DE_LA_PLANILLA, calcularAportes, cruzarPlanilla, leerPlanilla } from "./pila";

const p = (clave: string, valor: string, unidad: string): ParametroEntrada => ({ clave, valor, unidad, vigente_desde: "2026-01-01", estado: "supuesto", fuente: `Norma de ${clave}` });
const PARAMETROS: ParametroEntrada[] = [
  p("nomina.salario_minimo", "1750905", "pesos"),
  p("nomina.salud_empleado", "0.04", "tasa"),
  p("nomina.pension_empleado", "0.04", "tasa"),
  p("nomina.pension_empleador", "0.12", "tasa"),
  p("nomina.exoneracion_salud_sena_icbf", "si", "texto"),
  p("nomina.exoneracion.tope_salarios_minimos", "10", "salarios_minimos"),
  p("nomina.salud_empleador", "0.085", "tasa"),
  p("nomina.sena", "0.02", "tasa"),
  p("nomina.icbf", "0.03", "tasa"),
  p("nomina.riesgos_laborales", "0.01044", "tasa"),
  p("nomina.caja_compensacion", "0.04", "tasa"),
];

const persona = (identificacion: string, nombre: string, sueldo: Centavos, extras: Centavos = dePesos(0n), dias = 3000n): PersonaDelMes => ({
  identificacion, nombre, ingreso: "2024-01-15", dias, sueldo, extras, auxilio: dePesos(0n), provision: { prima: dePesos(0n), cesantias: dePesos(0n), intereses: dePesos(0n) },
});

// Una fila de la planilla, con los valores en pesos (como los escribe el operador).
interface Fila {
  doc: string; apellido: string; nombre: string; dias?: number; salario: number; ibc: number;
  pension: [string, number]; salud: [string, number]; riesgos: [string, number]; caja: [string, number]; sena?: [string, number]; icbf?: [string, number]; exonerado?: "S" | "N"; periodo?: string;
}
const fila = (f: Fila): string => {
  const d = f.dias ?? 30;
  const sena = f.sena ?? ["0.00000", 0];
  const icbf = f.icbf ?? ["0.00000", 0];
  return [f.periodo ?? "2026-10", "CC", f.doc, f.apellido, f.nombre, d, d, d, d, f.salario, f.ibc, f.ibc, f.ibc, f.ibc,
    f.pension[0], f.pension[1], f.salud[0], f.salud[1], f.riesgos[0], f.riesgos[1], f.caja[0], f.caja[1], sena[0], sena[1], icbf[0], icbf[1], f.exonerado ?? "S"].join(",");
};
const planilla = (...filas: string[]): string => [COLUMNAS_DE_LA_PLANILLA.join(","), ...filas].join("\n") + "\n";

// Dos millones, treinta días, exonerado: pensión 16 % = 320.000; salud 4 % = 80.000; riesgos 1,044 % = 20.880 → 20.900
// (múltiplo de 100 superior); caja 4 % = 80.000.
const ANA = persona("1000000001", "Ana Ríos", dePesos(2_000_000n));
const FILA_ANA: Fila = { doc: "1000000001", apellido: "Ríos", nombre: "Ana", salario: 2_000_000, ibc: 2_000_000, pension: ["0.16000", 320_000], salud: ["0.04000", 80_000], riesgos: ["0.01044", 20_900], caja: ["0.04000", 80_000] };
// El mínimo: pensión 280.144,80 → 280.200; salud 70.036,20 → 70.100; riesgos 18.279,45 → 18.300; caja 70.100.
const BETO = persona("1000000002", "Beto Gil", dePesos(1_750_905n));
const FILA_BETO: Fila = { doc: "1000000002", apellido: "Gil", nombre: "Beto", salario: 1_750_905, ibc: 1_750_905, pension: ["0.16000", 280_200], salud: ["0.04000", 70_100], riesgos: ["0.01044", 18_300], caja: ["0.04000", 70_100] };

describe("leer la planilla (R39)", () => {
  it("lee la planilla reducida, con su periodo y una fila por persona", () => {
    const leida = leerPlanilla(planilla(fila(FILA_ANA), fila(FILA_BETO)), "2026-10");
    expect(leida.ok).toBe(true);
    if (!leida.ok) return;
    expect(leida.filas.map((f) => f.identificacion)).toEqual(["1000000001", "1000000002"]);
    expect(leida.filas[0]?.nombre).toBe("Ana Ríos");
    expect(leida.filas[1]?.subsistemas.riesgos).toEqual({ dias: 30, ibc: dePesos(1_750_905n), tarifa: "0.01044", aporte: dePesos(18_300n) });
  });

  it("un archivo con error dice el renglón y por qué", () => {
    const sinColumna = leerPlanilla("periodo,numero_documento\n2026-10,1\n", "2026-10");
    expect(sinColumna).toMatchObject({ ok: false, renglon: null });
    if (!sinColumna.ok) expect(sinColumna.motivo).toMatch(/falta.*tipo_documento/);

    const malo = leerPlanilla(planilla(fila(FILA_ANA), fila({ ...FILA_BETO, ibc: -5 })), "2026-10");
    expect(malo).toMatchObject({ ok: false, renglon: 3 });
    if (!malo.ok) expect(malo.motivo).toMatch(/ibc_pension/);

    const repetida = leerPlanilla(planilla(fila(FILA_ANA), fila(FILA_ANA)), "2026-10");
    expect(repetida).toMatchObject({ ok: false, renglon: 3 });
    if (!repetida.ok) expect(repetida.motivo).toMatch(/dos veces/);

    const otroMes = leerPlanilla(planilla(fila({ ...FILA_ANA, periodo: "2026-09" })), "2026-10");
    expect(otroMes).toMatchObject({ ok: false, renglon: 2 });
    if (!otroMes.ok) expect(otroMes.motivo).toMatch(/2026-09/);

    expect(leerPlanilla(planilla(), "2026-10")).toMatchObject({ ok: false, motivo: expect.stringMatching(/no trae ninguna persona/) });
  });
});

describe("lo que se espera en la planilla, con el redondeo de la PILA (R39)", () => {
  it("redondeo: el IBC al peso superior y cada aporte al múltiplo de 100 superior", () => {
    const beto = calcularAportes(BETO, PARAMETROS, "2026-10-31");
    expect(beto.subsistemas.pension).toMatchObject({ ibc: dePesos(1_750_905n), tarifa: "0.16", aporte: dePesos(280_200n) });
    expect(beto.subsistemas.salud.aporte).toBe(dePesos(70_100n));
    expect(beto.subsistemas.riesgos.aporte).toBe(dePesos(18_300n));
    expect(beto.subsistemas.caja.aporte).toBe(dePesos(70_100n));
    expect(beto.subsistemas.sena.aporte).toBe(dePesos(0n));
    expect(beto.exonerado).toBe(true);
    // Quince días del mínimo: 875.452,50 → IBC 875.453; pensión 140.072,48 → 140.100.
    const medio = calcularAportes(persona("3", "Medio Mes", centavos(87_545_250n), dePesos(0n), 1500n), PARAMETROS, "2026-10-31");
    expect(medio.subsistemas.pension).toMatchObject({ dias: 15, ibc: dePesos(875_453n), aporte: dePesos(140_100n) });
  });

  it("la exoneración por encima del tope: con 10 salarios mínimos o más paga salud del empleador, SENA e ICBF", () => {
    // 18.000.000 > 10 × 1.750.905 = 17.509.050: salud 12,5 % = 2.250.000; SENA 2 % = 360.000; ICBF 3 % = 540.000.
    const alto = calcularAportes(persona("4", "Gerente Alto", dePesos(18_000_000n)), PARAMETROS, "2026-10-31");
    expect(alto.exonerado).toBe(false);
    expect(alto.subsistemas.salud).toMatchObject({ tarifa: "0.125", aporte: dePesos(2_250_000n) });
    expect(alto.subsistemas.sena).toMatchObject({ tarifa: "0.02", aporte: dePesos(360_000n) });
    expect(alto.subsistemas.icbf).toMatchObject({ tarifa: "0.03", aporte: dePesos(540_000n) });
    // Justo en el tope (17.509.050) ya no se exonera: «menos de diez».
    expect(calcularAportes(persona("5", "En El Tope", dePesos(17_509_050n)), PARAMETROS, "2026-10-31").exonerado).toBe(false);
    expect(calcularAportes(persona("6", "Bajo El Tope", dePesos(17_509_049n)), PARAMETROS, "2026-10-31").exonerado).toBe(true);
  });
});

describe("el cruce, persona por persona y subsistema por subsistema (R39)", () => {
  it("planilla que cuadra: el redondeo de la PILA no es una diferencia", () => {
    const cruce = cruzarPlanilla(leer(planilla(fila(FILA_ANA), fila(FILA_BETO))), [ANA, BETO], PARAMETROS, "2026-10");
    expect(cruce.cuadra).toBe(true);
    expect(cruce.diferencias).toEqual([]);
    expect(cruce.filas).toHaveLength(12); // dos personas por seis subsistemas
    expect(cruce.filas.every((f) => f.cuadra)).toBe(true);
    expect(cruce.personasQueNoCuadran).toBe(0);
  });

  it("IBC menor: la planilla no suma las horas extra; cada subsistema dice su diferencia", () => {
    const conExtras = persona("1000000001", "Ana Ríos", dePesos(2_000_000n), dePesos(100_000n)); // IBC 2.100.000
    const cruce = cruzarPlanilla(leer(planilla(fila(FILA_ANA), fila(FILA_BETO))), [conExtras, BETO], PARAMETROS, "2026-10");
    expect(cruce.cuadra).toBe(false);
    expect(cruce.personasQueNoCuadran).toBe(1);
    const pension = cruce.diferencias.find((d) => d.identificacion === "1000000001" && d.subsistema === "pension");
    expect(pension).toMatchObject({ motivo: "ibc", ibcPlanilla: dePesos(2_000_000n), ibcCalculado: dePesos(2_100_000n), aportePlanilla: dePesos(320_000n), aporteCalculado: dePesos(336_000n) });
    expect(pension?.razon).toMatch(/no suma las horas extra y recargos del mes \(\$ 100\.000\)/);
    expect(pension?.queHacer).toMatch(/operador/);
    // SENA e ICBF exonerados en las dos (aporte cero): su IBC no paga nada y no es una diferencia.
    expect(cruce.diferencias.map((d) => d.subsistema).sort()).toEqual(["caja", "pension", "riesgos", "salud"]);
  });

  it("persona que falta en la planilla, y la que sobra", () => {
    const carla = persona("1000000009", "Carla Mejía", dePesos(1_800_000n));
    const cruce = cruzarPlanilla(leer(planilla(fila(FILA_ANA), fila({ ...FILA_BETO, doc: "1000000077" }))), [ANA, BETO, carla], PARAMETROS, "2026-10");
    expect(cruce.cuadra).toBe(false);
    const falta = cruce.diferencias.filter((d) => d.motivo === "falta");
    expect(falta.map((d) => d.identificacion)).toEqual(["1000000002", "1000000009"]);
    expect(falta[1]).toMatchObject({ subsistema: null, ibcPlanilla: null, ibcCalculado: dePesos(1_800_000n) });
    expect(falta[1]?.razon).toMatch(/no está en la planilla/);
    expect(falta[1]?.queHacer).toMatch(/planilla de corrección/);
    const sobra = cruce.diferencias.filter((d) => d.motivo === "sobra");
    expect(sobra).toHaveLength(1);
    expect(sobra[0]).toMatchObject({ identificacion: "1000000077", ibcCalculado: null });
    expect(sobra[0]?.queHacer).toMatch(/archivo de empleados|novedad/);
    expect(cruce.personasQueNoCuadran).toBe(3);
  });

  it("días distintos y tarifa de riesgo distinta", () => {
    const dias = cruzarPlanilla(leer(planilla(fila({ ...FILA_ANA, dias: 28 }), fila(FILA_BETO))), [ANA, BETO], PARAMETROS, "2026-10");
    expect(dias.diferencias.some((d) => d.motivo === "dias" && d.razon.includes("28 días") && d.razon.includes("30"))).toBe(true);

    // Clase III (2,436 %): 2.000.000 × 0,02436 = 48.720 → 48.800.
    const riesgo = cruzarPlanilla(leer(planilla(fila({ ...FILA_ANA, riesgos: ["0.02436", 48_800] }), fila(FILA_BETO))), [ANA, BETO], PARAMETROS, "2026-10");
    expect(riesgo.diferencias).toHaveLength(1);
    expect(riesgo.diferencias[0]).toMatchObject({ subsistema: "riesgos", motivo: "tarifa" });
    expect(riesgo.diferencias[0]?.razon).toMatch(/2,436 %.*1,044 %/);
    expect(riesgo.diferencias[0]?.queHacer).toMatch(/ARL|clase de riesgo/);
  });

  it("la exoneración: la planilla que no la aplica a quien gana menos del tope, y la que la aplica por encima", () => {
    // Ana sin exonerar en la planilla: salud 12,5 % = 250.000; SENA 40.000; ICBF 60.000.
    const sinExonerar = cruzarPlanilla(
      leer(planilla(fila({ ...FILA_ANA, salud: ["0.12500", 250_000], sena: ["0.02000", 40_000], icbf: ["0.03000", 60_000], exonerado: "N" }), fila(FILA_BETO))),
      [ANA, BETO], PARAMETROS, "2026-10");
    expect(sinExonerar.diferencias.map((d) => `${d.subsistema}:${d.motivo}`).sort()).toEqual(["icbf:exoneracion", "salud:exoneracion", "sena:exoneracion"]);
    expect(sinExonerar.diferencias[0]?.razon).toMatch(/no aplica la exoneración del art\. 114-1/);
    // La misma razón en los tres subsistemas, para que la pantalla la diga una vez.
    expect(new Set(sinExonerar.diferencias.map((d) => d.razon)).size).toBe(1);

    const alto = persona("1000000004", "Gerente Alto", dePesos(18_000_000n));
    const conExoneracion = cruzarPlanilla(
      leer(planilla(fila({ doc: "1000000004", apellido: "Alto", nombre: "Gerente", salario: 18_000_000, ibc: 18_000_000, pension: ["0.16000", 2_880_000], salud: ["0.04000", 720_000], riesgos: ["0.01044", 188_000], caja: ["0.04000", 720_000] }))),
      [alto], PARAMETROS, "2026-10");
    const salud = conExoneracion.diferencias.find((d) => d.subsistema === "salud");
    expect(salud).toMatchObject({ motivo: "exoneracion", aportePlanilla: dePesos(720_000n), aporteCalculado: dePesos(2_250_000n) });
    expect(salud?.razon).toMatch(/10 salarios mínimos o más/);
    expect(conExoneracion.diferencias.map((d) => d.subsistema).sort()).toEqual(["icbf", "salud", "sena"]);
  });

  it("es pura: el mismo cruce dos veces da lo mismo y no cambia la entrada", () => {
    const texto = planilla(fila(FILA_ANA), fila(FILA_BETO));
    const personas = [ANA, BETO];
    const copia = structuredClone(personas);
    expect(cruzarPlanilla(leer(texto), personas, PARAMETROS, "2026-10")).toEqual(cruzarPlanilla(leer(texto), personas, PARAMETROS, "2026-10"));
    expect(personas).toEqual(copia);
  });
});

function leer(texto: string) {
  const leida = leerPlanilla(texto, "2026-10");
  if (!leida.ok) throw new Error(leida.motivo);
  return leida.filas;
}

describe("la planilla como fuente de Nómina (R39)", () => {
  const SEDE = { id: "sede-cable", nombre: "Cable", centro_costo_wo: "CC-02", bodega_wo: "BOD-02", codigo_municipio: "17001" };
  const fuente = (contenido: string) => ({ id: "planilla-cable", sede_id: SEDE.id, modulo: "nomina", periodo: "2026-10", tipo: "planilla_pila", nombre: "planilla-pila-cable-2026-10.csv", formato: "csv" as const, contenido, ocurrencia: 1, cargada_en: "2026-11-05T15:00:00Z" });
  const procesar = async (contenido: string) => {
    const { procesarNomina } = await import("./motor");
    return procesarNomina({ fuentes: [fuente(contenido)], sedes: [SEDE], catalogo: [], reglas: [], parametros: PARAMETROS, existentes: [] });
  };

  it("Nómina declara la planilla PILA entre sus fuentes", async () => {
    const { nomina } = await import("./modulo");
    expect(nomina.fuentes.map((f) => f.tipo)).toContain("planilla_pila");
  });

  it("una planilla legible no propone nada ni pide atención: el cruce sale en «Seguridad social»", async () => {
    const r = await procesar(planilla(fila(FILA_ANA), fila(FILA_BETO)));
    expect(r.propuestas).toEqual([]);
    expect(r.excepciones).toEqual([]);
  });

  it("una planilla con error dice el renglón y por qué, y qué hacer", async () => {
    const r = await procesar(planilla(fila(FILA_ANA), fila({ ...FILA_BETO, ibc: -5 })));
    expect(r.excepciones).toHaveLength(1);
    expect(r.excepciones[0]).toMatchObject({ motivo: "fuente_ilegible", fuente_id: "planilla-cable" });
    expect(r.excepciones[0]?.detalle.razon).toMatch(/Renglón 3: ibc_pension/);
    expect(r.excepciones[0]?.siguiente_accion).toMatch(/planilla/);
  });
});
