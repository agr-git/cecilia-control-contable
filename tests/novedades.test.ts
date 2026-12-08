// R11 · N7 y N8 contra la base de pruebas (arquitectura-de-datos.md, sección 3): las novedades de nómina que reporta
// la sede, y devolver una nómina validada al contador. La regla de dos pasos no cambia.
// Necesita la base recién sembrada y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/novedades.test.ts
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { procesarModulo } from "../lib/procesar";
import { aprobar, validar } from "../nucleo/ciclo";
import { abrirBase, type Base } from "../scripts/_base";
import { limpiarDesde } from "./_limpieza";
import { EMPRESA, codigoDe, entrar, idDe, rpc, sedeDe } from "./_sesion";

const conBase = process.env.ENTORNO === "pruebas";

describe.skipIf(!conBase)("novedades y nómina devuelta (R11: N7, N8)", { timeout: 240_000 }, () => {
  let sql: Base;
  let inicio = "";
  let novedad = "";
  let nominaCircunvalar = "";
  let nominaCable = "";
  const empleadosDe = async (sede: string): Promise<string[]> =>
    (await sql<{ identificacion: string }[]>`select identificacion from empleados_de_la_sede(${sede})`).map((e) => e.identificacion);

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [ahora] = await sql<{ t: string }[]>`select now()::text as t`;
    inicio = ahora?.t ?? "";
    const contador = await entrar("contador");
    const r = await procesarModulo(contador, "nomina");
    if (!r.ok) throw new Error(r.mensaje);
    const docs = await sql<{ id: string; sede_id: string }[]>`select id, sede_id from documentos where empresa_id = ${EMPRESA} and modulo = 'nomina' and estado = 'en_revision'`;
    nominaCircunvalar = docs.find((d) => d.sede_id === sedeDe("Circunvalar"))?.id ?? "";
    nominaCable = docs.find((d) => d.sede_id === sedeDe("Cable"))?.id ?? "";
    const v = await validar(contador, [nominaCircunvalar, nominaCable]);
    if (v.fallidos.length > 0) throw new Error(v.fallidos[0]?.motivo);
  });

  afterAll(async () => {
    if (!sql) return;
    try {
      await sql`delete from traspasos where empresa_id = ${EMPRESA} and creado_en >= ${inicio}::timestamptz`;
      await sql`delete from novedades_nomina where empresa_id = ${EMPRESA} and reportada_en >= ${inicio}::timestamptz`;
      await sql`update periodos set estado = 'abierto', cerrado_por = null, cerrado_en = null where empresa_id = ${EMPRESA} and mes = '2026-11'`;
      await sql`delete from periodos where empresa_id = ${EMPRESA} and mes = '2026-11'`;
      await limpiarDesde(sql, EMPRESA, inicio);
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  it("Brayan ve la lista de su sede sin salarios y reporta horas extra de un empleado de Cable; no uno de Centro", async () => {
    const brayan = await entrar("cable");
    const lista = await rpc<Record<string, unknown>[]>(brayan, "empleados_de_mi_sede");
    expect(lista.length).toBeGreaterThan(0);
    expect(Object.keys(lista[0] ?? {}).sort()).toEqual(["cargo", "identificacion", "nombre", "sede_id"]);
    expect(JSON.stringify(lista)).not.toMatch(/salario|4200000/);
    expect(await rpc<unknown[]>(brayan, "empleados_de_mi_sede", { p_sede: sedeDe("Centro") })).toEqual([]);
    const deCable = (await empleadosDe(sedeDe("Cable")))[1];
    const deCentro = (await empleadosDe(sedeDe("Centro")))[1];
    novedad = await rpc<string>(brayan, "novedad_reportar", { p_empleado: deCable, p_tipo: "horas_extra", p_fecha: "2026-11-07", p_minutos: 150, p_jornada: "diurna" }); // R37: la jornada es obligatoria
    expect(novedad).toMatch(/^[0-9a-f-]{36}$/);
    expect(await codigoDe(brayan, "novedad_reportar", { p_empleado: deCentro, p_tipo: "horas_extra", p_fecha: "2026-11-07", p_minutos: 60 })).toBe("CC021");
  });

  it("sin horas ni días falla; con los dos, también", async () => {
    const brayan = await entrar("cable");
    const deCable = (await empleadosDe(sedeDe("Cable")))[2];
    expect(await codigoDe(brayan, "novedad_reportar", { p_empleado: deCable, p_tipo: "incapacidad", p_fecha: "2026-11-06" })).toBe("23514");
    expect(await codigoDe(brayan, "novedad_reportar", { p_empleado: deCable, p_tipo: "horas_extra", p_fecha: "2026-11-06", p_minutos: 60, p_dias: 1, p_jornada: "diurna" })).toBe("23514");
  });

  it("R37: la sede dice la jornada; la base deduce el festivo; sin jornada, las horas extra no entran", async () => {
    const brayan = await entrar("cable");
    const deCable = (await empleadosDe(sedeDe("Cable")))[2];
    // Sin decir de día o de noche, las horas extra y el recargo dominical no entran (CC026).
    expect(await codigoDe(brayan, "novedad_reportar", { p_empleado: deCable, p_tipo: "horas_extra", p_fecha: "2026-11-02", p_minutos: 120 })).toBe("CC026");
    expect(await codigoDe(brayan, "novedad_reportar", { p_empleado: deCable, p_tipo: "recargo_dominical", p_fecha: "2026-11-08", p_minutos: 120 })).toBe("CC026");
    // 2 horas extra de noche el festivo del 2 de noviembre: la jornada la dijo la sede; el festivo, la base.
    const extra = await rpc<string>(brayan, "novedad_reportar", { p_empleado: deCable, p_tipo: "horas_extra", p_fecha: "2026-11-02", p_minutos: 120, p_jornada: "nocturna" });
    // El recargo nocturno siempre es de noche; en una ausencia la jornada no se guarda.
    const nocturno = await rpc<string>(brayan, "novedad_reportar", { p_empleado: deCable, p_tipo: "recargo_nocturno", p_fecha: "2026-11-03", p_minutos: 60 });
    const ausencia = await rpc<string>(brayan, "novedad_reportar", { p_empleado: deCable, p_tipo: "ausencia", p_fecha: "2026-11-04", p_dias: 1, p_jornada: "diurna" });
    const filas = await sql<{ id: string; jornada: string | null; dominical_o_festivo: boolean }[]>`select id, jornada, dominical_o_festivo from novedades_nomina where id in ${sql([extra, nocturno, ausencia])}`;
    const de = (id: string) => filas.find((f) => f.id === id);
    expect(de(extra)).toMatchObject({ jornada: "nocturna", dominical_o_festivo: true });
    expect(de(nocturno)).toMatchObject({ jornada: "nocturna", dominical_o_festivo: false });
    expect(de(ausencia)).toMatchObject({ jornada: null, dominical_o_festivo: false });
    await sql`delete from novedades_nomina where id in ${sql([extra, nocturno, ausencia])}`;
  });

  it("el contador la ve, pregunta, Brayan responde y el contador la incluye; la auxiliar no ve ninguna", async () => {
    const hernan = await entrar("contador");
    expect((await rpc<{ tipo: string; objeto_id: string }[]>(hernan, "te_toca_a_ti")).some((f) => f.tipo === "novedad" && f.objeto_id === novedad)).toBe(true);
    await rpc(hernan, "novedad_preguntar", { p_id: novedad, p_texto: "¿Fueron dos horas y media o tres?" });
    const brayan = await entrar("cable");
    expect((await rpc<{ tipo: string; objeto_id: string }[]>(brayan, "te_falta_hoy", { p_hoy: "2026-11-10" })).some((f) => f.tipo === "novedad_con_pregunta" && f.objeto_id === novedad)).toBe(true);
    await rpc(brayan, "novedad_responder", { p_id: novedad, p_texto: "Dos horas y media." });
    expect(await codigoDe(brayan, "novedad_revisar", { p_id: novedad, p_estado: "incluida" })).toBe("42501");
    await rpc(hernan, "novedad_revisar", { p_id: novedad, p_estado: "incluida" });
    const [n] = await sql<{ estado: string; respuesta: string }[]>`select estado, respuesta from novedades_nomina where id = ${novedad}`;
    expect(n).toEqual({ estado: "incluida", respuesta: "Dos horas y media." });
    const natalia = await entrar("auxiliar");
    const { data } = await natalia.from("novedades_nomina").select("id");
    expect(data ?? []).toEqual([]);
    expect(await codigoDe(natalia, "novedad_preguntar", { p_id: novedad, p_texto: "¿Y esto?" })).toBe("42501");
  });

  it("con el periodo de nómina cerrado falla con CC003", async () => {
    await sql`insert into periodos (empresa_id, sede_id, modulo, mes, estado, cerrado_en) values (${EMPRESA}, ${sedeDe("Cable")}, 'nomina', '2026-11', 'cerrado', now())`;
    const brayan = await entrar("cable");
    const deCable = (await empleadosDe(sedeDe("Cable")))[1];
    expect(await codigoDe(brayan, "novedad_reportar", { p_empleado: deCable, p_tipo: "ausencia", p_fecha: "2026-11-08", p_dias: 1 })).toBe("CC003");
  });

  it("la bitácora no trae el nombre ni el tipo de la novedad", async () => {
    const filas = await sql<{ detalle: Record<string, string> }[]>`select detalle from bitacora where empresa_id = ${EMPRESA} and accion like 'novedad.%' and creado_en >= ${inicio}::timestamptz`;
    expect(filas.length).toBeGreaterThanOrEqual(3);
    for (const f of filas) expect(Object.keys(f.detalle).sort()).toEqual(["periodo", "sede"]);
  });

  it("la dueña devuelve la nómina de Circunvalar con motivo; sin motivo falla; contador y auxiliar no pueden", async () => {
    const duena = await entrar("duena");
    expect(await codigoDe(duena, "nomina_devolver", { p_documento: nominaCircunvalar, p_motivo: "" })).toBe("CC019");
    expect(await codigoDe(await entrar("contador"), "nomina_devolver", { p_documento: nominaCircunvalar, p_motivo: "Revisar horas extra" })).toBe("42501");
    expect(await codigoDe(await entrar("auxiliar"), "nomina_devolver", { p_documento: nominaCircunvalar, p_motivo: "Revisar horas extra" })).toBe("42501");
    await rpc(duena, "nomina_devolver", { p_documento: nominaCircunvalar, p_motivo: "Las horas extra de Luz Dary no coinciden con el turno" });
    const [d] = await sql<{ validado_en: Date | null }[]>`select validado_en from documentos where id = ${nominaCircunvalar}`;
    expect(d?.validado_en).toBeNull();
    const hernan = await entrar("contador");
    const toca = await rpc<{ tipo: string; objeto_id: string; detalle: Record<string, unknown> }[]>(hernan, "te_toca_a_ti");
    expect(toca.find((f) => f.objeto_id === nominaCircunvalar)?.detalle).toMatchObject({ tipo: "devolver_nomina", nota: "Las horas extra de Luz Dary no coinciden con el turno" });
    // La auxiliar no ve el traspaso de una nómina.
    const { data } = await (await entrar("auxiliar")).from("traspasos").select("id").eq("objeto_id", nominaCircunvalar);
    expect(data ?? []).toEqual([]);
  });

  it("la dueña ya no puede autorizarla (CC008); el contador la valida otra vez y el traspaso queda resuelto", async () => {
    const duena = await entrar("duena");
    const r = await aprobar(duena, [nominaCircunvalar]);
    expect(r.fallidos[0]?.motivo).toMatch(/dos pasos/);
    const v = await validar(await entrar("contador"), [nominaCircunvalar]);
    expect(v.validados).toEqual([nominaCircunvalar]);
    const [t] = await sql<{ estado: string; resuelto_por: string }[]>`select estado, resuelto_por from traspasos where objeto_id = ${nominaCircunvalar}`;
    expect(t).toEqual({ estado: "resuelto", resuelto_por: idDe("contador") });
  });

  it("una nómina ya autorizada no se devuelve", async () => {
    const duena = await entrar("duena");
    const r = await aprobar(duena, [nominaCable]);
    expect(r.aprobados).toEqual([nominaCable]);
    expect(await codigoDe(duena, "nomina_devolver", { p_documento: nominaCable, p_motivo: "Revisar otra vez" })).toBe("CC005");
  });
});
