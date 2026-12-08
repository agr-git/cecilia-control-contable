// Criterio de hecho de B3, con el camino de R2 (decisión 0005: World Office causa; la plataforma controla).
// Las compras que World Office causó desde la DIAN se leen del doble, se proponen con su sede, se aprueban en lote
// y solo la corrección de la sede sale hacia World Office, por editarCompra, por la cola y contra el tope. Con una
// excepción resuelta, una corrección incierta que no se reenvía y un periodo cerrado.
// Cada usuario inicia sesión con la llave pública, como el navegador: todo pasa por la seguridad por fila. El
// conector es el cliente HTTP real; su `fetch` entrega la petición al manejador del doble, que guarda en su propio
// esquema (doble_wo) de la base de pruebas.
// Necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/columna.test.ts
// Sin ENTORNO queda saltada, y `pnpm verificar` lo muestra como «skipped».
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { almacenDeSupabase } from "../app/api/doble-wo/_doble/almacen-supabase";
import { atender } from "../app/api/doble-wo/_doble/servidor";
import { crearConector, type Conector } from "../conector-wo/cliente";
import { esquemaSalida } from "../conector-wo/esquemas";
import { leerComprasDeWo } from "../lib/compras-wo";
import { cargarFuente } from "../lib/fuentes";
import { procesarModulo } from "../lib/procesar";
import { aprobar, cerrarPeriodo, corregir, descartar, descartarExcepcion, enviarPendientes, reabrir, resolverExcepcion, verificarInciertos } from "../nucleo/ciclo";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";
const SIN_PERMISO = "42501";
const PERIODO_CERRADO = "CC003";
const YA_ENVIADO = "CC005";
const SIN_APROBACION = "CC002";
const TOKEN = `token-de-prueba-${randomUUID()}`;
const BASE_DEL_DOBLE = "http://doble.test/api/doble-wo";

describe.skipIf(!conBase)("columna vertebral con compras leídas de World Office (B3 y R2)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const idDeSede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  const idDeUsuario = (correo: string): string => mes.usuarios.find((u) => u.correo === correo)?.id ?? "";
  const CENTRO = idDeSede("Centro");
  const CABLE = idDeSede("Cable");
  const CIRCUNVALAR = idDeSede("Circunvalar");
  const CONTADOR = idDeUsuario("contador@cecilia.test");
  const causadas = mes.doble.comprasDian.filter((c) => c.estado === "causada");
  const idDe = (historia: string): number => mes.doble.comprasDian.find((c) => c.historia === historia)?.id ?? 0;

  let sql: Base;
  let contador: SupabaseClient;
  let centro: SupabaseClient;
  let inicio = "";
  let antes: Record<string, number> = {};
  // Fallas de red inyectadas: qué hacer con la próxima petición de escritura al doble.
  let falla: "perdida" | null = null;
  let conector: Conector;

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

  const conteos = (): Promise<Record<string, number>> => conteosDeLaEmpresa(sql, empresa);
  const limpiar = (): Promise<void> => limpiarDesde(sql, empresa, inicio);

  const estadoDe = async (id: string) => {
    const [doc] = await sql<{ estado: string; version: number; id_wo: string | null; tercero: string | null; llave_origen: string; sede_id: string }[]>`
      select estado, version, id_wo, tercero, llave_origen, sede_id from documentos where id = ${id}`;
    if (!doc) throw new Error(`No existe el documento ${id}`);
    return doc;
  };
  const porRevisar = async (sede: string): Promise<string[]> =>
    (await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and sede_id = ${sede} and modulo = 'compras' and estado = 'en_revision' order by fecha, id`).map((d) => d.id);
  const documentoDeLaCompra = async (idWo: number): Promise<string> => {
    const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and llave_origen = ${`wo:${idWo}`} and estado <> 'descartado'`;
    if (!doc) throw new Error(`No hay documento para la compra ${idWo}`);
    return doc.id;
  };
  const cupoUsado = async (): Promise<number> => (await sql<{ n: number }[]>`select coalesce(sum(usados), 0)::int as n from tope_wo where empresa_id = ${empresa}`)[0]?.n ?? 0;
  const escriturasDelDoble = async (): Promise<number> => (await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.escrituras`)[0]?.n ?? 0;
  const centrosEnElDoble = async (idWo: number): Promise<number[]> => {
    const [fila] = await sql<{ cuerpo: { reglones: { idCentroCosto: number }[] } }[]>`select cuerpo from doble_wo.compras_dian where id = ${idWo}`;
    return (fila?.cuerpo.reglones ?? []).map((r) => r.idCentroCosto);
  };
  const idWoDelCentro = async (codigo: string): Promise<number> => Number((await sql<{ id_wo: string }[]>`select id_wo::text from catalogo_wo where empresa_id = ${empresa} and tipo = 'centro_costo' and codigo = ${codigo}`)[0]?.id_wo);

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Esta prueba parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteos();
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    contador = await entrar("contador@cecilia.test");
    centro = await entrar("centro@cecilia.test");

    const almacen = almacenDeSupabase();
    conector = crearConector({
      variables: { WO_API_BASE_URL: BASE_DEL_DOBLE, WO_API_TOKEN: TOKEN },
      tiempoMs: 20_000,
      fetch: async (entrada, init) => {
        const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.toString() : entrada.url;
        const escritura = (init?.method ?? "GET") === "PUT";
        const ahora = escritura ? falla : null;
        if (escritura) falla = null;
        const respuesta = await atender(new Request(url, init), almacen, TOKEN);
        if (ahora === "perdida") throw new TypeError("fetch failed");
        return respuesta;
      },
    });
  }, 120_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      await limpiar();
      if (inicio) expect(await conteos()).toEqual(antes);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  it("leer de World Office deja una fuente por compra causada; leer otra vez no duplica y no gasta cupo", async () => {
    const cupo = await cupoUsado();
    const escrituras = await escriturasDelDoble();
    const primera = await leerComprasDeWo(contador, conector, "2026-10");
    // Encargo del 29/11/2026: la lectura dice cuántas son notas crédito, que World Office no causa desde la DIAN.
    const notasCredito = causadas.filter((c) => c.tipo === "NCC").length;
    expect(notasCredito).toBeGreaterThan(0);
    expect(primera).toEqual({ ok: true, leidas: causadas.length, nuevas: causadas.length, actualizadas: 0, notasCredito });
    const otra = await leerComprasDeWo(contador, conector, "2026-10");
    expect(otra).toEqual({ ok: true, leidas: causadas.length, nuevas: 0, actualizadas: causadas.length, notasCredito });
    const [filas] = await sql<{ compras: number; fuentes: number }[]>`
      select (select count(*)::int from compras_wo where empresa_id = ${empresa} and periodo = '2026-10') as compras,
             (select count(*)::int from fuentes where empresa_id = ${empresa} and modulo = 'compras' and tipo = 'compra_wo') as fuentes`;
    expect(filas).toEqual({ compras: causadas.length, fuentes: causadas.length });
    // Las dos en «Error al crear» no se ven por ninguna ruta real.
    for (const c of mes.doble.comprasDian.filter((x) => x.estado === "error_al_crear")) {
      expect((await sql<{ n: number }[]>`select count(*)::int as n from compras_wo where id_wo = ${c.id}`)[0]?.n).toBe(0);
    }
    expect(await cupoUsado()).toBe(cupo);
    expect(await escriturasDelDoble()).toBe(escrituras);
    // Quien solo carga en su sede no lee de World Office.
    expect((await leerComprasDeWo(centro, conector, "2026-10")).ok).toBe(false);
  }, 180_000);

  it("procesar deja la mayoría por revisar, con sede y centro de costo, y las anomalías en «necesita atención», cada una con su motivo", async () => {
    const resultado = await procesarModulo(contador, "compras");
    // R3: además de las 7 del motor, las 2 del recibo del bien (el aseo de Circunvalar y las frutas de Cable).
    expect(resultado).toMatchObject({ ok: true, fuentes: causadas.length, propuestas: causadas.length - 7, excepciones: 9 });
    const excepciones = await sql<{ motivo: string; siguiente_accion: string; estado: string }[]>`
      select motivo, siguiente_accion, estado from excepciones where empresa_id = ${empresa} and modulo = 'compras' order by motivo`;
    expect(excepciones.map((x) => x.motivo)).toEqual([
      "compra_fuera_de_tolerancia", "cuenta_distinta_a_la_regla", "factura_duplicada", "proveedor_nuevo", "recibido_distinto", "sin_recibo_del_bien", "sin_regla", "sin_sede", "total_distinto_a_renglones",
    ]);
    for (const x of excepciones) {
      expect(x.estado).toBe("abierta");
      expect(x.siguiente_accion.length).toBeGreaterThan(30);
    }
    // Cada documento cuadra y su explicación dice de dónde salió la sede.
    const descuadrados = await sql<{ id: string }[]>`
      select d.id from documentos d join lineas l on l.documento_id = d.id where d.empresa_id = ${empresa}
      group by d.id, d.total_centavos having sum(l.debito_centavos) <> sum(l.credito_centavos) or sum(l.debito_centavos) <> d.total_centavos`;
    expect(descuadrados).toEqual([]);
    const origenes = await sql<{ origen: string; n: number }[]>`
      select c ->> 'origen' as origen, count(*)::int as n from documentos d, jsonb_array_elements(d.explicacion -> 'campos') c
      where d.empresa_id = ${empresa} and c ->> 'campo' = 'Sede' group by 1 order by 1`;
    expect(origenes).toEqual([{ origen: "historial", n: 2 }, { origen: "regla", n: 1 }, { origen: "world_office", n: causadas.length - 10 }]);
    // Procesar otra vez no propone nada nuevo.
    expect(await procesarModulo(contador, "compras")).toMatchObject({ ok: true, fuentes: 0, propuestas: 0, excepciones: 0 });
  }, 180_000);

  it("quien solo carga no aprueba: el colaborador no puede aprobar un documento de su sede", async () => {
    const [id] = await porRevisar(CENTRO);
    if (!id) throw new Error("No hay documentos por revisar en Centro");
    const resultado = await aprobar(centro, [id]);
    expect(resultado.aprobados).toEqual([]);
    expect(resultado.fallidos).toHaveLength(1);
    expect((await estadoDe(id)).estado).toBe("en_revision");
  }, 60_000);

  it("una excepción se resuelve: el contador agrega al catálogo el proveedor que World Office creó solo, y la compra queda por revisar", async () => {
    const [excepcion] = await sql<{ id: string; fuente_id: string; detalle: { identificacion: string; proveedor: string } }[]>`
      select id, fuente_id, detalle from excepciones where empresa_id = ${empresa} and motivo = 'proveedor_nuevo' and estado = 'abierta'`;
    if (!excepcion) throw new Error("Falta la excepción de proveedor nuevo");
    expect(excepcion.detalle.identificacion).toBe("900199999");
    const alCatalogo = await contador.from("catalogo_wo").insert({ empresa_id: empresa, tipo: "tercero", codigo: excepcion.detalle.identificacion, nombre: excepcion.detalle.proveedor, datos: { clase: "proveedor" } });
    expect(alCatalogo.error).toBeNull();
    expect(await resolverExcepcion(contador, excepcion.id)).toEqual({ ok: true });
    expect(await procesarModulo(contador, "compras")).toMatchObject({ ok: true, fuentes: 1, propuestas: 0, excepciones: 1 });
    // Sin regla para su ítem, el renglón queda «sin regla» (el producto genérico no tiene cuenta): la excepción dice qué falta.
    const [siguiente] = await sql<{ motivo: string }[]>`select motivo from excepciones where empresa_id = ${empresa} and fuente_id = ${excepcion.fuente_id} and estado = 'abierta'`;
    expect(siguiente?.motivo).toBe("sin_regla");
    const regla = await contador.from("reglas").insert({ empresa_id: empresa, modulo: "compras", condicion: { proveedor: excepcion.detalle.identificacion }, resultado: { cuenta: "519595", retencion: null }, origen: "manual", creada_por: CONTADOR });
    expect(regla.error).toBeNull();
    const [abierta] = await sql<{ id: string }[]>`select id from excepciones where empresa_id = ${empresa} and fuente_id = ${excepcion.fuente_id} and estado = 'abierta'`;
    expect(await resolverExcepcion(contador, abierta?.id ?? "")).toEqual({ ok: true });
    expect(await procesarModulo(contador, "compras")).toMatchObject({ ok: true, fuentes: 1, propuestas: 1, excepciones: 0 });
  }, 120_000);

  it("aprobar en lote lo de Centro: World Office ya lo tiene, queda «en World Office» sin cola, sin cupo y sin escribir allá", async () => {
    const ids = await porRevisar(CENTRO);
    expect(ids.length).toBeGreaterThan(8);
    const cupo = await cupoUsado();
    const escrituras = await escriturasDelDoble();
    const resultado = await aprobar(contador, ids);
    expect(resultado.fallidos).toEqual([]);
    expect(new Set(resultado.aprobados)).toEqual(new Set(ids));
    expect(new Set(resultado.revisados)).toEqual(new Set(ids));
    const docs = await sql<{ estado: string; id_wo: string; llave_origen: string; aprobado_por: string }[]>`select estado, id_wo, llave_origen, aprobado_por from documentos where id in ${sql(ids)}`;
    for (const d of docs) expect(d).toMatchObject({ estado: "confirmado", id_wo: d.llave_origen.slice(3), aprobado_por: CONTADOR });
    expect((await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where documento_id in ${sql(ids)}`)[0]?.n).toBe(0);
    expect(await cupoUsado()).toBe(cupo);
    expect(await escriturasDelDoble()).toBe(escrituras);
    // La bitácora dice quién la aprobó y que quedó revisada sin enviarse.
    const rastro = await contador.from("bitacora").select("accion, quien").in("entidad_id", ids).gte("creado_en", inicio);
    expect(rastro.data?.filter((b) => b.accion === "documento.revisar_en_wo")).toHaveLength(ids.length);
    // Y su lectura guarda la sede que aprobó una persona: es el historial de la próxima vez.
    const [historial] = await sql<{ n: number }[]>`select count(*)::int as n from compras_wo where empresa_id = ${empresa} and periodo = '2026-10' and sede_id = ${CENTRO} and revisada_por = ${CONTADOR}`;
    expect(historial?.n).toBe(ids.length);
  }, 180_000);

  it("la compra que una regla manda a otra sede sale como corrección: editarCompra por la cola, gasta uno del cupo y cambia el centro de costo allá", async () => {
    const id = await documentoDeLaCompra(idDe("sede_por_regla"));
    expect((await estadoDe(id)).sede_id).toBe(CABLE);
    const cupo = await cupoUsado();
    const resultado = await aprobar(contador, [id]);
    expect(resultado).toMatchObject({ aprobados: [id], fallidos: [] });
    expect((await estadoDe(id)).estado).toBe("en_cola");
    const cola = await sql<{ cuerpo: unknown; version: number }[]>`select cuerpo, version from cola_salida where documento_id = ${id}`;
    expect(cola).toHaveLength(1);
    const salida = esquemaSalida.parse(cola[0]?.cuerpo);
    expect(salida).toMatchObject({ operacion: "editarCompra", codigoDocumento: "FC", idCompra: idDe("sede_por_regla") });
    expect(await cupoUsado()).toBe(cupo + 1);

    expect(await enviarPendientes(contador, conector, { documentos: [id] })).toMatchObject({ confirmados: 1, devueltos: 0 });
    expect(await estadoDe(id)).toMatchObject({ estado: "confirmado", id_wo: String(idDe("sede_por_regla")) });
    const cc02 = await idWoDelCentro("CC-02");
    expect(new Set(await centrosEnElDoble(idDe("sede_por_regla")))).toEqual(new Set([cc02]));
    // La corrección no sale dos veces: aprobar otra vez no hace nada y enviar no manda nada.
    expect((await aprobar(contador, [id])).aprobados).toEqual([]);
    expect(await enviarPendientes(contador, conector, { documentos: [id] })).toMatchObject({ confirmados: 0 });
    expect((await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where documento_id = ${id}`)[0]?.n).toBe(1);
  }, 180_000);

  it("la corrección no entra a la cola sin aprobación registrada (puerta 5)", async () => {
    const id = await documentoDeLaCompra(idDe("sede_por_historial"));
    expect((await estadoDe(id)).estado).toBe("en_revision");
    const directo = await sql`insert into cola_salida (empresa_id, documento_id, version, intento, cuerpo) values (${empresa}, ${id}, 1, 1, ${sql.json({ operacion: "editarCompra" })})`.then(() => null, (e: { code?: string }) => e.code);
    expect(directo).toBe(SIN_APROBACION);
  }, 60_000);

  it("si la respuesta de la corrección se pierde, queda incierta; World Office ya la tiene y no se envía otra vez", async () => {
    const id = await documentoDeLaCompra(idDe("sede_por_historial"));
    expect((await estadoDe(id)).sede_id).toBe(CIRCUNVALAR);
    expect((await aprobar(contador, [id])).aprobados).toEqual([id]);
    const escrituras = await escriturasDelDoble();
    falla = "perdida";
    expect(await enviarPendientes(contador, conector, { documentos: [id] })).toMatchObject({ confirmados: 0, inciertos: 1 });
    expect((await estadoDe(id)).estado).toBe("incierto");
    expect(await escriturasDelDoble()).toBe(escrituras + 1);
    // Antes de reintentar se pregunta: los renglones ya tienen el centro de costo nuevo, así que queda confirmada.
    expect(await verificarInciertos(contador, conector, { esperaBaseMs: 0, documentos: [id] })).toMatchObject({ confirmados: 1, reencolados: 0 });
    expect((await estadoDe(id)).estado).toBe("confirmado");
    expect(await escriturasDelDoble()).toBe(escrituras + 1);
  }, 180_000);

  it("un documento en World Office no se puede editar ni borrar", async () => {
    const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and estado = 'confirmado' and sede_id = ${CENTRO} order by id limit 1`;
    if (!doc) throw new Error("No hay documentos en World Office");
    const original = await estadoDe(doc.id);
    expect((await contador.from("documentos").update({ total_centavos: 1, tercero: "1" }).eq("id", doc.id).select("id")).error?.code).toBe(YA_ENVIADO);
    expect((await contador.from("documentos").update({ estado: "en_revision" }).eq("id", doc.id).select("id")).error?.code).toBe(YA_ENVIADO);
    expect((await contador.from("documentos").delete().eq("id", doc.id)).error?.code).toBe(SIN_PERMISO);
    expect((await contador.from("lineas").update({ cuenta: "999999" }).eq("documento_id", doc.id).select("id")).error?.code).toBe(YA_ENVIADO);
    expect((await corregir(contador, doc.id, { tercero: "900100001" })).ok).toBe(false);
    expect((await descartar(contador, doc.id, "ya no va")).ok).toBe(false);
    expect((await reabrir(contador, doc.id)).ok).toBe(false);
    expect(await estadoDe(doc.id)).toEqual(original);
  }, 120_000);

  it("la sede ya no sube el XML de una compra: si alguien lo carga, sale como archivo ilegible y dice por qué", async () => {
    const perfil = { id: idDeUsuario("centro@cecilia.test"), empresa_id: empresa };
    const carga = await cargarFuente(centro, perfil, { sede_id: CENTRO, modulo: "compras", tipo: "factura", nombre: "factura-suelta.xml", contenido: "<Invoice/>", periodo: "2026-10" });
    if (!carga.ok) return; // si la base ya no deja cargar compras, mejor
    expect(await procesarModulo(contador, "compras")).toMatchObject({ ok: true, fuentes: 1, propuestas: 0, excepciones: 1 });
    const [excepcion] = await sql<{ motivo: string; detalle: { razon: string } }[]>`select motivo, detalle from excepciones where fuente_id = ${carga.id}`;
    expect(excepcion?.motivo).toBe("fuente_ilegible");
    expect(excepcion?.detalle.razon).toMatch(/se leen de World Office/);
    const [abierta] = await sql<{ id: string }[]>`select id from excepciones where fuente_id = ${carga.id}`;
    expect(await descartarExcepcion(contador, abierta?.id ?? "", "La factura ya la causó World Office desde la DIAN")).toEqual({ ok: true });
  }, 120_000);

  it("el contador cierra el mes de Centro cuando no queda nada pendiente, y el periodo cerrado rechaza un documento nuevo", async () => {
    expect((await cerrarPeriodo(contador, { sede: CABLE, modulo: "compras", mes: "2026-10" })).ok).toBe(false);
    expect((await cerrarPeriodo(centro, { sede: CENTRO, modulo: "compras", mes: "2026-10" })).ok).toBe(false);
    expect(await cerrarPeriodo(contador, { sede: CENTRO, modulo: "compras", mes: "2026-10" })).toEqual({ ok: true });
    const directo = await contador.from("documentos").insert({
      empresa_id: empresa, sede_id: CENTRO, modulo: "compras", periodo: "2026-10", fecha: "2026-10-20", clase: "operativo", tipo_documento: "FC", llave_origen: `prueba-cierre:${randomUUID()}`, total_centavos: 0,
    });
    expect(directo.error?.code).toBe(PERIODO_CERRADO);
  }, 120_000);
});
