// Divergencia (B9, con el contrato real desde R1): la salida que fue a World Office contra la consulta por id.
import { describe, expect, it } from "vitest";
import { compararConWorldOffice } from "./divergencia";

const enviado = {
  operacion: "crearDocContable", codigoDocumento: "NC", marca: "[PLT-CC-7]",
  cuerpo: { documentoTipo: "NC", fecha: "2026-10-14", empresaId: 1, terceroId: 11003, concepto: "[PLT-CC-7] Datáfono del 14", asientos: [] },
};

// DocumentoEncabezadoPOJO como lo devuelve contabilidad/consultar/{id}, dentro de DocumentoEnWo.
const actual = (cambios: Record<string, unknown> = {}) => ({
  id: "98001", numero: 7, fecha: "2026-10-14", concepto: "[PLT-CC-7] Datáfono del 14",
  datos: { id: 98001, numero: 7, fecha: "2026-10-14T00:00:00", concepto: "[PLT-CC-7] Datáfono del 14", terceroExterno: { id: 11003 }, documentoTipo: { codigoDocumento: "NC" }, ...cambios },
});

describe("comparar lo enviado con lo que tiene World Office", () => {
  it("igual, aunque World Office agregue su id, su número y la hora en la fecha", () => {
    expect(compararConWorldOffice(enviado, actual())).toEqual({ estado: "igual" });
  });

  it("si desapareció, lo dice", () => {
    expect(compararConWorldOffice(enviado, null)).toEqual({ estado: "desaparecido" });
  });

  it("si cambió, dice qué campos: la fecha, el tercero o el concepto", () => {
    expect(compararConWorldOffice(enviado, actual({ concepto: "Editado a mano" }))).toEqual({ estado: "cambiado", campos: ["concepto"] });
    expect(compararConWorldOffice(enviado, actual({ fecha: "2026-10-15T00:00:00", terceroExterno: { id: 11009 } }))).toEqual({ estado: "cambiado", campos: ["fecha", "tercero"] });
  });

  it("una compra se compara por idTerceroExterno", () => {
    const compra = { operacion: "editarCompra", cuerpo: { fecha: "2026-10-05", idTerceroExterno: 11004, concepto: "[PLT-FC-1] Compra" } };
    expect(compararConWorldOffice(compra, { datos: { fecha: "2026-10-05T00:00:00", concepto: "[PLT-FC-1] Compra", terceroExterno: { id: 11004 } } })).toEqual({ estado: "igual" });
  });
});
