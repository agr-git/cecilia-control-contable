// R9: el análisis del texto que leyó el lector local (Tesseract) en la foto de un soporte. Reglas fijas, sin modelo:
// NIT con su dígito, número, fecha, total, IVA, forma de pago y CUFE. Entrega lo mismo que el modelo, y pasa por la
// misma validación de R5 (lib/soportes/lectura.ts, validarLectura). Casos dorados de texto: aquí no corre Tesseract.
import { describe, expect, it } from "vitest";
import { validarLectura } from "../../lib/soportes/lectura";
import { analizarTextoDeSoporte } from "./texto";

const TIRILLA = [
  "PAPELERIA EL LAPIZ",
  "NIT 900.555.123-4",
  "Calle 23 # 21-40 Manizales",
  "RECIBO DE CAJA No. 004512",
  "Fecha: 05/10/2026  Hora 10:42",
  "Resma papel carta     2     37.200",
  "Lapiceros negros      6      8.400",
  "SUBTOTAL                    38.319",
  "IVA 19%                      7.281",
  "TOTAL A PAGAR               45.600",
  "Forma de pago: EFECTIVO",
  "Gracias por su compra",
];

const CUENTA_DE_COBRO = [
  "CUENTA DE COBRO N° CC-014",
  "Manizales, 2026-10-07",
  "Jorge Enrique Quintero Ruiz",
  "C.C. 79.456.123",
  "Debe a: Restaurantes Cecilia S.A.S.",
  "Por concepto de: Mantenimiento de la campana extractora",
  "LA SUMA DE: $ 180.000",
  "Transferencia",
];

describe("análisis del texto leído por el lector local (R9)", () => {
  it("una tirilla de caja: NIT con su dígito, número, fecha, subtotal, IVA, total y forma de pago", () => {
    const leido = analizarTextoDeSoporte(TIRILLA);
    expect(leido).toMatchObject({
      proveedor: "PAPELERIA EL LAPIZ", nit_o_cedula: "900555123-4", numero: "004512", fecha: "2026-10-05",
      subtotal: "38.319", iva: "7.281", total: "45.600", forma_pago: "efectivo", trae_cufe_o_qr: false, cufe: null,
    });
    // Lo mismo que entrega el modelo: pasa por la validación de R5, que lo pone en centavos.
    const v = validarLectura(leido);
    expect(v?.datos).toMatchObject({ proveedor_identificacion: "900555123-4", numero: "004512", fecha: "2026-10-05", valor: "4560000", iva: "728100", subtotal: "3831900", forma_pago: "efectivo" });
  });

  it("una cuenta de cobro: cédula, número, fecha ISO, el valor de «la suma de» y el concepto como renglón", () => {
    const leido = analizarTextoDeSoporte(CUENTA_DE_COBRO);
    expect(leido).toMatchObject({ nit_o_cedula: "79456123", numero: "CC-014", fecha: "2026-10-07", total: "180.000", forma_pago: "transferencia" });
    const v = validarLectura(leido);
    expect(v?.datos).toMatchObject({ valor: "18000000", proveedor_identificacion: "79456123", numero: "CC-014" });
  });

  it("con un CUFE en el texto, lo marca como factura electrónica", () => {
    const cufe = "a".repeat(48) + "0123456789abcdef".repeat(3);
    const leido = analizarTextoDeSoporte(["FACTURA ELECTRONICA DE VENTA FE-88", "NIT 900100014-5", "CUFE:", cufe.slice(0, 50), cufe.slice(50), "TOTAL 119.000"]);
    expect(leido).toMatchObject({ trae_cufe_o_qr: true, cufe, numero: "FE-88", total: "119.000" });
  });

  it("lo que no se lee con seguridad queda en nulo: no se inventa nada", () => {
    const leido = analizarTextoDeSoporte(["Gracias por su compra", "vuelva pronto"]);
    expect(leido).toMatchObject({ nit_o_cedula: null, numero: null, fecha: null, total: null, iva: null, subtotal: null, forma_pago: null, cufe: null, renglones: [] });
  });

  it("tolera lo que confunde Tesseract: «T0TAL», la O por cero en las cifras y espacios en los miles", () => {
    const leido = analizarTextoDeSoporte(["NIT 9OO555124-1", "T0TAL  $ 12 500", "Fecha 7-10-2026"]);
    expect(leido).toMatchObject({ nit_o_cedula: "900555124-1", total: "12.500", fecha: "2026-10-07" });
  });

  it("si aprendió de una corrección la etiqueta del total de ese proveedor, la busca primero", () => {
    const texto = ["NIT 900555123-4", "NETO 40.000", "TOTAL 45.600"];
    expect(analizarTextoDeSoporte(texto).total).toBe("45.600");
    expect(analizarTextoDeSoporte(texto, { etiquetaDelTotal: "NETO" }).total).toBe("40.000");
  });
});
