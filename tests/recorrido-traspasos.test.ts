// R20 (DR-21): cada traspaso entre personas, hecho desde la pantalla de quien lo manda y visto en la de quien lo recibe,
// con su nombre y su motivo, en un navegador de verdad (Playwright con Chromium) y con dos sesiones a la vez.
// Casos: 1. Natalia le devuelve a Luz Dary un recibo desde De las sedes; Luz Dary lo ve arriba en Mi sede con el
// nombre y el motivo, y Natalia en «Devuelto, espera a la sede». 2. Natalia devuelve otro y lo deshace dentro de los
// 5 s: a Luz Dary no le llega. 3. Natalia pasa ese recibo al contador con una nota: Hernán lo ve en «Te toca a ti» y
// Natalia en «Esperando a otros» («Lo tiene Hernán»). 4. Hernán se lo devuelve a Natalia desde «Te toca a ti»: Natalia
// lo ve en De las sedes con la nota. 5. La dueña devuelve una nómina validada (solo con el demo; pendiente de R21).
// 6. La bitácora dice quién devolvió o pasó qué y a quién. 7. Axe en 0 en De las sedes con la salida abierta y en
// Ayuda con «Quién hace qué». Ninguna devolución entre personas dice «Devuelto por World Office».
// ESCRIBE EN LA BASE: dos soportes de Luz Dary (por la misma función que usa Mi sede) y sus traspasos. Al terminar los
// borra, con lo demás que la prueba dejó, con tests/_limpieza.ts (como las otras pruebas de recorrido).
// Corre con la aplicación levantada (`pnpm dev:doble 3001`) sobre la base sembrada o la del demo:
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/recorrido-traspasos.test.ts
// Sin URL_APP (o sin ENTORNO=pruebas) queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargarSoporteDeSede } from "../lib/soportes/servicio";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { limpiarDesde } from "./_limpieza";
import { URL_APP } from "./_navegador";
import { EMPRESA, entrar, idDe, sedeDe } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const ESCRITORIO = { width: 1280, height: 800 };
const NAVEGACION = 90_000;
const PRUEBA = 360_000;

const NATALIA = "Natalia Restrepo";
const HERNAN = "Hernán Ospina";
const CECILIA = "Cecilia Marulanda";
const LUZ = "Luz Dary Henao";
// Dos proveedores que no existen en la siembra: así la fila de cada recibo se encuentra por su nombre.
const PROVEEDOR_A = "Ferretería Prueba R20 Uno";
const PROVEEDOR_B = "Papelería Prueba R20 Dos";
const NOTA_AL_CONTADOR = "Prueba R20: no sé si va como caja menor";
const NOTA_A_NATALIA = "Prueba R20: va como caja menor de Circunvalar";
const MOTIVO = "No se ve el valor en la foto";

async function esperarContenido(pagina: Page): Promise<void> {
  await pagina.waitForLoadState("load", { timeout: NAVEGACION });
  await pagina.waitForFunction(() => !/Cargando…/.test(document.body.innerText), undefined, { timeout: NAVEGACION }).catch(() => undefined);
  await pagina.waitForTimeout(300);
}

async function ir(pagina: Page, ruta: string): Promise<void> {
  await pagina.goto(new URL(ruta, URL_APP).toString(), { timeout: NAVEGACION });
  await esperarContenido(pagina);
}

const enUnaLinea = (t: string): string => t.replace(/\s+/g, " ").trim();
const textoDe = async (l: Locator): Promise<string> => enUnaLinea(await l.innerText());

async function sinViolaciones(pagina: Page, donde: string): Promise<void> {
  const axe = await new AxeBuilder({ page: pagina }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id} [${v.impact ?? ""}] (${v.nodes.length})`), `axe en ${donde}`).toEqual([]);
}

// Un PNG de 1×1, válido, para la foto del soporte.
function pngPequeno(): Buffer {
  return Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
}

describe.skipIf(!activa)("los traspasos, en las dos pantallas (R20)", () => {
  let navegador: Browser;
  let sql: Base;
  let inicio = "";
  let esDemo = false;
  let soporteA = "";
  let soporteB = "";
  let sinDatos = "";
  const sesiones = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  const contextos: BrowserContext[] = [];

  async function como(nombre: string): Promise<Page> {
    const clave = nombre;
    if (!sesiones.has(clave)) {
      const c = await navegador.newContext({ viewport: ESCRITORIO, locale: "es-CO" });
      contextos.push(c);
      const p = await c.newPage();
      await ir(p, "/ingreso");
      await p.getByLabel("Correo").fill(correoDe(nombre));
      await p.getByLabel("Contraseña", { exact: true }).fill(contrasenaDePrueba());
      await p.getByRole("button", { name: "Ingresar", exact: true }).click();
      await p.waitForURL((url) => !url.pathname.startsWith("/ingreso"), { timeout: NAVEGACION });
      await esperarContenido(p);
      sesiones.set(clave, await c.storageState());
      await c.close();
    }
    const contexto = await navegador.newContext({ viewport: ESCRITORIO, locale: "es-CO", storageState: sesiones.get(clave) });
    contextos.push(contexto);
    await contexto.addInitScript(() => {
      const estilo = (): void => {
        const s = document.createElement("style");
        s.textContent = "nextjs-portal{display:none!important}";
        document.head.appendChild(s);
      };
      if (document.head) estilo();
      else document.addEventListener("DOMContentLoaded", estilo);
    });
    const pagina = await contexto.newPage();
    pagina.setDefaultTimeout(NAVEGACION);
    return pagina;
  }

  // La fila de un recibo en «Nuevo» de De las sedes, por su proveedor.
  const filaNueva = (p: Page, proveedor: string): Locator => p.locator('section[aria-labelledby="nuevo"] li').filter({ hasText: proveedor });

  // R59: «Devolver a la sede…» y «Pasar al contador…» van en el panel de cada soporte (maqueta 88-auxiliar.js): se toca
  // la fila y se trabaja en el panel que abre. Antes estaban en la fila.
  async function abrirPanel(p: Page, fila: Locator): Promise<Locator> {
    await fila.getByRole("button").first().click();
    const panel = p.locator("dialog[open]");
    await panel.waitFor({ state: "visible", timeout: NAVEGACION });
    return panel;
  }

  async function devolverDesdeDeLasSedes(p: Page, proveedor: string): Promise<void> {
    await ir(p, "/de-las-sedes");
    const fila = filaNueva(p, proveedor);
    await expect.poll(() => fila.count(), { timeout: NAVEGACION }).toBe(1);
    const panel = await abrirPanel(p, fila);
    await panel.getByText("Devolver a la sede…").click();
    await panel.getByLabel("Motivo", { exact: true }).selectOption({ label: MOTIVO });
    await panel.getByRole("button", { name: "Devolvérselo" }).click();
    await p.waitForURL((url) => url.searchParams.has("devuelto"), { timeout: NAVEGACION });
    await esperarContenido(p);
  }

  const traspasosAbiertos = async (soporte: string): Promise<{ tipo: string; estado: string }[]> =>
    sql<{ tipo: string; estado: string }[]>`select tipo, estado from traspasos where objeto = 'soporte' and objeto_id = ${soporte}::uuid order by creado_en`;

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    const [ahora] = await sql<{ t: string }[]>`select now()::text as t`;
    inicio = ahora?.t ?? "";
    // R21: la base del demo (la misma marca de tests/recorrido-demo.test.ts): al terminar no se llama limpiarDesde.
    const [marca] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where empresa_id = ${EMPRESA} and estado = 'confirmado' and cuerpo ->> 'operacion' = 'editarCompra'`;
    esDemo = (marca?.n ?? 0) === 1;
    // Dos recibos de caja menor de Luz Dary, por la misma función que usa Mi sede (lib/soportes/servicio.ts).
    const luz = await entrar("circunvalar");
    for (const [proveedor, fijar] of [[PROVEEDOR_A, (id: string) => (soporteA = id)], [PROVEEDOR_B, (id: string) => (soporteB = id)]] as const) {
      const r = await cargarSoporteDeSede(luz, {
        sede: sedeDe("Circunvalar"), modelo: null,
        datos: { fecha: "2026-11-09", concepto: `Compra de ${proveedor}`, proveedor_nombre: proveedor, caja_menor: true },
        imagenes: [{ mime: "image/png", base64: pngPequeno().toString("base64") }],
      });
      if (r.ok) fijar(r.id);
      else sinDatos = `No se pudo cargar el recibo de Luz Dary: ${r.mensaje}`;
    }
  }, 180_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    if (!sql || !inicio) return;
    try {
      await sql`delete from comentarios where empresa_id = ${EMPRESA} and creado_en >= ${inicio}::timestamptz`;
      await sql`delete from soportes where empresa_id = ${EMPRESA} and cargado_en >= ${inicio}::timestamptz`;
      // R21: sobre el demo, limpiarDesde devolvería las fuentes a «pendiente» y los recibos a la siembra, y deshacería
      // el demo para lo que corre después. Se borra solo lo que esta prueba dejó: sus traspasos y su bitácora.
      if (esDemo) {
        await sql`delete from traspasos where empresa_id = ${EMPRESA} and creado_en >= ${inicio}::timestamptz`;
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and creado_en >= ${inicio}::timestamptz`;
      } else {
        await limpiarDesde(sql, EMPRESA, inicio);
      }
    } finally {
      await sql.end();
    }
  }, 180_000);

  it("1. Natalia le devuelve un recibo a Luz Dary; Luz Dary lo ve arriba con el motivo y el nombre de Natalia", { timeout: PRUEBA }, async () => {
    expect(sinDatos).toBe("");
    const natalia = await como(NATALIA);
    await devolverDesdeDeLasSedes(natalia, PROVEEDOR_A);
    expect(await textoDe(natalia.locator("main"))).toMatch(/Se lo devolviste a Luz Dary Henao: «No se ve el valor en la foto»/);
    expect((await traspasosAbiertos(soporteA)).map((t) => `${t.tipo}:${t.estado}`)).toEqual(["devolver_a_la_sede:abierto"]);

    // Las dos pantallas a la vez.
    const luz = await como(LUZ);
    await ir(luz, "/mi-sede");
    const enMiSede = await textoDe(luz.locator("main"));
    expect(enMiSede).toMatch(/Te devolvieron un recibo/);
    expect(enMiSede).toMatch(/Natalia Restrepo, la auxiliar contable: «No se ve el valor en la foto»/);
    expect(enMiSede).not.toMatch(/Devuelto por World Office/);

    await ir(natalia, "/de-las-sedes");
    // R59: la fila dice qué es y a quién; el motivo, en su panel.
    const devuelto = natalia.locator('section[aria-labelledby="devuelto"]');
    expect(await textoDe(devuelto)).toMatch(new RegExp(`${PROVEEDOR_A}.*Luz Dary Henao.*Espera a la sede`));
    const panelDevuelto = await abrirPanel(natalia, devuelto.locator("li").filter({ hasText: PROVEEDOR_A }));
    expect(await textoDe(panelDevuelto)).toMatch(new RegExp(`${PROVEEDOR_A}.*Se lo devolviste a Luz Dary Henao.*«No se ve el valor en la foto»`));
    await natalia.keyboard.press("Escape");
    expect(await textoDe(natalia.locator("main"))).not.toMatch(/Devuelto por World Office/);
  });

  it("2. Deshacer dentro de los 5 s: a Luz Dary no le llega", { timeout: PRUEBA }, async () => {
    expect(sinDatos).toBe("");
    const natalia = await como(NATALIA);
    await devolverDesdeDeLasSedes(natalia, PROVEEDOR_B);
    await natalia.getByRole("button", { name: /Deshacer/ }).click();
    await natalia.waitForURL((url) => url.searchParams.has("aviso"), { timeout: NAVEGACION });
    await esperarContenido(natalia);
    expect(await textoDe(natalia.locator("main"))).toMatch(/Deshecho: no le llegó a nadie/);
    expect((await traspasosAbiertos(soporteB)).map((t) => `${t.tipo}:${t.estado}`)).toEqual(["devolver_a_la_sede:retirado"]);
    // Sigue en «Nuevo» y a Luz Dary solo le llegó el primero.
    expect(await filaNueva(natalia, PROVEEDOR_B).count()).toBe(1);
    const luz = await como(LUZ);
    await ir(luz, "/mi-sede");
    // Una sola tarea devuelta: la del primero (el enlace «Completarlo» lleva el soporte).
    // R21: sobre el demo hay además el recibo que el demo ya le devolvió; lo de la prueba: el primero sí, el deshecho no.
    const enlaces = await luz.locator('main a[href^="/mi-sede/subir?devuelto="]').evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    expect(enlaces).toContain(`/mi-sede/subir?devuelto=${soporteA}`);
    expect(enlaces).not.toContain(`/mi-sede/subir?devuelto=${soporteB}`);
  });

  it("3. Natalia pasa el recibo al contador con una nota: Hernán lo ve en «Te toca a ti» y Natalia, «Lo tiene Hernán»", { timeout: PRUEBA }, async () => {
    expect(sinDatos).toBe("");
    const natalia = await como(NATALIA);
    await ir(natalia, "/de-las-sedes");
    const panel = await abrirPanel(natalia, filaNueva(natalia, PROVEEDOR_B));
    await panel.getByText("Pasar al contador…").click();
    await panel.getByLabel("Nota para el contador").fill(NOTA_AL_CONTADOR);
    await panel.getByRole("button", { name: "Pasárselo al contador" }).click();
    await natalia.waitForURL((url) => url.searchParams.has("pasado"), { timeout: NAVEGACION });
    await esperarContenido(natalia);
    expect(await textoDe(natalia.locator("main"))).toMatch(/Se lo pasaste a Hernán Ospina/);
    expect(await textoDe(filaNueva(natalia, PROVEEDOR_B))).toMatch(/Lo tiene Hernán/);

    const hernan = await como(HERNAN);
    await ir(hernan, "/inicio");
    const teToca = hernan.locator('section[aria-labelledby="te-toca"]');
    expect(await textoDe(teToca)).toMatch(new RegExp(`Te lo pasó Natalia Restrepo: Recibo de ${PROVEEDOR_B}.*«${NOTA_AL_CONTADOR}»`));

    await ir(natalia, "/tu-dia");
    // R59: «Esperando a otros» va plegado, con su número: se abre.
    await natalia.locator('section[aria-labelledby="esperando"] summary').click();
    expect(await textoDe(natalia.locator("main"))).toMatch(new RegExp(`Recibo de ${PROVEEDOR_B}.*Se lo pasaste a Hernán Ospina.*Lo tiene Hernán`));
  });

  it("4. Hernán se lo devuelve a Natalia con su nota: Natalia lo ve con su nombre", { timeout: PRUEBA }, async () => {
    expect(sinDatos).toBe("");
    const hernan = await como(HERNAN);
    await ir(hernan, "/inicio");
    const fila = hernan.locator('section[aria-labelledby="te-toca"] li').filter({ hasText: PROVEEDOR_B });
    await fila.getByText("Devolvérselo a Natalia…").click();
    await fila.getByLabel("Nota para Natalia").fill(NOTA_A_NATALIA);
    await fila.getByRole("button", { name: "Devolvérselo a Natalia" }).click();
    await hernan.waitForURL((url) => url.searchParams.has("devuelto"), { timeout: NAVEGACION });
    await esperarContenido(hernan);
    expect(await textoDe(hernan.locator("main"))).toMatch(/Se lo devolviste a Natalia Restrepo con tu nota/);
    expect((await traspasosAbiertos(soporteB)).map((t) => `${t.tipo}:${t.estado}`)).toEqual(["devolver_a_la_sede:retirado", "pasar_al_contador:resuelto", "devolver_a_la_auxiliar:abierto"]);

    const natalia = await como(NATALIA);
    await ir(natalia, "/de-las-sedes");
    const delContador = natalia.locator('section[aria-labelledby="del-contador"]');
    expect(await textoDe(delContador)).toMatch(new RegExp(`Recibo de ${PROVEEDOR_B}.*Hernán Ospina.*«${NOTA_A_NATALIA}»`));
    expect(await textoDe(natalia.locator("main"))).not.toMatch(/Devuelto por World Office/);
  });

  it("5. La dueña le devuelve al contador una nómina validada (con el demo)", { timeout: PRUEBA }, async (ctx) => {
    const [nomina] = await sql<{ id: string }[]>`
      select id::text as id from documentos where empresa_id = ${EMPRESA} and modulo = 'nomina' and estado = 'en_revision' and validado_en is not null limit 1`;
    if (!nomina) {
      ctx.skip("La base sembrada no tiene una nómina validada: pide el demo (pendiente de R21).");
      return;
    }
    const cecilia = await como(CECILIA);
    await ir(cecilia, "/modulos/nomina?pestana=revisar");
    expect(await cecilia.getByText("Devolverla al contador…").count()).toBeGreaterThan(0);
  });

  it("6. La bitácora dice quién devolvió o pasó qué, y a quién", { timeout: PRUEBA }, async () => {
    expect(sinDatos).toBe("");
    const cecilia = await como(CECILIA);
    await ir(cecilia, "/bitacora");
    const todo = await textoDe(cecilia.locator("main"));
    expect(todo).toMatch(/Natalia Restrepo[^·]*· Le devolvió algo a la sede, con su motivo.*qué: un recibo o factura en papel · a Luz Dary Henao/);
    expect(todo).toMatch(/motivo: No se ve el valor en la foto/);
    expect(todo).toMatch(/Natalia Restrepo[^·]*· Le pasó un caso al contador, con una nota.*al contador/);
    expect(todo).toMatch(/Hernán Ospina[^·]*· Le devolvió un caso a la auxiliar contable.*a Natalia Restrepo/);
    expect(todo).toMatch(/Retiró lo que había pasado a otra persona/);
    expect(todo).not.toMatch(/valor_ilegible/);
  });

  it("7. Axe en 0: De las sedes con la salida abierta y Ayuda con «Quién hace qué»", { timeout: PRUEBA }, async () => {
    const natalia = await como(NATALIA);
    await ir(natalia, "/de-las-sedes");
    // R59: la salida está en el panel del soporte.
    const fila = natalia.locator('section[aria-labelledby="nuevo"] li[data-soporte]').first();
    if ((await fila.count()) > 0) {
      const panel = await abrirPanel(natalia, fila);
      const abrir = panel.getByText("Devolver a la sede…");
      if ((await abrir.count()) > 0) await abrir.click();
    }
    await sinViolaciones(natalia, "/de-las-sedes");
    for (const [persona, idPerfil] of [[NATALIA, idDe("auxiliar")], [CECILIA, idDe("duena")]] as const) {
      const p = await como(persona);
      await ir(p, "/ayuda");
      // R62 (N1, A): «Quién hace qué» es una fila que abre su panel, con lo de quien mira; «Ver los cuatro roles» abre la
      // tabla. Axe, con los dos abiertos.
      await p.locator('button[data-panel-abre="quien-hace-que"]').click();
      const seccion = p.locator("dialog#quien-hace-que[open]");
      await seccion.locator("summary", { hasText: "Ver los cuatro roles" }).click();
      expect(await textoDe(seccion), `Quién hace qué (${idPerfil})`).toMatch(/Validar la nómina \(paso 1 de 2\).*Autorizar la nómina \(paso 2 de 2\)/);
      await sinViolaciones(p, `/ayuda (${persona})`);
    }
  });
});
