// Casos dorados de inventarios: resueltos a mano, con la aritmética a la vista.
// Fuente de los números: el catálogo y los parámetros sembrados (simulador/catalogo.ts y parametros.ts), todos
// SUPUESTOS: ningún contador validó cuentas, costos ni tolerancias. Lo que la prueba fija es que el motor hace esa
// cuenta y no otra.
//   · Consumo teórico = platos vendidos × cantidad de la receta ÷ rendimiento, llevado a la unidad de compra.
//   · Existencia teórica = inicial + entradas − consumo teórico. Diferencia = teórica − conteo físico.
//   · Tolerancia: parámetro inventarios.tolerancia = 0.02 (2 % del consumo teórico del producto).
//   · Ajuste: la diferencia por el costo promedio del producto; faltante al débito de merma (cuenta.merma = 529595)
//     y al crédito del inventario (143505); sobrante al revés.
import { describe, expect, it } from "vitest";
import { dePesos, type Centavos } from "../../nucleo/dinero";
import { generarMes } from "../../simulador/index";
import { fuentesDeVentasLeidas } from "../../simulador/lectura";
import { moduloDe } from "../registro";
import type { CatalogoEntrada, EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../tipos";
import { consumoDe, factorDe, formatoCantidad, milesimasDe } from "./consumo";
// R35: estas pruebas miran la cuenta de cada producto, antes de agrupar (el agrupado, en agrupado.test.ts).
import { ajustesPorProducto as procesarInventarios, procesarInventarios as procesarAgrupado } from "./motor";

const SEDE: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const EMPRESA = "900000001";

const parametro = (clave: string, valor: string): ParametroEntrada => ({ clave, valor, unidad: "texto", vigente_desde: "2026-01-01", estado: "supuesto" });
const PARAMETROS: ParametroEntrada[] = [
  parametro("inventarios.tolerancia", "0.02"), parametro("cuenta.merma", "529595"), parametro("cuenta.inventario", "143505"),
  parametro("tercero.empresa", EMPRESA), parametro("redondeo.modo", "mitad_arriba"), parametro("redondeo.multiplo", "100"),
];
const producto = (codigo: string, nombre: string, compra: string, receta: string, factor: number, costoEnPesos: number): CatalogoEntrada => ({
  tipo: "producto", codigo, nombre, datos: { unidad_compra: compra, unidad_receta: receta, factor, costo_promedio_centavos: String(costoEnPesos * 100), cuenta: "143505" },
});
const CATALOGO: CatalogoEntrada[] = [
  producto("P001", "Carne de res", "kg", "g", 1000, 32000),
  producto("P003", "Arroz", "kg", "g", 1000, 4200),
  producto("P004", "Papa", "kg", "g", 1000, 2800),
  producto("P012", "Huevo", "und", "und", 1, 600),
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
// 60 + 40 = 100 bandejas en el mes.
const ventas = (extra: (string | number)[][] = []): FuenteEntrada => fuente("ventas", "ventas", csv("fecha,plato,cantidad,precio_unitario,total,impoconsumo", [
  ["2026-10-05", "Bandeja paisa", 60, 38000, 2280000, 182400],
  ["2026-10-20", "Bandeja paisa", 40, 38000, 1520000, 121600],
  ...extra,
]));
const INICIALES = fuente("iniciales", "existencias_iniciales", csv("producto,nombre,cantidad,unidad,costo_unitario", [
  ["P001", "Carne de res", "10.000", "kg", 32000], ["P003", "Arroz", "5.000", "kg", 4200], ["P004", "Papa", "4.000", "kg", 2800], ["P012", "Huevo", "150.000", "und", 600],
]));
const ENTRADAS = fuente("entradas", "entradas", csv("fecha,documento,producto,cantidad,unidad,costo_unitario", [
  ["2026-10-03", "LP-1", "P001", 20, "kg", 32000], ["2026-10-15", "LP-2", "P001", 10, "kg", 32000],
  ["2026-10-04", "GR-1", "P003", 20, "kg", 4200], ["2026-10-06", "DT-1", "P004", 10, "kg", 2800],
]));
const conteo = (filas: (string | number)[][]): FuenteEntrada => fuente("conteo", "conteo", csv("fecha,producto,nombre,cantidad,unidad", filas.map(([codigo, cantidad]) => ["2026-10-31", codigo ?? "", "", cantidad ?? "", ""])));
const CONTEO = conteo([["P001", "14.700"], ["P003", "9.000"], ["P004", "4.100"], ["P012", "50.000"]]);

const entrada = (fuentes: FuenteEntrada[]): EntradaMotor => ({ fuentes, sedes: [SEDE], catalogo: CATALOGO, reglas: [], parametros: PARAMETROS, existentes: [] });
const lineasDe = (doc: { lineas: { cuenta: string; debito: Centavos; credito: Centavos }[] }): [string, bigint, bigint][] => doc.lineas.map((l) => [l.cuenta, l.debito, l.credito]);
const campoDe = (doc: { explicacion: { campos: { campo: string; valor: string; detalle?: string }[] } }, campo: string) => doc.explicacion.campos.find((c) => c.campo === campo);

describe("conversión de unidades y rendimiento", () => {
  const carne = { unidadCompra: "kg", unidadReceta: "g", factor: 1000n };

  it("una receta en gramos y una compra en kilos dan el mismo consumo", () => {
    // 100 platos × 150 g = 15.000 g = 15 kg. La misma receta escrita en kilos: 100 × 0,15 kg = 15 kg.
    const enGramos = consumoDe(100n, milesimasDe("150") ?? 0n, 100_000n, factorDe("g", carne) ?? 0n);
    const enKilos = consumoDe(100n, milesimasDe("0.15") ?? 0n, 100_000n, factorDe("kg", carne) ?? 0n);
    expect(enGramos).toBe(15_000n); // milésimas de kilo
    expect(enKilos).toBe(enGramos);
    expect(formatoCantidad(enGramos, "kg")).toBe("15 kg");
    // Una unidad que no se puede llevar a la de compra no se convierte a ojo.
    expect(factorDe("ml", carne)).toBeNull();
    expect(factorDe("und", { unidadCompra: "und", unidadReceta: "und", factor: 1n })).toBe(1n);
  });

  it("un ingrediente con rendimiento del ochenta por ciento consume más de lo que pide la receta", () => {
    // 100 platos × 150 g ÷ 0,80 = 18.750 g = 18,75 kg; sin merma serían 15 kg.
    const conMerma = consumoDe(100n, 150_000n, 80_000n, 1000n);
    expect(conMerma).toBe(18_750n);
    expect(conMerma).toBeGreaterThan(consumoDe(100n, 150_000n, 100_000n, 1000n));
    expect(formatoCantidad(conMerma, "kg")).toBe("18,75 kg");
  });
});

// R8 (tasks/r8-cierre-ajustado.md): una sede con World Office POS compara su conteo contra la existencia que World
// Office lleva de su bodega (existencias/bodega), no contra la teórica. La tolerancia sigue siendo una parte del
// consumo teórico. No pide existencias iniciales: el saldo lo lleva World Office.
describe("R8: conteo contra la existencia de World Office", () => {
  const EXISTENCIAS = [["P001", "14.900"], ["P003", "9.100"], ["P004", "4.100"], ["P012", "50"]].map(([producto, cantidad]) => ({ sede_id: SEDE.id, fecha: "2026-11-01", producto: producto ?? "", cantidad: cantidad ?? "" }));

  it("la diferencia sale contra World Office y el documento dice de dónde salió", () => {
    const { propuestas, excepciones, reportes } = procesarInventarios({ ...entrada([RECETAS, ventas(), ENTRADAS, CONTEO]), existenciasDeWorldOffice: EXISTENCIAS });
    // Carne: World Office dice 14,9 kg y se contaron 14,7: faltan 0,2 kg (tolerancia 0,5 kg). 0,2 × $ 32.000 = $ 6.400.
    const carne = propuestas.find((p) => p.llave_origen === "inventario:CC-01:2026-10-31:P001");
    if (!carne) throw new Error("Falta el ajuste de la carne");
    expect(carne.total).toBe(dePesos(6_400n));
    expect(lineasDe(carne)).toEqual([["529595", dePesos(6_400n), 0n], ["143505", 0n, dePesos(6_400n)]]);
    expect(campoDe(carne, "Existencia en World Office")?.valor).toBe("14,9 kg");
    expect(campoDe(carne, "Existencia en World Office")?.detalle).toContain("existencias/bodega");
    expect(campoDe(carne, "Diferencia")?.detalle).toContain("Existencia en World Office menos conteo físico: 14,9 kg − 14,7 kg");
    // Arroz: contra la teórica (10 kg) faltaba 1 kg, por fuera; contra World Office (9,1 kg) faltan 0,1 kg: ajuste de $ 420.
    expect(propuestas.find((p) => p.llave_origen.endsWith(":P003"))?.total).toBe(dePesos(420n));
    expect(propuestas).toHaveLength(2);
    expect(excepciones).toEqual([]);
    expect(reportes?.[0]?.titulo).toBe("Conteo físico contra la existencia de World Office");
    expect(reportes?.[0]?.filas.map((f) => [f.producto, f.existencia_world_office, f.conteo_fisico, f.resultado])).toEqual([
      ["Carne de res (P001)", "14,9 kg", "14,7 kg", "Ajuste por revisar"],
      ["Arroz (P003)", "9,1 kg", "9 kg", "Ajuste por revisar"],
      ["Papa (P004)", "4,1 kg", "4,1 kg", "Sin diferencia"],
      ["Huevo (P012)", "50 und", "50 und", "Sin diferencia"],
    ]);
  });

  it("la sede sin World Office POS sigue contra el consumo teórico, aunque otra sede traiga existencias", () => {
    const otra = EXISTENCIAS.map((e) => ({ ...e, sede_id: "otra-sede" }));
    const { propuestas, reportes } = procesarInventarios({ ...entrada([RECETAS, ventas(), INICIALES, ENTRADAS, CONTEO]), existenciasDeWorldOffice: otra });
    expect(propuestas.find((p) => p.llave_origen.endsWith(":P001"))?.total).toBe(dePesos(9_600n));
    expect(reportes?.[0]?.titulo).toBe("Inventario teórico contra conteo físico");
  });
});

describe("casos dorados de inventarios", () => {
  it("una diferencia dentro de la tolerancia propone un ajuste que cuadra, y una por fuera es excepción", () => {
    const { propuestas, excepciones, reportes } = procesarInventarios(entrada([RECETAS, ventas(), INICIALES, ENTRADAS, CONTEO]));

    // Carne: consumo 100 × 200 g ÷ 0,80 = 25 kg. Teórica 10 + 30 − 25 = 15 kg. Conteo 14,7 kg: faltan 0,3 kg.
    // Tolerancia 2 % × 25 kg = 0,5 kg: dentro. Ajuste 0,3 kg × $ 32.000 = $ 9.600.
    const carne = propuestas.find((p) => p.llave_origen === "inventario:CC-01:2026-10-31:P001");
    if (!carne) throw new Error("Falta el ajuste de la carne");
    expect(carne).toMatchObject({ sede_id: SEDE.id, modulo: "inventarios", periodo: "2026-10", fecha: "2026-10-31", clase: "contable", tipo_documento: "AI", tercero: EMPRESA, fuente_id: "conteo", total: dePesos(9_600n) });
    expect(lineasDe(carne)).toEqual([
      ["529595", dePesos(9_600n), 0n], // débito a la merma
      ["143505", 0n, dePesos(9_600n)], // crédito al inventario
    ]);
    expect(carne.lineas.every((l) => l.centro_costo === "CC-01" && l.tercero === EMPRESA)).toBe(true);
    expect(campoDe(carne, "Conteo")?.valor).toBe("Carne de res (P001) del 2026-10-31");
    expect(campoDe(carne, "Consumo teórico")?.valor).toBe("25 kg");
    expect(campoDe(carne, "Consumo teórico")?.detalle).toContain("Bandeja paisa: 100 × 200 g ÷ 80 % = 25 kg");
    expect(campoDe(carne, "Existencia teórica")?.detalle).toContain("10 kg + 30 kg − 25 kg = 15 kg");
    expect(campoDe(carne, "Diferencia")?.valor).toBe("Faltan 0,3 kg");
    expect(campoDe(carne, "Tolerancia")?.valor).toBe("0,5 kg");
    expect(campoDe(carne, "Valor del ajuste")?.detalle).toContain("0,3 kg × $ 32.000 = $ 9.600");
    expect(carne.explicacion.alertas).toEqual([]);

    // Papa: consumo 10 kg. Teórica 4 + 10 − 10 = 4 kg. Conteo 4,1 kg: sobran 0,1 kg (tolerancia 0,2 kg).
    // Ajuste 0,1 kg × $ 2.800 = $ 280, al revés: débito al inventario y crédito a la merma.
    const papa = propuestas.find((p) => p.llave_origen === "inventario:CC-01:2026-10-31:P004");
    if (!papa) throw new Error("Falta el ajuste de la papa");
    expect(lineasDe(papa)).toEqual([["143505", dePesos(280n), 0n], ["529595", 0n, dePesos(280n)]]);
    expect(campoDe(papa, "Diferencia")?.valor).toBe("Sobran 0,1 kg");

    // Huevo: 150 − 100 = 50 y se contaron 50: sin diferencia no hay documento. Solo carne y papa.
    expect(propuestas).toHaveLength(2);

    // Arroz: consumo 15 kg. Teórica 5 + 20 − 15 = 10 kg. Conteo 9 kg: falta 1 kg; tolerancia 2 % × 15 = 0,3 kg: por fuera.
    expect(excepciones).toHaveLength(1);
    expect(excepciones[0]).toMatchObject({ motivo: "diferencia_fuera_de_tolerancia", sede_id: SEDE.id, modulo: "inventarios", periodo: "2026-10", fuente_id: "conteo", llave: "diferencia_fuera_de_tolerancia:conteo:P003" });
    expect(excepciones[0]?.detalle).toMatchObject({ producto: "Arroz (P003)", sede: "Centro", existencia_teorica: "10 kg", conteo_fisico: "9 kg", cantidad: "Faltan 1 kg", valor: "$ 4.200", tolerancia: "0,3 kg" });
    expect(excepciones[0]?.siguiente_accion.length).toBeGreaterThan(20);

    // El reporte de la sede deja la comparación completa, producto por producto.
    expect(reportes).toHaveLength(1);
    expect(reportes?.[0]).toMatchObject({ sede_id: SEDE.id, periodo: "2026-10" });
    expect(reportes?.[0]?.filas.map((f) => [f.producto, f.consumo_teorico, f.existencia_teorica, f.conteo_fisico, f.resultado])).toEqual([
      ["Carne de res (P001)", "25 kg", "15 kg", "14,7 kg", "Ajuste por revisar"],
      ["Arroz (P003)", "15 kg", "10 kg", "9 kg", "Fuera de tolerancia: necesita atención"],
      ["Papa (P004)", "10 kg", "4 kg", "4,1 kg", "Ajuste por revisar"],
      ["Huevo (P012)", "100 und", "50 und", "50 und", "Sin diferencia"],
    ]);
  });

  it("un plato vendido sin receta produce la excepción y no detiene al resto", () => {
    const { propuestas, excepciones } = procesarInventarios(entrada([RECETAS, ventas([["2026-10-20", "Postre de la casa", 12, 11000, 132000, 10560]]), INICIALES, ENTRADAS, CONTEO]));
    expect(excepciones.map((x) => x.motivo).sort()).toEqual(["diferencia_fuera_de_tolerancia", "receta_sin_ingrediente"]);
    const sinReceta = excepciones.find((x) => x.motivo === "receta_sin_ingrediente");
    expect(sinReceta).toMatchObject({ sede_id: SEDE.id, fuente_id: "ventas", llave: "receta_sin_ingrediente:ventas:POSTRE DE LA CASA" });
    expect(sinReceta?.detalle).toMatchObject({ plato: "Postre de la casa", unidades_vendidas: "12" });
    expect(sinReceta?.siguiente_accion.length).toBeGreaterThan(20);
    expect(propuestas).toHaveLength(2);
  });

  it("un conteo al que le falta un producto con movimiento es excepción, y los demás productos siguen", () => {
    const { propuestas, excepciones } = procesarInventarios(entrada([RECETAS, ventas(), INICIALES, ENTRADAS, conteo([["P001", "14.700"], ["P003", "9.900"], ["P012", ""]])]));
    expect(excepciones.map((x) => x.motivo)).toEqual(["conteo_incompleto"]);
    expect(excepciones[0]?.detalle.productos_sin_contar).toBe("Papa (P004); Huevo (P012)");
    expect(propuestas.map((p) => p.llave_origen)).toEqual(["inventario:CC-01:2026-10-31:P001", "inventario:CC-01:2026-10-31:P003"]);
  });

  it("no propone dos veces el mismo ajuste, y sin ventas de la sede no compara nada", () => {
    const primera = procesarInventarios(entrada([RECETAS, ventas(), INICIALES, ENTRADAS, CONTEO]));
    const otraVez = procesarInventarios({ ...entrada([CONTEO]), contexto: [RECETAS, ventas(), INICIALES, ENTRADAS], existentes: primera.propuestas.map((p) => ({ llave_origen: p.llave_origen, estado: "en_revision", tipo_documento: "AI", explicacion: {} })) });
    expect(otraVez.propuestas).toEqual([]);
    expect(otraVez.excepciones.map((x) => x.motivo)).toEqual(["diferencia_fuera_de_tolerancia"]);

    const sinVentas = procesarInventarios(entrada([RECETAS, INICIALES, ENTRADAS, CONTEO]));
    expect(sinVentas.propuestas).toEqual([]);
    expect(sinVentas.excepciones.map((x) => x.motivo)).toEqual(["sede_sin_historia_de_ventas"]);
  });

  it("sin el parámetro del tercero no adivina: excepción de parámetro sin vigencia", () => {
    const { propuestas, excepciones } = procesarInventarios({ ...entrada([RECETAS, ventas(), INICIALES, ENTRADAS, CONTEO]), parametros: PARAMETROS.filter((p) => p.clave !== "tercero.empresa") });
    expect(propuestas).toEqual([]);
    expect(excepciones.map((x) => x.motivo)).toContain("parametro_sin_vigencia");
  });
});

describe("inventarios sobre el mes sembrado", () => {
  const mes = generarMes();
  const sedes: SedeEntrada[] = mes.tablas.sedes.map((s) => ({ id: String(s.id), nombre: String(s.nombre), centro_costo_wo: String(s.centro_costo_wo), bodega_wo: String(s.bodega_wo), codigo_municipio: String(s.codigo_municipio) }));
  const sembrada: EntradaMotor = {
    // R6: las ventas de Centro y Cable las deja la lectura de World Office POS (simulador/lectura.ts); las de Circunvalar
    // son la exportación de su punto de venta. Los resultados son los mismos de antes.
    fuentes: [...mes.tablas.fuentes.filter((f) => f.modulo === "inventarios").map((f): FuenteEntrada => ({
      id: String(f.id), sede_id: f.sede_id === null ? null : String(f.sede_id), modulo: "inventarios", periodo: String(f.periodo), tipo: String(f.tipo), nombre: String(f.nombre), formato: "csv", contenido: String(f.contenido), ocurrencia: Number(f.ocurrencia),
    })), ...fuentesDeVentasLeidas(mes)],
    sedes,
    catalogo: mes.tablas.catalogo_wo.map((c): CatalogoEntrada => ({ tipo: String(c.tipo), codigo: String(c.codigo), nombre: String(c.nombre), datos: c.datos as Record<string, unknown> })),
    reglas: [],
    parametros: mes.tablas.parametros.map((p): ParametroEntrada => ({ clave: String(p.clave), valor: String(p.valor), unidad: String(p.unidad), vigente_desde: String(p.vigente_desde), estado: "supuesto" })),
    existentes: [],
  };
  const idDe = (nombre: string): string => sedes.find((s) => s.nombre === nombre)?.id ?? "";

  it("el módulo está registrado con sus cinco fuentes", () => {
    const modulo = moduloDe("inventarios");
    expect(modulo?.fuentes.map((f) => f.tipo)).toEqual(["conteo", "ventas", "entradas", "existencias_iniciales", "recetas"]);
    expect(modulo?.procesar).toBe(procesarAgrupado); // R35: el registro usa el que agrupa
  });

  it("el faltante de carne de Cable es la única diferencia fuera de tolerancia, y el plato sin receta sale una vez por sede", () => {
    const { propuestas, excepciones, reportes } = procesarInventarios(sembrada);
    const fuera = excepciones.filter((x) => x.motivo === "diferencia_fuera_de_tolerancia");
    expect(fuera.map((x) => [x.sede_id, x.detalle.producto])).toEqual([[idDe("Cable"), "Carne de res (P001)"]]);
    // El simulador quita 18 kg y redondea el conteo al medio kilo: faltan entre 17,75 y 18,25 kg, a $ 32.000 el kilo.
    expect(fuera[0]?.detalle.cantidad).toMatch(/^Faltan (17,[5-9]\d*|18(,[0-2]\d*)?) kg$/);
    expect(fuera[0]?.detalle.valor).toMatch(/^\$ 5[67]\d\.\d{3}$/);

    const sinReceta = excepciones.filter((x) => x.motivo === "receta_sin_ingrediente");
    expect(sinReceta.map((x) => x.detalle.plato)).toEqual(["Postre de la casa", "Postre de la casa", "Postre de la casa"]);
    expect(new Set(sinReceta.map((x) => x.sede_id))).toEqual(new Set(sedes.map((s) => s.id)));
    expect(excepciones).toHaveLength(4);

    // Cada ajuste cuadra, es del tipo AI y lleva el tercero de la empresa.
    expect(propuestas.length).toBeGreaterThan(30);
    for (const p of propuestas) {
      const debitos = p.lineas.reduce((s, l) => s + l.debito, 0n);
      expect(debitos).toBe(p.lineas.reduce((s, l) => s + l.credito, 0n));
      expect(debitos).toBe(p.total);
      expect(p.total).toBeGreaterThan(0n);
      expect([p.tipo_documento, p.tercero, p.clase]).toEqual(["AI", EMPRESA, "contable"]);
    }
    expect(new Set(propuestas.map((p) => p.llave_origen)).size).toBe(propuestas.length);
    // Tres sedes con veinte productos de materia prima cada una: lo que no es ajuste ni excepción quedó sin diferencia.
    // R34: el reporte trae además los 8 de aseo y los 6 de empaques (34 filas); la cuenta de la materia prima no cambia.
    expect(reportes?.map((r) => r.filas.length)).toEqual([34, 34, 34]);
    const deMateriaPrima = (reportes ?? []).flatMap((r) => r.filas).filter((f) => f.clase === "Materia prima");
    expect(deMateriaPrima).toHaveLength(60);
    const sinDiferencia = deMateriaPrima.filter((f) => f.resultado === "Sin diferencia").length;
    expect(propuestas.filter((p) => /:P\d{3}$/.test(p.llave_origen)).length + sinDiferencia + 1).toBe(60);
  });
});
