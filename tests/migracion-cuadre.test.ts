// R43 · El cuadre del histórico contra los saldos iniciales de la nube, de punta a punta y contra la base
// (tasks/r43-migracion-cuadre-y-prueba-con-datos-ficticios.md): la exportación de prueba (`pnpm migracion:exportar`) se
// carga como la carga el contador en /migracion (R42 para el movimiento; migración 152 para la nube) y el cuadre
// encuentra las tres diferencias sembradas con su razón, y ninguna más.
//   · sin la nube, el cuadre dice qué archivo falta;
//   · la auxiliar y la sede no cargan los saldos de la nube ni los leen; la función no las deja ni con la carga ajena;
//   · cargar otra vez los saldos del mismo corte los reemplaza, no los suma;
//   · un archivo con dos cortes no entra.
// Necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/migracion-cuadre.test.ts
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargarExportacion, cuadreDelHistorico, resumenDelHistorico } from "../lib/historico";
import { abrirBase, type Base } from "../scripts/_base";
import { archivosDeLaExportacion } from "../simulador/historico";
import { generarMes } from "../simulador/index";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";

describe.skipIf(!conBase)("R43: el cuadre contra los saldos iniciales de la nube, de punta a punta", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const exportacion = archivosDeLaExportacion(mes.exportacionDelEscritorio);
  const archivo = (nombre: string): string => exportacion.find((a) => a.nombre === nombre)?.contenido ?? "";
  const { sembradas } = mes.exportacionDelEscritorio;
  const idDe = (correo: string): string => String(mes.usuarios.find((u) => u.correo === correo)?.id ?? "");
  const perfilDe = (correo: string) => ({ id: idDe(correo), empresa_id: empresa });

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

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [{ n } = { n: 0 }] = await sql<{ n: number }[]>`select (select count(*) from historico_documentos where empresa_id = ${empresa}) + (select count(*) from saldos_iniciales_nube where empresa_id = ${empresa})::int as n`;
    if (Number(n) > 0) throw new Error("El histórico o los saldos de la nube ya tienen filas: esta prueba necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar).");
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

  it("sin nada cargado, el cuadre dice que faltan los dos archivos", async () => {
    expect(await cuadreDelHistorico(contador, 0)).toEqual({ estado: "falta", faltaMovimiento: true, faltaNube: true });
  });

  it("la auxiliar y la sede no cargan los saldos de la nube", async () => {
    for (const [cliente, correo] of [[auxiliar, "auxiliar@cecilia.test"], [centro, "centro@cecilia.test"]] as const) {
      const r = await cargarExportacion(cliente, perfilDe(correo), { tipo: "saldos_iniciales_nube", nombre: "saldos-iniciales-nube.csv", contenido: archivo("saldos-iniciales-nube.csv") });
      expect(r.ok, correo).toBe(false);
    }
  });

  it("un archivo de la nube con dos fechas de corte no entra", async () => {
    const dos = `${archivo("saldos-iniciales-nube.csv")}31/08/2026;111005;;;1,00;0,00\n`;
    const r = await cargarExportacion(contador, perfilDe("contador@cecilia.test"), { tipo: "saldos_iniciales_nube", nombre: "dos.csv", contenido: dos });
    expect(r).toEqual({ ok: false, mensaje: expect.stringContaining("2 fechas de corte") });
  });

  it("el contador carga el movimiento exportado; sin la nube, el cuadre dice que falta ese archivo", async () => {
    const r = await cargarExportacion(contador, perfilDe("contador@cecilia.test"), { tipo: "historico_movimiento", nombre: "movimiento.csv", contenido: archivo("movimiento.csv") });
    if (!r.ok) throw new Error(r.mensaje);
    expect(r.rechazados).toBe(0);
    const { documentos } = await resumenDelHistorico(contador);
    expect(await cuadreDelHistorico(contador, documentos)).toEqual({ estado: "falta", faltaMovimiento: false, faltaNube: true });
  }, 120_000);

  it("carga los saldos iniciales de la nube en la tabla de R25 y el cuadre encuentra las tres diferencias, con su razón", async () => {
    const r = await cargarExportacion(contador, perfilDe("contador@cecilia.test"), { tipo: "saldos_iniciales_nube", nombre: "saldos-iniciales-nube.csv", contenido: archivo("saldos-iniciales-nube.csv") });
    if (!r.ok) throw new Error(r.mensaje);
    expect(r.resumen).toMatch(/^\d+ saldos por cuenta, tercero y centro de costo, al 30\/09\/2026\.$/);
    const [{ n } = { n: 0 }] = await sql<{ n: number }[]>`select count(*)::int as n from saldos_iniciales_nube where empresa_id = ${empresa} and fecha_corte = '2026-09-30'`;
    expect(n).toBe(r.nuevos);

    const { documentos } = await resumenDelHistorico(contador);
    const estado = await cuadreDelHistorico(contador, documentos);
    if (estado.estado !== "listo") throw new Error(`El cuadre no quedó listo: ${estado.estado}`);
    const { cuadre } = estado;
    expect(cuadre.corte).toBe("2026-09-30");
    expect(cuadre.cuadra).toBe(false);
    expect(cuadre.diferencias.map((d) => d.clase).sort()).toEqual(["cuenta_reclasificada", "documento_que_falta", "tercero_con_otro_nit"]);
    const falta = cuadre.diferencias.find((d) => d.clase === "documento_que_falta");
    expect(falta?.titulo).toContain(`CE ${sembradas.egresoNoExportado.numero}`);
    expect(falta?.razon).toContain("no vino en la exportación");
    const nit = cuadre.diferencias.find((d) => d.clase === "tercero_con_otro_nit");
    expect(nit?.titulo).toBe(`${sembradas.terceroConOtroNit.nombre} está en la nube con el NIT ${sembradas.terceroConOtroNit.nitEnLaNube}`);
    expect(nit?.razon).toContain("dígito de verificación");
    expect(cuadre.diferencias.find((d) => d.clase === "cuenta_reclasificada")?.titulo).toBe(`La cuenta ${sembradas.cuentaReclasificada.de} está en la nube como ${sembradas.cuentaReclasificada.a}`);
    expect(cuadre.conteo.reduce((s, c) => s + c.total, 0)).toBe(documentos);
  }, 120_000);

  it("cargar otra vez los saldos del mismo corte los reemplaza, no los suma", async () => {
    const r = await cargarExportacion(contador, perfilDe("contador@cecilia.test"), { tipo: "saldos_iniciales_nube", nombre: "saldos-iniciales-nube.csv", contenido: archivo("saldos-iniciales-nube.csv") });
    if (!r.ok) throw new Error(r.mensaje);
    expect(r.reemplazados).toBe(r.nuevos);
    const [{ n } = { n: 0 }] = await sql<{ n: number }[]>`select count(*)::int as n from saldos_iniciales_nube where empresa_id = ${empresa}`;
    expect(n).toBe(r.nuevos);
  });

  it("la auxiliar y la sede no leen los saldos de la nube, y la función no las deja guardar ni con la carga del contador", async () => {
    const [carga] = await sql<{ id: string }[]>`select id from fuentes where empresa_id = ${empresa} and tipo = 'saldos_iniciales_nube' order by cargada_en desc limit 1`;
    for (const cliente of [auxiliar, centro]) {
      const { data, error } = await cliente.from("saldos_iniciales_nube").select("*").limit(1);
      expect(error).toBeNull();
      expect(data).toEqual([]);
      const guardar = await cliente.rpc("saldos_nube_guardar", { p_carga: carga?.id, p_saldos: [] });
      expect(guardar.error?.code).toBe("42501");
    }
    // Con una carga que no es de la nube, la función no guarda nada (CC028).
    const [movimiento] = await sql<{ id: string }[]>`select id from fuentes where empresa_id = ${empresa} and tipo = 'historico_movimiento' order by cargada_en desc limit 1`;
    expect((await contador.rpc("saldos_nube_guardar", { p_carga: movimiento?.id, p_saldos: [] })).error?.code).toBe("CC028");
  });
});
