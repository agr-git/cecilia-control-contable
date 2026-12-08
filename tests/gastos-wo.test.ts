// R33 · Lo que causó la conciliación bancaria de World Office, leído por API: las NC generadas por World Office
// (listarDocContable) y sus asientos (contabilidad/asientos/{documentoId}). Conector falso: sin red ni base.
import { describe, expect, it } from "vitest";
import type { Conector, ResultadoPagina } from "../conector-wo/cliente";
import { gastosCausadosDeWo } from "../lib/gastos-wo";
import { dePesos } from "../nucleo/dinero";

type Fila = Record<string, unknown>;
const pagina = (filas: Fila[], paginas = 1): ResultadoPagina => ({ tipo: "pagina", filas, total: filas.length, paginas });

const asiento = (cuenta: string, centro: string | null, concepto: string, debito: number, credito = 0): Fila => ({
  id: Math.floor(debito + credito), valorDebito: debito, valorCredito: credito, concepto,
  centroCosto: centro === null ? null : { id: 301, codigo: centro, nombre: centro }, cuentaContable: { id: 230, codigo: cuenta, nombre: cuenta },
  terceroExterno: { id: 110, nombreCompleto: "Banco de Prueba S.A." },
});

const NC_CENTRO: Fila = { id: 90001, prefijo: "", numero: 7001, fecha: "2026-10-31", modoGeneracionDocumento: "AUTOMATICO", creadoPor: "CONCILIACION", senAnulado: false, concepto: "Gastos bancarios de octubre de 2026, Centro" };
const NC_CABLE: Fila = { id: 90002, prefijo: "GB", numero: 7002, fecha: "2026-10-31T00:00:00", modoGeneracionDocumento: "AUTOMATICO", creadoPor: "CONCILIACION", senAnulado: false, concepto: "Gastos bancarios de octubre de 2026, Cable" };
const NC_MANUAL: Fila = { ...NC_CENTRO, id: 90003, modoGeneracionDocumento: "MANUAL", creadoPor: "USUARIO" };
const NC_API: Fila = { ...NC_CENTRO, id: 90004, modoGeneracionDocumento: "API", creadoPor: "API", concepto: "[PLT-CC-3] Reverso" };
const NC_ANULADA: Fila = { ...NC_CENTRO, id: 90005, senAnulado: true };
const NC_DE_OTRO_MES: Fila = { ...NC_CENTRO, id: 90006, fecha: "2026-08-31" };
// Generada por World Office, pero no por su conciliación: si creadoPor viene, tiene que decir CONCILIACION.
const NC_DE_OTRO_PROCESO: Fila = { ...NC_CENTRO, id: 90007, creadoPor: "CIERRE" };

const ASIENTOS: Record<number, Fila[]> = {
  90001: [asiento("530505", "CC-01", "CUOTA DE MANEJO 2026-10-31", 19_000), asiento("530505", "CC-01", "GMF 4X1000 2026-10-31", 1_234.56), asiento("111005", "CC-01", "Bancos", 0, 20_234.56)],
  90002: [asiento("530505", null, "COMISION TRANSFERENCIA 2026-10-12", 4_200), asiento("111005", null, "Bancos", 0, 4_200)],
};

function falso(opciones: { filas?: Fila[]; listado?: ResultadoPagina; asientos?: (id: number) => ResultadoPagina } = {}) {
  const pedidos: { listar: unknown[]; asientos: number[] } = { listar: [], asientos: [] };
  const conector = {
    listar: (operacion: string, paginacion: unknown) => {
      pedidos.listar.push({ operacion, paginacion });
      return Promise.resolve(opciones.listado ?? pagina(opciones.filas ?? [NC_CENTRO, NC_CABLE, NC_MANUAL, NC_API, NC_ANULADA, NC_DE_OTRO_MES, NC_DE_OTRO_PROCESO]));
    },
    asientos: (id: number) => {
      pedidos.asientos.push(id);
      return Promise.resolve(opciones.asientos ? opciones.asientos(id) : pagina(ASIENTOS[id] ?? []));
    },
  } as unknown as Conector;
  return { conector, pedidos };
}

describe("R33: lo que causó la conciliación de World Office", () => {
  it("lista las NC del rango de los meses y lee solo los asientos de las que generó la conciliación de World Office, no anuladas", async () => {
    const { conector, pedidos } = falso();
    const leido = await gastosCausadosDeWo(conector, ["2026-10"]);
    expect(leido.ok).toBe(true);
    expect(pedidos.asientos).toEqual([90001, 90002]);
    const [primero] = pedidos.listar as { operacion: string; paginacion: { filtros: { atributo: string; valor?: string; valor2?: string }[] } }[];
    expect(primero?.operacion).toBe("listarDocContable");
    expect(primero?.paginacion.filtros).toEqual(expect.arrayContaining([
      expect.objectContaining({ atributo: "documentoTipo.codigoDocumento", valor: "NC" }),
      expect.objectContaining({ atributo: "fecha", valor: "2026-09-26", valor2: "2026-11-05" }),
    ]));
  });

  it("cada débito es un gasto con su documento, centro de costo, cuenta, concepto y valor en centavos; el crédito al banco no", async () => {
    const leido = await gastosCausadosDeWo(falso().conector, ["2026-10"]);
    if (!leido.ok) throw new Error(leido.mensaje);
    expect(leido.gastos).toEqual([
      { documento: "NC-7001", id_wo: "90001", fecha: "2026-10-31", centro_costo: "CC-01", cuenta: "530505", concepto: "CUOTA DE MANEJO 2026-10-31", valor: dePesos(19_000n) },
      { documento: "NC-7001", id_wo: "90001", fecha: "2026-10-31", centro_costo: "CC-01", cuenta: "530505", concepto: "GMF 4X1000 2026-10-31", valor: 123_456n },
      { documento: "NC-GB-7002", id_wo: "90002", fecha: "2026-10-31", centro_costo: "", cuenta: "530505", concepto: "COMISION TRANSFERENCIA 2026-10-12", valor: dePesos(4_200n) },
    ]);
    for (const g of leido.gastos) expect(typeof g.valor).toBe("bigint");
  });

  it("sin meses no pide nada", async () => {
    const { conector, pedidos } = falso();
    expect(await gastosCausadosDeWo(conector, [])).toEqual({ ok: true, gastos: [] });
    expect(pedidos.listar).toHaveLength(0);
  });

  it("si World Office no deja listar, lo dice en español y no inventa gastos", async () => {
    const { conector } = falso({ listado: { tipo: "incierto", causa: "red", http: null } });
    const leido = await gastosCausadosDeWo(conector, ["2026-10"]);
    expect(leido.ok).toBe(false);
    if (leido.ok) return;
    expect(leido.mensaje).toMatch(/^World Office no dejó leer lo que causó su conciliación del extracto: /);
  });

  it("si World Office no deja leer los asientos de un documento, tampoco hay gastos a medias", async () => {
    const { conector } = falso({ asientos: (id) => (id === 90002 ? { tipo: "sin_autorizacion", http: 401 } : pagina(ASIENTOS[id] ?? [])) });
    const leido = await gastosCausadosDeWo(conector, ["2026-10"]);
    expect(leido.ok).toBe(false);
    if (leido.ok) return;
    expect(leido.mensaje).toMatch(/^World Office no dejó leer lo que causó su conciliación del extracto: .*NC-GB-7002/);
  });

  it("recorre las páginas del listado hasta la última", async () => {
    let llamadas = 0;
    const conector = {
      listar: () => {
        llamadas += 1;
        return Promise.resolve(llamadas === 1 ? pagina([NC_CENTRO], 2) : pagina([NC_CABLE], 2));
      },
      asientos: (id: number) => Promise.resolve(pagina(ASIENTOS[id] ?? [])),
    } as unknown as Conector;
    const leido = await gastosCausadosDeWo(conector, ["2026-10"]);
    expect(llamadas).toBe(2);
    expect(leido.ok && leido.gastos.map((g) => g.id_wo)).toEqual(["90001", "90001", "90002"]);
  });
});
