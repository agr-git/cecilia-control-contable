// R30 (D128, 2e; decisión 0005 §a): antes de proponer un pago, egresos lee los CE que World Office ya tiene en los
// meses de los pagos, para no proponer uno que alguien ya registró allá. Lee con la ruta real listarDocContable y el
// tipo CE (verificado en la especificación). Leer no gasta cupo.
// SUPUESTOS (docs/contrato-wo.md, R30): que el filtro por fecha (ENTRE) funcione (igual se descarta lo que no es del
// rango); que lo que la plataforma envió se reconozca por su marca al inicio del concepto o por el modo API; y que un
// CE hecho a mano llegue con modoGeneracionDocumento MANUAL.
import type { SupabaseClient } from "@supabase/supabase-js";
import { filtro, paginacion, type Conector } from "../conector-wo/cliente";
import { centavos } from "../nucleo/dinero";
import type { DocumentoDeWorldOffice } from "../motores/tipos";

const POR_PAGINA = 50;
const TOPE_DE_PAGINAS = 20;
const MARGEN_DIAS = 5; // la ventana del cruce (3 días) a lado y lado del mes, con holgura

const texto = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));

// Una fila de ListaDocumentoEncabezadoPojo, traducida. Nula si es de la plataforma, está anulada o no se puede leer.
// `terceros`: id de World Office → identificación, del espejo catalogo_wo.
export function egresoDeWoDe(fila: Record<string, unknown>, terceros: ReadonlyMap<string, string>): DocumentoDeWorldOffice | null {
  if (fila["senAnulado"] === true) return null;
  const concepto = texto(fila["concepto"]);
  // Lo que salió de la plataforma lleva su marca [PLT-…] al inicio del concepto (prohibición 6): ya es un documento aquí.
  if (fila["modoGeneracionDocumento"] === "API" || /^\[[A-Z0-9]+-[A-Z]+-\d+\]/.test(concepto)) return null;
  const tercero = terceros.get(texto(fila["idTerceroExterno"]));
  const valor = Number(fila["valorTotal"]);
  const fecha = texto(fila["fecha"]).slice(0, 10);
  if (!tercero || !Number.isFinite(valor) || valor <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null;
  const prefijo = texto(fila["prefijo"]);
  return { tipo: "CE", numero: `CE-${prefijo === "" ? "" : `${prefijo}-`}${texto(fila["numero"])}`, id_wo: texto(fila["id"]), tercero, valor: centavos(BigInt(Math.round(valor * 100))), fecha };
}

// El rango de fechas de unos meses (AAAA-MM), con el margen a lado y lado. También lo usa lib/gastos-wo.ts (R33).
export function rango(meses: readonly string[]): [string, string] {
  const ordenados = [...meses].sort();
  const primero = new Date(`${ordenados[0]}-01T00:00:00Z`);
  const [anio, mes] = (ordenados.at(-1) ?? "").split("-").map(Number);
  const ultimo = new Date(Date.UTC(anio ?? 2000, mes ?? 1, 0));
  primero.setUTCDate(primero.getUTCDate() - MARGEN_DIAS);
  ultimo.setUTCDate(ultimo.getUTCDate() + MARGEN_DIAS);
  return [primero.toISOString().slice(0, 10), ultimo.toISOString().slice(0, 10)];
}

export async function egresosDeWo(conector: Conector, terceros: ReadonlyMap<string, string>, meses: readonly string[]): Promise<{ ok: true; egresos: DocumentoDeWorldOffice[] } | { ok: false; mensaje: string }> {
  if (meses.length === 0) return { ok: true, egresos: [] };
  const [desde, hasta] = rango(meses);
  const filtros = [filtro("documentoTipo.codigoDocumento", "CE"), { ...filtro("fecha", desde, "ENTRE", "FECHA"), valor2: hasta }];
  const egresos: DocumentoDeWorldOffice[] = [];
  for (let numero = 0; numero < TOPE_DE_PAGINAS; numero += 1) {
    const pagina = await conector.listar("listarDocContable", paginacion(filtros, numero, POR_PAGINA));
    if (pagina.tipo !== "pagina") return { ok: false, mensaje: "World Office no dejó leer los comprobantes de egreso del mes: los pagos se propusieron sin compararlos con lo que World Office ya tiene." };
    for (const fila of pagina.filas) {
      const egreso = egresoDeWoDe(fila, terceros);
      if (egreso && egreso.fecha >= desde && egreso.fecha <= hasta) egresos.push(egreso);
    }
    if (numero + 1 >= pagina.paginas) break;
  }
  return { ok: true, egresos };
}

// Con la base: los meses de los archivos de pagos por procesar y el espejo de terceros.
export async function leerEgresosDeWo(cliente: SupabaseClient, conector: Conector): Promise<{ ok: true; egresos: DocumentoDeWorldOffice[] } | { ok: false; mensaje: string }> {
  const [{ data: fuentes, error: e1 }, { data: catalogo, error: e2 }] = await Promise.all([
    cliente.from("fuentes").select("periodo").eq("modulo", "egresos").eq("tipo", "pagos").eq("estado", "pendiente").limit(500),
    cliente.from("catalogo_wo").select("codigo, id_wo").eq("tipo", "tercero").not("id_wo", "is", null).limit(5000),
  ]);
  if (e1 || e2) return { ok: false, mensaje: "No se pudieron leer los meses de los pagos ni los terceros de World Office." };
  const meses = [...new Set((fuentes ?? []).map((f) => texto(f.periodo)).filter((m) => /^\d{4}-\d{2}$/.test(m)))];
  const terceros = new Map((catalogo ?? []).map((c) => [texto(c.id_wo), texto(c.codigo)]));
  return egresosDeWo(conector, terceros, meses);
}
