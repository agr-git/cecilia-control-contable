// R36 · A qué proveedor pedir cada renglón de la sugerencia de compra, el pedido por proveedor y su texto para WhatsApp.
// Funciones puras: sin red, sin reloj y sin base. El dinero va en centavos enteros (bigint).
//   El proveedor sugerido es el de la última compra del producto en esa sede (compras que World Office causó y que
//   tienen sede); si la sede nunca lo compró, el proveedor habitual del catálogo (catalogo_wo.datos.proveedor) [S].
import { centavos, formatoPesos, type Centavos } from "../../nucleo/dinero";
import type { CatalogoEntrada, EntradaMotor, FilaReporte } from "../tipos";

export const SIN_PROVEEDOR = "Sin proveedor conocido";

export interface ProveedorSugerido {
  nit: string; // "" si no hay ninguno
  nombre: string;
  deDondeSale: string;
}

type UltimaCompra = NonNullable<EntradaMotor["ultimasCompras"]>[number];

// La última compra de cada producto por sede: «sede|producto» → la compra. Con la misma fecha, manda la que llega después.
export function ultimaCompraPorProducto(compras: readonly UltimaCompra[]): Map<string, UltimaCompra> {
  const ultima = new Map<string, UltimaCompra>();
  for (const c of compras) {
    if (c.producto === "" || c.proveedor === "") continue;
    const clave = `${c.sede_id}|${c.producto}`;
    const previa = ultima.get(clave);
    if (!previa || previa.fecha <= c.fecha) ultima.set(clave, c);
  }
  return ultima;
}

// D152 (B): las compras que se leen para el proveedor, una por renglón y con su sede. La sede es la que le fijó quien
// revisó la compra; si nadie la ha revisado, la de la bodega del renglón y, si esa no es de ninguna sede, la de su centro
// de costo. Sin ninguna, el renglón no cuenta. Es un dato de operación: lo contable sigue contando solo lo revisado.
export interface CompraParaElProveedor {
  sede_id: string | null;
  fecha: string;
  proveedor: string;
  renglones: readonly { producto: string; bodega?: string; centro_costo?: string }[];
}

export function comprasParaElProveedor(
  compras: readonly CompraParaElProveedor[],
  sedes: readonly { id: string; bodega_wo: string; centro_costo_wo: string }[],
): UltimaCompra[] {
  const porBodega = new Map(sedes.filter((s) => s.bodega_wo !== "").map((s) => [s.bodega_wo, s.id]));
  const porCentro = new Map(sedes.filter((s) => s.centro_costo_wo !== "").map((s) => [s.centro_costo_wo, s.id]));
  return compras.flatMap((c) => c.renglones.flatMap((r) => {
    const sede = c.sede_id ?? porBodega.get(r.bodega ?? "") ?? porCentro.get(r.centro_costo ?? "");
    return sede ? [{ sede_id: sede, producto: r.producto, proveedor: c.proveedor, fecha: c.fecha.slice(0, 10) }] : [];
  }));
}

export function proveedorDe(sedeId: string, producto: string, ultimas: ReadonlyMap<string, UltimaCompra>, catalogo: readonly CatalogoEntrada[]): ProveedorSugerido {
  const nombreDe = (nit: string): string => catalogo.find((c) => c.tipo === "tercero" && c.codigo === nit)?.nombre ?? `NIT ${nit}`;
  const compra = ultimas.get(`${sedeId}|${producto}`);
  if (compra) return { nit: compra.proveedor, nombre: nombreDe(compra.proveedor), deDondeSale: `La última compra de este producto en la sede, del ${compra.fecha}` };
  const habitual = catalogo.find((c) => c.tipo === "producto" && c.codigo === producto)?.datos?.["proveedor"];
  if (typeof habitual === "string" && habitual !== "") return { nit: habitual, nombre: nombreDe(habitual), deDondeSale: "No hay compras de este producto en la sede: el proveedor habitual del catálogo (supuesto)" };
  return { nit: "", nombre: SIN_PROVEEDOR, deDondeSale: "No hay compras de este producto en la sede ni un proveedor habitual en el catálogo: elige a quién pedirlo" };
}

export interface PedidoDeProveedor {
  proveedor: string;
  nit: string;
  renglones: FilaReporte[];
  total: Centavos;
}

const cuantoCompra = (fila: FilaReporte): bigint => {
  const texto = fila["costo_estimado_centavos"] ?? "";
  return /^\d+$/.test(texto) ? BigInt(texto) : 0n;
};
export const hayQueComprar = (fila: FilaReporte): boolean => !/^0(\s|$)/.test(fila["comprar"] ?? "0");

// Los renglones de una sugerencia agrupados por proveedor, con el total estimado. Por omisión, solo lo que hay que
// comprar (el pedido); con `conTodo`, también lo que alcanza (la vista completa). Por nombre; «sin proveedor», al final.
export function pedidosPorProveedor(filas: readonly FilaReporte[], opciones: { conTodo?: boolean } = {}): PedidoDeProveedor[] {
  const grupos = new Map<string, PedidoDeProveedor>();
  for (const fila of filas) {
    if (!opciones.conTodo && !hayQueComprar(fila)) continue;
    const nit = fila["proveedor_nit"] ?? "";
    const proveedor = fila["proveedor"] || SIN_PROVEEDOR;
    const clave = nit === "" ? `~${proveedor}` : nit;
    const grupo = grupos.get(clave) ?? { proveedor, nit, renglones: [], total: centavos(0n) };
    grupo.renglones.push(fila);
    grupo.total = centavos(grupo.total + cuantoCompra(fila));
    grupos.set(clave, grupo);
  }
  return [...grupos.values()].sort((a, b) => Number(a.nit === "") - Number(b.nit === "") || a.proveedor.localeCompare(b.proveedor, "es"));
}

// «Carne de res (P001)» → «Carne de res»: al proveedor no le sirve el código de la plataforma.
export const sinCodigo = (etiqueta: string): string => etiqueta.replace(/\s*\([^()]*\)$/, "");

// El texto que se copia para pegar en WhatsApp. La plataforma no lo envía: lo pega quien hace el pedido.
export function textoDelPedido(sede: string, pedido: PedidoDeProveedor): string {
  const renglones = pedido.renglones.filter(hayQueComprar).map((f) => `- ${f["comprar"] ?? ""} de ${sinCodigo(f["ingrediente"] ?? "")}`);
  return [`Pedido para ${pedido.proveedor}, sede ${sede}:`, ...renglones, `Total estimado: ${formatoPesos(pedido.total)} (con el costo promedio; el precio lo confirma el proveedor).`].join("\n");
}
