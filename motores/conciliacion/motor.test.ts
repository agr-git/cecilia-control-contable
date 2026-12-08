// Casos dorados de conciliación bancaria: resueltos a mano, con la aritmética a la vista.
// Fuente de los números: los parámetros y las reglas sembrados (simulador/parametros.ts), todos SUPUESTOS:
// ningún contador validó cuentas ni tarifas. Lo que la prueba fija es que el motor hace esa cuenta y no otra.
//   · Datáfono: comisión 2 % (datafono.comision), retención en la fuente 1,5 % (datafono.retefuente) y
//     retención de industria y comercio 0,414 % (datafono.reteica), sobre la venta bruta, redondeadas al peso.
//   · El depósito debe ser la venta bruta menos comisión y retenciones.
//   · Cuentas: bancos 111005, comisión de datáfono 530515, anticipo de retención 135515, anticipo de ICA 135518,
//     cuenta por cobrar a datáfonos 138095 y gasto bancario 530505 (regla por texto).
import { describe, expect, it } from "vitest";
import { dePesos, sumar, type Centavos } from "../../nucleo/dinero";
import { leerPartidas, partidasParaMotor } from "../../nucleo/historico";
import { generarMes } from "../../simulador/index";
import { fuentesDeComprasLeidas, historialDelMes, ventasConTarjetaDelMes } from "../../simulador/lectura";
import { procesarCompras } from "../compras/motor";
import { procesarEgresos } from "../egresos/motor";
import { comoExistente } from "../existentes";
import { moduloDe } from "../registro";
import type { DocumentoExistente, EntradaMotor, FuenteEntrada, ParametroEntrada, ReglaEntrada, SedeEntrada } from "../tipos";
import { procesarConciliacion } from "./motor";

const SEDE: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const BANCO = "900200001";
const ADQUIRENTE = "900200002";

const parametro = (clave: string, valor: string): ParametroEntrada => ({ clave, valor, unidad: "texto", vigente_desde: "2026-01-01", estado: "supuesto" });
const PARAMETROS: ParametroEntrada[] = [
  parametro("cuenta.bancos", "111005"), parametro("cuenta.datafono_por_cobrar", "138095"), parametro("cuenta.comision_datafono", "530515"),
  parametro("cuenta.anticipo_retefuente", "135515"), parametro("cuenta.anticipo_ica", "135518"), parametro("cuenta.gasto_bancario", "530505"),
  parametro("tercero.banco", BANCO), parametro("tercero.datafono", ADQUIRENTE),
  parametro("datafono.comision", "0.02"), parametro("datafono.retefuente", "0.015"), parametro("datafono.reteica", "0.00414"),
  parametro("cruce.ventana_dias", "3"), parametro("cruce.tolerancia", "100000"),
  parametro("redondeo.modo", "mitad_arriba"), parametro("redondeo.multiplo", "100"),
];
const REGLAS: ReglaEntrada[] = [
  { id: "regla-cuota", modulo: "conciliacion", condicion: { texto: "CUOTA DE MANEJO" }, resultado: { cuenta: "530505" }, confirmaciones: 0 },
  { id: "regla-comision", modulo: "conciliacion", condicion: { texto: "COMISION TRANSFERENCIA" }, resultado: { cuenta: "530505" }, confirmaciones: 0 },
];

type Linea = [fecha: string, descripcion: string, referencia: string, valor: bigint];
type Liquidacion = [fecha: string, lote: string, bruta: bigint, comision: bigint, retefuente: bigint, reteica: bigint, neto: bigint, fechaDeposito: string];
const fuente = (id: string, tipo: string, nombre: string, contenido: string): FuenteEntrada => ({ id, sede_id: SEDE.id, modulo: "conciliacion", periodo: "2026-10", tipo, nombre, formato: "csv", contenido, ocurrencia: 1 });
const extracto = (lineas: Linea[], id = "fuente-extracto"): FuenteEntrada =>
  fuente(id, "extracto", "extracto-centro.csv", ["fecha,descripcion,referencia,valor", ...lineas.map((l) => l.join(","))].join("\n") + "\n");
const datafono = (liquidaciones: Liquidacion[], id = "fuente-datafono"): FuenteEntrada =>
  fuente(id, "datafono", "datafono-centro.csv", ["fecha,lote,venta_bruta,comision,retefuente,reteica,neto,fecha_deposito", ...liquidaciones.map((l) => l.join(","))].join("\n") + "\n");

function entrada(fuentes: FuenteEntrada[], existentes: DocumentoExistente[] = [], contexto: FuenteEntrada[] = []): EntradaMotor {
  return { fuentes, sedes: [SEDE], catalogo: [], reglas: REGLAS, parametros: PARAMETROS, existentes, contexto };
}

// Un egreso ya propuesto, como lo deja el motor de egresos.
const egreso = (referencia: string, fecha: string, pesos: bigint): DocumentoExistente => ({
  llave_origen: `egreso:Banco:${fecha}:${referencia}:${pesos * 100n}`, estado: "en_revision", tipo_documento: "CE", modulo: "egresos", sede_id: SEDE.id,
  fecha, tercero: "900100001", total: dePesos(pesos), lineas: [],
  explicacion: { campos: [], alertas: [], datos: { banco: "Banco", referencia } },
});

const lineasDe = (doc: { lineas: { cuenta: string; debito: Centavos; credito: Centavos }[] }): [string, bigint, bigint][] => doc.lineas.map((l) => [l.cuenta, l.debito, l.credito]);
const campoDe = (doc: { explicacion: { campos: { campo: string; valor: string; detalle?: string }[] } }, campo: string) => doc.explicacion.campos.find((c) => c.campo === campo);

// Liquidación del caso: venta bruta 1.000.000.
//   comisión 2 % = 20.000 · retención en la fuente 1,5 % = 15.000 · retención de ICA 0,414 % = 4.140
//   neto = 1.000.000 − 20.000 − 15.000 − 4.140 = 960.860
const LIQUIDACION: Liquidacion = ["2026-10-09", "DAT-CEN-1009", 1_000_000n, 20_000n, 15_000n, 4_140n, 960_860n, "2026-10-09"];

// R6 (decisión 0005, f): el extracto ya no propone gastos bancarios (World Office los causa con su conciliación) y
// las liquidaciones de datáfono salen agrupadas por sede y semana (una NC de World Office, para cuidar el tope).
// La semana va de lunes a domingo; el 9 de octubre de 2026 es viernes, de la semana del lunes 5.
const ventas = (fecha: string, pesos: bigint, sede = SEDE.id) => ({ sede_id: sede, fecha, valor: dePesos(pesos) });

describe("casos dorados de conciliación", () => {
  it("el motor ya no propone ningún gasto bancario del extracto: los causa World Office", () => {
    const { propuestas, excepciones, reporte } = procesarConciliacion(entrada([extracto([
      ["2026-10-05", "CUOTA DE MANEJO", "", -35_900n],
      ["2026-10-12", "COMISION TRANSFERENCIA", "", -4_200n],
      ["2026-10-30", "GMF 4X1000", "", -12_345n],
      ["2026-10-20", "CONSIGNACION EN EFECTIVO", "", 500_000n],
    ])]));
    expect(propuestas).toEqual([]);
    expect(propuestas.filter((p) => p.tipo_documento === "NB")).toEqual([]);
    // Ninguna línea sin cruce pide atención: el extracto lo concilia World Office.
    expect(excepciones).toEqual([]);
    expect(reporte).toEqual([]);
  });

  it("una liquidación de datáfono que cuadra con su depósito: neto a bancos, comisión al gasto y retenciones a anticipos, contra la cuenta por cobrar, en la NC de su semana", () => {
    const { propuestas, excepciones, reporte } = procesarConciliacion(entrada([datafono([LIQUIDACION]), extracto([["2026-10-09", "ABONO VENTAS DATAFONO", "DAT-CEN-1009", 960_860n]])]));
    expect(excepciones).toEqual([]);
    expect(propuestas).toHaveLength(1);
    const doc = propuestas[0];
    if (!doc) throw new Error("Falta la propuesta");
    expect(doc).toMatchObject({
      sede_id: SEDE.id, modulo: "conciliacion", periodo: "2026-10", tipo_documento: "CC", tercero: ADQUIRENTE, llave_origen: "datafono:CC-01:2026-10:2026-10-05",
      fecha: "2026-10-09", fuente_id: "fuente-datafono", total: dePesos(1_000_000n),
    });
    expect(lineasDe(doc)).toEqual([
      ["111005", dePesos(960_860n), 0n], // el neto, a bancos
      ["530515", dePesos(20_000n), 0n], // la comisión, al gasto
      ["135515", dePesos(15_000n), 0n], // la retención en la fuente, a anticipos de impuestos
      ["135518", dePesos(4_140n), 0n], // la retención de ICA, a anticipos de impuestos
      ["138095", 0n, dePesos(1_000_000n)], // contra la cuenta por cobrar del datáfono
    ]);
    expect(campoDe(doc, "Neto")?.detalle).toBe("Venta bruta $ 1.000.000 menos comisión $ 20.000, retención en la fuente $ 15.000 y retención de ICA $ 4.140 = $ 960.860");
    expect(doc.explicacion.datos?.["lotes"]).toBe("DAT-CEN-1009");
    expect(doc.explicacion.alertas).toEqual([]);
    expect(reporte).toEqual([expect.objectContaining({ descripcion: "ABONO VENTAS DATAFONO", cruza_con: expect.stringContaining("DAT-CEN-1009") })]);
  });

  it("dos liquidaciones de la misma semana salen en una sola NC que suma; la de la semana siguiente, en otra", () => {
    const otra: Liquidacion = ["2026-10-10", "DAT-CEN-1010", 500_000n, 10_000n, 7_500n, 2_070n, 480_430n, "2026-10-10"];
    const siguiente: Liquidacion = ["2026-10-12", "DAT-CEN-1012", 500_000n, 10_000n, 7_500n, 2_070n, 480_430n, "2026-10-12"];
    const { propuestas, excepciones } = procesarConciliacion(entrada([datafono([LIQUIDACION, otra, siguiente])]));
    expect(excepciones).toEqual([]);
    expect(propuestas.map((p) => p.llave_origen)).toEqual(["datafono:CC-01:2026-10:2026-10-05", "datafono:CC-01:2026-10:2026-10-12"]);
    // 1.000.000 + 500.000 = 1.500.000; neto 960.860 + 480.430 = 1.441.290; comisión 30.000; retenciones 22.500 y 6.210.
    expect(lineasDe(propuestas[0] ?? { lineas: [] })).toEqual([
      ["111005", dePesos(1_441_290n), 0n], ["530515", dePesos(30_000n), 0n], ["135515", dePesos(22_500n), 0n], ["135518", dePesos(6_210n), 0n], ["138095", 0n, dePesos(1_500_000n)],
    ]);
    expect(propuestas[0]?.fecha).toBe("2026-10-10"); // la última liquidación de la semana
    expect(propuestas[0]?.explicacion.datos?.["lotes"]).toBe("DAT-CEN-1009,DAT-CEN-1010");
  });

  it("la NC de una semana no sale dos veces; un lote que llega tarde a una semana ya propuesta va en otra", () => {
    const primera = procesarConciliacion(entrada([datafono([LIQUIDACION])]));
    const propuesta = primera.propuestas[0];
    if (!propuesta) throw new Error("Falta la propuesta");
    const otraVez = procesarConciliacion(entrada([datafono([LIQUIDACION])], [comoExistente(propuesta)]));
    expect([otraVez.propuestas.length, otraVez.excepciones.length]).toEqual([0, 0]);
    const tarde: Liquidacion = ["2026-10-08", "DAT-CEN-1008", 500_000n, 10_000n, 7_500n, 2_070n, 480_430n, "2026-10-08"];
    const conTarde = procesarConciliacion(entrada([datafono([LIQUIDACION, tarde])], [comoExistente(propuesta)]));
    expect(conTarde.propuestas.map((p) => [p.llave_origen, p.explicacion.datos?.["lotes"]])).toEqual([["datafono:CC-01:2026-10:2026-10-05:2", "DAT-CEN-1008"]]);
  });

  it("las ventas con tarjeta del día cruzan con la venta bruta de la liquidación; si no coinciden, pide atención", () => {
    const igual = procesarConciliacion({ ...entrada([datafono([LIQUIDACION])]), ventasConTarjeta: [ventas("2026-10-09", 1_000_000n)] });
    expect([igual.propuestas.length, igual.excepciones.length]).toEqual([1, 0]);
    expect(campoDe(igual.propuestas[0] ?? { explicacion: { campos: [] } }, "Ventas con tarjeta")?.valor).toBe("$ 1.000.000");
    const distinto = procesarConciliacion({ ...entrada([datafono([LIQUIDACION])]), ventasConTarjeta: [ventas("2026-10-09", 980_000n)] });
    expect(distinto.propuestas).toEqual([]);
    expect(distinto.excepciones.map((x) => x.motivo)).toEqual(["datafono_distinto_a_ventas"]);
    expect(distinto.excepciones[0]?.detalle).toMatchObject({ lote: "DAT-CEN-1009", ventas_con_tarjeta: "$ 980.000", venta_bruta_de_la_liquidacion: "$ 1.000.000", diferencia: "$ 20.000" });
    expect(distinto.excepciones[0]?.siguiente_accion.length).toBeGreaterThan(20);
  });

  it("una liquidación con diferencia: el depósito llegó por menos que el neto", () => {
    // El extracto trae 925.860: 960.860 − 925.860 = 35.000 menos.
    const { propuestas, excepciones } = procesarConciliacion(entrada([datafono([LIQUIDACION]), extracto([["2026-10-09", "ABONO VENTAS DATAFONO", "DAT-CEN-1009", 925_860n]])]));
    expect(propuestas).toEqual([]);
    expect(excepciones).toHaveLength(1);
    expect(excepciones[0]).toMatchObject({ motivo: "deposito_datafono_con_diferencia", sede_id: SEDE.id, modulo: "conciliacion", fuente_id: "fuente-datafono" });
    expect(excepciones[0]?.detalle).toMatchObject({ lote: "DAT-CEN-1009", neto_de_la_liquidacion: "$ 960.860", deposito_en_el_extracto: "$ 925.860", diferencia: "-$ 35.000" });
    expect(excepciones[0]?.siguiente_accion.length).toBeGreaterThan(20);
  });

  it("una liquidación cuya propia resta no da el neto tampoco se propone", () => {
    const mala: Liquidacion = ["2026-10-09", "DAT-CEN-1009", 1_000_000n, 20_000n, 15_000n, 4_140n, 970_000n, "2026-10-09"];
    const { propuestas, excepciones } = procesarConciliacion(entrada([datafono([mala]), extracto([["2026-10-09", "ABONO VENTAS DATAFONO", "DAT-CEN-1009", 970_000n]])]));
    expect(propuestas).toEqual([]);
    expect(excepciones.map((x) => x.motivo)).toEqual(["deposito_datafono_con_diferencia"]);
  });

  it("una retención distinta a la del parámetro no frena la conciliación, pero queda como alerta", () => {
    // Retención al 2,5 % = 25.000 en vez de 15.000: neto = 1.000.000 − 20.000 − 25.000 − 4.140 = 950.860.
    const otra: Liquidacion = ["2026-10-09", "DAT-CEN-1009", 1_000_000n, 20_000n, 25_000n, 4_140n, 950_860n, "2026-10-09"];
    const { propuestas, excepciones } = procesarConciliacion(entrada([datafono([otra]), extracto([["2026-10-09", "ABONO VENTAS DATAFONO", "DAT-CEN-1009", 950_860n]])]));
    expect(excepciones).toEqual([]);
    expect(propuestas[0]?.explicacion.alertas).toHaveLength(1);
    expect(propuestas[0]?.explicacion.alertas[0]).toMatch(/retención en la fuente.*\$ 25\.000.*\$ 15\.000/i);
  });

  it("una línea de pago cruza con su egreso, por referencia o por valor a dos días, y solo va al reporte; a cinco días no cruza y tampoco pide atención", () => {
    const egresos = [egreso("LP-1042", "2026-10-14", 1_950_000n), egreso("TRF-CEN-1003", "2026-10-11", 640_000n), egreso("TRF-CEN-1006", "2026-10-10", 310_000n)];
    const { propuestas, excepciones, reporte } = procesarConciliacion(entrada([extracto([
      ["2026-10-16", "PAGO PROVEEDOR CARNES LA PRADERA S.A.S.", "LP-1042", -1_950_000n], // referencia igual
      ["2026-10-13", "PAGO PROVEEDOR", "", -640_000n], // sin referencia: valor igual a dos días
      ["2026-10-15", "PAGO PROVEEDOR", "", -310_000n], // valor igual a cinco días: no cruza
    ])], egresos));
    expect(propuestas).toEqual([]);
    expect(reporte?.map((r) => r["cruza_con"])).toEqual([expect.stringContaining("LP-1042"), expect.stringContaining("TRF-CEN-1003")]);
    expect(excepciones).toEqual([]);
  });

  it("sin extracto, la liquidación se propone contra sí misma: el extracto ya no es un pendiente de la sede", () => {
    const { propuestas, excepciones } = procesarConciliacion(entrada([datafono([LIQUIDACION, ["2026-10-10", "DAT-CEN-1010", 1_000_000n, 20_000n, 15_000n, 4_140n, 960_860n, "2026-10-10"]])]));
    expect(excepciones).toEqual([]);
    expect(propuestas).toHaveLength(1);
    expect(campoDe(propuestas[0] ?? { explicacion: { campos: [] } }, "Depósito")?.valor).toMatch(/sin extracto/i);
  });

  it("lo ya procesado sirve de contexto: el extracto llega después y su abono cruza con la liquidación ya procesada", () => {
    const delExtracto = extracto([["2026-10-09", "ABONO VENTAS DATAFONO", "DAT-CEN-1009", 960_860n]]);
    const soloExtracto = procesarConciliacion(entrada([delExtracto], [], [datafono([LIQUIDACION])]));
    expect([soloExtracto.propuestas.length, soloExtracto.excepciones.length]).toEqual([0, 0]);
    expect(soloExtracto.reporte).toHaveLength(1);
    const soloDatafono = procesarConciliacion(entrada([datafono([LIQUIDACION])], [], [delExtracto]));
    expect([soloDatafono.propuestas.length, soloDatafono.excepciones.length]).toEqual([1, 0]);
  });

  it("un archivo ilegible o un parámetro que falta sale como excepción y no rompe", () => {
    const ilegible = procesarConciliacion(entrada([fuente("f", "extracto", "extracto.csv", "nada que ver\n1,2\n")]));
    expect(ilegible.excepciones.map((x) => x.motivo)).toEqual(["fuente_ilegible"]);
    const sinCuenta = procesarConciliacion({ ...entrada([datafono([LIQUIDACION])]), parametros: PARAMETROS.filter((p) => p.clave !== "cuenta.bancos") });
    expect(sinCuenta.excepciones.map((x) => x.motivo)).toEqual(["parametro_sin_vigencia"]);
    expect(sinCuenta.propuestas).toEqual([]);
  });
});

describe("el mes sembrado completo", () => {
  const mes = generarMes();
  const texto = (valor: unknown): string => String(valor ?? "");
  // Como procesar (lib/procesar.ts): cada módulo recibe solo los tipos que declara. Desde R31 conciliación lee la tarjeta
  // de la empresa (sus casos, en tarjeta.test.ts); el crédito lo leerá R32.
  const declarado = (modulo: string, tipo: string): boolean => (moduloDe(modulo)?.fuentes ?? []).some((f) => f.tipo === tipo);
  const fuentesDe = (modulo: string): FuenteEntrada[] => mes.tablas.fuentes.filter((f) => f.modulo === modulo && declarado(modulo, texto(f.tipo))).map((f) => ({
    id: texto(f.id), sede_id: f.sede_id === null ? null : texto(f.sede_id), modulo, periodo: texto(f.periodo), tipo: texto(f.tipo), nombre: texto(f.nombre),
    formato: f.formato === "csv" ? "csv" : "xml", contenido: texto(f.contenido), ocurrencia: Number(f.ocurrencia),
  }));
  const base: Omit<EntradaMotor, "fuentes" | "reglas" | "existentes"> = {
    sedes: mes.tablas.sedes.map((s) => ({ id: texto(s.id), nombre: texto(s.nombre), centro_costo_wo: texto(s.centro_costo_wo), bodega_wo: texto(s.bodega_wo), codigo_municipio: texto(s.codigo_municipio) })),
    catalogo: mes.tablas.catalogo_wo.map((c) => ({ tipo: texto(c.tipo), codigo: texto(c.codigo), nombre: texto(c.nombre) })),
    parametros: mes.tablas.parametros.map((p) => ({ clave: texto(p.clave), valor: texto(p.valor), unidad: texto(p.unidad), vigente_desde: texto(p.vigente_desde), estado: "supuesto" as const })),
  };
  const reglasDe = (modulo: string): ReglaEntrada[] => mes.tablas.reglas.filter((r) => r.modulo === modulo).map((r) => ({ id: texto(r.id), modulo, condicion: r.condicion as Record<string, unknown>, resultado: r.resultado as Record<string, unknown>, confirmaciones: 0 }));
  const sede = (nombre: string): string => texto(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id);

  // Desde R2 las compras son las que World Office causó, leídas por API (simulador/lectura.ts).
  const compras = procesarCompras({ ...base, fuentes: fuentesDeComprasLeidas(mes), reglas: reglasDe("compras"), existentes: [], historial: historialDelMes(mes) });
  // Egresos cruza también las partidas abiertas del archivo histórico (B9): el pago de octubre de una de ellas
  // sale en el extracto de Centro y debe conciliar con su egreso.
  const exportacion = (tipo: string): string => String(mes.tablas.fuentes.find((f) => f.modulo === "migracion" && f.tipo === tipo)?.contenido ?? "");
  const partidasAbiertas = partidasParaMotor(
    ((l) => (l.legible ? l.partidas : []))(leerPartidas(exportacion("historico_partidas_abiertas"))),
    base.sedes,
  );
  const egresos = procesarEgresos({ ...base, fuentes: fuentesDe("egresos"), reglas: reglasDe("egresos"), existentes: compras.propuestas.map((p) => comoExistente(p)), partidasAbiertas });
  // R6: las ventas con tarjeta de cada día, de World Office POS (Centro y Cable) o del archivo de Circunvalar.
  const resultado = procesarConciliacion({ ...base, fuentes: fuentesDe("conciliacion"), reglas: reglasDe("conciliacion"), existentes: egresos.propuestas.map((p) => comoExistente(p)), contexto: [], ventasConTarjeta: ventasConTarjetaDelMes(mes) });

  it("conciliación está registrada, recibe el extracto (solo para ubicar depósitos) y las liquidaciones, y lee los documentos de egresos", () => {
    const modulo = moduloDe("conciliacion");
    // R31: también el extracto de la tarjeta de la empresa (tarjeta.test.ts); sus facturas las lee lib/procesar.ts aparte.
    // R32: y la tabla de amortización del crédito (credito.test.ts).
    expect(modulo?.fuentes.map((f) => f.tipo)).toEqual(["extracto", "datafono", "extracto_tarjeta", "tabla_credito"]);
    expect(modulo?.lee).toEqual(["egresos"]);
    expect(moduloDe("egresos")?.lee).toEqual(["compras"]);
  });

  it("las anomalías sembradas salen donde dice la tabla: el depósito con diferencia de Cable, y ningún gasto bancario", () => {
    const conDiferencia = resultado.excepciones.filter((x) => x.motivo === "deposito_datafono_con_diferencia");
    expect(conDiferencia.map((x) => [x.sede_id, x.detalle["lote"], x.detalle["diferencia"]])).toEqual([[sede("Cable"), "DAT-CAB-1017", "-$ 35.000"]]);
    expect(resultado.propuestas.filter((p) => p.tipo_documento === "NB")).toEqual([]);
  });

  it("nada más necesita atención: las ventas con tarjeta de cada día coinciden con su liquidación, y Circunvalar ya no está atrasada por el extracto", () => {
    // R31: las de la tarjeta de la empresa (sin sede) las cuenta tarjeta.test.ts; R32: las del crédito, credito.test.ts.
    expect(resultado.excepciones.filter((x) => x.motivo !== "deposito_datafono_con_diferencia" && !x.motivo.startsWith("tarjeta_") && !x.motivo.startsWith("credito_"))).toEqual([]);
  });

  it("las liquidaciones salen en una NC por sede y semana (cinco semanas de octubre en cada sede), menos el lote con diferencia; todo cuadra", () => {
    // R31: la nota de la tarjeta también es CC; aquí van solo las de datáfono.
    const liquidaciones = resultado.propuestas.filter((p) => p.tipo_documento === "CC" && p.explicacion.datos?.["tipo"] !== "tarjeta_credito" && p.explicacion.datos?.["tipo"] !== "credito_bancario");
    expect(liquidaciones).toHaveLength(15);
    for (const nombre of ["Centro", "Cable", "Circunvalar"]) {
      expect(liquidaciones.filter((p) => p.sede_id === sede(nombre)).map((p) => p.llave_origen.split(":").pop())).toEqual(["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"]);
    }
    const lotes = liquidaciones.flatMap((p) => String(p.explicacion.datos?.["lotes"] ?? "").split(","));
    expect(lotes).toHaveLength(31 * 3 - 1);
    expect(lotes).not.toContain("DAT-CAB-1017");
    for (const doc of resultado.propuestas) {
      expect(sumar(...doc.lineas.map((l) => l.debito))).toBe(doc.total);
      expect(sumar(...doc.lineas.map((l) => l.credito))).toBe(doc.total);
    }
    expect(new Set(resultado.propuestas.map((p) => p.llave_origen)).size).toBe(resultado.propuestas.length);
    // La retención distinta del datáfono de Centro (anomalía de Impuestos, B6) se ve aquí como alerta, en la NC de su semana.
    const conAlerta = liquidaciones.filter((p) => p.explicacion.alertas.length > 0);
    expect(conAlerta.map((p) => [p.sede_id, p.llave_origen.split(":").pop()])).toEqual([[sede("Centro"), "2026-10-19"]]);
  });

  it("las líneas de pago del extracto cruzan con los egresos propuestos", () => {
    const conEgreso = (resultado.reporte ?? []).filter((r) => /egreso/i.test(r["cruza_con"] ?? ""));
    const egresosConExtracto = egresos.propuestas.filter((p) => p.sede_id !== sede("Circunvalar")).length;
    expect(conEgreso).toHaveLength(egresosConExtracto);
  });
});
