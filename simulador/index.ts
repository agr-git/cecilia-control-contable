// Generador de octubre de 2026: una empresa ficticia con tres sedes, sus fuentes sin procesar y sus anomalías.
// Función pura: sin red, sin reloj y sin base. La misma semilla produce la misma salida, byte a byte.
// Todo dato es inventado: nombres, identificaciones y correos (.test).
import { crearAzar, huellaDe, idDe } from "./azar";
import {
  CUENTAS, CUENTAS_V3, EMPRESA, MODULOS, MODULOS_CON_PERIODO, MODULOS_DEL_AUXILIAR, MODULOS_DEL_COLABORADOR, OTROS_TERCEROS, PERIODO, PERIODO_CERRADO, PLATO_SIN_RECETA,
  PLATOS, PRODUCTOS, PROVEEDOR_NUEVO, PROVEEDORES, SEDES, SUMINISTROS, TIPOS_DOCUMENTO, USUARIOS, type ClaveModulo, type Sede,
} from "./catalogo";
import { anticiposDe, auxiliarDeImpuestos, CREDITO, egresoRegistradoEnWo, extractoDeTarjeta, gastosCausadosPorWo, movimientosDeBancosEnOctubre, tablaDelCredito, type AnticipoSembrado, type ContableCausadoSembrado } from "./bancos";
import { correosDelBuzon, type CorreoSembrado } from "./buzon";
import { generarCompras, type DocumentoCompra } from "./compras";
import { CUENTA_DESCUADRADA, generarHistorico, PARTIDA_PAGADA_EN_OCTUBRE, type Historico } from "./historico";
import { generarOperacion, recetasCsv, type OperacionDeSede, type TiqueteSimulado } from "./operacion";
import { PARAMETROS, REGLAS } from "./parametros";

export const SEMILLA = 20261001;

export type Valor = string | number | boolean | null | Valor[] | { [clave: string]: Valor };
export type Fila = Record<string, Valor>;

// En el orden en que se insertan, por sus llaves foráneas.
// compras_wo (R2): el historial de septiembre, compras que World Office causó y que el contador ya revisó.
// recibos_bien (R3): lo que cada sede confirmó que le llegó de las compras de octubre.
// arqueos_caja (R6): el efectivo que cada sede contó al cuadrar la caja de cada día.
export const TABLAS_SEMBRADAS = ["empresas", "sedes", "perfiles", "permisos", "catalogo_wo", "parametros", "reglas", "creditos", "fuentes", "compras_wo", "recibos_bien", "arqueos_caja", "periodos", "bitacora"] as const;
export type TablaSembrada = (typeof TABLAS_SEMBRADAS)[number];

// Las anomalías de docs/handoff.md, «Datos sembrados», en el mismo orden.
export const CLAVES_ANOMALIA = [
  "proveedor_nuevo", "factura_duplicada", "factura_total_distinto", "tercero_falta_en_doble",
  "pago_sin_factura", "cobro_bancario", "deposito_datafono_menor", "faltante_ingrediente",
  "plato_sin_receta", "novedad_sin_fecha", "sede_sin_extracto", "municipio_sin_tarifa",
  "item_sin_regla", "retencion_datafono_distinta", "editado_en_world_office", "saldo_historico_descuadrado",
  // R2: la historia de las compras que causó World Office (tasks/r2-compras-leidas-de-wo.md).
  "compra_sin_sede", "compra_cuenta_distinta", "compra_fuera_de_tolerancia", "compra_sede_por_historial", "compra_sede_por_regla",
  // R3: el recibo del bien (tasks/r3-recibo-del-bien.md).
  "compra_sin_recibo", "compra_recibida_distinto",
  // R4: el buzón de recepción (tasks/r4-buzon-de-correo.md).
  "compra_no_llego",
  // R6: ventas, caja y datáfonos (tasks/r6-ventas-y-caja.md).
  "caja_sin_cuadrar", "diferencia_de_efectivo", "forma_pago_desconocida",
] as const;
export type ClaveAnomalia = (typeof CLAVES_ANOMALIA)[number];

export interface Anomalia {
  clave: ClaveAnomalia;
  anomalia: string; // como la nombra docs/handoff.md
  dondeAparece: string; // módulo y motivo con que debe salir
  // fuente: vive en archivos sembrados · ausencia: es algo que falta · en_vivo: nace durante el demo · otro_bloque: la siembra otro bloque
  // world_office: vive en una compra que el doble de World Office causó desde la DIAN (R2)
  // tabla: vive en una tabla sembrada que no es una fuente (R6: lo que contó la sede al cuadrar la caja)
  clase: "fuente" | "ausencia" | "en_vivo" | "otro_bloque" | "world_office" | "tabla";
  sede: string | null;
  fuentes: string[]; // nombres de las fuentes sembradas donde vive
  vive: string; // dónde está exactamente
}

export interface UsuarioDelMes {
  id: string;
  correo: string;
  nombre: string;
  rol: "dueno" | "contador" | "auxiliar" | "colaborador";
  sede: string | null;
}

export interface MesSembrado {
  semilla: number;
  periodo: string;
  empresaId: string;
  usuarios: UsuarioDelMes[];
  tablas: Record<TablaSembrada, Fila[]>;
  anomalias: Anomalia[];
  // R4: los correos de octubre del buzón de recepción, con su UID (simulador/buzon.ts).
  buzon: CorreoSembrado[];
  // R42: el movimiento contable del escritorio, de enero de 2024 a septiembre de 2026, con el contrato de R23. No se
  // siembra: es el archivo de ejemplo que se carga en /migracion (public/ejemplos/historico-movimiento.csv).
  exportacionDelEscritorio: Omit<Historico, "abiertas">;
  // R24: lo que había de aseo y empaques en cada sede al empezar octubre; la historia cuenta hacia atrás desde aquí.
  suministrosAlCorte: Record<string, OperacionDeSede["suministrosAlCorte"]>;
  // R25: los tres anticipos que la historia gira en septiembre, con la factura de octubre que esperan (simulador/bancos.ts).
  anticipos: AnticipoSembrado[];
  // Lo que el servidor doble de World Office conoce (B3 lo siembra en su propio esquema).
  doble: {
    terceros: { codigo: string; nombre: string; dv: string; id: number }[];
    cuentas: { codigo: string; nombre: string; id: number }[];
    centrosCosto: { codigo: string; nombre: string; id: number }[];
    bodegas: { codigo: string; nombre: string; id: number }[];
    tiposDocumento: { codigo: string; nombre: string }[];
    productos: { codigo: string; nombre: string; id: number; unidad: string; existencias?: { bodega: string; cantidad: string }[] }[]; // R8
    prefijos: { codigo: string; nombre: string; id: number }[];
    formasPago: { codigo: string; nombre: string; id: number }[];
    empresas: { codigo: string; nombre: string; id: number }[];
    comprasDian: CompraDianSembrada[];
    // R6: las ventas de World Office POS de Centro y Cable (supuesto: documento del parámetro ventas.codigo_documento_pos).
    ventasPos: VentaPosSembrada[];
    // R25: los gastos bancarios de octubre que World Office causó con su conciliación, uno por sede con extracto [S].
    contablesCausados: ContableCausadoSembrado[];
    // R30: el egreso de Cable que el contador registró a mano en World Office (simulador/bancos.ts, EGRESO_YA_EN_WO).
    egresosEnWo: ContableCausadoSembrado[];
  };
  // R6: las ventas por plato que cada sede cargaba hasta R5. No se siembran: sirven para comprobar que inventarios,
  // planeación e impuestos leen lo mismo desde las ventas del punto de venta.
  ventasPorPlato: Record<string, string>;
}

// R6: una venta de World Office POS como la guarda el doble: fila del listado y renglones, con id de World Office.
// La propina va como un renglón del producto PROPINA y el impuesto al consumo es lo que el total trae por encima de los
// renglones (supuestos, docs/contrato-wo.md).
export interface VentaPosSembrada {
  id: number;
  tipo: string;
  fecha: string;
  numero: number;
  prefijo: string;
  terminal: string;
  idFormaPago: number;
  valorTotal: number;
  sede: Sede["clave"];
  reglones: { id: number; idInventario: number; unidadMedida: string; cantidad: number; valorUnitario: number; valorTotal: number; idBodega: number; idCentroCosto: number; concepto: string; paraLlevar?: number }[];
}

// SUPUESTO (D53): el código del documento equivalente POS de World Office POS. Es el valor sembrado del parámetro.
export const CODIGO_DOCUMENTO_POS = "FV";
export const FORMAS_DEL_POS = [["EFECTIVO", "Efectivo"], ["TDEBITO", "Tarjeta débito"], ["TCREDITO", "Tarjeta crédito"], ["TRANSFERENCIA", "Transferencia"], ["BONO", "Bono de regalo"]] as const;

// Primer id de World Office de cada tipo del catálogo (ficticios). Los terceros que crea el doble empiezan en 18001.
const BASE_ID_WO: Record<string, number> = { tercero: 11000, cuenta: 21000, centro_costo: 31000, bodega: 41000, producto: 51000, prefijo: 61000, forma_pago: 71000 };
// SUPUESTO: el id de la empresa en World Office (nucleo/ciclo.ts usa el mismo).
export const ID_EMPRESA_EN_WO = 1;

// Una compra de octubre que World Office causó solo desde la DIAN (R1 la siembra; desde R2 la plataforma la lee).
// Las dos primeras facturas de Circunvalar quedan en «Error al crear»: ninguna ruta real del doble las lista.
// R2: trae su tipo (FC o NCC), la numeración del proveedor y sus renglones, como los dejó la causación.
export interface CompraDianSembrada {
  id: number;
  estado: "causada" | "error_al_crear";
  fecha: string;
  numero: number;
  prefijo: string;
  idTerceroExterno: number;
  valorTotal: number;
  concepto: string;
  cufe: string;
  tipo: "FC" | "NCC";
  prefijoExterno: string;
  numeroExterno: string;
  facturaQueCorrige: string | null;
  idFormaPago: number; // R3: crédito o contado (las arepas, supuesto)
  sede: Sede["clave"]; // la sede que de verdad recibió la compra (World Office no lo sabe si llega sin centro de costo)
  reglones: { id: number; idInventario: number; unidadMedida: string; cantidad: number; valorUnitario: number; valorTotal: number; idBodega: number; idCentroCosto: number; concepto: string }[];
  historia: HistoriaDeCompra | null; // qué parte de la historia de R2 cuenta esta compra
}

// Lo que el doble guarda en `cuerpo` de una compra causada: su tipo, la numeración del proveedor, la factura que
// corrige, la forma de pago (R3) y sus renglones. Lo usan la siembra, la limpieza de las pruebas y tests/_compras.ts.
export function cuerpoDeCompraDian(c: CompraDianSembrada): Record<string, unknown> {
  return { tipo: c.tipo, prefijoExterno: c.prefijoExterno, numeroExterno: c.numeroExterno, facturaQueCorrige: c.facturaQueCorrige, idFormaPago: c.idFormaPago, reglones: c.reglones };
}

// Lo que cada compra causada cuenta en la historia de R2 (tasks/r2-compras-leidas-de-wo.md, «Siembra y demo»).
export type HistoriaDeCompra = "sede_por_regla" | "sede_por_historial" | "sin_sede" | "cuenta_distinta" | "fuera_de_tolerancia" | "duplicada_otro_id";

// SUPUESTO: lo que World Office no sabe de qué sede es lo causa con su centro de costo y su bodega por omisión.
export const CENTRO_POR_OMISION = "CC-00";
export const BODEGA_POR_OMISION = "BOD-00";
// SUPUESTO: lo que World Office no sabe clasificar lo causa con un producto genérico, sin contabilización conocida.
export const PRODUCTO_GENERICO = "GENERICO";
// El id que World Office le dio al proveedor que creó solo (ficticio; los que crea el doble por la API van desde 18001).
const ID_WO_PROVEEDOR_NUEVO = 18000;

function historiaDe(c: DocumentoCompra, todas: readonly DocumentoCompra[]): HistoriaDeCompra | null {
  const es = (sede: string, proveedor: string): boolean => c.sede.clave === sede && c.proveedor.clave === proveedor && c.clase === "factura";
  if (es("cable", "frio")) return "sede_por_regla";
  if (es("circunvalar", "cafe") || es("circunvalar", "aceites")) return "sede_por_historial";
  if (es("centro", "gas")) return "sin_sede";
  if (es("circunvalar", "gas")) return "cuenta_distinta";
  if (es("cable", "avicola")) {
    const ultima = todas.filter((d) => d.sede.clave === "cable" && d.proveedor.clave === "avicola" && d.clase === "factura").sort((a, b) => b.dia - a.dia)[0];
    if (ultima === c) return "fuera_de_tolerancia";
  }
  return null;
}

function comprasDianDe(compras: readonly DocumentoCompra[], idWo: (tipo: string, codigo: string) => number, idTercero: (nit: string) => number): CompraDianSembrada[] {
  const ordenadas = compras.slice().sort((a, b) => a.fecha.localeCompare(b.fecha) || a.numero.localeCompare(b.numero));
  const enError = new Set(ordenadas.filter((c) => c.sede.clave === "circunvalar" && c.clase === "factura").slice(0, 2).map((c) => c.numero));
  let renglon = 800000;
  const causada = (c: DocumentoCompra, id: number, historia: HistoriaDeCompra | null): CompraDianSembrada => {
    const [prefijo = c.proveedor.prefijo, numero = "0"] = c.numero.split("-");
    const sinSede = historia === "sede_por_regla" || historia === "sede_por_historial" || historia === "sin_sede";
    const reglones = c.renglones.map((r) => {
      const producto = r.codigo ?? (historia === "cuenta_distinta" ? "CTA-519525" : c.proveedor.cuenta ? `CTA-${c.proveedor.cuenta}` : PRODUCTO_GENERICO);
      // La compra fuera de tolerancia: World Office la trae con el pollo un 40 % más caro que lo aprobado antes.
      const precio = historia === "fuera_de_tolerancia" && r.codigo === "P002" ? (((r.precio * 140n) / 100n) / 100n) * 100n : r.precio;
      renglon += 1;
      return {
        id: renglon, idInventario: idWo("producto", producto), unidadMedida: r.unidad.toUpperCase(), cantidad: r.cantidad, valorUnitario: Number(precio),
        valorTotal: r.cantidad * Number(precio), idBodega: idWo("bodega", sinSede ? BODEGA_POR_OMISION : c.sede.bodega),
        idCentroCosto: idWo("centro_costo", sinSede ? CENTRO_POR_OMISION : c.sede.centroCosto), concepto: r.descripcion,
      };
    });
    const iva = c.renglones.reduce((s, r, k) => s + (BigInt(reglones[k]?.valorTotal ?? 0) * BigInt(r.iva)) / 100n, 0n);
    const base = reglones.reduce((s, r) => s + BigInt(r.valorTotal), 0n);
    // La factura descuadrada: World Office declara 10.000 pesos más que la suma de sus renglones (como el XML de B3).
    const descuadre = c.marca === "factura_total_distinto" ? 10_000n : 0n;
    return {
      id, estado: enError.has(c.numero) ? "error_al_crear" : "causada", fecha: c.fecha, numero: Number(numero), prefijo,
      idTerceroExterno: c.proveedor.enCatalogo ? idTercero(c.proveedor.nit) : ID_WO_PROVEEDOR_NUEVO, valorTotal: Number(base + iva + descuadre),
      concepto: `${c.clase === "nota_credito" ? "Nota crédito" : "Factura"} ${c.numero} de ${c.proveedor.nombre}`, cufe: c.cufe,
      tipo: c.clase === "nota_credito" ? "NCC" : "FC", prefijoExterno: prefijo, numeroExterno: numero, facturaQueCorrige: c.referencia?.numero ?? null,
      idFormaPago: idWo("forma_pago", c.proveedor.clave === "arepas" ? "CONTADO" : "CREDITO"), sede: c.sede.clave,
      reglones, historia,
    };
  };
  const lista = ordenadas.map((c, k) => causada(c, 70001 + k, historiaDe(c, compras)));
  // La factura repetida: World Office la causó dos veces, con otro id (anomalía «factura duplicada»).
  const repetidas = ordenadas.filter((c) => c.marca === "factura_duplicada").map((c, k) => ({ ...causada(c, 70901 + k, "duplicada_otro_id"), estado: "causada" as const }));
  return [...lista, ...repetidas];
}

// El historial de septiembre: compras que World Office causó y que el contador ya revisó y aprobó, con su sede
// (tabla compras_wo). Con esto el motor asigna la sede de lo que llega sin ella y mide precio y cantidad.
const HISTORIAL_DE_SEPTIEMBRE: readonly { proveedor: string; producto: string; sede: Sede["clave"]; cantidad: number; dias: readonly number[] }[] = [
  { proveedor: "cafe", producto: "P016", sede: "circunvalar", cantidad: 12, dias: [8, 22] },
  { proveedor: "aceites", producto: "P007", sede: "circunvalar", cantidad: 15, dias: [10, 24] },
  { proveedor: "avicola", producto: "P002", sede: "centro", cantidad: 70, dias: [5] },
  { proveedor: "avicola", producto: "P002", sede: "cable", cantidad: 70, dias: [6] },
  { proveedor: "avicola", producto: "P002", sede: "circunvalar", cantidad: 60, dias: [7] },
];

const SIEMBRA = "2026-10-01T05:00:00Z"; // medianoche del 1 de octubre en Bogotá
const CIERRE_SEPTIEMBRE = "2026-10-08T15:00:00Z";
const FIN_DE_MES = "2026-11-02T15:00:00Z";

export function generarMes(semilla: number = SEMILLA): MesSembrado {
  const azar = crearAzar(semilla);
  const empresaId = idDe("empresa", EMPRESA.clave);
  const sedeId = (sede: Sede): string => idDe("sede", sede.clave);
  const usuarioId = (clave: string): string => idDe("usuario", clave);
  const contador = usuarioId("contador");

  const usuarios: UsuarioDelMes[] = USUARIOS.map((u) => ({ id: usuarioId(u.clave), correo: u.correo, nombre: u.nombre, rol: u.rol, sede: u.sede }));

  const empresas: Fila[] = [{ id: empresaId, nombre: EMPRESA.nombre, nit: `${EMPRESA.nit}-${EMPRESA.dv}`, creada_en: SIEMBRA }];

  const sedes: Fila[] = SEDES.map((s) => ({
    id: sedeId(s), empresa_id: empresaId, nombre: s.nombre, municipio: s.municipio, codigo_municipio: s.codigoMunicipio,
    centro_costo_wo: s.centroCosto, bodega_wo: s.bodega, activa: true, creada_en: SIEMBRA, origen_ventas: s.origenVentas,
    // R24 [S] (D116): Centro y Cable tienen aviso a la calle; Circunvalar no. Ninguna deja de operar.
    tiene_aviso: s.clave !== "circunvalar", cerrada_desde: null,
  }));

  const perfiles: Fila[] = USUARIOS.map((u) => {
    const sede = SEDES.find((s) => s.clave === u.sede);
    return { id: usuarioId(u.clave), empresa_id: empresaId, nombre: u.nombre, correo: u.correo, rol: u.rol, sede_id: sede ? sedeId(sede) : null, activo: true, creado_en: SIEMBRA };
  });

  // Plantillas de permisos de tasks/b2-accesos-y-panel.md. Sede nula significa todas.
  const permisos: Fila[] = [];
  const permitir = (clave: string, modulo: ClaveModulo, sede: Sede | null, accion: string): void => {
    permisos.push({
      id: idDe("permiso", clave, modulo, sede?.clave ?? "todas", accion), empresa_id: empresaId, perfil_id: usuarioId(clave),
      modulo, sede_id: sede ? sedeId(sede) : null, accion, creado_en: SIEMBRA,
    });
  };
  // R7: la auxiliar contable ve, carga y aprueba sus módulos en todas las sedes; no cierra y no tiene nómina.
  // Es la misma plantilla de nucleo/permisos.ts (una prueba de tests/permisos.test.ts las compara).
  for (const u of USUARIOS) {
    const sede = SEDES.find((s) => s.clave === u.sede) ?? null;
    const acciones = u.rol === "dueno" ? ["ver", "cargar", "aprobar", "cerrar"] : u.rol === "contador" ? ["ver", "aprobar", "cerrar"] : u.rol === "auxiliar" ? ["ver", "cargar", "aprobar"] : ["ver", "cargar"];
    for (const modulo of u.rol === "colaborador" ? MODULOS_DEL_COLABORADOR : u.rol === "auxiliar" ? MODULOS_DEL_AUXILIAR : MODULOS) {
      for (const accion of acciones) if (u.rol !== "colaborador" || modulo !== "planeacion" || accion === "ver") permitir(u.clave, modulo, sede, accion);
    }
  }

  // Catálogo simulado de World Office.
  // Desde R1 cada entrada lleva su id de World Office (ficticio): los cuerpos reales piden id, no códigos. Los mismos
  // id van al catálogo del doble. Los tipos de documento no tienen id en los cuerpos.
  const catalogo_wo: Fila[] = [];
  const contadores = new Map<string, number>();
  const catalogar = (tipo: string, codigo: string, nombre: string, datos: { [clave: string]: Valor } = {}): void => {
    const base = BASE_ID_WO[tipo];
    let id_wo: number | null = null;
    if (base !== undefined) {
      const n = (contadores.get(tipo) ?? 0) + 1;
      contadores.set(tipo, n);
      id_wo = base + n;
    }
    catalogo_wo.push({ id: idDe("catalogo", tipo, codigo), empresa_id: empresaId, tipo, codigo, nombre, datos, id_wo, sincronizado_en: SIEMBRA });
  };
  const idWo = (tipo: string, codigo: string): number => {
    const fila = catalogo_wo.find((c) => c.tipo === tipo && c.codigo === codigo);
    if (!fila || typeof fila.id_wo !== "number") throw new Error(`simulador: ${tipo} ${codigo} no tiene id de World Office`);
    return fila.id_wo;
  };
  for (const x of PROVEEDORES) catalogar("tercero", x.nit, x.nombre, { dv: x.dv, clase: "proveedor" });
  // R5: la marca «no obligado a facturar» va en el catálogo de terceros (supuesto: World Office no la expone).
  for (const x of OTROS_TERCEROS) catalogar("tercero", x.nit, x.nombre, { dv: x.dv, clase: x.clase, ...(x.clase === "no_obligado_a_facturar" ? { no_obligado_a_facturar: true } : {}) });
  for (const [codigo, nombre] of CUENTAS) catalogar("cuenta", codigo, nombre, { estado: "supuesto" });
  for (const s of SEDES) catalogar("centro_costo", s.centroCosto, `Sede ${s.nombre}`, { sede: s.clave });
  for (const s of SEDES) catalogar("bodega", s.bodega, `Bodega ${s.nombre}`, { sede: s.clave });
  // R2 (supuesto): el centro de costo y la bodega por omisión con que World Office causa lo que no sabe de qué sede es.
  catalogar("centro_costo", CENTRO_POR_OMISION, "Sin asignar (por omisión de World Office)", { sede: null, estado: "supuesto" });
  catalogar("bodega", BODEGA_POR_OMISION, "Principal (por omisión de World Office)", { sede: null, estado: "supuesto" });
  for (const [codigo, nombre] of TIPOS_DOCUMENTO) catalogar("tipo_documento", codigo, nombre, { estado: "supuesto" });
  // R36 [S]: el proveedor habitual de cada producto (el primero que lo vende; el aseo, Aseo Total, y los empaques,
  // Empaques Andinos). Planeación lo usa cuando la sede nunca compró el producto.
  const proveedorHabitual = (codigo: string): { proveedor?: string } => {
    const nit = PROVEEDORES.find((p) => p.productos.includes(codigo))?.nit ?? (codigo.startsWith("A") ? PROVEEDORES.find((p) => p.clave === "aseo")?.nit : codigo.startsWith("E") ? PROVEEDORES.find((p) => p.clave === "empaques")?.nit : undefined);
    return nit ? { proveedor: nit } : {};
  };
  for (const x of PRODUCTOS) {
    catalogar("producto", x.codigo, x.nombre, {
      unidad_compra: x.unidadCompra, unidad_receta: x.unidadReceta, factor: x.factor,
      costo_promedio_centavos: String(x.costo * 100), iva_por_ciento: x.iva, cuenta: x.cuenta, clase_producto: "materia_prima",
      ...proveedorHabitual(x.codigo),
    });
  }
  // Un producto de concepto por cada cuenta de inventario, gasto o costo: en World Office el renglón de una compra
  // no lleva cuenta, la saca de la contabilización del producto (conector-wo/cuerpos.ts). Sin unidad de compra:
  // Inventarios no los cuenta como productos.
  // R2: cada uno lleva su IVA (supuesto: el gas, cero; lo demás, 19 %), porque la respuesta de renglones no lo trae.
  for (const [codigo, nombre] of CUENTAS) {
    if (/^[1567]/.test(codigo) && !/^1355/.test(codigo)) catalogar("producto", `CTA-${codigo}`, `Concepto ${nombre}`, { clase: "concepto", cuenta: codigo, unidad: "UND", iva_por_ciento: codigo === "513550" || codigo.startsWith("1435") ? 0 : 19 });
  }
  // R2 (supuesto): el producto genérico con que World Office causa lo que no sabe clasificar. Sin cuenta conocida.
  catalogar("producto", PRODUCTO_GENERICO, "Producto genérico de la causación desde la DIAN", { clase: "generico", unidad: "UND", iva_por_ciento: 19 });
  catalogar("prefijo", "PLT", "Prefijo de los documentos de la plataforma");
  catalogar("forma_pago", "CREDITO", "Crédito");
  // R3 (supuesto): las arepas se pagan de contado al recibirlas; lo de contado no pide recibo del bien.
  catalogar("forma_pago", "CONTADO", "Contado");
  // R6: las formas de pago del punto de venta y los platos como productos de venta de World Office POS (sin unidad de
  // compra: inventarios no los cuenta). La propina llega como un producto más (supuesto).
  for (const [codigo, nombre] of FORMAS_DEL_POS) catalogar("forma_pago", codigo, nombre, { estado: "supuesto" });
  PLATOS.forEach((plato, k) => catalogar("producto", `PLATO-${String(k + 1).padStart(2, "0")}`, plato.nombre, { clase: "plato", unidad: "UND", precio_centavos: String(plato.precio * 100), empaques: plato.empaques.map((e) => ({ ...e })) }));
  catalogar("producto", "PROPINA", "Propina voluntaria", { clase: "propina", unidad: "UND", estado: "supuesto" });
  // R24 (D118 [S]): aseo y empaques como productos de inventario, y las cuentas nuevas de la v3. Al final del catálogo,
  // para que los ids de World Office de lo de antes no se muevan.
  for (const x of SUMINISTROS) {
    catalogar("producto", x.codigo, x.nombre, {
      unidad_compra: x.unidadCompra, unidad_receta: x.unidadCompra, factor: 1, costo_promedio_centavos: String(x.costo * 100), iva_por_ciento: 19,
      cuenta: x.cuenta, clase_producto: x.clase, estado: "supuesto", ...proveedorHabitual(x.codigo), ...(x.enFactura ? { en_factura: x.enFactura.descripcion, unidades_por_renglon: x.enFactura.factor } : {}),
    });
  }
  for (const [codigo, nombre] of CUENTAS_V3) catalogar("cuenta", codigo, nombre, { estado: "supuesto" });

  const parametros: Fila[] = PARAMETROS.map((x) => ({
    id: idDe("parametro", x.clave, x.desde), empresa_id: empresaId, clave: x.clave, valor: x.valor, unidad: x.unidad,
    vigente_desde: x.desde, fuente: x.fuente, estado: "supuesto", creado_por: null, creado_en: SIEMBRA,
  }));

  // Una regla de sede (R2): el resultado nombra la sede por su clave del simulador y aquí se cambia por su id.
  const reglas: Fila[] = REGLAS.map((x) => {
    const sede = SEDES.find((s) => s.clave === x.resultado["sede"]);
    return {
      id: idDe("regla", x.clave), empresa_id: empresaId, modulo: x.modulo, condicion: x.condicion, resultado: sede ? { ...x.resultado, sede: sedeId(sede) } : x.resultado,
      origen: "sembrada", confirmaciones: 0, activa: true, creada_por: null, creada_en: SIEMBRA,
    };
  });

  // Fuentes: quedan cargadas y sin procesar. Procesar es trabajo de cada motor.
  const fuentes: Fila[] = [];
  const ocurrencias = new Map<string, number>();
  const cargar = (
    sede: Sede | null, modulo: ClaveModulo, tipo: string, nombre: string, formato: "xml" | "csv", contenido: string,
    cargadaPor: string, cargadaEn: string, periodo: string = PERIODO,
  ): void => {
    const huella = huellaDe(contenido);
    const ocurrencia = (ocurrencias.get(huella) ?? 0) + 1;
    ocurrencias.set(huella, ocurrencia);
    fuentes.push({
      id: idDe("fuente", sede?.clave ?? "empresa", nombre, String(ocurrencia)), empresa_id: empresaId, sede_id: sede ? sedeId(sede) : null,
      modulo, periodo, tipo, nombre, formato, contenido, huella, ocurrencia, estado: "pendiente",
      cargada_por: cargadaPor, cargada_en: cargadaEn, procesada_en: null,
    });
  };

  // Desde R2 (decisión 0005) las compras no son archivos que carga la sede: World Office las causó desde la DIAN y
  // viven en el doble (`doble.comprasDian`). La plataforma las lee con «Procesar». El generador sigue armándolas
  // completas porque de ellas salen los pagos, el extracto y el inventario del mes.
  const compras = generarCompras(azar, SEDES);

  // Exportación ficticia del escritorio para el archivo histórico. Lleva su propio azar, para que
  // cambiarla no mueva el resto del mes. Se genera antes que la operación porque una sede paga en octubre
  // una de sus partidas abiertas (B9); se carga más abajo, en el mismo orden de siempre.
  const historico = generarHistorico(crearAzar(semilla + 9), SEDES, semilla + 19);
  const partidasQuePaga = (sede: Sede) =>
    historico.abiertas
      .filter((p) => p.sede === sede.clave && sede.clave === PARTIDA_PAGADA_EN_OCTUBRE.sede && p.clave === PARTIDA_PAGADA_EN_OCTUBRE.proveedor)
      .map((p) => ({ dia: PARTIDA_PAGADA_EN_OCTUBRE.dia, numero: p.numero, nit: p.nit, nombre: p.nombre, valor: p.valor }));

  const notas: OperacionDeSede["notas"] = {};
  const tiquetesDe = new Map<string, TiqueteSimulado[]>();
  const ventasPorPlato: Record<string, string> = {};
  const existenciasEnWo = new Map<string, { bodega: string; cantidad: string }[]>();
  const suministrosAlCorte: MesSembrado["suministrosAlCorte"] = {};
  const extractos: { sede: Sede; contenido: string }[] = [];
  const pagosPorSede: { sede: Sede; contenido: string }[] = []; // R30
  const ventasDelOtroPos = new Map<string, string>(); // R25: el archivo del otro POS, de donde sale su impuesto al consumo
  SEDES.forEach((sede, indice) => {
    // R25: el extracto de Centro trae también el pago de la tarjeta empresarial y la cuota del crédito (simulador/bancos.ts).
    const operacion = generarOperacion(azar, sede, indice, compras, partidasQuePaga(sede), sede.clave === "centro" ? movimientosDeBancosEnOctubre() : []);
    Object.assign(notas, operacion.notas);
    tiquetesDe.set(sede.clave, operacion.tiquetes);
    suministrosAlCorte[sede.clave] = operacion.suministrosAlCorte;
    ventasPorPlato[sede.clave] = operacion.ventasPorPlato;
    // R8: lo que World Office da por la bodega de una sede con World Office POS.
    if (sede.origenVentas === "wo_pos") for (const e of operacion.existencias) existenciasEnWo.set(e.producto, [...(existenciasEnWo.get(e.producto) ?? []), { bodega: sede.bodega, cantidad: e.cantidad }]);
    for (const archivo of operacion.archivos) {
      if (archivo.tipo === "extracto") extractos.push({ sede, contenido: archivo.contenido });
      if (archivo.tipo === "pagos") pagosPorSede.push({ sede, contenido: archivo.contenido });
      if (archivo.tipo === "ventas") ventasDelOtroPos.set(sede.clave, archivo.contenido);
      // La nómina la carga el contador: el colaborador no tiene permiso sobre ese módulo.
      const quien = archivo.modulo === "nomina" ? contador : usuarioId(sede.clave);
      cargar(sede, archivo.modulo, archivo.tipo, archivo.nombre, "csv", archivo.contenido, quien, FIN_DE_MES);
    }
  });
  cargar(null, "inventarios", "recetas", "recetas.csv", "csv", recetasCsv(), contador, SIEMBRA);

  // R25 [S] (D117): el extracto de octubre de la tarjeta empresarial y la tabla de amortización del crédito son de toda
  // la empresa: no son de una sede y no traban el cierre de ninguna. Los carga el contador; R31 y R32 los leen. Hasta
  // entonces ningún motor los toma (procesar solo lee los tipos que declara cada módulo).
  cargar(null, "conciliacion", "extracto_tarjeta", "extracto-tarjeta-empresarial-octubre.csv", "csv", extractoDeTarjeta(compras).contenido, contador, FIN_DE_MES);
  cargar(null, "conciliacion", "tabla_credito", `tabla-credito-${CREDITO.numero}.csv`, "csv", tablaDelCredito().contenido, contador, FIN_DE_MES);
  // R32: el alta del crédito, con la sede cuya cuenta lo recibió y paga sus cuotas (Centro: el extracto de Centro
  // debita la cuota de octubre). El motor recalcula la tabla del banco con estos datos.
  const sedeDelCredito = SEDES.find((s) => s.clave === "centro");
  if (!sedeDelCredito) throw new Error("simulador: falta la sede del crédito");
  const creditos: Fila[] = [{
    id: idDe("credito", CREDITO.numero), empresa_id: empresaId, numero: CREDITO.numero, banco: CREDITO.banco, sede_id: sedeId(sedeDelCredito),
    valor_centavos: (CREDITO.valor * 100n).toString(), tasa_mensual: CREDITO.tasaMensual, plazo: CREDITO.plazo, desembolso: CREDITO.desembolso, creado_por: contador, creado_en: FIN_DE_MES,
  }];

  // El archivo histórico: su periodo es el del corte. R42: el movimiento no se siembra; lo carga quien implementa
  // desde /migracion (el ejemplo está en public/ejemplos/, `exportacionDelEscritorio`). Los saldos al corte y las
  // partidas abiertas sí, porque Egresos cruza las partidas en octubre.
  for (const [tipo, nombre, contenido] of [
    ["historico_saldos", "historico-saldos-migrados.csv", historico.saldos],
    ["historico_partidas_abiertas", "historico-partidas-abiertas.csv", historico.partidasAbiertas],
  ] as const) {
    cargar(null, "migracion", tipo, nombre, "csv", contenido, contador, SIEMBRA, PERIODO_CERRADO);
  }

  // Septiembre cerrado en todas las sedes y octubre abierto.
  const periodos: Fila[] = [];
  const bitacora: Fila[] = [];
  for (const sede of SEDES) {
    for (const modulo of MODULOS_CON_PERIODO) {
      const id = idDe("periodo", sede.clave, modulo, PERIODO_CERRADO);
      periodos.push({
        id, empresa_id: empresaId, sede_id: sedeId(sede), modulo, mes: PERIODO_CERRADO, estado: "cerrado",
        cerrado_por: contador, cerrado_en: CIERRE_SEPTIEMBRE, reabierto_por: null, reabierto_en: null, motivo_reapertura: null,
      });
      periodos.push({
        id: idDe("periodo", sede.clave, modulo, PERIODO), empresa_id: empresaId, sede_id: sedeId(sede), modulo, mes: PERIODO, estado: "abierto",
        cerrado_por: null, cerrado_en: null, reabierto_por: null, reabierto_en: null, motivo_reapertura: null,
      });
      bitacora.push({
        id: idDe("bitacora", "cierre", sede.clave, modulo, PERIODO_CERRADO), empresa_id: empresaId, quien: contador, accion: "periodo.cerrar",
        entidad: "periodos", entidad_id: id, detalle: { sede: sede.nombre, modulo, mes: PERIODO_CERRADO, origen: "siembra" }, creado_en: CIERRE_SEPTIEMBRE,
      });
    }
  }

  // --- Las compras que World Office causó (R2) y el historial de septiembre ---------------------
  const comprasDian = comprasDianDe(compras, idWo, (nit) => idWo("tercero", nit));

  // R25 [S] (D121): el auxiliar por cuenta que exporta World Office, con las retenciones de las compras que causó y el
  // impuesto al consumo de cada día y sede, para que R40 y R41 comparen contra lo que calcula la plataforma.
  const impoconsumoPorDia = SEDES.flatMap((sede) => {
    const porDia = new Map<string, bigint>();
    // Con World Office POS, el del tiquete; con otro POS, el de cada renglón del archivo que sube la sede.
    const archivo = ventasDelOtroPos.get(sede.clave);
    if (archivo) {
      for (const l of archivo.trim().split("\n").slice(1)) {
        const c = l.split(",");
        porDia.set(c[0] ?? "", (porDia.get(c[0] ?? "") ?? 0n) + BigInt(c[8] ?? "0"));
      }
    } else for (const t of tiquetesDe.get(sede.clave) ?? []) porDia.set(t.fecha, (porDia.get(t.fecha) ?? 0n) + t.impoconsumo);
    return [...porDia.entries()].map(([fecha, valor]) => ({ sede, fecha, valor }));
  });
  const causadasEnWo = new Map<string, bigint[]>();
  for (const c of comprasDian) {
    if (c.estado !== "causada" || c.tipo !== "FC") continue;
    const numero = `${c.prefijoExterno}-${c.numeroExterno}`;
    causadasEnWo.set(numero, [...(causadasEnWo.get(numero) ?? []), BigInt(c.reglones.reduce((s, r) => s + r.valorTotal, 0))]);
  }
  cargar(null, "impuestos", "auxiliar_cuenta", "auxiliar-por-cuenta-retenciones-y-consumo-octubre.csv", "csv", auxiliarDeImpuestos(compras, impoconsumoPorDia, causadasEnWo).contenido, contador, FIN_DE_MES);
  const contadorId = usuarioId("contador");
  let historialId = 69000;
  const compras_wo: Fila[] = HISTORIAL_DE_SEPTIEMBRE.flatMap((h) => {
    const proveedor = PROVEEDORES.find((x) => x.clave === h.proveedor);
    const producto = PRODUCTOS.find((x) => x.codigo === h.producto);
    const sede = SEDES.find((s) => s.clave === h.sede);
    if (!proveedor || !producto || !sede) throw new Error(`simulador: historial sin proveedor, producto o sede (${h.proveedor})`);
    return h.dias.map((dia): Fila => {
      historialId += 1;
      const fecha = `${PERIODO_CERRADO}-${String(dia).padStart(2, "0")}`;
      const valor = BigInt(producto.costo * h.cantidad) * 100n;
      const iva = (valor * BigInt(producto.iva)) / 100n;
      const numero = String(900 + (historialId % 100));
      const datos: { [clave: string]: Valor } = {
        id_wo: historialId, tipo: "FC", fecha, proveedor: { id_wo: idWo("tercero", proveedor.nit), identificacion: proveedor.nit, nombre: proveedor.nombre },
        prefijo_externo: proveedor.prefijo, numero_externo: numero, id_prefijo: null, concepto: `Factura ${proveedor.prefijo}-${numero} de ${proveedor.nombre}`,
        valor_total: (valor + iva).toString(), modo: "AUTOMATICO", fecha_modificacion: `${fecha}T08:00:00`, cufe: null, factura_que_corrige: null,
        renglones: [{
          id_wo: historialId * 10, producto: producto.codigo, producto_id_wo: idWo("producto", producto.codigo), unidad: producto.unidadCompra.toUpperCase(), descripcion: producto.nombre,
          cantidad: String(h.cantidad), valor_unitario: (BigInt(producto.costo) * 100n).toString(), valor: valor.toString(), iva_por_ciento: producto.iva, cuenta: producto.cuenta,
          centro_costo: sede.centroCosto, bodega: sede.bodega,
        }],
      };
      return {
        empresa_id: empresaId, id_wo: historialId, tipo: "FC", periodo: PERIODO_CERRADO, fecha, proveedor: proveedor.nit, prefijo_externo: proveedor.prefijo, numero_externo: numero,
        valor_total_centavos: (valor + iva).toString(), modo: "AUTOMATICO", fecha_modificacion: `${fecha}T08:00:00`, datos, fuente_id: null,
        sede_id: sedeId(sede), revisada_por: contadorId, revisada_en: `${fecha}T20:00:00Z`, leida_en: `${fecha}T13:00:00Z`,
      };
    });
  });

  // --- R3: lo que cada sede confirmó que le llegó ------------------------------------------------
  // Cada sede confirmó, al día siguiente, las facturas de octubre que World Office causó, salvo dos historias:
  // Circunvalar no ha confirmado el aseo (a crédito: «sin recibo del bien») y Cable recibió 6 aguacates menos de los
  // facturados en las frutas («recibido distinto»). El gas de Centro llegó sin sede y nadie la ha asignado: tampoco.
  const sinRecibo = comprasDian.find((c) => c.sede === "circunvalar" && c.prefijoExterno === "AT" && c.tipo === "FC" && c.estado === "causada");
  const recibidaDistinto = comprasDian.find((c) => c.sede === "cable" && c.prefijoExterno === "DT" && c.tipo === "FC" && c.estado === "causada" && c.reglones.some((r) => r.concepto === "Aguacate"));
  if (!sinRecibo || !recibidaDistinto) throw new Error("simulador: faltan las compras de la historia del recibo del bien");
  const AGUACATES_QUE_NO_LLEGARON = 6;
  const recibos_bien: Fila[] = comprasDian
    .filter((c) => c.estado === "causada" && c.tipo === "FC" && c !== sinRecibo && c.historia !== "sin_sede" && c.historia !== "duplicada_otro_id")
    .map((c): Fila => {
      const sede = SEDES.find((s) => s.clave === c.sede);
      const quien = USUARIOS.find((u) => u.rol === "colaborador" && u.sede === c.sede);
      if (!sede || !quien) throw new Error(`simulador: la compra ${c.id} no tiene sede o colaborador`);
      const distinto = c === recibidaDistinto;
      const renglones = c.reglones.map((r) => {
        const recibida = distinto && r.concepto === "Aguacate" ? r.cantidad - AGUACATES_QUE_NO_LLEGARON : r.cantidad;
        return {
          id: r.id, descripcion: r.concepto, producto: catalogo_wo.find((x) => x.tipo === "producto" && x.id_wo === r.idInventario)?.codigo ?? "",
          unidad: r.unidadMedida, facturada: String(r.cantidad), recibida: String(recibida),
        };
      });
      const diferencias = renglones
        .filter((r) => r.recibida !== r.facturada)
        .map((r) => ({ descripcion: r.descripcion, facturada: r.facturada, recibida: r.recibida, diferencia: String(Number(r.recibida) - Number(r.facturada)) }));
      const dia = new Date(`${c.fecha}T15:00:00Z`);
      dia.setUTCDate(dia.getUTCDate() + 1);
      return {
        id: idDe("recibo", String(c.id)), empresa_id: empresaId, id_wo: c.id, sede_id: sedeId(sede), como: distinto ? "distinto" : "todo",
        renglones, diferencias, nota: distinto ? "Seis aguacates llegaron dañados y se devolvieron al conductor" : "",
        registrado_por: usuarioId(quien.clave), registrado_en: dia.toISOString().replace(".000Z", "Z"), deshacer_hasta: null, deshecho_en: null, reemplaza: null, reemplazado_por: null,
      };
    });

  // --- R6: las ventas de World Office POS y el efectivo que contó cada sede ---------------------
  // Centro y Cable venden con World Office POS: sus tiquetes viven en el doble. Circunvalar sube su archivo.
  // Cada sede cuadró la caja de cada día al día siguiente, con lo cobrado en efectivo, salvo dos historias: a Centro le
  // faltaron 20.000 pesos el 14 de octubre, y Circunvalar no ha cuadrado del 28 al 31.
  const FALTANTE_DE_CAJA = 20_000n;
  const DIA_DEL_FALTANTE = 14;
  const ULTIMO_DIA_CUADRADO_EN_CIRCUNVALAR = 27;
  const productoDe = (nombre: string): number => idWo("producto", `PLATO-${String(PLATOS.findIndex((x) => x.nombre === nombre) + 1).padStart(2, "0")}`);
  let ventaId = 90000;
  const ventasPos: VentaPosSembrada[] = [];
  const arqueos_caja: Fila[] = [];
  for (const sede of SEDES) {
    const tiquetes = tiquetesDe.get(sede.clave) ?? [];
    if (sede.origenVentas === "wo_pos") {
      for (const t of tiquetes) {
        ventaId += 1;
        const reglones: VentaPosSembrada["reglones"] = t.platos.map((x, k) => ({
          id: ventaId * 100 + k, idInventario: productoDe(x.nombre), unidadMedida: "UND", cantidad: x.cantidad, valorUnitario: x.precio, valorTotal: x.cantidad * x.precio,
          idBodega: idWo("bodega", sede.bodega), idCentroCosto: idWo("centro_costo", sede.centroCosto), concepto: x.nombre,
          // R24 [S]: cuántos de este renglón fueron para llevar. La especificación no trae el campo: es del doble.
          paraLlevar: x.paraLlevar,
        }));
        if (t.propina > 0n) reglones.push({ id: ventaId * 100 + 99, idInventario: idWo("producto", "PROPINA"), unidadMedida: "UND", cantidad: 1, valorUnitario: Number(t.propina), valorTotal: Number(t.propina), idBodega: idWo("bodega", sede.bodega), idCentroCosto: idWo("centro_costo", sede.centroCosto), concepto: "Propina voluntaria" });
        const [prefijo = sede.prefijo, numero = "0"] = t.numero.split("-");
        ventasPos.push({ id: ventaId, tipo: CODIGO_DOCUMENTO_POS, fecha: t.fecha, numero: Number(numero), prefijo, terminal: t.terminal, idFormaPago: idWo("forma_pago", t.forma), valorTotal: Number(t.base + t.impoconsumo + t.propina), sede: sede.clave, reglones });
      }
    }
    const quien = USUARIOS.find((u) => u.rol === "colaborador" && u.sede === sede.clave);
    if (!quien) throw new Error(`simulador: la sede ${sede.nombre} no tiene colaborador`);
    for (const dia of [...new Set(tiquetes.map((t) => t.dia))]) {
      if (sede.clave === "circunvalar" && dia > ULTIMO_DIA_CUADRADO_EN_CIRCUNVALAR) continue;
      const efectivo = tiquetes.filter((t) => t.dia === dia && t.forma === "EFECTIVO").reduce((s, t) => s + t.base + t.impoconsumo + t.propina, 0n);
      const contado = sede.clave === "centro" && dia === DIA_DEL_FALTANTE ? efectivo - FALTANTE_DE_CAJA : efectivo;
      const fecha = `${PERIODO}-${String(dia).padStart(2, "0")}`;
      const siguiente = new Date(`${fecha}T04:00:00Z`);
      siguiente.setUTCDate(siguiente.getUTCDate() + 1); // las 11 p. m. del mismo día en Bogotá
      arqueos_caja.push({
        id: idDe("arqueo", sede.clave, fecha), empresa_id: empresaId, sede_id: sedeId(sede), fecha, contado_centavos: (contado * 100n).toString(), nota: "",
        registrado_por: usuarioId(quien.clave), registrado_en: siguiente.toISOString().replace(".000Z", "Z"), reemplaza: null,
      });
    }
  }

  // --- La lista de anomalías, con la fuente donde vive cada una ---------------------------------
  const enWo = (predicado: (c: CompraDianSembrada) => boolean): string => {
    const c = comprasDian.find(predicado);
    if (!c) throw new Error("simulador: falta la compra causada de una anomalía");
    return `compra ${c.id} (${c.tipo} ${c.prefijoExterno}-${c.numeroExterno})`;
  };
  const conMarca = (marca: string) => (c: CompraDianSembrada): boolean => compras.some((d) => d.marca === marca && d.cufe === c.cufe);
  const conHistoria = (historia: HistoriaDeCompra) => (c: CompraDianSembrada): boolean => c.historia === historia;
  const DOBLE = "doble de World Office: compras causadas desde la DIAN";
  const nota = (clave: keyof OperacionDeSede["notas"]): string => {
    const texto = notas[clave];
    if (texto === undefined) throw new Error(`Falta sembrar la anomalía ${clave}`);
    return texto;
  };
  const todasLasSedes = SEDES.filter((s) => s.origenVentas === "otro_pos").map((s) => `ventas-pos-${s.clave}.csv`);

  const anomalias: Anomalia[] = [
    { clave: "proveedor_nuevo", anomalia: "Factura de un proveedor que no está en el catálogo", dondeAparece: "Compras: proveedor nuevo (World Office lo creó solo)", clase: "world_office", sede: "Centro", fuentes: [], vive: `${DOBLE}, ${enWo(conMarca("proveedor_nuevo"))}: el NIT 900199999 no está en catalogo_wo y nadie le ha aprobado nada` },
    { clave: "factura_duplicada", anomalia: "La misma factura causada dos veces", dondeAparece: "Compras: factura duplicada", clase: "world_office", sede: "Cable", fuentes: [], vive: `${DOBLE}, ${enWo(conHistoria("duplicada_otro_id"))}: el mismo proveedor, prefijo y número que otra compra, con otro id` },
    { clave: "factura_total_distinto", anomalia: "Factura cuyo total no coincide con la suma de sus renglones", dondeAparece: "Compras: total distinto a la suma de renglones", clase: "world_office", sede: "Circunvalar", fuentes: [], vive: `${DOBLE}, ${enWo(conMarca("factura_total_distinto"))}: valorTotal declara 10.000 pesos más que los renglones con su IVA` },
    { clave: "tercero_falta_en_doble", anomalia: "Proveedor que existe en la plataforma pero no en el doble", dondeAparece: "Desde R2 ya no aplica a compras: World Office crea el proveedor al causar desde la DIAN. Vuelve con lo que la plataforma escribe (R5)", clase: "otro_bloque", sede: "Centro", fuentes: [], vive: "El proveedor 900100015 ahora está en el doble: World Office lo conoce porque causó su factura" },
    { clave: "pago_sin_factura", anomalia: "Pago sin factura", dondeAparece: "Egresos: pago sin factura", clase: "fuente", sede: "Cable", fuentes: ["pagos-cable.csv"], vive: nota("pago_sin_factura") },
    { clave: "cobro_bancario", anomalia: "Cobro bancario en el extracto", dondeAparece: "Desde R6, nada: World Office causa los gastos bancarios con su conciliación y la plataforma ya no los propone", clase: "fuente", sede: "Centro y Cable", fuentes: ["extracto-centro.csv", "extracto-cable.csv"], vive: "Líneas CUOTA DE MANEJO, COMISION TRANSFERENCIA (dos idénticas y legítimas el 2026-10-12) y GMF 4X1000" },
    { clave: "deposito_datafono_menor", anomalia: "Depósito de datáfono menor que la liquidación", dondeAparece: "Conciliación: depósito de datáfono con diferencia", clase: "fuente", sede: "Cable", fuentes: ["datafono-cable.csv", "extracto-cable.csv"], vive: nota("deposito_datafono_menor") },
    { clave: "faltante_ingrediente", anomalia: "Faltante de un ingrediente en una sede", dondeAparece: "Inventarios: diferencia fuera de tolerancia", clase: "fuente", sede: "Cable", fuentes: ["conteo-cable.csv"], vive: nota("faltante_ingrediente") },
    { clave: "plato_sin_receta", anomalia: "Plato vendido sin receta", dondeAparece: "Inventarios y planeación: receta sin ingrediente", clase: "fuente", sede: "Todas", fuentes: [...todasLasSedes, "recetas.csv"], vive: `«${PLATO_SIN_RECETA}» se vende en las tres sedes y no está en recetas.csv` },
    { clave: "novedad_sin_fecha", anomalia: "Novedad de nómina sin fecha", dondeAparece: "Nómina: novedad incompleta", clase: "fuente", sede: "Circunvalar", fuentes: ["novedades-circunvalar.csv"], vive: nota("novedad_sin_fecha") },
    { clave: "sede_sin_extracto", anomalia: "Sede sin extracto cargado", dondeAparece: "Desde R6 el extracto ya no es un pendiente de la sede (lo importa World Office): sus liquidaciones se cruzan contra sí mismas. Lo que atrasa a Circunvalar es la caja sin cuadrar", clase: "ausencia", sede: "Circunvalar", fuentes: [], vive: "Circunvalar no tiene ninguna fuente de tipo extracto en octubre; Centro y Cable sí" },
    { clave: "municipio_sin_tarifa", anomalia: "Sede nueva en un municipio sin tarifa", dondeAparece: "Impuestos: municipio sin tarifa", clase: "en_vivo", sede: "Norte (se abre en el demo)", fuentes: [], vive: "No hay parámetro ica.tarifa.63001 (Armenia); la sede Norte se abre en vivo desde /sedes/nueva (B7)" },
    { clave: "item_sin_regla", anomalia: "Factura con un ítem que ninguna regla cubre", dondeAparece: "Bandeja: cuenta sugerida por el modelo, marcada", clase: "world_office", sede: "Cable", fuentes: [], vive: `${DOBLE}, ${enWo(conMarca("item_sin_regla"))}: el mayorista solo tiene reglas por ítem, y World Office trae el extintor con el producto genérico, sin contabilización` },
    { clave: "retencion_datafono_distinta", anomalia: "Retención del datáfono distinta a la esperada", dondeAparece: "Impuestos: diferencia de retenciones", clase: "fuente", sede: "Centro", fuentes: ["datafono-centro.csv"], vive: nota("retencion_datafono_distinta") },
    { clave: "editado_en_world_office", anomalia: "Documento confirmado editado a mano en World Office", dondeAparece: "Salida: cambiado en World Office", clase: "en_vivo", sede: null, fuentes: [], vive: "Nace en el demo: una ruta del servidor doble simula la edición manual de un documento confirmado (B9)" },
    { clave: "saldo_historico_descuadrado", anomalia: "Saldo histórico que no cuadra con el saldo migrado", dondeAparece: "Migración: diferencia en el control de saldos", clase: "fuente", sede: null, fuentes: ["historico-saldos-migrados.csv"], vive: `El saldo al corte de la cuenta ${CUENTA_DESCUADRADA} trae 250.000 pesos más que el que resulta del movimiento de enero de 2024 a septiembre de 2026 (el movimiento es el archivo de ejemplo de public/ejemplos/, que se carga en /migracion)` },
    // R2: lo que cuenta la historia de las compras que causó World Office.
    { clave: "compra_sin_sede", anomalia: "Compra causada sin sede, sin regla y sin historial", dondeAparece: "Compras: sin sede", clase: "world_office", sede: "Centro", fuentes: [], vive: `${DOBLE}, ${enWo(conHistoria("sin_sede"))}: el gas llega con el centro de costo por omisión (${CENTRO_POR_OMISION}) y el gas no tiene historial` },
    { clave: "compra_cuenta_distinta", anomalia: "Compra con un producto que se contabiliza en otra cuenta que la de la regla", dondeAparece: "Compras: cuenta distinta a la regla", clase: "world_office", sede: "Circunvalar", fuentes: [], vive: `${DOBLE}, ${enWo(conHistoria("cuenta_distinta"))}: World Office puso el gas con el producto de aseo (CTA-519525) y la regla del gas dice 513550` },
    { clave: "compra_fuera_de_tolerancia", anomalia: "Compra con un precio fuera de tolerancia contra el historial", dondeAparece: "Compras: fuera de tolerancia", clase: "world_office", sede: "Cable", fuentes: [], vive: `${DOBLE}, ${enWo(conHistoria("fuera_de_tolerancia"))}: la pechuga de pollo viene un 40 % más cara que lo aprobado en septiembre` },
    { clave: "compra_sede_por_historial", anomalia: "Compras sin sede que el historial resuelve", dondeAparece: "Compras: por revisar, con la sede del historial y una corrección al aprobar", clase: "world_office", sede: "Circunvalar", fuentes: [], vive: `${DOBLE}: el café y el aceite de Circunvalar llegan con ${CENTRO_POR_OMISION}; lo aprobado en septiembre (compras_wo) fue a Circunvalar` },
    { clave: "compra_sede_por_regla", anomalia: "Compra que una regla de sede asigna a otra sede", dondeAparece: "Compras: por revisar en Cable; al aprobarla sale una corrección (editarCompra)", clase: "world_office", sede: "Cable", fuentes: [], vive: `${DOBLE}, ${enWo(conHistoria("sede_por_regla"))}: el mantenimiento del cuarto frío llega con ${CENTRO_POR_OMISION}; la regla de sede dice Cable` },
    // R3: el recibo del bien.
    { clave: "compra_sin_recibo", anomalia: "Compra a crédito que la sede no ha confirmado", dondeAparece: "Mi sede de Circunvalar: «Confirmar lo que llegó»; Compras: sin recibo del bien", clase: "world_office", sede: "Circunvalar", fuentes: [], vive: `${DOBLE}, ${enWo((c) => c === sinRecibo)}: es la única factura de octubre sin fila en recibos_bien (sin contar el gas sin sede)` },
    { clave: "compra_recibida_distinto", anomalia: "Compra que llegó distinta a lo facturado", dondeAparece: "Compras: recibido distinto a lo facturado, con la diferencia por renglón", clase: "world_office", sede: "Cable", fuentes: [], vive: `${DOBLE}, ${enWo((c) => c === recibidaDistinto)}: su recibo dice ${AGUACATES_QUE_NO_LLEGARON} aguacates menos de los facturados` },
    // R4: lo que World Office no pudo crear se ve por el buzón.
    { clave: "compra_no_llego", anomalia: "Factura del buzón que World Office no causó", dondeAparece: "Compras: no llegó a World Office (al leer el buzón, a los 3 días)", clase: "world_office", sede: null, fuentes: [], vive: `buzón de recepción simulado (mes.buzon) y doble de World Office, ${enWo((c) => c.estado === "error_al_crear")} y la siguiente: las 2 facturas de Circunvalar en «Error al crear» llegaron al correo y ninguna ruta real las lista` },
    // R6: ventas, caja y datáfonos.
    { clave: "caja_sin_cuadrar", anomalia: "Caja sin cuadrar", dondeAparece: "Panel: Circunvalar atrasada en Conciliación bancaria, con sus días; Mi sede: «Cuadrar la caja»; Conciliación: caja sin cuadrar", clase: "ausencia", sede: "Circunvalar", fuentes: [], vive: `arqueos_caja: Circunvalar cuadró hasta el ${PERIODO}-${ULTIMO_DIA_CUADRADO_EN_CIRCUNVALAR} y le faltan del 28 al 31` },
    { clave: "diferencia_de_efectivo", anomalia: "Diferencia de efectivo fuera de tolerancia", dondeAparece: "Conciliación: diferencia de efectivo, con el esperado, el contado y la diferencia", clase: "tabla", sede: "Centro", fuentes: [], vive: `arqueos_caja: el ${PERIODO}-${DIA_DEL_FALTANTE} Centro contó ${FALTANTE_DE_CAJA} pesos menos que lo cobrado en efectivo en World Office POS` },
    { clave: "forma_pago_desconocida", anomalia: "Venta con una forma de pago que no está configurada", dondeAparece: "Conciliación: venta con forma de pago desconocida", clase: "world_office", sede: "Cable", fuentes: [], vive: `doble de World Office, ventas del POS: ${nota("forma_pago_desconocida")}` },
  ];

  return {
    semilla,
    periodo: PERIODO,
    empresaId,
    usuarios,
    tablas: { empresas, sedes, perfiles, permisos, catalogo_wo, parametros, reglas, creditos, fuentes, compras_wo, recibos_bien, arqueos_caja, periodos, bitacora },
    ventasPorPlato,
    anomalias,
    // R4: lo que llegó en octubre al buzón de recepción. No se siembra en la base: lo sirve el servidor IMAP simulado.
    buzon: correosDelBuzon(compras),
    exportacionDelEscritorio: { movimiento: historico.movimiento, saldos: historico.saldos, partidasAbiertas: historico.partidasAbiertas, saldosNube: historico.saldosNube, sembradas: historico.sembradas },
    suministrosAlCorte,
    anticipos: anticiposDe(compras),
    // El catálogo del doble es una copia aparte, con los mismos id. Desde R2 conoce a todos los proveedores que causó
    // desde la DIAN, también al que creó solo (que la plataforma todavía no tiene en su espejo).
    doble: {
      terceros: [
        ...[...PROVEEDORES, ...OTROS_TERCEROS].map((x) => ({ codigo: x.nit, nombre: x.nombre, dv: x.dv, id: idWo("tercero", x.nit) })),
        { codigo: PROVEEDOR_NUEVO.nit, nombre: PROVEEDOR_NUEVO.nombre, dv: PROVEEDOR_NUEVO.dv, id: ID_WO_PROVEEDOR_NUEVO },
      ],
      cuentas: [...CUENTAS, ...CUENTAS_V3].map(([codigo, nombre]) => ({ codigo, nombre, id: idWo("cuenta", codigo) })),
      centrosCosto: [...SEDES.map((s) => ({ codigo: s.centroCosto, nombre: `Sede ${s.nombre}`, id: idWo("centro_costo", s.centroCosto) })), { codigo: CENTRO_POR_OMISION, nombre: "Sin asignar", id: idWo("centro_costo", CENTRO_POR_OMISION) }],
      bodegas: [...SEDES.map((s) => ({ codigo: s.bodega, nombre: `Bodega ${s.nombre}`, id: idWo("bodega", s.bodega) })), { codigo: BODEGA_POR_OMISION, nombre: "Principal", id: idWo("bodega", BODEGA_POR_OMISION) }],
      tiposDocumento: TIPOS_DOCUMENTO.map(([codigo, nombre]) => ({ codigo, nombre })),
      productos: catalogo_wo.filter((c) => c.tipo === "producto").map((c) => {
        const datos = c.datos as { unidad_compra?: string; unidad?: string };
        const existencias = existenciasEnWo.get(String(c.codigo));
        return { codigo: String(c.codigo), nombre: String(c.nombre), id: Number(c.id_wo), unidad: datos.unidad_compra ?? datos.unidad ?? "UND", ...(existencias ? { existencias } : {}) };
      }),
      prefijos: [{ codigo: "PLT", nombre: "Prefijo de los documentos de la plataforma", id: idWo("prefijo", "PLT") }],
      formasPago: [["CREDITO", "Crédito"], ["CONTADO", "Contado"], ...FORMAS_DEL_POS].map(([codigo, nombre]) => ({ codigo, nombre, id: idWo("forma_pago", codigo) })),
      empresas: [{ codigo: "1", nombre: EMPRESA.nombre, id: ID_EMPRESA_EN_WO }],
      comprasDian,
      ventasPos,
      contablesCausados: gastosCausadosPorWo(extractos, idWo),
      egresosEnWo: egresoRegistradoEnWo(pagosPorSede, idWo),
    },
  };
}

// Texto canónico del mes: sirve para comparar dos corridas byte a byte.
export function serializar(mes: MesSembrado): string {
  return JSON.stringify(mes, null, 1);
}
