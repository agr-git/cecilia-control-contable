// Criterio de hecho de B9 contra la base de pruebas: ningún error de red ni cambio hecho a mano en World Office
// deja un documento duplicado o perdido; un documento enviado se corrige solo por reverso; y las partidas abiertas
// del archivo histórico se cruzan con los pagos de octubre.
// El conector es el cliente HTTP real; su `fetch` entrega la petición al manejador del doble (el mismo de
// /api/doble-wo) con su almacén en la base (esquema doble_wo). Las fallas se arman con la conexión de
// migraciones en doble_wo.fallas: es la única manera de armarlas, y la aplicación no tiene con qué.
// Necesita la base recién sembrada y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/robustez.test.ts
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { almacenDeSupabase } from "../app/api/doble-wo/_doble/almacen-supabase";
import { atender } from "../app/api/doble-wo/_doble/servidor";
import { crearConector, type Conector } from "../conector-wo/cliente";
import { procesarModulo } from "../lib/procesar";
import { aprobar, enviarPendientes, reabrirPeriodo, reversar, revisarConfirmados, verificarInciertos } from "../nucleo/ciclo";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { leerYProcesarCompras } from "./_compras";
import { conteosDeLaEmpresa, enElDobleDe, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";
const SIN_PERMISO = "42501";
const TOKEN = `token-de-prueba-${randomUUID()}`;
const BASE_DEL_DOBLE = "http://doble.test/api/doble-wo";
const SIN_ESPERA = { esperaBaseMs: 0 };

describe.skipIf(!conBase)("robustez de la salida, reverso y partidas abiertas (B9)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const idDeSede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  const CENTRO = idDeSede("Centro");
  const CABLE = idDeSede("Cable");

  let sql: Base;
  let contador: SupabaseClient;
  let duena: SupabaseClient;
  let cable: SupabaseClient;
  let conector: Conector;
  let inicio = "";
  let antes: Record<string, number> = {};
  const confirmados: string[] = [];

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
  const estadoDe = async (id: string) => {
    const [doc] = await sql<{ estado: string; prefijo: string | null; numero: string | null; id_wo: string | null; tipo_documento: string; fecha: string; periodo: string; total_centavos: string; reversa_a: string | null; version: number }[]>`
      select estado, prefijo, numero::text, id_wo, tipo_documento, fecha::text, periodo, total_centavos::text, reversa_a, version from documentos where id = ${id}`;
    if (!doc) throw new Error(`No existe el documento ${id}`);
    return doc;
  };
  // R1: el envío se reconoce en el doble por la marca del concepto ([PLT-<tipo>-<número>]).
  const enElDoble = async (id: string): Promise<number> => enElDobleDe(sql, await estadoDe(id));
  const armar = async (tipo: "tiempo_agotado" | "corte" | "ilegible", guardar: boolean, veces = 1, en: "crear" | "consultar" = "crear"): Promise<void> => {
    // La demora pasa de sobra el tiempo del conector (3 s): el conector se cansa antes de que el doble responda.
    for (let k = 0; k < veces; k += 1) await sql`insert into doble_wo.fallas (tipo, guardar, demora_ms, en) values (${tipo}, ${guardar}, 6000, ${en})`;
  };
  const siguientePorRevisar = async (sede: string): Promise<string> => {
    const [doc] = await sql<{ id: string }[]>`
      select id from documentos where empresa_id = ${empresa} and sede_id = ${sede} and modulo = 'egresos' and estado = 'en_revision' and tipo_documento = 'CE' order by fecha, id limit 1`;
    if (!doc) throw new Error("No quedan egresos por revisar");
    return doc.id;
  };
  const aprobado = async (sede: string): Promise<string> => {
    const id = await siguientePorRevisar(sede);
    expect((await aprobar(contador, [id])).aprobados).toEqual([id]);
    return id;
  };
  const cola = async (id: string) => sql<{ intento: number; estado: string }[]>`select intento, estado from cola_salida where documento_id = ${id} order by version, intento`;

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Esta prueba parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteosDeLaEmpresa(sql, empresa);
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    contador = await entrar("contador@cecilia.test");
    duena = await entrar("cecilia@cecilia.test");
    cable = await entrar("cable@cecilia.test");

    const almacen = almacenDeSupabase();
    conector = crearConector({
      variables: { WO_API_BASE_URL: BASE_DEL_DOBLE, WO_API_TOKEN: TOKEN },
      // Holgado: el doble lee su catálogo en la base, y una petición normal no debe agotarse por la latencia.
      tiempoMs: 3_000,
      registrar: () => undefined,
      // Como un navegador: si el conector aborta, la petición se corta aunque el doble siga trabajando.
      fetch: (entrada, init) => {
        const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.toString() : entrada.url;
        return new Promise<Response>((resolver, rechazar) => {
          init?.signal?.addEventListener("abort", () => rechazar(new DOMException("La petición se abortó", "AbortError")));
          atender(new Request(url, { ...init, signal: null }), almacen, TOKEN).then(resolver, rechazar);
        });
      },
    });
    // R2: las compras se leen de World Office y las que no cambian no salen. Lo que recorre la salida (B9) son los
    // egresos: comprobantes que la plataforma sí escribe, reconocidos por la marca de su concepto.
    expect((await leerYProcesarCompras(contador)).ok).toBe(true);
    expect((await procesarModulo(contador, "egresos")).ok).toBe(true);
  }, 240_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      await sql`delete from doble_wo.fallas`;
      await limpiarDesde(sql, empresa, inicio);
      if (inicio) {
        await sql`delete from periodos where empresa_id = ${empresa} and mes = '2026-11'`;
        await sql`update periodos set reabierto_por = null, reabierto_en = null, motivo_reapertura = null where empresa_id = ${empresa} and reabierto_en >= ${inicio}::timestamptz`;
        expect(await conteosDeLaEmpresa(sql, empresa)).toEqual(antes);
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  it("tiempo agotado cuando el doble sí guardó: la consulta por prefijo y número lo deja confirmado, sin duplicado y sin reenviar", async () => {
    const id = await aprobado(CABLE);
    await armar("tiempo_agotado", true);
    expect(await enviarPendientes(contador, conector, SIN_ESPERA)).toMatchObject({ confirmados: 0, inciertos: 1 });
    expect((await estadoDe(id)).estado).toBe("incierto");
    expect(await enElDoble(id)).toBe(1);

    expect(await verificarInciertos(contador, conector, SIN_ESPERA)).toMatchObject({ confirmados: 1, reencolados: 0, agotados: 0 });
    const doc = await estadoDe(id);
    expect(doc.estado).toBe("confirmado");
    expect(doc.id_wo).toMatch(/^\d+$/);
    expect(await enElDoble(id)).toBe(1);
    // No salió otra vez: un solo intento en la cola.
    expect(await cola(id)).toEqual([{ intento: 1, estado: "incierto" }]);
    const [rastro] = await sql<{ n: number }[]>`select count(*)::int as n from bitacora where entidad_id = ${id} and accion = 'documento.verificar'`;
    expect(rastro?.n).toBe(1);
    confirmados.push(id);
  }, 120_000);

  it("tiempo agotado cuando el doble no lo guardó: vuelve a la cola solo después de consultar, y se confirma en el reintento", async () => {
    const id = await aprobado(CABLE);
    await armar("tiempo_agotado", false);
    expect(await enviarPendientes(contador, conector, SIN_ESPERA)).toMatchObject({ inciertos: 1 });
    expect(await enElDoble(id)).toBe(0);

    // Nunca a ciegas: sin una consulta que diga «no existe», un incierto no vuelve a la cola.
    const [fila] = await sql<{ cuerpo: unknown }[]>`select cuerpo from cola_salida where documento_id = ${id}`;
    const { data, error } = await contador.rpc("ciclo_encolar", { p_items: [{ documento: id, cuerpo: fila?.cuerpo }] });
    expect(error).toBeNull();
    expect((data as { encolados: unknown[]; fallidos: { motivo: string }[] }).encolados).toEqual([]);
    expect((data as { fallidos: { motivo: string }[] }).fallidos[0]?.motivo).toMatch(/consult/i);
    expect((await estadoDe(id)).estado).toBe("incierto");

    expect(await verificarInciertos(contador, conector, SIN_ESPERA)).toMatchObject({ confirmados: 0, reencolados: 1 });
    expect((await estadoDe(id)).estado).toBe("en_cola");
    expect(await enviarPendientes(contador, conector, SIN_ESPERA)).toMatchObject({ confirmados: 1, inciertos: 0 });
    expect((await estadoDe(id)).estado).toBe("confirmado");
    expect(await enElDoble(id)).toBe(1);
    expect(await cola(id)).toEqual([{ intento: 1, estado: "incierto" }, { intento: 2, estado: "confirmado" }]);
    confirmados.push(id);
  }, 120_000);

  it("superar el tope de reintentos produce la excepción «World Office no responde», y no se insiste más", async () => {
    const id = await aprobado(CABLE);
    await armar("tiempo_agotado", false, 3);
    const opciones = { ...SIN_ESPERA, tope: 3 };
    expect(await enviarPendientes(contador, conector, opciones)).toMatchObject({ inciertos: 1 });
    expect(await enviarPendientes(contador, conector, opciones)).toMatchObject({ reencolados: 1, inciertos: 1 });
    expect(await enviarPendientes(contador, conector, opciones)).toMatchObject({ reencolados: 1, inciertos: 1 });
    expect(await enviarPendientes(contador, conector, opciones)).toMatchObject({ agotados: 1, reencolados: 0, inciertos: 0 });
    const excepciones = await sql<{ motivo: string; estado: string; sede_id: string; modulo: string }[]>`select motivo, estado, sede_id, modulo from excepciones where documento_id = ${id}`;
    expect(excepciones).toEqual([{ motivo: "world_office_no_responde", estado: "abierta", sede_id: CABLE, modulo: "egresos" }]);
    expect((await estadoDe(id)).estado).toBe("incierto");
    // Con la excepción abierta no se intenta otra vez: ni consulta ni envío.
    expect(await enviarPendientes(contador, conector, opciones)).toMatchObject({ agotados: 0, reencolados: 0, inciertos: 0, confirmados: 0 });
    expect(await cola(id)).toHaveLength(3);
    expect(await enElDoble(id)).toBe(0);
  }, 180_000);

  it("un reverso cuadra, deja enlazados el original y el reverso, y recorre el mismo ciclo hasta World Office", async () => {
    const original = confirmados[0] ?? "";
    expect((await reversar(contador, original, "")).ok).toBe(false);
    const ajeno = await reversar(cable, original, "Lo registraron con el proveedor equivocado");
    expect(ajeno).toMatchObject({ ok: false, codigo: SIN_PERMISO });

    const hecho = await reversar(contador, original, "Lo registraron con el proveedor equivocado");
    if (!hecho.ok) throw new Error(hecho.mensaje);
    const reverso = hecho.reverso;
    const doc = await estadoDe(reverso);
    const orig = await estadoDe(original);
    expect(orig.estado).toBe("reversado");
    expect(doc).toMatchObject({ estado: "en_revision", reversa_a: original, total_centavos: orig.total_centavos, fecha: orig.fecha });

    const lineas = async (id: string) => sql<{ cuenta: string; tercero: string | null; debito: string; credito: string }[]>`
      select cuenta, tercero, debito_centavos::text as debito, credito_centavos::text as credito from lineas where documento_id = ${id} order by orden`;
    const delOriginal = await lineas(original);
    const delReverso = await lineas(reverso);
    expect(delReverso).toEqual(delOriginal.map((l) => ({ ...l, debito: l.credito, credito: l.debito })));
    const suma = (campo: "debito" | "credito") => delReverso.reduce((s, l) => s + BigInt(l[campo]), 0n);
    expect(suma("debito")).toBe(suma("credito"));
    expect(suma("debito")).toBe(BigInt(orig.total_centavos));

    // No se reversa dos veces, ni se reversa algo que no está en World Office.
    expect((await reversar(contador, original, "Otra vez")).ok).toBe(false);
    expect((await reversar(contador, reverso, "Un reverso por revisar")).ok).toBe(false);
    const [rastro] = await sql<{ n: number }[]>`select count(*)::int as n from bitacora where entidad_id = ${original} and accion = 'documento.reversar'`;
    expect(rastro?.n).toBe(1);

    expect((await aprobar(contador, [reverso])).aprobados).toEqual([reverso]);
    expect(await enviarPendientes(contador, conector, SIN_ESPERA)).toMatchObject({ confirmados: 1 });
    expect((await estadoDe(reverso)).estado).toBe("confirmado");
    expect(await enElDoble(reverso)).toBe(1);
  }, 180_000);

  it("el reverso se fecha en el periodo abierto; reabrir el original pide motivo, avisa a la dueña, queda en la bitácora y deja fecharlo allá", async () => {
    const enCerrado = confirmados[1] ?? "";
    const otro = await aprobado(CABLE);
    expect(await enviarPendientes(contador, conector, SIN_ESPERA)).toMatchObject({ confirmados: 1 });
    const fechaOriginal = (await estadoDe(otro)).fecha;

    // Octubre de egresos en Cable se cierra y noviembre queda abierto.
    await sql`update periodos set estado = 'cerrado', cerrado_en = now() where empresa_id = ${empresa} and sede_id = ${CABLE} and modulo = 'egresos' and mes = '2026-10'`;
    await sql`insert into periodos (empresa_id, sede_id, modulo, mes, estado) values (${empresa}, ${CABLE}, 'egresos', '2026-11', 'abierto')`;
    const hecho = await reversar(contador, enCerrado, "Factura anulada por el proveedor");
    if (!hecho.ok) throw new Error(hecho.mensaje);
    expect(await estadoDe(hecho.reverso)).toMatchObject({ fecha: "2026-11-01", periodo: "2026-11", reversa_a: enCerrado });
    // Un mes cerrado no acepta cambios en sus documentos: el original sigue confirmado, enlazado desde el reverso,
    // y no se reversa otra vez.
    expect((await estadoDe(enCerrado)).estado).toBe("confirmado");
    expect((await reversar(contador, enCerrado, "Otra vez")).ok).toBe(false);

    const periodo = { sede: CABLE, modulo: "egresos", mes: "2026-10" };
    expect((await reabrirPeriodo(contador, { ...periodo, motivo: "" })).ok).toBe(false);
    expect(await reabrirPeriodo(cable, { ...periodo, motivo: "Quiero corregir" })).toMatchObject({ ok: false, codigo: SIN_PERMISO });
    expect(await reabrirPeriodo(contador, { ...periodo, motivo: "Reversar una factura en su propio mes" })).toEqual({ ok: true });
    const [abierto] = await sql<{ estado: string; motivo_reapertura: string; reabierto_por: string }[]>`
      select estado, motivo_reapertura, reabierto_por from periodos where sede_id = ${CABLE} and modulo = 'egresos' and mes = '2026-10'`;
    expect(abierto).toMatchObject({ estado: "abierto", motivo_reapertura: "Reversar una factura en su propio mes" });
    const [rastro] = await sql<{ n: number }[]>`select count(*)::int as n from bitacora where empresa_id = ${empresa} and accion = 'periodo.reabrir' and creado_en >= ${inicio}::timestamptz`;
    expect(rastro?.n).toBe(1);
    // La dueña lo ve en sus avisos; el colaborador no.
    const { data: avisos } = await duena.from("avisos").select("texto");
    expect((avisos ?? []).map((a) => String(a.texto)).join(" ")).toMatch(/reabrió.*octubre de 2026.*Cable.*Reversar una factura en su propio mes/i);
    const { data: ajenos } = await cable.from("avisos").select("texto");
    expect(ajenos ?? []).toEqual([]);

    const enSuMes = await reversar(contador, otro, "Se cargó dos veces");
    if (!enSuMes.ok) throw new Error(enSuMes.mensaje);
    expect(await estadoDe(enSuMes.reverso)).toMatchObject({ fecha: fechaOriginal, periodo: "2026-10" });
  }, 180_000);

  it("una edición simulada en el doble abre la excepción «cambiado en World Office»; un borrado también; y no se abre dos veces", async () => {
    const editado = await aprobado(CENTRO);
    const borrado = await aprobado(CENTRO);
    expect(await enviarPendientes(contador, conector, SIN_ESPERA)).toMatchObject({ confirmados: 2 });
    const demo = async (id: string, accion: string): Promise<number> => {
      const doc = await estadoDe(id);
      const respuesta = await atender(new Request(`${BASE_DEL_DOBLE}/demo/editarDocumento`, {
        method: "POST", headers: { authorization: `WO ${TOKEN}`, "content-type": "application/json" },
        // Con el contrato real (R1), por el id de World Office y el tipo de allá.
        body: JSON.stringify({ id: Number(doc.id_wo), codigoDocumento: doc.tipo_documento === "NC" ? "NCC" : doc.tipo_documento, accion }),
      }), almacenDeSupabase(), TOKEN);
      return respuesta.status;
    };
    expect(await demo(editado, "editar")).toBe(200);
    expect(await demo(borrado, "borrar")).toBe(200);

    const revision = await revisarConfirmados(contador, conector);
    expect(revision).toMatchObject({ cambiados: 1, desaparecidos: 1, sinRespuesta: 0 });
    expect(revision.revisados).toBeGreaterThanOrEqual(2);
    const abiertas = await sql<{ documento_id: string; motivo: string; sede_id: string; modulo: string; detalle: { campos?: string[] } }[]>`
      select documento_id, motivo, sede_id, modulo, detalle from excepciones where empresa_id = ${empresa} and motivo = 'cambiado_en_world_office' and estado = 'abierta' order by creada_en`;
    expect(abiertas.map((x) => x.documento_id).sort()).toEqual([editado, borrado].sort());
    expect(abiertas.every((x) => x.sede_id === CENTRO && x.modulo === "egresos")).toBe(true);
    expect(abiertas.find((x) => x.documento_id === editado)?.detalle.campos).toEqual(["concepto"]);
    // Los documentos siguen confirmados: World Office cambió, la plataforma no.
    expect((await estadoDe(editado)).estado).toBe("confirmado");

    expect(await revisarConfirmados(contador, conector)).toMatchObject({ cambiados: 1, desaparecidos: 1 });
    const [veces] = await sql<{ n: number }[]>`select count(*)::int as n from excepciones where empresa_id = ${empresa} and motivo = 'cambiado_en_world_office'`;
    expect(veces?.n).toBe(2);
  }, 180_000);

  it("las fallas inyectadas no se pueden activar desde la aplicación: ni la dueña ni el contador llegan a ellas", async () => {
    for (const cliente of [duena, contador]) {
      const { error: alTomar } = await cliente.rpc("doble_wo_tomar_falla", { p_en: "crear" });
      expect(alTomar).not.toBeNull();
      const { error: alArmar } = await cliente.schema("doble_wo").from("fallas").insert({ tipo: "corte", guardar: true, demora_ms: 0, en: "crear" });
      expect(alArmar).not.toBeNull();
    }
    const [armadas] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.fallas`;
    expect(armadas?.n).toBe(0);
  });

  it("un pago de octubre se cruza con una partida abierta de septiembre del archivo histórico", async () => {
    const resultado = await procesarModulo(contador, "egresos");
    if (!resultado.ok) throw new Error(resultado.mensaje);
    const conPartida = await sql<{ sede_id: string; tercero: string; datos: { facturas?: string } }[]>`
      select sede_id, tercero, explicacion -> 'datos' as datos from documentos where empresa_id = ${empresa} and modulo = 'egresos' and explicacion -> 'datos' ->> 'facturas' like 'partida:%'`;
    expect(conPartida).toHaveLength(1);
    expect(conPartida[0]).toMatchObject({ sede_id: CENTRO, tercero: "900100001" });
    const sinFactura = await sql<{ n: number }[]>`select count(*)::int as n from excepciones where empresa_id = ${empresa} and modulo = 'egresos' and motivo = 'pago_sin_factura'`;
    // El de Cable y, desde R2, los dos de Circunvalar a facturas que quedaron en «Error al crear».
    expect(sinFactura[0]?.n).toBe(3);
  }, 180_000);
});
