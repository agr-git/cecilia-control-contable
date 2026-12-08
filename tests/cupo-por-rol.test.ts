// D155 (A) · La proyección del cupo de `/salida` («Si sale todo lo de este mes, quedan N de 100») es la de la empresa,
// no la de lo que cada rol lee: la cuenta la base (`cupo_por_salir`, migración 145), por sede y estado, sin devolver
// filas. Sobre la base sembrada: el contador procesa la nómina y los inventarios de octubre; la dueña, el contador y la
// auxiliar ven el mismo número, aunque la auxiliar no lea la nómina, y ese número es el que da la función pura
// (nucleo/cupo.ts) sobre todo lo que lee la dueña. La auxiliar sigue sin leer la nómina. Un colaborador no la llama.
// Cada usuario inicia sesión con la llave pública, como el navegador: todo pasa por la seguridad por fila.
// Necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/cupo-por-rol.test.ts
import { config } from "dotenv";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { leerProyeccionDelCupo } from "../lib/cupo";
import { procesarModulo } from "../lib/procesar";
import { proyeccionDelCupo } from "../nucleo/cupo";
import { abrirBase, type Base } from "../scripts/_base";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";
import { EMPRESA, entrar, MES } from "./_sesion";

const conBase = process.env.ENTORNO === "pruebas";

describe.skipIf(!conBase)("D155: la proyección del cupo es la misma para todos los roles que ven /salida", () => {
  const sedes = MES.tablas.sedes.map((s) => ({ id: String(s.id), nombre: String(s.nombre) }));
  let sql: Base;
  let duena: SupabaseClient;
  let contador: SupabaseClient;
  let auxiliar: SupabaseClient;
  let colaborador: SupabaseClient;
  let inicio = "";
  let antes: Record<string, number> = {};

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${EMPRESA}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Esta prueba parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteosDeLaEmpresa(sql, EMPRESA);
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    [duena, contador, auxiliar, colaborador] = await Promise.all([entrar("duena"), entrar("contador"), entrar("auxiliar"), entrar("cable")]);
    expect((await procesarModulo(contador, "nomina")).ok).toBe(true);
    expect((await procesarModulo(contador, "inventarios")).ok).toBe(true);
  }, 180_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      await limpiarDesde(sql, EMPRESA, inicio);
      if (inicio) expect(await conteosDeLaEmpresa(sql, EMPRESA)).toEqual(antes);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  it("la auxiliar no lee la nómina en revisión, pero ve el mismo número que la dueña y el contador", async () => {
    const nomina = async (cliente: SupabaseClient) => (await cliente.from("documentos").select("id").eq("modulo", "nomina").eq("estado", "en_revision")).data?.length ?? 0;
    expect(await nomina(duena)).toBeGreaterThan(0);
    expect(await nomina(auxiliar)).toBe(0);
    const [d, c, a] = await Promise.all([duena, contador, auxiliar].map((x) => leerProyeccionDelCupo(x, sedes, 0, 100)));
    expect(d?.gasta).toBeGreaterThan(0);
    expect(c).toEqual(d);
    expect(a).toEqual(d);
    expect(a?.frase).toBe(d?.frase);
  }, 60_000);

  it("la base cuenta lo mismo que la función pura sobre todo lo que lee la dueña", async () => {
    const { data } = await duena.from("documentos").select("sede_id, estado, tipo_documento, llave_origen, explicacion").in("estado", ["aprobado", "en_cola", "en_revision"]).limit(5000);
    const pura = proyeccionDelCupo((data ?? []).map((x) => ({ sede_id: String(x.sede_id), estado: String(x.estado), tipo_documento: String(x.tipo_documento), llave_origen: String(x.llave_origen), explicacion: x.explicacion })), sedes, 0, 100);
    expect(await leerProyeccionDelCupo(duena, sedes, 0, 100)).toEqual(pura);
  }, 60_000);

  it("un colaborador, que no ve /salida, no recibe la cuenta", async () => {
    const { data, error } = await colaborador.rpc("cupo_por_salir");
    expect(error === null ? (data as unknown[]).length : 0).toBe(0);
  }, 60_000);
});
