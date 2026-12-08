// R5 · Motor de soportes que no son factura electrónica (tasks/r5-soportes-no-electronicos.md). Función pura: recibe
// los soportes ya completos y con su tratamiento, las sedes, el catálogo, los parámetros, lo ya propuesto, los
// periodos cerrados y el día; propone documentos soporte por proveedor y semana, y notas de contabilidad por sede y
// semana. No lee nada, no tiene reloj (el día llega como dato) y no llama al modelo.
import { describe, expect, it } from "vitest";
import type { SoporteEntrada } from "../../nucleo/soportes/tipos";
import type { CatalogoEntrada, DocumentoExistente, ParametroEntrada, SedeEntrada } from "../tipos";
import { cierreDeSemana, llaveDeSoportes, procesarSoportes, semanaDe, type EntradaSoportes } from "./motor";

const CENTRO = "11111111-1111-4111-8111-111111111111";
const CABLE = "22222222-2222-4222-8222-222222222222";
const SEDES: SedeEntrada[] = [
  { id: CENTRO, nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" },
  { id: CABLE, nombre: "Cable", centro_costo_wo: "CC-02", bodega_wo: "BOD-02", codigo_municipio: "17001" },
];
const parametro = (clave: string, valor: string, unidad = "texto"): ParametroEntrada => ({ clave, valor, unidad, vigente_desde: "2026-01-01", estado: "supuesto" });
const PARAMETROS: ParametroEntrada[] = [
  parametro("soportes.cuenta_caja_menor", "110510", "cuenta"),
  parametro("soportes.cuenta_por_pagar", "233595", "cuenta"),
  parametro("soportes.cuenta_proveedores", "220505", "cuenta"),
  parametro("soportes.codigo_documento_soporte", "DS"),
  parametro("tercero.empresa", "900999001"),
];
const CATALOGO: CatalogoEntrada[] = [
  { tipo: "tercero", codigo: "10203040", nombre: "Jaime Ríos (mantenimiento)", datos: { no_obligado_a_facturar: true } },
  { tipo: "tercero", codigo: "800123456", nombre: "Papelería El Lápiz" },
  { tipo: "cuenta", codigo: "519530", nombre: "Útiles, papelería y fotocopias" },
  { tipo: "cuenta", codigo: "514525", nombre: "Mantenimiento y reparaciones" },
];

let n = 0;
const soporte = (cambios: Partial<SoporteEntrada> = {}): SoporteEntrada => {
  n += 1;
  return {
    id: `s-${String(n).padStart(3, "0")}`, sede_id: CENTRO, fecha: "2026-10-06", proveedor: "800123456", proveedor_nombre: "Papelería El Lápiz",
    valor: "2380000", concepto: "Papel y lapiceros", caja_menor: true, tratamiento: "nota_contabilidad", cuenta: "519530", no_deducible: false,
    huella: `huella-${n}`, numero: "", llave_documento: null, cargado_en: "2026-10-06T15:00:00Z", ...cambios,
  };
};
const entrada = (soportes: SoporteEntrada[], cambios: Partial<EntradaSoportes> = {}): EntradaSoportes => ({
  soportes, sedes: SEDES, catalogo: CATALOGO, parametros: PARAMETROS, existentes: [], periodosCerrados: [], hoy: "2026-10-20", ...cambios,
});
const suma = (valores: bigint[]): bigint => valores.reduce((a, b) => a + b, 0n);

describe("la semana", () => {
  it("va de lunes a domingo; se cierra el domingo, en hora de Bogotá, o el último día del mes si cae antes", () => {
    expect(semanaDe("2026-10-06")).toBe("2026-10-05");
    expect(semanaDe("2026-10-11")).toBe("2026-10-05");
    expect(semanaDe("2026-10-12")).toBe("2026-10-12");
    expect(cierreDeSemana("2026-10-06")).toBe("2026-10-11");
    // La semana del 26 de octubre al 1 de noviembre se parte en dos: octubre cierra el 31.
    expect(cierreDeSemana("2026-10-28")).toBe("2026-10-31");
    expect(cierreDeSemana("2026-11-01")).toBe("2026-11-01");
    expect(semanaDe("2026-11-01")).toBe("2026-10-26");
  });
});

describe("casos dorados", () => {
  it("tres recibos de caja menor de Centro en una semana dan una NC con tres asientos que cuadran", () => {
    const recibos = [
      soporte({ fecha: "2026-10-05", valor: "2380000" }),
      soporte({ fecha: "2026-10-07", valor: "1250000", proveedor: "", proveedor_nombre: "Tienda de la esquina", concepto: "Bolsas de basura", cuenta: "519530" }),
      soporte({ fecha: "2026-10-09", valor: "4500000", concepto: "Domicilio de mensajería", cuenta: "519530", no_deducible: true }),
    ];
    const r = procesarSoportes(entrada(recibos));
    expect(r.excepciones).toEqual([]);
    expect(r.propuestas).toHaveLength(1);
    const nc = r.propuestas[0]!;
    expect(nc).toMatchObject({ sede_id: CENTRO, modulo: "compras", tipo_documento: "CC", clase: "contable", periodo: "2026-10", fecha: "2026-10-11", tercero: "900999001" });
    expect(nc.llave_origen).toBe(llaveDeSoportes("nota_contabilidad", { sede: CENTRO, proveedor: "", fecha: "2026-10-05" }));
    // Un asiento por soporte: el gasto al débito y la caja menor al crédito, cada uno cuadrado.
    expect(nc.lineas).toHaveLength(6);
    for (let k = 0; k < 3; k += 1) {
      const [debito, credito] = [nc.lineas[2 * k]!, nc.lineas[2 * k + 1]!];
      expect(debito.debito).toBe(credito.credito);
      expect(debito.credito).toBe(0n);
      expect(credito.cuenta).toBe("110510");
      expect(debito.centro_costo).toBe("CC-01");
    }
    expect(suma(nc.lineas.map((l) => l.debito))).toBe(suma(nc.lineas.map((l) => l.credito)));
    expect(nc.total).toBe(8130000n);
    // El no deducible lo dice en el renglón, para que llegue al concepto.
    expect(nc.lineas[4]!.descripcion).toMatch(/no deducible/i);
    expect(r.asignaciones.map((a) => a.soporte_id).sort()).toEqual(recibos.map((s) => s.id).sort());
  });

  it("dos compras al mismo no obligado en la semana dan un documento soporte con dos renglones", () => {
    const compras = [
      soporte({ sede_id: CABLE, fecha: "2026-10-06", proveedor: "10203040", proveedor_nombre: "Jaime Ríos", valor: "18000000", concepto: "Mantenimiento de la campana", caja_menor: false, tratamiento: "documento_soporte", cuenta: "514525" }),
      soporte({ sede_id: CABLE, fecha: "2026-10-08", proveedor: "10203040", proveedor_nombre: "Jaime Ríos", valor: "6000000", concepto: "Cambio de filtro", caja_menor: false, tratamiento: "documento_soporte", cuenta: "514525" }),
    ];
    const r = procesarSoportes(entrada(compras));
    expect(r.excepciones).toEqual([]);
    expect(r.propuestas).toHaveLength(1);
    const ds = r.propuestas[0]!;
    expect(ds).toMatchObject({ sede_id: CABLE, tipo_documento: "DS", tercero: "10203040", fecha: "2026-10-11", periodo: "2026-10" });
    // Dos renglones de gasto y el proveedor por el total.
    expect(ds.lineas.filter((l) => l.debito > 0n)).toHaveLength(2);
    expect(ds.lineas.filter((l) => l.credito > 0n)).toEqual([expect.objectContaining({ cuenta: "220505", tercero: "10203040", credito: 24000000n })]);
    expect(ds.explicacion.datos?.codigo_wo).toBe("DS");
    expect(ds.explicacion.campos).toEqual(expect.arrayContaining([expect.objectContaining({ campo: "Cupo de World Office", valor: "1 documento" })]));
  });

  it("un soporte de la semana en curso no se propone: espera al cierre del domingo", () => {
    const enCurso = soporte({ fecha: "2026-10-19" });
    const r = procesarSoportes(entrada([enCurso], { hoy: "2026-10-20" }));
    expect(r.propuestas).toEqual([]);
    expect(r.excepciones).toEqual([]);
    expect(r.esperan).toEqual([{ soporte_id: enCurso.id, hasta: "2026-10-25" }]);
    // El lunes siguiente ya sale.
    expect(procesarSoportes(entrada([enCurso], { hoy: "2026-10-26" })).propuestas).toHaveLength(1);
    // El domingo mismo todavía no: la semana cierra al terminar el domingo.
    expect(procesarSoportes(entrada([enCurso], { hoy: "2026-10-25" })).propuestas).toEqual([]);
  });

  it("un documento soporte por proveedor: dos no obligados en la misma semana dan dos documentos", () => {
    const r = procesarSoportes(entrada([
      soporte({ sede_id: CABLE, proveedor: "10203040", tratamiento: "documento_soporte", caja_menor: false, cuenta: "514525" }),
      soporte({ sede_id: CABLE, proveedor: "70111222", proveedor_nombre: "Luz Marina", tratamiento: "documento_soporte", caja_menor: false, cuenta: "514525" }),
    ]));
    expect(r.propuestas.map((p) => p.tercero).sort()).toEqual(["10203040", "70111222"]);
  });

  it("caja menor y gasto con recibo de la misma sede y semana van en la misma NC; la contrapartida cambia", () => {
    const r = procesarSoportes(entrada([soporte(), soporte({ caja_menor: false, valor: "9000000", concepto: "Arreglo de la puerta", cuenta: "514525" })]));
    expect(r.propuestas).toHaveLength(1);
    expect(r.propuestas[0]!.lineas.filter((l) => l.credito > 0n).map((l) => l.cuenta)).toEqual(["110510", "233595"]);
  });
});

describe("lo ya propuesto y lo que llega tarde", () => {
  it("lo que ya quedó en su documento no se propone otra vez", () => {
    const s = soporte();
    const llave = llaveDeSoportes("nota_contabilidad", { sede: CENTRO, proveedor: "", fecha: s.fecha });
    const existentes: DocumentoExistente[] = [{ llave_origen: llave, estado: "confirmado", tipo_documento: "CC", explicacion: {} }];
    const r = procesarSoportes(entrada([{ ...s, llave_documento: llave }], { existentes }));
    expect(r.propuestas).toEqual([]);
    expect(r.asignaciones).toEqual([]);
  });

  it("un soporte que llega después de enviada su semana va a la semana siguiente, con la nota «llegó tarde»", () => {
    const viejo = soporte({ fecha: "2026-10-06" });
    const llave = llaveDeSoportes("nota_contabilidad", { sede: CENTRO, proveedor: "", fecha: "2026-10-06" });
    const existentes: DocumentoExistente[] = [{ llave_origen: llave, estado: "confirmado", tipo_documento: "CC", explicacion: {} }];
    const r = procesarSoportes(entrada([viejo], { existentes, hoy: "2026-10-20" }));
    expect(r.propuestas).toHaveLength(1);
    const nc = r.propuestas[0]!;
    expect(nc.llave_origen).toBe(llaveDeSoportes("nota_contabilidad", { sede: CENTRO, proveedor: "", fecha: "2026-10-12" }));
    expect(nc.fecha).toBe("2026-10-18");
    expect(nc.explicacion.alertas.join(" ")).toMatch(/llegó tarde/i);
    expect(r.asignaciones).toEqual([{ soporte_id: viejo.id, llave: nc.llave_origen, tarde: true }]);
  });

  it("si su documento se descartó, el soporte vuelve a su propia semana", () => {
    const s = soporte();
    const llave = llaveDeSoportes("nota_contabilidad", { sede: CENTRO, proveedor: "", fecha: s.fecha });
    const r = procesarSoportes(entrada([{ ...s, llave_documento: llave }], { existentes: [] }));
    expect(r.propuestas.map((p) => p.llave_origen)).toEqual([llave]);
  });
});

describe("excepciones de lista cerrada, cada una con su motivo y su siguiente acción", () => {
  const motivoDe = (s: SoporteEntrada, cambios: Partial<EntradaSoportes> = {}) => {
    const r = procesarSoportes(entrada([s], cambios));
    expect(r.propuestas).toEqual([]);
    expect(r.excepciones).toHaveLength(1);
    const x = r.excepciones[0]!;
    expect(x.siguiente_accion.length).toBeGreaterThan(20);
    expect(x.modulo).toBe("compras");
    expect(x.detalle.soporte).toBe(s.id);
    return x.motivo;
  };

  it("soporte sin datos: sin fecha o sin concepto", () => {
    expect(motivoDe(soporte({ fecha: "" }))).toBe("soporte_sin_datos");
    expect(motivoDe(soporte({ concepto: " " }))).toBe("soporte_sin_datos");
  });

  it("proveedor sin identificación, en un documento soporte", () => {
    expect(motivoDe(soporte({ tratamiento: "documento_soporte", proveedor: "", caja_menor: false }))).toBe("proveedor_sin_identificacion");
  });

  it("valor ilegible o en cero", () => {
    expect(motivoDe(soporte({ valor: "0" }))).toBe("valor_ilegible");
    expect(motivoDe(soporte({ valor: "doce mil" }))).toBe("valor_ilegible");
  });

  it("soporte repetido: misma huella, o mismo proveedor, fecha y valor; el primero sigue", () => {
    const primero = soporte({ huella: "igual", cargado_en: "2026-10-06T10:00:00Z" });
    const segundo = soporte({ huella: "igual", cargado_en: "2026-10-06T11:00:00Z", concepto: "Otro" });
    const r = procesarSoportes(entrada([segundo, primero]));
    expect(r.propuestas).toHaveLength(1);
    expect(r.propuestas[0]!.lineas).toHaveLength(2);
    expect(r.excepciones.map((x) => [x.motivo, x.detalle.soporte])).toEqual([["soporte_repetido", segundo.id]]);
    const otro = procesarSoportes(entrada([soporte({ cargado_en: "2026-10-06T10:00:00Z" }), soporte({ cargado_en: "2026-10-06T12:00:00Z" })]));
    expect(otro.excepciones.map((x) => x.motivo)).toEqual(["soporte_repetido"]);
  });

  it("soporte de un periodo cerrado", () => {
    expect(motivoDe(soporte({ fecha: "2026-09-29" }), { periodosCerrados: [{ sede_id: CENTRO, mes: "2026-09" }] })).toBe("soporte_periodo_cerrado");
  });

  it("sin cuenta de regla, de historial ni del contador, la nota de contabilidad no se arma", () => {
    expect(motivoDe(soporte({ cuenta: null }))).toBe("sin_regla");
  });

  it("la llave de cada excepción no cambia al reprocesar, para no abrirla dos veces", () => {
    const s = soporte({ valor: "0" });
    expect(procesarSoportes(entrada([s])).excepciones[0]!.llave).toBe(procesarSoportes(entrada([s])).excepciones[0]!.llave);
  });
});

describe("pureza", () => {
  it("la misma entrada da la misma salida, sin importar el orden de los soportes", () => {
    const lista = [soporte({ fecha: "2026-10-05" }), soporte({ fecha: "2026-10-07", valor: "100000", huella: "x1" }), soporte({ sede_id: CABLE, fecha: "2026-10-08", valor: "990000", huella: "x2" })];
    const a = procesarSoportes(entrada(lista));
    const b = procesarSoportes(entrada([...lista].reverse()));
    expect(JSON.stringify(b, (_, v: unknown) => (typeof v === "bigint" ? v.toString() : v))).toBe(JSON.stringify(a, (_, v: unknown) => (typeof v === "bigint" ? v.toString() : v)));
  });
});
