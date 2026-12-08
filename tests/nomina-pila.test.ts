// R39 · La revisión de seguridad social contra la base de pruebas: el contador procesa la nómina sembrada de octubre,
// carga la planilla PILA de cada sede (docs/pruebas/planillas/, que escribe pnpm planilla o pnpm demo) y el cruce sale
// por persona y subsistema: Centro y Circunvalar cuadran; Cable no cuadra en dos personas (Gloria Patiño, con el IBC sin
// las extras, y Elkin Montoya, que falta), cada una con su razón probable. Una planilla con error dice el renglón. La
// auxiliar y el colaborador no leen ni cargan la planilla (migración 144), el colaborador ni con permiso de nómina.
// Cada usuario inicia sesión con la llave pública, como el navegador: todo pasa por la seguridad por fila.
// Necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/nomina-pila.test.ts
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargarFuente } from "../lib/fuentes";
import { leerSeguridadSocial } from "../lib/pila";
import { procesarModulo } from "../lib/procesar";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";

describe.skipIf(!conBase)("R39: la planilla PILA contra la nómina sembrada de octubre", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const sedes = mes.tablas.sedes.map((s) => ({ id: String(s.id), nombre: String(s.nombre) }));
  const idDeSede = (nombre: string): string => sedes.find((s) => s.nombre === nombre)?.id ?? "";
  const idDeUsuario = (correo: string): string => String(mes.usuarios.find((u) => u.correo === correo)?.id ?? "");
  const planilla = (clave: string): string => readFileSync(`docs/pruebas/planillas/planilla-pila-${clave}-2026-10.csv`, "utf8");

  let sql: Base;
  let contador: SupabaseClient;
  let duena: SupabaseClient;
  let auxiliar: SupabaseClient;
  let brayan: SupabaseClient;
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
  const perfilDe = (correo: string) => ({ id: idDeUsuario(correo), empresa_id: empresa });
  const cargar = (cliente: SupabaseClient, correo: string, sede: string, nombre: string, contenido: string) =>
    cargarFuente(cliente, perfilDe(correo), { sede_id: idDeSede(sede), modulo: "nomina", tipo: "planilla_pila", nombre, contenido, periodo: "2026-10" });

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
    auxiliar = await entrar("auxiliar@cecilia.test");
    brayan = await entrar("cable@cecilia.test");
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

  it("sin planilla, cada sede dice que no la hay; con la nómina procesada, el contador carga las tres", async () => {
    const vacio = await leerSeguridadSocial(contador, "2026-10", sedes);
    expect(vacio.ok && vacio.sedes.map((s) => s.planilla)).toEqual([null, null, null]);
    expect((await procesarModulo(contador, "nomina")).ok).toBe(true);
    for (const [sede, clave] of [["Centro", "centro"], ["Cable", "cable"], ["Circunvalar", "circunvalar"]] as const) {
      const carga = await cargar(contador, "contador@cecilia.test", sede, `planilla-pila-${clave}-2026-10.csv`, planilla(clave));
      expect(carga, sede).toMatchObject({ ok: true });
    }
    // Procesar otra vez: las planillas se leen y no piden atención ni proponen documentos.
    expect(await procesarModulo(contador, "nomina")).toMatchObject({ ok: true, fuentes: 3, propuestas: 0, excepciones: 0 });
  }, 120_000);

  it("las dos diferencias sembradas de Cable aparecen con su razón; Centro y Circunvalar cuadran", async () => {
    const r = await leerSeguridadSocial(contador, "2026-10", sedes);
    if (!r.ok) throw new Error("no se leyó la seguridad social");
    const de = (nombre: string) => r.sedes.find((s) => s.sede.nombre === nombre);
    expect(de("Centro")?.cruce?.cuadra).toBe(true);
    expect(de("Circunvalar")?.cruce?.cuadra).toBe(true);
    const cable = de("Cable")?.cruce;
    expect(cable?.cuadra).toBe(false);
    expect(cable?.personasQueNoCuadran).toBe(2);
    const gloria = cable?.diferencias.filter((d) => d.nombre === "Gloria Patiño") ?? [];
    expect(gloria.map((d) => d.subsistema).sort()).toEqual(["caja", "pension", "riesgos", "salud"]);
    expect(gloria.every((d) => d.motivo === "ibc" && /no suma las horas extra y recargos del mes/.test(d.razon))).toBe(true);
    expect(gloria[0]?.ibcPlanilla).toBe(222333300n);
    expect(gloria[0]?.ibcCalculado).toBe(233778500n);
    const elkin = cable?.diferencias.filter((d) => d.nombre === "Elkin Montoya") ?? [];
    expect(elkin).toHaveLength(1);
    expect(elkin[0]).toMatchObject({ motivo: "falta", subsistema: null });
    expect(elkin[0]?.razon).toMatch(/no está en la planilla/);
  });

  it("una planilla con error dice el renglón y por qué, en «Seguridad social» y en «necesita atención»", async () => {
    const mala = planilla("centro").replace(/\n(2026-10,CC,\d+,[^,]*,[^,]*,)30,/, "\n$1treinta,");
    const carga = await cargar(contador, "contador@cecilia.test", "Centro", "planilla-centro-con-error.csv", mala);
    expect(carga.ok).toBe(true);
    const r = await leerSeguridadSocial(contador, "2026-10", sedes);
    const centro = r.ok ? r.sedes.find((s) => s.sede.nombre === "Centro") : undefined;
    expect(centro?.planilla?.nombre).toBe("planilla-centro-con-error.csv");
    expect(centro?.error).toMatch(/^Renglón 2: dias_pension/);
    expect((await procesarModulo(contador, "nomina")).ok).toBe(true);
    const [excepcion] = await sql<{ motivo: string; razon: string }[]>`
      select x.motivo, x.detalle->>'razon' as razon from excepciones x join fuentes f on f.id = x.fuente_id
      where x.empresa_id = ${empresa} and f.nombre = 'planilla-centro-con-error.csv' and x.estado = 'abierta'`;
    expect(excepcion).toMatchObject({ motivo: "fuente_ilegible" });
    expect(excepcion?.razon).toMatch(/Renglón 2: dias_pension/);
  }, 120_000);

  it("solo quienes ven la nómina por su rol la leen: la dueña sí; la auxiliar y el colaborador no, ni con permiso marcado", async () => {
    expect(((await duena.from("fuentes").select("id").eq("tipo", "planilla_pila")).data ?? []).length).toBe(4);
    expect((await auxiliar.from("fuentes").select("id").eq("tipo", "planilla_pila")).data).toEqual([]);
    expect((await brayan.from("fuentes").select("id").eq("tipo", "planilla_pila")).data).toEqual([]);
    const deLaAuxiliar = await leerSeguridadSocial(auxiliar, "2026-10", sedes);
    expect(deLaAuxiliar.ok && deLaAuxiliar.sedes.every((s) => s.planilla === null && s.cruce === null)).toBe(true);
    // No la cargan.
    expect((await cargar(auxiliar, "auxiliar@cecilia.test", "Cable", "planilla.csv", planilla("cable"))).ok).toBe(false);
    expect((await cargar(brayan, "cable@cecilia.test", "Cable", "planilla.csv", planilla("cable"))).ok).toBe(false);
    // Un colaborador con «ver» y «cargar» en la nómina de su sede (D115: el rol no lo admite) tampoco la lee ni la carga.
    const brayanId = idDeUsuario("cable@cecilia.test");
    await sql`insert into permisos (empresa_id, perfil_id, modulo, sede_id, accion) values
      (${empresa}, ${brayanId}, 'nomina', ${idDeSede("Cable")}, 'ver'), (${empresa}, ${brayanId}, 'nomina', ${idDeSede("Cable")}, 'cargar')`;
    try {
      expect((await brayan.from("fuentes").select("id").eq("tipo", "planilla_pila")).data).toEqual([]);
      expect((await cargar(brayan, "cable@cecilia.test", "Cable", "planilla.csv", planilla("cable"))).ok).toBe(false);
    } finally {
      await sql`delete from permisos where perfil_id = ${brayanId} and modulo = 'nomina'`;
    }
  }, 120_000);
});
