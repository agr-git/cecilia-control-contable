// R38 · Las prestaciones de la historia del demo, contra la base de pruebas. La historia sembrada (14 meses, la carga
// `pnpm demo`, no `pnpm sembrar`) no se reescribe: su prima, sus intereses y sus cesantías los liquida el motor al leer,
// por persona y contra lo que provisionó cada comprobante mensual (datos.personas). El contador inicia sesión con la
// llave pública, como el navegador. Solo lee: corre sobre la base que deja `ENTORNO=pruebas pnpm demo`; sobre otra
// base salta y lo dice (#55).
//   ENTORNO=pruebas pnpm vitest run tests/prestaciones.test.ts
// Va en su propio archivo y no en tests/nomina-impuestos.test.ts (como decía la tarea), porque esa parte del mes recién
// sembrado, que no tiene la historia.
import type { SupabaseClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { leerPrestaciones } from "../lib/prestaciones";
import { abrirBase, type Base } from "../scripts/_base";
import { entrar } from "../scripts/_demo";
import { generarMes } from "../simulador/index";

const conBase = process.env.ENTORNO === "pruebas";

describe.skipIf(!conBase)("las prestaciones de la historia del demo (R38, hecho cuando 1)", () => {
  const mes = generarMes();
  const CENTRO = String(mes.tablas.sedes.find((s) => s.nombre === "Centro")?.id ?? "");
  let sql: Base;
  let contador: SupabaseClient;
  let hayDemo = false;

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [historia] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${mes.empresaId} and modulo = 'nomina' and periodo = '2026-06'`;
    // #55: sobre la base recién sembrada (A02) salta con su razón, como las demás pruebas que piden el demo.
    hayDemo = (historia?.n ?? 0) > 0;
    if (hayDemo) contador = await entrar("contador@cecilia.test");
  }, 120_000);
  afterAll(async () => {
    await sql?.end();
  });
  // R38: la historia sembrada no se reescribe; su prima, sus intereses y sus cesantías los liquida el motor al leer,
  // por persona y contra lo que provisionó cada comprobante mensual (datos.personas). Solo lee.
  it("R38: diciembre de 2025 y junio de 2026 traen su prima; enero, los intereses; febrero, las cesantías", async (contexto) => {
    if (!hayDemo) contexto.skip("Corre sobre `ENTORNO=pruebas pnpm demo`: la base no tiene la historia (la nómina de junio de 2026).");
    const centro = [{ id: CENTRO, nombre: "Centro" }];
    const leer = async (m: string) => {
      const r = await leerPrestaciones(contador, m, centro);
      if (!r.ok) throw new Error(`no se pudieron leer las prestaciones de ${m}`);
      return r;
    };
    const cuadra = (doc: { lineas: { debito: bigint; credito: bigint }[] } | null | undefined): boolean =>
      Boolean(doc) && doc!.lineas.reduce((s, l) => s + l.debito, 0n) === doc!.lineas.reduce((s, l) => s + l.credito, 0n);

    const junio = await leer("2026-06");
    expect(junio.tocan).toEqual(["prima"]);
    expect(junio.sedes[0]?.falta).toBeNull();
    const prima = junio.sedes[0]?.prestaciones[0];
    expect(prima?.liquidacion.sinDatos).toEqual([]);
    expect(prima?.liquidacion.personas.length).toBeGreaterThanOrEqual(12);
    for (const x of prima?.liquidacion.personas ?? []) {
      expect(x.dias).toBe(18_000n);
      expect(x.valor).toBeGreaterThan(0n);
      expect(x.provisionado).toBeGreaterThan(0n);
      expect(x.diferencia).toBe(x.valor - x.provisionado);
    }
    // El administrador gana más de dos mínimos: su base es el sueldo más su parte de las extras, y la prima, la mitad.
    const admin = prima?.liquidacion.personas[0];
    expect(admin?.base).toBeGreaterThanOrEqual(420_000_000n);
    const doble = (admin?.valor ?? 0n) * 2n - (admin?.base ?? 0n);
    expect(doble >= -200n && doble <= 200n).toBe(true); // al peso, cada uno redondeado una vez
    expect(prima?.propuesta?.llave_origen).toMatch(/^prestaciones:prima:CC-\d+:2026-06$/);
    expect(cuadra(prima?.propuesta)).toBe(true);
    expect(prima?.propuesta?.lineas.filter((l) => l.cuenta === "252005").length).toBe(prima?.liquidacion.personas.length);
    expect(prima?.guardado).toBeNull(); // la historia no tiene el documento: se pagó de una vez desde el banco

    const diciembre = await leer("2025-12");
    expect(diciembre.tocan).toEqual(["prima"]);
    expect(diciembre.sedes[0]?.falta).toBeNull();
    expect(diciembre.sedes[0]?.prestaciones[0]?.liquidacion.sinDatos).toEqual(["2025-07", "2025-08"]);
    expect(diciembre.sedes[0]?.prestaciones[0]?.alertas[0]).toContain("2025-07 y 2025-08");

    const enero = await leer("2026-01");
    expect(enero.tocan).toEqual(["intereses"]);
    const intereses = enero.sedes[0]?.prestaciones[0];
    expect(intereses?.liquidacion.provisionado).toBe(0n); // el comprobante de la historia no provisiona intereses
    expect(intereses?.liquidacion.total).toBeGreaterThan(0n);
    expect(intereses?.propuesta?.lineas.find((l) => l.cuenta === "510533")?.debito).toBe(intereses?.liquidacion.total);

    const febrero = await leer("2026-02");
    expect(febrero.tocan).toEqual(["cesantias"]);
    const cesantias = febrero.sedes[0]?.prestaciones[0];
    expect(cesantias?.liquidacion.meses[0]).toBe("2025-01");
    expect(cesantias?.liquidacion.sinDatos).toHaveLength(8);
    expect(cuadra(cesantias?.propuesta)).toBe(true);
    expect(cesantias?.propuesta?.lineas.some((l) => l.cuenta === "251010")).toBe(true);

    // Octubre no es mes de prestaciones.
    expect((await leer("2026-10")).tocan).toEqual([]);
  }, 60_000);
});
