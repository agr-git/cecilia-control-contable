// Mapa de rutas del conector: el único archivo donde vive una ruta de World Office.
// Desde R1 todas salen de la especificación OpenAPI real (docs/wo/openapi.json, copia del 21/11/2026), con su
// método: «verificado en la especificación». Lo que cada ruta hace con un filtro o un duplicado sigue rotulado
// en docs/contrato-wo.md. tests/contrato-wo.test.ts comprueba que ninguna ruta de aquí falte en el OpenAPI.
// La dirección base no está aquí: sale de WO_API_BASE_URL.

export type Metodo = "GET" | "POST" | "PUT";

export interface Ruta {
  metodo: Metodo;
  ruta: string; // con {id} o {identificacion} donde la especificación lleva un parámetro de ruta
}

export const RUTAS = {
  // Documentos contables: nómina (NO), ICA, datáfonos, reverso (NC) y egresos (CE). Verificado en la especificación.
  crearDocContable: { metodo: "POST", ruta: "/api/v1/contabilidad/crearDocContable" },
  listarDocContable: { metodo: "POST", ruta: "/api/v1/contabilidad/listarDocContable" }, // tipo obligatorio; el filtro por concepto es supuesto
  consultarDocContable: { metodo: "GET", ruta: "/api/v1/contabilidad/consultar/{id}" },
  // R33: los asientos de un documento contable (solo RC, CE y NC). Solo lectura: lo que causó la conciliación de World Office.
  consultarAsientos: { metodo: "POST", ruta: "/api/v1/contabilidad/asientos/{documentoId}" },
  // Compras: solo leer y corregir. Desde R2 no hay operación para crear una compra con factura electrónica
  // (prohibición 10, decisión 0005: las FC las causa World Office desde la DIAN).
  // R5: el documento soporte de un no obligado a facturar sí lo crea la plataforma, por crearCompra con su propio tipo
  // (SUPUESTO: el código no está entre los de compras de la especificación; vive en el parámetro
  // soportes.codigo_documento_soporte). Es la única operación que usa esa ruta, y la cola no la acepta con un tipo de
  // compra (FC, NCC, NDC, REMC, DREMC, OC): lo comprueba tests/contrato-wo.test.ts.
  crearDocumentoSoporte: { metodo: "POST", ruta: "/api/v1/compra/crearCompra" },
  editarCompra: { metodo: "PUT", ruta: "/api/v1/compra/editarCompra" },
  listarDocumentoCompra: { metodo: "POST", ruta: "/api/v1/compra/listarDocumentoCompra" }, // tipo obligatorio
  getComprasId: { metodo: "GET", ruta: "/api/v1/compra/getComprasId/{id}" },
  // Salida de almacén: el faltante de un conteo. Verificado en la especificación; que sirva para eso es supuesto.
  crearSalidaAlmacen: { metodo: "POST", ruta: "/api/v1/inventarios/crearSalidaAlmacen" },
  listarDocumentoSalidaAlmacen: { metodo: "POST", ruta: "/api/v1/inventarios/listarDocumentoSalidaAlmacen" },
  getDocumentoSalidaAlmacenId: { metodo: "GET", ruta: "/api/v1/inventarios/getDocumentoSalidaAlmacenId/{id}" },
  // R8: existencia de un producto por bodega. La ruta está en la especificación; la forma de la respuesta, no (supuesto).
  existenciasPorBodega: { metodo: "GET", ruta: "/api/v1/inventarios/{id}/existencias/bodega" },
  // Ventas: solo lectura (R6). Verificado en la especificación.
  listarDocumentoVenta: { metodo: "POST", ruta: "/api/v1/documentos/listarDocumentoVenta" },
  getDocumentoId: { metodo: "GET", ruta: "/api/v1/documentos/getDocumentoId/{id}" },
  getRenglonesByDocumentoEncabezado: { metodo: "POST", ruta: "/api/v1/documentos/getRenglonesByDocumentoEncabezado/{id}" },
  // Catálogos. Verificado en la especificación.
  listarTerceros: { metodo: "POST", ruta: "/api/v1/terceros/listarTerceros" },
  terceroPorIdentificacion: { metodo: "GET", ruta: "/api/v1/terceros/identificacion/{identificacion}" },
  crearTercero: { metodo: "POST", ruta: "/api/v1/terceros/crearTercero" },
  listarCentroCosto: { metodo: "POST", ruta: "/api/v1/centrosDeCosto/listarCentroCosto" },
  listarBodega: { metodo: "POST", ruta: "/api/v1/bodegas/listarBodega" },
  listarCuentaContable: { metodo: "POST", ruta: "/api/v1/cuentasContables/listarCuentaContable" },
  listarPrefijoDocumento: { metodo: "POST", ruta: "/api/v1/documentosTipos/listarPrefijoDocumento" },
} as const satisfies Record<string, Ruta>;

export type Operacion = keyof typeof RUTAS;

export type OperacionDeEscritura = "crearDocContable" | "editarCompra" | "crearSalidaAlmacen" | "crearDocumentoSoporte";

// Familia de cada escritura: con qué listado se busca un envío sin confirmar y con qué consulta por id se revisa.
export type Familia = "contable" | "compra" | "salida_almacen";

// Los tipos de compra de la especificación (listarDocumentoCompra): ninguno sale como documento soporte.
export const TIPOS_DE_COMPRA_CON_FACTURA = ["FC", "NCC", "NDC", "REMC", "DREMC", "OC"] as const;

export const FAMILIA_DE: Record<OperacionDeEscritura, { familia: Familia; listar: Operacion; porId: Operacion }> = {
  crearDocContable: { familia: "contable", listar: "listarDocContable", porId: "consultarDocContable" },
  editarCompra: { familia: "compra", listar: "listarDocumentoCompra", porId: "getComprasId" },
  crearDocumentoSoporte: { familia: "compra", listar: "listarDocumentoCompra", porId: "getComprasId" },
  crearSalidaAlmacen: { familia: "salida_almacen", listar: "listarDocumentoSalidaAlmacen", porId: "getDocumentoSalidaAlmacenId" },
};

// Cómo sale cada tipo interno de la plataforma. Los tipos de la base (CC, NB, AI) se quedan como códigos internos;
// la traducción vive solo aquí (tasks/r1-contrato-real-y-tope.md).
//   CE → crearDocContable con CE.
//   CC → crearDocContable con NC (datáfonos, ICA, reverso) o con NO si es de nómina.
//   NB → sin operación: el gasto bancario lo causa la conciliación de World Office (decisión 0005, f).
//   AI → crearSalidaAlmacen con SA, solo el faltante (R35: un SA por sede y conteo, un renglón por producto). Un
//        sobrante no tiene ruta de entrada: queda «Por digitar en World Office», sin cupo (D131 [S]).
//   FC y NC de compra → editarCompra con FC y NCC: solo la corrección de una compra que World Office ya causó (R2).
//   DS → crearDocumentoSoporte con el código del parámetro (R5). Sin código, o con uno de compra, no sale.
export interface Traduccion {
  operacion: OperacionDeEscritura;
  codigoDocumento: string;
}

export const esCodigoDeSoporte = (codigo: string | undefined): codigo is string =>
  typeof codigo === "string" && /^[A-Z0-9]{1,6}$/.test(codigo) && !(TIPOS_DE_COMPRA_CON_FACTURA as readonly string[]).includes(codigo);

export function traducir(tipo: string, contexto: { modulo?: string; faltante?: boolean; codigoSoporte?: string; prestacion?: boolean } = {}): Traduccion | null {
  switch (tipo) {
    case "DS":
      return esCodigoDeSoporte(contexto.codigoSoporte) ? { operacion: "crearDocumentoSoporte", codigoDocumento: contexto.codigoSoporte } : null;
    case "CE":
      return { operacion: "crearDocContable", codigoDocumento: "CE" };
    case "CC":
      // R38 (D120 [S]): la liquidación de las prestaciones sale como nota contable, no como la nómina del mes.
      return { operacion: "crearDocContable", codigoDocumento: contexto.modulo === "nomina" && !contexto.prestacion ? "NO" : "NC" };
    case "FC":
      return { operacion: "editarCompra", codigoDocumento: "FC" };
    case "NC":
      return { operacion: "editarCompra", codigoDocumento: "NCC" };
    case "AI":
      return contexto.faltante === false ? null : { operacion: "crearSalidaAlmacen", codigoDocumento: "SA" };
    default:
      return null; // NB y cualquier otro: no sale por la API
  }
}

// Ruta con sus parámetros puestos.
export function rutaCon(operacion: Operacion, parametros: Record<string, string | number> = {}): string {
  return RUTAS[operacion].ruta.replace(/\{(\w+)\}/g, (_, nombre: string) => encodeURIComponent(String(parametros[nombre] ?? "")));
}
