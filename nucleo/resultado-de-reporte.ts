// R57 · Lo que dice la fila de cada reporte de Conciliación bancaria, de cada clase de Inventarios y de cada proveedor
// de Planeación de compras (maqueta 86-modulos.js y 87-modulos-todos.js, lado «después»). Se lee lo que el motor ya
// guardó en las filas del reporte, con sus mismas palabras: aquí no se calcula nada de nuevo (los motores no cambian).
// Funciones puras: sin base ni reloj.
import { formatoPesos, centavos, type Centavos } from "./dinero";
import { plural, type Veredicto } from "./veredicto";
import { hayQueComprar, pedidosPorProveedor, sinCodigo, type PedidoDeProveedor } from "../motores/planeacion/proveedor";

export type TonoDeFila = "bien" | "atencion" | "revisar" | "transito";
export type ResultadoEnFila = { tono: TonoDeFila; texto: string };
type Fila = Readonly<Record<string, string>>;

/** «$ 347.760», «-$ 15.300», «$ 1.234,50» (lo que escribe formatoPesos) → centavos; otra cosa, null. */
export function centavosDelTexto(texto: string): bigint | null {
  const m = /^(-?)\$ (\d{1,3}(?:\.\d{3})*)(?:,(\d{2}))?$/.exec(texto.trim());
  if (!m) return null;
  const valor = BigInt(m[2]!.replace(/\./g, "")) * 100n + BigInt(m[3] ?? "0");
  return m[1] === "-" ? -valor : valor;
}

const magnitud = (v: bigint): Centavos => centavos(v < 0n ? -v : v);
const diferenciaDe = (texto: string): ResultadoEnFila | null => {
  const v = centavosDelTexto(texto);
  if (v === null || v === 0n) return null;
  return { tono: "atencion", texto: `Diferencia de ${formatoPesos(magnitud(v))}` };
};
const sinFilas = (n: number): ResultadoEnFila => ({ tono: "transito", texto: n <= 0 ? "Sin filas" : plural(n, "fila", "filas") });

/** El resultado de un reporte de Conciliación bancaria (y de cualquier otro: cuántas filas dejó, como R56). */
export function resultadoDeReporte(r: { titulo: string; periodo: string; filas: readonly Fila[] }): ResultadoEnFila {
  const { filas } = r;
  if (filas.length === 0) return sinFilas(0);
  switch (r.titulo) {
    case "Tarjeta de crédito": {
      // motores/conciliacion/tarjeta.ts: «Qué pasó» es «Cruzada…», «Sin factura» o «Por revisar».
      const sin = filas.filter((f) => f["Qué pasó"] === "Sin factura");
      if (sin.length > 0) {
        const total = sin.reduce((n, f) => n + (centavosDelTexto(f["Valor"] ?? "") ?? 0n), 0n);
        return { tono: "atencion", texto: `${sin.length} sin factura · ${formatoPesos(magnitud(total))}` };
      }
      const porRevisar = filas.filter((f) => (f["Qué pasó"] ?? "").startsWith("Por revisar")).length;
      return porRevisar > 0 ? { tono: "revisar", texto: `${porRevisar} por revisar` } : { tono: "bien", texto: "Todo cruzado" };
    }
    case "Créditos": {
      // motores/conciliacion/credito.ts: una fila por cuota; la del mes del reporte dice su diferencia contra la tabla.
      const delMes = filas.filter((f) => (f["Fecha"] ?? "").startsWith(r.periodo));
      if (delMes.length === 0) return { tono: "transito", texto: "Sin cuota en el mes" };
      for (const f of delMes) {
        const d = diferenciaDe(f["Diferencia"] ?? "");
        if (d) return d;
      }
      return delMes.some((f) => (f["Qué pasó"] ?? "").includes("Por revisar") || (f["Qué pasó"] ?? "").includes("por revisar")) ? { tono: "revisar", texto: "Por revisar" } : { tono: "bien", texto: "Sin diferencia" };
    }
    case "Extracto del banco": {
      const sin = filas.filter((f) => f["estado"] === "Sin cruzar").length;
      return sin > 0 ? { tono: "atencion", texto: `${sin} sin cruzar` } : { tono: "bien", texto: "Todo cruzado" };
    }
    case "Gastos bancarios": {
      const total = filas.find((f) => f["gasto"] === "Total");
      if (!total) return sinFilas(filas.length);
      if (total["diferencia"] === "Sin leer") return { tono: "transito", texto: "Sin leer de World Office" };
      return diferenciaDe(total["diferencia"] ?? "") ?? { tono: "bien", texto: "Cuadra" };
    }
    case "Cierre de caja diario": {
      const sin = filas.filter((f) => f["Estado"] === "Sin cuadrar").length;
      const con = filas.filter((f) => f["Estado"] === "Con diferencia").length;
      if (sin === 0 && con === 0) return { tono: "bien", texto: "Todo cuadrado" };
      const partes = [sin > 0 ? plural(sin, "día sin cuadrar", "días sin cuadrar") : "", con > 0 ? `${con} con diferencia` : ""].filter((p) => p !== "");
      return { tono: "atencion", texto: partes.join(" · ") };
    }
    default:
      return sinFilas(filas.length);
  }
}

/** Las filas del reporte de Inventarios, en un grupo por clase («Materia prima», «Aseo», «Empaques»), en el orden en
 *  que las dejó el motor. Lo que no dice su clase es materia prima (como nucleo/clases-inventario.ts). */
export function filasPorClase<T extends Fila>(filas: readonly T[]): { clase: string; filas: T[] }[] {
  const grupos: { clase: string; filas: T[] }[] = [];
  for (const f of filas) {
    const clase = f["clase"] || "Materia prima";
    const grupo = grupos.find((g) => g.clase === clase);
    if (grupo) grupo.filas.push(f);
    else grupos.push({ clase, filas: [f] });
  }
  return grupos;
}

/** El resultado de una clase de Inventarios: lo fuera de tolerancia (cuánto y de qué, si es uno), lo sin contar, los
 *  ajustes por revisar o «Todo en rango». Las palabras son las de la columna «resultado» del motor. */
export function resultadoDeLaClase(filas: readonly Fila[]): ResultadoEnFila {
  if (filas.length === 0) return sinFilas(0);
  const resultado = (f: Fila) => f["resultado"] ?? "";
  const fuera = filas.filter((f) => resultado(f).startsWith("Fuera de tolerancia"));
  const sinContar = filas.filter((f) => resultado(f).startsWith("Sin contar") || resultado(f).startsWith("Sin existencia inicial")).length;
  if (fuera.length === 1 && sinContar === 0) {
    const f = fuera[0]!;
    return { tono: "atencion", texto: `${f["diferencia"] ?? ""} de ${sinCodigo(f["producto"] ?? "")}`.trim() };
  }
  if (fuera.length > 0 || sinContar > 0) {
    return { tono: "atencion", texto: [fuera.length > 0 ? `${fuera.length} fuera de tolerancia` : "", sinContar > 0 ? `${sinContar} sin contar` : ""].filter((p) => p !== "").join(" · ") };
  }
  const ajustes = filas.filter((f) => resultado(f) === "Ajuste por revisar").length;
  return ajustes > 0 ? { tono: "revisar", texto: plural(ajustes, "ajuste por revisar", "ajustes por revisar") } : { tono: "bien", texto: "Todo en rango" };
}

// La maqueta muestra cinco: producto, la existencia contra la que se compara, el conteo, la diferencia y el resultado.
const A_LA_VISTA: readonly (readonly string[])[] = [["producto"], ["existencia_teorica", "existencia_world_office"], ["conteo_fisico"], ["diferencia"], ["resultado"]];

/** Las columnas de la tabla de una clase que van a la vista (en el panel); las demás, detrás de «Ver todas las columnas». */
export function columnasALaVista(columnas: readonly string[]): string[] {
  return A_LA_VISTA.map((opciones) => opciones.find((c) => columnas.includes(c))).filter((c): c is string => c !== undefined);
}

/** La fila de un proveedor en la sugerencia de compra: cuántos por pedir y el total estimado; o que alcanza. */
export function filaDelPedido(p: PedidoDeProveedor): { tono: TonoDeFila; detalle: string; valor: string } {
  const porPedir = p.renglones.filter(hayQueComprar).length;
  if (porPedir === 0) return { tono: "bien", detalle: "Alcanza: no hace falta pedirle nada", valor: "" };
  return { tono: p.nit === "" ? "atencion" : "revisar", detalle: `${porPedir} por pedir${p.nit === "" ? " · elige a quién" : ""}`, valor: formatoPesos(p.total) };
}

/** El veredicto de «Por revisar» de Planeación: a cuántos proveedores pedir y el total de la semana. */
export function veredictoDePlaneacion(c: { proveedores: number; total: Centavos; calculado: boolean }): Veredicto {
  if (!c.calculado) return { tono: "transito", frase: "Todavía no se ha calculado." };
  if (c.proveedores <= 0) return { tono: "bien", frase: "Con lo que hay alcanza para la semana." };
  return { tono: "revisar", frase: `Pedir a ${plural(c.proveedores, "proveedor", "proveedores")}.`, complemento: `Total estimado: ${formatoPesos(c.total)}.` };
}

type ReporteLeido = { titulo: string; periodo: string; filas: readonly Fila[] };

/** Cuántos reportes traen diferencia (en ámbar): en Conciliación, cada reporte; en Inventarios, cada clase de cada conteo. */
export function reportesConDiferencia(modulo: string, reportes: readonly ReporteLeido[]): number {
  if (modulo === "inventarios") return reportes.reduce((n, r) => n + filasPorClase(r.filas).filter((g) => resultadoDeLaClase(g.filas).tono === "atencion").length, 0);
  if (modulo === "conciliacion") return reportes.filter((r) => resultadoDeReporte(r).tono === "atencion").length;
  return 0;
}

/** Planeación: a cuántos proveedores hay que pedirles algo (uno por sede) y el total estimado de todo. */
export function resumenDePlaneacion(reportes: readonly ReporteLeido[]): { proveedores: number; total: Centavos } {
  const pedidos = reportes.flatMap((r) => pedidosPorProveedor(r.filas));
  return { proveedores: pedidos.length, total: centavos(pedidos.reduce((n, p) => n + p.total, 0n)) };
}
