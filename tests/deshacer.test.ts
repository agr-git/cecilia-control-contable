// Criterio de hecho de la fase 3 del rediseño, puntos 1 a 4, contra la base de pruebas: «Deshacer» de 5 s al
// aprobar en la bandeja y al cargar un soporte (tasks/diseno-fase-3.md; decisión 0004).
//   · Una aprobación con ventana no entra a la cola mientras corre: la base lo impide, y un envío que empieza
//     en la ventana espera a que venza. Si dentro de la ventana se deshace, no sale nada hacia el doble.
//   · Deshacer deja el documento exactamente como estaba: estado, aprobación, prefijo y número, la marca
//     «Sugerido», las confirmaciones de sus reglas y las sugerencias sin aceptar.
//   · Después de la ventana no se deshace; solo deshace quien aprobó.
//   · Una carga sin procesar se retira dentro de la ventana (8 s en la base); una procesada, una ajena o una vieja, no.
//   · Todo queda en la bitácora con quién y cuándo.
// Necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/deshacer.test.ts
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { almacenDeSupabase } from "../app/api/doble-wo/_doble/almacen-supabase";
import { atender } from "../app/api/doble-wo/_doble/servidor";
import { crearConector, type Conector } from "../conector-wo/cliente";
import { cargarFuente, retirarCarga } from "../lib/fuentes";
import type { Modelo } from "../lib/modelo";
import { procesarModulo } from "../lib/procesar";
import { aprobar, deshacerAprobacion, enviarPendientes } from "../nucleo/ciclo";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { leerYProcesarCompras } from "./_compras";
import { conteosDeLaEmpresa, enElDobleDe, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";
const TOKEN = `token-de-prueba-${randomUUID()}`;
const EXTINTOR = "Extintor multipropósito ABC de 10 libras";
const dormir = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// El modelo falso responde siempre la misma cuenta: el extintor sembrado llega «Sugerido».
const modeloFalso: Modelo = { nombre: "modelo-falso-de-prueba", pedir: () => Promise.resolve(JSON.stringify({ cuenta: "514525", centro_costo: "CC-02" })) };

describe.skipIf(!conBase)("deshacer al aprobar y al cargar (fase 3, hecho cuando 1 a 4)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const idDeSede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  const usuario = (correo: string) => {
    const u = mes.usuarios.find((x) => x.correo === correo);
    if (!u) throw new Error(correo);
    return { id: u.id, empresa_id: empresa, nombre: u.nombre };
  };
  const CABLE = idDeSede("Cable");
  const CENTRO = idDeSede("Centro");
  const CONTADOR = usuario("contador@cecilia.test");
  const DUENA = usuario("cecilia@cecilia.test");
  const DE_CABLE = usuario("cable@cecilia.test");
  // Desde R2 la sede ya no carga compras: la carga que se retira es un conteo de inventario.
  const unArchivo = mes.tablas.fuentes.find((f) => f.modulo === "inventarios" && f.sede_id === CABLE && f.tipo === "conteo");

  let sql: Base;
  let contador: SupabaseClient;
  let duena: SupabaseClient;
  let cable: SupabaseClient;
  let conector: Conector;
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

  // Todo lo que una aprobación cambia, y que deshacer debe dejar como estaba.
  const fotoDe = async (id: string) => {
    const [fila] = await sql<Record<string, unknown>[]>`
      select estado, prefijo, numero::text as numero, aprobado_por, aprobado_en::text as aprobado_en, aprobacion_automatica, politica_id, sugerido,
             validado_por, validado_en::text as validado_en, version, total_centavos::text as total, tercero, explicacion
      from documentos where id = ${id}`;
    if (!fila) throw new Error(`No existe el documento ${id}`);
    return fila;
  };
  const porRevisar = async (sede: string, cuantos: number): Promise<string[]> => {
    const filas = await sql<{ id: string }[]>`
      select id from documentos where empresa_id = ${empresa} and sede_id = ${sede} and modulo = 'egresos' and estado = 'en_revision' and tipo_documento = 'CE' and not sugerido
      order by fecha, id limit ${cuantos}`;
    if (filas.length < cuantos) throw new Error("No quedan egresos por revisar");
    return filas.map((f) => f.id);
  };
  const enLaCola = async (ids: readonly string[]): Promise<number> => {
    const [fila] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where documento_id in ${sql([...ids])}`;
    return fila?.n ?? -1;
  };
  // R1: el envío se reconoce en el doble por la marca del concepto. Desde R2 lo que sale son egresos (CE).
  const enElDoble = async (id: string): Promise<number> => {
    const [doc] = await sql<{ prefijo: string | null; numero: string | null; tipo_documento: string }[]>`select prefijo, numero::text, tipo_documento from documentos where id = ${id}`;
    return doc ? enElDobleDe(sql, doc) : -1;
  };
  const confirmacionesDe = async (id: string): Promise<number> => {
    const [fila] = await sql<{ n: number }[]>`
      select coalesce(sum(r.confirmaciones), 0)::int as n from reglas r, documentos d where d.id = ${id} and r.empresa_id = d.empresa_id and (d.regla_id = r.id or d.explicacion -> 'reglas' ? r.id::text)`;
    return fila?.n ?? -1;
  };
  const bitacoraDe = async (accion: string, id: string) =>
    sql<{ quien: string; creado_en: string }[]>`select quien, creado_en::text from bitacora where empresa_id = ${empresa} and accion = ${accion} and entidad_id = ${id} order by creado_en`;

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
      variables: { WO_API_BASE_URL: "http://doble.test/api/doble-wo", WO_API_TOKEN: TOKEN },
      tiempoMs: 10_000,
      registrar: () => undefined,
      fetch: (entrada, init) => atender(new Request(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.toString() : entrada.url, init), almacen, TOKEN),
    });
    // R2: las compras se leen de World Office (el extintor llega «Sugerido»); lo que recorre la ventana y la cola
    // son los egresos, que la plataforma sí escribe.
    expect((await leerYProcesarCompras(contador, {}, { modelo: modeloFalso })).ok).toBe(true);
    expect((await procesarModulo(contador, "egresos")).ok).toBe(true);
  }, 240_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      await limpiarDesde(sql, empresa, inicio);
      if (inicio) expect(await conteosDeLaEmpresa(sql, empresa)).toEqual(antes);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  it("dentro de la ventana, deshacer deja el lote exactamente como estaba, y la aprobación y la reversión quedan en la bitácora", async () => {
    const ids = await porRevisar(CABLE, 2);
    const fotos = await Promise.all(ids.map(fotoDe));
    const confirmaciones = await Promise.all(ids.map(confirmacionesDe));

    const lote = await aprobar(contador, ids, { deshacerSegundos: 6 });
    expect(lote.fallidos).toEqual([]);
    expect([...lote.aprobados].sort()).toEqual([...ids].sort());
    expect(lote.lote).toMatch(/^[0-9a-f-]{36}$/);
    expect(Date.parse(lote.hasta ?? "")).toBeGreaterThan(Date.now());
    for (const id of ids) {
      const doc = await fotoDe(id);
      expect(doc.estado).toBe("aprobado");
      expect(doc.aprobado_por).toBe(CONTADOR.id);
      expect(doc.numero).not.toBeNull();
    }
    // Mientras corre la ventana nada entra a la cola.
    expect(await enLaCola(ids)).toBe(0);

    const deshecho = await deshacerAprobacion(contador, lote.lote ?? "");
    expect(deshecho.fallidos).toEqual([]);
    expect([...deshecho.revertidos].sort()).toEqual([...ids].sort());
    expect(await Promise.all(ids.map(fotoDe))).toEqual(fotos);
    expect(await Promise.all(ids.map(confirmacionesDe))).toEqual(confirmaciones);
    expect(await enLaCola(ids)).toBe(0);

    for (const id of ids) {
      const aprobo = await bitacoraDe("documento.aprobar", id);
      const deshizo = await bitacoraDe("documento.deshacer_aprobacion", id);
      expect(aprobo.map((b) => b.quien)).toEqual([CONTADOR.id]);
      expect(deshizo.map((b) => b.quien)).toEqual([CONTADOR.id]);
      expect(Date.parse(deshizo[0]?.creado_en ?? "")).toBeGreaterThanOrEqual(Date.parse(aprobo[0]?.creado_en ?? ""));
    }
  }, 60_000);

  it("la base no deja entrar a la cola lo que está en su ventana, ni por la función del ciclo ni por escritura directa", async () => {
    const [id] = await porRevisar(CABLE, 1);
    const lote = await aprobar(contador, [id as string], { deshacerSegundos: 6 });
    const { data } = await contador.rpc("ciclo_encolar", { p_items: [{ documento: id, cuerpo: { de: "prueba" } }] });
    expect((data as { encolados: unknown[] }).encolados).toEqual([]);
    expect((data as { fallidos: { codigo: string }[] }).fallidos[0]?.codigo).toBe("CC011");
    const directo = await contador.from("cola_salida").insert({ empresa_id: empresa, documento_id: id, version: 1, intento: 1, cuerpo: { de: "prueba" } });
    expect(directo.error).not.toBeNull();
    expect(await enLaCola([id as string])).toBe(0);
    expect((await deshacerAprobacion(contador, lote.lote ?? "")).revertidos).toEqual([id]);
  }, 60_000);

  it("un envío que empieza en la ventana espera a que venza: si se deshace antes, nada sale hacia el doble", async () => {
    const [id] = await porRevisar(CABLE, 1);
    const lote = await aprobar(contador, [id as string], { deshacerSegundos: 4 });
    const envio = enviarPendientes(contador, conector, { documentos: [id as string] });
    await dormir(500);
    const deshecho = await deshacerAprobacion(contador, lote.lote ?? "");
    expect(deshecho.revertidos).toEqual([id]);
    const resultado = await envio;
    expect(resultado.confirmados + resultado.devueltos + resultado.inciertos).toBe(0);
    expect(await enLaCola([id as string])).toBe(0);
    expect(await enElDoble(id as string)).toBe(0);
    expect((await fotoDe(id as string)).estado).toBe("en_revision");
  }, 60_000);

  it("después de la ventana no se deshace y la pantalla recibe por qué; el envío sale una sola vez, al vencer", async () => {
    const [id] = await porRevisar(CABLE, 1);
    const lote = await aprobar(contador, [id as string], { deshacerSegundos: 2 });
    const empezo = Date.now();
    const resultado = await enviarPendientes(contador, conector, { documentos: [id as string] });
    // No salió antes de que venciera la ventana.
    expect(Date.now()).toBeGreaterThanOrEqual(Date.parse(lote.hasta ?? "") - 50);
    expect(Date.now() - empezo).toBeGreaterThan(1_000);
    expect(resultado.confirmados).toBe(1);
    expect(await enElDoble(id as string)).toBe(1);

    // Las pruebas de arriba pudieron aprobar y deshacer este mismo documento: cuenta lo de antes del intento.
    const yaDeshechas = (await bitacoraDe("documento.deshacer_aprobacion", id as string)).length;
    const tarde = await deshacerAprobacion(contador, lote.lote ?? "");
    expect(tarde.revertidos).toEqual([]);
    expect(tarde.fallidos[0]?.motivo).toMatch(/Pasaron los 5 segundos/);
    expect((await fotoDe(id as string)).estado).toBe("confirmado");
    expect((await bitacoraDe("documento.deshacer_aprobacion", id as string)).length).toBe(yaDeshechas);
  }, 60_000);

  it("sin ventana pedida (el demo, las pruebas, la aprobación automática) todo sigue como antes: entra a la cola enseguida", async () => {
    const [id] = await porRevisar(CENTRO, 1);
    const lote = await aprobar(contador, [id as string]);
    expect(lote.aprobados).toEqual([id]);
    expect(lote.lote).toBeUndefined();
    expect((await fotoDe(id as string)).estado).toBe("en_cola");
    expect((await deshacerAprobacion(contador, randomUUID())).revertidos).toEqual([]);
  }, 60_000);

  it("dos personas sobre el mismo lote: la segunda no lo aprueba otra vez ni deshace lo del otro; cada quien deshace lo suyo", async () => {
    const ids = await porRevisar(CENTRO, 2);
    const delContador = await aprobar(contador, ids, { deshacerSegundos: 8 });
    expect(delContador.aprobados.length).toBe(2);

    const otraVez = await aprobar(duena, ids, { deshacerSegundos: 8 });
    expect(otraVez.aprobados).toEqual([]);
    expect(otraVez.fallidos.map((f) => f.motivo)).toEqual(["El documento ya no está por revisar.", "El documento ya no está por revisar."]);

    const ajeno = await deshacerAprobacion(duena, delContador.lote ?? "");
    expect(ajeno.revertidos).toEqual([]);
    expect(ajeno.fallidos.map((f) => f.motivo)).toEqual(["Solo quien aprobó puede deshacerlo.", "Solo quien aprobó puede deshacerlo."]);
    for (const id of ids) expect((await fotoDe(id)).aprobado_por).toBe(CONTADOR.id);

    // El contador deshace dos veces a la vez: una sola reversión, sin error en la otra.
    const [a, b] = await Promise.all([deshacerAprobacion(contador, delContador.lote ?? ""), deshacerAprobacion(contador, delContador.lote ?? "")]);
    expect([...(a?.revertidos ?? []), ...(b?.revertidos ?? [])].sort()).toEqual([...ids].sort());
    for (const id of ids) expect((await bitacoraDe("documento.deshacer_aprobacion", id)).length).toBe(1);

    const deLaDuena = await aprobar(duena, ids, { deshacerSegundos: 8 });
    expect(deLaDuena.aprobados.length).toBe(2);
    expect((await deshacerAprobacion(contador, deLaDuena.lote ?? "")).revertidos).toEqual([]);
    expect((await deshacerAprobacion(duena, deLaDuena.lote ?? "")).revertidos.length).toBe(2);
    for (const id of ids) {
      const doc = await fotoDe(id);
      expect(doc.estado).toBe("en_revision");
      expect(doc.aprobado_por).toBeNull();
      expect((await bitacoraDe("documento.deshacer_aprobacion", id)).map((x) => x.quien)).toEqual([CONTADOR.id, DUENA.id]);
    }
  }, 90_000);

  it("deshacer conserva la marca «Sugerido» y devuelve la sugerencia a «sin aceptar»", async () => {
    const [fila] = await sql<{ id: string }[]>`
      select d.id from documentos d join sugerencias s on s.documento_id = d.id where d.empresa_id = ${empresa} and s.item = ${EXTINTOR} and s.valida and d.estado = 'en_revision'`;
    if (!fila) throw new Error("El extintor no llegó por revisar con su sugerencia");
    const antesDeAprobar = await fotoDe(fila.id);
    expect(antesDeAprobar.sugerido).toBe(true);

    const lote = await aprobar(contador, [fila.id], { deshacerSegundos: 6 });
    expect(lote.aprobados).toEqual([fila.id]);
    const [aceptada] = await sql<{ aceptada: boolean | null }[]>`select aceptada from sugerencias where documento_id = ${fila.id} and item = ${EXTINTOR}`;
    expect(aceptada?.aceptada).toBe(true);

    expect((await deshacerAprobacion(contador, lote.lote ?? "")).revertidos).toEqual([fila.id]);
    const despues = await fotoDe(fila.id);
    expect(despues).toEqual(antesDeAprobar);
    expect(despues.sugerido).toBe(true);
    const [otraVez] = await sql<{ aceptada: boolean | null }[]>`select aceptada from sugerencias where documento_id = ${fila.id} and item = ${EXTINTOR}`;
    expect(otraVez?.aceptada).toBeNull();
    // Y sigue sin aprobarse solo: la marca sigue mandando.
    const { data } = await contador.rpc("ciclo_aprobar_por_politica", { p_modulo: "compras" });
    expect((data as { aprobados: unknown[] }).aprobados).not.toContain(fila.id);
  }, 60_000);

  it("una carga sin procesar se retira dentro de la ventana; una procesada, una ajena o una vieja, no", async () => {
    if (!unArchivo) throw new Error("Falta un conteo sembrado de Cable");
    const datos = { sede_id: CABLE, modulo: "inventarios", tipo: String(unArchivo.tipo), nombre: "retirar.csv", contenido: String(unArchivo.contenido), periodo: "2026-10" };

    const una = await cargarFuente(cable, DE_CABLE, datos);
    if (!una.ok) throw new Error(una.mensaje);
    expect(Date.parse(una.cargadaEn)).toBeLessThanOrEqual(Date.now() + 2_000);
    expect(await retirarCarga(cable, una.id)).toEqual({ ok: true });
    const [queda] = await sql<{ n: number }[]>`select count(*)::int as n from fuentes where id = ${una.id}`;
    expect(queda?.n).toBe(0);
    expect((await bitacoraDe("fuente.retirar", una.id)).map((b) => b.quien)).toEqual([DE_CABLE.id]);

    const ajena = await cargarFuente(cable, DE_CABLE, { ...datos, nombre: "ajena.csv" });
    if (!ajena.ok) throw new Error(ajena.mensaje);
    const deOtro = await retirarCarga(duena, ajena.id);
    expect(deOtro.ok).toBe(false);
    if (!deOtro.ok) expect(deOtro.mensaje).toMatch(/Solo quien cargó/);

    // Ya procesada: el contador la procesó antes de que se oprimiera «Deshacer».
    expect((await procesarModulo(contador, "inventarios", { sede: CABLE })).ok).toBe(true);
    const procesada = await retirarCarga(cable, ajena.id);
    expect(procesada.ok).toBe(false);
    if (!procesada.ok) expect(procesada.mensaje).toMatch(/Ya se procesó/);

    const vieja = await cargarFuente(cable, DE_CABLE, { ...datos, nombre: "vieja.csv" });
    if (!vieja.ok) throw new Error(vieja.mensaje);
    await dormir(8_500);
    const tarde = await retirarCarga(cable, vieja.id);
    expect(tarde.ok).toBe(false);
    if (!tarde.ok) expect(tarde.mensaje).toMatch(/Pasaron los 5 segundos/);
    const [sigue] = await sql<{ n: number }[]>`select count(*)::int as n from fuentes where id = ${vieja.id}`;
    expect(sigue?.n).toBe(1);
  }, 90_000);
});
