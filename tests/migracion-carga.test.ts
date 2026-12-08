// R42 · La carga de la exportación del escritorio al histórico y su consulta, contra la base (tasks/r42-…):
//   · el archivo de ejemplo entra por lotes con la sesión del contador, y cargarlo otra vez no repite nada;
//   · lo que no cumple el contrato se rechaza diciendo por qué, sin dejar rastro; la base no guarda un documento
//     descuadrado aunque se le pida directo (CC023, prohibición 3);
//   · la auxiliar y la sede no cargan ni leen el histórico;
//   · la búsqueda por tercero (NIT o nombre), documento, fecha y sede responde, y cada forma de la consulta usa índice.
// Necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/migracion-carga.test.ts
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buscarEnElHistorico, cargarExportacion, documentoDelHistorico, resumenDelHistorico } from "../lib/historico";
import { busquedaDe, leerMovimiento } from "../nucleo/historico";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";

describe.skipIf(!conBase)("R42: la carga del histórico y su consulta", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const EJEMPLO = mes.exportacionDelEscritorio.movimiento;
  const leido = leerMovimiento(EJEMPLO);
  const totalDocumentos = leido.legible ? leido.documentos.length : 0;
  const CENTRO = String(mes.tablas.sedes.find((s) => s.nombre === "Centro")?.id ?? "");
  const idDe = (correo: string): string => String(mes.usuarios.find((u) => u.correo === correo)?.id ?? "");

  let sql: Base;
  let contador: SupabaseClient;
  let auxiliar: SupabaseClient;
  let centro: SupabaseClient;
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
  const perfilDe = (correo: string) => ({ id: idDe(correo), empresa_id: empresa });

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [{ n } = { n: 0 }] = await sql<{ n: number }[]>`select count(*)::int as n from historico_documentos where empresa_id = ${empresa}`;
    if (n > 0) throw new Error("El histórico ya tiene documentos: esta prueba necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar).");
    antes = await conteosDeLaEmpresa(sql, empresa);
    const [ahora] = await sql<{ t: string }[]>`select now()::text as t`;
    inicio = ahora?.t ?? "";
    [contador, auxiliar, centro] = await Promise.all([entrar("contador@cecilia.test"), entrar("auxiliar@cecilia.test"), entrar("centro@cecilia.test")]);
  }, 60_000);

  afterAll(async () => {
    if (sql) {
      await limpiarDesde(sql, empresa, inicio);
      expect(await conteosDeLaEmpresa(sql, empresa)).toEqual(antes);
      await sql.end();
    }
  }, 60_000);

  it("sin nada cargado, el resumen dice cero", async () => {
    expect(await resumenDelHistorico(contador)).toEqual({ documentos: 0, desde: null, hasta: null });
  });

  it("un archivo con otras columnas se rechaza diciendo cuál falta, y no deja rastro", async () => {
    const r = await cargarExportacion(contador, perfilDe("contador@cecilia.test"), { tipo: "historico_movimiento", nombre: "malo.csv", contenido: EJEMPLO.replace(";cuenta;", ";cta;") });
    expect(r).toEqual({ ok: false, mensaje: expect.stringContaining("falta la columna cuenta") });
    const [{ n } = { n: -1 }] = await sql<{ n: number }[]>`select count(*)::int as n from fuentes where empresa_id = ${empresa} and cargada_en >= ${inicio}::timestamptz`;
    expect(n).toBe(0);
  });

  it("la auxiliar y la sede no cargan el histórico", async () => {
    for (const [cliente, correo] of [[auxiliar, "auxiliar@cecilia.test"], [centro, "centro@cecilia.test"]] as const) {
      const r = await cargarExportacion(cliente, perfilDe(correo), { tipo: "historico_movimiento", nombre: "ejemplo.csv", contenido: EJEMPLO });
      expect(r.ok, correo).toBe(false);
    }
  }, 120_000); // #59: lee el ejemplo entero dos veces; con la base ocupada (A02 por partes) pasó de los 5 s por omisión

  it("el contador carga el archivo de ejemplo por lotes, con su avance y su resumen", async () => {
    const avances: number[] = [];
    const r = await cargarExportacion(contador, perfilDe("contador@cecilia.test"), { tipo: "historico_movimiento", nombre: "historico-movimiento.csv", contenido: EJEMPLO }, (a) => avances.push(a.guardados));
    if (!r.ok) throw new Error(r.mensaje);
    expect(r).toMatchObject({ nuevos: totalDocumentos, yaEstaban: 0, rechazados: 0 });
    expect(r.resumen).toMatch(/^\d\.\d{3} documentos de 2024 a 2026, ninguno con problemas\.$/);
    expect(avances.length).toBeGreaterThan(1);
    expect(avances.at(-1)).toBe(totalDocumentos);
    const [cuenta] = await sql<{ docs: number; renglones: number; fuente: string }[]>`
      select (select count(*)::int from historico_documentos where empresa_id = ${empresa}) as docs,
             (select count(*)::int from historico_renglones where empresa_id = ${empresa}) as renglones,
             (select count(distinct carga_id)::text from historico_documentos where empresa_id = ${empresa}) as fuente`;
    expect(cuenta).toEqual({ docs: totalDocumentos, renglones: leido.legible ? leido.renglones : -1, fuente: "1" });
    expect(await resumenDelHistorico(contador)).toEqual({ documentos: totalDocumentos, desde: "2024-01-01", hasta: "2026-09-30" });
  }, 120_000);

  it("cargarlo otra vez no repite ningún documento", async () => {
    const r = await cargarExportacion(contador, perfilDe("contador@cecilia.test"), { tipo: "historico_movimiento", nombre: "historico-movimiento.csv", contenido: EJEMPLO });
    if (!r.ok) throw new Error(r.mensaje);
    expect(r).toMatchObject({ nuevos: 0, yaEstaban: totalDocumentos });
    const [{ n } = { n: 0 }] = await sql<{ n: number }[]>`select count(*)::int as n from historico_documentos where empresa_id = ${empresa}`;
    expect(n).toBe(totalDocumentos);
  }, 120_000);

  it("la base no guarda un documento descuadrado aunque se le pida directo, ni nada de su lote (CC023)", async () => {
    const [carga] = await sql<{ id: string }[]>`select id from fuentes where empresa_id = ${empresa} and tipo = 'historico_movimiento' order by cargada_en limit 1`;
    const renglon = (orden: number, cuenta: string, debito: string, credito: string) => ({ orden, fecha: "2025-03-03", cuenta, tercero_nit: null, tercero_nombre: null, centro_costo: null, sede_id: null, detalle: "x", debito_centavos: debito, credito_centavos: credito, documento_cruce: null, vencimiento: null });
    const documento = (numero: string, credito: string) => ({ tipo_documento: "NC", prefijo: "PRUEBA", numero, fecha: "2025-03-03", tercero_nit: null, tercero_nombre: null, centro_costo: null, sede_id: null, documento_externo: null, anulado: false, renglones: [renglon(1, "111005", "10000", "0"), renglon(2, "311505", "0", credito)] });
    const { error } = await contador.rpc("historico_guardar_lote", { p_carga: carga?.id, p_documentos: [documento("1", "10000"), documento("2", "9000")] });
    expect(error?.code).toBe("CC023");
    const [{ n } = { n: -1 }] = await sql<{ n: number }[]>`select count(*)::int as n from historico_documentos where empresa_id = ${empresa} and prefijo = 'PRUEBA'`;
    expect(n).toBe(0);
    // La auxiliar no llega ni con la carga del contador.
    expect((await auxiliar.rpc("historico_guardar_lote", { p_carga: carga?.id, p_documentos: [documento("3", "10000")] })).error?.code).toBe("42501");
  });

  it("la auxiliar y la sede no leen el histórico", async () => {
    for (const cliente of [auxiliar, centro]) {
      for (const tabla of ["historico_documentos", "historico_renglones", "historico_terceros"]) {
        const { data, error } = await cliente.from(tabla).select("*").limit(1);
        expect(error, tabla).toBeNull();
        expect(data, tabla).toEqual([]);
      }
    }
  });

  it("busca todos los documentos de un proveedor en 2024, por NIT y por nombre, y abre uno con sus renglones", async () => {
    const porNit = await buscarEnElHistorico(contador, busquedaDe({ tercero: "900100001", desde: "2024-01-01", hasta: "2024-12-31" }));
    expect(porNit.error).toBe(false);
    expect(porNit.total).toBeGreaterThan(20);
    expect(porNit.documentos.every((d) => d.tercero_nit === "900100001" && d.fecha.startsWith("2024"))).toBe(true);
    expect(new Set(porNit.documentos.map((d) => d.tipo_documento))).toEqual(new Set(["FC", "CE"]));
    const porNombre = await buscarEnElHistorico(contador, busquedaDe({ tercero: "pradera", desde: "2024-01-01", hasta: "2024-12-31" }));
    expect(porNombre.total).toBe(porNit.total);

    const compra = porNit.documentos.find((d) => d.tipo_documento === "FC" && d.sede_id === CENTRO);
    const abierto = await documentoDelHistorico(contador, compra?.id ?? "");
    expect(abierto?.documento.documento_externo).toMatch(/^LP-/);
    expect(abierto?.renglones.map((r) => [r.orden, r.cuenta, r.centro_costo, r.sede_id])).toEqual([[1, "143505", "CC-01", CENTRO], [2, "220505", "CC-01", CENTRO]]);
    expect(abierto?.renglones[0]?.debito_centavos).toBe(abierto?.renglones[1]?.credito_centavos);
    // La sede no lo abre.
    expect(await documentoDelHistorico(centro, compra?.id ?? "")).toBeNull();
  });

  it("busca por documento, por sede y fechas, y sin resultados", async () => {
    const compra = (await buscarEnElHistorico(contador, busquedaDe({ tercero: "900100001" }))).documentos.find((d) => d.tipo_documento === "FC");
    const porDocumento = await buscarEnElHistorico(contador, busquedaDe({ documento: `FC ${compra?.numero ?? ""}` }));
    expect(porDocumento.documentos.map((d) => d.id)).toEqual([compra?.id]);
    const saldoInicial = await buscarEnElHistorico(contador, busquedaDe({ documento: "NC SI 2" }));
    expect(saldoInicial.documentos.map((d) => [d.fecha, d.sede_id])).toEqual([["2024-01-01", null]]);

    const centroMarzo = await buscarEnElHistorico(contador, busquedaDe({ sede: CENTRO, desde: "2025-03-01", hasta: "2025-03-31" }));
    // Ventas, tres compras, dos costos… del mes de una sede: FV, 3 FC, 3 NC, 3 CE y NO.
    expect(centroMarzo.total).toBe(11);
    expect(centroMarzo.documentos.every((d) => d.sede_id === CENTRO && d.fecha.startsWith("2025-03"))).toBe(true);

    expect((await buscarEnElHistorico(contador, busquedaDe({ tercero: "Nadie con este nombre" }))).total).toBe(0);
    expect((await buscarEnElHistorico(contador, busquedaDe({ documento: "FC 999999" }))).total).toBe(0);
  });

  it("cada forma de la consulta usa un índice (EXPLAIN, con el recorrido secuencial desactivado)", async () => {
    const plan = async (consulta: string): Promise<string> => {
      const filas = await sql.begin(async (tx) => {
        await tx`set local enable_seqscan = off`;
        return tx.unsafe<{ "QUERY PLAN": string }[]>(`explain ${consulta}`);
      });
      return filas.map((f) => f["QUERY PLAN"]).join("\n");
    };
    const e = `'${empresa}'`;
    // Con estadísticas al día (el histórico se acaba de cargar), y con lo que importa: que la condición de la búsqueda
    // vaya en la condición del índice, no en un filtro después de leer.
    await sql`analyze historico_documentos`;
    await sql`analyze historico_renglones`;
    const casos: [string, RegExp][] = [
      [`select * from historico_documentos where empresa_id = ${e} and tercero_nit = '900100001' and fecha between '2024-01-01' and '2024-12-31'`, /Index Cond: .*tercero_nit = /],
      [`select * from historico_documentos where empresa_id = ${e} and tipo_documento = 'FC' and numero = '1001'`, /Index Cond: .*numero = /],
      [`select * from historico_documentos where empresa_id = ${e} and numero = '1001'`, /Index Cond: .*numero = /],
      [`select * from historico_documentos where empresa_id = ${e} and sede_id = '${CENTRO}' and fecha between '2025-03-01' and '2025-03-31'`, /Index Cond: .*sede_id = /],
      [`select * from historico_documentos where empresa_id = ${e} and fecha between '2024-01-01' and '2024-12-31'`, /Index Cond: .*fecha >= /],
      [`select * from historico_renglones where documento_id = '00000000-0000-4000-8000-000000000000' order by orden`, /Index Cond: .*documento_id = /],
      [`select * from historico_terceros where empresa_id = ${e}`, /Index Cond: .*empresa_id = /],
    ];
    for (const [consulta, condicion] of casos) {
      const texto = await plan(consulta);
      expect(texto, consulta).toMatch(/Index/);
      expect(texto, consulta).toMatch(condicion);
      expect(texto, consulta).not.toMatch(/Seq Scan/);
    }
  });

  it("la suma por cuenta de la base es la del archivo, con la diferencia sembrada", async () => {
    const { data, error } = await contador.rpc("historico_por_cuenta");
    expect(error).toBeNull();
    const porCuenta = new Map((data as { cuenta: string; saldo_centavos: number | string }[]).map((c) => [c.cuenta, BigInt(c.saldo_centavos)]));
    expect(porCuenta.get("311505")).toBe(-10_400_000_000n);
    expect((await centro.rpc("historico_por_cuenta")).data).toEqual([]);
  });
});
