// Casos dorados de compras (R2, decisión 0005): la entrada ya no es un XML que sube la sede, sino la compra que
// World Office causó solo desde la DIAN, leída por API. El motor asigna sede, centro de costo y bodega (regla,
// lo que trae World Office, historial o excepción «sin sede»), detecta las excepciones y arma la contabilización
// esperada, resuelta a mano con la aritmética a la vista.
// Fuente de los números: las reglas y los parámetros sembrados (simulador/parametros.ts), todos SUPUESTOS:
// ningún contador validó cuentas, tarifas ni tolerancias. Lo que la prueba fija es que el motor hace esa cuenta.
//   · IVA de la compra: parámetro tratamiento_iva_compras = mayor_valor → el IVA se suma al costo del renglón.
//   · Retención por compras: tarifa 0.025 sobre la base sin IVA, si la base llega a 1.300.000 pesos.
//   · Redondeo: mitad arriba, al peso (redondeo.modo y redondeo.multiplo).
//   · Tolerancia contra el historial: precio 15 % y cantidad 100 % (compras.tolerancia_precio y _cantidad).
import { afterEach, describe, expect, it, vi } from "vitest";
import { dePesos } from "../../nucleo/dinero";
import { modulos, moduloDe } from "../registro";
import type { CompraLeida, DocumentoExistente, EntradaMotor, FuenteEntrada, HistorialCompra, ParametroEntrada, ReglaEntrada } from "../tipos";
import { procesarCompras } from "./motor";

const CENTRO = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const CABLE = { id: "sede-cable", nombre: "Cable", centro_costo_wo: "CC-02", bodega_wo: "BOD-02", codigo_municipio: "17001" };
const CIRCUNVALAR = { id: "sede-circunvalar", nombre: "Circunvalar", centro_costo_wo: "CC-03", bodega_wo: "BOD-03", codigo_municipio: "66001" };
const SEDES = [CENTRO, CABLE, CIRCUNVALAR];

const PARAMETROS: ParametroEntrada[] = [
  ["tratamiento_iva_compras", "mayor_valor", "texto"],
  ["retefuente.compras.tarifa", "0.025", "tasa"],
  ["retefuente.compras.base_minima", "1300000", "pesos"],
  ["retefuente.servicios.tarifa", "0.04", "tasa"],
  ["retefuente.servicios.base_minima", "200000", "pesos"],
  ["redondeo.modo", "mitad_arriba", "texto"],
  ["redondeo.multiplo", "100", "centavos"],
  ["cuenta.proveedores", "220505", "cuenta"],
  ["cuenta.retefuente_compras", "236540", "cuenta"],
  ["cuenta.retefuente_servicios", "236525", "cuenta"],
  ["compras.tolerancia_precio", "0.15", "tasa"],
  ["compras.tolerancia_cantidad", "1", "tasa"],
].map(([clave, valor, unidad]) => ({ clave: clave ?? "", valor: valor ?? "", unidad: unidad ?? "", vigente_desde: "2026-01-01", estado: "supuesto" as const }));

const REGLAS: ReglaEntrada[] = [
  { id: "regla-verduras", modulo: "compras", condicion: { proveedor: "900100004" }, resultado: { cuenta: "143505", retencion: null }, confirmaciones: 0 },
  { id: "regla-carnes", modulo: "compras", condicion: { proveedor: "900100001" }, resultado: { cuenta: "143505", retencion: "compras" }, confirmaciones: 0 },
  { id: "regla-frio", modulo: "compras", condicion: { proveedor: "900100013" }, resultado: { cuenta: "514525", retencion: "servicios" }, confirmaciones: 0 },
  { id: "regla-cafe", modulo: "compras", condicion: { proveedor: "900100008" }, resultado: { cuenta: "143505", retencion: "compras" }, confirmaciones: 0 },
  { id: "regla-gas", modulo: "compras", condicion: { proveedor: "900100011" }, resultado: { cuenta: "513550", retencion: null }, confirmaciones: 0 },
  { id: "regla-mayorista-arroz", modulo: "compras", condicion: { proveedor: "900100014", item: "Arroz" }, resultado: { cuenta: "143505", retencion: "compras" }, confirmaciones: 0 },
  // Regla de sede: el mantenimiento del cuarto frío es siempre de Cable.
  { id: "regla-frio-sede", modulo: "compras", condicion: { proveedor: "900100013" }, resultado: { sede: CABLE.id }, confirmaciones: 0 },
];

const CATALOGO = [
  ["900100001", "Carnes La Pradera S.A.S."], ["900100004", "Frutas y Verduras Don Tulio S.A.S."], ["900100008", "Café Alto de Letras S.A.S."],
  ["900100011", "Gas Cumanday S.A. E.S.P."], ["900100013", "Mantenimiento Frío Seguro S.A.S."], ["900100014", "Surtimax Mayorista S.A.S."],
].map(([codigo, nombre]) => ({ tipo: "tercero", codigo: codigo ?? "", nombre: nombre ?? "" }));

interface RenglonDePrueba {
  descripcion: string;
  producto: string;
  cuenta: string | null; // la contabilización del producto en el espejo
  cantidad: number;
  precio: number; // pesos por unidad
  iva: number; // por ciento
  centro?: string | null; // lo que trae World Office
}

const centavosDe = (pesos: number): string => (BigInt(pesos) * 100n).toString();

let siguienteRenglon = 1;
// Una compra como la deja la lectura de World Office, escrita aquí para que el caso se lea completo.
function compra(datos: { id: number; numero: string; fecha: string; nit: string; nombre: string; renglones: RenglonDePrueba[]; tipo?: "FC" | "NCC"; totalDeclarado?: number; corrige?: string }): CompraLeida {
  const [prefijo = "", numero = ""] = datos.numero.split("-");
  const base = datos.renglones.reduce((s, r) => s + r.cantidad * r.precio, 0);
  const iva = datos.renglones.reduce((s, r) => s + (r.cantidad * r.precio * r.iva) / 100, 0);
  return {
    id_wo: datos.id, tipo: datos.tipo ?? "FC", fecha: datos.fecha, proveedor: { id_wo: 11000 + Number(datos.nit.slice(-2)), identificacion: datos.nit, nombre: datos.nombre },
    prefijo_externo: prefijo, numero_externo: numero, id_prefijo: 61002, concepto: `Factura ${datos.numero} de ${datos.nombre}`,
    valor_total: centavosDe(datos.totalDeclarado ?? base + iva), modo: "AUTOMATICO", fecha_modificacion: `${datos.fecha}T08:00:00`, cufe: `cufe-${datos.id}`, forma_pago: "CREDITO",
    factura_que_corrige: datos.corrige ?? null,
    renglones: datos.renglones.map((r) => ({
      id_wo: (siguienteRenglon += 1), producto: r.producto, producto_id_wo: 51000 + siguienteRenglon, unidad: "KG", descripcion: r.descripcion,
      cantidad: String(r.cantidad), valor_unitario: centavosDe(r.precio), valor: centavosDe(r.cantidad * r.precio), iva_por_ciento: r.iva, cuenta: r.cuenta,
      centro_costo: r.centro === undefined ? "CC-01" : r.centro, bodega: r.centro === undefined ? "BOD-01" : r.centro === null ? null : r.centro.replace("CC", "BOD"),
    })),
  };
}

function fuente(c: CompraLeida): FuenteEntrada {
  return {
    id: `fuente-wo-${c.id_wo}`, sede_id: null, modulo: "compras", periodo: c.fecha.slice(0, 7), tipo: "compra_wo",
    nombre: `${c.tipo} ${c.prefijo_externo}-${c.numero_externo}`, formato: "json", contenido: JSON.stringify(c), ocurrencia: 1,
  };
}

function entrada(compras: CompraLeida[], extra: Partial<EntradaMotor> = {}): EntradaMotor {
  return { fuentes: compras.map(fuente), sedes: SEDES, catalogo: CATALOGO, reglas: REGLAS, parametros: PARAMETROS, existentes: [], historial: [], ...extra };
}

const historialDe = (proveedor: string, producto: string, sede: string, cantidad: number, precio: number, veces = 2): HistorialCompra[] =>
  Array.from({ length: veces }, (_, k) => ({ proveedor, producto, descripcion: producto, sede_id: sede, cantidad: String(cantidad), valor_unitario: centavosDe(precio), fecha: `2026-09-${String(10 + k).padStart(2, "0")}` }));

const PAPA = { descripcion: "Papa", producto: "P004", cuenta: "143505", cantidad: 100, precio: 2800, iva: 0 };
const ACEITE = { descripcion: "Aceite vegetal", producto: "P007", cuenta: "143505", cantidad: 10, precio: 9800, iva: 19 };
const CARNE = { descripcion: "Carne de res", producto: "P001", cuenta: "143505", cantidad: 41, precio: 32530, iva: 0 };

describe("casos dorados de compras leídas de World Office", () => {
  it("compra con el centro de costo de una sede: la sede sale de World Office, nada que corregir, y la contabilización cuadra", () => {
    // Renglón 1: papa, 100 kg × 2.800 = 280.000, sin IVA.
    // Renglón 2: aceite, 10 l × 9.800 = 98.000; IVA 19 % = 18.620 → costo 98.000 + 18.620 = 116.620.
    // Base 378.000 + IVA 18.620 = total 396.620. La regla del proveedor no pide retención.
    //   Débito 143505  280.000  CC-01
    //   Débito 143505  116.620  CC-01
    //   Crédito 220505 396.620
    const { propuestas, excepciones } = procesarCompras(entrada([compra({ id: 70001, numero: "DT-1", fecha: "2026-10-05", nit: "900100004", nombre: "Frutas y Verduras Don Tulio S.A.S.", renglones: [PAPA, ACEITE] })]));
    expect(excepciones).toEqual([]);
    expect(propuestas).toHaveLength(1);
    const doc = propuestas[0]!;
    expect(doc).toMatchObject({
      sede_id: CENTRO.id, modulo: "compras", periodo: "2026-10", fecha: "2026-10-05", clase: "contable", tipo_documento: "FC",
      tercero: "900100004", llave_origen: "wo:70001", fuente_id: "fuente-wo-70001", regla_id: "regla-verduras", total: dePesos(396_620n),
    });
    expect(doc.lineas.map((l) => [l.cuenta, l.debito, l.credito, l.centro_costo])).toEqual([
      ["143505", dePesos(280_000n), 0n, "CC-01"],
      ["143505", dePesos(116_620n), 0n, "CC-01"],
      ["220505", 0n, dePesos(396_620n), "CC-01"],
    ]);
    // Cada campo dice de dónde salió: de World Office, de una regla o de un parámetro.
    const campos = new Map(doc.explicacion.campos.map((c) => [c.campo, c]));
    expect(campos.get("Sede")).toMatchObject({ valor: "Centro", origen: "world_office" });
    expect(campos.get("Centro de costo")).toMatchObject({ valor: "CC-01", origen: "world_office" });
    expect(campos.get("Bodega")).toMatchObject({ valor: "BOD-01", origen: "world_office" });
    expect(campos.get("Proveedor")).toMatchObject({ origen: "world_office" });
    expect(campos.get("Factura")).toMatchObject({ valor: "DT-1", origen: "world_office" });
    expect(campos.get("Cuenta")).toMatchObject({ valor: "143505", origen: "regla" });
    expect(campos.get("Causada por World Office")?.detalle).toMatch(/no la envía otra vez/);
    expect(campos.get("IVA de la compra")?.detalle).toMatch(/supuesto/i);
    // Aprobarla no escribe en World Office: no cambió nada frente a lo que World Office trae.
    expect(doc.explicacion.datos).toMatchObject({ id_wo: "70001", numero: "DT-1", correccion: "no" });
    expect(doc.explicacion.alertas).toEqual([]);
  });

  it("compra con retención: 2,5 % sobre la base, redondeada al peso, y el proveedor queda por el neto", () => {
    // Carne, 41 kg × 32.530 = 1.333.730, sin IVA. La base llega a 1.300.000 → hay retención.
    // Retención = 1.333.730 × 0,025 = 33.343,25 → 33.343. Proveedor = 1.333.730 − 33.343 = 1.300.387.
    const doc = procesarCompras(entrada([compra({ id: 70002, numero: "LP-1", fecha: "2026-10-07", nit: "900100001", nombre: "Carnes La Pradera S.A.S.", renglones: [{ ...CARNE, centro: "CC-02" }] })])).propuestas[0]!;
    expect(doc.sede_id).toBe(CABLE.id);
    expect(doc.lineas.map((l) => [l.cuenta, l.debito, l.credito, l.centro_costo])).toEqual([
      ["143505", dePesos(1_333_730n), 0n, "CC-02"],
      ["236540", 0n, dePesos(33_343n), "CC-02"],
      ["220505", 0n, dePesos(1_300_387n), "CC-02"],
    ]);
    expect(doc.explicacion.campos.find((c) => c.campo === "Retención en la fuente")?.detalle).toContain("0.025");
  });

  it("una regla de sede gana sobre lo que trae World Office, y aprobarla dejará una corrección", () => {
    // World Office la causó con el centro de costo de Centro; la regla dice que el cuarto frío es de Cable.
    // Mantenimiento 1 × 4.800.000; IVA 19 % = 912.000 → costo 5.712.000.
    // Retención por servicios 4 % sobre 4.800.000 = 192.000. Proveedor = 5.712.000 − 192.000 = 5.520.000.
    const doc = procesarCompras(entrada([compra({
      id: 70003, numero: "FS-1", fecha: "2026-10-09", nit: "900100013", nombre: "Mantenimiento Frío Seguro S.A.S.",
      renglones: [{ descripcion: "Mantenimiento preventivo de cuarto frío", producto: "CTA-514525", cuenta: "514525", cantidad: 1, precio: 4_800_000, iva: 19 }],
    })])).propuestas[0]!;
    expect(doc.sede_id).toBe(CABLE.id);
    expect(doc.lineas.map((l) => [l.cuenta, l.debito, l.credito, l.centro_costo])).toEqual([
      ["514525", dePesos(5_712_000n), 0n, "CC-02"],
      ["236525", 0n, dePesos(192_000n), "CC-02"],
      ["220505", 0n, dePesos(5_520_000n), "CC-02"],
    ]);
    const campos = new Map(doc.explicacion.campos.map((c) => [c.campo, c]));
    expect(campos.get("Sede")).toMatchObject({ valor: "Cable", origen: "regla" });
    expect(campos.get("Centro de costo")).toMatchObject({ valor: "CC-02", origen: "regla" });
    expect(campos.get("Centro de costo")?.detalle).toMatch(/World Office trae CC-01/);
    expect(doc.explicacion.datos).toMatchObject({ correccion: "si" });
    expect(doc.explicacion.alertas.join(" ")).toMatch(/corrección.*World Office.*cupo/);
  });

  it("sin regla de sede y sin sede en World Office: el historial de lo aprobado decide, con su confianza", () => {
    // World Office la causó con su centro de costo por omisión (CC-00, de ninguna sede). Las dos compras de café
    // que personas aprobaron antes fueron a Circunvalar.
    const c = compra({ id: 70004, numero: "AL-1", fecha: "2026-10-11", nit: "900100008", nombre: "Café Alto de Letras S.A.S.", renglones: [{ descripcion: "Café molido", producto: "P016", cuenta: "143505", cantidad: 12, precio: 38000, iva: 5, centro: "CC-00" }] });
    const doc = procesarCompras(entrada([c], { historial: historialDe("900100008", "P016", CIRCUNVALAR.id, 12, 38000) })).propuestas[0]!;
    expect(doc.sede_id).toBe(CIRCUNVALAR.id);
    const campos = new Map(doc.explicacion.campos.map((x) => [x.campo, x]));
    expect(campos.get("Sede")).toMatchObject({ valor: "Circunvalar", origen: "historial" });
    expect(campos.get("Sede")?.detalle).toMatch(/2 compras/);
    expect(campos.get("Sede")?.detalle).toMatch(/Confianza (alta|media)/);
    expect(doc.lineas[0]?.centro_costo).toBe("CC-03");
    expect(doc.explicacion.datos).toMatchObject({ correccion: "si" });
  });

  it("un historial repartido entre sedes no decide: queda «sin sede»", () => {
    const c = compra({ id: 70005, numero: "AL-2", fecha: "2026-10-12", nit: "900100008", nombre: "Café Alto de Letras S.A.S.", renglones: [{ descripcion: "Café molido", producto: "P016", cuenta: "143505", cantidad: 12, precio: 38000, iva: 5, centro: "CC-00" }] });
    const historial = [...historialDe("900100008", "P016", CIRCUNVALAR.id, 12, 38000, 1), ...historialDe("900100008", "P016", CENTRO.id, 12, 38000, 1)];
    const { propuestas, excepciones } = procesarCompras(entrada([c], { historial }));
    expect(propuestas).toEqual([]);
    expect(excepciones.map((x) => x.motivo)).toEqual(["sin_sede"]);
  });

  it("la nota crédito de World Office (NCC) revierte la retención de su factura, a la tarifa de la factura", () => {
    // Factura LP-2: carne 50 kg × 32.000 = 1.600.000 → retención 40.000; proveedor 1.560.000.
    // Nota crédito por 5 kg × 32.000 = 160.000: revierte 160.000 × 0,025 = 4.000 sin mirar la base mínima.
    //   Débito 220505  156.000
    //   Débito 236540    4.000
    //   Crédito 143505 160.000
    const factura = compra({ id: 70006, numero: "LP-2", fecha: "2026-10-03", nit: "900100001", nombre: "Carnes La Pradera S.A.S.", renglones: [{ ...CARNE, cantidad: 50, precio: 32000 }] });
    const nota = compra({ id: 70007, tipo: "NCC", numero: "NCLP-3", fecha: "2026-10-06", nit: "900100001", nombre: "Carnes La Pradera S.A.S.", corrige: "LP-2", renglones: [{ ...CARNE, cantidad: 5, precio: 32000 }] });
    const { propuestas, excepciones } = procesarCompras(entrada([nota, factura]));
    expect(excepciones).toEqual([]);
    const nc = propuestas.find((p) => p.tipo_documento === "NC")!;
    expect(nc.llave_origen).toBe("wo:70007");
    expect(nc.lineas.map((l) => [l.cuenta, l.debito, l.credito])).toEqual([
      ["143505", 0n, dePesos(160_000n)],
      ["236540", dePesos(4_000n), 0n],
      ["220505", dePesos(156_000n), 0n],
    ]);
    expect(nc.explicacion.alertas).toEqual([]);
    expect(nc.explicacion.campos.find((c) => c.campo === "Factura que corrige")?.valor).toBe("LP-2");
  });
});

describe("excepciones de compras: motivos de lista cerrada, cada uno con su siguiente acción", () => {
  const motivoDe = (e: EntradaMotor): { motivos: string[]; propuestas: number; acciones: string[] } => {
    const r = procesarCompras(e);
    return { motivos: r.excepciones.map((x) => x.motivo), propuestas: r.propuestas.length, acciones: r.excepciones.map((x) => x.siguiente_accion) };
  };

  it("sin sede: ni regla, ni sede en World Office, ni historial", () => {
    const c = compra({ id: 70010, numero: "GC-1", fecha: "2026-10-04", nit: "900100011", nombre: "Gas Cumanday S.A. E.S.P.", renglones: [{ descripcion: "Consumo de gas natural del mes", producto: "CTA-513550", cuenta: "513550", cantidad: 1, precio: 1_200_000, iva: 0, centro: "CC-00" }] });
    const { excepciones, propuestas } = procesarCompras(entrada([c]));
    expect(propuestas).toEqual([]);
    expect(excepciones[0]).toMatchObject({ motivo: "sin_sede", sede_id: null, fuente_id: "fuente-wo-70010", periodo: "2026-10" });
    expect(excepciones[0]?.detalle).toMatchObject({ factura: "GC-1", centro_de_costo_en_world_office: "CC-00" });
    expect(excepciones[0]?.siguiente_accion).toMatch(/regla de sede/);
  });

  it("cuenta distinta a la regla: World Office usó un producto que se contabiliza en otra cuenta", () => {
    const c = compra({ id: 70011, numero: "DT-2", fecha: "2026-10-05", nit: "900100004", nombre: "Frutas y Verduras Don Tulio S.A.S.", renglones: [{ ...PAPA, producto: "CTA-519525", cuenta: "519525" }] });
    const { excepciones } = procesarCompras(entrada([c]));
    expect(excepciones.map((x) => x.motivo)).toEqual(["cuenta_distinta_a_la_regla"]);
    expect(excepciones[0]?.detalle).toMatchObject({ renglon: "Papa", cuenta_del_producto: "519525", cuenta_de_la_regla: "143505" });
    expect(excepciones[0]?.siguiente_accion).toMatch(/producto/);
  });

  it("proveedor nuevo: World Office lo creó solo y ninguna persona le ha aprobado nada", () => {
    const c = compra({ id: 70012, numero: "HP-1", fecha: "2026-10-09", nit: "900199999", nombre: "Hielo Polar del Café S.A.S.", renglones: [{ descripcion: "Hielo en cubos", producto: "CTA-519595", cuenta: "519595", cantidad: 30, precio: 9000, iva: 19 }] });
    expect(motivoDe(entrada([c]))).toMatchObject({ motivos: ["proveedor_nuevo"], propuestas: 0 });
    expect(procesarCompras(entrada([c])).excepciones[0]?.siguiente_accion).toMatch(/World Office (lo )?creó/);
  });

  it("factura duplicada: el mismo proveedor, prefijo y número en dos compras de World Office con distinto id", () => {
    const primera = compra({ id: 70013, numero: "LP-9", fecha: "2026-10-08", nit: "900100001", nombre: "Carnes La Pradera S.A.S.", renglones: [CARNE] });
    const repetida = { ...primera, id_wo: 70099, cufe: "cufe-70099" };
    const r = procesarCompras(entrada([repetida, primera]));
    expect(r.propuestas.map((p) => p.llave_origen)).toEqual(["wo:70013"]);
    expect(r.excepciones.map((x) => [x.motivo, x.fuente_id])).toEqual([["factura_duplicada", "fuente-wo-70099"]]);
    expect(r.excepciones[0]?.detalle).toMatchObject({ factura: "LP-9", id_en_world_office: "70099", id_de_la_primera: "70013" });
    // También contra lo ya propuesto en una lectura anterior.
    const existente: DocumentoExistente = { llave_origen: "wo:70013", estado: "en_revision", tipo_documento: "FC", tercero: "900100001", explicacion: { datos: { numero: "LP-9", id_wo: "70013" } } };
    expect(motivoDe(entrada([repetida], { existentes: [existente] })).motivos).toEqual(["factura_duplicada"]);
  });

  it("precio fuera de tolerancia contra el historial del proveedor e ítem", () => {
    // Historial: carne a 32.000. Esta trae 45.000: 40,6 % más, y la tolerancia es 15 %.
    const c = compra({ id: 70014, numero: "LP-10", fecha: "2026-10-14", nit: "900100001", nombre: "Carnes La Pradera S.A.S.", renglones: [{ ...CARNE, precio: 45000 }] });
    const r = procesarCompras(entrada([c], { historial: historialDe("900100001", "P001", CENTRO.id, 40, 32000) }));
    expect(r.excepciones.map((x) => x.motivo)).toEqual(["compra_fuera_de_tolerancia"]);
    expect(r.excepciones[0]?.detalle).toMatchObject({ renglon: "Carne de res", precio: "$ 45.000", promedio_aprobado: "$ 32.000", tolerancia: "15 %" });
    // Dentro de la tolerancia sí se propone.
    expect(procesarCompras(entrada([compra({ ...{ id: 70015, numero: "LP-11", fecha: "2026-10-14", nit: "900100001", nombre: "Carnes La Pradera S.A.S." }, renglones: [{ ...CARNE, precio: 34000 }] })], { historial: historialDe("900100001", "P001", CENTRO.id, 40, 32000) })).excepciones).toEqual([]);
  });

  it("cantidad fuera de tolerancia: más del doble de lo que se suele comprar", () => {
    const c = compra({ id: 70016, numero: "LP-12", fecha: "2026-10-14", nit: "900100001", nombre: "Carnes La Pradera S.A.S.", renglones: [{ ...CARNE, cantidad: 200, precio: 32000 }] });
    const r = procesarCompras(entrada([c], { historial: historialDe("900100001", "P001", CENTRO.id, 40, 32000) }));
    expect(r.excepciones.map((x) => x.motivo)).toEqual(["compra_fuera_de_tolerancia"]);
    expect(r.excepciones[0]?.detalle).toMatchObject({ cantidad: "200", cantidad_promedio_aprobada: "40" });
  });

  it("total distinto a la suma de renglones, como antes", () => {
    const c = compra({ id: 70017, numero: "DT-3", fecha: "2026-10-09", nit: "900100004", nombre: "Frutas y Verduras Don Tulio S.A.S.", renglones: [PAPA], totalDeclarado: 290_000 });
    const r = procesarCompras(entrada([c]));
    expect(r.excepciones.map((x) => x.motivo)).toEqual(["total_distinto_a_renglones"]);
    expect(r.excepciones[0]?.detalle).toMatchObject({ suma_de_renglones: "$ 280.000", total_declarado: "$ 290.000", diferencia: "$ 10.000" });
  });

  it("cada excepción trae una siguiente acción y una llave para no abrirse dos veces", () => {
    const casos = [
      compra({ id: 70020, numero: "GC-2", fecha: "2026-10-04", nit: "900100011", nombre: "Gas Cumanday S.A. E.S.P.", renglones: [{ descripcion: "Gas", producto: "CTA-513550", cuenta: "513550", cantidad: 1, precio: 900_000, iva: 0, centro: "CC-00" }] }),
      compra({ id: 70021, numero: "HP-2", fecha: "2026-10-09", nit: "900199999", nombre: "Hielo Polar del Café S.A.S.", renglones: [{ descripcion: "Hielo", producto: "CTA-519595", cuenta: "519595", cantidad: 3, precio: 9000, iva: 19 }] }),
    ];
    const r = procesarCompras(entrada(casos));
    for (const x of r.excepciones) {
      expect(x.siguiente_accion.length, x.motivo).toBeGreaterThan(30);
      expect(x.llave).toBe(`${x.motivo}:${x.fuente_id}`);
      expect(x.modulo).toBe("compras");
    }
  });

  it("sin regla y con un producto sin contabilización: el renglón se puede sugerir; con sugerencia, sale marcado", () => {
    const extintor = { descripcion: "Extintor multipropósito ABC de 10 libras", producto: "GENERICO", cuenta: null, cantidad: 2, precio: 185000, iva: 19, centro: "CC-02" };
    const c = compra({ id: 70022, numero: "SM-1", fecha: "2026-10-13", nit: "900100014", nombre: "Surtimax Mayorista S.A.S.", renglones: [{ descripcion: "Arroz", producto: "P003", cuenta: "143505", cantidad: 50, precio: 4200, iva: 0, centro: "CC-02" }, extintor] });
    const sin = procesarCompras(entrada([c]));
    expect(sin.excepciones.map((x) => x.motivo)).toEqual(["sin_regla"]);
    // Encargo del 29/11/2026, punto 5: con «Ítem Generalizado» World Office causa un ítem por tarifa de IVA.
    expect(sin.excepciones[0]?.siguiente_accion).toMatch(/^Ítem general: falta clasificar el gasto\. /);
    expect(sin.porSugerir).toEqual([{ fuente_id: "fuente-wo-70022", sede_id: CABLE.id, proveedor: "900100014", nombre: "Surtimax Mayorista S.A.S.", item: extintor.descripcion }]);
    const con = procesarCompras(entrada([c], { sugerencias: [{ proveedor: "900100014", item: extintor.descripcion, sede_id: CABLE.id, cuenta: "519595", centro_costo: "CC-02", modelo: "modelo-de-prueba", version_prompt: "v1" }] }));
    expect(con.excepciones).toEqual([]);
    expect(con.propuestas[0]?.explicacion.sugerencias?.[0]).toMatchObject({ cuenta: "519595" });
    expect(con.propuestas[0]?.lineas[1]?.explicacion.origen).toBe("sugerencia");
  });

  // Encargo del 04/12/2026 (video corto v3): una corrección de cuenta guardada como regla cambia la compra siguiente
  // solo cuando el producto que puso World Office no trae contabilización (el «ítem general»); si la trae, la regla
  // controla y la compra queda en «Necesita atención» (#78, D198). En el demo solo el extintor de SM-1519 es así, y no
  // tiene otra compra por revisar del mismo ítem.
  it("una regla por ítem le pone su cuenta a un producto sin contabilización y dice por qué; a uno con contabilización, no", () => {
    const extintor = { descripcion: "Extintor multipropósito ABC de 10 libras", producto: "GENERICO", cuenta: null, cantidad: 2, precio: 185000, iva: 19, centro: "CC-03" };
    const regla: ReglaEntrada = { id: "regla-extintor", modulo: "compras", condicion: { proveedor: "900100014", item: "Extintor multipropósito ABC de 10 libras" }, resultado: { cuenta: "519595", retencion: null }, confirmaciones: 0 };
    const generico = compra({ id: 70031, numero: "SM-2", fecha: "2026-10-20", nit: "900100014", nombre: "Surtimax Mayorista S.A.S.", renglones: [extintor] });
    const sale = procesarCompras(entrada([generico], { reglas: [...REGLAS, regla] }));
    expect(sale.excepciones).toEqual([]);
    const linea = sale.propuestas[0]?.lineas[0];
    expect(linea?.cuenta).toBe("519595");
    expect(linea?.explicacion.origen).toBe("regla");
    expect(linea?.explicacion.detalle).toContain("proveedor 900100014 e ítem «Extintor multipropósito ABC de 10 libras»");
    expect(sale.propuestas[0]?.explicacion.sugerencias).toBeUndefined();

    const conProducto = compra({ id: 70032, numero: "SM-3", fecha: "2026-10-21", nit: "900100014", nombre: "Surtimax Mayorista S.A.S.", renglones: [{ ...extintor, producto: "P099", cuenta: "514525" }] });
    const queda = procesarCompras(entrada([conProducto], { reglas: [...REGLAS, regla] }));
    expect(queda.propuestas).toEqual([]);
    expect(queda.excepciones.map((x) => x.motivo)).toEqual(["cuenta_distinta_a_la_regla"]);
    expect(queda.excepciones[0]?.detalle).toMatchObject({ cuenta_del_producto: "514525", cuenta_de_la_regla: "519595" });
  });

  it("un archivo XML ya no es la entrada de compras: queda como fuente ilegible y lo dice", () => {
    const xml: FuenteEntrada = { id: "fuente-xml", sede_id: CENTRO.id, modulo: "compras", periodo: "2026-10", tipo: "factura", nombre: "DT-1.xml", formato: "xml", contenido: "<Invoice/>", ocurrencia: 1 };
    const r = procesarCompras({ ...entrada([]), fuentes: [xml] });
    expect(r.excepciones.map((x) => x.motivo)).toEqual(["fuente_ilegible"]);
    expect(r.excepciones[0]?.detalle.razon).toMatch(/se leen de World Office/);
  });
});

describe("leer otra vez", () => {
  it("una compra que ya tiene documento no se propone dos veces ni abre excepción", () => {
    const c = compra({ id: 70030, numero: "DT-9", fecha: "2026-10-05", nit: "900100004", nombre: "Frutas y Verduras Don Tulio S.A.S.", renglones: [PAPA] });
    const existente: DocumentoExistente = { llave_origen: "wo:70030", estado: "confirmado", tipo_documento: "FC", tercero: "900100004", explicacion: { datos: { numero: "DT-9", id_wo: "70030" } } };
    expect(procesarCompras(entrada([c], { existentes: [existente] }))).toEqual({ propuestas: [], excepciones: [] });
  });
});

describe("función pura", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("sin reloj, sin red y sin azar: dos corridas dan lo mismo", () => {
    const lote = entrada([
      compra({ id: 70040, numero: "DT-1", fecha: "2026-10-05", nit: "900100004", nombre: "Frutas y Verduras Don Tulio S.A.S.", renglones: [PAPA, ACEITE] }),
      compra({ id: 70041, numero: "AL-1", fecha: "2026-10-11", nit: "900100008", nombre: "Café Alto de Letras S.A.S.", renglones: [{ descripcion: "Café molido", producto: "P016", cuenta: "143505", cantidad: 12, precio: 38000, iva: 5, centro: "CC-00" }] }),
    ], { historial: historialDe("900100008", "P016", CIRCUNVALAR.id, 12, 38000) });
    const primera = procesarCompras(lote);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2031-03-04T05:06:07Z"));
    vi.spyOn(Math, "random").mockImplementation(() => {
      throw new Error("El motor no usa azar");
    });
    vi.stubGlobal("fetch", () => {
      throw new Error("El motor no usa la red");
    });
    const serie = (r: unknown): string => JSON.stringify(r, (_, v: unknown) => (typeof v === "bigint" ? v.toString() : v));
    expect(serie(procesarCompras(lote))).toBe(serie(primera));
  });
});

describe("registro de módulos", () => {
  it("compras está registrado: su fuente es la compra leída de World Office y recibe el historial", () => {
    const compras = moduloDe("compras");
    expect(compras?.nombre).toBe("Compras");
    expect(compras?.fuentes.map((f) => [f.tipo, f.formato])).toEqual([["compra_wo", "json"]]);
    expect(compras?.usaHistorial).toBe(true);
    expect(compras?.procesar).toBe(procesarCompras);
    expect(modulos().map((m) => m.clave)).toContain("compras");
  });
});
