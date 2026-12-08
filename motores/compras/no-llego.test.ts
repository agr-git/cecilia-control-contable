// R4 · «No llegó a World Office» (tasks/r4-buzon-de-correo.md): el cruce de las facturas electrónicas del buzón con
// las compras que World Office causó. Función pura: recibe las dos listas, el día y los N días; no lee nada.
import { describe, expect, it } from "vitest";
import { generarMes } from "../../simulador/index";
import { cruzarBuzonConWo, diasDeEspera, llaveDeFactura, partirNumero, type CompraEnWo, type FacturaEnBuzon } from "./no-llego";

const factura = (numero: string, nit: string, recibida: string, extra: Partial<FacturaEnBuzon> = {}): FacturaEnBuzon => {
  const { prefijo, consecutivo } = partirNumero(numero);
  return { mensaje_id: `m-${numero}`, tipo: "FC", proveedor: { identificacion: nit, nombre: `Proveedor ${nit}` }, numero, prefijo, consecutivo, cufe: `cufe-${numero}`, fecha: recibida, total_centavos: "100000", recibida_dia: recibida, ...extra };
};
const compra = (id: number, prefijo: string, numero: string, nit: string, extra: Partial<CompraEnWo> = {}): CompraEnWo => ({ id_wo: id, tipo: "FC", proveedor: nit, prefijo_externo: prefijo, numero_externo: numero, cufe: "", ...extra });

describe("partir el número de la factura", () => {
  it("separa prefijo y consecutivo, con guion o sin él, y sin ceros a la izquierda", () => {
    expect(partirNumero("DT-1151")).toEqual({ prefijo: "DT", consecutivo: "1151" });
    expect(partirNumero("SETP990000002")).toEqual({ prefijo: "SETP", consecutivo: "990000002" });
    expect(partirNumero("fe 00045")).toEqual({ prefijo: "FE", consecutivo: "45" });
    expect(partirNumero("NCDT-1151")).toEqual({ prefijo: "NCDT", consecutivo: "1151" });
    expect(partirNumero("123")).toEqual({ prefijo: "", consecutivo: "123" });
  });
});

describe("cruce del buzón con World Office", () => {
  const N = 3;

  it("al día N, no antes: la que World Office no causó queda «No llegó a World Office»", () => {
    const facturas = [factura("DT-1", "900", "2026-10-03")];
    expect(cruzarBuzonConWo({ facturas, compras: [], hoy: "2026-10-05", dias: N }).faltan).toEqual([]);
    expect(cruzarBuzonConWo({ facturas, compras: [], hoy: "2026-10-05", dias: N }).esperando).toHaveLength(1);
    const alDiaN = cruzarBuzonConWo({ facturas, compras: [], hoy: "2026-10-06", dias: N });
    expect(alDiaN.faltan).toHaveLength(1);
    expect(alDiaN.faltan[0]).toMatchObject({ llave: llaveDeFactura(facturas[0]!), dias: 3 });
  });

  it("la que aparece en World Office, por proveedor, prefijo y número o por CUFE, sale en «llegaron» y no falta", () => {
    const facturas = [factura("DT-0001", "900", "2026-10-01"), factura("XX-7", "901", "2026-10-01", { cufe: "abc" })];
    const r = cruzarBuzonConWo({ facturas, compras: [compra(10, "dt", "1", "900"), compra(11, "ZZ", "99", "999", { cufe: "abc" })], hoy: "2026-10-20", dias: N });
    expect(r.faltan).toEqual([]);
    expect(r.llegaron.map((x) => x.id_wo).sort()).toEqual([10, 11]);
  });

  it("otro proveedor con el mismo número no cuenta, y una nota crédito no se cruza con una factura", () => {
    const facturas = [factura("DT-1", "900", "2026-10-01"), factura("DT-2", "900", "2026-10-01", { tipo: "NCC" })];
    const r = cruzarBuzonConWo({ facturas, compras: [compra(10, "DT", "1", "901"), compra(11, "DT", "2", "900")], hoy: "2026-10-20", dias: N });
    expect(r.faltan.map((x) => x.factura.numero)).toEqual(["DT-1", "DT-2"]);
  });

  it("la misma factura en dos correos sale una sola vez", () => {
    const facturas = [factura("DT-1", "900", "2026-10-01"), factura("DT-1", "900", "2026-10-02", { mensaje_id: "otro" })];
    const r = cruzarBuzonConWo({ facturas, compras: [], hoy: "2026-10-20", dias: N });
    expect(r.faltan).toHaveLength(1);
    // Cuenta desde la primera vez que llegó.
    expect(r.faltan[0]?.dias).toBe(19);
  });

  it("los N días salen del parámetro que rige en la fecha, y sin parámetro son 3", () => {
    const p = (valor: string, desde: string) => ({ clave: "compras.no_llego_dias", valor, unidad: "días", vigente_desde: desde, estado: "supuesto" as const, fuente: "" });
    expect(diasDeEspera([], "2026-10-10")).toBe(3);
    expect(diasDeEspera([p("3", "2026-01-01"), p("5", "2026-10-15")], "2026-10-10")).toBe(3);
    expect(diasDeEspera([p("3", "2026-01-01"), p("5", "2026-10-15")], "2026-10-20")).toBe(5);
  });

  it("el mes sembrado: las dos facturas de Circunvalar en «Error al crear» faltan, y ninguna otra", () => {
    const mes = generarMes();
    const causadas = mes.doble.comprasDian.filter((c) => c.estado === "causada");
    const nit = (id: number) => mes.doble.terceros.find((t) => t.id === id)?.codigo ?? "";
    const compras = causadas.map((c) => compra(c.id, c.prefijoExterno, c.numeroExterno, nit(c.idTerceroExterno), { tipo: c.tipo }));
    const facturas = mes.buzon.filter((c) => c.factura).map((c) => {
      const doc = mes.doble.comprasDian.find((d) => `${d.prefijoExterno}-${d.numeroExterno}` === c.factura?.numero && nit(d.idTerceroExterno) === c.factura.nit);
      if (!doc) throw new Error(`sin compra para ${c.factura?.numero}`);
      return factura(c.factura?.numero ?? "", c.factura?.nit ?? "", doc.fecha, { tipo: doc.tipo });
    });
    const enError = mes.doble.comprasDian.filter((c) => c.estado === "error_al_crear").map((c) => `${c.prefijoExterno}-${c.numeroExterno}`).sort();
    const r = cruzarBuzonConWo({ facturas, compras, hoy: "2026-11-10", dias: N });
    expect(r.faltan.map((x) => x.factura.numero).sort()).toEqual(enError);
    // Al reprocesarlas en World Office aparecen en el listado: ya no falta ninguna.
    const despues = cruzarBuzonConWo({
      facturas, hoy: "2026-11-10", dias: N,
      compras: [...compras, ...mes.doble.comprasDian.filter((c) => c.estado === "error_al_crear").map((c) => compra(c.id, c.prefijoExterno, c.numeroExterno, nit(c.idTerceroExterno)))],
    });
    expect(despues.faltan).toEqual([]);
    expect(despues.llegaron.map((x) => x.factura.numero).sort()).toEqual(expect.arrayContaining(enError));
  });
});
