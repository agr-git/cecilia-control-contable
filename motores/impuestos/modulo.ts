// Registro del módulo de impuestos. No recibe archivos propios: calcula con las ventas por plato cargadas en
// Inventarios y lee las retenciones que ya registraron Compras y Conciliación. Propone la causación del ICA por
// sede (pasa por la bandeja, como cualquier asiento) y deja el reporte de diferencias por sede.
import type { Modulo } from "../tipos";
import { AVISO_DE_IMPUESTOS, procesarImpuestos } from "./motor";

export const impuestos: Modulo = {
  clave: "impuestos",
  nombre: "Impuestos",
  // R41: el auxiliar por cuenta que exporta World Office, de toda la empresa, se carga aquí (fuente de respaldo, D121).
  // Impuestos lo lee como contexto y nunca le cambia el estado (motores/registro.ts, FUENTES_QUE_NINGUN_MOTOR_LEE).
  fuentes: [{ tipo: "auxiliar_cuenta", nombre: "Auxiliar por cuenta de World Office (toda la empresa)", formato: "csv", deLaEmpresa: true }],
  fuentesDe: "inventarios",
  lee: ["compras", "conciliacion"],
  procesar: procesarImpuestos,
  aviso: `${AVISO_DE_IMPUESTOS}. Las tarifas de ICA de Manizales y de Pereira son de ejemplo, no las reales, y el régimen de la empresa frente al impuesto al consumo es un supuesto. Hace la causación mensual del ICA por sede y el reporte de diferencias; no hace declaraciones, calendario de vencimientos ni medios magnéticos.`,
  descripcion: "Se calcula con las ventas por plato que cada sede carga en Inventarios, con las retenciones que ya registraron Compras y Conciliación bancaria y con el auxiliar por cuenta de World Office, que dice la retención de ICA que practicó a cada proveedor. La causación del ICA de cada sede queda por revisar y pasa por la bandeja; el reporte de diferencias de retenciones e impuesto al consumo no es un asiento.",
};
