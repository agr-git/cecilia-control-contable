// R11 · El flujo del contador sobre el demo, por las funciones de la base (tasks/r11-…md, «Una prueba automática por
// rol»). Cada traspaso se ve del otro lado.
//   ENTORNO=pruebas pnpm vitest run tests/flujo-contador.test.ts
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cerrarSede } from "../lib/cierre";
import { validar } from "../nucleo/ciclo";
import { abrirBase, type Base } from "../scripts/_base";
import { EMPRESA, entrar, rpc, sedeDe } from "./_sesion";
import { HOY, prepararElDemo, volverALaSiembra } from "./_sobre-el-demo";

const conBase = process.env.ENTORNO === "pruebas";
type Fila = { tipo: string; objeto: string; objeto_id: string; detalle: Record<string, unknown> };

describe.skipIf(!conBase)("flujo del contador sobre el demo (R11)", { timeout: 300_000 }, () => {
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

  it("ve las frutas que le pasó Natalia, con su nota, y las resuelve: Natalia deja de esperarlas", async () => {
    const hernan = await entrar("contador");
    const frutas = (await rpc<Fila[]>(hernan, "te_toca_a_ti")).find((f) => f.tipo === "traspaso" && f.objeto === "recibo");
    expect(frutas?.detalle).toMatchObject({ tipo: "pasar_al_contador", de_nombre: "Natalia Restrepo" });
    expect(String(frutas?.detalle.nota)).toMatch(/aguacates/);
    await rpc(hernan, "traspaso_resolver", { p_traspaso: frutas?.detalle.traspaso, p_como: "Se pide nota crédito al proveedor" });
    expect((await rpc<Fila[]>(await entrar("auxiliar"), "esperando_a_otros")).some((f) => f.objeto_id === frutas?.objeto_id)).toBe(false);
  });

  it("ve la nómina de Circunvalar devuelta por la dueña con su motivo; la valida y el traspaso se resuelve solo", async () => {
    const hernan = await entrar("contador");
    const devuelta = (await rpc<Fila[]>(hernan, "te_toca_a_ti")).find((f) => f.detalle.tipo === "devolver_nomina");
    expect(String(devuelta?.detalle.nota)).toMatch(/horas extra/);
    expect(devuelta?.detalle.de_nombre).toBe("Cecilia Marulanda");
    const v = await validar(hernan, [String(devuelta?.objeto_id)]);
    expect(v.validados).toHaveLength(1);
    expect((await rpc<Fila[]>(hernan, "te_toca_a_ti")).some((f) => f.detalle.tipo === "devolver_nomina")).toBe(false);
    const dueña = await rpc<Fila[]>(await entrar("duena"), "te_toca_a_ti");
    expect(dueña.filter((f) => f.tipo === "nomina_por_autorizar")).toHaveLength(2);
    expect((await rpc<Fila[]>(hernan, "esperando_a_otros")).filter((f) => f.tipo === "nomina_espera_a_la_duena")).toHaveLength(2);
  });

  it("ve las tres novedades reportadas, incluye una y pregunta otra", async () => {
    const hernan = await entrar("contador");
    const novedades = (await rpc<Fila[]>(hernan, "te_toca_a_ti")).filter((f) => f.tipo === "novedad");
    expect(novedades).toHaveLength(3);
    await rpc(hernan, "novedad_revisar", { p_id: novedades[0]?.objeto_id, p_estado: "incluida" });
    await rpc(hernan, "novedad_preguntar", { p_id: novedades[1]?.objeto_id, p_texto: "¿Con qué turno coincide?" });
    expect((await rpc<Fila[]>(hernan, "te_toca_a_ti")).filter((f) => f.tipo === "novedad")).toHaveLength(1);
  });

  it("devuelve a la auxiliar lo que no le toca, con nota: le aparece a ella", async () => {
    const natalia = await entrar("auxiliar");
    const hernan = await entrar("contador");
    const [compra] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${EMPRESA} and sede_id = ${sedeDe("Cable")} and modulo = 'compras' and periodo = '2026-11' and estado = 'en_revision' limit 1`;
    const pasado = await rpc<string>(natalia, "traspaso_pasar_al_contador", { p_objeto: "documento", p_id: compra?.id, p_nota: "¿Esta compra va a Cable?" });
    await rpc(hernan, "traspaso_devolver_a_la_auxiliar", { p_traspaso: pasado, p_nota: "Sí, va a Cable: apruébala." });
    expect((await rpc<Fila[]>(natalia, "te_toca_a_ti")).some((f) => f.objeto_id === compra?.id && f.detalle.tipo === "devolver_a_la_auxiliar")).toBe(true);
  });

  it("en conciliación ve la comisión, la retención y lo que no cruza; el ICA por revisar", async () => {
    const hernan = await entrar("contador");
    const { data } = await hernan.from("excepciones").select("motivo, sede_id").eq("modulo", "conciliacion").eq("estado", "abierta");
    const motivos = new Set((data ?? []).map((x) => String(x.motivo)));
    expect(motivos.has("deposito_datafono_con_diferencia") || motivos.has("linea_sin_cruce") || motivos.has("diferencia_fuera_de_tolerancia")).toBe(true);
    expect((await rpc<Fila[]>(hernan, "te_toca_a_ti")).some((f) => f.tipo === "ica_por_revisar")).toBe(true);
  });

  it("no puede cerrar Circunvalar, que va atrasada", async () => {
    const hernan = await entrar("contador");
    const r = await cerrarSede(hernan, sedeDe("Circunvalar"), "2026-10", HOY);
    expect(r.ok).toBe(false);
  });
});
