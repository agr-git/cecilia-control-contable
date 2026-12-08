// R34 · Casos dorados por clase de producto: materia prima, aseo y empaques, resueltos a mano.
// Fuente de los números: los del caso de motor.test.ts más tres productos de aseo y tres de empaques con las cuentas
// sembradas (simulador/catalogo.ts y parametros.ts). Todo SUPUESTO [S] (D78, D118): ningún contador validó cuentas,
// costos, tolerancias ni el rango del aseo. Lo que la prueba fija es que el motor hace esta cuenta y no otra.
//   · Empaque: inicial + entradas − platos para llevar × empaque del plato = teórico; diferencia = teórico − conteo;
//     tolerancia: inventarios.tolerancia.empaque (5 %) del consumo teórico. Ajuste de la diferencia contra la merma.
//   · Aseo: inicial + entradas − conteo = consumo del mes, contra el promedio de los tres meses anteriores (conteos de
//     la historia); rango: inventarios.aseo.rango (25 %) del promedio. Ajuste: el consumo del mes, del inventario de
//     aseo (145530) al gasto (cuenta.consumo_aseo = 519525). Fuera del rango, necesita atención.
//   · Materia prima, igual que antes.
//   · Un ajuste por producto en las tres clases, con la llave de hoy (el ajuste agrupado por sede y conteo lo arma R35).
//     El de aseo sale a World Office como una salida de almacén por el consumo del mes.
import { describe, expect, it } from "vitest";
import { dePesos, type Centavos } from "../../nucleo/dinero";
import { generarHistoria } from "../../simulador/historia";
import { generarMes } from "../../simulador/index";
import { fuentesDeVentasLeidas } from "../../simulador/lectura";
import type { CatalogoEntrada, EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../tipos";
// R35: estas pruebas miran la cuenta de cada producto, antes de agrupar (el agrupado, en agrupado.test.ts).
import { ajustesPorProducto as procesarInventarios } from "./motor";

const SEDE: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const EMPRESA = "900000001";

const parametro = (clave: string, valor: string): ParametroEntrada => ({ clave, valor, unidad: "texto", vigente_desde: "2026-01-01", estado: "supuesto" });
const PARAMETROS: ParametroEntrada[] = [
  parametro("inventarios.tolerancia", "0.02"), parametro("cuenta.merma", "529595"), parametro("cuenta.inventario", "143505"),
  parametro("tercero.empresa", EMPRESA), parametro("redondeo.modo", "mitad_arriba"), parametro("redondeo.multiplo", "100"),
  parametro("inventarios.tolerancia.empaque", "0.05"), parametro("inventarios.aseo.rango", "0.25"), parametro("cuenta.consumo_aseo", "519525"),
];
const producto = (codigo: string, nombre: string, compra: string, receta: string, factor: number, costoEnPesos: number, cuenta = "143505", clase = "materia_prima"): CatalogoEntrada => ({
  tipo: "producto", codigo, nombre, datos: { unidad_compra: compra, unidad_receta: receta, factor, costo_promedio_centavos: String(costoEnPesos * 100), cuenta, clase_producto: clase },
});
const aseo = (codigo: string, nombre: string, costo: number): CatalogoEntrada => producto(codigo, nombre, "und", "und", 1, costo, "145530", "aseo");
const empaque = (codigo: string, nombre: string, costo: number): CatalogoEntrada => producto(codigo, nombre, "und", "und", 1, costo, "145535", "empaque");
const MATERIA_PRIMA: CatalogoEntrada[] = [
  producto("P001", "Carne de res", "kg", "g", 1000, 32000),
  producto("P003", "Arroz", "kg", "g", 1000, 4200),
  producto("P004", "Papa", "kg", "g", 1000, 2800),
  producto("P012", "Huevo", "und", "und", 1, 600),
];
const CATALOGO: CatalogoEntrada[] = [
  ...MATERIA_PRIMA,
  // Cada bandeja para llevar se empaca en una caja, con un juego de cubiertos y una bolsa con manija.
  { tipo: "producto", codigo: "PLATO-01", nombre: "Bandeja paisa", datos: { clase: "plato", unidad: "UND", empaques: [{ producto: "E001", cantidad: 1 }, { producto: "E005", cantidad: 1 }, { producto: "E006", cantidad: 1 }] } },
  aseo("A001", "Detergente industrial (galón)", 42000), aseo("A003", "Bolsas para basura (paquete)", 14000), aseo("A006", "Toallas de papel (rollo)", 9500),
  empaque("E001", "Caja para llevar", 500), empaque("E005", "Cubiertos desechables (juego)", 400), empaque("E006", "Bolsa con manija", 200),
];

const csv = (encabezado: string, filas: (string | number)[][]): string => [encabezado, ...filas.map((f) => f.join(","))].join("\n") + "\n";
const fuente = (id: string, tipo: string, contenido: string, sede: string | null = SEDE.id): FuenteEntrada => ({
  id, sede_id: sede, modulo: "inventarios", periodo: "2026-10", tipo, nombre: `${id}.csv`, formato: "csv", contenido, ocurrencia: 1,
});

const RECETAS = fuente("recetas", "recetas", csv("plato,producto,ingrediente,cantidad,unidad,rendimiento_por_ciento", [
  ["Bandeja paisa", "P001", "Carne de res", 200, "g", 80],
  ["Bandeja paisa", "P003", "Arroz", 150, "g", 100],
  ["Bandeja paisa", "P004", "Papa", 100, "g", 100],
  ["Bandeja paisa", "P012", "Huevo", 1, "und", 100],
]), null);
// 100 bandejas en el mes, 40 para llevar (25 + 15). La columna para_llevar es opcional (D136).
const VENTAS = fuente("ventas", "ventas", csv("fecha,plato,cantidad,precio_unitario,total,impoconsumo,para_llevar", [
  ["2026-10-05", "Bandeja paisa", 60, 38000, 2280000, 182400, 25],
  ["2026-10-20", "Bandeja paisa", 40, 38000, 1520000, 121600, 15],
]));
// A001 no está en las existencias iniciales: lo que había al empezar octubre es su conteo de septiembre.
const INICIALES = fuente("iniciales", "existencias_iniciales", csv("producto,nombre,cantidad,unidad,costo_unitario", [
  ["P001", "Carne de res", "10.000", "kg", 32000], ["P003", "Arroz", "5.000", "kg", 4200], ["P004", "Papa", "4.000", "kg", 2800], ["P012", "Huevo", "150.000", "und", 600],
  ["A003", "Bolsas para basura (paquete)", "20.000", "und", 14000], ["A006", "Toallas de papel (rollo)", "12.000", "und", 9500],
  ["E001", "Caja para llevar", "100.000", "und", 500], ["E005", "Cubiertos desechables (juego)", "60.000", "und", 400], ["E006", "Bolsa con manija", "45.000", "und", 200],
]));
const ENTRADAS = fuente("entradas", "entradas", csv("fecha,documento,producto,cantidad,unidad,costo_unitario", [
  ["2026-10-03", "LP-1", "P001", 20, "kg", 32000], ["2026-10-15", "LP-2", "P001", 10, "kg", 32000],
  ["2026-10-04", "GR-1", "P003", 20, "kg", 4200], ["2026-10-06", "DT-1", "P004", 10, "kg", 2800],
  ["2026-10-08", "AT-1", "A001", 6, "und", 42000], ["2026-10-08", "AT-1", "A003", 10, "und", 14000],
  ["2026-10-09", "EA-1", "E001", 100, "und", 500],
]));
const CONTEO = fuente("conteo", "conteo", csv("fecha,producto,nombre,cantidad,unidad", [
  ["P001", "14.700"], ["P003", "9.000"], ["P004", "4.100"], ["P012", "50.000"],
  ["A001", "9.000"], ["A003", "5.000"], ["A006", "4.000"],
  ["E001", "160.000"], ["E005", "18.000"], ["E006", "0.000"],
].map(([codigo, cantidad]) => ["2026-10-31", codigo ?? "", "", cantidad ?? "", ""])));

// La historia de aseo de la sede (conteos_inventario): conteo de fin de mes y lo que entró en el mes.
//   A001: junio 10; julio +6 → 10 (gastó 6); agosto +7 → 10 (7); septiembre +8 → 10 (8). Promedio 7.
//   A003: junio 20; julio +14 → 20 (14); agosto +15 → 20 (15); septiembre +16 → 20 (16). Promedio 15.
//   A006: junio 12; julio +20 → 12 (20); agosto +20 → 12 (20); septiembre +20 → 12 (20). Promedio 20.
const historia = (codigo: string, entradas: number[], cantidad: number): NonNullable<EntradaMotor["conteosAnteriores"]> =>
  ["2026-06", "2026-07", "2026-08", "2026-09"].map((periodo, k) => ({
    sede_id: SEDE.id, periodo, fecha: `${periodo}-${periodo === "2026-06" || periodo === "2026-09" ? "30" : "31"}`, producto: codigo,
    cantidad_milesimas: String(cantidad * 1000), entradas_milesimas: k === 0 ? null : String((entradas[k - 1] ?? 0) * 1000),
  }));
const HISTORIA = [...historia("A001", [6, 7, 8], 10), ...historia("A003", [14, 15, 16], 20), ...historia("A006", [20, 20, 20], 12)];

const entrada = (catalogo: CatalogoEntrada[] = CATALOGO, conteosAnteriores: EntradaMotor["conteosAnteriores"] = HISTORIA): EntradaMotor => ({
  fuentes: [RECETAS, VENTAS, INICIALES, ENTRADAS, CONTEO], sedes: [SEDE], catalogo, reglas: [], parametros: PARAMETROS, existentes: [], conteosAnteriores,
});
const lineasDe = (doc: { lineas: { cuenta: string; debito: Centavos; credito: Centavos }[] }): [string, bigint, bigint][] => doc.lineas.map((l) => [l.cuenta, l.debito, l.credito]);
const campoDe = (doc: { explicacion: { campos: { campo: string; valor: string; detalle?: string }[] } }, campo: string) => doc.explicacion.campos.find((c) => c.campo === campo);

describe("R34: empaques por plato para llevar", () => {
  it("40 platos para llevar gastan 40 de cada empaque; la diferencia dentro de la tolerancia va al ajuste de empaques", () => {
    const { propuestas, excepciones, reportes } = procesarInventarios(entrada());
    const filas = (reportes?.[0]?.filas ?? []).filter((f) => f.clase === "Empaques");
    // E001: 100 + 100 − 40 = 160; contadas 160: sin diferencia.
    // E005: 60 + 0 − 40 = 20; contadas 18: faltan 2; tolerancia 5 % × 40 = 2: dentro. 2 × $ 400 = $ 800.
    // E006: 45 + 0 − 40 = 5; contadas 0: faltan 5; tolerancia 2: por fuera.
    expect(filas.map((f) => [f.producto, f.existencia_inicial, f.entradas, f.consumo_teorico, f.existencia_teorica, f.conteo_fisico, f.diferencia, f.tolerancia, f.resultado])).toEqual([
      ["Caja para llevar (E001)", "100 und", "100 und", "40 und", "160 und", "160 und", "Sin diferencia", "2 und", "Sin diferencia"],
      ["Cubiertos desechables (juego) (E005)", "60 und", "0 und", "40 und", "20 und", "18 und", "Faltan 2 und", "2 und", "Ajuste por revisar"],
      ["Bolsa con manija (E006)", "45 und", "0 und", "40 und", "5 und", "0 und", "Faltan 5 und", "2 und", "Fuera de tolerancia: necesita atención"],
    ]);

    expect(propuestas.filter((p) => /:E\d{3}$/.test(p.llave_origen)).map((p) => p.llave_origen)).toEqual(["inventario:CC-01:2026-10-31:E005"]);
    const ajuste = propuestas.find((p) => p.llave_origen === "inventario:CC-01:2026-10-31:E005");
    if (!ajuste) throw new Error("Falta el ajuste de los cubiertos");
    expect(ajuste).toMatchObject({ sede_id: SEDE.id, modulo: "inventarios", periodo: "2026-10", fecha: "2026-10-31", clase: "contable", tipo_documento: "AI", tercero: EMPRESA, fuente_id: "conteo", total: dePesos(800n) });
    expect(lineasDe(ajuste)).toEqual([["529595", dePesos(800n), 0n], ["145535", 0n, dePesos(800n)]]);
    expect(ajuste.lineas.every((l) => l.centro_costo === "CC-01" && l.tercero === EMPRESA)).toBe(true);
    expect(campoDe(ajuste, "Clase")?.valor).toBe("Empaques");
    expect(campoDe(ajuste, "Consumo teórico")?.detalle).toContain("Bandeja paisa: 40 para llevar × 1 und = 40 und");
    expect(campoDe(ajuste, "Valor del ajuste")?.detalle).toContain("2 und × $ 400 = $ 800");
    expect(ajuste.explicacion.datos).toMatchObject({ producto: "E005", clase: "empaque", diferencia_milesimas: "2000" });

    const fuera = excepciones.filter((x) => x.motivo === "diferencia_fuera_de_tolerancia" && String(x.detalle.producto).includes("E006"));
    expect(fuera).toHaveLength(1);
    expect(fuera[0]).toMatchObject({ llave: "diferencia_fuera_de_tolerancia:conteo:E006" });
    expect(fuera[0]?.detalle).toMatchObject({ clase: "Empaques", existencia_teorica: "5 und", conteo_fisico: "0 und", cantidad: "Faltan 5 und", valor: "$ 1.000", tolerancia: "2 und" });
  });

  it("sin la columna para_llevar no se gasta ningún empaque", () => {
    const sinColumna = fuente("ventas", "ventas", csv("fecha,plato,cantidad,precio_unitario,total,impoconsumo", [["2026-10-05", "Bandeja paisa", 100, 38000, 3800000, 304000]]));
    const { reportes } = procesarInventarios({ ...entrada(), fuentes: [RECETAS, sinColumna, INICIALES, ENTRADAS, CONTEO] });
    const cajas = reportes?.[0]?.filas.find((f) => f.producto === "Caja para llevar (E001)");
    expect([cajas?.consumo_teorico, cajas?.existencia_teorica]).toEqual(["0 und", "200 und"]);
  });
});

describe("R34: aseo por conteo", () => {
  it("el consumo del mes dentro del rango va al ajuste de aseo; el que se sale necesita atención", () => {
    const { propuestas, excepciones, reportes } = procesarInventarios(entrada());
    const filas = (reportes?.[0]?.filas ?? []).filter((f) => f.clase === "Aseo");
    // A001: 10 (septiembre) + 6 − 9 = 7; promedio 7; rango 25 % × 7 = 1,75: sin diferencia. Ajuste 7 × $ 42.000 = $ 294.000.
    // A003: 20 + 10 − 5 = 25; promedio 15; se gastaron 10 de más; rango 3,75: por fuera.
    // A006: 12 + 0 − 4 = 8; promedio 20; se gastaron 12 de menos; rango 5: por fuera.
    expect(filas.map((f) => [f.producto, f.existencia_inicial, f.entradas, f.conteo_fisico, f.consumo_del_mes, f.consumo_teorico, f.existencia_teorica, f.diferencia, f.tolerancia, f.resultado])).toEqual([
      ["Detergente industrial (galón) (A001)", "10 und", "6 und", "9 und", "7 und", "7 und", "9 und", "Sin diferencia", "1,75 und", "Ajuste por revisar"],
      ["Bolsas para basura (paquete) (A003)", "20 und", "10 und", "5 und", "25 und", "15 und", "15 und", "Faltan 10 und", "3,75 und", "Fuera de tolerancia: necesita atención"],
      ["Toallas de papel (rollo) (A006)", "12 und", "0 und", "4 und", "8 und", "20 und", "-8 und", "Sobran 12 und", "5 und", "Fuera de tolerancia: necesita atención"],
    ]);

    expect(propuestas.filter((p) => /:A\d{3}$/.test(p.llave_origen)).map((p) => p.llave_origen)).toEqual(["inventario:CC-01:2026-10-31:A001"]);
    const ajuste = propuestas.find((p) => p.llave_origen === "inventario:CC-01:2026-10-31:A001");
    if (!ajuste) throw new Error("Falta el ajuste del detergente");
    expect(ajuste).toMatchObject({ tipo_documento: "AI", tercero: EMPRESA, total: dePesos(294_000n) });
    expect(lineasDe(ajuste)).toEqual([["519525", dePesos(294_000n), 0n], ["145530", 0n, dePesos(294_000n)]]);
    expect(campoDe(ajuste, "Clase")?.valor).toBe("Aseo");
    expect(campoDe(ajuste, "Consumo del mes")?.detalle).toContain("10 und + 6 und − 9 und = 7 und");
    expect(campoDe(ajuste, "Consumo de los meses anteriores")?.detalle).toContain("6 und, 7 und y 8 und; promedio 7 und");
    // Sale como una salida de almacén por lo que se gastó: la diferencia es el consumo del mes.
    expect(ajuste.explicacion.datos).toMatchObject({ producto: "A001", clase: "aseo", diferencia_milesimas: "7000" });

    const fuera = excepciones.filter((x) => x.motivo === "diferencia_fuera_de_tolerancia").map((x) => x.detalle.producto).sort();
    expect(fuera).toEqual(["Arroz (P003)", "Bolsas para basura (paquete) (A003)", "Bolsa con manija (E006)", "Toallas de papel (rollo) (A006)"].sort());
    const bolsas = excepciones.find((x) => String(x.detalle.producto).includes("A003"));
    expect(bolsas?.detalle).toMatchObject({ clase: "Aseo", consumo_del_mes: "25 und", consumo_teorico: "15 und", cantidad: "Faltan 10 und", valor: "$ 140.000", tolerancia: "3,75 und" });
  });

  it("sin meses anteriores el aseo se propone igual, con la alerta de que no hubo con qué comparar", () => {
    const { propuestas, reportes } = procesarInventarios(entrada(CATALOGO, []));
    // Sin historia, A001 no tiene conteo de septiembre ni existencia inicial: queda sin inicial y necesita atención.
    const filas = (reportes?.[0]?.filas ?? []).filter((f) => f.clase === "Aseo");
    expect(filas.map((f) => [f.producto, f.consumo_del_mes, f.consumo_teorico, f.resultado])).toEqual([
      ["Detergente industrial (galón) (A001)", "", "", "Sin existencia inicial: necesita atención"],
      ["Bolsas para basura (paquete) (A003)", "25 und", "Sin meses anteriores", "Ajuste por revisar"],
      ["Toallas de papel (rollo) (A006)", "8 und", "Sin meses anteriores", "Ajuste por revisar"],
    ]);
    // 25 × $ 14.000 = $ 350.000 y 8 × $ 9.500 = $ 76.000.
    const deAseo = propuestas.filter((p) => /:A\d{3}$/.test(p.llave_origen));
    expect(deAseo.map((p) => [p.llave_origen, p.total])).toEqual([["inventario:CC-01:2026-10-31:A003", dePesos(350_000n)], ["inventario:CC-01:2026-10-31:A006", dePesos(76_000n)]]);
    expect(lineasDe(deAseo[0] ?? { lineas: [] })).toEqual([["519525", dePesos(350_000n), 0n], ["145530", 0n, dePesos(350_000n)]]);
    for (const p of deAseo) expect(p.explicacion.alertas.join(" ")).toContain("no hay conteos de los meses anteriores");
  });

  it("no propone dos veces el mismo ajuste", () => {
    const primera = procesarInventarios(entrada());
    const otraVez = procesarInventarios({ ...entrada(), existentes: primera.propuestas.map((p) => ({ llave_origen: p.llave_origen, estado: "en_revision", tipo_documento: "AI", explicacion: {} })) });
    expect(otraVez.propuestas).toEqual([]);
  });
});

describe("R34: la materia prima no cambia", () => {
  it("con aseo, empaques y para llevar en las fuentes, los ajustes y excepciones de materia prima son los de antes", () => {
    // Antes de R34: el catálogo sin aseo ni empaques y las fuentes sin sus filas (como en motor.test.ts).
    const sinSuministros = (f: FuenteEntrada): FuenteEntrada => ({ ...f, contenido: f.contenido.split("\n").filter((l) => !/(^|,)[AE]\d{3},/.test(l)).join("\n") });
    const antes = procesarInventarios({ ...entrada(MATERIA_PRIMA, []), fuentes: [RECETAS, VENTAS, INICIALES, ENTRADAS, CONTEO].map(sinSuministros), parametros: PARAMETROS.slice(0, 6) });
    const ahora = procesarInventarios(entrada());
    const deMateriaPrima = (r: typeof ahora) => r.propuestas.filter((p) => /:P\d{3}$/.test(p.llave_origen));
    expect(deMateriaPrima(ahora)).toEqual(antes.propuestas);
    expect(antes.propuestas.map((p) => p.llave_origen)).toEqual(["inventario:CC-01:2026-10-31:P001", "inventario:CC-01:2026-10-31:P004"]);
    expect(ahora.excepciones.filter((x) => String(x.detalle.producto ?? "").includes("(P"))).toEqual(antes.excepciones);
    // El reporte trae primero la materia prima, después el aseo y al final los empaques.
    expect(ahora.reportes?.[0]?.filas.map((f) => f.clase)).toEqual(["Materia prima", "Materia prima", "Materia prima", "Materia prima", "Aseo", "Aseo", "Aseo", "Empaques", "Empaques", "Empaques"]);
    expect(ahora.reportes?.[0]?.filas.slice(0, 4).map(({ clase, ...resto }) => { void clase; return resto; })).toEqual(antes.reportes?.[0]?.filas.map(({ clase, ...resto }) => { void clase; return resto; }));
  });

  it("sin el parámetro de la cuenta del aseo no se adivina, y la materia prima sigue", () => {
    const { propuestas, excepciones } = procesarInventarios({ ...entrada(), parametros: PARAMETROS.filter((p) => p.clave !== "cuenta.consumo_aseo") });
    expect(excepciones.filter((x) => x.motivo === "parametro_sin_vigencia").map((x) => x.detalle.parametro)).toEqual(["cuenta.consumo_aseo"]);
    expect(propuestas.map((p) => p.llave_origen).sort()).toEqual(["inventario:CC-01:2026-10-31:E005", "inventario:CC-01:2026-10-31:P001", "inventario:CC-01:2026-10-31:P004"]);
  });
});

describe("R34: aseo y empaques en el mes sembrado", () => {
  const mes = generarMes();
  const sedes: SedeEntrada[] = mes.tablas.sedes.map((s) => ({ id: String(s.id), nombre: String(s.nombre), centro_costo_wo: String(s.centro_costo_wo), bodega_wo: String(s.bodega_wo), codigo_municipio: String(s.codigo_municipio) }));
  const sembrada = (conHistoria: boolean): EntradaMotor => ({
    fuentes: [...mes.tablas.fuentes.filter((f) => f.modulo === "inventarios").map((f): FuenteEntrada => ({
      id: String(f.id), sede_id: f.sede_id === null ? null : String(f.sede_id), modulo: "inventarios", periodo: String(f.periodo), tipo: String(f.tipo), nombre: String(f.nombre), formato: "csv", contenido: String(f.contenido), ocurrencia: Number(f.ocurrencia),
    })), ...fuentesDeVentasLeidas(mes)],
    sedes,
    catalogo: mes.tablas.catalogo_wo.map((c): CatalogoEntrada => ({ tipo: String(c.tipo), codigo: String(c.codigo), nombre: String(c.nombre), datos: c.datos as Record<string, unknown> })),
    reglas: [],
    parametros: mes.tablas.parametros.map((p): ParametroEntrada => ({ clave: String(p.clave), valor: String(p.valor), unidad: String(p.unidad), vigente_desde: String(p.vigente_desde), estado: "supuesto" })),
    existentes: [],
    conteosAnteriores: conHistoria
      ? generarHistoria(mes).tablas.conteos_inventario.map((c) => ({ sede_id: String(c.sede_id), periodo: String(c.periodo), fecha: String(c.fecha), producto: String(c.producto), cantidad_milesimas: String(c.cantidad_milesimas), entradas_milesimas: c.entradas_milesimas === null || c.entradas_milesimas === undefined ? null : String(c.entradas_milesimas) }))
      : [],
  });
  const idDe = (nombre: string): string => sedes.find((s) => s.nombre === nombre)?.id ?? "";

  it.each([[false], [true]])("con la historia del demo (%s): el aseo de cada sede se propone, Cable trae un ajuste de cajas y no hay excepciones nuevas", (conHistoria) => {
    const { propuestas, excepciones, reportes } = procesarInventarios(sembrada(conHistoria));
    // Las cuatro de antes: la carne de Cable y el plato sin receta en cada sede.
    expect(excepciones.map((x) => x.motivo).sort()).toEqual(["diferencia_fuera_de_tolerancia", "receta_sin_ingrediente", "receta_sin_ingrediente", "receta_sin_ingrediente"]);
    expect(propuestas.filter((p) => /:A\d{3}$/.test(p.llave_origen))).toHaveLength(3 * 8);
    const empaques = propuestas.filter((p) => /:E\d{3}$/.test(p.llave_origen));
    expect(empaques.map((p) => [p.sede_id, p.llave_origen])).toEqual([[idDe("Cable"), "inventario:CC-02:2026-10-31:E001"]]);
    const cajas = (reportes ?? []).find((r) => r.sede_id === idDe("Cable"))?.filas.find((f) => f.producto === "Caja para llevar (E001)");
    expect(cajas?.diferencia).toMatch(/^Faltan \d+ und$/);
    expect(cajas?.resultado).toBe("Ajuste por revisar");
    for (const r of reportes ?? []) {
      expect(r.filas.map((f) => f.clase)).toEqual([...Array<string>(20).fill("Materia prima"), ...Array<string>(8).fill("Aseo"), ...Array<string>(6).fill("Empaques")]);
      // Los empaques de cada sede se gastan por sus platos para llevar.
      expect(r.filas.filter((f) => f.clase === "Empaques").every((f) => f.consumo_teorico !== "0 und")).toBe(true);
      for (const f of r.filas.filter((x) => x.clase === "Aseo")) expect(f.consumo_teorico === "Sin meses anteriores").toBe(!conHistoria);
    }
  });
});

describe("R34: el mes siguiente compara contra el conteo cargado del mes anterior", () => {
  it("el conteo de septiembre cargado en la plataforma da lo que había y el consumo de ese mes", () => {
    // Septiembre de A001: inicial 10 (conteo de agosto, guardado), entran 8, se cuentan 10: gastó 8. Octubre: 10 + 6 − 9 = 7.
    const conteoDeSeptiembre = { ...fuente("conteo-sep", "conteo", csv("fecha,producto,nombre,cantidad,unidad", [["2026-09-30", "A001", "", "10.000", ""]])), periodo: "2026-09" };
    const entradasDeSeptiembre = { ...fuente("entradas-sep", "entradas", csv("fecha,documento,producto,cantidad,unidad,costo_unitario", [["2026-09-10", "AT-0", "A001", 8, "und", 42000]])), periodo: "2026-09" };
    const hastaAgosto = HISTORIA.filter((c) => c.periodo < "2026-09");
    const { propuestas, reportes } = procesarInventarios({ ...entrada(CATALOGO, hastaAgosto), contexto: [conteoDeSeptiembre, entradasDeSeptiembre] });
    const detergente = reportes?.find((r) => r.periodo === "2026-10")?.filas.find((f) => f.producto === "Detergente industrial (galón) (A001)");
    expect([detergente?.existencia_inicial, detergente?.consumo_del_mes, detergente?.consumo_teorico]).toEqual(["10 und", "7 und", "7 und"]);
    expect(propuestas.some((p) => p.llave_origen === "inventario:CC-01:2026-10-31:A001")).toBe(true);
  });

  it("#64: la nota y el detalle de la tolerancia nombran el parámetro como en Parámetros, sin su clave interna", () => {
    const { propuestas, reportes } = procesarInventarios(entrada());
    const nota = reportes?.[0]?.nota ?? "";
    expect(nota).not.toMatch(/inventarios\.|parámetro [a-z]/);
    expect(nota).toContain("En los empaques,");
    expect(nota).toContain("«Tolerancia de los empaques», en Parámetros");
    expect(nota).toContain("«Rango del consumo de aseo», en Parámetros");
    expect(nota).toContain("En la materia prima, la tolerancia es una parte del consumo teórico («Tolerancia de inventarios», en Parámetros).");
    const detalles = propuestas.flatMap((p) => (p.explicacion.campos ?? []).filter((c) => c.campo === "Tolerancia").map((c) => c.detalle));
    expect(detalles.length).toBeGreaterThan(0);
    for (const d of detalles) expect(d).not.toMatch(/inventarios\.|\(parámetro /);
    const filas = JSON.stringify(reportes);
    expect(filas).not.toMatch(/parámetro inventarios/);
  });
});
