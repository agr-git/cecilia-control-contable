// Criterio de hecho de B2, punto 2: los roles entran (desde R22, con su correo y la contraseña de prueba) y llegan a su pantalla de inicio.
// Recorre la aplicación levantada (`pnpm dev`) como lo haría un navegador sin JavaScript: pide /ingreso,
// envía el formulario de ingreso de cada usuario y sigue la redirección con la cookie que recibe.
// Solo corre si se le dice dónde está la aplicación:
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/recorrido.test.ts
// La lanza `ENTORNO=pruebas pnpm recorrido http://localhost:3001`. Sin URL_APP queda saltada.
// La última prueba crea un usuario con `crearUsuario` (R15: antes, por el formulario de Accesos); al terminar lo borra, con sus rastros en
// la bitácora, por la conexión de migraciones: la base queda como estaba.
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearUsuario } from "../lib/accesos";
import { AYUDA } from "../nucleo/ayuda";
import { generarMes } from "../simulador/index";
import { abrirBase, type Base } from "../scripts/_base";
import { Navegador, URL_APP, visible } from "./_navegador";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

describe.skipIf(!activa)("recorrido por rol (hecho cuando 2 y 4)", () => {
  const mes = generarMes();
  const CABLE = String(mes.tablas.sedes.find((s) => s.nombre === "Cable")?.id ?? "");
  const correoNuevo = `recorrido-${randomUUID().slice(0, 8)}@cecilia.test`;
  const nombreNuevo = `Persona del recorrido ${correoNuevo.slice(10, 18)}`;
  let sql: Base;
  let inicio = "";

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
  });

  afterAll(async () => {
    if (!sql) return;
    const [nuevo] = await sql<{ id: string }[]>`select id from perfiles where correo = ${correoNuevo}`;
    if (inicio) await sql`delete from bitacora where empresa_id = ${mes.empresaId} and creado_en >= ${inicio}::timestamptz`;
    if (nuevo) {
      const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", { auth: { persistSession: false, autoRefreshToken: false } });
      await admin.auth.admin.deleteUser(nuevo.id);
    }
    await sql.end({ timeout: 5 });
  }, 60_000);

  it("sin sesión, cualquier pantalla manda al ingreso, y el ingreso no pinta ninguna contraseña", async () => {
    const anonimo = new Navegador();
    for (const ruta of ["/", "/panel", "/accesos", "/bitacora", "/mi-sede", "/bandeja"]) {
      const respuesta = await anonimo.pedir(ruta);
      expect(respuesta.estado, ruta).toBeGreaterThanOrEqual(300);
      expect(respuesta.destino, ruta).toBe("/ingreso");
    }
    const ingreso = await anonimo.pedir("/ingreso");
    expect(ingreso.estado).toBe(200);
    const texto = visible(ingreso.html);
    // R22: correo y contraseña, como en la vida real; ningún botón por persona ni la lista de personas sembradas.
    for (const nombre of ["Cecilia Marulanda", "Hernán Ospina", "Natalia Restrepo", "Yuliana Cardona", "Brayan Giraldo", "Luz Dary Henao"]) expect(texto).not.toContain(nombre);
    expect(texto).not.toContain("Usuarios de prueba");
    expect(texto).toContain("Correo");
    expect(texto).toContain("Contraseña");
    const contrasena = process.env.DEMO_PASSWORD ?? "";
    expect(contrasena.length).toBeGreaterThan(0);
    expect(ingreso.html.includes(contrasena)).toBe(false);
    // R14: el campo de la contraseña va vacío.
    for (const campo of ingreso.html.match(/<input[^>]*type="password"[^>]*>/g) ?? []) expect(campo).not.toMatch(/\svalue="[^"]/);
  }, 120_000);

  it("la dueña entra con su correo y la contraseña, llega al cierre por sede y ve septiembre cerrado y octubre con una sede atrasada", async () => {
    const duena = new Navegador();
    const entrada = await duena.ingresar("Cecilia Marulanda");
    expect(entrada.destino).toBe("/panel");
    expect((await duena.pedir("/")).destino).toBe("/panel");

    // R16: el inicio de la dueña dice cómo va cada sede en una línea; el cierre se mudó a «Cierre por sede» (/cierre).
    const inicio = visible((await duena.pedir("/panel")).html);
    expect(inicio).toContain("Tus sedes en octubre"); // R49: sin el año cuando es el de hoy, como la maqueta
    expect(inicio).toMatch(/Circunvalar Atrasada \d+ días?/);
    expect(inicio).toContain("Lo que debes saber");
    const octubre = await duena.pedir("/cierre?mes=2026-10");
    expect(octubre.estado).toBe(200);
    const textoDeOctubre = visible(octubre.html);
    expect(textoDeOctubre).toContain("Cierre por sede");
    // R50: el total es una ficha, «N por enviar a World Office» (antes, «Por enviar a World Office» con su cifra).
    expect(textoDeOctubre).toMatch(/\d+ por enviar a World Office/);
    expect(textoDeOctubre).toMatch(/Atrasado \d+ días?/);
    // R6: lo que atrasa a Circunvalar ya no es el extracto (lo importa World Office) sino la caja sin cuadrar. R50: la
    // línea está en el panel de la parte (antes, en la grilla).
    const circunvalar = String(mes.tablas.sedes.find((s) => s.nombre === "Circunvalar")?.id ?? "");
    const cajaDeCircunvalar = visible((await duena.pedir(`/cierre?mes=2026-10&panel=parte-${circunvalar}-caja`)).html);
    expect(cajaDeCircunvalar).toMatch(/Falta: cuadrar la caja del 28 de octubre de 2026 y 3 días más/);
    expect(cajaDeCircunvalar).not.toMatch(/Falta: extracto bancario/);
    expect(textoDeOctubre).not.toMatch(/Falta: extracto bancario/);
    // R8: el avance se cuenta por las siete partes del cierre, no por módulos. R50: en la cabecera de la tarjeta de la
    // sede (antes, «Circunvalar No ha cerrado el mes: N de 7 partes listas. Atrasada N días»).
    expect(textoDeOctubre).toMatch(/Circunvalar Atrasada \d+ días? \d de 7 Falta: Caja\b/);
    expect(textoDeOctubre).toContain("Ventas y caja");
    expect(textoDeOctubre).not.toContain("Planeación de compras Con pendientes");

    const septiembre = visible((await duena.pedir("/cierre?mes=2026-09")).html);
    expect(septiembre).toContain("Cerró el mes");
    expect(septiembre).toContain("Cerrado");
    expect(septiembre).not.toMatch(/Atrasado \d+/);

    // R15: lo propio de /accesos para la dueña ya no es el formulario «Crear un usuario» sino «Invitar a una persona».
    expect(visible((await duena.pedir("/accesos")).html)).toContain("Invitar a una persona");
    expect(visible((await duena.pedir("/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */).html)).toContain("Cerró un mes");
  }, 180_000);

  // R19 (DR-20): el contador llega a su inicio (/inicio), ya no a «Necesita atención» de la bandeja.
  it("el contador entra con su correo y la contraseña y llega a su inicio: lo que le toca, lo que necesita atención, el cierre y lo que espera (R19)", async () => {
    const contador = new Navegador();
    const entrada = await contador.ingresar("Hernán Ospina");
    expect(entrada.destino).toBe("/inicio");
    expect(entrada.parametros.get("vista")).toBeNull();
    expect((await contador.pedir("/")).destino).toBe("/inicio");
    const inicio = visible((await contador.pedir("/inicio")).html);
    expect(inicio).toContain("Hola, Hernán");
    expect(inicio).toMatch(/Te toca a ti|No te toca nada hoy/);
    // R59: «Necesita atención» plegado, con «n tuyos · n de la sede · n de la auxiliar» (o «Nada»); la tarjeta de cada
    // sede dice «N de 7 partes» (antes: «Necesita atención · N» y «N de 7 partes listas»).
    expect(inicio).toMatch(/Necesita atención (Nada|\d+ (tuyos?|de la sede|de la auxiliar))/);
    expect(inicio).toMatch(/Cierre de [a-z]+/);
    expect(inicio).toContain("Esperando a otros");
    expect(inicio).toMatch(/\d de 7 partes/);
    const bandeja = visible((await contador.pedir("/bandeja")).html);
    expect(bandeja).toContain("Bandeja");
    expect(bandeja).toContain("Por revisar");
    expect(visible((await contador.pedir("/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */).html)).toContain("Cerró un mes");
    // Accesos es de la dueña: el contador no la ve.
    expect(visible((await contador.pedir("/accesos")).html)).not.toContain("Invitar a una persona");
  }, 180_000);

  it("R7: la auxiliar contable entra con su correo y la contraseña y llega a «Tu día» (R18); lee la bitácora y no ve accesos, cierre ni nómina", async () => {
    const auxiliar = new Navegador();
    const entrada = await auxiliar.ingresar("Natalia Restrepo");
    // R18 (DR-19): su inicio es «Tu día», no la bandeja.
    expect(entrada.destino).toBe("/tu-dia");
    expect(entrada.parametros.get("vista")).toBeNull();
    expect((await auxiliar.pedir("/")).destino).toBe("/tu-dia");
    const dia = visible((await auxiliar.pedir("/tu-dia")).html);
    for (const paso of ["Leer lo nuevo", "Aprobar lo que coincide", "Revisar lo distinto", "Lo que mandan las sedes", "Enviar a World Office"]) expect(dia).toContain(paso);
    expect(dia).toMatch(/quedan \d+ de 100/);
    expect(dia).toContain("Esperando a otros");
    expect(dia).toContain("Devuelto por World Office");
    // Sus primeros pasos, la primera vez: ahora en «Tu día».
    expect(dia).toContain(AYUDA.auxiliar.primerosPasos[0]?.que.slice(0, 40) ?? "—");
    const bandeja = visible((await auxiliar.pedir("/bandeja")).html);
    expect(bandeja).toContain("Por revisar");
    expect(bandeja).toContain("Auxiliar contable");
    // R18: De las sedes, con sus secciones.
    const deLasSedes = visible((await auxiliar.pedir("/de-las-sedes")).html);
    for (const seccion of ["Nuevo", "Devuelto, espera a la sede", "Lo que dijeron las sedes", "Cajas"]) expect(deLasSedes).toContain(seccion);
    const bitacora = visible((await auxiliar.pedir("/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */).html);
    expect(bitacora).toContain("Cerró un mes");
    expect(bitacora).toContain("Hernán Ospina");
    expect(bitacora).not.toContain("Usuario que ya no existe");
    // Accesos y el cierre por sede son de la dueña: la página la manda a su inicio desde adentro (el contenido se arma
    // después del encabezado: no llega como redirección HTTP), como en tests/recorrido-confianza.test.ts.
    // R16: el inicio de la dueña es /panel («Lo que debes saber»); «Cierre por sede», /cierre, no es de la auxiliar.
    for (const [ruta, propio] of [["/accesos", "Invitar a una persona"], ["/panel", "Lo que debes saber"], ["/cierre", "Ventas y caja"]] as const) {
      const pagina = await auxiliar.pedir(ruta);
      expect(visible(pagina.html), ruta).not.toContain(propio);
      expect(pagina.html, ruta).toContain("/tu-dia");
    }
    // En el módulo no aparece el cierre: no cierra el mes. Ve Compras, no Nómina.
    const compras = visible((await auxiliar.pedir("/modulos/compras?pestana=atencion")).html);
    // Recién sembrada, Compras no tiene casos todavía: basta con que abra el módulo y sus pestañas.
    expect(compras).toContain("Necesita atención");
    expect(compras).not.toContain("Cierre del mes");
    expect(compras).not.toMatch(/Nómina/);
  }, 180_000);

  it("la colaboradora entra con su correo y la contraseña, llega a su sede y ve qué le falta; no ve el panel ni los accesos", async () => {
    const colaboradora = new Navegador();
    const entrada = await colaboradora.ingresar("Luz Dary Henao");
    expect(entrada.destino).toBe("/mi-sede");
    expect((await colaboradora.pedir("/")).destino).toBe("/mi-sede");

    // R17 (DR-18): «Te falta hoy» con los días de caja juntos en una fila; el conteo se escribe en /mi-sede/caja; lo
    // cargado pasa a «Lo que mandaste hace poco»; las novedades de nómina se reportan sin ver salarios.
    const sede = visible((await colaboradora.pedir("/mi-sede")).html);
    expect(sede).toContain("Sede Circunvalar");
    expect(sede).toContain("Te falta hoy");
    expect(sede).toMatch(/Cuadrar la caja (de \d+ días|del 28 de octubre)/);
    expect(sede).toMatch(/(Del|El) 28 de octubre/);
    expect(sede).toMatch(/Atrasado \d+ días?/);
    expect(sede).not.toContain("Extracto bancario");
    expect(sede).toContain("Lo que mandaste hace poco");
    expect(sede).toContain("Novedades de nómina de noviembre");
    expect(sede).not.toMatch(/salario/i);
    const caja = visible((await colaboradora.pedir("/mi-sede/caja")).html);
    expect(caja).toContain("28 de octubre");
    expect(caja).toMatch(/Guardar (el conteo|los \d+ días)/);
    expect(caja).not.toContain("Ventas en efectivo");

    // R12 (S15): la pantalla de otro rol dice que no es suya, sin mostrar nada de ella.
    const panelAjeno = visible((await colaboradora.pedir("/panel")).html);
    expect(panelAjeno).toContain("No tienes acceso a esta parte. Pídeselo a Cecilia Marulanda.");
    expect(panelAjeno).not.toContain("Tus sedes en"); // R16: el inicio de la dueña
    expect(visible((await colaboradora.pedir("/cierre")).html)).toContain("No tienes acceso a esta parte. Pídeselo a Cecilia Marulanda.");
    expect(visible((await colaboradora.pedir("/accesos")).html)).not.toContain("Invitar a una persona");
    expect(visible((await colaboradora.pedir("/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */).html)).not.toContain("Cerró un mes");

    const salida = await colaboradora.oprimir("/mi-sede", "Salir");
    expect(salida.destino).toBe("/ingreso");
    expect((await colaboradora.pedir("/mi-sede")).destino).toBe("/ingreso");
  }, 180_000);

  // R15: el formulario «Crear usuario» con la contraseña del demo ya no existe: la invitación crea la cuenta sin
  // contraseña y devuelve un enlace (eso lo prueba tests/recorrido-accesos.test.ts, con Playwright). Aquí el colaborador
  // se crea con `crearUsuario` (lib/accesos, con la sesión de la dueña y la contraseña del demo) para que pueda entrar por
  // «Usuarios de prueba»; la matriz pasa a la ficha (/accesos/<id>?cambiar=sede, «Guardar los permisos») y
  // «Desactivar» pasa a «Quitar el acceso», con «Devolver el acceso» para deshacerlo.
  it("la dueña da de alta un colaborador con una sola sede y un solo módulo; ese usuario ve solo eso, y quitarle el acceso rige de inmediato", async () => {
    const duena = new Navegador();
    await duena.ingresar("Cecilia Marulanda");

    const exigir = (nombre: string): string => {
      const valor = process.env[nombre];
      if (!valor) throw new Error(`Falta ${nombre} en .env.local`);
      return valor;
    };
    const sinGuardar = { auth: { persistSession: false, autoRefreshToken: false } };
    const admin = createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("SUPABASE_SERVICE_ROLE_KEY"), sinGuardar);
    const cliente = createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("NEXT_PUBLIC_SUPABASE_ANON_KEY"), sinGuardar);
    const { error: sinSesion } = await cliente.auth.signInWithPassword({ email: "cecilia@cecilia.test", password: exigir("DEMO_PASSWORD") });
    expect(sinSesion).toBeNull();
    const alta = await crearUsuario({
      cliente, admin, empresaId: mes.empresaId, contrasena: exigir("DEMO_PASSWORD"),
      datos: { nombre: nombreNuevo, correo: correoNuevo, rol: "colaborador", sedes: [CABLE], modulos: ["inventarios"] },
    });
    await cliente.auth.signOut();
    if (!alta.ok) throw new Error(alta.mensaje);
    const id = alta.id;
    const permisos = await sql<{ modulo: string; sede_id: string; accion: string }[]>`select modulo, sede_id, accion from permisos where perfil_id = ${id} order by accion`;
    expect(permisos).toEqual([
      { modulo: "inventarios", sede_id: CABLE, accion: "cargar" },
      { modulo: "inventarios", sede_id: CABLE, accion: "ver" },
    ]);
    // Aparece en la lista de la dueña, con el enlace a su ficha.
    const lista = (await duena.pedir("/accesos")).html;
    expect(visible(lista)).toContain(nombreNuevo);
    expect(lista).toContain(`href="/accesos/${id}"`);

    // El usuario nuevo entra con su correo y la contraseña y ve solo inventarios de Cable.
    const nuevo = new Navegador();
    expect((await nuevo.ingresar(correoNuevo)).destino).toBe("/mi-sede");
    // R17: los archivos de la sede se leen en «Lo que cargaste»; Mi sede muestra «Te falta hoy».
    expect(visible((await nuevo.pedir("/mi-sede")).html)).toContain("Sede Cable");
    const antes = visible((await nuevo.pedir("/mi-sede/cargaste")).html);
    expect(antes).toContain("Sede Cable");
    expect(antes).toContain("conteo-cable.csv");
    expect(antes).not.toContain("extracto-cable.csv");
    expect(antes).not.toMatch(/-centro\.csv|-circunvalar\.csv|salario|empleados/);

    // La dueña cambia sus permisos por sede desde la ficha: le quita inventarios y le da conciliación. Rige en la
    // consulta siguiente, sin volver a entrar.
    const porSede = visible((await duena.pedir(`/accesos/${id}?cambiar=sede`)).html);
    expect(porSede).toContain("Marca qué puede hacer en cada sede. Lo que no marques, no lo ve.");
    const matriz = await duena.oprimir(`/accesos/${id}?cambiar=sede`, "Guardar los permisos", [["p", `conciliacion|${CABLE}|ver`], ["p", `conciliacion|${CABLE}|cargar`]]);
    expect(matriz.parametros.get("error")).toBeNull();
    expect(matriz.destino).toBe(`/accesos/${id}`);
    expect(visible((await duena.pedir(`${matriz.destino ?? ""}?${matriz.parametros.toString()}`)).html)).toContain("Permisos guardados: 2 dados y 2 quitados.");
    const despues = visible((await nuevo.pedir("/mi-sede/cargaste")).html);
    expect(despues).toContain("extracto-cable.csv");
    expect(despues).not.toContain("conteo-cable.csv");

    // Quitarle el acceso le quita todo: su pantalla ya no carga y no puede volver a entrar.
    const baja = await duena.oprimir(`/accesos/${id}`, "Quitar el acceso");
    expect(baja.parametros.get("error")).toBeNull();
    const sinAcceso = visible((await duena.pedir(`/accesos/${id}`)).html);
    expect(sinAcceso).toContain(`${nombreNuevo} ya no puede entrar.`);
    expect(sinAcceso).toContain("Sin acceso");
    expect(visible((await nuevo.pedir("/mi-sede")).html)).not.toContain("Sede Cable");
    // R22: ya no hay lista en /ingreso; lo que dice que no puede volver a entrar es su propio ingreso.
    const otraVez = await new Navegador().ingresar(correoNuevo);
    expect(otraVez.destino).toBe("/ingreso");
    expect(otraVez.parametros.get("motivo")).toBe("sin-acceso");

    // «Devolver el acceso» lo deja activo otra vez.
    const devuelto = await duena.oprimir(`/accesos/${id}`, "Devolver el acceso");
    expect(devuelto.parametros.get("error")).toBeNull();
    const activo = visible((await duena.pedir(`/accesos/${id}`)).html);
    expect(activo).toContain("Activo");
    expect(activo).not.toContain(`${nombreNuevo} ya no puede entrar.`);

    const bitacora = visible((await duena.pedir("/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */).html);
    for (const rastro of ["Creó un usuario", "Dio un permiso", "Quitó un permiso", "Desactivó un usuario"]) expect(bitacora).toContain(rastro);
    expect(bitacora).toContain(nombreNuevo);
  }, 240_000);
});
