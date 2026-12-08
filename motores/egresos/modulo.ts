// Registro del módulo de egresos: su fuente y su motor. Cruza contra las facturas de compras.
import type { Modulo } from "../tipos";
import { procesarEgresos } from "./motor";

export const egresos: Modulo = {
  clave: "egresos",
  nombre: "Egresos",
  fuentes: [{ tipo: "pagos", nombre: "Archivo de pagos a proveedores", formato: "csv" }],
  procesar: procesarEgresos,
  lee: ["compras"],
  // Y contra las partidas abiertas al corte de la migración (B9).
  usaPartidasAbiertas: true,
  // R30: y cruza los anticipos abiertos con la factura que llegó después, aunque no haya pagos nuevos.
  procesaSinFuentes: true,
};
