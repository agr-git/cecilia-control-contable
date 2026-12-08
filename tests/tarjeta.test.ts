// R31 · La tarjeta de crédito de la empresa, contra la base, sobre `pnpm demo`:
//   · la nota de octubre (AL-1298 pasa de Café Alto de Letras a la tarjeta, más intereses y cuota de manejo) salió al
//     doble como NC, con cuenta, centro de costo y tercero en cada asiento, por la cola y con cupo; la papelería y el
//     restaurante quedan «Sin factura» y GC-1408 espera a Compras (sin sede), en el reporte «Tarjeta de crédito»;
//   · un extracto de noviembre: su nota entra a la cola solo aprobada (prohibición 5), gasta un documento del cupo
//     (11), sale como NC con la marca de su llave y no se propone dos veces, ni cargando el mismo archivo otra vez (6).
// Deja la nota de noviembre enviada: después de correrla, `ENTORNO=pruebas pnpm demo` deja la base como la deja el demo.
//   ENTORNO=pruebas pnpm demo && ENTORNO=pruebas pnpm vitest run tests/tarjeta.test.ts
import { createHash } from "node:crypto";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Conector } from "../conector-wo/cliente";
import { cargarFuente } from "../lib/fuentes";
import { procesarModulo } from "../lib/procesar";
import { aprobar, enviarPendientes } from "../nucleo/ciclo";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { conectorAlDoble } from "./_compras";

const conBase = process.env.ENTORNO === "pruebas";

describe.skipIf(!conBase)("R31: la tarjeta de crédito de la empresa, sobre el demo", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const CENTRO = String(mes.tablas.sedes.find((s) => s.nombre === "Centro")?.id ?? "");
  const CABLE = String(mes.tablas.sedes.find((s) => s.nombre === "Cable")?.id ?? "");
  const NOVIEMBRE = "fecha,comercio,valor,cuotas,tipo\n2026-11-04,LIBRERIA DEL CAFE,52300,1,compra\n2026-11-27,CUOTA DE MANEJO,32900,0,cuota_manejo\n";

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
  const notas = () => sql<{ id: string; sede_id: string; estado: string; llave_origen: string; periodo: string; prefijo: string; numero: number; total_centavos: string; explicacion: { datos: Record<string, string> } }[]>`
    select id, sede_id, estado::text as estado, llave_origen, periodo::text as periodo, prefijo, numero, total_centavos::text, explicacion from documentos
    where empresa_id = ${empresa} and modulo = 'conciliacion' and explicacion -> 'datos' ->> 'tipo' = 'tarjeta_credito' and estado <> 'descartado' order by llave_origen`;
  const lineasDe = async (id: string): Promise<string> =>
    (await sql<{ l: string }[]>`select string_agg(cuenta || ':' || coalesce(tercero, '') || ':' || coalesce(centro_costo, '') || ':' || debito_centavos || ':' || credito_centavos, ' ' order by orden) as l from lineas where documento_id = ${id}`)[0]?.l ?? "";
  async function cargarNoviembre(): Promise<void> {
    const huella = createHash("sha256").update(NOVIEMBRE).digest("hex");
    await sql`
      insert into fuentes (empresa_id, sede_id, modulo, periodo, tipo, nombre, formato, contenido, huella, ocurrencia, cargada_por)
      select ${empresa}, null, 'conciliacion', '2026-11', 'extracto_tarjeta', 'extracto-tarjeta-empresarial-noviembre.csv', 'csv', ${NOVIEMBRE}, ${huella},
        coalesce((select max(ocurrencia) from fuentes where empresa_id = ${empresa} and huella = ${huella}), 0) + 1,
        (select id from perfiles where empresa_id = ${empresa} and correo = 'contador@cecilia.test')`;
  }

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [n] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and llave_origen = 'tarjeta:2026-10-30'`;
    hayDemo = (n?.n ?? 0) === 1;
    contador = await entrar("contador@cecilia.test");
    conector = conectorAlDoble();
  }, 120_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
  });

  it("la nota de octubre salió al doble como NC con cuenta, centro de costo y tercero, y AL-1298 pasó del proveedor a la tarjeta", async (contexto) => {
    if (!hayDemo) contexto.skip("Corre sobre `ENTORNO=pruebas pnpm demo`: la base no tiene la nota de la tarjeta de octubre.");
    const [octubre] = await notas();
    expect(octubre).toMatchObject({ sede_id: CENTRO, estado: "confirmado", llave_origen: "tarjeta:2026-10-30", periodo: "2026-10", total_centavos: String((347_760n + 41_380n + 32_900n) * 100n) });
    expect(octubre?.explicacion.datos).toMatchObject({ numeros: "AL-1298", cargos: "si" });
    expect(await lineasDe(octubre?.id ?? "")).toBe([
      "220505:900100008:CC-03:34776000:0", "210520:900200001:CC-03:0:34776000",
      "530520:900200001:CC-01:4138000:0", "530505:900200001:CC-01:3290000:0", "210520:900200001:CC-01:0:7428000",
    ].join(" "));
    const [enElDoble] = await sql<{ tipo: string; concepto: string; cuerpo: { asientos: { centroCostosId: number; cuentaContableId: number; terceroId: number }[] } }[]>`
      select tipo_documento as tipo, concepto, cuerpo from doble_wo.documentos where concepto like ${`[${octubre?.prefijo}-CC-${octubre?.numero}]%`}`;
    expect(enElDoble?.tipo).toBe("NC");
    expect(enElDoble?.concepto).toContain("Liquidación Tarjeta de crédito, corte del 2026-10-30");
    expect(enElDoble?.cuerpo.asientos).toHaveLength(5);
    for (const a of enElDoble?.cuerpo.asientos ?? []) expect([a.centroCostosId, a.cuentaContableId, a.terceroId].every((x) => x > 0)).toBe(true);
    const [cola] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where documento_id = ${octubre?.id ?? null}`;
    expect(cola?.n).toBe(1);
  }, 120_000);

  it("el reporte «Tarjeta de crédito» dice cada línea y lo que falta: dos sin factura y GC-1408 en Compras", async (contexto) => {
    if (!hayDemo) contexto.skip("Corre sobre `ENTORNO=pruebas pnpm demo`.");
    const { data: reporte } = await contador.from("reportes").select("sede_id, titulo, nota, filas").eq("modulo", "conciliacion").eq("periodo", "2026-10").eq("titulo", "Tarjeta de crédito").single();
    expect(reporte?.sede_id).toBeNull();
    expect(reporte?.nota).toContain("1 compra cruzada por $ 347.760, 2 sin factura por $ 300.400, 1 por revisar e intereses y cuota de manejo por $ 74.280");
    const filas = (reporte?.filas ?? []) as Record<string, string>[];
    expect(filas.map((f) => f["Qué pasó"])).toEqual([
      "Sin factura", "Pago a la tarjeta: lo trae el extracto del banco, no va en la nota", "Sin factura",
      "Llegó la factura GC-1408, en «Necesita atención» de Compras", "Cruzada con la factura AL-1298 (Circunvalar)", "En la nota del mes", "En la nota del mes",
    ]);
    const { data: abiertas } = await contador.from("excepciones").select("motivo, sede_id").eq("modulo", "conciliacion").like("motivo", "tarjeta_%").eq("estado", "abierta");
    expect((abiertas ?? []).map((x) => x.motivo).sort()).toEqual(["tarjeta_por_revisar", "tarjeta_sin_factura", "tarjeta_sin_factura"]);
    expect((abiertas ?? []).every((x) => x.sede_id === null)).toBe(true);
  }, 120_000);

  it("la nota de noviembre entra a la cola solo aprobada, gasta un documento del cupo, sale como NC con su marca y no se propone otra vez", async (contexto) => {
    if (!hayDemo) contexto.skip("Corre sobre `ENTORNO=pruebas pnpm demo`.");
    await cargarNoviembre();
    const r = await procesarModulo(contador, "conciliacion", {}, { conector });
    expect(r.ok, r.ok ? "" : r.mensaje).toBe(true);
    const nota = (await notas()).find((n) => n.llave_origen === "tarjeta:2026-11-27");
    expect(nota).toMatchObject({ sede_id: CENTRO, estado: "en_revision", periodo: "2026-11", total_centavos: "3290000" });
    if (!nota) return;
    expect(await lineasDe(nota.id)).toBe("530505:900200001:CC-01:3290000:0 210520:900200001:CC-01:0:3290000");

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

    // Prohibición 6: el mismo extracto cargado otra vez no propone otra nota.
    await cargarNoviembre();
    const otra = await procesarModulo(contador, "conciliacion", {}, { conector });
    expect(otra).toMatchObject({ ok: true, propuestas: 0 });
    expect((await notas()).filter((n) => n.periodo === "2026-11")).toHaveLength(1);
  }, 300_000);

  it("el extracto se carga sin sede, solo por quien carga Conciliación en toda la empresa", async (contexto) => {
    if (!hayDemo) contexto.skip("Corre sobre `ENTORNO=pruebas pnpm demo`.");
    const perfilDe = async (correo: string) => (await sql<{ id: string; empresa_id: string }[]>`select id, empresa_id from perfiles where correo = ${correo}`)[0]!;
    const datos = { sede_id: CABLE, modulo: "conciliacion", tipo: "extracto_tarjeta", nombre: "extracto-tarjeta-prueba.csv", contenido: "fecha,comercio,valor,cuotas,tipo\n2026-11-28,CUOTA DE MANEJO,1000,0,cuota_manejo\n", periodo: "2026-11" };
    const deCable = await cargarFuente(await entrar("cable@cecilia.test"), await perfilDe("cable@cecilia.test"), datos);
    expect(deCable.ok).toBe(false);
    if (!deCable.ok) expect(deCable.mensaje).toContain("es de toda la empresa: lo carga quien puede cargar en Conciliación bancaria en todas las sedes");
    const duena = await cargarFuente(await entrar("cecilia@cecilia.test"), await perfilDe("cecilia@cecilia.test"), datos);
    expect(duena.ok).toBe(true);
    if (!duena.ok) return;
    const [fuente] = await sql<{ sede_id: string | null }[]>`select sede_id from fuentes where id = ${duena.id}`;
    expect(fuente?.sede_id).toBeNull();
    await sql`delete from fuentes where id = ${duena.id} and estado = 'pendiente'`;
  }, 120_000);
});
