// R41 · Casos dorados de los cruces contra lo contabilizado en World Office (D121 [S]): la retención en la fuente
// practicada en compras, por concepto, contra las cuentas de retención del auxiliar por cuenta, factura por factura; y el
// impuesto al consumo que dicen las ventas del punto de venta contra la cuenta del impuesto (246005), por sede y día.
// La API no trae las retenciones de una compra causada (docs/contrato-wo.md): para las compras, el auxiliar es lo único
// que hay. Resueltos a mano, al peso.
// AVISO: ningún contador validó estos cálculos; las tarifas y las bases son DE EJEMPLO, no las reales (D78).
import { describe, expect, it } from "vitest";
import { centavos } from "../../nucleo/dinero";
import type { DocumentoExistente, EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../tipos";
import { CONCEPTO_IMPOCONSUMO_WO, CONCEPTO_RETEFUENTE_WO, procesarImpuestos } from "./motor";
import { impuestos } from "./modulo";

const CENTRO: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const CIRCUNVALAR: SedeEntrada = { id: "sede-circunvalar", nombre: "Circunvalar", centro_costo_wo: "CC-03", bodega_wo: "BOD-03", codigo_municipio: "66001" };

const p = (clave: string, valor: string, unidad = "tasa"): ParametroEntrada => ({ clave, valor, unidad, vigente_desde: "2026-01-01", estado: "supuesto", fuente: "Valor de ejemplo, no el real" });
const PARAMETROS: ParametroEntrada[] = [
  p("ica.tarifa.17001", "0.007"), p("ica.tarifa.66001", "0.008"), p("impoconsumo.tarifa", "0.08"),
  p("retefuente.compras.tarifa", "0.025"), p("retefuente.compras.base_minima", "1300000"),
  p("retefuente.servicios.tarifa", "0.04"), p("retefuente.servicios.base_minima", "200000"),
  p("datafono.retefuente", "0.015"), p("datafono.reteica", "0.00414"),
  p("cuenta.ica_gasto", "511505"), p("cuenta.ica_por_pagar", "241205"),
  p("cuenta.retefuente_compras", "236540"), p("cuenta.retefuente_servicios", "236525"), p("cuenta.impoconsumo_por_pagar", "246005"),
  p("cuenta.anticipo_retefuente", "135515"), p("cuenta.anticipo_ica", "135518"),
  p("tercero.empresa", "900000001"), p("redondeo.modo", "mitad_arriba"), p("redondeo.multiplo", "100"),
  // La retención de ICA (R40), como en la siembra: con el auxiliar cargado, sin ella el resto del reporte no sale.
  p("reteica.tarifa.17001", "0.005"), p("reteica.tarifa.66001", "0.006"), p("reteica.base_minima", "30000000", "centavos"), p("cuenta.reteica_por_pagar", "236801", "cuenta"),
];

// Ventas por plato que carga la sede en Inventarios (de su punto de venta): [fecha, total, impuesto al consumo], en pesos.
const ventas = (sede: SedeEntrada, filas: [string, number, number][]): FuenteEntrada => ({
  id: `ventas-${sede.id}`, sede_id: sede.id, modulo: "inventarios", periodo: "2026-10", tipo: "ventas", nombre: `ventas-${sede.id}.csv`, formato: "csv", ocurrencia: 1,
  contenido: ["fecha,plato,cantidad,precio_unitario,total,impoconsumo", ...filas.map(([f, t, i]) => `${f},Varios,1,${t},${t},${i}`)].join("\n") + "\n",
});
const pesos = (n: number) => centavos(BigInt(n) * 100n);
// Una factura causada que la plataforma ya tiene, con su IVA y el concepto de retención que le dio Compras.
const factura = (sede: SedeEntrada, numero: string, base: number, iva: number, concepto: "compras" | "servicios" | null): DocumentoExistente => ({
  llave_origen: `wo:${numero}`, estado: "confirmado", tipo_documento: "FC", modulo: "compras", sede_id: sede.id, fecha: "2026-10-12", tercero: "900100001", total: pesos(base + iva),
  explicacion: {
    campos: [{ campo: "Factura", valor: numero }, { campo: "IVA de la compra", valor: `$ ${iva.toLocaleString("es-CO")}` }, ...(concepto ? [{ campo: "Retención en la fuente", valor: "Según la regla" }] : [])],
    datos: { numero, retencion_concepto: concepto },
  },
  lineas: [],
});
// El auxiliar por cuenta que exporta World Office (R25): [fecha dd/mm/aaaa, número, cuenta, centro de costo, crédito en pesos].
const auxiliar = (renglones: [string, string, string, string, number][], extra: Partial<FuenteEntrada> = {}): FuenteEntrada => ({
  id: "auxiliar", sede_id: null, modulo: "impuestos", periodo: "2026-10", tipo: "auxiliar_cuenta", nombre: "auxiliar.csv", formato: "csv", ocurrencia: 1,
  contenido: ["fecha;tipo_documento;prefijo;numero;tercero_nit;tercero_nombre;cuenta;centro_costo;detalle;debito;credito",
    ...renglones.map(([fecha, numero, cuenta, centro, credito]) => { const [prefijo = "", n = ""] = numero.split("-"); return `${fecha};FC;${prefijo};${n};900100001;Proveedor;${cuenta};${centro};Renglón ${numero};0,00;${credito},00`; })].join("\n") + "\n",
  ...extra,
});

const FACTURAS = [
  factura(CENTRO, "AB-1", 2_000_000, 380_000, "compras"), // 2.000.000 × 2,5 % = 50.000; World Office: 50.000
  factura(CENTRO, "AB-2", 1_500_000, 285_000, "compras"), // 1.500.000 × 2,5 % = 37.500; World Office: 27.500
  factura(CENTRO, "AB-3", 500_000, 95_000, "servicios"), // 500.000 × 4 % = 20.000; World Office la registró dos veces
  factura(CENTRO, "AB-4", 300_000, 57_000, "servicios"), // 300.000 × 4 % = 12.000; World Office no la practicó
  factura(CENTRO, "AB-5", 400_000, 76_000, null), // sin retención: no se le practica, y World Office tampoco
  factura(CIRCUNVALAR, "AT-1", 2_000_000, 380_000, "compras"), // Circunvalar: 50.000 y 50.000, en su centro de costo
];
const AUXILIAR = auxiliar([
  ["12/10/2026", "AB-1", "236540", "CC-01", 50_000],
  ["12/10/2026", "AB-2", "236540", "CC-01", 27_500],
  ["12/10/2026", "AB-3", "236525", "CC-01", 20_000],
  ["12/10/2026", "AB-3", "236525", "CC-01", 20_000],
  ["12/10/2026", "ZZ-7", "236540", "CC-01", 5_000], // sin documento en la plataforma: no se recalcula
  ["12/10/2026", "AT-1", "236540", "CC-03", 50_000],
  // Impuesto al consumo de Centro, por día.
  ["15/10/2026", "CE-Z-15", "246005", "CC-01", 80_000],
  ["16/10/2026", "CE-Z-16", "246005", "CC-01", 28_000], // 12.000 menos de lo que dice el punto de venta
  ["20/10/2026", "CE-Z-20", "246005", "CC-01", 5_000], // un día sin ventas en el punto de venta
  // Circunvalar cuadra.
  ["15/10/2026", "CI-Z-15", "246005", "CC-03", 80_000],
]);
const VENTAS_CENTRO = ventas(CENTRO, [["2026-10-15", 1_000_000, 80_000], ["2026-10-16", 500_000, 40_000], ["2026-10-18", 250_000, 20_000]]);
const VENTAS_CIRCUNVALAR = ventas(CIRCUNVALAR, [["2026-10-15", 1_000_000, 80_000]]);
const entrada = (extra: Partial<EntradaMotor> = {}): EntradaMotor => ({
  fuentes: [VENTAS_CENTRO, VENTAS_CIRCUNVALAR], sedes: [CENTRO, CIRCUNVALAR], catalogo: [], reglas: [], parametros: PARAMETROS, existentes: FACTURAS,
  contexto: [AUXILIAR], ...extra,
});
const filaDe = (sede: SedeEntrada, concepto: string, r = procesarImpuestos(entrada())) => r.reportes?.find((x) => x.sede_id === sede.id)?.filas.find((f) => f.concepto === concepto);
const deConcepto = (concepto: string, r = procesarImpuestos(entrada())) => r.excepciones.filter((x) => x.detalle["concepto"] === concepto);

describe("R41: la retención en la fuente de las compras, por concepto, contra lo que contabilizó World Office", () => {
  it("la que cuadra no deja diferencia; la que World Office registró de menos, sí, con la compra que la explica", () => {
    const de = (numero: string) => deConcepto(CONCEPTO_RETEFUENTE_WO.compras).find((x) => (x.detalle["documento"] ?? "").includes(numero));
    expect(de("AB-1")).toBeUndefined();
    expect(de("AT-1")).toBeUndefined();
    expect(de("AB-2")).toMatchObject({ motivo: "diferencia_de_retenciones", sede_id: CENTRO.id, periodo: "2026-10" });
    expect(de("AB-2")?.detalle).toMatchObject({ base: "$ 1.500.000", esperado: "$ 37.500", registrado: "$ 27.500", diferencia: "-$ 10.000" });
    expect(de("AB-2")?.detalle["como_se_calcula"]).toContain("retefuente.compras.tarifa");
    expect(de("AB-2")?.detalle["como_se_calcula"]).toContain("236540");
    expect(de("AB-2")?.siguiente_accion).toContain("World Office");
  });

  it("por servicios: la que World Office registró dos veces y la que no practicó salen cada una con su diferencia", () => {
    const de = (numero: string) => deConcepto(CONCEPTO_RETEFUENTE_WO.servicios).find((x) => (x.detalle["documento"] ?? "").includes(numero));
    expect(de("AB-3")?.detalle).toMatchObject({ esperado: "$ 20.000", registrado: "$ 40.000", diferencia: "$ 20.000" });
    expect(de("AB-3")?.detalle["como_se_calcula"]).toContain("2 veces");
    expect(de("AB-4")?.detalle).toMatchObject({ esperado: "$ 12.000", registrado: "$ 0", diferencia: "-$ 12.000" });
    expect(deConcepto(CONCEPTO_RETEFUENTE_WO.compras).some((x) => (x.detalle["documento"] ?? "").includes("AB-3"))).toBe(false);
  });

  it("la factura sin retención no deja diferencia, y la que World Office tiene sin compra en la plataforma se toma como registrada", () => {
    const todas = procesarImpuestos(entrada()).excepciones.map((x) => x.detalle["documento"] ?? "");
    expect(todas.some((d) => d.includes("AB-5"))).toBe(false);
    expect(todas.some((d) => d.includes("ZZ-7"))).toBe(false);
    expect(filaDe(CENTRO, CONCEPTO_RETEFUENTE_WO.compras)?.como_se_calcula).toContain("1 retención del auxiliar no se pudo recalcular");
  });

  it("el reporte de la sede dice, por concepto, lo calculado, lo contabilizado en World Office y la diferencia", () => {
    // Compras: base 3.500.000; calculado 87.500 más los 5.000 de ZZ-7; en World Office 50.000 + 27.500 + 5.000.
    expect(filaDe(CENTRO, CONCEPTO_RETEFUENTE_WO.compras)).toMatchObject({ base: "$ 3.500.000", esperado: "$ 92.500", registrado: "$ 82.500", diferencia: "-$ 10.000" });
    // Servicios: base 800.000; calculado 32.000; en World Office 40.000.
    expect(filaDe(CENTRO, CONCEPTO_RETEFUENTE_WO.servicios)).toMatchObject({ base: "$ 800.000", esperado: "$ 32.000", registrado: "$ 40.000", diferencia: "$ 8.000" });
    expect(filaDe(CIRCUNVALAR, CONCEPTO_RETEFUENTE_WO.compras)).toMatchObject({ esperado: "$ 50.000", registrado: "$ 50.000", diferencia: "$ 0" });
    expect(filaDe(CENTRO, CONCEPTO_RETEFUENTE_WO.compras)?.como_se_calcula).toContain("auxiliar por cuenta");
  });

  it("#58: la fila guarda aparte lo sin recalcular, y base × tarifa + sin recalcular = lo calculado", () => {
    // Compras de Centro: 3.500.000 × 2,5 % = 87.500, más los 5.000 de ZZ-7 = 92.500. Servicios: nada sin recalcular.
    expect(filaDe(CENTRO, CONCEPTO_RETEFUENTE_WO.compras)).toMatchObject({ base: "$ 3.500.000", esperado: "$ 92.500", sin_recalcular: "$ 5.000", sin_recalcular_cuantas: "1" });
    expect(filaDe(CENTRO, CONCEPTO_RETEFUENTE_WO.servicios)).toMatchObject({ sin_recalcular: "$ 0", sin_recalcular_cuantas: "0" });
  });

  it("#58: la factura de un concepto que retiene, sin su IVA, se toma como registrada y se cuenta como sin recalcular", () => {
    const sinIva: DocumentoExistente = { ...factura(CENTRO, "AB-9", 1_000_000, 0, "compras"), explicacion: { campos: [{ campo: "Factura", valor: "AB-9" }], datos: { numero: "AB-9", retencion_concepto: "compras" } }, lineas: [{ cuenta: "236540", tercero: null, debito: pesos(0), credito: pesos(7_000) }] };
    const conAb9 = { ...AUXILIAR, contenido: `${AUXILIAR.contenido}12/10/2026;FC;AB;9;900100001;Proveedor;236540;CC-01;Renglón AB-9;0,00;7000,00\n` };
    const r = procesarImpuestos(entrada({ existentes: [...FACTURAS, sinIva], contexto: [conAb9] }));
    expect(filaDe(CENTRO, CONCEPTO_RETEFUENTE_WO.compras, r)).toMatchObject({ base: "$ 3.500.000", esperado: "$ 99.500", sin_recalcular: "$ 12.000", sin_recalcular_cuantas: "2" });
    // La fila de B6 (lo causado contra la regla de Compras) también lo guarda aparte: «Diferencias de toda la empresa» lo dice.
    expect(filaDe(CENTRO, "Retención en la fuente practicada en compras", r)).toMatchObject({ sin_recalcular: "$ 7.000", sin_recalcular_cuantas: "1" });
  });

  it("sin el auxiliar de World Office no hay con qué cruzar: la fila lo dice y no inventa diferencias", () => {
    const r = procesarImpuestos(entrada({ contexto: [] }));
    expect(deConcepto(CONCEPTO_RETEFUENTE_WO.compras, r)).toEqual([]);
    expect(filaDe(CENTRO, CONCEPTO_RETEFUENTE_WO.compras, r)).toMatchObject({ esperado: "$ 87.500", registrado: "", diferencia: "" });
    expect(filaDe(CENTRO, CONCEPTO_RETEFUENTE_WO.compras, r)?.como_se_calcula).toContain("Falta cargar en Impuestos el auxiliar por cuenta");
  });
});

describe("R41: el impuesto al consumo de las ventas contra la cuenta del impuesto en World Office", () => {
  it("#58: nada se toma como registrado sin recalcular: base × tarifa = lo que dicen las ventas", () => {
    // Centro: 1.750.000 × 8 % = 140.000 = 80.000 + 40.000 + 20.000.
    expect(filaDe(CENTRO, CONCEPTO_IMPOCONSUMO_WO)).toMatchObject({ base: "$ 1.750.000", esperado: "$ 140.000", sin_recalcular: "$ 0", sin_recalcular_cuantas: "0" });
  });

  it("cada día que se aparta sale con su diferencia: el que World Office registró de menos, la venta que no registró y el día sin ventas", () => {
    const de = (dia: string) => deConcepto(CONCEPTO_IMPOCONSUMO_WO).find((x) => (x.detalle["documento"] ?? "").includes(dia));
    expect(de("2026-10-15")).toBeUndefined();
    expect(de("2026-10-16")).toMatchObject({ motivo: "diferencia_de_retenciones", sede_id: CENTRO.id });
    expect(de("2026-10-16")?.detalle).toMatchObject({ esperado: "$ 40.000", registrado: "$ 28.000", diferencia: "-$ 12.000" });
    expect(de("2026-10-18")?.detalle).toMatchObject({ esperado: "$ 20.000", registrado: "$ 0", diferencia: "-$ 20.000" });
    expect(de("2026-10-20")?.detalle).toMatchObject({ esperado: "$ 0", registrado: "$ 5.000", diferencia: "$ 5.000" });
    expect(de("2026-10-16")?.detalle["como_se_calcula"]).toContain("246005");
    expect(de("2026-10-16")?.siguiente_accion).toContain("World Office");
    expect(deConcepto(CONCEPTO_IMPOCONSUMO_WO).filter((x) => x.sede_id === CIRCUNVALAR.id)).toEqual([]);
  });

  it("ya no se controla solo contra su propia tasa: las ventas cuadran con la tarifa y aun así se cruzan contra World Office", () => {
    expect(filaDe(CENTRO, "Impuesto al consumo de las ventas")?.diferencia).toBe("$ 0");
    expect(filaDe(CENTRO, CONCEPTO_IMPOCONSUMO_WO)).toMatchObject({ base: "$ 1.750.000", esperado: "$ 140.000", registrado: "$ 113.000", diferencia: "-$ 27.000" });
    expect(filaDe(CIRCUNVALAR, CONCEPTO_IMPOCONSUMO_WO)).toMatchObject({ esperado: "$ 80.000", registrado: "$ 80.000", diferencia: "$ 0" });
  });

  it("sin el auxiliar, la fila dice lo que dicen las ventas y que falta lo contabilizado", () => {
    const r = procesarImpuestos(entrada({ contexto: [] }));
    expect(deConcepto(CONCEPTO_IMPOCONSUMO_WO, r)).toEqual([]);
    expect(filaDe(CENTRO, CONCEPTO_IMPOCONSUMO_WO, r)).toMatchObject({ esperado: "$ 140.000", registrado: "", diferencia: "" });
  });
});

describe("R41: el auxiliar por cuenta como fuente de respaldo que se carga en Impuestos", () => {
  it("Impuestos declara el auxiliar como archivo de toda la empresa", () => {
    expect(impuestos.fuentes).toEqual([expect.objectContaining({ tipo: "auxiliar_cuenta", formato: "csv", deLaEmpresa: true })]);
  });

  it("el mes del auxiliar sale de sus fechas, no del día en que se cargó", () => {
    const cargadoEnNoviembre = { ...AUXILIAR, periodo: "2026-11" };
    expect(filaDe(CENTRO, CONCEPTO_IMPOCONSUMO_WO, procesarImpuestos(entrada({ contexto: [cargadoEnNoviembre] })))).toMatchObject({ registrado: "$ 113.000" });
  });

  it("si se cargó otra vez, manda el último", () => {
    const corregido = auxiliar([["15/10/2026", "CE-Z-15", "246005", "CC-01", 80_000], ["16/10/2026", "CE-Z-16", "246005", "CC-01", 40_000], ["18/10/2026", "CE-Z-18", "246005", "CC-01", 20_000]], { id: "auxiliar-2", periodo: "2026-11" });
    const r = procesarImpuestos(entrada({ contexto: [AUXILIAR, corregido] }));
    expect(filaDe(CENTRO, CONCEPTO_IMPOCONSUMO_WO, r)).toMatchObject({ registrado: "$ 140.000", diferencia: "$ 0" });
  });
});
