// Casos dorados del cierre de caja diario (R6), resueltos a mano y al peso.
// Un día de Centro con cuatro tiquetes, con impuesto al consumo del 8 % (parámetro impoconsumo.tarifa, SUPUESTO):
//   1. Efectivo: 2 bandejas paisas a 38.000 + 3 limonadas a 7.000 = 76.000 + 21.000 = 97.000; impuesto 7.760;
//      cobrado 104.760.
//   2. Tarjeta débito: 1 churrasco a 46.000 + 2 cervezas a 8.000 = 62.000; impuesto 4.960; cobrado 66.960.
//   3. Tarjeta crédito: 2 pollos a 29.000 + 2 cafés a 4.000 = 66.000; impuesto 5.280; propina 6.600; cobrado 77.880.
//   4. Transferencia: 1 sopa a 12.000; impuesto 960; cobrado 12.960.
//   Ventas brutas = 97.000 + 62.000 + 66.000 + 12.000 = 237.000.
//   Impuesto al consumo = 7.760 + 4.960 + 5.280 + 960 = 18.960.
//   Propinas = 6.600 (pasivo para terceros: son de los meseros, no ingreso).
//   Por medio de pago: efectivo 104.760, débito 66.960, crédito 77.880, transferencia 12.960; suman 262.560, que es
//   237.000 + 18.960 + 6.600.
//   Efectivo esperado = 104.760. Si la sede cuenta 84.760, la diferencia es −20.000, fuera de la tolerancia de 5.000.
import { describe, expect, it } from "vitest";
import { dePesos } from "../../nucleo/dinero";
import type { VentaPos } from "../../nucleo/ventas";
import type { ParametroEntrada } from "../tipos";
import { cierreDeCaja, type ArqueoEntrada, type EntradaCaja, type SedeDeCaja } from "./motor";

const CENTRO: SedeDeCaja = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001", origen_ventas: "wo_pos" };
const CIRCUNVALAR: SedeDeCaja = { id: "sede-circunvalar", nombre: "Circunvalar", centro_costo_wo: "CC-03", bodega_wo: "BOD-03", codigo_municipio: "66001", origen_ventas: "otro_pos" };
const parametro = (clave: string, valor: string): ParametroEntrada => ({ clave, valor, unidad: "texto", vigente_desde: "2026-01-01", estado: "supuesto" });
const PARAMETROS = [
  parametro("ventas.medios_de_pago", "EFECTIVO:efectivo,TDEBITO:tarjeta_debito,TCREDITO:tarjeta_credito,TRANSFERENCIA:transferencia"),
  parametro("caja.tolerancia_efectivo", "500000"),
];

const c = (pesos: bigint): string => (pesos * 100n).toString();
function tiquete(numero: string, fecha: string, forma: string, platos: [string, number, bigint][], propina = 0n, sede = CENTRO.id): VentaPos {
  const base = platos.reduce((s, [, n, p]) => s + BigInt(n) * p, 0n);
  const impo = (base * 8n) / 100n;
  return {
    llave: `wo:${numero}`, origen: "wo_pos", id_wo: Number(numero), sede_id: sede, fecha, numero: `POS-${numero}`, terminal: "CAJA-1", forma_pago: forma,
    base: c(base), impoconsumo: c(impo), propina: c(propina), total: c(base + impo + propina),
    renglones: platos.map(([plato, n, p]) => ({ plato, cantidad: n, precio_unitario: c(p), total: c(BigInt(n) * p) })),
  };
}
const DIA = (fecha: string): VentaPos[] => [
  tiquete(`${fecha.slice(8)}1`, fecha, "EFECTIVO", [["Bandeja paisa", 2, 38_000n], ["Limonada natural", 3, 7_000n]]),
  tiquete(`${fecha.slice(8)}2`, fecha, "TDEBITO", [["Churrasco", 1, 46_000n], ["Cerveza", 2, 8_000n]]),
  tiquete(`${fecha.slice(8)}3`, fecha, "TCREDITO", [["Pollo a la plancha", 2, 29_000n], ["Café", 2, 4_000n]], 6_600n),
  tiquete(`${fecha.slice(8)}4`, fecha, "TRANSFERENCIA", [["Sopa del día", 1, 12_000n]]),
];
const arqueo = (fecha: string, pesos: bigint, sede = CENTRO.id, id = `arqueo-${sede}-${fecha}`): ArqueoEntrada => ({ id, sede_id: sede, fecha, contado: dePesos(pesos), registrado_en: `${fecha}T23:00:00Z` });

const entrada = (parcial: Partial<EntradaCaja>): EntradaCaja => ({ sedes: [CENTRO], ventas: [], arqueos: [], parametros: PARAMETROS, periodo: "2026-10", hoy: "2026-10-03", ...parcial });

describe("casos dorados del cierre de caja", () => {
  it("un día de Centro con efectivo, tarjeta, impuesto al consumo y propina, al peso", () => {
    const r = cierreDeCaja(entrada({ ventas: DIA("2026-10-01"), arqueos: [arqueo("2026-10-01", 104_760n)], hoy: "2026-10-02" }));
    const dia = r.dias.find((d) => d.fecha === "2026-10-01");
    expect(dia).toMatchObject({
      sede_id: CENTRO.id, bruta: dePesos(237_000n), impoconsumo: dePesos(18_960n), propinas: dePesos(6_600n), cobrado: dePesos(262_560n),
      esperado: dePesos(104_760n), contado: dePesos(104_760n), diferencia: dePesos(0n), estado: "cuadrada",
    });
    expect(dia?.porMedio).toEqual({ efectivo: dePesos(104_760n), tarjeta_debito: dePesos(66_960n), tarjeta_credito: dePesos(77_880n), transferencia: dePesos(12_960n), desconocido: dePesos(0n) });
    expect(dia?.tarjeta).toBe(dePesos(144_840n)); // débito + crédito: lo que debe liquidar el datáfono
    expect(r.excepciones).toEqual([]);
    // El reporte dice de dónde vienen las ventas.
    expect(r.reportes).toHaveLength(1);
    expect(r.reportes[0]).toMatchObject({ sede_id: CENTRO.id, periodo: "2026-10", titulo: "Cierre de caja diario" });
    expect(r.reportes[0]?.nota).toMatch(/World Office POS/);
    expect(r.reportes[0]?.filas[0]).toMatchObject({ Fecha: "2026-10-01", "Ventas brutas": "$ 237.000", "Impuesto al consumo": "$ 18.960", Propinas: "$ 6.600", Efectivo: "$ 104.760", "Efectivo contado": "$ 104.760", Diferencia: "$ 0", Estado: "Cuadrada" });
  });

  it("un día con 20.000 pesos de diferencia de efectivo: fuera de tolerancia, con su «Qué sigue»", () => {
    const r = cierreDeCaja(entrada({ ventas: DIA("2026-10-01"), arqueos: [arqueo("2026-10-01", 84_760n)], hoy: "2026-10-02" }));
    expect(r.dias[0]).toMatchObject({ esperado: dePesos(104_760n), contado: dePesos(84_760n), diferencia: dePesos(-20_000n), estado: "con_diferencia" });
    expect(r.excepciones).toHaveLength(1);
    expect(r.excepciones[0]).toMatchObject({ motivo: "diferencia_de_efectivo", sede_id: CENTRO.id, modulo: "conciliacion", periodo: "2026-10" });
    expect(r.excepciones[0]?.detalle).toMatchObject({ fecha: "2026-10-01", efectivo_esperado: "$ 104.760", efectivo_contado: "$ 84.760", diferencia: "-$ 20.000" });
    expect(r.excepciones[0]?.siguiente_accion).toMatch(/cuente otra vez|registre/i);
  });

  it("una diferencia dentro de la tolerancia no pide atención", () => {
    const r = cierreDeCaja(entrada({ ventas: DIA("2026-10-01"), arqueos: [arqueo("2026-10-01", 101_760n)], hoy: "2026-10-02" }));
    expect(r.dias[0]?.estado).toBe("cuadrada");
    expect(r.excepciones).toEqual([]);
  });

  it("lo registrado se corrige con un registro nuevo: manda el más reciente", () => {
    const viejo = arqueo("2026-10-01", 84_760n, CENTRO.id, "a1");
    const nuevo = { ...arqueo("2026-10-01", 104_760n, CENTRO.id, "a2"), registrado_en: "2026-10-02T09:00:00Z" };
    const r = cierreDeCaja(entrada({ ventas: DIA("2026-10-01"), arqueos: [nuevo, viejo], hoy: "2026-10-02" }));
    expect(r.dias[0]?.contado).toBe(dePesos(104_760n));
    expect(r.excepciones).toEqual([]);
  });

  it("caja sin cuadrar: un día con ventas que ya pasó y nadie contó el efectivo; el de hoy todavía no", () => {
    const r = cierreDeCaja(entrada({ ventas: [...DIA("2026-10-01"), ...DIA("2026-10-02")], arqueos: [arqueo("2026-10-01", 104_760n)], hoy: "2026-10-02" }));
    expect(r.excepciones).toEqual([]); // el 2 es hoy: se cuadra mañana
    const despues = cierreDeCaja(entrada({ ventas: [...DIA("2026-10-01"), ...DIA("2026-10-02")], arqueos: [arqueo("2026-10-01", 104_760n)], hoy: "2026-10-03" }));
    expect(despues.excepciones.map((x) => [x.motivo, x.detalle["fecha"]])).toEqual([["caja_sin_cuadrar", "2026-10-02"]]);
    expect(despues.excepciones[0]?.siguiente_accion).toMatch(/Cuadrar la caja/);
    expect(despues.dias.find((d) => d.fecha === "2026-10-02")?.estado).toBe("sin_cuadrar");
    expect(despues.sinCuadrar).toEqual([{ sede_id: CENTRO.id, fecha: "2026-10-02" }]);
  });

  it("día sin ventas en una sede abierta, entre días con ventas", () => {
    const r = cierreDeCaja(entrada({ ventas: [...DIA("2026-10-01"), ...DIA("2026-10-03")], arqueos: [arqueo("2026-10-01", 104_760n), arqueo("2026-10-03", 104_760n)], hoy: "2026-10-04" }));
    expect(r.excepciones.map((x) => [x.motivo, x.detalle["fecha"]])).toEqual([["dia_sin_ventas", "2026-10-02"]]);
    expect(r.excepciones[0]?.siguiente_accion).toMatch(/World Office POS/);
  });

  it("una sede sin ninguna venta en el mes no se llena de días sin ventas: le falta el archivo", () => {
    const r = cierreDeCaja(entrada({ sedes: [CENTRO, CIRCUNVALAR], ventas: [...DIA("2026-10-01")], arqueos: [arqueo("2026-10-01", 104_760n)], hoy: "2026-10-02" }));
    expect(r.excepciones).toEqual([]);
    expect(r.reportes.map((x) => x.sede_id)).toEqual([CENTRO.id]);
  });

  it("venta con forma de pago desconocida: no cuenta como efectivo ni como tarjeta, y pide atención", () => {
    const raro = { ...tiquete("9", "2026-10-01", "BONO", [["Café", 1, 4_000n]]) };
    const r = cierreDeCaja(entrada({ ventas: [...DIA("2026-10-01"), raro], arqueos: [arqueo("2026-10-01", 104_760n)], hoy: "2026-10-02" }));
    expect(r.dias[0]?.porMedio.desconocido).toBe(dePesos(4_320n));
    expect(r.dias[0]?.esperado).toBe(dePesos(104_760n));
    expect(r.excepciones.map((x) => x.motivo)).toEqual(["forma_de_pago_desconocida"]);
    expect(r.excepciones[0]?.detalle).toMatchObject({ forma_de_pago: "BONO", venta: "POS-9" });
  });

  it("las llaves no cambian al recalcular: la misma excepción no se abre dos veces", () => {
    const una = cierreDeCaja(entrada({ ventas: DIA("2026-10-01"), arqueos: [arqueo("2026-10-01", 84_760n)], hoy: "2026-10-02" }));
    const otra = cierreDeCaja(entrada({ ventas: DIA("2026-10-01"), arqueos: [arqueo("2026-10-01", 84_760n)], hoy: "2026-10-09" }));
    // Una semana después hay además días sin ventas; la de la diferencia es la misma.
    const llave = una.excepciones[0]?.llave;
    expect(otra.excepciones.filter((x) => x.motivo === "diferencia_de_efectivo").map((x) => x.llave)).toEqual([llave]);
  });

  it("la sede de otro punto de venta: la nota dice que salen de su archivo", () => {
    const ventas = DIA("2026-10-01").map((v) => ({ ...v, origen: "otro_pos" as const, sede_id: CIRCUNVALAR.id }));
    const r = cierreDeCaja(entrada({ sedes: [CIRCUNVALAR], ventas, arqueos: [arqueo("2026-10-01", 104_760n, CIRCUNVALAR.id)], hoy: "2026-10-02" }));
    expect(r.reportes[0]?.nota).toMatch(/archivo de su punto de venta/);
  });
});

// D95 (Alejo, 24/11/2026, opción B): la sede ve cuánto falta al guardar el conteo, así que un segundo conteo del mismo
// día vino después de ver la diferencia. La base lo marca (arqueos_caja.despues_de_ver_la_diferencia, migración 118) y
// el cierre se lo deja a la auxiliar con los dos conteos, cuadre o no el segundo.
describe("D95 · la caja contada otra vez después de ver la diferencia", () => {
  const primero = arqueo("2026-10-01", 84_760n, CENTRO.id, "a1");
  const segundo = (pesos: bigint): ArqueoEntrada => ({ ...arqueo("2026-10-01", pesos, CENTRO.id, "a2"), registrado_en: "2026-10-02T09:00:00Z", despues_de_ver_la_diferencia: true });

  it("el segundo cuadra: no hay diferencia, pero la auxiliar ve los dos conteos", () => {
    const r = cierreDeCaja(entrada({ ventas: DIA("2026-10-01"), arqueos: [segundo(104_760n), primero], hoy: "2026-10-02" }));
    expect(r.dias[0]?.estado).toBe("cuadrada");
    expect(r.excepciones).toHaveLength(1);
    expect(r.excepciones[0]).toMatchObject({ motivo: "caja_contada_otra_vez", sede_id: CENTRO.id, modulo: "conciliacion", periodo: "2026-10", llave: "caja:caja_contada_otra_vez:sede-centro:2026-10-01:a2" });
    expect(r.excepciones[0]?.detalle).toMatchObject({ fecha: "2026-10-01", efectivo_esperado: "$ 104.760", primer_conteo: "$ 84.760", segundo_conteo: "$ 104.760", conteos: "2" });
    expect(r.excepciones[0]?.siguiente_accion).toMatch(/después de ver la diferencia/);
  });

  it("el segundo tampoco cuadra: la diferencia y el aviso del segundo conteo", () => {
    const r = cierreDeCaja(entrada({ ventas: DIA("2026-10-01"), arqueos: [primero, segundo(94_760n)], hoy: "2026-10-02" }));
    expect(r.excepciones.map((x) => x.motivo).sort()).toEqual(["caja_contada_otra_vez", "diferencia_de_efectivo"]);
  });

  it("un conteo corregido sin la marca (antes de D95, o cargado por la base) no avisa nada", () => {
    const sinMarca = { ...segundo(104_760n), despues_de_ver_la_diferencia: false };
    const r = cierreDeCaja(entrada({ ventas: DIA("2026-10-01"), arqueos: [primero, sinMarca], hoy: "2026-10-02" }));
    expect(r.excepciones).toEqual([]);
  });

  it("«Caja contada otra vez» es de la caja: el cierre la cierra sola si ya no la da", async () => {
    const { MOTIVOS_DE_CAJA } = await import("./motor");
    expect(MOTIVOS_DE_CAJA).toContain("caja_contada_otra_vez");
  });
});
