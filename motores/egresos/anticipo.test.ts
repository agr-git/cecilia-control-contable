// R30 · Casos dorados del anticipo cruzado con la factura que llega después (D127 [S]).
// Resueltos a mano, con la aritmética a la vista. Las cuentas son los parámetros sembrados, todos SUPUESTOS:
//   · cuenta.proveedores = 220505; cuenta.anticipos_proveedores = 133005; cuenta.bancos = 111005.
//   · El cruce sale como NC: débito a proveedores y crédito a la cuenta del anticipo (la que debitó su CE), por lo
//     menor entre lo que queda del anticipo y lo que se debe de la factura (su total menos la retención en la fuente).
//   · Tolerancia del cruce: cruce.tolerancia = 100000 centavos (mil pesos); ventana de días: cruce.ventana_dias = 3.
import { describe, expect, it } from "vitest";
import { dePesos, type Centavos } from "../../nucleo/dinero";
import { comoExistente } from "../existentes";
import type { CatalogoEntrada, DocumentoDeWorldOffice, DocumentoExistente, EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../tipos";
import { estadoDeAnticipos } from "./anticipo";
import { procesarEgresos } from "./motor";

const SEDE: SedeEntrada = { id: "sede-cable", nombre: "Cable", centro_costo_wo: "CC-02", bodega_wo: "BOD-02", codigo_municipio: "17001" };
const BANCO = "Banco Cafetero del Eje";
const FRIO = "900100020";
const GAS = "900100021";
const CARNES = "900100001";

const parametro = (clave: string, valor: string): ParametroEntrada => ({ clave, valor, unidad: "texto", vigente_desde: "2026-01-01", estado: "supuesto" });
const PARAMETROS: ParametroEntrada[] = [
  parametro("cuenta.bancos", "111005"), parametro("cuenta.proveedores", "220505"), parametro("cuenta.anticipos_proveedores", "133005"),
  parametro("cruce.ventana_dias", "3"), parametro("cruce.tolerancia", "100000"),
];
const CATALOGO: CatalogoEntrada[] = [
  { tipo: "tercero", codigo: FRIO, nombre: "Mantenimiento Frío Seguro S.A.S." },
  { tipo: "tercero", codigo: GAS, nombre: "Gas Cumanday S.A.S." },
  { tipo: "tercero", codigo: CARNES, nombre: "Carnes La Pradera S.A.S." },
];

// El CE del anticipo, como lo deja la historia (R25): débito a 133005 con el tercero, crédito a bancos; ya en World
// Office, con su número.
function anticipo(datos: { numero: number; nit: string; fecha: string; valor: bigint; factura?: string }): DocumentoExistente {
  const valor = dePesos(datos.valor);
  return {
    llave_origen: `historia:CE:${datos.numero}`, estado: "confirmado", tipo_documento: "CE", modulo: "egresos", sede_id: SEDE.id, fecha: datos.fecha, tercero: datos.nit, total: valor,
    numero_wo: `CE-${datos.numero}`,
    lineas: [{ cuenta: "133005", tercero: datos.nit, debito: valor, credito: dePesos(0n) }, { cuenta: "111005", tercero: datos.nit, debito: dePesos(0n), credito: valor }],
    explicacion: { origen: "historia", tipo: "anticipo", facturas: [], referencia: `ANTICIPO-${datos.numero}`, anticipo_pendiente: valor.toString(), ...(datos.factura ? { factura_esperada: datos.factura } : {}) },
  };
}

// La factura de compra que World Office causó desde la DIAN, leída por compras: proveedor al crédito por el neto.
function factura(datos: { numero: string; nit: string; fecha: string; total: bigint; retencion?: bigint }): DocumentoExistente {
  const total = dePesos(datos.total);
  const retencion = dePesos(datos.retencion ?? 0n);
  const linea = (cuenta: string, debito: Centavos, credito: Centavos) => ({ cuenta, tercero: datos.nit, debito, credito });
  return {
    llave_origen: `cufe-${datos.numero}`, estado: "en_revision", tipo_documento: "FC", modulo: "compras", sede_id: SEDE.id, fecha: datos.fecha, tercero: datos.nit, total,
    numero_wo: datos.numero,
    lineas: [linea("143505", total, dePesos(0n)), ...(retencion > 0n ? [linea("236540", dePesos(0n), retencion)] : []), linea("220505", dePesos(0n), dePesos(datos.total - (datos.retencion ?? 0n)))],
    explicacion: { campos: [{ campo: "Factura", valor: datos.numero, origen: "fuente" }], alertas: [], datos: { numero: datos.numero, cufe: `cufe-${datos.numero}` } },
  };
}

type Pago = [fecha: string, referencia: string, nit: string, nombre: string, valor: bigint];
function archivoDePagos(pagos: Pago[]): FuenteEntrada {
  const contenido = ["banco,fecha,referencia,identificacion,nombre,valor", ...pagos.map((p) => [BANCO, ...p].join(","))].join("\n") + "\n";
  return { id: "fuente-pagos", sede_id: SEDE.id, modulo: "egresos", periodo: "2026-10", tipo: "pagos", nombre: "pagos-cable.csv", formato: "csv", contenido, ocurrencia: 1 };
}

function entrada(existentes: DocumentoExistente[], extra: Partial<EntradaMotor> = {}): EntradaMotor {
  return { fuentes: [], sedes: [SEDE], catalogo: CATALOGO, reglas: [], parametros: PARAMETROS, existentes, ...extra };
}

const lineasDe = (doc: { lineas: { cuenta: string; debito: Centavos; credito: Centavos }[] }): [string, bigint, bigint][] => doc.lineas.map((l) => [l.cuenta, l.debito, l.credito]);
const campoDe = (doc: { explicacion: { campos: { campo: string; valor: string; detalle?: string }[] } }, campo: string) => doc.explicacion.campos.find((c) => c.campo === campo);
const cruces = (r: ReturnType<typeof procesarEgresos>) => r.propuestas.filter((p) => p.explicacion.datos?.["tipo"] === "cruce_anticipo");

describe("el anticipo se cruza con la factura que llega después", () => {
  it("anticipo igual a lo que se debe: NC por todo, el anticipo y la factura quedan en cero", () => {
    // FS-1482: total 640.696 − retención 21.536 = 619.160 por pagar. Anticipo: 619.160. Cruza 619.160; no queda nada.
    const ce = anticipo({ numero: 17, nit: FRIO, fecha: "2026-09-29", valor: 619_160n, factura: "FS-1482" });
    const fc = factura({ numero: "FS-1482", nit: FRIO, fecha: "2026-10-25", total: 640_696n, retencion: 21_536n });
    const resultado = procesarEgresos(entrada([ce, fc]));

    expect(resultado.excepciones).toEqual([]);
    const [nc, ...otras] = cruces(resultado);
    expect(otras).toEqual([]);
    if (!nc) throw new Error("Falta el cruce");
    expect(nc).toMatchObject({
      sede_id: SEDE.id, modulo: "egresos", clase: "contable", tipo_documento: "CC", tercero: FRIO, fecha: "2026-10-25", periodo: "2026-10",
      llave_origen: "anticipo:historia:CE:17:cufe-FS-1482", fuente_id: null, regla_id: null, total: dePesos(619_160n),
    });
    expect(lineasDe(nc)).toEqual([
      ["220505", dePesos(619_160n), 0n], // débito a proveedores: lo que se debía de la factura
      ["133005", 0n, dePesos(619_160n)], // crédito a la cuenta del anticipo
    ]);
    expect(nc.lineas.every((l) => l.tercero === FRIO && l.centro_costo === "CC-02")).toBe(true);
    // Al lado de la NC, la FC y el CE del anticipo con su número de World Office.
    expect(campoDe(nc, "Factura")?.valor).toBe("FS-1482");
    expect(campoDe(nc, "Anticipo")?.valor).toContain("CE-17");
    expect(campoDe(nc, "Saldo que queda")?.valor).toBe("Ninguno: el anticipo cubre lo que se debía de la factura");
    expect(nc.explicacion.datos).toMatchObject({ tipo: "cruce_anticipo", anticipo: "historia:CE:17", facturas: "cufe-FS-1482", aplicado: "61916000", saldo_anticipo: "0", saldo_factura: "0" });
    // El límite del documento cruce (D130) va en la alerta.
    expect(nc.explicacion.alertas.join(" ")).toMatch(/cartera por documento/);
  });

  it("anticipo mayor que la factura: cruza lo que se debe y el resto del anticipo queda abierto", () => {
    // GC-1410: total 1.223.700, sin retención = 1.223.700 por pagar. Anticipo 1.600.000. Cruza 1.223.700;
    // quedan 1.600.000 − 1.223.700 = 376.300 de anticipo abierto.
    const ce = anticipo({ numero: 18, nit: GAS, fecha: "2026-09-24", valor: 1_600_000n, factura: "GC-1410" });
    const fc = factura({ numero: "GC-1410", nit: GAS, fecha: "2026-10-26", total: 1_223_700n });
    const [nc] = cruces(procesarEgresos(entrada([ce, fc])));
    if (!nc) throw new Error("Falta el cruce");
    expect(nc.total).toBe(dePesos(1_223_700n));
    expect(lineasDe(nc)).toEqual([["220505", dePesos(1_223_700n), 0n], ["133005", 0n, dePesos(1_223_700n)]]);
    expect(campoDe(nc, "Saldo que queda")?.valor).toBe("Del anticipo quedan $ 376.300 abiertos");
    expect(nc.explicacion.datos).toMatchObject({ saldo_anticipo: "37630000", saldo_factura: "0" });

    // Con el cruce ya propuesto, lo que queda del anticipo espera otra factura.
    const estados = estadoDeAnticipos([ce, fc, comoExistente(nc)], PARAMETROS);
    expect(estados.get("historia:CE:18")).toMatchObject({ estado: "por_cruzar", saldo: dePesos(376_300n), cruces: [{ factura: "GC-1410", valor: dePesos(1_223_700n) }] });
  });

  it("anticipo menor que la factura: cruza el anticipo entero y la factura queda con su saldo por pagar", () => {
    // AL-1297: total 641.760, sin retención. Anticipo 320.000. Cruza 320.000; de la factura quedan
    // 641.760 − 320.000 = 321.760 por pagar.
    const ce = anticipo({ numero: 19, nit: CARNES, fecha: "2026-09-30", valor: 320_000n, factura: "AL-1297" });
    const fc = factura({ numero: "AL-1297", nit: CARNES, fecha: "2026-10-27", total: 641_760n });
    const [nc] = cruces(procesarEgresos(entrada([ce, fc])));
    if (!nc) throw new Error("Falta el cruce");
    expect(nc.total).toBe(dePesos(320_000n));
    expect(campoDe(nc, "Saldo que queda")?.valor).toBe("De la factura AL-1297 quedan $ 321.760 por pagar");
    expect(nc.explicacion.datos).toMatchObject({ saldo_anticipo: "0", saldo_factura: "32176000" });

    // Un pago posterior de lo que queda cruza con la factura por valor: el cruce ya le bajó el saldo.
    const pagos = procesarEgresos(entrada([ce, fc, comoExistente(nc)], { fuentes: [archivoDePagos([["2026-10-30", "TRF-1", CARNES, "Carnes La Pradera S.A.S.", 321_760n]])] }));
    const ce2 = pagos.propuestas.find((p) => p.tipo_documento === "CE");
    expect(ce2?.explicacion.datos).toMatchObject({ facturas: "cufe-AL-1297", aplicado: "32176000" });
  });

  it("dos facturas candidatas del proveedor y ninguna nombrada: a revisión con las dos, sin cruce", () => {
    const ce = anticipo({ numero: 20, nit: FRIO, fecha: "2026-09-29", valor: 500_000n });
    const a = factura({ numero: "FS-1490", nit: FRIO, fecha: "2026-10-05", total: 480_000n });
    const b = factura({ numero: "FS-1491", nit: FRIO, fecha: "2026-10-09", total: 520_000n });
    const resultado = procesarEgresos(entrada([ce, a, b]));
    expect(cruces(resultado)).toEqual([]);
    expect(resultado.excepciones).toHaveLength(1);
    const x = resultado.excepciones[0];
    expect(x).toMatchObject({ motivo: "anticipo_con_dos_facturas", sede_id: SEDE.id, modulo: "egresos", periodo: "2026-10", fuente_id: null, llave: "anticipo_con_dos_facturas:historia:CE:20" });
    expect(x?.detalle["facturas"]).toContain("FS-1490");
    expect(x?.detalle["facturas"]).toContain("FS-1491");
    expect(x?.siguiente_accion.length).toBeGreaterThan(20);
  });

  it("si una sola de las dos tiene el valor del anticipo, cruza con esa: la más cercana en valor", () => {
    const ce = anticipo({ numero: 21, nit: FRIO, fecha: "2026-09-29", valor: 480_000n });
    const a = factura({ numero: "FS-1490", nit: FRIO, fecha: "2026-10-05", total: 480_000n });
    const b = factura({ numero: "FS-1491", nit: FRIO, fecha: "2026-10-09", total: 520_000n });
    const resultado = procesarEgresos(entrada([ce, a, b]));
    expect(resultado.excepciones).toEqual([]);
    expect(cruces(resultado).map((p) => campoDe(p, "Factura")?.valor)).toEqual(["FS-1490"]);
  });

  it("sin factura del proveedor después del anticipo: no hay cruce y el anticipo espera su factura", () => {
    const ce = anticipo({ numero: 22, nit: FRIO, fecha: "2026-09-29", valor: 619_160n, factura: "FS-1482" });
    // Una factura anterior al anticipo no es la que espera.
    const vieja = factura({ numero: "FS-1400", nit: FRIO, fecha: "2026-09-10", total: 619_160n });
    const resultado = procesarEgresos(entrada([ce, vieja]));
    expect(cruces(resultado)).toEqual([]);
    expect(resultado.excepciones).toEqual([]);
    expect(estadoDeAnticipos([ce, vieja], PARAMETROS).get("historia:CE:22")).toMatchObject({ estado: "esperando", saldo: dePesos(619_160n), cruces: [] });
  });

  it("el cruce no se propone dos veces: con la NC ya propuesta (o confirmada), procesar otra vez no saca nada", () => {
    const ce = anticipo({ numero: 17, nit: FRIO, fecha: "2026-09-29", valor: 619_160n, factura: "FS-1482" });
    const fc = factura({ numero: "FS-1482", nit: FRIO, fecha: "2026-10-25", total: 640_696n, retencion: 21_536n });
    const [nc] = cruces(procesarEgresos(entrada([ce, fc])));
    if (!nc) throw new Error("Falta el cruce");
    for (const estado of ["en_revision", "aprobado", "confirmado"]) {
      const otra = procesarEgresos(entrada([ce, fc, comoExistente(nc, estado)]));
      expect(cruces(otra)).toEqual([]);
      expect(otra.excepciones).toEqual([]);
    }
    expect(estadoDeAnticipos([ce, fc, comoExistente(nc, "confirmado")], PARAMETROS).get("historia:CE:17")).toMatchObject({ estado: "cruzado", saldo: 0n });
    // Descartado, libera la llave y se vuelve a proponer.
    expect(cruces(procesarEgresos(entrada([ce, fc, comoExistente(nc, "descartado")])))).toHaveLength(1);
  });

  it("un anticipo propuesto por el motor (no de la historia) también se cruza", () => {
    const pago = procesarEgresos(entrada([], {
      fuentes: [archivoDePagos([["2026-10-02", "ANT-1", FRIO, "Mantenimiento Frío Seguro S.A.S.", 619_160n]])],
      reglas: [{ id: "regla-anticipo", modulo: "egresos", condicion: { proveedor: FRIO, anticipo: true }, resultado: { cuenta: "133005" }, confirmaciones: 0 }],
    }));
    const ce = pago.propuestas[0];
    if (!ce) throw new Error("Falta el anticipo");
    const fc = factura({ numero: "FS-1482", nit: FRIO, fecha: "2026-10-25", total: 640_696n, retencion: 21_536n });
    const [nc] = cruces(procesarEgresos(entrada([comoExistente(ce, "confirmado"), fc])));
    expect(nc?.total).toBe(dePesos(619_160n));
    expect(nc?.explicacion.datos?.["anticipo"]).toBe(ce.llave_origen);
  });
});

describe("lo que encontró la revisión de R30", () => {
  it("el anticipo que nombra su factura no se cruza con otra del proveedor mientras la suya no llega", () => {
    const ce = anticipo({ numero: 23, nit: CARNES, fecha: "2026-09-30", valor: 320_000n, factura: "AL-1297" });
    const otra = factura({ numero: "AL-1300", nit: CARNES, fecha: "2026-10-12", total: 320_000n });
    const resultado = procesarEgresos(entrada([ce, otra]));
    expect(cruces(resultado)).toEqual([]);
    expect(resultado.excepciones).toEqual([]);
    // Si Compras tiene la suya en «Necesita atención», la pantalla lo dice aunque haya otra.
    expect(estadoDeAnticipos([ce, otra], PARAMETROS, [{ numero: "AL-1297", nit: CARNES, sede_id: SEDE.id }]).get("historia:CE:23")?.estado).toBe("factura_en_atencion");
  });

  it("un cruce devuelto por World Office o reversado deja el anticipo y la factura abiertos otra vez", () => {
    const ce = anticipo({ numero: 17, nit: FRIO, fecha: "2026-09-29", valor: 619_160n, factura: "FS-1482" });
    const fc = factura({ numero: "FS-1482", nit: FRIO, fecha: "2026-10-25", total: 640_696n, retencion: 21_536n });
    const [nc] = cruces(procesarEgresos(entrada([ce, fc])));
    if (!nc) throw new Error("Falta el cruce");
    for (const estado of ["rechazado", "reversado"]) {
      expect(estadoDeAnticipos([ce, fc, comoExistente(nc, estado)], PARAMETROS).get("historia:CE:17")).toMatchObject({ estado: "factura_llego", saldo: dePesos(619_160n) });
    }
  });
});

describe("no proponer un CE que World Office ya tiene (D128, 2e)", () => {
  const fc = factura({ numero: "LP-1042", nit: CARNES, fecha: "2026-10-08", total: 2_000_000n, retencion: 50_000n });
  const pago: Pago = ["2026-10-14", "LP-1042", CARNES, "Carnes La Pradera S.A.S.", 1_950_000n];
  const enWo = (fecha: string, valor: bigint, tercero = CARNES): DocumentoDeWorldOffice => ({ tipo: "CE", numero: "CE-7101", tercero, valor: dePesos(valor), fecha });

  it("mismo tercero, mismo valor y fecha cercana: no se propone; queda «Ya está en World Office» y la factura pagada", () => {
    const resultado = procesarEgresos(entrada([fc], { fuentes: [archivoDePagos([pago])], documentosDeWorldOffice: [enWo("2026-10-15", 1_950_000n)] }));
    expect(resultado.excepciones).toEqual([]);
    expect(resultado.propuestas).toHaveLength(1);
    const doc = resultado.propuestas[0];
    if (!doc) throw new Error("Falta el registro");
    expect(doc).toMatchObject({ tipo_documento: "CE", tercero: CARNES, total: dePesos(1_950_000n) });
    // No sale a World Office: ya lo tiene.
    expect(doc.explicacion.datos).toMatchObject({ ya_en_world_office: "CE-7101", facturas: "cufe-LP-1042", aplicado: "195000000" });
    expect(doc.explicacion.alertas.join(" ")).toContain("Ya está en World Office (CE-7101)");
    // La factura queda pagada: otro pago de ella es «factura ya pagada».
    const otra = procesarEgresos(entrada([fc, comoExistente(doc, "confirmado")], { fuentes: [archivoDePagos([["2026-10-20", "LP-1042", CARNES, "Carnes La Pradera S.A.S.", 1_950_000n]])] }));
    expect(otra.excepciones.map((x) => x.motivo)).toEqual(["factura_ya_pagada"]);
  });

  it("otro tercero, otro valor o una fecha lejana: el CE se propone como siempre", () => {
    for (const ya of [enWo("2026-10-15", 1_950_000n, FRIO), enWo("2026-10-15", 1_900_000n), enWo("2026-10-25", 1_950_000n)]) {
      const [doc] = procesarEgresos(entrada([fc], { fuentes: [archivoDePagos([pago])], documentosDeWorldOffice: [ya] })).propuestas;
      expect(doc?.explicacion.datos?.["ya_en_world_office"]).toBeUndefined();
    }
  });

  it("un CE de World Office que ya tapó un pago de una carga anterior no tapa el de una carga nueva", () => {
    const primera = procesarEgresos(entrada([fc], { fuentes: [archivoDePagos([pago])], documentosDeWorldOffice: [enWo("2026-10-15", 1_950_000n)] }));
    const ya = primera.propuestas[0];
    if (!ya) throw new Error("Falta el registro");
    const fc2 = factura({ numero: "LP-1043", nit: CARNES, fecha: "2026-10-09", total: 2_000_000n, retencion: 50_000n });
    const segunda = procesarEgresos(entrada([fc, fc2, comoExistente(ya)], {
      fuentes: [archivoDePagos([["2026-10-16", "LP-1043", CARNES, "Carnes La Pradera S.A.S.", 1_950_000n]])], documentosDeWorldOffice: [enWo("2026-10-15", 1_950_000n)],
    }));
    expect(segunda.propuestas.map((p) => p.explicacion.datos?.["ya_en_world_office"] ?? null)).toEqual([null]);
  });

  it("un CE de World Office sirve para un solo pago: dos pagos iguales no se tapan con el mismo", () => {
    const fc2 = factura({ numero: "LP-1043", nit: CARNES, fecha: "2026-10-09", total: 2_000_000n, retencion: 50_000n });
    const resultado = procesarEgresos(entrada([fc, fc2], {
      fuentes: [archivoDePagos([pago, ["2026-10-15", "LP-1043", CARNES, "Carnes La Pradera S.A.S.", 1_950_000n]])],
      documentosDeWorldOffice: [enWo("2026-10-15", 1_950_000n)],
    }));
    expect(resultado.propuestas.map((p) => p.explicacion.datos?.["ya_en_world_office"] ?? null)).toEqual(["CE-7101", null]);
  });
});
