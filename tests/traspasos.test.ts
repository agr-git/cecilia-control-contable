// R11 · N5 y N6 contra la base de pruebas (arquitectura-de-datos.md, sección 3): devolver y pasar entre personas,
// con motivo, y las preguntas con destinatario. Cada traspaso se comprueba de los dos lados.
// Necesita la base recién sembrada y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/traspasos.test.ts
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargarSoporteDeSede, completarSoporte } from "../lib/soportes/servicio";
import { abrirBase, type Base } from "../scripts/_base";
import { limpiarDesde } from "./_limpieza";
import { EMPRESA, MES, codigoDe, entrar, idDe, rpc, sedeDe } from "./_sesion";

const conBase = process.env.ENTORNO === "pruebas";
const HOY = "2026-11-10";

type Fila = { tipo: string; objeto: string; objeto_id: string; detalle: Record<string, unknown> };

describe.skipIf(!conBase)("traspasos y preguntas (R11: N5, N6)", { timeout: 180_000 }, () => {
  let sql: Base;
  let inicio = "";
  let recibo = "";
  let reciboDistinto = "";
  let documento = "";

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [ahora] = await sql<{ t: string }[]>`select now()::text as t`;
    inicio = ahora?.t ?? "";
    // Un recibo de caja menor de Luz Dary sin proveedor ni valor: queda «por completar».
    const luz = await entrar("circunvalar");
    const r = await cargarSoporteDeSede(luz, {
      sede: sedeDe("Circunvalar"), datos: { fecha: "2026-11-05", concepto: "Gaseosas para el turno", caja_menor: true }, modelo: null,
      imagenes: [{ mime: "image/jpeg", base64: Buffer.from(`foto ${randomUUID()}`).toString("base64") }],
    });
    if (!r.ok) throw new Error(r.mensaje);
    recibo = r.id;
    // Las frutas de Cable que Brayan confirmó distintas (R3).
    reciboDistinto = String(MES.tablas.recibos_bien.find((x) => x.como === "distinto")?.id ?? "");
    // Un documento de Cable que cargó Brayan (operativo: no lleva líneas), para preguntarle.
    const [fuente] = await sql<{ id: string }[]>`select id from fuentes where empresa_id = ${EMPRESA} and sede_id = ${sedeDe("Cable")} and cargada_por = ${idDe("cable")} limit 1`;
    const [doc] = await sql<{ id: string }[]>`
      insert into documentos (empresa_id, sede_id, modulo, periodo, fecha, clase, tipo_documento, llave_origen, fuente_id, total_centavos, creado_por)
      values (${EMPRESA}, ${sedeDe("Cable")}, 'inventarios', '2026-10', '2026-10-30', 'operativo', 'CONTEO', ${`prueba-r11:${randomUUID()}`}, ${fuente?.id ?? null}, 0, ${idDe("contador")})
      returning id`;
    documento = doc?.id ?? "";
  });

  afterAll(async () => {
    if (!sql) return;
    try {
      await sql`delete from traspasos where empresa_id = ${EMPRESA} and creado_en >= ${inicio}::timestamptz`;
      await limpiarDesde(sql, EMPRESA, inicio);
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  it("la auxiliar devuelve el recibo de Luz Dary con motivo; Luz Dary lo lee con el nombre de Natalia y Brayan no lo ve", async () => {
    const natalia = await entrar("auxiliar");
    const id = await rpc<string>(natalia, "traspaso_devolver_a_la_sede", { p_objeto: "soporte", p_id: recibo, p_motivo: "valor_ilegible", p_nota: "" });
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    const luz = await entrar("circunvalar");
    const falta = await rpc<Fila[]>(luz, "te_falta_hoy", { p_hoy: HOY });
    const devuelto = falta.find((f) => f.tipo === "traspaso" && f.objeto_id === recibo);
    expect(devuelto?.detalle).toMatchObject({ motivo: "valor_ilegible", de_nombre: "Natalia Restrepo", tipo: "devolver_a_la_sede" });
    const brayan = await entrar("cable");
    const { data } = await brayan.from("traspasos").select("id").eq("objeto_id", recibo);
    expect(data ?? []).toEqual([]);
    // Del lado de Natalia: espera a la sede.
    const espera = await rpc<Fila[]>(natalia, "esperando_a_otros");
    expect(espera.find((f) => f.objeto_id === recibo)?.detalle).toMatchObject({ para_nombre: "Luz Dary Henao" });
  });

  it("dos traspasos abiertos sobre lo mismo fallan con CC020", async () => {
    expect(await codigoDe(await entrar("contador"), "traspaso_devolver_a_la_sede", { p_objeto: "soporte", p_id: recibo, p_motivo: "otro", p_nota: "" })).toBe("CC020");
  });

  it("Luz Dary completa el soporte y el traspaso queda resuelto solo", async () => {
    const luz = await entrar("circunvalar");
    const r = await completarSoporte(luz, {
      id: recibo, sede: null, confirmados: [],
      datos: { proveedor_nombre: "Tienda La Esquina", fecha: "2026-11-05", valor: "1200000", concepto: "Gaseosas para el turno", caja_menor: true },
    });
    expect(r).toMatchObject({ ok: true });
    const [t] = await sql<{ estado: string; resuelto_por: string; resuelto_como: string }[]>`select estado, resuelto_por, resuelto_como from traspasos where objeto_id = ${recibo}`;
    expect(t).toEqual({ estado: "resuelto", resuelto_por: idDe("circunvalar"), resuelto_como: "completado" });
    const falta = await rpc<Fila[]>(luz, "te_falta_hoy", { p_hoy: HOY });
    expect(falta.some((f) => f.objeto_id === recibo)).toBe(false);
  });

  it("la auxiliar pasa las frutas al contador con nota; sin nota falla; el contador se lo devuelve", async () => {
    const natalia = await entrar("auxiliar");
    expect(await codigoDe(natalia, "traspaso_pasar_al_contador", { p_objeto: "recibo", p_id: reciboDistinto, p_nota: "" })).toBe("CC019");
    const id = await rpc<string>(natalia, "traspaso_pasar_al_contador", { p_objeto: "recibo", p_id: reciboDistinto, p_nota: "Seis aguacates menos: ¿se pide nota crédito?" });
    const hernan = await entrar("contador");
    const toca = await rpc<Fila[]>(hernan, "te_toca_a_ti");
    expect(toca.find((f) => f.tipo === "traspaso" && f.objeto_id === reciboDistinto)?.detalle).toMatchObject({ de_nombre: "Natalia Restrepo" });
    // Del lado de la sede: Brayan ve que lo tiene el contador.
    const brayan = await entrar("cable");
    const { data } = await brayan.from("traspasos").select("tipo, para_rol").eq("objeto_id", reciboDistinto).eq("estado", "abierto");
    expect(data).toEqual([{ tipo: "pasar_al_contador", para_rol: "contador" }]);
    const vuelta = await rpc<string>(hernan, "traspaso_devolver_a_la_auxiliar", { p_traspaso: id, p_nota: "Pide la nota crédito al proveedor" });
    const tocaANatalia = await rpc<Fila[]>(natalia, "te_toca_a_ti");
    expect(tocaANatalia.find((f) => f.tipo === "traspaso" && f.objeto_id === reciboDistinto)?.detalle).toMatchObject({ tipo: "devolver_a_la_auxiliar" });
    expect(await codigoDe(natalia, "traspaso_resolver", { p_traspaso: vuelta, p_como: "nota crédito pedida" })).toBeNull();
  });

  it("el colaborador no puede devolver ni pasar", async () => {
    const brayan = await entrar("cable");
    expect(await codigoDe(brayan, "traspaso_devolver_a_la_sede", { p_objeto: "recibo", p_id: reciboDistinto, p_motivo: "otro", p_nota: "" })).toBe("42501");
    expect(await codigoDe(brayan, "traspaso_pasar_al_contador", { p_objeto: "recibo", p_id: reciboDistinto, p_nota: "No sé qué hacer" })).toBe("42501");
  });

  it("nada de esto cambia el estado de un documento ni lo deja entrar a la cola; la bitácora dice de quién a quién", async () => {
    const natalia = await entrar("auxiliar");
    await rpc(natalia, "traspaso_pasar_al_contador", { p_objeto: "documento", p_id: documento, p_nota: "El conteo de la bodega no cuadra" });
    const [doc] = await sql<{ estado: string }[]>`select estado from documentos where id = ${documento}`;
    expect(doc?.estado).toBe("en_revision");
    const [cola] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where documento_id = ${documento}`;
    expect(cola?.n).toBe(0);
    const filas = await sql<{ accion: string; detalle: Record<string, string> }[]>`
      select accion, detalle from bitacora where empresa_id = ${EMPRESA} and accion like 'traspaso.%' and creado_en >= ${inicio}::timestamptz order by creado_en`;
    const devolver = filas.find((f) => f.accion === "traspaso.devolver_a_la_sede");
    expect(devolver?.detalle).toMatchObject({ de: "Natalia Restrepo", para: "Luz Dary Henao", motivo: "valor_ilegible" });
    expect(filas.some((f) => f.accion === "traspaso.resolver")).toBe(true);
    // La nota no va a la bitácora.
    expect(JSON.stringify(filas).includes("aguacates")).toBe(false);
  });

  it("el contador le pregunta a Brayan; Brayan la ve sin responder; al responder deja de estarlo; Luz Dary no la ve", async () => {
    const hernan = await entrar("contador");
    const { error } = await hernan.from("comentarios").insert({ empresa_id: EMPRESA, documento_id: documento, autor: idDe("contador"), para: idDe("cable"), texto: "¿La bodega tenía el candado puesto el 30?" });
    expect(error).toBeNull();
    const brayan = await entrar("cable");
    expect((await rpc<Fila[]>(brayan, "te_falta_hoy", { p_hoy: HOY })).some((f) => f.tipo === "pregunta" && f.objeto_id === documento)).toBe(true);
    expect((await rpc<Fila[]>(hernan, "esperando_a_otros")).some((f) => f.tipo === "pregunta_sin_respuesta" && f.objeto_id === documento)).toBe(true);
    const luz = await entrar("circunvalar");
    const { data: ajenos } = await luz.from("comentarios").select("id").eq("documento_id", documento);
    expect(ajenos ?? []).toEqual([]);
    const { error: e2 } = await brayan.from("comentarios").insert({ empresa_id: EMPRESA, documento_id: documento, autor: idDe("cable"), texto: "Sí, estaba puesto." });
    expect(e2).toBeNull();
    expect((await rpc<Fila[]>(brayan, "te_falta_hoy", { p_hoy: HOY })).some((f) => f.tipo === "pregunta")).toBe(false);
    expect((await rpc<Fila[]>(hernan, "esperando_a_otros")).some((f) => f.tipo === "pregunta_sin_respuesta")).toBe(false);
  });

  it("una pregunta para alguien que no ve el documento falla", async () => {
    const hernan = await entrar("contador");
    const { error } = await hernan.from("comentarios").insert({ empresa_id: EMPRESA, documento_id: documento, autor: idDe("contador"), para: idDe("circunvalar"), texto: "¿Esto es tuyo?" });
    expect(error?.code).toBe("42501");
  });
});
