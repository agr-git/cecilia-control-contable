// R15 · Personas y accesos contra la base de pruebas: invitar sin contraseña y con enlace, el enlace que se muestra una
// vez y nunca queda en la bitácora, quitar y devolver el acceso, eliminar la invitación y deshacerlo, el permiso de
// nómina, cambiar el rol y la lista de personas con su estado y su último ingreso.
// Necesita la base sembrada (o la del demo) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/personas.test.ts
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { huellaDeEnlace } from "../nucleo/ingreso";
import {
  cambiarNomina,
  cambiarRol,
  devolverAcceso,
  guardarMatrizDe,
  eliminarInvitacion,
  enlaceNuevo,
  invitarPersona,
  leerPersonas,
  quitarAcceso,
  restaurarInvitacion,
} from "../lib/personas";
import { EMPRESA, entrar, idDe, sedeDe, servicio } from "./_sesion";

const conBase = process.env.ENTORNO === "pruebas";
const PREFIJO = "r15-personas-";
const correo = (n: string): string => `${PREFIJO}${n}@cecilia.test`;

describe.skipIf(!conBase)("personas y accesos (R15)", { timeout: 120_000 }, () => {
  let sql: Base;
  const creados: string[] = [];

  // Borra lo que dejó la prueba, también lo de una corrida anterior cortada a medias: R29 (27/11/2026) encontró dos
  // cuentas de `auth.users` con el prefijo y sin perfil (la base se frenó entre borrar el perfil y borrar la cuenta),
  // y la corrida siguiente ya no pudo invitar con esos correos.
  const limpiar = async (): Promise<void> => {
    const filas = await sql<{ id: string }[]>`select id from perfiles where correo like ${`${PREFIJO}%`}`;
    const { data } = await servicio().auth.admin.listUsers({ perPage: 1000 });
    const cuentas = (data?.users ?? []).filter((u) => u.email?.startsWith(PREFIJO)).map((u) => u.id);
    const ids = [...new Set([...creados, ...filas.map((f) => f.id), ...cuentas])];
    if (ids.length > 0) {
      await sql`delete from bitacora where empresa_id = ${EMPRESA} and (quien in ${sql(ids)} or entidad_id in ${sql(ids)} or detalle::text like ${`%${PREFIJO}%`} or detalle->>'persona' like 'R15 %')`;
      await sql`delete from enlaces_de_acceso where perfil_id in ${sql(ids)}`;
      await sql`delete from permisos where perfil_id in ${sql(ids)}`;
      await sql`delete from perfiles where id in ${sql(ids)}`;
      for (const id of ids) await servicio().auth.admin.deleteUser(id);
    }
  };

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    await limpiar();
  });

  afterAll(async () => {
    if (!sql) return;
    try {
      await limpiar();
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  const deps = async () => ({ cliente: await entrar("duena"), admin: servicio(), empresaId: EMPRESA });

  it("invita a un colaborador de Cable con un módulo: la cuenta sin contraseña, los permisos justos y un enlace que la bitácora no guarda", async () => {
    const r = await invitarPersona(await deps(), { nombre: "R15 Colaborador", correo: correo("colab"), rol: "colaborador", sedes: [sedeDe("Cable")], modulos: ["compras"], nomina: false });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    creados.push(r.id);
    expect(r.enlace).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(r.resumen).toBe("Invitaste a R15 Colaborador como Colaborador de sede en Cable.");

    const { data: cuenta } = await servicio().auth.admin.getUserById(r.id);
    // Sin contraseña: no puede entrar hasta usar el enlace.
    const { error } = await (await import("./_sesion")).publico().auth.signInWithPassword({ email: correo("colab"), password: "cualquier-cosa-123" });
    expect(error).not.toBeNull();
    expect(cuenta.user?.email).toBe(correo("colab"));

    const permisos = await sql<{ modulo: string; accion: string; sede_id: string }[]>`select modulo, accion, sede_id from permisos where perfil_id = ${r.id} order by accion`;
    expect(permisos).toEqual([
      { modulo: "compras", accion: "cargar", sede_id: sedeDe("Cable") },
      { modulo: "compras", accion: "ver", sede_id: sedeDe("Cable") },
    ]);

    const huella = huellaDeEnlace(r.enlace);
    const [enlace] = await sql<{ tipo: string; huella: string }[]>`select tipo, huella from enlaces_de_acceso where perfil_id = ${r.id}`;
    expect(enlace).toEqual({ tipo: "invitacion", huella });
    const rastro = await sql<{ texto: string }[]>`select detalle::text as texto from bitacora where empresa_id = ${EMPRESA} and creado_en > now() - interval '5 minutes'`;
    for (const f of rastro) {
      expect(f.texto).not.toContain(r.enlace);
      expect(f.texto).not.toContain(huella);
    }

    const personas = await leerPersonas(await entrar("duena"));
    const fila = personas.find((x) => x.id === r.id);
    expect(fila?.estado.estado).toBe("Invitación pendiente");
    expect(fila?.ultimoIngreso).toBeNull();
  });

  it("un correo repetido no crea nada y dice de quién es", async () => {
    const r = await invitarPersona(await deps(), { nombre: "R15 Repetido", correo: "cable@cecilia.test", rol: "colaborador", sedes: [sedeDe("Cable")], modulos: ["compras"], nomina: false });
    expect(r).toEqual({ ok: false, campo: "correo", mensaje: expect.stringMatching(/^Ese correo ya es de .+\. Usa otro o abre su ficha\.$/) });
  });

  it("solo la dueña invita: el contador no", async () => {
    const r = await invitarPersona({ cliente: await entrar("contador"), admin: servicio(), empresaId: EMPRESA }, { nombre: "R15 Del contador", correo: correo("del-contador"), rol: "colaborador", sedes: [sedeDe("Cable")], modulos: [], nomina: false });
    expect(r.ok).toBe(false);
    const filas = await sql`select id from perfiles where correo = ${correo("del-contador")}`;
    expect(filas.length).toBe(0);
  });

  it("el contador invitado sin nómina no la tiene; con la casilla, sí; la nómina se da y se quita desde la ficha", async () => {
    const d = await deps();
    const r = await invitarPersona(d, { nombre: "R15 Contador", correo: correo("contador"), rol: "contador", sedes: [], modulos: [], nomina: false });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    creados.push(r.id);
    const nomina = async () => (await sql`select 1 from permisos where perfil_id = ${r.id} and modulo = 'nomina'`).length;
    expect(await nomina()).toBe(0);
    expect(await cambiarNomina(d, r.id, true)).toMatchObject({ ok: true });
    expect(await nomina()).toBe(3);
    expect(await cambiarNomina(d, r.id, false)).toMatchObject({ ok: true });
    expect(await nomina()).toBe(0);
    // A un colaborador no se le da.
    expect((await cambiarNomina(d, idDe("cable"), true)).ok).toBe(false);
  });

  it("un enlace nuevo reemplaza al anterior; eliminar la invitación la deja sin acceso y deshacerlo la devuelve con el mismo enlace", async () => {
    const d = await deps();
    const r = await invitarPersona(d, { nombre: "R15 Eliminada", correo: correo("eliminada"), rol: "colaborador", sedes: [sedeDe("Centro")], modulos: [], nomina: false });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    creados.push(r.id);
    const nuevo = await enlaceNuevo(d, r.id);
    expect(nuevo.ok).toBe(true);
    if (!nuevo.ok) return;
    expect(nuevo.enlace).not.toBe(r.enlace);
    const vivos = await sql`select 1 from enlaces_de_acceso where perfil_id = ${r.id} and reemplazado_por is null and usado_en is null and eliminado_en is null`;
    expect(vivos.length).toBe(1);

    const eliminada = await eliminarInvitacion(d, r.id);
    expect(eliminada.ok).toBe(true);
    if (!eliminada.ok) return;
    let fila = (await leerPersonas(d.cliente)).find((x) => x.id === r.id);
    expect(fila?.estado.estado).toBe("Sin acceso");

    expect(await restaurarInvitacion(d, eliminada.enlaceId)).toEqual({ ok: true });
    fila = (await leerPersonas(d.cliente)).find((x) => x.id === r.id);
    expect(fila?.estado.estado).toBe("Invitación pendiente");
    const [vivo] = await sql<{ huella: string }[]>`select huella from enlaces_de_acceso where perfil_id = ${r.id} and eliminado_en is null and reemplazado_por is null`;
    expect(vivo?.huella).toBe(huellaDeEnlace(nuevo.enlace));
  });

  it("deshacer la eliminación vence: pasada la ventana, la base lo niega", async () => {
    const d = await deps();
    const r = await invitarPersona(d, { nombre: "R15 Tarde", correo: correo("tarde"), rol: "colaborador", sedes: [sedeDe("Centro")], modulos: [], nomina: false });
    if (!r.ok) throw new Error(r.mensaje);
    creados.push(r.id);
    const eliminada = await eliminarInvitacion(d, r.id);
    if (!eliminada.ok) throw new Error(eliminada.mensaje);
    await sql`update enlaces_de_acceso set eliminado_en = now() - interval '1 minute' where id = ${eliminada.enlaceId}`;
    const tarde = await restaurarInvitacion(d, eliminada.enlaceId);
    expect(tarde.ok).toBe(false);
  });

  it("quitar el acceso y devolverlo; a la única dueña, la base se lo niega con la razón", async () => {
    const d = await deps();
    const r = await invitarPersona(d, { nombre: "R15 Quitada", correo: correo("quitada"), rol: "auxiliar", sedes: [], modulos: [], nomina: false });
    if (!r.ok) throw new Error(r.mensaje);
    creados.push(r.id);
    expect(await quitarAcceso(d, r.id)).toEqual({ ok: true, nombre: "R15 Quitada" });
    expect((await leerPersonas(d.cliente)).find((x) => x.id === r.id)?.estado.estado).toBe("Sin acceso");
    expect(await devolverAcceso(d, r.id)).toEqual({ ok: true, nombre: "R15 Quitada" });
    expect((await leerPersonas(d.cliente)).find((x) => x.id === r.id)?.estado.estado).not.toBe("Sin acceso");

    const yo = await quitarAcceso(d, idDe("duena"));
    expect(yo).toEqual({ ok: false, mensaje: "Eres la única dueña. Para quitarte el acceso, primero nombra a otra persona como dueña." });
  });

  it("cambiar el rol deja los permisos del rol nuevo; a la única dueña no se le cambia", async () => {
    const d = await deps();
    const r = await invitarPersona(d, { nombre: "R15 Cambia", correo: correo("cambia"), rol: "colaborador", sedes: [sedeDe("Cable")], modulos: ["compras"], nomina: false });
    if (!r.ok) throw new Error(r.mensaje);
    creados.push(r.id);
    expect((await cambiarRol(d, r.id, "auxiliar", null)).ok).toBe(true);
    const [perfil] = await sql<{ rol: string; sede_id: string | null }[]>`select rol, sede_id from perfiles where id = ${r.id}`;
    expect(perfil).toEqual({ rol: "auxiliar", sede_id: null });
    const acciones = await sql<{ accion: string }[]>`select distinct accion from permisos where perfil_id = ${r.id} order by accion`;
    expect(acciones.map((a) => a.accion)).toEqual(["aprobar", "cargar", "ver"]);
    expect((await sql`select 1 from permisos where perfil_id = ${r.id} and modulo = 'nomina'`).length).toBe(0);

    const duena = await cambiarRol(d, idDe("duena"), "contador", null);
    expect(duena.ok).toBe(false);
  });

  it("la lista: la dueña ve a todos con su estado y la fecha del último ingreso sin hora; el contador, nada", async () => {
    const personas = await leerPersonas(await entrar("duena"));
    const yo = personas.find((x) => x.id === idDe("duena"));
    expect(yo?.esTu).toBe(true);
    expect(yo?.estado.estado).toBe("Activo");
    expect(yo?.ultimoIngreso ?? "").toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(personas.find((x) => x.id === idDe("cable"))?.sedes).toBe("Cable");
    expect(await leerPersonas(await entrar("contador"))).toEqual([]);
  });
  it("revisión R15: la matriz solo da las acciones del rol y no toca a la dueña; a una dueña no se le copia un enlace para entrar", async () => {
    const d = await deps();
    const r = await invitarPersona(d, { nombre: "R15 Matriz", correo: correo("matriz"), rol: "colaborador", sedes: [sedeDe("Cable")], modulos: ["compras"], nomina: false });
    if (!r.ok) throw new Error(r.mensaje);
    creados.push(r.id);
    const m = await guardarMatrizDe(d, r.id, [
      { modulo: "compras", sede_id: sedeDe("Cable"), accion: "ver" },
      { modulo: "compras", sede_id: sedeDe("Cable"), accion: "aprobar" },
      { modulo: "compras", sede_id: null, accion: "cerrar" },
    ]);
    expect(m.ok).toBe(true);
    const acciones = await sql<{ accion: string }[]>`select accion from permisos where perfil_id = ${r.id}`;
    expect(acciones.map((a) => a.accion)).toEqual(["ver"]);
    expect((await guardarMatrizDe(d, idDe("duena"), [])).ok).toBe(false);
    expect((await sql`select 1 from permisos where perfil_id = ${idDe("duena")}`).length).toBeGreaterThan(0);
    const propio = await enlaceNuevo(d, idDe("duena"));
    expect(propio.ok).toBe(false);
    // Y la base también lo niega (112).
    const { error } = await d.cliente.rpc("enlace_crear", { p_perfil: idDe("duena"), p_tipo: "contrasena", p_huella: "a".repeat(64) });
    expect(error?.code).toBe("42501");
  });

  it("revisión R15: deshacer la eliminación no revive un enlace si ya hay uno más nuevo", async () => {
    const d = await deps();
    const r = await invitarPersona(d, { nombre: "R15 Revive", correo: correo("revive"), rol: "colaborador", sedes: [sedeDe("Centro")], modulos: [], nomina: false });
    if (!r.ok) throw new Error(r.mensaje);
    creados.push(r.id);
    const eliminada = await eliminarInvitacion(d, r.id);
    if (!eliminada.ok) throw new Error(eliminada.mensaje);
    await devolverAcceso(d, r.id);
    const nuevo = await enlaceNuevo(d, r.id);
    expect(nuevo.ok).toBe(true);
    expect((await restaurarInvitacion(d, eliminada.enlaceId)).ok).toBe(false);
  });
});
