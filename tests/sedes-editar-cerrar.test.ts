// R27 · Editar una sede y dejar de operarla (D116 [S]) contra la base de pruebas: el municipio cambia la tarifa de ICA
// desde la fecha; una sede que no opera rechaza un documento posterior y su gente pierde el acceso a ella desde ese
// día; volver a operar lo deshace; la fecha no puede ir antes de un documento ya enviado; solo la dueña.
// Necesita la base sembrada (o la del demo) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/sedes-editar-cerrar.test.ts
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { entradaDelCierre } from "../lib/cierre";
import { dejarDeOperar, editarSede, leerSedes, pendientesDeLaSede, volverAOperar } from "../lib/sedes";
import { fechaEnBogota } from "../nucleo/tiempo";
import { EMPRESA, entrar, sedeDe } from "./_sesion";

const conBase = process.env.ENTORNO === "pruebas";
const hoyBogota = (): string => fechaEnBogota(new Date().toISOString());

describe.skipIf(!conBase)("editar y dejar de operar una sede (R27)", { timeout: 120_000 }, () => {
  let sql: Base;
  const CABLE = sedeDe("Cable");
  const CIRCUNVALAR = sedeDe("Circunvalar");
  const CENTRO = sedeDe("Centro");
  let antes: { id: string; nombre: string; tiene_aviso: boolean; cerrada_desde: string | null }[] = [];

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    antes = await sql`select id, nombre, tiene_aviso, cerrada_desde::text from sedes where empresa_id = ${EMPRESA} order by id`;
  });

  afterAll(async () => {
    if (!sql) return;
    try {
      for (const s of antes) await sql`update sedes set nombre = ${s.nombre}, tiene_aviso = ${s.tiene_aviso}, cerrada_desde = ${s.cerrada_desde} where id = ${s.id}`;
      await sql`delete from sedes_municipios where empresa_id = ${EMPRESA}`;
      await sql`delete from documentos where empresa_id = ${EMPRESA} and llave_origen = 'r27-prueba:enviado'`;
      await sql`delete from bitacora where empresa_id = ${EMPRESA} and accion in ('sede.editar', 'sede.dejar_de_operar', 'sede.volver_a_operar')`;
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  // Un documento de la sede con esa fecha, dentro de una transacción que no queda: la base dice si lo acepta.
  async function aceptaDocumento(sede: string, fecha: string): Promise<string | null> {
    try {
      await sql.begin(async (tx) => {
        await tx`insert into documentos (empresa_id, sede_id, modulo, periodo, fecha, tipo_documento, llave_origen, total_centavos)
          values (${EMPRESA}, ${sede}, 'compras', ${fecha.slice(0, 7)}, ${fecha}, 'FC', ${`r27-prueba:${sede}:${fecha}`}, 0)`;
        throw Object.assign(new Error("deshacer"), { code: "OK" });
      });
    } catch (e) {
      const codigo = (e as { code?: string }).code ?? "sin_codigo";
      return codigo === "OK" ? null : codigo;
    }
    return null;
  }

  it("editar el municipio cambia la tarifa de ICA desde la fecha, y no antes", async () => {
    const duena = await entrar("duena");
    const r = await editarSede(duena, CABLE, { nombre: "Cable", tiene_aviso: true, municipio: "Pereira", codigo_municipio: "66001", desde: "2026-12-01" });
    expect(r.ok, r.ok ? "" : r.mensaje).toBe(true);

    const noviembre = await entradaDelCierre(duena, "2026-11", "2026-11-27");
    const diciembre = await entradaDelCierre(duena, "2026-12", "2026-12-15");
    expect(noviembre.sedes.find((s) => s.id === CABLE)?.municipio).toBe("17001");
    expect(diciembre.sedes.find((s) => s.id === CABLE)?.municipio).toBe("66001");
    expect(diciembre.tarifasIca["66001"]).not.toBeNull();

    const lista = await leerSedes(duena);
    const cable = lista.find((s) => s.id === CABLE);
    expect(cable?.cambiosDeMunicipio).toEqual([{ desde: "2026-12-01", municipio: "Pereira", codigo_municipio: "66001" }]);

    // Desde un día que no es el primero del mes, no.
    const aMitad = await editarSede(duena, CENTRO, { nombre: "Centro", tiene_aviso: true, municipio: "Pereira", codigo_municipio: "66001", desde: "2026-12-15" });
    expect(aMitad.ok).toBe(false);
  });

  it("edita el nombre y el aviso; el nombre de otra sede no se repite; solo la dueña", async () => {
    const duena = await entrar("duena");
    const r = await editarSede(duena, CIRCUNVALAR, { nombre: "Circunvalar Norte", tiene_aviso: true, municipio: "", codigo_municipio: "", desde: "" });
    expect(r.ok, r.ok ? "" : r.mensaje).toBe(true);
    const [fila] = await sql<{ nombre: string; tiene_aviso: boolean }[]>`select nombre, tiene_aviso from sedes where id = ${CIRCUNVALAR}`;
    expect(fila).toEqual({ nombre: "Circunvalar Norte", tiene_aviso: true });
    const otra = await editarSede(duena, CIRCUNVALAR, { nombre: "Centro", tiene_aviso: true, municipio: "", codigo_municipio: "", desde: "" });
    expect(otra.ok).toBe(false);
    const contador = await editarSede(await entrar("contador"), CIRCUNVALAR, { nombre: "Circunvalar", tiene_aviso: false, municipio: "", codigo_municipio: "", desde: "" });
    expect(contador.ok).toBe(false);
    expect((await editarSede(duena, CIRCUNVALAR, { nombre: "Circunvalar", tiene_aviso: false, municipio: "", codigo_municipio: "", desde: "" })).ok).toBe(true);
  });

  it("dejar de operar rechaza un documento posterior, su gente pierde el acceso y volver a operar lo acepta", async () => {
    const duena = await entrar("duena");
    const luz = await entrar("circunvalar");
    const hoy = hoyBogota();
    const veAntes = await luz.rpc("tiene_permiso", { modulo: "compras", sede: CIRCUNVALAR, accion: "ver" });
    expect(veAntes.data).toBe(true);

    // Antes de confirmar: lo que queda pendiente.
    const pendientes = await pendientesDeLaSede(duena, CIRCUNVALAR, hoy);
    expect(pendientes.soloDeEstaSede).toContain("Luz Dary Henao");
    expect(pendientes.porEnviar).toBeGreaterThanOrEqual(0);
    expect(pendientes.ultimoEnviado === null || pendientes.ultimoEnviado < hoy).toBe(true);

    const r = await dejarDeOperar(duena, CIRCUNVALAR, hoy);
    expect(r.ok, r.ok ? "" : r.mensaje).toBe(true);
    expect(await aceptaDocumento(CIRCUNVALAR, hoy)).toBe("CC022");
    expect(await aceptaDocumento(CIRCUNVALAR, "2026-10-15")).toBeNull();
    expect((await luz.rpc("tiene_permiso", { modulo: "compras", sede: CIRCUNVALAR, accion: "ver" })).data).toBe(false);
    // Quien ve toda la empresa sigue viendo su historia.
    const { count } = await duena.from("periodos").select("id", { count: "exact", head: true }).eq("sede_id", CIRCUNVALAR);
    expect(count ?? 0).toBeGreaterThan(0);
    expect((await leerSedes(duena)).find((s) => s.id === CIRCUNVALAR)?.cerradaDesde).toBe(hoy);
    // Dos veces no.
    expect((await dejarDeOperar(duena, CIRCUNVALAR, hoy)).ok).toBe(false);

    const otra = await volverAOperar(duena, CIRCUNVALAR);
    expect(otra.ok, otra.ok ? "" : otra.mensaje).toBe(true);
    expect(await aceptaDocumento(CIRCUNVALAR, hoy)).toBeNull();
    expect((await luz.rpc("tiene_permiso", { modulo: "compras", sede: CIRCUNVALAR, accion: "ver" })).data).toBe(true);
  });

  it("una fecha futura no quita el acceso todavía", async () => {
    const duena = await entrar("duena");
    const luz = await entrar("circunvalar");
    const r = await dejarDeOperar(duena, CIRCUNVALAR, "2099-12-01");
    expect(r.ok, r.ok ? "" : r.mensaje).toBe(true);
    expect((await luz.rpc("tiene_permiso", { modulo: "compras", sede: CIRCUNVALAR, accion: "ver" })).data).toBe(true);
    expect(await aceptaDocumento(CIRCUNVALAR, "2099-12-02")).toBe("CC022");
    expect((await volverAOperar(duena, CIRCUNVALAR)).ok).toBe(true);
  });

  it("no deja una fecha anterior o igual a un documento ya enviado, ni a quien no es la dueña", async () => {
    const duena = await entrar("duena");
    // Sobre la base sembrada nada se ha enviado todavía: un documento confirmado de Centro, que se borra al final.
    await sql`insert into documentos (empresa_id, sede_id, modulo, periodo, fecha, tipo_documento, estado, llave_origen, total_centavos)
      values (${EMPRESA}, ${CENTRO}, 'compras', '2026-10', '2026-10-20', 'FC', 'confirmado', 'r27-prueba:enviado', 0)
      on conflict do nothing`;
    const pendientes = await pendientesDeLaSede(duena, CENTRO, "2026-10-01");
    expect(pendientes.ultimoEnviado).not.toBeNull();
    const r = await dejarDeOperar(duena, CENTRO, String(pendientes.ultimoEnviado));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.mensaje).toMatch(/^Tiene que ser después del \d{2}\/\d{2}\/\d{4}: ese día hay un documento ya enviado a World Office\.$/);
    const contador = await dejarDeOperar(await entrar("contador"), CIRCUNVALAR, "2099-12-01");
    expect(contador.ok).toBe(false);
    const [fila] = await sql<{ cerrada_desde: string | null }[]>`select cerrada_desde::text from sedes where id = ${CIRCUNVALAR}`;
    expect(fila?.cerrada_desde).toBeNull();
  });
});
