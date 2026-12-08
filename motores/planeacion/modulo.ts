// Registro del módulo de planeación de compras. No recibe archivos propios: lee las ventas, las recetas y las
// existencias de Inventarios, estén procesadas o no, y deja la sugerencia de compra como reporte por sede.
import type { Modulo } from "../tipos";
import { procesarPlaneacion } from "./motor";

export const planeacion: Modulo = {
  clave: "planeacion",
  nombre: "Planeación de compras",
  fuentes: [],
  fuentesDe: "inventarios",
  procesar: procesarPlaneacion,
};
