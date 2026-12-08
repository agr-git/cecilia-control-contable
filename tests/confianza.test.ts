// Criterio de hecho de B8, contra la base de pruebas: la sugerencia del modelo llega marcada y no se desmarca,
// la corrección se vuelve regla y reprocesa los pendientes, la política aprueba sola lo que la cumple (nunca
// una sugerencia), la dueña mira como otra persona sin poder actuar, el resumen semanal cuadra con las
// consultas aunque el modelo no responda, y cada quien marca su primer uso.
// El modelo de lenguaje es falso: responde lo que la prueba le dicta. Aquí no se llama a ningún modelo real.
// Cada usuario inicia sesión con la llave pública, como el navegador: todo pasa por la seguridad por fila.
// Necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/confianza.test.ts
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { almacenDeSupabase } from "../app/api/doble-wo/_doble/almacen-supabase";
import { atender } from "../app/api/doble-wo/_doble/servidor";
import { crearConector, type Conector } from "../conector-wo/cliente";
import { guardarComoRegla, ofertasDeRegla } from "../lib/correccion";
import { cargarFuente } from "../lib/fuentes";
import type { Modelo } from "../lib/modelo";
import { activarPolitica, aprobadoSolo, proponerPolitica } from "../lib/politicas";
import { marcarPrimerUso, primerUsoPendiente, repetirPrimerUso } from "../lib/primer-uso";
import { procesarModulo } from "../lib/procesar";
import { cifrasDelResumen, resumenSemanal } from "../lib/resumen";
import { anotarVista, ENCABEZADO_DE_VISTA } from "../lib/vista";
import { aprobar, corregir, devolverAFuente, enviarPendientes, resolverExcepcion } from "../nucleo/ciclo";
import { avisoDeReglaGuardada } from "../nucleo/correccion";
import { lineasDelResumen } from "../nucleo/resumen";
import { VERSION_PROMPT } from "../nucleo/sugerencias";
import { hoy } from "../nucleo/tiempo";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { causarEnElDoble, leerYProcesarCompras } from "./_compras";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";
const NO_CUMPLE = "CC009";
const TOKEN = `token-de-prueba-${randomUUID()}`;
const EXTINTOR = "Extintor multipropósito ABC de 10 libras";
const MAYORISTA = "900100014";

interface Peticion {
  sistema: string;
  usuario: string;
}

// Un modelo falso: guarda lo que le preguntan y responde lo que la prueba le dicta.
function modeloFalso(responder: (peticion: Peticion) => unknown): Modelo & { peticiones: Peticion[] } {
  const peticiones: Peticion[] = [];
  return {
    nombre: "modelo-falso-de-prueba",
    peticiones,
    pedir: (peticion) => {
      peticiones.push(peticion);
      return Promise.resolve(responder(peticion));
    },
  };
}
const queNoResponde = (): Modelo & { peticiones: Peticion[] } =>
  modeloFalso(() => {
    throw new Error("sin respuesta");
  });

describe.skipIf(!conBase)("confianza, modelo y comunicación (hecho cuando 1 a 7)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const idDeSede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  const usuario = (correo: string) => {
    const u = mes.usuarios.find((x) => x.correo === correo);
    if (!u) throw new Error(correo);
    return { id: u.id, empresa_id: empresa, nombre: u.nombre };
  };
  const CABLE = idDeSede("Cable");
  const CONTADOR = usuario("contador@cecilia.test");
  const DUENA = usuario("cecilia@cecilia.test");
  const DE_CABLE = usuario("cable@cecilia.test");
  // R2: la compra del mayorista con el extintor la causó World Office; su fuente la deja la lectura.
  const compraDelExtintor = mes.doble.comprasDian.find((c) => c.reglones.some((r) => r.concepto === EXTINTOR));
  const fuenteDeLaCompra = async (idWo: number): Promise<string> => {
    const [fila] = await sql<{ fuente_id: string }[]>`select fuente_id from compras_wo where empresa_id = ${empresa} and id_wo = ${idWo}`;
    if (!fila) throw new Error(`La compra ${idWo} no se ha leído de World Office`);
    return fila.fuente_id;
  };

  let sql: Base;
  let contador: SupabaseClient;
  let duena: SupabaseClient;
  let cable: SupabaseClient;
  let inicio = "";
  let antes: Record<string, number> = {};
  let conector: Conector;
  let sugerido = ""; // el documento del extintor, con su cuenta sugerida

  const exigir = (nombre: string): string => {
    const valor = process.env[nombre];
    if (!valor) throw new Error(`Falta ${nombre} en .env.local`);
    return valor;
  };
  async function entrar(correo: string, verComo?: string): Promise<SupabaseClient> {
    const cliente = createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false },
      ...(verComo ? { global: { headers: { [ENCABEZADO_DE_VISTA]: verComo } } } : {}),
    });
    const { error } = await cliente.auth.signInWithPassword({ email: correo, password: exigir("DEMO_PASSWORD") });
    if (error) throw new Error(`No se pudo iniciar sesión como ${correo} (${error.code ?? String(error.status)})`);
    return cliente;
  }

  const doc = async (id: string) => {
    const [fila] = await sql<{ estado: string; sugerido: boolean; aprobacion_automatica: boolean; aprobado_por: string | null; politica_id: string | null; total_centavos: string; numero: string | null; explicacion: { alertas?: string[]; sugerencias?: unknown[]; reglas?: string[] } }[]>`
      select estado, sugerido, aprobacion_automatica, aprobado_por, politica_id, total_centavos::text, numero::text, explicacion from documentos where id = ${id}`;
    if (!fila) throw new Error(`No existe el documento ${id}`);
    return fila;
  };
  const documentoDeFuente = async (fuente: string): Promise<string> => {
    const [fila] = await sql<{ id: string }[]>`select id from documentos where fuente_id = ${fuente} and estado <> 'descartado'`;
    if (!fila) throw new Error(`La fuente ${fuente} no tiene documento`);
    return fila.id;
  };
  // R2: otra factura del mayorista con los mismos renglones, que World Office causó desde la DIAN con otro id,
  // otro número y otro CUFE. La plataforma la lee al procesar. Devuelve su fuente.
  let siguienteId = 79001;
  async function causarCopia(sufijo: string, modelo: Modelo): Promise<{ fuente: string; procesado: Awaited<ReturnType<typeof leerYProcesarCompras>> }> {
    if (!compraDelExtintor) throw new Error("Falta la compra sembrada del ítem sin regla");
    const copia = await causarEnElDoble(sql, compraDelExtintor, siguienteId, sufijo);
    siguienteId += 1;
    const procesado = await leerYProcesarCompras(contador, {}, { modelo });
    return { fuente: await fuenteDeLaCompra(copia.id), procesado };
  }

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
      tiempoMs: 20_000,
      fetch: (entrada, init) => atender(new Request(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.toString() : entrada.url, init), almacen, TOKEN),
    });
  }, 120_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      await limpiarDesde(sql, empresa, inicio);
      if (inicio) expect(await conteosDeLaEmpresa(sql, empresa)).toEqual(antes);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  it("una respuesta del modelo con una cuenta que no está en el catálogo, o con un monto, se rechaza: el renglón queda «sin regla» y la respuesta queda guardada", async () => {
    const fueraDelCatalogo = modeloFalso(() => ({ cuenta: "999999", centro_costo: "CC-02" }));
    // R2: las compras se leen de World Office; el extintor llega con el producto genérico, sin contabilización.
    const primera = await leerYProcesarCompras(contador, {}, { modelo: fueraDelCatalogo });
    // 7 del motor y 2 del recibo del bien (R3).
    expect(primera).toMatchObject({ ok: true, excepciones: 9, sugeridas: 0 });
    expect(fueraDelCatalogo.peticiones).toHaveLength(1);

    // Lo que vio el modelo: el renglón, el nombre del proveedor y candidatos del catálogo. Ni identificaciones ni montos.
    const [peticion] = fueraDelCatalogo.peticiones;
    const visto = `${peticion?.sistema ?? ""}\n${peticion?.usuario ?? ""}`;
    expect(visto).toContain(EXTINTOR);
    expect(visto).toContain("Surtimax Mayorista S.A.S.");
    expect(visto).not.toContain(MAYORISTA);
    expect(visto).not.toMatch(/\$\s?\d|185\.?000|370\.?000/);

    const abierta = async () => {
      const [x] = await sql<{ id: string }[]>`select id from excepciones where empresa_id = ${empresa} and motivo = 'sin_regla' and estado = 'abierta'`;
      if (!x) throw new Error("Falta la excepción «sin regla»");
      return x.id;
    };
    // Con un monto en la respuesta tampoco pasa: el esquema no tiene dónde ponerlo.
    const conMonto = modeloFalso(() => ({ cuenta: "514525", centro_costo: "CC-02", monto: 440300 }));
    expect(await resolverExcepcion(contador, await abierta())).toEqual({ ok: true });
    expect(await procesarModulo(contador, "compras", { sede: CABLE }, { modelo: conMonto })).toMatchObject({ ok: true, propuestas: 0, excepciones: 1, sugeridas: 0 });
    expect(conMonto.peticiones).toHaveLength(1);

    const guardadas = await sql<{ valida: boolean; razon: string | null; documento_id: string | null; modelo: string; version_prompt: string; item: string; respuesta: Record<string, unknown> }[]>`
      select valida, razon, documento_id, modelo, version_prompt, item, respuesta from sugerencias where empresa_id = ${empresa} order by creada_en`;
    expect(guardadas).toHaveLength(2);
    for (const s of guardadas) expect(s).toMatchObject({ valida: false, documento_id: null, modelo: "modelo-falso-de-prueba", version_prompt: VERSION_PROMPT, item: EXTINTOR });
    expect(guardadas[0]?.razon).toContain("999999");
    expect(guardadas[1]?.respuesta).toMatchObject({ monto: 440300 });
    const [docs] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and sugerido`;
    expect(docs?.n).toBe(0);
  }, 240_000);

  it("una factura sin regla llega por revisar con la cuenta sugerida y marcada; el monto sale del archivo y la sugerencia queda guardada con su modelo, su petición, sus candidatos y su respuesta", async () => {
    if (!compraDelExtintor) throw new Error("Falta la compra sembrada del ítem sin regla");
    const [x] = await sql<{ id: string }[]>`select id from excepciones where empresa_id = ${empresa} and motivo = 'sin_regla' and estado = 'abierta'`;
    const bueno = modeloFalso(() => JSON.stringify({ cuenta: "514525", centro_costo: "CC-02" }));
    expect(await resolverExcepcion(contador, x?.id ?? "")).toEqual({ ok: true });
    expect(await procesarModulo(contador, "compras", { sede: CABLE }, { modelo: bueno })).toMatchObject({ ok: true, propuestas: 1, excepciones: 0, sugeridas: 1 });

    const fuenteDelExtintor = await fuenteDeLaCompra(compraDelExtintor.id);
    sugerido = await documentoDeFuente(fuenteDelExtintor);
    const documento = await doc(sugerido);
    expect(documento).toMatchObject({ estado: "en_revision", sugerido: true, aprobacion_automatica: false });
    expect(documento.explicacion.alertas?.join(" ")).toContain("sugerida por el modelo");
    const lineas = await sql<{ id: string; cuenta: string; centro_costo: string; descripcion: string; origen: string; debito: string }[]>`
      select id, cuenta, centro_costo, descripcion, explicacion ->> 'origen' as origen, debito_centavos::text as debito from lineas where documento_id = ${sugerido} order by orden`;
    const delExtintor = lineas.find((l) => l.descripcion === EXTINTOR);
    // 2 × 185.000 más 19 % de IVA como mayor valor: 440.300 pesos, del archivo. El modelo no puso ningún monto.
    expect(delExtintor).toMatchObject({ cuenta: "514525", centro_costo: "CC-02", origen: "sugerencia", debito: "44030000" });
    expect(lineas.filter((l) => l.origen === "sugerencia")).toHaveLength(1);

    const [guardada] = await sql<{ documento_id: string; linea_id: string; modelo: string; version_prompt: string; candidatos: { cuentas: { codigo: string }[]; centros: { codigo: string }[] }; respuesta: unknown; aceptada: boolean | null; proveedor: string }[]>`
      select documento_id, linea_id, modelo, version_prompt, candidatos, respuesta, aceptada, proveedor from sugerencias where empresa_id = ${empresa} and valida`;
    expect(guardada).toMatchObject({ documento_id: sugerido, linea_id: delExtintor?.id, modelo: "modelo-falso-de-prueba", version_prompt: VERSION_PROMPT, respuesta: { cuenta: "514525", centro_costo: "CC-02" }, aceptada: null, proveedor: MAYORISTA });
    expect(guardada?.candidatos.cuentas.map((c) => c.codigo)).toContain("514525");
    expect(guardada?.candidatos.centros[0]?.codigo).toBe("CC-02");
    // Fase 3 del rediseño: la sugerencia trae su confianza, que no dice el modelo. Nadie le ha aprobado al mayorista
    // un renglón en la 514525 ni hay renglones parecidos en ella: baja. Va guardada y en la explicación del documento.
    const [conConfianza] = await sql<{ confianza: string; confianza_porque: string }[]>`select confianza, confianza_porque from sugerencias where empresa_id = ${empresa} and valida`;
    expect(conConfianza).toEqual({ confianza: "baja", confianza_porque: "Nada aprobado antes respalda esta cuenta: este proveedor no la ha usado y no hay renglones parecidos en ella." });
    expect(documento.explicacion.sugerencias?.[0]).toMatchObject({ item: EXTINTOR, cuenta: "514525", confianza: "baja" });

    // La sugerencia guardada se reutiliza: procesar otra vez la misma factura no vuelve a llamar al modelo.
    expect((await devolverAFuente(contador, [sugerido], "Prueba: procesar otra vez")).devueltos).toEqual([sugerido]);
    const mudo = queNoResponde();
    expect(await procesarModulo(contador, "compras", { sede: CABLE }, { modelo: mudo })).toMatchObject({ ok: true, propuestas: 1, sugeridas: 1 });
    expect(mudo.peticiones).toHaveLength(0);
    sugerido = await documentoDeFuente(fuenteDelExtintor);
    expect(await doc(sugerido)).toMatchObject({ estado: "en_revision", sugerido: true });
  }, 240_000);

  it("la marca de sugerencia no se quita, ni por la API ni borrando la explicación", async () => {
    const directo = await contador.from("documentos").update({ sugerido: false }).eq("id", sugerido).select("id");
    expect(directo.error?.code).toBe(NO_CUMPLE);
    const sinExplicacion = await contador.from("documentos").update({ explicacion: { campos: [], alertas: [] } }).eq("id", sugerido).select("sugerido");
    expect(sinExplicacion.error).toBeNull();
    expect(sinExplicacion.data?.[0]?.sugerido).toBe(true);
    // Se deja la explicación como estaba, para lo que sigue.
    await sql`update documentos set explicacion = (select v.explicacion from documentos v where v.fuente_id = documentos.fuente_id and v.estado = 'descartado' order by v.creado_en desc limit 1) where id = ${sugerido}`;
    expect((await doc(sugerido)).explicacion.sugerencias).toHaveLength(1);
  }, 60_000);

  it("guardar una corrección como regla dice a cuántos pendientes aplica y los reprocesa", async () => {
    // Un proveedor con regla general y varias facturas por revisar que comparten un ítem.
    const candidatas = await sql<{ id: string; tercero: string; linea: string; descripcion: string; cuenta: string; sede_id: string; otros: number }[]>`
      select d.id, d.tercero, l.id as linea, l.descripcion, l.cuenta, d.sede_id,
             (select count(distinct d2.id)::int from documentos d2 join lineas l2 on l2.documento_id = d2.id
               where d2.empresa_id = d.empresa_id and d2.id <> d.id and d2.estado = 'en_revision' and d2.tercero = d.tercero and l2.descripcion = l.descripcion) as otros
      from documentos d join lineas l on l.documento_id = d.id
      where d.empresa_id = ${empresa} and d.modulo = 'compras' and d.estado = 'en_revision' and d.tipo_documento = 'FC' and not d.sugerido and l.explicacion ->> 'origen' = 'regla'
      order by otros desc, d.fecha, d.id, l.orden limit 1`;
    const [elegida] = candidatas;
    if (!elegida || elegida.otros < 2) throw new Error("No hay un proveedor con varias facturas por revisar que compartan un ítem");
    // R2: en una compra que World Office causó, la cuenta sale del producto que puso World Office; lo que la
    // plataforma corrige y devuelve es el centro de costo. La corrección que enseña es, entonces, la del centro de
    // costo: un centro que no es el de la sede del documento, para que la regla lo fije. La cuenta no cambia.
    const otraCuenta = elegida.cuenta;
    const centroDeLaSede = String(mes.tablas.sedes.find((s) => s.id === elegida.sede_id)?.centro_costo_wo ?? "");
    // Uno que ningún pendiente tiene ya (el ítem se compra en las tres sedes): así la regla cambia a todos.
    const otroCentro = "CC-00";

    // Antes de corregir no hay nada que ofrecer.
    expect(await ofertasDeRegla(contador, elegida.id)).toEqual([]);
    expect(await corregir(contador, elegida.id, { cuentas: [{ linea: elegida.linea, centro_costo: otroCentro }] })).toEqual({ ok: true });
    const [corregida] = await sql<{ cuenta: string; centro_costo: string; explicacion: { origen: string; antes: { origen: string; cuenta: string } } }[]>`select cuenta, centro_costo, explicacion from lineas where id = ${elegida.linea}`;
    expect(corregida).toMatchObject({ cuenta: otraCuenta, centro_costo: otroCentro, explicacion: { origen: "correccion", antes: { origen: "regla", cuenta: elegida.cuenta, centro_costo: centroDeLaSede } } });
    // Una cuenta o un centro de costo que no están en el catálogo no entran.
    expect((await corregir(contador, elegida.id, { cuentas: [{ linea: elegida.linea, centro_costo: "CC-99" }] })).ok).toBe(false);

    const [oferta] = await ofertasDeRegla(contador, elegida.id);
    expect(oferta).toMatchObject({ linea: elegida.linea, item: elegida.descripcion, pendientes: elegida.otros });
    expect(oferta?.regla).toMatchObject({ condicion: { proveedor: elegida.tercero, item: elegida.descripcion }, resultado: { cuenta: otraCuenta, centro_costo: otroCentro } });
    expect(oferta?.pendientesEnLaSede).toBeLessThanOrEqual(elegida.otros);

    const afectados = (await sql<{ fuente_id: string }[]>`
      select distinct d2.fuente_id from documentos d2 join lineas l2 on l2.documento_id = d2.id
      where d2.empresa_id = ${empresa} and d2.id <> ${elegida.id} and d2.estado = 'en_revision' and d2.tercero = ${elegida.tercero} and l2.descripcion = ${elegida.descripcion}`).map((f) => f.fuente_id);
    const guardado = await guardarComoRegla(contador, CONTADOR, elegida.id, elegida.linea, false);
    expect(guardado).toMatchObject({ ok: true, pendientes: elegida.otros, reprocesados: elegida.otros });

    // Los pendientes quedaron otra vez por revisar, ya con la cuenta y el centro de costo de la regla nueva.
    const nuevos = await sql<{ cuenta: string; centro_costo: string; origen: string; estado: string; de_la_regla: boolean }[]>`
      select l.cuenta, l.centro_costo, l.explicacion ->> 'origen' as origen, d.estado,
             exists (select 1 from reglas r where r.origen = 'correccion' and d.explicacion -> 'reglas' ? r.id::text) as de_la_regla
      from documentos d join lineas l on l.documento_id = d.id
      where d.fuente_id in ${sql(afectados)} and d.estado <> 'descartado' and l.descripcion = ${elegida.descripcion}`;
    expect(nuevos).toHaveLength(elegida.otros);
    for (const n of nuevos) expect(n).toEqual({ cuenta: otraCuenta, centro_costo: otroCentro, origen: "regla", estado: "en_revision", de_la_regla: true });
    // Y como World Office las trae con el centro de costo de su sede, al aprobarlas sale su corrección.
    const conCorreccion = await sql<{ correccion: string }[]>`select explicacion -> 'datos' ->> 'correccion' as correccion from documentos where fuente_id in ${sql(afectados)} and estado = 'en_revision'`;
    expect(conCorreccion.map((d) => d.correccion)).toEqual(conCorreccion.map(() => "si"));
    // Los que había quedaron descartados con su motivo, y cada uno dejó su rastro.
    const [descartados] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where fuente_id in ${sql(afectados)} and estado = 'descartado' and motivo_descarte like 'Se procesa otra vez con la regla nueva%'`;
    expect(descartados?.n).toBe(elegida.otros);
    const [regla] = await sql<{ origen: string; creada_por: string; condicion: Record<string, string>; confirmaciones: number }[]>`select origen, creada_por, condicion, confirmaciones from reglas where empresa_id = ${empresa} and origen = 'correccion'`;
    expect(regla).toMatchObject({ origen: "correccion", creada_por: CONTADOR.id, condicion: { proveedor: elegida.tercero, item: elegida.descripcion }, confirmaciones: 0 });
    const [rastro] = await sql<{ quien: string; detalle: Record<string, unknown> }[]>`select quien, detalle from bitacora where empresa_id = ${empresa} and accion = 'regla.crear' and creado_en >= ${inicio}::timestamptz`;
    expect(rastro).toMatchObject({ quien: CONTADOR.id, detalle: { cuenta: otraCuenta, item: elegida.descripcion, pendientes: elegida.otros } });
    // El documento corregido sigue por revisar, con su corrección; ya no hay nada más que ofrecer.
    expect((await doc(elegida.id)).estado).toBe("en_revision");
    expect(await ofertasDeRegla(contador, elegida.id)).toEqual([]);
  }, 240_000);

  // #78: en una compra que World Office causó, la cuenta sale del producto que World Office puso, y la plataforma no
  // la cambia allá (editarCompra solo corrige el centro de costo y la bodega). Una regla que cambia la cuenta deja la
  // compra siguiente en «Necesita atención» («Cuenta distinta a la regla»): el resultado lo tiene que decir así, y no
  // que «ya trae la cuenta de la regla».
  it("guardar como regla un cambio de cuenta en una compra causada por World Office dice que la siguiente quedó en «Necesita atención» y por qué (#78)", async () => {
    const [elegida] = await sql<{ id: string; tercero: string; linea: string; descripcion: string; cuenta: string; otros: number }[]>`
      select d.id, d.tercero, l.id as linea, l.descripcion, l.cuenta,
             (select count(distinct d2.id)::int from documentos d2 join lineas l2 on l2.documento_id = d2.id
               where d2.empresa_id = d.empresa_id and d2.id <> d.id and d2.estado = 'en_revision' and d2.numero is null and d2.fuente_id is not null
                 and d2.tercero = d.tercero and l2.descripcion = l.descripcion) as otros
      from documentos d join lineas l on l.documento_id = d.id
      where d.empresa_id = ${empresa} and d.modulo = 'compras' and d.estado = 'en_revision' and d.tipo_documento = 'FC' and not d.sugerido
        and l.explicacion ->> 'origen' = 'regla'
        and not exists (select 1 from reglas r where r.empresa_id = d.empresa_id and r.origen = 'correccion' and r.condicion ->> 'proveedor' = d.tercero)
      order by otros desc, d.fecha, d.id, l.orden limit 1`;
    if (!elegida || elegida.otros < 1) throw new Error("No hay otra compra por revisar del mismo proveedor y el mismo ítem");
    const [otra] = await sql<{ codigo: string }[]>`
      select codigo from catalogo_wo where empresa_id = ${empresa} and tipo = 'cuenta' and codigo <> ${elegida.cuenta} and codigo like '6%' order by codigo limit 1`;
    if (!otra) throw new Error("No hay otra cuenta de costo en el catálogo");
    expect(await corregir(contador, elegida.id, { cuentas: [{ linea: elegida.linea, cuenta: otra.codigo }] })).toEqual({ ok: true });
    const [oferta] = await ofertasDeRegla(contador, elegida.id);
    expect(oferta).toMatchObject({ linea: elegida.linea, pendientes: elegida.otros });

    const guardado = await guardarComoRegla(contador, CONTADOR, elegida.id, elegida.linea, false);
    expect(guardado).toMatchObject({ ok: true, pendientes: elegida.otros, reprocesados: elegida.otros, porRevisar: 0 });
    if (!guardado.ok) return;
    expect(guardado.enAtencion).toHaveLength(elegida.otros);
    for (const e of guardado.enAtencion) expect(e.razon).toBe(`World Office la causó con un producto que va a ${elegida.cuenta}, y la regla dice ${otra.codigo}`);
    expect(avisoDeReglaGuardada({ soloEstaSede: false, ...guardado })).not.toContain("ya trae la cuenta de la regla");
  }, 240_000);

  it("la política aprueba sola una factura de regla confirmada bajo el tope, deja por revisar una sobre el tope, y nunca aprueba sola una sugerencia del modelo aunque cumpla lo demás", async () => {
    // El extintor recibe su regla: desde ahora, una factura igual del mayorista sale completa de reglas.
    const regla = await contador.from("reglas").insert({ empresa_id: empresa, modulo: "compras", condicion: { proveedor: MAYORISTA, item: EXTINTOR }, resultado: { cuenta: "514525", retencion: null }, origen: "manual", creada_por: CONTADOR.id });
    expect(regla.error).toBeNull();
    const primera = await causarCopia("c1", queNoResponde());
    expect(primera.procesado).toMatchObject({ ok: true, propuestas: 1, sugeridas: 0, aprobadosSolos: 0 });
    const c1 = await documentoDeFuente(primera.fuente);
    const total = BigInt((await doc(c1)).total_centavos);
    expect((await doc(c1)).sugerido).toBe(false);
    expect((await doc(sugerido)).total_centavos).toBe(total.toString());

    // Solo la dueña activa. El contador propone; la nómina no admite política.
    const propuesta = await proponerPolitica(contador, CONTADOR, { modulo: "compras", confirmaciones: 1, topePesos: Number(total / 100n) });
    if (!propuesta.ok) throw new Error(propuesta.mensaje);
    expect((await proponerPolitica(contador, CONTADOR, { modulo: "nomina", confirmaciones: 1, topePesos: 1_000_000 })).ok).toBe(false);
    expect((await activarPolitica(contador, CONTADOR, propuesta.id)).ok).toBe(false);
    const [sinActivar] = await sql<{ activa: boolean }[]>`select activa from politicas_aprobacion where id = ${propuesta.id}`;
    expect(sinActivar?.activa).toBe(false);

    // Con la política activa pero la regla sin confirmar, nada se aprueba solo: una regla nueva no aprueba sola.
    expect(await activarPolitica(duena, DUENA, propuesta.id)).toMatchObject({ ok: true, aprobados: 0 });
    expect((await doc(c1)).estado).toBe("en_revision");

    // El contador aprueba a mano la primera: sus reglas ganan una confirmación y el proveedor queda conocido.
    expect((await aprobar(contador, [c1])).aprobados).toEqual([c1]);
    const confirmaciones = await sql<{ confirmaciones: number }[]>`select r.confirmaciones from reglas r where r.empresa_id = ${empresa} and r.condicion ->> 'proveedor' = ${MAYORISTA} and r.activa`;
    expect(confirmaciones.length).toBeGreaterThanOrEqual(4);
    for (const r of confirmaciones) expect(r.confirmaciones).toBe(1);

    // Una segunda factura igual, bajo el tope: se aprueba sola al procesarla, marcada y bajo esa política.
    const segunda = await causarCopia("c2", queNoResponde());
    expect(segunda.procesado).toMatchObject({ ok: true, propuestas: 1, aprobadosSolos: 1 });
    const c2 = await documentoDeFuente(segunda.fuente);
    const sola = await doc(c2);
    expect(sola).toMatchObject({ aprobacion_automatica: true, aprobado_por: null, politica_id: propuesta.id, sugerido: false });
    // R2: World Office ya la tiene y nada cambió: queda en World Office sin salir.
    expect(["aprobado", "confirmado"]).toContain(sola.estado);
    expect(sola.numero).not.toBeNull();
    const [rastro] = await sql<{ accion: string }[]>`select accion from bitacora where empresa_id = ${empresa} and entidad_id = ${c2} and accion = 'documento.aprobar_solo'`;
    expect(rastro?.accion).toBe("documento.aprobar_solo");
    // Las aprobaciones automáticas no cuentan como confirmación de la regla.
    const [despues] = await sql<{ maximo: number }[]>`select max(r.confirmaciones)::int as maximo from reglas r where r.empresa_id = ${empresa} and r.condicion ->> 'proveedor' = ${MAYORISTA}`;
    expect(despues?.maximo).toBe(1);

    // La sugerencia del modelo: mismo proveedor, mismos renglones, mismo total y reglas confirmadas. Sigue por revisar.
    expect(await doc(sugerido)).toMatchObject({ estado: "en_revision", sugerido: true, aprobacion_automatica: false });
    const forzada = await contador.from("documentos").update({ estado: "aprobado", aprobacion_automatica: true, aprobado_en: new Date().toISOString(), politica_id: propuesta.id }).eq("id", sugerido).select("id");
    expect(forzada.error?.code).toBe(NO_CUMPLE);
    expect(forzada.error?.message).toContain("sugerida por el modelo");
    expect((await doc(sugerido)).estado).toBe("en_revision");

    // Un tope un peso por debajo: la tercera factura igual queda por revisar.
    const estrecha = await proponerPolitica(contador, CONTADOR, { modulo: "compras", confirmaciones: 1, topePesos: Number(total / 100n) - 1 });
    if (!estrecha.ok) throw new Error(estrecha.mensaje);
    expect(await activarPolitica(duena, DUENA, estrecha.id)).toMatchObject({ ok: true, aprobados: 0 });
    const activas = await sql<{ id: string }[]>`select id from politicas_aprobacion where empresa_id = ${empresa} and activa`;
    expect(activas.map((p) => p.id)).toEqual([estrecha.id]);
    const tercera = await causarCopia("c3", queNoResponde());
    expect(tercera.procesado).toMatchObject({ ok: true, propuestas: 1, aprobadosSolos: 0 });
    expect(await doc(await documentoDeFuente(tercera.fuente))).toMatchObject({ estado: "en_revision", aprobacion_automatica: false, politica_id: null });

    // Lo que ve la dueña: cuánto se aprobó solo en el mes y bajo qué política.
    const delMes = await aprobadoSolo(duena, "2026-10");
    expect(delMes.documentos).toBe(1);
    expect(delMes.centavos).toBe(total.toString());
    expect(delMes.politicas).toHaveLength(1);
    expect(delMes.politicas[0]).toMatch(/^Compras: se aprueba solo cuando/);
    // Una propuesta no se edita, ni siquiera por la dueña.
    const editada = await duena.from("politicas_aprobacion").update({ tope_centavos: 999_999_999_999 }).eq("id", estrecha.id).select("id");
    expect(editada.error?.code).toBe(NO_CUMPLE);
  }, 300_000);

  it("aprobar una sugerencia la deja marcada como sugerida, también después de enviada", async () => {
    const lote = await aprobar(contador, [sugerido]);
    expect(lote.aprobados).toEqual([sugerido]);
    // R2: World Office ya la tiene con la sede bien: aprobarla la deja revisada allá, sin enviarla.
    expect(lote.revisados).toEqual([sugerido]);
    const aprobado = await doc(sugerido);
    expect(aprobado).toMatchObject({ estado: "confirmado", sugerido: true, aprobacion_automatica: false, aprobado_por: CONTADOR.id });
    expect((await contador.from("documentos").update({ sugerido: false }).eq("id", sugerido).select("id")).error).not.toBeNull();
    const [aceptada] = await sql<{ aceptada: boolean }[]>`select aceptada from sugerencias where documento_id = ${sugerido} and valida order by creada_en desc limit 1`;
    expect(aceptada?.aceptada).toBe(true);
    const envio = await enviarPendientes(contador, conector, { documentos: [sugerido] });
    expect(envio).toMatchObject({ confirmados: 0 });
    expect(await doc(sugerido)).toMatchObject({ estado: "confirmado", sugerido: true });
    const [linea] = await sql<{ origen: string }[]>`select explicacion ->> 'origen' as origen from lineas where documento_id = ${sugerido} and descripcion = ${EXTINTOR}`;
    expect(linea?.origen).toBe("sugerencia");
  }, 120_000);

  it("el resumen semanal cuadra con las consultas aunque el modelo no responda, y una redacción que cambia un número se descarta", async () => {
    const fecha = hoy();
    const cifras = await cifrasDelResumen(duena, fecha);
    const [base] = await sql<{ enviados: number; enviado: string; solos: number; solo: string; abiertas: number; por_activar: number; sedes: number }[]>`
      select (select count(*)::int from documentos d where empresa_id = ${empresa} and estado = 'confirmado' and exists (select 1 from cola_salida c where c.documento_id = d.id and c.estado = 'confirmado')) as enviados,
             (select coalesce(sum(total_centavos), 0)::text from documentos d where empresa_id = ${empresa} and estado = 'confirmado' and exists (select 1 from cola_salida c where c.documento_id = d.id and c.estado = 'confirmado')) as enviado,
             (select count(*)::int from documentos where empresa_id = ${empresa} and aprobacion_automatica and estado not in ('en_revision', 'descartado')) as solos,
             (select coalesce(sum(total_centavos), 0)::text from documentos where empresa_id = ${empresa} and aprobacion_automatica and estado not in ('en_revision', 'descartado')) as solo,
             (select count(*)::int from excepciones where empresa_id = ${empresa} and estado = 'abierta') as abiertas,
             (select count(*)::int from politicas_aprobacion where empresa_id = ${empresa} and not activa and activada_en is null) as por_activar,
             (select count(*)::int from sedes where empresa_id = ${empresa} and activa) as sedes`;
    expect(cifras.enviados).toEqual({ documentos: base?.enviados, centavos: base?.enviado });
    // R2: lo enviado es lo que salió por la cola. Las compras aprobadas sin cambios quedaron en World Office sin
    // salir, así que en esta prueba no se envió nada.
    expect(base?.enviados).toBe(0);
    expect(cifras.aprobadosSolos).toMatchObject({ documentos: base?.solos, centavos: base?.solo });
    expect(base?.solos).toBe(1);
    expect(cifras.aprobadosSolos.politicas).toHaveLength(1);
    expect(cifras.atencion.abiertas).toBe(base?.abiertas);
    expect(cifras.atencion.masViejas.length).toBeGreaterThan(0);
    expect(cifras.atencion.masViejas.length).toBeLessThanOrEqual(2);
    expect(cifras.decision.politicasPorActivar).toBe(base?.por_activar);
    expect(cifras.sedes).toHaveLength(base?.sedes ?? -1);

    const esperado = lineasDelResumen(cifras);
    expect(esperado).toHaveLength(5);
    // El modelo no responde: se muestra la versión sin redactar, con las mismas cifras.
    expect(await resumenSemanal(duena, fecha, queNoResponde())).toMatchObject({ lineas: esperado, redactado: false });
    expect(await resumenSemanal(duena, fecha, null)).toMatchObject({ lineas: esperado, redactado: false });
    // El modelo cambia un número: se descarta entera.
    const tramposo = modeloFalso(() => ({ lineas: esperado.map((l, k) => (k === 1 ? l.replace(/\d/, "9") : l)) }));
    expect(await resumenSemanal(duena, fecha, tramposo)).toMatchObject({ lineas: esperado, redactado: false });
    // El modelo redacta sin tocar las cifras: se muestra su texto. Solo recibió las cinco líneas.
    const redactor = modeloFalso(() => ({ lineas: esperado.map((l) => `En resumen: ${l}`) }));
    const redactado = await resumenSemanal(duena, fecha, redactor);
    expect(redactado.redactado).toBe(true);
    expect(redactado.lineas[0]).toBe(`En resumen: ${esperado[0] ?? ""}`);
    expect(redactor.peticiones[0]?.usuario).toBe(esperado.map((l, k) => `${k + 1}. ${l}`).join("\n"));
  }, 120_000);

  it("la dueña ve la plataforma como el colaborador de una sede: lee lo que él lee, no puede actuar, y queda en la bitácora", async () => {
    const comoCable = await entrar("cecilia@cecilia.test", DE_CABLE.id);
    const conteo = async (cliente: SupabaseClient, tabla: string): Promise<number> => (await cliente.from(tabla).select("id", { count: "exact", head: true })).count ?? -1;
    for (const tabla of ["documentos", "fuentes", "excepciones", "sedes", "permisos", "periodos", "reglas"]) {
      const delColaborador = await conteo(cable, tabla);
      expect(await conteo(comoCable, tabla), tabla).toBe(delColaborador);
      expect(await conteo(duena, tabla), tabla).toBeGreaterThan(delColaborador);
    }
    const { data: sedes } = await comoCable.from("sedes").select("nombre");
    expect(sedes?.map((s) => s.nombre)).toEqual(["Cable"]);
    expect((await comoCable.from("fuentes").select("id", { count: "exact", head: true }).eq("modulo", "nomina")).count).toBe(0);
    expect((await comoCable.from("bitacora").select("id", { count: "exact", head: true })).count).toBe(0);
    expect((await comoCable.rpc("mi_rol")).data).toBe("colaborador");

    // No puede actuar: ni como la dueña que es, ni como el colaborador que mira.
    const [pendiente] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and sede_id = ${CABLE} and modulo = 'compras' and estado = 'en_revision' limit 1`;
    if (!pendiente) throw new Error("No hay un documento por revisar en Cable");
    expect((await aprobar(comoCable, [pendiente.id])).aprobados).toEqual([]);
    expect((await cargarFuente(comoCable, DE_CABLE, { sede_id: CABLE, modulo: "compras", tipo: "factura", nombre: "en-vista.xml", contenido: "<Invoice/>", periodo: "2026-10" })).ok).toBe(false);
    expect((await cargarFuente(comoCable, DUENA, { sede_id: CABLE, modulo: "compras", tipo: "factura", nombre: "en-vista.xml", contenido: "<Invoice/>", periodo: "2026-10" })).ok).toBe(false);
    expect((await comoCable.from("comentarios").insert({ empresa_id: empresa, documento_id: pendiente.id, autor: DUENA.id, texto: "desde la vista" })).error).not.toBeNull();
    expect((await comoCable.from("bitacora").insert({ empresa_id: empresa, quien: DUENA.id, accion: "prueba", entidad: "prueba" })).error).not.toBeNull();
    expect((await comoCable.rpc("ciclo_aprobar_por_politica", { p_modulo: "compras" })).error?.code).toBe("42501");
    expect((await comoCable.from("permisos").delete().eq("perfil_id", DE_CABLE.id).select("id")).data ?? []).toEqual([]);
    expect((await doc(pendiente.id)).estado).toBe("en_revision");
    // La misma dueña, sin la vista, sí puede.
    expect((await conteo(duena, "bitacora"))).toBeGreaterThan(0);

    // Solo la dueña mira como otra persona: el mismo encabezado en la sesión del contador no cambia nada.
    const contadorConEncabezado = await entrar("contador@cecilia.test", DE_CABLE.id);
    expect(await conteo(contadorConEncabezado, "documentos")).toBe(await conteo(contador, "documentos"));
    expect((await contadorConEncabezado.rpc("mi_rol")).data).toBe("contador");
    // Y nadie mira como la dueña: el encabezado hacia ella deja la consulta sin identidad.
    const haciaLaDuena = await entrar("contador@cecilia.test", DUENA.id);
    expect((await haciaLaDuena.rpc("mi_rol")).data).toBe("contador");

    // Entrar a la vista queda en la bitácora, a nombre de la dueña.
    expect(await anotarVista(duena, DUENA, { id: DE_CABLE.id, nombre: DE_CABLE.nombre, rol: "colaborador", sede: "Cable" }, "entrar")).toEqual({ ok: true });
    const [rastro] = await sql<{ quien: string; detalle: Record<string, string> }[]>`select quien, detalle from bitacora where empresa_id = ${empresa} and accion = 'vista.entrar'`;
    expect(rastro).toMatchObject({ quien: DUENA.id, detalle: { usuario: DE_CABLE.nombre, sede: "Cable" } });
  }, 120_000);

  it("cada quien marca su primer uso guiado, y puede volver a abrirlo", async () => {
    expect(await primerUsoPendiente(cable, DE_CABLE.id)).toBe(true);
    expect(await marcarPrimerUso(cable, DE_CABLE.id)).toEqual({ ok: true });
    expect(await primerUsoPendiente(cable, DE_CABLE.id)).toBe(false);
    // El de otra persona no se toca: el contador sigue con el suyo pendiente y no puede marcar el de Cable.
    expect(await primerUsoPendiente(contador, CONTADOR.id)).toBe(true);
    expect((await marcarPrimerUso(contador, DE_CABLE.id)).ok).toBe(false);
    expect(await repetirPrimerUso(cable, DE_CABLE.id)).toEqual({ ok: true });
    expect(await primerUsoPendiente(cable, DE_CABLE.id)).toBe(true);
  }, 60_000);
});
