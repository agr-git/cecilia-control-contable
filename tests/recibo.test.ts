// R3 · Recibo del bien en Mi sede (tasks/r3-recibo-del-bien.md), contra la base de pruebas.
// La sede confirma lo que llegó de una compra que causó World Office; el recibo es un dato de la plataforma (la API
// de World Office no expone los eventos RADIAN). Cada usuario inicia sesión con la llave pública, como el navegador:
// todo pasa por la seguridad por fila.
// Necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/recibo.test.ts
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deshacerRecibo, pendientesDeRecibo, registrarRecibo, reciboDeLaCompra, revisarRecibos } from "../lib/recibos";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { leerYProcesarCompras } from "./_compras";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";
const HOY = "2026-11-10";

describe.skipIf(!conBase)("recibo del bien (R3)", { timeout: 120_000 }, () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const idDeSede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  const CIRCUNVALAR = idDeSede("Circunvalar");
  const CABLE = idDeSede("Cable");
  const compra = (prefijo: string, numero: string) => {
    const c = mes.doble.comprasDian.find((x) => x.prefijoExterno === prefijo && x.numeroExterno === numero && x.historia !== "duplicada_otro_id");
    if (!c) throw new Error(`No está sembrada la compra ${prefijo}-${numero}`);
    return c;
  };
  // La historia de la siembra: Circunvalar no ha confirmado el aseo (a crédito); Cable confirmó distinto las frutas.
  const ASEO_CIRCUNVALAR = compra("AT", "1373");
  const idDistinta = Number(mes.tablas.recibos_bien.find((r) => r.como === "distinto")?.id_wo);
  const FRUTAS_CABLE = mes.doble.comprasDian.find((c) => c.id === idDistinta) ?? compra("DT", "0");
  const AGUACATES = FRUTAS_CABLE.reglones.find((r) => r.concepto === "Aguacate")?.cantidad ?? 0;
  const AREPAS_CIRCUNVALAR = compra("DL", "1225"); // de contado

  let sql: Base;
  let contador: SupabaseClient;
  let circunvalar: SupabaseClient;
  let cable: SupabaseClient;
  let inicio = "";
  let antes: Record<string, number> = {};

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
  const documentoDe = async (idWo: number): Promise<string> => {
    const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and llave_origen = ${`wo:${idWo}`} and estado <> 'descartado'`;
    if (!doc) throw new Error(`No hay documento para la compra ${idWo}`);
    return doc.id;
  };
  const abiertas = async (motivo: string, idWo: number) =>
    sql<{ id: string; sede_id: string; detalle: Record<string, string>; siguiente_accion: string }[]>`
      select x.id, x.sede_id, x.detalle, x.siguiente_accion from excepciones x join documentos d on d.id = x.documento_id
      where x.empresa_id = ${empresa} and x.motivo = ${motivo} and x.estado = 'abierta' and d.llave_origen = ${`wo:${idWo}`}`;

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Esta prueba parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteosDeLaEmpresa(sql, empresa);
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    contador = await entrar("contador@cecilia.test");
    circunvalar = await entrar("circunvalar@cecilia.test");
    cable = await entrar("cable@cecilia.test");
    const procesado = await leerYProcesarCompras(contador);
    expect(procesado.ok).toBe(true);
    const revision = await revisarRecibos(contador, HOY);
    expect(revision.ok).toBe(true);
  }, 120_000);

  afterAll(async () => {
    if (!sql) return;
    await limpiarDesde(sql, empresa, inicio);
    expect(await conteosDeLaEmpresa(sql, empresa)).toEqual(antes);
    await sql.end({ timeout: 5 });
  });

  it("la colaboradora de Circunvalar ve y confirma solo compras de Circunvalar; por la API lee cero recibos de otra sede", async () => {
    const pendientes = await pendientesDeRecibo(circunvalar);
    expect(pendientes.map((p) => p.id_wo)).toEqual([ASEO_CIRCUNVALAR.id]);
    const [aseo] = pendientes;
    expect(aseo?.proveedor).toBe("Aseo Total S.A.S.");
    expect(aseo?.renglones.map((r) => r.descripcion)).toEqual(ASEO_CIRCUNVALAR.reglones.map((r) => r.concepto));

    // La siembra tiene recibos de las tres sedes; Circunvalar solo lee los suyos.
    const [otras] = await sql<{ n: number }[]>`select count(*)::int as n from recibos_bien where empresa_id = ${empresa} and sede_id <> ${CIRCUNVALAR}`;
    expect(otras?.n ?? 0).toBeGreaterThan(0);
    const { data, error } = await circunvalar.from("recibos_bien").select("id, sede_id");
    expect(error).toBeNull();
    expect((data ?? []).length).toBeGreaterThan(0);
    expect((data ?? []).filter((r) => r.sede_id !== CIRCUNVALAR)).toEqual([]);

    // Confirmar una compra de Cable no se puede, ni con el identificador del documento a la mano.
    const deCable = await registrarRecibo(circunvalar, { documento: await documentoDe(FRUTAS_CABLE.id), como: "todo", hoy: HOY });
    expect(deCable.ok).toBe(false);
    expect((await pendientesDeRecibo(cable)).map((p) => p.id_wo)).not.toContain(ASEO_CIRCUNVALAR.id);
  });

  it("una compra a crédito sin recibo a los N días da «sin recibo del bien»; una de contado, no", async () => {
    const aseo = await abiertas("sin_recibo_del_bien", ASEO_CIRCUNVALAR.id);
    expect(aseo).toHaveLength(1);
    expect(aseo[0]?.sede_id).toBe(CIRCUNVALAR);
    expect(aseo[0]?.siguiente_accion).toMatch(/Mi sede/);
    expect(aseo[0]?.siguiente_accion).toMatch(/auxiliar/i);

    // Sin su recibo, las arepas de contado no piden nada; se marca deshecho solo para la prueba.
    await sql`update recibos_bien set deshecho_en = now() where empresa_id = ${empresa} and id_wo = ${AREPAS_CIRCUNVALAR.id} and deshecho_en is null`;
    try {
      expect((await revisarRecibos(contador, HOY)).ok).toBe(true);
      expect(await abiertas("sin_recibo_del_bien", AREPAS_CIRCUNVALAR.id)).toHaveLength(0);
      expect((await pendientesDeRecibo(circunvalar)).map((p) => p.id_wo)).toContain(AREPAS_CIRCUNVALAR.id);
    } finally {
      await sql`update recibos_bien set deshecho_en = null where empresa_id = ${empresa} and id_wo = ${AREPAS_CIRCUNVALAR.id} and registrado_en < ${inicio}::timestamptz`;
    }
    // Antes de los N días, tampoco: el aseo es del 23 de octubre y N empieza en 3.
    const [parametro] = await sql<{ valor: string; estado: string }[]>`select valor, estado from parametros where empresa_id = ${empresa} and clave = 'compras.recibo_dias'`;
    expect(parametro).toEqual({ valor: "3", estado: "supuesto" });
    expect((await revisarRecibos(contador, "2026-10-25")).ok).toBe(true);
    expect(await abiertas("sin_recibo_del_bien", ASEO_CIRCUNVALAR.id)).toHaveLength(0);
    expect((await revisarRecibos(contador, HOY)).ok).toBe(true);
    expect(await abiertas("sin_recibo_del_bien", ASEO_CIRCUNVALAR.id)).toHaveLength(1);
  });

  it("«Llegó todo» se deshace dentro de la ventana y no después", async () => {
    const documento = await documentoDe(ASEO_CIRCUNVALAR.id);
    const hecho = await registrarRecibo(circunvalar, { documento, como: "todo", hoy: HOY });
    expect(hecho.ok).toBe(true);
    if (!hecho.ok) return;
    expect((await pendientesDeRecibo(circunvalar)).map((p) => p.id_wo)).not.toContain(ASEO_CIRCUNVALAR.id);
    expect(await abiertas("sin_recibo_del_bien", ASEO_CIRCUNVALAR.id)).toHaveLength(0);

    // Otra persona no deshace lo que confirmó la sede.
    expect((await deshacerRecibo(contador, hecho.id, HOY)).ok).toBe(false);
    const deshecho = await deshacerRecibo(circunvalar, hecho.id, HOY);
    expect(deshecho.ok).toBe(true);
    expect((await pendientesDeRecibo(circunvalar)).map((p) => p.id_wo)).toContain(ASEO_CIRCUNVALAR.id);
    expect(await abiertas("sin_recibo_del_bien", ASEO_CIRCUNVALAR.id)).toHaveLength(1);

    // Pasada la ventana (aquí se adelanta su vencimiento con la conexión de migraciones), ya no se deshace.
    const otra = await registrarRecibo(circunvalar, { documento, como: "todo", hoy: HOY });
    expect(otra.ok).toBe(true);
    if (!otra.ok) return;
    await sql`update recibos_bien set deshacer_hasta = now() - interval '1 second' where id = ${otra.id}`;
    const tarde = await deshacerRecibo(circunvalar, otra.id, HOY);
    expect(tarde.ok).toBe(false);
    if (!tarde.ok) expect(tarde.mensaje).toMatch(/5 segundos/);
    const vigente = await reciboDeLaCompra(contador, ASEO_CIRCUNVALAR.id);
    expect(vigente?.id).toBe(otra.id);
    expect(vigente?.quien).toBe("Luz Dary Henao");
  });

  it("«Llegó distinto» abre la excepción con la diferencia exacta por renglón", async () => {
    // La de la siembra: a Cable le llegaron 6 aguacates menos de los facturados en una compra de frutas.
    expect(FRUTAS_CABLE.prefijoExterno).toBe("DT");
    const frutas = await abiertas("recibido_distinto", FRUTAS_CABLE.id);
    expect(frutas).toHaveLength(1);
    expect(frutas[0]?.sede_id).toBe(CABLE);
    expect(frutas[0]?.detalle.diferencia).toBe(`Aguacate: facturado ${AGUACATES}, recibido ${AGUACATES - 6} (faltan 6)`);
    expect(frutas[0]?.siguiente_accion).toMatch(/nota crédito/);

    // Una nueva, en vivo: del aseo de Circunvalar llegaron 4 galones de detergente y 8 de desinfectante.
    const [detergente, desinfectante, bolsas] = ASEO_CIRCUNVALAR.reglones;
    const documento = await documentoDe(ASEO_CIRCUNVALAR.id);
    // Falta la cantidad de un renglón: no se guarda nada.
    const incompleta = await registrarRecibo(circunvalar, { documento, como: "distinto", hoy: HOY, cantidades: { [String(detergente?.id)]: "1" } });
    expect(incompleta.ok).toBe(false);
    const hecho = await registrarRecibo(circunvalar, {
      documento, como: "distinto", hoy: HOY, nota: "Un galón llegó roto",
      cantidades: {
        [String(detergente?.id)]: String((detergente?.cantidad ?? 0) - 1), [String(desinfectante?.id)]: String((desinfectante?.cantidad ?? 0) + 1), [String(bolsas?.id)]: String(bolsas?.cantidad ?? 0),
      },
    });
    expect(hecho).toMatchObject({ ok: true, diferencias: 2 });
    const aseo = await abiertas("recibido_distinto", ASEO_CIRCUNVALAR.id);
    expect(aseo).toHaveLength(1);
    expect(aseo[0]?.detalle.diferencia).toBe(
      `${detergente?.concepto}: facturado ${detergente?.cantidad}, recibido ${(detergente?.cantidad ?? 0) - 1} (falta 1); ` +
        `${desinfectante?.concepto}: facturado ${desinfectante?.cantidad}, recibido ${(desinfectante?.cantidad ?? 0) + 1} (sobra 1)`,
    );
    expect(aseo[0]?.detalle.nota).toBe("Un galón llegó roto");
    // Una cantidad que no es un número no se guarda.
    const mala = await registrarRecibo(circunvalar, { documento, como: "distinto", hoy: HOY, cantidades: { [String(detergente?.id)]: "tres" } });
    expect(mala.ok).toBe(false);
  });

  it("el recibo no se edita ni se borra por la API; uno nuevo lo reemplaza y la bitácora guarda los dos", async () => {
    const vigente = await reciboDeLaCompra(contador, ASEO_CIRCUNVALAR.id);
    expect(vigente?.como).toBe("distinto");
    for (const cliente of [circunvalar, contador]) {
      const cambio = await cliente.from("recibos_bien").update({ nota: "otra" }).eq("id", vigente?.id ?? "").select("id");
      expect(cambio.error !== null || (cambio.data ?? []).length === 0).toBe(true);
      const borrado = await cliente.from("recibos_bien").delete().eq("id", vigente?.id ?? "").select("id");
      expect(borrado.error !== null || (borrado.data ?? []).length === 0).toBe(true);
      const nuevo = await cliente.from("recibos_bien").insert({ empresa_id: empresa, id_wo: ASEO_CIRCUNVALAR.id, sede_id: CIRCUNVALAR, como: "todo" }).select("id");
      expect(nuevo.error).not.toBeNull();
    }
    const [intacto] = await sql<{ nota: string }[]>`select nota from recibos_bien where id = ${vigente?.id ?? ""}`;
    expect(intacto?.nota).toBe("Un galón llegó roto");

    // Se contó otra vez: llegó todo. Reemplaza al anterior, que queda guardado, y la diferencia se resuelve.
    const reemplazo = await registrarRecibo(circunvalar, { documento: await documentoDe(ASEO_CIRCUNVALAR.id), como: "todo", hoy: HOY });
    expect(reemplazo.ok).toBe(true);
    if (!reemplazo.ok) return;
    const filas = await sql<{ id: string; reemplaza: string | null; reemplazado_por: string | null }[]>`
      select id, reemplaza, reemplazado_por from recibos_bien where empresa_id = ${empresa} and id_wo = ${ASEO_CIRCUNVALAR.id} and deshecho_en is null order by registrado_en`;
    expect(filas.at(-1)?.id).toBe(reemplazo.id);
    expect(filas.at(-1)?.reemplaza).toBe(vigente?.id);
    expect(filas.find((f) => f.id === vigente?.id)?.reemplazado_por).toBe(reemplazo.id);
    expect(await abiertas("recibido_distinto", ASEO_CIRCUNVALAR.id)).toHaveLength(0);
    const rastro = await sql<{ entidad_id: string }[]>`
      select entidad_id from bitacora where empresa_id = ${empresa} and accion = 'recibo.registrar' and creado_en >= ${inicio}::timestamptz and detalle ->> 'id_wo' = ${String(ASEO_CIRCUNVALAR.id)}`;
    expect(rastro.map((b) => b.entidad_id)).toEqual(expect.arrayContaining([vigente?.id, reemplazo.id]));
  });
});
