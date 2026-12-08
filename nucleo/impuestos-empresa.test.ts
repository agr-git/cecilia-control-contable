// R8 (decisión 0005, i): los impuestos nacionales se ven a nivel empresa, aparte del cierre por sede. Caso dorado:
// la retención de las tres sedes se suma al peso. Escrita antes que nucleo/impuestos-empresa.ts.
import { describe, expect, it } from "vitest";
import { centavos, sumar } from "./dinero";
import { bimestreDe, cabecerasDeImpuestos, impuestosDeLaEmpresa, lineaSinRecalcular, veredictoDeImpuestos, type EntradaImpuestosEmpresa } from "./impuestos-empresa";

// Pesos enteros, o centavos con «n» cuando hay fracción: sin punto flotante (prohibición 4).
const c = (valor: number | bigint) => centavos(typeof valor === "bigint" ? valor : BigInt(valor) * 100n);
const CERO = c(0);
const linea = (cuenta: string, debito: number | bigint, credito: number | bigint) => ({ cuenta, debito: c(debito), credito: c(credito) });

const SEDES = [{ id: "a", nombre: "Cable" }, { id: "b", nombre: "Centro" }, { id: "c", nombre: "Circunvalar" }];

function entrada(): EntradaImpuestosEmpresa {
  return {
    periodo: "2026-10",
    sedes: SEDES,
    regimen: "impoconsumo",
    cuentas: { retefuente: ["236540", "236525"], anticipoRetefuente: "135515", anticipoIca: "135518" },
    documentos: [
      // Centro: dos facturas con retención (compras 2,5 % y servicios 4 %) y una sin.
      { sede_id: "b", modulo: "compras", fecha: "2026-10-03", estado: "confirmado", lineas: [linea("143505", 1_000_000, 0), linea("236540", 0, 25_000), linea("220505", 0, 975_000)] },
      { sede_id: "b", modulo: "compras", fecha: "2026-10-09", estado: "confirmado", lineas: [linea("513525", 300_000, 0), linea("236525", 0, 12_000), linea("220505", 0, 288_000)] },
      { sede_id: "b", modulo: "compras", fecha: "2026-10-12", estado: "en_revision", lineas: [linea("143505", 50_000, 0), linea("220505", 0, 50_000)] },
      // Cable: una retención y una nota crédito que revierte parte.
      { sede_id: "a", modulo: "compras", fecha: "2026-10-05", estado: "confirmado", lineas: [linea("143505", 2_000_000, 0), linea("236540", 0, 50_000), linea("220505", 0, 1_950_000)] },
      { sede_id: "a", modulo: "compras", fecha: "2026-10-20", estado: "confirmado", lineas: [linea("220505", 97_500, 0), linea("236540", 2_500, 0), linea("143505", 0, 100_000)] },
      // Circunvalar: una retención de 1.333,33 (centavos que se suman sin redondear).
      { sede_id: "c", modulo: "compras", fecha: "2026-10-15", estado: "en_revision", lineas: [linea("143505", 5_333_333n, 0), linea("236540", 0, 133_333n), linea("220505", 0, 52_000)] },
      // Datáfonos: lo que el adquirente le retuvo a la empresa.
      { sede_id: "b", modulo: "conciliacion", fecha: "2026-10-11", estado: "confirmado", lineas: [linea("111005", 960_000, 0), linea("135515", 15_000, 0), linea("135518", 4_200, 0), linea("530515", 20_800, 0), linea("138095", 0, 1_000_000)] },
      { sede_id: "a", modulo: "conciliacion", fecha: "2026-10-18", estado: "confirmado", lineas: [linea("111005", 480_000, 0), linea("135515", 7_500, 0), linea("135518", 2_100, 0), linea("530515", 10_400, 0), linea("138095", 0, 500_000)] },
      // Lo descartado no cuenta, ni lo de otro mes.
      { sede_id: "c", modulo: "compras", fecha: "2026-10-16", estado: "descartado", lineas: [linea("143505", 100_000, 0), linea("236540", 0, 9_999), linea("220505", 0, 90_001)] },
      { sede_id: "c", modulo: "compras", fecha: "2026-09-30", estado: "confirmado", lineas: [linea("143505", 100_000, 0), linea("236540", 0, 7_777), linea("220505", 0, 92_223)] },
    ],
    ventas: [
      { sede_id: "a", fecha: "2026-10-01", impuesto: c(8_000) },
      { sede_id: "b", fecha: "2026-10-02", impuesto: c(16_000) },
      { sede_id: "c", fecha: "2026-10-03", impuesto: c(4_000) },
      { sede_id: "c", fecha: "2026-09-29", impuesto: c(2_000) }, // septiembre: cuenta en el bimestre, no en el mes
      { sede_id: "c", fecha: "2026-08-29", impuesto: c(1_000) }, // agosto: otro bimestre
    ],
    diferencias: [
      { sede_id: "a", concepto: "Retención en la fuente practicada en compras", base: c(2_000_000), esperado: c(50_000), registrado: c(50_000) },
      { sede_id: "b", concepto: "Retención en la fuente practicada en compras", base: c(1_300_000), esperado: c(37_000), registrado: c(37_000) },
      { sede_id: "c", concepto: "Retención en la fuente practicada en compras", base: c(52_000), esperado: c(1_300), registrado: c(133_333n) },
      { sede_id: "a", concepto: "Impuesto al consumo de las ventas", base: c(100_000), esperado: c(8_000), registrado: c(8_000) },
      { sede_id: "b", concepto: "Impuesto al consumo de las ventas", base: c(200_000), esperado: c(16_000), registrado: c(16_000) },
    ],
  };
}

describe("impuestos de la empresa", () => {
  it("caso dorado: la retención de las tres sedes se suma al peso", () => {
    const r = impuestosDeLaEmpresa(entrada());
    expect(r.retencion.porSede.map((s) => [s.sede, s.practicada])).toEqual([
      ["Cable", c(47_500)],
      ["Centro", c(37_000)],
      ["Circunvalar", c(133_333n)],
    ]);
    expect(r.retencion.total.practicada).toBe(c(8_583_333n));
    expect(r.retencion.total.datafonoRetefuente).toBe(c(22_500));
    expect(r.retencion.total.datafonoReteica).toBe(c(6_300));
  });

  it("impuesto al consumo del mes por sede y del bimestre, según el régimen", () => {
    const r = impuestosDeLaEmpresa(entrada());
    expect(r.ventas.nombre).toBe("Impuesto al consumo");
    expect(r.ventas.bimestre).toEqual({ nombre: "septiembre y octubre de 2026", desde: "2026-09", hasta: "2026-10" });
    expect(r.ventas.porSede.map((s) => [s.sede, s.delMes])).toEqual([["Cable", c(8_000)], ["Centro", c(16_000)], ["Circunvalar", c(4_000)]]);
    expect(r.ventas.delMes).toBe(c(28_000));
    expect(r.ventas.delBimestre).toBe(c(30_000));
    expect(impuestosDeLaEmpresa({ ...entrada(), regimen: "iva" }).ventas.nombre).toBe("IVA de las ventas");
  });

  it("las diferencias de las sedes, sumadas por concepto a nivel empresa", () => {
    const r = impuestosDeLaEmpresa(entrada());
    expect(r.diferencias).toEqual([
      { concepto: "Retención en la fuente practicada en compras", base: c(3_352_000), esperado: c(88_300), registrado: c(8_833_333n), diferencia: c(3_333n), sedesConDiferencia: ["Circunvalar"], sinRecalcular: CERO, sinRecalcularCuantas: 0 },
      { concepto: "Impuesto al consumo de las ventas", base: c(300_000), esperado: c(24_000), registrado: c(24_000), diferencia: CERO, sedesConDiferencia: [], sinRecalcular: CERO, sinRecalcularCuantas: 0 },
    ]);
  });

  it("los bimestres del impuesto al consumo", () => {
    expect(bimestreDe("2026-01")).toEqual({ nombre: "enero y febrero de 2026", desde: "2026-01", hasta: "2026-02" });
    expect(bimestreDe("2026-12")).toEqual({ nombre: "noviembre y diciembre de 2026", desde: "2026-11", hasta: "2026-12" });
  });
});

describe("R40: la retención de ICA de la empresa, la practicada y la que le practicaron, por municipio", () => {
  const PRACTICADA = "Retención de ICA practicada a proveedores";
  const conMunicipios = (): EntradaImpuestosEmpresa => ({
    ...entrada(),
    // Cable y Centro en Manizales; Circunvalar en Pereira.
    sedes: [{ id: "a", nombre: "Cable", municipio: "Manizales (17001)" }, { id: "b", nombre: "Centro", municipio: "Manizales (17001)" }, { id: "c", nombre: "Circunvalar", municipio: "Pereira (66001)" }],
    diferencias: [
      ...entrada().diferencias,
      { sede_id: "a", concepto: PRACTICADA, base: c(2_000_000), esperado: c(10_000), registrado: c(10_000) },
      { sede_id: "b", concepto: PRACTICADA, base: c(1_800_000), esperado: c(9_000), registrado: c(8_000) },
      { sede_id: "c", concepto: PRACTICADA, base: c(1_000_000), esperado: c(6_000), registrado: c(5_000) },
    ],
  });

  it("la practicada a proveedores se suma por municipio, con su diferencia y lo que se declara (lo que registró World Office)", () => {
    const r = impuestosDeLaEmpresa(conMunicipios());
    expect(r.reteica.practicada).toEqual([
      { municipio: "Manizales (17001)", sedes: ["Cable", "Centro"], base: c(3_800_000), esperado: c(19_000), registrado: c(18_000), diferencia: c(-1_000), sinRecalcular: CERO, sinRecalcularCuantas: 0 },
      { municipio: "Pereira (66001)", sedes: ["Circunvalar"], base: c(1_000_000), esperado: c(6_000), registrado: c(5_000), diferencia: c(-1_000), sinRecalcular: CERO, sinRecalcularCuantas: 0 },
    ]);
    expect(r.reteica.aDeclarar).toBe(c(23_000));
  });

  it("la que le practicaron los datáfonos va aparte, por municipio", () => {
    const r = impuestosDeLaEmpresa(conMunicipios());
    expect(r.reteica.datafonos).toEqual([
      { municipio: "Manizales (17001)", sedes: ["Cable", "Centro"], retenido: c(6_300) },
      { municipio: "Pereira (66001)", sedes: ["Circunvalar"], retenido: CERO },
    ]);
  });

  it("sin el auxiliar de World Office, lo registrado no se sabe: no hay diferencia ni total a declarar", () => {
    const r = impuestosDeLaEmpresa({ ...conMunicipios(), diferencias: [{ sede_id: "c", concepto: PRACTICADA, base: c(1_000_000), esperado: c(6_000), registrado: null }] });
    expect(r.reteica.practicada).toEqual([{ municipio: "Pereira (66001)", sedes: ["Circunvalar"], base: c(1_000_000), esperado: c(6_000), registrado: null, diferencia: null, sinRecalcular: CERO, sinRecalcularCuantas: 0 }]);
    expect(r.reteica.aDeclarar).toBeNull();
  });
});

describe("R41: la retención en la fuente y el impuesto al consumo de la empresa, contra lo contabilizado en World Office", () => {
  const COMPRAS = "Retención en la fuente por compras, contra World Office";
  const SERVICIOS = "Retención en la fuente por servicios, contra World Office";
  const CONSUMO = "Impuesto al consumo, contra World Office";
  const conCruces = (): EntradaImpuestosEmpresa => ({
    ...entrada(),
    diferencias: [
      ...entrada().diferencias,
      { sede_id: "a", concepto: COMPRAS, base: c(2_000_000), esperado: c(50_000), registrado: c(100_000) },
      { sede_id: "b", concepto: COMPRAS, base: c(1_500_000), esperado: c(37_500), registrado: c(27_500) },
      { sede_id: "a", concepto: SERVICIOS, base: c(300_000), esperado: c(12_000), registrado: c(12_000) },
      { sede_id: "b", concepto: SERVICIOS, base: CERO, esperado: CERO, registrado: CERO },
      { sede_id: "a", concepto: CONSUMO, base: c(100_000), esperado: c(8_000), registrado: c(7_000) },
      { sede_id: "b", concepto: CONSUMO, base: c(200_000), esperado: c(16_000), registrado: c(16_000) },
      { sede_id: "c", concepto: CONSUMO, base: c(50_000), esperado: c(4_000), registrado: null },
    ],
  });

  it("la retención en la fuente, por concepto: lo calculado, lo contabilizado en World Office y la diferencia, de toda la empresa", () => {
    expect(impuestosDeLaEmpresa(conCruces()).contraWo.retefuente).toEqual([
      { concepto: "compras", base: c(3_500_000), esperado: c(87_500), registrado: c(127_500), diferencia: c(40_000), sinRecalcular: CERO, sinRecalcularCuantas: 0 },
      { concepto: "servicios", base: c(300_000), esperado: c(12_000), registrado: c(12_000), diferencia: CERO, sinRecalcular: CERO, sinRecalcularCuantas: 0 },
    ]);
  });

  it("el impuesto al consumo, por sede: lo que dicen las ventas contra lo contabilizado; sin el auxiliar, no se sabe", () => {
    expect(impuestosDeLaEmpresa(conCruces()).contraWo.impoconsumo).toEqual([
      { sede: "Cable", base: c(100_000), esperado: c(8_000), registrado: c(7_000), diferencia: c(-1_000), sinRecalcular: CERO, sinRecalcularCuantas: 0 },
      { sede: "Centro", base: c(200_000), esperado: c(16_000), registrado: c(16_000), diferencia: CERO, sinRecalcular: CERO, sinRecalcularCuantas: 0 },
      { sede: "Circunvalar", base: c(50_000), esperado: c(4_000), registrado: null, diferencia: null, sinRecalcular: CERO, sinRecalcularCuantas: 0 },
    ]);
  });

  it("sin el cálculo de Impuestos no hay filas", () => {
    expect(impuestosDeLaEmpresa(entrada()).contraWo).toEqual({ retefuente: [], impoconsumo: [] });
  });
});

// #58 (QA de T6): «Según la tarifa» incluía, sin decirlo, lo que World Office registró y la plataforma no pudo
// recalcular (su compra no tiene documento en la plataforma). La fila lo guarda aparte y cada cifra se rehace a mano:
// base × tarifa + sin recalcular = según la tarifa. Lo «a declarar» (lo de World Office) no cambia.
describe("#58: lo que World Office registró y la plataforma no pudo recalcular va aparte, en los tres cruces", () => {
  const PRACTICADA = "Retención de ICA practicada a proveedores";
  const COMPRAS = "Retención en la fuente por compras, contra World Office";
  const SERVICIOS = "Retención en la fuente por servicios, contra World Office";
  const CONSUMO = "Impuesto al consumo, contra World Office";
  const B6 = "Retención en la fuente practicada en compras";
  // Tarifas de ejemplo, las de los casos dorados del motor: ICA 5 por mil en Manizales y 6 por mil en Pereira,
  // retención por compras 2,5 % y por servicios 4 %, impuesto al consumo 8 %.
  // Base en pesos y tarifa en milésimas; el resultado en centavos (sin punto flotante).
  const porTarifa = (base: bigint, milesimas: bigint) => centavos((base * 100n * milesimas) / 1000n);
  const sin = (pesos: number, cuantas: number) => ({ sinRecalcular: c(pesos), sinRecalcularCuantas: cuantas });
  const conSinRecalcular = (): EntradaImpuestosEmpresa => ({
    ...entrada(),
    sedes: [{ id: "a", nombre: "Cable", municipio: "Manizales (17001)" }, { id: "b", nombre: "Centro", municipio: "Manizales (17001)" }, { id: "c", nombre: "Circunvalar", municipio: "Pereira (66001)" }],
    diferencias: [
      // Manizales: 2.000.000 y 1.800.000 de base; Centro tiene 2 retenciones sin compra en la plataforma (3.000 + 1.000).
      { sede_id: "a", concepto: PRACTICADA, base: c(2_000_000), esperado: c(10_000), registrado: c(10_000), ...sin(0, 0) },
      { sede_id: "b", concepto: PRACTICADA, base: c(1_800_000), esperado: c(13_000), registrado: c(12_000), ...sin(4_000, 2) },
      // Pereira: 1.000.000 × 0,006 = 6.000, más 500 sin recalcular.
      { sede_id: "c", concepto: PRACTICADA, base: c(1_000_000), esperado: c(6_500), registrado: c(5_500), ...sin(500, 1) },
      // Por compras: 3.500.000 × 2,5 % = 87.500, más 5.000 de una retención sin compra.
      { sede_id: "a", concepto: COMPRAS, base: c(2_000_000), esperado: c(50_000), registrado: c(50_000), ...sin(0, 0) },
      { sede_id: "b", concepto: COMPRAS, base: c(1_500_000), esperado: c(42_500), registrado: c(32_500), ...sin(5_000, 1) },
      { sede_id: "b", concepto: SERVICIOS, base: c(800_000), esperado: c(32_000), registrado: c(40_000), ...sin(0, 0) },
      // Impuesto al consumo: lo que dicen las ventas; nada se toma como registrado sin recalcular.
      { sede_id: "a", concepto: CONSUMO, base: c(100_000), esperado: c(8_000), registrado: c(7_000), ...sin(0, 0) },
      // La de B6, que también suma a «Diferencias de toda la empresa»: 2.000.000 × 2,5 % = 50.000 más 2.500.
      { sede_id: "b", concepto: B6, base: c(2_000_000), esperado: c(52_500), registrado: c(52_500), ...sin(2_500, 1) },
    ],
  });

  it("retención de ICA: por municipio, base × tarifa + sin recalcular = según la tarifa, y dice cuántas son", () => {
    const r = impuestosDeLaEmpresa(conSinRecalcular());
    const manizales = r.reteica.practicada.find((m) => m.municipio === "Manizales (17001)");
    const pereira = r.reteica.practicada.find((m) => m.municipio === "Pereira (66001)");
    expect(manizales).toMatchObject({ base: c(3_800_000), sinRecalcular: c(4_000), sinRecalcularCuantas: 2 });
    expect(pereira).toMatchObject({ base: c(1_000_000), sinRecalcular: c(500), sinRecalcularCuantas: 1 });
    expect(manizales?.esperado).toBe(sumar(porTarifa(3_800_000n, 5n), manizales?.sinRecalcular ?? CERO));
    expect(pereira?.esperado).toBe(sumar(porTarifa(1_000_000n, 6n), pereira?.sinRecalcular ?? CERO));
    // Lo «a declarar» sigue siendo lo que registró World Office.
    expect(r.reteica.aDeclarar).toBe(c(27_500));
  });

  it("retención en la fuente contra World Office: por concepto, base × tarifa + sin recalcular = lo calculado", () => {
    const r = impuestosDeLaEmpresa(conSinRecalcular());
    const compras = r.contraWo.retefuente.find((f) => f.concepto === "compras");
    const servicios = r.contraWo.retefuente.find((f) => f.concepto === "servicios");
    expect(compras).toMatchObject({ base: c(3_500_000), sinRecalcular: c(5_000), sinRecalcularCuantas: 1, registrado: c(82_500), diferencia: c(-10_000) });
    expect(compras?.esperado).toBe(sumar(porTarifa(3_500_000n, 25n), compras?.sinRecalcular ?? CERO));
    expect(servicios).toMatchObject({ base: c(800_000), sinRecalcular: CERO, sinRecalcularCuantas: 0 });
    expect(servicios?.esperado).toBe(porTarifa(800_000n, 40n));
  });

  it("impuesto al consumo contra World Office: base × tarifa = lo que dicen las ventas, sin nada sin recalcular", () => {
    const cable = impuestosDeLaEmpresa(conSinRecalcular()).contraWo.impoconsumo.find((f) => f.sede === "Cable");
    expect(cable).toMatchObject({ base: c(100_000), sinRecalcular: CERO, sinRecalcularCuantas: 0, registrado: c(7_000) });
    expect(cable?.esperado).toBe(sumar(porTarifa(100_000n, 80n), cable?.sinRecalcular ?? CERO));
  });

  it("las diferencias de toda la empresa también dicen cuánto del esperado no se recalculó", () => {
    const b6 = impuestosDeLaEmpresa(conSinRecalcular()).diferencias.find((d) => d.concepto === B6);
    expect(b6).toMatchObject({ sinRecalcular: c(2_500), sinRecalcularCuantas: 1 });
    expect(b6?.esperado).toBe(sumar(porTarifa(2_000_000n, 25n), b6?.sinRecalcular ?? CERO));
  });

  it("una fila de antes de #58, sin el dato, cuenta como cero sin recalcular", () => {
    const r = impuestosDeLaEmpresa({ ...entrada(), diferencias: [{ sede_id: "a", concepto: PRACTICADA, base: c(2_000_000), esperado: c(10_000), registrado: c(10_000) }] });
    expect(r.reteica.practicada[0]).toMatchObject({ sinRecalcular: CERO, sinRecalcularCuantas: 0 });
  });
});

describe("#58: la línea que dice cuánto de lo esperado no se recalculó", () => {
  it("dice el valor y cuántas retenciones, en singular o plural; sin nada sin recalcular, no hay línea", () => {
    expect(lineaSinRecalcular({ sinRecalcular: c(13_932), sinRecalcularCuantas: 2 })).toBe("Incluye $ 13.932 de 2 retenciones que World Office registró y la plataforma no pudo recalcular (su compra está en «Necesita atención» de Compras).");
    expect(lineaSinRecalcular({ sinRecalcular: c(3_000), sinRecalcularCuantas: 1 })).toBe("Incluye $ 3.000 de 1 retención que World Office registró y la plataforma no pudo recalcular (su compra está en «Necesita atención» de Compras).");
    expect(lineaSinRecalcular({ sinRecalcular: CERO, sinRecalcularCuantas: 0 })).toBeNull();
  });
});

// R58 · «Impuestos de la empresa» limpio (maqueta 86-modulos.js, lado «después»): el veredicto y la cifra y la
// diferencia de la cabecera de cada bloque plegado, con los casos dorados de arriba. Escritas antes que las funciones.
describe("R58: el veredicto y las cabeceras de los cuatro bloques", () => {
  const COMPRAS = "Retención en la fuente por compras, contra World Office";
  const SERVICIOS = "Retención en la fuente por servicios, contra World Office";
  const CONSUMO = "Impuesto al consumo, contra World Office";
  const PRACTICADA = "Retención de ICA practicada a proveedores";
  const completa = (): EntradaImpuestosEmpresa => ({
    ...entrada(),
    sedes: [{ id: "a", nombre: "Cable", municipio: "Manizales (17001)" }, { id: "b", nombre: "Centro", municipio: "Manizales (17001)" }, { id: "c", nombre: "Circunvalar", municipio: "Pereira (66001)" }],
    diferencias: [
      ...entrada().diferencias,
      { sede_id: "a", concepto: COMPRAS, base: c(2_000_000), esperado: c(50_000), registrado: c(100_000) },
      { sede_id: "b", concepto: COMPRAS, base: c(1_500_000), esperado: c(37_500), registrado: c(27_500) },
      { sede_id: "a", concepto: SERVICIOS, base: c(300_000), esperado: c(12_000), registrado: c(12_000) },
      { sede_id: "a", concepto: CONSUMO, base: c(100_000), esperado: c(8_000), registrado: c(7_000) },
      { sede_id: "b", concepto: CONSUMO, base: c(200_000), esperado: c(16_000), registrado: c(16_000) },
      { sede_id: "a", concepto: PRACTICADA, base: c(2_000_000), esperado: c(10_000), registrado: c(10_000) },
      { sede_id: "b", concepto: PRACTICADA, base: c(1_800_000), esperado: c(9_000), registrado: c(8_000) },
      { sede_id: "c", concepto: PRACTICADA, base: c(1_000_000), esperado: c(6_000), registrado: c(5_000) },
    ],
  });

  it("el veredicto cuenta las filas de «Diferencias de toda la empresa» que no cuadran: varias, una o ninguna", () => {
    // Practicada en compras (Circunvalar), retención por compras contra World Office, impuesto al consumo contra World
    // Office y la retención de ICA practicada: cuatro conceptos con diferencia; el impuesto al consumo de las ventas y
    // los servicios cuadran.
    expect(veredictoDeImpuestos(impuestosDeLaEmpresa(completa()))).toEqual({ tono: "atencion", frase: "4 diferencias contra World Office." });
    expect(veredictoDeImpuestos(impuestosDeLaEmpresa(entrada()))).toEqual({ tono: "atencion", frase: "1 diferencia contra World Office." });
    const cuadra = { ...entrada(), diferencias: entrada().diferencias.filter((d) => d.sede_id !== "c") };
    expect(veredictoDeImpuestos(impuestosDeLaEmpresa(cuadra))).toEqual({ tono: "bien", frase: "Sin diferencias contra World Office." });
  });

  it("dos sedes que se compensan cuentan como diferencia: el total del concepto da cero, pero cada sede difiere", () => {
    const compensan = {
      ...entrada(),
      diferencias: [
        { sede_id: "a", concepto: "Impuesto al consumo de las ventas", base: c(100_000), esperado: c(8_000), registrado: c(9_000) },
        { sede_id: "b", concepto: "Impuesto al consumo de las ventas", base: c(200_000), esperado: c(16_000), registrado: c(15_000) },
      ],
    };
    expect(veredictoDeImpuestos(impuestosDeLaEmpresa(compensan))).toEqual({ tono: "atencion", frase: "1 diferencia contra World Office." });
    expect(cabecerasDeImpuestos(impuestosDeLaEmpresa(compensan)).diferencias).toEqual({ cifra: "1", diferencia: null, tono: "atencion" });
  });

  it("sin el cálculo de Impuestos, el veredicto dice que falta calcular", () => {
    expect(veredictoDeImpuestos(impuestosDeLaEmpresa({ ...entrada(), diferencias: [] }))).toEqual({ tono: "transito", frase: "Todavía no se ha calculado.", complemento: "Se calcula en «Fuentes», con «Calcular»." });
  });

  it("cada bloque lleva su cifra y su diferencia (la suma de lo que no cuadra, sin signo) en la cabecera", () => {
    const k = cabecerasDeImpuestos(impuestosDeLaEmpresa(completa()));
    // Retención en la fuente: la practicada a proveedores en el mes (47.500 + 37.000 + 1.333,33) y la diferencia por
    // concepto, de toda la empresa: compras 40.000 (127.500 contra 87.500) y servicios 0.
    expect(k.retencion).toEqual({ cifra: "$ 85.833,33", diferencia: "difiere $ 40.000", tono: "atencion" });
    // Retención de ICA: lo que se declara (lo de World Office: 18.000 + 5.000) y |−1.000| + |−1.000|.
    expect(k.reteica).toEqual({ cifra: "$ 23.000", diferencia: "difiere $ 2.000", tono: "atencion" });
    // Impuesto al consumo: el del mes (8.000 + 16.000 + 4.000) y |−1.000|.
    expect(k.consumo).toEqual({ cifra: "$ 28.000", diferencia: "difiere $ 1.000", tono: "atencion" });
    // Diferencias de toda la empresa: cuántas filas no cuadran.
    expect(k.diferencias).toEqual({ cifra: "4", diferencia: null, tono: "atencion" });
  });

  it("un bloque que cuadra lo dice; uno sin cruzar o sin el auxiliar, también", () => {
    const sinCruces = cabecerasDeImpuestos(impuestosDeLaEmpresa(entrada()));
    expect(sinCruces.retencion).toEqual({ cifra: "$ 85.833,33", diferencia: "sin cruzar", tono: "transito" });
    expect(sinCruces.reteica).toEqual({ cifra: "$ 0", diferencia: "sin calcular", tono: "transito" });
    expect(sinCruces.consumo).toEqual({ cifra: "$ 28.000", diferencia: "sin cruzar", tono: "transito" });
    const cuadra = cabecerasDeImpuestos(impuestosDeLaEmpresa({ ...entrada(), diferencias: [{ sede_id: "a", concepto: SERVICIOS, base: c(300_000), esperado: c(12_000), registrado: c(12_000) }] }));
    expect(cuadra.retencion).toEqual({ cifra: "$ 85.833,33", diferencia: "cuadra", tono: "bien" });
    expect(cuadra.diferencias).toEqual({ cifra: "0", diferencia: null, tono: "bien" });
    const sinAuxiliar = cabecerasDeImpuestos(impuestosDeLaEmpresa({ ...entrada(), diferencias: [{ sede_id: "c", concepto: PRACTICADA, base: c(1_000_000), esperado: c(6_000), registrado: null }, { sede_id: "c", concepto: CONSUMO, base: c(50_000), esperado: c(4_000), registrado: null }] }));
    // Sin lo que registró World Office, la cifra de la retención de ICA es la que da la tarifa.
    expect(sinAuxiliar.reteica).toEqual({ cifra: "$ 6.000", diferencia: "falta el auxiliar", tono: "transito" });
    expect(sinAuxiliar.consumo).toEqual({ cifra: "$ 28.000", diferencia: "falta el auxiliar", tono: "transito" });
  });
});
