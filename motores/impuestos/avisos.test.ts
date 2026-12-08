// R40 · Casos dorados de avisos y tableros: el complemento del ICA de la sede que tiene aviso, al 15 % del ICA a cargo
// (Ley 14 de 1983, art. 37; Decreto 1333 de 1986, art. 200). Resueltos a mano, al peso.
// AVISO: ningún contador validó estos cálculos. Las tarifas de ICA son DE EJEMPLO, no las reales, y que cada municipio
// cobre el 15 % sin más es un supuesto [S]: lo fija el concejo de cada municipio.
import { describe, expect, it } from "vitest";
import { centavos } from "../../nucleo/dinero";
import type { EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../tipos";
import { procesarImpuestos } from "./motor";

const CENTRO: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001", tiene_aviso: true };
const CIRCUNVALAR: SedeEntrada = { id: "sede-circunvalar", nombre: "Circunvalar", centro_costo_wo: "CC-03", bodega_wo: "BOD-03", codigo_municipio: "66001", tiene_aviso: false };

const p = (clave: string, valor: string, fuente = "Valor de ejemplo, no el real"): ParametroEntrada => ({ clave, valor, unidad: "tasa", vigente_desde: "2026-01-01", estado: "supuesto", fuente });
const SIN_AVISOS: ParametroEntrada[] = [
  p("ica.tarifa.17001", "0.007"), p("ica.tarifa.66001", "0.008"), p("impoconsumo.tarifa", "0.08"),
  p("retefuente.compras.tarifa", "0.025"), p("retefuente.compras.base_minima", "1300000"),
  p("retefuente.servicios.tarifa", "0.04"), p("retefuente.servicios.base_minima", "200000"),
  p("datafono.retefuente", "0.015"), p("datafono.reteica", "0.00414"),
  p("cuenta.ica_gasto", "511505"), p("cuenta.ica_por_pagar", "241205"),
  p("cuenta.retefuente_compras", "236540"), p("cuenta.retefuente_servicios", "236525"),
  p("cuenta.anticipo_retefuente", "135515"), p("cuenta.anticipo_ica", "135518"),
  p("tercero.empresa", "900000001"), p("redondeo.modo", "mitad_arriba"), p("redondeo.multiplo", "100"),
];
const PARAMETROS = [...SIN_AVISOS, p("ica.avisos_tableros.tarifa", "0.15", "Ley 14 de 1983, art. 37")];

const ventas = (sede: SedeEntrada, total: number): FuenteEntrada => ({
  id: `ventas-${sede.id}`, sede_id: sede.id, modulo: "inventarios", periodo: "2026-10", tipo: "ventas", nombre: `ventas-${sede.id}.csv`, formato: "csv",
  contenido: `fecha,plato,cantidad,precio_unitario,total,impoconsumo\n2026-10-15,Varios,1,${total},${total},${Math.round(total * 0.08)}\n`, ocurrencia: 1,
});
const entrada = (fuentes: FuenteEntrada[], extra: Partial<EntradaMotor> = {}): EntradaMotor => ({ fuentes, sedes: [CENTRO, CIRCUNVALAR], catalogo: [], reglas: [], parametros: PARAMETROS, existentes: [], ...extra });
const pesos = (n: number) => centavos(BigInt(n) * 100n);

describe("R40: avisos y tableros en la causación del ICA", () => {
  it("la sede con aviso suma una línea de avisos y tableros, al 15 % del ICA, con su cuenta y su explicación", () => {
    // Centro, Manizales: 12.345.678 × 0,007 = 86.419,746 → 86.420. Avisos: 86.420 × 0,15 = 12.963. Total 99.383.
    const { propuestas, excepciones } = procesarImpuestos(entrada([ventas(CENTRO, 12_345_678)]));
    expect(excepciones).toEqual([]);
    const [ica] = propuestas;
    expect(ica?.total).toBe(pesos(99_383));
    expect(ica?.lineas.map((l) => [l.cuenta, l.centro_costo, l.debito, l.credito])).toEqual([
      ["511505", "CC-01", pesos(86_420), 0n],
      ["511505", "CC-01", pesos(12_963), 0n],
      ["241205", "CC-01", 0n, pesos(99_383)],
    ]);
    const avisos = ica?.lineas[1];
    expect(avisos?.descripcion).toContain("Avisos y tableros");
    expect(avisos?.explicacion.detalle).toContain("ica.avisos_tableros.tarifa");
    const campos = ica?.explicacion.campos ?? [];
    const campo = (nombre: string) => campos.find((c) => c.campo === nombre);
    expect(campo("Avisos y tableros")?.valor).toBe("$ 12.963");
    expect(campo("Avisos y tableros")?.detalle).toContain("$ 86.420 × 0.15 = $ 12.963");
    expect(campo("Avisos y tableros")?.detalle).toContain("Ley 14 de 1983, art. 37");
    expect(campo("Total a pagar")?.valor).toBe("$ 99.383");
    expect(campo("Aviso")?.detalle).toContain("Incluye avisos y tableros");
    expect(campo("Aviso")?.detalle).not.toContain("ni incluye avisos y tableros");
  });

  it("la sede sin aviso no lleva la línea, y la explicación lo dice", () => {
    // Circunvalar, Pereira: 8.000.000 × 0,008 = 64.000, sin avisos.
    const { propuestas } = procesarImpuestos(entrada([ventas(CIRCUNVALAR, 8_000_000)]));
    const [ica] = propuestas;
    expect(ica?.total).toBe(pesos(64_000));
    expect(ica?.lineas.map((l) => [l.cuenta, l.debito, l.credito])).toEqual([["511505", pesos(64_000), 0n], ["241205", 0n, pesos(64_000)]]);
    const campos = ica?.explicacion.campos ?? [];
    expect(campos.find((c) => c.campo === "Avisos y tableros")?.valor).toBe("No aplica");
    expect(campos.find((c) => c.campo === "Avisos y tableros")?.detalle).toContain("no tiene aviso");
  });

  it("el redondeo: el 15 % se toma del ICA ya redondeado, y se redondea una vez, al peso", () => {
    // 1.001.000 × 0,007 = 7.007; × 0,15 = 1.051,05 → 1.051.
    const abajo = procesarImpuestos(entrada([ventas(CENTRO, 1_001_000)])).propuestas[0];
    expect(abajo?.lineas.map((l) => l.debito)).toEqual([pesos(7_007), pesos(1_051), 0n]);
    // 1.001.400 × 0,007 = 7.009,8 → 7.010; × 0,15 = 1.051,5 → 1.052 (mitad hacia arriba).
    const arriba = procesarImpuestos(entrada([ventas(CENTRO, 1_001_400)])).propuestas[0];
    expect(arriba?.lineas.map((l) => l.debito)).toEqual([pesos(7_010), pesos(1_052), 0n]);
    expect(arriba?.total).toBe(pesos(8_062));
  });

  it("si la sede tiene aviso y falta la tarifa de avisos y tableros, no se causa a medias: necesita atención", () => {
    const { propuestas, excepciones } = procesarImpuestos(entrada([ventas(CENTRO, 12_345_678)], { parametros: SIN_AVISOS }));
    expect(propuestas).toEqual([]);
    expect(excepciones.map((x) => [x.motivo, x.detalle["parametro"]])).toEqual([["parametro_sin_vigencia", "ica.avisos_tableros.tarifa"]]);
  });
});
