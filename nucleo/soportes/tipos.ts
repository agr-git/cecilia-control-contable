// R5 · Soportes que no son factura electrónica: recibos, cuentas de cobro, caja menor y compras a no obligados a
// facturar (decisión 0005, d; decisión 0006). Tipos compartidos por la validación (nucleo/soportes/validar.ts), el
// motor (motores/soportes/motor.ts), la lectura de la foto (lib/soportes/lectura.ts) y las pantallas.
// Los montos van en centavos enteros, como texto en lo que se guarda en la base (jsonb) y como bigint al calcular.

// De dónde salió cada dato del soporte. «foto»: lo leyó el modelo en la imagen y va «Sugerido» hasta que una
// persona lo confirma. «persona»: lo escribió o lo confirmó alguien. «correo»: salió del correo con reglas fijas.
// «regla»: de una regla o del historial del proveedor.
export type OrigenDeDato = "foto" | "persona" | "correo" | "regla";

export const CAMPOS_DEL_SOPORTE = ["proveedor_identificacion", "proveedor_nombre", "fecha", "valor", "concepto", "numero", "subtotal", "iva", "forma_pago"] as const;
export type CampoDelSoporte = (typeof CAMPOS_DEL_SOPORTE)[number];

export interface RenglonDelSoporte {
  descripcion: string;
  cantidad: string; // decimal en texto
  valor: string; // centavos
}

// Lo que se sabe de un soporte. Todo es opcional: el que llega por el buzón trae casi nada.
export interface DatosDelSoporte {
  proveedor_identificacion?: string; // NIT (con o sin dígito de verificación) o cédula
  proveedor_nombre?: string;
  proveedor_nuevo?: boolean; // no está en el catálogo: se escribió nombre e identificación
  fecha?: string; // AAAA-MM-DD
  valor?: string; // centavos: el total del soporte
  concepto?: string; // qué se compró
  caja_menor?: boolean;
  numero?: string; // el número del recibo o de la cuenta de cobro, si lo trae
  subtotal?: string; // centavos
  iva?: string; // centavos
  renglones?: RenglonDelSoporte[];
  forma_pago?: string; // «efectivo», «transferencia»…
  trae_cufe?: boolean; // la foto trae un CUFE o el código QR de la DIAN: es factura electrónica
  cufe?: string;
}

// Los cuatro tratamientos de la lista cerrada (decisión 0006). Los decide el contador; una regla por proveedor los
// propone desde el segundo soporte.
export const TRATAMIENTOS = ["documento_soporte", "nota_contabilidad", "pedir_factura", "a_mano"] as const;
export type Tratamiento = (typeof TRATAMIENTOS)[number];

export const NOMBRE_TRATAMIENTO: Record<Tratamiento, string> = {
  documento_soporte: "Documento soporte",
  nota_contabilidad: "Nota de contabilidad",
  pedir_factura: "Pedir la factura electrónica al proveedor",
  a_mano: "Lo registro yo en World Office",
};

export const QUE_HACE_EL_TRATAMIENTO: Record<Tratamiento, string> = {
  documento_soporte: "Proveedor no obligado a facturar. Sale a World Office por la API, agrupado por proveedor y semana.",
  nota_contabilidad: "Caja menor o gasto con recibo, con la cuenta de la regla o del historial. Sale a World Office por la API, agrupada por sede y semana.",
  pedir_factura: "No sale nada. Queda en espera, con la fecha en que se pidió y un recordatorio. Si la factura llega al buzón, se cierra sola.",
  a_mano: "No sale nada por la API. Queda la ficha con la foto y los datos para digitarla en World Office; la marcas hecha cuando la registres.",
};

export const esTratamiento = (valor: unknown): valor is Tratamiento => typeof valor === "string" && (TRATAMIENTOS as readonly string[]).includes(valor);

// Estados de un soporte (la base los repite en su restricción, migración 99).
//   por_completar     le faltan datos: los completa el auxiliar (el contador hasta R7)
//   por_decidir       completo; espera el tratamiento del contador (o tiene uno propuesto por regla)
//   listo             tratamiento documento soporte o nota de contabilidad: lo agrupa «Procesar»
//   en_documento      ya está en un documento propuesto (llave_documento)
//   esperando_factura se le pidió la factura electrónica al proveedor
//   a_mano            el contador lo registra en World Office; falta marcarlo hecho
//   hecho             registrado a mano, o la factura pedida llegó
//   es_factura        trae CUFE o QR: es factura electrónica, no un soporte
//   retirado          la sede lo retiró con «Deshacer»
export const ESTADOS_DE_SOPORTE = ["por_completar", "por_decidir", "listo", "en_documento", "esperando_factura", "a_mano", "hecho", "es_factura", "retirado"] as const;
export type EstadoDeSoporte = (typeof ESTADOS_DE_SOPORTE)[number];

// Un soporte como lo recibe el motor: ya completo y con tratamiento que sale por la API.
export interface SoporteEntrada {
  id: string;
  sede_id: string;
  fecha: string;
  proveedor: string; // identificación sin dígito de verificación ("" si no la tiene)
  proveedor_nombre: string;
  valor: string; // centavos
  concepto: string;
  caja_menor: boolean;
  tratamiento: "documento_soporte" | "nota_contabilidad";
  cuenta: string | null; // la de la decisión del contador, de la regla o del historial
  no_deducible: boolean;
  huella: string; // de la imagen: dos soportes con la misma huella son el mismo
  numero: string;
  llave_documento: string | null; // si ya quedó en un documento
  cargado_en: string;
}
