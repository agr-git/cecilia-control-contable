// R6 · Ventas, cierre de caja y datáfonos contra la base de pruebas y el doble (tasks/r6-ventas-y-caja.md).
// Parte del mes recién sembrado (ENTORNO=pruebas pnpm sembrar) y lo deja como estaba.
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Conector } from "../conector-wo/cliente";
import { procesarModulo } from "../lib/procesar";
import { cuadrarCaja, leerVentas } from "../lib/ventas";
import { aprobar, enviarPendientes } from "../nucleo/ciclo";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { conectorAlDoble, leerYProcesarCompras } from "./_compras";
import { conteosDeLaEmpresa, enElDobleDe, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";
const HOY = "2026-11-02"; // lunes: octubre ya terminó; la caja del 31 se cuadra el 1
const SIN_ESPERA = { esperaBaseMs: 0 };

describe.skipIf(!conBase)("ventas, caja y datáfonos (R6)", { timeout: 300_000 }, () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const idDeSede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  const [CENTRO, CABLE, CIRCUNVALAR] = [idDeSede("Centro"), idDeSede("Cable"), idDeSede("Circunvalar")];

  let sql: Base;
  let contador: SupabaseClient;
  let circunvalar: SupabaseClient;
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
  // El conector real contra el doble, contando las llamadas a la API de ventas.
  function conectorEspia(): { conector: Conector; ventas: () => number } {
    const real = conectorAlDoble();
    let llamadas = 0;
    const conector: Conector = {
      ...real,
      listar: (operacion, paginacion) => {
        if (operacion === "listarDocumentoVenta") llamadas += 1;
        return real.listar(operacion, paginacion);
      },
      renglones: (id) => {
        llamadas += 1;
        return real.renglones(id);
      },
    };
    return { conector, ventas: () => llamadas };
  }

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Esta prueba parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteosDeLaEmpresa(sql, empresa);
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    [contador, circunvalar] = await Promise.all([entrar("contador@cecilia.test"), entrar("circunvalar@cecilia.test")]);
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

  it("una sede con otro POS no llama a la API de ventas y sí lee su archivo", async () => {
    const espia = conectorEspia();
    const r = await leerVentas(contador, espia.conector, "2026-10", [CIRCUNVALAR]);
    expect(r).toMatchObject({ ok: true, deWorldOffice: 0 });
    expect(espia.ventas()).toBe(0);
    if (!r.ok) return;
    expect(r.deArchivo).toBeGreaterThan(60);
    const [fila] = await sql<{ n: number; fuentes: number; nombre: string }[]>`
      select count(*)::int as n, count(distinct v.fuente_id)::int as fuentes, min(f.nombre) as nombre
      from ventas_pos v join fuentes f on f.id = v.fuente_id where v.empresa_id = ${empresa} and v.sede_id = ${CIRCUNVALAR} and v.origen = 'otro_pos'`;
    expect(fila).toMatchObject({ n: r.deArchivo, fuentes: 1, nombre: "ventas-pos-circunvalar.csv" });
  });

  it("leer dos veces las ventas del mismo mes no duplica; World Office POS deja una fuente de inventarios por sede, igual a lo que cargaba la sede", async () => {
    const espia = conectorEspia();
    const primera = await leerVentas(contador, espia.conector, "2026-10");
    expect(primera).toMatchObject({ ok: true, deWorldOffice: mes.doble.ventasPos.length });
    expect(espia.ventas()).toBeGreaterThan(mes.doble.ventasPos.length); // el listado y los renglones de cada una
    const segunda = await leerVentas(contador, conectorAlDoble(), "2026-10");
    expect(segunda).toMatchObject({ ok: true, nuevas: 0 });
    const porSede = await sql<{ sede_id: string; n: number }[]>`select sede_id, count(*)::int as n from ventas_pos where empresa_id = ${empresa} group by sede_id order by sede_id`;
    expect(Object.fromEntries(porSede.map((x) => [x.sede_id, x.n]))).toMatchObject({
      [CENTRO]: mes.doble.ventasPos.filter((v) => v.sede === "centro").length, [CABLE]: mes.doble.ventasPos.filter((v) => v.sede === "cable").length,
    });
    // Inventarios, planeación e impuestos leen lo mismo que antes: el archivo de ventas por plato, byte a byte.
    const fuentes = await sql<{ sede_id: string; contenido: string; estado: string }[]>`
      select sede_id, contenido, estado from fuentes where empresa_id = ${empresa} and modulo = 'inventarios' and tipo = 'ventas' and cargada_en >= ${inicio}::timestamptz order by sede_id`;
    expect(fuentes.map((f) => f.sede_id).sort()).toEqual([CENTRO, CABLE].sort());
    expect(fuentes.find((f) => f.sede_id === CENTRO)?.contenido).toBe(mes.ventasPorPlato["centro"]);
    expect(fuentes.find((f) => f.sede_id === CABLE)?.contenido).toBe(mes.ventasPorPlato["cable"]);
    expect(fuentes.every((f) => f.estado === "pendiente")).toBe(true);
  });

  it("la colaboradora solo cuadra la caja de su sede, de un día que ya empezó; un conteo se corrige con otro", async () => {
    const propia = await cuadrarCaja(circunvalar, CIRCUNVALAR, "2026-10-28", 100_000_00n, "");
    expect(propia).toMatchObject({ ok: true, corrige: false });
    const corregida = await cuadrarCaja(circunvalar, CIRCUNVALAR, "2026-10-28", 120_000_00n, "Conté mal los billetes de cincuenta");
    expect(corregida).toMatchObject({ ok: true, corrige: true });
    expect(await cuadrarCaja(circunvalar, CABLE, "2026-10-28", 100_000_00n, "")).toMatchObject({ ok: false });
    expect(await cuadrarCaja(circunvalar, CIRCUNVALAR, "2099-01-01", 100_000_00n, "")).toMatchObject({ ok: false });
    // Lo registrado no se edita.
    await expect(sql`update arqueos_caja set contado_centavos = 1 where id = ${propia.ok ? propia.id : ""}`).rejects.toThrow();
    const { data: ajenos } = await circunvalar.from("arqueos_caja").select("sede_id").neq("sede_id", CIRCUNVALAR).limit(5);
    expect(ajenos).toEqual([]);
    // Para el resto de la prueba, el 28 vuelve a quedar sin cuadrar.
    await sql`delete from arqueos_caja where empresa_id = ${empresa} and registrado_en >= ${inicio}::timestamptz`;
  });

  it("al procesar conciliación: cierre de caja por sede, las diferencias en «Necesita atención» con «Qué sigue», ningún gasto bancario y la NC del datáfono por semana", async () => {
    const compras = await leerYProcesarCompras(contador);
    expect(compras.ok).toBe(true);
    expect((await procesarModulo(contador, "egresos")).ok).toBe(true);
    const r = await procesarModulo(contador, "conciliacion", {}, { hoy: HOY });
    expect(r).toMatchObject({ ok: true });

    const todos = await sql<{ sede_id: string | null; titulo: string; nota: string; n: number }[]>`
      select sede_id, titulo, nota, jsonb_array_length(filas) as n from reportes where empresa_id = ${empresa} and modulo = 'conciliacion' order by sede_id`;
    // Desde R31 a R33 (#46) conciliación también deja la tarjeta, los créditos, el extracto entero y los gastos
    // bancarios de Centro y Cable; aquí se mira el cierre de caja de R6.
    expect(todos.filter((x) => x.titulo !== "Cierre de caja diario").map((x) => [x.sede_id, x.titulo]).sort()).toEqual(
      [[null, "Créditos"], [null, "Tarjeta de crédito"], [CENTRO, "Extracto del banco"], [CENTRO, "Gastos bancarios"], [CABLE, "Extracto del banco"], [CABLE, "Gastos bancarios"]].sort(),
    );
    const reportes = todos.filter((x) => x.titulo === "Cierre de caja diario") as { sede_id: string; titulo: string; nota: string; n: number }[];
    expect(reportes.map((x) => [x.sede_id, x.titulo, x.n]).sort()).toEqual([[CENTRO, "Cierre de caja diario", 31], [CABLE, "Cierre de caja diario", 31], [CIRCUNVALAR, "Cierre de caja diario", 31]].sort());
    expect(reportes.find((x) => x.sede_id === CENTRO)?.nota).toMatch(/World Office POS/);
    expect(reportes.find((x) => x.sede_id === CIRCUNVALAR)?.nota).toMatch(/archivo de su punto de venta/);

    const abiertas = await sql<{ motivo: string; sede_id: string; detalle: Record<string, string>; siguiente_accion: string }[]>`
      select motivo, sede_id, detalle, siguiente_accion from excepciones where empresa_id = ${empresa} and modulo = 'conciliacion' and estado = 'abierta' order by motivo, detalle ->> 'fecha'`;
    const de = (motivo: string) => abiertas.filter((x) => x.motivo === motivo);
    expect(de("diferencia_de_efectivo").map((x) => [x.sede_id, x.detalle["fecha"], x.detalle["diferencia"]])).toEqual([[CENTRO, "2026-10-14", "-$ 20.000"]]);
    expect(de("caja_sin_cuadrar").map((x) => [x.sede_id, x.detalle["fecha"]])).toEqual(["2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31"].map((f) => [CIRCUNVALAR, f]));
    expect(de("forma_de_pago_desconocida").map((x) => [x.sede_id, x.detalle["forma_de_pago"]])).toEqual([[CABLE, "BONO"]]);
    expect(de("deposito_datafono_con_diferencia").map((x) => x.sede_id)).toEqual([CABLE]);
    expect(de("datafono_distinto_a_ventas")).toEqual([]);
    expect(de("linea_sin_cruce")).toEqual([]);
    expect(abiertas.every((x) => x.siguiente_accion.length > 30)).toBe(true);

    // Conciliación ya no propone gastos bancarios del extracto.
    const [nb] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and modulo = 'conciliacion' and tipo_documento = 'NB'`;
    expect(nb?.n).toBe(0);
    const nc = await sql<{ sede_id: string; llave_origen: string; total: string; debitos: string; creditos: string }[]>`
      select d.sede_id, d.llave_origen, d.total_centavos::text as total, sum(l.debito_centavos)::text as debitos, sum(l.credito_centavos)::text as creditos
      from documentos d join lineas l on l.documento_id = d.id where d.empresa_id = ${empresa} and d.modulo = 'conciliacion' group by d.id order by d.llave_origen`;
    for (const doc of nc) expect([doc.debitos, doc.creditos]).toEqual([doc.total, doc.total]);
    // Desde R31 y R32 (#46) también salen la nota de la tarjeta y la cuota del crédito; las del datáfono siguen siendo 15.
    const deTarjetaOCredito = nc.filter((d) => d.llave_origen.startsWith("tarjeta:") || d.llave_origen.startsWith("credito:"));
    expect(deTarjetaOCredito).toHaveLength(2);
    expect(nc.length - deTarjetaOCredito.length).toBe(15); // cinco semanas por sede

    // Otra vez: no duplica nada.
    const otra = await procesarModulo(contador, "conciliacion", {}, { hoy: HOY });
    expect(otra).toMatchObject({ ok: true, propuestas: 0, excepciones: 0 });
  });

  it("cuadrar la caja cierra sola su excepción al procesar otra vez", async () => {
    const hecho = await cuadrarCaja(circunvalar, CIRCUNVALAR, "2026-10-28", 100_000_00n, "");
    expect(hecho.ok).toBe(true);
    const r = await procesarModulo(contador, "conciliacion", {}, { hoy: HOY });
    expect(r.ok && r.notas.join(" ")).toMatch(/se cerr/);
    const sinCuadrar = await sql<{ fecha: string; estado: string }[]>`
      select detalle ->> 'fecha' as fecha, estado from excepciones where empresa_id = ${empresa} and motivo = 'caja_sin_cuadrar' order by 1`;
    expect(sinCuadrar.find((x) => x.fecha === "2026-10-28")?.estado).toBe("resuelta");
    expect(sinCuadrar.filter((x) => x.estado === "abierta").map((x) => x.fecha)).toEqual(["2026-10-29", "2026-10-30", "2026-10-31"]);
  });

  it("la liquidación del datáfono de la semana sale como NC y no sale dos veces", async () => {
    const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and modulo = 'conciliacion' and llave_origen = ${"datafono:CC-01:2026-10:2026-10-05"}`;
    expect(doc).toBeDefined();
    expect((await aprobar(contador, [doc?.id ?? ""])).aprobados).toEqual([doc?.id]);
    const conector = conectorAlDoble();
    const envio = await enviarPendientes(contador, conector, SIN_ESPERA);
    expect(envio.confirmados).toBe(1);
    const [enviado] = await sql<{ prefijo: string | null; tipo_documento: string; numero: string | null; estado: string; cuerpo: Record<string, unknown> }[]>`
      select d.prefijo, d.tipo_documento, d.numero::text, d.estado, c.cuerpo from documentos d join cola_salida c on c.documento_id = d.id where d.id = ${doc?.id ?? ""}`;
    expect(enviado?.estado).toBe("confirmado");
    expect(JSON.stringify(enviado?.cuerpo)).toMatch(/crearDocContable/);
    expect(JSON.stringify(enviado?.cuerpo)).toMatch(/"NC"/);
    if (!enviado) return;
    expect(await enElDobleDe(sql, enviado)).toBe(1);
    // Enviar otra vez no la manda de nuevo.
    await enviarPendientes(contador, conector, SIN_ESPERA);
    expect(await enElDobleDe(sql, enviado)).toBe(1);
  });
});
