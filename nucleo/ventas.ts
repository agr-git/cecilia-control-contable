// R6 · Ventas del punto de venta (decisión 0005, e). Funciones puras: sin red, sin reloj y sin base.
// Una venta llega de uno de dos lados, según lo que diga la sede (`sedes.origen_ventas`):
//   · World Office POS: la fila de listarDocumentoVenta más sus renglones (getRenglonesByDocumentoEncabezado). La
//     plataforma no escribe ninguna venta: solo las lee.
//   · Otro POS: la exportación que sube la sede, un renglón por plato de cada tiquete.
// De las dos sale la misma `VentaPos`, que guarda la tabla `ventas_pos`. De ella salen el cierre de caja diario, el
// cruce con los datáfonos y el archivo de ventas por plato que leen inventarios, planeación e impuestos sin cambiar
// sus motores.
// SUPUESTOS (docs/contrato-wo.md, «Ventas: solo lectura»): el código del documento equivalente POS (parámetro
// ventas.codigo_documento_pos), que la sede se reconozca por el centro de costo de los renglones, que la forma de pago
// del listado separe efectivo, tarjeta débito, tarjeta crédito y transferencia (parámetro ventas.medios_de_pago), que
// la propina llegue como un renglón con el producto PROPINA y que el impuesto al consumo sea lo que el valor total
// trae por encima de los renglones.
// Los montos van en centavos enteros, como texto; nunca punto flotante.
import { aCentavos, type Espejo } from "./compras-wo";
import { centavos, multiplicarPorTasa, type Tasa } from "./dinero";

export type OrigenVentas = "wo_pos" | "otro_pos";
export const ORIGENES_DE_VENTAS: readonly OrigenVentas[] = ["wo_pos", "otro_pos"];
export const NOMBRE_DEL_ORIGEN: Record<OrigenVentas, string> = { wo_pos: "World Office POS", otro_pos: "Otro punto de venta" };

export type MedioDePago = "efectivo" | "tarjeta_debito" | "tarjeta_credito" | "transferencia";
export const MEDIOS: readonly MedioDePago[] = ["efectivo", "tarjeta_debito", "tarjeta_credito", "transferencia"];
export const NOMBRE_DEL_MEDIO: Record<MedioDePago, string> = { efectivo: "Efectivo", tarjeta_debito: "Tarjeta débito", tarjeta_credito: "Tarjeta crédito", transferencia: "Transferencia" };

// El producto con que llega la propina en un renglón de World Office POS (SUPUESTO).
export const PRODUCTO_PROPINA = "PROPINA";

export interface RenglonDeVenta {
  plato: string;
  cantidad: number; // platos, entero
  precio_unitario: string; // centavos, sin impuesto al consumo
  total: string; // centavos, sin impuesto al consumo
  para_llevar?: number; // R24 [S]: cuántos fueron para llevar; ausente si ninguno
}

export interface VentaPos {
  llave: string; // «wo:<id>» o «pos:<sede>:<ticket>»: no se guarda dos veces
  origen: OrigenVentas;
  id_wo: number | null;
  sede_id: string | null; // nula: no se supo de qué sede es
  fecha: string;
  numero: string;
  terminal: string;
  forma_pago: string; // el código tal cual llega
  base: string; // centavos: los platos, sin impuesto al consumo ni propina
  impoconsumo: string;
  propina: string;
  total: string; // lo cobrado: base + impuesto al consumo + propina
  renglones: RenglonDeVenta[];
}

const texto = (valor: unknown): string => (typeof valor === "string" ? valor : valor === null || valor === undefined ? "" : String(valor));
const objeto = (valor: unknown): Record<string, unknown> => (typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {});
// R24 [S]: cuántos del renglón fueron para llevar. World Office POS no lo trae en la especificación (el doble sí, como
// supuesto); en el archivo de otro POS es la columna opcional «para_llevar». Solo se anota si es un entero mayor que cero.
const paraLlevar = (valor: unknown): { para_llevar?: number } => {
  const n = Number(texto(valor).trim() || "0");
  return Number.isInteger(n) && n > 0 ? { para_llevar: n } : {};
};
const suma = (valores: readonly string[]): bigint => valores.reduce((s, v) => s + BigInt(v), 0n);

// «EFECTIVO:efectivo,TDEBITO:tarjeta_debito» → mapa del código de la forma de pago al medio. Lo que no está, nulo.
export function mediosDePago(parametro: string): Map<string, MedioDePago> {
  const mapa = new Map<string, MedioDePago>();
  for (const par of parametro.split(",")) {
    const [codigo, medio] = par.split(":").map((x) => x.trim());
    if (codigo && medio && (MEDIOS as readonly string[]).includes(medio)) mapa.set(codigo.toUpperCase(), medio as MedioDePago);
  }
  return mapa;
}

// Una venta de World Office POS. `sedePorCentro` traduce el código del centro de costo a la sede.
export function ventaLeidaDe(
  fila: Record<string, unknown>,
  renglones: readonly Record<string, unknown>[],
  espejo: Espejo,
  sedePorCentro: (centro: string) => string | null,
): VentaPos {
  const platos: RenglonDeVenta[] = [];
  let propina = 0n;
  let sede: string | null = null;
  for (const r of renglones) {
    const inventario = objeto(r["inventario"]);
    const codigo = espejo.codigo("producto", inventario["id"]) ?? texto(inventario["codigo"]);
    const total = aCentavos(r["valorTotalRenglon"]) ?? "0";
    const centro = espejo.codigo("centro_costo", objeto(r["centroCosto"])["id"]);
    if (sede === null && centro !== null) sede = sedePorCentro(centro);
    if (codigo === PRODUCTO_PROPINA) {
      propina += BigInt(total);
      continue;
    }
    platos.push({
      plato: texto(r["concepto"]) || texto(inventario["descripcion"]) || codigo,
      cantidad: Number(r["cantidad"] ?? 0),
      precio_unitario: aCentavos(r["valorUnitario"]) ?? "0",
      total,
      ...paraLlevar(r["paraLlevar"]),
    });
  }
  const total = BigInt(aCentavos(fila["valorTotal"]) ?? "0");
  const base = suma(platos.map((p) => p.total));
  const impoconsumo = total - base - propina;
  return {
    llave: `wo:${texto(fila["id"])}`,
    origen: "wo_pos",
    id_wo: Number(fila["id"]),
    sede_id: sede,
    fecha: texto(fila["fecha"]).slice(0, 10),
    numero: `${texto(fila["prefijo"])}${texto(fila["prefijo"]) === "" ? "" : "-"}${texto(fila["numero"])}`,
    terminal: texto(fila["terminal"]),
    forma_pago: texto(fila["formaPago"]) || espejo.codigo("forma_pago", fila["idFormaPago"]) || "",
    base: base.toString(),
    impoconsumo: (impoconsumo < 0n ? 0n : impoconsumo).toString(),
    propina: propina.toString(),
    total: total.toString(),
    renglones: platos,
  };
}

// --- La exportación de otro POS --------------------------------------------------------------------

export const COLUMNAS_DEL_POS = ["fecha", "ticket", "terminal", "forma_pago", "plato", "cantidad", "precio_unitario", "total", "impoconsumo", "propina"] as const;

const centavosDePesos = (escrito: string): string | null => aCentavos(escrito.trim() === "" ? "0" : escrito.trim());

// Un archivo «fecha,ticket,terminal,forma_pago,plato,cantidad,precio_unitario,total,impoconsumo,propina», un renglón
// por plato de cada tiquete, en pesos. Devuelve las ventas o el motivo por el que no se pudo leer.
export function ventasDelArchivo(contenido: string, sedeId: string): { ok: true; ventas: VentaPos[] } | { ok: false; motivo: string } {
  const lineas = contenido.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  const encabezado = (lineas[0] ?? "").split(",").map((c) => c.trim().toLowerCase());
  const falta = COLUMNAS_DEL_POS.filter((c) => !encabezado.includes(c));
  if (falta.length > 0) return { ok: false, motivo: `Al archivo del punto de venta le faltan las columnas ${falta.join(", ")}` };
  const col = (fila: string[], nombre: string): string => (fila[encabezado.indexOf(nombre)] ?? "").trim();
  const porTicket = new Map<string, VentaPos>();
  for (const [k, linea] of lineas.slice(1).entries()) {
    const fila = linea.split(",");
    const fecha = col(fila, "fecha");
    const ticket = col(fila, "ticket");
    const cantidad = col(fila, "cantidad");
    const [precio, total, impo, propina] = ["precio_unitario", "total", "impoconsumo", "propina"].map((c) => centavosDePesos(col(fila, c)));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, motivo: `La fila ${k + 2} trae una fecha que no es AAAA-MM-DD: «${fecha}»` };
    if (ticket === "") return { ok: false, motivo: `La fila ${k + 2} no trae el número del tiquete` };
    if (!/^\d+$/.test(cantidad) || precio == null || total == null || impo == null || propina == null) return { ok: false, motivo: `La fila ${k + 2} trae una cantidad o un valor que no es un número` };
    const llave = `pos:${sedeId}:${ticket}`;
    const venta: VentaPos = porTicket.get(llave) ?? {
      llave, origen: "otro_pos", id_wo: null, sede_id: sedeId, fecha, numero: ticket, terminal: col(fila, "terminal"), forma_pago: col(fila, "forma_pago").toUpperCase(),
      base: "0", impoconsumo: "0", propina: "0", total: "0", renglones: [],
    };
    const plato = col(fila, "plato");
    if (plato !== "") venta.renglones.push({ plato, cantidad: Number(cantidad), precio_unitario: precio, total, ...paraLlevar(encabezado.includes("para_llevar") ? col(fila, "para_llevar") : "") });
    venta.base = (BigInt(venta.base) + BigInt(total)).toString();
    venta.impoconsumo = (BigInt(venta.impoconsumo) + BigInt(impo)).toString();
    venta.propina = (BigInt(venta.propina) + BigInt(propina)).toString();
    venta.total = (BigInt(venta.base) + BigInt(venta.impoconsumo) + BigInt(venta.propina)).toString();
    porTicket.set(llave, venta);
  }
  return { ok: true, ventas: [...porTicket.values()] };
}

// Lo vendido con tarjeta (débito y crédito, con su propina) por sede y día: lo que debe liquidar el datáfono.
export function tarjetaPorDia(ventas: readonly VentaPos[], medios: ReadonlyMap<string, MedioDePago>): { sede_id: string; fecha: string; valor: bigint }[] {
  const porDia = new Map<string, bigint>();
  for (const v of ventas) {
    if (v.sede_id === null) continue;
    const medio = medios.get(v.forma_pago.toUpperCase());
    if (medio !== "tarjeta_debito" && medio !== "tarjeta_credito") continue;
    const clave = `${v.sede_id}|${v.fecha}`;
    porDia.set(clave, (porDia.get(clave) ?? 0n) + BigInt(v.total));
  }
  return [...porDia].map(([clave, valor]) => {
    const [sede_id = "", fecha = ""] = clave.split("|");
    return { sede_id, fecha, valor };
  }).sort((a, b) => a.sede_id.localeCompare(b.sede_id) || a.fecha.localeCompare(b.fecha));
}

// --- Las ventas por plato para inventarios, planeación e impuestos ---------------------------------

const pesos = (centavos: bigint): string => {
  const entero = centavos / 100n;
  const resto = centavos % 100n;
  return resto === 0n ? entero.toString() : `${entero}.${resto.toString().padStart(2, "0")}`;
};

// El archivo de ventas por plato y por día que inventarios ya sabe leer («fecha,plato,cantidad,precio_unitario,total,
// impoconsumo», en pesos). El impuesto al consumo de cada plato del día es su total por la tarifa (la de la venta, que
// es la del parámetro impoconsumo.tarifa), redondeado al peso. Por fecha, y dentro del día en el orden en que aparece
// cada plato.
export function csvDeVentasPorPlato(ventas: readonly VentaPos[], tarifa: Tasa): string {
  const dias = new Map<string, Map<string, { cantidad: number; precio: string; total: bigint; paraLlevar: number }>>();
  for (const v of [...ventas].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    const dia = dias.get(v.fecha) ?? new Map();
    for (const r of v.renglones) {
      const previo = dia.get(r.plato);
      dia.set(r.plato, { cantidad: (previo?.cantidad ?? 0) + r.cantidad, precio: previo?.precio ?? r.precio_unitario, total: (previo?.total ?? 0n) + BigInt(r.total), paraLlevar: (previo?.paraLlevar ?? 0) + (r.para_llevar ?? 0) });
    }
    dias.set(v.fecha, dia);
  }
  // R34: cuántos fueron para llevar, para el consumo de empaques (D136 [S]).
  const filas = ["fecha,plato,cantidad,precio_unitario,total,impoconsumo,para_llevar"];
  for (const [fecha, dia] of dias) {
    for (const [plato, x] of dia) {
      const impuesto = multiplicarPorTasa(centavos(x.total), tarifa); // al peso, mitad hacia arriba
      filas.push([fecha, plato, x.cantidad, pesos(BigInt(x.precio)), pesos(x.total), pesos(impuesto), x.paraLlevar].join(","));
    }
  }
  return filas.join("\n") + "\n";
}
