// R38 · Casos dorados de las prestaciones liquidadas, resueltos a mano, al peso.
// AVISO: ningún contador validó estos cálculos (D78). La base es el promedio del periodo (sueldo, extras y auxilio de
// transporte para quien lo recibe) [S, corrección de Martina del 26/11]; año comercial de 360 días.
//   prima      = base promedio × días del semestre ÷ 360 (15 días por semestre, CST art. 306)
//   cesantías  = base promedio × días del año ÷ 360 (30 días por año, CST art. 249)
//   intereses  = cesantías × 12 % × días ÷ 360 (Ley 52 de 1975)
import { describe, expect, it } from "vitest";
import { centavos, dePesos, type Centavos } from "../../nucleo/dinero";
import type { EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../tipos";
import { procesarNomina } from "./motor";
import { liquidarPrestacion, mesesDeLaPrestacion, prestacionesQueTocan, propuestaDePrestacion, type MesLiquidado, type PersonaDelMes, type Prestacion } from "./prestaciones";

const CENTRO: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const p = (clave: string, valor: string, unidad: string, desde = "2025-01-01", fuente = "Supuesto"): ParametroEntrada => ({ clave, valor, unidad, vigente_desde: desde, estado: "supuesto", fuente });
const PARAMETROS: ParametroEntrada[] = [
  p("nomina.prima.dias_por_semestre", "15", "dias", "2025-01-01", "Código Sustantivo del Trabajo, art. 306"),
  p("nomina.prima.meses_de_pago", "06,12", "texto"),
  p("nomina.cesantias.dias_por_anio", "30", "dias", "2025-01-01", "Código Sustantivo del Trabajo, art. 249"),
  p("nomina.cesantias.consignar_hasta", "02-14", "texto", "2025-01-01", "Ley 50 de 1990, art. 99"),
  p("nomina.cesantias.meses_sin_variacion", "3", "meses", "2025-01-01", "Código Sustantivo del Trabajo, art. 253"), // D153
  p("nomina.intereses_cesantias.pagar_hasta", "01-31", "texto", "2025-01-01", "Ley 52 de 1975"),
  p("nomina.intereses_cesantias", "0.12", "tasa", "2025-01-01", "Ley 52 de 1975: 12 % anual"),
  p("nomina.prestaciones.divisor_dias", "360", "dias"),
  p("tercero.empresa", "900000001", "texto"),
  p("redondeo.modo", "mitad_arriba", "texto"),
  p("redondeo.multiplo", "100", "centavos"),
  ...([
    ["cesantias", "510530"], ["intereses_cesantias", "510533"], ["prima", "510536"],
    ["provision_cesantias", "261005"], ["provision_intereses", "261010"], ["provision_prima", "261020"],
    ["cesantias_por_pagar", "251010"], ["intereses_por_pagar", "251505"], ["prima_por_pagar", "252005"],
  ] as const).map(([clave, cuenta]) => p(`cuenta.nomina.${clave}`, cuenta, "cuenta")),
];

const $ = (pesos: number): Centavos => dePesos(BigInt(pesos));
const meses = (desde: string, n: number): string[] => Array.from({ length: n }, (_, k) => {
  const [a, m] = desde.split("-").map(Number) as [number, number];
  const total = a * 12 + (m - 1) + k;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
});
// Una persona en un mes, con la provisión que el comprobante del mes le hizo (8,33 % para prima y cesantías, y el
// 12 % de la cesantía del mes para los intereses, al peso).
const persona = (identificacion: string, nombre: string, ingreso: string, dias: number, sueldo: number, extras: number, auxilio: number, prov: number, provIntereses = 0): PersonaDelMes => ({
  identificacion, nombre, ingreso, dias: BigInt(dias * 100), sueldo: $(sueldo), extras: $(extras), auxilio: $(auxilio),
  provision: { prima: $(prov), cesantias: $(prov), intereses: $(provIntereses) },
});
const ANA = (dias = 30) => persona("1001", "Ana Ríos", "2024-03-01", dias, 4_000_000, 0, 0, 333_200, 39_984); // sin auxilio: gana más de dos mínimos
const BETO = (extras = 0, prov = 166_600) => persona("1002", "Beto Gil", "2024-03-01", 30, 1_750_905, extras, 249_095, prov); // con auxilio

// El segundo semestre de 2026: Ana y Beto todo el semestre (Beto con $ 100.000 de extras en octubre) y Caro, que entró
// el 16 de octubre.
const SEMESTRE: MesLiquidado[] = meses("2026-07", 6).map((periodo) => ({
  periodo,
  personas: [
    ANA(),
    periodo === "2026-10" ? BETO(100_000, 174_930) : BETO(),
    ...(periodo === "2026-10" ? [persona("1003", "Caro Paz", "2026-10-16", 15, 1_500_000, 0, 124_548, 135_325)] : []),
    ...(periodo > "2026-10" ? [persona("1003", "Caro Paz", "2026-10-16", 30, 3_000_000, 0, 249_095, 270_650)] : []),
  ],
}));

describe("en qué mes toca cada prestación y qué meses liquida", () => {
  it("la prima en junio y diciembre; los intereses en enero; las cesantías en febrero; octubre, ninguna", () => {
    expect(prestacionesQueTocan("2026-06", PARAMETROS)).toEqual(["prima"]);
    expect(prestacionesQueTocan("2026-12", PARAMETROS)).toEqual(["prima"]);
    expect(prestacionesQueTocan("2027-01", PARAMETROS)).toEqual(["intereses"]);
    expect(prestacionesQueTocan("2027-02", PARAMETROS)).toEqual(["cesantias"]);
    expect(prestacionesQueTocan("2026-10", PARAMETROS)).toEqual([]);
  });
  it("la prima, su semestre; las cesantías y los intereses, el año anterior", () => {
    expect(mesesDeLaPrestacion("prima", "2026-06")).toEqual(meses("2026-01", 6));
    expect(mesesDeLaPrestacion("prima", "2026-12")).toEqual(meses("2026-07", 6));
    expect(mesesDeLaPrestacion("cesantias", "2027-02")).toEqual(meses("2026-01", 12));
    expect(mesesDeLaPrestacion("intereses", "2027-01")).toEqual(meses("2026-01", 12));
  });
});

describe("la prima del segundo semestre de 2026", () => {
  const liq = liquidarPrestacion("prima", "2026-12", SEMESTRE, PARAMETROS);
  const de = (id: string) => liq.personas.find((x) => x.identificacion === id);

  it("quien no recibe auxilio: $ 4.000.000 × 180 ÷ 360 = $ 2.000.000; provisionado 6 × $ 333.200; diferencia $ 800", () => {
    expect(de("1001")).toMatchObject({ dias: 18_000n, base: $(4_000_000), valor: $(2_000_000), provisionado: $(1_999_200), diferencia: $(800) });
  });
  it("quien recibe auxilio lo lleva en la base, con las extras: $ 12.100.000 en el semestre → base $ 2.016.667 y prima $ 1.008.333", () => {
    // (6 × ($ 1.750.905 + $ 249.095) + $ 100.000) × 30 ÷ 180 = $ 2.016.666,67; × 180 ÷ 360 = $ 1.008.333,33.
    // Provisionado: 5 × $ 166.600 + $ 174.930 = $ 1.007.930; diferencia $ 403.
    expect(de("1002")).toMatchObject({ dias: 18_000n, base: $(2_016_667), valor: $(1_008_333), provisionado: $(1_007_930), diferencia: $(403) });
  });
  it("quien entró a mitad de semestre: 75 días, sobre lo que ganó", () => {
    // $ 1.500.000 + $ 124.548 + 2 × $ 3.249.095 = $ 8.122.738 en 75 días: base $ 3.249.095,2; × 75 ÷ 360 = $ 676.894,83.
    // Provisionado: $ 135.325 + 2 × $ 270.650 = $ 676.625; diferencia $ 270.
    expect(de("1003")).toMatchObject({ dias: 7_500n, base: $(3_249_095), valor: $(676_895), provisionado: $(676_625), diferencia: $(270) });
  });
  it("los totales de la sede, en centavos enteros", () => {
    expect(liq.total).toBe($(3_685_228));
    expect(liq.provisionado).toBe($(3_683_755));
    expect(liq.diferencia).toBe($(1_473));
    expect(liq.sinDatos).toEqual([]);
    for (const x of liq.personas) expect(x.valor % 100n).toBe(0n); // al peso
  });
  it("cada valor dice su cuenta y su norma", () => {
    expect(de("1002")?.cuenta).toContain("180 días");
    expect(de("1002")?.cuenta).toContain("art. 306");
    expect(de("1002")?.cuenta).toContain("$ 2.016.667");
  });
});

describe("el documento de la prima, por sede", () => {
  const doc = propuestaDePrestacion(liquidarPrestacion("prima", "2026-12", SEMESTRE, PARAMETROS), CENTRO, PARAMETROS);
  it("débito a la provisión por lo provisionado, el ajuste al gasto y el crédito a la prima por pagar de cada persona", () => {
    expect(doc).not.toBeNull();
    const l = (cuenta: string) => doc?.lineas.filter((x) => x.cuenta === cuenta) ?? [];
    expect(l("261020").map((x) => [x.debito, x.credito])).toEqual([[$(3_683_755), centavos(0n)]]);
    expect(l("510536").map((x) => [x.debito, x.credito])).toEqual([[$(1_473), centavos(0n)]]);
    expect(l("252005").map((x) => x.credito)).toEqual([$(2_000_000), $(1_008_333), $(676_895)]);
    expect(l("252005")[0]?.descripcion).toContain("Ana Ríos");
    const debitos = doc?.lineas.reduce((s, x) => s + x.debito, 0n);
    const creditos = doc?.lineas.reduce((s, x) => s + x.credito, 0n);
    expect(debitos).toBe(creditos);
    expect(doc?.total).toBe($(3_685_228));
  });
  it("es de nómina (el contador la valida y la dueña la autoriza), con su llave de origen y su aviso", () => {
    expect(doc).toMatchObject({ modulo: "nomina", periodo: "2026-12", clase: "contable", tipo_documento: "CC", tercero: "900000001", llave_origen: "prestaciones:prima:CC-01:2026-12" });
    expect(doc?.explicacion.datos?.liquidacion).toBe("prima");
    expect(doc?.explicacion.campos.find((c) => c.campo === "Quién aprueba")?.valor).toBe("Dos pasos");
    expect(doc?.explicacion.campos.find((c) => c.campo === "Aviso")?.valor).toBe("Cálculo sin validar por un contador");
  });
  it("si lo provisionado sobra, el ajuste va al crédito del gasto", () => {
    const sobra = SEMESTRE.map((m) => ({ ...m, personas: m.personas.map((x) => ({ ...x, provision: { ...x.provision, prima: $(400_000) } })) }));
    const otro = propuestaDePrestacion(liquidarPrestacion("prima", "2026-12", sobra, PARAMETROS), CENTRO, PARAMETROS);
    const ajuste = otro?.lineas.find((x) => x.cuenta === "510536");
    // 6 × 400.000 × 2 + 3 × 400.000 = $ 6.000.000 provisionado, contra $ 3.685.228 liquidado.
    expect(ajuste?.credito).toBe($(2_314_772));
    expect(ajuste?.debito).toBe(centavos(0n));
  });
});

describe("las cesantías y los intereses del año 2026", () => {
  const ANIO: MesLiquidado[] = meses("2026-01", 12).map((periodo) => ({
    periodo,
    personas: [ANA(), ...(periodo >= "2026-10" ? (SEMESTRE.find((m) => m.periodo === periodo)?.personas.filter((x) => x.identificacion === "1003") ?? []) : [])],
  }));
  it("cesantías del año: $ 4.000.000 × 360 ÷ 360; provisionado 12 × $ 333.200; diferencia $ 1.600", () => {
    const liq = liquidarPrestacion("cesantias", "2027-02", ANIO, PARAMETROS);
    expect(liq.personas.find((x) => x.identificacion === "1001")).toMatchObject({ dias: 36_000n, valor: $(4_000_000), provisionado: $(3_998_400), diferencia: $(1_600) });
    // Caro: $ 8.122.738 × 75 ÷ 75 × 30 ÷ 360 = $ 676.894,83.
    expect(liq.personas.find((x) => x.identificacion === "1003")).toMatchObject({ dias: 7_500n, valor: $(676_895) });
  });
  it("intereses: 12 % de las cesantías, proporcional a los días", () => {
    const liq = liquidarPrestacion("intereses", "2027-01", ANIO, PARAMETROS);
    // Ana: $ 4.000.000 × 12 % × 360 ÷ 360 = $ 480.000; provisionado 12 × $ 39.984 = $ 479.808.
    expect(liq.personas.find((x) => x.identificacion === "1001")).toMatchObject({ valor: $(480_000), provisionado: $(479_808), diferencia: $(192) });
    // Caro: $ 676.895 × 12 % × 75 ÷ 360 = $ 16.922,38.
    expect(liq.personas.find((x) => x.identificacion === "1003")).toMatchObject({ valor: $(16_922), provisionado: $(0), diferencia: $(16_922) });
  });
  it("el documento de las cesantías acredita las cesantías por pagar; el de los intereses, los intereses por pagar", () => {
    const ces = propuestaDePrestacion(liquidarPrestacion("cesantias", "2027-02", ANIO, PARAMETROS), CENTRO, PARAMETROS);
    expect(ces?.llave_origen).toBe("prestaciones:cesantias:CC-01:2027-02");
    expect(ces?.lineas.filter((x) => x.cuenta === "251010").length).toBe(2);
    expect(ces?.lineas.some((x) => x.cuenta === "261005" && x.debito > 0n)).toBe(true);
    const int = propuestaDePrestacion(liquidarPrestacion("intereses", "2027-01", ANIO, PARAMETROS), CENTRO, PARAMETROS);
    expect(int?.lineas.filter((x) => x.cuenta === "251505").map((x) => x.credito)).toEqual([$(480_000), $(16_922)]);
    expect(int?.lineas.find((x) => x.cuenta === "510533")?.debito).toBe($(16_922 + 192));
  });
});

// D153, punto 3 · La base de las cesantías (y de sus intereses) sigue el art. 253 del Código Sustantivo del Trabajo: el
// último salario mensual si no cambió en los tres últimos meses; si cambió, o si es variable (extras o recargos en el
// año) [S], el promedio de lo devengado en el año. El auxilio de transporte va en las dos ramas (Ley 1 de 1963) [S].
describe("D153 · la base de las cesantías según el art. 253", () => {
  const anio = (fila: (periodo: string) => PersonaDelMes): MesLiquidado[] => meses("2026-01", 12).map((periodo) => ({ periodo, personas: [fila(periodo)] }));
  const ANA_CON = (sueldo: number, extras = 0) => persona("1001", "Ana Ríos", "2024-03-01", 30, sueldo, extras, 0, 0);

  it("el salario subió en marzo y no cambió en los tres últimos meses: la base es el último, $ 4.000.000", () => {
    // Con el promedio serían (2 × $ 3.500.000 + 10 × $ 4.000.000) ÷ 12 = $ 3.916.667.
    const datos = anio((m) => ANA_CON(m < "2026-03" ? 3_500_000 : 4_000_000));
    const ces = liquidarPrestacion("cesantias", "2027-02", datos, PARAMETROS).personas[0];
    expect(ces).toMatchObject({ base: $(4_000_000), valor: $(4_000_000), regla: "ultimo_salario" });
    expect(ces?.cuenta).toContain("último salario");
    expect(ces?.cuenta).toContain("art. 253");
    // Los intereses salen de esas cesantías: $ 4.000.000 × 12 % × 360 ÷ 360.
    expect(liquidarPrestacion("intereses", "2027-01", datos, PARAMETROS).personas[0]).toMatchObject({ valor: $(480_000), regla: "ultimo_salario" });
  });
  it("el salario subió en noviembre (cambió en los tres últimos meses): el promedio del año, $ 3.583.333", () => {
    // (10 × $ 3.500.000 + 2 × $ 4.000.000) ÷ 12 = $ 3.583.333,33; × 360 ÷ 360.
    const ces = liquidarPrestacion("cesantias", "2027-02", anio((m) => ANA_CON(m < "2026-11" ? 3_500_000 : 4_000_000)), PARAMETROS).personas[0];
    expect(ces).toMatchObject({ base: $(3_583_333), valor: $(3_583_333), regla: "promedio" });
    expect(ces?.cuenta).toContain("cambió en los tres últimos meses");
  });
  it("salario fijo, pero con extras en junio (variable): el promedio del año, $ 4.010.000", () => {
    // (12 × $ 4.000.000 + $ 120.000) ÷ 12 = $ 4.010.000.
    const ces = liquidarPrestacion("cesantias", "2027-02", anio((m) => ANA_CON(4_000_000, m === "2026-06" ? 120_000 : 0)), PARAMETROS).personas[0];
    expect(ces).toMatchObject({ base: $(4_010_000), valor: $(4_010_000), regla: "promedio" });
    expect(ces?.cuenta).toContain("extras o recargos");
  });
  it("con el auxilio de transporte: el último salario más el último auxilio, aunque el auxilio haya cambiado en enero", () => {
    // Enero a diciembre $ 1.750.905; el auxilio, $ 200.000 en enero y $ 249.095 después. Base $ 2.000.000.
    const ces = liquidarPrestacion("cesantias", "2027-02", anio((m) => persona("1002", "Beto Gil", "2024-03-01", 30, 1_750_905, 0, m === "2026-01" ? 200_000 : 249_095, 0)), PARAMETROS).personas[0];
    expect(ces).toMatchObject({ base: $(2_000_000), valor: $(2_000_000), regla: "ultimo_salario" });
  });
  it("la prima no cambia: sigue con el promedio del semestre", () => {
    const prima = liquidarPrestacion("prima", "2026-12", anio((m) => ANA_CON(m < "2026-11" ? 3_500_000 : 4_000_000)), PARAMETROS).personas[0];
    // (4 × $ 3.500.000 + 2 × $ 4.000.000) ÷ 6 = $ 3.666.667; × 180 ÷ 360.
    expect(prima).toMatchObject({ base: $(3_666_667), valor: $(1_833_333) });
    expect(prima?.regla).toBeUndefined();
  });
});

describe("los meses que la plataforma no tiene", () => {
  it("cuentan como trabajados desde el ingreso, sin provisión, y se dicen", () => {
    const historia: MesLiquidado[] = meses("2025-09", 4).map((periodo) => ({ periodo, personas: [ANA()] }));
    const liq = liquidarPrestacion("prima", "2025-12", historia, PARAMETROS);
    expect(liq.sinDatos).toEqual(["2025-07", "2025-08"]);
    // $ 16.000.000 en 120 días: base $ 4.000.000; × 180 ÷ 360 = $ 2.000.000. Provisionado 4 × $ 333.200.
    expect(liq.personas[0]).toMatchObject({ dias: 18_000n, valor: $(2_000_000), provisionado: $(1_332_800), diferencia: $(667_200) });
  });
});

describe("la nómina de diciembre propone también la prima", () => {
  const csv = (encabezado: string, filas: (string | number)[][]): string => [encabezado, ...filas.map((f) => f.join(","))].join("\n") + "\n";
  const BASICOS: ParametroEntrada[] = [
    p("nomina.salario_minimo", "1750905", "pesos", "2026-01-01"), p("nomina.auxilio_transporte", "249095", "pesos", "2026-01-01"), p("nomina.auxilio_transporte.tope", "2", "salarios_minimos", "2026-01-01"),
    p("nomina.divisor_horas_mes", "210", "horas", "2026-07-15"), p("nomina.salud_empleado", "0.04", "tasa"), p("nomina.pension_empleado", "0.04", "tasa"), p("nomina.pension_empleador", "0.12", "tasa"),
    p("nomina.exoneracion_salud_sena_icbf", "si", "texto"), p("nomina.exoneracion.tope_salarios_minimos", "10", "salarios_minimos") /* R39: la exoneración tiene tope */, p("nomina.riesgos_laborales", "0.01044", "tasa"), p("nomina.caja_compensacion", "0.04", "tasa"), p("nomina.cesantias", "0.0833", "tasa"),
    p("nomina.prima_servicios", "0.0833", "tasa"), p("nomina.vacaciones", "0.0417", "tasa"),
    ...(["sueldos", "extras_y_recargos", "auxilio_transporte", "vacaciones", "riesgos_laborales", "pension", "caja", "salarios_por_pagar", "salud_por_pagar", "riesgos_por_pagar", "caja_por_pagar", "pension_por_pagar", "provision_vacaciones"])
      .map((clave, k) => p(`cuenta.nomina.${clave}`, String(510000 + k), "cuenta")),
    ...PARAMETROS,
  ];
  const fuente: FuenteEntrada = { id: "empleados-dic", sede_id: CENTRO.id, modulo: "nomina", periodo: "2026-12", tipo: "empleados", nombre: "empleados-dic.csv", formato: "csv", ocurrencia: 1, cargada_en: "2027-01-02T15:00:00Z",
    contenido: csv("identificacion,nombre,cargo,tipo_contrato,salario,fecha_ingreso", [["1001", "Ana Ríos", "Administradora", "indefinido", 4000000, "2024-03-01"]]) };
  // Los meses de julio a noviembre, como los dejó la nómina mensual de cada uno.
  const existentes = SEMESTRE.slice(0, 5).map((m) => ({
    llave_origen: `nomina:CC-01:${m.periodo}:mensual`, estado: "enviado", tipo_documento: "CC", modulo: "nomina", sede_id: CENTRO.id, fecha: `${m.periodo}-28`,
    explicacion: { datos: { liquidacion: "mensual", periodo: m.periodo, personas: JSON.stringify(m.personas.filter((x) => x.identificacion === "1001").map((x) => ({
      identificacion: x.identificacion, nombre: x.nombre, ingreso: x.ingreso, dias: x.dias.toString(), sueldo: x.sueldo.toString(), extras: x.extras.toString(), auxilio: x.auxilio.toString(),
      prov_prima: x.provision.prima.toString(), prov_cesantias: x.provision.cesantias.toString(), prov_intereses: x.provision.intereses.toString(),
    }))) } },
  }));
  const entrada = (ya: typeof existentes): EntradaMotor => ({ fuentes: [fuente], sedes: [CENTRO], catalogo: [], reglas: [], parametros: BASICOS, existentes: ya });

  it("el comprobante mensual guarda a cada persona con su provisión, y sale el documento de la prima", () => {
    const r = procesarNomina(entrada(existentes));
    const mensual = r.propuestas.find((x) => x.llave_origen === "nomina:CC-01:2026-12:mensual");
    const personas = JSON.parse(mensual?.explicacion.datos?.personas ?? "[]") as { identificacion: string; prov_prima: string }[];
    expect(personas).toEqual([expect.objectContaining({ identificacion: "1001", prov_prima: $(333_200).toString() })]);
    const prima = r.propuestas.find((x) => x.llave_origen === "prestaciones:prima:CC-01:2026-12");
    expect(prima?.lineas.find((x) => x.cuenta === "252005")?.credito).toBe($(2_000_000));
    expect(prima?.lineas.find((x) => x.cuenta === "261020")?.debito).toBe($(1_999_200));
  });
  it("#68: la explicación del documento de la prestación no trae códigos de pregunta", () => {
    const prima = procesarNomina(entrada(existentes)).propuestas.find((x) => x.llave_origen === "prestaciones:prima:CC-01:2026-12");
    expect(prima).toBeDefined();
    expect(JSON.stringify(prima?.explicacion)).not.toMatch(/\bD\d{2,3}\b/);
    expect(JSON.stringify(prima?.lineas, (_, v: unknown) => (typeof v === "bigint" ? v.toString() : v))).not.toMatch(/\bD\d{2,3}\b/);
  });
  it("con la llave ya propuesta no se propone otra vez (puerta 6)", () => {
    const ya = [...existentes, { ...existentes[0]!, llave_origen: "prestaciones:prima:CC-01:2026-12", explicacion: {} }];
    const r = procesarNomina(entrada(ya as typeof existentes));
    expect(r.propuestas.some((x) => x.llave_origen.startsWith("prestaciones:"))).toBe(false);
  });
  it.each<[Prestacion, string]>([["intereses", "2027-01"], ["cesantias", "2027-02"]])("%s: en %s", (prestacion, periodo) => {
    expect(prestacionesQueTocan(periodo, BASICOS)).toEqual([prestacion]);
  });
});
