// R5 · Registro del motor de soportes que no son factura electrónica (decisión 0006).
// No entra en motores/registro.ts: no es un módulo con pantalla, periodos ni permisos propios. Sus documentos son de
// Compras, y lo corre el «Procesar» de Compras (lib/procesar.ts, con lib/soportes/servicio.ts), después del motor de
// compras. Recibe los soportes de la tabla `soportes`, no fuentes.
import { procesarSoportes } from "./motor";

export const motorDeSoportes = {
  clave: "soportes",
  nombre: "Soportes sin factura electrónica",
  modulo: "compras",
  descripcion: "Agrupa por semana los recibos, cuentas de cobro y caja menor que el contador decidió sacar por la API: un documento soporte por proveedor y sede, y una nota de contabilidad por sede.",
  procesar: procesarSoportes, // pura: sin red, sin reloj (el día llega como dato) y sin base
} as const;
