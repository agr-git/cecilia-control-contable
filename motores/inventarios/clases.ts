// R34 · Lo propio de cada clase de producto de inventario: el empaque se gasta por plato para llevar y el aseo se mide
// por conteo, contra lo que se gastó los meses anteriores. Funciones puras: sin red, sin reloj y sin base.
// Cantidades en milésimas enteras de la unidad de compra (bigint). Todo es supuesto [S] (D118, D78).
import { normalizar } from "../lectura";
import type { CatalogoEntrada, EntradaMotor } from "../tipos";
import { formatoCantidad, milesimasDe, type ProductoDeInventario, type Venta } from "./consumo";

// --- Empaques ----------------------------------------------------------------------------------------

// Qué empaques lleva cada plato para llevar, por nombre de plato normalizado (catalogo_wo.datos.empaques del plato,
// en unidades de compra del empaque).
export function empaquesDePlatos(catalogo: readonly CatalogoEntrada[]): Map<string, { producto: string; cantidad: bigint }[]> {
  const platos = new Map<string, { producto: string; cantidad: bigint }[]>();
  for (const c of catalogo) {
    const lista = (c.datos ?? {})["empaques"];
    if (c.tipo !== "producto" || !Array.isArray(lista)) continue;
    const empaques: { producto: string; cantidad: bigint }[] = [];
    for (const e of lista as unknown[]) {
      const x = (e ?? {}) as Record<string, unknown>;
      const cantidad = milesimasDe(String(x["cantidad"] ?? ""));
      if (typeof x["producto"] === "string" && x["producto"] !== "" && cantidad !== null && cantidad > 0n) empaques.push({ producto: x["producto"], cantidad });
    }
    platos.set(normalizar(c.nombre), empaques);
  }
  return platos;
}

export interface ParteDeEmpaque {
  plato: string;
  paraLlevar: bigint;
  consumo: bigint;
  cuenta: string; // «Bandeja paisa: 40 para llevar × 1 und = 40 und»
}

// Lo que debió gastarse de cada empaque: platos para llevar × empaque del plato.
export function consumoDeEmpaques(ventas: readonly Venta[], platos: ReadonlyMap<string, { producto: string; cantidad: bigint }[]>, productos: ReadonlyMap<string, ProductoDeInventario>): Map<string, { total: bigint; partes: ParteDeEmpaque[] }> {
  const llevados = new Map<string, { plato: string; paraLlevar: bigint }>();
  for (const v of ventas) {
    if (v.paraLlevar === 0n) continue;
    const clave = normalizar(v.plato);
    llevados.set(clave, { plato: llevados.get(clave)?.plato ?? v.plato, paraLlevar: (llevados.get(clave)?.paraLlevar ?? 0n) + v.paraLlevar });
  }
  const consumo = new Map<string, { total: bigint; partes: ParteDeEmpaque[] }>();
  for (const [clave, { plato, paraLlevar }] of llevados) {
    for (const e of platos.get(clave) ?? []) {
      const producto = productos.get(e.producto);
      if (!producto || producto.clase !== "empaque") continue;
      const gastado = paraLlevar * e.cantidad;
      const acumulado = consumo.get(e.producto) ?? { total: 0n, partes: [] };
      acumulado.total += gastado;
      acumulado.partes.push({ plato, paraLlevar, consumo: gastado, cuenta: `${plato}: ${paraLlevar.toString()} para llevar × ${formatoCantidad(e.cantidad, producto.unidadCompra)} = ${formatoCantidad(gastado, producto.unidadCompra)}` });
      consumo.set(e.producto, acumulado);
    }
  }
  return consumo;
}

// --- Aseo y lo que había al empezar el mes -----------------------------------------------------------

export const mesAnterior = (mes: string): string => {
  const [anio = 0, numero = 1] = mes.split("-").map(Number);
  return numero === 1 ? `${anio - 1}-12` : `${anio}-${String(numero - 1).padStart(2, "0")}`;
};

// Cuántos meses anteriores se promedian para el consumo esperado del aseo [S].
export const MESES_PARA_COMPARAR = 3;

export interface HistoriaDeProducto {
  inicial: bigint | null; // el conteo del mes anterior: lo que había al empezar el mes
  consumos: { periodo: string; consumo: bigint }[]; // los últimos meses con conteo seguido, del más viejo al más nuevo
}

// Lo que dicen los conteos de los meses ya trabajados de un producto en una sede, antes del mes pedido. El consumo de un
// mes es el conteo del mes anterior más lo que entró, menos el conteo del mes; un mes sin el conteo anterior no cuenta.
export function historiaDe(conteos: NonNullable<EntradaMotor["conteosAnteriores"]>, sede: string, producto: string, mes: string): HistoriaDeProducto {
  const porMes = new Map<string, { fecha: string; cantidad: bigint; entradas: bigint }>();
  for (const c of conteos) {
    if (c.sede_id !== sede || c.producto !== producto || c.periodo >= mes) continue;
    const previo = porMes.get(c.periodo);
    if (previo && previo.fecha > c.fecha) continue; // con dos conteos en el mes, manda el último (y, el mismo día, el que llega después)
    porMes.set(c.periodo, { fecha: c.fecha, cantidad: BigInt(c.cantidad_milesimas), entradas: BigInt(c.entradas_milesimas ?? "0") });
  }
  const consumos: { periodo: string; consumo: bigint }[] = [];
  let periodo = mesAnterior(mes);
  while (consumos.length < MESES_PARA_COMPARAR) {
    const este = porMes.get(periodo);
    const antes = porMes.get(mesAnterior(periodo));
    if (!este || !antes) break;
    consumos.unshift({ periodo, consumo: antes.cantidad + este.entradas - este.cantidad });
    periodo = mesAnterior(periodo);
  }
  return { inicial: porMes.get(mesAnterior(mes))?.cantidad ?? null, consumos };
}
