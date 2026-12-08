// R35 · Casos dorados del ajuste de inventario agrupado (tasks/r35-ajuste-de-inventario-agrupado.md).
// Los números son los de clases.test.ts, resueltos a mano allá: en el conteo del 31 de octubre de cada sede faltan
// 0,3 kg de carne (P001), se gastaron 7 galones de detergente (A001, el consumo del mes de aseo) y faltan 2 juegos de
// cubiertos (E005); sobran 0,1 kg de papa (P004). Lo demás queda sin diferencia o necesita atención.
// Lo que la prueba fija:
//   · Un SA por sede y conteo, con un renglón por producto que falta (de las tres clases); la llave es la del conteo.
//   · Un documento «Por digitar en World Office» por sede y conteo con los sobrantes: no tiene ruta en la API (no hay
//     entrada de almacén) y no gasta cupo (D131 [S]).
//   · Un conteo sin diferencias no da documento; lo ya propuesto (agrupado o por producto, antes de R35) no se repite.
//   · El mes siguiente, lo que sigue por digitar se suma a la existencia de World Office: el sobrante no vuelve.
import { describe, expect, it } from "vitest";
import { armarSalida, SinRutaEnWo, type IdsDeWo } from "../../conector-wo/cuerpos";
import { dePesos } from "../../nucleo/dinero";
import type { CatalogoEntrada, DocumentoPropuesto, EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../tipos";
import { ajustesPorProducto, procesarInventarios } from "./motor";

const EMPRESA = "900000001";
const SEDES: SedeEntrada[] = [1, 2, 3].map((k) => ({ id: `sede-${k}`, nombre: ["Centro", "Cable", "Palermo"][k - 1] ?? "", centro_costo_wo: `CC-0${k}`, bodega_wo: `BOD-0${k}`, codigo_municipio: "17001" }));
const parametro = (clave: string, valor: string): ParametroEntrada => ({ clave, valor, unidad: "texto", vigente_desde: "2026-01-01", estado: "supuesto" });
const PARAMETROS: ParametroEntrada[] = [
  parametro("inventarios.tolerancia", "0.02"), parametro("cuenta.merma", "529595"), parametro("cuenta.inventario", "143505"),
  parametro("tercero.empresa", EMPRESA), parametro("redondeo.modo", "mitad_arriba"), parametro("redondeo.multiplo", "100"),
  parametro("inventarios.tolerancia.empaque", "0.05"), parametro("inventarios.aseo.rango", "0.25"), parametro("cuenta.consumo_aseo", "519525"),
];
const producto = (codigo: string, nombre: string, compra: string, receta: string, factor: number, costoEnPesos: number, cuenta = "143505", clase = "materia_prima"): CatalogoEntrada => ({
  tipo: "producto", codigo, nombre, datos: { unidad_compra: compra, unidad_receta: receta, factor, costo_promedio_centavos: String(costoEnPesos * 100), cuenta, clase_producto: clase },
});
const MATERIA_PRIMA: CatalogoEntrada[] = [
  producto("P001", "Carne de res", "kg", "g", 1000, 32000), producto("P003", "Arroz", "kg", "g", 1000, 4200),
  producto("P004", "Papa", "kg", "g", 1000, 2800), producto("P012", "Huevo", "und", "und", 1, 600),
];
const CATALOGO: CatalogoEntrada[] = [
  ...MATERIA_PRIMA,
  { tipo: "producto", codigo: "PLATO-01", nombre: "Bandeja paisa", datos: { clase: "plato", unidad: "UND", empaques: [{ producto: "E001", cantidad: 1 }, { producto: "E005", cantidad: 1 }, { producto: "E006", cantidad: 1 }] } },
  producto("A001", "Detergente industrial (galón)", "und", "und", 1, 42000, "145530", "aseo"), producto("A003", "Bolsas para basura (paquete)", "und", "und", 1, 14000, "145530", "aseo"),
  producto("A006", "Toallas de papel (rollo)", "und", "und", 1, 9500, "145530", "aseo"),
  producto("E001", "Caja para llevar", "und", "und", 1, 500, "145535", "empaque"), producto("E005", "Cubiertos desechables (juego)", "und", "und", 1, 400, "145535", "empaque"),
  producto("E006", "Bolsa con manija", "und", "und", 1, 200, "145535", "empaque"),
];
const csv = (encabezado: string, filas: (string | number)[][]): string => [encabezado, ...filas.map((f) => f.join(","))].join("\n") + "\n";
const fuente = (id: string, tipo: string, contenido: string, sede: string | null): FuenteEntrada => ({ id, sede_id: sede, modulo: "inventarios", periodo: "2026-10", tipo, nombre: `${id}.csv`, formato: "csv", contenido, ocurrencia: 1 });

const RECETAS = fuente("recetas", "recetas", csv("plato,producto,ingrediente,cantidad,unidad,rendimiento_por_ciento", [
  ["Bandeja paisa", "P001", "Carne de res", 200, "g", 80], ["Bandeja paisa", "P003", "Arroz", 150, "g", 100],
  ["Bandeja paisa", "P004", "Papa", 100, "g", 100], ["Bandeja paisa", "P012", "Huevo", 1, "und", 100],
]), null);
const CONTEO_CON_DIFERENCIAS: [string, string][] = [
  ["P001", "14.700"], ["P003", "9.000"], ["P004", "4.100"], ["P012", "50.000"], ["A001", "9.000"], ["A003", "5.000"], ["A006", "4.000"],
  ["E001", "160.000"], ["E005", "18.000"], ["E006", "0.000"],
];
const deLaSede = (sede: string, conteo: [string, string][] = CONTEO_CON_DIFERENCIAS): FuenteEntrada[] => [
  fuente(`ventas-${sede}`, "ventas", csv("fecha,plato,cantidad,precio_unitario,total,impoconsumo,para_llevar", [["2026-10-05", "Bandeja paisa", 60, 38000, 2280000, 182400, 25], ["2026-10-20", "Bandeja paisa", 40, 38000, 1520000, 121600, 15]]), sede),
  fuente(`iniciales-${sede}`, "existencias_iniciales", csv("producto,nombre,cantidad,unidad,costo_unitario", [
    ["P001", "", "10.000", "kg", 32000], ["P003", "", "5.000", "kg", 4200], ["P004", "", "4.000", "kg", 2800], ["P012", "", "150.000", "und", 600],
    ["A003", "", "20.000", "und", 14000], ["A006", "", "12.000", "und", 9500], ["E001", "", "100.000", "und", 500], ["E005", "", "60.000", "und", 400], ["E006", "", "45.000", "und", 200],
  ]), sede),
  fuente(`entradas-${sede}`, "entradas", csv("fecha,documento,producto,cantidad,unidad,costo_unitario", [
    ["2026-10-03", "LP-1", "P001", 20, "kg", 32000], ["2026-10-15", "LP-2", "P001", 10, "kg", 32000], ["2026-10-04", "GR-1", "P003", 20, "kg", 4200],
    ["2026-10-06", "DT-1", "P004", 10, "kg", 2800], ["2026-10-08", "AT-1", "A001", 6, "und", 42000], ["2026-10-08", "AT-1", "A003", 10, "und", 14000], ["2026-10-09", "EA-1", "E001", 100, "und", 500],
  ]), sede),
  fuente(`conteo-${sede}`, "conteo", csv("fecha,producto,nombre,cantidad,unidad", conteo.map(([codigo, cantidad]) => ["2026-10-31", codigo, "", cantidad, ""])), sede),
];
const historia = (sede: string, codigo: string, entradas: number[], cantidad: number): NonNullable<EntradaMotor["conteosAnteriores"]> =>
  ["2026-06", "2026-07", "2026-08", "2026-09"].map((periodo, k) => ({
    sede_id: sede, periodo, fecha: `${periodo}-${periodo === "2026-06" || periodo === "2026-09" ? "30" : "31"}`, producto: codigo,
    cantidad_milesimas: String(cantidad * 1000), entradas_milesimas: k === 0 ? null : String((entradas[k - 1] ?? 0) * 1000),
  }));
const HISTORIA = SEDES.flatMap((s) => [...historia(s.id, "A001", [6, 7, 8], 10), ...historia(s.id, "A003", [14, 15, 16], 20), ...historia(s.id, "A006", [20, 20, 20], 12)]);
const entrada = (cambios: Partial<EntradaMotor> = {}): EntradaMotor => ({
  fuentes: [RECETAS, ...SEDES.flatMap((s) => deLaSede(s.id))], sedes: SEDES, catalogo: CATALOGO, reglas: [], parametros: PARAMETROS, existentes: [], conteosAnteriores: HISTORIA, ...cambios,
});
const ajustes = (propuestas: DocumentoPropuesto[]): DocumentoPropuesto[] => propuestas.filter((p) => p.modulo === "inventarios" && p.tipo_documento === "AI");
const renglones = (p: DocumentoPropuesto): { producto: string; cantidad_milesimas: string; valor_centavos: string }[] => JSON.parse(p.explicacion.datos?.renglones ?? "[]") as { producto: string; cantidad_milesimas: string; valor_centavos: string }[];

describe("R35: un SA y un archivo por digitar por sede y conteo", () => {
  it("#68: la explicación de los ajustes agrupados no trae códigos de pregunta", () => {
    const { propuestas } = procesarInventarios(entrada());
    expect(propuestas.some((p) => p.llave_origen.endsWith(":por-digitar"))).toBe(true);
    for (const p of propuestas) expect(JSON.stringify(p.explicacion), p.llave_origen).not.toMatch(/\bD\d{2,3}\b/);
  });
  it("tres sedes con faltantes y sobrantes dan 3 SA y 3 documentos por digitar, con la llave del conteo", () => {
    const { propuestas } = procesarInventarios(entrada());
    const docs = ajustes(propuestas);
    expect(docs.map((p) => [p.sede_id, p.llave_origen, p.explicacion.datos?.ajuste])).toEqual([
      ["sede-1", "inventario:CC-01:2026-10-31", "faltantes"], ["sede-1", "inventario:CC-01:2026-10-31:por-digitar", "sobrantes"],
      ["sede-2", "inventario:CC-02:2026-10-31", "faltantes"], ["sede-2", "inventario:CC-02:2026-10-31:por-digitar", "sobrantes"],
      ["sede-3", "inventario:CC-03:2026-10-31", "faltantes"], ["sede-3", "inventario:CC-03:2026-10-31:por-digitar", "sobrantes"],
    ]);
    const [sa, porDigitar] = docs;
    if (!sa || !porDigitar) throw new Error("Faltan los documentos de la primera sede");
    // Un renglón por producto: carne 0,3 kg × $ 32.000 = $ 9.600; detergente 7 × $ 42.000 = $ 294.000; cubiertos 2 × $ 400 = $ 800.
    expect(renglones(sa)).toEqual([
      { producto: "P001", clase: "materia_prima", cantidad_milesimas: "300", valor_centavos: String(dePesos(9_600n)), conteo_milesimas: "14700" },
      { producto: "A001", clase: "aseo", cantidad_milesimas: "7000", valor_centavos: String(dePesos(294_000n)), conteo_milesimas: "9000" },
      { producto: "E005", clase: "empaque", cantidad_milesimas: "2000", valor_centavos: String(dePesos(800n)), conteo_milesimas: "18000" },
    ]);
    expect(sa).toMatchObject({ tipo_documento: "AI", clase: "contable", fecha: "2026-10-31", periodo: "2026-10", tercero: EMPRESA, fuente_id: "conteo-sede-1", total: dePesos(304_400n) });
    const suma = (p: DocumentoPropuesto, k: "debito" | "credito"): bigint => p.lineas.reduce((n, l) => n + l[k], 0n);
    expect(suma(sa, "debito")).toBe(dePesos(304_400n));
    expect(suma(sa, "credito")).toBe(dePesos(304_400n));
    expect(sa.lineas).toHaveLength(6);
    // Papa: 4 + 10 − 10 = 4; contados 4,1: sobran 0,1 kg × $ 2.800 = $ 280.
    expect(renglones(porDigitar)).toEqual([{ producto: "P004", clase: "materia_prima", cantidad_milesimas: "100", valor_centavos: String(dePesos(280n)), conteo_milesimas: "4100" }]);
    expect(porDigitar.total).toBe(dePesos(280n));
    expect(porDigitar.explicacion.campos.find((c) => c.campo === "Cómo llega a World Office")?.valor).toBe("Por digitar en World Office");
    expect(sa.explicacion.campos.find((c) => c.campo === "Cómo llega a World Office")?.valor).toBe("Salida de almacén (SA) con 3 renglones");
    // Cada producto con su cuenta en la explicación.
    expect(sa.explicacion.campos.find((c) => c.campo === "Carne de res (P001)")?.valor).toBe("Faltan 0,3 kg · $ 9.600");
  });

  it("agrupar no cambia la cuenta de ningún producto: los renglones son los ajustes por producto", () => {
    const porProducto = ajustes(ajustesPorProducto(entrada()).propuestas);
    const agrupados = ajustes(procesarInventarios(entrada()).propuestas);
    expect(agrupados.reduce((n, p) => n + p.total, 0n)).toBe(porProducto.reduce((n, p) => n + p.total, 0n));
    const enTexto = (ps: DocumentoPropuesto[]): string[] => ps.flatMap((p) => p.lineas).map((l) => JSON.stringify(l, (_, v: unknown) => (typeof v === "bigint" ? v.toString() : v))).sort();
    expect(enTexto(agrupados)).toEqual(enTexto(porProducto));
    expect(agrupados.flatMap(renglones).map((r) => r.producto).sort()).toEqual(porProducto.map((p) => p.explicacion.datos?.producto ?? "").sort());
  });

  it("un conteo sin diferencias no da documento", () => {
    const exacto: [string, string][] = [["P001", "15.000"], ["P003", "10.000"], ["P004", "4.000"], ["P012", "50.000"]];
    const { propuestas } = procesarInventarios({ ...entrada(), catalogo: MATERIA_PRIMA, conteosAnteriores: [], fuentes: [RECETAS, ...deLaSede("sede-1", exacto)] });
    expect(ajustes(propuestas)).toEqual([]);
  });

  it("lo ya propuesto no se repite: ni el agrupado ni un producto propuesto solo antes de R35", () => {
    const existentes = [
      { llave_origen: "inventario:CC-01:2026-10-31", estado: "confirmado", tipo_documento: "AI", explicacion: null, total: 0n },
      { llave_origen: "inventario:CC-02:2026-10-31:P001", estado: "confirmado", tipo_documento: "AI", explicacion: null, total: 0n },
    ] as unknown as EntradaMotor["existentes"];
    const docs = ajustes(procesarInventarios(entrada({ existentes })).propuestas);
    expect(docs.some((p) => p.llave_origen === "inventario:CC-01:2026-10-31")).toBe(false);
    expect(docs.some((p) => p.llave_origen === "inventario:CC-01:2026-10-31:por-digitar")).toBe(true);
    expect(renglones(docs.find((p) => p.llave_origen === "inventario:CC-02:2026-10-31") as DocumentoPropuesto).map((r) => r.producto)).toEqual(["A001", "E005"]);
  });

  it("el mes siguiente, lo que sigue por digitar se suma a la existencia de World Office: el sobrante no vuelve", () => {
    // Centro vende con World Office POS: la papa se compara contra la existencia de su bodega, 4 kg; se contaron 4,1.
    // Si el sobrante de 0,1 kg del conteo de septiembre sigue por digitar, World Office todavía no lo muestra.
    const existenciasDeWorldOffice = MATERIA_PRIMA.map((p) => ({ sede_id: "sede-1", fecha: "2026-10-31", producto: p.codigo, cantidad: { P001: "14.7", P003: "9", P004: "4", P012: "50" }[p.codigo] ?? "0" }));
    const sinDigitar = ajustes(procesarInventarios(entrada({ existenciasDeWorldOffice })).propuestas).filter((p) => p.sede_id === "sede-1");
    expect(sinDigitar.map((p) => p.explicacion.datos?.ajuste)).toContain("sobrantes");
    const porDigitar = [{ sede_id: "sede-1", fecha: "2026-09-30", producto: "P004", cantidad_milesimas: "100" }];
    const conLoPendiente = procesarInventarios(entrada({ existenciasDeWorldOffice, porDigitar }));
    const deCentro = ajustes(conLoPendiente.propuestas).filter((p) => p.sede_id === "sede-1");
    expect(deCentro.map((p) => p.explicacion.datos?.ajuste)).toEqual(["faltantes"]);
    const papa = conLoPendiente.reportes?.find((r) => r.sede_id === "sede-1")?.filas.find((f) => f.producto === "Papa (P004)");
    expect([papa?.existencia_world_office, papa?.diferencia]).toEqual(["4,1 kg", "Sin diferencia"]);
  });
});

describe("R35: cómo sale cada uno", () => {
  const IDS: IdsDeWo = {
    empresa: 1, prefijo: 601, formaPago: 1, moneda: 1, terceroInterno: 1,
    tercero: () => 10, cuenta: () => 20, centroCosto: () => 30, bodega: () => 40,
    producto: (codigo: string) => ({ id: Number(codigo.replace(/\D/g, "")) || 1, unidad: "UND" }),
  } as unknown as IdsDeWo;
  const paraCuerpo = (p: DocumentoPropuesto) => ({
    modulo: p.modulo, prefijo: "PLT", numero: 12, tipo_documento: p.tipo_documento, fecha: p.fecha, tercero: p.tercero, concepto: "Ajuste de inventario",
    lineas: p.lineas.map((l) => ({ cuenta: l.cuenta, tercero: l.tercero, centro_costo: l.centro_costo, descripcion: l.descripcion, debito: l.debito, credito: l.credito })),
    datos: p.explicacion.datos ?? {},
  });
  const [sa, porDigitar] = ajustes(procesarInventarios(entrada()).propuestas);

  it("el SA sale por crearSalidaAlmacen con un renglón por producto", () => {
    if (!sa) throw new Error("Falta el SA");
    const salida = armarSalida(paraCuerpo(sa), { centro_costo_wo: "CC-01", bodega_wo: "BOD-01" }, IDS);
    expect(salida).toMatchObject({ operacion: "crearSalidaAlmacen", codigoDocumento: "SA" });
    const reglones = (salida.cuerpo as { reglones: { idInventario: number; cantidad: number; valorTotal: number }[] }).reglones;
    expect(reglones.map((r) => [r.idInventario, r.cantidad, r.valorTotal])).toEqual([[1, 0.3, 9600], [1, 7, 294000], [5, 2, 800]]);
  });

  it("el sobrante no tiene ruta en la API: queda por digitar en World Office, sin gastar cupo", () => {
    if (!porDigitar) throw new Error("Falta el documento por digitar");
    expect(() => armarSalida(paraCuerpo(porDigitar), { centro_costo_wo: "CC-01", bodega_wo: "BOD-01" }, IDS)).toThrow(SinRutaEnWo);
    expect(() => armarSalida(paraCuerpo(porDigitar), { centro_costo_wo: "CC-01", bodega_wo: "BOD-01" }, IDS)).toThrow(/Por digitar en World Office/);
  });
});
