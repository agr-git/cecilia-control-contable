// Registro del módulo de compras: su fuente y su motor.
// Desde R2 (decisión 0005) la fuente es la compra que World Office causó desde la DIAN, leída por API
// (lib/compras-wo.ts). Nadie la carga a mano: la sede ya no sube el XML de la factura.
import type { Modulo } from "../tipos";
import { procesarCompras } from "./motor";

export const compras: Modulo = {
  clave: "compras",
  nombre: "Compras",
  fuentes: [{ tipo: "compra_wo", nombre: "Compra causada por World Office", formato: "json" }],
  procesar: procesarCompras,
  usaHistorial: true,
  leeDeWorldOffice: true,
  descripcion: "Lee las compras que World Office ya causó desde la DIAN, les asigna sede y centro de costo, y escribe de vuelta solo las correcciones.",
};
