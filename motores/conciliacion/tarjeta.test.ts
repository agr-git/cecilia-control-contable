// R31 · Casos dorados de la tarjeta de crédito de la empresa (motores/conciliacion/tarjeta.ts), resueltos a mano.
// Formato del extracto (D117 [S], docs/v3.md, «Supuestos de datos»): fecha,comercio,valor,cuotas,tipo; valor en pesos,
// positivo es cargo y negativo pago. Cuentas de ejemplo (D78, sin contador): proveedores 220505, la tarjeta 210520,
// intereses 530520 y gasto bancario 530505 (la cuota de manejo). El tercero de la tarjeta es el banco (tercero.banco)
// y la nota va en la sede del parámetro tarjeta.centro_costo [S].
import { describe, expect, it } from "vitest";
import { dePesos, sumar } from "../../nucleo/dinero";
import { generarMes } from "../../simulador/index";
import { fuentesDeComprasLeidas, historialDelMes, ventasConTarjetaDelMes } from "../../simulador/lectura";
import { procesarCompras } from "../compras/motor";
import { procesarEgresos } from "../egresos/motor";
import { comoExistente } from "../existentes";
import { moduloDe } from "../registro";
import type { DocumentoExistente, EntradaMotor, FuenteEntrada, ParametroEntrada, ReglaEntrada, SedeEntrada } from "../tipos";
import { procesarConciliacion } from "./motor";

const CENTRO: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const CIRCUNVALAR: SedeEntrada = { id: "sede-circunvalar", nombre: "Circunvalar", centro_costo_wo: "CC-03", bodega_wo: "BOD-03", codigo_municipio: "66001" };
const BANCO = "900200001";
const GAS = "900100011";
const CAFE = "900100008";

const parametro = (clave: string, valor: string): ParametroEntrada => ({ clave, valor, unidad: "texto", vigente_desde: "2026-01-01", estado: "supuesto" });
const PARAMETROS: ParametroEntrada[] = [
  parametro("cuenta.proveedores", "220505"), parametro("cuenta.bancos", "111005"), parametro("cuenta.tarjeta_credito", "210520"), parametro("cuenta.intereses_financieros", "530520"),
  parametro("cuenta.gasto_bancario", "530505"), parametro("tercero.banco", BANCO), parametro("tarjeta.centro_costo", "CC-01"),
  parametro("cruce.ventana_dias", "3"), parametro("cruce.tolerancia", "100000"),
];
const CATALOGO = [
  { tipo: "tercero", codigo: GAS, nombre: "Gas Cumanday S.A. E.S.P." },
  { tipo: "tercero", codigo: CAFE, nombre: "Café Alto de Letras S.A.S." },
  { tipo: "tercero", codigo: BANCO, nombre: "Banco Cafetero del Eje S.A." },
];

type Linea = [fecha: string, comercio: string, valor: number, cuotas: number, tipo: string];
const extracto = (lineas: Linea[], id = "fuente-tarjeta"): FuenteEntrada => ({
  id, sede_id: null, modulo: "conciliacion", periodo: "2026-10", tipo: "extracto_tarjeta", nombre: "extracto-tarjeta-empresarial-octubre.csv", formato: "csv",
  contenido: ["fecha,comercio,valor,cuotas,tipo", ...lineas.map((l) => l.join(","))].join("\n") + "\n", ocurrencia: 1,
});

// Una factura de compra como la deja compras: crédito a proveedores por su neto.
const factura = (numero: string, nit: string, sede: SedeEntrada, fecha: string, pesos: bigint, netoPesos = pesos): DocumentoExistente => ({
  llave_origen: `FC:${numero}`, estado: "en_revision", tipo_documento: "FC", modulo: "compras", sede_id: sede.id, fecha, tercero: nit, total: dePesos(pesos),
  lineas: [{ cuenta: "513550", tercero: nit, debito: dePesos(pesos), credito: dePesos(0n) }, { cuenta: "220505", tercero: nit, debito: dePesos(0n), credito: dePesos(netoPesos) }],
  explicacion: { campos: [{ campo: "Factura", valor: numero }], alertas: [], datos: { numero } },
});
const GC1408 = factura("GC-1408", GAS, CENTRO, "2026-10-24", 1_372_700n);
const AL1298 = factura("AL-1298", CAFE, CIRCUNVALAR, "2026-10-27", 347_760n);

const SEMBRADO: Linea[] = [
  ["2026-10-14", "PAPELERIA LA ESTRELLA DEL EJE", 86_400, 1, "compra"],
  ["2026-10-15", "PAGO RECIBIDO GRACIAS", -1_865_200, 0, "pago"],
  ["2026-10-20", "RESTAURANTE MIRADOR DEL NEVADO", 214_000, 1, "compra"],
  ["2026-10-24", "GAS CUMANDAY SA ESP", 1_372_700, 1, "compra"],
  ["2026-10-27", "CAFÉ ALTO DE LETRAS SAS", 347_760, 3, "compra"],
  ["2026-10-30", "INTERESES CORRIENTES", 41_380, 0, "interes"],
  ["2026-10-30", "CUOTA DE MANEJO", 32_900, 0, "cuota_manejo"],
];

function entrada(fuentes: FuenteEntrada[], existentes: DocumentoExistente[] = [GC1408, AL1298]): EntradaMotor {
  return { fuentes, sedes: [CENTRO, CIRCUNVALAR], catalogo: CATALOGO, reglas: [], parametros: PARAMETROS, existentes, contexto: [] };
}
const tarjetaDe = (r: ReturnType<typeof procesarConciliacion>) => r.propuestas.filter((p) => p.explicacion.datos?.["tipo"] === "tarjeta_credito");
const lineas = (doc: { lineas: { cuenta: string; tercero: string | null; centro_costo: string | null; debito: bigint; credito: bigint }[] }) =>
  doc.lineas.map((l) => [l.cuenta, l.tercero, l.centro_costo, l.debito, l.credito]);

describe("la tarjeta de crédito de la empresa (R31)", () => {
  it("conciliación declara el extracto de la tarjeta; las facturas las lee lib/procesar.ts solo para la tarjeta", () => {
    const modulo = moduloDe("conciliacion");
    expect(modulo?.fuentes.map((f) => f.tipo)).toContain("extracto_tarjeta");
    expect(modulo?.lee).toEqual(["egresos"]);
  });

  it("cada compra cruza con su factura por valor, fecha y comercio, y su deuda pasa del proveedor a la tarjeta en la NC del mes", () => {
    const r = procesarConciliacion(entrada([extracto(SEMBRADO)]));
    const [nc, ...otras] = tarjetaDe(r);
    expect(otras).toEqual([]);
    expect(nc).toMatchObject({ sede_id: CENTRO.id, modulo: "conciliacion", periodo: "2026-10", fecha: "2026-10-30", tipo_documento: "CC", tercero: BANCO, llave_origen: "tarjeta:2026-10-30", fuente_id: "fuente-tarjeta" });
    // Traslado de cada compra (en su centro de costo) e intereses y cuota de manejo (en el de la tarjeta), en centavos.
    expect(lineas(nc!)).toEqual([
      ["220505", GAS, "CC-01", 137_270_000n, 0n],
      ["210520", BANCO, "CC-01", 0n, 137_270_000n],
      ["220505", CAFE, "CC-03", 34_776_000n, 0n],
      ["210520", BANCO, "CC-03", 0n, 34_776_000n],
      ["530520", BANCO, "CC-01", 4_138_000n, 0n],
      ["530505", BANCO, "CC-01", 3_290_000n, 0n],
      ["210520", BANCO, "CC-01", 0n, 7_428_000n],
    ]);
    // 1.372.700 + 347.760 + 41.380 + 32.900 = 1.794.740 pesos.
    expect(nc!.total).toBe(179_474_000n);
    expect(sumar(...nc!.lineas.map((l) => l.debito))).toBe(nc!.total);
    expect(sumar(...nc!.lineas.map((l) => l.credito))).toBe(nc!.total);
    expect(nc!.explicacion.datos).toMatchObject({ tipo: "tarjeta_credito", facturas: "FC:GC-1408,FC:AL-1298", aplicado: "137270000,34776000", numeros: "GC-1408,AL-1298" });
    // De dónde salió cada valor.
    const campos = Object.fromEntries(nc!.explicacion.campos.map((c) => [c.campo, c]));
    expect(campos["Intereses"]).toMatchObject({ valor: "$ 41.380", origen: "fuente" });
    expect(campos["Cuota de manejo"]).toMatchObject({ valor: "$ 32.900", origen: "fuente" });
    expect(campos["Compras cruzadas"]?.detalle).toContain("GC-1408");
    expect(campos["Cuenta"]).toMatchObject({ origen: "parametro" });
  });

  it("el pago de la tarjeta no es compra ni entra a la NC: sale del extracto del banco", () => {
    const r = procesarConciliacion(entrada([extracto(SEMBRADO)]));
    const nc = tarjetaDe(r)[0]!;
    expect(nc.lineas.some((l) => l.debito === 186_520_000n || l.credito === 186_520_000n)).toBe(false);
    expect(r.excepciones.some((x) => JSON.stringify(x.detalle).includes("PAGO RECIBIDO"))).toBe(false);
    const fila = r.reportes?.[0]?.filas.find((f) => f["Comercio"] === "PAGO RECIBIDO GRACIAS");
    expect(fila?.["Qué pasó"]).toBe("Pago a la tarjeta: lo trae el extracto del banco, no va en la nota");
  });

  it("una compra sin factura queda «Sin factura», de toda la empresa, con su siguiente acción", () => {
    const r = procesarConciliacion(entrada([extracto(SEMBRADO)]));
    const sin = r.excepciones.filter((x) => x.motivo === "tarjeta_sin_factura");
    expect(sin.map((x) => [x.detalle["comercio"], x.detalle["valor"], x.sede_id, x.fuente_id, x.periodo])).toEqual([
      ["PAPELERIA LA ESTRELLA DEL EJE", "$ 86.400", null, "fuente-tarjeta", "2026-10"],
      ["RESTAURANTE MIRADOR DEL NEVADO", "$ 214.000", null, "fuente-tarjeta", "2026-10"],
    ]);
    expect(sin[0]?.siguiente_accion).toMatch(/Pida la factura al comercio.*documento soporte/);
    expect(new Set(sin.map((x) => x.llave)).size).toBe(2);
  });

  it("cada línea del extracto queda cruzada, sin factura o en la NC, en un reporte de toda la empresa", () => {
    const r = procesarConciliacion(entrada([extracto(SEMBRADO)]));
    const [reporte, ...otros] = r.reportes ?? [];
    expect(otros).toEqual([]);
    expect(reporte).toMatchObject({ sede_id: null, periodo: "2026-10", titulo: "Tarjeta de crédito" });
    expect(reporte!.filas.map((f) => [f["Comercio"], f["Qué pasó"]])).toEqual([
      ["PAPELERIA LA ESTRELLA DEL EJE", "Sin factura"],
      ["PAGO RECIBIDO GRACIAS", "Pago a la tarjeta: lo trae el extracto del banco, no va en la nota"],
      ["RESTAURANTE MIRADOR DEL NEVADO", "Sin factura"],
      ["GAS CUMANDAY SA ESP", "Cruzada con la factura GC-1408 (Centro)"],
      ["CAFÉ ALTO DE LETRAS SAS", "Cruzada con la factura AL-1298 (Circunvalar)"],
      ["INTERESES CORRIENTES", "En la nota del mes"],
      ["CUOTA DE MANEJO", "En la nota del mes"],
    ]);
    expect(reporte!.nota).toContain("2 compras cruzadas por $ 1.720.460");
    expect(reporte!.nota).toContain("2 sin factura por $ 300.400");
    expect(reporte!.nota).toContain("intereses y cuota de manejo por $ 74.280");
  });

  it("dos compras iguales el mismo día van a revisión: ninguna entra a la nota", () => {
    const dobles: Linea[] = [["2026-10-24", "GAS CUMANDAY SA ESP", 1_372_700, 1, "compra"], ["2026-10-24", "GAS CUMANDAY SA ESP", 1_372_700, 1, "compra"], ["2026-10-30", "CUOTA DE MANEJO", 32_900, 0, "cuota_manejo"]];
    const r = procesarConciliacion(entrada([extracto(dobles)]));
    const revisar = r.excepciones.filter((x) => x.motivo === "tarjeta_por_revisar");
    expect(revisar).toHaveLength(2);
    expect(new Set(revisar.map((x) => x.llave)).size).toBe(2);
    expect(revisar[0]?.detalle["razon"]).toMatch(/dos cargos iguales el mismo día/i);
    const nc = tarjetaDe(r)[0]!;
    expect(nc.lineas.some((l) => l.cuenta === "220505")).toBe(false);
    expect(nc.total).toBe(3_290_000n);
  });

  it("dos facturas que pueden ser la de la compra, o una que ya tiene otro pago, van a revisión", () => {
    const otra = factura("GC-1409", GAS, CENTRO, "2026-10-23", 1_372_700n);
    const r = procesarConciliacion(entrada([extracto([SEMBRADO[3]!])], [GC1408, otra]));
    expect(r.excepciones.map((x) => [x.motivo, x.detalle["razon"]])).toEqual([["tarjeta_por_revisar", expect.stringMatching(/GC-1408.*GC-1409|GC-1409.*GC-1408/)]]);
    expect(tarjetaDe(r)).toEqual([]);
    // Con retención: la tarjeta pagó el total y al proveedor se le debía menos.
    const conRetencion = factura("GC-1408", GAS, CENTRO, "2026-10-24", 1_372_700n, 1_338_383n);
    const r2 = procesarConciliacion(entrada([extracto([SEMBRADO[3]!])], [conRetencion]));
    expect(r2.excepciones.map((x) => x.motivo)).toEqual(["tarjeta_por_revisar"]);
    expect(r2.excepciones[0]?.detalle["razon"]).toContain("$ 1.338.383");
  });

  it("la misma tarjeta procesada otra vez no propone dos veces su nota ni abre otras excepciones", () => {
    const antes = procesarConciliacion(entrada([extracto(SEMBRADO)]));
    const primera = tarjetaDe(antes)[0]!;
    const r = procesarConciliacion(entrada([extracto(SEMBRADO, "fuente-tarjeta-2")], [GC1408, AL1298, comoExistente(primera, "aprobado")]));
    expect(r.propuestas).toEqual([]);
    expect(r.excepciones.map((x) => x.llave)).toEqual(antes.excepciones.map((x) => x.llave));
    expect(r.reportes?.[0]?.filas.find((f) => f["Comercio"] === "GAS CUMANDAY SA ESP")?.["Qué pasó"]).toBe("Cruzada con la factura GC-1408 (Centro), en una nota ya propuesta");
  });

  it("dos copias del mismo extracto procesadas a la vez dejan una sola nota y ninguna «Sin factura» de más", () => {
    const sola = procesarConciliacion(entrada([extracto(SEMBRADO)]));
    const r = procesarConciliacion(entrada([extracto(SEMBRADO), extracto(SEMBRADO, "fuente-tarjeta-2")]));
    expect(tarjetaDe(r).map((p) => p.llave_origen)).toEqual(["tarjeta:2026-10-30"]);
    expect(r.excepciones.map((x) => x.llave)).toEqual(sola.excepciones.map((x) => x.llave));
  });

  it("un extracto corregido con una línea posterior no vuelve a proponer los cargos; el orden de las líneas no cambia las llaves", () => {
    const primera = tarjetaDe(procesarConciliacion(entrada([extracto(SEMBRADO)])))[0]!;
    const corregido: Linea[] = [...SEMBRADO, ["2026-10-31", "AJUSTE", 1_000, 0, "cuota_manejo"]];
    const r = procesarConciliacion(entrada([extracto(corregido)], [GC1408, AL1298, comoExistente(primera, "confirmado")]));
    expect(tarjetaDe(r)).toEqual([]);
    const alReves = procesarConciliacion(entrada([extracto([...SEMBRADO].reverse())]));
    expect(alReves.excepciones.map((x) => x.llave).sort()).toEqual(procesarConciliacion(entrada([extracto(SEMBRADO)])).excepciones.map((x) => x.llave).sort());
  });

  it("una factura emitida el día después de la compra también cruza (dentro de cruce.ventana_dias)", () => {
    const despues = factura("GC-1408", GAS, CENTRO, "2026-10-25", 1_372_700n);
    const r = procesarConciliacion(entrada([extracto([SEMBRADO[3]!])], [despues]));
    expect(tarjetaDe(r)[0]?.explicacion.datos?.["numeros"]).toBe("GC-1408");
  });

  it("una factura que sigue en «Necesita atención» de Compras no es «sin factura»; al resolverla entra a otra nota del mismo corte", () => {
    const enWo = [{ numero: "GC-1408", nit: GAS, fecha: "2026-10-24", total: dePesos(1_372_700n) }, { numero: "AL-1298", nit: CAFE, fecha: "2026-10-27", total: dePesos(347_760n) }];
    const r = procesarConciliacion({ ...entrada([extracto(SEMBRADO)], [AL1298]), comprasDeWorldOffice: enWo });
    const revisar = r.excepciones.filter((x) => x.motivo === "tarjeta_por_revisar");
    expect(revisar.map((x) => [x.detalle["factura"], x.detalle["razon"]])).toEqual([["GC-1408", "La factura GC-1408 está en World Office, pero sigue en «Necesita atención» de Compras"]]);
    expect(r.reportes?.[0]?.filas.find((f) => f["Comercio"] === "GAS CUMANDAY SA ESP")?.["Qué pasó"]).toBe("Llegó la factura GC-1408, en «Necesita atención» de Compras");
    const primera = tarjetaDe(r)[0]!;
    expect(primera.explicacion.datos).toMatchObject({ numeros: "AL-1298", cargos: "si" });
    // Compras la resolvió: la segunda nota del corte trae solo su traslado, sin intereses ni cuota otra vez.
    const despues = procesarConciliacion({ ...entrada([extracto(SEMBRADO)], [GC1408, AL1298, comoExistente(primera, "confirmado")]), comprasDeWorldOffice: enWo });
    const [segunda, ...otras] = tarjetaDe(despues);
    expect(otras).toEqual([]);
    expect(segunda).toMatchObject({ llave_origen: "tarjeta:2026-10-30:2", total: 137_270_000n });
    expect(segunda!.explicacion.datos).toMatchObject({ numeros: "GC-1408", cargos: "no" });
    expect(lineas(segunda!)).toEqual([["220505", GAS, "CC-01", 137_270_000n, 0n], ["210520", BANCO, "CC-01", 0n, 137_270_000n]]);
  });

  it("un extracto con otras columnas o un tipo que no conoce no se lee y dice por qué", () => {
    const malo: FuenteEntrada = { ...extracto([]), contenido: "fecha,descripcion,valor\n2026-10-14,X,100\n" };
    const r = procesarConciliacion(entrada([malo]));
    expect(r.excepciones.map((x) => [x.motivo, x.sede_id])).toEqual([["fuente_ilegible", null]]);
    expect(r.excepciones[0]?.siguiente_accion).toContain("fecha, comercio, valor, cuotas y tipo");
    const tipo = procesarConciliacion(entrada([extracto([["2026-10-14", "X", 100, 1, "avance"]])]));
    expect(tipo.excepciones[0]?.detalle["razon"]).toContain("«avance»");
  });

  it("Egresos no propone pagar una compra que se pagó con la tarjeta: «Pagada con la tarjeta»", () => {
    const nc = tarjetaDe(procesarConciliacion(entrada([extracto(SEMBRADO)])))[0]!;
    const pagos: FuenteEntrada = {
      id: "fuente-pagos", sede_id: CENTRO.id, modulo: "egresos", periodo: "2026-10", tipo: "pagos", nombre: "pagos-centro.csv", formato: "csv", ocurrencia: 1,
      contenido: `banco,fecha,referencia,identificacion,nombre,valor\nBanco,2026-10-29,GC-1408,${GAS},Gas Cumanday,1372700\n`,
    };
    const reglas: ReglaEntrada[] = [];
    const r = procesarEgresos({ ...entrada([pagos], [GC1408, AL1298, comoExistente(nc, "aprobado")]), reglas });
    expect(r.propuestas).toEqual([]);
    expect(r.excepciones.map((x) => x.motivo)).toEqual(["factura_ya_pagada"]);
    expect(r.excepciones[0]?.detalle["pagada_con"]).toBe("Pagada con la tarjeta");
    expect(r.excepciones[0]?.siguiente_accion).toMatch(/^La factura GC-1408 está «Pagada con la tarjeta» de la empresa/);
    // Una nota rechazada o reversada la deja otra vez por pagar.
    const sinNota = procesarEgresos({ ...entrada([pagos], [GC1408, AL1298, comoExistente(nc, "reversado")]), reglas });
    expect(sinNota.propuestas.map((p) => p.tipo_documento)).toEqual(["CE"]);
  });
});

describe("la tarjeta sembrada de octubre, de punta a punta", () => {
  const mes = generarMes();
  const texto = (valor: unknown): string => String(valor ?? "");
  const declarado = (modulo: string, tipo: string): boolean => (moduloDe(modulo)?.fuentes ?? []).some((f) => f.tipo === tipo);
  const fuentesDe = (modulo: string): FuenteEntrada[] => mes.tablas.fuentes.filter((f) => f.modulo === modulo && declarado(modulo, texto(f.tipo))).map((f) => ({
    id: texto(f.id), sede_id: f.sede_id === null ? null : texto(f.sede_id), modulo, periodo: texto(f.periodo), tipo: texto(f.tipo), nombre: texto(f.nombre),
    formato: f.formato === "csv" ? "csv" : "xml", contenido: texto(f.contenido), ocurrencia: Number(f.ocurrencia),
  }));
  const base: Omit<EntradaMotor, "fuentes" | "reglas" | "existentes"> = {
    sedes: mes.tablas.sedes.map((s) => ({ id: texto(s.id), nombre: texto(s.nombre), centro_costo_wo: texto(s.centro_costo_wo), bodega_wo: texto(s.bodega_wo), codigo_municipio: texto(s.codigo_municipio) })),
    catalogo: mes.tablas.catalogo_wo.map((c) => ({ tipo: texto(c.tipo), codigo: texto(c.codigo), nombre: texto(c.nombre) })),
    parametros: mes.tablas.parametros.map((p) => ({ clave: texto(p.clave), valor: texto(p.valor), unidad: texto(p.unidad), vigente_desde: texto(p.vigente_desde), estado: "supuesto" as const })),
  };
  const reglasDe = (modulo: string): ReglaEntrada[] => mes.tablas.reglas.filter((r) => r.modulo === modulo).map((r) => ({ id: texto(r.id), modulo, condicion: r.condicion as Record<string, unknown>, resultado: r.resultado as Record<string, unknown>, confirmaciones: 0 }));
  const compras = procesarCompras({ ...base, fuentes: fuentesDeComprasLeidas(mes), reglas: reglasDe("compras"), existentes: [], historial: historialDelMes(mes) });
  const egresos = procesarEgresos({ ...base, fuentes: fuentesDe("egresos"), reglas: reglasDe("egresos"), existentes: compras.propuestas.map((p) => comoExistente(p)) });
  // Las compras que World Office causó, como las deja la lectura (lib/procesar.ts las lee de compras_wo).
  const comprasDeWorldOffice = fuentesDeComprasLeidas(mes).map((f) => JSON.parse(f.contenido) as { tipo: string; fecha: string; prefijo_externo: string; numero_externo: string; valor_total: string; proveedor: { identificacion: string } })
    .filter((c) => c.tipo === "FC").map((c) => ({ numero: `${c.prefijo_externo}-${c.numero_externo}`, nit: c.proveedor.identificacion, fecha: c.fecha, total: BigInt(c.valor_total) as ReturnType<typeof dePesos> }));
  const r = procesarConciliacion({
    ...base, fuentes: fuentesDe("conciliacion"), reglas: reglasDe("conciliacion"), comprasDeWorldOffice,
    existentes: [...compras.propuestas, ...egresos.propuestas].map((p) => comoExistente(p)), contexto: [], ventasConTarjeta: ventasConTarjetaDelMes(mes),
  });

  it("AL-1298 cruza, GC-1408 espera a Compras (sin sede), la papelería y el restaurante quedan sin factura, y la NC cuadra con intereses y cuota", () => {
    const nc = tarjetaDe(r);
    expect(nc).toHaveLength(1);
    expect(nc[0]!.explicacion.datos?.["numeros"]).toBe("AL-1298");
    expect(nc[0]!.total).toBe(dePesos(347_760n + 41_380n + 32_900n));
    expect(r.excepciones.filter((x) => x.motivo.startsWith("tarjeta_")).map((x) => [x.motivo, x.detalle["comercio"]])).toEqual([
      ["tarjeta_sin_factura", "PAPELERIA LA ESTRELLA DEL EJE"], ["tarjeta_sin_factura", "RESTAURANTE MIRADOR DEL NEVADO"], ["tarjeta_por_revisar", "GAS CUMANDAY SA ESP"],
    ]);
    // Ninguna fuente de toda la empresa queda «ilegible» por no tener sede.
    expect(r.excepciones.filter((x) => x.motivo === "fuente_ilegible")).toEqual([]);
  });
});
