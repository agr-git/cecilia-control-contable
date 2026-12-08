// R34: el conteo de inventario que la sede hace en «Mi sede». Los productos de inventario del catálogo (los que traen su
// unidad de compra), en tres grupos y en el orden en que se cuentan: materia prima, aseo y empaques (D118 [S]). Lo que
// se guarda es el mismo archivo de conteo que se subía en Inventarios («fecha,producto,nombre,cantidad,unidad»): el
// motor lo lee igual. Funciones puras.
import { CLASES_DE_INVENTARIO, type ClaseDeInventario } from "./clases-inventario";

export interface ProductoDelConteo {
  codigo: string;
  nombre: string;
  unidad: string; // la de compra
}

export interface GrupoDelConteo {
  clase: ClaseDeInventario;
  nombre: string;
  productos: ProductoDelConteo[];
}

export function gruposDelConteo(catalogo: readonly { tipo: string; codigo: string; nombre: string; datos?: unknown }[]): GrupoDelConteo[] {
  const grupos = CLASES_DE_INVENTARIO.map((c): GrupoDelConteo => ({ clase: c.clave, nombre: c.nombre, productos: [] }));
  for (const c of catalogo) {
    const datos = (c.datos ?? {}) as Record<string, unknown>;
    const unidad = typeof datos["unidad_compra"] === "string" ? datos["unidad_compra"].trim() : "";
    if (c.tipo !== "producto" || unidad === "") continue;
    const clase = datos["clase_producto"] === "aseo" || datos["clase_producto"] === "empaque" ? datos["clase_producto"] : "materia_prima";
    grupos.find((g) => g.clase === clase)?.productos.push({ codigo: c.codigo, nombre: c.nombre, unidad });
  }
  for (const g of grupos) g.productos.sort((a, b) => a.codigo.localeCompare(b.codigo, "en"));
  return grupos.filter((g) => g.productos.length > 0);
}

// «12,5» o «12.5» → 12500n (milésimas de la unidad). Sin separador de miles [S]: en un conteo no se escriben miles.
// El mismo patrón va en el campo (PATRON_DE_CANTIDAD), para que el navegador marque el campo malo sin borrar lo escrito.
export const PATRON_DE_CANTIDAD = "\\d+(,\\d{1,3}|\\.\\d{1,2})?";
export function cantidadDelConteo(texto: string): bigint | null {
  // Con coma, hasta tres decimales; con punto, hasta dos: «1.000» puede ser mil o uno, y no se adivina.
  const partes = /^(\d+)(?:,(\d{1,3})|\.(\d{1,2}))?$/.exec(texto.trim());
  if (!partes) return null;
  return BigInt(partes[1] ?? "0") * 1000n + BigInt((partes[2] ?? partes[3] ?? "").padEnd(3, "0") || "0");
}

const enArchivo = (milesimas: bigint): string => {
  const fraccion = (milesimas % 1000n).toString().padStart(3, "0").replace(/0+$/, "");
  return `${(milesimas / 1000n).toString()}${fraccion === "" ? "" : `.${fraccion}`}`;
};

export type ConteoArmado = { ok: true; csv: string; contados: number; sinContar: number } | { ok: false; errores: { codigo: string; mensaje: string }[] };

// El archivo de conteo del día con lo que se escribió. Lo vacío queda sin contar (el motor lo dice si tuvo movimiento).
export function csvDelConteo(fecha: string, grupos: readonly GrupoDelConteo[], valores: Readonly<Record<string, string>>): ConteoArmado {
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(fecha)) return { ok: false, errores: [{ codigo: "", mensaje: "No se reconoció el día del conteo." }] };
  const filas: string[] = [];
  const errores: { codigo: string; mensaje: string }[] = [];
  let sinContar = 0;
  for (const p of grupos.flatMap((g) => g.productos)) {
    const escrito = (valores[p.codigo] ?? "").trim();
    if (escrito === "") {
      sinContar += 1;
      continue;
    }
    const cantidad = cantidadDelConteo(escrito);
    if (cantidad === null) {
      errores.push({ codigo: p.codigo, mensaje: `${p.nombre}: escribe un número, con coma para los decimales (14,5).` });
      continue;
    }
    filas.push([fecha, p.codigo, p.nombre.replace(/[,\n\r"]/g, " "), enArchivo(cantidad), p.unidad].join(","));
  }
  if (errores.length > 0) return { ok: false, errores };
  if (filas.length === 0) return { ok: false, errores: [{ codigo: "", mensaje: "No escribiste ninguna cantidad: cuenta al menos un producto." }] };
  return { ok: true, csv: ["fecha,producto,nombre,cantidad,unidad", ...filas].join("\n") + "\n", contados: filas.length, sinContar };
}

// R34, revisión de interfaz: el aviso del conteo rechazado. Con un error, el mensaje tal cual; con varios productos mal
// escritos, una frase que dice cuántos y cuáles, con la instrucción una sola vez y sin pasar de 600 caracteres (lo que
// muestra el aviso).
const INSTRUCCION = ": escribe un número, con coma para los decimales (14,5).";
export function mensajeDelConteoRechazado(errores: readonly { codigo: string; mensaje: string }[]): string {
  const malos = errores.filter((e) => e.mensaje.endsWith(INSTRUCCION));
  if (errores.length === 1 || malos.length !== errores.length) return errores.map((e) => e.mensaje).join(" ").slice(0, 600);
  const nombres = malos.map((e) => e.mensaje.slice(0, -INSTRUCCION.length));
  const cola = " Escribe un número, con coma para los decimales (14,5). Nada se guardó.";
  const cabeza = `${nombres.length} cantidades no se entendieron: `;
  const lista = (n: number): string => {
    const vistos = nombres.slice(0, n);
    const resto = nombres.length - n;
    if (resto === 0) return vistos.length === 1 ? `${vistos[0]}.` : `${vistos.slice(0, -1).join(", ")} y ${vistos.at(-1)}.`;
    return `${vistos.join(", ")} y ${resto} más.`;
  };
  let n = nombres.length;
  while (n > 1 && (cabeza + lista(n) + cola).length > 600) n -= 1;
  return cabeza + lista(n) + cola;
}

// R61 · Mi sede limpia: los tres grupos del conteo van plegados y cada cabecera dice cuántos faltan por contar. Un
// campo vacío (o con solo espacios) no está contado; un cero sí.
export function faltanPorContar(grupo: GrupoDelConteo, valores: Readonly<Record<string, string>>): number {
  return grupo.productos.filter((p) => (valores[`cantidad-${p.codigo}`] ?? "").trim() === "").length;
}

/** «20 por contar», «18 de 20 por contar», «Los 20 contados» (uno: «1 por contar», «Contado»). */
export function resumenDelGrupo(total: number, faltan: number): string {
  if (faltan <= 0) return total === 1 ? "Contado" : `Los ${total} contados`;
  return faltan >= total ? `${total} por contar` : `${faltan} de ${total} por contar`;
}
