// R9 contra la base de pruebas: la llave del modelo de una empresa. Se guarda cifrada (Supabase Vault), solo la dueña
// la pone, la activa o la quita, y no se lee de vuelta por la API con la llave pública ni con la sesión de la dueña:
// solo una función del servidor, con la llave de servicio, la descifra. La bitácora dice qué pasó, sin la llave.
// Deja la configuración de la empresa como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/modelo-llave.test.ts
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";

const conBase = process.env.ENTORNO === "pruebas";
const LLAVE = `sk-prueba-r9-${"x".repeat(24)}wxyz`;

describe.skipIf(!conBase)("la llave del modelo de la empresa (R9)", () => {
  const empresa = generarMes().empresaId;
  let sql: Base;
  let duena: SupabaseClient;
  let contador: SupabaseClient;
  let anonimo: SupabaseClient;
  let servicio: SupabaseClient;
  let inicio = "";
  let previa: Record<string, unknown>[] = [];

  const exigir = (nombre: string): string => {
    const valor = process.env[nombre];
    if (!valor) throw new Error(`Falta ${nombre} en .env.local`);
    return valor;
  };
  const publico = (): SupabaseClient => createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("NEXT_PUBLIC_SUPABASE_ANON_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  async function entrar(correo: string): Promise<SupabaseClient> {
    const cliente = publico();
    const { error } = await cliente.auth.signInWithPassword({ email: correo, password: exigir("DEMO_PASSWORD") });
    if (error) throw new Error(`No se pudo iniciar sesión como ${correo} (${error.code ?? String(error.status)})`);
    return cliente;
  }
  const configuracion = async (cliente: SupabaseClient): Promise<Record<string, unknown>> => {
    const { data, error } = await cliente.rpc("modelo_configuracion");
    if (error) throw new Error(error.message);
    return (Array.isArray(data) ? data[0] : data) as Record<string, unknown>;
  };

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    [duena, contador] = await Promise.all([entrar("cecilia@cecilia.test"), entrar("contador@cecilia.test")]);
    anonimo = publico();
    servicio = createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
    const [ahora] = await sql<{ t: string }[]>`select now()::text as t`;
    inicio = ahora?.t ?? "";
    previa = [...(await sql`select activo, proveedor, direccion_base, nombre_modelo, usar_llave_demo, lectura_fotos from modelo_empresa where empresa_id = ${empresa}`)];
    await duena.rpc("modelo_quitar_llave");
  }, 60_000);

  afterAll(async () => {
    await duena.rpc("modelo_quitar_llave");
    const p = previa[0];
    if (p) {
      await sql`update modelo_empresa set activo = ${Boolean(p.activo)}, proveedor = ${String(p.proveedor)}, direccion_base = ${(p.direccion_base as string | null) ?? null},
        nombre_modelo = ${(p.nombre_modelo as string | null) ?? null}, usar_llave_demo = ${Boolean(p.usar_llave_demo)}, lectura_fotos = ${String(p.lectura_fotos)} where empresa_id = ${empresa}`;
    } else {
      await sql`delete from modelo_empresa where empresa_id = ${empresa}`;
    }
    await sql.end();
  }, 60_000);

  it("por omisión está apagado, sin llave y sin la de demostración", async () => {
    const c = await configuracion(contador);
    expect(c).toMatchObject({ activo: false, tiene_llave: false, llave_final: null });
  });

  it("solo la dueña pone la llave; de vuelta solo llegan sus últimos cuatro caracteres", async () => {
    const delContador = await contador.rpc("modelo_guardar_llave", { p_proveedor: "anthropic", p_direccion: null, p_nombre: null, p_llave: LLAVE });
    expect(delContador.error?.message).toBe("Solo la dueña pone o quita la llave del modelo de lenguaje.");
    const { error } = await duena.rpc("modelo_guardar_llave", { p_proveedor: "compatible_openai", p_direccion: "https://api.deepseek.com/v1", p_nombre: "deepseek-chat", p_llave: LLAVE });
    expect(error).toBeNull();
    const c = await configuracion(duena);
    expect(c).toMatchObject({ activo: false, tiene_llave: true, llave_final: "wxyz", proveedor: "compatible_openai", nombre_modelo: "deepseek-chat", llave_puesta_por: "Cecilia Marulanda" });
    expect(JSON.stringify(c)).not.toContain(LLAVE);
  });

  // R29 (#9): once llamadas en serie; con la base recién cargada por el demo alguna pasaba del tope por defecto de
  // Vitest (5 s). Tope propio de 30 s y cada llamada medida: si la prueba pasa de 3 s, dice cuál se demoró.
  it("la llave no se lee por la API: ni la tabla, ni Vault, ni la función que la descifra, con la llave pública o con la sesión de la dueña", async () => {
    const tiempos: [string, number][] = [];
    const medir = async <T,>(nombre: string, llamada: PromiseLike<T>): Promise<T> => {
      const desde = performance.now();
      try {
        return await llamada;
      } finally {
        tiempos.push([nombre, Math.round(performance.now() - desde)]);
      }
    };
    const desde = performance.now();
    try {
      for (const [quien, cliente] of [["anónimo", anonimo], ["dueña", duena], ["contador", contador]] as const) {
        const tabla = await medir(`${quien}: modelo_empresa`, cliente.from("modelo_empresa").select("*"));
        expect(JSON.stringify(tabla.data ?? [])).not.toContain(LLAVE);
        expect(tabla.error !== null || (tabla.data ?? []).length === 0).toBe(true);
        const vault = await medir(`${quien}: vault.decrypted_secrets`, cliente.schema("vault").from("decrypted_secrets").select("*"));
        expect(vault.error).not.toBeNull();
        const descifrar = await medir(`${quien}: modelo_para_llamar`, cliente.rpc("modelo_para_llamar", { p_empresa: empresa }));
        expect(descifrar.error).not.toBeNull();
        expect(JSON.stringify(descifrar.data ?? null)).not.toContain(LLAVE);
      }
      // Lo que sí la descifra: la función del servidor, con la llave de servicio.
      const { data, error } = await medir("servicio: modelo_para_llamar", servicio.rpc("modelo_para_llamar", { p_empresa: empresa }));
      expect(error).toBeNull();
      expect((Array.isArray(data) ? data[0] : data)?.llave).toBe(LLAVE);
      // En la base queda cifrada: la fila de la empresa no la tiene en claro.
      const filas = await medir("base: modelo_empresa", sql`select to_jsonb(m) as fila from modelo_empresa m where empresa_id = ${empresa}`);
      expect(JSON.stringify(filas)).not.toContain(LLAVE);
    } finally {
      const total = Math.round(performance.now() - desde);
      if (total > 3_000 || process.env.MEDIR_LLAVE === "1") console.log(`modelo-llave (#9): ${total} ms en total; ${tiempos.map(([n, ms]) => `${n} ${ms} ms`).join(" · ")}`);
    }
  }, 30_000);

  it("la dueña lo activa y lo apaga; activar sin llave ni la de demostración se niega", async () => {
    expect((await contador.rpc("modelo_activar", { p_activo: true })).error?.message).toBe("Solo la dueña activa o apaga el modelo de lenguaje.");
    expect((await duena.rpc("modelo_activar", { p_activo: true })).error).toBeNull();
    expect(await configuracion(duena)).toMatchObject({ activo: true });
    expect((await duena.rpc("modelo_activar", { p_activo: false })).error).toBeNull();
    expect(await configuracion(duena)).toMatchObject({ activo: false });
  });

  it("al quitarla se borra de Vault y el modelo queda apagado", async () => {
    await duena.rpc("modelo_activar", { p_activo: true });
    const [antes] = await sql<{ id: string | null }[]>`select llave_id::text as id from modelo_empresa where empresa_id = ${empresa}`;
    expect((await duena.rpc("modelo_quitar_llave")).error).toBeNull();
    expect(await configuracion(duena)).toMatchObject({ activo: false, tiene_llave: false, llave_final: null });
    const [quedan] = await sql<{ n: number }[]>`select count(*)::int as n from vault.secrets where id = ${antes?.id ?? null}::uuid`;
    expect(quedan?.n).toBe(0);
    expect((await duena.rpc("modelo_activar", { p_activo: true })).error?.message).toBe("Primero pon una llave o elige la llave de demostración de la plataforma.");
  });

  it("la bitácora dice quién puso la llave, quién lo activó y quién la quitó, sin la llave", async () => {
    const filas = await sql<{ accion: string; detalle: unknown }[]>`
      select accion, detalle from bitacora where empresa_id = ${empresa} and entidad = 'modelo_empresa' and creado_en >= ${inicio}::timestamptz order by creado_en`;
    const acciones = filas.map((f) => f.accion);
    for (const accion of ["modelo.llave_puesta", "modelo.activado", "modelo.apagado", "modelo.llave_quitada"]) expect(acciones).toContain(accion);
    expect(JSON.stringify(filas)).not.toContain(LLAVE);
    expect(JSON.stringify(filas)).not.toContain("wxyz");
  });
});
