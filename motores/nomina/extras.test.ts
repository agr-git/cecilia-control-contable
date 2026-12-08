// R37 · Casos dorados de las horas extra y los recargos dominicales y festivos, resueltos a mano, al peso.
// AVISO: ningún contador validó estos cálculos (D78). Los porcentajes salen de la norma con su fuente pública
// (Código Sustantivo del Trabajo, art. 168 y 179; Ley 2466 de 2025, art. 10 y 14; Ley 2101 de 2021), consultada el
// 29/11/2026 en la documentación pública (actualicese.com, gerencie.com, buk.co): ver simulador/parametros.ts.
//
// Salario de todos los casos: 2.300.000 (el cocinero de los casos de motor.test.ts). Valor de la hora: salario ÷ el
// divisor de horas del mes que regía en la fecha de la novedad; se redondea una sola vez, al final de cada cuenta.
import { describe, expect, it } from "vitest";
import { PARAMETROS as SEMBRADOS } from "../../simulador/parametros";
import type { EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../tipos";
import { claseDeHora, comoSePaga, diaDe, horaEnPantalla, porcentajeDeLaNovedad, tipoDelMotor } from "./extras";
import { procesarNomina } from "./motor";
import { novedadesParaElMotor, type NovedadDeLaTabla } from "./novedades";

const CENTRO: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const p = (clave: string, valor: string, unidad: string, desde: string, fuente: string): ParametroEntrada => ({ clave, valor, unidad, vigente_desde: desde, estado: "supuesto", fuente });
// Los parámetros sembrados, más lo que hace falta para el caso de diciembre de 2025: el salario mínimo y el auxilio de
// 2025, y los que la siembra fija «desde el 1 de enero de 2026» por no saber su inicio (redondeo, aportes, cuentas).
const SIN_FECHA = new Set(["nomina.salario_minimo", "nomina.auxilio_transporte", "nomina.auxilio_transporte.tope", "nomina.festivos"]);
const PARAMETROS: ParametroEntrada[] = [
  ...SEMBRADOS.map((s) => p(s.clave, s.valor, s.unidad, s.desde, s.fuente)),
  ...SEMBRADOS.filter((s) => s.desde === "2026-01-01" && !SIN_FECHA.has(s.clave)).map((s) => p(s.clave, s.valor, s.unidad, "2025-01-01", s.fuente)),
  p("nomina.auxilio_transporte.tope", "2", "salarios_minimos", "2025-01-01", "Decreto 1573 de 2024"),
  p("nomina.salario_minimo", "1423500", "pesos", "2025-01-01", "Decreto 1572 de 2024"),
  p("nomina.auxilio_transporte", "200000", "pesos", "2025-01-01", "Decreto 1573 de 2024"),
];

const csv = (encabezado: string, filas: (string | number)[][]): string => [encabezado, ...filas.map((f) => f.join(","))].join("\n") + "\n";
const fuente = (id: string, tipo: string, contenido: string, periodo: string): FuenteEntrada =>
  ({ id, sede_id: CENTRO.id, modulo: "nomina", periodo, tipo, nombre: `${id}.csv`, formato: "csv", contenido, ocurrencia: 1, cargada_en: `${periodo}-28T15:00:00Z` });
const COCINERO = ["1000000002", "Fabio Arbeláez", "Cocinero", "indefinido", 2300000, "2024-02-15"];

function liquidar(periodo: string, novedades: (string | number)[][], parametros = PARAMETROS) {
  const entrada: EntradaMotor = {
    fuentes: [
      fuente("empleados", "empleados", csv("identificacion,nombre,cargo,tipo_contrato,salario,fecha_ingreso", [COCINERO]), periodo),
      fuente("novedades", "novedades", csv("identificacion,fecha,tipo,cantidad", novedades.map((n) => ["1000000002", ...n])), periodo),
    ],
    sedes: [CENTRO], catalogo: [], reglas: [], parametros, existentes: [],
  };
  const resultado = procesarNomina(entrada);
  const fila = resultado.reportes?.[0]?.filas[0];
  return { ...resultado, fila, cuenta: String(fila?.la_cuenta ?? ""), extras: resultado.propuestas[0]?.lineas.find((l) => l.cuenta === "510515")?.debito ?? 0n };
}

describe("R37: los tipos de hora del Código, con su porcentaje vigente y su fuente, en parámetros", () => {
  const vigente = (clave: string, fecha: string): ParametroEntrada | undefined =>
    PARAMETROS.filter((x) => x.clave === clave && x.vigente_desde <= fecha).sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))[0];

  it("el recargo dominical y festivo sube por etapas cada 1 de julio (Ley 2466 de 2025, art. 14)", () => {
    expect(vigente("nomina.recargo_dominical_festivo", "2025-06-30")?.valor).toBe("0.75");
    expect(vigente("nomina.recargo_dominical_festivo", "2025-07-01")?.valor).toBe("0.80");
    expect(vigente("nomina.recargo_dominical_festivo", "2026-07-01")?.valor).toBe("0.90");
    expect(vigente("nomina.recargo_dominical_festivo", "2027-07-01")?.valor).toBe("1.00");
  });

  it("la extra dominical o festiva es la extra más el recargo dominical, en cada vigencia, y cita su norma", () => {
    for (const fecha of ["2025-03-01", "2025-07-01", "2026-07-01", "2027-07-01"]) {
      const dominical = Number(vigente("nomina.recargo_dominical_festivo", fecha)?.valor);
      expect(Number(vigente("nomina.hora_extra_diurna_dominical_festiva", fecha)?.valor)).toBeCloseTo(0.25 + dominical, 10);
      expect(Number(vigente("nomina.hora_extra_nocturna_dominical_festiva", fecha)?.valor)).toBeCloseTo(0.75 + dominical, 10);
    }
    for (const clave of ["nomina.hora_extra_diurna_dominical_festiva", "nomina.hora_extra_nocturna_dominical_festiva", "nomina.recargo_dominical_festivo", "nomina.inicio_jornada_nocturna"]) {
      for (const fila of PARAMETROS.filter((x) => x.clave === clave)) expect(fila.fuente ?? "").toMatch(/Ley 2466 de 2025|Código Sustantivo del Trabajo|Ley 789 de 2002|Ley 1846 de 2017/);
    }
  });

  it("la jornada nocturna empieza a las 19:00 desde el 25/12/2025 y la hora ordinaria baja con la jornada de la Ley 2101", () => {
    expect(vigente("nomina.inicio_jornada_nocturna", "2025-12-24")?.valor).toBe("21:00");
    expect(vigente("nomina.inicio_jornada_nocturna", "2025-12-25")?.valor).toBe("19:00");
    expect(vigente("nomina.divisor_horas_mes", "2025-07-14")?.valor).toBe("230");
    expect(vigente("nomina.divisor_horas_mes", "2025-07-15")?.valor).toBe("220");
    expect(vigente("nomina.divisor_horas_mes", "2026-07-14")?.valor).toBe("220");
    expect(vigente("nomina.divisor_horas_mes", "2026-07-15")?.valor).toBe("210");
  });
});

describe("R37: el día de la novedad sale del calendario", () => {
  const CALENDARIO_2026 = PARAMETROS.find((x) => x.clave === "nomina.festivos" && x.vigente_desde === "2026-01-01")?.valor;
  it("domingo, festivo, día ordinario y año sin calendario", () => {
    expect(diaDe("2026-10-18", CALENDARIO_2026)).toEqual({ domingo: true, festivo: false, sinCalendario: false });
    expect(diaDe("2026-10-12", CALENDARIO_2026)).toEqual({ domingo: false, festivo: true, sinCalendario: false });
    expect(diaDe("2026-10-13", CALENDARIO_2026)).toEqual({ domingo: false, festivo: false, sinCalendario: false });
    // 2027 no está sembrado: el calendario que rige es el de 2026 y no dice nada de 2027. Solo se reconocen los domingos.
    expect(diaDe("2027-01-11", CALENDARIO_2026)).toEqual({ domingo: false, festivo: false, sinCalendario: true });
    expect(diaDe("2027-01-10", undefined)).toEqual({ domingo: true, festivo: false, sinCalendario: true });
  });
  it("la clase de la hora: el tipo y el día", () => {
    const domingo = { domingo: true, festivo: false, sinCalendario: false };
    const martes = { domingo: false, festivo: false, sinCalendario: false };
    expect(claseDeHora("hora_extra_diurna", martes).parametros).toEqual(["nomina.hora_extra_diurna"]);
    expect(claseDeHora("hora_extra_nocturna", domingo).parametros).toEqual(["nomina.hora_extra_nocturna_dominical_festiva"]);
    expect(claseDeHora("recargo_nocturno", domingo).parametros).toEqual(["nomina.recargo_nocturno", "nomina.recargo_dominical_festivo"]);
    expect(claseDeHora("dominical", martes).parametros).toEqual(["nomina.recargo_dominical_festivo"]);
    expect(claseDeHora("dominical_nocturno", martes).parametros).toEqual(["nomina.recargo_nocturno", "nomina.recargo_dominical_festivo"]);
  });
});

describe("R37: casos dorados", () => {
  it("extra diurna un martes: igual que antes de R37", () => {
    // 2026-10-06 es martes. 4 × 2.300.000 × 1,25 ÷ 210 = 54.761,90 → 54.762 (CST, art. 168: 25 %).
    const { cuenta, extras, propuestas } = liquidar("2026-10", [["2026-10-06", "hora_extra_diurna", 4]]);
    expect(extras).toBe(5_476_200n);
    expect(cuenta).toContain("4 horas extra diurnas, con el 25 %");
    expect(cuenta).toContain("= $ 54.762");
    expect(propuestas[0]?.explicacion.alertas).toEqual([]);
  });

  it("extra nocturna un domingo: el 75 % de la extra más el 90 % del dominical", () => {
    // 2026-10-18 es domingo. 2 × 2.300.000 × 2,65 ÷ 210 = 58.047,62 → 58.048.
    const { cuenta, extras, propuestas } = liquidar("2026-10", [["2026-10-18", "hora_extra_nocturna", 2]]);
    expect(extras).toBe(5_804_800n);
    expect(cuenta).toContain("2 horas extra nocturnas en domingo, con el 165 %");
    expect(cuenta).toContain("75 % de la extra nocturna más 90 % del recargo dominical o festivo");
    expect(cuenta).toContain("de noche desde las 19:00");
    expect(cuenta).toContain("× 2,65 ÷ 210");
    expect(cuenta).toContain("= $ 58.048");
    expect(propuestas[0]?.explicacion.alertas).toEqual([]);
  });

  it("recargo en festivo: el nocturno y el dominical, solo el recargo; el dominical de día, como antes", () => {
    // 2026-10-12 es festivo (Día de la Raza, corrido al lunes). 3 × 2.300.000 × 1,25 ÷ 210 = 41.071,43 → 41.071.
    //   8 horas dominicales, 90 %: 8 × 2.300.000 × 0,90 ÷ 210 = 78.857,14 → 78.857. Total 119.928.
    const { cuenta, extras } = liquidar("2026-10", [["2026-10-12", "recargo_nocturno", 3], ["2026-10-12", "dominical", 8]]);
    expect(cuenta).toContain("3 horas de recargo nocturno en festivo, 125 %, solo el recargo");
    expect(cuenta).toContain("= $ 41.071");
    expect(cuenta).toContain("8 horas dominicales o festivas, 90 %, solo el recargo");
    expect(cuenta).toContain("= $ 78.857");
    expect(extras).toBe(11_992_800n);
  });

  it("la hora ordinaria de noche en domingo o festivo que dice el archivo", () => {
    // dominical_nocturno, 2026-10-25 (domingo): 4 × 2.300.000 × 1,25 ÷ 210 = 54.761,90 → 54.762.
    const { cuenta, extras } = liquidar("2026-10", [["2026-10-25", "dominical_nocturno", 4]]);
    expect(extras).toBe(5_476_200n);
    expect(cuenta).toContain("4 horas de recargo nocturno en domingo, 125 %, solo el recargo");
  });

  it("a caballo del 1 de julio de 2026 (dominical de 80 % a 90 %) y del 15 de julio (42 horas: divisor de 220 a 210)", () => {
    // Junio: 2026-06-28 es domingo, 80 % y 220 h: 2 × 2.300.000 × 2,05 ÷ 220 = 42.863,64 → 42.864.
    expect(liquidar("2026-06", [["2026-06-28", "hora_extra_diurna", 2]]).extras).toBe(4_286_400n);
    // Julio: 2026-07-05, domingo, 90 % y todavía 220 h: 2 × 2.300.000 × 2,15 ÷ 220 = 44.954,55 → 44.955.
    //        2026-07-19, domingo, 90 % y 210 h:           2 × 2.300.000 × 2,15 ÷ 210 = 47.095,24 → 47.095.  Total 92.050.
    const julio = liquidar("2026-07", [["2026-07-05", "hora_extra_diurna", 2], ["2026-07-19", "hora_extra_diurna", 2]]);
    expect(julio.extras).toBe(9_205_000n);
    expect(julio.cuenta).toContain("× 2,15 ÷ 220 horas del mes");
    expect(julio.cuenta).toContain("× 2,15 ÷ 210 horas del mes");
    expect(julio.cuenta).toContain("= $ 44.955");
    expect(julio.cuenta).toContain("= $ 47.095");
  });

  it("a caballo del 25 de diciembre de 2025: la jornada nocturna empieza a las 21:00 antes y a las 19:00 después", () => {
    // Diciembre de 2025: 80 % y 220 h. 2025-12-21 y 2025-12-28 son domingos; 2025-12-25, festivo.
    //   Cada una: 1 × 2.300.000 × 2,55 ÷ 220 = 26.659,09 → 26.659. Tres: 79.977.
    const { cuenta, extras } = liquidar("2025-12", [["2025-12-21", "hora_extra_nocturna", 1], ["2025-12-25", "hora_extra_nocturna", 1], ["2025-12-28", "hora_extra_nocturna", 1]]);
    expect(extras).toBe(7_997_700n);
    expect(cuenta).toContain("de noche desde las 21:00");
    expect(cuenta).toContain("de noche desde las 19:00");
    expect(cuenta).toContain("1 hora extra nocturna en festivo, con el 155 %");
  });

  it("una fecha de un año sin calendario se liquida solo con los domingos y la nómina lo avisa", () => {
    // 2027-01-11 es festivo (Reyes, corrido al lunes), pero 2027 no está en el calendario: se paga como extra diurna.
    //   Los demás parámetros de 2027 son los de 2026, que siguen rigiendo.
    const { extras, propuestas } = liquidar("2027-01", [["2027-01-11", "hora_extra_diurna", 4]]);
    expect(extras).toBe(5_476_200n);
    expect(propuestas[0]?.explicacion.alertas.join(" ")).toContain("No está el calendario de festivos de 2027");
  });
});

describe("R37: la novedad que reporta la sede", () => {
  const n = (tipo: string, jornada: string | null, minutos = 180): NovedadDeLaTabla => ({ id: tipo + String(jornada), sede_id: "s", periodo: "2026-11", empleado: "1", tipo, fecha: "2026-11-02", minutos, dias: null, jornada });
  it("la jornada decide el tipo del motor", () => {
    expect(tipoDelMotor("horas_extra", "nocturna")).toBe("hora_extra_nocturna");
    expect(tipoDelMotor("horas_extra", "diurna")).toBe("hora_extra_diurna");
    expect(tipoDelMotor("horas_extra", null)).toBe("hora_extra_diurna"); // la historia de antes de R37
    expect(tipoDelMotor("recargo_nocturno", "nocturna")).toBe("recargo_nocturno");
    expect(tipoDelMotor("recargo_dominical", "nocturna")).toBe("dominical_nocturno");
    expect(tipoDelMotor("recargo_dominical", "diurna")).toBe("dominical");
    expect(novedadesParaElMotor([n("horas_extra", "nocturna")]).filas[0]).toMatchObject({ tipo: "hora_extra_nocturna", cantidad: "3.00" });
  });
  it("la novedad dice cómo se va a pagar", () => {
    expect(comoSePaga({ tipo: "horas_extra", jornada: "nocturna", fecha: "2026-11-02", dominical_o_festivo: true })).toBe("Se paga como hora extra nocturna en festivo");
    expect(comoSePaga({ tipo: "horas_extra", jornada: "diurna", fecha: "2026-11-08", dominical_o_festivo: true })).toBe("Se paga como hora extra diurna en domingo");
    expect(comoSePaga({ tipo: "horas_extra", jornada: "diurna", fecha: "2026-11-03", dominical_o_festivo: false })).toBe("Se paga como hora extra diurna");
    expect(comoSePaga({ tipo: "recargo_nocturno", jornada: "nocturna", fecha: "2026-11-03", dominical_o_festivo: false })).toBe("Se paga como recargo nocturno");
    expect(comoSePaga({ tipo: "recargo_dominical", jornada: "nocturna", fecha: "2026-11-16", dominical_o_festivo: true })).toBe("Se paga como recargo festivo de noche");
    expect(comoSePaga({ tipo: "recargo_dominical", jornada: "diurna", fecha: "2026-11-08", dominical_o_festivo: true })).toBe("Se paga como recargo dominical de día");
    expect(comoSePaga({ tipo: "recargo_dominical", jornada: "diurna", fecha: "2026-11-10", dominical_o_festivo: false })).toBe("Se paga como recargo dominical o festivo de día, pero esa fecha no es domingo ni festivo");
    expect(comoSePaga({ tipo: "horas_extra", jornada: null, fecha: "2026-11-03", dominical_o_festivo: false })).toBe("Se paga como hora extra diurna: no se dijo si fue de día o de noche");
    expect(comoSePaga({ tipo: "ausencia", jornada: null, fecha: "2026-11-03", dominical_o_festivo: false })).toBeNull();
  });
});

describe("R37: la hora de la noche en pantalla", () => {
  it("«19:00» es «7:00 p. m.»; «21:00», «9:00 p. m.»; lo que no es hora, nada", () => {
    expect(horaEnPantalla("19:00")).toBe("7:00 p. m.");
    expect(horaEnPantalla("21:00")).toBe("9:00 p. m.");
    expect(horaEnPantalla("06:30")).toBe("6:30 a. m.");
    expect(horaEnPantalla("12:00")).toBe("12:00 p. m.");
    expect(horaEnPantalla("noche")).toBeNull();
  });
});

// #52 (QA de T5, B117): el contador ve, junto a la novedad, el porcentaje que rige en su fecha, con la misma frase que
// la explicación de la liquidación. La sede no lo ve (sin montos ni porcentajes en Mi sede).
describe("porcentajeDeLaNovedad (A163, #52)", () => {
  const filas = PARAMETROS;
  it("extra nocturna en el festivo del 2 de noviembre de 2026: con el 165 % (75 % de la extra nocturna más 90 % del dominical)", () => {
    expect(porcentajeDeLaNovedad({ tipo: "horas_extra", jornada: "nocturna", fecha: "2026-11-02" }, filas)).toBe("con el 165 %");
  });
  it("extra diurna un martes: con el 25 %; sin jornada, como diurna", () => {
    expect(porcentajeDeLaNovedad({ tipo: "horas_extra", jornada: "diurna", fecha: "2026-11-03" }, filas)).toBe("con el 25 %");
    expect(porcentajeDeLaNovedad({ tipo: "horas_extra", jornada: null, fecha: "2026-11-03" }, filas)).toBe("con el 25 %");
  });
  it("recargo nocturno en domingo: 125 %, solo el recargo (35 % más 90 %); el dominical antes del 1/7/2026, 80 %", () => {
    expect(porcentajeDeLaNovedad({ tipo: "recargo_nocturno", jornada: "nocturna", fecha: "2026-11-08" }, filas)).toBe("125 %, solo el recargo");
    expect(porcentajeDeLaNovedad({ tipo: "recargo_dominical", jornada: "diurna", fecha: "2026-06-07" }, filas)).toBe("80 %, solo el recargo");
  });
  it("una incapacidad no tiene porcentaje, y sin el parámetro tampoco", () => {
    expect(porcentajeDeLaNovedad({ tipo: "incapacidad", jornada: null, fecha: "2026-11-03" }, filas)).toBeNull();
    expect(porcentajeDeLaNovedad({ tipo: "horas_extra", jornada: "diurna", fecha: "2026-11-03" }, [])).toBeNull();
  });
});
