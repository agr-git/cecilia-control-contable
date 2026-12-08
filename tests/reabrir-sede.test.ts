// R19 (S25): reabrir una sede reabre, con un motivo, cada parte cerrada del cierre de ese mes. Sin base: un cliente
// simulado que responde la lectura de periodos y anota las llamadas a ciclo_reabrir_periodo.
//   pnpm vitest run tests/reabrir-sede.test.ts
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { reabrirSede } from "../lib/cierre";
import { MODULOS_DEL_CIERRE } from "../nucleo/cierre";

const SEDE = "11111111-1111-4111-8111-111111111111";

function clienteSimulado(periodos: { modulo: string; estado: string }[], fallaEn?: string) {
  const llamadas: { funcion: string; args: Record<string, unknown> }[] = [];
  const cliente = {
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => Promise.resolve({ data: periodos, error: null }),
        }),
      }),
    }),
    rpc: (funcion: string, args: Record<string, unknown>) => {
      llamadas.push({ funcion, args });
      if (fallaEn && args.p_modulo === fallaEn) return Promise.resolve({ data: null, error: { message: "Algo falló en la base." } });
      return Promise.resolve({ data: null, error: null });
    },
  };
  return { cliente: cliente as unknown as SupabaseClient, llamadas };
}

describe("reabrirSede", () => {
  it("sin motivo no llama a la base", async () => {
    const { cliente, llamadas } = clienteSimulado([{ modulo: "compras", estado: "cerrado" }]);
    const r = await reabrirSede(cliente, SEDE, "2026-10", "   ");
    expect(r).toEqual({ ok: false, mensaje: "Escribe por qué la reabres." });
    expect(llamadas).toHaveLength(0);
  });

  it("reabre solo las partes cerradas del cierre, con el motivo", async () => {
    const { cliente, llamadas } = clienteSimulado([
      { modulo: "compras", estado: "cerrado" },
      { modulo: "conciliacion", estado: "abierto" },
      { modulo: "nomina", estado: "cerrado" },
      { modulo: "impuestos", estado: "cerrado" },
      { modulo: "planeacion", estado: "cerrado" },
      { modulo: "egresos", estado: "cerrado" },
    ]);
    const r = await reabrirSede(cliente, SEDE, "2026-10", "Falta una factura");
    expect(r).toEqual({ ok: true, reabiertos: 3 });
    expect(llamadas.every((l) => l.funcion === "ciclo_reabrir_periodo")).toBe(true);
    expect(llamadas.map((l) => l.args.p_modulo)).toEqual(["compras", "nomina", "impuestos"]);
    expect(llamadas.every((l) => MODULOS_DEL_CIERRE.includes(l.args.p_modulo as never))).toBe(true);
    expect(llamadas[0]?.args).toEqual({ p_sede: SEDE, p_modulo: "compras", p_mes: "2026-10", p_motivo: "Falta una factura" });
  });

  it("si ninguna parte está cerrada, lo dice", async () => {
    const { cliente, llamadas } = clienteSimulado([{ modulo: "compras", estado: "abierto" }, { modulo: "planeacion", estado: "cerrado" }]);
    const r = await reabrirSede(cliente, SEDE, "2026-10", "Falta una factura");
    expect(r).toEqual({ ok: false, mensaje: "Ese mes no está cerrado." });
    expect(llamadas).toHaveLength(0);
  });

  it("si falla a mitad, dice cuántas se reabrieron", async () => {
    const { cliente } = clienteSimulado(MODULOS_DEL_CIERRE.map((modulo) => ({ modulo, estado: "cerrado" })), "inventarios");
    const r = await reabrirSede(cliente, SEDE, "2026-10", "Falta una factura");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.mensaje).toMatch(/^Se reabrieron 2 de 5 partes del mes; la siguiente no: /);
  });
});
