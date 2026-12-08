// R34: el conteo de inventario que la sede hace en «Mi sede», desde el teléfono. Las tres clases en el orden en que se
// cuentan (materia prima, aseo y empaques) y el archivo de conteo que lee el motor de inventarios, el mismo que se subía.
import { describe, expect, it } from "vitest";
import { cantidadDelConteo, csvDelConteo, faltanPorContar, gruposDelConteo, mensajeDelConteoRechazado, PATRON_DE_CANTIDAD, resumenDelGrupo } from "./conteo";

const CATALOGO = [
  { tipo: "producto", codigo: "E001", nombre: "Caja para llevar", datos: { unidad_compra: "und", clase_producto: "empaque" } },
  { tipo: "producto", codigo: "P003", nombre: "Arroz", datos: { unidad_compra: "kg", clase_producto: "materia_prima" } },
  { tipo: "producto", codigo: "A001", nombre: "Detergente industrial (galón)", datos: { unidad_compra: "und", clase_producto: "aseo" } },
  { tipo: "producto", codigo: "P001", nombre: "Carne de res", datos: { unidad_compra: "kg" } },
  { tipo: "producto", codigo: "PLATO-01", nombre: "Bandeja paisa", datos: { clase: "plato", unidad: "UND" } },
  { tipo: "producto", codigo: "CTA-519525", nombre: "Concepto Elementos de aseo", datos: { clase: "concepto", cuenta: "519525" } },
  { tipo: "cuenta", codigo: "143505", nombre: "Inventario", datos: {} },
];

describe("el conteo de Mi sede", () => {
  it("trae las tres clases en orden, cada una por código, sin platos ni conceptos", () => {
    expect(gruposDelConteo(CATALOGO).map((g) => [g.nombre, g.productos.map((p) => [p.codigo, p.unidad])])).toEqual([
      ["Materia prima", [["P001", "kg"], ["P003", "kg"]]],
      ["Aseo", [["A001", "und"]]],
      ["Empaques", [["E001", "und"]]],
    ]);
  });

  it("lee la cantidad con coma o punto decimal, hasta tres decimales", () => {
    expect(cantidadDelConteo("12")).toBe(12_000n);
    expect(cantidadDelConteo(" 12,5 ")).toBe(12_500n);
    expect(cantidadDelConteo("0.75")).toBe(750n);
    expect(cantidadDelConteo("1,250")).toBe(1_250n);
    // «1.000» puede ser mil o uno: no se adivina.
    expect(cantidadDelConteo("0")).toBe(0n);
    for (const mala of ["-1", "doce", "1,2345", "1.000,5", "1 000", "1.000"]) expect(cantidadDelConteo(mala), mala).toBeNull();
  });

  it("el campo del navegador acepta lo mismo que el servidor, para marcar el campo malo sin borrar lo escrito", () => {
    const delCampo = new RegExp(`^(?:${PATRON_DE_CANTIDAD})$`, "v");
    for (const t of ["12", "12,5", "0.75", "1,250", "0", "-1", "doce", "1,2345", "1.000,5", "1 000", "1.000"]) expect(delCampo.test(t), t).toBe(cantidadDelConteo(t) !== null);
  });

  it("arma el archivo de conteo con lo que se contó; lo vacío queda sin contar", () => {
    const r = csvDelConteo("2026-10-31", gruposDelConteo(CATALOGO), { P001: "14,7", P003: "", A001: "9", E001: "0" });
    expect(r).toEqual({
      ok: true, contados: 3, sinContar: 1,
      csv: "fecha,producto,nombre,cantidad,unidad\n2026-10-31,P001,Carne de res,14.7,kg\n2026-10-31,A001,Detergente industrial (galón),9,und\n2026-10-31,E001,Caja para llevar,0,und\n",
    });
  });

  it("no guarda una cantidad que no es un número, ni un conteo vacío", () => {
    expect(csvDelConteo("2026-10-31", gruposDelConteo(CATALOGO), { P001: "catorce" })).toEqual({ ok: false, errores: [{ codigo: "P001", mensaje: "Carne de res: escribe un número, con coma para los decimales (14,5)." }] });
    expect(csvDelConteo("2026-10-31", gruposDelConteo(CATALOGO), {})).toEqual({ ok: false, errores: [{ codigo: "", mensaje: "No escribiste ninguna cantidad: cuenta al menos un producto." }] });
    expect(csvDelConteo("31/10/2026", gruposDelConteo(CATALOGO), { P001: "1" })).toEqual({ ok: false, errores: [{ codigo: "", mensaje: "No se reconoció el día del conteo." }] });
  });

  it("un nombre con coma no rompe el archivo", () => {
    const r = csvDelConteo("2026-10-31", gruposDelConteo([{ tipo: "producto", codigo: "A009", nombre: "Trapos, paquete", datos: { unidad_compra: "und", clase_producto: "aseo" } }]), { A009: "3" });
    expect(r.ok && r.csv.split("\n")[1]).toBe("2026-10-31,A009,Trapos  paquete,3,und");
  });
});

// R34, revisión de interfaz (cuarta sesión): el aviso se corta a los 600 caracteres; con varios productos mal escritos se
// resume en una frase que dice cuáles, en vez de repetir la instrucción por cada uno.
describe("el aviso del conteo rechazado", () => {
  it("con un error dice el mensaje tal cual; con varios, cuántos y cuáles, una sola vez la instrucción", () => {
    expect(mensajeDelConteoRechazado([{ codigo: "", mensaje: "No escribiste ninguna cantidad: cuenta al menos un producto." }])).toBe("No escribiste ninguna cantidad: cuenta al menos un producto.");
    const errores = ["Carne de res", "Arroz", "Detergente industrial (galón)"].map((nombre, i) => ({ codigo: `P00${i}`, mensaje: `${nombre}: escribe un número, con coma para los decimales (14,5).` }));
    expect(mensajeDelConteoRechazado(errores)).toBe("3 cantidades no se entendieron: Carne de res, Arroz y Detergente industrial (galón). Escribe un número, con coma para los decimales (14,5). Nada se guardó.");
  });

  it("con los 34 productos mal escritos el aviso no pasa de 600 caracteres", () => {
    const errores = Array.from({ length: 34 }, (_, i) => ({ codigo: `P${i}`, mensaje: `Producto de nombre bastante largo número ${i}: escribe un número, con coma para los decimales (14,5).` }));
    const mensaje = mensajeDelConteoRechazado(errores);
    expect(mensaje.length).toBeLessThanOrEqual(600);
    expect(mensaje).toMatch(/^34 cantidades no se entendieron: Producto de nombre bastante largo número 0, .* y \d+ más\. Escribe un número/);
  });
});

// R61 · Mi sede limpia: los tres grupos plegables del conteo dicen en su cabecera cuántos faltan por contar.
describe("R61 · cuántos faltan por contar en cada grupo", () => {
  const grupos = gruposDelConteo(CATALOGO);
  it("cuenta los campos vacíos del grupo; un valor con espacios no cuenta como contado", () => {
    const [materia] = grupos;
    expect(faltanPorContar(materia!, {})).toBe(2);
    expect(faltanPorContar(materia!, { "cantidad-P001": "12,5", "cantidad-P003": "  " })).toBe(1);
    expect(faltanPorContar(materia!, { "cantidad-P001": "0", "cantidad-P003": "3" })).toBe(0);
  });

  it("la cabecera: «20 por contar», «18 de 20 por contar», «Los 20 contados»", () => {
    expect(resumenDelGrupo(20, 20)).toBe("20 por contar");
    expect(resumenDelGrupo(20, 18)).toBe("18 de 20 por contar");
    expect(resumenDelGrupo(20, 0)).toBe("Los 20 contados");
    expect(resumenDelGrupo(1, 1)).toBe("1 por contar");
    expect(resumenDelGrupo(1, 0)).toBe("Contado");
  });
});
