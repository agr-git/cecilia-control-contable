// Caso dorado de planeación de compras: resuelto a mano, con la aritmética a la vista.
// Fuente de los números: los parámetros sembrados planeacion.dias_cobertura = 7 y planeacion.dias_minimo = 2
// (simulador/parametros.ts), los dos decisión del proyecto y SUPUESTOS.
//   Sugerencia = consumo diario promedio de las últimas cuatro semanas × días de cobertura
//              + mínimo (consumo diario × días de mínimo) − existencia actual,
//   redondeada hacia arriba a la unidad de compra. No es un asiento: sale como reporte.
import { describe, expect, it } from "vitest";
import { generarMes } from "../../simulador/index";
import { fuentesDeVentasLeidas } from "../../simulador/lectura";
import { moduloDe } from "../registro";
import type { CatalogoEntrada, EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../tipos";
import { procesarPlaneacion } from "./motor";

const CENTRO: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const NORTE: SedeEntrada = { id: "sede-norte", nombre: "Norte", centro_costo_wo: "CC-04", bodega_wo: "BOD-04", codigo_municipio: "63001" };

const parametro = (clave: string, valor: string): ParametroEntrada => ({ clave, valor, unidad: "dias", vigente_desde: "2026-01-01", estado: "supuesto" });
const PARAMETROS: ParametroEntrada[] = [parametro("planeacion.dias_cobertura", "7"), parametro("planeacion.dias_minimo", "2")];
const producto = (codigo: string, nombre: string, compra: string, receta: string, factor: number, costoEnPesos: number): CatalogoEntrada => ({
  tipo: "producto", codigo, nombre, datos: { unidad_compra: compra, unidad_receta: receta, factor, costo_promedio_centavos: String(costoEnPesos * 100), cuenta: "143505" },
});
const CATALOGO: CatalogoEntrada[] = [producto("P001", "Carne de res", "kg", "g", 1000, 32000), producto("P003", "Arroz", "kg", "g", 1000, 4200), producto("P012", "Huevo", "und", "und", 1, 600)];

const csv = (encabezado: string, filas: (string | number)[][]): string => [encabezado, ...filas.map((f) => f.join(","))].join("\n") + "\n";
const fuente = (id: string, tipo: string, contenido: string, sede: string | null = CENTRO.id): FuenteEntrada => ({
  id, sede_id: sede, modulo: "inventarios", periodo: "2026-10", tipo, nombre: `${id}.csv`, formato: "csv", contenido, ocurrencia: 1,
});
const dia = (n: number): string => `2026-10-${String(n).padStart(2, "0")}`;

const RECETAS = fuente("recetas", "recetas", csv("plato,producto,ingrediente,cantidad,unidad,rendimiento_por_ciento", [
  ["Bandeja paisa", "P001", "Carne de res", 200, "g", 80],
  ["Bandeja paisa", "P003", "Arroz", 150, "g", 100],
  ["Bandeja paisa", "P012", "Huevo", 1, "und", 100],
]), null);
// Del 1 al 3 de octubre se vendieron 100 bandejas diarias: quedan por fuera de las últimas cuatro semanas.
// Del 4 al 31 (28 días), 10 bandejas diarias: 280 bandejas.
const VENTAS = fuente("ventas", "ventas", csv("fecha,plato,cantidad,precio_unitario,total,impoconsumo", [
  ...[1, 2, 3].map((n) => [dia(n), "Bandeja paisa", 100, 38000, 3800000, 304000]),
  ...Array.from({ length: 28 }, (_, k) => [dia(k + 4), "Bandeja paisa", 10, 38000, 380000, 30400]),
  [dia(31), "Postre de la casa", 6, 11000, 66000, 5280],
]));
const CONTEO = fuente("conteo", "conteo", csv("fecha,producto,nombre,cantidad,unidad", [
  [dia(31), "P001", "Carne de res", "8.200", "kg"], [dia(31), "P003", "Arroz", "20.000", "kg"], [dia(31), "P012", "Huevo", "85.000", "und"],
]));

const entrada = (fuentes: FuenteEntrada[], sedes: SedeEntrada[] = [CENTRO]): EntradaMotor => ({ fuentes, sedes, catalogo: CATALOGO, reglas: [], parametros: PARAMETROS, existentes: [] });

describe("caso dorado de planeación de compras", () => {
  it("la sugerencia de la semana, ingrediente por ingrediente, con la cuenta a la vista", () => {
    const { propuestas, excepciones, reportes } = procesarPlaneacion(entrada([RECETAS, VENTAS, CONTEO]));
    expect(propuestas).toEqual([]); // no es un asiento
    expect(reportes).toHaveLength(1);
    const reporte = reportes?.[0];
    expect(reporte).toMatchObject({ sede_id: CENTRO.id, periodo: "2026-10", titulo: "Sugerencia de compra de la semana" });
    expect(reporte?.nota).toContain("del 2026-10-04 al 2026-10-31");
    const fila = (codigo: string) => reporte?.filas.find((f) => (f.ingrediente ?? "").includes(codigo));

    // Carne: 280 bandejas × 200 g ÷ 0,80 = 70 kg en 28 días → 2,5 kg por día.
    // 2,5 × 7 días de cobertura = 17,5 kg; mínimo 2,5 × 2 días = 5 kg; necesidad 22,5 kg.
    // Existencia 8,2 kg (conteo del 31): faltan 14,3 kg → 15 kg. A $ 32.000 el kilo: $ 480.000.
    expect(fila("P001")).toMatchObject({ ingrediente: "Carne de res (P001)", consumo_de_cuatro_semanas: "70 kg", consumo_diario: "2,5 kg", existencia: "8,2 kg", comprar: "15 kg", costo_estimado: "$ 480.000" });
    expect(fila("P001")?.cuenta).toBe("2,5 kg por día × 7 días de cobertura = 17,5 kg; más el mínimo de 2 días = 5 kg; menos la existencia de 8,2 kg = 14,3 kg; hacia arriba, 15 kg");

    // Arroz: 280 × 150 g = 42 kg → 1,5 kg por día. Necesidad 1,5 × 9 = 13,5 kg; hay 20 kg: no hace falta comprar.
    expect(fila("P003")).toMatchObject({ consumo_de_cuatro_semanas: "42 kg", consumo_diario: "1,5 kg", existencia: "20 kg", comprar: "0 kg", costo_estimado: "$ 0" });
    expect(fila("P003")?.cuenta).toContain("no hace falta comprar");

    // Huevo: 280 und → 10 por día. Necesidad 10 × 9 = 90; hay 85: faltan 5 und. A $ 600: $ 3.000.
    expect(fila("P012")).toMatchObject({ consumo_diario: "10 und", existencia: "85 und", comprar: "5 und", costo_estimado: "$ 3.000" });
    expect(reporte?.filas).toHaveLength(3);

    // El plato sin receta produce su excepción y no detiene al resto.
    expect(excepciones.map((x) => [x.motivo, x.sede_id, x.modulo, x.detalle.plato])).toEqual([["receta_sin_ingrediente", CENTRO.id, "planeacion", "Postre de la casa"]]);
    expect(excepciones[0]?.siguiente_accion.length).toBeGreaterThan(20);
  });

  it("una sede sin ventas no tiene con qué planear: excepción, y las demás sedes siguen", () => {
    const { excepciones, reportes } = procesarPlaneacion(entrada([RECETAS, VENTAS, CONTEO], [CENTRO, NORTE]));
    expect(reportes?.map((r) => r.sede_id)).toEqual([CENTRO.id]);
    const sinHistoria = excepciones.filter((x) => x.motivo === "sede_sin_historia_de_ventas");
    expect(sinHistoria.map((x) => [x.sede_id, x.detalle.sede])).toEqual([[NORTE.id, "Norte"]]);
    expect(sinHistoria[0]?.siguiente_accion.length).toBeGreaterThan(20);
  });

  it("sin conteo, la existencia es la teórica: inicial más entradas menos consumo", () => {
    // Consumo del mes hasta el corte: (300 + 280) bandejas × 0,25 kg = 145 kg.
    const iniciales = fuente("iniciales", "existencias_iniciales", csv("producto,nombre,cantidad,unidad,costo_unitario", [["P001", "Carne de res", "100.000", "kg", 32000]]));
    const entradas = fuente("entradas", "entradas", csv("fecha,documento,producto,cantidad,unidad,costo_unitario", [[dia(10), "LP-1", "P001", 60, "kg", 32000]]));
    const { reportes } = procesarPlaneacion(entrada([RECETAS, VENTAS, iniciales, entradas]));
    // 100 + 60 − 145 = 15 kg de existencia teórica. Necesidad 22,5 kg: faltan 7,5 → 8 kg.
    const carne = reportes?.[0]?.filas.find((f) => (f.ingrediente ?? "").includes("P001"));
    expect(carne).toMatchObject({ existencia: "15 kg", comprar: "8 kg" });
    expect(carne?.de_donde_sale_la_existencia).toContain("teórica");
  });

  it("sin los parámetros de cobertura y mínimo no adivina", () => {
    const { excepciones, reportes } = procesarPlaneacion({ ...entrada([RECETAS, VENTAS, CONTEO]), parametros: [] });
    expect(reportes ?? []).toEqual([]);
    expect(excepciones.map((x) => x.motivo)).toContain("parametro_sin_vigencia");
  });
});

describe("planeación sobre el mes sembrado", () => {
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

  it("el módulo está registrado, no recibe archivos propios y usa los de inventarios", () => {
    const modulo = moduloDe("planeacion");
    expect(modulo?.fuentes).toEqual([]);
    expect(modulo?.fuentesDe).toBe("inventarios");
    expect(modulo?.procesar).toBe(procesarPlaneacion);
  });

  // R36: 26 renglones por sede, los veinte ingredientes más los seis empaques (por los platos para llevar). El aseo no
  // sale: el mes sembrado no trae conteos de los meses anteriores con qué medir su consumo (los deja la historia del demo).
  it("hay una sugerencia por sede con sus veinte ingredientes y seis empaques, y el plato sin receta sale una vez por sede", () => {
    const { propuestas, excepciones, reportes } = procesarPlaneacion(sembrada);
    expect(propuestas).toEqual([]);
    expect(reportes?.map((r) => [r.sede_id, r.periodo, r.filas.length])).toEqual(sedes.map((s) => [s.id, "2026-10", 26]));
    expect(new Set((reportes ?? []).flatMap((r) => r.filas.map((f) => f.clase)))).toEqual(new Set(["Materia prima", "Empaques"]));
    expect(excepciones.map((x) => [x.motivo, x.detalle.plato])).toEqual(sedes.map(() => ["receta_sin_ingrediente", "Postre de la casa"]));
    for (const fila of (reportes ?? []).flatMap((r) => r.filas)) {
      expect(fila.comprar).toMatch(/^\d+(\.\d{3})* (kg|l|und)$/);
      expect(fila.cuenta?.length).toBeGreaterThan(20);
    }
    // La misma entrada da la misma salida: el motor no mira el reloj.
    expect(procesarPlaneacion(sembrada)).toEqual({ propuestas, excepciones, reportes });
  });
});
