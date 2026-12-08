// R14 contra la base de pruebas: ingresar con contraseña, el bloqueo por cuenta, cada correo sembrado con
// DEMO_PASSWORD (R22, antes «Usuarios de prueba»), ?volver= con rutas propias y la invitación que sirve una vez. Llama lib/ingreso.ts, lo mismo que llaman
// las acciones del servidor, con clientes de Supabase sin cookies. Necesita la base sembrada y la deja como estaba.
//   ENTORNO=pruebas pnpm vitest run tests/ingreso.test.ts
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aceptarEnlace, ingresarConContrasena, leerEnlace, type Dependencias } from "../lib/ingreso";
import { cuentaDeCorreo, nuevoEnlace } from "../nucleo/ingreso";
import { abrirBase, type Base } from "../scripts/_base";
import { enlaceNuevoDelDemo } from "../scripts/_demo-rediseno";
import { EMPRESA, PERSONAS, exigir, idDe, publico, sedeDe, servicio } from "./_sesion";

const conBase = process.env.ENTORNO === "pruebas";
const INVITADA = "invitada-r14@cecilia.test";
const BLOQUEO = "bloqueo-r14@cecilia.test"; // no existe: el bloqueo es por cuenta, exista o no
const CONTRASENA_NUEVA = "cafe-de-la-sede-r14";

describe.skipIf(!conBase)("ingresar (R14)", { timeout: 120_000 }, () => {
  let sql: Base;
  let invitada = "";
  const vistos: string[] = []; // enlaces y contraseñas que no pueden aparecer en la bitácora

  const deps = (): Dependencias => ({ sesion: publico(), servicio: servicio() });

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const { data, error } = await servicio().auth.admin.createUser({ email: INVITADA, email_confirm: true });
    if (error || !data.user) throw new Error("No se pudo crear la invitada de prueba");
    invitada = data.user.id;
    await sql`insert into perfiles (id, empresa_id, nombre, correo, rol, sede_id, activo) values (${invitada}, ${EMPRESA}, 'Invitada de R14', ${INVITADA}, 'colaborador', ${sedeDe("Cable")}, true)`;
  });

  afterAll(async () => {
    if (!sql) return;
    try {
      await sql`delete from intentos_de_ingreso where cuenta in ${sql([cuentaDeCorreo(BLOQUEO), cuentaDeCorreo(PERSONAS.duena), cuentaDeCorreo(PERSONAS.contador), cuentaDeCorreo(INVITADA)])}`;
      if (invitada) {
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and (quien = ${invitada} or detalle->>'persona' = 'Invitada de R14')`;
        await sql`delete from enlaces_de_acceso where perfil_id = ${invitada}`;
        await sql`delete from perfiles where id = ${invitada}`;
      }
      if (invitada) await servicio().auth.admin.deleteUser(invitada);
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  const invitar = async (desde: Date, horas = 24): Promise<string> => {
    const { enlace, huella } = nuevoEnlace();
    vistos.push(enlace, huella);
    const vence = new Date(desde.getTime() + horas * 3_600_000);
    await sql`insert into enlaces_de_acceso (empresa_id, perfil_id, tipo, huella, creado_por, creado_en, vence_en)
              values (${EMPRESA}, ${invitada}, 'invitacion', ${huella}, ${idDe("duena")}, ${desde}, ${vence})`;
    return enlace;
  };

  it("entra con correo y contraseña y llega a su inicio", async () => {
    const r = await ingresarConContrasena({ correo: ` ${PERSONAS.duena.toUpperCase()} `, contrasena: exigir("DEMO_PASSWORD") }, deps());
    expect(r).toEqual({ tipo: "ok", destino: "/panel" });
  });

  it("el error no dice qué campo falló: correo que no existe y contraseña equivocada dan lo mismo", async () => {
    const malCorreo = await ingresarConContrasena({ correo: BLOQUEO, contrasena: "no-es-esta-1" }, deps());
    const malaClave = await ingresarConContrasena({ correo: PERSONAS.contador, contrasena: "no-es-esta-1" }, deps());
    expect(malCorreo.tipo).toBe("no-coinciden");
    expect(malaClave.tipo).toBe("no-coinciden");
    expect(malaClave).toEqual({ tipo: "no-coinciden", quedan: 4 });
    // Un acierto reinicia la cuenta del contador.
    expect((await ingresarConContrasena({ correo: PERSONAS.contador, contrasena: exigir("DEMO_PASSWORD") }, deps())).tipo).toBe("ok");
  });

  it("al quinto fallo pide esperar 15 minutos y el sexto ni se intenta", async () => {
    const resultados = [];
    for (let i = 0; i < 4; i += 1) resultados.push(await ingresarConContrasena({ correo: BLOQUEO, contrasena: `mala-${i}-xyz` }, deps()));
    expect(resultados.map((r) => r.tipo)).toEqual(["no-coinciden", "no-coinciden", "no-coinciden", "intentos"]);
    // El sexto: ni con la contraseña llega a Supabase. Se cuenta con un cliente que anota si lo llamaron.
    const d = deps();
    let llamadas = 0;
    const original = d.sesion.auth.signInWithPassword.bind(d.sesion.auth);
    d.sesion.auth.signInWithPassword = (async (...args: Parameters<typeof original>) => {
      llamadas += 1;
      return original(...args);
    }) as typeof original;
    expect((await ingresarConContrasena({ correo: BLOQUEO, contrasena: "otra-mas-xyz" }, d)).tipo).toBe("intentos");
    expect(llamadas).toBe(0);
    const [cuenta] = await sql<{ n: number }[]>`select count(*)::int as n from intentos_de_ingreso where cuenta = ${cuentaDeCorreo(BLOQUEO)}`;
    expect(cuenta?.n).toBe(5);
    const [claro] = await sql<{ n: number }[]>`select count(*)::int as n from intentos_de_ingreso where cuenta like '%@%'`;
    expect(claro?.n).toBe(0);
  });

  it("?volver= con una ruta propia vuelve ahí; con una ajena se ignora", async () => {
    const clave = exigir("DEMO_PASSWORD");
    expect(await ingresarConContrasena({ correo: PERSONAS.duena, contrasena: clave, volver: "/accesos" }, deps())).toEqual({ tipo: "ok", destino: "/accesos" });
    expect(await ingresarConContrasena({ correo: PERSONAS.duena, contrasena: clave, volver: "https://malo.test/accesos" }, deps())).toEqual({ tipo: "ok", destino: "/panel" });
    expect(await ingresarConContrasena({ correo: PERSONAS.duena, contrasena: clave, volver: "//malo.test" }, deps())).toEqual({ tipo: "ok", destino: "/panel" });
  });

  // R22: reemplaza las dos pruebas de «Usuarios de prueba» (R14), que se fue. Cada persona sembrada entra con su
  // correo y DEMO_PASSWORD por el mismo camino que la pantalla; quien tiene la invitación sin usar no tiene contraseña
  // y no entra (D132: entra al aceptar su enlace).
  it("R22: los seis correos sembrados entran con DEMO_PASSWORD a su inicio; la invitada sin aceptar no entra", async () => {
    const inicio: Record<string, string> = { duena: "/panel", contador: "/inicio", auxiliar: "/tu-dia", centro: "/mi-sede", cable: "/mi-sede", circunvalar: "/mi-sede" };
    for (const [clave, correo] of Object.entries(PERSONAS)) {
      expect(correo, clave).toMatch(/@cecilia\.test$/);
      expect(await ingresarConContrasena({ correo, contrasena: exigir("DEMO_PASSWORD") }, deps()), clave).toEqual({ tipo: "ok", destino: inicio[clave] });
    }
    expect(PERSONAS.duena).toBe("cecilia@cecilia.test");
    await invitar(new Date());
    expect((await ingresarConContrasena({ correo: INVITADA, contrasena: exigir("DEMO_PASSWORD") }, deps())).tipo).toBe("no-coinciden");
    await sql`delete from intentos_de_ingreso where cuenta in ${sql([INVITADA, ...Object.values(PERSONAS)].map(cuentaDeCorreo))}`;
  });

  it("la invitación dice quién invita, como qué y en qué sede; se acepta una vez y entra", async () => {
    const enlace = await invitar(new Date());
    const leido = await leerEnlace(enlace, servicio());
    expect(leido).toMatchObject({ tipo: "vivo", enlace: "invitacion", empresa: expect.stringContaining("Restaurantes Cecilia"), rol: "colaborador", sede: "Cable", correo: INVITADA, quienInvita: expect.stringContaining("Cecilia Marulanda") });
    // Sin aceptar el aviso de datos, o con una contraseña corta, no se gasta el enlace.
    expect(await aceptarEnlace({ enlace, contrasena: CONTRASENA_NUEVA, aviso: false }, deps())).toMatchObject({ tipo: "invalido", campo: "aviso" });
    expect(await aceptarEnlace({ enlace, contrasena: "corta", aviso: true }, deps())).toEqual({ tipo: "invalido", campo: "contrasena", mensaje: "Usa al menos 8 caracteres." });
    expect((await leerEnlace(enlace, servicio())).tipo).toBe("vivo");
    vistos.push(CONTRASENA_NUEVA);
    expect(await aceptarEnlace({ enlace, contrasena: CONTRASENA_NUEVA, aviso: true }, deps())).toEqual({ tipo: "ok", destino: "/mi-sede" });
    // Ya puede ingresar con su contraseña.
    expect(await ingresarConContrasena({ correo: INVITADA, contrasena: CONTRASENA_NUEVA }, deps())).toEqual({ tipo: "ok", destino: "/mi-sede" });
    // El mismo enlace ya no sirve.
    expect((await leerEnlace(enlace, servicio())).tipo).toBe("no-sirve");
    expect(await aceptarEnlace({ enlace, contrasena: "otra-contrasena-1", aviso: true }, deps())).toEqual({ tipo: "no-sirve" });
    const [fila] = await sql<{ aviso_datos_version: string | null }[]>`select aviso_datos_version from enlaces_de_acceso where perfil_id = ${invitada} and usado_en is not null`;
    expect(fila?.aviso_datos_version).toMatch(/^\d{4}-\d{2}/);
  });

  it("la invitación vencida no sirve, y un enlace que no existe tampoco", async () => {
    const vencido = await invitar(new Date(Date.now() - 48 * 3_600_000));
    expect((await leerEnlace(vencido, servicio())).tipo).toBe("no-sirve");
    expect(await aceptarEnlace({ enlace: vencido, contrasena: CONTRASENA_NUEVA, aviso: true }, deps())).toEqual({ tipo: "no-sirve" });
    expect((await leerEnlace(nuevoEnlace().enlace, servicio())).tipo).toBe("no-sirve");
    expect((await leerEnlace("no-es-un-enlace", servicio())).tipo).toBe("no-sirve");
  });

  it("el enlace de contraseña nueva cambia la contraseña sin pedir el aviso", async () => {
    const { enlace, huella } = nuevoEnlace();
    vistos.push(enlace, huella);
    await sql`insert into enlaces_de_acceso (empresa_id, perfil_id, tipo, huella, creado_por, vence_en)
              values (${EMPRESA}, ${invitada}, 'contrasena', ${huella}, ${idDe("duena")}, now() + interval '1 hour')`;
    expect(await leerEnlace(enlace, servicio())).toMatchObject({ tipo: "vivo", enlace: "contrasena" });
    const otra = "otra-contrasena-r14";
    vistos.push(otra);
    expect(await aceptarEnlace({ enlace, contrasena: otra, aviso: false }, deps())).toEqual({ tipo: "ok", destino: "/mi-sede" });
    expect((await ingresarConContrasena({ correo: INVITADA, contrasena: otra }, deps())).tipo).toBe("ok");
  });

  it("a quien le quitaron el acceso: «sin acceso», también por el enlace", async () => {
    const enlace = await invitar(new Date());
    await sql`update perfiles set activo = false where id = ${invitada}`;
    expect((await leerEnlace(enlace, servicio())).tipo).toBe("sin-acceso");
    expect((await ingresarConContrasena({ correo: INVITADA, contrasena: "otra-contrasena-r14" }, deps())).tipo).toBe("sin-acceso");
    await sql`update perfiles set activo = true where id = ${invitada}`;
  });

  it("pnpm demo --enlace: un enlace nuevo que reemplaza al anterior; la base guarda solo su huella", async () => {
    const anterior = await invitar(new Date());
    const { enlace } = await enlaceNuevoDelDemo(sql, EMPRESA, INVITADA);
    vistos.push(enlace);
    expect((await leerEnlace(anterior, servicio())).tipo).toBe("no-sirve");
    expect(await leerEnlace(enlace, servicio())).toMatchObject({ tipo: "vivo", enlace: "invitacion", correo: INVITADA });
    const [guardado] = await sql<{ n: number }[]>`select count(*)::int as n from enlaces_de_acceso where huella = ${enlace}`;
    expect(guardado?.n).toBe(0);
    await expect(enlaceNuevoDelDemo(sql, EMPRESA, "nadie-r14@cecilia.test")).rejects.toThrow(/Corre antes/);
  });

  it("ningún enlace, huella ni contraseña en la bitácora", async () => {
    const [b] = await sql<{ texto: string }[]>`select coalesce(string_agg(detalle::text || ' ' || coalesce(entidad_id, ''), ' '), '') as texto from bitacora where empresa_id = ${EMPRESA} and creado_en > now() - interval '1 hour'`;
    expect(vistos.length).toBeGreaterThan(4);
    for (const secreto of [...vistos, exigir("DEMO_PASSWORD")]) expect(b?.texto.includes(secreto), "un secreto en la bitácora").toBe(false);
  });
});
