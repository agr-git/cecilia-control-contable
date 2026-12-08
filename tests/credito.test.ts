// R32 · El crédito bancario, contra la base, sobre `pnpm demo`:
//   · la cuota 7 de octubre (la que el banco cobró con 15.300 de más en el interés) salió al doble como NC, con cuenta,
//     centro de costo y tercero en cada asiento, por la cola y con cupo; el desembolso de marzo y las cuotas 1 a 6 están
//     en la historia con las mismas llaves; el reporte «Créditos» y la excepción dicen la diferencia con su cálculo;
//   · el extracto de Centro de noviembre: la cuota 8 entra a la cola solo aprobada (prohibición 5), gasta un documento
//     del cupo (11), sale como NC con la marca de su llave y no se propone dos veces (6); el desembolso tampoco;
//   · el alta del crédito: solo quien aprueba Conciliación en toda la empresa, y queda en la bitácora.
// Deja la cuota de noviembre enviada: después de correrla, `ENTORNO=pruebas pnpm demo` deja la base como la deja el demo.
//   ENTORNO=pruebas pnpm demo && ENTORNO=pruebas pnpm vitest run tests/credito.test.ts
import { createHash } from "node:crypto";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Conector } from "../conector-wo/cliente";
import { procesarModulo } from "../lib/procesar";
import { aprobar, enviarPendientes } from "../nucleo/ciclo";
import { abrirBase, type Base } from "../scripts/_base";
import { CREDITO, tablaDelCredito } from "../simulador/bancos";
import { generarMes } from "../simulador/index";
import { conectorAlDoble } from "./_compras";

const conBase = process.env.ENTORNO === "pruebas";

describe.skipIf(!conBase)("R32: el crédito bancario, sobre el demo", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const CENTRO = String(mes.tablas.sedes.find((s) => s.nombre === "Centro")?.id ?? "");
  const cuotas = tablaDelCredito().cuotas;
  const octubre = cuotas[7]!;
  const noviembre = cuotas[8]!;
  const EXTRACTO_DE_NOVIEMBRE = `fecha,descripcion,referencia,valor\n${noviembre.fecha},DEBITO CUOTA CREDITO,${CREDITO.numero},${-(noviembre.capital + noviembre.interes)}\n`;
  const LLAVE = (evento: string): string => `credito:${CREDITO.numero}:${evento}`;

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
  const notas = () => sql<{ id: string; sede_id: string; estado: string; llave_origen: string; periodo: string; prefijo: string; numero: number; total_centavos: string }[]>`
    select id, sede_id, estado::text as estado, llave_origen, periodo::text as periodo, prefijo, numero, total_centavos::text from documentos
    where empresa_id = ${empresa} and modulo = 'conciliacion' and explicacion -> 'datos' ->> 'tipo' = 'credito_bancario' and estado <> 'descartado' order by fecha, llave_origen`;
  const lineasDe = async (id: string): Promise<string> =>
    (await sql<{ l: string }[]>`select string_agg(cuenta || ':' || coalesce(tercero, '') || ':' || coalesce(centro_costo, '') || ':' || debito_centavos || ':' || credito_centavos, ' ' order by orden) as l from lineas where documento_id = ${id}`)[0]?.l ?? "";
  async function cargarNoviembre(): Promise<void> {
    const huella = createHash("sha256").update(EXTRACTO_DE_NOVIEMBRE).digest("hex");
    await sql`
      insert into fuentes (empresa_id, sede_id, modulo, periodo, tipo, nombre, formato, contenido, huella, ocurrencia, cargada_por)
      select ${empresa}, ${CENTRO}, 'conciliacion', '2026-11', 'extracto', 'extracto-centro-noviembre.csv', 'csv', ${EXTRACTO_DE_NOVIEMBRE}, ${huella},
        coalesce((select max(ocurrencia) from fuentes where empresa_id = ${empresa} and huella = ${huella}), 0) + 1,
        (select id from perfiles where empresa_id = ${empresa} and correo = 'contador@cecilia.test')`;
  }

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [n] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and llave_origen = ${LLAVE("cuota:7")}`;
    hayDemo = (n?.n ?? 0) === 1;
    contador = await entrar("contador@cecilia.test");
    conector = conectorAlDoble();
  }, 120_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
  });

  it("la cuota 7 de octubre salió al doble como NC con lo que cobró el banco; el desembolso y las cuotas 1 a 6 están en la historia", async (contexto) => {
    if (!hayDemo) contexto.skip("Corre sobre `ENTORNO=pruebas pnpm demo`: la base no tiene la nota de la cuota de octubre.");
    const todas = await notas();
    expect(todas.map((n) => n.llave_origen)).toEqual([LLAVE("desembolso"), ...[1, 2, 3, 4, 5, 6, 7].map((k) => LLAVE(`cuota:${k}`))]);
    expect(todas.every((n) => n.sede_id === CENTRO && n.estado === "confirmado")).toBe(true);
    const siete = todas.at(-1)!;
    const cobrado = (octubre.capital + octubre.interes) * 100n;
    expect(siete).toMatchObject({ periodo: "2026-10", total_centavos: cobrado.toString() });
    expect(cobrado).toBe(216_642_700n);
    expect(await lineasDe(siete.id)).toBe([
      `210505:${CREDITO.banco}:CC-01:${octubre.capital * 100n}:0`, `530520:${CREDITO.banco}:CC-01:${octubre.interes * 100n}:0`, `111005:${CREDITO.banco}:CC-01:0:${cobrado}`,
    ].join(" "));
    const [enElDoble] = await sql<{ tipo: string; concepto: string; cuerpo: { asientos: { centroCostosId: number; cuentaContableId: number; terceroId: number }[] } }[]>`
      select tipo_documento as tipo, concepto, cuerpo from doble_wo.documentos where concepto like ${`[${siete.prefijo}-CC-${siete.numero}]%`}`;
    expect(enElDoble?.tipo).toBe("NC");
    expect(enElDoble?.concepto).toContain(`Liquidación Crédito ${CREDITO.numero}, cuota 7 de 36`);
    expect(enElDoble?.cuerpo.asientos).toHaveLength(3);
    for (const a of enElDoble?.cuerpo.asientos ?? []) expect([a.centroCostosId, a.cuentaContableId, a.terceroId].every((x) => x > 0)).toBe(true);
    const [cola] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where documento_id = ${siete.id}`;
    expect(cola?.n).toBe(1);
  }, 120_000);

  it("«Créditos» y «Por revisar» dicen la diferencia del banco con su cálculo", async (contexto) => {
    if (!hayDemo) contexto.skip("Corre sobre `ENTORNO=pruebas pnpm demo`.");
    const { data: reporte } = await contador.from("reportes").select("sede_id, nota, filas").eq("modulo", "conciliacion").eq("periodo", "2026-10").eq("titulo", "Créditos").single();
    expect(reporte?.sede_id).toBeNull();
    expect(reporte?.nota).toContain("el banco cobró $ 2.166.427 y la cuota recalculada es $ 2.151.127: diferencia de $ 15.300");
    const filas = (reporte?.filas ?? []) as Record<string, string>[];
    expect(filas.map((f) => f["Cuota"])).toEqual(["Desembolso", "1", "2", "3", "4", "5", "6", "7"]);
    expect(filas.slice(0, 7).every((f) => f["Qué pasó"]?.startsWith("En World Office"))).toBe(true);
    expect(filas.at(-1)).toMatchObject({ Diferencia: "$ 15.300", "Cobró el banco": "$ 2.166.427" });
    const { data: abiertas } = await contador.from("excepciones").select("motivo, sede_id, detalle").eq("modulo", "conciliacion").eq("motivo", "credito_por_revisar").eq("estado", "abierta");
    expect((abiertas ?? []).map((x) => (x.detalle as Record<string, string>)["cuota"])).toEqual(["7"]);
    expect(abiertas?.[0]?.sede_id).toBeNull();
  }, 120_000);

  it("la cuota 8 de noviembre entra a la cola solo aprobada, gasta un documento del cupo, sale como NC y no se propone otra vez; el desembolso tampoco", async (contexto) => {
    if (!hayDemo) contexto.skip("Corre sobre `ENTORNO=pruebas pnpm demo`.");
    await cargarNoviembre();
    const r = await procesarModulo(contador, "conciliacion", {}, { conector });
    expect(r.ok, r.ok ? "" : r.mensaje).toBe(true);
    const nota = (await notas()).find((n) => n.llave_origen === LLAVE("cuota:8"));
    expect(nota).toMatchObject({ sede_id: CENTRO, estado: "en_revision", periodo: "2026-11", total_centavos: ((noviembre.capital + noviembre.interes) * 100n).toString() });
    if (!nota) return;

    // Prohibición 5: sin aprobación no entra a la cola.
    const { data: sinAprobar } = await contador.rpc("ciclo_encolar", { p_items: [{ documento: nota.id, cuerpo: { operacion: "crearDocContable", codigoDocumento: "NC", marca: "[X]", cuerpo: {} } }] });
    expect(JSON.stringify(sinAprobar ?? {})).not.toContain(`"encolados":["${nota.id}"]`);
    const [enCola] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where documento_id = ${nota.id}`;
    expect(enCola?.n).toBe(0);

    const antes = await usados();
    const aprobado = await aprobar(contador, [nota.id]);
    expect(aprobado.fallidos).toEqual([]);
    expect(await usados()).toBe(antes + 1);
    const envio = await enviarPendientes(contador, conector, { documentos: [nota.id] });
    expect(envio.confirmados).toBeGreaterThanOrEqual(1);
    const [doc] = await sql<{ estado: string; prefijo: string; numero: number }[]>`select estado::text as estado, prefijo, numero from documentos where id = ${nota.id}`;
    expect(doc?.estado).toBe("confirmado");
    const [enElDoble] = await sql<{ tipo: string }[]>`select tipo_documento as tipo from doble_wo.documentos where concepto like ${`[${doc?.prefijo}-CC-${doc?.numero}]%`}`;
    expect(enElDoble?.tipo).toBe("NC");

    // Prohibición 6: el mismo extracto cargado otra vez no propone otra cuota, ni el desembolso.
    await cargarNoviembre();
    const otra = await procesarModulo(contador, "conciliacion", {}, { conector });
    expect(otra).toMatchObject({ ok: true, propuestas: 0 });
    const despues = await notas();
    expect(despues.filter((n) => n.llave_origen === LLAVE("cuota:8"))).toHaveLength(1);
    expect(despues.filter((n) => n.llave_origen === LLAVE("desembolso"))).toHaveLength(1);
    // Y la base no deja guardar otro documento con la llave del desembolso (puerta 6).
    const [desembolso] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and llave_origen = ${LLAVE("desembolso")}`;
    await expect(sql`
      insert into documentos (empresa_id, sede_id, modulo, periodo, fecha, clase, tipo_documento, tercero, estado, llave_origen, total_centavos, explicacion, creado_por)
      select empresa_id, sede_id, modulo, '2026-11', '2026-11-20', clase, tipo_documento, tercero, 'en_revision', llave_origen, total_centavos, explicacion, creado_por
      from documentos where id = ${desembolso?.id ?? null}`).rejects.toThrow();
  }, 300_000);

  it("el alta del crédito: solo quien aprueba Conciliación en toda la empresa, y queda en la bitácora", async (contexto) => {
    if (!hayDemo) contexto.skip("Corre sobre `ENTORNO=pruebas pnpm demo`.");
    const datos = { p_numero: "CR-PRUEBA-R32", p_banco: CREDITO.banco, p_sede: CENTRO, p_valor_centavos: 1_000_000_00, p_tasa_mensual: "0.012", p_plazo: 12, p_desembolso: "2026-11-20" };
    const colaboradora = await entrar("centro@cecilia.test");
    const { error: sinPermiso } = await colaboradora.rpc("credito_alta", datos);
    expect(sinPermiso?.code).toBe("42501");
    const { data: id, error } = await contador.rpc("credito_alta", datos);
    expect(error).toBeNull();
    try {
      const { data: visto } = await contador.from("creditos").select("numero, tasa_mensual, plazo").eq("id", String(id)).single();
      expect(visto).toMatchObject({ numero: "CR-PRUEBA-R32", tasa_mensual: "0.012", plazo: 12 });
      const { data: deLaColaboradora } = await colaboradora.from("creditos").select("id");
      expect(deLaColaboradora ?? []).toEqual([]);
      const [bitacora] = await sql<{ n: number }[]>`select count(*)::int as n from bitacora where entidad = 'creditos' and entidad_id = ${String(id)} and accion = 'credito.alta'`;
      expect(bitacora?.n).toBe(1);
      const { error: repetido } = await contador.rpc("credito_alta", datos);
      expect(repetido).not.toBeNull();
    } finally {
      await sql`delete from bitacora where entidad = 'creditos' and entidad_id = ${String(id)}`;
      await sql`delete from creditos where id = ${String(id)}`;
    }
  }, 120_000);
});
