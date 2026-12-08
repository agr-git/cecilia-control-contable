// Esquemas Zod de lo que el conector envía y recibe, escritos desde la especificación OpenAPI real
// (docs/wo/openapi.json). Junto con rutas.ts y cuerpos.ts, es lo único que cambia si un supuesto resulta falso.
// Rótulos de cada campo en docs/contrato-wo.md. tests/contrato-wo.test.ts compara los obligatorios de aquí con
// los `required` de la especificación.
import { z } from "zod";
import { TIPOS_DE_COMPRA_CON_FACTURA } from "./rutas";

const id = z.number().int().nonnegative(); // id numérico de World Office; 0 = la plataforma no conoce el id (supuesto: World Office lo rechaza)
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const monto = z.number().nonnegative();

// ---------------------------------------------------------------------------------------------
// Cuerpos de escritura
// ---------------------------------------------------------------------------------------------

// CrearDocumentoPagoAPI. Ningún campo es obligatorio en la especificación.
export const esquemaFormaPagoAsiento = z.object({
  formaPagoId: id.optional(),
  numeroDocumento: z.string().optional(),
  fechaVencimiento: fecha.optional(),
  terceroId: id.optional(),
});

// CrearMovimientoContableAPI. Obligatorios: cuentaContableId, valorDebito, valorCredito, fechaVencimiento y formaPago.
export const esquemaAsiento = z.object({
  cuentaContableId: id,
  valorDebito: monto,
  valorCredito: monto,
  fechaVencimiento: fecha,
  formaPago: esquemaFormaPagoAsiento,
  terceroId: id.optional(),
  centroCostosId: id.optional(),
  concepto: z.string().optional(),
  retencionBase: monto.optional(),
  retencionPorcentaje: z.number().optional(),
});

// CrearDocumentoRecaudosAPI. Obligatorios: documentoTipo, fecha, empresaId y terceroId. No lleva número.
export const esquemaCuerpoContable = z.object({
  documentoTipo: z.string().min(1),
  fecha,
  empresaId: id,
  terceroId: id,
  prefijoId: id.optional(),
  concepto: z.string().optional(),
  asientos: z.array(esquemaAsiento).optional(),
});
export type CuerpoContable = z.infer<typeof esquemaCuerpoContable>;

// CrearDocumentoMovimientoInventarioPojo. Obligatorios: idInventario, unidadMedida, cantidad, valorUnitario,
// idBodega e idCentroCosto. En la especificación la lista se llama `reglones`.
export const esquemaRenglon = z.object({
  idInventario: id,
  unidadMedida: z.string().min(1),
  cantidad: z.number().positive(),
  valorUnitario: monto,
  idBodega: id,
  idCentroCosto: id,
  id: id.optional(),
  valorTotal: monto.optional(),
  concepto: z.string().optional(),
  porDescuento: z.number().optional(),
});

// CrearDocumentoEncabezadoPojo (crearCompra, editarCompra y crearSalidaAlmacen). Obligatorios: documentoTipo, fecha,
// idEmpresa, idFormaPago, idMoneda, idTerceroExterno, idTerceroInterno, prefijo (id) y reglones.
export const esquemaCuerpoEncabezado = z.object({
  documentoTipo: z.string().min(1),
  fecha,
  idEmpresa: id,
  idFormaPago: id,
  idMoneda: id,
  idTerceroExterno: id,
  idTerceroInterno: id,
  prefijo: id,
  reglones: z.array(esquemaRenglon).min(1),
  id: id.optional(),
  numero: z.number().int().positive().optional(),
  concepto: z.string().optional(),
  prefijoExterno: z.string().optional(),
  numeroExterno: z.string().optional(),
  trm: z.number().optional(),
});
export type CuerpoEncabezado = z.infer<typeof esquemaCuerpoEncabezado>;

// Lo que guarda la cola de salida: la operación, con qué se reconoce el envío en World Office y el cuerpo exacto.
// La marca va al inicio del concepto de un documento contable (crearDocContable no acepta número); una compra o
// una salida de almacén se reconoce por prefijoExterno y numeroExterno. Ver docs/contrato-wo.md.
export const esquemaSalida = z.discriminatedUnion("operacion", [
  z.object({ operacion: z.literal("crearDocContable"), codigoDocumento: z.string().min(1), marca: z.string().min(3), cuerpo: esquemaCuerpoContable }),
  // R2: la corrección de una compra que World Office ya causó. No hay salida para crear una compra (prohibición 10).
  z.object({ operacion: z.literal("editarCompra"), codigoDocumento: z.string().min(1), idCompra: id.positive(), cuerpo: esquemaCuerpoEncabezado.extend({ id: id.positive() }) }),
  z.object({ operacion: z.literal("crearSalidaAlmacen"), codigoDocumento: z.string().min(1), prefijoExterno: z.string().min(1), numeroExterno: z.string().min(1), cuerpo: esquemaCuerpoEncabezado }),
  // R5: el documento soporte de un no obligado a facturar, por crearCompra. Nunca con un tipo de compra con factura
  // (prohibición 10): el código no puede ser FC, NCC, NDC, REMC, DREMC ni OC, y el del cuerpo es el mismo.
  z.object({ operacion: z.literal("crearDocumentoSoporte"), codigoDocumento: z.string().min(1), prefijoExterno: z.string().min(1), numeroExterno: z.string().min(1), cuerpo: esquemaCuerpoEncabezado })
    .refine((s) => !(TIPOS_DE_COMPRA_CON_FACTURA as readonly string[]).includes(s.codigoDocumento) && s.cuerpo.documentoTipo === s.codigoDocumento, { message: "Un documento soporte no sale con un tipo de compra con factura electrónica." }),
]);
export type Salida = z.infer<typeof esquemaSalida>;

// CrearTerceroAPIPojo, con sus doce obligatorios.
export const esquemaTercero = z.object({
  identificacion: z.string().min(1),
  idTerceroTipoIdentificacion: id,
  primerNombre: z.string().min(1),
  idCiudad: id,
  idClasificacionImpuestos: id,
  idTerceroTipoContribuyente: id,
  idTerceroTipos: z.array(id).min(1),
  responsabilidadFiscal: z.array(id),
  direccion: z.string().min(1),
  telefono: z.string().min(1),
  email: z.string().min(3),
  plazoDias: z.number().int().nonnegative(),
});
export type TerceroWo = z.infer<typeof esquemaTercero>;

// ---------------------------------------------------------------------------------------------
// Listados: PaginacionWo y FiltroWo
// ---------------------------------------------------------------------------------------------

export const TIPOS_DE_FILTRO = ["IGUAL", "CONTIENE", "MENOR_QUE", "MAYOR_QUE", "EMPIEZA_CON", "MAYOR_O_IGUAL", "MENOR_O_IGUAL", "TERMINA_CON", "ENTRE", "IS_NULL", "LENGTH", "DIFERENTE", "IS_NOT_NULL", "LENGTH_IGUAL", "NO_EMPIEZA_CON"] as const;

export const esquemaFiltro = z.object({
  atributo: z.string().min(1),
  valor: z.string().optional(),
  valor2: z.string().optional(),
  valores: z.array(z.string()).optional(),
  tipoFiltro: z.enum(TIPOS_DE_FILTRO),
  tipoDato: z.enum(["STRING", "BOOLEAN", "NUMERIC", "FECHA", "LONG", "LISTA", "IN", "NOT_IN", "ENUM", "ENTIDAD", "ARRAY_INT"]),
  operador: z.enum(["AND", "OR"]).optional(),
  clase: z.string().optional(),
  subGrupo: z.string().optional(),
});
export type FiltroWo = z.infer<typeof esquemaFiltro>;

export const esquemaPaginacion = z.object({
  columnaOrdenar: z.string().optional(),
  pagina: z.number().int().nonnegative(),
  registrosPorPagina: z.number().int().positive(),
  orden: z.enum(["ASC", "DESC"]).optional(),
  registroInicial: z.number().int().nonnegative().optional(),
  canal: z.enum(["WEB", "MOBILE", "POS", "API", "MCP"]).optional(),
  filtros: z.array(esquemaFiltro),
});
export type PaginacionWo = z.infer<typeof esquemaPaginacion>;

// ---------------------------------------------------------------------------------------------
// Respuestas
// ---------------------------------------------------------------------------------------------

// ResponseAPI: { status, userMessage, developerMessage, errorCode, moreInfo, data }. Que el código de negocio
// llegue en errorCode es SUPUESTO.
export const esquemaRespuesta = z.object({
  status: z.string(),
  userMessage: z.string().nullish(),
  errorCode: z.string().nullish(),
  data: z.unknown().optional(),
});

// La data de una creación: DocumentoEncabezadoPOJO o ListaDocumentoEncabezadoPojo. Ambos traen id y número.
export const esquemaCreado = z.object({ id: z.number().int(), numero: z.number().int().nullish() }).passthrough();

// ResponsePagAPI: data es una página de Spring.
export const esquemaPagina = esquemaRespuesta.extend({
  data: z.object({
    content: z.array(z.record(z.string(), z.unknown())),
    totalElements: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
    number: z.number().int().nonnegative(),
    size: z.number().int().nonnegative(),
  }).passthrough(),
});

// ProblemDetail: { type, title, status, detail, instance }.
export const esquemaProblema = z.object({ title: z.string().nullish(), status: z.number().int(), detail: z.string().nullish() }).passthrough();

// Lo que la plataforma compara de un documento al consultarlo por id (B9, divergencia). Ver nucleo/divergencia.ts.
export interface DocumentoEnWo {
  id: string;
  numero: number | null;
  fecha: string;
  concepto: string;
  datos: Record<string, unknown>;
}
