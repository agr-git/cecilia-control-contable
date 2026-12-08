// R1 contra la base de pruebas: el contador del tope de World Office (prohibición 11). Cuenta por mes en hora de
// Bogotá, frena la cola sin cupo (por la función del ciclo y por un insert directo), lo devuelto devuelve su cupo,
// un sin confirmar que World Office no tenía también, y el doble responde MAXIMO_ALCANZADO en la escritura 101.
// Además, el reenvío de un documento contable sin confirmar no duplica, con la marca en el concepto.
// Necesita la base recién sembrada y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/tope.test.ts
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { almacenDeSupabase } from "../app/api/doble-wo/_doble/almacen-supabase";
import { atender } from "../app/api/doble-wo/_doble/servidor";
import { crearConector, type Conector } from "../conector-wo/cliente";
import { procesarModulo } from "../lib/procesar";
import { aprobar, enviarPendientes } from "../nucleo/ciclo";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { leerYProcesarCompras } from "./_compras";
import { conteosDeLaEmpresa, enElDobleDe, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";
const TOKEN = `token-de-prueba-${randomUUID()}`;
const SIN_ESPERA = { esperaBaseMs: 0 };

describe.skipIf(!conBase)("el tope de 100 documentos al mes (R1)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const CENTRO = String(mes.tablas.sedes.find((s) => s.nombre === "Centro")?.id ?? "");

  let sql: Base;
  let contador: SupabaseClient;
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
  const usados = async (): Promise<number> => {
    const [fila] = await sql<{ usados: number }[]>`select coalesce((select usados from tope_wo where empresa_id = ${empresa} and periodo = periodo_de(now())), 0)::int as usados`;
    return fila?.usados ?? -1;
  };
  const fijarUsados = async (n: number): Promise<void> => {
    await sql`insert into tope_wo (empresa_id, periodo, usados, limite) values (${empresa}, periodo_de(now()), ${n}, 100)
              on conflict (empresa_id, periodo) do update set usados = ${n}`;
  };
  const porRevisar = async (filtro: { tercero?: string; tipo?: string; modulo?: string } = {}): Promise<string> => {
    const [doc] = await sql<{ id: string }[]>`
      select id from documentos where empresa_id = ${empresa} and sede_id = ${CENTRO} and estado = 'en_revision'
        and modulo = ${filtro.modulo ?? "egresos"} and tipo_documento = ${filtro.tipo ?? "CE"} and not sugerido
        and (${filtro.tercero ?? null}::text is null or tercero = ${filtro.tercero ?? null})
      order by fecha, id limit 1`;
    if (!doc) throw new Error("No quedan documentos por revisar con ese filtro");
    return doc.id;
  };
  const estadoDe = async (id: string) => {
    const [doc] = await sql<{ estado: string; prefijo: string | null; numero: string | null; tipo_documento: string }[]>`select estado, prefijo, numero::text, tipo_documento from documentos where id = ${id}`;
    if (!doc) throw new Error(`No existe el documento ${id}`);
    return doc;
  };

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Esta prueba parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteosDeLaEmpresa(sql, empresa);
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    contador = await entrar("contador@cecilia.test");
    const almacen = almacenDeSupabase();
    conector = crearConector({
      variables: { WO_API_BASE_URL: "http://doble.test/api/doble-wo", WO_API_TOKEN: TOKEN },
      tiempoMs: 3_000,
      registrar: () => undefined,
      fetch: (entrada, init) => {
        const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.toString() : entrada.url;
        return new Promise<Response>((resolver, rechazar) => {
          init?.signal?.addEventListener("abort", () => rechazar(new DOMException("La petición se abortó", "AbortError")));
          atender(new Request(url, { ...init, signal: null }), almacen, TOKEN).then(resolver, rechazar);
        });
      },
    });
    // R2: las compras se leen de World Office; desde entonces lo que gasta cupo son los egresos (las compras sin
    // cambios quedan revisadas sin salir).
    expect((await leerYProcesarCompras(contador)).ok).toBe(true);
    expect((await procesarModulo(contador, "egresos")).ok).toBe(true);
  }, 240_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      await sql`delete from doble_wo.fallas`;
      await limpiarDesde(sql, empresa, inicio);
      if (inicio) expect(await conteosDeLaEmpresa(sql, empresa)).toEqual(antes);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  it("el mes se calcula en hora de Bogotá: el 31 de octubre a las 11 p. m. todavía es octubre", async () => {
    const [octubre] = await sql<{ periodo: string }[]>`select tope_descontar(${empresa}, '2026-11-01T04:00:00Z'::timestamptz) as periodo`;
    const [noviembre] = await sql<{ periodo: string }[]>`select tope_descontar(${empresa}, '2026-11-01T05:00:00Z'::timestamptz) as periodo`;
    expect(octubre?.periodo).toBe("2026-10");
    expect(noviembre?.periodo).toBe("2026-11");
    const filas = await sql<{ periodo: string; usados: number; limite: number }[]>`select periodo, usados, limite from tope_wo where empresa_id = ${empresa} and periodo = '2026-10'`;
    expect(filas).toEqual([{ periodo: "2026-10", usados: 1, limite: 100 }]);
    // El límite es un parámetro con vigencia: empieza en 100.
    const [limite] = await sql<{ n: number }[]>`select tope_limite(${empresa}, now()) as n`;
    expect(limite?.n).toBe(100);
    await sql`delete from tope_wo where empresa_id = ${empresa} and periodo = '2026-10'`;
    await sql`update tope_wo set usados = greatest(usados - 1, 0) where empresa_id = ${empresa} and periodo = '2026-11'`;
  });

  it("con 99 usados, el envío 100 sale y el 101 no: queda aprobado, con el motivo, y la cuenta llega a 100", async () => {
    await fijarUsados(99);
    const uno = await porRevisar();
    const lote = await aprobar(contador, [uno]);
    expect(lote.aprobados).toEqual([uno]);
    expect(await usados()).toBe(100);
    const dos = await porRevisar();
    const segundo = await aprobar(contador, [dos]);
    // Se aprueba, pero no entra a la cola: la base lo frena con CC012.
    expect(segundo.aprobados).toEqual([]);
    expect(segundo.fallidos[0]?.motivo).toMatch(/Se acabó el cupo de documentos de World Office de este mes/);
    expect((await estadoDe(dos)).estado).toBe("aprobado");
    const envio = await enviarPendientes(contador, conector, SIN_ESPERA);
    expect(envio.confirmados).toBe(1);
    expect(envio.avisos.join(" ")).toMatch(/cupo/);
    expect((await estadoDe(uno)).estado).toBe("confirmado");
    expect((await estadoDe(dos)).estado).toBe("aprobado");
    expect(await usados()).toBe(100);
    // Tampoco entra por un insert directo en la cola, con cualquier conexión: el disparador está junto a la puerta 5.
    await expect(sql`insert into cola_salida (empresa_id, documento_id, version, intento, cuerpo) select empresa_id, id, version, 1, '{}'::jsonb from documentos where id = ${dos}`).rejects.toMatchObject({ code: "CC012" });
    // Ni por la API con la sesión del contador.
    const { error } = await contador.from("cola_salida").insert({ empresa_id: empresa, documento_id: dos, version: 1, intento: 1, cuerpo: {} });
    expect(error).not.toBeNull();
    // Con cupo otra vez (el mes siguiente, aquí a mano), sale.
    await fijarUsados(10);
    expect((await enviarPendientes(contador, conector, SIN_ESPERA)).confirmados).toBe(1);
    expect(await usados()).toBe(11);
  }, 120_000);

  it("un documento devuelto por World Office devuelve su cupo", async () => {
    await fijarUsados(20);
    // Un egreso de un proveedor cuyo id de World Office la plataforma no tiene en su espejo: sale con 0 y World
    // Office lo devuelve con TERCERO_ERRADO (desde R2 el doble conoce a todos los proveedores que causó).
    const id = await porRevisar();
    const [doc] = await sql<{ tercero: string }[]>`select tercero from documentos where id = ${id}`;
    const [espejo] = await sql<{ id_wo: string }[]>`select id_wo::text from catalogo_wo where empresa_id = ${empresa} and tipo = 'tercero' and codigo = ${doc?.tercero ?? ""}`;
    await sql`update catalogo_wo set id_wo = null where empresa_id = ${empresa} and tipo = 'tercero' and codigo = ${doc?.tercero ?? ""}`;
    try {
      expect((await aprobar(contador, [id])).aprobados).toEqual([id]);
    } finally {
      await sql`update catalogo_wo set id_wo = ${espejo?.id_wo ?? null} where empresa_id = ${empresa} and tipo = 'tercero' and codigo = ${doc?.tercero ?? ""}`;
    }
    expect(await usados()).toBe(21);
    expect(await enviarPendientes(contador, conector, SIN_ESPERA)).toMatchObject({ devueltos: 1 });
    expect((await estadoDe(id)).estado).toBe("rechazado");
    expect(await usados()).toBe(20);
  }, 120_000);

  it("tiempo agotado con el documento contable guardado: la búsqueda por la marca lo encuentra, no se reenvía y cuenta una vez", async () => {
    await fijarUsados(30);
    const id = await porRevisar({ modulo: "egresos", tipo: "CE" });
    expect((await aprobar(contador, [id])).aprobados).toEqual([id]);
    await sql`insert into doble_wo.fallas (tipo, guardar, demora_ms, en) values ('tiempo_agotado', true, 6000, 'crear')`;
    expect(await enviarPendientes(contador, conector, SIN_ESPERA)).toMatchObject({ inciertos: 1 });
    expect(await enElDobleDe(sql, await estadoDe(id))).toBe(1);
    expect(await enviarPendientes(contador, conector, SIN_ESPERA)).toMatchObject({ verificados: 1, reencolados: 0 });
    expect((await estadoDe(id)).estado).toBe("confirmado");
    expect(await enElDobleDe(sql, await estadoDe(id))).toBe(1);
    const [cola] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where documento_id = ${id}`;
    expect(cola?.n).toBe(1);
    expect(await usados()).toBe(31);
  }, 120_000);

  it("un sin confirmar que World Office no tenía devuelve su cupo, y el reenvío lo descuenta otra vez: cuenta una sola vez", async () => {
    await fijarUsados(40);
    const id = await porRevisar({ modulo: "egresos", tipo: "CE" });
    expect((await aprobar(contador, [id])).aprobados).toEqual([id]);
    await sql`insert into doble_wo.fallas (tipo, guardar, demora_ms, en) values ('tiempo_agotado', false, 6000, 'crear')`;
    expect(await enviarPendientes(contador, conector, SIN_ESPERA)).toMatchObject({ inciertos: 1 });
    expect(await usados()).toBe(41);
    expect(await enviarPendientes(contador, conector, SIN_ESPERA)).toMatchObject({ reencolados: 1, confirmados: 1 });
    expect(await enElDobleDe(sql, await estadoDe(id))).toBe(1);
    expect(await usados()).toBe(41);
  }, 120_000);

  it("el doble lleva su propio contador y responde MAXIMO_ALCANZADO a la escritura 101: no es una falla de red", async () => {
    await fijarUsados(50);
    await sql`insert into doble_wo.escrituras (id_empresa) select 1 from generate_series(1, 100 - (select count(*)::int from doble_wo.escrituras where periodo_de(creada_en) = periodo_de(now())))`;
    const id = await porRevisar();
    expect((await aprobar(contador, [id])).aprobados).toEqual([id]);
    const envio = await enviarPendientes(contador, conector, SIN_ESPERA);
    expect(envio).toMatchObject({ confirmados: 0, inciertos: 0, devueltos: 0, sinCupo: 1 });
    expect(envio.avisos.join(" ")).toMatch(/Se acabó el cupo de documentos de World Office de este mes/);
    // Sigue por enviar, con su código; no cuenta como sin confirmar.
    expect((await estadoDe(id)).estado).toBe("en_cola");
    const [fila] = await sql<{ estado: string; codigo_error: string }[]>`select estado, codigo_error from cola_salida where documento_id = ${id}`;
    expect(fila).toEqual({ estado: "pendiente", codigo_error: "MAXIMO_ALCANZADO" });
    await sql`delete from doble_wo.escrituras where creada_en >= ${inicio}::timestamptz`;
    // El mes siguiente (aquí, con el contador del doble vacío) sale.
    expect((await enviarPendientes(contador, conector, SIN_ESPERA)).confirmados).toBe(1);
  }, 120_000);
});

// R35, sin base: la proyección del cupo del mes por sede (nucleo/cupo.ts), con los ajustes de inventario agrupados.
// Lo que fija: cada documento que sale cuenta uno; el sobrante por digitar, el gasto bancario y la compra que World
// Office ya causó y nadie cambió no cuentan; con el agrupado, los ajustes del mes sembrado gastan uno por sede y conteo.
describe("R35: la proyección del cupo del mes por sede", async () => {
  const { gastaCupo, proyeccionDelCupo } = await import("../nucleo/cupo");
  const { procesarInventarios, ajustesPorProducto } = await import("../motores/inventarios/motor");
  const { entradaDelMesSembrado } = await import("./_inventarios-sembrado");
  const doc = (sede_id: string, estado: string, tipo_documento: string, datos: Record<string, string> = {}, llave_origen = `x:${Math.random()}`) => ({ sede_id, estado, tipo_documento, llave_origen, explicacion: { datos } });

  it("qué gasta cupo: lo que sale por la API; el sobrante, el gasto bancario y la compra causada sin cambios, no", () => {
    expect(gastaCupo(doc("s", "aprobado", "AI", { ajuste: "faltantes" }))).toBe(true);
    expect(gastaCupo(doc("s", "aprobado", "AI", { ajuste: "sobrantes" }))).toBe(false);
    expect(gastaCupo(doc("s", "aprobado", "AI", { diferencia_milesimas: "-100" }))).toBe(false);
    expect(gastaCupo(doc("s", "en_revision", "NB"))).toBe(false);
    expect(gastaCupo(doc("s", "en_revision", "FC", {}, "wo:123"))).toBe(false);
    expect(gastaCupo(doc("s", "en_revision", "CE", { ya_en_world_office: "CE-9" }))).toBe(false);
    expect(gastaCupo(doc("s", "en_revision", "CC"))).toBe(true);
  });

  it("por sede: lo aprobado por enviar, lo que sigue en revisión y lo por digitar; con lo usado, cuánto quedaría", () => {
    const sedes = [{ id: "c", nombre: "Centro" }, { id: "b", nombre: "Cable" }];
    const documentos = [
      doc("c", "aprobado", "AI", { ajuste: "faltantes" }), doc("c", "aprobado", "AI", { ajuste: "sobrantes" }), doc("c", "en_cola", "CC"),
      doc("b", "en_revision", "AI", { ajuste: "faltantes" }), doc("b", "en_revision", "DS"), doc("b", "confirmado", "CC"), doc("b", "descartado", "CC"),
    ];
    // #48: el CC en la cola ya descontó su cupo (la base lo cuenta al entrar a la cola): está en «Aprobado por enviar»,
    // pero no gasta otra vez. Antes se contaba dos veces.
    const p = proyeccionDelCupo(documentos, sedes, 63, 100);
    expect(p.sedes).toEqual([
      { sede_id: "c", nombre: "Centro", porEnviar: 2, enRevision: 0, porDigitar: 1, gasta: 1 },
      { sede_id: "b", nombre: "Cable", porEnviar: 0, enRevision: 2, porDigitar: 0, gasta: 2 },
    ]);
    expect([p.gasta, p.quedarian, p.alcanza]).toEqual([3, 34, true]);
    expect(p.frase).toBe("Si sale todo lo de este mes, quedan 34 de 100 documentos.");
    const sinCupo = proyeccionDelCupo(documentos, sedes, 98, 100);
    expect([sinCupo.quedarian, sinCupo.alcanza, sinCupo.frase]).toEqual([0, false, "Lo de este mes pide 3 documentos y quedan 2 de 100: faltan 1."]);
  });

  it("#48: aprobar lo que entra a la cola no cambia lo que quedaría: la base ya lo descontó de «Quedan»", () => {
    const sedes = [{ id: "b", nombre: "Cable" }];
    const antes = proyeccionDelCupo([doc("b", "en_revision", "AI", { ajuste: "faltantes" })], sedes, 38, 100);
    // Aprobado, con su fila en la cola: el cupo usado sube a 39 y el documento sigue «aprobado» hasta que sale.
    const aprobado = { ...doc("b", "aprobado", "AI", { ajuste: "faltantes" }), enLaCola: true };
    const despues = proyeccionDelCupo([aprobado], sedes, 39, 100);
    expect(despues.sedes[0]).toMatchObject({ porEnviar: 1, enRevision: 0, gasta: 0 });
    expect([antes.quedarian, despues.quedarian]).toEqual([61, 61]);
    // Aprobado sin fila en la cola (en su ventana para deshacer): todavía no descontó, gasta.
    expect(proyeccionDelCupo([doc("b", "aprobado", "AI", { ajuste: "faltantes" })], sedes, 38, 100).quedarian).toBe(61);
  });

  it("con los ajustes agrupados, el inventario del mes sembrado gasta uno por sede y conteo, no uno por producto", () => {
    const entrada = entradaDelMesSembrado(true);
    const porProducto = ajustesPorProducto(entrada).propuestas.filter((x) => x.tipo_documento === "AI");
    const agrupados = procesarInventarios(entrada).propuestas.filter((x) => x.tipo_documento === "AI");
    const comoDocs = (ps: typeof agrupados) => ps.map((x) => ({ sede_id: x.sede_id, estado: "en_revision", tipo_documento: "AI", llave_origen: x.llave_origen, explicacion: x.explicacion }));
    const sedes = entrada.sedes.map((s) => ({ id: s.id, nombre: s.nombre }));
    expect(proyeccionDelCupo(comoDocs(porProducto), sedes, 0, 100).gasta).toBeGreaterThan(30);
    const agrupado = proyeccionDelCupo(comoDocs(agrupados), sedes, 0, 100);
    expect(agrupado.gasta).toBe(3);
    expect(agrupado.sedes.map((s) => s.gasta)).toEqual([1, 1, 1]);
  });
});
