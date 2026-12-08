// R5 · Soportes que no son factura electrónica (tasks/r5-soportes-no-electronicos.md), contra la base de pruebas y el
// doble. Cada usuario inicia sesión con la llave pública, como el navegador: todo pasa por la seguridad por fila.
// Necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/soportes.test.ts
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { almacenDeSupabase } from "../app/api/doble-wo/_doble/almacen-supabase";
import { atender } from "../app/api/doble-wo/_doble/servidor";
import { crearConector, type Conector } from "../conector-wo/cliente";
import { modeloGrabado, type Modelo } from "../lib/modelo";
import { procesarModulo } from "../lib/procesar";
import { cargarSoporteDeSede, completarSoporte, decidirSoporte, marcarHechoAMano, retirarSoporte, soportesDelBuzon, type ImagenDeSoporte } from "../lib/soportes/servicio";
import { aprobar, enviarPendientes } from "../nucleo/ciclo";
import { abrirBase, type Base } from "../scripts/_base";
import { FOTOS_DEL_DEMO } from "../simulador/fotos-de-soportes";
import { generarMes } from "../simulador/index";
import { conteosDeLaEmpresa, enElDobleDe, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";
const HOY = "2026-11-10"; // martes: las semanas de octubre ya cerraron; la del 9 de noviembre no
const TOKEN = `token-de-prueba-${randomUUID()}`;
const SIN_ESPERA = { esperaBaseMs: 0 };

describe.skipIf(!conBase)("soportes que no son factura electrónica (R5)", { timeout: 180_000 }, () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const idDeSede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  const CENTRO = idDeSede("Centro");
  const CABLE = idDeSede("Cable");
  const foto = (clave: string): ImagenDeSoporte => {
    const f = FOTOS_DEL_DEMO.find((x) => x.clave === clave);
    if (!f) throw new Error(`No está la foto ${clave}`);
    return { mime: f.mime, base64: f.base64 };
  };
  let n = 0;
  // Una «foto» distinta cada vez: la base no la abre, y la huella cambia.
  const otraFoto = (): ImagenDeSoporte => ({ mime: "image/jpeg", base64: Buffer.from(`foto de prueba ${(n += 1)} ${randomUUID()}`).toString("base64") });

  let sql: Base;
  let contador: SupabaseClient;
  let centro: SupabaseClient;
  let cable: SupabaseClient;
  let conector: Conector;
  let inicio = "";
  let antes: Record<string, number> = {};
  const ids: Record<string, string> = {};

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
  const soporte = async (id: string) => {
    const [fila] = await sql<{ estado: string; tratamiento: string | null; tratamiento_origen: string | null; origenes: Record<string, string>; llave_documento: string | null; tarde: boolean; sede_id: string | null }[]>`
      select estado, tratamiento, tratamiento_origen, origenes, llave_documento, tarde, sede_id from soportes where id = ${id}`;
    if (!fila) throw new Error(`No existe el soporte ${id}`);
    return fila;
  };
  const subir = async (cliente: SupabaseClient, sede: string, datos: Record<string, unknown>, imagen: ImagenDeSoporte = otraFoto(), modelo: Modelo | null = null) => {
    const r = await cargarSoporteDeSede(cliente, { sede, datos, imagenes: [imagen], modelo });
    if (!r.ok) throw new Error(r.mensaje);
    return r;
  };
  const fijarUsados = async (usados: number): Promise<void> => {
    await sql`insert into tope_wo (empresa_id, periodo, usados, limite) values (${empresa}, periodo_de(now()), ${usados}, 100)
              on conflict (empresa_id, periodo) do update set usados = ${usados}`;
  };

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Esta prueba parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteosDeLaEmpresa(sql, empresa);
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    [contador, centro, cable] = await Promise.all([entrar("contador@cecilia.test"), entrar("centro@cecilia.test"), entrar("cable@cecilia.test")]);
    const almacen = almacenDeSupabase();
    conector = crearConector({
      variables: { WO_API_BASE_URL: "http://doble.test/api/doble-wo", WO_API_TOKEN: TOKEN }, tiempoMs: 3_000, registrar: () => undefined,
      fetch: (entrada, init) => {
        const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.toString() : entrada.url;
        return atender(new Request(url, { ...init, signal: null }), almacen, TOKEN);
      },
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

  it("la colaboradora sube un recibo desde Mi sede con el modelo apagado: queda con sus datos y la ve solo su sede (hecho cuando 2)", async () => {
    const r = await subir(centro, CENTRO, { proveedor_identificacion: "900555124", proveedor_nombre: "Ferretería La Tuerca", fecha: "2026-10-07", valor: "1250000", concepto: "Chazos y tornillos", caja_menor: true });
    expect(r).toMatchObject({ ok: true, estado: "por_decidir", leidos: 0 });
    ids.ferreteria = r.id;
    const fila = await soporte(r.id);
    expect(Object.values(fila.origenes).every((o) => o === "persona")).toBe(true);
    const { data: suya } = await centro.from("soportes").select("id").eq("id", r.id);
    expect(suya).toHaveLength(1);
    const { data: ajena } = await cable.from("soportes").select("id").eq("id", r.id);
    expect(ajena).toEqual([]);
    const { data: fotos } = await cable.from("soportes_imagenes").select("id").eq("soporte_id", r.id);
    expect(fotos).toEqual([]);
    // Otra sede no carga en Centro.
    expect((await cargarSoporteDeSede(cable, { sede: CENTRO, datos: {}, imagenes: [otraFoto()], modelo: null })).ok).toBe(false);
  });

  it("la carga se deshace dentro de la ventana, solo quien la hizo; después ya no", async () => {
    const r = await subir(centro, CENTRO, { concepto: "Me equivoqué de foto" });
    expect((await retirarSoporte(contador, r.id)).ok).toBe(false);
    expect((await retirarSoporte(centro, r.id)).ok).toBe(true);
    expect(await sql`select id from soportes where id = ${r.id}`).toHaveLength(0);
    const tarde = await subir(centro, CENTRO, { concepto: "Otra" });
    await sql`update soportes set cargado_en = now() - interval '30 seconds' where id = ${tarde.id}`;
    expect(await retirarSoporte(centro, tarde.id)).toMatchObject({ ok: false, codigo: "CC011" });
    await sql`delete from soportes where id = ${tarde.id}`;
  });

  it("con el modelo grabado, la foto llega con los campos «Sugerido» y sus validaciones, y no se decide sin una persona (hecho cuando 10)", async () => {
    const r = await subir(centro, CENTRO, { caja_menor: true }, foto("recibo-caja-menor-centro"), modeloGrabado());
    expect(r.leidos).toBeGreaterThanOrEqual(4);
    ids.papeleria = r.id;
    const fila = await soporte(r.id);
    expect(fila.origenes).toMatchObject({ proveedor_identificacion: "foto", fecha: "foto", valor: "foto", caja_menor: "persona" });
    expect(fila.origenes.numero).toBeUndefined(); // lo que no pudo leer queda vacío
    const [validacion] = await sql<{ validacion: { validaciones: { regla: string; estado: string }[]; confianza: Record<string, string> } }[]>`select validacion from soportes where id = ${r.id}`;
    expect(validacion?.validacion.validaciones.filter((v) => v.estado === "problema")).toEqual([]);
    expect(validacion?.validacion.confianza.proveedor_identificacion).toBe("alta");
    // Lo «Sugerido» no se aprueba sin una persona.
    const sinConfirmar = await decidirSoporte(contador, { id: r.id, tratamiento: "nota_contabilidad", cuenta: "519530", noDeducible: false });
    expect(sinConfirmar).toMatchObject({ ok: false });
    // La colaboradora no decide el tratamiento.
    const { data: datos } = await contador.from("soportes").select("datos").eq("id", r.id).single();
    expect((await completarSoporte(contador, { id: r.id, sede: null, datos: datos?.datos as Record<string, string>, confirmados: ["proveedor_identificacion", "proveedor_nombre", "fecha", "valor", "concepto", "forma_pago", "subtotal", "iva"] })).ok).toBe(true);
    expect(Object.values((await soporte(r.id)).origenes)).not.toContain("foto");
    expect((await decidirSoporte(centro, { id: r.id, tratamiento: "nota_contabilidad", cuenta: "519530", noDeducible: false })).ok).toBe(false);
    expect(await decidirSoporte(contador, { id: r.id, tratamiento: "nota_contabilidad", cuenta: "519530", noDeducible: false })).toMatchObject({ ok: true, estado: "listo" });
  });

  it("con el modelo apagado, el mismo recibo se completa a mano y sigue el mismo camino", async () => {
    const r = await subir(centro, CENTRO, {}, otraFoto(), null);
    expect(r).toMatchObject({ estado: "por_completar", leidos: 0 });
    const completo = await completarSoporte(contador, { id: r.id, sede: null, datos: { proveedor_nombre: "Domicilios del Centro", fecha: "2026-10-09", valor: "450000", concepto: "Mensajería", caja_menor: true }, confirmados: [] });
    expect(completo).toMatchObject({ ok: true, estado: "por_decidir" });
    expect(await decidirSoporte(contador, { id: r.id, tratamiento: "nota_contabilidad", cuenta: "519530", noDeducible: true })).toMatchObject({ ok: true, estado: "listo" });
    expect(await decidirSoporte(contador, { id: ids.ferreteria ?? "", tratamiento: "nota_contabilidad", cuenta: "519530", noDeducible: false })).toMatchObject({ ok: true });
  });

  it("una foto con CUFE es factura electrónica: no es un soporte", async () => {
    const r = await subir(cable, CABLE, {}, foto("factura-con-cufe"), modeloGrabado());
    expect(r.estado).toBe("es_factura");
    expect((await decidirSoporte(contador, { id: r.id, tratamiento: "a_mano", cuenta: "", noDeducible: false })).ok).toBe(false);
  });

  it("el tratamiento: los cuatro hacen lo que dicen y la regla del proveedor lo propone la segunda vez (hecho cuando 11)", async () => {
    // Documento soporte: el técnico de Cable, no obligado a facturar.
    const uno = await subir(cable, CABLE, { proveedor_identificacion: "79456123", proveedor_nombre: "Jorge Enrique Quintero Ruiz", fecha: "2026-10-06", valor: "18000000", concepto: "Mantenimiento de la campana extractora" });
    expect(await decidirSoporte(contador, { id: uno.id, tratamiento: "documento_soporte", cuenta: "514525", noDeducible: false })).toMatchObject({ ok: true, estado: "listo" });
    const [regla] = await sql<{ condicion: Record<string, string>; resultado: Record<string, string> }[]>`select condicion, resultado from reglas where empresa_id = ${empresa} and activa and condicion ->> 'proveedor_soporte' = '79456123'`;
    expect(regla?.resultado).toMatchObject({ tratamiento: "documento_soporte", cuenta: "514525" });
    ids.ds1 = uno.id;
    // El segundo del mismo proveedor: nadie lo decide; «Procesar» le aplica la regla.
    const dos = await subir(cable, CABLE, { proveedor_identificacion: "79456123", proveedor_nombre: "Jorge Enrique Quintero Ruiz", fecha: "2026-10-08", valor: "6000000", concepto: "Cambio de filtro" });
    ids.ds2 = dos.id;
    // Pedir la factura: no sale nada; queda en espera con su recordatorio.
    const tres = await subir(cable, CABLE, { proveedor_identificacion: "900100012", proveedor_nombre: "Empaques Andinos S.A.S.", fecha: "2026-10-09", valor: "5000000", concepto: "Cajas sin factura" });
    expect(await decidirSoporte(contador, { id: tres.id, tratamiento: "pedir_factura", cuenta: "", noDeducible: false })).toMatchObject({ ok: true, estado: "esperando_factura" });
    const [pedida] = await sql<{ pedida_en: string; recordar_en: string }[]>`select pedida_en::text, recordar_en::text from soportes where id = ${tres.id}`;
    expect(pedida?.recordar_en).not.toBe(pedida?.pedida_en);
    // Lo registro yo: no sale nada; se marca hecho.
    const cuatro = await subir(cable, CABLE, { proveedor_nombre: "Plaza de mercado", fecha: "2026-10-10", valor: "3200000", concepto: "Hierbas" });
    expect(await decidirSoporte(contador, { id: cuatro.id, tratamiento: "a_mano", cuenta: "", noDeducible: false })).toMatchObject({ ok: true, estado: "a_mano" });
    expect((await marcarHechoAMano(contador, cuatro.id)).ok).toBe(true);
    expect((await soporte(cuatro.id)).estado).toBe("hecho");
    // Uno de Centro de la semana en curso: no se propone todavía.
    const enCurso = await subir(centro, CENTRO, { proveedor_identificacion: "900555123", proveedor_nombre: "Papelería El Lápiz", fecha: "2026-11-09", valor: "990000", concepto: "Marcadores", caja_menor: true });
    expect(await decidirSoporte(contador, { id: enCurso.id, tratamiento: "nota_contabilidad", cuenta: "519530", noDeducible: false })).toMatchObject({ ok: true });
    ids.enCurso = enCurso.id;
  });

  it("Procesar da un documento soporte por proveedor y semana y una NC de caja menor por sede y semana, que cuadran (hecho cuando 4)", async () => {
    const procesado = await procesarModulo(contador, "compras", {}, { hoy: HOY });
    expect(procesado.ok).toBe(true);
    const docs = await sql<{ id: string; llave_origen: string; tipo_documento: string; sede_id: string; tercero: string; fecha: string; total: string; lineas: number; debitos: string; creditos: string }[]>`
      select d.id, d.llave_origen, d.tipo_documento, d.sede_id, d.tercero, d.fecha::text, d.total_centavos::text as total,
             (select count(*)::int from lineas l where l.documento_id = d.id) as lineas,
             (select sum(debito_centavos)::text from lineas l where l.documento_id = d.id) as debitos,
             (select sum(credito_centavos)::text from lineas l where l.documento_id = d.id) as creditos
      from documentos d where d.empresa_id = ${empresa} and d.llave_origen like 'soportes:%' order by d.tipo_documento`;
    expect(docs.map((d) => [d.tipo_documento, d.sede_id, d.fecha])).toEqual([["CC", CENTRO, "2026-10-11"], ["DS", CABLE, "2026-10-11"]]);
    const [nc, ds] = docs;
    // Tres recibos de caja menor de Centro: tres asientos (seis líneas) que cuadran.
    expect(nc).toMatchObject({ lineas: 6, total: String(2380000 + 1250000 + 450000) });
    expect(nc?.debitos).toBe(nc?.creditos);
    // Dos compras al no obligado: dos renglones y el proveedor.
    expect(ds).toMatchObject({ tercero: "79456123", lineas: 3, total: "24000000" });
    expect(ds?.debitos).toBe(ds?.creditos);
    expect((await soporte(ids.ds2 ?? "")).tratamiento_origen).toBe("regla");
    expect((await soporte(ids.ds1 ?? "")).estado).toBe("en_documento");
    expect((await soporte(ids.enCurso ?? "")).estado).toBe("listo");
    ids.nc = nc?.id ?? "";
    ids.ds = ds?.id ?? "";
    // Procesar otra vez no duplica.
    expect((await procesarModulo(contador, "compras", {}, { hoy: HOY })).ok).toBe(true);
    const [cuantos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and llave_origen like 'soportes:%'`;
    expect(cuantos?.n).toBe(2);
  });

  it("un soporte que llega después de propuesta su semana va a la siguiente, con «llegó tarde»", async () => {
    const tarde = await subir(centro, CENTRO, { proveedor_identificacion: "900555124", proveedor_nombre: "Ferretería La Tuerca", fecha: "2026-10-08", valor: "800000", concepto: "Silicona", caja_menor: true });
    expect(await decidirSoporte(contador, { id: tarde.id, tratamiento: "nota_contabilidad", cuenta: "519530", noDeducible: false })).toMatchObject({ ok: true });
    expect((await procesarModulo(contador, "compras", {}, { hoy: HOY })).ok).toBe(true);
    const fila = await soporte(tarde.id);
    expect(fila).toMatchObject({ estado: "en_documento", tarde: true });
    expect(fila.llave_documento).toContain("2026-10-12");
  });

  it("con el cupo en 99, la NC sale y el documento soporte queda por enviar; luego sale una sola vez (hecho cuando 5)", async () => {
    await fijarUsados(99);
    expect((await aprobar(contador, [ids.nc ?? ""])).aprobados).toEqual([ids.nc]);
    const ds = await aprobar(contador, [ids.ds ?? ""]);
    expect(ds.aprobados).toEqual([]);
    expect(ds.fallidos[0]?.motivo).toMatch(/cupo/i);
    const envio = await enviarPendientes(contador, conector, SIN_ESPERA);
    expect(envio, JSON.stringify(envio)).toMatchObject({ confirmados: 1 });
    const estado = async (id: string) => (await sql<{ estado: string; prefijo: string; numero: string; tipo_documento: string }[]>`select estado, prefijo, numero::text, tipo_documento from documentos where id = ${id}`)[0];
    expect((await estado(ids.nc ?? ""))?.estado).toBe("confirmado");
    expect((await estado(ids.ds ?? ""))?.estado).toBe("aprobado");
    // Con cupo otra vez, el documento soporte sale por crearCompra con su tipo, una sola vez.
    await fijarUsados(10);
    const otra = await enviarPendientes(contador, conector, SIN_ESPERA);
    expect(otra, JSON.stringify(otra)).toMatchObject({ confirmados: 1 });
    const doc = await estado(ids.ds ?? "");
    expect(doc?.estado).toBe("confirmado");
    const [enDoble] = await sql<{ n: number; tipo: string }[]>`select count(*)::int as n, max(tipo_documento) as tipo from doble_wo.documentos where prefijo_externo = 'PLT-DS' and numero_externo = ${doc?.numero ?? ""}`;
    expect(enDoble).toEqual({ n: 1, tipo: "DS" });
    const nc = await estado(ids.nc ?? "");
    expect(await enElDobleDe(sql, { prefijo: nc?.prefijo ?? null, tipo_documento: nc?.tipo_documento ?? "", numero: nc?.numero ?? null })).toBe(1);
  });

  it("un soporte del buzón queda por completar, sin sede, y el contador lo completa (hecho cuando 3)", async () => {
    const contenido = JSON.stringify({ origen: "buzon", remitente: "cobros@fumigaciones.test", asunto: "Cuenta de cobro fumigación octubre", archivo: "cuenta.pdf", mime: "application/pdf", clase: "pdf", base64: Buffer.from("%PDF-1.4 prueba").toString("base64"), texto: "" });
    await sql`insert into fuentes (empresa_id, sede_id, modulo, periodo, tipo, nombre, formato, contenido, huella, ocurrencia, estado)
              values (${empresa}, null, 'compras', '2026-10', 'soporte_buzon', 'cuenta.pdf · cobros@fumigaciones.test', 'json', ${contenido}, encode(sha256(convert_to(${contenido}, 'UTF8')), 'hex'), 1, 'pendiente')`;
    const r = await soportesDelBuzon(contador);
    expect(r).toMatchObject({ ok: true, nuevos: 1 });
    const [nuevo] = await sql<{ id: string; estado: string; sede_id: string | null; datos: Record<string, unknown> }[]>`select id, estado, sede_id, datos from soportes where empresa_id = ${empresa} and origen = 'buzon'`;
    expect(nuevo).toMatchObject({ estado: "por_completar", sede_id: null });
    // La colaboradora no lo ve: no tiene sede.
    const { data: ajeno } = await centro.from("soportes").select("id").eq("id", nuevo?.id ?? "");
    expect(ajeno).toEqual([]);
    const completo = await completarSoporte(contador, { id: nuevo?.id ?? "", sede: CABLE, datos: { proveedor_nombre: "Fumigaciones del Eje", proveedor_identificacion: "1053777888", fecha: "2026-10-15", valor: "15000000", concepto: "Fumigación de octubre" }, confirmados: [] });
    expect(completo).toMatchObject({ ok: true, estado: "por_decidir" });
    expect((await soporte(nuevo?.id ?? "")).sede_id).toBe(CABLE);
    // Leer otra vez no lo duplica.
    expect(await soportesDelBuzon(contador)).toMatchObject({ ok: true, nuevos: 0 });
  });
});
