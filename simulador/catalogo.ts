// Datos fijos del mes sembrado. Todo es ficticio: nombres, identificaciones y correos inventados.
// Ninguna cuenta, tarifa ni retención fue validada por un contador.

export const PERIODO = "2026-10";
export const PERIODO_CERRADO = "2026-09";
export const DIAS_DEL_MES = 31;

export const EMPRESA = {
  clave: "cecilia",
  nombre: "Restaurantes Cecilia S.A.S. (empresa ficticia)",
  nit: "900000001",
  dv: "4",
} as const;

export const MODULOS_CON_PERIODO = ["compras", "egresos", "nomina", "planeacion", "inventarios", "conciliacion", "impuestos"] as const;
export const MODULOS = [...MODULOS_CON_PERIODO, "migracion"] as const;
export type ClaveModulo = (typeof MODULOS)[number];

export interface Sede {
  clave: "centro" | "cable" | "circunvalar";
  nombre: string;
  municipio: string;
  codigoMunicipio: string;
  centroCosto: string;
  bodega: string;
  prefijo: string;
  afluencia: number; // por ciento de las ventas de la sede base
  // R6: de dónde salen sus ventas. Centro y Cable usan World Office POS; Circunvalar, otro POS con su archivo.
  origenVentas: "wo_pos" | "otro_pos";
}

export const SEDES: readonly Sede[] = [
  { clave: "centro", nombre: "Centro", municipio: "Manizales", codigoMunicipio: "17001", centroCosto: "CC-01", bodega: "BOD-01", prefijo: "CEN", afluencia: 100, origenVentas: "wo_pos" },
  { clave: "cable", nombre: "Cable", municipio: "Manizales", codigoMunicipio: "17001", centroCosto: "CC-02", bodega: "BOD-02", prefijo: "CAB", afluencia: 120, origenVentas: "wo_pos" },
  { clave: "circunvalar", nombre: "Circunvalar", municipio: "Pereira", codigoMunicipio: "66001", centroCosto: "CC-03", bodega: "BOD-03", prefijo: "CIR", afluencia: 85, origenVentas: "otro_pos" },
];

export interface UsuarioSembrado {
  clave: string;
  nombre: string;
  correo: string;
  rol: "dueno" | "contador" | "auxiliar" | "colaborador";
  sede: Sede["clave"] | null;
}

export const USUARIOS: readonly UsuarioSembrado[] = [
  { clave: "duena", nombre: "Cecilia Marulanda", correo: "cecilia@cecilia.test", rol: "dueno", sede: null },
  { clave: "contador", nombre: "Hernán Ospina", correo: "contador@cecilia.test", rol: "contador", sede: null },
  // R7: la auxiliar contable, dueña de la bandeja diaria. Nombre ficticio.
  { clave: "auxiliar", nombre: "Natalia Restrepo", correo: "auxiliar@cecilia.test", rol: "auxiliar", sede: null },
  { clave: "centro", nombre: "Yuliana Cardona", correo: "centro@cecilia.test", rol: "colaborador", sede: "centro" },
  { clave: "cable", nombre: "Brayan Giraldo", correo: "cable@cecilia.test", rol: "colaborador", sede: "cable" },
  { clave: "circunvalar", nombre: "Luz Dary Henao", correo: "circunvalar@cecilia.test", rol: "colaborador", sede: "circunvalar" },
];

// Plantillas de permisos (tasks/b2-accesos-y-panel.md).
// R36: más la planeación de compras de su sede, solo para verla (como nucleo/permisos.ts).
export const MODULOS_DEL_COLABORADOR: readonly ClaveModulo[] = ["compras", "inventarios", "conciliacion", "planeacion"];
// R7: compras (con soportes), egresos, conciliación (con ventas, caja y datáfonos), inventarios e impuestos.
export const MODULOS_DEL_AUXILIAR: readonly ClaveModulo[] = ["compras", "egresos", "conciliacion", "inventarios", "impuestos"];

export interface Producto {
  codigo: string;
  nombre: string;
  unidadCompra: "kg" | "l" | "und";
  unidadReceta: "g" | "ml" | "und";
  factor: number; // unidades de receta por unidad de compra
  costo: number; // pesos por unidad de compra; múltiplo de 100
  iva: 0 | 5 | 19;
  cuenta: string;
  pedido: readonly [number, number]; // unidades de compra por factura, mínimo y máximo
}

export const PRODUCTOS: readonly Producto[] = [
  { codigo: "P001", nombre: "Carne de res", unidadCompra: "kg", unidadReceta: "g", factor: 1000, costo: 32000, iva: 0, cuenta: "143505", pedido: [60, 110] },
  { codigo: "P002", nombre: "Pechuga de pollo", unidadCompra: "kg", unidadReceta: "g", factor: 1000, costo: 16000, iva: 0, cuenta: "143505", pedido: [50, 90] },
  { codigo: "P003", nombre: "Arroz", unidadCompra: "kg", unidadReceta: "g", factor: 1000, costo: 4200, iva: 0, cuenta: "143505", pedido: [80, 140] },
  { codigo: "P004", nombre: "Papa", unidadCompra: "kg", unidadReceta: "g", factor: 1000, costo: 2800, iva: 0, cuenta: "143505", pedido: [60, 110] },
  { codigo: "P005", nombre: "Tomate", unidadCompra: "kg", unidadReceta: "g", factor: 1000, costo: 3900, iva: 0, cuenta: "143505", pedido: [15, 30] },
  { codigo: "P006", nombre: "Cebolla", unidadCompra: "kg", unidadReceta: "g", factor: 1000, costo: 3100, iva: 0, cuenta: "143505", pedido: [8, 18] },
  { codigo: "P007", nombre: "Aceite vegetal", unidadCompra: "l", unidadReceta: "ml", factor: 1000, costo: 9800, iva: 19, cuenta: "143505", pedido: [10, 20] },
  { codigo: "P008", nombre: "Queso campesino", unidadCompra: "kg", unidadReceta: "g", factor: 1000, costo: 24000, iva: 0, cuenta: "143505", pedido: [20, 40] },
  { codigo: "P009", nombre: "Fríjol cargamanto", unidadCompra: "kg", unidadReceta: "g", factor: 1000, costo: 9500, iva: 0, cuenta: "143505", pedido: [70, 120] },
  { codigo: "P010", nombre: "Plátano maduro", unidadCompra: "kg", unidadReceta: "g", factor: 1000, costo: 2600, iva: 0, cuenta: "143505", pedido: [40, 80] },
  { codigo: "P011", nombre: "Aguacate", unidadCompra: "kg", unidadReceta: "g", factor: 1000, costo: 7800, iva: 0, cuenta: "143505", pedido: [35, 70] },
  { codigo: "P012", nombre: "Huevo", unidadCompra: "und", unidadReceta: "und", factor: 1, costo: 600, iva: 0, cuenta: "143505", pedido: [300, 600] },
  { codigo: "P013", nombre: "Arepa de maíz", unidadCompra: "und", unidadReceta: "und", factor: 1, costo: 900, iva: 0, cuenta: "143505", pedido: [500, 900] },
  { codigo: "P014", nombre: "Gaseosa en botella", unidadCompra: "und", unidadReceta: "und", factor: 1, costo: 2100, iva: 19, cuenta: "143510", pedido: [400, 700] },
  { codigo: "P015", nombre: "Cerveza en botella", unidadCompra: "und", unidadReceta: "und", factor: 1, costo: 3200, iva: 19, cuenta: "143510", pedido: [250, 450] },
  { codigo: "P016", nombre: "Café molido", unidadCompra: "kg", unidadReceta: "g", factor: 1000, costo: 38000, iva: 5, cuenta: "143505", pedido: [8, 16] },
  { codigo: "P017", nombre: "Azúcar", unidadCompra: "kg", unidadReceta: "g", factor: 1000, costo: 4300, iva: 5, cuenta: "143505", pedido: [15, 30] },
  { codigo: "P018", nombre: "Tocino para chicharrón", unidadCompra: "kg", unidadReceta: "g", factor: 1000, costo: 21000, iva: 0, cuenta: "143505", pedido: [40, 70] },
  { codigo: "P019", nombre: "Chorizo", unidadCompra: "und", unidadReceta: "und", factor: 1, costo: 2400, iva: 0, cuenta: "143505", pedido: [300, 500] },
  { codigo: "P020", nombre: "Limón", unidadCompra: "kg", unidadReceta: "g", factor: 1000, costo: 3500, iva: 0, cuenta: "143505", pedido: [40, 80] },
];

export interface Ingrediente {
  producto: string;
  cantidad: number; // en la unidad de receta del producto
  rendimiento: number; // por ciento aprovechable
}

export interface Plato {
  nombre: string;
  precio: number; // pesos, sin impuesto al consumo
  ventaDiaria: number; // unidades en un día normal de la sede base
  receta: readonly Ingrediente[] | null;
  // R24 [S] (D118): qué parte de lo vendido va para llevar, en por ciento, y qué empaques consume cada plato para llevar.
  paraLlevar: number;
  empaques: readonly { producto: string; cantidad: number }[];
}

const i = (producto: string, cantidad: number, rendimiento = 100): Ingrediente => ({ producto, cantidad, rendimiento });

export const PLATO_SIN_RECETA = "Postre de la casa";
const e = (producto: string, cantidad = 1): { producto: string; cantidad: number } => ({ producto, cantidad });

export const PLATOS: readonly Plato[] = [
  { nombre: "Bandeja paisa", precio: 38000, ventaDiaria: 24, receta: [i("P001", 150, 85), i("P009", 120), i("P003", 150), i("P018", 100, 80), i("P019", 1), i("P012", 1), i("P010", 100, 75), i("P011", 80, 70), i("P013", 1)], paraLlevar: 20, empaques: [e("E001"), e("E005"), e("E006")] },
  { nombre: "Pollo a la plancha", precio: 29000, ventaDiaria: 20, receta: [i("P002", 220, 90), i("P003", 150), i("P004", 180, 85), i("P005", 60, 90), i("P007", 15)], paraLlevar: 20, empaques: [e("E001"), e("E005"), e("E006")] },
  { nombre: "Churrasco", precio: 46000, ventaDiaria: 12, receta: [i("P001", 320, 85), i("P004", 200, 85), i("P005", 60, 90), i("P006", 40, 90), i("P007", 15)], paraLlevar: 15, empaques: [e("E001"), e("E005"), e("E006")] },
  { nombre: "Fríjoles con arroz", precio: 21000, ventaDiaria: 18, receta: [i("P009", 180), i("P003", 150), i("P010", 100, 75), i("P011", 60, 70)], paraLlevar: 20, empaques: [e("E001"), e("E005"), e("E006")] },
  { nombre: "Arepa con queso", precio: 9000, ventaDiaria: 30, receta: [i("P013", 1), i("P008", 60)], paraLlevar: 25, empaques: [e("E004")] },
  { nombre: "Sopa del día", precio: 12000, ventaDiaria: 22, receta: [i("P004", 150, 85), i("P002", 80, 90), i("P006", 30, 90)], paraLlevar: 10, empaques: [e("E003"), e("E005"), e("E006")] },
  { nombre: "Limonada natural", precio: 7000, ventaDiaria: 35, receta: [i("P020", 120, 60), i("P017", 25)], paraLlevar: 15, empaques: [e("E002")] },
  { nombre: "Gaseosa", precio: 5000, ventaDiaria: 40, receta: [i("P014", 1)], paraLlevar: 10, empaques: [e("E006")] },
  { nombre: "Cerveza", precio: 8000, ventaDiaria: 26, receta: [i("P015", 1)], paraLlevar: 0, empaques: [] },
  { nombre: "Café", precio: 4000, ventaDiaria: 28, receta: [i("P016", 12), i("P017", 8)], paraLlevar: 10, empaques: [e("E002")] },
  { nombre: PLATO_SIN_RECETA, precio: 11000, ventaDiaria: 6, receta: null, paraLlevar: 15, empaques: [e("E004")] },
];

// R24 · Aseo y empaques como inventario (D118 [S]): en el demo son productos de inventario en World Office, con su
// propia cuenta; en la operación real hay que parametrizarlos así (si Cecilia prefiere el gasto directo, el conteo
// queda como control). El empaque se consume por plato para llevar y el aseo por conteo. Nombres, costos, cuentas y
// consumos son supuestos [S], sin contador (D78). `consumoMensual`: unidades al mes en la sede base (afluencia 100).
// `enFactura`: la descripción con que llega en la factura del proveedor de octubre y cuántas unidades trae cada una.
export interface Suministro {
  codigo: string;
  nombre: string;
  clase: "aseo" | "empaque";
  unidadCompra: "und";
  costo: number; // pesos por unidad; múltiplo de 100
  cuenta: string;
  consumoMensual: number; // solo aseo; el empaque sale de los platos para llevar
  enFactura: { descripcion: string; factor: number } | null;
}

const a = (codigo: string, nombre: string, costo: number, consumoMensual: number, enFactura: Suministro["enFactura"] = null): Suministro =>
  ({ codigo, nombre, clase: "aseo", unidadCompra: "und", costo, cuenta: "145530", consumoMensual, enFactura });
const em = (codigo: string, nombre: string, costo: number, enFactura: Suministro["enFactura"] = null): Suministro =>
  ({ codigo, nombre, clase: "empaque", unidadCompra: "und", costo, cuenta: "145535", consumoMensual: 0, enFactura });

export const SUMINISTROS: readonly Suministro[] = [
  a("A001", "Detergente industrial (galón)", 42000, 7, { descripcion: "Detergente industrial por galón", factor: 1 }),
  a("A002", "Desinfectante (galón)", 32000, 6, { descripcion: "Desinfectante por galón", factor: 1 }),
  a("A003", "Bolsas para basura (paquete)", 14000, 15, { descripcion: "Bolsas para basura por paquete", factor: 1 }),
  a("A004", "Jabón líquido para manos (galón)", 28000, 3),
  a("A005", "Desengrasante (galón)", 36000, 3),
  a("A006", "Toallas de papel (rollo)", 9500, 20),
  a("A007", "Esponjas (paquete de 10)", 12000, 4),
  a("A008", "Guantes de nitrilo (caja de 100)", 26000, 2),
  em("E001", "Caja para llevar", 500, { descripcion: "Cajas para llevar por ciento", factor: 100 }),
  em("E002", "Vaso desechable con tapa", 300),
  em("E003", "Contenedor para sopa con tapa", 600),
  em("E004", "Bolsa de papel kraft", 200),
  em("E005", "Cubiertos desechables (juego)", 400),
  em("E006", "Bolsa con manija", 200),
];

export interface Servicio {
  descripcion: string;
  precio: readonly [number, number]; // pesos por unidad, en cientos
  cantidad: readonly [number, number];
  iva: 0 | 5 | 19;
}

export interface Proveedor {
  clave: string;
  nit: string;
  dv: string;
  nombre: string;
  prefijo: string; // de su numeración de facturas
  productos: readonly string[];
  servicios: readonly Servicio[];
  cuenta: string | null; // nula: no tiene regla general, solo reglas por ítem
  retencion: "compras" | "servicios" | null;
  enCatalogo: boolean;
  enDoble: boolean;
}

const p = (
  clave: string, nit: string, dv: string, nombre: string, prefijo: string, productos: string[],
  cuenta: string | null, retencion: Proveedor["retencion"], servicios: Servicio[] = [],
): Proveedor => ({ clave, nit, dv, nombre, prefijo, productos, servicios, cuenta, retencion, enCatalogo: true, enDoble: true });

export const PROVEEDORES: readonly Proveedor[] = [
  p("carnes", "900100001", "1", "Carnes La Pradera S.A.S.", "LP", ["P001", "P018", "P019"], "143505", "compras"),
  p("avicola", "900100002", "8", "Avícola El Corral S.A.S.", "AC", ["P002"], "143505", "compras"),
  p("graneros", "900100003", "5", "Graneros del Ruiz S.A.S.", "GR", ["P003", "P009", "P017"], "143505", "compras"),
  p("verduras", "900100004", "2", "Frutas y Verduras Don Tulio S.A.S.", "DT", ["P004", "P005", "P006", "P010", "P011", "P020"], "143505", null),
  p("lacteos", "900100005", "0", "Lácteos Montañita S.A.S.", "LM", ["P008"], "143505", "compras"),
  p("arepas", "900100006", "7", "Arepas Doña Leonor S.A.S.", "DL", ["P013"], "143505", null),
  p("bebidas", "900100007", "4", "Bebidas del Eje S.A.S.", "BE", ["P014", "P015"], "143510", "compras"),
  p("cafe", "900100008", "1", "Café Alto de Letras S.A.S.", "AL", ["P016"], "143505", "compras"),
  p("aceites", "900100009", "9", "Aceites del Otún S.A.S.", "AO", ["P007"], "143505", "compras"),
  p("aseo", "900100010", "6", "Aseo Total S.A.S.", "AT", [], "519525", "compras", [
    { descripcion: "Detergente industrial por galón", precio: [380, 460], cantidad: [4, 10], iva: 19 },
    { descripcion: "Desinfectante por galón", precio: [290, 350], cantidad: [4, 8], iva: 19 },
    { descripcion: "Bolsas para basura por paquete", precio: [120, 160], cantidad: [10, 20], iva: 19 },
  ]),
  p("gas", "900100011", "3", "Gas Cumanday S.A. E.S.P.", "GC", [], "513550", null, [
    { descripcion: "Consumo de gas natural del mes", precio: [9800, 14500], cantidad: [1, 1], iva: 0 },
  ]),
  p("empaques", "900100012", "0", "Empaques Andinos S.A.S.", "EA", [], "519530", "compras", [
    { descripcion: "Cajas para llevar por ciento", precio: [420, 480], cantidad: [5, 12], iva: 19 },
  ]),
  p("frio", "900100013", "8", "Mantenimiento Frío Seguro S.A.S.", "FS", [], "514525", "servicios", [
    { descripcion: "Mantenimiento preventivo de cuarto frío", precio: [4200, 5600], cantidad: [1, 1], iva: 19 },
  ]),
  p("mayorista", "900100014", "5", "Surtimax Mayorista S.A.S.", "SM", ["P003", "P007", "P017"], null, "compras"),
  { ...p("huevos", "900100015", "2", "Huevos Santa Rosa S.A.S.", "HS", ["P012"], "143505", null), enDoble: false },
];

// Terceros que no son proveedores: el banco de los cobros del extracto y el adquirente de los datáfonos (B4).
// World Office exige un tercero en cada documento; están en el catálogo y en el doble. Ficticios.
export const BANCO_TERCERO = { nit: "900200001", dv: "6", nombre: "Banco Cafetero del Eje S.A.", clase: "banco" } as const;
export const ADQUIRENTE_TERCERO = { nit: "900200002", dv: "3", nombre: "Red Cafetera de Pagos S.A.S.", clase: "adquirente" } as const;
// La propia empresa, como tercero de los documentos que no tienen uno externo: el ajuste de inventario (B5).
export const EMPRESA_TERCERO = { nit: EMPRESA.nit, dv: EMPRESA.dv, nombre: EMPRESA.nombre, clase: "empresa" } as const;
// R5: los de los soportes en papel del demo. La papelería y la ferretería venden con recibo (caja menor de Centro);
// el técnico de Cable es una persona natural no obligada a facturar (documento soporte). Ficticios.
export const PAPELERIA_TERCERO = { nit: "900555123", dv: "4", nombre: "Papelería El Lápiz", clase: "proveedor_con_recibo" } as const;
export const FERRETERIA_TERCERO = { nit: "900555124", dv: "1", nombre: "Ferretería La Tuerca", clase: "proveedor_con_recibo" } as const;
export const NO_OBLIGADO_TERCERO = { nit: "79456123", dv: "", nombre: "Jorge Enrique Quintero Ruiz", clase: "no_obligado_a_facturar" } as const;
export const OTROS_TERCEROS = [BANCO_TERCERO, ADQUIRENTE_TERCERO, EMPRESA_TERCERO, PAPELERIA_TERCERO, FERRETERIA_TERCERO, NO_OBLIGADO_TERCERO] as const;

// Emite una factura en octubre y no está en el catálogo: anomalía «proveedor nuevo».
export const PROVEEDOR_NUEVO: Proveedor = {
  ...p("hielo", "900199999", "3", "Hielo Polar del Café S.A.S.", "HP", [], null, null, [
    { descripcion: "Hielo en cubos por bolsa de 10 kg", precio: [90, 90], cantidad: [30, 30], iva: 19 },
  ]),
  enCatalogo: false,
  enDoble: false,
};

// Ítem de la factura del mayorista que ninguna regla cubre.
export const ITEM_SIN_REGLA: Servicio = { descripcion: "Extintor multipropósito ABC de 10 libras", precio: [1850, 1850], cantidad: [2, 2], iva: 19 };

// Orden de las facturas de cada sede a lo largo del mes, por clave de proveedor.
export const PLAN_DE_COMPRAS: Record<Sede["clave"], readonly string[]> = {
  centro: ["carnes", "avicola", "verduras", "bebidas", "graneros", "carnes", "verduras", "lacteos", "arepas", "aceites", "aseo", "gas", "cafe"],
  cable: ["carnes", "avicola", "verduras", "bebidas", "graneros", "carnes", "verduras", "lacteos", "arepas", "aseo", "gas", "frio", "avicola"],
  circunvalar: ["carnes", "avicola", "verduras", "bebidas", "graneros", "verduras", "lacteos", "arepas", "aceites", "aseo", "gas", "cafe"],
};

// Subconjunto del plan de cuentas. Supuesto: sin validar por un contador.
export const CUENTAS: readonly (readonly [string, string])[] = [
  ["110510", "Caja menor"], // R5: contrapartida de la nota de contabilidad de caja menor
  ["111005", "Bancos en moneda nacional"],
  ["133005", "Anticipos a proveedores"],
  ["135515", "Anticipo de retención en la fuente"],
  ["135518", "Anticipo de impuesto de industria y comercio"],
  ["138095", "Cuentas por cobrar a datáfonos"],
  ["143505", "Inventario de materias primas"],
  ["143510", "Inventario de bebidas"],
  ["220505", "Proveedores nacionales"],
  ["233595", "Otras cuentas por pagar por costos y gastos"], // R5: gasto con recibo que no es de caja menor
  ["236525", "Retención en la fuente por servicios"],
  ["236540", "Retención en la fuente por compras"],
  ["237005", "Aportes a salud por pagar"],
  ["237006", "Aportes a riesgos laborales por pagar"],
  ["237010", "Aportes a caja de compensación por pagar"],
  ["238030", "Aportes a pensión por pagar"],
  ["241205", "Impuesto de industria y comercio por pagar"],
  ["246005", "Impuesto al consumo por pagar"],
  ["250505", "Salarios por pagar"],
  ["261005", "Provisión de cesantías"],
  ["261010", "Provisión de intereses sobre cesantías"],
  ["261015", "Provisión de vacaciones"],
  ["261020", "Provisión de prima de servicios"],
  ["311505", "Capital suscrito y pagado"],
  ["414005", "Ingresos de restaurante"],
  ["510506", "Sueldos"],
  ["510515", "Horas extra y recargos"],
  ["510527", "Auxilio de transporte"],
  ["510530", "Cesantías"],
  ["510533", "Intereses sobre cesantías"],
  ["510536", "Prima de servicios"],
  ["510539", "Vacaciones"],
  ["510568", "Aportes a riesgos laborales"],
  ["510570", "Aportes a pensión"],
  ["510572", "Aportes a caja de compensación"],
  ["511505", "Impuesto de industria y comercio"],
  ["513550", "Gas"],
  ["514525", "Mantenimiento de maquinaria y equipo"],
  ["519525", "Elementos de aseo"],
  ["519530", "Útiles de papelería y empaques"],
  ["529595", "Merma de inventario"],
  ["530505", "Gastos bancarios"],
  ["530515", "Comisiones de datáfono"],
  ["614005", "Costo de ventas de alimentos"],
  ["614010", "Costo de ventas de bebidas"],
];

// R24 · Cuentas nuevas de la v3 [S], sin validar por un contador (D78). Van aparte para no mover los ids de World
// Office de las de antes: se catalogan al final.
export const CUENTAS_V3: readonly (readonly [string, string])[] = [
  ["145530", "Inventario de elementos de aseo"],
  ["145535", "Inventario de empaques"],
  ["251010", "Cesantías consolidadas por pagar"],
  ["251505", "Intereses sobre cesantías por pagar"],
  ["252005", "Prima de servicios por pagar"],
  // R25 [S] (D117, D121): el crédito bancario, la tarjeta de la empresa, sus intereses y la retención de ICA practicada.
  ["210505", "Obligaciones financieras: crédito bancario"],
  ["210520", "Obligaciones financieras: tarjeta de crédito"],
  ["530520", "Intereses de obligaciones financieras"],
  ["236801", "Retención de industria y comercio por pagar"],
  // D199 y D200 [S]: a la que el contador corrige el extintor nuevo en la escena 3a del video corto (scripts/_demo-paso.ts).
  ["519595", "Otros gastos diversos"],
];

// Supuesto: códigos de tipo de documento inventados; ver docs/contrato-wo.md.
export const TIPOS_DOCUMENTO: readonly (readonly [string, string])[] = [
  ["FC", "Factura de compra"],
  ["NC", "Nota crédito de compra"],
  ["CE", "Comprobante de egreso"],
  ["CC", "Comprobante contable"],
  ["AI", "Ajuste de inventario"],
  ["NB", "Nota bancaria"],
];

export interface Empleado {
  identificacion: string;
  nombre: string;
  cargo: string;
  contrato: "indefinido" | "fijo";
  salario: number; // pesos al mes
  ingreso: string;
}

const CARGOS: readonly (readonly [string, Empleado["contrato"], number])[] = [
  ["Administrador de sede", "indefinido", 4200000], // gana más de dos salarios mínimos: sin auxilio de transporte
  ["Cocinero", "indefinido", 2300000],
  ["Auxiliar de cocina", "fijo", 1750905], // salario mínimo de 2026
  ["Mesero", "indefinido", 1750905],
  ["Mesero", "fijo", 1900000],
];

const NOMBRES = ["Marleny Zuluaga", "Fabio Arbeláez", "Deisy Quiceno", "Wilmar Betancur", "Nubia Castaño", "Jhon Fredy Loaiza", "Gloria Patiño", "Óscar Villegas", "Sandra Tabares", "Elkin Montoya", "Rubiela Aristizábal", "Duván Salazar", "Mónica Grisales", "Arley Vallejo", "Leidy Buitrago"];

export function empleadosDe(indiceSede: number): Empleado[] {
  return CARGOS.map(([cargo, contrato, salario], k) => {
    const numero = indiceSede * CARGOS.length + k;
    return {
      identificacion: String(1000000001 + numero),
      nombre: NOMBRES[numero] ?? `Empleado ${numero + 1}`,
      cargo,
      contrato,
      salario,
      ingreso: `202${3 + (numero % 3)}-0${1 + (numero % 9)}-15`,
    };
  });
}
