// R11 · El flujo del colaborador sobre el demo, por las funciones de la base y con la sesión de cada persona
// (tasks/r11-…md, «Una prueba automática por rol»). Cada traspaso se ve del otro lado.
//   ENTORNO=pruebas pnpm vitest run tests/flujo-colaborador.test.ts
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargarSoporteDeSede, completarSoporte } from "../lib/soportes/servicio";
import { quienLoTiene } from "../nucleo/traspasos";
import { abrirBase, type Base } from "../scripts/_base";
import { EMPRESA, entrar, idDe, rpc, sedeDe } from "./_sesion";
import { HOY, prepararElDemo, volverALaSiembra } from "./_sobre-el-demo";

const conBase = process.env.ENTORNO === "pruebas";
type Fila = { tipo: string; objeto: string; objeto_id: string; detalle: Record<string, unknown>; fecha?: string };

describe.skipIf(!conBase)("flujo del colaborador sobre el demo (R11)", { timeout: 300_000 }, () => {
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

  it("Luz Dary ve lo devuelto con el motivo y el nombre de Natalia, lo completa y deja de estar; Natalia deja de esperarlo", async () => {
    const luz = await entrar("circunvalar");
    const falta = await rpc<Fila[]>(luz, "te_falta_hoy", { p_hoy: HOY });
    const devuelto = falta.find((f) => f.tipo === "traspaso");
    expect(devuelto?.detalle).toMatchObject({ tipo: "devolver_a_la_sede", motivo: "valor_ilegible", de_nombre: "Natalia Restrepo" });
    const natalia = await entrar("auxiliar");
    expect((await rpc<Fila[]>(natalia, "esperando_a_otros")).some((f) => f.objeto_id === devuelto?.objeto_id)).toBe(true);
    const r = await completarSoporte(luz, { id: String(devuelto?.objeto_id), sede: null, confirmados: [], datos: { proveedor_nombre: "Tienda Mi Barrio", fecha: "2026-10-21", valor: "960000", concepto: "Gaseosas para el turno de la noche", caja_menor: true } });
    expect(r).toMatchObject({ ok: true });
    expect((await rpc<Fila[]>(luz, "te_falta_hoy", { p_hoy: HOY })).some((f) => f.tipo === "traspaso")).toBe(false);
    expect((await rpc<Fila[]>(natalia, "esperando_a_otros")).some((f) => f.objeto_id === devuelto?.objeto_id)).toBe(false);
  });

  it("Luz Dary ve el archivo con error, las cajas del 28 de octubre al 9 de noviembre y la pregunta de su novedad", async () => {
    const falta = await rpc<Fila[]>(await entrar("circunvalar"), "te_falta_hoy", { p_hoy: HOY });
    expect(falta.some((f) => f.tipo === "archivo_con_error")).toBe(true);
    const cajas = falta.filter((f) => f.tipo === "caja_sin_cuadrar").map((f) => String(f.fecha)).sort();
    expect(cajas[0]).toBe("2026-10-28");
    expect(cajas.at(-1)).toBe("2026-11-09");
    expect(cajas).toHaveLength(13);
    expect(falta.some((f) => f.tipo === "novedad_con_pregunta")).toBe(true);
  });

  it("sube un recibo sin proveedor ni valor y le queda «Lo tiene» la auxiliar, que lo ve en lo de las sedes", async () => {
    const luz = await entrar("circunvalar");
    const natalia = await entrar("auxiliar");
    const antes = await rpc<{ de_las_sedes: { soportes: number } }>(natalia, "tu_dia", { p_hoy: HOY });
    const r = await cargarSoporteDeSede(luz, { sede: sedeDe("Circunvalar"), modelo: null, datos: { fecha: "2026-11-10", concepto: "Hielo para la nevera", caja_menor: true }, imagenes: [{ mime: "image/jpeg", base64: Buffer.from(`hielo ${Date.now()}`).toString("base64") }] });
    if (!r.ok) throw new Error(r.mensaje);
    const mande = await rpc<{ objeto: string; objeto_id: string; estado: string; traspaso: null }[]>(luz, "lo_que_mande", { p_desde: "2026-10-27" });
    const mio = mande.find((m) => m.objeto_id === r.id);
    expect(mio?.estado).toBe("por_completar");
    expect(quienLoTiene({ objeto: "soporte", estado: String(mio?.estado) }, mio?.traspaso ?? null).texto).toBe("Lo tiene la auxiliar contable");
    const despues = await rpc<{ de_las_sedes: { soportes: number } }>(natalia, "tu_dia", { p_hoy: HOY });
    expect(despues.de_las_sedes.soportes).toBe(antes.de_las_sedes.soportes + 1);
  });

  it("Brayan reporta una novedad y le aparece al contador; responde la pregunta del contador y deja de esperarla", async () => {
    const brayan = await entrar("cable");
    const hernan = await entrar("contador");
    const lista = await rpc<{ identificacion: string }[]>(brayan, "empleados_de_mi_sede");
    const antes = (await rpc<Fila[]>(hernan, "te_toca_a_ti")).filter((f) => f.tipo === "novedad").length;
    await rpc(brayan, "novedad_reportar", { p_empleado: lista[3]?.identificacion, p_tipo: "recargo_dominical", p_fecha: "2026-11-09", p_minutos: 480, p_jornada: "diurna" }); // R37: la jornada es obligatoria
    expect((await rpc<Fila[]>(hernan, "te_toca_a_ti")).filter((f) => f.tipo === "novedad").length).toBe(antes + 1);
    const pregunta = (await rpc<Fila[]>(brayan, "te_falta_hoy", { p_hoy: HOY })).find((f) => f.tipo === "pregunta");
    expect(pregunta?.detalle).toMatchObject({ de_nombre: "Hernán Ospina" });
    expect((await rpc<Fila[]>(hernan, "esperando_a_otros")).some((f) => f.tipo === "pregunta_sin_respuesta")).toBe(true);
    const { error } = await brayan.from("comentarios").insert({ empresa_id: EMPRESA, documento_id: pregunta?.objeto_id, autor: idDe("cable"), texto: "Sí, el candado estaba puesto. La carne se botó por la nevera dañada." });
    expect(error).toBeNull();
    expect((await rpc<Fila[]>(brayan, "te_falta_hoy", { p_hoy: HOY })).some((f) => f.tipo === "pregunta")).toBe(false);
    expect((await rpc<Fila[]>(hernan, "esperando_a_otros")).some((f) => f.tipo === "pregunta_sin_respuesta")).toBe(false);
  });

  it("Yuliana solo tiene que confirmar lo que llegó hoy", async () => {
    const falta = await rpc<Fila[]>(await entrar("centro"), "te_falta_hoy", { p_hoy: HOY });
    expect(falta.map((f) => f.tipo)).toEqual(["compra_por_confirmar"]);
    const [n] = await sql<{ n: number }[]>`select count(*)::int as n from traspasos where empresa_id = ${EMPRESA} and para_perfil = ${idDe("centro")} and estado = 'abierto'`;
    expect(n?.n).toBe(0);
  });
});
