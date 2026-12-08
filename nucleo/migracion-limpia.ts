// R60 · Migración limpia (tasks/r60-limpieza-por-enviar-bitacora-y-migracion.md; maqueta 86-modulos.js,
// migracionDespues): la frase del archivo histórico y el resultado de cada una de sus tres filas (Cuadre, Control de
// saldos y Partidas abiertas al corte), con su tipo de estado. Puras, sobre lo que la pantalla ya lee
// (lib/historico.ts y nucleo/historico.ts). Casos dorados en nucleo/migracion-limpia.test.ts.
import { fechaLarga } from "./calendario";
import { miles } from "./historico";

export type TipoDeResultado = "bien" | "atencion" | "problema" | "transito";
export interface Resultado { tipo: TipoDeResultado; texto: string; detalle: string }

const plural = (n: number, uno: string, varios: string): string => `${miles(n)} ${n === 1 ? uno : varios}`;

/** La frase de arriba del histórico: la cifra en negrilla y el resto. */
export function veredictoDelHistorico(resumen: { documentos: number; desde: string | null; hasta: string | null }): { tipo: TipoDeResultado; cifra: string; resto: string } {
  if (resumen.documentos === 0) return { tipo: "transito", cifra: "Todavía no hay histórico cargado", resto: ". Lo ven la dueña y el contador." };
  const rango = resumen.desde && resumen.hasta ? `, del ${fechaLarga(resumen.desde)} al ${fechaLarga(resumen.hasta)}` : "";
  return { tipo: "bien", cifra: plural(resumen.documentos, "documento cargado", "documentos cargados"), resto: `${rango}. Solo consulta.` };
}

type EstadoDelCuadre =
  | { estado: "falta"; faltaMovimiento: boolean; faltaNube: boolean }
  | { estado: "error" }
  | { estado: "listo"; cuadre: { cuadra: boolean; diferencias: readonly unknown[]; comparadas: number; cuadran: number } };

export function resultadoDelCuadre(e: EstadoDelCuadre): Resultado {
  if (e.estado === "error") return { tipo: "problema", texto: "No respondió", detalle: "Recarga la página en un momento" };
  if (e.estado === "falta") {
    const faltan = [e.faltaMovimiento ? "el movimiento contable" : "", e.faltaNube ? "los saldos iniciales de la nube" : ""].filter((x) => x !== "");
    return { tipo: "transito", texto: faltan.length === 2 ? "Faltan dos archivos" : "Falta un archivo", detalle: `${faltan.length === 2 || e.faltaNube ? "Faltan" : "Falta"} ${faltan.join(" y ")}` };
  }
  const { cuadre } = e;
  const detalle = `${miles(cuadre.cuadran)} de ${miles(cuadre.comparadas)} cuentas y terceros cuadran`;
  if (cuadre.cuadra || cuadre.diferencias.length === 0) return { tipo: "bien", texto: "Cuadra", detalle };
  return { tipo: "atencion", texto: plural(cuadre.diferencias.length, "diferencia", "diferencias"), detalle };
}

/** `legible`: null sin archivo de saldos al corte; false si no se pudo leer. */
export function resultadoDelControl(c: { legible: boolean | null; cuentas: number; noCuadran: number }): Resultado {
  if (c.legible === null) return { tipo: "transito", texto: "Sin saldos al corte", detalle: "Carga los saldos al corte para compararlos" };
  if (!c.legible) return { tipo: "problema", texto: "No se pudo leer", detalle: "Los saldos al corte no se pudieron leer" };
  const cuadran = c.cuentas - c.noCuadran;
  const detalle = `${miles(cuadran)} de ${plural(c.cuentas, "cuenta", "cuentas")} ${cuadran === 1 ? "cuadra" : "cuadran"}`;
  if (c.noCuadran === 0) return { tipo: "bien", texto: "Todas cuadran", detalle };
  return { tipo: "atencion", texto: c.noCuadran === 1 ? "1 cuenta no cuadra" : `${miles(c.noCuadran)} cuentas no cuadran`, detalle };
}

/** `legible`: null sin archivo de partidas abiertas; false si no se pudo leer. */
export function resultadoDePartidas(p: { legible: boolean | null; partidas: number; pagadas: number }): Resultado {
  if (p.legible === null) return { tipo: "transito", texto: "Sin archivo", detalle: "Carga las partidas abiertas al corte" };
  if (!p.legible) return { tipo: "problema", texto: "No se pudo leer", detalle: "Las partidas abiertas no se pudieron leer" };
  const pagadas = p.pagadas > 0 ? ` · ${plural(p.pagadas, "pagada después", "pagadas después")}` : "";
  return { tipo: "transito", texto: miles(p.partidas), detalle: `${plural(p.partidas, "factura", "facturas")}${pagadas}` };
}
