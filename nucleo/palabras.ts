// Palabras en pantalla (docs/prd.md, «Palabras en pantalla»). Los términos internos no llegan a la interfaz:
// aquí se traduce cada estado, motivo y origen a lo que lee la persona. Funciones puras.
import { centavos, formatoPesos } from "./dinero";

export const ESTADO_DE_DOCUMENTO: Record<string, string> = {
  en_revision: "Por revisar",
  aprobado: "Por enviar a World Office",
  en_cola: "Por enviar a World Office",
  incierto: "Sin confirmar: no se sabe si World Office lo recibió",
  confirmado: "En World Office",
  rechazado: "Devuelto por World Office",
  descartado: "Descartado",
  reversado: "Reversado",
};

// Los términos internos de la tabla «Palabras en pantalla» y los nombres técnicos de estado. Se buscan en el
// texto que lee la persona; «regla confirmada» o «Sin confirmar» no son el estado «Confirmado».
const TERMINOS_INTERNOS: [string, RegExp][] = [
  ["propuesto", /\bpropuestos?\b/i],
  ["excepción", /\bexcepci(?:ón|ones)(?![\p{L}])/iu],
  ["cola de salida", /\bcola de salida\b/i],
  ["confirmado", /\bconfirmados?\b/i],
  ["rechazado", /\brechazad[oa]s?\b/i],
  ["política de aprobación", /\bpolíticas? de aprobación/iu],
  ["aprobación automática", /(?<!política de )\baprobación automática/iu],
  ["llave de origen", /\bllaves? de origen\b/i],
  ["en_revision", /\ben_revision\b/],
  ["en_cola", /\ben_cola\b/],
  ["llave_origen", /\bllave_origen\b/],
  ["con_error", /\bcon_error\b/],
  ["incierto", /\bincierto\b/i],
  // R21: los «Términos que no llegan a la pantalla» del rediseño (docs/diseno/rebuild/arquitectura.md, sección 4).
  ["panel administrativo", /\bpanel administrativo\b/i],
  ["panel global", /\bpanel global\b/i],
  ["multitenant", /\bmulti-?tenant\b/i],
  ["tenant", /(?<!multi-?)\btenants?\b/i],
  ["sign-in", /\bsign[- ]?in\b/i],
  ["matriz", /\bmatri(?:z|ces)\b/i],
  ["impersonar", /\bimperson\w*/i],
  ["escalar", /\bescal(?:ar|a|ó|ado|ada|amiento)\b/i],
  ["rechazo", /\brechazos?\b/i],
  ["trimestre fiscal", /\btrimestres? fiscal(?:es)?\b/i],
];

export function terminosInternosEn(texto: string): string[] {
  return TERMINOS_INTERNOS.filter(([, patron]) => patron.test(texto)).map(([termino]) => termino);
}

export function estadoDeDocumento(estado: string): string {
  return ESTADO_DE_DOCUMENTO[estado] ?? estado;
}

export const ESTADO_DE_FUENTE: Record<string, string> = {
  pendiente: "Recibido, sin procesar",
  procesada: "Procesado",
  con_error: "Con error: necesita atención",
};

// Cómo se dice en la cola de salida en qué quedó cada intento.
export const ESTADO_DE_INTENTO: Record<string, string> = {
  pendiente: "Por enviar",
  enviado: "Enviándose",
  confirmado: "Recibido por World Office",
  rechazado: "Devuelto por World Office",
  incierto: "Sin confirmar",
};

const MOTIVOS: Record<string, string> = {
  proveedor_nuevo: "Proveedor nuevo",
  sin_regla: "Sin regla",
  factura_duplicada: "Factura duplicada",
  total_distinto_a_renglones: "Total distinto a la suma de renglones",
  fuente_ilegible: "Archivo ilegible",
  parametro_sin_vigencia: "Parámetro sin vigencia",
  pago_sin_factura: "Pago sin factura",
  factura_ya_pagada: "Factura ya pagada",
  anticipo_con_dos_facturas: "Anticipo con dos facturas posibles",
  tarjeta_sin_factura: "Compra de la tarjeta sin factura",
  tarjeta_por_revisar: "Compra de la tarjeta por revisar",
  credito_por_revisar: "Crédito bancario por revisar",
  diferencia_fuera_de_tolerancia: "Diferencia fuera de tolerancia",
  linea_sin_cruce: "Línea sin cruce",
  deposito_datafono_con_diferencia: "Depósito de datáfono con diferencia",
  empleado_sin_parametros: "Empleado sin parámetros",
  municipio_sin_tarifa: "Municipio sin tarifa de ICA",
  world_office_no_responde: "World Office no responde",
  cambiado_en_world_office: "Cambiado en World Office",
  // R2: compras leídas de World Office
  sin_sede: "Sin sede",
  cuenta_distinta_a_la_regla: "Cuenta distinta a la regla",
  compra_fuera_de_tolerancia: "Precio o cantidad fuera de tolerancia",
  // R3: recibo del bien
  sin_recibo_del_bien: "Sin recibo del bien",
  recibido_distinto: "Recibido distinto a lo facturado",
  // R4: buzón de recepción
  no_llego_a_world_office: "No llegó a World Office",
  // R5: soportes que no son factura electrónica
  soporte_sin_datos: "Soporte sin datos",
  proveedor_sin_identificacion: "Proveedor sin identificación",
  valor_ilegible: "Valor ilegible o en cero",
  soporte_repetido: "Soporte repetido",
  soporte_periodo_cerrado: "Soporte de un mes cerrado",
  // R6: ventas, caja y datáfonos
  caja_sin_cuadrar: "Caja sin cuadrar",
  diferencia_de_efectivo: "Diferencia de efectivo",
  dia_sin_ventas: "Día sin ventas",
  caja_contada_otra_vez: "Caja contada otra vez",
  forma_de_pago_desconocida: "Venta con forma de pago desconocida",
  datafono_distinto_a_ventas: "Datáfono distinto a las ventas con tarjeta",
};

// Las claves del detalle que no se leen bien solo cambiando los guiones (B9).
const ETIQUETAS_DE_DETALLE: Record<string, string> = {
  que_paso: "Qué pasó",
  campos: "Qué cambió",
  id_en_world_office: "Identificador en World Office",
  id_de_la_primera: "Identificador de la primera en World Office",
  centro_de_costo_en_world_office: "Centro de costo en World Office",
  // R8: el conteo de una sede con World Office POS se compara contra esta existencia.
  existencia_world_office: "Existencia en World Office",
  // R3: recibo del bien
  confirmo: "Quién confirmó",
  cuando: "Cuándo",
  dias_sin_recibo: "Días desde la factura",
  // R4: buzón de recepción
  nit: "NIT",
  llego_al_buzon: "Llegó al buzón",
  dias_sin_llegar: "Días sin llegar a World Office",
  correo: "Asunto del correo",
  // Tipos de fuente
  soporte_buzon: "Soporte del buzón (sin factura electrónica)",
  compra_wo: "Compra causada por World Office",
  // R6: caja y datáfonos
  efectivo_esperado: "Efectivo vendido",
  efectivo_contado: "Efectivo contado",
  forma_de_pago: "Forma de pago",
  ventas_con_tarjeta: "Ventas con tarjeta del día",
  venta_bruta_de_la_liquidacion: "Venta bruta de la liquidación",
  // #38: claves del detalle de las excepciones que sin etiqueta salían sin tilde.
  razon: "Razón",
  identificacion: "Identificación",
  // R32: el crédito bancario
  credito: "Crédito",
  cobrado: "Cobró el banco",
  recalculada: "Cuota recalculada",
  diferencia_interes: "Diferencia en el interés",
  diferencia_capital: "Diferencia en el capital",
  como_se_calcula: "Cómo se calcula",
  // R33: el extracto entero y los gastos bancarios
  descripcion: "Descripción",
  con_que: "Con qué",
  lineas_del_extracto: "Líneas del extracto",
  causado_por_world_office: "Causado por World Office",
  que_hacer: "Qué hacer",
  // R34: las columnas del reporte de inventarios
  consumo_teorico: "Consumo teórico",
  existencia_teorica: "Existencia teórica",
  conteo_fisico: "Conteo físico",
};

// «pago_sin_factura» → «Pago sin factura»
export function humanizar(clave: string): string {
  const propia = ETIQUETAS_DE_DETALLE[clave];
  if (propia) return propia;
  const texto = clave.replace(/_/g, " ").trim();
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function motivoEnPantalla(motivo: string): string {
  return MOTIVOS[motivo] ?? humanizar(motivo);
}

const ORIGENES: Record<string, string> = {
  fuente: "Del archivo cargado",
  regla: "De una regla",
  parametro: "De un parámetro",
  sede: "De la sede que cargó",
  calculo: "Calculado",
  correccion: "Corregido a mano",
  sugerencia: "Sugerencia del modelo",
  // R2
  world_office: "De World Office",
  historial: "Del historial aprobado",
};

export function origenEnPantalla(origen: string): string {
  return ORIGENES[origen] ?? humanizar(origen);
}

const TIPOS: Record<string, string> = {
  FC: "Factura de compra",
  NC: "Nota crédito de compra",
  CE: "Comprobante de egreso",
  CC: "Comprobante contable",
  AI: "Ajuste de inventario",
  NB: "Nota bancaria",
  DS: "Documento soporte",
};

export function tipoEnPantalla(tipo: string): string {
  return TIPOS[tipo] ?? tipo;
}

// Un monto que llega de la base (bigint como número o texto) en pesos colombianos.
export function pesos(valor: unknown): string {
  try {
    return formatoPesos(centavos(BigInt(typeof valor === "number" ? Math.round(valor) : String(valor ?? "0"))));
  } catch {
    return "";
  }
}

export interface CampoDeExplicacion {
  campo: string;
  valor: string;
  origen: string;
  detalle: string;
}

export interface ExplicacionLeida {
  campos: CampoDeExplicacion[];
  alertas: string[];
  correcciones: { campo: string; antes: string; despues: string; quien: string }[];
  // Lo que sugirió el modelo, renglón por renglón, con su confianza si la trae (fase 3; sin ella, la pantalla no
  // muestra la fila: no se inventa una confianza).
  // R9: porHistorial dice si la sugirió el historial de lo aprobado (un script) y no un modelo.
  sugerencias: { item: string; cuenta: string; centro_costo: string; confianza: "alta" | "media" | "baja" | null; porque: string; porHistorial: boolean }[];
}

const texto = (valor: unknown): string => (typeof valor === "string" ? valor : valor === null || valor === undefined ? "" : String(valor));
const lista = (valor: unknown): Record<string, unknown>[] => (Array.isArray(valor) ? valor.filter((v): v is Record<string, unknown> => typeof v === "object" && v !== null) : []);

// La explicación guardada como JSON, leída sin confiar en su forma.
export function leerExplicacion(explicacion: unknown): ExplicacionLeida {
  const e = typeof explicacion === "object" && explicacion !== null ? (explicacion as Record<string, unknown>) : {};
  return {
    campos: lista(e.campos).map((c) => ({ campo: texto(c.campo), valor: texto(c.valor), origen: texto(c.origen), detalle: texto(c.detalle) })),
    alertas: Array.isArray(e.alertas) ? e.alertas.map(texto).filter((a) => a !== "") : [],
    correcciones: lista(e.correcciones).map((c) => ({ campo: texto(c.campo), antes: texto(c.antes), despues: texto(c.despues), quien: texto(c.quien) })),
    sugerencias: lista(e.sugerencias).map((s) => ({
      item: texto(s.item), cuenta: texto(s.cuenta), centro_costo: texto(s.centro_costo),
      confianza: s.confianza === "alta" || s.confianza === "media" || s.confianza === "baja" ? s.confianza : null, porque: texto(s.confianza_porque), porHistorial: s.modelo === "historial de lo aprobado",
    })),
  };
}

// El soporte que nombra a un documento en las listas: su factura, su pago, su movimiento del extracto o su liquidación.
export const CAMPOS_DE_SOPORTE = ["Factura", "Nota crédito", "Pago", "Movimiento", "Liquidación", "Conteo"] as const;
const CAMPOS_DE_TERCERO = ["Proveedor", "Tercero"] as const;

export function campoDeSoporte(campos: readonly { campo: string; valor: string }[]): { campo: string; valor: string } | undefined {
  return campos.find((c) => (CAMPOS_DE_SOPORTE as readonly string[]).includes(c.campo));
}
export function soporteDe(campos: readonly { campo: string; valor: string }[]): string {
  return campoDeSoporte(campos)?.valor ?? "";
}
export function terceroDe(campos: readonly { campo: string; valor: string }[]): string | undefined {
  return campos.find((c) => (CAMPOS_DE_TERCERO as readonly string[]).includes(c.campo))?.valor;
}

// Las compras toman su cuenta de una regla. Los demás documentos (egresos, notas bancarias, liquidaciones de
// datáfono) pueden tomarla de los parámetros: en ellos, no tener regla no es algo distinto.
const TIPOS_QUE_EXIGEN_REGLA = ["FC", "NC"];

// Por qué un documento no es «uno más de su regla» y conviene abrirlo. Vacío: coincide con su regla.
export function loDistinto(doc: { tipo_documento: string; version: number; regla_id: string | null; explicacion: unknown }): string[] {
  const { alertas, correcciones } = leerExplicacion(doc.explicacion);
  const razones = [...alertas];
  if (doc.version > 1) razones.push("Volvió de World Office y se corrigió");
  if (correcciones.length > 0) razones.push("Tiene correcciones hechas a mano");
  if (doc.tipo_documento === "NC") razones.push("Es una nota crédito");
  if (!doc.regla_id && TIPOS_QUE_EXIGEN_REGLA.includes(doc.tipo_documento)) razones.push("No salió de una regla");
  return razones;
}
