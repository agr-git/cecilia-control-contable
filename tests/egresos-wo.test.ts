// R30 · Sin base: el cruce del anticipo sale a World Office como NC por crearDocContable, con la marca de su llave; el
// egreso que World Office ya tiene no sale (ni cola ni cupo); y la lectura de los CE de World Office (listarDocContable,
// tipo CE) contra el doble trae el que el contador registró a mano y deja fuera lo que envió la plataforma.
import { describe, expect, it } from "vitest";
import { armarSalida, SinCambiosEnWo } from "../conector-wo/cuerpos";
import { dePesos } from "../nucleo/dinero";
import { egresoDeWoDe, egresosDeWo } from "../lib/egresos-wo";
import { EGRESO_YA_EN_WO } from "../simulador/bancos";
import { generarMes } from "../simulador/index";
import { CATALOGO_DE_PRUEBA, egreso, IDS, montar, SEDE } from "./_doble";

describe("el cruce del anticipo hacia World Office", () => {
  it("una nota de contabilidad (CC) de egresos sale como NC por crearDocContable, con la marca de la llave en el concepto", () => {
    const cruce = egreso({
      tipo_documento: "CC", numero: 7, concepto: "Factura FS-1482 · Mantenimiento Frío Seguro S.A.S.",
      lineas: [
        { cuenta: "220505", tercero: "900100004", centro_costo: "CC-01", descripcion: "Cruce del anticipo", debito: dePesos(619_160n), credito: 0n },
        { cuenta: "143505", tercero: "900100004", centro_costo: "CC-01", descripcion: "Anticipo aplicado", debito: 0n, credito: dePesos(619_160n) },
      ],
    });
    const salida = armarSalida(cruce, SEDE, IDS);
    expect(salida).toMatchObject({ operacion: "crearDocContable", codigoDocumento: "NC", marca: "[PLT-CC-7]" });
    expect(salida.cuerpo).toMatchObject({ documentoTipo: "NC", concepto: "[PLT-CC-7] Factura FS-1482 · Mantenimiento Frío Seguro S.A.S." });
    // El asiento de la especificación no tiene documento cruce (D130): no se inventa un campo.
    const asientos = (salida.cuerpo as { asientos: Record<string, unknown>[] }).asientos;
    for (const a of asientos) expect(Object.keys(a).some((k) => /cruce/i.test(k))).toBe(false);
  });

  it("un egreso que World Office ya tiene no arma cuerpo: queda en World Office sin cola ni cupo", () => {
    const doc = egreso({ datos: { ya_en_world_office: "CE-7101", id_wo_existente: "91001", facturas: "wo:1", aplicado: "39662000" } });
    let error: unknown;
    try {
      armarSalida(doc, SEDE, IDS);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(SinCambiosEnWo);
    expect((error as SinCambiosEnWo).idWo).toBe("91001");
    expect((error as Error).message).toContain("CE-7101");
  });
});

describe("leer los CE que World Office ya tiene", () => {
  const terceros = new Map([["101", "900100004"], ["102", "900100001"]]);

  it("traduce una fila del listado: número, tercero por identificación, valor en centavos y fecha", () => {
    expect(egresoDeWoDe({ id: 91001, prefijo: "", numero: 7101, fecha: "2026-10-15", idTerceroExterno: 102, valorTotal: 1950000.5, concepto: "Pago de la factura LP-1042", modoGeneracionDocumento: "MANUAL" }, terceros))
      .toEqual({ tipo: "CE", numero: "CE-7101", id_wo: "91001", tercero: "900100001", valor: 195_000_050n, fecha: "2026-10-15" });
  });

  it("deja fuera lo que envió la plataforma (marca en el concepto o modo API), lo anulado y el tercero que no conoce", () => {
    const base = { id: 1, prefijo: "", numero: 1, fecha: "2026-10-15", idTerceroExterno: 102, valorTotal: 100 };
    expect(egresoDeWoDe({ ...base, concepto: "[PLT-CE-3] Pago LP-1042", modoGeneracionDocumento: "MANUAL" }, terceros)).toBeNull();
    expect(egresoDeWoDe({ ...base, concepto: "Pago", modoGeneracionDocumento: "API" }, terceros)).toBeNull();
    expect(egresoDeWoDe({ ...base, concepto: "Pago", senAnulado: true }, terceros)).toBeNull();
    expect(egresoDeWoDe({ ...base, concepto: "Pago", idTerceroExterno: 999 }, terceros)).toBeNull();
  });

  it("contra el doble con el mes sembrado: lista el CE que el contador registró a mano en Cable, no los gastos bancarios (NC)", async () => {
    const mes = generarMes();
    const [ya] = mes.doble.egresosEnWo;
    expect(ya).toMatchObject({ id: EGRESO_YA_EN_WO.id, tipo: "CE", sede: "cable", modo: "MANUAL" });
    const catalogo = {
      ...CATALOGO_DE_PRUEBA,
      terceros: mes.doble.terceros.map((t) => ({ id: t.id, identificacion: t.codigo, nombre: t.nombre })),
      contablesCausados: [...mes.doble.contablesCausados, ...mes.doble.egresosEnWo],
    };
    const { conector } = montar({ catalogo });
    const espejo = new Map(mes.doble.terceros.map((t) => [String(t.id), t.codigo]));
    const leidos = await egresosDeWo(conector, espejo, ["2026-10"]);
    expect(leidos.ok).toBe(true);
    if (!leidos.ok) return;
    expect(leidos.egresos).toHaveLength(1);
    // Es el primer pago del archivo de Cable que nombra su factura, registrado al día siguiente.
    const pagos = String(mes.tablas.fuentes.find((f) => f.tipo === "pagos" && f.sede_id === mes.tablas.sedes.find((s) => s.nombre === "Cable")?.id)?.contenido ?? "");
    const fila = pagos.trim().split("\n").slice(1).map((l) => l.split(",")).find(([, , ref = ""]) => ref !== "" && !/^(TRF|ANTICIPO|LM)-/.test(ref));
    expect(leidos.egresos[0]).toMatchObject({ numero: "CE-7101", tercero: fila?.[3], valor: dePesos(BigInt(fila?.[5] ?? "0")) });
  });
});
