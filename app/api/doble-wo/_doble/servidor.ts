// Servidor doble de World Office. Desde R1 copia las rutas, los cuerpos y las respuestas de la especificación
// OpenAPI real (docs/wo/openapi.json; docs/contrato-wo.md). Lo que la especificación no dice va rotulado como
// SUPUESTO aquí y en el contrato: en qué campo llega el código de negocio, qué cuenta contra el tope, cómo se
// detecta un duplicado. Las rutas que solo existen en el doble empiezan por /demo/ y lo dicen.
// Reglas: exige `Authorization: WO <token>`, valida los obligatorios, consulta su propio catálogo por id, guarda en
// sus propias tablas y nunca registra el token. No comparte código con el conector: sus esquemas se escriben aquí
// otra vez, a propósito, para que un error de interpretación no pase las pruebas en los dos lados.
import { z } from "zod";

export type Familia = "contable" | "compra" | "salida_almacen";

export interface CompraDian {
  id: number;
  estado: "causada" | "error_al_crear";
  fecha: string;
  numero: number;
  prefijo: string;
  idTerceroExterno: number;
  valorTotal: number;
  concepto: string;
  cufe: string;
  // R2: la numeración del proveedor y los renglones, como los dejó la causación (CrearDocumentoMovimientoInventarioPojo).
  tipo: "FC" | "NCC";
  prefijoExterno: string;
  numeroExterno: string;
  reglones: RenglonDelDoble[];
  facturaQueCorrige?: string | null; // en una NCC (supuesto: World Office la guarda en docAsociado)
  idFormaPago?: number; // R3: crédito o contado
}

export interface RenglonDelDoble {
  id: number;
  idInventario: number;
  unidadMedida: string;
  cantidad: number;
  valorUnitario: number;
  valorTotal: number;
  idBodega: number;
  idCentroCosto: number;
  concepto?: string;
  paraLlevar?: number; // R24 [S]: solo en las ventas del POS; la especificación no lo trae
}

export interface CatalogoDelDoble {
  empresas: number[];
  terceros: { id: number; identificacion: string; nombre: string }[];
  cuentas: { id: number; codigo: string }[];
  centrosCosto: { id: number; codigo: string }[];
  bodegas: { id: number; codigo: string }[];
  // R8: existencias: la de cada bodega, en la unidad del producto (texto decimal: «14.9»). Solo para Centro y Cable.
  productos: { id: number; codigo: string; unidad: string; existencias?: { bodega: string; cantidad: string }[] }[];
  prefijos: { id: number; codigo: string }[];
  formasPago: { id: number; codigo: string }[];
  comprasDian: CompraDian[];
  ventasPos?: VentaDelDoble[];
  // R25: los documentos contables que World Office causó solo (los gastos bancarios de su conciliación) [S].
  contablesCausados?: ContableCausado[];
}

// R25 · Un documento contable que World Office causó por sí mismo, sin la API: los gastos bancarios que causa su
// conciliación del extracto (decisión 0005 §a). Lo lista la ruta real listarDocContable, como generado por World
// Office (modoGeneracionDocumento AUTOMATICO, supuesto) y con sus asientos en el cuerpo, como los que llegan por la API.
// `conciliado` son las líneas del extracto que World Office concilió: la especificación no tiene ruta para eso, y
// solo /demo/conciliacionBancaria lo muestra.
export interface ContableCausado {
  id: number;
  tipo: string;
  fecha: string;
  numero: number;
  prefijo: string;
  idTercero: number;
  valorTotal: number;
  concepto: string;
  asientos: unknown[];
  conciliado: { fecha: string; descripcion: string; valor: number }[];
  // R30: MANUAL si lo registró una persona en World Office (el egreso que la plataforma no debe proponer otra vez).
  // Sin él, AUTOMATICO: lo causó la conciliación de World Office.
  modo?: "AUTOMATICO" | "MANUAL";
}

// R6: una venta de World Office POS. La plataforma solo la lee: el doble no tiene ninguna ruta para crearla.
// SUPUESTOS: su código de documento (el del parámetro ventas.codigo_documento_pos), la propina como un renglón del
// producto PROPINA y que el valor total traiga el impuesto al consumo por encima de los renglones.
export interface VentaDelDoble {
  id: number;
  tipo: string;
  fecha: string;
  numero: number;
  prefijo: string;
  terminal: string;
  idFormaPago: number | null;
  valorTotal: number;
  reglones: RenglonDelDoble[];
}

// Un documento como lo guarda el doble. Las compras causadas desde la DIAN vienen con modo AUTOMATICO.
export interface Registro {
  id: number;
  familia: Familia;
  tipo: string;
  numero: number;
  prefijo: string;
  fecha: string;
  concepto: string;
  idTercero: number;
  prefijoExterno: string | null;
  numeroExterno: string | null;
  valorTotal: number;
  modo: "API" | "AUTOMATICO" | "MANUAL"; // R30: MANUAL, lo que una persona registró en World Office
  creado: string;
  modificado: string;
  cufe: string | null;
  cuerpo: unknown;
}

export type RegistroNuevo = Omit<Registro, "id" | "numero" | "creado" | "modificado"> & { numero?: number };

// Una falla de red inyectada (B9). Solo la arman las pruebas: en memoria, desde el almacén en memoria; en la
// base, con la conexión de migraciones, en la tabla de fallas del esquema del doble. Ninguna ruta del doble ni
// de la aplicación la arma. Cada falla se usa una sola vez.
export interface Falla {
  tipo: "tiempo_agotado" | "corte" | "ilegible";
  guardar: boolean;
  demora_ms: number;
  en?: "crear" | "consultar";
}

// Dónde guarda el doble. En la aplicación, el esquema doble_wo de la base; en las pruebas sin base, la memoria.
export interface Almacen {
  catalogo(): Promise<Omit<CatalogoDelDoble, "comprasDian" | "ventasPos">>;
  // R6: las ventas de World Office POS.
  ventas(): Promise<VentaDelDoble[]>;
  venta(id: number): Promise<VentaDelDoble | null>;
  // Lo que listan las rutas reales: lo creado por la API y las compras ya causadas. Nunca «Error al crear».
  registros(familia: Familia): Promise<Registro[]>;
  // null si es una compra con el mismo tercero, prefijoExterno y numeroExterno (DUPLICATE_KEY).
  guardar(nuevo: RegistroNuevo): Promise<Registro | null>;
  editar(familia: Familia, id: number, cambios: { concepto?: string; fecha?: string; cuerpo?: unknown }): Promise<boolean>;
  borrar(familia: Familia, id: number): Promise<boolean>;
  // Solo /demo/reprocesarDian: una compra en «Error al crear» pasa a causada.
  reprocesarDian(id: number): Promise<boolean>;
  // Solo /demo/conciliacionBancaria (R25): las líneas del extracto que World Office concilió, con su documento.
  conciliacionBancaria(): Promise<{ documentoId: number; fecha: string; descripcion: string; valor: number }[]>;
  crearTercero(tercero: { identificacion: string; nombre: string }): Promise<number | null>;
  tomarFalla(en: "crear" | "consultar"): Promise<Falla | null>;
  // Cuenta una escritura del mes (hora de Bogotá) contra el tope. false: no queda cupo.
  escribir(idEmpresa: number): Promise<boolean>;
}

// El tope de World Office: 100 documentos procesados al mes (verificado en la documentación pública). Qué cuenta
// es SUPUESTO: el doble cuenta crear y editar aceptados; las lecturas y los rechazos no.
export const TOPE_DEL_DOBLE = 100;

const PREFIJO_DE_RUTA = "/api/doble-wo";

// Las rutas que atiende el doble. Fuera de /demo/, todas están en el OpenAPI con su método
// (tests/contrato-wo.test.ts lo comprueba leyendo la especificación).
export const RUTAS_DEL_DOBLE = [
  { metodo: "POST", ruta: "/api/v1/contabilidad/crearDocContable" },
  { metodo: "POST", ruta: "/api/v1/contabilidad/listarDocContable" },
  { metodo: "GET", ruta: "/api/v1/contabilidad/consultar/{id}" },
  // R33: los asientos de un documento contable (solo RC, CE y NC, según la especificación). Con ella la plataforma lee
  // lo que causó la conciliación de World Office.
  { metodo: "POST", ruta: "/api/v1/contabilidad/asientos/{documentoId}" },
  { metodo: "POST", ruta: "/api/v1/compra/crearCompra" },
  { metodo: "PUT", ruta: "/api/v1/compra/editarCompra" },
  { metodo: "POST", ruta: "/api/v1/compra/listarDocumentoCompra" },
  { metodo: "GET", ruta: "/api/v1/compra/getComprasId/{id}" },
  { metodo: "POST", ruta: "/api/v1/inventarios/crearSalidaAlmacen" },
  { metodo: "POST", ruta: "/api/v1/inventarios/listarDocumentoSalidaAlmacen" },
  { metodo: "GET", ruta: "/api/v1/inventarios/getDocumentoSalidaAlmacenId/{id}" },
  // R8: la existencia de un producto por bodega, para el conteo de una sede con World Office POS.
  { metodo: "GET", ruta: "/api/v1/inventarios/{id}/existencias/bodega" },
  { metodo: "POST", ruta: "/api/v1/documentos/listarDocumentoVenta" },
  { metodo: "GET", ruta: "/api/v1/documentos/getDocumentoId/{id}" },
  // Está en Ventas; que sirva para los renglones de una compra es SUPUESTO (docs/contrato-wo.md). R2 lo usa así.
  { metodo: "POST", ruta: "/api/v1/documentos/getRenglonesByDocumentoEncabezado/{id}" },
  { metodo: "POST", ruta: "/api/v1/terceros/listarTerceros" },
  { metodo: "GET", ruta: "/api/v1/terceros/identificacion/{identificacion}" },
  { metodo: "POST", ruta: "/api/v1/terceros/crearTercero" },
  { metodo: "POST", ruta: "/api/v1/centrosDeCosto/listarCentroCosto" },
  { metodo: "POST", ruta: "/api/v1/bodegas/listarBodega" },
  { metodo: "POST", ruta: "/api/v1/cuentasContables/listarCuentaContable" },
  { metodo: "POST", ruta: "/api/v1/documentosTipos/listarPrefijoDocumento" },
  // Solo del doble: simula que una persona editó o borró un documento a mano en World Office (B9).
  { metodo: "POST", ruta: "/demo/editarDocumento" },
  // Solo del doble: simula que una persona reprocesó en World Office una factura en «Error al crear» (R1).
  { metodo: "POST", ruta: "/demo/reprocesarDian" },
  // Solo del doble (R25): qué líneas del extracto concilió World Office. La especificación no lo expone (supuesto).
  { metodo: "POST", ruta: "/demo/conciliacionBancaria" },
] as const;

// Tipos que admite cada listado y cada creación (verificado en la especificación, descripción de cada ruta).
const TIPOS: Record<Familia | "venta", readonly string[]> = {
  contable: ["RC", "NC", "CE", "CV", "NO", "DP"],
  // R5: «DS», el documento soporte, es SUPUESTO: no está entre los tipos de compra de la especificación. El doble lo
  // admite en crearCompra y en el listado con el mismo código que el parámetro soportes.codigo_documento_soporte.
  compra: ["FC", "NCC", "NDC", "REMC", "DREMC", "OC", "DS"],
  salida_almacen: ["SA"],
  venta: ["FV", "NDV", "NCV", "CZ", "REM", "PD"],
};

// Los tipos cuyos asientos da contabilidad/asientos/{documentoId} (verificado en la especificación, su descripción).
const TIPOS_CON_ASIENTOS: readonly string[] = ["RC", "CE", "NC"];

// ---------------------------------------------------------------------------------------------
// Esquemas propios del doble (no se importan del conector)
// ---------------------------------------------------------------------------------------------

const entero = z.number().int().nonnegative();
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const asiento = z.object({
  cuentaContableId: entero,
  valorDebito: z.number().nonnegative(),
  valorCredito: z.number().nonnegative(),
  fechaVencimiento: z.string(),
  formaPago: z.object({ formaPagoId: entero.optional(), numeroDocumento: z.string().optional(), fechaVencimiento: z.string().optional(), terceroId: entero.optional() }),
  terceroId: entero.optional(),
  centroCostosId: entero.optional(),
  concepto: z.string().optional(),
});

const documentoContable = z.object({
  documentoTipo: z.string().min(1),
  fecha: z.string(),
  empresaId: entero,
  terceroId: entero,
  prefijoId: entero.optional(),
  concepto: z.string().optional(),
  asientos: z.array(asiento).optional(),
});

const renglon = z.object({
  id: entero.optional(),
  idInventario: entero,
  unidadMedida: z.string().min(1),
  cantidad: z.number().positive(),
  valorUnitario: z.number().nonnegative(),
  valorTotal: z.number().nonnegative().optional(),
  idBodega: entero,
  idCentroCosto: entero,
  concepto: z.string().optional(),
});

const encabezado = z.object({
  id: entero.optional(),
  numero: z.number().int().positive().optional(),
  documentoTipo: z.string().min(1),
  fecha: z.string(),
  idEmpresa: entero,
  idFormaPago: entero,
  idMoneda: entero,
  idTerceroExterno: entero,
  idTerceroInterno: entero,
  prefijo: entero,
  concepto: z.string().optional(),
  prefijoExterno: z.string().optional(),
  numeroExterno: z.string().optional(),
  reglones: z.array(renglon).min(1),
});

const filtroWo = z.object({ atributo: z.string(), valor: z.string().optional(), valor2: z.string().optional(), tipoFiltro: z.union([z.string(), z.number()]).optional() });
const paginacionWo = z.object({
  pagina: z.number().int().nonnegative().default(0),
  registrosPorPagina: z.number().int().positive().max(1000).default(50),
  filtros: z.array(filtroWo).default([]),
});

const tercero = z.object({
  identificacion: z.string().regex(/^\d{5,15}$/),
  idTerceroTipoIdentificacion: entero,
  primerNombre: z.string().min(1),
  idCiudad: entero,
  idClasificacionImpuestos: entero,
  idTerceroTipoContribuyente: entero,
  idTerceroTipos: z.array(entero).min(1),
  responsabilidadFiscal: z.array(entero),
  direccion: z.string().min(1),
  telefono: z.string().min(1),
  email: z.string().min(3),
  plazoDias: entero,
});

const edicionAMano = z.object({ id: z.number().int().positive(), codigoDocumento: z.string().min(1), accion: z.enum(["editar", "borrar"]) });
const reproceso = z.object({ id: z.number().int().positive() });

// ---------------------------------------------------------------------------------------------
// Respuestas: ResponseAPI, ResponsePagAPI y ProblemDetail
// ---------------------------------------------------------------------------------------------

// Que `status` llegue como el nombre de la constante de Spring («CREATED») es SUPUESTO.
const NOMBRE_DEL_ESTADO: Record<number, string> = { 200: "OK", 201: "CREATED", 202: "ACCEPTED", 400: "BAD_REQUEST", 401: "UNAUTHORIZED", 404: "NOT_FOUND", 405: "METHOD_NOT_ALLOWED", 409: "CONFLICT", 500: "INTERNAL_SERVER_ERROR", 504: "GATEWAY_TIMEOUT" };

const json = (estado: number, cuerpo: unknown): Response => Response.json(cuerpo, { status: estado });
const exito = (estado: number, data: unknown, mensaje = "Operación exitosa"): Response =>
  json(estado, { status: NOMBRE_DEL_ESTADO[estado] ?? String(estado), userMessage: mensaje, developerMessage: null, errorCode: null, moreInfo: null, data });
// Un rechazo de negocio. Que el código llegue en errorCode, y con qué estado HTTP, es SUPUESTO.
const negocio = (codigo: string, mensaje: string, estado = 400): Response =>
  json(estado, { status: NOMBRE_DEL_ESTADO[estado] ?? String(estado), userMessage: mensaje, developerMessage: null, errorCode: codigo, moreInfo: null, data: null });
const problema = (detalle: string, instancia: string, estado = 400): Response =>
  json(estado, { type: "about:blank", title: estado === 409 ? "Conflict" : "Bad Request", status: estado, detail: detalle, instance: instancia });
const pagina = (filas: unknown[], numero: number, tamano: number): Response => {
  const content = filas.slice(numero * tamano, numero * tamano + tamano);
  const totalPages = Math.ceil(filas.length / tamano);
  return exito(200, { content, totalElements: filas.length, totalPages, number: numero, size: tamano, numberOfElements: content.length, first: numero === 0, last: numero + 1 >= totalPages, empty: content.length === 0 });
};

const dormir = (ms: number): Promise<void> => new Promise((resolver) => setTimeout(resolver, ms));

// Aplica una falla armada. `normal` es lo que el doble habría respondido; con `guardar`, corre antes de fallar
// (el documento queda guardado), y sin él no corre (no se guarda nada).
async function conFalla(falla: Falla, normal: () => Promise<Response>): Promise<Response> {
  const respuesta = falla.guardar ? await normal() : null;
  if (falla.tipo === "tiempo_agotado") {
    await dormir(Math.max(0, Math.min(falla.demora_ms, 120_000)));
    return respuesta ?? negocio("TIEMPO_AGOTADO", "El doble no respondió a tiempo.", 504);
  }
  if (falla.tipo === "ilegible") return new Response("<html><body>502 Bad Gateway</body></html>", { status: 502, headers: { "content-type": "text/html" } });
  // Corte a mitad de respuesta: empieza un JSON y la conexión se rompe.
  const flujo = new ReadableStream<Uint8Array>({
    start(control) {
      control.enqueue(new TextEncoder().encode('{"status":"CREATED","da'));
      control.error(new Error("corte a mitad de respuesta"));
    },
  });
  return new Response(flujo, { status: 201, headers: { "content-type": "application/json" } });
}

function fechaValida(fecha: string): boolean {
  if (!dia.safeParse(fecha).success) return false;
  const ms = Date.parse(`${fecha}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === fecha;
}

// Compara sin revelar por el tiempo de respuesta cuánto del token coincide.
function mismoTexto(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diferencia = 0;
  for (let k = 0; k < a.length; k += 1) diferencia |= a.charCodeAt(k) ^ b.charCodeAt(k);
  return diferencia === 0;
}

const centavosDe = (pesos: number): number => Math.round(pesos * 100);

// ---------------------------------------------------------------------------------------------
// Formas de lectura: ListaDocumentoEncabezadoPojo (fila de listado) y DocumentoEncabezadoPOJO (por id)
// ---------------------------------------------------------------------------------------------

type Catalogo = Omit<CatalogoDelDoble, "comprasDian" | "ventasPos">;

// La forma de pago del documento (R3): la del cuerpo con que se creó o se causó. Sin ella, null.
function formaPagoDe(r: Registro, catalogo: Catalogo): { id: number; codigo: string } | null {
  const id = Number(((r.cuerpo ?? {}) as { idFormaPago?: unknown }).idFormaPago);
  return catalogo.formasPago.find((f) => f.id === id) ?? null;
}

function filaDe(r: Registro, catalogo: Catalogo): Record<string, unknown> {
  const t = catalogo.terceros.find((x) => x.id === r.idTercero);
  const forma = formaPagoDe(r, catalogo);
  return {
    id: r.id, prefijo: r.prefijo, idPrefijo: catalogo.prefijos.find((p) => p.codigo === r.prefijo)?.id ?? null, numero: r.numero, fecha: r.fecha,
    empresa: "Empresa del demo", idEmpresa: 1, terceroExterno: t?.nombre ?? null, idTerceroExterno: r.idTercero,
    formaPago: forma?.codigo ?? null, idFormaPago: forma?.id ?? null,
    concepto: r.concepto, senContabilizado: true, senCuadrado: true, senAnulado: false, senPresentadoElectronicamente: r.cufe !== null,
    modoGeneracionDocumento: r.modo, prefijoExterno: r.prefijoExterno, numeroExterno: r.numeroExterno, codigoMoneda: "COP",
    valorTotal: r.valorTotal, fechaCreacion: r.creado, fechaModificacion: r.modificado, creadoPor: r.modo === "AUTOMATICO" ? (r.familia === "compra" ? "DIAN" : "CONCILIACION") : r.modo === "MANUAL" ? "USUARIO" : "API",
  };
}

function encabezadoDe(r: Registro, catalogo: Catalogo): Record<string, unknown> {
  const t = catalogo.terceros.find((x) => x.id === r.idTercero);
  const forma = formaPagoDe(r, catalogo);
  return {
    // FormaPagoPojo (verificado en la especificación). SUPUESTO: que el código de la forma de pago diga si es de contado.
    formaPago: forma ? { id: forma.id, codigo: forma.codigo } : null,
    id: r.id, fecha: `${r.fecha}T00:00:00`, numero: r.numero, prefijo: { id: catalogo.prefijos.find((p) => p.codigo === r.prefijo)?.id ?? null, prefijo: r.prefijo },
    documentoTipo: { codigoDocumento: r.tipo }, concepto: r.concepto, senContabilizado: true, numeroExterno: r.numeroExterno, prefijoExterno: r.prefijoExterno,
    terceroExterno: t ? { id: t.id, identificacion: t.identificacion, nombreCompleto: t.nombre } : null,
    // SUPUESTO: en una nota crédito causada desde la DIAN, docAsociado trae la factura que corrige.
    docAsociado: r.cufe ? { cufe: r.cufe, numeroDocumento: ((r.cuerpo ?? {}) as { facturaQueCorrige?: unknown }).facturaQueCorrige ?? null } : null, tieneRenglones: r.familia !== "contable", documentoEncabezadosEstados: [],
  };
}

// Un filtro de PaginacionWo sobre una fila. Que World Office filtre por estos campos es SUPUESTO; el doble sí lo hace.
function cumple(fila: Record<string, unknown>, tipo: string, f: z.infer<typeof filtroWo>): boolean {
  const valor = f.atributo === "documentoTipo.codigoDocumento" ? tipo : fila[f.atributo];
  const texto = valor === null || valor === undefined ? "" : String(valor);
  const buscado = f.valor ?? "";
  switch (f.tipoFiltro ?? "IGUAL") {
    case "CONTIENE":
    case 1:
      return texto.includes(buscado);
    case "EMPIEZA_CON":
    case 4:
      return texto.startsWith(buscado);
    case "ENTRE":
    case 8:
      return texto >= buscado && texto <= (f.valor2 ?? buscado);
    case "DIFERENTE":
      return texto !== buscado;
    default:
      return texto === buscado;
  }
}

// ---------------------------------------------------------------------------------------------
// El manejador
// ---------------------------------------------------------------------------------------------

export async function atender(peticion: Request, almacen: Almacen, tokenEsperado: string | undefined): Promise<Response> {
  // 1. Token con el prefijo WO. Sin token configurado en el servidor, nadie entra. Sin token: 401 (supuesto).
  const autorizacion = peticion.headers.get("authorization") ?? "";
  const presentado = autorizacion.startsWith("WO ") ? autorizacion.slice(3).trim() : "";
  if (!tokenEsperado || presentado === "" || !mismoTexto(presentado, tokenEsperado)) {
    return negocio("NO_AUTORIZADO", "Falta el token o no es válido. Se espera el encabezado Authorization con el prefijo WO.", 401);
  }

  const camino = new URL(peticion.url).pathname;
  const corte = camino.indexOf(PREFIJO_DE_RUTA);
  const ruta = (corte >= 0 ? camino.slice(corte + PREFIJO_DE_RUTA.length) : camino).replace(/\/+$/, "");
  const metodo = peticion.method.toUpperCase();

  // Qué ruta del doble es, con sus parámetros.
  let parametro = "";
  const conocida = RUTAS_DEL_DOBLE.find((r) => {
    const patron = new RegExp(`^${r.ruta.replace(/\{\w+\}/g, "([^/]+)")}$`);
    const m = patron.exec(ruta);
    if (m) parametro = decodeURIComponent(m[1] ?? "");
    return m !== null;
  });
  if (!conocida) return negocio("RUTA_NO_EXISTE", "El doble no implementa esa operación.", 404);
  if (conocida.metodo !== metodo) return negocio("METODO_NO_ADMITIDO", `Esa operación se pide con ${conocida.metodo}.`, 405);

  let cuerpo: unknown = null;
  if (metodo !== "GET") {
    try {
      cuerpo = await peticion.json();
    } catch {
      return problema("El cuerpo no es JSON.", ruta);
    }
  }
  const catalogo = await almacen.catalogo();

  // --- Lecturas por id ---
  if (metodo === "GET") {
    if (conocida.ruta === "/api/v1/terceros/identificacion/{identificacion}") {
      const t = catalogo.terceros.find((x) => x.identificacion === parametro);
      return t ? exito(202, { id: t.id, identificacion: t.identificacion, nombreCompleto: t.nombre, senActivo: true }) : negocio("TERCERO_ERRADO", "No existe un tercero con esa identificación.", 404);
    }
    // R8: la existencia actual de un producto en cada bodega donde la tiene. La ruta y su id son de la especificación;
    // la forma de la respuesta (ResponseAPI genérico) no lo es: SUPUESTO, una lista {bodega: {id, codigo, nombre},
    // existencia} en la unidad del producto. En el doble, la existencia de Centro y Cable la siembra el simulador.
    if (conocida.ruta === "/api/v1/inventarios/{id}/existencias/bodega") {
      const producto = catalogo.productos.find((p) => p.id === Number(parametro));
      if (!producto) return negocio("INVENTARIO_NO_EXISTE", `El producto ${parametro} no existe.`, 404);
      return exito(200, (producto.existencias ?? []).map((e) => {
        const bodega = catalogo.bodegas.find((b) => b.codigo === e.bodega);
        return { bodega: { id: bodega?.id ?? null, codigo: e.bodega, nombre: e.bodega }, existencia: e.cantidad, unidadMedida: { codigo: producto.unidad } };
      }));
    }
    const familia: Familia | null = ruta.startsWith("/api/v1/contabilidad/") ? "contable" : ruta.startsWith("/api/v1/compra/") ? "compra" : ruta.startsWith("/api/v1/inventarios/") ? "salida_almacen" : null;
    // getDocumentoId es de ventas (R6): el encabezado de una venta de World Office POS.
    if (!familia) {
      if (conocida.ruta !== "/api/v1/documentos/getDocumentoId/{id}") return negocio("DOCUMENTO_NO_EXISTE", "No hay un documento con ese id.", 404);
      const buscarVenta = async (): Promise<Response> => {
        const venta = await almacen.venta(Number(parametro));
        if (!venta) return negocio("DOCUMENTO_NO_EXISTE", "No hay un documento con ese id.", 404);
        const forma = catalogo.formasPago.find((f) => f.id === venta.idFormaPago);
        return exito(202, {
          id: venta.id, fecha: `${venta.fecha}T00:00:00`, numero: venta.numero, prefijo: { prefijo: venta.prefijo }, documentoTipo: { codigoDocumento: venta.tipo },
          formaPago: forma ? { id: forma.id, codigo: forma.codigo } : null, concepto: "Venta del punto de venta", senContabilizado: true, tieneRenglones: true, documentoEncabezadosEstados: [],
        });
      };
      const falla = await almacen.tomarFalla("consultar");
      return falla ? conFalla(falla, buscarVenta) : buscarVenta();
    }
    const buscar = async (): Promise<Response> => {
      const hallado = (await almacen.registros(familia)).find((r) => r.id === Number(parametro));
      if (!hallado) return negocio("DOCUMENTO_NO_EXISTE", "No hay un documento con ese id.", 404);
      return exito(familia === "contable" ? 200 : 202, encabezadoDe(hallado, catalogo));
    };
    const falla = await almacen.tomarFalla("consultar");
    return falla ? conFalla(falla, buscar) : buscar();
  }

  // --- Renglones de un documento (R2): los de una compra, con producto, bodega y centro de costo por id ---
  if (conocida.ruta === "/api/v1/documentos/getRenglonesByDocumentoEncabezado/{id}") {
    const leida = paginacionWo.safeParse(cuerpo ?? {});
    if (!leida.success) return problema("Se espera PaginacionWo: pagina, registrosPorPagina y filtros.", ruta);
    const buscar = async (): Promise<Response> => {
      // Los de una compra (R2) o los de una venta de World Office POS (R6).
      const venta = (await almacen.venta(Number(parametro))) ?? undefined;
      const compra = venta ? undefined : (await almacen.registros("compra")).find((r) => r.id === Number(parametro));
      if (!compra && !venta) return negocio("DOCUMENTO_NO_EXISTE", "No hay un documento con ese id.", 404);
      const hallado = { id: compra?.id ?? venta?.id ?? 0, idTercero: compra?.idTercero ?? 0 };
      const reglones = (venta ? venta.reglones : (((compra?.cuerpo ?? {}) as { reglones?: unknown }).reglones ?? [])) as Partial<RenglonDelDoble>[];
      const t = catalogo.terceros.find((x) => x.id === hallado.idTercero);
      const filas = reglones.map((r, k) => {
        const producto = catalogo.productos.find((p) => p.id === r.idInventario);
        const bodega = catalogo.bodegas.find((b) => b.id === r.idBodega);
        const centro = catalogo.centrosCosto.find((c) => c.id === r.idCentroCosto);
        return {
          id: r.id ?? hallado.id * 100 + k, inventario: { id: r.idInventario ?? null, codigo: producto?.codigo ?? null, descripcion: r.concepto ?? producto?.codigo ?? "" },
          inventarioBodega: { id: r.idBodega ?? null, codigo: bodega?.codigo ?? null, nombre: bodega?.codigo ?? null }, unidadMedida: { codigo: r.unidadMedida ?? producto?.unidad ?? "UND" },
          cantidad: r.cantidad ?? 0, valorUnitario: r.valorUnitario ?? 0, valorTotalRenglon: r.valorTotal ?? (r.cantidad ?? 0) * (r.valorUnitario ?? 0), porcentajeDescuento: 0,
          centroCosto: { id: r.idCentroCosto ?? null, codigo: centro?.codigo ?? null, nombre: centro?.codigo ?? null }, tercero: t ? { id: t.id, nombreCompleto: t.nombre } : null, concepto: r.concepto ?? "",
          // R24 [S]: lo que fue para llevar. No está en la especificación; solo el doble lo trae, en las ventas del POS.
          ...(venta && (r.paraLlevar ?? 0) > 0 ? { paraLlevar: r.paraLlevar } : {}),
        };
      });
      return pagina(filas, leida.data.pagina, leida.data.registrosPorPagina);
    };
    const falla = await almacen.tomarFalla("consultar");
    return falla ? conFalla(falla, buscar) : buscar();
  }

  // --- Asientos de un documento contable (R33): ResponsePagAPI con la forma de la especificación (operationId
  // listarAsientos). Solo RC, CE y NC: lo creado por crearDocContable y lo que World Office causó solo. ---
  if (conocida.ruta === "/api/v1/contabilidad/asientos/{documentoId}") {
    const leida = paginacionWo.safeParse(cuerpo ?? {});
    if (!leida.success) return problema("Se espera PaginacionWo: pagina, registrosPorPagina y filtros.", ruta);
    const buscar = async (): Promise<Response> => {
      const hallado = (await almacen.registros("contable")).find((r) => r.id === Number(parametro) && TIPOS_CON_ASIENTOS.includes(r.tipo));
      if (!hallado) return negocio("DOCUMENTO_NO_EXISTE", "No hay un documento con ese id.", 404);
      const asientos = (((hallado.cuerpo ?? {}) as { asientos?: unknown }).asientos ?? []) as Partial<z.infer<typeof asiento>>[];
      const filas = asientos.map((a, k) => {
        const cuenta = catalogo.cuentas.find((c) => c.id === a.cuentaContableId);
        const centro = catalogo.centrosCosto.find((c) => c.id === a.centroCostosId);
        const t = catalogo.terceros.find((x) => x.id === (a.terceroId ?? hallado.idTercero));
        const debito = a.valorDebito ?? 0;
        const credito = a.valorCredito ?? 0;
        return {
          // SUPUESTO: el id del asiento. El doble no lo guarda; lo arma con el del documento y la posición.
          id: hallado.id * 100 + k, valorDebito: debito, valorCredito: credito, valorDebitoLocal: debito, valorCreditoLocal: credito,
          // SUPUESTO: la moneda local (COP, sin TRM). El catálogo del doble no tiene monedas.
          monedaPojo: { id: 1, codigo: "COP", nombre: "Peso colombiano", separadorDecimales: ",", separadorMiles: ".", cantidadDecimales: 2, simbolo: "$", tieneTRM: false }, trm: 1,
          concepto: a.concepto ?? hallado.concepto, fechaVencimiento: a.fechaVencimiento ?? hallado.fecha,
          // SUPUESTO: sin retención, porque el cuerpo de crearDocContable que guarda el doble no la trae.
          retencionBase: 0, retencionPorcentaje: 0, retencionValorPago: 0,
          // El catálogo del doble no guarda nombres de cuentas ni de centros: el nombre es el código (como en renglones).
          centroCosto: centro ? { id: centro.id, codigo: centro.codigo, nombre: centro.codigo } : null,
          // SUPUESTO: cuentaContableTipo en null; el catálogo del doble no tiene tipos ni naturaleza de cuenta.
          cuentaContable: cuenta ? { id: cuenta.id, codigo: cuenta.codigo, nombre: cuenta.codigo, cuentaContableTipo: null } : { id: a.cuentaContableId ?? null, codigo: null, nombre: null, cuentaContableTipo: null },
          // SUPUESTO: terceroInterno, direccion y los nombres por partes en null; el doble solo tiene el nombre completo.
          terceroInterno: null,
          terceroExterno: t ? { id: t.id, nombreCompleto: t.nombre, primerNombre: null, segundoNombre: null, primerApellido: null, segundoApellido: null } : null,
          direccion: null,
          // SUPUESTO: las banderas en false, salvo senGenerado, que dice si el documento lo generó World Office solo.
          senRetencion: false, abonaA: null, senGenerado: hallado.modo === "AUTOMATICO", filtroTercerosRenglonesCCR: false, vieneDeCruce: false, isRetencionIVA: false,
        };
      });
      return pagina(filas, leida.data.pagina, leida.data.registrosPorPagina);
    };
    const falla = await almacen.tomarFalla("consultar");
    return falla ? conFalla(falla, buscar) : buscar();
  }

  // --- Listados: PaginacionWo, con el tipo obligatorio en las familias de documentos ---
  if (/\/listar/.test(ruta)) {
    const leida = paginacionWo.safeParse(cuerpo ?? {});
    if (!leida.success) return problema("Se espera PaginacionWo: pagina, registrosPorPagina y filtros.", ruta);
    const { pagina: numero, registrosPorPagina, filtros } = leida.data;

    const catalogoListado: Record<string, () => Record<string, unknown>[]> = {
      "/api/v1/terceros/listarTerceros": () => catalogo.terceros.map((t) => ({ id: t.id, identificacion: t.identificacion, nombreCompleto: t.nombre, senActivo: true })),
      "/api/v1/centrosDeCosto/listarCentroCosto": () => catalogo.centrosCosto.map((c) => ({ id: c.id, codigo: c.codigo, nombre: c.codigo, senActivo: true })),
      "/api/v1/bodegas/listarBodega": () => catalogo.bodegas.map((b) => ({ id: b.id, codigo: b.codigo, nombre: b.codigo })),
      "/api/v1/cuentasContables/listarCuentaContable": () => catalogo.cuentas.map((c) => ({ id: c.id, codigo: c.codigo, senActivo: true })),
      "/api/v1/documentosTipos/listarPrefijoDocumento": () => catalogo.prefijos.map((p) => ({ id: p.id, prefijo: p.codigo })),
    };
    const delCatalogo = catalogoListado[ruta];
    if (delCatalogo) return pagina(delCatalogo().filter((f) => filtros.every((x) => cumple(f, "", x))), numero, registrosPorPagina);

    const familia: Familia | "venta" = ruta.includes("DocContable") ? "contable" : ruta.includes("DocumentoCompra") ? "compra" : ruta.includes("SalidaAlmacen") ? "salida_almacen" : "venta";
    const tipo = filtros.find((f) => f.atributo === "documentoTipo.codigoDocumento")?.valor;
    if (!tipo) return problema("El filtro documentoTipo.codigoDocumento es obligatorio.", ruta);
    if (familia === "venta") {
      // R6: las ventas de World Office POS, como filas de ListaDocumentoEncabezadoPojo con su forma de pago y su terminal.
      const listarVentas = async (): Promise<Response> => {
        const filas = (await almacen.ventas())
          .filter((v) => v.tipo === tipo)
          .sort((a, b) => a.id - b.id)
          .map((v) => {
            const forma = catalogo.formasPago.find((f) => f.id === v.idFormaPago);
            return {
              id: v.id, prefijo: v.prefijo, numero: v.numero, fecha: v.fecha, empresa: "Empresa del demo", idEmpresa: 1, terceroExterno: "Consumidor final", idTerceroExterno: null,
              formaPago: forma?.codigo ?? null, idFormaPago: forma?.id ?? null, concepto: "Venta del punto de venta", senContabilizado: true, senCuadrado: true, senAnulado: false,
              senPresentadoElectronicamente: true, modoGeneracionDocumento: "MANUAL", prefijoExterno: null, numeroExterno: null, codigoMoneda: "COP", valorTotal: v.valorTotal,
              fechaCreacion: `${v.fecha}T22:00:00`, fechaModificacion: `${v.fecha}T22:00:00`, creadoPor: "POS", terminal: v.terminal,
            };
          })
          .filter((fila) => filtros.every((f) => cumple(fila, tipo, f)));
        return pagina(filas, numero, registrosPorPagina);
      };
      const falla = await almacen.tomarFalla("consultar");
      return falla ? conFalla(falla, listarVentas) : listarVentas();
    }
    const listar = async (): Promise<Response> => {
      const filas = (await almacen.registros(familia))
        .filter((r) => r.tipo === tipo)
        .sort((a, b) => a.id - b.id)
        .map((r) => ({ r, fila: filaDe(r, catalogo) }))
        .filter(({ r, fila }) => filtros.every((f) => cumple(fila, r.tipo, f)))
        .map(({ fila }) => fila);
      return pagina(filas, numero, registrosPorPagina);
    };
    const falla = await almacen.tomarFalla("consultar");
    return falla ? conFalla(falla, listar) : listar();
  }

  // --- Solo del doble ---
  if (ruta === "/demo/editarDocumento") {
    const edicion = edicionAMano.safeParse(cuerpo);
    if (!edicion.success) return problema("Se espera id, codigoDocumento y accion (editar o borrar).", ruta);
    const { id, codigoDocumento, accion } = edicion.data;
    const familia: Familia = TIPOS.compra.includes(codigoDocumento) ? "compra" : codigoDocumento === "SA" ? "salida_almacen" : "contable";
    const hallado = (await almacen.registros(familia)).find((r) => r.id === id && r.tipo === codigoDocumento);
    if (!hallado) return negocio("DOCUMENTO_NO_EXISTE", `No hay un documento ${codigoDocumento} con id ${id}.`, 404);
    const hecho = accion === "borrar" ? await almacen.borrar(familia, id) : await almacen.editar(familia, id, { concepto: `${hallado.concepto} (editado a mano en World Office)` });
    return hecho ? exito(200, { accion }) : negocio("DOCUMENTO_NO_EXISTE", "No se pudo.", 404);
  }
  if (ruta === "/demo/conciliacionBancaria") {
    return exito(200, { soloDelDoble: true, nota: "La especificación de World Office no expone qué líneas del extracto concilió; esto existe solo en el doble.", lineas: await almacen.conciliacionBancaria() });
  }
  if (ruta === "/demo/reprocesarDian") {
    const leido = reproceso.safeParse(cuerpo);
    if (!leido.success) return problema("Se espera el id de la factura en «Error al crear».", ruta);
    return (await almacen.reprocesarDian(leido.data.id)) ? exito(200, { id: leido.data.id, estado: "causada" }) : negocio("DOCUMENTO_NO_EXISTE", "No hay una factura en «Error al crear» con ese id.", 404);
  }

  // --- Terceros ---
  if (ruta === "/api/v1/terceros/crearTercero") {
    const leido = tercero.safeParse(cuerpo);
    if (!leido.success) return problema(`Falta un campo obligatorio de CrearTerceroAPIPojo: ${leido.error.issues[0]?.path.join(".") ?? ""}`, ruta);
    if (catalogo.terceros.some((t) => t.identificacion === leido.data.identificacion)) return negocio("DUPLICATE_KEY", "Ya existe un tercero con esa identificación.");
    // Un tercero no es un documento: no cuenta contra el tope (supuesto).
    const id = await almacen.crearTercero({ identificacion: leido.data.identificacion, nombre: leido.data.primerNombre });
    if (id === null) return negocio("DUPLICATE_KEY", "Ya existe un tercero con esa identificación.");
    return exito(201, { id, identificacion: leido.data.identificacion });
  }

  const ids = {
    tercero: new Set(catalogo.terceros.map((t) => t.id)), cuenta: new Set(catalogo.cuentas.map((c) => c.id)), centro: new Set(catalogo.centrosCosto.map((c) => c.id)),
    bodega: new Set(catalogo.bodegas.map((b) => b.id)), producto: new Set(catalogo.productos.map((p) => p.id)), prefijo: new Set(catalogo.prefijos.map((p) => p.id)),
    formaPago: new Set(catalogo.formasPago.map((f) => f.id)), empresa: new Set(catalogo.empresas),
  };
  const prefijoDe = (id: number | undefined): string => catalogo.prefijos.find((p) => p.id === id)?.codigo ?? "";

  // --- Documento contable ---
  if (ruta === "/api/v1/contabilidad/crearDocContable") {
    const leido = documentoContable.safeParse(cuerpo);
    if (!leido.success) return problema(`Falta un campo obligatorio de CrearDocumentoRecaudosAPI: ${leido.error.issues[0]?.path.join(".") ?? ""}`, ruta);
    const d = leido.data;
    if (!TIPOS.contable.includes(d.documentoTipo)) return negocio("TIPO_DOCUMENTO_NO_ADMITO_API", `El tipo ${d.documentoTipo} no se crea con crearDocContable.`);
    if (!fechaValida(d.fecha)) return negocio("FECHA_ERRADA", "La fecha no existe o no tiene el formato AAAA-MM-DD.");
    if (!ids.empresa.has(d.empresaId)) return negocio("EMPRESA_NO_EXISTE", `La empresa ${d.empresaId} no existe.`);
    if (!ids.tercero.has(d.terceroId)) return negocio("TERCERO_ERRADO", `El tercero ${d.terceroId} no existe.`);
    const asientos = d.asientos ?? [];
    if (asientos.length === 0) return negocio("DOCUMENTO_SIN_ASIENTOS", "El documento no trae asientos.");
    for (const a of asientos) {
      if (!ids.cuenta.has(a.cuentaContableId)) return negocio("CUENTA_CONTABLE_NO_ENCONTRADA", `La cuenta ${a.cuentaContableId} no existe.`);
      if (a.terceroId !== undefined && !ids.tercero.has(a.terceroId)) return negocio("TERCERO_ERRADO", `El tercero ${a.terceroId} de un asiento no existe.`);
      if (a.centroCostosId !== undefined && !ids.centro.has(a.centroCostosId)) return negocio("CENTRO_COSTO_NO_EXISTE", `El centro de costo ${a.centroCostosId} no existe.`);
    }
    const debito = asientos.reduce((s, a) => s + centavosDe(a.valorDebito), 0);
    const credito = asientos.reduce((s, a) => s + centavosDe(a.valorCredito), 0);
    if (debito !== credito) return negocio("DOCUMENTO_DESCUADRADO", "Los débitos y los créditos de los asientos no cuadran.");
    const guardar = async (): Promise<Response> => {
      if (!(await almacen.escribir(d.empresaId))) return negocio("MAXIMO_ALCANZADO", "Se alcanzó el máximo de documentos procesados por la API este mes.", 409);
      // El número lo asigna el doble: el cuerpo no lo trae.
      const guardado = await almacen.guardar({
        familia: "contable", tipo: d.documentoTipo, prefijo: prefijoDe(d.prefijoId), fecha: d.fecha, concepto: d.concepto ?? "", idTercero: d.terceroId,
        prefijoExterno: null, numeroExterno: null, valorTotal: debito / 100, modo: "API", cufe: null, cuerpo: d,
      });
      if (!guardado) return negocio("DUPLICATE_KEY", "Ya existe ese documento.");
      return exito(201, encabezadoDe(guardado, catalogo), "Se creó el documento contable");
    };
    const falla = await almacen.tomarFalla("crear");
    return falla ? conFalla(falla, guardar) : guardar();
  }

  // --- Compra, edición de compra y salida de almacén: CrearDocumentoEncabezadoPojo ---
  const familia: Familia = ruta.startsWith("/api/v1/inventarios/") ? "salida_almacen" : "compra";
  const leido = encabezado.safeParse(cuerpo);
  if (!leido.success) return problema(`Falta un campo obligatorio de CrearDocumentoEncabezadoPojo: ${leido.error.issues[0]?.path.join(".") ?? ""}`, ruta);
  const d = leido.data;
  const edicion = ruta === "/api/v1/compra/editarCompra";
  if (!TIPOS[familia].includes(d.documentoTipo)) return negocio("TIPO_DOCUMENTO_NO_ADMITO_API", `El tipo ${d.documentoTipo} no se crea por esta operación.`);
  if (!fechaValida(d.fecha)) return negocio("FECHA_ERRADA", "La fecha no existe o no tiene el formato AAAA-MM-DD.");
  if (!ids.empresa.has(d.idEmpresa)) return negocio("EMPRESA_NO_EXISTE", `La empresa ${d.idEmpresa} no existe.`);
  if (!ids.tercero.has(d.idTerceroExterno) || !ids.tercero.has(d.idTerceroInterno)) return negocio("TERCERO_ERRADO", `El tercero ${d.idTerceroExterno} no existe.`);
  if (!ids.prefijo.has(d.prefijo)) return negocio("PREFIJO_NO_EXISTE", `El prefijo ${d.prefijo} no existe.`);
  if (!ids.formaPago.has(d.idFormaPago)) return negocio("FORMA_PAGO_NO_EXISTE", `La forma de pago ${d.idFormaPago} no existe.`);
  for (const r of d.reglones) {
    if (!ids.producto.has(r.idInventario)) return negocio("INVENTARIO_NO_EXISTE", `El producto ${r.idInventario} no existe.`);
    if (!ids.bodega.has(r.idBodega)) return negocio("BODEGA_NO_EXISTE", `La bodega ${r.idBodega} no existe.`);
    if (!ids.centro.has(r.idCentroCosto)) return negocio("CENTRO_COSTO_NO_EXISTE", `El centro de costo ${r.idCentroCosto} no existe.`);
  }
  const total = d.reglones.reduce((s, r) => s + centavosDe(r.valorTotal ?? r.cantidad * r.valorUnitario), 0) / 100;

  if (edicion) {
    if (d.id === undefined) return problema("editarCompra pide el id de la compra.", ruta);
    const hallada = (await almacen.registros("compra")).find((r) => r.id === d.id);
    if (!hallada) return negocio("DOCUMENTO_NO_EXISTE", `No hay una compra con id ${d.id}.`, 404);
    if (!(await almacen.escribir(d.idEmpresa))) return negocio("MAXIMO_ALCANZADO", "Se alcanzó el máximo de documentos procesados por la API este mes.", 409);
    await almacen.editar("compra", d.id, { concepto: d.concepto ?? hallada.concepto, fecha: d.fecha, cuerpo: d });
    const editada = (await almacen.registros("compra")).find((r) => r.id === d.id);
    return exito(201, editada ? filaDe(editada, catalogo) : null, "Se editó la compra");
  }

  const duplicado = (): Response => negocio("DUPLICATE_KEY", `Ya existe un documento con el prefijo externo ${d.prefijoExterno ?? ""} y el número ${d.numeroExterno ?? ""} de ese tercero.`);
  const guardar = async (): Promise<Response> => {
    // Un duplicado se rechaza antes de contar contra el tope: World Office no lo procesó.
    if (d.prefijoExterno && d.numeroExterno && (await almacen.registros(familia)).some((r) => r.idTercero === d.idTerceroExterno && r.prefijoExterno === d.prefijoExterno && r.numeroExterno === d.numeroExterno)) return duplicado();
    if (!(await almacen.escribir(d.idEmpresa))) return negocio("MAXIMO_ALCANZADO", "Se alcanzó el máximo de documentos procesados por la API este mes.", 409);
    const guardado = await almacen.guardar({
      familia, tipo: d.documentoTipo, prefijo: prefijoDe(d.prefijo), fecha: d.fecha, concepto: d.concepto ?? "", idTercero: d.idTerceroExterno,
      prefijoExterno: d.prefijoExterno ?? null, numeroExterno: d.numeroExterno ?? null, valorTotal: total, modo: "API", cufe: null, cuerpo: d, ...(d.numero ? { numero: d.numero } : {}),
    });
    // DUPLICATE_KEY: el mismo tercero, prefijoExterno y numeroExterno (sobre qué campos aplica es SUPUESTO).
    if (!guardado) return duplicado();
    return exito(201, filaDe(guardado, catalogo), familia === "compra" ? "Se creó la compra" : "Se creó la salida de almacén");
  };
  const falla = await almacen.tomarFalla("crear");
  return falla ? conFalla(falla, guardar) : guardar();
}
