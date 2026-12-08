// R5 · Validación por script de lo que se leyó en la foto o se escribió a mano (tasks/r5-soportes-no-electronicos.md,
// «Validación por script»). Función pura: la confianza de cada campo la da esta validación, no el modelo.
import { describe, expect, it } from "vitest";
import { digitoDeVerificacion, partirIdentificacion, validarSoporte, type ContextoDeValidacion } from "./validar";

const CONTEXTO: ContextoDeValidacion = {
  hoy: "2026-10-20",
  periodosCerrados: ["2026-09"],
  tarifasIva: ["0", "0.05", "0.19"],
  toleranciaCentavos: 100n,
  terceros: [{ identificacion: "900555123", nombre: "Papelería El Lápiz" }],
  otros: [],
  huella: "h-propia",
};
const motivos = (r: ReturnType<typeof validarSoporte>) => r.validaciones.filter((v) => v.estado === "problema").map((v) => v.regla);

describe("dígito de verificación del NIT (módulo 11 de la DIAN)", () => {
  it("calcula el dígito con los pesos de la DIAN", () => {
    expect(digitoDeVerificacion("900555123")).toBe(4);
    expect(digitoDeVerificacion("900555124")).toBe(1);
    expect(digitoDeVerificacion("1")).toBe(8);
  });

  it("separa el número y el dígito, con guion o sin él; una cédula no trae dígito", () => {
    expect(partirIdentificacion("900.555.123-4")).toEqual({ numero: "900555123", digito: 4 });
    expect(partirIdentificacion("900555123")).toEqual({ numero: "900555123", digito: null });
    expect(partirIdentificacion(" 10.203.040 ")).toEqual({ numero: "10203040", digito: null });
  });

  it("un NIT con el dígito errado da su motivo", () => {
    const r = validarSoporte({ proveedor_identificacion: "900555123-5", fecha: "2026-10-06", valor: "2380000", concepto: "Papel" }, CONTEXTO);
    expect(motivos(r)).toEqual(["nit_digito"]);
    expect(r.confianza.proveedor_identificacion).toBe("baja");
  });

  it("con el dígito correcto y en el catálogo, la identificación queda con confianza alta", () => {
    const r = validarSoporte({ proveedor_identificacion: "900555123-4", proveedor_nombre: "Papelería El Lápiz", fecha: "2026-10-06", valor: "2380000", concepto: "Papel" }, CONTEXTO);
    expect(motivos(r)).toEqual([]);
    expect(r.confianza.proveedor_identificacion).toBe("alta");
    expect(r.confianza.proveedor_nombre).toBe("alta");
  });
});

describe("sumas", () => {
  const base = { proveedor_identificacion: "900555123", fecha: "2026-10-06", concepto: "Papel" };

  it("los renglones suman el subtotal y subtotal más IVA da el total: el valor queda con confianza alta", () => {
    const r = validarSoporte({ ...base, renglones: [{ descripcion: "Resma", cantidad: "1", valor: "1500000" }, { descripcion: "Lapiceros", cantidad: "2", valor: "500000" }], subtotal: "2000000", iva: "380000", valor: "2380000" }, CONTEXTO);
    expect(motivos(r)).toEqual([]);
    expect(r.confianza.valor).toBe("alta");
  });

  it("una suma que no cuadra da su motivo", () => {
    const r = validarSoporte({ ...base, renglones: [{ descripcion: "Resma", cantidad: "1", valor: "1500000" }], subtotal: "2000000", iva: "380000", valor: "2380000" }, CONTEXTO);
    expect(motivos(r)).toEqual(["renglones_no_suman"]);
    const t = validarSoporte({ ...base, subtotal: "2000000", iva: "380000", valor: "2500000" }, CONTEXTO);
    expect(motivos(t)).toEqual(["total_no_cuadra"]);
    expect(t.confianza.valor).toBe("baja");
  });

  it("dentro de la tolerancia de redondeo, cuadra", () => {
    const r = validarSoporte({ ...base, subtotal: "2000000", iva: "380000", valor: "2380050" }, CONTEXTO);
    expect(motivos(r)).toEqual([]);
  });

  it("una tarifa de IVA que no existe da su motivo", () => {
    const r = validarSoporte({ ...base, subtotal: "2000000", iva: "240000", valor: "2240000" }, CONTEXTO);
    expect(motivos(r)).toEqual(["tarifa_iva"]);
  });

  it("sin nada con qué contrastarlo, el valor queda con confianza baja, sin problema", () => {
    const r = validarSoporte({ ...base, valor: "2380000" }, CONTEXTO);
    expect(motivos(r)).toEqual([]);
    expect(r.confianza.valor).toBe("baja");
  });
});

describe("fecha", () => {
  const base = { proveedor_identificacion: "900555123", valor: "2380000", concepto: "Papel" };
  it("en el futuro, o en un periodo cerrado, da su motivo", () => {
    expect(motivos(validarSoporte({ ...base, fecha: "2026-10-21" }, CONTEXTO))).toEqual(["fecha_futura"]);
    expect(motivos(validarSoporte({ ...base, fecha: "2026-09-30" }, CONTEXTO))).toEqual(["periodo_cerrado"]);
    expect(motivos(validarSoporte({ ...base, fecha: "2026-02-30" }, CONTEXTO))).toEqual(["fecha_invalida"]);
    expect(validarSoporte({ ...base, fecha: "2026-10-20" }, CONTEXTO).confianza.fecha).toBe("alta");
  });
});

describe("repetidos", () => {
  const datos = { proveedor_identificacion: "900555123", numero: "R-15", fecha: "2026-10-06", valor: "2380000", concepto: "Papel" };
  it("la misma huella de imagen es el mismo soporte", () => {
    const r = validarSoporte(datos, { ...CONTEXTO, otros: [{ id: "otro", huella: "h-propia" }] });
    expect(motivos(r)).toEqual(["repetido"]);
  });
  it("mismo proveedor, número, fecha y valor también", () => {
    const r = validarSoporte(datos, { ...CONTEXTO, otros: [{ id: "otro", huella: "h-otra", proveedor: "900555123-4", numero: "R-15", fecha: "2026-10-06", valor: "2380000" }] });
    expect(motivos(r)).toEqual(["repetido"]);
    const distinto = validarSoporte(datos, { ...CONTEXTO, otros: [{ id: "otro", huella: "h-otra", proveedor: "900555123", numero: "R-16", fecha: "2026-10-06", valor: "2380000" }] });
    expect(motivos(distinto)).toEqual([]);
  });
});

describe("factura electrónica disfrazada de soporte", () => {
  it("si trae CUFE o el código QR de la DIAN, es factura electrónica: no es un soporte", () => {
    const r = validarSoporte({ proveedor_identificacion: "900555123", fecha: "2026-10-06", valor: "2380000", concepto: "Papel", trae_cufe: true }, CONTEXTO);
    expect(r.esFactura).toBe(true);
    expect(motivos(r)).toEqual(["es_factura_electronica"]);
    expect(validarSoporte({ cufe: "a".repeat(96) }, CONTEXTO).esFactura).toBe(true);
  });
});

describe("completo o por completar", () => {
  it("le faltan proveedor, fecha, valor o concepto", () => {
    const r = validarSoporte({ fecha: "2026-10-06" }, CONTEXTO);
    expect(r.completo).toBe(false);
    expect(r.faltan).toEqual(["proveedor", "valor", "concepto"]);
    // Un proveedor sin identificación vale si trae nombre (caja menor de una tienda sin NIT).
    expect(validarSoporte({ proveedor_nombre: "Tienda", fecha: "2026-10-06", valor: "1", concepto: "x" }, CONTEXTO).completo).toBe(true);
  });
});
