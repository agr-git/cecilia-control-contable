// R4 · Buzón de recepción y «No llegó a World Office» (tasks/r4-buzon-de-correo.md, «Hecho cuando» 2, 3 y 4),
// contra la base de pruebas. El buzón es el servidor IMAP simulado, en 127.0.0.1, con los correos ficticios de
// octubre (mes.buzon); las credenciales son de la prueba, no del entorno. Cada usuario inicia sesión con la llave
// pública, como el navegador: todo pasa por la seguridad por fila.
// Necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/buzon.test.ts
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { almacenDeSupabase } from "../app/api/doble-wo/_doble/almacen-supabase";
import type { DatosDelBuzon } from "../lib/buzon/imap";
import { leerElBuzon, leerElBuzonSolo, reclasificarMensaje, revisarNoLlegados, SIN_BUZON } from "../lib/buzon/leer";
import { procesarModulo } from "../lib/procesar";
import { abrirBase, type Base } from "../scripts/_base";
import { levantarBuzonSimulado, type BuzonSimulado } from "../simulador/buzon-imap";
import { UIDVALIDITY_DEL_BUZON } from "../simulador/buzon";
import { generarMes } from "../simulador/index";
import { leerYProcesarCompras } from "./_compras";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";
const HOY = "2026-11-10";
const USUARIO = "recepcion@cecilia.test";
const CLAVE = "claveDeLaPruebaDelBuzon";

const sumarDias = (dia: string, n: number): string => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!conBase)("buzón de recepción y «No llegó a World Office» (R4)", { timeout: 180_000 }, () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const enError = mes.doble.comprasDian.filter((c) => c.estado === "error_al_crear");
  const numerosEnError = enError.map((c) => `${c.prefijoExterno}-${c.numeroExterno}`).sort();

  let sql: Base;
  let contador: SupabaseClient;
  let circunvalar: SupabaseClient;
  let auxiliar: SupabaseClient;
  let servicio: SupabaseClient;
  let servidor: BuzonSimulado;
  let buzon: DatosDelBuzon;
  let inicio = "";
  let antes: Record<string, number> = {};

  const exigir = (nombre: string): string => {
    const valor = process.env[nombre];
    if (!valor) throw new Error(`Falta ${nombre}`);
    return valor;
  };
  async function entrar(correo: string): Promise<SupabaseClient> {
    const cliente = createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("NEXT_PUBLIC_SUPABASE_ANON_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await cliente.auth.signInWithPassword({ email: correo, password: exigir("DEMO_PASSWORD") });
    if (error) throw new Error(`No se pudo iniciar sesión como ${correo} (${error.code ?? String(error.status)})`);
    return cliente;
  }
  const noLlegaron = async (estado = "abierta") =>
    sql<{ id: string; sede_id: string | null; detalle: Record<string, string>; siguiente_accion: string; periodo: string }[]>`
      select id, sede_id, detalle, siguiente_accion, periodo from excepciones
      where empresa_id = ${empresa} and motivo = 'no_llego_a_world_office' and estado = ${estado} order by detalle ->> 'factura'`;

  beforeAll(async () => {
    // Solo para la conexión a la base de pruebas, como toda prueba con base. Las credenciales del buzón no se leen
    // del entorno: son las de la prueba, contra el servidor simulado.
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Esta prueba parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteosDeLaEmpresa(sql, empresa);
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    contador = await entrar("contador@cecilia.test");
    circunvalar = await entrar("circunvalar@cecilia.test");
    auxiliar = await entrar("auxiliar@cecilia.test");
    servicio = createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
    servidor = await levantarBuzonSimulado({ usuario: USUARIO, clave: CLAVE, uidvalidity: UIDVALIDITY_DEL_BUZON, mensajes: mes.buzon.map((c) => ({ uid: c.uid, eml: c.eml })) });
    buzon = { host: "127.0.0.1", puerto: servidor.puerto, usuario: USUARIO, clave: CLAVE, tls: false, carpeta: "INBOX" };
    const procesado = await leerYProcesarCompras(contador);
    expect(procesado.ok).toBe(true);
  }, 180_000);

  afterAll(async () => {
    await servidor?.cerrar();
    if (!sql) return;
    await limpiarDesde(sql, empresa, inicio);
    expect(await conteosDeLaEmpresa(sql, empresa)).toEqual(antes);
    await sql.end({ timeout: 5 });
  });

  it("la colaboradora no lee el buzón de la empresa ni ve sus correos", async () => {
    const r = await leerElBuzon(circunvalar, buzon, { hoy: HOY });
    expect(r.ok).toBe(false);
    expect(servidor.traidos()).toEqual([]);
  });

  it("el buzón se lee una vez y cada correo queda guardado una sola vez, clasificado (hecho cuando 2)", async () => {
    // El día siguiente a la última factura en «Error al crear»: todavía no han pasado los 3 días de ninguna.
    const antesDeN = sumarDias(enError.map((c) => c.fecha).sort()[1] ?? "", 1);
    const primera = await leerElBuzon(contador, buzon, { hoy: antesDeN });
    expect(primera).toMatchObject({ ok: true, nuevos: mes.buzon.length, repetidos: 0 });
    if (!primera.ok) return;
    // R41.5: los dos del operador de PILA quedan en su clase.
    expect(primera.porClase).toEqual({ factura_electronica: mes.buzon.length - 5, soporte: 2, otro: 1, planilla_pila: 2 });
    expect(primera.noLlegaron).toBe(0);
    expect(await noLlegaron()).toEqual([]);
    expect(servidor.vistos()).toHaveLength(mes.buzon.length);

    const filas = await sql<{ clase: string; n: number }[]>`select clase, count(*)::int as n from buzon_mensajes where empresa_id = ${empresa} group by clase order by clase`;
    expect(filas).toEqual([{ clase: "factura_electronica", n: mes.buzon.length - 5 }, { clase: "otro", n: 1 }, { clase: "planilla_pila", n: 2 }, { clase: "soporte", n: 2 }]);
    const [estado] = await sql<{ ultimo_uid: number; uidvalidity: number }[]>`select ultimo_uid::int, uidvalidity::int from buzon_lecturas where empresa_id = ${empresa}`;
    expect(estado).toEqual({ ultimo_uid: mes.buzon.length, uidvalidity: UIDVALIDITY_DEL_BUZON });

    // Leer otra vez no trae nada; y aunque el buzón se rehiciera (otro UIDVALIDITY), la huella no deja duplicar.
    const segunda = await leerElBuzon(contador, buzon, { hoy: antesDeN });
    expect(segunda).toMatchObject({ ok: true, nuevos: 0 });
    await sql`update buzon_lecturas set uidvalidity = 1 where empresa_id = ${empresa}`;
    const rehecha = await leerElBuzon(contador, buzon, { hoy: antesDeN });
    expect(rehecha).toMatchObject({ ok: true, nuevos: 0, repetidos: mes.buzon.length });
    const [total] = await sql<{ n: number }[]>`select count(*)::int as n from buzon_mensajes where empresa_id = ${empresa}`;
    expect(total?.n).toBe(mes.buzon.length);
    // La bitácora dice cada lectura, sin la clave ni el usuario del buzón.
    const bitacora = await sql<{ detalle: unknown }[]>`select detalle from bitacora where empresa_id = ${empresa} and accion = 'buzon.leer' and creado_en >= ${inicio}::timestamptz`;
    expect(bitacora.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(bitacora)).not.toContain(CLAVE);
  });

  // R5 cambió lo que esta prueba pedía en R4: «Procesar» de compras ya no deja los soportes del buzón quietos; los
  // pasa a la lista de soportes, por completar y sin sede, y su fuente queda procesada.
  it("los soportes no electrónicos quedan como fuentes, y Procesar compras los pasa a la lista de soportes (R4, hecho cuando 4; R5)", async () => {
    const soportes = await sql<{ id: string; sede_id: string | null; modulo: string; tipo: string; estado: string; nombre: string; contenido: string; periodo: string }[]>`
      select id, sede_id, modulo, tipo, estado, nombre, contenido, periodo from fuentes where empresa_id = ${empresa} and tipo = 'soporte_buzon' order by nombre`;
    expect(soportes.map((f) => [f.modulo, f.estado, f.sede_id, f.periodo])).toEqual([["compras", "pendiente", null, "2026-10"], ["compras", "pendiente", null, "2026-10"]]);
    expect(soportes.map((f) => f.nombre).join(" ")).toMatch(/cuenta-de-cobro-fumigacion\.pdf/);
    expect(soportes.map((f) => f.nombre).join(" ")).toMatch(/recibo-hielo\.jpg/);
    const contenido = JSON.parse(soportes[0]?.contenido ?? "{}") as Record<string, string>;
    expect(contenido).toMatchObject({ origen: "buzon" });
    expect(Buffer.from(contenido.base64 ?? "", "base64").length).toBeGreaterThan(10);

    const procesado = await procesarModulo(contador, "compras", {}, { hoy: sumarDias(enError[0]?.fecha ?? "", 1) });
    expect(procesado.ok).toBe(true);
    const [siguen] = await sql<{ n: number }[]>`select count(*)::int as n from fuentes where empresa_id = ${empresa} and tipo = 'soporte_buzon' and estado = 'pendiente'`;
    expect(siguen?.n).toBe(0);
    const enLaLista = await sql<{ estado: string; sede_id: string | null; origen: string; fotos: number }[]>`
      select s.estado, s.sede_id, s.origen, (select count(*)::int from soportes_imagenes i where i.soporte_id = s.id) as fotos from soportes s where s.empresa_id = ${empresa} and s.origen = 'buzon'`;
    expect(enLaLista).toEqual([{ estado: "por_completar", sede_id: null, origen: "buzon", fotos: 1 }, { estado: "por_completar", sede_id: null, origen: "buzon", fotos: 1 }]);
    const [ilegibles] = await sql<{ n: number }[]>`select count(*)::int as n from excepciones where empresa_id = ${empresa} and motivo = 'fuente_ilegible' and creada_en >= ${inicio}::timestamptz`;
    expect(ilegibles?.n).toBe(0);
  });

  it("al día N, «No llegó a World Office» abre las dos de «Error al crear», con qué hacer y quién (hecho cuando 3)", async () => {
    const revision = await revisarNoLlegados(contador, HOY);
    expect(revision).toMatchObject({ ok: true, abiertas: 2 });
    const abiertas = await noLlegaron();
    expect(abiertas.map((x) => x.detalle.factura).sort()).toEqual(numerosEnError);
    for (const x of abiertas) {
      expect(x.sede_id).toBeNull(); // el buzón es de la empresa: no sabe de qué sede es
      expect(x.periodo).toBe("2026-10");
      expect(x.siguiente_accion).toContain("reprocesar los documentos DIAN pendientes");
      expect(x.siguiente_accion).toMatch(/proveedor o el producto/);
      expect(x.siguiente_accion).toMatch(/auxiliar contable/);
      expect(Number(x.detalle.dias_sin_llegar)).toBeGreaterThanOrEqual(3);
    }
    // Revisar otra vez no abre otra.
    expect(await revisarNoLlegados(contador, HOY)).toMatchObject({ ok: true, abiertas: 0 });
    // Procesar compras también revisa el buzón, y tampoco duplica.
    const procesado = await procesarModulo(contador, "compras", {}, { hoy: HOY });
    expect(procesado.ok).toBe(true);
    expect(await noLlegaron()).toHaveLength(2);
  });

  it("al reprocesarlas en World Office (el doble) aparecen en el listado y la excepción se cierra sola, con la bitácora", async () => {
    const almacen = almacenDeSupabase();
    for (const c of enError) expect(await almacen.reprocesarDian(c.id)).toBe(true);
    const procesado = await leerYProcesarCompras(contador, {}, {});
    expect(procesado.ok).toBe(true);
    const revision = await revisarNoLlegados(contador, HOY);
    expect(revision.ok).toBe(true);
    expect(await noLlegaron()).toEqual([]);
    expect((await noLlegaron("resuelta")).map((x) => x.detalle.factura).sort()).toEqual(numerosEnError);
    const bitacora = await sql<{ detalle: Record<string, string> }[]>`
      select detalle from bitacora where empresa_id = ${empresa} and accion = 'buzon.llego_a_world_office' and creado_en >= ${inicio}::timestamptz`;
    expect(bitacora.map((b) => b.detalle.factura).sort()).toEqual(numerosEnError);
  });

  it("lo que quedó como otro se puede reclasificar a mano como soporte, y al revés", async () => {
    const [otro] = await sql<{ id: string }[]>`select id from buzon_mensajes where empresa_id = ${empresa} and clase = 'otro'`;
    expect(otro).toBeDefined();
    const aSoporte = await reclasificarMensaje(contador, otro?.id ?? "", "soporte");
    expect(aSoporte.ok).toBe(true);
    // R5: los dos del buzón ya pasaron a la lista de soportes al procesar; el reclasificado queda pendiente.
    const [deEse] = await sql<{ n: number }[]>`select count(*)::int as n from fuentes where empresa_id = ${empresa} and tipo = 'soporte_buzon' and estado = 'pendiente'`;
    expect(deEse?.n).toBe(1);
    const aOtro = await reclasificarMensaje(contador, otro?.id ?? "", "otro");
    expect(aOtro.ok).toBe(true);
    const [quedan] = await sql<{ n: number }[]>`select count(*)::int as n from fuentes where empresa_id = ${empresa} and tipo = 'soporte_buzon'`;
    expect(quedan?.n).toBe(2);
    // Una factura electrónica no se reclasifica: es la que se cruza con World Office.
    const [factura] = await sql<{ id: string }[]>`select id from buzon_mensajes where empresa_id = ${empresa} and clase = 'factura_electronica' limit 1`;
    expect((await reclasificarMensaje(contador, factura?.id ?? "", "otro")).ok).toBe(false);
    // La colaboradora no reclasifica.
    expect((await reclasificarMensaje(circunvalar, otro?.id ?? "", "soporte")).ok).toBe(false);
  });

  // R41.5 · La planilla de seguridad social que llega al correo (tasks/r41.5-planilla-por-correo.md).
  it("R41.5: el correo del operador queda «Planilla de seguridad social», sin fuente de compras ni contenido de adjuntos, y su número solo lo leen la dueña y el contador", async () => {
    const delOperador = await sql<{ id: string; soportes: unknown[]; fuentes: string[]; texto: string; adjuntos: Record<string, unknown>[] }[]>`
      select id, soportes, fuentes, texto, adjuntos from buzon_mensajes where empresa_id = ${empresa} and clase = 'planilla_pila' order by recibido_en`;
    expect(delOperador).toHaveLength(2);
    for (const m of delOperador) {
      expect(m.soportes).toEqual([]);
      expect(m.fuentes).toEqual([]);
      expect(m.texto).toBe("");
      for (const a of m.adjuntos) expect(Object.keys(a).sort()).toEqual(["bytes", "clase", "de_zip", "huella", "mime", "nombre"]);
    }
    const [deCompras] = await sql<{ n: number }[]>`select count(*)::int as n from fuentes where empresa_id = ${empresa} and contenido like '%operador-pila.test%'`;
    expect(deCompras?.n).toBe(0);
    const planillas = await sql<{ tipo: string; numero: string | null; fecha: string; operador: string }[]>`
      select tipo, numero, fecha::text, operador from buzon_planillas where empresa_id = ${empresa} order by recibido_en`;
    expect(planillas).toEqual([
      { tipo: "confirmacion", numero: null, fecha: "2026-10-07", operador: "Operador de Aportes" },
      { tipo: "pago", numero: "00000002", fecha: "2026-10-07", operador: "Operador de Aportes" },
    ]);
    // La auxiliar ve las dos filas del buzón, pero no el número de la planilla (no tiene la nómina).
    const { data: filas } = await auxiliar.from("buzon_mensajes").select("id, clase, soportes").eq("clase", "planilla_pila");
    expect((filas ?? []).map((f) => f.soportes)).toEqual([[], []]);
    const { data: suyas } = await auxiliar.from("buzon_planillas").select("numero");
    expect(suyas).toEqual([]);
    const { data: delContador } = await contador.from("buzon_planillas").select("numero").eq("tipo", "pago");
    expect(delContador).toEqual([{ numero: "00000002" }]);
  });

  it("R41.5: el correo del operador no pasa a soporte (ni llamando a la acción), y la base no le deja guardar soportes", async () => {
    const [pago] = await sql<{ id: string }[]>`select m.id from buzon_mensajes m join buzon_planillas p on p.mensaje_id = m.id where m.empresa_id = ${empresa} and p.tipo = 'pago'`;
    const r = await reclasificarMensaje(contador, pago?.id ?? "", "soporte");
    expect(r).toMatchObject({ ok: false, mensaje: expect.stringMatching(/operador de seguridad social no se reclasifica/) });
    expect((await reclasificarMensaje(contador, pago?.id ?? "", "otro")).ok).toBe(false);
    const [sigue] = await sql<{ clase: string }[]>`select clase from buzon_mensajes where id = ${pago?.id ?? ""}`;
    expect(sigue?.clase).toBe("planilla_pila");
    // Llamando a la base a mano, con un PDF como soporte: la restricción lo rechaza.
    const falso = { huella: "f".repeat(64), message_id: "falso@operador-pila.test", remitente: "aportes@operador-pila.test", asunto: "Pago Seguridad Social", recibido_en: "2026-10-08T14:00:00Z",
      clase: "planilla_pila", motivo: "", facturas: [], adjuntos: [], texto: "", planilla: { tipo: "pago", numero: "00000009", fecha: "2026-10-08", operador: "x" },
      soportes: [{ nombre: "p.pdf", mime: "application/pdf", clase: "pdf", base64: "JVBERi0=", huella: "a".repeat(64) }] };
    const { error } = await contador.rpc("buzon_guardar", { p_buzon: "recepcion", p_uidvalidity: UIDVALIDITY_DEL_BUZON, p_ultimo_uid: 0, p_mensajes: [falso] });
    expect(error?.code).toBe("23514");
    const [ninguno] = await sql<{ n: number }[]>`select count(*)::int as n from buzon_mensajes where empresa_id = ${empresa} and huella = ${"f".repeat(64)}`;
    expect(ninguno?.n).toBe(0);
  });

  it("R41.5: cada lectura queda anotada con su origen; la sola no repite correos, y sin buzón anota «sin buzón configurado» sin fallar", async () => {
    const aMano = await sql<{ origen: string; ok: boolean; leido_por: string | null; nuevos: number }[]>`
      select origen, ok, leido_por, nuevos from buzon_registro where empresa_id = ${empresa} and leido_en >= ${inicio}::timestamptz order by leido_en`;
    expect(aMano.length).toBeGreaterThanOrEqual(3);
    expect(aMano.every((l) => l.origen === "a_mano" && l.ok && l.leido_por !== null)).toBe(true);
    expect(aMano[0]?.nuevos).toBe(mes.buzon.length);

    const sola = await leerElBuzonSolo(servicio, { empresa, datos: buzon, hoy: HOY });
    expect(sola).toMatchObject({ ok: true, nuevos: 0 });
    const sinBuzon = await leerElBuzonSolo(servicio, { empresa, datos: null, hoy: HOY });
    expect(sinBuzon).toEqual({ ok: true, sinBuzon: true, mensaje: SIN_BUZON });
    const solas = await sql<{ origen: string; ok: boolean; leido_por: string | null; error: string }[]>`
      select origen, ok, leido_por, error from buzon_registro where empresa_id = ${empresa} and origen = 'sola' and leido_en >= ${inicio}::timestamptz order by leido_en`;
    expect(solas).toEqual([{ origen: "sola", ok: true, leido_por: null, error: "" }, { origen: "sola", ok: false, leido_por: null, error: SIN_BUZON }]);
    const [total] = await sql<{ n: number }[]>`select count(*)::int as n from buzon_mensajes where empresa_id = ${empresa}`;
    expect(total?.n).toBe(mes.buzon.length);

    // Una persona no puede anotar una lectura «sola»: la base pone el origen.
    const { error } = await contador.rpc("buzon_anotar_lectura", { p_buzon: "recepcion", p_ok: true, p_nuevos: 0, p_por_clase: {}, p_error: "" });
    expect(error).toBeNull();
    const [ultima] = await sql<{ origen: string }[]>`select origen from buzon_registro where empresa_id = ${empresa} order by leido_en desc limit 1`;
    expect(ultima?.origen).toBe("a_mano");
    // Ni la clave ni el usuario del buzón quedan en el registro.
    const registro = await sql<{ fila: unknown }[]>`select to_jsonb(r) as fila from buzon_registro r where empresa_id = ${empresa}`;
    expect(JSON.stringify(registro)).not.toContain(CLAVE);
    expect(JSON.stringify(registro)).not.toContain(USUARIO);
  });
});
