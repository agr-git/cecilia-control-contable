// R11 · El flujo de la dueña sobre el demo, por las funciones de la base (tasks/r11-…md, «Una prueba automática por
// rol»). Cada traspaso se ve del otro lado.
//   ENTORNO=pruebas pnpm vitest run tests/flujo-duena.test.ts
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activarPolitica } from "../lib/politicas";
import { aprobar, deshacerAprobacion } from "../nucleo/ciclo";
import { ultimoIngresoEnPalabras } from "../nucleo/enlaces";
import { abrirBase, type Base } from "../scripts/_base";
import { EMPRESA, entrar, idDe, rpc, sedeDe } from "./_sesion";
import { AHORA, HOY, prepararElDemo, volverALaSiembra } from "./_sobre-el-demo";

const conBase = process.env.ENTORNO === "pruebas";
type Fila = { tipo: string; objeto: string; objeto_id: string; detalle: Record<string, unknown> };

describe.skipIf(!conBase)("flujo de la dueña sobre el demo (R11)", { timeout: 300_000 }, () => {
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

  it("al entrar le toca la nómina de Cable, la propuesta de «Se aprueba solo» y la invitación vencida", async () => {
    const toca = await rpc<Fila[]>(await entrar("duena"), "te_toca_a_ti", { p_ahora: AHORA });
    expect(toca.filter((f) => f.tipo === "nomina_por_autorizar").map((f) => f.objeto_id)).toHaveLength(1);
    expect(toca.some((f) => f.tipo === "propuesta_sin_activar")).toBe(true);
    expect(toca.filter((f) => f.tipo === "invitacion_vencida")).toHaveLength(1);
  });

  it("autoriza la nómina de Cable con 5 s para deshacer, la deshace y la autoriza otra vez: el contador deja de esperarla", async () => {
    const duena = await entrar("duena");
    const [nomina] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${EMPRESA} and sede_id = ${sedeDe("Cable")} and modulo = 'nomina' and estado = 'en_revision'`;
    const con = await aprobar(duena, [String(nomina?.id)], { deshacerSegundos: 5 });
    expect(con.aprobados).toHaveLength(1);
    expect(con.lote).toBeTruthy();
    const deshecha = await deshacerAprobacion(duena, String(con.lote));
    expect(deshecha.revertidos).toHaveLength(1);
    const [d] = await sql<{ estado: string; validado: boolean }[]>`select estado, validado_en is not null as validado from documentos where id = ${nomina?.id ?? ""}`;
    expect(d).toEqual({ estado: "en_revision", validado: true });
    const otra = await aprobar(duena, [String(nomina?.id)]);
    expect(otra.aprobados).toHaveLength(1);
    expect((await rpc<Fila[]>(await entrar("contador"), "esperando_a_otros")).some((f) => f.objeto_id === nomina?.id)).toBe(false);
  });

  it("devuelve una nómina con motivo: al contador le aparece con el motivo", async () => {
    const duena = await entrar("duena");
    const hernan = await entrar("contador");
    const [circunvalar] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${EMPRESA} and sede_id = ${sedeDe("Circunvalar")} and modulo = 'nomina' and estado = 'en_revision'`;
    // El demo la dejó devuelta; Hernán la valida otra vez y Cecilia la vuelve a devolver.
    await rpc(hernan, "ciclo_validar", { p_documentos: [circunvalar?.id] });
    await rpc(duena, "nomina_devolver", { p_documento: circunvalar?.id, p_motivo: "Falta la incapacidad de la segunda semana" });
    const devuelta = (await rpc<Fila[]>(hernan, "te_toca_a_ti")).find((f) => f.detalle.tipo === "devolver_nomina");
    expect(devuelta?.detalle.nota).toBe("Falta la incapacidad de la segunda semana");
  });

  it("activa la propuesta de «Se aprueba solo»: deja de estar en lo que le toca", async () => {
    const duena = await entrar("duena");
    const propuesta = (await rpc<Fila[]>(duena, "te_toca_a_ti", { p_ahora: AHORA })).find((f) => f.tipo === "propuesta_sin_activar");
    const r = await activarPolitica(duena, { id: idDe("duena") }, String(propuesta?.objeto_id));
    expect(r).toMatchObject({ ok: true });
    expect((await rpc<Fila[]>(duena, "te_toca_a_ti", { p_ahora: AHORA })).some((f) => f.tipo === "propuesta_sin_activar")).toBe(false);
  });

  it("no puede quitarse el acceso siendo la única dueña", async () => {
    const { error } = await (await entrar("duena")).from("perfiles").update({ activo: false }).eq("id", idDe("duena"));
    expect(error?.code).toBe("CC016");
  });

  it("ve las dos invitaciones, una pendiente y otra vencida, y el último ingreso de cada persona sin hora", async () => {
    const duena = await entrar("duena");
    const personas = await rpc<{ nombre: string; estado: string }[]>(duena, "personas_de_la_empresa", { p_ahora: AHORA });
    expect(personas.find((p) => p.nombre.startsWith("Camilo"))?.estado).toBe("Invitación pendiente");
    expect(personas.find((p) => p.nombre.startsWith("Paula"))?.estado).toBe("Invitación vencida");
    expect(personas.filter((p) => p.estado === "Activo")).toHaveLength(6);
    const ingresos = await rpc<{ perfil_id: string; fecha: string | null }[]>(duena, "ultimos_ingresos");
    for (const i of ingresos) expect(ultimoIngresoEnPalabras(i.fecha, HOY)).not.toMatch(/\d:\d/);
    expect(ingresos.filter((i) => i.fecha === null).length).toBeGreaterThanOrEqual(2); // los invitados nunca han entrado
  });
});
