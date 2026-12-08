// R5 · Las palabras en pantalla de los soportes que no son factura electrónica.
import type { OrigenDeDato } from "./tipos";

export const ESTADO_DEL_SOPORTE: Record<string, string> = {
  por_completar: "Le faltan datos: los completa el contador",
  por_decidir: "Recibido: el contador decide cómo se registra",
  listo: "Sale a World Office al cerrar la semana",
  en_documento: "En un documento para World Office",
  esperando_factura: "Se le pidió la factura electrónica al proveedor",
  a_mano: "El contador lo registra a mano en World Office",
  hecho: "Registrado",
  es_factura: "Es factura electrónica: se busca en World Office",
};

// Para el contador: el estado, corto.
export const ESTADO_CORTO_DEL_SOPORTE: Record<string, string> = {
  por_completar: "Por completar",
  por_decidir: "Por decidir",
  listo: "Espera el cierre de la semana",
  en_documento: "En un documento",
  esperando_factura: "Esperando la factura",
  a_mano: "Por registrar a mano",
  hecho: "Hecho",
  es_factura: "Es factura electrónica",
};

export const ORIGEN_DEL_DATO: Record<OrigenDeDato, string> = {
  foto: "Sugerido",
  persona: "Escrito por una persona",
  correo: "Del correo",
  regla: "De la regla del proveedor",
};

export const NOMBRE_DEL_CAMPO: Record<string, string> = {
  proveedor_identificacion: "NIT o cédula",
  proveedor_nombre: "Proveedor",
  fecha: "Fecha",
  valor: "Valor",
  concepto: "Qué se compró",
  numero: "Número",
  subtotal: "Subtotal",
  iva: "IVA",
  forma_pago: "Forma de pago",
  caja_menor: "Caja menor",
};
