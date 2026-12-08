// Cliente HTTP de World Office. Es el mismo contra el servidor doble y contra la API real: lo único que
// cambia es WO_API_BASE_URL y WO_API_TOKEN. Aquí no hay ninguna dirección fija.
// Desde R1 habla el contrato real (docs/contrato-wo.md): rutas con /api/v1/ y su método, cuerpos por id, y
// respuestas ResponseAPI, ResponsePagAPI o ProblemDetail. Cada llamada queda registrada sin el token.
// El conector distingue cosas que no son lo mismo:
//   · rechazo: World Office respondió y dijo que no, con un código (en errorCode: supuesto);
//   · sin cupo: el tope de documentos del mes. No es una falla de red. Qué código usa World Office al pasarse no está
//     publicado: es la variable WO_CODIGO_SIN_CUPO y, sin ella, MAXIMO_ALCANZADO (SUPUESTO: la guía documenta ese
//     código para otra cosa, borrar más de 5 registros; docs/contrato-wo.md, consulta del 28/11/2026);
//   · incierto: tiempo agotado, corte de red o respuesta ilegible. No prueba que no se escribió;
//   · sin autorización: el token no sirve. El documento no salió.
// Antes de reintentar un incierto se busca el envío por su marca (contable) o su número externo (compra y salida
// de almacén), con buscarEnviado. La divergencia (B9) usa la consulta por id de cada familia.
import {
  esquemaCreado, esquemaPagina, esquemaProblema, esquemaRespuesta, esquemaSalida, esquemaTercero, esquemaCuerpoEncabezado,
  type CuerpoEncabezado, type DocumentoEnWo, type FiltroWo, type PaginacionWo, type Salida, type TerceroWo,
} from "./esquemas";
import { FAMILIA_DE, RUTAS, rutaCon, type Familia, type Metodo, type Operacion } from "./rutas";

type Causa = "tiempo_agotado" | "red" | "respuesta_ilegible";

export type ResultadoEnvio =
  | { tipo: "confirmado"; id: string; numero: number | null; http: number; respuesta: unknown }
  | { tipo: "ya_recibido"; http: number; respuesta: unknown } // DUPLICATE_KEY en un reenvío
  | { tipo: "rechazado"; codigo: string; mensaje: string; http: number; respuesta: unknown }
  | { tipo: "sin_cupo"; codigo: string; http: number; respuesta: unknown } // el código de WO_CODIGO_SIN_CUPO: se acabó el cupo del mes
  | { tipo: "sin_autorizacion"; http: number }
  | { tipo: "incierto"; causa: Causa; http: number | null };

type SinRespuestaUtil = Extract<ResultadoEnvio, { tipo: "rechazado" | "sin_cupo" | "sin_autorizacion" | "incierto" }>;

export type ResultadoConsulta = { tipo: "existe"; documento: DocumentoEnWo } | { tipo: "no_existe" } | SinRespuestaUtil;

export type ResultadoPagina = { tipo: "pagina"; filas: Record<string, unknown>[]; total: number; paginas: number } | SinRespuestaUtil;

export interface TerceroListado {
  id: number;
  identificacion: string;
  nombre: string;
}
export type ResultadoListado = { tipo: "listado"; terceros: TerceroListado[] } | SinRespuestaUtil;

// Lo que queda de cada llamada. Nunca lleva el token ni los encabezados.
export interface Llamada {
  operacion: Operacion;
  metodo: Metodo;
  ruta: string;
  estado: number | null;
  resultado: ResultadoEnvio["tipo"] | "pagina" | "listado" | "existe" | "no_existe";
  codigo?: string;
  ms: number;
}

export interface OpcionesDelConector {
  variables?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  registrar?: (llamada: Llamada) => void;
  tiempoMs?: number;
}

export interface Conector {
  enviar(salida: Salida, opciones?: { reenvio?: boolean }): Promise<ResultadoEnvio>;
  buscarEnviado(salida: Salida): Promise<ResultadoConsulta>;
  consultarPorId(familia: Familia, id: string): Promise<ResultadoConsulta>;
  listar(operacion: "listarDocumentoCompra" | "listarDocContable" | "listarDocumentoSalidaAlmacen" | "listarDocumentoVenta", paginacion: PaginacionWo): Promise<ResultadoPagina>;
  editarCompra(cuerpo: CuerpoEncabezado & { id: number }): Promise<ResultadoEnvio>;
  // Los renglones de un documento (getRenglonesByDocumentoEncabezado). Que sirva para compras es SUPUESTO.
  renglones(id: number): Promise<ResultadoPagina>;
  // R33: los asientos de un documento contable (contabilidad/asientos/{documentoId}; solo RC, CE y NC). Solo lee:
  // no cuenta contra el tope.
  asientos(id: number): Promise<ResultadoPagina>;
  crearTercero(tercero: TerceroWo): Promise<ResultadoEnvio>;
  listarTerceros(): Promise<ResultadoListado>;
  // R8: la existencia actual de un producto (su id de World Office) en cada bodega. Solo lee: no cuenta contra el tope.
  existencias(idInventario: number): Promise<ResultadoExistencias>;
}

export type ResultadoExistencias = { tipo: "existencias"; bodegas: { codigo: string; cantidad: string }[] } | SinRespuestaUtil | { tipo: "no_existe" };

export class ErrorDeConector extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorDeConector";
  }
}

const TIEMPO_POR_DEFECTO_MS = 15_000;
// SUPUESTO: el código con que World Office dice que se acabó el cupo, si WO_CODIGO_SIN_CUPO no dice otro.
export const CODIGO_SIN_CUPO_DE_RESPALDO = "MAXIMO_ALCANZADO";

// Un filtro de PaginacionWo. Los enumerados van por nombre: si World Office acepta el nombre es supuesto.
export function filtro(atributo: string, valor: string, tipoFiltro: FiltroWo["tipoFiltro"] = "IGUAL", tipoDato: FiltroWo["tipoDato"] = "STRING"): FiltroWo {
  return { atributo, valor, tipoFiltro, tipoDato, operador: "AND", subGrupo: "filtro" };
}

export function paginacion(filtros: FiltroWo[], pagina = 0, registrosPorPagina = 50): PaginacionWo {
  return { columnaOrdenar: "id", pagina, registrosPorPagina, orden: "ASC", registroInicial: pagina * registrosPorPagina, canal: "API", filtros };
}

const texto = (valor: unknown): string => (typeof valor === "string" ? valor : valor === null || valor === undefined ? "" : String(valor));

// Un documento como lo devuelve World Office (fila de listado o consulta por id), en lo que la plataforma compara.
function documentoDe(fila: Record<string, unknown>): DocumentoEnWo {
  return {
    id: texto(fila.id),
    numero: typeof fila.numero === "number" ? fila.numero : null,
    fecha: texto(fila.fecha).slice(0, 10),
    concepto: texto(fila.concepto),
    datos: fila,
  };
}

export function crearConector(opciones: OpcionesDelConector = {}): Conector {
  const variables = opciones.variables ?? process.env;
  const base = variables.WO_API_BASE_URL;
  const token = variables.WO_API_TOKEN;
  // Los mensajes nombran la variable que falta; nunca repiten su valor.
  if (!base) throw new ErrorDeConector("Falta WO_API_BASE_URL (ver .env.example)");
  if (!token) throw new ErrorDeConector("Falta WO_API_TOKEN (ver .env.example)");
  let raiz: string;
  try {
    raiz = new URL(base).toString().replace(/\/+$/, "");
  } catch {
    throw new ErrorDeConector("WO_API_BASE_URL no es una dirección válida");
  }
  const pedir = opciones.fetch ?? globalThis.fetch;
  const tiempoMs = opciones.tiempoMs ?? TIEMPO_POR_DEFECTO_MS;
  const codigoSinCupo = variables.WO_CODIGO_SIN_CUPO?.trim() || CODIGO_SIN_CUPO_DE_RESPALDO;
  const registrar = opciones.registrar ?? ((llamada: Llamada) => console.info(`conector-wo ${JSON.stringify(llamada)}`));

  async function llamar(operacion: Operacion, parametros: Record<string, string | number>, cuerpo: unknown): Promise<{ http: number | null; json: unknown; falla: Causa | null }> {
    const { metodo } = RUTAS[operacion];
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), tiempoMs);
    try {
      const respuesta = await pedir(`${raiz}${rutaCon(operacion, parametros)}`, {
        method: metodo,
        headers: { "content-type": "application/json", accept: "application/json", authorization: `WO ${token}` },
        ...(metodo === "GET" ? {} : { body: JSON.stringify(cuerpo ?? {}) }),
        signal: control.signal,
      });
      const contenido = await respuesta.text();
      try {
        return { http: respuesta.status, json: contenido === "" ? null : (JSON.parse(contenido) as unknown), falla: null };
      } catch {
        return { http: respuesta.status, json: null, falla: "respuesta_ilegible" };
      }
    } catch (error) {
      const abortada = control.signal.aborted || (error instanceof Error && error.name === "AbortError");
      return { http: null, json: null, falla: abortada ? "tiempo_agotado" : "red" };
    } finally {
      clearTimeout(reloj);
    }
  }

  // Lo que no es un éxito: rechazo con código, sin cupo, sin autorización o incierto.
  function fallaDe(http: number | null, json: unknown, falla: Causa | null): SinRespuestaUtil {
    if (falla) return { tipo: "incierto", causa: falla, http };
    if (http === 401 || http === 403) return { tipo: "sin_autorizacion", http };
    const respuesta = esquemaRespuesta.safeParse(json);
    if (http !== null && respuesta.success && respuesta.data.errorCode) {
      if (respuesta.data.errorCode === codigoSinCupo) return { tipo: "sin_cupo", codigo: codigoSinCupo, http, respuesta: json };
      return { tipo: "rechazado", codigo: respuesta.data.errorCode, mensaje: respuesta.data.userMessage ?? "", http, respuesta: json };
    }
    const problema = esquemaProblema.safeParse(json);
    if (http !== null && http >= 400 && http < 500 && problema.success) {
      return { tipo: "rechazado", codigo: "PETICION_INVALIDA", mensaje: problema.data.detail ?? problema.data.title ?? "", http, respuesta: json };
    }
    return { tipo: "incierto", causa: "respuesta_ilegible", http };
  }

  function anotar(operacion: Operacion, http: number | null, resultado: Llamada["resultado"], inicio: number, codigo?: string): void {
    registrar({ operacion, metodo: RUTAS[operacion].metodo, ruta: RUTAS[operacion].ruta, estado: http, resultado, ...(codigo ? { codigo } : {}), ms: Date.now() - inicio });
  }

  async function escribir(operacion: Operacion, cuerpo: unknown, reenvio: boolean): Promise<ResultadoEnvio> {
    const inicio = Date.now();
    const { http, json, falla } = await llamar(operacion, {}, cuerpo);
    let resultado: ResultadoEnvio;
    const respuesta = esquemaRespuesta.safeParse(json);
    const creado = respuesta.success ? esquemaCreado.safeParse(respuesta.data.data) : null;
    if (!falla && http !== null && http >= 200 && http < 300 && creado?.success) {
      resultado = { tipo: "confirmado", id: String(creado.data.id), numero: creado.data.numero ?? null, http, respuesta: json };
    } else {
      const otra = fallaDe(http, json, falla);
      resultado = otra.tipo === "rechazado" && otra.codigo === "DUPLICATE_KEY" && reenvio ? { tipo: "ya_recibido", http: otra.http, respuesta: otra.respuesta } : otra;
    }
    const codigo = resultado.tipo === "rechazado" ? resultado.codigo : resultado.tipo === "ya_recibido" ? "DUPLICATE_KEY" : resultado.tipo === "sin_cupo" ? resultado.codigo : undefined;
    anotar(operacion, http, resultado.tipo, inicio, codigo);
    return resultado;
  }

  async function listar(operacion: Operacion, cuerpo: PaginacionWo, parametros: Record<string, string | number> = {}): Promise<ResultadoPagina> {
    const inicio = Date.now();
    const { http, json, falla } = await llamar(operacion, parametros, cuerpo);
    const pagina = esquemaPagina.safeParse(json);
    const resultado: ResultadoPagina = !falla && http !== null && http >= 200 && http < 300 && pagina.success
      ? { tipo: "pagina", filas: pagina.data.data.content, total: pagina.data.data.totalElements, paginas: pagina.data.data.totalPages }
      : fallaDe(http, json, falla);
    anotar(operacion, http, resultado.tipo, inicio, resultado.tipo === "rechazado" ? resultado.codigo : undefined);
    return resultado;
  }

  const api: Conector = {
    async enviar(salida, opcionesDeEnvio = {}) {
      const valida = esquemaSalida.parse(salida);
      return escribir(valida.operacion, valida.cuerpo, opcionesDeEnvio.reenvio === true);
    },

    // ¿World Office ya tiene este envío? Contable: listarDocContable con el tipo y el concepto que CONTIENE la marca
    // (que el filtro funcione sobre concepto es supuesto). Compra y salida de almacén: por prefijo y número externos.
    async buscarEnviado(salida) {
      const valida = esquemaSalida.parse(salida);
      // Una corrección (editarCompra) ya llegó si cada renglón de la compra tiene el centro de costo y la bodega
      // que se mandaron. Así una corrección sin confirmar no sale dos veces (R2).
      if (valida.operacion === "editarCompra") {
        const actuales = await api.renglones(valida.idCompra);
        if (actuales.tipo !== "pagina") return actuales;
        const idDe = (valor: unknown): number => Number((valor as { id?: unknown } | null)?.id ?? -1);
        const aplicada = valida.cuerpo.reglones.every((r) => actuales.filas.some((f) => Number(f.id) === r.id && idDe(f.centroCosto) === r.idCentroCosto && idDe(f.inventarioBodega) === r.idBodega));
        if (!aplicada) return { tipo: "no_existe" };
        const porId = await api.consultarPorId("compra", String(valida.idCompra));
        return porId.tipo === "existe" ? porId : { tipo: "existe", documento: { id: String(valida.idCompra), numero: null, fecha: valida.cuerpo.fecha, concepto: valida.cuerpo.concepto ?? "", datos: {} } };
      }
      const { listar: operacion } = FAMILIA_DE[valida.operacion];
      const filtros = [filtro("documentoTipo.codigoDocumento", valida.codigoDocumento)];
      if (valida.operacion === "crearDocContable") filtros.push(filtro("concepto", valida.marca, "CONTIENE"));
      else filtros.push(filtro("prefijoExterno", valida.prefijoExterno), filtro("numeroExterno", valida.numeroExterno));
      const pagina = await listar(operacion, paginacion(filtros, 0, 5));
      if (pagina.tipo !== "pagina") return pagina;
      // El filtro puede no funcionar en World Office: se comprueba aquí otra vez.
      const hallada = pagina.filas.find((f) =>
        valida.operacion === "crearDocContable" ? texto(f.concepto).includes(valida.marca) : texto(f.prefijoExterno) === valida.prefijoExterno && texto(f.numeroExterno) === valida.numeroExterno,
      );
      return hallada ? { tipo: "existe", documento: documentoDe(hallada) } : { tipo: "no_existe" };
    },

    async consultarPorId(familia, id) {
      const operacion = Object.values(FAMILIA_DE).find((f) => f.familia === familia)?.porId;
      if (!operacion) throw new ErrorDeConector(`Familia desconocida: ${familia}`);
      const inicio = Date.now();
      const { http, json, falla } = await llamar(operacion, { id }, undefined);
      const respuesta = esquemaRespuesta.safeParse(json);
      const datos = respuesta.success && respuesta.data.data && typeof respuesta.data.data === "object" ? (respuesta.data.data as Record<string, unknown>) : null;
      let resultado: ResultadoConsulta;
      if (!falla && http !== null && http >= 200 && http < 300 && datos && datos.id !== undefined) resultado = { tipo: "existe", documento: documentoDe(datos) };
      else if (!falla && http === 404) resultado = { tipo: "no_existe" };
      else resultado = fallaDe(http, json, falla);
      anotar(operacion, http, resultado.tipo, inicio);
      return resultado;
    },

    listar(operacion, cuerpo) {
      return listar(operacion, cuerpo);
    },

    async editarCompra(cuerpo) {
      return escribir("editarCompra", esquemaCuerpoEncabezado.parse(cuerpo), false);
    },

    renglones(id) {
      return listar("getRenglonesByDocumentoEncabezado", paginacion([], 0, 200), { id });
    },

    asientos(id) {
      return listar("consultarAsientos", paginacion([], 0, 200), { documentoId: id });
    },

    async crearTercero(tercero) {
      return escribir("crearTercero", esquemaTercero.parse(tercero), false);
    },

    async listarTerceros() {
      const terceros: TerceroListado[] = [];
      for (let numero = 0; numero < 20; numero += 1) {
        const pagina = await listar("listarTerceros", paginacion([], numero, 500));
        if (pagina.tipo !== "pagina") return pagina;
        for (const f of pagina.filas) terceros.push({ id: Number(f.id), identificacion: texto(f.identificacion), nombre: texto(f.nombreCompleto) });
        if (numero + 1 >= pagina.paginas) break;
      }
      return { tipo: "listado", terceros };
    },

    // SUPUESTO: data es una lista de {bodega: {codigo}, existencia}. Lo que no se pueda leer así es «ilegible».
    async existencias(idInventario) {
      const inicio = Date.now();
      const { http, json, falla } = await llamar("existenciasPorBodega", { id: idInventario }, undefined);
      const respuesta = esquemaRespuesta.safeParse(json);
      const lista = respuesta.success && Array.isArray(respuesta.data.data) ? (respuesta.data.data as Record<string, unknown>[]) : null;
      let resultado: ResultadoExistencias;
      if (!falla && http !== null && http >= 200 && http < 300 && lista) {
        const bodegas = lista.map((f) => ({ codigo: texto((f.bodega as { codigo?: unknown } | null)?.codigo), cantidad: texto(f.existencia) }));
        resultado = bodegas.every((b) => b.codigo !== "" && /^-?\d+(\.\d+)?$/.test(b.cantidad)) ? { tipo: "existencias", bodegas } : { tipo: "incierto", causa: "respuesta_ilegible", http };
      } else if (!falla && http === 404) resultado = { tipo: "no_existe" };
      else resultado = fallaDe(http, json, falla);
      anotar("existenciasPorBodega", http, resultado.tipo === "existencias" ? "pagina" : resultado.tipo, inicio);
      return resultado;
    },
  };
  return api;
}
