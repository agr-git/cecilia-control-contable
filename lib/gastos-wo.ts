// R33 (tasks/r33-lo-que-concilia-world-office.md; decisión 0005 §f): lo que causó la conciliación bancaria de World
// Office (cuota de manejo, comisiones, 4×1000), leído por API para compararlo con el extracto. La plataforma solo lee:
// no causa gastos bancarios (prohibición 10) y leer no gasta cupo.
// Rutas reales (verificadas en la especificación): listarDocContable con el tipo NC y contabilidad/asientos/{documentoId}.
// SUPUESTOS (docs/contrato-wo.md, R25 y R33): que la conciliación de World Office cause NC; que lleguen con
// modoGeneracionDocumento AUTOMATICO y, si viene, creadoPor CONCILIACION; que el filtro por fecha (ENTRE) funcione
// (igual se descarta lo que no es del rango); y que los 200 asientos de la primera página basten para un documento.
import { filtro, paginacion, type Conector } from "../conector-wo/cliente";
import { centavos } from "../nucleo/dinero";
import type { GastoCausadoPorWo } from "../motores/tipos";
import { rango } from "./egresos-wo";

const POR_PAGINA = 50;
const TOPE_DE_PAGINAS = 20;

// Un gasto que World Office causó: un asiento con débito de una NC de su conciliación.
export type { GastoCausadoPorWo };

export type GastosCausadosDeWo = { ok: true; gastos: GastoCausadoPorWo[] } | { ok: false; mensaje: string };

const texto = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
const codigoDe = (v: unknown): string => (v !== null && typeof v === "object" ? texto((v as { codigo?: unknown }).codigo) : "");
const MENSAJE = "World Office no dejó leer lo que causó su conciliación del extracto: ";

// Una fila de ListaDocumentoEncabezadoPojo: ¿la generó la conciliación de World Office? También por el prefijo de la
// cuenta bancaria (parámetro wo.prefijo.gastos_bancarios): la documentación pública (consultada el 28/11/2026) dice
// que cada cuenta bancaria se configura «con su propia cuenta contable, prefijo y centro de costos».
export function esDeLaConciliacion(fila: Record<string, unknown>, prefijos: readonly string[] = []): boolean {
  if (fila["senAnulado"] === true) return false;
  if (prefijos.length > 0 && prefijos.includes(texto(fila["prefijo"]).trim().toUpperCase())) return true;
  if (fila["modoGeneracionDocumento"] !== "AUTOMATICO") return false;
  const creadoPor = fila["creadoPor"];
  return creadoPor === undefined || creadoPor === null || creadoPor === "" || creadoPor === "CONCILIACION";
}

// Los asientos con débito de un documento, como gastos. Un valor que no se pueda leer descarta el asiento.
export function gastosDeAsientos(encabezado: { documento: string; id_wo: string; fecha: string }, asientos: readonly Record<string, unknown>[]): GastoCausadoPorWo[] {
  const gastos: GastoCausadoPorWo[] = [];
  for (const a of asientos) {
    const debito = Number(a["valorDebito"]);
    if (!Number.isFinite(debito) || debito <= 0) continue;
    gastos.push({
      ...encabezado, centro_costo: codigoDe(a["centroCosto"]), cuenta: codigoDe(a["cuentaContable"]), concepto: texto(a["concepto"]),
      valor: centavos(BigInt(Math.round(debito * 100))),
    });
  }
  return gastos;
}

// El parámetro con los prefijos de las notas que causa la conciliación bancaria de World Office. Opcional.
export const PARAMETRO_PREFIJO_GASTOS = "wo.prefijo.gastos_bancarios";

export async function gastosCausadosDeWo(conector: Conector, meses: readonly string[], opciones: { prefijos?: readonly string[] } = {}): Promise<GastosCausadosDeWo> {
  if (meses.length === 0) return { ok: true, gastos: [] };
  const [desde, hasta] = rango(meses);
  const filtros = [filtro("documentoTipo.codigoDocumento", "NC"), { ...filtro("fecha", desde, "ENTRE", "FECHA"), valor2: hasta }];
  const documentos: { documento: string; id_wo: string; fecha: string }[] = [];
  for (let numero = 0; numero < TOPE_DE_PAGINAS; numero += 1) {
    const pagina = await conector.listar("listarDocContable", paginacion(filtros, numero, POR_PAGINA));
    if (pagina.tipo !== "pagina") return { ok: false, mensaje: `${MENSAJE}no respondió el listado de notas de contabilidad del mes.` };
    for (const fila of pagina.filas) {
      const fecha = texto(fila["fecha"]).slice(0, 10);
      if (!esDeLaConciliacion(fila, opciones.prefijos ?? []) || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < desde || fecha > hasta) continue;
      const prefijo = texto(fila["prefijo"]);
      documentos.push({ documento: `NC-${prefijo === "" ? "" : `${prefijo}-`}${texto(fila["numero"])}`, id_wo: texto(fila["id"]), fecha });
    }
    if (numero + 1 >= pagina.paginas) break;
  }
  const gastos: GastoCausadoPorWo[] = [];
  for (const documento of documentos) {
    const asientos = await conector.asientos(Number(documento.id_wo));
    if (asientos.tipo !== "pagina") return { ok: false, mensaje: `${MENSAJE}no dio los asientos de ${documento.documento}.` };
    gastos.push(...gastosDeAsientos(documento, asientos.filas));
  }
  return { ok: true, gastos };
}
