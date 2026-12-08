// R6: las ventas del punto de venta, de World Office POS o del archivo de otro POS. Funciones puras.
import { describe, expect, it } from "vitest";
import { generarMes } from "../simulador/index";
import { ventasLeidasDelMes } from "../simulador/lectura";
import { espejoDe } from "./compras-wo";
import { tasa } from "./dinero";
import { csvDeVentasPorPlato, mediosDePago, tarjetaPorDia, ventaLeidaDe, ventasDelArchivo } from "./ventas";

const ESPEJO = espejoDe([
  { tipo: "producto", codigo: "PLATO-01", id_wo: 501 },
  { tipo: "producto", codigo: "PROPINA", id_wo: 599 },
  { tipo: "centro_costo", codigo: "CC-01", id_wo: 301 },
  { tipo: "forma_pago", codigo: "TCREDITO", id_wo: 73 },
]);

describe("una venta de World Office POS", () => {
  it("separa platos, propina e impuesto al consumo, y reconoce la sede por el centro de costo de los renglones", () => {
    // 2 bandejas a 38.000 = 76.000; impuesto 8 % = 6.080; propina 7.600; total 89.680.
    const fila = { id: 9001, prefijo: "CEN", numero: 12, fecha: "2026-10-09", idFormaPago: 73, terminal: "CAJA-CEN-1", valorTotal: 89680 };
    const renglones = [
      { id: 1, inventario: { id: 501 }, cantidad: 2, valorUnitario: 38000, valorTotalRenglon: 76000, centroCosto: { id: 301 }, concepto: "Bandeja paisa" },
      { id: 2, inventario: { id: 599 }, cantidad: 1, valorUnitario: 7600, valorTotalRenglon: 7600, centroCosto: { id: 301 }, concepto: "Propina voluntaria" },
    ];
    const venta = ventaLeidaDe(fila, renglones, ESPEJO, (cc) => (cc === "CC-01" ? "sede-centro" : null));
    expect(venta).toMatchObject({
      llave: "wo:9001", origen: "wo_pos", id_wo: 9001, sede_id: "sede-centro", fecha: "2026-10-09", numero: "CEN-12", terminal: "CAJA-CEN-1", forma_pago: "TCREDITO",
      base: "7600000", impoconsumo: "608000", propina: "760000", total: "8968000",
    });
    expect(venta.renglones).toEqual([{ plato: "Bandeja paisa", cantidad: 2, precio_unitario: "3800000", total: "7600000" }]);
  });

  it("un centro de costo que no es de ninguna sede deja la venta sin sede", () => {
    const venta = ventaLeidaDe({ id: 1, fecha: "2026-10-01", valorTotal: 0 }, [{ inventario: { id: 501 }, cantidad: 1, valorTotalRenglon: 0, centroCosto: { id: 999 } }], ESPEJO, () => null);
    expect(venta.sede_id).toBeNull();
  });
});

describe("la exportación de otro POS", () => {
  const archivo = [
    "fecha,ticket,terminal,forma_pago,plato,cantidad,precio_unitario,total,impoconsumo,propina",
    "2026-10-01,CIR-00001,CAJA-CIR-1,EFECTIVO,Café,2,4000,8000,640,0",
    "2026-10-01,CIR-00001,CAJA-CIR-1,EFECTIVO,Gaseosa,1,5000,5000,400,0",
    "2026-10-01,CIR-00002,CAJA-CIR-1,tcredito,Churrasco,1,46000,46000,3680,4600",
  ].join("\n");

  it("arma un tiquete por número, con sus platos y su forma de pago", () => {
    const leidas = ventasDelArchivo(archivo, "sede-circunvalar");
    if (!leidas.ok) throw new Error(leidas.motivo);
    expect(leidas.ventas.map((v) => [v.llave, v.forma_pago, v.base, v.impoconsumo, v.propina, v.total, v.renglones.length])).toEqual([
      ["pos:sede-circunvalar:CIR-00001", "EFECTIVO", "1300000", "104000", "0", "1404000", 2],
      ["pos:sede-circunvalar:CIR-00002", "TCREDITO", "4600000", "368000", "460000", "5428000", 1],
    ]);
  });

  it("un archivo sin las columnas del punto de venta no se lee, y dice cuáles faltan", () => {
    const leidas = ventasDelArchivo("fecha,plato,cantidad\n2026-10-01,Café,2\n", "s");
    expect(leidas.ok).toBe(false);
    if (!leidas.ok) expect(leidas.motivo).toMatch(/ticket/);
  });

  it("el medio de cada forma de pago sale del parámetro; lo que no está, no es tarjeta", () => {
    const medios = mediosDePago("EFECTIVO:efectivo,TDEBITO:tarjeta_debito,TCREDITO:tarjeta_credito,X:nada");
    expect([...medios]).toEqual([["EFECTIVO", "efectivo"], ["TDEBITO", "tarjeta_debito"], ["TCREDITO", "tarjeta_credito"]]);
    const leidas = ventasDelArchivo(archivo, "sede-circunvalar");
    if (!leidas.ok) throw new Error(leidas.motivo);
    expect(tarjetaPorDia(leidas.ventas, medios)).toEqual([{ sede_id: "sede-circunvalar", fecha: "2026-10-01", valor: 5_428_000n }]);
  });
});

describe("el mes sembrado: inventarios, planeación e impuestos leen lo mismo que antes", () => {
  const mes = generarMes();
  const ventas = ventasLeidasDelMes(mes);
  const tarifa = tasa("0.08");
  const sede = (clave: string): string => String(mes.tablas.sedes.find((s) => String(s.nombre).toLowerCase() === clave)?.id);

  it("Centro y Cable salen de World Office POS y Circunvalar de su archivo; todas con sede", () => {
    expect(ventas.every((v) => v.sede_id !== null)).toBe(true);
    expect([...new Set(ventas.filter((v) => v.origen === "wo_pos").map((v) => v.sede_id))].sort()).toEqual([sede("centro"), sede("cable")].sort());
    expect([...new Set(ventas.filter((v) => v.origen === "otro_pos").map((v) => v.sede_id))]).toEqual([sede("circunvalar")]);
  });

  it("las ventas por plato que salen del punto de venta son, byte a byte, las que cargaba cada sede hasta R5", () => {
    for (const clave of ["centro", "cable", "circunvalar"]) {
      expect(csvDeVentasPorPlato(ventas.filter((v) => v.sede_id === sede(clave)), tarifa)).toBe(mes.ventasPorPlato[clave]);
    }
  });

  it("lo vendido con tarjeta cada día es la venta bruta de la liquidación del datáfono de ese día", () => {
    const tarjeta = tarjetaPorDia(ventas, mediosDePago(String(mes.tablas.parametros.find((p) => p.clave === "ventas.medios_de_pago")?.valor)));
    for (const clave of ["centro", "cable", "circunvalar"]) {
      const liquidaciones = String(mes.tablas.fuentes.find((f) => f.tipo === "datafono" && f.sede_id === sede(clave))?.contenido).trim().split("\n").slice(1).map((l) => l.split(","));
      expect(liquidaciones).toHaveLength(31);
      for (const [fecha, , bruta] of liquidaciones) {
        expect(tarjeta.find((t) => t.sede_id === sede(clave) && t.fecha === fecha)?.valor).toBe(BigInt(bruta ?? "0") * 100n);
      }
    }
  });
});
