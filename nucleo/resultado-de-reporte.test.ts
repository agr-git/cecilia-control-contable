// R57 · Casos dorados del resultado que va en la fila de cada reporte (la diferencia de un reporte de Conciliación, el
// faltante de una clase de Inventarios, el total de un proveedor de Planeación). Se leen las filas que el motor ya
// guardó, con sus mismas palabras: ningún cálculo cambia (tasks/r57-…).
import { describe, expect, it } from "vitest";
import { centavosDelTexto, columnasALaVista, filaDelPedido, filasPorClase, reportesConDiferencia, resultadoDeLaClase, resultadoDeReporte, resumenDePlaneacion, veredictoDePlaneacion } from "./resultado-de-reporte";
import { veredictoPorRevisar } from "./modulo-limpio";
import { centavos } from "./dinero";

const tarjeta = (que: string, valor: string) => ({ Fecha: "2026-10-12", Comercio: "X", Valor: valor, "Qué es": "Compra", "Qué pasó": que, "De dónde sale": "" });

describe("R57 · un texto de pesos del motor, en centavos", () => {
  it("lee lo que escribe formatoPesos", () => {
    expect(centavosDelTexto("$ 347.760")).toBe(34776000n);
    expect(centavosDelTexto("-$ 15.300")).toBe(-1530000n);
    expect(centavosDelTexto("$ 0")).toBe(0n);
    expect(centavosDelTexto("$ 1.234,50")).toBe(123450n);
    expect(centavosDelTexto("Sin leer")).toBeNull();
    expect(centavosDelTexto("")).toBeNull();
  });
});

describe("R57 · Conciliación bancaria: la diferencia de cada reporte, en su fila", () => {
  it("Tarjeta de crédito: lo que quedó sin factura, con su valor", () => {
    const filas = [tarjeta("Cruzada con FC-1", "$ 347.760"), tarjeta("Sin factura", "$ 184.900"), tarjeta("Sin factura", "$ 115.500")];
    expect(resultadoDeReporte({ titulo: "Tarjeta de crédito", periodo: "2026-10", filas })).toEqual({ tono: "atencion", texto: "2 sin factura · $ 300.400" });
    expect(resultadoDeReporte({ titulo: "Tarjeta de crédito", periodo: "2026-10", filas: [tarjeta("Por revisar", "$ 1.000"), tarjeta("Cruzada con FC-1", "$ 2")] })).toEqual({ tono: "revisar", texto: "1 por revisar" });
    expect(resultadoDeReporte({ titulo: "Tarjeta de crédito", periodo: "2026-10", filas: [tarjeta("Cruzada con FC-1", "$ 2")] })).toEqual({ tono: "bien", texto: "Todo cruzado" });
  });

  it("Créditos: la diferencia de la cuota del mes contra la tabla del banco", () => {
    const cuota = (fecha: string, diferencia: string, que = "Cruzada con el débito del x: nota propuesta") => ({ Cuota: "1", Fecha: fecha, Diferencia: diferencia, "Qué pasó": que });
    expect(resultadoDeReporte({ titulo: "Créditos", periodo: "2026-10", filas: [cuota("2026-09-03", "$ 0"), cuota("2026-10-03", "$ 15.300"), cuota("2026-11-03", "$ 0")] })).toEqual({ tono: "atencion", texto: "Diferencia de $ 15.300" });
    expect(resultadoDeReporte({ titulo: "Créditos", periodo: "2026-10", filas: [cuota("2026-10-03", "-$ 15.300")] })).toEqual({ tono: "atencion", texto: "Diferencia de $ 15.300" });
    expect(resultadoDeReporte({ titulo: "Créditos", periodo: "2026-10", filas: [cuota("2026-10-03", "$ 0")] })).toEqual({ tono: "bien", texto: "Sin diferencia" });
    expect(resultadoDeReporte({ titulo: "Créditos", periodo: "2026-10", filas: [cuota("2026-10-03", "$ 0", "Por revisar: el extracto no trae el débito")] })).toEqual({ tono: "revisar", texto: "Por revisar" });
    expect(resultadoDeReporte({ titulo: "Créditos", periodo: "2026-10", filas: [cuota("2026-11-03", "$ 0")] })).toEqual({ tono: "transito", texto: "Sin cuota en el mes" });
  });

  it("Extracto del banco: cuántas líneas quedaron sin cruzar", () => {
    const linea = (estado: string) => ({ fecha: "2026-10-02", descripcion: "x", referencia: "", valor: "$ 1", estado, con_que: "" });
    expect(resultadoDeReporte({ titulo: "Extracto del banco", periodo: "2026-10", filas: [linea("Cruzó la plataforma"), linea("Sin cruzar"), linea("Sin cruzar"), linea("La concilia World Office")] })).toEqual({ tono: "atencion", texto: "2 sin cruzar" });
    expect(resultadoDeReporte({ titulo: "Extracto del banco", periodo: "2026-10", filas: [linea("Sin cruzar")] })).toEqual({ tono: "atencion", texto: "1 sin cruzar" });
    expect(resultadoDeReporte({ titulo: "Extracto del banco", periodo: "2026-10", filas: [linea("Cruzó la plataforma")] })).toEqual({ tono: "bien", texto: "Todo cruzado" });
  });

  it("Gastos bancarios: la diferencia de la fila «Total»", () => {
    const total = (diferencia: string) => [{ gasto: "Comisiones", diferencia: "$ 4.200" }, { gasto: "Total", diferencia }];
    expect(resultadoDeReporte({ titulo: "Gastos bancarios", periodo: "2026-10", filas: total("$ 4.200") })).toEqual({ tono: "atencion", texto: "Diferencia de $ 4.200" });
    expect(resultadoDeReporte({ titulo: "Gastos bancarios", periodo: "2026-10", filas: total("-$ 4.200") })).toEqual({ tono: "atencion", texto: "Diferencia de $ 4.200" });
    expect(resultadoDeReporte({ titulo: "Gastos bancarios", periodo: "2026-10", filas: total("$ 0") })).toEqual({ tono: "bien", texto: "Cuadra" });
    expect(resultadoDeReporte({ titulo: "Gastos bancarios", periodo: "2026-10", filas: total("Sin leer") })).toEqual({ tono: "transito", texto: "Sin leer de World Office" });
  });

  it("Cierre de caja diario: los días sin cuadrar y con diferencia", () => {
    const dia = (Estado: string) => ({ Fecha: "2026-10-28", Estado });
    expect(resultadoDeReporte({ titulo: "Cierre de caja diario", periodo: "2026-10", filas: [dia("Cuadrada"), ...Array.from({ length: 13 }, () => dia("Sin cuadrar"))] })).toEqual({ tono: "atencion", texto: "13 días sin cuadrar" });
    expect(resultadoDeReporte({ titulo: "Cierre de caja diario", periodo: "2026-10", filas: [dia("Con diferencia"), dia("Sin cuadrar")] })).toEqual({ tono: "atencion", texto: "1 día sin cuadrar · 1 con diferencia" });
    expect(resultadoDeReporte({ titulo: "Cierre de caja diario", periodo: "2026-10", filas: [dia("Cuadrada"), dia("Por cuadrar"), dia("Sin ventas")] })).toEqual({ tono: "bien", texto: "Todo cuadrado" });
  });

  it("un reporte que no conoce: cuántas filas dejó (como R56)", () => {
    expect(resultadoDeReporte({ titulo: "Desprendibles", periodo: "2026-10", filas: [{ a: "1" }, { a: "2" }] })).toEqual({ tono: "transito", texto: "2 filas" });
    expect(resultadoDeReporte({ titulo: "Tarjeta de crédito", periodo: "2026-10", filas: [] })).toEqual({ tono: "transito", texto: "Sin filas" });
  });
});

describe("R57 · Inventarios: una fila por clase con su resultado", () => {
  const prod = (producto: string, clase: string, diferencia: string, resultado: string) => ({ producto, clase, existencia_teorica: "1", conteo_fisico: "1", diferencia, tolerancia: "1", resultado });

  it("agrupa por la columna «clase» en el orden del motor; sin la columna, materia prima", () => {
    const filas = [prod("Papa (M002)", "Materia prima", "Sin diferencia", "Ajuste por revisar"), prod("Caja para llevar (E001)", "Empaques", "Faltan 12 und", "Fuera de tolerancia: necesita atención"), prod("Queso (M010)", "Materia prima", "Faltan 2,5 kg", "Ajuste por revisar")];
    expect(filasPorClase(filas).map((g) => [g.clase, g.filas.length])).toEqual([["Materia prima", 2], ["Empaques", 1]]);
    expect(filasPorClase([{ producto: "Papa (M002)", resultado: "" }]).map((g) => g.clase)).toEqual(["Materia prima"]);
    expect(filasPorClase([])).toEqual([]);
  });

  it("uno fuera de tolerancia: cuánto y de qué, sin el código", () => {
    expect(resultadoDeLaClase([prod("Caja para llevar (E001)", "Empaques", "Faltan 12 und", "Fuera de tolerancia: necesita atención"), prod("Vaso 12 oz (E002)", "Empaques", "Faltan 2 und", "Ajuste por revisar")])).toEqual({ tono: "atencion", texto: "Faltan 12 und de Caja para llevar" });
    expect(resultadoDeLaClase([prod("Aguacate (M014)", "Materia prima", "Sobran 3 und", "Fuera de tolerancia: necesita atención")])).toEqual({ tono: "atencion", texto: "Sobran 3 und de Aguacate" });
  });

  it("varios fuera de tolerancia, sin contar o sin existencia inicial: cuántos", () => {
    const fuera = prod("A (M1)", "Materia prima", "Faltan 1 kg", "Fuera de tolerancia: necesita atención");
    expect(resultadoDeLaClase([fuera, fuera])).toEqual({ tono: "atencion", texto: "2 fuera de tolerancia" });
    expect(resultadoDeLaClase([fuera, prod("B (M2)", "Materia prima", "", "Sin contar: necesita atención")])).toEqual({ tono: "atencion", texto: "1 fuera de tolerancia · 1 sin contar" });
    expect(resultadoDeLaClase([prod("B (M2)", "Materia prima", "", "Sin existencia inicial: necesita atención")])).toEqual({ tono: "atencion", texto: "1 sin contar" });
  });

  it("todo dentro: los ajustes por revisar, o todo en rango", () => {
    expect(resultadoDeLaClase([prod("A (M1)", "Materia prima", "Faltan 1 kg", "Ajuste por revisar"), prod("B (M2)", "Materia prima", "Sin diferencia", "Sin diferencia")])).toEqual({ tono: "revisar", texto: "1 ajuste por revisar" });
    expect(resultadoDeLaClase([prod("B (M2)", "Aseo", "Sin diferencia", "Sin diferencia")])).toEqual({ tono: "bien", texto: "Todo en rango" });
    expect(resultadoDeLaClase([])).toEqual({ tono: "transito", texto: "Sin filas" });
  });

  it("las cinco columnas a la vista; las demás detrás de «Ver todas las columnas»", () => {
    const contraWo = ["producto", "clase", "existencia_world_office", "consumo_teorico", "conteo_fisico", "diferencia", "tolerancia", "resultado"];
    expect(columnasALaVista(contraWo)).toEqual(["producto", "existencia_world_office", "conteo_fisico", "diferencia", "resultado"]);
    const teorico = ["producto", "clase", "existencia_inicial", "entradas", "consumo_teorico", "existencia_teorica", "conteo_fisico", "diferencia", "tolerancia", "resultado"];
    expect(columnasALaVista(teorico)).toEqual(["producto", "existencia_teorica", "conteo_fisico", "diferencia", "resultado"]);
    // Una columna que no conoce no se pierde: va en «todas».
    expect(columnasALaVista(["producto", "otra"])).toEqual(["producto"]);
  });
});

describe("R57 · Planeación: una fila por proveedor", () => {
  const renglon = (comprar: string, costo: number) => ({ ingrediente: "Caja para llevar (E001)", comprar, costo_estimado: "", costo_estimado_centavos: String(costo) });

  it("cuántos por pedir y el total estimado; lo que alcanza, dicho", () => {
    expect(filaDelPedido({ proveedor: "Empaques del Eje", nit: "900", renglones: [renglon("56 und", 44800000), renglon("0 und", 0), renglon("40 und", 15600000)], total: centavos(60400000n) })).toEqual({ tono: "revisar", detalle: "2 por pedir", valor: "$ 604.000" });
    expect(filaDelPedido({ proveedor: "Aseo Total", nit: "901", renglones: [renglon("0 gal.", 0)], total: centavos(0n) })).toEqual({ tono: "bien", detalle: "Alcanza: no hace falta pedirle nada", valor: "" });
    expect(filaDelPedido({ proveedor: "Sin proveedor conocido", nit: "", renglones: [renglon("3 kg", 900000)], total: centavos(900000n) })).toEqual({ tono: "atencion", detalle: "1 por pedir · elige a quién", valor: "$ 9.000" });
  });

  it("el veredicto: a cuántos proveedores pedir y el total de la semana", () => {
    expect(veredictoDePlaneacion({ proveedores: 3, total: centavos(184200000n), calculado: true })).toEqual({ tono: "revisar", frase: "Pedir a 3 proveedores.", complemento: "Total estimado: $ 1.842.000." });
    expect(veredictoDePlaneacion({ proveedores: 1, total: centavos(100n), calculado: true })).toEqual({ tono: "revisar", frase: "Pedir a 1 proveedor.", complemento: "Total estimado: $ 1." });
    expect(veredictoDePlaneacion({ proveedores: 0, total: centavos(0n), calculado: true })).toEqual({ tono: "bien", frase: "Con lo que hay alcanza para la semana." });
    expect(veredictoDePlaneacion({ proveedores: 0, total: centavos(0n), calculado: false })).toEqual({ tono: "transito", frase: "Todavía no se ha calculado." });
  });
});

describe("R57 · «Por revisar» dice cuántos reportes traen diferencia", () => {
  it("con diferencia, en el complemento; sin ella, como R56", () => {
    expect(veredictoPorRevisar({ documentos: 10, reportes: 5, conDiferencia: 4 })).toEqual({ tono: "atencion", frase: "10 documentos por revisar.", complemento: "4 reportes con diferencia." });
    expect(veredictoPorRevisar({ documentos: 0, reportes: 5, conDiferencia: 1 })).toEqual({ tono: "atencion", frase: "Nada por revisar.", complemento: "1 reporte con diferencia." });
    expect(veredictoPorRevisar({ documentos: 0, reportes: 3, conDiferencia: 0 })).toEqual({ tono: "bien", frase: "Nada por revisar.", complemento: "3 reportes." });
  });
});

describe("R57 · lo que suma la pestaña: reportes con diferencia y el pedido de la semana", () => {
  const rep = (titulo: string, filas: Record<string, string>[]) => ({ titulo, periodo: "2026-10", filas });
  it("Conciliación cuenta los reportes en ámbar; Inventarios, las clases en ámbar", () => {
    const conciliacion = [rep("Gastos bancarios", [{ gasto: "Total", diferencia: "$ 4.200" }]), rep("Gastos bancarios", [{ gasto: "Total", diferencia: "$ 0" }]), rep("Extracto del banco", [{ estado: "Sin cruzar" }])];
    expect(reportesConDiferencia("conciliacion", conciliacion)).toBe(2);
    const inventario = [rep("Conteo", [{ producto: "A (M1)", clase: "Materia prima", diferencia: "Faltan 1 kg", resultado: "Fuera de tolerancia: necesita atención" }, { producto: "B (A1)", clase: "Aseo", diferencia: "Sin diferencia", resultado: "Ajuste por revisar" }])];
    expect(reportesConDiferencia("inventarios", inventario)).toBe(1);
    expect(reportesConDiferencia("planeacion", inventario)).toBe(0);
  });
  it("Planeación: los proveedores con algo por pedir y su total, en todas las sedes", () => {
    const fila = (proveedor: string, nit: string, comprar: string, c: number) => ({ proveedor, proveedor_nit: nit, comprar, costo_estimado_centavos: String(c), ingrediente: "X (P1)" });
    const r = [rep("Sugerencia", [fila("A", "1", "2 kg", 1000), fila("B", "2", "0 kg", 0)]), rep("Sugerencia", [fila("A", "1", "1 kg", 500)])];
    expect(resumenDePlaneacion(r)).toEqual({ proveedores: 2, total: 1500n });
  });
});
