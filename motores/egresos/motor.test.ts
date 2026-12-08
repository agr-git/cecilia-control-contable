// Casos dorados de egresos: resueltos a mano, con la aritmética a la vista.
// Fuente de los números: los parámetros sembrados (simulador/parametros.ts), todos SUPUESTOS: ningún contador
// validó cuentas ni tarifas. Lo que la prueba fija es que el motor hace esa cuenta y no otra.
//   · El pago se compara con el neto de la factura: su total menos la retención en la fuente que se le practicó.
//   · Comprobante de egreso: débito a proveedores (cuenta.proveedores = 220505) y crédito a bancos (cuenta.bancos = 111005).
//   · Tolerancia del cruce: parámetro cruce.tolerancia = 100000 centavos (mil pesos).
import { describe, expect, it } from "vitest";
import { dePesos, sumar, type Centavos } from "../../nucleo/dinero";
import { leerPartidas, partidasParaMotor } from "../../nucleo/historico";
import { generarHistoria } from "../../simulador/historia";
import { generarMes } from "../../simulador/index";
import { estadoDeAnticipos } from "./anticipo";
import { fuentesDeComprasLeidas, historialDelMes } from "../../simulador/lectura";
import { procesarCompras } from "../compras/motor";
import { comoExistente } from "../existentes";
import { moduloDe } from "../registro";
import type { CatalogoEntrada, DocumentoExistente, EntradaMotor, FuenteEntrada, ParametroEntrada, ReglaEntrada, SedeEntrada } from "../tipos";
import { procesarEgresos } from "./motor";

const SEDE: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const BANCO = "Banco Cafetero del Eje";
const CARNES = "900100001";
const VERDURAS = "900100004";
const EMPAQUES = "900100012";

const parametro = (clave: string, valor: string): ParametroEntrada => ({ clave, valor, unidad: "texto", vigente_desde: "2026-01-01", estado: "supuesto" });
const PARAMETROS: ParametroEntrada[] = [
  parametro("cuenta.bancos", "111005"), parametro("cuenta.proveedores", "220505"), parametro("cuenta.anticipos_proveedores", "133005"),
  parametro("cruce.ventana_dias", "3"), parametro("cruce.tolerancia", "100000"),
];
const CATALOGO: CatalogoEntrada[] = [
  { tipo: "tercero", codigo: CARNES, nombre: "Carnes La Pradera S.A.S." },
  { tipo: "tercero", codigo: VERDURAS, nombre: "Frutas y Verduras Don Tulio S.A.S." },
  { tipo: "tercero", codigo: EMPAQUES, nombre: "Empaques Andinos S.A.S." },
];
const REGLA_ANTICIPO: ReglaEntrada = { id: "regla-anticipo", modulo: "egresos", condicion: { proveedor: EMPAQUES, anticipo: true }, resultado: { cuenta: "133005" }, confirmaciones: 0 };

// Una factura de compra ya propuesta, como la deja el motor de compras: costo al débito, retención y proveedor al crédito.
function facturaPropuesta(datos: { numero: string; nit: string; fecha: string; total: bigint; retencion?: bigint; sede?: string }): DocumentoExistente {
  const total = dePesos(datos.total);
  const retencion = dePesos(datos.retencion ?? 0n);
  const linea = (cuenta: string, debito: Centavos, credito: Centavos) => ({ cuenta, tercero: datos.nit, debito, credito });
  return {
    llave_origen: `cufe-${datos.numero}`, estado: "en_revision", tipo_documento: "FC", modulo: "compras", sede_id: datos.sede ?? SEDE.id,
    fecha: datos.fecha, tercero: datos.nit, total,
    lineas: [linea("143505", total, dePesos(0n)), ...(retencion > 0n ? [linea("236540", dePesos(0n), retencion)] : []), linea("220505", dePesos(0n), dePesos(datos.total - (datos.retencion ?? 0n)))],
    explicacion: { campos: [{ campo: "Factura", valor: datos.numero, origen: "fuente" }], alertas: [], datos: { numero: datos.numero, cufe: `cufe-${datos.numero}` } },
  };
}

type Pago = [fecha: string, referencia: string, nit: string, nombre: string, valor: bigint];
function archivoDePagos(pagos: Pago[], id = "fuente-pagos"): FuenteEntrada {
  const contenido = ["banco,fecha,referencia,identificacion,nombre,valor", ...pagos.map((p) => [BANCO, ...p].join(","))].join("\n") + "\n";
  return { id, sede_id: SEDE.id, modulo: "egresos", periodo: "2026-10", tipo: "pagos", nombre: "pagos-centro.csv", formato: "csv", contenido, ocurrencia: 1 };
}

function entrada(pagos: Pago[], existentes: DocumentoExistente[], reglas: ReglaEntrada[] = [REGLA_ANTICIPO]): EntradaMotor {
  return { fuentes: [archivoDePagos(pagos)], sedes: [SEDE], catalogo: CATALOGO, reglas, parametros: PARAMETROS, existentes };
}

const lineasDe = (doc: { lineas: { cuenta: string; debito: Centavos; credito: Centavos }[] }): [string, bigint, bigint][] => doc.lineas.map((l) => [l.cuenta, l.debito, l.credito]);
const campoDe = (doc: { explicacion: { campos: { campo: string; valor: string; detalle?: string }[] } }, campo: string) => doc.explicacion.campos.find((c) => c.campo === campo);

describe("casos dorados de egresos", () => {
  it("un pago que cuadra con el neto de una factura con retención: comprobante de egreso por el neto", () => {
    // Factura LP-1042: total 2.000.000; retención por compras 2,5 % = 50.000; neto por pagar = 2.000.000 − 50.000 = 1.950.000.
    const factura = facturaPropuesta({ numero: "LP-1042", nit: CARNES, fecha: "2026-10-08", total: 2_000_000n, retencion: 50_000n });
    const { propuestas, excepciones } = procesarEgresos(entrada([["2026-10-14", "LP-1042", CARNES, "Carnes La Pradera S.A.S.", 1_950_000n]], [factura]));

    expect(excepciones).toEqual([]);
    expect(propuestas).toHaveLength(1);
    const doc = propuestas[0];
    if (!doc) throw new Error("Falta la propuesta");
    expect(doc).toMatchObject({
      sede_id: SEDE.id, modulo: "egresos", periodo: "2026-10", fecha: "2026-10-14", clase: "contable", tipo_documento: "CE", tercero: CARNES,
      llave_origen: `egreso:${BANCO}:2026-10-14:LP-1042:195000000`, fuente_id: "fuente-pagos", total: dePesos(1_950_000n),
    });
    expect(lineasDe(doc)).toEqual([
      ["220505", dePesos(1_950_000n), 0n], // débito a proveedores: el neto de la factura
      ["111005", 0n, dePesos(1_950_000n)], // crédito a bancos: lo que salió del banco
    ]);
    expect(doc.lineas.every((l) => l.tercero === CARNES && l.centro_costo === "CC-01")).toBe(true);
    // La explicación deja la cuenta a la vista: total, retención y neto.
    expect(campoDe(doc, "Pago")?.valor).toBe("LP-1042");
    expect(campoDe(doc, "Proveedor")?.valor).toBe(`Carnes La Pradera S.A.S. (NIT ${CARNES})`);
    expect(campoDe(doc, "Facturas que paga")?.valor).toBe("LP-1042");
    expect(campoDe(doc, "Facturas que paga")?.detalle).toContain("total $ 2.000.000 menos retención en la fuente $ 50.000 = neto $ 1.950.000");
    expect(campoDe(doc, "Cómo cruzó")?.valor).toMatch(/referencia/i);
    expect(doc.explicacion.alertas).toEqual([]);
    expect(doc.explicacion.datos).toMatchObject({ banco: BANCO, referencia: "LP-1042", facturas: "cufe-LP-1042", aplicado: "195000000" });
  });

  it("un pago sin factura: excepción con su motivo y su siguiente acción, y ningún documento", () => {
    const { propuestas, excepciones } = procesarEgresos(entrada([["2026-10-16", "LM-9999", CARNES, "Carnes La Pradera S.A.S.", 1_480_000n]], []));
    expect(propuestas).toEqual([]);
    expect(excepciones).toHaveLength(1);
    expect(excepciones[0]).toMatchObject({ motivo: "pago_sin_factura", sede_id: SEDE.id, modulo: "egresos", periodo: "2026-10", fuente_id: "fuente-pagos" });
    expect(excepciones[0]?.detalle).toMatchObject({ referencia: "LM-9999", valor: "$ 1.480.000", fecha: "2026-10-16" });
    expect(excepciones[0]?.siguiente_accion.length).toBeGreaterThan(20);
  });

  it("un pago sin número de factura cruza por valor con la factura abierta del mismo proveedor", () => {
    const facturas = [
      facturaPropuesta({ numero: "LP-1001", nit: CARNES, fecha: "2026-10-02", total: 900_000n }),
      facturaPropuesta({ numero: "LP-1002", nit: CARNES, fecha: "2026-10-05", total: 640_000n }),
      facturaPropuesta({ numero: "DT-0007", nit: VERDURAS, fecha: "2026-10-05", total: 640_000n }), // mismo valor, otro proveedor
    ];
    const { propuestas, excepciones } = procesarEgresos(entrada([["2026-10-11", "TRF-CEN-1003", CARNES, "Carnes La Pradera S.A.S.", 640_000n]], facturas));
    expect(excepciones).toEqual([]);
    expect(campoDe(propuestas[0] ?? { explicacion: { campos: [] } }, "Facturas que paga")?.valor).toBe("LP-1002");
    expect(campoDe(propuestas[0] ?? { explicacion: { campos: [] } }, "Cómo cruzó")?.valor).toMatch(/valor/i);
  });

  it("un pago que cubre dos facturas del mismo proveedor: una línea de proveedores por factura", () => {
    // DT-0004 por 310.000 y DT-0009 por 185.500, sin retención: un solo pago de 310.000 + 185.500 = 495.500.
    const facturas = [
      facturaPropuesta({ numero: "DT-0004", nit: VERDURAS, fecha: "2026-10-05", total: 310_000n }),
      facturaPropuesta({ numero: "DT-0009", nit: VERDURAS, fecha: "2026-10-12", total: 185_500n }),
    ];
    const { propuestas, excepciones } = procesarEgresos(entrada([["2026-10-18", "TRF-CEN-2001", VERDURAS, "Frutas y Verduras Don Tulio S.A.S.", 495_500n]], facturas));
    expect(excepciones).toEqual([]);
    const doc = propuestas[0];
    if (!doc) throw new Error("Falta la propuesta");
    expect(lineasDe(doc)).toEqual([
      ["220505", dePesos(310_000n), 0n],
      ["220505", dePesos(185_500n), 0n],
      ["111005", 0n, dePesos(495_500n)],
    ]);
    expect(doc.total).toBe(dePesos(495_500n));
    expect(campoDe(doc, "Facturas que paga")?.valor).toBe("DT-0004, DT-0009");
    expect(campoDe(doc, "Cómo cruzó")?.valor).toMatch(/suma/i);
  });

  it("factura ya pagada: el segundo pago de la misma factura no se propone, ni en la misma carga ni en una posterior", () => {
    const factura = facturaPropuesta({ numero: "LP-1042", nit: CARNES, fecha: "2026-10-08", total: 1_950_000n });
    const pago: Pago = ["2026-10-14", "LP-1042", CARNES, "Carnes La Pradera S.A.S.", 1_950_000n];
    const otroDia: Pago = ["2026-10-20", "LP-1042", CARNES, "Carnes La Pradera S.A.S.", 1_950_000n];

    // En la misma carga: el primero paga la factura y el segundo la encuentra pagada.
    const juntos = procesarEgresos(entrada([pago, otroDia], [factura]));
    expect(juntos.propuestas).toHaveLength(1);
    expect(juntos.excepciones.map((x) => x.motivo)).toEqual(["factura_ya_pagada"]);
    expect(juntos.excepciones[0]?.detalle).toMatchObject({ factura: "LP-1042" });

    // En una carga posterior: el egreso ya propuesto cuenta, aunque esté sin aprobar.
    const egreso = juntos.propuestas[0];
    if (!egreso) throw new Error("Falta el egreso");
    const despues = procesarEgresos(entrada([otroDia], [factura, comoExistente(egreso)]));
    expect(despues.propuestas).toEqual([]);
    expect(despues.excepciones.map((x) => x.motivo)).toEqual(["factura_ya_pagada"]);
  });

  it("dos pagos idénticos el mismo día no se confunden con uno: cada uno lleva su ocurrencia en la llave", () => {
    // Dos facturas iguales del mismo proveedor y dos transferencias iguales el mismo día, sin número de factura.
    const facturas = [
      facturaPropuesta({ numero: "LP-2001", nit: CARNES, fecha: "2026-10-02", total: 500_000n }),
      facturaPropuesta({ numero: "LP-2002", nit: CARNES, fecha: "2026-10-03", total: 500_000n }),
    ];
    const pago: Pago = ["2026-10-10", "TRF-1", CARNES, "Carnes La Pradera S.A.S.", 500_000n];
    const { propuestas, excepciones } = procesarEgresos(entrada([pago, pago], facturas));
    expect(excepciones).toEqual([]);
    expect(propuestas.map((p) => p.llave_origen)).toEqual([`egreso:${BANCO}:2026-10-10:TRF-1:50000000`, `egreso:${BANCO}:2026-10-10:TRF-1:50000000:2`]);
    expect(propuestas.map((p) => campoDe(p, "Facturas que paga")?.valor)).toEqual(["LP-2001", "LP-2002"]);
  });

  it("diferencia fuera de tolerancia: el pago nombra la factura y no coincide con su neto", () => {
    const factura = facturaPropuesta({ numero: "LP-1042", nit: CARNES, fecha: "2026-10-08", total: 2_000_000n, retencion: 50_000n });
    // Pagó el total y no el neto: 2.000.000 − 1.950.000 = 50.000 de más, por encima de los mil pesos de tolerancia.
    const { propuestas, excepciones } = procesarEgresos(entrada([["2026-10-14", "LP-1042", CARNES, "Carnes La Pradera S.A.S.", 2_000_000n]], [factura]));
    expect(propuestas).toEqual([]);
    expect(excepciones.map((x) => x.motivo)).toEqual(["diferencia_fuera_de_tolerancia"]);
    expect(excepciones[0]?.detalle).toMatchObject({ factura: "LP-1042", valor_pagado: "$ 2.000.000", neto_por_pagar: "$ 1.950.000", diferencia: "$ 50.000", tolerancia: "$ 1.000" });
  });

  it("una diferencia dentro de la tolerancia se propone por lo pagado y queda como alerta", () => {
    const factura = facturaPropuesta({ numero: "LP-1042", nit: CARNES, fecha: "2026-10-08", total: 1_950_000n });
    const { propuestas, excepciones } = procesarEgresos(entrada([["2026-10-14", "LP-1042", CARNES, "Carnes La Pradera S.A.S.", 1_949_600n]], [factura]));
    expect(excepciones).toEqual([]);
    expect(lineasDe(propuestas[0] ?? { lineas: [] })).toEqual([["220505", dePesos(1_949_600n), 0n], ["111005", 0n, dePesos(1_949_600n)]]);
    expect(propuestas[0]?.explicacion.alertas.join(" ")).toMatch(/\$ 400/);
  });

  it("un pago sin factura a un proveedor con regla de anticipo propone el anticipo, pendiente de cruzar", () => {
    const { propuestas, excepciones } = procesarEgresos(entrada([["2026-10-21", "ANTICIPO-PEDIDO-DICIEMBRE", EMPAQUES, "Empaques Andinos S.A.S.", 2_000_000n]], []));
    expect(excepciones).toEqual([]);
    const doc = propuestas[0];
    if (!doc) throw new Error("Falta la propuesta");
    expect(doc).toMatchObject({ tipo_documento: "CE", tercero: EMPAQUES, regla_id: "regla-anticipo", total: dePesos(2_000_000n) });
    expect(lineasDe(doc)).toEqual([["133005", dePesos(2_000_000n), 0n], ["111005", 0n, dePesos(2_000_000n)]]);
    expect(doc.explicacion.alertas.join(" ")).toMatch(/anticipo/i);
    expect(doc.explicacion.datos).toMatchObject({ anticipo_pendiente: "200000000" });
    // Sin la regla, el mismo pago es un pago sin factura.
    expect(procesarEgresos(entrada([["2026-10-21", "ANTICIPO-PEDIDO-DICIEMBRE", EMPAQUES, "Empaques Andinos S.A.S.", 2_000_000n]], [], [])).excepciones.map((x) => x.motivo)).toEqual(["pago_sin_factura"]);
  });

  it("procesar otra vez el mismo archivo no propone de nuevo lo que ya tiene documento", () => {
    const factura = facturaPropuesta({ numero: "LP-1042", nit: CARNES, fecha: "2026-10-08", total: 1_950_000n });
    const pagos: Pago[] = [["2026-10-14", "LP-1042", CARNES, "Carnes La Pradera S.A.S.", 1_950_000n], ["2026-10-16", "LM-9999", CARNES, "Carnes La Pradera S.A.S.", 1_480_000n]];
    const primera = procesarEgresos(entrada(pagos, [factura]));
    expect([primera.propuestas.length, primera.excepciones.length]).toEqual([1, 1]);
    const egreso = primera.propuestas[0];
    if (!egreso) throw new Error("Falta el egreso");
    const segunda = procesarEgresos(entrada(pagos, [factura, comoExistente(egreso)]));
    expect(segunda.propuestas).toEqual([]);
    // La excepción sale con la misma llave: la base no la abre dos veces.
    expect(segunda.excepciones.map((x) => x.llave)).toEqual(primera.excepciones.map((x) => x.llave));
  });

  it("un pago de octubre se cruza con una partida abierta de septiembre del archivo histórico (B9)", () => {
    // Partida abierta al corte del 30 de septiembre: factura LP-901 de Carnes por 1.234.000, sin pagar en el escritorio.
    // El pago de octubre la nombra: egreso por 1.234.000 contra proveedores; la partida queda pagada.
    const partida = { llave: "partida:900100001:LP-901", numero: "LP-901", nit: CARNES, sede_id: SEDE.id, fecha: "2026-09-10", valor: dePesos(1_234_000n) };
    const base = entrada([["2026-10-08", "LP-901", CARNES, "Carnes La Pradera S.A.S.", 1_234_000n]], []);
    const { propuestas, excepciones } = procesarEgresos({ ...base, partidasAbiertas: [partida] });
    expect(excepciones).toEqual([]);
    expect(propuestas).toHaveLength(1);
    const doc = propuestas[0];
    if (!doc) throw new Error("Falta la propuesta");
    expect(lineasDe(doc)).toEqual([
      ["220505", dePesos(1_234_000n), 0n],
      ["111005", 0n, dePesos(1_234_000n)],
    ]);
    expect(doc.explicacion.datos?.["facturas"]).toBe("partida:900100001:LP-901");
    expect(campoDe(doc, "Facturas que paga")?.valor).toBe("LP-901");
    expect(campoDe(doc, "Facturas que paga")?.detalle).toMatch(/partida abierta.*archivo histórico/i);
    expect(doc.explicacion.alertas.join(" ")).toMatch(/partida abierta/i);

    // Sin la partida, el mismo pago es un pago sin factura.
    expect(procesarEgresos(base).excepciones.map((x) => x.motivo)).toEqual(["pago_sin_factura"]);
    // Con la partida ya pagada por un egreso anterior, no se paga dos veces.
    const yaPagada = procesarEgresos({ ...entrada([["2026-10-20", "LP-901", CARNES, "Carnes La Pradera S.A.S.", 1_234_000n]], [{ llave_origen: "egreso:x", estado: "confirmado", tipo_documento: "CE", explicacion: { datos: { facturas: partida.llave, aplicado: partida.valor.toString() } } }]), partidasAbiertas: [partida] });
    expect(yaPagada.excepciones.map((x) => x.motivo)).toEqual(["factura_ya_pagada"]);
  });

  it("un archivo que no es de pagos, o un parámetro que falta, sale como excepción y no rompe", () => {
    const ilegible = procesarEgresos({ ...entrada([], []), fuentes: [{ ...archivoDePagos([]), contenido: "esto no es un archivo de pagos\n1,2\n" }] });
    expect(ilegible.excepciones.map((x) => x.motivo)).toEqual(["fuente_ilegible"]);
    const sinCuenta = procesarEgresos({ ...entrada([["2026-10-14", "X-1", CARNES, "Carnes", 100n]], []), parametros: PARAMETROS.filter((p) => p.clave !== "cuenta.bancos") });
    expect(sinCuenta.excepciones.map((x) => x.motivo)).toEqual(["parametro_sin_vigencia"]);
    expect(sinCuenta.propuestas).toEqual([]);
  });
});

describe("el mes sembrado completo", () => {
  const mes = generarMes();
  const texto = (valor: unknown): string => String(valor ?? "");
  const fuentesDe = (modulo: string): FuenteEntrada[] => mes.tablas.fuentes.filter((f) => f.modulo === modulo).map((f) => ({
    id: texto(f.id), sede_id: f.sede_id === null ? null : texto(f.sede_id), modulo, periodo: texto(f.periodo), tipo: texto(f.tipo), nombre: texto(f.nombre),
    formato: f.formato === "csv" ? "csv" : "xml", contenido: texto(f.contenido), ocurrencia: Number(f.ocurrencia),
  }));
  const base: Omit<EntradaMotor, "fuentes" | "reglas" | "existentes"> = {
    sedes: mes.tablas.sedes.map((s) => ({ id: texto(s.id), nombre: texto(s.nombre), centro_costo_wo: texto(s.centro_costo_wo), bodega_wo: texto(s.bodega_wo), codigo_municipio: texto(s.codigo_municipio) })),
    catalogo: mes.tablas.catalogo_wo.map((c) => ({ tipo: texto(c.tipo), codigo: texto(c.codigo), nombre: texto(c.nombre) })),
    parametros: mes.tablas.parametros.map((p) => ({ clave: texto(p.clave), valor: texto(p.valor), unidad: texto(p.unidad), vigente_desde: texto(p.vigente_desde), estado: "supuesto" as const })),
  };
  const reglasDe = (modulo: string): ReglaEntrada[] => mes.tablas.reglas.filter((r) => r.modulo === modulo).map((r) => ({ id: texto(r.id), modulo, condicion: r.condicion as Record<string, unknown>, resultado: r.resultado as Record<string, unknown>, confirmaciones: 0 }));

  // Desde R2 las compras son las que World Office causó, leídas por API (simulador/lectura.ts).
  const compras = procesarCompras({ ...base, fuentes: fuentesDeComprasLeidas(mes), reglas: reglasDe("compras"), existentes: [], historial: historialDelMes(mes) });
  // Las partidas abiertas del archivo histórico (B9): un pago de octubre en Centro paga una factura de septiembre.
  const exportacion = (tipo: string): string => texto(mes.tablas.fuentes.find((f) => f.modulo === "migracion" && f.tipo === tipo)?.contenido);
  const leidas = leerPartidas(exportacion("historico_partidas_abiertas"));
  const partidasAbiertas = partidasParaMotor(
    leidas.legible ? leidas.partidas : [],
    base.sedes,
  );
  const resultado = procesarEgresos({ ...base, fuentes: fuentesDe("egresos"), reglas: reglasDe("egresos"), existentes: compras.propuestas.map((p) => comoExistente(p)), partidasAbiertas });
  const pagos = fuentesDe("egresos").reduce((n, f) => n + f.contenido.trim().split("\n").length - 1, 0);
  const sede = (nombre: string): string => texto(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id);

  it("egresos está registrado y recibe el archivo de pagos", () => {
    expect(moduloDe("egresos")?.fuentes.map((f) => f.tipo)).toEqual(["pagos"]);
  });

  // Desde R2, además del pago sin factura de Cable, Circunvalar pagó las dos facturas que quedaron en «Error al
  // crear»: World Office no las tiene, así que no hay compra contra qué cruzar (R4 las nombra «No llegó a World Office»).
  const enError = mes.doble.comprasDian.filter((c) => c.estado === "error_al_crear").map((c) => `${c.prefijoExterno}-${c.numeroExterno}`);

  it("salen como excepción el pago sin factura de Cable y los dos pagos de Circunvalar a facturas que World Office no causó", () => {
    expect(enError).toHaveLength(2);
    expect(resultado.excepciones.map((x) => [x.motivo, x.sede_id, x.detalle["referencia"]])).toEqual([
      ["pago_sin_factura", sede("Cable"), "LM-9999"],
      ...enError.map((numero) => ["pago_sin_factura", sede("Circunvalar"), numero]),
    ]);
    for (const x of resultado.excepciones) expect(x.siguiente_accion.length).toBeGreaterThan(20);
  });

  it("los demás pagos quedan propuestos: cada uno cuadra y es un comprobante de egreso", () => {
    expect(resultado.propuestas).toHaveLength(pagos - 3);
    expect(pagos).toBeGreaterThan(25);
    for (const doc of resultado.propuestas) {
      expect(doc.tipo_documento).toBe("CE");
      expect(sumar(...doc.lineas.map((l) => l.debito))).toBe(doc.total);
      expect(sumar(...doc.lineas.map((l) => l.credito))).toBe(doc.total);
      expect(doc.total > 0n).toBe(true);
    }
    expect(new Set(resultado.propuestas.map((p) => p.llave_origen)).size).toBe(resultado.propuestas.length);
  });

  it("hay pagos que cruzan por referencia, por valor y por suma; y el anticipo de Centro queda pendiente de cruzar", () => {
    const como = (doc: (typeof resultado.propuestas)[number]): string => campoDe(doc, "Cómo cruzó")?.valor ?? "";
    expect(resultado.propuestas.filter((p) => /referencia/i.test(como(p))).length).toBeGreaterThan(10);
    expect(resultado.propuestas.filter((p) => /valor/i.test(como(p))).length).toBeGreaterThan(5);
    const porSuma = resultado.propuestas.filter((p) => /suma/i.test(como(p)));
    expect(porSuma).toHaveLength(1);
    expect(porSuma[0]).toMatchObject({ sede_id: sede("Centro"), tercero: VERDURAS });
    expect(porSuma[0]?.lineas).toHaveLength(3);
    const anticipos = resultado.propuestas.filter((p) => p.explicacion.datos?.["anticipo_pendiente"]);
    expect(anticipos.map((p) => [p.sede_id, p.tercero, p.total])).toEqual([[sede("Centro"), EMPAQUES, dePesos(2_000_000n)]]);
  });

  it("el pago de octubre de una partida abierta de septiembre cruza con ella, en Centro (B9)", () => {
    const deLaPartida = resultado.propuestas.filter((p) => (p.explicacion.datos?.["facturas"] ?? "").startsWith("partida:"));
    expect(deLaPartida).toHaveLength(1);
    const pago = deLaPartida[0];
    expect(pago).toMatchObject({ sede_id: sede("Centro"), tercero: CARNES, periodo: "2026-10" });
    const partida = partidasAbiertas.find((p) => p.llave === pago?.explicacion.datos?.["facturas"]);
    expect(partida?.fecha.startsWith("2026-09")).toBe(true);
    expect(pago?.total).toBe(partida?.valor);
  });
  // R30: los tres anticipos de la historia (R25), confirmados en World Office en septiembre, con la factura de octubre
  // que esperan. El de Cable (igual) y el de Centro (menor) se cruzan. El de Circunvalar (mayor) no: World Office causó
  // GC-1410, pero Compras la tiene en «Necesita atención» (cuenta distinta a la regla), así que todavía no hay factura
  // contra qué cruzar; Egresos lo dice. El caso «mayor» lo cubren los casos dorados de anticipo.test.ts.
  it("los anticipos de la historia se cruzan con su factura de octubre, o dicen por qué no (R30)", () => {
    const historia = generarHistoria(mes);
    const anticipos: DocumentoExistente[] = historia.tablas.documentos.filter((d) => (d.explicacion as Record<string, unknown>)["tipo"] === "anticipo").map((d) => ({
      llave_origen: texto(d.llave_origen), estado: "confirmado", tipo_documento: "CE", modulo: "egresos", sede_id: texto(d.sede_id), fecha: texto(d.fecha), tercero: texto(d.tercero),
      total: dePesos(BigInt(texto(d.total_centavos)) / 100n), explicacion: d.explicacion as Record<string, unknown>, numero_wo: `CE ${texto(d.prefijo)}-${texto(d.numero)}`, lineas: [],
    }));
    expect(anticipos).toHaveLength(3);
    const existentes = [...anticipos, ...compras.propuestas.map((p) => comoExistente(p))];
    const cruce = procesarEgresos({ ...base, fuentes: [], reglas: reglasDe("egresos"), existentes });
    expect(cruce.excepciones).toEqual([]);
    expect(cruce.propuestas.every((p) => p.tipo_documento === "CC" && p.explicacion.datos?.["tipo"] === "cruce_anticipo")).toBe(true);
    const porSede = new Map(cruce.propuestas.map((p) => [p.sede_id, p]));
    expect([...porSede.keys()].sort()).toEqual([sede("Cable"), sede("Centro")].sort());
    for (const a of mes.anticipos.filter((x) => x.caso !== "mayor")) {
      const nc = porSede.get(sede(a.sede === "cable" ? "Cable" : "Centro"));
      expect(nc?.explicacion.datos?.["factura"], a.caso).toBe(a.factura.numero);
      const aplicado = Math.min(a.valor, a.factura.porPagar);
      expect(nc?.total, a.caso).toBe(dePesos(BigInt(aplicado)));
      expect(nc?.lineas.map((l) => [l.cuenta, l.debito, l.credito])).toEqual([["220505", dePesos(BigInt(aplicado)), 0n], ["133005", 0n, dePesos(BigInt(aplicado))]]);
      expect(nc?.explicacion.datos?.["saldo_anticipo"]).toBe(String(BigInt(a.valor - aplicado) * 100n));
      expect(nc?.explicacion.datos?.["saldo_factura"]).toBe(String(BigInt(a.factura.porPagar - aplicado) * 100n));
    }
    // Lo que Egresos dice de cada uno antes de proponer el cruce: «Cruzar con» la factura, o que la factura llegó y
    // espera en «Necesita atención» de Compras.
    const enAtencion = compras.excepciones.map((x) => ({ numero: x.detalle["factura"] ?? "", nit: /NIT (\d+)/.exec(x.detalle["proveedor"] ?? "")?.[1] ?? "", sede_id: x.sede_id }));
    const vistas = estadoDeAnticipos(existentes, base.parametros, enAtencion);
    const deLaSede = (nombre: string) => [...vistas.values()].find((v) => v.sede_id === sede(nombre));
    expect([deLaSede("Cable")?.estado, deLaSede("Cable")?.factura]).toEqual(["factura_llego", "FS-1482"]);
    expect([deLaSede("Centro")?.estado, deLaSede("Centro")?.factura]).toEqual(["factura_llego", "AL-1297"]);
    expect([deLaSede("Circunvalar")?.estado, deLaSede("Circunvalar")?.factura]).toEqual(["factura_en_atencion", "GC-1410"]);
  });
});
