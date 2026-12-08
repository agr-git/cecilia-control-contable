// R40 · Casos dorados de la retención de ICA que la empresa practica a sus proveedores: lo que World Office llevó a la
// cuenta de retención de ICA por pagar (auxiliar por cuenta), factura por factura, contra la tarifa del municipio de la
// sede que compra. Regla [S] (R25, D121): solo a los proveedores que ya llevan retención en la fuente, sobre la base sin
// IVA, si llega a la base mínima. Resueltos a mano, al peso.
// AVISO: ningún contador validó estos cálculos; las tarifas son DE EJEMPLO, no las reales (D78).
import { describe, expect, it } from "vitest";
import { centavos } from "../../nucleo/dinero";
import type { DocumentoExistente, EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../tipos";
import { procesarImpuestos } from "./motor";

const CENTRO: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const CIRCUNVALAR: SedeEntrada = { id: "sede-circunvalar", nombre: "Circunvalar", centro_costo_wo: "CC-03", bodega_wo: "BOD-03", codigo_municipio: "66001" };

const p = (clave: string, valor: string, unidad = "tasa"): ParametroEntrada => ({ clave, valor, unidad, vigente_desde: "2026-01-01", estado: "supuesto", fuente: "Valor de ejemplo, no el real" });
const PARAMETROS: ParametroEntrada[] = [
  p("ica.tarifa.17001", "0.007"), p("ica.tarifa.66001", "0.008"), p("impoconsumo.tarifa", "0.08"),
  p("retefuente.compras.tarifa", "0.025"), p("retefuente.compras.base_minima", "1300000"),
  p("retefuente.servicios.tarifa", "0.04"), p("retefuente.servicios.base_minima", "200000"),
  p("datafono.retefuente", "0.015"), p("datafono.reteica", "0.00414"),
  p("cuenta.ica_gasto", "511505"), p("cuenta.ica_por_pagar", "241205"),
  p("cuenta.retefuente_compras", "236540"), p("cuenta.retefuente_servicios", "236525"),
  p("cuenta.anticipo_retefuente", "135515"), p("cuenta.anticipo_ica", "135518"),
  p("tercero.empresa", "900000001"), p("redondeo.modo", "mitad_arriba"), p("redondeo.multiplo", "100"),
  p("reteica.tarifa.17001", "0.005"), p("reteica.tarifa.66001", "0.006"), p("reteica.base_minima", "30000000", "centavos"), p("cuenta.reteica_por_pagar", "236801", "cuenta"),
];

const ventas = (sede: SedeEntrada): FuenteEntrada => ({
  id: `ventas-${sede.id}`, sede_id: sede.id, modulo: "inventarios", periodo: "2026-10", tipo: "ventas", nombre: `ventas-${sede.id}.csv`, formato: "csv",
  contenido: "fecha,plato,cantidad,precio_unitario,total,impoconsumo\n2026-10-15,Varios,1,1000000,1000000,80000\n", ocurrencia: 1,
});
const pesos = (n: number) => centavos(BigInt(n) * 100n);
// Una factura causada que la plataforma ya tiene, con su IVA; «retiene» dice si el proveedor lleva retención en la
// fuente (el campo «Retención en la fuente» de la causación, aunque no llegue a la base mínima).
const factura = (sede: SedeEntrada, numero: string, base: number, iva: number, retiene: boolean): DocumentoExistente => ({
  llave_origen: `wo:${numero}`, estado: "confirmado", tipo_documento: "FC", modulo: "compras", sede_id: sede.id, fecha: "2026-10-12", tercero: "900100001", total: pesos(base + iva),
  explicacion: {
    campos: [{ campo: "Factura", valor: numero }, { campo: "IVA de la compra", valor: `$ ${iva.toLocaleString("es-CO")}` }, ...(retiene ? [{ campo: "Retención en la fuente", valor: "No aplica" }] : [])],
    datos: { numero, retencion_concepto: null, retencion_tarifa: null },
  },
  lineas: [],
});
// El auxiliar por cuenta que exporta World Office (R25): una línea por factura en la cuenta 236801.
const auxiliar = (renglones: [string, string, number][]): FuenteEntrada => ({
  id: "auxiliar", sede_id: null, modulo: "impuestos", periodo: "2026-10", tipo: "auxiliar_cuenta", nombre: "auxiliar.csv", formato: "csv", ocurrencia: 1,
  contenido: ["fecha;tipo_documento;prefijo;numero;tercero_nit;tercero_nombre;cuenta;centro_costo;detalle;debito;credito",
    ...renglones.map(([numero, centro, credito]) => { const [prefijo, n] = numero.split("-"); return `12/10/2026;FC;${prefijo};${n};900100001;Proveedor;236801;${centro};Retención de ICA ${numero};0,00;${credito},00`; }),
    "12/10/2026;FC;AB;1;900100001;Proveedor;236540;CC-01;Retención en la fuente AB-1;0,00;25000,00"].join("\n") + "\n",
});
const FACTURAS = [
  factura(CENTRO, "AB-1", 1_000_000, 190_000, true), // 1.000.000 × 0,005 = 5.000; World Office: 5.000
  factura(CENTRO, "AB-2", 800_000, 152_000, true), // 800.000 × 0,005 = 4.000; World Office no la practicó
  factura(CENTRO, "AB-3", 200_000, 38_000, true), // no llega a la base mínima de 300.000: no se practica
  factura(CENTRO, "AB-4", 1_000_000, 0, false), // el proveedor no lleva retención en la fuente: no se practica
  factura(CIRCUNVALAR, "AT-9", 1_000_000, 190_000, true), // Pereira: 1.000.000 × 0,006 = 6.000; World Office: 5.000 (la de Manizales)
];
const entrada = (extra: Partial<EntradaMotor> = {}): EntradaMotor => ({
  fuentes: [ventas(CENTRO), ventas(CIRCUNVALAR)], sedes: [CENTRO, CIRCUNVALAR], catalogo: [], reglas: [], parametros: PARAMETROS, existentes: FACTURAS,
  contexto: [auxiliar([["AB-1", "CC-01", 5_000], ["AT-9", "CC-03", 5_000], ["ZZ-7", "CC-01", 3_000]])], ...extra,
});
const CONCEPTO = "Retención de ICA practicada a proveedores";
const filaDe = (sede: SedeEntrada, r = procesarImpuestos(entrada())) => r.reportes?.find((x) => x.sede_id === sede.id)?.filas.find((f) => f.concepto === CONCEPTO);

describe("R40: la retención de ICA practicada a proveedores, por municipio", () => {
  it("la que World Office practicó bien no deja diferencia; la que no practicó, sí", () => {
    const { excepciones } = procesarImpuestos(entrada());
    const deIca = excepciones.filter((x) => x.detalle["concepto"] === CONCEPTO);
    const de = (numero: string) => deIca.find((x) => (x.detalle["documento"] ?? "").includes(numero));
    expect(de("AB-1")).toBeUndefined();
    expect(de("AB-3")).toBeUndefined();
    expect(de("AB-4")).toBeUndefined();
    expect(de("AB-2")).toMatchObject({ motivo: "diferencia_de_retenciones", sede_id: CENTRO.id, periodo: "2026-10" });
    expect(de("AB-2")?.detalle).toMatchObject({ base: "$ 800.000", esperado: "$ 4.000", registrado: "$ 0", diferencia: "-$ 4.000" });
    expect(de("AB-2")?.detalle["como_se_calcula"]).toContain("reteica.tarifa.17001");
    expect(de("AB-2")?.siguiente_accion).toContain("World Office");
  });

  it("la que se practicó con la tarifa de otro municipio sale con su diferencia, en la sede que compró", () => {
    const { excepciones } = procesarImpuestos(entrada());
    const at = excepciones.find((x) => x.detalle["concepto"] === CONCEPTO && (x.detalle["documento"] ?? "").includes("AT-9"));
    expect(at?.sede_id).toBe(CIRCUNVALAR.id);
    expect(at?.detalle).toMatchObject({ base: "$ 1.000.000", esperado: "$ 6.000", registrado: "$ 5.000", diferencia: "-$ 1.000" });
    expect(at?.detalle["como_se_calcula"]).toContain("66001");
  });

  it("la retención que World Office tiene sin compra en la plataforma no se recalcula: se toma como registrada y la fila lo dice", () => {
    const r = procesarImpuestos(entrada());
    expect(r.excepciones.some((x) => (x.detalle["documento"] ?? "").includes("ZZ-7"))).toBe(false);
    expect(filaDe(CENTRO, r)?.como_se_calcula).toContain("1 retención del auxiliar no se pudo recalcular");
  });

  it("el reporte de la sede trae el total del municipio: base, esperado, lo que registró World Office y la diferencia", () => {
    // Centro (17001): base de las que se practican 1.800.000; esperado 9.000 más los 3.000 de ZZ-7, que no se recalcula;
    // registrado 5.000 + 3.000 = 8.000: la diferencia es la de AB-2.
    expect(filaDe(CENTRO)).toMatchObject({ base: "$ 1.800.000", esperado: "$ 12.000", registrado: "$ 8.000", diferencia: "-$ 4.000" });
    expect(filaDe(CENTRO)?.como_se_calcula).toContain("17001");
    expect(filaDe(CIRCUNVALAR)).toMatchObject({ base: "$ 1.000.000", esperado: "$ 6.000", registrado: "$ 5.000", diferencia: "-$ 1.000" });
  });

  it("#58: la fila guarda aparte lo sin recalcular, y base × tarifa + sin recalcular = según la tarifa", () => {
    // Centro: 1.800.000 × 0,005 = 9.000, más los 3.000 de ZZ-7 = 12.000. Circunvalar no tiene nada sin recalcular.
    expect(filaDe(CENTRO)).toMatchObject({ base: "$ 1.800.000", esperado: "$ 12.000", sin_recalcular: "$ 3.000", sin_recalcular_cuantas: "1" });
    expect(filaDe(CIRCUNVALAR)).toMatchObject({ esperado: "$ 6.000", sin_recalcular: "$ 0", sin_recalcular_cuantas: "0" });
  });

  it("sin el auxiliar de World Office no hay con qué conciliar: la fila lo dice y no inventa diferencias", () => {
    const r = procesarImpuestos(entrada({ contexto: [] }));
    expect(r.excepciones.filter((x) => x.detalle["concepto"] === CONCEPTO)).toEqual([]);
    expect(filaDe(CENTRO, r)).toMatchObject({ esperado: "$ 9.000", registrado: "", diferencia: "" });
    expect(filaDe(CENTRO, r)?.como_se_calcula).toContain("auxiliar por cuenta");
  });

  it("la retención del datáfono sigue aparte: «Retención de ICA que practicó el datáfono»", () => {
    const filas = procesarImpuestos(entrada()).reportes?.find((x) => x.sede_id === CENTRO.id)?.filas.map((f) => f.concepto) ?? [];
    expect(filas).toContain("Retención de ICA que practicó el datáfono");
    expect(filas).toContain(CONCEPTO);
  });
});
