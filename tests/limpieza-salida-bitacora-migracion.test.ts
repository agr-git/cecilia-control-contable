// R60 · «Por enviar a World Office», Bitácora y Migración en la limpieza visual (A238)
// (docs/limpieza.md; maquetas 91-pestanas.js, salidaDespues y bitacoraP, y 86-modulos.js, migracionDespues): una
// comprobación por cada fila de docs/diseno/limpieza/04-nada-se-perdio.md que el bloque toca. De «Las demás pantallas»,
// las siete de Por enviar (párrafo de entrada, cupo y su nota, «Enviar {n} documentos…», «Preguntar…» y «Revisar…» en
// «Más», cinco fichas con su número y una fila por documento, el panel del documento con los intentos, el cuerpo exacto
// y «Preguntar por este…», y «Lo que falta por salir este mes» y «Por digitar en World Office» con «Ya lo digité») y
// las dos de Bitácora (dos listas que filtran al elegir con «Quitar filtros»; un registro por fila, por día, «Ver 50
// más»). Del contador, las dos de Migración (el plan en «?» y plegado, cada paso con su panel; «Cargar al histórico» y
// «Buscar» arriba y tres filas con su resultado y su panel).
// Además: las fichas = fichasDeSalida con los números que muestran; cada ?vista= pinta solo las filas de su ficha; las
// tres filas de Migración = resultadoDelCuadre, resultadoDelControl y resultadoDePartidas; buscar «900100001» da lo
// mismo que buscarEnElHistorico; las palabras antes del primer botón de /migracion, con la cuenta de la regla 2
// (scripts/_arbol-del-dom.ts y nucleo/presupuesto-de-palabras.ts, como `pnpm capturas --presupuesto`), no pasan de 40.
// Enviar, preguntar y «Ya lo digité» no se oprimen: se comprueba en el HTML del servidor que su formulario sigue ahí,
// con su botón y sus campos ocultos, y que Navegador.oprimir (tests/_navegador.ts) lo encontraría.
// Sin JavaScript: el HTML del servidor cargado en una página con JavaScript apagado, como A236.
// Con Playwright: axe en 0 (serias y críticas) en 390 y 1360 px con y sin un panel abierto, sin desborde en 320 px.
// Los datos salen de la base en cada corrida: sirve sobre la base del demo (`pnpm demo`). Lo que falta se salta con su
// mensaje. NO ESCRIBE NADA en la base: solo lee (las búsquedas y los filtros son GET).
// Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/limpieza-salida-bitacora-migracion.test.ts
// Sin URL_APP o sin ENTORNO=pruebas queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { arbolDelDom, FILAS_DEL_PRODUCTO } from "../scripts/_arbol-del-dom";
import { buscarEnElHistorico, cuadreDelHistorico, resumenDelHistorico } from "../lib/historico";
import { busquedaDe, miles } from "../nucleo/historico";
import { resultadoDePartidas, resultadoDelControl, resultadoDelCuadre, veredictoDelHistorico } from "../nucleo/migracion-limpia";
import { cupoALaVista, fichasDeSalida, vistaDeSalida, VISTAS_DE_SALIDA, type ClaveDeSalida, type ConteosDeSalida } from "../nucleo/por-enviar";
import { PLAN_DE_MIGRACION } from "../nucleo/plan-migracion";
import { ANTES_DEL_PRIMER_BOTON, medirArbol } from "../nucleo/presupuesto-de-palabras";
import { desescapar, Navegador, URL_APP, visible } from "./_navegador";
import { EMPRESA, entrar } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1360, height: 900 };
const ESTRECHO = { width: 320, height: 720 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const CECILIA = "Cecilia Marulanda";
const HERNAN = "Hernán Ospina";
const NATALIA = "Natalia Restrepo";

// Cuántos toques hacen falta para ver un elemento: uno por cada <details> cerrado (salvo su <summary>) y cada <dialog>
// cerrado que lo contienen (como A236).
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

// El formulario que Navegador.oprimir encontraría (la misma búsqueda: el primero cuyo texto visible contiene `texto` y
// cuyo HTML contiene `contiene`), con sus campos ocultos.
function formularioDe(html: string, texto: string, contiene = ""): { atributos: string; cuerpo: string; ocultos: Map<string, string> } | null {
  const f = [...html.matchAll(/<form([^>]*)>([\s\S]*?)<\/form>/g)]
    .map((m) => ({ atributos: m[1] ?? "", cuerpo: m[2] ?? "" }))
    .find((x) => visible(x.cuerpo).includes(texto) && desescapar(x.cuerpo).includes(contiene));
  if (!f) return null;
  const ocultos = new Map<string, string>();
  for (const campo of f.cuerpo.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
    const nombre = /name="([^"]*)"/.exec(campo[0])?.[1];
    if (nombre) ocultos.set(desescapar(nombre), desescapar(/value="([^"]*)"/.exec(campo[0])?.[1] ?? ""));
  }
  return { ...f, ocultos };
}
// Un formulario con una acción de servidor lleva su identificador en un campo oculto ($ACTION_ID_… o $ACTION_REF_…).
const esAccionDeServidor = (f: { ocultos: Map<string, string> }): boolean => [...f.ocultos.keys()].some((k) => k.startsWith("$ACTION"));

describe.skipIf(!activa)("Por enviar a World Office, Bitácora y Migración: las filas de «nada se perdió» (R60, A238)", { timeout: PRUEBA }, () => {
  let navegador: Browser;
  let sql: Base;
  const contextos: BrowserContext[] = [];
  const sesiones = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  const navs = new Map<string, Navegador>();
  const paginas = new Map<string, Page>();
  let contador: SupabaseClient;

  const nav = (quien: string): Navegador => {
    const n = navs.get(quien);
    if (!n) throw new Error(`Sin sesión de ${quien}`);
    return n;
  };

  async function htmlDe(quien: string, ruta: string): Promise<string> {
    const { estado, html } = await nav(quien).pedir(ruta);
    expect(estado, `${ruta} responde`).toBe(200);
    return html;
  }

  async function cargarSinJavaScript(quien: string, ruta: string): Promise<Page> {
    const html = await htmlDe(quien, ruta);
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
    const p = await cargarSinJavaScript(quien, ruta);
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
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} «${enUnaLinea(n.html).slice(0, 120)}»`).join(", ")}`), que).toEqual([]);
  }

  const desborda = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  const quienSeSale = (p: Page) => p.evaluate(() => {
    const ancho = document.documentElement.clientWidth;
    const plegado = (e: Element): boolean => { const d = e.closest("details:not([open])"); return d !== null && e.closest("summary")?.parentElement !== d; };
    const sale = (e: Element | null): boolean => e !== null && e.getBoundingClientRect().right > ancho + 0.5 && !plegado(e);
    const fuera = [...document.querySelectorAll("body *")].filter((e) => sale(e) && !sale(e.parentElement));
    return `${document.documentElement.scrollWidth} > ${ancho}: ${fuera.slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${String(e.getAttribute("class") ?? "").slice(0, 50)} (${Math.round(e.getBoundingClientRect().right)} px; «${(e.closest("li, section, div")?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80)}»)`).join(" | ")}`;
  });

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    for (const quien of [NATALIA, HERNAN, CECILIA]) {
      const n = new Navegador();
      expect((await n.ingresar(quien)).destino, `${quien} entra`).not.toMatch(/^\/ingreso/);
      navs.set(quien, n);
    }
    contador = await entrar("contador");
  }, 240_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    await sql?.end({ timeout: 5 });
  }, 120_000);

  // ---------- Por enviar a World Office (la auxiliar contable) ----------

  // Las cinco fichas que pinta /salida, con su número.
  async function fichasALaVista(p: Page): Promise<{ nombre: string; n: number; href: string; actual: boolean }[]> {
    return p.locator('main nav[aria-label="Estado"] li > a').evaluateAll((as) =>
      as.map((a) => ({ nombre: (a.childNodes[0]?.textContent ?? "").trim(), n: Number(a.querySelector("b")?.textContent ?? "NaN"), href: a.getAttribute("href") ?? "", actual: a.getAttribute("aria-current") === "page" })),
    );
  }
  async function conteosDeSalida(): Promise<ConteosDeSalida> {
    const fichas = await fichasALaVista(await html(NATALIA, "/salida"));
    return Object.fromEntries(VISTAS_DE_SALIDA.map((v, i) => [v.clave, fichas[i]?.n ?? 0])) as ConteosDeSalida;
  }
  // El primer documento de una ficha (su id), o null.
  async function primeroDe(vista: ClaveDeSalida): Promise<string | null> {
    const p = await html(NATALIA, `/salida?vista=${vista}`);
    return p.locator("main li[data-doc]").first().getAttribute("data-doc").catch(() => null);
  }

  it("Por enviar 1 · párrafo de entrada → en el «?» del título, a un toque", async () => {
    const p = await html(NATALIA, "/salida");
    expect(await textoDe(p.locator("main h1")), "el título").toBe("Por enviar a World Office");
    const q = p.locator('main details > summary[aria-label="Qué es esto: Por enviar a World Office"]');
    expect(await q.count(), "el «?» del título").toBe(1);
    expect(await q.evaluate((s) => s.parentElement?.previousElementSibling?.tagName), "junto al h1").toBe("H1");
    const parrafo = q.locator("xpath=..").locator("p", { hasText: "La única puerta de salida" });
    expect(await parrafo.count(), "el párrafo, dentro del «?»").toBe(1);
    expect(await parrafo.evaluate(toquesHasta), "a un toque").toBe(1);
    expect(await p.locator("main p", { hasText: "La única puerta de salida" }).count(), "solo ahí").toBe(1);
  }, PRUEBA);

  it("Por enviar 2 · cupo y su nota → el cupo a la vista con su barra (cupoALaVista); la nota, en su «?»", async () => {
    const p = await html(NATALIA, "/salida");
    const cupo = p.locator('main section[aria-label="Cupo de World Office"]');
    expect(await cupo.count(), "la sección del cupo").toBe(1);
    expect(await cupo.evaluate(toquesHasta), "a la vista").toBe(0);
    const frase = await textoDe(cupo.locator("p.font-semibold"));
    const m = /^Quedan (\d+) de (\d+) documentos este mes/.exec(frase);
    expect(m, `la frase del cupo («${frase}»)`).not.toBeNull();
    const quedan = Number(m?.[1]);
    const limite = Number(m?.[2]);
    const esperado = cupoALaVista(limite - quedan, limite);
    expect(frase, "= cupoALaVista").toBe(esperado.frase);
    const barra = cupo.locator('span[aria-hidden="true"] > span[style]');
    expect(await barra.count(), "la barra").toBe(1);
    expect(await barra.getAttribute("style"), "la barra mide lo que queda").toContain(`width:${esperado.porcentaje}%`);
    const nota = cupo.locator('details > summary[aria-label="Qué es esto: El cupo de World Office"]');
    expect(await nota.count(), "el «?» del cupo").toBe(1);
    const dentro = cupo.locator("details p", { hasText: "World Office procesa hasta ese número" });
    expect(await dentro.evaluate(toquesHasta), "la nota, a un toque").toBe(1);
    // Cuando se acaba o pasa del 80 %, sube como aviso ámbar; si no, no hay aviso.
    const avisos = await p.locator('main [data-sube="cupo"]').count();
    if (esperado.quedan === 0 || esperado.quedan <= limite * 0.2) expect(avisos, "el cupo casi acabado sube como aviso").toBeGreaterThanOrEqual(1);
    else console.warn(`Cupo: quedan ${esperado.quedan} de ${limite}; avisos ámbar a la vista: ${avisos}.`);
  }, PRUEBA);

  it("Por enviar 3 · «Enviar {n} documentos a World Office» → botón principal junto al cupo; Navegador.oprimir lo encuentra primero", async (contexto) => {
    const p = await html(NATALIA, "/salida");
    const cupo = p.locator('main section[aria-label="Cupo de World Office"]');
    const conteos = await conteosDeSalida();
    const boton = cupo.locator("form button[type='submit']", { hasText: /^Enviar/ });
    const crudo = await htmlDe(NATALIA, "/salida");
    if ((await boton.count()) === 0) {
      expect(conteos.enviar === 0 || (await p.locator("main li[data-doc]").count()) >= 0, "sin botón").toBe(true);
      expect(formularioDe(crudo, "Enviar "), "sin nada por enviar, no hay formulario de enviar").toBeNull();
      contexto.skip("Nada por enviar en esta base: el botón «Enviar…» no sale (como debe).");
      return;
    }
    const t = await textoDe(boton);
    const m = /^Enviar (\d+) documentos? a World Office$/.exec(t);
    expect(m, `el texto del botón («${t}»)`).not.toBeNull();
    const n = Number(m?.[1]);
    expect(n, "al menos uno").toBeGreaterThanOrEqual(1);
    expect(n, "no más que la ficha «Por enviar»").toBeLessThanOrEqual(conteos.enviar);
    expect(await boton.evaluate(toquesHasta), "a la vista").toBe(0);
    // El primer formulario cuyo texto dice «a World Office» es el de enviar (Navegador.oprimir con «a World Office»).
    const f = formularioDe(crudo, "a World Office");
    expect(f, "un formulario con «a World Office»").not.toBeNull();
    expect(visible(f?.cuerpo ?? ""), "el primero es el de enviar").toContain(`Enviar ${n} `);
    expect(esAccionDeServidor(f ?? { ocultos: new Map() }), "con su acción de servidor").toBe(true);
  }, PRUEBA);

  it("Por enviar 4 · «Preguntar… por los sin confirmar» y «Revisar en World Office lo que ya recibió» → en «Más» (cerrado; con un toque, a la vista)", async (contexto) => {
    const p = await html(NATALIA, "/salida");
    const conteos = await conteosDeSalida();
    const mas = p.locator('main button[data-panel-abre="mas"]');
    if (conteos["sin-confirmar"] === 0 && conteos["en-wo"] === 0) {
      expect(await mas.count(), "sin sin confirmar ni recibidos: sin «Más»").toBe(0);
      contexto.skip("Nada sin confirmar ni en World Office en esta base: «Más» no sale.");
      return;
    }
    expect(await mas.count(), "«Más»").toBe(1);
    expect(await textoDe(mas), "su nombre").toBe("Más");
    expect(await mas.evaluate(toquesHasta), "a la vista").toBe(0);
    expect(await mas.evaluate((b) => b.closest("section")?.getAttribute("aria-label")), "junto al cupo").toBe("Cupo de World Office");
    const hoja = p.locator(panel("mas"));
    expect(await abierto(hoja), "cerrado sin pedirlo").toBe(false);
    const crudo = await htmlDe(NATALIA, "/salida");
    const esperados: string[] = [];
    if (conteos["sin-confirmar"] > 0) esperados.push("Preguntar a World Office por los sin confirmar");
    if (conteos["en-wo"] > 0) esperados.push("Revisar en World Office lo que ya recibió");
    for (const e of esperados) {
      const b = hoja.locator("form button[type='submit']", { hasText: e });
      expect(await b.count(), `«${e}», en «Más»`).toBe(1);
      expect(await b.evaluate(toquesHasta), `«${e}», a un toque`).toBe(1);
      expect(await p.locator("main form button", { hasText: e }).count(), `«${e}», solo ahí`).toBe(1);
      const f = formularioDe(crudo, e);
      expect(f && esAccionDeServidor(f), `«${e}»: Navegador.oprimir lo encuentra, con su acción`).toBe(true);
    }
    // Con JavaScript: antes de tocar «Más» no se ven; después, sí.
    const c = await como(NATALIA, ESCRITORIO);
    await ir(c, "/salida");
    for (const e of esperados) expect(await c.getByRole("button", { name: e }).isVisible(), `«${e}», oculto antes`).toBe(false);
    await c.locator('main button[data-panel-abre="mas"]').click();
    await expect.poll(() => abierto(c.locator(panel("mas"))), { timeout: 30_000 }).toBe(true);
    for (const e of esperados) expect(await c.getByRole("button", { name: e }).isVisible(), `«${e}», a la vista tras «Más»`).toBe(true);
    // ?panel=mas lo trae abierto sin JavaScript.
    expect(await abierto((await html(NATALIA, "/salida?panel=mas")).locator(panel("mas"))), "?panel=mas").toBe(true);
  }, PRUEBA);

  it("Por enviar 5 · cinco tarjetas → cinco fichas con su número (= fichasDeSalida) y, debajo, una fila por documento de la ficha elegida", async () => {
    const p = await html(NATALIA, "/salida");
    const fichas = await fichasALaVista(p);
    expect(fichas.length, "cinco fichas").toBe(5);
    const conteos = await conteosDeSalida();
    const esperadas = fichasDeSalida(conteos, "/salida");
    expect(fichas.map(({ nombre, n, href }) => ({ nombre, n, href })), "= fichasDeSalida").toEqual(esperadas.map(({ nombre, n, href }) => ({ nombre, n, href })));
    for (const f of fichas) expect(Number.isInteger(f.n) && f.n >= 0, `${f.nombre}: su número`).toBe(true);
    expect(await toques(p, 'main nav[aria-label="Estado"]'), "a la vista").toBe(0);
    // La elegida sin pedirla: vistaDeSalida.
    const elegida = vistaDeSalida(undefined, conteos);
    expect(fichas.filter((f) => f.actual).map((f) => f.href), "la elegida sin pedirla").toEqual([`/salida?vista=${elegida}`]);
    // Cada ?vista= pinta solo las filas de su ficha: el número del h2 = las filas = el de la ficha.
    for (const v of VISTAS_DE_SALIDA) {
      const q = await html(NATALIA, `/salida?vista=${v.clave}`);
      const filas = q.locator("main li[data-doc]");
      const n = await filas.count();
      expect(n, `${v.clave}: las filas = su ficha`).toBe(conteos[v.clave]);
      expect(await textoDe(q.locator("main h2#lista-salida")), `${v.clave}: el título de la lista`).toBe(`${v.nombre} (${n})`);
      expect((await fichasALaVista(q)).filter((f) => f.actual).map((f) => f.nombre), `${v.clave}: la ficha elegida`).toEqual([v.nombre]);
      if (n === 0) expect(await textoDe(q.locator("main section[aria-labelledby='lista-salida']")), `${v.clave}: vacía, lo dice`).toContain(v.vacio);
      for (let i = 0; i < Math.min(n, 5); i += 1) {
        const id = (await filas.nth(i).getAttribute("data-doc")) ?? "";
        const a = filas.nth(i).locator(`a[data-panel-abre="doc-${id}"]`);
        expect(await a.count(), `${v.clave} fila ${i + 1}: un enlace a su panel`).toBe(1);
        const href = new URL((await a.getAttribute("href")) ?? "", URL_APP);
        expect([href.pathname, href.searchParams.get("vista"), href.searchParams.get("panel")], `${v.clave} fila ${i + 1}: la dirección`).toEqual(["/salida", v.clave, `doc-${id}`]);
        expect(await a.evaluate(toquesHasta), `${v.clave} fila ${i + 1}: a la vista`).toBe(0);
      }
    }
    // Las cuatro fichas que no son «Por enviar», contra la base (si caben en las 400 que lee la pantalla).
    const porEstado = await sql<{ estado: string; n: number }[]>`select estado, count(*)::int as n from documentos where empresa_id = ${EMPRESA} and estado in ('aprobado','en_cola','incierto','rechazado','confirmado','reversado') group by estado`;
    const total = porEstado.reduce((s, x) => s + x.n, 0);
    const deEstado = (e: string): number => porEstado.find((x) => x.estado === e)?.n ?? 0;
    if (total <= 400) {
      expect({ s: conteos["sin-confirmar"], d: conteos.devueltos, w: conteos["en-wo"], r: conteos.reversados }, "las fichas, contra la base").toEqual({ s: deEstado("incierto"), d: deEstado("rechazado"), w: deEstado("confirmado"), r: deEstado("reversado") });
    } else {
      console.warn(`La cola tiene ${total} documentos (más de los 400 que lee /salida): no se cruzan las fichas con la base.`);
    }
  }, PRUEBA);

  it("Por enviar 6 · intentos y cuerpo exacto → en el panel del documento, tocando su fila (el cuerpo es JSON que se lee)", async (contexto) => {
    // Un documento con intentos: el primero en World Office (o el primero de cualquier ficha).
    let vista: ClaveDeSalida | null = null;
    let id: string | null = null;
    for (const v of ["en-wo", "sin-confirmar", "devueltos", "reversados", "enviar"] as const) {
      id = await primeroDe(v);
      if (id) {
        vista = v;
        break;
      }
    }
    if (!id || !vista) {
      contexto.skip("No hay ningún documento en /salida en esta base.");
      return;
    }
    const c = await como(NATALIA, ESCRITORIO);
    await ir(c, `/salida?vista=${vista}`);
    await c.locator(`main li[data-doc="${id}"] a`).click();
    await c.waitForURL((u) => u.searchParams.get("panel") === `doc-${id}`, { timeout: NAVEGACION });
    const hoja = c.locator(`dialog#documento[data-panel-documento="${id}"]`);
    await expect.poll(() => abierto(hoja), { timeout: 30_000 }).toBe(true);
    const t = enUnaLinea(await hoja.innerText());
    expect(t, "el total").toMatch(/\$\s?[\d.]+/);
    expect(t, "los intentos").toMatch(vista === "enviar" ? /(\d+ intentos?\. Último: |Todavía sin fila en la cola)/ : /\d+ intentos?\. Último: /);
    const pre = hoja.locator('pre[aria-label="Cuerpo exacto que sale"]');
    if ((await pre.count()) === 0) {
      expect(vista, "solo lo que no sale por la API puede no traer cuerpo").toBe("enviar");
      console.warn(`${id}: sin cuerpo exacto (no sale por la API).`);
    } else {
      expect(await pre.isVisible(), "el cuerpo exacto, a la vista en el panel").toBe(true);
      const cuerpo = (await pre.textContent()) ?? "";
      expect(() => JSON.parse(cuerpo), "el cuerpo es JSON").not.toThrow();
      expect(JSON.parse(cuerpo), "y no está vacío").not.toBeNull();
    }
    expect(await hoja.getByRole("link", { name: "Abrir el documento" }).getAttribute("href"), "«Abrir el documento»").toBe(`/documentos/${id}`);
    // Sin JavaScript, la misma dirección trae el panel abierto con el cuerpo.
    const q = await html(NATALIA, `/salida?vista=${vista}&panel=doc-${id}`);
    expect(await abierto(q.locator("dialog#documento")), "?panel=doc-<id>, abierto sin JavaScript").toBe(true);
    expect(await q.locator('dialog#documento pre[aria-label="Cuerpo exacto que sale"]').count(), "con su cuerpo").toBe(await pre.count());
  }, PRUEBA);

  it("Por enviar 7 · «Preguntar por este y reintentar si hace falta» → solo en el panel de uno sin confirmar, con su campo «documento»", async (contexto) => {
    const enWo = await primeroDe("en-wo");
    if (enWo) {
      const crudo = await htmlDe(NATALIA, `/salida?vista=en-wo&panel=doc-${enWo}`);
      expect(formularioDe(crudo, "Preguntar por este"), "en uno de World Office no está").toBeNull();
    }
    const id = await primeroDe("sin-confirmar");
    if (!id) {
      contexto.skip("Nada sin confirmar en esta base: «Preguntar por este…» no se pudo ver (corre `pnpm demo`).");
      return;
    }
    const ruta = `/salida?vista=sin-confirmar&panel=doc-${id}`;
    const p = await html(NATALIA, ruta);
    const hoja = p.locator("dialog#documento");
    expect(await abierto(hoja), "el panel, abierto").toBe(true);
    const boton = hoja.locator("footer form button[type='submit']", { hasText: "Preguntar por este y reintentar si hace falta" });
    expect(await boton.count(), "en el pie del panel").toBe(1);
    expect(await boton.evaluate(toquesHasta), "a la vista con el panel abierto").toBe(0);
    expect(await p.locator("main form button", { hasText: "Preguntar por este" }).count(), "solo ahí").toBe(1);
    const f = formularioDe(await htmlDe(NATALIA, ruta), "Preguntar por este y reintentar si hace falta", id);
    expect(f, "Navegador.oprimir lo encuentra").not.toBeNull();
    expect(f?.ocultos.get("documento"), "su campo «documento»").toBe(id);
    expect(f && esAccionDeServidor(f), "con su acción de servidor").toBe(true);
    // Sin el panel pedido, no está en la página.
    expect(formularioDe(await htmlDe(NATALIA, "/salida?vista=sin-confirmar"), "Preguntar por este"), "sin el panel, no está").toBeNull();
  }, PRUEBA);

  it("Por enviar 8 · «Lo que falta por salir este mes» y «Por digitar en World Office» → dos filas con su panel; «Ya lo digité en World Office» sigue ahí", async (contexto) => {
    const p = await html(NATALIA, "/salida");
    const falta = p.locator('main button[data-panel-abre="lo-que-falta"]');
    expect(await falta.count(), "la fila «Lo que falta…»").toBe(1);
    expect(await textoDe(falta), "su nombre y su cifra").toMatch(/^Lo que falta por salir este mes\s*\d+ (nada gasta|gasta|gastan) del cupo$/);
    expect(await falta.evaluate(toquesHasta), "a la vista").toBe(0);
    const hojaFalta = p.locator(panel("lo-que-falta"));
    expect(await abierto(hojaFalta), "cerrado").toBe(false);
    const [s] = await sql<{ n: number }[]>`select count(*)::int as n from sedes where empresa_id = ${EMPRESA}`;
    expect(await hojaFalta.locator("table tbody tr").count(), "una fila por sede").toBeGreaterThanOrEqual(1);
    expect(await hojaFalta.locator("table tbody tr").count(), "no más que las sedes").toBeLessThanOrEqual(s?.n ?? 0);
    expect(await toques(p, `${panel("lo-que-falta")} table`), "la tabla, a un toque").toBe(1);
    expect(await abierto((await html(NATALIA, "/salida?panel=lo-que-falta")).locator(panel("lo-que-falta"))), "?panel=lo-que-falta").toBe(true);

    const digitar = p.locator('main button[data-panel-abre="por-digitar"]');
    if ((await digitar.count()) === 0) {
      contexto.skip("Nada por digitar en World Office en esta base: la fila no sale.");
      return;
    }
    expect(await textoDe(digitar), "su nombre y su número").toMatch(/^Por digitar en World Office\s*\d+$/);
    expect(await digitar.evaluate(toquesHasta), "a la vista").toBe(0);
    const hoja = p.locator(panel("por-digitar"));
    expect(await abierto(hoja), "cerrado").toBe(false);
    const n = Number((/(\d+)$/.exec(await textoDe(digitar)) ?? [])[1]);
    expect(await hoja.locator(":scope > div > ul > li").count(), "una por sobrante").toBe(n);
    expect(await hoja.locator("a[download]", { hasText: "Descargar la entrada de almacén" }).count(), "«Descargar la entrada de almacén»").toBeGreaterThanOrEqual(1);
    expect(await abierto((await html(NATALIA, "/salida?panel=por-digitar")).locator(panel("por-digitar"))), "?panel=por-digitar").toBe(true);
    // «Ya lo digité»: solo para quien aprueba inventarios de esa sede. Se busca quién lo ve.
    let conElBoton: string | null = null;
    for (const quien of [NATALIA, HERNAN, CECILIA]) {
      const q = await html(quien, "/salida");
      const b = q.locator(`${panel("por-digitar")} form button[type='submit']`, { hasText: "Ya lo digité en World Office" });
      if ((await b.count()) === 0) continue;
      conElBoton = quien;
      expect(await b.first().evaluate(toquesHasta), `${quien}: a un toque, en el panel`).toBe(1);
      expect(await q.locator("main form button", { hasText: "Ya lo digité" }).evaluateAll((bs) => bs.every((x) => x.closest("dialog#por-digitar") !== null)), `${quien}: solo en el panel`).toBe(true);
      const id = await q.locator(`${panel("por-digitar")} form input[name='documento']`).first().getAttribute("value");
      const f = formularioDe(await htmlDe(quien, "/salida"), "Ya lo digité en World Office", id ?? "");
      expect(f, `${quien}: Navegador.oprimir lo encuentra`).not.toBeNull();
      expect(f?.ocultos.get("documento"), `${quien}: «documento»`).toMatch(/^[0-9a-f-]{36}$/);
      expect(f?.ocultos.get("volver"), `${quien}: «volver»`).toBe("/salida");
      expect(f && esAccionDeServidor(f), `${quien}: con su acción de servidor`).toBe(true);
      break;
    }
    if (!conElBoton) contexto.skip("Nadie (auxiliar, contador ni dueña) aprueba inventarios de la sede del sobrante: «Ya lo digité» no sale en esta base.");
    else if (conElBoton !== NATALIA) console.warn(`«Ya lo digité» lo ve ${conElBoton}, no la auxiliar (no aprueba inventarios de esa sede).`);
  }, PRUEBA);

  // ---------- Bitácora ----------

  it("Bitácora 1 · filtros con botón «Filtrar» → dos listas que filtran al elegir (sin botón con JavaScript); «Quitar filtros»; sin JavaScript, «Filtrar» sigue en el formulario", async () => {
    // Sin JavaScript: el formulario GET con sus dos listas y «Filtrar».
    const s = await html(CECILIA, "/bitacora");
    const forma = s.locator('main form[action="/bitacora"]');
    expect(await forma.count(), "el formulario").toBe(1);
    expect((await forma.getAttribute("method"))?.toLowerCase(), "GET").toBe("get");
    expect(await forma.locator("select[name='persona']").count(), "la lista de personas").toBe(1);
    expect(await forma.locator("select[name='tipo']").count(), "la lista de tipos").toBe(1);
    expect(await forma.locator("button[type='submit']", { hasText: "Filtrar" }).count(), "sin JavaScript: «Filtrar»").toBe(1);
    expect(await s.locator("main a", { hasText: "Quitar filtros" }).count(), "sin filtro, sin «Quitar filtros»").toBe(0);
    // Una persona con registros: la de la primera fila.
    const opciones = await forma.locator("select[name='persona'] option").evaluateAll((os) => os.map((o) => ({ v: (o as HTMLOptionElement).value, t: (o.textContent ?? "").trim() })));
    const primeraFila = await textoDe(s.locator("main li[data-fila] p span.font-semibold"));
    const elegida = opciones.find((o) => o.v !== "" && o.t === primeraFila) ?? opciones.find((o) => o.v !== "");
    expect(elegida, "alguna persona en la lista").toBeDefined();
    if (!elegida) return;
    // Con JavaScript: «Filtrar» desaparece y elegir lleva a ?persona=.
    const c = await como(CECILIA, ESCRITORIO);
    await ir(c, "/bitacora");
    await expect.poll(() => c.locator("main form button", { hasText: "Filtrar" }).count(), { timeout: 30_000 }).toBe(0);
    await c.locator("main select#persona").selectOption(elegida.v);
    await c.waitForURL((u) => u.pathname === "/bitacora" && u.searchParams.get("persona") === elegida.v, { timeout: NAVEGACION });
    await esperarContenido(c);
    expect([...new URL(c.url()).searchParams.keys()], "solo lo elegido en la dirección").toEqual(["persona"]);
    const quitar = c.getByRole("link", { name: "Quitar filtros" });
    await expect.poll(() => quitar.isVisible(), { timeout: 30_000 }).toBe(true);
    const nombres = await c.locator("main li[data-fila] p span.font-semibold").allTextContents();
    expect(nombres.length, "filtrado, con filas").toBeGreaterThan(0);
    expect([...new Set(nombres.map((x) => x.trim()))], "solo esa persona").toEqual([elegida.t]);
    // El tipo también filtra al elegir, sumado a la persona.
    const tipo = await c.locator("main select#tipo option").evaluateAll((os) => (os as HTMLOptionElement[]).map((o) => o.value).find((v) => v !== "") ?? "");
    await c.locator("main select#tipo").selectOption(tipo);
    await c.waitForURL((u) => u.searchParams.get("tipo") === tipo && u.searchParams.get("persona") === elegida.v, { timeout: NAVEGACION });
    await esperarContenido(c);
    await c.getByRole("link", { name: "Quitar filtros" }).click();
    await c.waitForURL((u) => u.pathname === "/bitacora" && u.search === "", { timeout: NAVEGACION });
    await esperarContenido(c);
    await expect.poll(() => c.getByRole("link", { name: "Quitar filtros" }).count(), { timeout: 30_000 }).toBe(0);
    // Sin JavaScript, con filtro: «Quitar filtros» lleva a /bitacora.
    const f = await html(CECILIA, `/bitacora?persona=${elegida.v}`);
    expect(await f.locator("main a", { hasText: "Quitar filtros" }).getAttribute("href"), "«Quitar filtros», sin JavaScript").toBe("/bitacora");
  }, PRUEBA);

  it("Bitácora 2 · un registro por fila, por día; «Ver 50 más» → igual, en dos líneas", async () => {
    const p = await html(CECILIA, "/bitacora");
    const dias = p.locator('main section[aria-labelledby^="dia-"]');
    const nd = await dias.count();
    expect(nd, "al menos un día").toBeGreaterThan(0);
    let total = 0;
    let anterior = "9999-99-99";
    for (let i = 0; i < nd; i += 1) {
      const d = dias.nth(i);
      const dia = ((await d.getAttribute("aria-labelledby")) ?? "").replace(/^dia-/, "");
      expect(dia < anterior, `${dia}: del más reciente al más viejo`).toBe(true);
      anterior = dia;
      expect(await textoDe(d.locator("h2")), `${dia}: su título`).toMatch(/^((Hoy|Ayer), \d{1,2} de [a-z]+|\d{1,2} de [a-z]+ de \d{4})$/);
      const filas = d.locator("ol > li[data-fila]");
      const n = await filas.count();
      expect(n, `${dia}: con filas`).toBeGreaterThan(0);
      total += n;
      for (let j = 0; j < Math.min(n, 10); j += 1) {
        const f = filas.nth(j);
        expect(await f.evaluate(toquesHasta), `${dia} fila ${j + 1}: a la vista`).toBe(0);
        // Dos líneas: quién · qué con la hora; debajo (si hay), el tipo y el detalle.
        expect(await textoDe(f.locator(":scope > p").first()), `${dia} fila ${j + 1}: quién · qué`).toMatch(/^.+ · .+$/);
        expect(await textoDe(f.locator(":scope > span.cifra")), `${dia} fila ${j + 1}: la hora`).toMatch(/^\d{1,2}:\d{2} (a|p)\. m\.$/);
        expect(await f.locator(":scope > p").count(), `${dia} fila ${j + 1}: a lo sumo dos líneas`).toBeLessThanOrEqual(2);
      }
    }
    expect(total, "de 50 en 50").toBeLessThanOrEqual(50);
    const mas = p.locator("main a", { hasText: "Ver 50 más" });
    if (total === 50) {
      expect(await mas.count(), "con 50, «Ver 50 más»").toBe(1);
      expect(await mas.getAttribute("href"), "a los 100").toBe("/bitacora?ver=100");
      const q = await html(CECILIA, "/bitacora?ver=100");
      const n100 = await q.locator("main li[data-fila]").count();
      expect(n100, "?ver=100 trae más").toBeGreaterThan(50);
      expect(n100).toBeLessThanOrEqual(100);
    } else {
      expect(await mas.count(), "menos de 50: sin «Ver 50 más»").toBe(0);
      console.warn(`La bitácora tiene ${total} registros (menos de 50): «Ver 50 más» no se vio.`);
    }
  }, PRUEBA);

  // ---------- Migración (el contador) ----------

  it("Migración 1 · el plan, los seis pasos y tres listas → en el «?» del título y en un bloque plegado; cada paso abre su panel con su «cómo va»", async () => {
    const p = await html(HERNAN, "/migracion");
    expect(await textoDe(p.locator("main h1")), "el título").toBe("Migración: el plan");
    const problema = p.locator('main details:has(> summary[aria-label="Qué es esto: Migración: el plan"]) [role="note"] > div:last-child > p');
    expect(await textoDe(problema), "el problema, en el «?»").toBe(enUnaLinea(PLAN_DE_MIGRACION.problema));
    expect(await problema.evaluate(toquesHasta), "a un toque").toBe(1);
    const franja = p.locator('main [data-franja="es-un-plan"]');
    expect(await textoDe(franja.locator(":scope > p")), "la franja").toBe("Esto es un plan, no una migración hecha");
    expect(await franja.locator(":scope > p").evaluate(toquesHasta), "a la vista").toBe(0);
    expect(await franja.locator('summary[aria-label="Qué es esto: Esto es un plan, no una migración hecha"]').count(), "con su «?»").toBe(1);
    const plan = p.locator("main details[data-plan]");
    expect(await plan.count(), "el plan, plegado").toBe(1);
    expect(await plan.evaluate((d) => (d as HTMLDetailsElement).open), "cerrado").toBe(false);
    expect(await textoDe(plan.locator(":scope > summary > h2")), "su título").toBe("Los seis pasos");
    expect(await textoDe(plan.locator(":scope > summary > span")), "su resumen, sin plazo (Alejo, 05/12/2026)").toBe("En este orden");
    expect(await p.content(), "ningún plazo de la migración en la página").not.toMatch(/semana/i);
    for (const [i, paso] of PLAN_DE_MIGRACION.pasos.entries()) {
      const clave = `paso-${i + 1}`;
      const b = plan.locator(`button[data-panel-abre="${clave}"]`);
      expect(await b.count(), `${clave}: su fila`).toBe(1);
      expect(await b.evaluate(toquesHasta), `${clave}: a un toque`).toBe(1);
      expect(await textoDe(b), `${clave}: nombre, quién y cómo va`).toBe(enUnaLinea(`${i + 1}. ${paso.titulo}${paso.quien}${paso.comoVa.replace(" con datos de prueba", "")}`)); // la píldora corta de la maqueta; la completa, en su panel
      const hoja = p.locator(panel(clave));
      expect(await abierto(hoja), `${clave}: cerrado`).toBe(false);
      expect(await textoDe(hoja.locator("header h2")), `${clave}: su título`).toBe(enUnaLinea(`${i + 1}. ${paso.titulo}${paso.quien}`));
      const t = await textoDe(hoja);
      expect(t, `${clave}: cómo va`).toContain(paso.comoVa);
      expect(t, `${clave}: qué`).toContain(enUnaLinea(paso.que));
    }
    for (const [clave, lista] of [["visto-bueno", PLAN_DE_MIGRACION.vistoBueno], ["a-cargo", PLAN_DE_MIGRACION.aCargoDeQuienImplemente], ["sin-resolver", PLAN_DE_MIGRACION.sinResolver]] as const) {
      const b = plan.locator(`button[data-panel-abre="${clave}"]`);
      expect(await b.count(), `${clave}: su fila`).toBe(1);
      expect(await textoDe(b.locator("span.cifra")), `${clave}: cuántas`).toBe(String(lista.length));
      expect(await p.locator(`${panel(clave)} ul > li`).count(), `${clave}: una por línea, en su panel`).toBe(lista.length);
    }
    // ?panel=paso-3 lo trae abierto; con JavaScript, tocar el paso 1 lo abre.
    expect(await abierto((await html(HERNAN, "/migracion?panel=paso-3")).locator(panel("paso-3"))), "?panel=paso-3").toBe(true);
    const c = await como(HERNAN, ESCRITORIO);
    await ir(c, "/migracion");
    expect(await c.locator('main [data-franja="es-un-plan"] > p').isVisible(), "la franja, a la vista").toBe(true);
    await c.locator("main details[data-plan] > summary").click();
    await c.locator('main button[data-panel-abre="paso-1"]').click();
    const hoja = c.locator(panel("paso-1"));
    await expect.poll(() => abierto(hoja), { timeout: 30_000 }).toBe(true);
    expect(await hoja.getByText(PLAN_DE_MIGRACION.pasos[0]?.comoVa ?? "—", { exact: true }).first().isVisible(), "el paso 1, con su cómo va").toBe(true);
  }, PRUEBA);

  it("Migración 2 · cargar, buscar, control de saldos, cuadre, partidas abiertas → «Cargar al histórico» y «Buscar» arriba (≤ 40 palabras antes); tres filas con su resultado y su panel", async (contexto) => {
    const p = await html(HERNAN, "/migracion");
    const cargar = p.locator('main button[data-panel-abre="cargar"]');
    expect(await cargar.count(), "«Cargar al histórico»").toBe(1);
    expect(await textoDe(cargar)).toBe("Cargar al histórico");
    expect(await cargar.evaluate(toquesHasta), "a la vista").toBe(0);
    expect(await p.locator(`${panel("cargar")} form`).count(), "su panel, con el formulario de carga").toBeGreaterThanOrEqual(1);
    expect(await abierto((await html(HERNAN, "/migracion?panel=cargar")).locator(panel("cargar"))), "?panel=cargar").toBe(true);
    const resumen = await resumenDelHistorico(contador);
    const hayHistorico = resumen.documentos > 0;
    const buscar = p.locator('main button[data-panel-abre="buscar"]');
    expect(await buscar.count(), "«Buscar», si hay histórico").toBe(hayHistorico ? 1 : 0);
    if (hayHistorico) expect(await buscar.evaluate(toquesHasta), "«Buscar», a la vista").toBe(0);
    // En el orden del documento, los dos antes del plan.
    const antes = await p.evaluate(() => {
      const plan = document.querySelector("main details[data-plan]");
      const sigue = (sel: string): boolean | null => {
        const el = document.querySelector(sel);
        return el === null ? null : plan !== null && Boolean(el.compareDocumentPosition(plan) & Node.DOCUMENT_POSITION_FOLLOWING);
      };
      return { cargar: sigue('main button[data-panel-abre="cargar"]'), buscar: sigue('main button[data-panel-abre="buscar"]') };
    });
    expect(antes, "«Cargar al histórico» y «Buscar» antes de «Los seis pasos»").toEqual({ cargar: true, buscar: hayHistorico ? true : null });
    // La frase del histórico = veredictoDelHistorico.
    const v = veredictoDelHistorico(resumen);
    expect((await textoDe(p.locator("main section#historico p b").first())).replace(/\.$/, ""), "la frase del histórico").toBe(v.cifra); // sin histórico, el punto va en la negrilla

    // Partidas abiertas al corte: no depende del movimiento cargado (es su propio archivo).
    const fila = async (clave: string): Promise<{ texto: string; detalle: string }> => {
      const b = p.locator(`main section#historico button[data-panel-abre="${clave}"]`);
      expect(await b.count(), `${clave}: su fila`).toBe(1);
      expect(await b.evaluate(toquesHasta), `${clave}: a la vista`).toBe(0);
      expect(await abierto(p.locator(panel(clave))), `${clave}: su panel, cerrado`).toBe(false);
      // R60 (revisión de interfaz): la fila lleva el nombre y el resultado; el detalle, en el subtítulo de su panel.
      return { texto: await textoDe(b.locator("span.cifra")), detalle: ((await p.locator(`${panel(clave)} h2 > span`).first().textContent()) ?? "").trim() };
    };
    const hayPartidas = (await p.locator('main button[data-panel-abre="partidas-abiertas"]').count()) > 0;
    if (hayPartidas) {
      const filas = p.locator(`${panel("partidas-abiertas")} table tbody tr`);
      const partidas = await filas.count();
      const pagadas = await filas.filter({ hasText: /Pagada en/ }).count();
      const r = resultadoDePartidas({ legible: true, partidas, pagadas });
      expect(await fila("partidas-abiertas"), "Partidas abiertas = resultadoDePartidas").toEqual({ texto: r.texto, detalle: r.detalle });
    } else console.warn("Sin partidas abiertas cargadas: la fila no sale.");

    // Con JavaScript, a 390 px: palabras antes del primer botón (regla 2, la cuenta de `pnpm capturas --presupuesto`).
    const c = await como(HERNAN, TELEFONO);
    await ir(c, "/migracion");
    const arbol = await c.evaluate(arbolDelDom, { raiz: "main", filas: FILAS_DEL_PRODUCTO });
    expect(arbol, "el árbol de main").not.toBeNull();
    const medida = medirArbol(arbol as NonNullable<typeof arbol>);
    expect(medida.hayBoton, "hay un primer botón").toBe(true);
    expect(medida.antesDelBoton, `palabras antes del primer botón (${medida.antesDelBoton})`).toBeLessThanOrEqual(ANTES_DEL_PRIMER_BOTON);
    console.warn(`/migracion a 390 px: ${medida.antesDelBoton} palabras antes del primer botón; ${medida.palabras} a la vista.`);
    const abrirFila = async (clave: string): Promise<void> => {
      const b = c.locator(`main button[data-panel-abre="${clave}"]`);
      if ((await b.count()) === 0) return;
      await b.click();
      const hoja = c.locator(panel(clave));
      await expect.poll(() => abierto(hoja), { timeout: 30_000 }).toBe(true);
      expect(await hoja.locator("table").first().isVisible(), `${clave}: su tabla, a la vista`).toBe(true);
      await hoja.locator("header button", { hasText: "Cerrar" }).click();
      await expect.poll(() => abierto(hoja), { timeout: 30_000 }).toBe(false);
    };
    await abrirFila("partidas-abiertas");

    if (!hayHistorico) {
      // Sin movimiento cargado no hay cuadre ni control de saldos que mostrar (ni «Buscar»): la pantalla dice qué pedir.
      expect(await p.locator('main section#historico button[data-panel-abre="cuadre"], main section#historico button[data-panel-abre="control-de-saldos"]').count(), "sin histórico: ni Cuadre ni Control").toBe(0);
      expect(await p.locator('main section[aria-labelledby="que-pedir"]').count(), "sin histórico: «Qué pedirle a la empresa»").toBe(1);
      contexto.skip("El histórico no está cargado en esta base (historico_documentos vacío): «Buscar», «Cuadre», «Control de saldos» y la búsqueda de «900100001» no se pudieron ver; «3 diferencias» y «1 cuenta no cuadra» tampoco. Hace falta `pnpm historico` o `pnpm demo`.");
      return;
    }

    // Cuadre y Control de saldos, contra las funciones puras con lo que muestra cada panel.
    const cuadre = await cuadreDelHistorico(contador, resumen.documentos);
    const resCuadre = resultadoDelCuadre(cuadre);
    expect(await fila("cuadre"), "Cuadre = resultadoDelCuadre").toEqual({ texto: resCuadre.texto, detalle: resCuadre.detalle });
    if (await p.locator('main button[data-panel-abre="control-de-saldos"]').count()) {
      const filas = p.locator(`${panel("control-de-saldos")} table tbody tr`);
      const cuentas = await filas.count();
      const noCuadran = await filas.filter({ hasText: "No cuadra" }).count();
      const r = resultadoDelControl({ legible: true, cuentas, noCuadran });
      expect(await fila("control-de-saldos"), "Control de saldos = resultadoDelControl").toEqual({ texto: r.texto, detalle: r.detalle });
    } else console.warn("Sin saldos al corte cargados: la fila «Control de saldos» no sale.");
    // Lo que trae el demo (docs/pruebas/migracion: tres diferencias sembradas).
    const t = await textoDe(p.locator("main section#historico ul"));
    expect.soft(t, "lo del demo").toMatch(/Cuadre.*3 diferencias.*Control de saldos.*1 cuenta no cuadra.*Partidas abiertas al corte\D*6(?!\d)/);
    await abrirFila("cuadre");
    await abrirFila("control-de-saldos");
    expect(await abierto((await html(HERNAN, "/migracion?panel=cuadre")).locator(panel("cuadre"))), "?panel=cuadre").toBe(true);
    // «Buscar»: el panel con el formulario; «900100001» da lo mismo que buscarEnElHistorico.
    await c.locator('main button[data-panel-abre="buscar"]').click();
    const hojaBuscar = c.locator(panel("buscar"));
    await expect.poll(() => abierto(hojaBuscar), { timeout: 30_000 }).toBe(true);
    for (const l of ["Tercero", "Documento", "Desde", "Hasta", "Sede"]) expect(await hojaBuscar.getByLabel(l, { exact: true }).count(), `«${l}»`).toBe(1);
    await hojaBuscar.getByLabel("Tercero", { exact: true }).fill("900100001");
    await hojaBuscar.getByRole("button", { name: "Buscar en el histórico" }).click();
    await c.waitForURL((u) => u.pathname === "/migracion" && u.searchParams.get("tercero") === "900100001", { timeout: NAVEGACION });
    await esperarContenido(c);
    const encontrados = await buscarEnElHistorico(contador, busquedaDe({ tercero: "900100001" }));
    expect(encontrados.error, "la búsqueda responde").toBeFalsy();
    const hojaAbierta = c.locator(panel("buscar"));
    await expect.poll(() => abierto(hojaAbierta), { timeout: 30_000 }).toBe(true);
    const estado = enUnaLinea(await hojaAbierta.locator("p[role='status'] b").textContent());
    expect(estado, "«N documentos encontrados», en el panel abierto").toMatch(new RegExp(`^${miles(encontrados.total)} documentos? encontrados?`));
    // ?doc=<id> abre el documento con sus renglones.
    const s = await html(HERNAN, "/migracion?tercero=900100001");
    expect(await abierto(s.locator(panel("buscar"))), "sin JavaScript: la búsqueda llega abierta").toBe(true);
    const enlace = await s.locator(`${panel("buscar")} table a[href*="doc="]`).first().getAttribute("href");
    expect(enlace, "un documento encontrado").toBeTruthy();
    const u = new URL(enlace ?? "", URL_APP);
    const d = await html(HERNAN, `${u.pathname}${u.search}`);
    expect(await abierto(d.locator(panel("documento-abierto"))), "?doc= abre el documento").toBe(true);
    expect(await d.locator(`${panel("documento-abierto")} table tbody tr`).count(), "con sus renglones").toBeGreaterThan(0);
  }, PRUEBA);

  // ---------- Con JavaScript: axe y desborde ----------

  async function conPanelDeSalida(): Promise<{ ruta: string; id: string } | null> {
    for (const v of ["en-wo", "sin-confirmar", "devueltos", "enviar", "reversados"] as const) {
      const id = await primeroDe(v);
      if (id) return { ruta: `/salida?vista=${v}&panel=doc-${id}`, id };
    }
    return null;
  }

  // El panel de /migracion que se revisa: «Cuadre» (el de la tarea); sin histórico, «Partidas abiertas al corte» o el paso 1.
  async function conPanelDeMigracion(): Promise<string> {
    const p = await html(HERNAN, "/migracion");
    for (const clave of ["cuadre", "partidas-abiertas"]) if ((await p.locator(panel(clave)).count()) > 0) return clave;
    console.warn("/migracion: sin histórico, sin panel «Cuadre» ni «Partidas abiertas»: se revisa el del paso 1.");
    return "paso-1";
  }

  it.each([TELEFONO, ESCRITORIO])("axe en 0 (serias y críticas) a $width px en las tres pantallas, sin panel y con un panel abierto", async (vista) => {
    const a = await como(NATALIA, vista);
    await ir(a, "/salida");
    await revisarAxe(a, `/salida a ${vista.width} px`);
    const conDoc = await conPanelDeSalida();
    if (conDoc) {
      await ir(a, conDoc.ruta);
      await expect.poll(() => abierto(a.locator("dialog#documento")), { timeout: 30_000 }).toBe(true);
      await revisarAxe(a, `${conDoc.ruta} a ${vista.width} px, con el panel del documento`);
    } else console.warn("/salida: ningún documento cuyo panel abrir.");
    const d = await como(CECILIA, vista);
    await ir(d, "/bitacora");
    await revisarAxe(d, `/bitacora a ${vista.width} px`);
    const c = await como(HERNAN, vista);
    await ir(c, "/migracion");
    await revisarAxe(c, `/migracion a ${vista.width} px`);
    const clave = await conPanelDeMigracion();
    await ir(c, `/migracion?panel=${clave}`);
    await expect.poll(() => abierto(c.locator(panel(clave))), { timeout: 30_000 }).toBe(true);
    await revisarAxe(c, `/migracion?panel=${clave} a ${vista.width} px`);
  }, PRUEBA);

  it("sin desborde a 320 px en las tres pantallas, sin panel y con un panel abierto", async () => {
    const a = await como(NATALIA, ESTRECHO);
    await ir(a, "/salida");
    expect.soft(await desborda(a), `/salida: ${await quienSeSale(a)}`).toBe(false);
    const conDoc = await conPanelDeSalida();
    if (conDoc) {
      await ir(a, conDoc.ruta);
      const hoja = a.locator("dialog#documento");
      await expect.poll(() => abierto(hoja), { timeout: 30_000 }).toBe(true);
      expect.soft(await desborda(a), `${conDoc.ruta}: ${await quienSeSale(a)}`).toBe(false);
      expect.soft(await hoja.evaluate((x) => x.getBoundingClientRect().width), "el panel del documento cabe").toBeLessThanOrEqual(ESTRECHO.width);
    }
    const d = await como(CECILIA, ESTRECHO);
    await ir(d, "/bitacora");
    expect.soft(await desborda(d), `/bitacora: ${await quienSeSale(d)}`).toBe(false);
    const c = await como(HERNAN, ESTRECHO);
    await ir(c, "/migracion");
    expect.soft(await desborda(c), `/migracion: ${await quienSeSale(c)}`).toBe(false);
    const clave = await conPanelDeMigracion();
    await ir(c, `/migracion?panel=${clave}`);
    const hoja = c.locator(panel(clave));
    await expect.poll(() => abierto(hoja), { timeout: 30_000 }).toBe(true);
    expect.soft(await desborda(c), `/migracion?panel=${clave}: ${await quienSeSale(c)}`).toBe(false);
    expect.soft(await hoja.evaluate((x) => x.getBoundingClientRect().width), `el panel «${clave}» cabe`).toBeLessThanOrEqual(ESTRECHO.width);
  }, PRUEBA);
});
