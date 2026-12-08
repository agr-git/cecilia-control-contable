// Arma la salida exacta hacia World Office: la operación, la marca o el número externo con que se reconoce el
// envío, y el cuerpo de la especificación (docs/wo/openapi.json). Se guarda en la cola tal como saldrá.
// Es el único lugar donde un monto deja de ser centavos enteros (aDecimal), y donde un código del catálogo se
// cambia por el id de World Office (IdsDeWo, que sale del espejo catalogo_wo).
import { esquemaSalida, type Salida, type TerceroWo } from "./esquemas";
import { traducir } from "./rutas";

export interface LineaParaCuerpo {
  cuenta: string;
  tercero: string | null;
  centro_costo: string | null;
  descripcion: string | null;
  debito: bigint; // centavos
  credito: bigint; // centavos
}

export interface DocumentoParaCuerpo {
  modulo?: string;
  prefijo: string;
  numero: number;
  tipo_documento: string;
  fecha: string;
  tercero: string | null;
  concepto: string;
  lineas: LineaParaCuerpo[];
  // El ajuste de inventario: el producto y la diferencia en milésimas (positiva = faltante).
  // La compra causada por World Office (R2): su id, su tipo, el proveedor, el prefijo y los renglones que trajo.
  // (id_wo, tipo_wo, proveedor_id_wo, id_prefijo, concepto_wo y renglones_wo).
  datos?: Record<string, string | null | undefined>;
}

// Un renglón de la compra como lo trajo World Office (explicacion.datos.renglones_wo, del motor de compras).
interface RenglonWo {
  id: number;
  producto: string;
  producto_id_wo: number;
  unidad: string;
  cantidad: string;
  valor_unitario: string; // centavos
  valor: string; // centavos
  centro_costo: string | null;
  bodega: string | null;
  descripcion: string;
}

export interface SedeParaCuerpo {
  centro_costo_wo: string;
  bodega_wo: string;
}

// Los id de World Office que pide cada cuerpo. Un código sin id en el espejo da 0: la plataforma no lo conoce
// allá, y World Office lo rechaza con su código (TERCERO_ERRADO, CUENTA_CONTABLE_NO_ENCONTRADA…). Supuesto.
export interface IdsDeWo {
  empresa: number;
  moneda: number;
  formaPago: number;
  prefijo: number;
  terceroInterno: number;
  tercero(codigo: string): number;
  cuenta(codigo: string): number;
  centroCosto(codigo: string): number;
  bodega(codigo: string): number;
  producto(codigo: string): { id: number; unidad: string };
}

// R35: el sobrante de inventario (D131 [S]). La API no tiene entrada de almacén: se digita en World Office.
export const MENSAJE_POR_DIGITAR = "Por digitar en World Office: la API no tiene entrada de almacén. Descargue el archivo y digítelo allá como entrada de almacén; no gasta cupo.";

export class SinRutaEnWo extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "SinRutaEnWo";
  }
}

// Una compra que World Office causó y que nadie cambió: ya está allá, no hay nada que enviar (R2). Al aprobarla
// queda revisada, en World Office, sin pasar por la cola ni gastar cupo.
// R30: también el egreso que World Office ya tenía (D128, 2e): alguien lo registró allá y la plataforma no lo repite.
export class SinCambiosEnWo extends Error {
  constructor(readonly idWo: string, mensaje = "World Office ya tiene esta compra tal como se aprobó: no se envía nada.") {
    super(mensaje);
    this.name = "SinCambiosEnWo";
  }
}

// Centavos enteros a pesos con dos decimales. Exacto mientras el monto quepa en un entero seguro.
export function aDecimal(centavos: bigint): number {
  if (centavos < 0n || centavos > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Monto fuera de rango para el cuerpo");
  return Number(centavos) / 100;
}

// La llave de origen al inicio del concepto: [PLT-<tipo>-<número>]. Decisión propia (docs/contrato-wo.md).
export function marcaDe(documento: { prefijo: string; tipo_documento: string; numero: number }): string {
  return `[${documento.prefijo}-${documento.tipo_documento}-${documento.numero}]`;
}

// Prefijo y número externos de una compra o una salida de almacén: el prefijo de la plataforma con su tipo, y el número.
export function externoDe(documento: { prefijo: string; tipo_documento: string; numero: number }): { prefijoExterno: string; numeroExterno: string } {
  return { prefijoExterno: `${documento.prefijo}-${documento.tipo_documento}`, numeroExterno: String(documento.numero) };
}

// Una compra en World Office no lleva cuenta en el renglón: la saca de la contabilización del producto. La
// plataforma usa un producto de concepto por cuenta (CTA-<cuenta>), sembrado en los dos catálogos. Supuesto.
export const productoDeCuenta = (cuenta: string): string => `CTA-${cuenta}`;

// CrearTerceroAPIPojo para un proveedor que World Office no conoce. Los id de tipo de identificación, ciudad,
// clasificación de impuestos, tipo de contribuyente y tipo de tercero son SUPUESTOS: salen de los listados de
// World Office (terceros/tiposIdentificacion, …), que la plataforma todavía no lee.
export function terceroParaCrear(proveedor: { identificacion: string; nombre: string; direccion?: string; telefono?: string; correo?: string }): TerceroWo {
  return {
    identificacion: proveedor.identificacion, idTerceroTipoIdentificacion: 6, primerNombre: proveedor.nombre.slice(0, 100), idCiudad: 1, idClasificacionImpuestos: 1,
    idTerceroTipoContribuyente: 1, idTerceroTipos: [2], responsabilidadFiscal: [], direccion: proveedor.direccion ?? "Sin dirección registrada",
    telefono: proveedor.telefono ?? "0000000", email: proveedor.correo ?? `proveedor-${proveedor.identificacion}@proveedores.test`, plazoDias: 30,
  };
}

export function armarSalida(documento: DocumentoParaCuerpo, sede: SedeParaCuerpo, ids: IdsDeWo): Salida {
  const debitos = documento.lineas.reduce((suma, l) => suma + l.debito, 0n);
  const creditos = documento.lineas.reduce((suma, l) => suma + l.credito, 0n);
  if (debitos !== creditos) throw new RangeError(`Documento descuadrado: débitos ${debitos} y créditos ${creditos}, en centavos. No se arma su cuerpo.`);
  if (!documento.tercero) throw new RangeError("El documento no tiene tercero. No se arma su cuerpo.");

  // R30: un egreso que World Office ya tiene no sale otra vez: queda «en World Office» sin cola ni cupo.
  const yaEsta = documento.datos?.ya_en_world_office;
  if (yaEsta) throw new SinCambiosEnWo(documento.datos?.id_wo_existente ?? "", `World Office ya tiene este egreso (${yaEsta}): no se envía nada.`);

  const diferencia = documento.datos?.diferencia_milesimas ? BigInt(documento.datos.diferencia_milesimas) : null;
  // R35: el ajuste agrupado por sede y conteo dice si son los faltantes (un SA) o los sobrantes (por digitar).
  const ajuste = documento.datos?.ajuste;
  const faltante = ajuste === "faltantes" ? true : ajuste === "sobrantes" ? false : diferencia !== null ? diferencia > 0n : null;
  const codigoSoporte = documento.datos?.codigo_wo ?? undefined;
  const prestacion = ["prima", "cesantias", "intereses"].includes(documento.datos?.liquidacion ?? "");
  const traduccion = traducir(documento.tipo_documento, {
    ...(documento.modulo ? { modulo: documento.modulo } : {}), ...(prestacion ? { prestacion } : {}), ...(faltante !== null ? { faltante } : {}), ...(codigoSoporte ? { codigoSoporte } : {}),
  });
  if (!traduccion) {
    throw new SinRutaEnWo(
      documento.tipo_documento === "NB"
        ? "El gasto bancario lo causa la conciliación de World Office: no sale por la API (decisión 0005)."
        : documento.tipo_documento === "AI"
          ? MENSAJE_POR_DIGITAR
          : documento.tipo_documento === "DS"
            ? "El documento soporte no tiene un código de tipo válido en el parámetro soportes.codigo_documento_soporte: no sale por la API."
            : `World Office no tiene una ruta para el tipo ${documento.tipo_documento}.`,
    );
  }

  const marca = marcaDe(documento);
  const concepto = `${marca} ${documento.concepto}`.slice(0, 250);
  const terceroId = ids.tercero(documento.tercero);
  const centroSede = ids.centroCosto(sede.centro_costo_wo);
  const bodegaSede = ids.bodega(sede.bodega_wo);

  if (traduccion.operacion === "crearDocContable") {
    return esquemaSalida.parse({
      operacion: "crearDocContable", codigoDocumento: traduccion.codigoDocumento, marca,
      cuerpo: {
        documentoTipo: traduccion.codigoDocumento, fecha: documento.fecha, empresaId: ids.empresa, terceroId, prefijoId: ids.prefijo, concepto,
        asientos: documento.lineas.map((l) => {
          const deLaLinea = l.tercero ? ids.tercero(l.tercero) : terceroId;
          return {
            cuentaContableId: ids.cuenta(l.cuenta), valorDebito: aDecimal(l.debito), valorCredito: aDecimal(l.credito), fechaVencimiento: documento.fecha,
            // Qué poner en la forma de pago de un asiento de nómina o de ICA es supuesto.
            formaPago: { formaPagoId: ids.formaPago, numeroDocumento: marca, fechaVencimiento: documento.fecha, terceroId: deLaLinea },
            terceroId: deLaLinea,
            ...(l.centro_costo ? { centroCostosId: ids.centroCosto(l.centro_costo) } : {}),
            ...(l.descripcion ? { concepto: l.descripcion.slice(0, 250) } : {}),
          };
        }),
      },
    });
  }

  const externo = externoDe(documento);
  const encabezado = {
    documentoTipo: traduccion.codigoDocumento, fecha: documento.fecha, idEmpresa: ids.empresa, idFormaPago: ids.formaPago, idMoneda: ids.moneda,
    idTerceroExterno: terceroId, idTerceroInterno: ids.terceroInterno, prefijo: ids.prefijo, concepto, ...externo,
  };

  if (traduccion.operacion === "crearSalidaAlmacen" && documento.datos?.renglones) {
    // R35: un renglón por producto, con su cantidad y su valor al costo promedio.
    const renglones = JSON.parse(documento.datos.renglones) as { producto: string; cantidad_milesimas: string; valor_centavos: string }[];
    if (!Array.isArray(renglones) || renglones.length === 0) throw new RangeError("El ajuste agrupado no trae sus renglones. No se arma su cuerpo.");
    const suma = renglones.reduce((n, r) => n + BigInt(r.valor_centavos), 0n);
    if (suma !== debitos) throw new RangeError(`Los renglones del ajuste suman ${suma} y el documento ${debitos}, en centavos. No se arma su cuerpo.`);
    return esquemaSalida.parse({
      operacion: "crearSalidaAlmacen", codigoDocumento: traduccion.codigoDocumento, ...externo,
      cuerpo: {
        ...encabezado,
        reglones: renglones.map((r) => {
          const producto = ids.producto(r.producto);
          const cantidad = Number(BigInt(r.cantidad_milesimas)) / 1000;
          const total = aDecimal(BigInt(r.valor_centavos));
          return { idInventario: producto.id, unidadMedida: producto.unidad, cantidad, valorUnitario: Math.round((total / cantidad) * 100) / 100, valorTotal: total, idBodega: bodegaSede, idCentroCosto: centroSede };
        }),
      },
    });
  }

  if (traduccion.operacion === "crearSalidaAlmacen") {
    const producto = ids.producto(documento.datos?.producto ?? "");
    const cantidad = Number(diferencia ?? 0n) / 1000;
    const total = aDecimal(debitos);
    return esquemaSalida.parse({
      operacion: "crearSalidaAlmacen", codigoDocumento: traduccion.codigoDocumento, ...externo,
      cuerpo: { ...encabezado, reglones: [{ idInventario: producto.id, unidadMedida: producto.unidad, cantidad, valorUnitario: Math.round((total / cantidad) * 100) / 100, valorTotal: total, idBodega: bodegaSede, idCentroCosto: centroSede }] },
    });
  }

  // R5: el documento soporte. Un renglón por soporte (cada débito), con el producto de concepto de su cuenta
  // (CTA-<cuenta>, SUPUESTO como en R1), cantidad 1 y su valor; el crédito al proveedor lo pone World Office.
  if (traduccion.operacion === "crearDocumentoSoporte") {
    const reglones = documento.lineas.filter((l) => l.debito > 0n).map((l) => {
      const producto = ids.producto(productoDeCuenta(l.cuenta));
      const valor = aDecimal(l.debito);
      return {
        idInventario: producto.id, unidadMedida: producto.unidad, cantidad: 1, valorUnitario: valor, valorTotal: valor,
        idBodega: bodegaSede, idCentroCosto: l.centro_costo ? ids.centroCosto(l.centro_costo) : centroSede, ...(l.descripcion ? { concepto: l.descripcion.slice(0, 250) } : {}),
      };
    });
    return esquemaSalida.parse({ operacion: "crearDocumentoSoporte", codigoDocumento: traduccion.codigoDocumento, ...externo, cuerpo: { ...encabezado, reglones } });
  }

  return salidaDeCorreccion(documento, traduccion.codigoDocumento, sede, ids);
}

// R2: la corrección de una compra que World Office causó desde la DIAN. Va por editarCompra con el id de la compra
// y el de cada renglón, los mismos productos, cantidades y valores, y solo el centro de costo y la bodega que la
// plataforma asignó. El concepto es el de World Office: no se le agrega marca, para no cambiar nada más.
// SUPUESTOS (docs/contrato-wo.md): que World Office deje editar una compra ya contabilizada y que haya que reenviar
// todos los renglones. Sin id de World Office no hay cuerpo: la plataforma no crea compras (prohibición 10).
function salidaDeCorreccion(documento: DocumentoParaCuerpo, codigoDocumento: string, sede: SedeParaCuerpo, ids: IdsDeWo): Salida {
  const datos = documento.datos ?? {};
  const idCompra = Number(datos.id_wo ?? "");
  if (!Number.isInteger(idCompra) || idCompra <= 0) {
    throw new SinRutaEnWo("Las compras con factura electrónica las causa World Office desde la DIAN: la plataforma no las crea, solo corrige las que ya están allá (decisión 0005).");
  }
  let renglones: RenglonWo[];
  try {
    renglones = JSON.parse(datos.renglones_wo ?? "[]") as RenglonWo[];
  } catch {
    renglones = [];
  }
  if (renglones.length === 0) throw new RangeError("La compra no trae sus renglones de World Office. No se arma la corrección.");
  // Las líneas de costo van primero, una por renglón y en su orden (motores/compras/motor.ts).
  const deCosto = documento.lineas.slice(0, renglones.length);
  const asignados = renglones.map((r, k) => ({ r, centro: deCosto[k]?.centro_costo ?? sede.centro_costo_wo, bodega: sede.bodega_wo }));
  if (asignados.every(({ r, centro, bodega }) => r.centro_costo === centro && r.bodega === bodega)) throw new SinCambiosEnWo(String(idCompra));

  const terceroId = Number(datos.proveedor_id_wo ?? "") || (documento.tercero ? ids.tercero(documento.tercero) : 0);
  return esquemaSalida.parse({
    operacion: "editarCompra", codigoDocumento, idCompra,
    cuerpo: {
      id: idCompra, documentoTipo: datos.tipo_wo ?? codigoDocumento, fecha: documento.fecha, idEmpresa: ids.empresa, idFormaPago: ids.formaPago, idMoneda: ids.moneda,
      idTerceroExterno: terceroId, idTerceroInterno: ids.terceroInterno, prefijo: Number(datos.id_prefijo ?? "") || ids.prefijo, concepto: (datos.concepto_wo ?? documento.concepto).slice(0, 250),
      reglones: asignados.map(({ r, centro, bodega }) => ({
        id: r.id, idInventario: r.producto_id_wo || ids.producto(r.producto).id, unidadMedida: r.unidad || "UND", cantidad: Number(r.cantidad),
        valorUnitario: aDecimal(BigInt(r.valor_unitario)), valorTotal: aDecimal(BigInt(r.valor)), idBodega: ids.bodega(bodega), idCentroCosto: ids.centroCosto(centro),
        ...(r.descripcion ? { concepto: r.descripcion.slice(0, 250) } : {}),
      })),
    },
  });
}
