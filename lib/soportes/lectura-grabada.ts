// R5 · Lecturas grabadas de las fotos ficticias del demo (simulador/fotos-de-soportes.ts), para el modelo grabado
// de lib/modelo.ts: responden por la huella de la primera imagen, como respondería el modelo real con salida
// estructurada (ESQUEMA_JSON_DE_LECTURA de lib/soportes/lectura.ts). Una foto que no está aquí no tiene respuesta,
// igual que un modelo caído. Todo es ficticio: nombres, NIT, cédula, números y CUFE.
// Si cambian las fotos, cambian las huellas: tests/lectura-foto.test.ts lo detecta.
import { createHash } from "node:crypto";

// Huella de una imagen: sha256 en hexadecimal de sus bytes (el base64 decodificado), no del texto base64, para que
// no dependa de cómo se partió o rellenó el base64.
export const huellaDeImagen = (base64: string): string => createHash("sha256").update(Buffer.from(base64, "base64")).digest("hex");

// Las respuestas van escritas como las daría el modelo: los montos en pesos, como texto o número y con el
// formato que trae el papel, para que la validación de lib/soportes/lectura.ts tenga qué normalizar.
export const LECTURAS_GRABADAS: Record<string, string> = {
  // recibo-caja-menor-centro: el recibo no trae número legible, así que el número queda nulo.
  bd0f23f371a4be035a34700ab365024ae525a9bf19e9ac64dd6a782f74ff3fa7: JSON.stringify({
    proveedor: "Papelería El Lápiz",
    nit_o_cedula: "900.555.123-4",
    numero: null,
    fecha: "06/10/2026",
    renglones: [
      { descripcion: "Resma de papel carta", cantidad: 1, valor: "15.800" },
      { descripcion: "Esferos negros", cantidad: 2, valor: "8.000" },
    ],
    subtotal: "23.800",
    iva: 0,
    total: "$ 23.800",
    forma_pago: "Efectivo",
    trae_cufe_o_qr: false,
    cufe: null,
  }),
  // cuenta-de-cobro-cable: persona natural no obligada a facturar, con cédula.
  a887aaa7f9c18ae5b4e6a125d86d399a93f7185eb4bebb281f9cf3b48a066f2b: JSON.stringify({
    proveedor: "Jorge Enrique Quintero Ruiz",
    nit_o_cedula: "C.C. 79.456.123",
    numero: "CC-014",
    fecha: "2026-10-07",
    renglones: [{ descripcion: "Mantenimiento de la campana extractora", cantidad: "1", valor: 180000 }],
    subtotal: 180000,
    iva: 0,
    total: 180000,
    forma_pago: "Transferencia",
    trae_cufe_o_qr: false,
    cufe: null,
  }),
  // factura-con-cufe: trae CUFE y QR, así que es factura electrónica y no un soporte.
  "02ccb77799c40e1ef6129705c3b8414afec1733ae3b9ada67371023f0095bf89": JSON.stringify({
    proveedor: "Distribuidora La Cosecha S.A.S.",
    nit_o_cedula: "901887412-6",
    numero: "FE-20871",
    fecha: "2026-10-08",
    renglones: [{ descripcion: "Aceite de girasol 3000 ml", cantidad: 4, valor: "98.000" }],
    subtotal: "98.000",
    iva: "18.620",
    total: "116.620",
    forma_pago: "Crédito 30 días",
    trae_cufe_o_qr: true,
    cufe: "a0e310b9c47d8fc2288e2dcd5e95a644e7530a9257c82e1cc27cd3290fdcb6c9e800b6bebcb7c047bc909d64d1a773d7",
  }),
};
