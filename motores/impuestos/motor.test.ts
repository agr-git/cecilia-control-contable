// Casos dorados de impuestos: la causación mensual del ICA por sede y el reporte de diferencias de retenciones e
// impuesto al consumo. Resueltos a mano, al peso.
// AVISO: ningún contador validó estos cálculos. Las tarifas de ICA de Manizales y de Pereira son DE EJEMPLO, no las
// reales (las fija el acuerdo de cada municipio); la del impuesto al consumo de restaurantes (8 %, Estatuto
// Tributario, artículo 512-1 y siguientes) y las de retención del datáfono son supuestos sembrados.
import { describe, expect, it } from "vitest";
import { centavos } from "../../nucleo/dinero";
import { moduloDe } from "../registro";
import type { DocumentoExistente, EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../tipos";
import { procesarImpuestos } from "./motor";

const CENTRO: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const CIRCUNVALAR: SedeEntrada = { id: "sede-circunvalar", nombre: "Circunvalar", centro_costo_wo: "CC-03", bodega_wo: "BOD-03", codigo_municipio: "66001" };
const NORTE: SedeEntrada = { id: "sede-norte", nombre: "Norte", centro_costo_wo: "CC-04", bodega_wo: "BOD-04", codigo_municipio: "63001" };

const p = (clave: string, valor: string, desde = "2026-01-01", fuente = "Valor de ejemplo, no el real"): ParametroEntrada => ({ clave, valor, unidad: "tasa", vigente_desde: desde, estado: "supuesto", fuente });
const PARAMETROS: ParametroEntrada[] = [
  p("ica.tarifa.17001", "0.007", "2026-01-01", "Manizales. Valor de ejemplo, no el real"), // 7 por mil, de ejemplo
  p("ica.tarifa.66001", "0.008", "2026-01-01", "Pereira. Valor de ejemplo, no el real"), // 8 por mil, de ejemplo
  p("impoconsumo.tarifa", "0.08"), // supuesto: el régimen de Cecilia no se conoce
  p("retefuente.compras.tarifa", "0.025"), p("retefuente.compras.base_minima", "1300000"),
  p("retefuente.servicios.tarifa", "0.04"), p("retefuente.servicios.base_minima", "200000"),
  p("datafono.retefuente", "0.015"), p("datafono.reteica", "0.00414"),
  p("cuenta.ica_gasto", "511505"), p("cuenta.ica_por_pagar", "241205"),
  p("cuenta.retefuente_compras", "236540"), p("cuenta.retefuente_servicios", "236525"),
  p("cuenta.anticipo_retefuente", "135515"), p("cuenta.anticipo_ica", "135518"),
  p("tercero.empresa", "900000001"), p("redondeo.modo", "mitad_arriba"), p("redondeo.multiplo", "100"),
];

const csv = (encabezado: string, filas: (string | number)[][]): string => [encabezado, ...filas.map((f) => f.join(","))].join("\n") + "\n";
const ventas = (sede: SedeEntrada, filas: (string | number)[][]): FuenteEntrada => ({
  id: `ventas-${sede.nombre.toLowerCase()}`, sede_id: sede.id, modulo: "inventarios", periodo: "2026-10", tipo: "ventas", nombre: `ventas-${sede.nombre.toLowerCase()}.csv`, formato: "csv",
  contenido: csv("fecha,plato,cantidad,precio_unitario,total,impoconsumo", filas), ocurrencia: 1,
});
const entrada = (fuentes: FuenteEntrada[], extra: Partial<EntradaMotor> = {}): EntradaMotor => ({ fuentes, sedes: [CENTRO, CIRCUNVALAR, NORTE], catalogo: [], reglas: [], parametros: PARAMETROS, existentes: [], ...extra });
const pesos = (n: number) => centavos(BigInt(n) * 100n);

// Ventas de Centro en octubre: 12.345.678 sin impuesto al consumo. Las de Circunvalar: 8.000.000.
const VENTAS_CENTRO = ventas(CENTRO, [["2026-10-01", "Bandeja paisa", 100, 38000, 3800000, 304000], ["2026-10-15", "Churrasco", 185, 46000, 8510000, 680800], ["2026-10-31", "Varios", 1, 35678, 35678, 2854]]);
const VENTAS_CIRCUNVALAR = ventas(CIRCUNVALAR, [["2026-10-10", "Bandeja paisa", 200, 38000, 7600000, 608000], ["2026-10-11", "Café", 100, 4000, 400000, 32000]]);

// Una liquidación de datáfono ya registrada por conciliación, como la ve otro motor.
const liquidacion = (sede: SedeEntrada, lote: string, fecha: string, bruta: number, retefuente: number, reteica: number): DocumentoExistente => ({
  llave_origen: `datafono:${lote}:${fecha}`, estado: "en_revision", tipo_documento: "CC", modulo: "conciliacion", sede_id: sede.id, fecha, tercero: "900200002", total: pesos(bruta),
  explicacion: { campos: [{ campo: "Liquidación", valor: lote }], datos: { lote } },
  lineas: [
    { cuenta: "111005", tercero: null, debito: pesos(bruta - 20000 - retefuente - reteica), credito: centavos(0n) },
    { cuenta: "530515", tercero: null, debito: pesos(20000), credito: centavos(0n) },
    { cuenta: "135515", tercero: null, debito: pesos(retefuente), credito: centavos(0n) },
    { cuenta: "135518", tercero: null, debito: pesos(reteica), credito: centavos(0n) },
    { cuenta: "138095", tercero: null, debito: centavos(0n), credito: pesos(bruta) },
  ],
});
// Una factura de compra ya causada: base sin IVA, IVA como mayor valor y retención practicada.
const factura = (sede: SedeEntrada, numero: string, fecha: string, base: number, iva: number, retenido: number, concepto: "compras" | "servicios" | null): DocumentoExistente => ({
  llave_origen: `cufe-${numero}`, estado: "confirmado", tipo_documento: "FC", modulo: "compras", sede_id: sede.id, fecha, tercero: "900100001", total: pesos(base + iva),
  explicacion: {
    campos: [{ campo: "Factura", valor: numero }, { campo: "IVA de la compra", valor: `$ ${iva.toLocaleString("es-CO")}` }],
    datos: { numero, retencion_concepto: concepto, retencion_tarifa: concepto === null ? null : concepto === "compras" ? "0.025" : "0.04" },
  },
  lineas: [
    { cuenta: "143505", tercero: null, debito: pesos(base + iva), credito: centavos(0n) },
    ...(retenido > 0 ? [{ cuenta: concepto === "servicios" ? "236525" : "236540", tercero: null, debito: centavos(0n), credito: pesos(retenido) }] : []),
    { cuenta: "220505", tercero: null, debito: centavos(0n), credito: pesos(base + iva - retenido) },
  ],
});

describe("casos dorados de ICA", () => {
  it("dos sedes en municipios distintos: cada una con la tarifa de su municipio", () => {
    const { propuestas, excepciones } = procesarImpuestos(entrada([VENTAS_CENTRO, VENTAS_CIRCUNVALAR], { sedes: [CENTRO, CIRCUNVALAR] }));
    expect(excepciones).toEqual([]);
    expect(propuestas).toHaveLength(2);
    // Centro, Manizales (17001): ingresos 3.800.000 + 8.510.000 + 35.678 = 12.345.678 × 7 por mil = 86.419,746 → 86.420.
    // Circunvalar, Pereira (66001): 8.000.000 × 8 por mil = 64.000.
    const [centro, circunvalar] = propuestas;
    expect(centro).toMatchObject({ sede_id: CENTRO.id, modulo: "impuestos", periodo: "2026-10", fecha: "2026-10-31", clase: "contable", tipo_documento: "CC", tercero: "900000001", llave_origen: "ica:CC-01:2026-10", fuente_id: null });
    expect(centro?.total).toBe(8_642_000n);
    expect(centro?.lineas.map((l) => [l.cuenta, l.centro_costo, l.debito, l.credito])).toEqual([["511505", "CC-01", 8_642_000n, 0n], ["241205", "CC-01", 0n, 8_642_000n]]);
    expect(circunvalar?.total).toBe(6_400_000n);
    expect(circunvalar?.llave_origen).toBe("ica:CC-03:2026-10");

    const campos = centro?.explicacion.campos ?? [];
    expect(campos.find((c) => c.campo === "Liquidación")?.valor).toBe("ICA de 2026-10 en el municipio 17001");
    expect(campos.find((c) => c.campo === "Ingresos del mes")).toMatchObject({ valor: "$ 12.345.678", origen: "fuente" });
    expect(campos.find((c) => c.campo === "Tarifa de ICA")).toMatchObject({ valor: "0.007", origen: "parametro" });
    // La tarifa es de ejemplo, y el documento lo dice.
    expect(campos.find((c) => c.campo === "Tarifa de ICA")?.detalle).toContain("Valor de ejemplo, no el real");
    expect(campos.find((c) => c.campo === "ICA del mes")?.detalle).toContain("$ 12.345.678 × 0.007");
    expect(campos.find((c) => c.campo === "Aviso")?.valor).toBe("Cálculo sin validar por un contador");
  });

  it("una sede en un municipio sin tarifa termina en excepción, con sus ingresos, y no detiene a las demás", () => {
    const { propuestas, excepciones } = procesarImpuestos(entrada([VENTAS_CENTRO, ventas(NORTE, [["2026-10-20", "Bandeja paisa", 10, 38000, 380000, 30400]])]));
    expect(propuestas.map((d) => d.sede_id)).toEqual([CENTRO.id]);
    const sinTarifa = excepciones.filter((x) => x.motivo === "municipio_sin_tarifa");
    expect(sinTarifa).toHaveLength(1);
    expect(sinTarifa[0]).toMatchObject({ sede_id: NORTE.id, modulo: "impuestos", periodo: "2026-10", fuente_id: "" });
    expect(sinTarifa[0]?.detalle).toMatchObject({ sede: "Norte", municipio: "63001", parametro: "ica.tarifa.63001", ingresos_del_mes: "$ 380.000" });
    expect(sinTarifa[0]?.siguiente_accion).toContain("ica.tarifa.63001");
    expect(sinTarifa[0]?.siguiente_accion).toContain("Parámetros");
  });

  it("R27: una sede que cambia de municipio desde noviembre liquida octubre con la tarifa del viejo y noviembre con la del nuevo", () => {
    // Centro estaba en Manizales (17001, 7 por mil) y desde el 2026-11-01 queda en Pereira (66001, 8 por mil).
    const mudada: SedeEntrada = { ...CENTRO, municipios: [{ desde: "2026-11-01", codigo_municipio: "66001" }] };
    const dosMeses = ventas(mudada, [["2026-10-31", "Bandeja paisa", 100, 10000, 1000000, 80000], ["2026-11-01", "Bandeja paisa", 200, 10000, 2000000, 160000]]);
    const { propuestas, excepciones } = procesarImpuestos(entrada([dosMeses], { sedes: [mudada] }));
    expect(excepciones).toEqual([]);
    // Octubre: 1.000.000 × 0.007 = 7.000. Noviembre: 2.000.000 × 0.008 = 16.000.
    expect(propuestas.map((d) => [d.periodo, d.llave_origen, d.total, d.explicacion.datos?.["municipio"]])).toEqual([
      ["2026-10", "ica:CC-01:2026-10", 700_000n, "17001"],
      ["2026-11", "ica:CC-01:2026-11", 1_600_000n, "66001"],
    ]);
    expect(propuestas[0]?.explicacion.campos.find((c) => c.campo === "Liquidación")?.valor).toBe("ICA de 2026-10 en el municipio 17001");
    expect(propuestas[1]?.explicacion.campos.find((c) => c.campo === "Liquidación")?.valor).toBe("ICA de 2026-11 en el municipio 66001");
  });

  it("R27: si el municipio nuevo no tiene tarifa, solo el mes desde el cambio termina en excepción, con el código nuevo", () => {
    const mudada: SedeEntrada = { ...CENTRO, municipios: [{ desde: "2026-11-01", codigo_municipio: "63001" }] };
    const dosMeses = ventas(mudada, [["2026-10-31", "Bandeja paisa", 100, 10000, 1000000, 80000], ["2026-11-01", "Bandeja paisa", 200, 10000, 2000000, 160000]]);
    const { propuestas, excepciones } = procesarImpuestos(entrada([dosMeses], { sedes: [mudada] }));
    expect(propuestas.map((d) => d.periodo)).toEqual(["2026-10"]);
    expect(excepciones.map((x) => [x.motivo, x.periodo, x.detalle["parametro"]])).toEqual([["municipio_sin_tarifa", "2026-11", "ica.tarifa.63001"]]);
  });

  it("una sede recién abierta, todavía sin ventas, también avisa que a su municipio le falta la tarifa", () => {
    const { propuestas, excepciones } = procesarImpuestos(entrada([VENTAS_CENTRO]));
    expect(propuestas).toHaveLength(1);
    // Circunvalar tiene tarifa y no tiene ventas: nada que causar. Norte no tiene tarifa: excepción.
    expect(excepciones.map((x) => [x.motivo, x.sede_id])).toEqual([["municipio_sin_tarifa", NORTE.id]]);
    expect(excepciones[0]?.detalle.ingresos_del_mes).toBe("Sin ventas cargadas");
  });

  it("vigencia: con una tarifa nueva desde el 1 de noviembre, el documento de octubre usa la anterior", () => {
    const conNueva = [...PARAMETROS, p("ica.tarifa.17001", "0.009", "2026-11-01", "Acuerdo de ejemplo")];
    const octubre = procesarImpuestos(entrada([VENTAS_CENTRO], { sedes: [CENTRO], parametros: conNueva }));
    expect(octubre.propuestas[0]?.total).toBe(8_642_000n); // sigue al 7 por mil
    expect(octubre.propuestas[0]?.explicacion.campos.find((c) => c.campo === "Tarifa de ICA")?.valor).toBe("0.007");

    // Las mismas ventas, fechadas en noviembre: 12.345.678 × 9 por mil = 111.111,102 → 111.111.
    const enNoviembre: FuenteEntrada = { ...ventas(CENTRO, [["2026-11-01", "Bandeja paisa", 100, 38000, 3800000, 304000], ["2026-11-15", "Churrasco", 185, 46000, 8510000, 680800], ["2026-11-30", "Varios", 1, 35678, 35678, 2854]]), periodo: "2026-11" };
    const noviembre = procesarImpuestos(entrada([enNoviembre], { sedes: [CENTRO], parametros: conNueva }));
    expect(noviembre.propuestas[0]).toMatchObject({ periodo: "2026-11", fecha: "2026-11-30", llave_origen: "ica:CC-01:2026-11" });
    expect(noviembre.propuestas[0]?.total).toBe(11_111_100n);
  });

  it("el ICA de una sede y un mes no se propone dos veces", () => {
    const existente: DocumentoExistente = { llave_origen: "ica:CC-01:2026-10", estado: "confirmado", tipo_documento: "CC", explicacion: {}, modulo: "impuestos", sede_id: CENTRO.id };
    const { propuestas, reportes } = procesarImpuestos(entrada([VENTAS_CENTRO], { sedes: [CENTRO], existentes: [existente] }));
    expect(propuestas).toEqual([]);
    expect(reportes).toHaveLength(1); // el reporte de diferencias sí se calcula otra vez
  });
});

describe("diferencias de retenciones e impuesto al consumo", () => {
  it("un reporte por sede: lo esperado según los parámetros contra lo registrado", () => {
    const { excepciones, reportes } = procesarImpuestos(entrada([VENTAS_CENTRO], {
      sedes: [CENTRO],
      existentes: [
        liquidacion(CENTRO, "DAT-CEN-1001", "2026-10-01", 1_000_000, 15_000, 4_140),
        liquidacion(CENTRO, "DAT-CEN-1002", "2026-10-02", 2_000_000, 30_000, 8_280),
        factura(CENTRO, "LP-1", "2026-10-03", 2_000_000, 0, 50_000, "compras"),
        factura(CENTRO, "DT-2", "2026-10-04", 900_000, 0, 0, null),
        liquidacion(CIRCUNVALAR, "DAT-CIR-1001", "2026-10-01", 5_000_000, 0, 0), // de otra sede: no cuenta aquí
      ],
    }));
    expect(excepciones).toEqual([]);
    expect(reportes).toHaveLength(1);
    const reporte = reportes?.[0];
    expect(reporte).toMatchObject({ sede_id: CENTRO.id, periodo: "2026-10", titulo: "Diferencias de retenciones e impuesto al consumo" });
    expect(reporte?.nota).toContain("Cálculo sin validar por un contador");
    const fila = (concepto: string) => reporte?.filas.find((f) => f.concepto === concepto);
    // Datáfono: 3.000.000 de venta bruta en dos liquidaciones. Retención en la fuente al 1,5 %: 15.000 + 30.000 = 45.000.
    // Retención de ICA al 4,14 por mil: 4.140 + 8.280 = 12.420. Lo registrado coincide.
    expect(fila("Retención en la fuente que practicó el datáfono")).toMatchObject({ base: "$ 3.000.000", esperado: "$ 45.000", registrado: "$ 45.000", diferencia: "$ 0" });
    expect(fila("Retención de ICA que practicó el datáfono")).toMatchObject({ base: "$ 3.000.000", esperado: "$ 12.420", registrado: "$ 12.420", diferencia: "$ 0" });
    // Compras: una factura con base 2.000.000, que pasa la base mínima de 1.300.000: 2,5 % = 50.000. La otra no retiene.
    expect(fila("Retención en la fuente practicada en compras")).toMatchObject({ base: "$ 2.000.000", esperado: "$ 50.000", registrado: "$ 50.000", diferencia: "$ 0" });
    // Impuesto al consumo: 8 % de cada venta: 304.000 + 680.800 + 2.854,24 → 2.854 = 987.654. El archivo trae lo mismo.
    expect(fila("Impuesto al consumo de las ventas")).toMatchObject({ base: "$ 12.345.678", esperado: "$ 987.654", registrado: "$ 987.654", diferencia: "$ 0" });
    expect(fila("ICA del mes")).toMatchObject({ base: "$ 12.345.678", esperado: "$ 86.420" });
  });

  it("la retención del datáfono distinta a la del parámetro sale como excepción, con su valor", () => {
    const { propuestas, excepciones, reportes } = procesarImpuestos(entrada([VENTAS_CENTRO], {
      sedes: [CENTRO],
      // El datáfono retuvo el 2,5 % y el parámetro dice 1,5 %: 25.000 contra 15.000.
      existentes: [liquidacion(CENTRO, "DAT-CEN-1023", "2026-10-23", 1_000_000, 25_000, 4_140)],
    }));
    expect(propuestas).toHaveLength(1); // el ICA se causa igual
    expect(excepciones).toHaveLength(1);
    expect(excepciones[0]).toMatchObject({ motivo: "diferencia_de_retenciones", sede_id: CENTRO.id, periodo: "2026-10", llave: "diferencia_de_retenciones:impuestos:sede-centro:datafono:DAT-CEN-1023:2026-10-23:retefuente" });
    expect(excepciones[0]?.detalle).toMatchObject({ concepto: "Retención en la fuente que practicó el datáfono", documento: "Liquidación DAT-CEN-1023 del 2026-10-23", base: "$ 1.000.000", esperado: "$ 15.000", registrado: "$ 25.000", diferencia: "$ 10.000" });
    expect(excepciones[0]?.siguiente_accion.length).toBeGreaterThan(40);
    expect(reportes?.[0]?.filas.find((f) => f.concepto === "Retención en la fuente que practicó el datáfono")).toMatchObject({ esperado: "$ 15.000", registrado: "$ 25.000", diferencia: "$ 10.000" });
  });

  it("una compra con retención distinta a la que da el parámetro, y un impuesto al consumo mal cobrado, también", () => {
    const conError = ventas(CENTRO, [["2026-10-01", "Bandeja paisa", 1, 100000, 100000, 8000], ["2026-10-02", "Churrasco", 1, 50000, 50000, 3000]]);
    const { excepciones } = procesarImpuestos(entrada([conError], {
      sedes: [CENTRO],
      // Base 2.000.000: debió retener 50.000 y retuvo 40.000. Con IVA de 190.000 como mayor valor: la base sigue siendo 2.000.000.
      existentes: [factura(CENTRO, "LP-9", "2026-10-05", 2_000_000, 190_000, 40_000, "compras"), factura(CENTRO, "FS-1", "2026-10-06", 1_000_000, 0, 40_000, "servicios")],
    }));
    expect(excepciones.map((x) => [x.motivo, x.detalle.concepto, x.detalle.diferencia])).toEqual([
      ["diferencia_de_retenciones", "Retención en la fuente practicada en compras", "-$ 10.000"],
      // 8 % de 100.000 = 8.000 y de 50.000 = 4.000: se esperaban 12.000 y el archivo trae 11.000.
      ["diferencia_de_retenciones", "Impuesto al consumo de las ventas", "-$ 1.000"],
    ]);
    expect(excepciones[0]?.detalle).toMatchObject({ documento: "Factura LP-9 del 2026-10-05", base: "$ 2.000.000", esperado: "$ 50.000", registrado: "$ 40.000" });
  });

  it("un archivo de ventas ilegible es excepción y no se causa ICA sobre él", () => {
    const ilegible: FuenteEntrada = { ...VENTAS_CENTRO, contenido: "fecha,plato\n2026-10-01,Bandeja\n" };
    const { propuestas, excepciones } = procesarImpuestos(entrada([ilegible], { sedes: [CENTRO] }));
    expect(propuestas).toEqual([]);
    expect(excepciones.map((x) => x.motivo)).toEqual(["fuente_ilegible"]);
  });

  it("el módulo está registrado: calcula con las ventas de Inventarios, lee compras y conciliación, y lleva su aviso", () => {
    const modulo = moduloDe("impuestos");
    expect(modulo).toMatchObject({ fuentes: [expect.objectContaining({ tipo: "auxiliar_cuenta", deLaEmpresa: true })], fuentesDe: "inventarios", lee: ["compras", "conciliacion"] });
    expect(modulo?.aviso).toContain("Cálculo sin validar por un contador");
    expect(modulo?.aviso).toContain("de ejemplo");
  });
});
