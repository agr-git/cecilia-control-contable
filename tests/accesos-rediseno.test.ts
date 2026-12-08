// R11 · N1, N3 y N4 contra la base de pruebas (arquitectura-de-datos.md, sección 3): la última dueña protegida, el
// último ingreso sin hora y la tabla del bloqueo por intentos, que solo toca el servidor.
// Necesita la base recién sembrada y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/accesos-rediseno.test.ts
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { cuentaDeCorreo } from "../nucleo/ingreso";
import { EMPRESA, codigoDe, entrar, entrarComo, exigir, idDe, publico, servicio } from "./_sesion";

const conBase = process.env.ENTORNO === "pruebas";
const SEGUNDA = "segunda-duena-r11@cecilia.test";

describe.skipIf(!conBase)("accesos del rediseño (R11: N1, N3, N4)", { timeout: 120_000 }, () => {
  let sql: Base;
  let segunda = "";

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
  });

  afterAll(async () => {
    if (!sql) return;
    try {
      if (segunda) {
        await sql`update perfiles set activo = true, rol = 'dueno' where id = ${idDe("duena")}`;
        await servicio().auth.admin.deleteUser(segunda);
      }
      await sql`delete from intentos_de_ingreso where cuenta = ${cuentaDeCorreo("prueba-r11@cecilia.test")}`;
      await sql`delete from bitacora where empresa_id = ${EMPRESA} and accion like 'enlace.%'`;
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  it("con una sola dueña, quitarse el acceso, cambiarse el rol o borrarse falla con CC016, también con la llave de servicio", async () => {
    const duena = await entrar("duena");
    const yo = idDe("duena");
    for (const cambio of [{ activo: false }, { rol: "contador" }]) {
      const { error } = await duena.from("perfiles").update(cambio).eq("id", yo);
      expect(error?.code, JSON.stringify(cambio)).toBe("CC016");
    }
    const admin = servicio();
    expect((await admin.from("perfiles").update({ activo: false }).eq("id", yo)).error?.code).toBe("CC016");
    expect((await admin.from("perfiles").delete().eq("id", yo)).error?.code).toBe("CC016");
    const [fila] = await sql<{ activo: boolean; rol: string }[]>`select activo, rol from perfiles where id = ${yo}`;
    expect(fila).toEqual({ activo: true, rol: "dueno" });
  });

  it("con dos dueñas, una se quita el acceso y la otra queda; la segunda ya no puede", async () => {
    const admin = servicio();
    const { data, error } = await admin.auth.admin.createUser({ email: SEGUNDA, password: exigir("DEMO_PASSWORD"), email_confirm: true });
    expect(error).toBeNull();
    segunda = data.user?.id ?? "";
    await sql`insert into perfiles (id, empresa_id, nombre, correo, rol, activo) values (${segunda}, ${EMPRESA}, 'Segunda dueña de prueba', ${SEGUNDA}, 'dueno', true)`;
    const otra = await entrarComo(SEGUNDA);
    const { error: e1 } = await otra.from("perfiles").update({ activo: false }).eq("id", idDe("duena"));
    expect(e1).toBeNull();
    const { error: e2 } = await otra.from("perfiles").update({ activo: false }).eq("id", segunda);
    expect(e2?.code).toBe("CC016");
    await sql`update perfiles set activo = true where id = ${idDe("duena")}`;
  });

  it("el contador, la auxiliar y el colaborador siguen sin poder tocar perfiles", async () => {
    for (const clave of ["contador", "auxiliar", "cable"] as const) {
      const cliente = await entrar(clave);
      const { data } = await cliente.from("perfiles").update({ activo: false }).eq("id", idDe("centro")).select("id");
      expect(data ?? [], clave).toEqual([]);
    }
    const [fila] = await sql<{ activo: boolean }[]>`select activo from perfiles where id = ${idDe("centro")}`;
    expect(fila?.activo).toBe(true);
  });

  it("la dueña recibe el último ingreso de cada persona como fecha sin hora; los demás y la vista, cero filas", async () => {
    const duena = await entrar("duena");
    const { data, error } = await duena.rpc("ultimos_ingresos");
    expect(error).toBeNull();
    const filas = data as { perfil_id: string; fecha: string | null }[];
    expect(filas.length).toBeGreaterThanOrEqual(6);
    const suya = filas.find((f) => f.perfil_id === idDe("duena"));
    expect(suya?.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const clave of ["contador", "auxiliar", "cable"] as const) {
      const { data: otras } = await (await entrar(clave)).rpc("ultimos_ingresos");
      expect(otras, clave).toEqual([]);
    }
    const { data: enVista } = await (await entrar("duena", idDe("cable"))).rpc("ultimos_ingresos");
    expect(enVista).toEqual([]);
  });

  it("la tabla de intentos no se lee ni se escribe con la llave pública ni con la sesión de la dueña; el servidor sí anota", async () => {
    const cuenta = cuentaDeCorreo("prueba-r11@cecilia.test");
    for (const cliente of [publico(), await entrar("duena")]) {
      const { data } = await cliente.from("intentos_de_ingreso").select("id").limit(1);
      expect(data ?? []).toEqual([]);
      const { error } = await cliente.from("intentos_de_ingreso").insert({ cuenta, exito: false });
      expect(error).not.toBeNull();
      expect(await codigoDe(cliente, "ingreso_anotar", { p_cuenta: cuenta, p_exito: false })).not.toBeNull();
    }
    const { data, error } = await servicio().rpc("ingreso_anotar", { p_cuenta: cuenta, p_exito: false });
    expect(error).toBeNull();
    expect((data as unknown[]).length).toBe(1);
    const [fila] = await sql<{ columnas: string }[]>`select string_agg(column_name, ',' order by column_name) as columnas from information_schema.columns where table_name = 'intentos_de_ingreso'`;
    expect(fila?.columnas).toBe("creado_en,cuenta,exito,id");
  });
});
