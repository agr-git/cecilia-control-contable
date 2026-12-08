// Casos dorados de nómina: resueltos a mano, al peso, con la norma de cada valor en un comentario.
// AVISO: ningún contador validó estos cálculos. Los valores son los de tasks/b6-nomina-e-ica.md; «supuesto» quiere
// decir que es el valor de uso corriente y que nadie lo comparó contra la norma para este proyecto.
// Alcance: contrato indefinido o fijo, salario ordinario, periodo mensual de treinta días.
import { describe, expect, it } from "vitest";
import { generarMes } from "../../simulador/index";
import { moduloDe } from "../registro";
import type { EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../tipos";
import { procesarNomina } from "./motor";
import { conNovedadesDeLaTabla, novedadesParaElMotor, type NovedadDeLaTabla } from "./novedades";

const CENTRO: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const CABLE: SedeEntrada = { id: "sede-cable", nombre: "Cable", centro_costo_wo: "CC-02", bodega_wo: "BOD-02", codigo_municipio: "17001" };

const p = (clave: string, valor: string, unidad: string, desde: string, fuente: string): ParametroEntrada => ({ clave, valor, unidad, vigente_desde: desde, estado: "supuesto", fuente });
const CST = "Código Sustantivo del Trabajo";
const LEY100 = "Ley 100 de 1993 y sus reformas";
const PARAMETROS: ParametroEntrada[] = [
  p("nomina.salario_minimo", "1750905", "pesos", "2026-01-01", "Decreto 1469 de 2025"), // por confirmar contra el decreto
  p("nomina.auxilio_transporte", "249095", "pesos", "2026-01-01", "Decreto 1470 de 2025"), // por confirmar contra el decreto
  p("nomina.auxilio_transporte.tope", "2", "salarios_minimos", "2026-01-01", "Decreto 1470 de 2025: hasta dos salarios mínimos"),
  p("nomina.divisor_horas_mes", "210", "horas", "2026-07-15", "Ley 2101 de 2021: jornada de 42 horas semanales"),
  p("nomina.recargo_nocturno", "0.35", "tasa", "2026-01-01", CST),
  p("nomina.hora_extra_diurna", "0.25", "tasa", "2026-01-01", CST),
  p("nomina.hora_extra_nocturna", "0.75", "tasa", "2026-01-01", CST),
  p("nomina.recargo_dominical_festivo", "0.90", "tasa", "2026-07-01", "Ley 2466 de 2025; sube a 100 % el 1 de julio de 2027"),
  p("nomina.salud_empleado", "0.04", "tasa", "2026-01-01", LEY100),
  p("nomina.pension_empleado", "0.04", "tasa", "2026-01-01", LEY100),
  p("nomina.pension_empleador", "0.12", "tasa", "2026-01-01", LEY100),
  p("nomina.exoneracion_salud_sena_icbf", "si", "texto", "2026-01-01", "Estatuto Tributario, artículo 114-1"),
  // R39: la exoneración tiene tope (menos de 10 salarios mínimos); desde el tope se paga salud del empleador, SENA e ICBF.
  p("nomina.exoneracion.tope_salarios_minimos", "10", "salarios_minimos", "2026-01-01", "Estatuto Tributario, artículo 114-1"),
  p("nomina.salud_empleador", "0.085", "tasa", "2026-01-01", LEY100),
  p("nomina.sena", "0.02", "tasa", "2026-01-01", "Ley 21 de 1982"),
  p("nomina.icbf", "0.03", "tasa", "2026-01-01", "Ley 89 de 1988"),
  p("nomina.riesgos_laborales", "0.01044", "tasa", "2026-01-01", "Tabla de riesgos laborales, clase II"),
  p("nomina.caja_compensacion", "0.04", "tasa", "2026-01-01", "Ley 21 de 1982"),
  p("nomina.cesantias", "0.0833", "tasa", "2026-01-01", CST),
  p("nomina.intereses_cesantias", "0.12", "tasa", "2026-01-01", "Ley 52 de 1975: 12 % anual"),
  p("nomina.prima_servicios", "0.0833", "tasa", "2026-01-01", CST),
  p("nomina.vacaciones", "0.0417", "tasa", "2026-01-01", CST),
  p("tercero.empresa", "900000001", "texto", "2026-01-01", "La propia empresa. Ficticio"),
  p("redondeo.modo", "mitad_arriba", "texto", "2026-01-01", "Supuesto"),
  p("redondeo.multiplo", "100", "centavos", "2026-01-01", "Supuesto: al peso"),
  ...([
    ["sueldos", "510506"], ["extras_y_recargos", "510515"], ["auxilio_transporte", "510527"], ["cesantias", "510530"], ["intereses_cesantias", "510533"],
    ["prima", "510536"], ["vacaciones", "510539"], ["riesgos_laborales", "510568"], ["pension", "510570"], ["caja", "510572"],
    ["salarios_por_pagar", "250505"], ["salud_por_pagar", "237005"], ["riesgos_por_pagar", "237006"], ["caja_por_pagar", "237010"], ["pension_por_pagar", "238030"],
    ["provision_cesantias", "261005"], ["provision_intereses", "261010"], ["provision_vacaciones", "261015"], ["provision_prima", "261020"],
    ["salud_empleador", "510569"], ["sena", "510578"], ["icbf", "510575"], ["parafiscales_por_pagar", "237010"],
  ] as const).map(([clave, cuenta]) => p(`cuenta.nomina.${clave}`, cuenta, "cuenta", "2026-01-01", "Plan de cuentas de ejemplo")),
];

const csv = (encabezado: string, filas: (string | number)[][]): string => [encabezado, ...filas.map((f) => f.join(","))].join("\n") + "\n";
let cargas = 0;
const fuente = (id: string, tipo: string, contenido: string, sede: SedeEntrada = CENTRO, periodo = "2026-10"): FuenteEntrada => {
  cargas += 1;
  return { id, sede_id: sede.id, modulo: "nomina", periodo, tipo, nombre: `${id}.csv`, formato: "csv", contenido, ocurrencia: 1, cargada_en: `2026-11-02T15:00:${String(cargas % 60).padStart(2, "0")}Z` };
};
const empleados = (filas: (string | number)[][], sede: SedeEntrada = CENTRO, id = `empleados-${sede.nombre.toLowerCase()}`): FuenteEntrada =>
  fuente(id, "empleados", csv("identificacion,nombre,cargo,tipo_contrato,salario,fecha_ingreso", filas), sede);
const novedades = (filas: (string | number)[][], sede: SedeEntrada = CENTRO, id = `novedades-${sede.nombre.toLowerCase()}`): FuenteEntrada =>
  fuente(id, "novedades", csv("identificacion,fecha,tipo,cantidad", filas), sede);
const entrada = (fuentes: FuenteEntrada[], extra: Partial<EntradaMotor> = {}): EntradaMotor => ({ fuentes, sedes: [CENTRO, CABLE], catalogo: [], reglas: [], parametros: PARAMETROS, existentes: [], ...extra });

const MINIMO = ["1000000003", "Deisy Quiceno", "Auxiliar de cocina", "fijo", 1750905, "2025-03-15"];
const COCINERO = ["1000000002", "Fabio Arbeláez", "Cocinero", "indefinido", 2300000, "2024-02-15"];
const ADMINISTRADOR = ["1000000001", "Marleny Zuluaga", "Administrador de sede", "indefinido", 4200000, "2023-01-15"];

// Los débitos y créditos de un comprobante, por cuenta y en pesos.
function porCuenta(lineas: { cuenta: string; debito: bigint; credito: bigint }[]): Record<string, [number, number]> {
  const salida: Record<string, [number, number]> = {};
  for (const l of lineas) {
    const [d, c] = salida[l.cuenta] ?? [0, 0];
    salida[l.cuenta] = [d + Number(l.debito / 100n), c + Number(l.credito / 100n)];
  }
  return salida;
}

describe("casos dorados de nómina", () => {
  it("un empleado con salario mínimo y sin novedades: cada renglón, calculado a mano", () => {
    const { propuestas, excepciones, reportes } = procesarNomina(entrada([empleados([MINIMO])]));
    expect(excepciones).toEqual([]);
    expect(propuestas).toHaveLength(1);
    const doc = propuestas[0];

    // DEVENGADO
    //   Sueldo: 1.750.905 × 30 ÷ 30 días = 1.750.905 (salario mínimo de 2026, Decreto 1469 de 2025).
    //   Auxilio de transporte: 249.095 (Decreto 1470 de 2025); aplica porque 1.750.905 ≤ 2 × 1.750.905.
    //   Total devengado: 2.000.000.
    // DEDUCCIONES DEL EMPLEADO, sobre la base de cotización (el sueldo, sin el auxilio): 1.750.905
    //   Salud 4 % (Ley 100 de 1993): 70.036,2 → 70.036.   Pensión 4 % (Ley 100 de 1993): 70.036.
    //   Neto a pagar: 2.000.000 − 70.036 − 70.036 = 1.859.928.
    // APORTES DEL EMPLEADOR, sobre 1.750.905
    //   Pensión 12 % (Ley 100 de 1993): 210.108,6 → 210.109.
    //   Salud, SENA e ICBF: exonerados (Estatuto Tributario, artículo 114-1): 0.
    //   Riesgos laborales 1,044 %, clase II: 18.279,4482 → 18.279.
    //   Caja de compensación 4 % (Ley 21 de 1982): 70.036.
    // PROVISIONES. Cesantías y prima incluyen el auxilio en su base: 2.000.000
    //   Cesantías 8,33 % (CST): 166.600.   Prima de servicios 8,33 % (CST): 166.600.
    //   Intereses sobre cesantías, 12 % anual (Ley 52 de 1975): 12 % de la cesantía del mes = 19.992.
    //   Vacaciones 4,17 % (CST) sobre el sueldo: 73.012,7385 → 73.013.
    const fila = reportes?.[0]?.filas[0];
    expect(fila).toMatchObject({
      empleado: "Deisy Quiceno (1000000003) · Auxiliar de cocina", dias_liquidados: "30", sueldo: "$ 1.750.905", auxilio_de_transporte: "$ 249.095",
      extras_y_recargos: "$ 0", total_devengado: "$ 2.000.000", salud: "$ 70.036", pension: "$ 70.036", neto_a_pagar: "$ 1.859.928",
      aportes_del_empleador: "$ 298.424", provisiones: "$ 426.205",
    });
    // La cuenta hecha a la vista, con el parámetro y su norma.
    expect(fila?.la_cuenta).toContain("$ 1.750.905 × 30 ÷ 30 días");
    expect(fila?.la_cuenta).toContain("Decreto 1470 de 2025");
    expect(fila?.la_cuenta).toContain("4 % de $ 1.750.905 = $ 70.036");
    expect(fila?.la_cuenta).toContain("Ley 52 de 1975");

    // EL COMPROBANTE: gastos de personal por concepto al débito; por pagar y provisiones al crédito.
    //   Débitos: 1.750.905 + 249.095 + 210.109 + 18.279 + 70.036 + 166.600 + 19.992 + 166.600 + 73.013 = 2.724.629
    //   Créditos: 1.859.928 + 70.036 + (70.036 + 210.109) + 18.279 + 70.036 + 166.600 + 19.992 + 166.600 + 73.013 = 2.724.629
    expect(doc).toMatchObject({ sede_id: CENTRO.id, modulo: "nomina", periodo: "2026-10", fecha: "2026-10-31", clase: "contable", tipo_documento: "CC", tercero: "900000001", llave_origen: "nomina:CC-01:2026-10:mensual" });
    expect(doc?.total).toBe(272_462_900n);
    expect(porCuenta(doc?.lineas ?? [])).toEqual({
      "510506": [1_750_905, 0], "510527": [249_095, 0], "510570": [210_109, 0], "510568": [18_279, 0], "510572": [70_036, 0],
      "510530": [166_600, 0], "510533": [19_992, 0], "510536": [166_600, 0], "510539": [73_013, 0],
      "250505": [0, 1_859_928], "237005": [0, 70_036], "238030": [0, 280_145], "237006": [0, 18_279], "237010": [0, 70_036],
      "261005": [0, 166_600], "261010": [0, 19_992], "261020": [0, 166_600], "261015": [0, 73_013],
    });
    expect(doc?.lineas.every((l) => l.centro_costo === "CC-01" && l.tercero === "900000001")).toBe(true);
    // El aviso viaja con el documento, y cada parámetro, con su norma.
    const campos = doc?.explicacion.campos ?? [];
    expect(campos.find((c) => c.campo === "Liquidación")?.valor).toBe("Nómina mensual de 2026-10");
    expect(campos.find((c) => c.campo === "Aviso")?.valor).toBe("Cálculo sin validar por un contador");
    expect(campos.find((c) => c.campo === "Salario mínimo mensual")).toMatchObject({ valor: "$ 1.750.905", origen: "parametro" });
    expect(campos.find((c) => c.campo === "Salario mínimo mensual")?.detalle).toContain("Decreto 1469 de 2025");
    expect(new Set(campos.map((c) => c.campo)).size).toBe(campos.length); // la pantalla usa el nombre del campo como llave
    expect(campos.find((c) => c.campo === "Neto a pagar")?.valor).toBe("$ 1.859.928");
  });

  it("un empleado con horas extra, recargo nocturno y dominicales", () => {
    const { propuestas, excepciones, reportes } = procesarNomina(entrada([
      empleados([COCINERO]),
      novedades([
        ["1000000002", "2026-10-06", "hora_extra_diurna", 4],
        ["1000000002", "2026-10-09", "hora_extra_nocturna", 2],
        ["1000000002", "2026-10-13", "recargo_nocturno", 3],
        ["1000000002", "2026-10-11", "dominical", 8],
      ]),
    ]));
    expect(excepciones).toEqual([]);
    // Valor de la hora: 2.300.000 ÷ 210 (Ley 2101 de 2021, jornada de 42 horas). Se redondea una vez, al final.
    //   4 horas extra diurnas, con el 25 % (CST):   4 × 2.300.000 × 1,25 ÷ 210 = 54.761,90 → 54.762
    //   2 horas extra nocturnas, con el 75 % (CST): 2 × 2.300.000 × 1,75 ÷ 210 = 38.333,33 → 38.333
    //   3 horas de recargo nocturno, 35 % (CST), solo el recargo: 3 × 2.300.000 × 0,35 ÷ 210 = 11.500
    //   8 horas dominicales, 90 % (Ley 2466 de 2025), solo el recargo: 8 × 2.300.000 × 0,90 ÷ 210 = 78.857,14 → 78.857
    //   Extras y recargos: 183.452.   Base de cotización: 2.300.000 + 183.452 = 2.483.452.
    //   Auxilio: 249.095 (2.300.000 ≤ 3.501.810).   Devengado: 2.732.547.
    //   Salud 4 %: 99.338,08 → 99.338.   Pensión 4 %: 99.338.   Neto: 2.732.547 − 198.676 = 2.533.871.
    //   Pensión del empleador 12 %: 298.014,24 → 298.014.   Riesgos 1,044 %: 25.927,24 → 25.927.   Caja 4 %: 99.338.
    //   Base de cesantías y prima: 2.483.452 + 249.095 = 2.732.547 → 8,33 % = 227.621,17 → 227.621 cada una.
    //   Intereses: 12 % de 227.621,17 = 27.314,54 → 27.315.   Vacaciones 4,17 % del sueldo 2.300.000 = 95.910.
    expect(reportes?.[0]?.filas[0]).toMatchObject({
      sueldo: "$ 2.300.000", auxilio_de_transporte: "$ 249.095", extras_y_recargos: "$ 183.452", total_devengado: "$ 2.732.547",
      salud: "$ 99.338", pension: "$ 99.338", neto_a_pagar: "$ 2.533.871", aportes_del_empleador: "$ 423.279", provisiones: "$ 578.467",
    });
    const cuenta = reportes?.[0]?.filas[0]?.la_cuenta ?? "";
    for (const renglon of ["4 horas extra diurnas", "= $ 54.762", "= $ 38.333", "= $ 11.500", "8 horas dominicales o festivas", "= $ 78.857", "÷ 210"]) expect(cuenta).toContain(renglon);
    expect(porCuenta(propuestas[0]?.lineas ?? [])).toEqual({
      "510506": [2_300_000, 0], "510515": [183_452, 0], "510527": [249_095, 0], "510570": [298_014, 0], "510568": [25_927, 0], "510572": [99_338, 0],
      "510530": [227_621, 0], "510533": [27_315, 0], "510536": [227_621, 0], "510539": [95_910, 0],
      "250505": [0, 2_533_871], "237005": [0, 99_338], "238030": [0, 397_352], "237006": [0, 25_927], "237010": [0, 99_338],
      "261005": [0, 227_621], "261010": [0, 27_315], "261020": [0, 227_621], "261015": [0, 95_910],
    });
    // 2.732.547 + 298.014 + 25.927 + 99.338 + 227.621 + 27.315 + 227.621 + 95.910 = 3.734.293
    expect(propuestas[0]?.total).toBe(373_429_300n);
  });

  it("quien gana más de dos salarios mínimos no recibe auxilio de transporte", () => {
    const { propuestas, reportes } = procesarNomina(entrada([empleados([ADMINISTRADOR])]));
    // 4.200.000 > 2 × 1.750.905 = 3.501.810 (Decreto 1470 de 2025): sin auxilio.
    //   Salud y pensión 4 %: 168.000 cada una. Neto: 3.864.000.
    //   Pensión del empleador: 504.000. Riesgos: 43.848. Caja: 168.000.
    //   Cesantías y prima sobre 4.200.000: 349.860. Intereses: 41.983,2 → 41.983. Vacaciones: 175.140.
    expect(reportes?.[0]?.filas[0]).toMatchObject({ auxilio_de_transporte: "$ 0", total_devengado: "$ 4.200.000", neto_a_pagar: "$ 3.864.000", aportes_del_empleador: "$ 715.848", provisiones: "$ 916.843" });
    expect(reportes?.[0]?.filas[0]?.la_cuenta).toContain("no aplica");
    const cuentas = porCuenta(propuestas[0]?.lineas ?? []);
    expect(cuentas["510527"]).toBeUndefined();
    expect(cuentas["250505"]).toEqual([0, 3_864_000]);
    expect(cuentas["261005"]).toEqual([0, 349_860]);
    expect(cuentas["261010"]).toEqual([0, 41_983]);
  });

  it("un día no trabajado baja el sueldo y el auxilio en proporción a los días", () => {
    const { reportes } = procesarNomina(entrada([
      empleados([["1000000005", "Nubia Castaño", "Mesero", "fijo", 1900000, "2025-05-15"]]),
      novedades([["1000000005", "2026-10-20", "dia_no_trabajado", 1]]),
    ]));
    // 1.900.000 × 29 ÷ 30 = 1.836.666,67 → 1.836.667.   249.095 × 29 ÷ 30 = 240.791,83 → 240.792.
    expect(reportes?.[0]?.filas[0]).toMatchObject({ dias_liquidados: "29", sueldo: "$ 1.836.667", auxilio_de_transporte: "$ 240.792" });
  });

  it("un comprobante por sede, con los empleados de la sede sumados, que cuadra", () => {
    const { propuestas, reportes } = procesarNomina(entrada([empleados([MINIMO, COCINERO, ADMINISTRADOR]), empleados([MINIMO], CABLE)]));
    expect(propuestas.map((d) => [d.sede_id, d.llave_origen])).toEqual([[CENTRO.id, "nomina:CC-01:2026-10:mensual"], [CABLE.id, "nomina:CC-02:2026-10:mensual"]]);
    expect(reportes?.map((r) => [r.sede_id, r.titulo, r.filas.length])).toEqual([[CENTRO.id, "Desprendibles de nómina", 3], [CABLE.id, "Desprendibles de nómina", 1]]);
    for (const doc of propuestas) {
      const debitos = doc.lineas.reduce((s, l) => s + l.debito, 0n);
      expect(debitos).toBe(doc.lineas.reduce((s, l) => s + l.credito, 0n));
      expect(debitos).toBe(doc.total);
    }
    // Sueldos de Centro: 1.750.905 + 2.300.000 + 4.200.000. Sin novedades en esta corrida.
    expect(porCuenta(propuestas[0]?.lineas ?? [])["510506"]).toEqual([8_250_905, 0]);
  });
});

describe("excepciones de nómina: motivo de lista cerrada y siguiente acción", () => {
  it("una novedad sin fecha es excepción y no detiene a los demás", () => {
    const { propuestas, excepciones, reportes } = procesarNomina(entrada([
      empleados([MINIMO, COCINERO]),
      novedades([["1000000002", "2026-10-06", "hora_extra_diurna", 4], ["1000000003", "", "hora_extra_diurna", 3]]),
    ]));
    expect(excepciones).toHaveLength(1);
    expect(excepciones[0]).toMatchObject({ motivo: "novedad_incompleta", sede_id: CENTRO.id, modulo: "nomina", periodo: "2026-10", fuente_id: "novedades-centro" });
    expect(excepciones[0]?.detalle).toMatchObject({ empleado: "Deisy Quiceno (1000000003)", novedad: "Hora extra diurna", cantidad: "3", archivo: "novedades-centro.csv" });
    expect(excepciones[0]?.detalle.razon).toContain("no trae fecha");
    expect(excepciones[0]?.siguiente_accion.length).toBeGreaterThan(40);
    // Los dos empleados se liquidan: la novedad sin fecha queda por fuera y el comprobante lo avisa.
    expect(propuestas).toHaveLength(1);
    expect(reportes?.[0]?.filas.map((f) => [f.empleado?.split(" (")[0], f.extras_y_recargos])).toEqual([["Deisy Quiceno", "$ 0"], ["Fabio Arbeláez", "$ 54.762"]]);
    expect(propuestas[0]?.explicacion.alertas.join(" ")).toContain("1 novedad quedó por fuera");
  });

  it("novedad con tipo desconocido, cantidad que no es número o fecha de otro mes: incompleta", () => {
    const { excepciones } = procesarNomina(entrada([
      empleados([MINIMO]),
      novedades([["1000000003", "2026-10-06", "turno_doble", 1], ["1000000003", "2026-10-07", "recargo_nocturno", "muchas"], ["1000000003", "2026-09-30", "recargo_nocturno", 2]]),
    ]));
    expect(excepciones.map((x) => x.motivo)).toEqual(["novedad_incompleta", "novedad_incompleta", "novedad_incompleta"]);
    expect(new Set(excepciones.map((x) => x.llave)).size).toBe(3);
  });

  it("empleado sin parámetros: salario ilegible, contrato fuera del alcance o novedad de alguien que no está", () => {
    const { propuestas, excepciones, reportes } = procesarNomina(entrada([
      empleados([MINIMO, ["1000000007", "Gloria Patiño", "Cocinera", "indefinido", "", "2024-01-15"], ["1000000008", "Óscar Villegas", "Aprendiz", "aprendizaje", 900000, "2026-01-15"]]),
      novedades([["1999999999", "2026-10-06", "hora_extra_diurna", 2]]),
    ]));
    expect(excepciones.map((x) => [x.motivo, x.detalle.empleado])).toEqual([
      ["empleado_sin_parametros", "Gloria Patiño (1000000007)"], ["empleado_sin_parametros", "Óscar Villegas (1000000008)"], ["empleado_sin_parametros", "1999999999"],
    ]);
    expect(excepciones[1]?.detalle.razon).toContain("aprendizaje");
    for (const x of excepciones) expect(x.siguiente_accion.length).toBeGreaterThan(40);
    // El que sí tiene todo se liquida.
    expect(propuestas).toHaveLength(1);
    expect(reportes?.[0]?.filas).toHaveLength(1);
  });

  it("parámetro sin vigencia: sin salario mínimo vigente no se liquida la sede, y lo dice", () => {
    const sinMinimo = PARAMETROS.filter((x) => x.clave !== "nomina.salario_minimo");
    const { propuestas, excepciones } = procesarNomina(entrada([empleados([MINIMO])], { parametros: sinMinimo }));
    expect(propuestas).toEqual([]);
    expect(excepciones).toHaveLength(1);
    expect(excepciones[0]).toMatchObject({ motivo: "parametro_sin_vigencia", sede_id: CENTRO.id });
    expect(excepciones[0]?.detalle).toMatchObject({ parametro: "nomina.salario_minimo", fecha: "2026-10-31" });
  });

  it("R39: la exoneración tiene tope: con 10 salarios mínimos o más paga salud del empleador, SENA e ICBF; por debajo, no", () => {
    // 18.000.000 > 10 × 1.750.905 = 17.509.050 (Estatuto Tributario, art. 114-1): salud 8,5 % = 1.530.000; SENA 2 % =
    // 360.000; ICBF 3 % = 540.000. El del mínimo sigue exonerado.
    const ALTO = ["1000000099", "Gerente Alto", "Gerente", "indefinido", 18000000, "2024-01-01"];
    const { propuestas } = procesarNomina(entrada([empleados([MINIMO, ALTO])]));
    const lineas = propuestas[0]?.lineas ?? [];
    const de = (cuenta: string) => lineas.filter((l) => l.cuenta === cuenta);
    expect(de("510569").map((l) => l.debito)).toEqual([153000000n]);
    expect(de("510578").map((l) => l.debito)).toEqual([36000000n]);
    expect(de("510575").map((l) => l.debito)).toEqual([54000000n]);
    expect(de("237010").find((l) => l.descripcion.includes("SENA e ICBF"))?.credito).toBe(90000000n);
    // Salud por pagar: la del empleado (4 % de los dos) más la del empleador del gerente.
    const saludEmpleados = 7003600n + 72000000n;
    expect(de("237005")[0]?.credito).toBe(saludEmpleados + 153000000n);
    const cuentaDelAlto = String(propuestas[0]?.explicacion.campos.find((c) => c.campo === "Aportes del empleador")?.detalle ?? "");
    expect(cuentaDelAlto).toMatch(/salud \$ 1\.530\.000, SENA \$ 360\.000 e ICBF \$ 540\.000/);
    const sumaDebitos = lineas.reduce((n, l) => n + l.debito, 0n);
    expect(sumaDebitos).toBe(lineas.reduce((n, l) => n + l.credito, 0n));
  });

  it("sin la exoneración, el motor pide las tarifas de salud, SENA e ICBF del empleador: no las inventa", () => {
    const sinExoneracion = PARAMETROS.filter((x) => !["nomina.salud_empleador", "nomina.sena", "nomina.icbf"].includes(x.clave)).map((x) => (x.clave === "nomina.exoneracion_salud_sena_icbf" ? { ...x, valor: "no" } : x));
    const { propuestas, excepciones } = procesarNomina(entrada([empleados([MINIMO])], { parametros: sinExoneracion }));
    expect(propuestas).toEqual([]);
    expect(excepciones[0]).toMatchObject({ motivo: "parametro_sin_vigencia" });
    expect(excepciones[0]?.detalle.parametro).toBe("nomina.salud_empleador");
  });
});

describe("vigencias y origen", () => {
  it("un valor nuevo con fecha de inicio posterior no cambia la nómina de octubre", () => {
    const conFuturos = [
      ...PARAMETROS,
      p("nomina.recargo_dominical_festivo", "1.00", "tasa", "2027-07-01", "Ley 2466 de 2025"),
      p("nomina.salario_minimo", "1900000", "pesos", "2027-01-01", "Decreto del año siguiente"),
      p("nomina.salud_empleado", "0.05", "tasa", "2026-11-01", "Reforma de ejemplo"),
    ];
    const fuentes = [empleados([COCINERO]), novedades([["1000000002", "2026-10-11", "dominical", 8]])];
    const antes = procesarNomina(entrada(fuentes));
    const despues = procesarNomina(entrada(fuentes, { parametros: conFuturos }));
    expect(despues.propuestas[0]?.lineas).toEqual(antes.propuestas[0]?.lineas);
    expect(despues.reportes?.[0]?.filas[0]?.salud).toBe("$ 95.154"); // 4 % de 2.300.000 + 78.857 = 2.378.857 → 95.154,28
  });

  it("antes de que rija el divisor de 210 horas no hay parámetro: excepción, no un número supuesto", () => {
    const junio = [fuente("empleados-junio", "empleados", csv("identificacion,nombre,cargo,tipo_contrato,salario,fecha_ingreso", [COCINERO]), CENTRO, "2026-06"),
      fuente("novedades-junio", "novedades", csv("identificacion,fecha,tipo,cantidad", [["1000000002", "2026-06-09", "hora_extra_diurna", 2]]), CENTRO, "2026-06")];
    const { propuestas, excepciones } = procesarNomina(entrada(junio));
    expect(propuestas).toEqual([]);
    expect(excepciones[0]?.detalle.parametro).toBe("nomina.divisor_horas_mes");
  });

  it("la misma sede y el mismo mes no se proponen dos veces; el archivo más reciente de cada tipo es el que rige", () => {
    const primera = procesarNomina(entrada([empleados([MINIMO])]));
    const existente = { llave_origen: primera.propuestas[0]?.llave_origen ?? "", estado: "en_revision", tipo_documento: "CC", explicacion: {} };
    const otraVez = procesarNomina(entrada([empleados([MINIMO])], { existentes: [existente] }));
    expect(otraVez.propuestas).toEqual([]);
    expect(otraVez.reportes).toEqual([]);

    // Un archivo de novedades corregido, cargado después, reemplaza al anterior: la novedad sin fecha deja de salir.
    const vieja = novedades([["1000000003", "", "hora_extra_diurna", 3]], CENTRO, "novedades-vieja");
    const corregida = novedades([["1000000003", "2026-10-14", "hora_extra_diurna", 3]], CENTRO, "novedades-corregida");
    const conLasDos = procesarNomina(entrada([vieja], { contexto: [empleados([MINIMO]), corregida] }));
    expect(conLasDos.excepciones).toEqual([]);
    // 3 × 1.750.905 × 1,25 ÷ 210 = 31.266,16 → 31.266
    expect(conLasDos.reportes?.[0]?.filas[0]?.extras_y_recargos).toBe("$ 31.266");
  });

  it("el módulo está registrado, recibe empleados y novedades, y lleva su aviso", () => {
    const modulo = moduloDe("nomina");
    // R39: también la planilla PILA, para la revisión de seguridad social.
    expect(modulo?.fuentes.map((f) => f.tipo)).toEqual(["empleados", "novedades", "planilla_pila"]);
    expect(modulo?.aviso).toContain("Cálculo sin validar por un contador");
    expect(modulo?.usaContexto).toBe(true);
  });
});

describe("el mes sembrado", () => {
  it("tres comprobantes, quince desprendibles y la novedad sin fecha de Circunvalar", () => {
    const mes = generarMes();
    const sembrada: EntradaMotor = {
      fuentes: mes.tablas.fuentes.filter((f) => f.modulo === "nomina").map((f): FuenteEntrada => ({
        id: String(f.id), sede_id: String(f.sede_id), modulo: "nomina", periodo: String(f.periodo), tipo: String(f.tipo), nombre: String(f.nombre), formato: "csv", contenido: String(f.contenido), ocurrencia: 1, cargada_en: String(f.cargada_en),
      })),
      sedes: mes.tablas.sedes.map((s): SedeEntrada => ({ id: String(s.id), nombre: String(s.nombre), centro_costo_wo: String(s.centro_costo_wo), bodega_wo: String(s.bodega_wo), codigo_municipio: String(s.codigo_municipio) })),
      catalogo: [], reglas: [], existentes: [],
      parametros: mes.tablas.parametros.map((x): ParametroEntrada => ({ clave: String(x.clave), valor: String(x.valor), unidad: String(x.unidad), vigente_desde: String(x.vigente_desde), estado: "supuesto", fuente: String(x.fuente) })),
    };
    const { propuestas, excepciones, reportes } = procesarNomina(sembrada);
    expect(propuestas).toHaveLength(3);
    expect(reportes?.reduce((s, r) => s + r.filas.length, 0)).toBe(15);
    expect(excepciones.map((x) => [x.motivo, mes.tablas.sedes.find((s) => s.id === x.sede_id)?.nombre])).toEqual([["novedad_incompleta", "Circunvalar"]]);
    const cuentas = new Set(mes.tablas.catalogo_wo.filter((c) => c.tipo === "cuenta").map((c) => String(c.codigo)));
    for (const doc of propuestas) {
      expect(doc.lineas.reduce((s, l) => s + l.debito, 0n)).toBe(doc.lineas.reduce((s, l) => s + l.credito, 0n));
      for (const l of doc.lineas) expect(cuentas.has(l.cuenta)).toBe(true);
    }
  });
});

// R19 (N7): las novedades que el contador incluyó en la plataforma (tabla novedades_nomina, en minutos o días) entran
// al motor de hoy como filas del archivo de novedades. La fórmula no cambia: el resultado es el mismo que con el CSV.

describe("novedades que llegan de la tabla", () => {
  const nov = (id: string, tipo: string, fecha: string, minutos: number | null, dias: string | null, sede: SedeEntrada = CENTRO, empleado = "1000000002"): NovedadDeLaTabla =>
    ({ id, sede_id: sede.id, periodo: fecha.slice(0, 7), empleado, tipo, fecha, minutos, dias });

  it("se traducen al vocabulario del archivo: minutos a horas con dos decimales, días tal cual", () => {
    const { filas, fuera } = novedadesParaElMotor([
      nov("n1", "horas_extra", "2026-10-06", 240, null),
      nov("n2", "recargo_nocturno", "2026-10-13", 180, null),
      nov("n3", "recargo_dominical", "2026-10-11", 480, null),
      nov("n4", "ausencia", "2026-10-20", null, "1.0"),
      nov("n5", "horas_extra", "2026-10-07", 20, null),
    ]);
    expect(filas.map((f) => [f.identificacion, f.fecha, f.tipo, f.cantidad])).toEqual([
      ["1000000002", "2026-10-06", "hora_extra_diurna", "4.00"],
      ["1000000002", "2026-10-13", "recargo_nocturno", "3.00"],
      ["1000000002", "2026-10-11", "dominical", "8.00"],
      ["1000000002", "2026-10-20", "dia_no_trabajado", "1.0"],
      // 20 minutos = 0,333… horas: se redondea una vez a la centésima, mitad hacia arriba [S].
      ["1000000002", "2026-10-07", "hora_extra_diurna", "0.33"],
    ]);
    expect(fuera).toEqual([]);
  });

  it("la incapacidad y las vacaciones no entran: el cálculo de hoy no las liquida, y se dice", () => {
    const { filas, fuera } = novedadesParaElMotor([nov("n1", "incapacidad", "2026-10-06", null, "2.0"), nov("n2", "vacaciones", "2026-10-10", null, "5.0")]);
    expect(filas).toEqual([]);
    expect(fuera.map((f) => f.id)).toEqual(["n1", "n2"]);
    expect(fuera[0]?.porque).toBe("El cálculo de hoy no liquida incapacidades ni vacaciones: se registran a mano en World Office.");
  });

  it("caso dorado: horas extra, recargos, dominicales y un día de ausencia, iguales que si vinieran del archivo", () => {
    const delArchivo = procesarNomina(entrada([
      empleados([COCINERO, MINIMO]),
      novedades([
        ["1000000002", "2026-10-06", "hora_extra_diurna", 4],
        ["1000000002", "2026-10-13", "recargo_nocturno", 3],
        ["1000000002", "2026-10-11", "dominical", 8],
        ["1000000003", "2026-10-20", "dia_no_trabajado", 1],
      ]),
    ]));
    const deLaTabla = [
      nov("n1", "horas_extra", "2026-10-06", 240, null),
      nov("n2", "recargo_nocturno", "2026-10-13", 180, null),
      nov("n3", "recargo_dominical", "2026-10-11", 480, null),
      nov("n4", "ausencia", "2026-10-20", null, "1.0", CENTRO, "1000000003"),
    ];
    // Sin archivo de novedades: entran como uno nuevo de la sede.
    const sinArchivo = entrada([empleados([COCINERO, MINIMO])]);
    const conTabla = conNovedadesDeLaTabla(sinArchivo.fuentes, sinArchivo.contexto ?? [], deLaTabla);
    const desdeLaTabla = procesarNomina({ ...sinArchivo, fuentes: conTabla.fuentes, contexto: conTabla.contexto });
    expect(desdeLaTabla.excepciones).toEqual([]);
    expect(desdeLaTabla.reportes?.[0]?.filas).toEqual(delArchivo.reportes?.[0]?.filas);
    expect(desdeLaTabla.propuestas[0]?.total).toBe(delArchivo.propuestas[0]?.total);
    expect(desdeLaTabla.propuestas[0]?.lineas).toEqual(delArchivo.propuestas[0]?.lineas);
    // 4 h extra + 3 h recargo + 8 h dominical del cocinero = 54.762 + 11.500 + 78.857 = 145.119
    expect(desdeLaTabla.reportes?.[0]?.filas.find((f) => String(f.empleado).startsWith("Fabio Arbeláez"))?.extras_y_recargos).toBe("$ 145.119");
  });

  it("con archivo de novedades, se suman a sus filas; las de otra sede o mes no lo tocan", () => {
    const delArchivo = procesarNomina(entrada([
      empleados([COCINERO]),
      novedades([["1000000002", "2026-10-06", "hora_extra_diurna", 4], ["1000000002", "2026-10-13", "recargo_nocturno", 3]]),
    ]));
    const base = entrada([empleados([COCINERO]), novedades([["1000000002", "2026-10-06", "hora_extra_diurna", 4]])]);
    const conTabla = conNovedadesDeLaTabla(base.fuentes, base.contexto ?? [], [
      nov("n2", "recargo_nocturno", "2026-10-13", 180, null),
      nov("n9", "horas_extra", "2026-10-13", 600, null, CABLE),
      nov("n8", "horas_extra", "2026-11-03", 600, null),
    ]);
    const desdeLaTabla = procesarNomina({ ...base, fuentes: conTabla.fuentes, contexto: conTabla.contexto });
    expect(desdeLaTabla.reportes?.[0]?.filas).toEqual(delArchivo.reportes?.[0]?.filas);
    expect(desdeLaTabla.propuestas.map((d) => d.total)).toEqual(delArchivo.propuestas.map((d) => d.total));
    // Las fuentes que entraron no cambian de número ni de identificador (el estado de cada una lo lleva la base).
    expect(conTabla.fuentes.map((f) => f.id)).toEqual(base.fuentes.map((f) => f.id));
  });
});
