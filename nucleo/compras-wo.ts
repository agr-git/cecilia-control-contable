// Traduce lo que responde World Office de una compra (fila de listarDocumentoCompra, encabezado de getComprasId y
// renglones de getRenglonesByDocumentoEncabezado) a la compra leída que procesa el motor (CompraLeida). Función
// pura: el espejo del catálogo (catalogo_wo) cambia los id de World Office por códigos de la plataforma.
// Los montos llegan en decimales y salen en centavos enteros, leídos como texto: nunca punto flotante.
// Lo causado desde la DIAN se reconoce por el prefijo que la empresa configuró para la causación automática
// (documentación pública de World Office, consultada el 28/11/2026: «Cada documento sincronizado se identifica por su
// prefijo»), en el parámetro wo.prefijo.causacion_dian. Sin él, por el modo AUTOMATICO (respaldo).
// SUPUESTOS (docs/contrato-wo.md): que lo causado desde la DIAN llegue con modo AUTOMATICO, que los renglones de una
// compra se lean con la ruta de ventas, que el IVA y la cuenta de cada renglón sean los del producto, y que una
// nota crédito diga en docAsociado qué factura corrige.
import type { CompraLeida, RenglonLeido } from "../motores/tipos";

export interface FilaDelEspejo {
  tipo: unknown;
  codigo: unknown;
  id_wo: unknown;
  datos?: unknown;
}

export interface Espejo {
  codigo(tipo: string, id: unknown): string | null;
  datos(tipo: string, id: unknown): Record<string, unknown>;
}

const texto = (valor: unknown): string => (typeof valor === "string" ? valor : valor === null || valor === undefined ? "" : String(valor));
const objeto = (valor: unknown): Record<string, unknown> => (typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {});

export function espejoDe(filas: readonly FilaDelEspejo[]): Espejo {
  const mapa = new Map<string, { codigo: string; datos: Record<string, unknown> }>();
  for (const f of filas) {
    if (f.id_wo === null || f.id_wo === undefined) continue;
    mapa.set(`${texto(f.tipo)}:${texto(f.id_wo)}`, { codigo: texto(f.codigo), datos: objeto(f.datos) });
  }
  return {
    codigo: (tipo, id) => mapa.get(`${tipo}:${texto(id)}`)?.codigo ?? null,
    datos: (tipo, id) => mapa.get(`${tipo}:${texto(id)}`)?.datos ?? {},
  };
}

// El parámetro de los prefijos (wo.prefijo.causacion_dian, wo.prefijo.gastos_bancarios): una lista separada por comas.
export function prefijosDe(valor: unknown): string[] {
  return texto(valor).split(",").map((p) => p.trim().toUpperCase()).filter((p) => p !== "");
}

// ¿World Office causó esta compra desde la DIAN? Con prefijos configurados decide el prefijo de la fila (lo publicado);
// sin ellos, el modo AUTOMATICO (SUPUESTO: ningún texto público dice qué modo trae la causación automática).
export function esCausadaDesdeLaDian(fila: Record<string, unknown>, prefijos: readonly string[]): boolean {
  if (prefijos.length > 0) return prefijos.includes(texto(fila["prefijo"]).trim().toUpperCase());
  return fila["modoGeneracionDocumento"] === "AUTOMATICO";
}

// World Office solo causa facturas desde la DIAN: «Notas crédito, notas débito y otros documentos electrónicos no están
// incluidos en el alcance actual» (página de la causación automática, consultada el 28/11/2026).
export const AVISO_NOTAS_CREDITO = "World Office no causa notas crédito desde la DIAN: las que se leen llegan digitadas en World Office. Revísalas contra el XML del proveedor.";

// Un monto decimal de World Office («396620», «1234.5») en centavos enteros, como texto. Nulo si no es un monto.
export function aCentavos(valor: unknown): string | null {
  const escrito = typeof valor === "number" ? (Number.isFinite(valor) ? String(valor) : "") : texto(valor).trim();
  const m = /^(\d+)(?:\.(\d+))?$/.exec(escrito);
  if (!m) return null;
  const decimales = (m[2] ?? "").padEnd(2, "0");
  if (/[1-9]/.test(decimales.slice(2))) return null; // más de dos decimales con valor: no es un monto en pesos
  return (BigInt(m[1] ?? "0") * 100n + BigInt(decimales.slice(0, 2))).toString();
}

export function compraLeidaDe(
  tipo: "FC" | "NCC",
  fila: Record<string, unknown>,
  encabezado: Record<string, unknown> | null,
  renglones: readonly Record<string, unknown>[],
  espejo: Espejo,
): CompraLeida {
  const tercero = objeto(encabezado?.["terceroExterno"]);
  const idTercero = Number(fila["idTerceroExterno"] ?? tercero["id"] ?? 0);
  const asociado = objeto(encabezado?.["docAsociado"]);
  const renglonDe = (r: Record<string, unknown>): RenglonLeido => {
    const inventario = objeto(r["inventario"]);
    const idProducto = Number(inventario["id"] ?? 0);
    const datos = espejo.datos("producto", idProducto);
    const iva = Number(datos["iva_por_ciento"]);
    const cuenta = texto(datos["cuenta"]);
    return {
      id_wo: Number(r["id"] ?? 0),
      producto: espejo.codigo("producto", idProducto) ?? "",
      producto_id_wo: idProducto,
      unidad: texto(objeto(r["unidadMedida"])["codigo"]) || texto(datos["unidad_compra"] ?? datos["unidad"]) || "UND",
      descripcion: texto(r["concepto"]) || texto(inventario["descripcion"]),
      cantidad: texto(r["cantidad"]) || "0",
      valor_unitario: aCentavos(r["valorUnitario"]) ?? "0",
      valor: aCentavos(r["valorTotalRenglon"]) ?? "0",
      iva_por_ciento: Number.isInteger(iva) ? iva : null,
      cuenta: cuenta === "" ? null : cuenta,
      centro_costo: espejo.codigo("centro_costo", objeto(r["centroCosto"])["id"]),
      bodega: espejo.codigo("bodega", objeto(r["inventarioBodega"])["id"]),
    };
  };
  return {
    id_wo: Number(fila["id"]),
    tipo,
    fecha: texto(fila["fecha"]).slice(0, 10),
    proveedor: {
      id_wo: idTercero,
      identificacion: texto(tercero["identificacion"]) || espejo.codigo("tercero", idTercero) || "",
      nombre: texto(fila["terceroExterno"]) || texto(tercero["nombreCompleto"]),
    },
    prefijo_externo: texto(fila["prefijoExterno"]),
    numero_externo: texto(fila["numeroExterno"]),
    id_prefijo: fila["idPrefijo"] === null || fila["idPrefijo"] === undefined ? null : Number(fila["idPrefijo"]),
    concepto: texto(fila["concepto"]),
    valor_total: aCentavos(fila["valorTotal"]) ?? "0",
    modo: texto(fila["modoGeneracionDocumento"]),
    fecha_modificacion: texto(fila["fechaModificacion"]),
    cufe: texto(asociado["cufe"]) || null,
    factura_que_corrige: texto(asociado["numeroDocumento"]) || null,
    // R3: la forma de pago dice si la compra es a crédito (y pide recibo del bien). Del encabezado (FormaPagoPojo,
    // verificado en la especificación) o, si no viene, del id del listado por el espejo.
    forma_pago: texto(objeto(encabezado?.["formaPago"])["codigo"]) || espejo.codigo("forma_pago", fila["idFormaPago"]) || null,
    renglones: renglones.map(renglonDe),
  };
}

// El primer y el último día de un mes «AAAA-MM», para el filtro de fecha del listado. Aritmética de calendario.
export function rangoDelMes(periodo: string): [string, string] {
  const [anio, mes] = periodo.split("-").map(Number);
  const ultimo = new Date(Date.UTC(anio ?? 2000, mes ?? 1, 0)).getUTCDate();
  return [`${periodo}-01`, `${periodo}-${String(ultimo).padStart(2, "0")}`];
}
