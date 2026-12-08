// Lo que comparten inventarios y planeación: leer ventas, recetas, existencias, entradas y conteos, y calcular el
// consumo teórico. Funciones puras: sin red, sin reloj y sin base.
// Las cantidades van en milésimas enteras de la unidad de compra del producto (bigint); nunca punto flotante.
//   Consumo teórico = platos vendidos × cantidad de la receta ÷ rendimiento, llevado a la unidad de compra.
import { centavos, type Centavos } from "../../nucleo/dinero";
import { esFecha, leerCsv, normalizar } from "../lectura";
import type { CatalogoEntrada, FuenteEntrada, SedeEntrada } from "../tipos";

// --- Cantidades ------------------------------------------------------------------------------------

// «12.5» → 12500n. Hasta tres decimales, con punto. Nulo si no es una cantidad.
export function milesimasDe(texto: string): bigint | null {
  const partes = /^(-?)(\d+)(?:\.(\d{1,3}))?$/.exec(texto.trim());
  if (!partes) return null;
  const [, signo, entero = "0", fraccion = ""] = partes;
  const magnitud = BigInt(entero) * 1000n + BigInt(fraccion.padEnd(3, "0") || "0");
  return signo === "-" ? -magnitud : magnitud;
}

// 18750n, «kg» → «18,75 kg». Coma decimal y punto de miles, como los pesos.
export function formatoCantidad(milesimas: bigint, unidad: string): string {
  const negativo = milesimas < 0n;
  const magnitud = negativo ? -milesimas : milesimas;
  const entero = (magnitud / 1000n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const fraccion = (magnitud % 1000n).toString().padStart(3, "0").replace(/0+$/, "");
  return `${negativo ? "-" : ""}${entero}${fraccion === "" ? "" : `,${fraccion}`} ${unidad}`.trim();
}

// División entera con redondeo a la mitad hacia arriba, para cantidades no negativas.
export function dividir(numerador: bigint, denominador: bigint): bigint {
  if (denominador <= 0n) throw new RangeError("El denominador debe ser positivo");
  const negativo = numerador < 0n;
  const magnitud = negativo ? -numerador : numerador;
  const cociente = (magnitud * 2n + denominador) / (denominador * 2n);
  return negativo ? -cociente : cociente;
}

// --- Unidades --------------------------------------------------------------------------------------

export interface UnidadesDeProducto {
  unidadCompra: string;
  unidadReceta: string;
  factor: bigint; // unidades de receta por unidad de compra
}

// Tabla de conversión (docs/prd.md, punto ciego 27): cuántas unidades menores caben en la unidad de compra.
const CONVERSION: Record<string, Record<string, bigint>> = { kg: { kg: 1n, g: 1000n }, l: { l: 1n, ml: 1000n }, und: { und: 1n } };

// Cuántas unidades de `unidad` hacen una unidad de compra del producto. Nulo: no se pueden convertir.
// Primero la unidad de compra, después la equivalencia propia del producto (caja de 24 unidades) y al final la tabla.
export function factorDe(unidad: string, producto: UnidadesDeProducto): bigint | null {
  const pedida = unidad.trim().toLowerCase();
  const compra = producto.unidadCompra.trim().toLowerCase();
  if (pedida === "") return null;
  if (pedida === compra) return 1n;
  if (pedida === producto.unidadReceta.trim().toLowerCase() && producto.factor > 0n) return producto.factor;
  return CONVERSION[compra]?.[pedida] ?? null;
}

// Consumo en milésimas de la unidad de compra. `cantidad` va en milésimas de la unidad de la receta y
// `rendimiento` en milésimas de punto porcentual (80 % = 80000n): lo que se aprovecha de lo que se compra.
export function consumoDe(vendido: bigint, cantidad: bigint, rendimiento: bigint, factor: bigint): bigint {
  if (rendimiento <= 0n || factor <= 0n) throw new RangeError("El rendimiento y el factor deben ser positivos");
  return dividir(vendido * cantidad * 100_000n, rendimiento * factor);
}

// --- Productos del catálogo ------------------------------------------------------------------------

// R34: la clase de cada producto de inventario (catalogo_wo.datos.clase_producto, D118 [S]). Sin clase, materia prima.
export type ClaseDeProducto = "materia_prima" | "aseo" | "empaque";
export const CLASES: readonly ClaseDeProducto[] = ["materia_prima", "aseo", "empaque"];
export const NOMBRE_DE_CLASE: Record<ClaseDeProducto, string> = { materia_prima: "Materia prima", aseo: "Aseo", empaque: "Empaques" };
const claseDe = (entrada: CatalogoEntrada): ClaseDeProducto => {
  const clase = String((entrada.datos ?? {})["clase_producto"] ?? "");
  return clase === "aseo" || clase === "empaque" ? clase : "materia_prima";
};

export interface ProductoDeInventario extends UnidadesDeProducto {
  codigo: string;
  nombre: string;
  clase: ClaseDeProducto;
  costo: Centavos; // costo promedio por unidad de compra. En el demo, el del simulador
  cuenta: string | null;
}

export const etiquetaDe = (producto: { codigo: string; nombre: string }): string => `${producto.nombre} (${producto.codigo})`;

// R24 (D118 [S]): aseo y empaques son productos de inventario con su propia clase. Desde R34 el motor de inventarios
// los calcula por clase y desde R36 el de planeación también los sugiere. Un motor que lee solo la materia prima pasa por
// alto las filas de aseo y empaques que trae un archivo (el parámetro `suministros` de leerSede).
// Los códigos de los productos de aseo y empaques del catálogo.
export function suministrosDe(catalogo: readonly CatalogoEntrada[]): Set<string> {
  return new Set(catalogo.filter((c) => c.tipo === "producto" && claseDe(c) !== "materia_prima").map((c) => c.codigo));
}

// Los productos del catálogo que traen su unidad de compra, de las clases pedidas (por omisión, solo materia prima),
// ordenados por clase y por código.
export function productosDe(catalogo: readonly CatalogoEntrada[], clases: readonly ClaseDeProducto[] = ["materia_prima"]): Map<string, ProductoDeInventario> {
  const productos = new Map<string, ProductoDeInventario>();
  for (const entrada of catalogo) {
    if (entrada.tipo !== "producto" || !clases.includes(claseDe(entrada))) continue;
    const datos = entrada.datos ?? {};
    const unidadCompra = typeof datos["unidad_compra"] === "string" ? datos["unidad_compra"] : "";
    if (unidadCompra === "") continue;
    const factor = typeof datos["factor"] === "number" && Number.isInteger(datos["factor"]) && datos["factor"] > 0 ? BigInt(datos["factor"]) : 0n;
    const costo = typeof datos["costo_promedio_centavos"] === "string" && /^\d+$/.test(datos["costo_promedio_centavos"]) ? BigInt(datos["costo_promedio_centavos"]) : 0n;
    productos.set(entrada.codigo, {
      codigo: entrada.codigo, nombre: entrada.nombre, clase: claseDe(entrada), unidadCompra, unidadReceta: typeof datos["unidad_receta"] === "string" ? datos["unidad_receta"] : unidadCompra,
      factor, costo: centavos(costo), cuenta: typeof datos["cuenta"] === "string" && datos["cuenta"] !== "" ? datos["cuenta"] : null,
    });
  }
  // Por código, para que los reportes salgan siempre en el mismo orden, llegue el catálogo como llegue.
  return new Map([...productos].sort(([a, x], [b, y]) => CLASES.indexOf(x.clase) - CLASES.indexOf(y.clase) || a.localeCompare(b, "en")));
}

// --- Lectura de las fuentes de una sede ------------------------------------------------------------

export interface Venta {
  fecha: string;
  plato: string;
  cantidad: bigint; // platos
  paraLlevar: bigint; // R34: cuántos de esos platos fueron para llevar (columna opcional para_llevar, D136 [S])
  fuente: FuenteEntrada;
}

export interface IngredienteDeReceta {
  producto: string;
  nombre: string;
  cantidad: bigint; // milésimas de `unidad`
  unidad: string;
  rendimiento: bigint; // milésimas de punto porcentual
}

export interface Receta {
  plato: string;
  ingredientes: IngredienteDeReceta[];
}

export interface Movimiento {
  fecha: string;
  producto: string;
  cantidad: bigint; // milésimas de la unidad de compra
}

export interface Conteo {
  fuente: FuenteEntrada;
  fecha: string;
  cantidades: Map<string, bigint>; // solo lo que sí se contó
}

export interface DatosDeSede {
  ventas: Venta[];
  recetas: Map<string, Receta>; // por nombre de plato normalizado
  iniciales: Map<string, Map<string, bigint>>; // por mes y producto
  entradas: Movimiento[];
  conteos: Conteo[]; // por fecha; con la misma fecha, manda el archivo más reciente
  ilegibles: { fuente: FuenteEntrada; motivo: string }[];
}

export const TIPOS_DE_FUENTE = ["conteo", "ventas", "entradas", "existencias_iniciales", "recetas"] as const;

const COLUMNAS: Record<(typeof TIPOS_DE_FUENTE)[number], readonly string[]> = {
  conteo: ["fecha", "producto", "cantidad"],
  ventas: ["fecha", "plato", "cantidad"],
  entradas: ["fecha", "producto", "cantidad"],
  existencias_iniciales: ["producto", "cantidad"],
  recetas: ["plato", "producto", "cantidad", "rendimiento_por_ciento"],
};

export const columnasDe = (tipo: string): readonly string[] => COLUMNAS[tipo as (typeof TIPOS_DE_FUENTE)[number]] ?? [];

// Una cantidad de un archivo de existencias, llevada a la unidad de compra. Sin unidad, es la de compra.
function enUnidadDeCompra(cantidad: bigint, unidad: string, producto: ProductoDeInventario): bigint | null {
  if (unidad.trim() === "") return cantidad;
  const factor = factorDe(unidad, producto);
  return factor === null ? null : dividir(cantidad, factor);
}

// Lee todo lo que una sede tiene cargado en inventarios, en el orden en que llega (el más reciente al final):
// sus propios archivos y las recetas de toda la empresa. Un archivo repetido (la misma huella otra vez) no suma.
export function leerSede(fuentes: readonly FuenteEntrada[], sede: SedeEntrada, productos: ReadonlyMap<string, ProductoDeInventario>, suministros: ReadonlySet<string> = new Set()): DatosDeSede {
  const datos: DatosDeSede = { ventas: [], recetas: new Map(), iniciales: new Map(), entradas: [], conteos: [], ilegibles: [] };

  for (const fuente of fuentes) {
    const deLaSede = fuente.sede_id === sede.id;
    if (!deLaSede && !(fuente.sede_id === null && fuente.tipo === "recetas")) continue;
    if (fuente.ocurrencia > 1 || columnasDe(fuente.tipo).length === 0) continue;
    const csv = leerCsv(fuente.contenido, columnasDe(fuente.tipo));
    if (!csv.legible) {
      datos.ilegibles.push({ fuente, motivo: csv.motivo });
      continue;
    }
    const falla = (fila: number, razon: string): string => `La fila ${fila + 2} ${razon}`;
    let motivo = "";

    if (fuente.tipo === "ventas") {
      const ventas: Venta[] = [];
      for (const [k, fila] of csv.filas.entries()) {
        const fecha = fila["fecha"] ?? "";
        const plato = fila["plato"] ?? "";
        if (!esFecha(fecha)) motivo = falla(k, `trae una fecha que no es AAAA-MM-DD: «${fecha}»`);
        else if (plato === "") motivo = falla(k, "no dice qué plato se vendió");
        else if (!/^\d+$/.test(fila["cantidad"] ?? "")) motivo = falla(k, `trae una cantidad que no es un número entero de platos: «${fila["cantidad"] ?? ""}»`);
        else if (!/^\d*$/.test((fila["para_llevar"] ?? "").trim())) motivo = falla(k, `trae en para_llevar algo que no es un número entero de platos: «${fila["para_llevar"] ?? ""}»`);
        else if (BigInt((fila["para_llevar"] ?? "").trim() || "0") > BigInt(fila["cantidad"] ?? "0")) motivo = falla(k, "trae más platos para llevar que platos vendidos");
        if (motivo !== "") break;
        ventas.push({ fecha, plato, cantidad: BigInt(fila["cantidad"] ?? "0"), paraLlevar: BigInt((fila["para_llevar"] ?? "").trim() || "0"), fuente });
      }
      if (motivo === "") datos.ventas.push(...ventas);
    } else if (fuente.tipo === "recetas") {
      const recetas = new Map<string, Receta>();
      for (const [k, fila] of csv.filas.entries()) {
        const plato = fila["plato"] ?? "";
        const cantidad = milesimasDe(fila["cantidad"] ?? "");
        const rendimiento = milesimasDe(fila["rendimiento_por_ciento"] === "" ? "100" : fila["rendimiento_por_ciento"] ?? "100");
        if (plato === "" || (fila["producto"] ?? "") === "") motivo = falla(k, "no dice el plato o el producto");
        else if (cantidad === null || cantidad <= 0n) motivo = falla(k, `trae una cantidad que no es un número mayor que cero: «${fila["cantidad"] ?? ""}»`);
        else if (rendimiento === null || rendimiento <= 0n || rendimiento > 100_000n) motivo = falla(k, `trae un rendimiento que no está entre 0 y 100 por ciento: «${fila["rendimiento_por_ciento"] ?? ""}»`);
        if (motivo !== "" || cantidad === null || rendimiento === null) break;
        const receta = recetas.get(normalizar(plato)) ?? { plato, ingredientes: [] };
        receta.ingredientes.push({ producto: fila["producto"] ?? "", nombre: fila["ingrediente"] ?? "", cantidad, unidad: fila["unidad"] ?? "", rendimiento });
        recetas.set(normalizar(plato), receta);
      }
      // Un archivo de recetas más reciente reemplaza, plato por plato, lo que decía el anterior.
      if (motivo === "") for (const [clave, receta] of recetas) datos.recetas.set(clave, receta);
    } else {
      const filas: Movimiento[] = [];
      for (const [k, fila] of csv.filas.entries()) {
        const fecha = fuente.tipo === "existencias_iniciales" ? "" : fila["fecha"] ?? "";
        const producto = productos.get(fila["producto"] ?? "");
        const escrita = fila["cantidad"] ?? "";
        if (fuente.tipo === "conteo" && escrita === "") continue; // producto sin contar
        if (!producto && suministros.has(fila["producto"] ?? "")) continue; // aseo o empaques, donde no se calculan (planeación)
        const cantidad = milesimasDe(escrita);
        if (fuente.tipo !== "existencias_iniciales" && !esFecha(fecha)) motivo = falla(k, `trae una fecha que no es AAAA-MM-DD: «${fecha}»`);
        else if (!producto) motivo = falla(k, `nombra el producto «${fila["producto"] ?? ""}», que no está en el catálogo`);
        else if (cantidad === null || (fuente.tipo !== "entradas" && cantidad < 0n)) motivo = falla(k, `trae una cantidad que no es un número: «${escrita}»`);
        if (motivo !== "" || !producto || cantidad === null) break;
        const enCompra = enUnidadDeCompra(cantidad, fila["unidad"] ?? "", producto);
        if (enCompra === null) {
          motivo = falla(k, `trae ${producto.nombre} en «${fila["unidad"] ?? ""}», que no se puede convertir a ${producto.unidadCompra}`);
          break;
        }
        filas.push({ fecha, producto: producto.codigo, cantidad: enCompra });
      }
      if (motivo === "") {
        if (fuente.tipo === "entradas") datos.entradas.push(...filas);
        else if (fuente.tipo === "existencias_iniciales") {
          const delMes = datos.iniciales.get(fuente.periodo) ?? new Map<string, bigint>();
          for (const fila of filas) delMes.set(fila.producto, fila.cantidad);
          datos.iniciales.set(fuente.periodo, delMes);
        } else {
          for (const fecha of [...new Set(filas.map((f) => f.fecha))]) {
            const conteo: Conteo = { fuente, fecha, cantidades: new Map(filas.filter((f) => f.fecha === fecha).map((f) => [f.producto, f.cantidad])) };
            datos.conteos = [...datos.conteos.filter((c) => c.fecha !== fecha), conteo];
          }
          // Un archivo de conteo sin ninguna cantidad sigue siendo un conteo: uno al que le falta todo.
          if (filas.length === 0) {
            const fecha = csv.filas.map((f) => f["fecha"] ?? "").find((f) => esFecha(f));
            if (fecha) datos.conteos = [...datos.conteos.filter((c) => c.fecha !== fecha), { fuente, fecha, cantidades: new Map() }];
          }
        }
      }
    }
    if (motivo !== "") datos.ilegibles.push({ fuente, motivo });
  }
  datos.conteos.sort((a, b) => a.fecha.localeCompare(b.fecha));
  return datos;
}

// --- Consumo teórico -------------------------------------------------------------------------------

export interface ParteDeConsumo {
  plato: string;
  vendido: bigint;
  consumo: bigint;
  cuenta: string; // «Bandeja paisa: 100 × 200 g ÷ 80 % = 25 kg»
}

export interface PlatoSinReceta {
  plato: string;
  vendido: bigint;
  razon: string;
  fuente: FuenteEntrada; // el archivo de ventas donde aparece
}

export interface ConsumoTeorico {
  porProducto: Map<string, { total: bigint; partes: ParteDeConsumo[] }>;
  sinReceta: PlatoSinReceta[];
}

// Lo que debió gastarse de cada producto según lo vendido. Un plato sin receta, o con un ingrediente que no se
// puede convertir, queda en `sinReceta` y no detiene al resto: los demás ingredientes sí cuentan.
export function consumoTeorico(ventas: readonly Venta[], recetas: ReadonlyMap<string, Receta>, productos: ReadonlyMap<string, ProductoDeInventario>): ConsumoTeorico {
  const vendidos = new Map<string, { plato: string; vendido: bigint; fuente: FuenteEntrada }>();
  for (const venta of ventas) {
    const clave = normalizar(venta.plato);
    const previo = vendidos.get(clave);
    vendidos.set(clave, { plato: previo?.plato ?? venta.plato, vendido: (previo?.vendido ?? 0n) + venta.cantidad, fuente: venta.fuente });
  }

  const resultado: ConsumoTeorico = { porProducto: new Map(), sinReceta: [] };
  for (const [clave, { plato, vendido, fuente }] of vendidos) {
    if (vendido === 0n) continue;
    const receta = recetas.get(clave);
    if (!receta) {
      resultado.sinReceta.push({ plato, vendido, fuente, razon: "El plato se vendió y no está en el archivo de recetas: no se sabe qué ingredientes gastó" });
      continue;
    }
    const problemas: string[] = [];
    for (const ingrediente of receta.ingredientes) {
      const producto = productos.get(ingrediente.producto);
      if (!producto) {
        problemas.push(`la receta nombra el producto «${ingrediente.producto}», que no está en el catálogo`);
        continue;
      }
      const unidad = ingrediente.unidad.trim() === "" ? producto.unidadReceta : ingrediente.unidad.trim();
      const factor = factorDe(unidad, producto);
      if (factor === null) {
        problemas.push(`la receta pide ${producto.nombre} en «${unidad}», que no se puede convertir a ${producto.unidadCompra}`);
        continue;
      }
      const consumo = consumoDe(vendido, ingrediente.cantidad, ingrediente.rendimiento, factor);
      const merma = ingrediente.rendimiento === 100_000n ? "" : ` ÷ ${formatoCantidad(ingrediente.rendimiento, "%")}`;
      const acumulado = resultado.porProducto.get(producto.codigo) ?? { total: 0n, partes: [] };
      acumulado.total += consumo;
      acumulado.partes.push({ plato, vendido, consumo, cuenta: `${plato}: ${vendido.toString()} × ${formatoCantidad(ingrediente.cantidad, unidad)}${merma} = ${formatoCantidad(consumo, producto.unidadCompra)}` });
      resultado.porProducto.set(producto.codigo, acumulado);
    }
    if (problemas.length > 0) resultado.sinReceta.push({ plato, vendido, fuente, razon: `En la receta de este plato, ${problemas.join("; ")}` });
  }
  return resultado;
}

// Suma de movimientos por producto que cumplen una condición sobre la fecha.
export function sumarPorProducto(movimientos: readonly Movimiento[], incluye: (fecha: string) => boolean): Map<string, bigint> {
  const suma = new Map<string, bigint>();
  for (const m of movimientos) if (incluye(m.fecha)) suma.set(m.producto, (suma.get(m.producto) ?? 0n) + m.cantidad);
  return suma;
}
