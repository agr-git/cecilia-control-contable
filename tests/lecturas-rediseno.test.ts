// R11 · N9 sobre el demo de catorce meses: cada lectura, con la sesión de cada rol, devuelve lo que la sección 6 de
// arquitectura-de-datos.md dice que deja el demo, y nada de otra sede ni de nómina para quien no tiene permiso. El
// tope se lee con la fecha del demo y es coherente mes a mes.
//   ENTORNO=pruebas pnpm vitest run tests/lecturas-rediseno.test.ts
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { selectorDeMeses } from "../nucleo/calendario";
import { abrirBase, type Base } from "../scripts/_base";
import { EMPRESA, entrar, rpc, sedeDe } from "./_sesion";
import { AHORA, HOY, prepararElDemo, volverALaSiembra } from "./_sobre-el-demo";

const conBase = process.env.ENTORNO === "pruebas";
type Fila = { tipo: string; objeto: string; objeto_id: string; sede_id: string | null; detalle: Record<string, unknown> };

describe.skipIf(!conBase)("lecturas del rediseño sobre el demo (R11: N9)", { timeout: 300_000 }, () => {
  let sql: Base;
  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    prepararElDemo();
    sql = abrirBase();
  }, 900_000);
  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    volverALaSiembra();
  }, 300_000);

  it("«Quedan N de 100» es coherente en cada mes: el cupo usado es lo que salió por la cola ese mes, y ninguno pasa de 100", async () => {
    const meses = await sql<{ periodo: string; usados: number; cola: number }[]>`
      select t.periodo, t.usados, (select count(*)::int from cola_salida c where c.empresa_id = t.empresa_id and c.cupo_periodo = t.periodo and not c.cupo_devuelto) as cola
      from tope_wo t where t.empresa_id = ${EMPRESA} order by t.periodo`;
    expect(meses.length).toBeGreaterThanOrEqual(14);
    for (const m of meses) {
      expect(m.usados, m.periodo).toBe(m.cola);
      expect(m.usados, m.periodo).toBeLessThanOrEqual(100);
    }
    const duena = await entrar("duena");
    const noviembre = await rpc<{ periodo: string; usados: number; limite: number }>(duena, "tope_del_mes", { p_hoy: HOY });
    expect(noviembre).toEqual({ periodo: "2026-11", usados: meses.find((m) => m.periodo === "2026-11")?.usados, limite: 100 });
    const octubre = await rpc<{ usados: number }>(duena, "tope_del_mes", { p_hoy: "2026-10-15" });
    expect(octubre.usados).toBe(meses.find((m) => m.periodo === "2026-10")?.usados);
  });

  it("los meses de la empresa van de septiembre de 2025 a octubre de 2026, y el selector los agrupa por trimestre", async () => {
    const meses = await rpc<{ mes: string; sedes: number; sedes_cerradas: number; con_datos: boolean }[]>(await entrar("contador"), "meses_de_la_empresa");
    expect(meses.map((m) => m.mes)).toEqual(["2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"]);
    for (const m of meses.slice(0, 13)) expect(m.sedes_cerradas, m.mes).toBe(3);
    expect(meses.every((m) => m.con_datos)).toBe(true);
    const s = selectorDeMeses(HOY, meses.map((m) => m.mes));
    expect(s.botones.map((b) => b.nota)).toEqual(["en cierre", "en curso", "todavía no empieza"]);
    expect(s.trimestres.map((t) => t.etiqueta)).toEqual(["T1 2026", "T2 2026", "T3 2026"]);
    expect(s.anios.map((a) => a.anio)).toEqual([2025]);
  });

  it("Luz Dary: lo devuelto, el archivo con error y las cajas del 28 de octubre al 9 de noviembre; nada de otra sede", async () => {
    const falta = await rpc<Fila[]>(await entrar("circunvalar"), "te_falta_hoy", { p_hoy: HOY });
    for (const tipo of ["traspaso", "archivo_con_error", "caja_sin_cuadrar", "novedad_con_pregunta"]) expect(falta.some((f) => f.tipo === tipo), tipo).toBe(true);
    expect(falta.every((f) => f.sede_id === null || f.sede_id === sedeDe("Circunvalar"))).toBe(true);
  });

  it("Brayan: la compra por confirmar y la pregunta del contador; no ve lo de Luz Dary", async () => {
    const falta = await rpc<Fila[]>(await entrar("cable"), "te_falta_hoy", { p_hoy: HOY });
    expect(falta.some((f) => f.tipo === "compra_por_confirmar")).toBe(true);
    expect(falta.some((f) => f.tipo === "pregunta")).toBe(true);
    expect(falta.some((f) => f.tipo === "traspaso")).toBe(false);
    expect(falta.every((f) => f.sede_id === null || f.sede_id === sedeDe("Cable"))).toBe(true);
  });

  it("la auxiliar no recibe nada de nómina en sus lecturas; el colaborador no recibe «Te toca a ti» de la dueña", async () => {
    const natalia = await entrar("auxiliar");
    const toca = await rpc<Fila[]>(natalia, "te_toca_a_ti", { p_ahora: AHORA });
    expect(toca.some((f) => f.tipo.startsWith("nomina") || f.detalle.tipo === "devolver_nomina" || f.tipo === "novedad")).toBe(false);
    const brayan = await entrar("cable");
    expect((await rpc<Fila[]>(brayan, "te_toca_a_ti", { p_ahora: AHORA })).some((f) => f.tipo === "nomina_por_autorizar" || f.tipo === "invitacion_vencida")).toBe(false);
    // «Tu día» es de la auxiliar: a un colaborador no le cuenta ni lo de su sede (migración 110; con la 108 le daba 2).
    expect(await rpc<unknown>(brayan, "tu_dia", { p_hoy: HOY })).toBeNull();
  });

  it("la dueña viendo como Brayan no lee lo de la dueña", async () => {
    const enVista = await entrar("duena", (await sql<{ id: string }[]>`select id from perfiles where correo = 'cable@cecilia.test'`)[0]?.id);
    const toca = await rpc<Fila[]>(enVista, "te_toca_a_ti", { p_ahora: AHORA });
    expect(toca.some((f) => f.tipo === "nomina_por_autorizar")).toBe(false);
  });
});
