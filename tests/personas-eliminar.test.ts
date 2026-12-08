// R27 · Eliminar a una persona (D106 A, D114 [S]) contra la base de pruebas: sale de la lista, no entra más, lo que
// hizo queda en la bitácora con su nombre, su cuenta queda bloqueada, deshacer dentro de los 5 s la deja como estaba, la última dueña no se
// elimina y el mismo correo se puede invitar otra vez. También editar el nombre y el correo de una persona.
// Necesita la base sembrada (o la del demo) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/personas-eliminar.test.ts
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { completarEliminaciones, correoDeEliminada, deshacerEliminarPersona, editarPersona, eliminarPersona, invitarPersona, leerPersonas } from "../lib/personas";
import { VENTANA_EN_LA_BASE_S } from "../nucleo/deshacer";
import { EMPRESA, entrar, exigir, idDe, publico, sedeDe, servicio } from "./_sesion";

const conBase = process.env.ENTORNO === "pruebas";
const PREFIJO = "r27-eliminar-";
const correo = (n: string): string => `${PREFIJO}${n}@cecilia.test`;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!conBase)("eliminar a una persona (R27)", { timeout: 180_000 }, () => {
  let sql: Base;
  const creados: string[] = [];

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
  });

  afterAll(async () => {
    if (!sql) return;
    try {
      const filas = await sql<{ id: string }[]>`select id from perfiles where correo like ${`${PREFIJO}%`}`;
      const ids = [...new Set([...creados, ...filas.map((f) => f.id)])];
      if (ids.length > 0) {
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and (quien in ${sql(ids)} or entidad_id in ${sql(ids)} or detalle::text like ${`%${PREFIJO}%`} or detalle->>'usuario' like 'R27 %' or detalle->>'persona' like 'R27 %')`;
        await sql`delete from enlaces_de_acceso where perfil_id in ${sql(ids)}`;
        await sql`delete from permisos where perfil_id in ${sql(ids)}`;
        await sql`update perfiles set eliminada_por = null where eliminada_por in ${sql(ids)}`;
        await sql`delete from perfiles where id in ${sql(ids)}`;
        for (const id of ids) await servicio().auth.admin.deleteUser(id);
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  const deps = async () => ({ cliente: await entrar("duena"), admin: servicio(), empresaId: EMPRESA });

  // Daniela Prueba: colaboradora de Cable, con contraseña y algo hecho en la bitácora.
  async function daniela(n: string): Promise<{ id: string; correo: string }> {
    const c = correo(n);
    const r = await invitarPersona(await deps(), { nombre: "R27 Daniela Prueba", correo: c, rol: "colaborador", sedes: [sedeDe("Cable")], modulos: ["compras"], nomina: false });
    expect(r.ok, r.ok ? "" : r.mensaje).toBe(true);
    if (!r.ok) throw new Error(r.mensaje);
    creados.push(r.id);
    await servicio().auth.admin.updateUserById(r.id, { password: exigir("DEMO_PASSWORD") });
    await sql`insert into bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
      values (${EMPRESA}, ${r.id}, 'soporte.cargar', 'soportes', ${r.id}, ${sql.json({ prueba: PREFIJO })})`;
    return { id: r.id, correo: c };
  }

  const entra = async (c: string): Promise<boolean> => {
    const { error } = await publico().auth.signInWithPassword({ email: c, password: exigir("DEMO_PASSWORD") });
    return error === null;
  };

  it("eliminar la saca de la lista, no entra más y la bitácora conserva su nombre", async () => {
    const d = await daniela("a");
    const duena = await entrar("duena");
    expect(await entra(d.correo)).toBe(true);
    expect((await leerPersonas(duena)).some((p) => p.id === d.id)).toBe(true);

    const r = await eliminarPersona({ cliente: duena }, d.id);
    expect(r.ok, r.ok ? "" : r.mensaje).toBe(true);
    if (!r.ok) return;
    expect(r.nombre).toBe("R27 Daniela Prueba");
    expect(Date.parse(r.hasta) - Date.now()).toBeLessThanOrEqual(VENTANA_EN_LA_BASE_S * 1000 + 2000);
    // Sale de la lista ya, y se le quitó el acceso: la base no le da permisos aunque su cuenta de Auth siga.
    expect((await leerPersonas(duena)).some((p) => p.id === d.id)).toBe(false);
    const [pedido] = await sql<{ activo: boolean; eliminada_en: string | null }[]>`select activo, eliminada_en from perfiles where id = ${d.id}`;
    expect(pedido).toEqual({ activo: false, eliminada_en: null });

    // Mientras se puede deshacer, no se completa.
    expect(await completarEliminaciones(servicio(), EMPRESA)).not.toContain(d.id);

    await esperar((VENTANA_EN_LA_BASE_S + 1) * 1000);
    expect(await completarEliminaciones(servicio(), EMPRESA)).toContain(d.id);

    expect(await entra(d.correo)).toBe(false);
    // La cuenta no se borra (borraría la fila en cascada): queda bloqueada y con otro correo.
    const { data: cuenta } = await servicio().auth.admin.getUserById(d.id);
    expect(cuenta.user?.email).toBe(correoDeEliminada(d.id));
    expect(Date.parse(String(cuenta.user?.banned_until ?? ""))).toBeGreaterThan(Date.now() + 50 * 365 * 86_400_000);
    const [fila] = await sql<{ activo: boolean; eliminada: boolean; por: string | null }[]>`select activo, eliminada_en is not null as eliminada, eliminada_por as por from perfiles where id = ${d.id}`;
    expect(fila).toEqual({ activo: false, eliminada: true, por: idDe("duena") });
    expect((await sql`select 1 from permisos where perfil_id = ${d.id}`).length).toBe(0);

    // La bitácora: lo que hizo sigue con su nombre, y la eliminación también.
    const { data: nombres } = await duena.rpc("nombres_de_la_empresa");
    expect((nombres as { id: string; nombre: string }[]).find((n) => n.id === d.id)?.nombre).toBe("R27 Daniela Prueba");
    const suyas = await sql`select accion from bitacora where quien = ${d.id}`;
    expect(suyas.map((s) => s.accion)).toContain("soporte.cargar");
    const [eliminacion] = await sql<{ quien: string; usuario: string }[]>`select quien, detalle->>'usuario' as usuario from bitacora where accion = 'persona.eliminar' and entidad_id = ${d.id}`;
    expect(eliminacion).toEqual({ quien: idDe("duena"), usuario: "R27 Daniela Prueba" });

    // Pasada la ventana, deshacer ya no sirve.
    const tarde = await deshacerEliminarPersona({ cliente: duena }, d.id);
    expect(tarde.ok).toBe(false);

    // El mismo correo se puede invitar otra vez: es otra persona, con otra cuenta.
    const otra = await invitarPersona(await deps(), { nombre: "R27 Daniela Prueba", correo: d.correo, rol: "colaborador", sedes: [sedeDe("Cable")], modulos: ["compras"], nomina: false });
    expect(otra.ok, otra.ok ? "" : otra.mensaje).toBe(true);
    if (otra.ok) {
      creados.push(otra.id);
      expect(otra.id).not.toBe(d.id);
    }
  });

  it("deshacer dentro de los 5 s la deja como estaba", async () => {
    const d = await daniela("b");
    const duena = await entrar("duena");
    const antes = (await leerPersonas(duena)).find((p) => p.id === d.id);
    const permisosAntes = await sql`select modulo, sede_id, accion from permisos where perfil_id = ${d.id} order by 1, 2, 3`;

    const r = await eliminarPersona({ cliente: duena }, d.id);
    expect(r.ok).toBe(true);
    const deshecho = await deshacerEliminarPersona({ cliente: duena }, d.id);
    expect(deshecho.ok, deshecho.ok ? "" : deshecho.mensaje).toBe(true);

    expect((await leerPersonas(duena)).find((p) => p.id === d.id)).toEqual(antes);
    expect(await sql`select modulo, sede_id, accion from permisos where perfil_id = ${d.id} order by 1, 2, 3`).toEqual(permisosAntes);
    await esperar((VENTANA_EN_LA_BASE_S + 1) * 1000);
    expect(await completarEliminaciones(servicio(), EMPRESA)).not.toContain(d.id);
    expect(await entra(d.correo)).toBe(true);
  });

  it("la única dueña no se elimina, ni nadie que no sea dueña elimina", async () => {
    const duena = await entrar("duena");
    const yo = await eliminarPersona({ cliente: duena }, idDe("duena"));
    expect(yo.ok).toBe(false);
    // La base lo hace cumplir aunque alguien salte la pantalla: quitarle el acceso a la última dueña es CC016.
    await expect(sql`update perfiles set activo = false where id = ${idDe("duena")}`).rejects.toMatchObject({ code: "CC016" });

    const d = await daniela("c");
    const contador = await entrar("contador");
    const r = await eliminarPersona({ cliente: contador }, d.id);
    expect(r.ok).toBe(false);
    expect((await leerPersonas(duena)).some((p) => p.id === d.id)).toBe(true);
  });

  it("edita el nombre y el correo de una persona, también en su cuenta", async () => {
    const d = await daniela("d");
    const r = await editarPersona(await deps(), d.id, { nombre: "R27 Daniela Prueba Gómez", correo: correo("d2") });
    expect(r.ok, r.ok ? "" : r.mensaje).toBe(true);
    const [fila] = await sql<{ nombre: string; correo: string }[]>`select nombre, correo from perfiles where id = ${d.id}`;
    expect(fila).toEqual({ nombre: "R27 Daniela Prueba Gómez", correo: correo("d2") });
    const { data: cuenta } = await servicio().auth.admin.getUserById(d.id);
    expect(cuenta.user?.email).toBe(correo("d2"));
    expect(await entra(correo("d2"))).toBe(true);

    // El correo de otra persona activa no se toma.
    const repetido = await editarPersona(await deps(), d.id, { nombre: "R27 Daniela Prueba", correo: "cable@cecilia.test" });
    expect(repetido.ok).toBe(false);
    // Solo la dueña edita.
    const contador = await editarPersona({ cliente: await entrar("contador"), admin: servicio(), empresaId: EMPRESA }, d.id, { nombre: "R27 Otro", correo: correo("d3") });
    expect(contador.ok).toBe(false);
  });
});
