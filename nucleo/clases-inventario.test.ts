// R34: el filtro por clase de Inventarios («Materia prima», «Aseo», «Empaques»): qué documento, excepción y fila del
// reporte es de cada clase, y cómo se lee de la dirección.
import { describe, expect, it } from "vitest";
import { CLASES_DE_INVENTARIO, claseDeDocumento, tieneClase, claseDeExcepcion, claseElegida, filasDeLaClase, columnasDelReporte, gruposDeFilas, notaDeLaClase, sinNadaDeLaClase } from "./clases-inventario";

describe("el filtro por clase de Inventarios", () => {
  it("tiene las tres clases, en el orden del conteo, con sus palabras", () => {
    expect(CLASES_DE_INVENTARIO.map((c) => [c.clave, c.nombre])).toEqual([["materia_prima", "Materia prima"], ["aseo", "Aseo"], ["empaque", "Empaques"]]);
  });

  it("lee la clase de la dirección; lo que no es una clase no filtra", () => {
    expect(claseElegida("aseo")).toBe("aseo");
    expect(claseElegida("empaque")).toBe("empaque");
    expect(claseElegida("")).toBeNull();
    expect(claseElegida("otra")).toBeNull();
  });

  it("el documento y la excepción sin clase son de materia prima (lo de antes de R34)", () => {
    expect(claseDeDocumento({ datos: { producto: "A001", clase: "aseo" } })).toBe("aseo");
    expect(claseDeDocumento({ datos: { producto: "P001" } })).toBe("materia_prima");
    expect(claseDeDocumento({})).toBe("materia_prima");
    expect(claseDeExcepcion({ producto: "Caja para llevar (E001)", clase: "Empaques" })).toBe("empaque");
    expect(claseDeExcepcion({ producto: "Carne de res (P001)" })).toBe("materia_prima");
  });

  it("R35: el ajuste agrupado sale en cada clase que trae en sus renglones", () => {
    const agrupado = { datos: { ajuste: "faltantes", renglones: JSON.stringify([{ producto: "P001", clase: "materia_prima", cantidad_milesimas: "300", valor_centavos: "960000" }, { producto: "A001", clase: "aseo", cantidad_milesimas: "7000", valor_centavos: "29400000" }]) } };
    expect(CLASES_DE_INVENTARIO.map((c) => tieneClase(agrupado, c.clave))).toEqual([true, true, false]);
    expect(tieneClase({ datos: { producto: "E005", clase: "empaque" } }, "empaque")).toBe(true);
    expect(tieneClase({ datos: { producto: "P001" } }, "aseo")).toBe(false);
  });

  it("deja solo las filas del reporte de la clase", () => {
    const filas = [{ producto: "Carne", clase: "Materia prima" }, { producto: "Detergente", clase: "Aseo" }, { producto: "Caja", clase: "Empaques" }];
    expect(filasDeLaClase(filas, "aseo").map((f) => f.producto)).toEqual(["Detergente"]);
    expect(filasDeLaClase(filas, null)).toEqual(filas);
    // Un reporte de antes de R34, sin la columna, es todo materia prima.
    expect(filasDeLaClase([{ producto: "Carne" }], "materia_prima")).toHaveLength(1);
    expect(filasDeLaClase([{ producto: "Carne" }], "empaque")).toHaveLength(0);
  });

  it("con varias clases, una tabla por clase en el orden del reporte; con una sola, la tabla de siempre", () => {
    const filas = [{ producto: "Carne", clase: "Materia prima" }, { producto: "Arroz", clase: "Materia prima" }, { producto: "Detergente", clase: "Aseo" }, { producto: "Caja", clase: "Empaques" }];
    expect(gruposDeFilas(filas).map((g) => [g.clase, g.filas.length])).toEqual([["Materia prima", 2], ["Aseo", 1], ["Empaques", 1]]);
    expect(gruposDeFilas(filas.slice(0, 2)).map((g) => [g.clase, g.filas.length])).toEqual([[null, 2]]);
    expect(gruposDeFilas([{ fecha: "2026-10-01" }])).toEqual([{ clase: null, filas: [{ fecha: "2026-10-01" }] }]);
  });
});

// R34 (tercera sesión): la base guarda las filas en jsonb, que reordena las llaves por largo; la tabla no puede tomar
// el orden de Object.keys, o el producto queda en medio («Entradas» antes que «Producto»).
describe("las columnas del reporte de Inventarios", () => {
  const comoLasDevuelveJsonb = { entradas: "0 und", producto: "Caja para llevar (E001)", resultado: "Ajuste por revisar", diferencia: "Faltan 12 und", tolerancia: "20,25 und", conteo_fisico: "1 und", consumo_teorico: "405 und", existencia_inicial: "418 und", existencia_teorica: "13 und" };

  it("la materia prima y los empaques: producto, inicial, entradas, consumo teórico, teórica, conteo, diferencia, tolerancia y resultado", () => {
    expect(columnasDelReporte([comoLasDevuelveJsonb])).toEqual(["producto", "existencia_inicial", "entradas", "consumo_teorico", "existencia_teorica", "conteo_fisico", "diferencia", "tolerancia", "resultado"]);
  });

  it("contra World Office, la existencia de World Office va después del producto", () => {
    expect(columnasDelReporte([{ resultado: "Sin diferencia", producto: "Carne de res (P001)", diferencia: "", tolerancia: "", conteo_fisico: "1", consumo_teorico: "2", existencia_world_office: "3" }])).toEqual(["producto", "existencia_world_office", "consumo_teorico", "conteo_fisico", "diferencia", "tolerancia", "resultado"]);
  });

  it("el aseo: el conteo antes del consumo del mes, que sale de él, y el promedio de los meses anteriores después", () => {
    expect(columnasDelReporte([{ entradas: "6", producto: "Detergente industrial (galón) (A001)", resultado: "Sin consumo", diferencia: "", tolerancia: "", conteo_fisico: "9", consumo_del_mes: "7", consumo_teorico: "6", existencia_inicial: "10", existencia_teorica: "" }])).toEqual(["producto", "existencia_inicial", "entradas", "conteo_fisico", "consumo_del_mes", "consumo_teorico", "existencia_teorica", "diferencia", "tolerancia", "resultado"]);
  });

  it("lo que no conoce va al final, en el orden en que llegó; la columna «clase» se queda donde la pida la página", () => {
    expect(columnasDelReporte([{ zeta: "1", producto: "X", clase: "Aseo", alfa: "2", resultado: "R" }])).toEqual(["producto", "clase", "resultado", "zeta", "alfa"]);
    expect(columnasDelReporte([])).toEqual([]);
  });
});

// R34, revisión de interfaz (cuarta sesión): con el filtro puesto, lo vacío y la nota del reporte hablan de la clase.
describe("lo que dice Inventarios con una clase elegida", () => {
  it("lo vacío no dice que el módulo no tiene nada si solo falta en la clase elegida", () => {
    expect(sinNadaDeLaClase("revisar", null)).toBe("No hay documentos por revisar en este módulo.");
    expect(sinNadaDeLaClase("atencion", null)).toBe("Nada necesita atención en este módulo.");
    expect(sinNadaDeLaClase("revisar", "aseo")).toBe("No hay ajustes de aseo por revisar.");
    expect(sinNadaDeLaClase("atencion", "empaque")).toBe("Nada de empaques necesita atención.");
    expect(sinNadaDeLaClase("revisar", "materia_prima")).toBe("No hay ajustes de materia prima por revisar.");
  });

  it("la nota del reporte dice qué clase se está viendo", () => {
    expect(notaDeLaClase("Conteo del 31 de octubre.", null)).toBe("Conteo del 31 de octubre.");
    expect(notaDeLaClase("Conteo del 31 de octubre.", "empaque")).toBe("Aquí se ve solo empaques. Conteo del 31 de octubre.");
  });

  it("#64: con una clase elegida, la nota solo explica esa clase", () => {
    const nota = "Conteo del 2026-10-31. Existencia teórica = inicial + entradas − consumo teórico. En la materia prima, la tolerancia es una parte del consumo teórico («Tolerancia de inventarios», en Parámetros). En los empaques, el consumo teórico es lo que gastan los platos para llevar («Tolerancia de los empaques», en Parámetros). En el aseo, se compara lo que se gastó en el mes contra el promedio de los tres meses anteriores («Rango del consumo de aseo», en Parámetros).";
    expect(notaDeLaClase(nota, null)).toBe(nota);
    const empaques = notaDeLaClase(nota, "empaque");
    expect(empaques).toBe("Aquí se ve solo empaques. Conteo del 2026-10-31. Existencia teórica = inicial + entradas − consumo teórico. En los empaques, el consumo teórico es lo que gastan los platos para llevar («Tolerancia de los empaques», en Parámetros).");
    expect(notaDeLaClase(nota, "aseo")).not.toMatch(/En los empaques|En la materia prima/);
    expect(notaDeLaClase(nota, "aseo")).toContain("En el aseo,");
    expect(notaDeLaClase(nota, "materia_prima")).not.toMatch(/En los empaques|En el aseo/);
  });
});
