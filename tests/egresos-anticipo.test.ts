// R30 · Contra la base, sobre `pnpm demo` (los anticipos están en la historia, D127 [S]):
//   · el egreso de Cable que World Office ya tenía (el contador lo registró a mano, CE-7101) no se envía: al aprobarlo
//     queda «En World Office» sin cola ni cupo;
//   · «Cruzar» (procesar Egresos sin archivos nuevos) propone el cruce del anticipo de Cable con FS-1482 y el de Centro con
//     AL-1297 (Egresos no es parte del cierre de Centro: su octubre sigue abierto); el de Circunvalar espera a que
//     Compras resuelva GC-1410;
//   · el cruce entra a la cola solo aprobado (prohibición 5), gasta un documento del cupo (11), sale al doble como NC
//     con la marca de su llave (6) y no se propone dos veces.
// Deja el cruce enviado: después de correrla, `ENTORNO=pruebas pnpm demo` deja la base como la deja el demo.
//   ENTORNO=pruebas pnpm demo && ENTORNO=pruebas pnpm vitest run tests/egresos-anticipo.test.ts
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Conector } from "../conector-wo/cliente";
import { leerAnticipos } from "../lib/anticipos";
import { procesarModulo } from "../lib/procesar";
import { aprobar, enviarPendientes } from "../nucleo/ciclo";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { conectorAlDoble } from "./_compras";

const conBase = process.env.ENTORNO === "pruebas";

describe.skipIf(!conBase)("R30: el anticipo cruzado y el CE que World Office ya tiene, sobre el demo", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const idDeSede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  const CENTRO = idDeSede("Centro");
  const CABLE = idDeSede("Cable");
  const CIRCUNVALAR = idDeSede("Circunvalar");
  const anticipoDe = (sede: string) => mes.anticipos.find((a) => a.sede === sede);

  let sql: Base;
  let contador: SupabaseClient;
  let conector: Conector;
  let hayDemo = false;

  const exigir = (nombre: string): string => {
    const valor = process.env[nombre];
    if (!valor) throw new Error(`Falta ${nombre} en .env.local`);
    return valor;
  };
  async function entrar(correo: string): Promise<SupabaseClient> {
    const cliente = createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("NEXT_PUBLIC_SUPABASE_ANON_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await cliente.auth.signInWithPassword({ email: correo, password: exigir("DEMO_PASSWORD") });
    if (error) throw new Error(`No se pudo iniciar sesión como ${correo} (${error.code ?? String(error.status)})`);
    return cliente;
  }
  const usados = async (): Promise<number> => (await sql<{ n: number }[]>`select coalesce((select usados from tope_wo where empresa_id = ${empresa} and periodo = periodo_de(now())), 0)::int as n`)[0]?.n ?? -1;
  const cruces = () => sql<{ id: string; sede_id: string; estado: string; llave_origen: string; total_centavos: string; explicacion: { datos: Record<string, string> } }[]>`
    select id, sede_id, estado::text as estado, llave_origen, total_centavos::text, explicacion from documentos
    where empresa_id = ${empresa} and modulo = 'egresos' and tipo_documento = 'CC' and explicacion -> 'datos' ->> 'tipo' = 'cruce_anticipo' and estado <> 'descartado' order by sede_id`;

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [n] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and modulo = 'egresos' and explicacion ->> 'tipo' = 'anticipo' and estado = 'confirmado'`;
    hayDemo = (n?.n ?? 0) === 3;
    contador = await entrar("contador@cecilia.test");
    conector = conectorAlDoble();
  }, 120_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
  });

  it("el pago de Cable que World Office ya tiene dice «Ya está en World Office (CE-7101)» y, aprobado, no pasa por la cola ni gasta cupo", async (contexto) => {
    if (!hayDemo) contexto.skip("Corre sobre `ENTORNO=pruebas pnpm demo`: la base no tiene los anticipos de la historia.");
    const [doc] = await sql<{ id: string; sede_id: string; estado: string; id_wo: string | null }[]>`
      select id, sede_id, estado::text as estado, id_wo from documentos where empresa_id = ${empresa} and modulo = 'egresos' and explicacion -> 'datos' ->> 'ya_en_world_office' = 'CE-7101'`;
    expect(doc?.sede_id).toBe(CABLE);
    if (!doc) return;
    if (doc.estado === "en_revision") {
      const antes = await usados();
      const r = await aprobar(contador, [doc.id]);
      expect(r.revisados).toEqual([doc.id]);
      expect(await usados()).toBe(antes);
    }
    const [despues] = await sql<{ estado: string; id_wo: string | null; en_cola: number }[]>`
      select estado::text as estado, id_wo, (select count(*)::int from cola_salida c where c.documento_id = d.id) as en_cola from documentos d where d.id = ${doc.id}`;
    expect(despues).toEqual({ estado: "confirmado", id_wo: "91001", en_cola: 0 });
  }, 120_000);

  it("antes de cruzar: Cable dice «Llegó la factura FS-1482», Centro «Llegó la factura AL-1297» con su saldo y Circunvalar que GC-1410 espera en Compras", async (contexto) => {
    if (!hayDemo) contexto.skip("Corre sobre `ENTORNO=pruebas pnpm demo`.");
    expect(await cruces()).toEqual([]);
    const vistas = await leerAnticipos(contador);
    const de = (sede: string) => vistas.find((v) => v.sede_id === sede && v.fecha.startsWith("2026-09"));
    expect([de(CABLE)?.estado, de(CABLE)?.factura]).toEqual(["factura_llego", "FS-1482"]);
    expect(de(CABLE)?.saldoQueQueda).toBe("Ninguno: el anticipo cubre lo que se debía de la factura");
    expect([de(CENTRO)?.estado, de(CENTRO)?.factura]).toEqual(["factura_llego", "AL-1297"]);
    const centro = anticipoDe("centro");
    expect(de(CENTRO)?.saldoQueQueda).toBe(`De la factura AL-1297 quedan $ ${((centro?.factura.porPagar ?? 0) - (centro?.valor ?? 0)).toLocaleString("es-CO")} por pagar`);
    expect([de(CIRCUNVALAR)?.estado, de(CIRCUNVALAR)?.factura]).toEqual(["factura_en_atencion", "GC-1410"]);
  }, 120_000);

  it("«Cruzar»: los cruces de Cable y de Centro quedan por revisar, con lo que cruza cada uno", async (contexto) => {
    if (!hayDemo) contexto.skip("Corre sobre `ENTORNO=pruebas pnpm demo`.");
    const r = await procesarModulo(contador, "egresos", {}, { conector });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.propuestas).toBe(2);
    const todos = await cruces();
    expect(todos.map((c) => c.sede_id).sort()).toEqual([CABLE, CENTRO].sort());
    const cruce = todos.find((c) => c.sede_id === CABLE);
    const deCentro = todos.find((c) => c.sede_id === CENTRO);
    const centro = anticipoDe("centro");
    expect(deCentro?.total_centavos).toBe(String(BigInt(centro?.valor ?? 0) * 100n));
    expect(deCentro?.explicacion.datos).toMatchObject({ factura: "AL-1297", saldo_anticipo: "0", saldo_factura: String(BigInt((centro?.factura.porPagar ?? 0) - (centro?.valor ?? 0)) * 100n) });
    const a = anticipoDe("cable");
    expect(cruce).toMatchObject({ sede_id: CABLE, estado: "en_revision", total_centavos: String(BigInt(a?.factura.porPagar ?? 0) * 100n) });
    expect(cruce?.llave_origen).toMatch(/^anticipo:historia:CE:\d+:wo:\d+$/);
    expect(cruce?.explicacion.datos).toMatchObject({ factura: "FS-1482", saldo_anticipo: "0", saldo_factura: "0" });
    const [lineas] = await sql<{ l: string }[]>`select string_agg(cuenta || ':' || debito_centavos || ':' || credito_centavos, ' ' order by orden) as l from lineas where documento_id = ${cruce?.id ?? null}`;
    const valor = String(BigInt(a?.factura.porPagar ?? 0) * 100n);
    expect(lineas?.l).toBe(`220505:${valor}:0 133005:0:${valor}`);
  }, 300_000);

  it("el cruce entra a la cola solo aprobado, gasta un documento del cupo, sale como NC con su marca y no se propone otra vez", async (contexto) => {
    if (!hayDemo) contexto.skip("Corre sobre `ENTORNO=pruebas pnpm demo`.");
    const cruce = (await cruces()).find((c) => c.sede_id === CABLE);
    if (!cruce) throw new Error("Falta el cruce de Cable");
    // Prohibición 5: sin aprobación no entra a la cola.
    const { data: sinAprobar } = await contador.rpc("ciclo_encolar", { p_items: [{ documento: cruce.id, cuerpo: { operacion: "crearDocContable", codigoDocumento: "NC", marca: "[X]", cuerpo: {} } }] });
    expect(JSON.stringify(sinAprobar ?? {})).not.toContain(`"encolados":["${cruce.id}"]`);
    const [enCola] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where documento_id = ${cruce.id}`;
    expect(enCola?.n).toBe(0);

    const antes = await usados();
    const aprobado = await aprobar(contador, [cruce.id]);
    expect(aprobado.fallidos).toEqual([]);
    expect(aprobado.aprobados).toEqual([cruce.id]);
    expect(await usados()).toBe(antes + 1);

    const envio = await enviarPendientes(contador, conector, { documentos: [cruce.id] });
    expect(envio.confirmados).toBeGreaterThanOrEqual(1);
    const [doc] = await sql<{ estado: string; prefijo: string; numero: number }[]>`select estado::text as estado, prefijo, numero from documentos where id = ${cruce.id}`;
    expect(doc?.estado).toBe("confirmado");
    const [enElDoble] = await sql<{ tipo: string; concepto: string }[]>`select tipo_documento as tipo, concepto from doble_wo.documentos where concepto like ${`[${doc?.prefijo}-CC-${doc?.numero}]%`}`;
    expect(enElDoble?.tipo).toBe("NC");
    expect(enElDoble?.concepto).toContain("Factura FS-1482");

    // Procesar otra vez no propone el mismo cruce, y el anticipo de Cable queda cruzado.
    const otra = await procesarModulo(contador, "egresos", {}, { conector });
    expect(otra).toMatchObject({ ok: true, propuestas: 0 });
    expect((await cruces()).length).toBe(2);
    const vista = (await leerAnticipos(contador)).find((v) => v.sede_id === CABLE && v.fecha.startsWith("2026-09"));
    expect([vista?.estado, vista?.saldo]).toEqual(["cruzado", 0n]);
  }, 300_000);
});
