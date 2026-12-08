// R36 · Casos dorados de la planeación con proveedor, con el aseo y los empaques. Resueltos a mano.
// Parámetros como los sembrados: planeacion.dias_cobertura = 7 y planeacion.dias_minimo = 2 (supuestos del proyecto).
//   Materia prima y empaques: consumo de las últimas cuatro semanas ÷ días × (cobertura + mínimo) − existencia.
//   Aseo: el consumo promedio de los últimos tres meses con conteo seguido ÷ 30 días [S] × (cobertura + mínimo) − existencia.
// El proveedor de cada renglón: el de la última compra del producto en esa sede; sin compras, el del catálogo [S].
import { describe, expect, it } from "vitest";
import type { CatalogoEntrada, EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../tipos";
import { procesarPlaneacion } from "./motor";
import { comprasParaElProveedor, pedidosPorProveedor, textoDelPedido, ultimaCompraPorProducto } from "./proveedor";

const CENTRO: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const CABLE: SedeEntrada = { id: "sede-cable", nombre: "Cable", centro_costo_wo: "CC-02", bodega_wo: "BOD-02", codigo_municipio: "17001" };

const parametro = (clave: string, valor: string): ParametroEntrada => ({ clave, valor, unidad: "dias", vigente_desde: "2026-01-01", estado: "supuesto" });
const PARAMETROS: ParametroEntrada[] = [parametro("planeacion.dias_cobertura", "7"), parametro("planeacion.dias_minimo", "2")];

const CARNES = { nit: "900100001", nombre: "Carnes La Pradera S.A.S." };
const MAYORISTA = { nit: "900100014", nombre: "Surtimax Mayorista S.A.S." };
const GRANEROS = { nit: "900100003", nombre: "Graneros del Ruiz S.A.S." };
const ASEO = { nit: "900100010", nombre: "Aseo Total S.A.S." };
const EMPAQUES = { nit: "900100012", nombre: "Empaques Andinos S.A.S." };
const tercero = (t: { nit: string; nombre: string }): CatalogoEntrada => ({ tipo: "tercero", codigo: t.nit, nombre: t.nombre, datos: { clase: "proveedor" } });
const producto = (codigo: string, nombre: string, compra: string, receta: string, factor: number, costoEnPesos: number, proveedor: string | null, clase = "materia_prima"): CatalogoEntrada => ({
  tipo: "producto", codigo, nombre,
  datos: { unidad_compra: compra, unidad_receta: receta, factor, costo_promedio_centavos: String(costoEnPesos * 100), cuenta: "143505", clase_producto: clase, ...(proveedor ? { proveedor } : {}) },
});
const CATALOGO: CatalogoEntrada[] = [
  tercero(CARNES), tercero(MAYORISTA), tercero(GRANEROS), tercero(ASEO), tercero(EMPAQUES),
  producto("P001", "Carne de res", "kg", "g", 1000, 32000, CARNES.nit),
  producto("P003", "Arroz", "kg", "g", 1000, 4200, GRANEROS.nit),
  producto("P012", "Huevo", "und", "und", 1, 600, null),
  producto("A001", "Detergente industrial (galón)", "und", "und", 1, 42000, ASEO.nit, "aseo"),
  producto("E001", "Caja para llevar", "und", "und", 1, 500, EMPAQUES.nit, "empaque"),
  { tipo: "producto", codigo: "PLATO-01", nombre: "Bandeja paisa", datos: { clase: "plato", unidad: "UND", empaques: [{ producto: "E001", cantidad: 1 }] } },
];

const csv = (encabezado: string, filas: (string | number)[][]): string => [encabezado, ...filas.map((f) => f.join(","))].join("\n") + "\n";
const fuente = (id: string, tipo: string, contenido: string, sede: string | null = CENTRO.id): FuenteEntrada => ({
  id: `${id}-${sede ?? "empresa"}`, sede_id: sede, modulo: "inventarios", periodo: "2026-10", tipo, nombre: `${id}.csv`, formato: "csv", contenido, ocurrencia: 1,
});
const dia = (n: number): string => `2026-10-${String(n).padStart(2, "0")}`;

const RECETAS = fuente("recetas", "recetas", csv("plato,producto,ingrediente,cantidad,unidad,rendimiento_por_ciento", [
  ["Bandeja paisa", "P001", "Carne de res", 200, "g", 80],
  ["Bandeja paisa", "P003", "Arroz", 150, "g", 100],
  ["Bandeja paisa", "P012", "Huevo", 1, "und", 100],
]), null);
// Del 4 al 31 de octubre (28 días), 10 bandejas diarias y 2 de ellas para llevar: 280 bandejas y 56 cajas.
const ventas = (sede: string): FuenteEntrada => fuente("ventas", "ventas", csv("fecha,plato,cantidad,para_llevar,precio_unitario,total,impoconsumo", [
  ...[1, 2, 3].map((n) => [dia(n), "Bandeja paisa", 100, 0, 38000, 3800000, 304000]),
  ...Array.from({ length: 28 }, (_, k) => [dia(k + 4), "Bandeja paisa", 10, 2, 38000, 380000, 30400]),
]), sede);
const conteo = (sede: string): FuenteEntrada => fuente("conteo", "conteo", csv("fecha,producto,nombre,cantidad,unidad", [
  [dia(31), "P001", "Carne de res", "8.200", "kg"], [dia(31), "P003", "Arroz", "20.000", "kg"], [dia(31), "P012", "Huevo", "85.000", "und"],
  [dia(31), "A001", "Detergente", "1", "und"], [dia(31), "E001", "Caja para llevar", "10", "und"],
]), sede);
// El 5 de octubre entraron 8 galones de detergente.
const entradas = (sede: string): FuenteEntrada => fuente("entradas", "entradas", csv("fecha,documento,producto,cantidad,unidad,costo_unitario", [[dia(5), "AT-1", "A001", 8, "und", 42000]]), sede);

// Los conteos de aseo de los meses ya trabajados: junio 5, julio 4 (entraron 5), agosto 3 (entraron 8), septiembre 2 (entraron 8).
// Consumos: julio 5 + 5 − 4 = 6; agosto 4 + 8 − 3 = 9; septiembre 3 + 8 − 2 = 9; octubre (conteo del 31) 2 + 8 − 1 = 9.
const anteriores = (sede: string): NonNullable<EntradaMotor["conteosAnteriores"]> => [
  ["2026-06", "2026-06-30", 5, 0], ["2026-07", "2026-07-31", 4, 5], ["2026-08", "2026-08-31", 3, 8], ["2026-09", "2026-09-30", 2, 8],
].map(([periodo, fecha, cantidad, entro]) => ({ sede_id: sede, periodo: String(periodo), fecha: String(fecha), producto: "A001", cantidad_milesimas: String(Number(cantidad) * 1000), entradas_milesimas: String(Number(entro) * 1000) }));

const entrada = (extra: Partial<EntradaMotor> = {}): EntradaMotor => ({
  fuentes: [RECETAS, ventas(CENTRO.id), conteo(CENTRO.id), entradas(CENTRO.id), ventas(CABLE.id), conteo(CABLE.id), entradas(CABLE.id)],
  sedes: [CENTRO, CABLE], catalogo: CATALOGO, reglas: [], parametros: PARAMETROS, existentes: [],
  conteosAnteriores: [...anteriores(CENTRO.id), ...anteriores(CABLE.id)],
  ...extra,
});

const filaDe = (sede: string, codigo: string, e: EntradaMotor = entrada()) =>
  procesarPlaneacion(e).reportes?.find((r) => r.sede_id === sede)?.filas.find((f) => (f.ingrediente ?? "").includes(`(${codigo})`));

describe("R36 · el proveedor de cada renglón", () => {
  it("es el de la última compra del producto en esa sede, no el de otra sede", () => {
    const ultimasCompras = [
      { sede_id: CENTRO.id, producto: "P001", proveedor: CARNES.nit, fecha: "2026-09-10" },
      { sede_id: CENTRO.id, producto: "P001", proveedor: MAYORISTA.nit, fecha: "2026-10-20" },
      { sede_id: CABLE.id, producto: "P003", proveedor: MAYORISTA.nit, fecha: "2026-10-25" },
    ];
    const e = entrada({ ultimasCompras });
    expect(filaDe(CENTRO.id, "P001", e)).toMatchObject({ proveedor: MAYORISTA.nombre, proveedor_nit: MAYORISTA.nit });
    expect(filaDe(CENTRO.id, "P001", e)?.de_donde_sale_el_proveedor).toBe("La última compra de este producto en la sede, del 2026-10-20");
    // En Centro el arroz no tiene compras (la del mayorista es de Cable): el del catálogo.
    expect(filaDe(CENTRO.id, "P003", e)).toMatchObject({ proveedor: GRANEROS.nombre });
    expect(filaDe(CABLE.id, "P003", e)).toMatchObject({ proveedor: MAYORISTA.nombre });
    // En Cable la carne no tiene compras: el del catálogo, aunque Centro le compre al mayorista.
    expect(filaDe(CABLE.id, "P001", e)).toMatchObject({ proveedor: CARNES.nombre });
  });

  it("sin compras, el del catálogo; sin ninguno de los dos, lo dice", () => {
    expect(filaDe(CENTRO.id, "P001")).toMatchObject({ proveedor: CARNES.nombre, proveedor_nit: CARNES.nit });
    expect(filaDe(CENTRO.id, "P001")?.de_donde_sale_el_proveedor).toBe("No hay compras de este producto en la sede: el proveedor habitual del catálogo (supuesto)");
    expect(filaDe(CENTRO.id, "P012")).toMatchObject({ proveedor: "Sin proveedor conocido", proveedor_nit: "" });
  });
});

describe("R36 · aseo y empaques en la sugerencia", () => {
  it("el empaque, por los platos para llevar", () => {
    // 56 cajas en 28 días: 2 por día. Necesidad 2 × 9 = 18; hay 10: comprar 8. A $ 500: $ 4.000.
    expect(filaDe(CENTRO.id, "E001")).toMatchObject({
      clase: "Empaques", consumo_de_cuatro_semanas: "56 und", consumo_diario: "2 und", existencia: "10 und", comprar: "8 und",
      costo_estimado: "$ 4.000", costo_estimado_centavos: "400000", proveedor: EMPAQUES.nombre,
    });
    expect(filaDe(CENTRO.id, "E001")?.cuenta).toContain("platos para llevar");
  });

  it("el aseo, por el consumo de los meses anteriores", () => {
    // Promedio de agosto, septiembre y octubre: (9 + 9 + 9) ÷ 3 = 9 al mes; ÷ 30 = 0,3 por día.
    // Necesidad 0,3 × 9 = 2,7; hay 1 (conteo del 31): faltan 1,7 → 2. A $ 42.000: $ 84.000.
    const fila = filaDe(CENTRO.id, "A001");
    expect(fila).toMatchObject({ clase: "Aseo", consumo_diario: "0,3 und", existencia: "1 und", comprar: "2 und", costo_estimado: "$ 84.000", proveedor: ASEO.nombre });
    expect(fila?.cuenta).toContain("9 und al mes");
    expect(fila?.cuenta).toContain("2026-08, 2026-09 y 2026-10");
  });

  it("un producto de aseo sin conteos seguidos no se sugiere: no hay con qué medir el consumo", () => {
    expect(filaDe(CENTRO.id, "A001", entrada({ conteosAnteriores: [] }))).toBeUndefined();
  });

  it("la materia prima sigue igual que antes de R36", () => {
    expect(filaDe(CENTRO.id, "P001")).toMatchObject({ clase: "Materia prima", consumo_de_cuatro_semanas: "70 kg", existencia: "8,2 kg", comprar: "15 kg", costo_estimado: "$ 480.000", costo_estimado_centavos: "48000000" });
  });
});

describe("R36 · el pedido por proveedor", () => {
  const reporte = procesarPlaneacion(entrada()).reportes?.find((r) => r.sede_id === CENTRO.id);
  const filas = reporte?.filas ?? [];

  it("agrupa por proveedor y suma el total en centavos, sin lo que no hace falta comprar", () => {
    const pedidos = pedidosPorProveedor(filas);
    expect(pedidos.map((p) => [p.proveedor, p.renglones.length, p.total])).toEqual([
      [ASEO.nombre, 1, 8_400_000n],
      [CARNES.nombre, 1, 48_000_000n],
      [EMPAQUES.nombre, 1, 400_000n],
      ["Sin proveedor conocido", 1, 300_000n], // 5 huevos × $ 600
    ]);
    expect(typeof pedidos[0]?.total).toBe("bigint");
    // El arroz alcanza: no entra al pedido, pero sí a la vista completa.
    expect(pedidos.flatMap((p) => p.renglones).some((f) => (f.ingrediente ?? "").includes("P003"))).toBe(false);
    expect(pedidosPorProveedor(filas, { conTodo: true }).find((p) => p.proveedor === GRANEROS.nombre)?.total).toBe(0n);
  });

  it("el texto para WhatsApp: proveedor, sede, cantidades y total, sin códigos", () => {
    const carnes = pedidosPorProveedor(filas).find((p) => p.proveedor === CARNES.nombre);
    if (!carnes) throw new Error("falta el pedido de carnes");
    expect(textoDelPedido("Centro", carnes)).toBe(
      "Pedido para Carnes La Pradera S.A.S., sede Centro:\n- 15 kg de Carne de res\nTotal estimado: $ 480.000 (con el costo promedio; el precio lo confirma el proveedor).",
    );
  });
});

// D152 (B): para el proveedor, la sede de una compra de World Office sale de la sede que le fijó quien la revisó o, si
// nadie la ha revisado, de la bodega o el centro de costo de cada renglón. Solo para el proveedor: lo contable no cambia.
describe("D152 · la sede de una compra sin revisar, para el proveedor", () => {
  const SEDES = [CENTRO, CABLE];
  const compra = (sede_id: string | null, fecha: string, proveedor: string, renglones: { producto: string; bodega?: string; centro_costo?: string }[]) => ({ sede_id, fecha, proveedor, renglones });

  it("sin revisar, la sede sale de la bodega del renglón; sin bodega conocida, del centro de costo", () => {
    expect(comprasParaElProveedor([
      compra(null, "2026-10-07", CARNES.nit, [{ producto: "P001", bodega: "BOD-02", centro_costo: "CC-02" }, { producto: "P003", bodega: "BOD-99", centro_costo: "CC-01" }]),
    ], SEDES)).toEqual([
      { sede_id: CABLE.id, producto: "P001", proveedor: CARNES.nit, fecha: "2026-10-07" },
      { sede_id: CENTRO.id, producto: "P003", proveedor: CARNES.nit, fecha: "2026-10-07" },
    ]);
  });

  it("revisada, manda la sede que le fijó la persona, aunque la bodega diga otra", () => {
    expect(comprasParaElProveedor([compra(CENTRO.id, "2026-10-07T00:00:00", CARNES.nit, [{ producto: "P001", bodega: "BOD-02" }])], SEDES))
      .toEqual([{ sede_id: CENTRO.id, producto: "P001", proveedor: CARNES.nit, fecha: "2026-10-07" }]);
  });

  it("sin sede, sin bodega ni centro de costo conocidos, el renglón no cuenta", () => {
    expect(comprasParaElProveedor([compra(null, "2026-10-07", CARNES.nit, [{ producto: "P001", bodega: "BOD-99", centro_costo: "CC-99" }, { producto: "P003" }])], SEDES)).toEqual([]);
  });

  it("la compra sin revisar más reciente gana sobre la revisada de antes", () => {
    const ultimas = ultimaCompraPorProducto(comprasParaElProveedor([
      compra(CABLE.id, "2026-09-06", GRANEROS.nit, [{ producto: "P001" }]),
      compra(null, "2026-10-19", CARNES.nit, [{ producto: "P001", bodega: "BOD-02" }]),
    ], SEDES));
    expect(ultimas.get(`${CABLE.id}|P001`)).toMatchObject({ proveedor: CARNES.nit, fecha: "2026-10-19" });
  });
});
