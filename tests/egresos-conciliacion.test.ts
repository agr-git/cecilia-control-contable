// Criterio de hecho de B4, contra la base de pruebas: egresos y conciliación procesan el mes sembrado, las
// anomalías de los dos módulos salen como excepción, y una propuesta de cada módulo recorre la bandeja y la
// cola hasta quedar confirmada en el servidor doble.
// Cada usuario inicia sesión con la llave pública, como el navegador: todo pasa por la seguridad por fila.
// Necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/egresos-conciliacion.test.ts
// Sin ENTORNO queda saltada, y `pnpm verificar` lo muestra como «skipped».
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { almacenDeSupabase } from "../app/api/doble-wo/_doble/almacen-supabase";
import { atender } from "../app/api/doble-wo/_doble/servidor";
import { crearConector, type Conector } from "../conector-wo/cliente";
import { leerComprasDeWo } from "../lib/compras-wo";
import { procesarModulo } from "../lib/procesar";
import { aprobar, enviarPendientes, resolverExcepcion } from "../nucleo/ciclo";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { conectorAlDoble } from "./_compras";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";
import { FUENTES_QUE_NINGUN_MOTOR_LEE } from "../motores/registro";

const conBase = process.env.ENTORNO === "pruebas";
const TOKEN = `token-de-prueba-${randomUUID()}`;

describe.skipIf(!conBase)("egresos y conciliación sobre el mes sembrado (hecho cuando 2 a 4)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const idDeSede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  const CENTRO = idDeSede("Centro");
  const CABLE = idDeSede("Cable");
  const CIRCUNVALAR = idDeSede("Circunvalar");
  const fuentesDe = (modulo: string) => mes.tablas.fuentes.filter((f) => f.modulo === modulo);
  const pagosSembrados = fuentesDe("egresos").reduce((n, f) => n + String(f.contenido).trim().split("\n").length - 1, 0);

  let sql: Base;
  let contador: SupabaseClient;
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
  const excepcionesDe = (modulo: string) => sql<{ id: string; motivo: string; sede_id: string; detalle: Record<string, string>; siguiente_accion: string; nombre: string }[]>`
    select x.id, x.motivo, x.sede_id, x.detalle, x.siguiente_accion, f.nombre from excepciones x join fuentes f on f.id = x.fuente_id
    where x.empresa_id = ${empresa} and x.modulo = ${modulo} and x.estado = 'abierta' order by x.motivo, f.nombre`;
  const contar = async (modulo: string, tipo: string, estado: string): Promise<number> =>
    (await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and modulo = ${modulo} and tipo_documento = ${tipo} and estado = ${estado}`)[0]?.n ?? -1;
  const estadosDeFuentes = async (modulo: string): Promise<Record<string, string>> =>
    // R25: sin las fuentes que todavía no lee ningún motor (la tarjeta y el crédito, de toda la empresa; motores/registro.ts).
    Object.fromEntries((await sql<{ nombre: string; estado: string }[]>`select nombre, estado from fuentes where empresa_id = ${empresa} and modulo = ${modulo} and not (tipo = any(${FUENTES_QUE_NINGUN_MOTOR_LEE as string[]}))`).map((f) => [f.nombre, f.estado]));

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Esta prueba parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteosDeLaEmpresa(sql, empresa);
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    contador = await entrar("contador@cecilia.test");
    cable = await entrar("cable@cecilia.test");
    const almacen = almacenDeSupabase();
    conector = crearConector({
      variables: { WO_API_BASE_URL: "http://doble.test/api/doble-wo", WO_API_TOKEN: TOKEN },
      tiempoMs: 20_000,
      fetch: async (entrada, init) => atender(new Request(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.toString() : entrada.url, init), almacen, TOKEN),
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

  // R2: las dos facturas de Circunvalar en «Error al crear» no están en World Office, y Circunvalar las pagó.
  const enError = mes.doble.comprasDian.filter((c) => c.estado === "error_al_crear").map((c) => `${c.prefijoExterno}-${c.numeroExterno}`).sort();
  const causadas = mes.doble.comprasDian.filter((c) => c.estado === "causada").length;

  it("egresos cruza contra las facturas de compras: con compras leídas y sin procesar no corre, y lo dice", async () => {
    // Desde R2 las compras se leen de World Office: quedan como fuentes por procesar.
    expect(await leerComprasDeWo(contador, conectorAlDoble(), "2026-10")).toMatchObject({ ok: true, nuevas: causadas });
    const resultado = await procesarModulo(contador, "egresos");
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.mensaje).toMatch(/Compras/);
    expect(Object.values(await estadosDeFuentes("egresos")).every((estado) => estado === "pendiente")).toBe(true);

    // 7 excepciones del motor y 2 del recibo del bien (R3).
    expect(await procesarModulo(contador, "compras")).toMatchObject({ ok: true, propuestas: causadas - 7, excepciones: 9 });
  }, 180_000);

  it("egresos: los pagos sembrados quedan por revisar; el pago sin factura de Cable y los dos de Circunvalar a facturas que World Office no causó salen como excepción", async () => {
    const resultado = await procesarModulo(contador, "egresos");
    expect(resultado).toMatchObject({ ok: true, fuentes: 3, propuestas: pagosSembrados - 3, excepciones: 3 });
    if (resultado.ok) expect(resultado.avisos).toEqual([]);

    const excepciones = await excepcionesDe("egresos");
    expect(excepciones.map((x) => [x.motivo, x.sede_id, x.nombre, x.detalle.referencia]).sort((a, b) => String(a[3]).localeCompare(String(b[3])))).toEqual(
      [["pago_sin_factura", CABLE, "pagos-cable.csv", "LM-9999"], ...enError.map((r) => ["pago_sin_factura", CIRCUNVALAR, "pagos-circunvalar.csv", r])].sort((a, b) => String(a[3]).localeCompare(String(b[3]))),
    );
    for (const x of excepciones) expect(x.siguiente_accion.length).toBeGreaterThan(20);
    expect(await contar("egresos", "CE", "en_revision")).toBe(pagosSembrados - 3);
    // Los archivos con una excepción quedan «con error»; el otro, procesado.
    expect(await estadosDeFuentes("egresos")).toEqual({ "pagos-centro.csv": "procesada", "pagos-cable.csv": "con_error", "pagos-circunvalar.csv": "con_error" });

    // Ningún documento guardado descuadra.
    const descuadrados = await sql<{ id: string }[]>`
      select d.id from documentos d join lineas l on l.documento_id = d.id where d.empresa_id = ${empresa} and d.modulo = 'egresos'
      group by d.id, d.total_centavos having sum(l.debito_centavos) <> sum(l.credito_centavos) or sum(l.debito_centavos) <> d.total_centavos`;
    expect(descuadrados).toEqual([]);
  }, 180_000);

  it("egresos: procesar otra vez una excepción no duplica los egresos ya propuestos", async () => {
    const excepcion = (await excepcionesDe("egresos")).find((x) => x.detalle.referencia === "LM-9999");
    if (!excepcion) throw new Error("Falta la excepción de egresos");
    expect(await resolverExcepcion(contador, excepcion.id)).toEqual({ ok: true });
    const resultado = await procesarModulo(contador, "egresos");
    // El pago sigue sin factura: vuelve a salir, y ningún egreso se propone dos veces.
    expect(resultado).toMatchObject({ ok: true, fuentes: 1, propuestas: 0, excepciones: 1 });
    if (resultado.ok) expect(resultado.avisos).toEqual([]);
    expect(await contar("egresos", "CE", "en_revision")).toBe(pagosSembrados - 3);
    expect((await excepcionesDe("egresos")).map((x) => x.motivo)).toEqual(["pago_sin_factura", "pago_sin_factura", "pago_sin_factura"]);
  }, 180_000);

  it("conciliación: quien no ve egresos no la procesa; el colaborador de Cable recibe el porqué", async () => {
    const resultado = await procesarModulo(cable, "conciliacion");
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.mensaje).toMatch(/Egresos/);
    expect(await contar("conciliacion", "NB", "en_revision")).toBe(0);
  }, 60_000);

  // R6 (decisión 0005, f): conciliación ya no propone gastos bancarios (los causa World Office) y las liquidaciones de
  // datáfono salen en una NC por sede y semana. Antes: 8 gastos bancarios y 61 liquidaciones, una por lote.
  it("conciliación: ningún gasto bancario del extracto; las liquidaciones de datáfono salen por semana, y el depósito con diferencia de Cable sale como excepción", async () => {
    const resultado = await procesarModulo(contador, "conciliacion");
    // Cinco semanas de octubre en cada una de las tres sedes. Circunvalar no cargó extracto: sus liquidaciones se cruzan
    // contra sí mismas y contra sus ventas con tarjeta (del archivo de su punto de venta).
    // Desde R31 y R32 (#46) la siembra trae también el extracto de la tarjeta y la tabla del crédito: dos fuentes más y
    // dos propuestas más, la nota de la tarjeta y la cuota de octubre del crédito.
    expect(resultado).toMatchObject({ ok: true, fuentes: 7, propuestas: 17 });
    if (resultado.ok) {
      expect(resultado.avisos).toEqual([]);
      expect(resultado.notas.join(" ")).toMatch(/líneas del extracto quedaron conciliadas/);
      expect(resultado.notas.join(" ")).toMatch(/Cierre de caja diario/);
    }

    // Las de la tarjeta (R31) y el crédito (R32) se miran aparte (#46); las demás, como en R6.
    const todas = await excepcionesDe("conciliacion");
    const deTarjetaOCredito = (x: { motivo: string }) => x.motivo.startsWith("tarjeta_") || x.motivo.startsWith("credito_");
    expect(todas.filter(deTarjetaOCredito).map((x) => [x.motivo, x.nombre]).sort()).toEqual([
      ["credito_por_revisar", "tabla-credito-CR-4410-0326.csv"],
      ["tarjeta_por_revisar", "extracto-tarjeta-empresarial-octubre.csv"],
      ["tarjeta_sin_factura", "extracto-tarjeta-empresarial-octubre.csv"],
      ["tarjeta_sin_factura", "extracto-tarjeta-empresarial-octubre.csv"],
    ]);
    const excepciones = todas.filter((x) => !deTarjetaOCredito(x));
    expect(excepciones.filter((x) => x.motivo !== "caja_sin_cuadrar").map((x) => [x.motivo, x.sede_id, x.nombre])).toEqual([
      ["deposito_datafono_con_diferencia", CABLE, "datafono-cable.csv"],
    ]);
    // Circunvalar no ha cuadrado la caja del 28 al 31 de octubre (las excepciones de caja no son de un archivo).
    const deCaja = await sql<{ sede_id: string }[]>`select sede_id from excepciones where empresa_id = ${empresa} and motivo = 'caja_sin_cuadrar' and estado = 'abierta'`;
    expect(deCaja.map((x) => x.sede_id)).toEqual([CIRCUNVALAR, CIRCUNVALAR, CIRCUNVALAR, CIRCUNVALAR]);
    expect(excepciones[0]?.detalle).toMatchObject({ lote: "DAT-CAB-1017", diferencia: "-$ 35.000" });
    for (const x of excepciones) expect(x.siguiente_accion.length).toBeGreaterThan(20);

    expect(await contar("conciliacion", "NB", "en_revision")).toBe(0);
    const [deTarjetaYCredito] = await sql<{ n: number }[]>`
      select count(*)::int as n from documentos where empresa_id = ${empresa} and modulo = 'conciliacion' and estado = 'en_revision'
        and (llave_origen like 'tarjeta:%' or llave_origen like 'credito:%')`;
    expect(deTarjetaYCredito?.n, "la nota de la tarjeta y la cuota del crédito").toBe(2);
    expect(await contar("conciliacion", "CC", "en_revision")).toBe(17);

    // Nada queda pendiente, y procesar otra vez no propone nada.
    expect(Object.values(await estadosDeFuentes("conciliacion")).includes("pendiente")).toBe(false);
    expect(await procesarModulo(contador, "conciliacion")).toMatchObject({ ok: true, fuentes: 0, propuestas: 0, excepciones: 0 });
  }, 240_000);

  it("una propuesta de cada módulo recorre la bandeja y la cola hasta quedar confirmada en World Office (el doble)", async () => {
    const uno = async (modulo: string, tipo: string): Promise<string> => {
      const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and sede_id = ${CENTRO} and modulo = ${modulo} and tipo_documento = ${tipo} and estado = 'en_revision' order by fecha, id limit 1`;
      if (!doc) throw new Error(`No hay ${tipo} por revisar en ${modulo}`);
      return doc.id;
    };
    // Desde R6 no hay gastos bancarios por revisar (decisión 0005, f). El egreso y la NC del datáfono salen por
    // crearDocContable (CE y NC).
    const ids = [await uno("egresos", "CE"), await uno("conciliacion", "CC")];
    const aprobados = await aprobar(contador, ids);
    expect(aprobados.fallidos).toEqual([]);
    expect(new Set(aprobados.aprobados)).toEqual(new Set(ids));
    const cola = await sql<{ documento_id: string; estado: string; cuerpo: { operacion: string; codigoDocumento: string; cuerpo: { terceroId: number; asientos: { valorDebito: number; valorCredito: number }[] } } }[]>`
      select documento_id, estado, cuerpo from cola_salida where documento_id in ${sql(ids)}`;
    expect(cola.map((c) => c.cuerpo.codigoDocumento).sort()).toEqual(["CE", "NC"]);
    for (const fila of cola) {
      expect(fila.cuerpo.operacion).toBe("crearDocContable");
      const debitos = fila.cuerpo.cuerpo.asientos.reduce((s, r) => s + Math.round(r.valorDebito * 100), 0);
      expect(debitos).toBe(fila.cuerpo.cuerpo.asientos.reduce((s, r) => s + Math.round(r.valorCredito * 100), 0));
      expect(fila.cuerpo.cuerpo.terceroId).toBeGreaterThan(11000);
    }

    expect(await enviarPendientes(contador, conector, { documentos: ids })).toMatchObject({ confirmados: 2, devueltos: 0, inciertos: 0 });
    const finales = await sql<{ tipo_documento: string; estado: string; id_wo: string | null; prefijo: string; numero: string }[]>`
      select tipo_documento, estado, id_wo, prefijo, numero::text from documentos where id in ${sql(ids)} order by tipo_documento`;
    expect(finales.map((d) => [d.tipo_documento, d.estado])).toEqual([["CC", "confirmado"], ["CE", "confirmado"]]);
    expect(finales.every((d) => /^\d+$/.test(d.id_wo ?? ""))).toBe(true);
    const [doble] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.documentos`;
    expect(doble?.n).toBe((antes.doble_documentos ?? 0) + 2);

    // La bitácora dice quién aprobó cada uno.
    const rastro = await contador.from("bitacora").select("entidad_id").eq("accion", "documento.aprobar").gte("creado_en", inicio);
    expect(new Set(rastro.data?.map((b) => b.entidad_id))).toEqual(new Set(ids));
  }, 240_000);
});
