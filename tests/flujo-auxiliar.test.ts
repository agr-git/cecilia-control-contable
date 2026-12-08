// R11 · El flujo de la auxiliar sobre el demo, por las funciones de la base (tasks/r11-…md, «Una prueba automática
// por rol»). Cada traspaso se ve del otro lado; lo aprobado sale por la cola hacia el doble y descuenta el cupo.
//   ENTORNO=pruebas pnpm vitest run tests/flujo-auxiliar.test.ts
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aprobar, enviarPendientes } from "../nucleo/ciclo";
import { abrirBase, type Base } from "../scripts/_base";
import { conectorDelDemo } from "../scripts/_demo-rediseno";
import { EMPRESA, entrar, idDe, rpc, sedeDe } from "./_sesion";
import { HOY, prepararElDemo, volverALaSiembra } from "./_sobre-el-demo";

const conBase = process.env.ENTORNO === "pruebas";
type Fila = { tipo: string; objeto: string; objeto_id: string; detalle: Record<string, unknown> };

describe.skipIf(!conBase)("flujo de la auxiliar sobre el demo (R11)", { timeout: 300_000 }, () => {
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

  it("lee lo nuevo: «Tu día» trae lo que coincide, lo distinto, lo de las sedes, el caso que le devolvió Hernán y el cupo de noviembre", async () => {
    const natalia = await entrar("auxiliar");
    const dia = await rpc<{ coinciden: number; distintas: number; de_las_sedes: { soportes: number; para_mi: number; esperan_a_la_sede: number }; enviar: { tope: { periodo: string; usados: number; limite: number } } }>(natalia, "tu_dia", { p_hoy: HOY });
    expect(dia.coinciden).toBeGreaterThan(0);
    expect(dia.distintas).toBeGreaterThan(0);
    expect(dia.de_las_sedes.soportes).toBeGreaterThan(0);
    expect(dia.de_las_sedes.para_mi).toBe(1);
    expect(dia.de_las_sedes.esperan_a_la_sede).toBe(1);
    expect(dia.enviar.tope).toMatchObject({ periodo: "2026-11", limite: 100 });
    const toca = await rpc<Fila[]>(natalia, "te_toca_a_ti");
    expect(toca.find((f) => f.tipo === "traspaso")?.detalle).toMatchObject({ tipo: "devolver_a_la_auxiliar", de_nombre: "Hernán Ospina" });
    // Ve las compras nuevas del 9 y 10 de noviembre.
    const [nuevas] = await sql<{ n: number }[]>`select count(*)::int as n from compras_wo where empresa_id = ${EMPRESA} and periodo = '2026-11'`;
    expect(nuevas?.n).toBe(3);
  });

  it("aprueba en lote lo que espera y sale por la cola hacia el doble, descontando el cupo", async () => {
    const natalia = await entrar("auxiliar");
    const antes = await rpc<{ usados: number }>(natalia, "tope_del_mes");
    const lote = await sql<{ id: string }[]>`
      select d.id from documentos d where d.empresa_id = ${EMPRESA} and d.sede_id = ${sedeDe("Circunvalar")} and d.estado = 'en_revision' and d.modulo in ('egresos', 'conciliacion')
        and not d.sugerido and not exists (select 1 from excepciones x where x.documento_id = d.id and x.estado = 'abierta') order by d.fecha, d.id limit 3`;
    expect(lote.length).toBeGreaterThan(0);
    const r = await aprobar(natalia, lote.map((d) => d.id));
    expect(r.fallidos).toEqual([]);
    const envio = await enviarPendientes(natalia, conectorDelDemo());
    expect(envio.confirmados).toBe(lote.length);
    const despues = await rpc<{ usados: number }>(natalia, "tope_del_mes");
    expect(despues.usados).toBe(antes.usados + lote.length);
  });

  it("devuelve a la sede el recibo nuevo de Brayan: le aparece a él con el motivo", async () => {
    const natalia = await entrar("auxiliar");
    const [recibo] = await sql<{ id: string }[]>`select id from soportes where empresa_id = ${EMPRESA} and cargado_por = ${idDe("cable")} and fecha = '2026-11-09'`;
    await rpc(natalia, "traspaso_devolver_a_la_sede", { p_objeto: "soporte", p_id: recibo?.id, p_motivo: "foto_ilegible", p_nota: "No se lee el total" });
    const falta = await rpc<Fila[]>(await entrar("cable"), "te_falta_hoy", { p_hoy: HOY });
    expect(falta.find((f) => f.objeto_id === recibo?.id)?.detalle).toMatchObject({ motivo: "foto_ilegible", de_nombre: "Natalia Restrepo" });
  });

  it("pasa una compra de noviembre al contador con nota: le aparece a él", async () => {
    const natalia = await entrar("auxiliar");
    const [compra] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${EMPRESA} and sede_id = ${sedeDe("Cable")} and modulo = 'compras' and periodo = '2026-11' and estado = 'en_revision' limit 1`;
    expect(compra).toBeDefined();
    await rpc(natalia, "traspaso_pasar_al_contador", { p_objeto: "documento", p_id: compra?.id, p_nota: "Las bebidas vienen más caras que en octubre" });
    const toca = await rpc<Fila[]>(await entrar("contador"), "te_toca_a_ti");
    expect(toca.find((f) => f.objeto_id === compra?.id)?.detalle).toMatchObject({ tipo: "pasar_al_contador", nota: "Las bebidas vienen más caras que en octubre" });
    expect((await rpc<Fila[]>(natalia, "esperando_a_otros")).some((f) => f.objeto_id === compra?.id)).toBe(true);
  });

  it("no ve la nómina, ni las novedades, ni la nómina devuelta", async () => {
    const natalia = await entrar("auxiliar");
    expect((await natalia.from("novedades_nomina").select("id")).data ?? []).toEqual([]);
    const { data } = await natalia.from("traspasos").select("tipo").eq("tipo", "devolver_nomina");
    expect(data ?? []).toEqual([]);
  });
});
