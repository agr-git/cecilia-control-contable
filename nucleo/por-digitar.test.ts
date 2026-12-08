// R35 · El sobrante de inventario «Por digitar en World Office» (D131 [S]): el archivo con el formato de una entrada
// de almacén (producto, bodega, cantidad, costo y centro de costo) y cuándo queda «Digitado»: cuando la existencia que
// se lee de World Office ya muestra lo que se contó. Sin lectura de un producto, sigue por digitar: no se adivina.
import { describe, expect, it } from "vitest";
import { archivoPorDigitar, estadoDelSobrante } from "./por-digitar";

const RENGLONES = [
  { producto: "P004", clase: "materia_prima", cantidad_milesimas: "100", valor_centavos: "28000", conteo_milesimas: "4100" },
  { producto: "E001", clase: "empaque", cantidad_milesimas: "3000", valor_centavos: "150000", conteo_milesimas: "163000" },
];

describe("R35: el sobrante por digitar en World Office", () => {
  it("el archivo trae un renglón por producto, con la bodega y el centro de costo de la sede", () => {
    const archivo = archivoPorDigitar({
      fecha: "2026-10-31", numero: "PLT-AI-12", sede: { nombre: "Centro", bodega_wo: "BOD-01", centro_costo_wo: "CC-01" }, renglones: RENGLONES,
      productos: new Map([["P004", { nombre: "Papa", unidad: "kg" }], ["E001", { nombre: "Caja para llevar", unidad: "und" }]]),
    });
    expect(archivo.nombre).toBe("entrada-de-almacen-centro-2026-10-31-PLT-AI-12.csv");
    expect(archivo.contenido.split("\n")).toEqual([
      "tipo,fecha,producto,nombre,bodega,cantidad,unidad,costo_unitario,costo_total,centro_costo,referencia",
      "Entrada de almacén,2026-10-31,P004,Papa,BOD-01,0.1,kg,2800,280,CC-01,PLT-AI-12",
      "Entrada de almacén,2026-10-31,E001,Caja para llevar,BOD-01,3,und,500,1500,CC-01,PLT-AI-12",
      "",
    ]);
  });

  it("queda «Digitado» cuando World Office ya muestra lo contado de cada producto", () => {
    expect(estadoDelSobrante(RENGLONES, new Map([["P004", 4000n], ["E001", 163000n]]))).toBe("por_digitar");
    expect(estadoDelSobrante(RENGLONES, new Map([["P004", 4100n], ["E001", 163000n]]))).toBe("digitado");
    expect(estadoDelSobrante(RENGLONES, new Map([["P004", 4100n]]))).toBe("por_digitar"); // sin lectura del empaque
    expect(estadoDelSobrante([], new Map())).toBe("por_digitar");
  });
});
