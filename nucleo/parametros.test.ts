// Una vigencia nueva de un parámetro: qué se acepta y qué no, antes de llegar a la base.
// Un parámetro no se edita: el contador agrega un valor con fecha de inicio, y el motor toma el que rige en la
// fecha de cada documento (motores/lectura.ts).
import { describe, expect, it } from "vitest";
import { lectorDeParametros } from "../motores/lectura";
import { PARAMETROS } from "../simulador/parametros";
import { GRUPOS_DE_DECISIONES, GRUPOS_FIJOS, clavesDelFormulario, esDecisionDeLaEmpresa, grupoDeParametro, historiaDeParametro, nombreDeParametro, queRige, unaFilaPorParametro, unidadDeClaveNueva, validarVigencia, valorCorto } from "./parametros";

describe("validar una vigencia nueva", () => {
  it("una tarifa se escribe como decimal entre cero y uno", () => {
    expect(validarVigencia({ clave: "ica.tarifa.17001", unidad: "tasa", valor: "0.009", vigente_desde: "2026-11-01", fuente: "Acuerdo municipal de ejemplo" })).toEqual({ ok: true, valor: "0.009" });
    // La coma decimal se acepta y se guarda con punto: nunca punto flotante, siempre texto.
    expect(validarVigencia({ clave: "ica.tarifa.17001", unidad: "tasa", valor: "0,009", vigente_desde: "2026-11-01", fuente: "Acuerdo" })).toEqual({ ok: true, valor: "0.009" });
    for (const malo of ["9 por mil", "1.5", "-0.01", "", "0.9%"]) {
      expect(validarVigencia({ clave: "ica.tarifa.17001", unidad: "tasa", valor: malo, vigente_desde: "2026-11-01", fuente: "Acuerdo" }).ok).toBe(false);
    }
  });

  it("un valor en pesos es un entero, sin puntos de miles ni decimales", () => {
    expect(validarVigencia({ clave: "nomina.salario_minimo", unidad: "pesos", valor: "1900000", vigente_desde: "2027-01-01", fuente: "Decreto del año siguiente" })).toEqual({ ok: true, valor: "1900000" });
    expect(validarVigencia({ clave: "nomina.salario_minimo", unidad: "pesos", valor: "1.900.000", vigente_desde: "2027-01-01", fuente: "Decreto" })).toEqual({ ok: true, valor: "1900000" });
    expect(validarVigencia({ clave: "nomina.salario_minimo", unidad: "pesos", valor: "1900000,50", vigente_desde: "2027-01-01", fuente: "Decreto" }).ok).toBe(false);
  });

  it("pide fecha de inicio y la norma o fuente que respalda el valor", () => {
    expect(validarVigencia({ clave: "ica.tarifa.17001", unidad: "tasa", valor: "0.009", vigente_desde: "1 de noviembre", fuente: "Acuerdo" })).toMatchObject({ ok: false });
    expect(validarVigencia({ clave: "ica.tarifa.17001", unidad: "tasa", valor: "0.009", vigente_desde: "2026-02-30", fuente: "Acuerdo" })).toMatchObject({ ok: false });
    const sinNorma = validarVigencia({ clave: "ica.tarifa.17001", unidad: "tasa", valor: "0.009", vigente_desde: "2026-11-01", fuente: "  " });
    expect(sinNorma).toMatchObject({ ok: false });
    if (!sinNorma.ok) expect(sinNorma.mensaje).toContain("norma");
  });

  it("los parámetros de texto con lista cerrada solo aceptan sus valores, y una hora es HH:MM", () => {
    expect(validarVigencia({ clave: "nomina.exoneracion_salud_sena_icbf", unidad: "texto", valor: "no", vigente_desde: "2027-01-01", fuente: "Estatuto Tributario, artículo 114-1" }).ok).toBe(true);
    expect(validarVigencia({ clave: "nomina.exoneracion_salud_sena_icbf", unidad: "texto", valor: "tal vez", vigente_desde: "2027-01-01", fuente: "x y z" }).ok).toBe(false);
    expect(validarVigencia({ clave: "tratamiento_iva_compras", unidad: "texto", valor: "descontable", vigente_desde: "2027-01-01", fuente: "Concepto del contador" }).ok).toBe(true);
    expect(validarVigencia({ clave: "nomina.inicio_jornada_nocturna", unidad: "hora", valor: "19:00", vigente_desde: "2027-01-01", fuente: "Ley 2466 de 2025" }).ok).toBe(true);
    expect(validarVigencia({ clave: "nomina.inicio_jornada_nocturna", unidad: "hora", valor: "7 pm", vigente_desde: "2027-01-01", fuente: "Ley 2466 de 2025" }).ok).toBe(false);
  });

  it("una clave nueva solo se abre para la tarifa de ICA de un municipio o la tolerancia de un producto", () => {
    expect(unidadDeClaveNueva("ica.tarifa.63001")).toBe("tasa");
    expect(unidadDeClaveNueva("inventarios.tolerancia.P001")).toBe("tasa");
    expect(unidadDeClaveNueva("ica.tarifa.armenia")).toBeNull();
    expect(unidadDeClaveNueva("nomina.cualquier_cosa")).toBeNull();
  });
});

describe("qué rige y cómo se nombra", () => {
  const filas = [
    { clave: "ica.tarifa.17001", valor: "0.007", vigente_desde: "2026-01-01" },
    { clave: "ica.tarifa.17001", valor: "0.009", vigente_desde: "2026-11-01" },
    { clave: "nomina.divisor_horas_mes", valor: "210", vigente_desde: "2026-07-15" },
  ];

  it("rige la fila de mayor fecha de inicio que no pase del día consultado", () => {
    expect(queRige(filas, "ica.tarifa.17001", "2026-10-31")?.valor).toBe("0.007");
    expect(queRige(filas, "ica.tarifa.17001", "2026-11-01")?.valor).toBe("0.009");
    expect(queRige(filas, "nomina.divisor_horas_mes", "2026-07-14")).toBeUndefined();
    // Es la misma regla que usan los motores.
    const leer = lectorDeParametros(filas.map((f) => ({ ...f, unidad: "tasa", estado: "supuesto" as const })), "2026-10-31");
    expect(leer("ica.tarifa.17001")).toBe("0.007");
  });

  it("cada clave se lee en palabras", () => {
    expect(nombreDeParametro("nomina.salario_minimo")).toBe("Salario mínimo mensual");
    expect(nombreDeParametro("ica.tarifa.17001")).toBe("Tarifa de ICA del municipio 17001");
    expect(nombreDeParametro("cuenta.nomina.sueldos")).toBe("Cuenta: nomina sueldos");
    expect(nombreDeParametro("algo.sin_nombre")).toBe("Algo sin nombre");
  });
});

describe("R37: la extra en domingo o festivo pasa del 100 %", () => {
  const nueva = (clave: string, valor: string) => validarVigencia({ clave, unidad: "tasa", valor, vigente_desde: "2027-07-01", fuente: "Ley 2466 de 2025, art. 14" });
  it("la extra dominical acepta hasta el 300 %; las demás tarifas siguen entre 0 y 1", () => {
    expect(nueva("nomina.hora_extra_diurna_dominical_festiva", "1.25")).toEqual({ ok: true, valor: "1.25" });
    expect(nueva("nomina.hora_extra_nocturna_dominical_festiva", "1,75")).toEqual({ ok: true, valor: "1.75" });
    expect(nueva("nomina.hora_extra_nocturna_dominical_festiva", "3.5").ok).toBe(false);
    expect(nueva("nomina.recargo_dominical_festivo", "1.00")).toEqual({ ok: true, valor: "1.00" });
    expect(nueva("nomina.recargo_nocturno", "1.35").ok).toBe(false);
  });
});

// R54 · Parámetros por grupos (regla 8; maquetas/limpieza/_partes/80-parametros.js). Qué grupo lleva cada clave lo dice
// una tabla de nucleo/parametros.ts; la pantalla pinta una fila por parámetro y la historia va en su panel.
describe("R54: los grupos de Parámetros", () => {
  const sembradas = [...new Set(PARAMETROS.map((p) => p.clave))];
  const todos = [...GRUPOS_DE_DECISIONES, ...GRUPOS_FIJOS];
  // El predicado de «Operación» de hoy (app/(privado)/parametros/page.tsx antes de R54), copiado tal cual.
  const operacionDeAntes = (c: string) => !c.startsWith("cuenta.") && !c.startsWith("nomina.") && !/^(ica|impoconsumo|retefuente|datafono)\./.test(c) && c !== "tratamiento_iva_compras";

  it("toda clave sembrada cae en un grupo y solo en uno", () => {
    expect(sembradas.length).toBeGreaterThan(100);
    for (const clave of sembradas) {
      const dondeCae = todos.filter((g) => g.incluye(clave));
      expect(dondeCae.map((g) => g.nombre), clave).toHaveLength(1);
      expect(grupoDeParametro(clave).nombre).toBe(dondeCae[0]?.nombre);
    }
    // También las claves que se abren a mano: un municipio, un producto y los prefijos de World Office.
    for (const clave of ["ica.tarifa.63001", "inventarios.tolerancia.P001", "wo.prefijo.causacion_dian", "algo.que.nadie.conoce"]) expect(todos.filter((g) => g.incluye(clave)), clave).toHaveLength(1);
    expect(grupoDeParametro("ica.tarifa.63001").nombre).toBe("Impuestos y retenciones");
    expect(grupoDeParametro("inventarios.tolerancia.P001").nombre).toBe("Inventarios");
  });

  it("los nombres de los grupos son los de la maqueta, y «Ver los fijos» trae nómina, impuestos y cuentas", () => {
    expect(GRUPOS_FIJOS.map((g) => g.nombre)).toEqual(["Nómina", "Impuestos y retenciones", "Cuentas contables"]);
    expect(GRUPOS_DE_DECISIONES.map((g) => g.nombre).slice(0, 7)).toEqual(["Compras", "Soportes en papel", "Conciliación", "Inventarios", "Planeación de compras", "Redondeo", "Terceros y World Office"]);
    expect(grupoDeParametro("nomina.salario_minimo").nombre).toBe("Nómina");
    expect(grupoDeParametro("cuenta.bancos").nombre).toBe("Cuentas contables");
    expect(grupoDeParametro("tratamiento_iva_compras").nombre).toBe("Impuestos y retenciones");
    expect(grupoDeParametro("cruce.tolerancia").nombre).toBe("Conciliación");
  });

  it("«Decisiones de la empresa» son las de «Operación» de hoy, salvo la retención de ICA en compras, que es tarifa del municipio (D182 [S])", () => {
    for (const clave of sembradas) {
      const esperado = operacionDeAntes(clave) && !clave.startsWith("reteica.");
      expect(esDecisionDeLaEmpresa(clave), clave).toBe(esperado);
    }
    expect(esDecisionDeLaEmpresa("reteica.tarifa.17001")).toBe(false);
    expect(grupoDeParametro("reteica.tarifa.17001").nombre).toBe("Impuestos y retenciones");
  });

  it("a la dueña el formulario le ofrece solo las decisiones de la empresa; al contador, todas", () => {
    const claves = ["nomina.salario_minimo", "cruce.tolerancia", "redondeo.modo", "cuenta.bancos", "ica.tarifa.17001"];
    expect(clavesDelFormulario(claves, "dueno")).toEqual(["cruce.tolerancia", "redondeo.modo"]);
    expect(clavesDelFormulario(claves, "contador")).toEqual(claves);
    expect(clavesDelFormulario(claves, "auxiliar")).toEqual([]);
  });

  it("una fila por parámetro, con el valor que rige hoy, y la historia en su panel", () => {
    const filas = [
      { id: "1", clave: "cruce.tolerancia", valor: "100", unidad: "centavos", vigente_desde: "2026-01-01", fuente: "Decisión", estado: "supuesto" },
      { id: "2", clave: "cruce.tolerancia", valor: "200", unidad: "centavos", vigente_desde: "2026-11-01", fuente: "Decisión nueva", estado: "verificado" },
      { id: "3", clave: "cruce.tolerancia", valor: "300", unidad: "centavos", vigente_desde: "2027-01-01", fuente: "La del año que viene", estado: "supuesto" },
      { id: "4", clave: "nomina.divisor_horas_mes", valor: "210", unidad: "horas", vigente_desde: "2027-07-15", fuente: "Ley", estado: "supuesto" },
    ];
    const una = unaFilaPorParametro(filas, "2026-11-10");
    expect(una.map((f) => [f.clave, f.valor])).toEqual([["cruce.tolerancia", "200"], ["nomina.divisor_horas_mes", "210"]]);
    const h = historiaDeParametro(filas, "cruce.tolerancia", "2026-11-10");
    expect(h.rige?.id).toBe("2");
    expect(h.otras.map((o) => [o.fila.id, o.situacion])).toEqual([["3", "Regirá desde el 1 de enero de 2027"], ["1", "Reemplazado por uno posterior"]]);
    // Un parámetro que todavía no rige: la fila muestra el primero que regirá, y el panel lo dice.
    const futuro = historiaDeParametro(filas, "nomina.divisor_horas_mes", "2026-11-10");
    expect(futuro.rige).toBeUndefined();
    expect(futuro.otras.map((o) => o.situacion)).toEqual(["Regirá desde el 15 de julio de 2027"]);
  });

  it("en la fila, una tarifa se lee en por ciento; lo demás, como en el panel", () => {
    expect(valorCorto("0.025", "tasa")).toBe("2,5 %");
    expect(valorCorto("1750905", "pesos")).toBe("$ 1.750.905");
    expect(valorCorto("3", "dias")).toBe("3 días");
  });
});
