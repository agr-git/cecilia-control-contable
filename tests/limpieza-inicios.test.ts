// R59 · El inicio del contador, «Tu día» y «De las sedes» en la limpieza visual (A236)
// (docs/limpieza.md; maquetas 84-contador.js, inicioContadorDespues, y 88-auxiliar.js, tuDiaDespues y deLasSedesDespues):
// una comprobación por cada fila de docs/diseno/limpieza/04-nada-se-perdio.md que el bloque toca. Del contador, las
// cinco de Inicio: «Te toca a ti» con su porqué, «Necesita atención» en tabla, «Cierre de octubre», «Esperando a
// otros» y «Tus primeros pasos» (cinco), que pasa a «Por dónde empiezo» (tres). De la auxiliar contable, todas menos
// la de Bandeja: «Tu día», «Esperando a otros», «Devuelto por World Office», «Tus primeros pasos», «De las sedes»,
// «Cajas» y «Sin acceso a Se aprueba solo, Parámetros y Cierre». Cada cosa, a la vista o a uno o dos toques.
// Además: la cabecera de «Necesita atención» igual a cabeceraDeAtencion con las filas que se ven al abrirlo; el
// veredicto de «De las sedes» igual a veredictoDeLasSedes con las filas de cada sección; el paso abierto de «Tu día»,
// el de aria-current="step" (o ninguno, con «Terminaste tu día.»), y ?paso=n abre el n con su botón.
// Sin JavaScript: el HTML del servidor (tests/_navegador.ts) cargado en una página con JavaScript apagado, como A234.
// Con Playwright: axe en 0 (serias y críticas) en 390 y 1360 px con cada plegable abierto y con un panel abierto, sin
// desborde horizontal en 320 px, y devolver y pasar un soporte desde su panel, con «Deshacer».
// Los datos salen de la base en cada corrida: sirve sobre la base del demo (`pnpm demo`). Lo que falta se salta con su
// mensaje. La guía de primer uso no se fuerza en la base: con ?guia=1 llega a la vista sin escribir nada.
// ESCRIBE EN LA BASE, y lo deja como estaba: «Devolvérselo» y «Pasárselo al contador» crean un traspaso del soporte y
// lo anotan en la bitácora (traspaso_devolver_a_la_sede, traspaso_pasar_al_contador, migración 106); «Deshacer» lo deja
// «retirado» y anota otra vez (traspaso_retirar). En un `finally` se borran los traspasos de ese soporte creados por la
// prueba y lo que anotaron en la bitácora; luego se comprueba que los traspasos del soporte y el soporte quedaron
// idénticos (to_jsonb). Nada más escribe.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/limpieza-inicios.test.ts
// Sin URL_APP queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { navegacionDe } from "../components/marco/navegacion";
import { leerDeLasSedes } from "../lib/tu-dia";
import { AYUDA } from "../nucleo/ayuda";
import { cabeceraDeAtencion } from "../nucleo/contador";
import { hoy } from "../nucleo/tiempo";
import { veredictoDeLasSedes } from "../nucleo/tu-dia";
import { Navegador, URL_APP } from "./_navegador";
import { EMPRESA, entrar, idDe } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1360, height: 900 };
const ESTRECHO = { width: 320, height: 720 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const CECILIA = "Cecilia Marulanda";
const HERNAN = "Hernán Ospina";
const NATALIA = "Natalia Restrepo";
const SIN_ACCESO = `No tienes acceso a esta parte. Pídeselo a ${CECILIA}.`;

// Quién actúa en una fila de «Necesita atención» (nucleo/grupos.ts, quienActuaPorMotivo).
const QUIEN: Record<string, { teToca: boolean; espera: boolean }> = {
  "Te toca a ti": { teToca: true, espera: false },
  "Espera a la sede": { teToca: false, espera: true },
  "Lo revisa la auxiliar": { teToca: false, espera: false },
};

// El botón del paso abierto de «Tu día» (tu-dia/page.tsx, CuerpoDelPaso): a dónde lleva el principal.
const DESTINO_DEL_PASO: Record<number, RegExp> = {
  1: /^\/modulos\/compras$/,
  2: /^\/bandeja#coinciden$/,
  3: /^\/documentos\/[0-9a-f-]{36}$/,
  4: /^\/de-las-sedes$/,
  5: /^\/salida$/,
};

function toquesHasta(el: Element | null): number {
  if (!el) return 99;
  let n = 0;
  for (let p: Element | null = el; p; p = p.parentElement) {
    const padre = p.parentElement;
    if (padre && padre.tagName === "DETAILS" && !(padre as HTMLDetailsElement).open && p.tagName !== "SUMMARY") n += 1;
    if (p.tagName === "DIALOG" && !(p as HTMLDialogElement).open && !p.hasAttribute("data-abierto")) n += 1;
  }
  return n;
}

const enUnaLinea = (t: string | null | undefined): string => (t ?? "").replace(/\s+/g, " ").trim();
const panel = (id: string): string => `dialog[id="${id}"]`;

describe.skipIf(!activa)("Inicio del contador, Tu día y De las sedes: las filas de «nada se perdió» (R59, A236)", { timeout: PRUEBA }, () => {
  let navegador: Browser;
  let sql: Base;
  const contextos: BrowserContext[] = [];
  const sesiones = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  const navs = new Map<string, Navegador>();
  const paginas = new Map<string, Page>();
  let natalia: SupabaseClient;

  const nav = (quien: string): Navegador => {
    const n = navs.get(quien);
    if (!n) throw new Error(`Sin sesión de ${quien}`);
    return n;
  };

  async function cargarSinJavaScript(navegante: Navegador, ruta: string): Promise<Page> {
    const { estado, html } = await navegante.pedir(ruta);
    expect(estado, `${ruta} responde`).toBe(200);
    const contexto = await navegador.newContext({ javaScriptEnabled: false });
    contextos.push(contexto);
    const pagina = await contexto.newPage();
    await pagina.setContent(html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<link[^>]*>/g, ""), { waitUntil: "domcontentloaded" });
    return pagina;
  }

  async function html(quien: string, ruta: string): Promise<Page> {
    const llave = `${quien}|${ruta}`;
    const guardada = paginas.get(llave);
    if (guardada) return guardada;
    const p = await cargarSinJavaScript(nav(quien), ruta);
    paginas.set(llave, p);
    return p;
  }

  async function esperarContenido(pagina: Page): Promise<void> {
    await pagina.waitForLoadState("load", { timeout: NAVEGACION });
    await pagina.waitForFunction(() => !/Cargando…/.test(document.body.innerText), undefined, { timeout: NAVEGACION }).catch(() => undefined);
    await pagina.waitForTimeout(300);
  }

  async function ir(pagina: Page, ruta: string): Promise<void> {
    await pagina.goto(new URL(ruta, URL_APP).toString(), { timeout: NAVEGACION });
    await esperarContenido(pagina);
  }

  async function como(quien: string, vista: { width: number; height: number }): Promise<Page> {
    if (!sesiones.has(quien)) {
      const c = await navegador.newContext({ viewport: ESCRITORIO, locale: "es-CO" });
      contextos.push(c);
      const p = await c.newPage();
      await ir(p, "/ingreso");
      await p.getByLabel("Correo").fill(correoDe(quien));
      await p.getByLabel("Contraseña", { exact: true }).fill(contrasenaDePrueba());
      await p.getByRole("button", { name: "Ingresar", exact: true }).click();
      await p.waitForURL((url) => !url.pathname.startsWith("/ingreso"), { timeout: NAVEGACION });
      await esperarContenido(p);
      sesiones.set(quien, await c.storageState());
      await c.close();
    }
    const contexto = await navegador.newContext({ viewport: vista, locale: "es-CO", storageState: sesiones.get(quien), hasTouch: vista.width < 800 });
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

  const toques = async (p: Page | Locator, selector: string): Promise<number> => {
    const el = p.locator(selector).first();
    return (await el.count()) === 0 ? 99 : el.evaluate(toquesHasta);
  };
  const abierto = async (l: Locator): Promise<boolean> => (await l.count()) > 0 && l.first().evaluate((d) => (d as HTMLDialogElement).open || d.hasAttribute("data-abierto"));
  const textoDe = async (l: Locator): Promise<string> => ((await l.count()) === 0 ? "" : enUnaLinea(await l.first().textContent()));

  async function revisarAxe(p: Page, que: string): Promise<void> {
    const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    const leves = r.violations.filter((v) => v.impact !== "serious" && v.impact !== "critical");
    if (leves.length > 0) console.warn(`${que}: axe, menores: ${leves.map((v) => `${v.id} (${v.nodes.length})`).join(", ")}`);
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), que).toEqual([]);
  }

  const desborda = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  const quienSeSale = (p: Page) => p.evaluate(() => {
    const ancho = document.documentElement.clientWidth;
    const plegado = (e: Element): boolean => { const d = e.closest("details:not([open])"); return d !== null && e.closest("summary")?.parentElement !== d; };
    const sale = (e: Element | null): boolean => e !== null && e.getBoundingClientRect().right > ancho + 0.5 && !plegado(e);
    const fuera = [...document.querySelectorAll("body *")].filter((e) => sale(e) && !sale(e.parentElement));
    return `${document.documentElement.scrollWidth} > ${ancho}: ${fuera.slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${String(e.getAttribute("class") ?? "").slice(0, 50)} (${Math.round(e.getBoundingClientRect().right)} px; «${(e.closest("li, section, div")?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80)}»)`).join(" | ")}`;
  });

  // Abre cada plegable de la página (los <details> de primer nivel dentro de <main> que no están en un panel ni son un «?»).
  async function abrirPlegables(p: Page): Promise<number> {
    return p.evaluate(() => {
      const ds = [...document.querySelectorAll("main details")].filter((d) => !d.closest("dialog") && !d.querySelector(':scope > summary[aria-label^="Qué es esto"]'));
      for (const d of ds) (d as HTMLDetailsElement).open = true;
      return ds.length;
    });
  }

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    for (const quien of [HERNAN, NATALIA]) {
      const n = new Navegador();
      expect((await n.ingresar(quien)).destino, `${quien} entra`).not.toMatch(/^\/ingreso/);
      navs.set(quien, n);
    }
    natalia = await entrar("auxiliar");
  }, 240_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    await sql?.end({ timeout: 5 });
  }, 120_000);

  // ---------- Contador: Inicio ----------

  it("Contador 1 · Inicio: «Te toca a ti» con su porqué → a la vista, una fila por cosa con su porqué en una línea y un solo enlace", async (contexto) => {
    const p = await html(HERNAN, "/inicio");
    const seccion = p.locator('main section[aria-labelledby="te-toca"]');
    expect(await seccion.count(), "la sección").toBe(1);
    expect(await seccion.evaluate(toquesHasta), "a la vista").toBe(0);
    const filas = seccion.locator(":scope > ul > li");
    const n = await filas.count();
    if (n === 0) {
      expect(await textoDe(seccion.locator("h2#te-toca")), "sin nada: lo dice").toMatch(/No te toca nada hoy|No se pudo leer/);
      contexto.skip("Al contador no le toca nada en esta base: las filas no se vieron (corre `pnpm demo`).");
      return;
    }
    expect(await textoDe(seccion.locator("h2#te-toca")), "el título").toMatch(/^Te toca a ti/);
    expect(await textoDe(seccion.locator("h2#te-toca > span")), "el número en el título").toBe(String(n));
    let conDevolver = 0;
    for (let i = 0; i < n; i += 1) {
      const fila = filas.nth(i);
      const titulo = await textoDe(fila.locator("p").first());
      expect(titulo, `fila ${i + 1}: su título`).not.toBe("");
      expect(await fila.evaluate(toquesHasta), `${titulo}: a la vista`).toBe(0);
      const enlaces = fila.locator("a[href]");
      expect(await enlaces.count(), `${titulo}: un solo enlace`).toBe(1);
      expect(await enlaces.first().evaluate(toquesHasta), `${titulo}: el enlace, a la vista`).toBe(0);
      // El porqué: un solo renglón de texto bajo el título (un <span>, sin párrafos ni listas).
      const porque = fila.locator(":scope > div > div > span").first();
      if ((await porque.count()) > 0) {
        expect(await porque.evaluate(toquesHasta), `${titulo}: el porqué, a la vista`).toBe(0);
        expect(await fila.locator(":scope > div > p").count(), `${titulo}: solo el título como párrafo`).toBe(1);
        expect(await fila.locator(":scope > div ul, :scope > div ol").count(), `${titulo}: sin listas`).toBe(0);
      } else {
        console.warn(`«${titulo}» no trae porqué.`);
      }
      const devolver = fila.locator("details > summary", { hasText: /^Devolvérselo a / });
      if ((await devolver.count()) > 0) {
        conDevolver += 1;
        expect(await devolver.evaluate(toquesHasta), `${titulo}: «Devolvérselo a…», a la vista`).toBe(0);
        expect(await toques(fila, "details input[name='nota']"), `${titulo}: la nota, a un toque`).toBe(1);
      }
    }
    if (conDevolver === 0) console.warn("Ninguna fila de «Te toca a ti» trae «Devolvérselo a Natalia…» en esta base.");
  }, PRUEBA);

  it("Contador 2 · Inicio: «Necesita atención» en tabla → plegado, la cabecera = cabeceraDeAtencion de las filas; al abrir, una fila por motivo con quién actúa", async (contexto) => {
    const p = await html(HERNAN, "/inicio");
    const det = p.locator("main details#necesita-atencion");
    expect(await det.count(), "el plegable").toBe(1);
    expect(await det.evaluate((d) => (d as HTMLDetailsElement).open), "cerrado").toBe(false);
    expect(await textoDe(det.locator(":scope > summary h2#atencion")), "el título, en la cabecera").toBe("Necesita atención");
    expect(await det.locator(":scope > summary").evaluate(toquesHasta), "la cabecera, a la vista").toBe(0);
    const filas = det.locator('ul[aria-label="Necesita atención, por motivo"] > li[data-grupo]');
    const n = await filas.count();
    const grupos: { n: number; quien: { teToca: boolean; espera: boolean } }[] = [];
    for (let i = 0; i < n; i += 1) {
      const fila = filas.nth(i);
      expect(await fila.evaluate(toquesHasta), `fila ${i + 1}: a un toque`).toBe(1);
      const enlace = fila.locator(":scope > a[href]");
      expect(await enlace.count(), `fila ${i + 1}: lleva a su caso`).toBe(1);
      expect(await enlace.getAttribute("href")).toMatch(/^\/(documentos\/|modulos\/[a-z]+\?pestana=atencion)/);
      // #74: la cifra lleva su unidad para el lector de pantalla («3<span class="sr-only"> casos</span>»).
      const conUnidad = await textoDe(fila.locator("b.cifra"));
      expect(conUnidad, `fila ${i + 1}: su número, con su unidad para el lector`).toMatch(/^\d+ casos?$/);
      expect(await fila.locator("b.cifra > .sr-only").count(), `fila ${i + 1}: la unidad, oculta a la vista`).toBe(1);
      const cifra = conUnidad.replace(/ casos?$/, "");
      const t = await textoDe(fila);
      const quien = Object.keys(QUIEN).find((q) => t.endsWith(q));
      expect(quien, `fila ${i + 1}: quién actúa («${t}»)`).toBeDefined();
      expect(await fila.locator("span.text-xs").count(), `fila ${i + 1}: sede y lo más grave`).toBeGreaterThanOrEqual(1);
      expect(await textoDe(fila.locator("span.text-xs").first()), `fila ${i + 1}: «sede · lo más grave»`).toMatch(/ · /);
      grupos.push({ n: Number(cifra), quien: QUIEN[quien ?? ""] ?? { teToca: false, espera: false } });
    }
    const esperada = cabeceraDeAtencion(grupos);
    // El resumen del plegable (su último <span>, sin aria-label: el texto visible ya lo dice).
    const resumen = det.locator(":scope > summary > span").last();
    expect(await textoDe(resumen), "la cabecera (texto)").toBe(esperada.texto);
    expect(await det.locator(":scope > div a[href='/bandeja?vista=atencion']").count(), "«Abrir la bandeja», dentro").toBe(n > 0 ? 1 : 0);
    if (n === 0) contexto.skip("Nada necesita atención en esta base: la cabecera dice «Nada» y no hay filas que sumar.");
  }, PRUEBA);

  it("Contador 3 · Inicio: «Cierre de octubre» → a la vista, una tarjeta por sede con su estado, sus marcas y «N de 7 partes»", async () => {
    const p = await html(HERNAN, "/inicio");
    const seccion = p.locator('main section[aria-labelledby="cierre"]');
    expect(await seccion.count(), "la sección").toBe(1);
    expect(await textoDe(seccion.locator("h2#cierre")), "el título").toMatch(/^Cierre de [a-záéíóú]+$/);
    expect(await seccion.evaluate(toquesHasta), "a la vista").toBe(0);
    const tarjetas = seccion.locator("ul[data-sedes] > li");
    const n = await tarjetas.count();
    const [s] = await sql<{ n: number }[]>`select count(*)::int as n from sedes where empresa_id = ${EMPRESA}`;
    expect(n, "una tarjeta por sede").toBe(s?.n ?? -1);
    for (let i = 0; i < n; i += 1) {
      const t = tarjetas.nth(i);
      expect(await t.evaluate(toquesHasta), `tarjeta ${i + 1}: a la vista`).toBe(0);
      const enlace = t.locator(":scope > a[href]");
      expect(await enlace.count(), `tarjeta ${i + 1}: un enlace`).toBe(1);
      expect(await enlace.getAttribute("href"), `tarjeta ${i + 1}: a su cierre`).toMatch(/^\/cierre\/[0-9a-f-]{36}(\?mes=\d{4}-\d{2}(-\d{2})?)?$/);
      expect(await t.locator("[data-marcas]").count(), `tarjeta ${i + 1}: las marcas`).toBe(1);
      const texto = await textoDe(t);
      expect(texto, `tarjeta ${i + 1}: «N de 7 partes»`).toMatch(/\d+ de 7 partes/);
      expect(await t.locator("span.font-semibold").first().textContent(), `tarjeta ${i + 1}: el nombre`).toBeTruthy();
    }
    expect(await seccion.locator("a[href^='/cierre']", { hasText: "Ver por sede" }).count(), "«Ver por sede»").toBe(1);
  }, PRUEBA);

  it("Contador 4 · Inicio: «Esperando a otros» → plegado, con el número en la cabecera", async () => {
    const p = await html(HERNAN, "/inicio");
    const seccion = p.locator('main section[aria-labelledby="espera"]');
    expect(await seccion.count(), "la sección").toBe(1);
    const det = seccion.locator(":scope > details");
    expect(await det.evaluate((d) => (d as HTMLDetailsElement).open), "cerrado").toBe(false);
    expect(await textoDe(det.locator(":scope > summary h2#espera")), "el título").toBe("Esperando a otros");
    const numero = await textoDe(det.locator(":scope > summary b"));
    expect(numero, "el número, en la cabecera").toMatch(/^\d+$/);
    const filas = det.locator(":scope > div > ul > li");
    expect(await filas.count(), "el número = las filas").toBe(Number(numero));
    for (let i = 0; i < (await filas.count()); i += 1) {
      expect(await filas.nth(i).evaluate(toquesHasta), `fila ${i + 1}: a un toque`).toBe(1);
      expect(await filas.nth(i).locator("a[href]").count(), `fila ${i + 1}: lleva a su caso`).toBe(1);
    }
  }, PRUEBA);

  it("Contador 5 · Inicio: «Tus primeros pasos» (cinco) → «Por dónde empiezo», tres pasos a la vista", async (contexto) => {
    let p = await html(HERNAN, "/inicio");
    let guia = p.locator('main section[aria-label="Por dónde empiezo"]');
    let ruta = "/inicio";
    if ((await guia.count()) === 0) {
      ruta = "/inicio?guia=1";
      p = await html(HERNAN, ruta);
      guia = p.locator('main section[aria-label="Por dónde empiezo"]');
    }
    if ((await guia.count()) === 0) {
      contexto.skip("«Por dónde empiezo» no sale en /inicio ni con ?guia=1 (la guía del contador no está pendiente o se mira «como otra persona»); no se fuerza en la base.");
      return;
    }
    expect(await guia.evaluate(toquesHasta), `${ruta}: a la vista`).toBe(0);
    const pasos = AYUDA.contador.porDondeEmpiezo ?? [];
    expect(pasos.length, "tres pasos en la ayuda").toBe(3);
    const enlaces = guia.locator("ol > li > a[href]");
    expect(await enlaces.count(), "tres pasos").toBe(3);
    for (const [i, paso] of pasos.entries()) {
      expect(await enlaces.nth(i).getAttribute("href"), `paso ${i + 1}: a dónde`).toBe(paso.ruta);
      expect(await textoDe(enlaces.nth(i)), `paso ${i + 1}: su título`).toContain(paso.titulo);
      expect(await enlaces.nth(i).evaluate(toquesHasta), `paso ${i + 1}: a la vista`).toBe(0);
    }
    expect(await textoDe(guia), "cuántos van").toMatch(/\d de 3/);
    expect(await guia.locator("form button[type='submit']").count(), "«Cerrar» la guía").toBe(1);
    // Antes de «Te toca a ti»; y ya no la lista de cinco.
    expect(await guia.evaluate((g) => Boolean(g.compareDocumentPosition(document.querySelector('section[aria-labelledby="te-toca"]') as Node) & Node.DOCUMENT_POSITION_FOLLOWING)), "antes de «Te toca a ti»").toBe(true);
    expect(await p.locator("main", { hasText: "Tus primeros pasos" }).count(), "sin «Tus primeros pasos»").toBe(0);
  }, PRUEBA);

  // ---------- Auxiliar contable: Tu día ----------

  it("Auxiliar 1 · «Tu día»: cinco tarjetas y la del paso actual → una sola lista de cinco pasos; el que sigue (aria-current) viene abierto con su botón; ?paso=n abre el n", async () => {
    const p = await html(NATALIA, "/tu-dia");
    const lista = p.locator('main ol[aria-label="Tu día, en orden"]');
    expect(await lista.count(), "una sola lista").toBe(1);
    const pasos = lista.locator(":scope > li[data-paso]");
    expect(await pasos.count(), "cinco pasos").toBe(5);
    for (let n = 1; n <= 5; n += 1) {
      const cab = lista.locator(`li[data-paso="${n}"] > a`);
      expect(await cab.getAttribute("href"), `paso ${n}: su cabecera abre ?paso=${n}`).toBe(`/tu-dia?paso=${n}`);
      expect(await cab.evaluate(toquesHasta), `paso ${n}: a la vista`).toBe(0);
    }
    const actual = lista.locator('li[data-paso] > a[aria-current="step"]');
    const abiertos = lista.locator("li[data-abierto]");
    if ((await actual.count()) === 0) {
      expect(await textoDe(p.locator("main")), "sin paso actual: «Terminaste tu día.»").toContain("Terminaste tu día.");
      expect(await abiertos.count(), "ninguno abierto").toBe(0);
    } else {
      expect(await actual.count(), "un solo paso actual").toBe(1);
      const n = Number(await actual.evaluate((a) => a.parentElement?.getAttribute("data-paso")));
      expect(await abiertos.count(), "uno abierto").toBe(1);
      expect(await abiertos.getAttribute("data-paso"), "el abierto es el que sigue").toBe(String(n));
      expect(await abiertos.locator('section[aria-labelledby="paso-actual"]').count(), "con su cuerpo").toBe(1);
      expect(await textoDe(p.locator("main")), "sin «Terminaste tu día.»").not.toContain("Terminaste tu día.");
    }
    for (let n = 1; n <= 5; n += 1) {
      const q = await html(NATALIA, `/tu-dia?paso=${n}`);
      const ab = q.locator('main ol[aria-label="Tu día, en orden"] > li[data-abierto]');
      expect(await ab.count(), `?paso=${n}: uno abierto`).toBe(1);
      expect(await ab.getAttribute("data-paso"), `?paso=${n}: el ${n}`).toBe(String(n));
      const cuerpo = ab.locator('section[aria-labelledby="paso-actual"]');
      expect(await cuerpo.count(), `?paso=${n}: su cuerpo`).toBe(1);
      expect(await cuerpo.evaluate(toquesHasta), `?paso=${n}: a la vista`).toBe(0);
      const principal = cuerpo.locator("a[data-primario]");
      if (n === 3 && (await principal.count()) === 0) {
        console.warn("Paso 3 sin nada distinto: sin «Revisar el primero»; queda «Abrir la bandeja».");
      } else {
        expect(await principal.count(), `?paso=${n}: un botón principal`).toBe(1);
        expect(await principal.getAttribute("href"), `?paso=${n}: a su lugar`).toMatch(DESTINO_DEL_PASO[n] as RegExp);
      }
      if (n === 3) expect(await cuerpo.locator("a[href='/bandeja']").count(), "paso 3: «Abrir la bandeja»").toBe(1);
      if (n === 5) {
        expect(await textoDe(principal), "paso 5: el botón").toBe("Ir a Por enviar a World Office");
        expect(await textoDe(cuerpo), "paso 5: lo que queda del tope").toMatch(/Quedan \d+ de 100 documentos este mes\./);
      }
    }
  }, PRUEBA);

  it("Auxiliar 2 · «Tu día»: «Esperando a otros» → plegado, con el número", async () => {
    const p = await html(NATALIA, "/tu-dia");
    const det = p.locator('main section[aria-labelledby="esperando"] > details');
    expect(await det.count(), "el plegable").toBe(1);
    expect(await det.evaluate((d) => (d as HTMLDetailsElement).open), "cerrado").toBe(false);
    expect(await textoDe(det.locator(":scope > summary h2#esperando")), "el título").toBe("Esperando a otros");
    const numero = await textoDe(det.locator(":scope > summary b"));
    expect(numero, "el número, en la cabecera").toMatch(/^\d+$/);
    const filas = det.locator(":scope > div > ul > li");
    expect(await filas.count(), "el número = las filas").toBe(Number(numero));
    for (let i = 0; i < (await filas.count()); i += 1) expect(await filas.nth(i).evaluate(toquesHasta), `fila ${i + 1}: a un toque`).toBe(1);
    if (Number(numero) === 0) console.warn("Nada espera a otros en esta base: el plegable está vacío.");
  }, PRUEBA);

  it("Auxiliar 3 · «Tu día»: «Devuelto por World Office» → a la vista, una fila que abre su panel (código, frase, «Qué sigue» y «Abrir el documento»)", async (contexto) => {
    const p = await html(NATALIA, "/tu-dia");
    const seccion = p.locator('main section[aria-labelledby="devuelto-wo"]');
    expect(await seccion.count(), "la sección").toBe(1);
    expect(await seccion.evaluate(toquesHasta), "a la vista").toBe(0);
    const filas = seccion.locator("ul > li[data-fila]");
    const n = await filas.count();
    if (n === 0) {
      expect(await textoDe(seccion), "sin nada: lo dice").toMatch(/Nada devuelto por World Office|No se pudo leer/);
      contexto.skip("World Office no devolvió nada en esta base: ninguna fila que abrir.");
      return;
    }
    expect(await textoDe(seccion.locator("h2#devuelto-wo")), "el número en el título").toBe(`Devuelto por World Office ${n}`);
    // Sin pedirlo, ningún panel en la página.
    expect(await seccion.locator("dialog").count(), "ningún panel sin pedirlo").toBe(0);
    for (let i = 0; i < n; i += 1) {
      const a = filas.nth(i).locator("a[data-panel-abre]");
      expect(await a.count(), `fila ${i + 1}: abre su panel`).toBe(1);
      expect(await a.evaluate(toquesHasta), `fila ${i + 1}: a la vista`).toBe(0);
      const clave = (await a.getAttribute("data-panel-abre")) ?? "";
      expect(clave, `fila ${i + 1}: la clave`).toMatch(/^devuelto-[0-9a-f-]{36}$/);
      const href = (await a.getAttribute("href")) ?? "";
      expect(new URL(href, URL_APP).searchParams.get("panel"), `fila ${i + 1}: por dirección`).toBe(clave);
      expect(await textoDe(filas.nth(i)), `fila ${i + 1}: su frase y su código`).toMatch(/«.+».*(Código \S+|Devuelto)/);
      if (i > 0) continue;
      const q = await html(NATALIA, new URL(href, URL_APP).pathname + new URL(href, URL_APP).search);
      const hoja = q.locator(panel(clave));
      expect(await abierto(hoja), "?panel= lo trae abierto").toBe(true);
      const t = await textoDe(hoja);
      expect(t, "el código").toMatch(/Código \S+|Devuelto/);
      expect(t, "la frase").toMatch(/«.+»/);
      expect(t, "qué sigue").toContain("Qué sigue:");
      const abrir = hoja.locator("footer a", { hasText: "Abrir el documento" });
      expect(await abrir.count(), "«Abrir el documento»").toBe(1);
      expect(await abrir.getAttribute("href")).toBe(`/documentos/${clave.replace(/^devuelto-/, "")}`);
    }
  }, PRUEBA);

  it("Auxiliar 4 · «Tu día»: «Tus primeros pasos» → una fila que abre los cinco pasos", async () => {
    let p = await html(NATALIA, "/tu-dia");
    const pendiente = (await p.locator('main button[data-panel-abre="primeros-pasos"]').count()) > 0;
    if (pendiente) {
      const fila = p.locator('main button[data-panel-abre="primeros-pasos"]');
      expect(await fila.evaluate(toquesHasta), "la fila, a la vista").toBe(0);
      // Como la maqueta: el nombre y la flecha, sin el número (revisión de interfaz de R59).
      expect(await textoDe(fila), "su nombre").toBe("Tus primeros pasos");
      const hoja = p.locator(panel("primeros-pasos"));
      expect(await abierto(hoja), "cerrado sin pedirlo").toBe(false);
      expect(await toques(p, `${panel("primeros-pasos")} ol > li`), "los pasos, a un toque").toBe(1);
    } else {
      console.warn("La guía de Natalia no está pendiente: se mira con ?guia=1.");
    }
    p = await html(NATALIA, "/tu-dia?guia=1");
    const fila = p.locator('main button[data-panel-abre="primeros-pasos"]');
    expect(await fila.count(), "?guia=1: la fila").toBe(1);
    const hoja = p.locator(panel("primeros-pasos"));
    expect(await abierto(hoja), "?guia=1: abierto").toBe(true);
    const pasos = AYUDA.auxiliar.primerosPasos;
    expect(pasos.length, "cinco en la ayuda").toBe(5);
    const items = hoja.locator("ol > li");
    expect(await items.count(), "los cinco pasos").toBe(5);
    for (const [i, paso] of pasos.entries()) expect(await textoDe(items.nth(i)), `paso ${i + 1}`).toContain(enUnaLinea(paso.que));
    expect(await hoja.locator("footer form button[type='submit']", { hasText: "Entendido, no mostrar más" }).count(), "«Entendido, no mostrar más»").toBe(1);
    // Sin «Por dónde empiezo» para la auxiliar (M2, A).
    expect(await p.locator('main section[aria-label="Por dónde empiezo"]').count(), "sin «Por dónde empiezo»").toBe(0);
  }, PRUEBA);

  // ---------- Auxiliar contable: De las sedes ----------

  const SECCIONES = [
    { id: "del-contador", prefijo: "contador-", pie: /^Revisar/ },
    { id: "nuevo", prefijo: "soporte-", pie: /^(Revisar|Completar)/ },
    { id: "devuelto", prefijo: "devuelto-", pie: /^Ver lo que subió/ },
    { id: "dijeron", prefijo: "recibo-", pie: /^Revisar/ },
  ] as const;

  it("Auxiliar 5 · «De las sedes»: cuatro tarjetas con sus salidas en cada fila → veredicto = veredictoDeLasSedes y una fila por soporte; «Devolver a la sede…» y «Pasar al contador…», en el panel", async () => {
    const p = await html(NATALIA, "/de-las-sedes");
    const cuantos: Record<string, number> = {};
    let conLasDos = 0;
    for (const s of SECCIONES) {
      const seccion = p.locator(`main section[aria-labelledby="${s.id}"]`);
      if ((await seccion.count()) === 0) {
        expect(s.id, "solo «Te lo devolvió el contador» puede faltar (sin nada)").toBe("del-contador");
        cuantos[s.id] = 0;
        continue;
      }
      expect(await seccion.evaluate(toquesHasta), `${s.id}: a la vista`).toBe(0);
      const filas = seccion.locator("ul > li[data-soporte]");
      const n = await filas.count();
      cuantos[s.id] = n;
      const numero = await textoDe(seccion.locator(`h2#${s.id} > span`));
      expect(numero, `${s.id}: el número en el título`).toBe(String(n));
      for (let i = 0; i < n; i += 1) {
        const clave = (await filas.nth(i).getAttribute("data-soporte")) ?? "";
        expect(clave.startsWith(s.prefijo), `${s.id}: ${clave}`).toBe(true);
        const boton = filas.nth(i).locator(`button[data-panel-abre="${clave}"]`);
        expect(await boton.count(), `${clave}: un botón que abre su panel`).toBe(1);
        expect(await boton.evaluate(toquesHasta), `${clave}: a la vista`).toBe(0);
        // En la fila, ninguna salida: solo el botón.
        expect(await filas.nth(i).locator("form, details, a").count(), `${clave}: sin salidas en la fila`).toBe(0);
        const hoja = p.locator(panel(clave));
        expect(await hoja.count(), `${clave}: su panel, en la página`).toBe(1);
        expect(await abierto(hoja), `${clave}: cerrado`).toBe(false);
        const pie = hoja.locator("footer a[href]");
        expect(await pie.count(), `${clave}: el pie`).toBe(1);
        expect(await textoDe(pie), `${clave}: «Revisar», «Completar» o «Ver lo que subió»`).toMatch(s.pie);
        expect(await pie.evaluate(toquesHasta), `${clave}: el pie, a un toque`).toBe(1);
        const id = clave.slice(s.prefijo.length);
        const devolver = hoja.locator(`details#devolver-${id} > summary`);
        const pasar = hoja.locator(`details#pasar-${id} > summary`);
        if ((await devolver.count()) > 0) {
          expect(await textoDe(devolver), `${clave}: «Devolver a la sede…»`).toMatch(/^Devolver a la sede…/);
          expect(await devolver.evaluate(toquesHasta), `${clave}: «Devolver a la sede…», a un toque`).toBe(1);
          expect(await toques(hoja, `details#devolver-${id} select[name='motivo']`), `${clave}: el motivo, a dos toques`).toBe(2);
        }
        if ((await pasar.count()) > 0) {
          expect(await textoDe(pasar), `${clave}: «Pasar al contador…»`).toMatch(/^Pasar al contador…/);
          expect(await pasar.evaluate(toquesHasta), `${clave}: «Pasar al contador…», a un toque`).toBe(1);
          expect(await toques(hoja, `details#pasar-${id} input[name='nota']`), `${clave}: la nota, a dos toques`).toBe(2);
        }
        if ((await devolver.count()) > 0 && (await pasar.count()) > 0) conLasDos += 1;
      }
    }
    // Ningún formulario de devolver o pasar fuera de su panel.
    expect(await p.locator("main form:has(input[name='objeto'])").evaluateAll((fs) => fs.every((f) => f.closest("dialog") !== null)), "las salidas, solo en los paneles").toBe(true);
    const v = veredictoDeLasSedes({ nuevos: cuantos.nuevo ?? 0, dijeron: cuantos.dijeron ?? 0, delContador: cuantos["del-contador"] ?? 0, devueltos: cuantos.devuelto ?? 0 });
    const frase = p.locator("main b", { hasText: v.frase });
    expect(await frase.count(), `el veredicto «${v.frase}»`).toBeGreaterThanOrEqual(1);
    expect(await frase.first().evaluate(toquesHasta), "a la vista").toBe(0);
    expect(await textoDe(frase.first().locator("..")), "con su complemento").toBe(enUnaLinea(`${v.frase}${v.complemento ? ` ${v.complemento}` : ""}`));
    // ?panel=<clave> lo trae abierto.
    const primera = await p.locator("main li[data-soporte]").first().getAttribute("data-soporte");
    if (primera) expect(await abierto((await html(NATALIA, `/de-las-sedes?panel=${primera}`)).locator(panel(primera))), `?panel=${primera}`).toBe(true);
    if (conLasDos === 0) console.warn("Ningún soporte con las dos salidas en su panel en esta base.");
  }, PRUEBA);

  it("Auxiliar 6 · «De las sedes»: «Cajas» → a la vista, una fila por caja atrasada o sin conteos y una con las que están al día", async () => {
    const p = await html(NATALIA, "/de-las-sedes");
    const seccion = p.locator('main section[aria-labelledby="cajas"]');
    expect(await seccion.count(), "la sección").toBe(1);
    expect(await textoDe(seccion.locator("h2#cajas"))).toBe("Cajas");
    const filas = seccion.locator(":scope > ul > li");
    const n = await filas.count();
    for (let i = 0; i < n; i += 1) expect(await filas.nth(i).evaluate(toquesHasta), `fila ${i + 1}: a la vista`).toBe(0);
    const l = await leerDeLasSedes(natalia, { yo: idDe("auxiliar"), hoy: hoy() });
    expect(l.ok, "lo de las sedes se lee").toBe(true);
    if (!l.ok) return;
    const cajas = l.datos.cajas ?? [];
    const atrasadas = cajas.filter((c) => c.diasSinCuadrar !== null && c.diasSinCuadrar > 0);
    const sinConteos = cajas.filter((c) => c.diasSinCuadrar === null);
    const alDia = cajas.filter((c) => c.diasSinCuadrar === 0);
    expect(n, `una fila por caja atrasada (${atrasadas.length}) o sin conteos (${sinConteos.length}) y una con las al día (${alDia.length})`).toBe(atrasadas.length + sinConteos.length + (alDia.length > 0 ? 1 : 0));
    const t = await textoDe(seccion);
    for (const c of atrasadas) expect(t, `${c.sede}: atrasada`).toContain(c.sede);
    if (alDia.length > 0) expect(await textoDe(filas.last()), "la de las que están al día").toContain("Al día");
    if (n !== 2) console.warn(`«Cajas» tiene ${n} filas en esta base (la maqueta, dos).`);
  }, PRUEBA);

  // ---------- Auxiliar contable: sin acceso ----------

  it("Auxiliar 7 · Sin acceso a «Se aprueba solo», Parámetros y Cierre → igual: «No tienes acceso a esta parte. Pídeselo a Cecilia Marulanda.»", async () => {
    // En el código: el menú de la auxiliar no trae ninguna de las tres (puedeAbrir = el menú; Ajustes, vacío).
    const delMenu = new Set(navegacionDe("auxiliar").todas.map((e) => e.ruta.split("#")[0]?.split("?")[0]));
    for (const r of ["/aprobacion", "/parametros", "/cierre"]) expect(delMenu.has(r), `${r} no está en su menú`).toBe(false);
    const [sede] = await sql<{ id: string }[]>`select id::text from sedes where empresa_id = ${EMPRESA} order by nombre limit 1`;
    const rutas: [string, string[]][] = [
      ["/aprobacion", ["Se aprueba solo"]],
      ["/parametros", ["Parámetros"]],
      ["/cierre", ["Cierre por sede"]],
      ...(sede ? ([[`/cierre/${sede.id}`, ["Cierre por sede"]]] as [string, string[]][]) : []),
    ];
    for (const [ruta, titulos] of rutas) {
      const p = await html(NATALIA, ruta);
      const main = p.locator("main");
      const t = await textoDe(main);
      expect(t, `${ruta}: niega`).toContain(SIN_ACCESO);
      expect(await textoDe(main.locator("h1")), `${ruta}: el título`).toBe(titulos[0]);
      // Nada de la pantalla: ni formularios ni tablas ni tarjetas de sede.
      expect(await main.locator("form, table, ul[data-sedes], dialog").count(), `${ruta}: nada suyo`).toBe(0);
    }
    // La auxiliar no tiene «Ajustes» en el menú (allí viven «Se aprueba solo» y Parámetros).
    expect(navegacionDe("auxiliar").ajustes.flatMap((s) => s.entradas).length, "sin Ajustes").toBe(0);
  }, PRUEBA);

  // ---------- Con JavaScript: axe y desborde ----------

  // Un panel de cada pantalla, por dirección: en Tu día, el de lo devuelto (o «Tus primeros pasos» con ?guia=1); en De
  // las sedes, el del primer soporte. El inicio del contador no tiene paneles.
  async function conPanel(pantalla: "/tu-dia" | "/de-las-sedes"): Promise<{ ruta: string; clave: string } | null> {
    const p = await html(NATALIA, pantalla);
    if (pantalla === "/tu-dia") {
      const clave = await p.locator('main section[aria-labelledby="devuelto-wo"] a[data-panel-abre]').first().getAttribute("data-panel-abre").catch(() => null);
      return clave ? { ruta: `/tu-dia?panel=${clave}`, clave } : { ruta: "/tu-dia?guia=1", clave: "primeros-pasos" };
    }
    const clave = await p.locator("main li[data-soporte]").first().getAttribute("data-soporte").catch(() => null);
    return clave ? { ruta: `/de-las-sedes?panel=${clave}`, clave } : null;
  }

  it.each([TELEFONO, ESCRITORIO])("axe en 0 (serias y críticas) a $width px en las tres pantallas, con cada plegable abierto y con un panel abierto", async (vista) => {
    const c = await como(HERNAN, vista);
    await ir(c, "/inicio");
    expect(await abrirPlegables(c), "Inicio: sus plegables").toBeGreaterThanOrEqual(2);
    await revisarAxe(c, `Inicio del contador a ${vista.width} px, plegables abiertos`);
    const a = await como(NATALIA, vista);
    for (const ruta of ["/tu-dia", "/de-las-sedes"] as const) {
      await ir(a, ruta);
      const n = await abrirPlegables(a);
      if (ruta === "/tu-dia") expect(n, "Tu día: «Esperando a otros»").toBeGreaterThanOrEqual(1);
      await revisarAxe(a, `${ruta} a ${vista.width} px, plegables abiertos`);
      const conElPanel = await conPanel(ruta);
      if (!conElPanel) {
        console.warn(`${ruta}: ningún panel que abrir en esta base.`);
        continue;
      }
      await ir(a, conElPanel.ruta);
      await expect.poll(() => abierto(a.locator(panel(conElPanel.clave))), { timeout: 30_000 }).toBe(true);
      await revisarAxe(a, `${conElPanel.ruta} a ${vista.width} px, con el panel abierto`);
    }
  }, PRUEBA);

  it("sin desborde a 320 px en las tres pantallas, con los plegables abiertos y con un panel abierto", async () => {
    const c = await como(HERNAN, ESTRECHO);
    await ir(c, "/inicio");
    expect.soft(await desborda(c), `Inicio: ${await quienSeSale(c)}`).toBe(false);
    await abrirPlegables(c);
    expect.soft(await desborda(c), `Inicio, plegables abiertos: ${await quienSeSale(c)}`).toBe(false);
    const a = await como(NATALIA, ESTRECHO);
    for (const ruta of ["/tu-dia", "/de-las-sedes"] as const) {
      await ir(a, ruta);
      expect.soft(await desborda(a), `${ruta}: ${await quienSeSale(a)}`).toBe(false);
      await abrirPlegables(a);
      expect.soft(await desborda(a), `${ruta}, plegables abiertos: ${await quienSeSale(a)}`).toBe(false);
      const conElPanel = await conPanel(ruta);
      if (!conElPanel) continue;
      await ir(a, conElPanel.ruta);
      const hoja = a.locator(panel(conElPanel.clave));
      await expect.poll(() => abierto(hoja), { timeout: 30_000 }).toBe(true);
      expect.soft(await desborda(a), `${conElPanel.ruta}: ${await quienSeSale(a)}`).toBe(false);
      expect.soft(await hoja.evaluate((x) => x.getBoundingClientRect().width), `${conElPanel.clave}: el panel cabe`).toBeLessThanOrEqual(ESTRECHO.width);
    }
  }, PRUEBA);

  // ---------- Devolver y pasar un soporte desde su panel (escriben y se deshacen) ----------

  type Huella = { traspasos: string; soporte: string };
  const huella = async (id: string): Promise<Huella> => {
    const [t] = await sql<{ h: string | null }[]>`select coalesce(string_agg(to_jsonb(t)::text, '|' order by t.creado_en, t.id), '') as h from traspasos t where t.objeto_id = ${id}`;
    const [s] = await sql<{ h: string | null }[]>`select to_jsonb(s)::text as h from soportes s where s.id = ${id}`;
    return { traspasos: t?.h ?? "", soporte: s?.h ?? "" };
  };

  // El primer soporte de «Nuevo» cuyo panel trae las dos salidas.
  async function soporteConLasDos(): Promise<string | null> {
    const p = await cargarSinJavaScript(nav(NATALIA), "/de-las-sedes");
    const claves = await p.locator('main section[aria-labelledby="nuevo"] li[data-soporte^="soporte-"]').evaluateAll((ls) => ls.map((l) => l.getAttribute("data-soporte") ?? ""));
    for (const clave of claves) {
      const id = clave.replace(/^soporte-/, "");
      if ((await p.locator(`${panel(clave)} details#devolver-${id}`).count()) > 0 && (await p.locator(`${panel(clave)} details#pasar-${id}`).count()) > 0) return id;
    }
    return null;
  }

  // Hace `accion` sobre el soporte y, pase lo que pase, lo deja como estaba: borra los traspasos que creó la prueba y lo
  // que anotaron en la bitácora.
  async function conElSoporte(id: string, accion: () => Promise<void>): Promise<void> {
    const antes = await huella(id);
    const [marca] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    const desde = marca?.ahora ?? new Date().toISOString();
    try {
      await accion();
    } finally {
      const nuevos = await sql<{ id: string }[]>`select id::text from traspasos where objeto_id = ${id} and empresa_id = ${EMPRESA} and creado_en >= ${desde}::timestamptz`;
      const ids = nuevos.map((t) => t.id);
      if (ids.length > 0) {
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and entidad = 'traspasos' and entidad_id in ${sql(ids)} and creado_en >= ${desde}::timestamptz`;
        await sql`delete from traspasos where id in ${sql(ids)}`;
      }
      const despues = await huella(id);
      expect(despues.traspasos, "los traspasos del soporte, como estaban").toBe(antes.traspasos);
      expect(despues.soporte, "el soporte, como estaba").toBe(antes.soporte);
    }
  }

  async function abrirElSoporte(id: string): Promise<{ p: Page; hoja: Locator }> {
    const p = await como(NATALIA, ESCRITORIO);
    await ir(p, "/de-las-sedes");
    await p.locator(`main button[data-panel-abre="soporte-${id}"]`).click();
    const hoja = p.locator(panel(`soporte-${id}`));
    await expect.poll(() => abierto(hoja), { timeout: 30_000 }).toBe(true);
    return { p, hoja };
  }

  async function deshacerEnseguida(p: Page, parametro: "devuelto" | "pasado", inicio: RegExp, id: string): Promise<void> {
    await p.waitForURL((u) => u.pathname === "/de-las-sedes" && /^[0-9a-f-]{36}$/.test(u.searchParams.get(parametro) ?? ""), { timeout: NAVEGACION });
    const traspaso = new URL(p.url()).searchParams.get(parametro) ?? "";
    const t0 = Date.now();
    const boton = p.getByRole("button", { name: /^Deshacer/ });
    await boton.waitFor({ state: "visible", timeout: 15_000 });
    // Al volver de la acción, el panel del soporte no debe quedar abierto (modal) encima del aviso y de «Deshacer».
    // (Lo encontró esta prueba en R59: el panel abierto con showModal() seguía encima; se arregló con su `key`.)
    const tapa = await p.evaluate((sel) => (document.querySelector(sel) as HTMLDialogElement | null)?.open === true, panel(`soporte-${id}`));
    expect(tapa, `al volver con ?${parametro}=, el panel soporte-${id} sigue abierto encima de «Deshacer»`).toBe(false);
    const aviso = enUnaLinea(await p.evaluate(() => document.querySelector("main")?.textContent ?? ""));
    expect(aviso, "el aviso").toMatch(inicio);
    await boton.click({ timeout: 8_000 });
    console.warn(`«Deshacer» oprimido ${Date.now() - t0} ms después de volver con ?${parametro}=.`);
    await p.waitForURL((u) => u.pathname === "/de-las-sedes" && u.searchParams.has("aviso"), { timeout: NAVEGACION });
    await esperarContenido(p);
    expect(new URL(p.url()).searchParams.get("aviso") ?? "", "deshecho").toMatch(/^Deshecho/);
    const [t] = await sql<{ estado: string }[]>`select estado from traspasos where id = ${traspaso}`;
    expect(t?.estado, "el traspaso, retirado").toBe("retirado");
    expect(await p.locator(`main section[aria-labelledby="nuevo"] li[data-soporte="soporte-${id}"]`).count(), "sigue en «Nuevo»").toBe(1);
  }

  it("Devolver a la sede desde su panel: «Devolvérselo» → «Se lo devolviste a …: «No se ve el valor en la foto»» con «Deshacer»; deshecho, sigue en «Nuevo» (se deja como estaba)", async (contexto) => {
    const id = await soporteConLasDos();
    if (!id) {
      contexto.skip("Ningún soporte de «Nuevo» trae «Devolver a la sede…» y «Pasar al contador…» en su panel en esta base.");
      return;
    }
    await conElSoporte(id, async () => {
      const { p, hoja } = await abrirElSoporte(id);
      await hoja.locator(`details#devolver-${id} > summary`).click();
      await hoja.locator(`select#motivo-devolver-${id}`).selectOption({ label: "No se ve el valor en la foto" });
      await hoja.getByRole("button", { name: "Devolvérselo", exact: true }).click();
      await deshacerEnseguida(p, "devuelto", /Se lo devolviste a .+: «No se ve el valor en la foto»/, id);
    });
  }, PRUEBA);

  it("Pasar al contador desde su panel: «Pasárselo al contador» → «Se lo pasaste a …» con «Deshacer»; deshecho, sigue en «Nuevo» (se deja como estaba)", async (contexto) => {
    const id = await soporteConLasDos();
    if (!id) {
      contexto.skip("Ningún soporte de «Nuevo» trae «Devolver a la sede…» y «Pasar al contador…» en su panel en esta base.");
      return;
    }
    await conElSoporte(id, async () => {
      const { p, hoja } = await abrirElSoporte(id);
      await hoja.locator(`details#pasar-${id} > summary`).click();
      await hoja.locator(`input#nota-pasar-${id}`).fill("Prueba A236: ¿esto se causa como gasto de la sede?");
      await hoja.getByRole("button", { name: "Pasárselo al contador", exact: true }).click();
      await deshacerEnseguida(p, "pasado", /Se lo pasaste a /, id);
    });
  }, PRUEBA);
});
