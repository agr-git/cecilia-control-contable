// R56 · La plantilla de módulo limpia (tasks/r56-limpieza-plantilla-de-modulo-compras-y-egresos.md; maqueta
// 87-modulos-todos.js, lado «después»): cada pestaña abre con una frase de veredicto calculada con lo que la pantalla ya
// lee (regla 1 de docs/diseno/limpieza/03-reglas.md). Puras: sin base ni reloj. Las pinta components/veredicto.tsx.
import { fechaHoraLarga } from "./calendario";
import { plural, type Veredicto } from "./veredicto";

/** «Fuentes»: lo cargado y lo que falta procesar. Compras no carga: World Office causa (decisión 0005). */
export function veredictoDeFuentes(c: { cargados: number; sinProcesar: number; leeDeWorldOffice?: boolean; lee?: boolean; seCalcula?: boolean }): Veredicto {
  if (c.leeDeWorldOffice) return { tono: "transito", frase: "World Office ya causó las compras.", complemento: c.lee ? "Léelas para revisarlas." : "Las lee quien las revisa." };
  if (c.seCalcula) return { tono: "transito", frase: "Se calcula, no se carga." };
  if (c.sinProcesar > 0) return { tono: "atencion", frase: `${plural(c.sinProcesar, "archivo espera", "archivos esperan")} que ${c.sinProcesar === 1 ? "lo" : "los"} procesen.` };
  if (c.cargados === 0) return { tono: "transito", frase: "Todavía no hay archivos cargados." };
  return { tono: "bien", frase: "Todo lo cargado ya se procesó." };
}

/** «Por revisar»: los documentos; los reportes (no son asientos) y los cruces listos, aparte. */
export function veredictoPorRevisar(c: { documentos: number; reportes: number; cruces?: number; conDiferencia?: number }): Veredicto {
  const frase = c.documentos > 0 ? `${plural(c.documentos, "documento", "documentos")} por revisar.` : "Nada por revisar.";
  // R57: con `conDiferencia` (Conciliación e Inventarios) se dice cuántos reportes traen diferencia, en ámbar.
  const conDiferencia = c.conDiferencia ?? 0;
  const partes = [
    (c.cruces ?? 0) > 0 ? `${plural(c.cruces ?? 0, "anticipo listo", "anticipos listos")} para cruzar.` : "",
    conDiferencia > 0 ? `${plural(conDiferencia, "reporte con diferencia", "reportes con diferencia")}.` : c.reportes > 0 ? `${plural(c.reportes, "reporte", "reportes")}.` : "",
  ].filter((p) => p !== "");
  const tono = conDiferencia > 0 ? "atencion" : c.documentos > 0 || (c.cruces ?? 0) > 0 ? "revisar" : "bien";
  return partes.length > 0 ? { tono, frase, complemento: partes.join(" ") } : { tono, frase };
}

/** «Necesita atención»: los casos abiertos; quien no aprueba ve que otro los resuelve. */
export function veredictoDeAtencion(c: { casos: number; resuelve: boolean }): Veredicto {
  if (c.casos <= 0) return { tono: "bien", frase: "Nada necesita atención." };
  return {
    tono: "atencion",
    frase: `${plural(c.casos, "caso necesita", "casos necesitan")} atención.`,
    complemento: c.resuelve ? "Cada uno dice qué sigue." : `${c.casos === 1 ? "Lo" : "Los"} resuelve quien aprueba.`,
  };
}

/** «Soportes» de Compras: por completar o por decidir, y los que esperan la factura electrónica. */
export function veredictoDeSoportes(c: { porResolver: number; esperandoFactura: number }): Veredicto {
  const frase = c.porResolver > 0 ? `${plural(c.porResolver, "soporte", "soportes")} por resolver.` : "Ningún soporte por resolver.";
  const tono = c.porResolver > 0 ? "atencion" : c.esperandoFactura > 0 ? "transito" : "bien";
  if (c.esperandoFactura <= 0) return { tono, frase };
  return { tono, frase, complemento: `${c.esperandoFactura} ${c.esperandoFactura === 1 ? "espera" : "esperan"} la factura.` };
}

/** Lo que dice la fila de un reporte a la derecha: cuántas filas dejó el cálculo [S]: los reportes no traen un resumen. */
export function resultadoDelReporte(filas: number): string {
  return filas <= 0 ? "Sin filas" : plural(filas, "fila", "filas");
}

export type EstadoDeAnticipoEnFila = "esperando" | "factura_llego" | "mes_cerrado" | "factura_en_atencion" | "dos_facturas" | "por_cruzar" | "cruzado";

/** Lo que le pasó a un anticipo, en la fila (las mismas palabras de su píldora en anticipos.tsx). */
export function lineaDelAnticipo(a: { estado: EstadoDeAnticipoEnFila; factura: string }): { tono: "transito" | "revisar" | "atencion" | "bien"; texto: string } {
  switch (a.estado) {
    case "esperando":
      return { tono: "transito", texto: "Esperando su factura" };
    case "factura_llego":
      return { tono: "revisar", texto: `Llegó la factura ${a.factura}` };
    case "mes_cerrado":
      return { tono: "atencion", texto: `Llegó ${a.factura}, en un mes cerrado` };
    case "factura_en_atencion":
      return { tono: "atencion", texto: `Llegó ${a.factura}, en «Necesita atención» de Compras` };
    case "dos_facturas":
      return { tono: "atencion", texto: "Dos facturas pueden ser la suya" };
    case "por_cruzar":
      return { tono: "revisar", texto: `Cruce con ${a.factura} por aprobar` };
    case "cruzado":
      return { tono: "bien", texto: `Cruzado con ${a.factura}` };
  }
}

/** La segunda línea de un archivo cargado: la sede y cuándo, sin el año; el tipo, solo si el módulo recibe varios
 *  (en Compras, todos son «Compra causada por World Office», que ya dice el veredicto). */
export function lineaDelArchivo(a: { sede: string | null; tipo: string; cargadaEn: string; variosTipos: boolean }): string {
  return [a.sede ?? "Toda la empresa", a.variosTipos ? a.tipo : "", fechaHoraLarga(a.cargadaEn).replace(/ de \d{4},/, ",")].filter((p) => p !== "").join(" · ");
}

// #72 · La línea de un caso en «Necesita atención»: la sede (o «Toda la empresa») y el primer texto del detalle que no
// sea el CUFE ni la sede misma (jsonb ordena las llaves por largo: `sede` salía primero y se leía «Cable · Cable»).
export function lineaDelCaso(sede: string | null, detalle: Record<string, unknown>): string {
  const primero = Object.entries(detalle).find(([llave, valor]) => typeof valor === "string" && valor !== "" && llave !== "cufe" && llave !== "sede")?.[1];
  return [sede ?? "Toda la empresa", typeof primero === "string" ? primero : ""].filter((t) => t !== "").join(" · ");
}
