// Contrato entre los motores y el resto de la plataforma.
// Un motor es una función pura: recibe fuentes, catálogos, reglas y parámetros ya leídos, y devuelve
// propuestas, excepciones y, si aplica, un reporte. Sin red, sin reloj y sin base.
import type { Centavos } from "../nucleo/dinero";
import type { ClaveModulo } from "../nucleo/permisos";

export interface FuenteEntrada {
  id: string;
  sede_id: string | null; // nula: fuente de toda la empresa
  modulo: string;
  periodo: string;
  tipo: string;
  nombre: string;
  formato: "xml" | "csv" | "json";
  contenido: string;
  ocurrencia: number; // 2 o más: la misma fuente se cargó otra vez
  // Cuándo se cargó. Sirve a los motores en que el archivo más reciente reemplaza al anterior (nómina).
  cargada_en?: string;
}

export interface SedeEntrada {
  id: string;
  nombre: string;
  centro_costo_wo: string;
  bodega_wo: string;
  codigo_municipio: string; // el de cuando se abrió la sede
  // R27: los cambios de municipio, cada uno desde el día 1 de un mes hasta el siguiente (sedes_municipios). El que rige
  // en una fecha lo da nucleo/sedes.ts, municipioEn.
  municipios?: { desde: string; codigo_municipio: string }[];
  // R40: si la sede tiene aviso a la vista (sedes.tiene_aviso), el ICA suma avisos y tableros. Sin el dato, no.
  tiene_aviso?: boolean;
}

export interface CatalogoEntrada {
  tipo: string; // tercero, cuenta, centro_costo, bodega, tipo_documento, producto
  codigo: string;
  nombre: string;
  datos?: Record<string, unknown>;
}

export interface ReglaEntrada {
  id: string;
  modulo: string;
  condicion: Record<string, unknown>;
  resultado: Record<string, unknown>;
  confirmaciones: number;
}

// Rige la fila de mayor `vigente_desde` que no pase de la fecha del documento.
export interface ParametroEntrada {
  clave: string;
  valor: string;
  unidad: string;
  vigente_desde: string;
  estado: "verificado" | "supuesto";
  fuente?: string; // la norma o la decisión que respalda el valor: se cita junto al cálculo
}

export interface LineaExistente {
  cuenta: string;
  tercero: string | null;
  debito: Centavos;
  credito: Centavos;
}

// Lo que ya se propuso antes (menos lo descartado, que libera la llave): del propio módulo y de los que declara en `lee`.
// Los campos opcionales solo llegan a los módulos que leen documentos de otro (egresos lee compras; conciliación, egresos).
export interface DocumentoExistente {
  llave_origen: string;
  estado: string;
  tipo_documento: string;
  explicacion: Record<string, unknown>;
  modulo?: string;
  sede_id?: string;
  fecha?: string;
  tercero?: string | null;
  total?: Centavos;
  lineas?: LineaExistente[];
  // R30: cómo lo conoce World Office, para ponerlo al lado del cruce de un anticipo: el número de la factura que
  // trajo World Office, o el tipo, prefijo y número del comprobante que salió (con su id allá, si ya lo tiene).
  numero_wo?: string | null;
}

// R30 (D128, 2e): un documento contable que World Office ya tiene y que la plataforma no envió (lo registró alguien
// allá, a mano): leído con listarDocContable. Egresos no propone otra vez un CE que ya está. `tercero`: la
// identificación del tercero (se traduce del id de World Office con el catálogo). `id_wo`: su id allá.
export interface DocumentoDeWorldOffice {
  tipo: string;
  numero: string;
  id_wo?: string;
  tercero: string;
  valor: Centavos;
  fecha: string;
}

// Una sugerencia del modelo de lenguaje ya validada por el servidor contra el esquema y el catálogo (B8).
// El motor no llama a nadie: la recibe como un dato más. Solo trae identificadores, nunca un monto.
export interface SugerenciaEntrada {
  proveedor: string; // identificación del proveedor
  item: string; // descripción del renglón
  sede_id?: string; // la sede para la que se pidió: su centro de costo iba primero entre los candidatos
  cuenta: string;
  centro_costo: string;
  modelo: string;
  version_prompt: string;
  // Fase 3 del rediseño: qué tanto la respaldan las aprobaciones de antes (nucleo/sugerencias.ts, confianzaDe).
  // La calcula el servidor; no la dice el modelo.
  confianza?: "alta" | "media" | "baja";
  confianza_porque?: string;
}

// Un renglón que ninguna regla cubre y para el que el servidor puede pedir una sugerencia.
export interface RenglonPorSugerir {
  fuente_id: string;
  sede_id: string;
  proveedor: string; // identificación: no viaja al modelo
  nombre: string; // nombre del proveedor: sí viaja
  item: string;
}

// Una factura que quedó sin pagar al corte de la migración, tomada del archivo histórico (B9). Egresos la cruza
// con los pagos que lleguen después, igual que una factura de compra de la plataforma.
export interface PartidaAbierta {
  llave: string; // partida:<nit>:<documento>
  numero: string;
  nit: string;
  sede_id: string;
  fecha: string;
  valor: Centavos;
}

// R2 (decisión 0005): una compra que World Office causó solo desde la DIAN, como la deja la lectura por API
// (lib/compras-wo.ts y nucleo/compras-wo.ts). Es el contenido JSON de una fuente de tipo «compra_wo». Los montos
// van en centavos enteros, como texto; los id de World Office ya vienen traducidos a códigos del espejo.
export interface RenglonLeido {
  id_wo: number; // id del renglón en World Office: editarCompra lo pide para corregirlo
  producto: string; // código del producto en el espejo; "" si el espejo no conoce el id que trajo World Office
  producto_id_wo: number;
  unidad: string;
  descripcion: string;
  cantidad: string; // decimal en texto, como la trae World Office
  valor_unitario: string; // centavos
  valor: string; // centavos, sin IVA
  iva_por_ciento: number | null; // del producto en el espejo (SUPUESTO: la respuesta de renglones no trae el IVA)
  cuenta: string | null; // la contabilización del producto en el espejo (SUPUESTO: el renglón no trae la cuenta)
  centro_costo: string | null; // el que trae World Office, como código del espejo
  bodega: string | null;
}

export interface CompraLeida {
  id_wo: number;
  tipo: "FC" | "NCC";
  fecha: string;
  proveedor: { id_wo: number; identificacion: string; nombre: string };
  prefijo_externo: string; // la numeración del proveedor: «LP» y «1042» en la factura LP-1042
  numero_externo: string;
  id_prefijo: number | null; // el prefijo de World Office de la compra, por id
  concepto: string;
  valor_total: string; // centavos, con IVA, como lo declara World Office
  modo: string; // modoGeneracionDocumento: AUTOMATICO es lo causado desde la DIAN (SUPUESTO)
  fecha_modificacion: string;
  cufe: string | null;
  factura_que_corrige: string | null; // en una NCC, la factura que corrige (SUPUESTO: sale de docAsociado)
  forma_pago: string | null; // código de la forma de pago de World Office (R3: crédito o contado, para el recibo del bien)
  renglones: RenglonLeido[];
}

// Un renglón de una compra que una persona revisó y aprobó, con la sede que le quedó (tabla compras_wo). Es el
// historial con el que el motor asigna la sede cuando no hay regla, y contra el que mide precio y cantidad.
export interface HistorialCompra {
  proveedor: string; // identificación
  producto: string;
  descripcion: string;
  sede_id: string;
  cantidad: string;
  valor_unitario: string; // centavos
  fecha: string;
}

export interface EntradaMotor {
  // Compras: lo que personas aprobaron antes (R2). Solo lo recibe el módulo que declara `usaHistorial`.
  historial?: HistorialCompra[];
  // Sugerencias ya validadas para renglones sin regla. Una regla gana siempre sobre una sugerencia.
  sugerencias?: SugerenciaEntrada[];
  // Facturas abiertas al corte de la migración (B9). Solo las lee egresos.
  partidasAbiertas?: PartidaAbierta[];
  fuentes: FuenteEntrada[];
  sedes: SedeEntrada[];
  catalogo: CatalogoEntrada[];
  reglas: ReglaEntrada[];
  parametros: ParametroEntrada[];
  existentes: DocumentoExistente[];
  // R6: lo vendido con tarjeta (débito y crédito, con su propina) por sede y día, del punto de venta. Solo lo lee
  // conciliación, para cruzarlo con la venta bruta de cada liquidación de datáfono.
  ventasConTarjeta?: { sede_id: string; fecha: string; valor: Centavos }[];
  // R8: la existencia que World Office lleva de cada producto en la bodega de una sede con World Office POS
  // (GET inventarios/{id}/existencias/bodega), en la unidad de compra («14.9»). Solo la lee inventarios: el conteo de
  // esa sede se compara contra ella y no contra la existencia teórica. `fecha`: el día en que se leyó.
  existenciasDeWorldOffice?: { sede_id: string; fecha: string; producto: string; cantidad: string }[];
  // R34: los conteos de aseo y empaques de los meses ya trabajados (conteos_inventario), con lo que entró en cada mes.
  // Solo los lee inventarios: lo que había al empezar el mes (el conteo del mes anterior) y el consumo de los meses
  // anteriores, contra el cual se compara el del aseo. Cantidades en milésimas de la unidad de compra.
  // R35: los sobrantes aprobados que siguen «Por digitar en World Office» (sin «Digitado»), por producto, en milésimas.
  // Solo los lee inventarios: se suman a la existencia de World Office para no proponer otra vez el mismo sobrante.
  porDigitar?: { sede_id: string; fecha: string; producto: string; cantidad_milesimas: string }[]; // fecha: la del conteo que lo dio
  // R36: la última compra de cada producto por sede (compras_wo con sede), con la identificación del proveedor. Solo la
  // lee planeación: el proveedor al que se pide cada renglón de la sugerencia.
  ultimasCompras?: { sede_id: string; producto: string; proveedor: string; fecha: string }[];
  conteosAnteriores?: { sede_id: string; periodo: string; fecha: string; producto: string; cantidad_milesimas: string; entradas_milesimas: string | null }[];
  // Fuentes del mismo módulo que ya se procesaron antes. Solo se leen: no se proponen otra vez.
  // Llega a los módulos que declaran `usaContexto` (conciliación cruza el extracto con las liquidaciones,
  // lleguen en el orden que lleguen).
  contexto?: FuenteEntrada[];
  // R30: los CE que World Office ya tiene en los meses de los pagos y que la plataforma no envió. Solo los lee egresos.
  documentosDeWorldOffice?: DocumentoDeWorldOffice[];
  // R31: las facturas de compra que World Office causó (compras_wo), sean o no ya documentos de la plataforma. Solo las
  // lee conciliación: una compra de la tarjeta cuya factura sigue en «Necesita atención» de Compras no es «sin factura».
  comprasDeWorldOffice?: { numero: string; nit: string; fecha: string; total: Centavos }[];
  // R32: los créditos bancarios dados de alta (tabla creditos) y los meses cerrados de conciliación por sede. Solo los
  // lee conciliación: la tabla del banco se recalcula con la tasa del alta, y en un mes cerrado no se propone nada.
  creditos?: CreditoEntrada[];
  periodosCerrados?: { sede_id: string; mes: string }[];
  // R33: lo que causó la conciliación bancaria de World Office (gastos bancarios), leído por API (lib/gastos-wo.ts):
  // un asiento débito por elemento. Solo lo lee conciliación, para la vista del extracto. Si World Office no dejó leer,
  // `lecturaDeGastosDeWo` trae el mensaje y la vista no inventa lo causado. Conciliación también recibe en
  // `documentosDeWorldOffice` los comprobantes de egreso que alguien registró a mano allá.
  gastosDeWorldOffice?: GastoCausadoPorWo[];
  lecturaDeGastosDeWo?: string;
  lecturaDeEgresosDeWo?: string; // R33: si World Office no dejó leer sus CE, el mensaje
}

// R33 · Un asiento débito de un documento NC que World Office causó solo (modoGeneracionDocumento AUTOMATICO, supuesto),
// leído con listarDocContable y contabilidad/asientos/{documentoId}. El dinero en centavos.
export interface GastoCausadoPorWo {
  documento: string; // «NC-7001»
  id_wo: string;
  fecha: string; // la del documento
  centro_costo: string; // código del centro de costo del asiento; "" si no viene
  cuenta: string; // código de la cuenta
  concepto: string; // el del asiento
  valor: Centavos; // el débito
}

// R32 · Un crédito bancario como se dio de alta: banco (NIT del tercero), la sede cuya cuenta recibe el desembolso y
// paga las cuotas, valor, tasa mensual vencida como texto decimal («0.0145» es 1,45 %), número de cuotas y fecha.
export interface CreditoEntrada {
  numero: string;
  banco: string;
  sede_id: string;
  valor: Centavos;
  tasa_mensual: string;
  plazo: number;
  desembolso: string;
}

// De dónde salió un valor. «correccion» la pone el ciclo cuando una persona cambia algo; «sugerencia» llega en B8.
// «world_office»: lo trajo World Office en la compra que causó (R2). «historial»: sale de lo que personas aprobaron antes (R2).
export type Origen = "fuente" | "regla" | "parametro" | "sede" | "calculo" | "correccion" | "sugerencia" | "world_office" | "historial";

export interface CampoExplicado {
  campo: string;
  valor: string;
  origen: Origen;
  detalle?: string;
}

export interface Explicacion {
  campos: CampoExplicado[];
  alertas: string[]; // lo que hace distinto a este documento: va primero en la bandeja
  // Datos que otro documento necesita después (la nota crédito lee aquí la retención de su factura).
  datos?: Record<string, string | null>;
  // Las reglas de las que salió el documento (B8): al aprobarlo a mano, cada una gana una confirmación, y la
  // aprobación automática exige que todas estén confirmadas.
  reglas?: string[];
  // Lo que sugirió el modelo en este documento, renglón por renglón (B8). Con esto la base lo deja marcado.
  sugerencias?: { item: string; cuenta: string; centro_costo: string; modelo: string; version_prompt: string; confianza?: "alta" | "media" | "baja"; confianza_porque?: string }[];
}

export interface LineaPropuesta {
  cuenta: string;
  tercero: string | null;
  centro_costo: string | null;
  descripcion: string;
  debito: Centavos;
  credito: Centavos;
  explicacion: { origen: Origen; detalle: string };
}

export interface DocumentoPropuesto {
  sede_id: string;
  modulo: ClaveModulo;
  periodo: string; // el de la fecha del documento
  fecha: string;
  clase: "contable" | "operativo";
  tipo_documento: string;
  tercero: string | null;
  llave_origen: string;
  fuente_id: string | null;
  regla_id: string | null;
  total: Centavos;
  lineas: LineaPropuesta[];
  explicacion: Explicacion;
}

export interface ExcepcionPropuesta {
  motivo: string; // de la lista cerrada de la base (excepciones.motivo)
  sede_id: string | null;
  modulo: ClaveModulo;
  periodo: string;
  fuente_id: string | null; // R30: nula si no sale de un archivo (el anticipo con dos facturas candidatas)
  detalle: Record<string, string>;
  siguiente_accion: string;
  llave: string; // para no abrir dos veces la misma excepción al reprocesar
}

export type FilaReporte = Record<string, string>;

// Una tabla que no es un asiento y que se guarda para verla después en la pantalla del módulo: la sugerencia de
// compra de una sede, o la comparación del inventario. Hay una por módulo, sede y mes: la nueva reemplaza a la anterior.
export interface ReportePropuesto {
  sede_id: string | null;
  periodo: string;
  titulo: string;
  nota: string; // con qué se calculó: fechas de corte y parámetros
  filas: FilaReporte[]; // todas con las mismas claves; cada clave es una columna
}

export interface ResultadoMotor {
  propuestas: DocumentoPropuesto[]; // las contables deben cuadrar
  excepciones: ExcepcionPropuesta[];
  reporte?: FilaReporte[]; // no se guarda: solo alimenta la frase de `resumenDeReporte`
  reportes?: ReportePropuesto[]; // se guardan (tabla `reportes`)
  // Renglones sin regla que quedaron en excepción y para los que cabe pedir una sugerencia al modelo.
  porSugerir?: RenglonPorSugerir[];
}

export interface Modulo {
  clave: ClaveModulo;
  nombre: string;
  // `deLaEmpresa`: la fuente es de toda la empresa y se carga sin sede (R31: el extracto de la tarjeta de crédito).
  fuentes: { tipo: string; nombre: string; formato: "xml" | "csv" | "json"; deLaEmpresa?: boolean }[];
  procesar(entrada: EntradaMotor): ResultadoMotor; // pura: sin red, sin reloj, sin base
  // Módulos cuyos documentos necesita este motor. Quien procesa debe poder verlos, y no pueden tener fuentes sin procesar.
  lee?: readonly ClaveModulo[];
  usaContexto?: boolean;
  // Recibe las facturas abiertas al corte de la migración, del archivo histórico (B9: egresos).
  usaPartidasAbiertas?: boolean;
  // R30: el motor corre aunque no haya archivos nuevos (egresos cruza un anticipo cuando llega su factura).
  procesaSinFuentes?: boolean;
  // Recibe el historial de compras revisadas por personas (R2: compras).
  usaHistorial?: boolean;
  // Sus fuentes no las carga nadie: las deja la lectura de World Office al procesar (R2: compras).
  leeDeWorldOffice?: boolean;
  // El módulo no recibe archivos propios: lee los de otro módulo, estén procesados o no, y nunca les cambia el
  // estado (planeación usa las ventas, las recetas y las existencias de inventarios). Se calcula a pedido.
  fuentesDe?: ClaveModulo;
  // Aviso que la pantalla del módulo y la de sus documentos muestran arriba, siempre (nómina e impuestos: cálculo sin validar).
  aviso?: string;
  // Qué hace el módulo, en una frase, cuando la descripción general de la pantalla no le sirve.
  descripcion?: string;
  // Una frase para la pantalla con lo que dice el reporte (lo que no es un asiento).
  resumenDeReporte?(reporte: readonly FilaReporte[]): string;
}
