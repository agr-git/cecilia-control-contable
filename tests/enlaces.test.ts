// R11 · N2 contra la base de pruebas: la invitación y el enlace para entrar, con su estado
// (arquitectura-de-datos.md, sección 3). El enlace lo genera la plataforma: la base guarda solo su huella.
// Necesita la base recién sembrada y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/enlaces.test.ts
import { createHash, randomBytes } from "node:crypto";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { EMPRESA, codigoDe, entrar, exigir, idDe, rpc, servicio } from "./_sesion";

const conBase = process.env.ENTORNO === "pruebas";
const INVITADA = "invitada-r11@cecilia.test";
const nuevoEnlace = (): { enlace: string; huella: string } => {
  const enlace = randomBytes(32).toString("base64url");
  return { enlace, huella: createHash("sha256").update(enlace).digest("hex") };
};

describe.skipIf(!conBase)("el enlace para entrar (R11: N2)", { timeout: 120_000 }, () => {
  let sql: Base;
  let invitada = "";

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const { data, error } = await servicio().auth.admin.createUser({ email: INVITADA, password: exigir("DEMO_PASSWORD"), email_confirm: true });
    if (error || !data.user) throw new Error("No se pudo crear la invitada de prueba");
    invitada = data.user.id;
    await sql`insert into perfiles (id, empresa_id, nombre, correo, rol, sede_id, activo) values (${invitada}, ${EMPRESA}, 'Invitada de prueba', ${INVITADA}, 'colaborador', null, true)`;
  });

  afterAll(async () => {
    if (!sql) return;
    try {
      await sql`delete from enlaces_de_acceso where empresa_id = ${EMPRESA}`;
      await sql`delete from bitacora where empresa_id = ${EMPRESA} and accion like 'enlace.%'`;
      if (invitada) await servicio().auth.admin.deleteUser(invitada);
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  const estadoDe = async (perfil: string, ahora?: string): Promise<string | undefined> => {
    const lista = await rpc<{ perfil_id: string; estado: string }[]>(await entrar("duena"), "personas_de_la_empresa", ahora ? { p_ahora: ahora } : {});
    return lista.find((p) => p.perfil_id === perfil)?.estado;
  };

  it("la dueña crea una invitación y la lee como pendiente; sirve una sola vez", async () => {
    const duena = await entrar("duena");
    const { huella } = nuevoEnlace();
    const id = await rpc<string>(duena, "enlace_crear", { p_perfil: invitada, p_tipo: "invitacion", p_huella: huella });
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await estadoDe(invitada)).toBe("Invitación pendiente");
    const admin = servicio();
    expect(await codigoDe(admin, "enlace_usar", { p_huella: huella })).toBe("CC018"); // sin aceptar el aviso de datos
    const { data, error } = await admin.rpc("enlace_usar", { p_huella: huella, p_aviso_version: "2026-11" });
    expect(error).toBeNull();
    expect((data as { perfil_id: string }[])[0]?.perfil_id).toBe(invitada);
    expect(await codigoDe(admin, "enlace_usar", { p_huella: huella, p_aviso_version: "2026-11" })).toBe("CC018");
    expect(await estadoDe(invitada)).toBe("Activo");
    const [fila] = await sql<{ aviso_datos_version: string; aviso_datos_aceptado_en: Date | null }[]>`select aviso_datos_version, aviso_datos_aceptado_en from enlaces_de_acceso where id = ${id}`;
    expect(fila?.aviso_datos_version).toBe("2026-11");
    expect(fila?.aviso_datos_aceptado_en).not.toBeNull();
  });

  it("eliminar una invitación usada falla con CC017", async () => {
    const [usada] = await sql<{ id: string }[]>`select id from enlaces_de_acceso where perfil_id = ${invitada} and usado_en is not null`;
    expect(await codigoDe(await entrar("duena"), "enlace_eliminar", { p_enlace: usada?.id })).toBe("CC017");
  });

  it("una invitación vencida no sirve y la persona sale «Invitación vencida»", async () => {
    const { huella } = nuevoEnlace();
    // La dueña la había invitado otra vez el 5 de noviembre y nadie usó ese enlace: reemplazó a los anteriores.
    const [vencida] = await sql<{ id: string }[]>`insert into enlaces_de_acceso (empresa_id, perfil_id, tipo, huella, creado_por, creado_en, vence_en)
              values (${EMPRESA}, ${invitada}, 'invitacion', ${huella}, ${idDe("duena")}, '2026-11-05T14:00:00Z', '2026-11-06T14:00:00Z') returning id`;
    await sql`update enlaces_de_acceso set reemplazado_por = ${vencida?.id ?? null} where perfil_id = ${invitada} and id <> ${vencida?.id ?? null}`;
    expect(await estadoDe(invitada, "2026-11-10T15:00:00Z")).toBe("Invitación vencida");
    expect(await codigoDe(servicio(), "enlace_usar", { p_huella: huella, p_aviso_version: "2026-11" })).toBe("CC018");
  });

  it("un enlace nuevo reemplaza al anterior, que deja de servir; y vence en 24 horas o menos", async () => {
    const duena = await entrar("duena");
    const yuliana = idDe("centro");
    const primero = nuevoEnlace();
    const segundo = nuevoEnlace();
    await rpc(duena, "enlace_crear", { p_perfil: yuliana, p_tipo: "contrasena", p_huella: primero.huella });
    await rpc(duena, "enlace_crear", { p_perfil: yuliana, p_tipo: "contrasena", p_huella: segundo.huella });
    const admin = servicio();
    expect(await codigoDe(admin, "enlace_usar", { p_huella: primero.huella })).toBe("CC018");
    expect(await codigoDe(admin, "enlace_usar", { p_huella: segundo.huella })).toBeNull();
    const largo = nuevoEnlace();
    await expect(sql`insert into enlaces_de_acceso (empresa_id, perfil_id, tipo, huella, creado_en, vence_en)
              values (${EMPRESA}, ${yuliana}, 'contrasena', ${largo.huella}, '2026-11-05T14:00:00Z', '2026-11-06T15:00:00Z')`).rejects.toMatchObject({ code: "23514" });
  });

  it("eliminar una invitación sin usar deja a la persona sin acceso", async () => {
    const duena = await entrar("duena");
    const { huella } = nuevoEnlace();
    const id = await rpc<string>(duena, "enlace_crear", { p_perfil: invitada, p_tipo: "invitacion", p_huella: huella });
    expect(await codigoDe(duena, "enlace_eliminar", { p_enlace: id })).toBeNull();
    expect(await estadoDe(invitada)).toBe("Sin acceso");
    await sql`update perfiles set activo = true where id = ${invitada}`;
  });

  it("contador, auxiliar y colaborador no leen la tabla ni llaman las funciones", async () => {
    for (const clave of ["contador", "auxiliar", "cable"] as const) {
      const cliente = await entrar(clave);
      const { data } = await cliente.from("enlaces_de_acceso").select("id");
      expect(data ?? [], clave).toEqual([]);
      expect(await codigoDe(cliente, "enlace_crear", { p_perfil: invitada, p_tipo: "contrasena", p_huella: nuevoEnlace().huella }), clave).toBe("42501");
      expect(await codigoDe(cliente, "enlace_usar", { p_huella: nuevoEnlace().huella }), clave).not.toBeNull();
      expect(await rpc<unknown[]>(cliente, "personas_de_la_empresa"), clave).toEqual([]);
    }
  });

  it("la huella no sale por la API ni en la bitácora", async () => {
    const duena = await entrar("duena");
    const { error } = await duena.from("enlaces_de_acceso").select("huella").limit(1);
    expect(error).not.toBeNull();
    const { data } = await duena.from("enlaces_de_acceso").select("id, tipo, vence_en").limit(5);
    expect((data ?? []).length).toBeGreaterThan(0);
    const huellas = await sql<{ huella: string }[]>`select huella from enlaces_de_acceso where empresa_id = ${EMPRESA}`;
    const [bitacora] = await sql<{ texto: string }[]>`select coalesce(string_agg(detalle::text, ' '), '') as texto from bitacora where empresa_id = ${EMPRESA} and accion like 'enlace.%'`;
    expect(bitacora?.texto.length).toBeGreaterThan(0);
    for (const { huella } of huellas) expect(bitacora?.texto.includes(huella)).toBe(false);
  });
});
