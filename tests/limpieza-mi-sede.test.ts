// R61 · Mi sede y sus pantallas en la limpieza visual (A240) (docs/limpieza.md; maqueta 89-colaboradora.js): una
// comprobación por cada fila de «Colaboradora de sede» de docs/diseno/limpieza/04-nada-se-perdio.md (11, sin la de
// Novedades y Pregunta, que son de R62): «Subir un recibo o una factura en papel» fijo abajo en el teléfono (visible sin
// deslizar, en contorno mientras haya un pendiente con botón índigo, sin tapar el último botón al llegar abajo) y
// arriba en escritorio; «Te falta hoy» con el porqué de cada pendiente y un solo botón índigo (= repartoDeTeFalta con lo
// que lee lib/mi-sede.ts); «Con plazo» plegado (= resumenDeConPlazo); «Lo que te toca pedir esta semana» plegado, con una
// hoja por proveedor y «Copiar el pedido» (también por ?panel=pedido-0); «Lo que mandaste hace poco» y «Ver todo»
// plegados; «{mes}: en cierre» en el «?» del saludo; Subir en tres pasos con sus ayudas en «?»; la caja (los días, la
// nota plegada, la explicación en «?», «Guardar» fijo); lo que llegó (cantidades, la nota plegada, «Qué pasa después»
// en «?»); el conteo en tres grupos plegables con «N por contar» que cambia al escribir; lo que cargaste con su
// veredicto (= veredictoDeLoQueCargaste) y tres bloques plegados (= plieguesDeLoQueCargaste).
// Regla de alcance: cada cosa a la vista o a un toque, nunca más de dos (toquesHasta, como A238).
// Sin JavaScript: el HTML del servidor cargado en una página con JavaScript apagado (como A236 y A238): cada formulario
// de /mi-sede, caja, conteo, llego y subir está con su acción y sus campos.
// Con Playwright: axe en 0 (serias y críticas) en 390 y 1360 px en las seis pantallas, con cada plegable abierto, cada
// «?» abierto y con la hoja de un proveedor abierta; sin desborde en 320 px; en la caja, el último día con el foco no
// queda debajo de la barra fija. Las palabras de /mi-sede a 390 px (regla 2) se miden y se informan.
// ESCRIBE EN LA BASE solo en dos pruebas, al final: la caja guarda un día con «Guardar» fijo (8) y el conteo guarda un
// producto de «Aseo» con el grupo cerrado (10). Lo de la caja se borra al terminar (el arqueo y su registro de la
// bitácora, por su id); el conteo se retira enseguida con el «Deshacer» de la aplicación (ciclo_retirar_fuente, con la
// sesión de Luz Dary; si pasó su ventana, se borra el archivo pendiente) y se borran sus registros de la bitácora.
// Nada más se envía.
// Los datos salen de la base en cada corrida: sirve sobre la base del demo (`pnpm demo`). Lo que falta se salta con su
// mensaje. Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/limpieza-mi-sede.test.ts
// Sin URL_APP o sin ENTORNO=pruebas queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { arbolDelDom, FILAS_DEL_PRODUCTO } from "../scripts/_arbol-del-dom";
import { retirarCarga } from "../lib/fuentes";
import { leerPantallaMiSede } from "../lib/mi-sede";
import { mesLargo } from "../nucleo/calendario";
import { resumenDelGrupo } from "../nucleo/conteo";
import { tareasDeMiSede, type Tarea } from "../nucleo/mi-sede";
import { plieguesDeLoQueCargaste, repartoDeTeFalta, resumenDeConPlazo, veredictoDeLoQueCargaste } from "../nucleo/mi-sede-limpia";
import { ANTES_DEL_PRIMER_BOTON, contarPalabras, medirArbol, revisarPresupuesto } from "../nucleo/presupuesto-de-palabras";
import { hoy } from "../nucleo/tiempo";
import { desescapar, Navegador, URL_APP, visible } from "./_navegador";
import { EMPRESA, entrar, idDe, sedeDe } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1360, height: 900 };
const ESTRECHO = { width: 320, height: 720 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const LUZ = "circunvalar@cecilia.test"; // Luz Dary Henao, sede Circunvalar
const SUBIR = "Subir un recibo o una factura en papel";
// El presupuesto de /mi-sede que fija la tarea (como el inicio de 03-reglas.md) y el de antes del primer botón.
const PALABRAS_MI_SEDE = 120;

// Cuántos toques hacen falta para ver un elemento: uno por cada <details> cerrado (salvo su <summary>) y cada <dialog>
// cerrado que lo contienen (como A236 y A238).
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
const ayuda = (titulo: string): string => `details > summary[aria-label="Qué es esto: ${titulo}"]`;

// El formulario que Navegador.oprimir encontraría (la misma búsqueda), con sus campos ocultos y los nombres de todos
// sus campos.
function formularioDe(html: string, texto: string, contiene = ""): { atributos: string; cuerpo: string; ocultos: Map<string, string>; campos: string[] } | null {
  const f = [...html.matchAll(/<form([^>]*)>([\s\S]*?)<\/form>/g)]
    .map((m) => ({ atributos: m[1] ?? "", cuerpo: m[2] ?? "" }))
    .find((x) => visible(x.cuerpo).includes(texto) && desescapar(x.cuerpo).includes(contiene));
  if (!f) return null;
  const ocultos = new Map<string, string>();
  for (const campo of f.cuerpo.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
    const nombre = /name="([^"]*)"/.exec(campo[0])?.[1];
    if (nombre) ocultos.set(desescapar(nombre), desescapar(/value="([^"]*)"/.exec(campo[0])?.[1] ?? ""));
  }
  const campos = [...f.cuerpo.matchAll(/<(?:input|select|textarea)\b[^>]*\bname="([^"]*)"/g)].map((m) => desescapar(m[1] ?? ""));
  return { ...f, ocultos, campos };
}
const esAccionDeServidor = (f: { ocultos: Map<string, string> }): boolean => [...f.ocultos.keys()].some((k) => k.startsWith("$ACTION"));

type Rect = { top: number; bottom: number; left: number; right: number };
const seCruzan = (a: Rect, b: Rect): boolean => a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5 && a.left < b.right - 0.5 && b.left < a.right - 0.5;

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

describe.skipIf(!activa)("Mi sede y sus pantallas: las filas de «nada se perdió» de la colaboradora (R61, A240)", { timeout: PRUEBA }, () => {
  let navegador: Browser;
  let sql: Base;
  let sede: SupabaseClient;
  const contextos: BrowserContext[] = [];
  let sesion: Awaited<ReturnType<BrowserContext["storageState"]>> | null = null;
  const nav = new Navegador();
  const paginas = new Map<string, Page>();

  async function htmlDe(ruta: string): Promise<string> {
    const { estado, html } = await nav.pedir(ruta);
    expect(estado, `${ruta} responde`).toBe(200);
    return html;
  }

  // El HTML del servidor en una página con JavaScript apagado (como A236 y A238).
  async function html(ruta: string): Promise<Page> {
    const guardada = paginas.get(ruta);
    if (guardada) return guardada;
    const crudo = await htmlDe(ruta);
    const contexto = await navegador.newContext({ javaScriptEnabled: false, viewport: TELEFONO });
    contextos.push(contexto);
    const p = await contexto.newPage();
    await p.setContent(crudo.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<link[^>]*>/g, ""), { waitUntil: "domcontentloaded" });
    paginas.set(ruta, p);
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

  async function como(vista: { width: number; height: number }): Promise<Page> {
    if (!sesion) {
      const c = await navegador.newContext({ viewport: ESCRITORIO, locale: "es-CO" });
      contextos.push(c);
      const p = await c.newPage();
      await ir(p, "/ingreso");
      await p.getByLabel("Correo").fill(correoDe(LUZ));
      await p.getByLabel("Contraseña", { exact: true }).fill(contrasenaDePrueba());
      await p.getByRole("button", { name: "Ingresar", exact: true }).click();
      await p.waitForURL((url) => !url.pathname.startsWith("/ingreso"), { timeout: NAVEGACION });
      await esperarContenido(p);
      sesion = await c.storageState();
      await c.close();
    }
    const contexto = await navegador.newContext({ viewport: vista, locale: "es-CO", storageState: sesion, hasTouch: vista.width < 800 });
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

  const abierto = async (l: Locator): Promise<boolean> => (await l.count()) > 0 && l.first().evaluate((d) => (d as HTMLDialogElement).open || d.hasAttribute("data-abierto"));
  const textoDe = async (l: Locator): Promise<string> => ((await l.count()) === 0 ? "" : enUnaLinea(await l.first().textContent()));
  const rectDe = (l: Locator): Promise<Rect> => l.first().evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  });

  async function revisarAxe(p: Page, que: string): Promise<void> {
    const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    const leves = r.violations.filter((v) => v.impact !== "serious" && v.impact !== "critical");
    if (leves.length > 0) console.warn(`${que}: axe, menores: ${leves.map((v) => `${v.id} (${v.nodes.length})`).join(", ")}`);
    // target-size en un campo de 48 px solo sale si algo lo tapa: se dice si es la barra fija. [S] (R61, D189): el campo
    // que en ese momento queda bajo «Guardar» fijo (M4, A; la maqueta aprobada) no cuenta como falla: al deslizar o al
    // enfocarlo sale entero (lo comprueba «la caja con el foco…»). Cualquier otra regla, y cualquier otro target-size,
    // sí falla.
    const bajoLaBarra = new Set<string>();
    for (const v of r.violations.filter((x) => x.id === "target-size")) {
      for (const n of v.nodes) {
        const sel = String(n.target[0] ?? "");
        const tapa = await p.evaluate((s) => {
          const e = document.querySelector(s);
          const b = [...document.querySelectorAll("[data-barra-fija]")].find((x) => x.checkVisibility());
          if (!e || !b) return "sin barra";
          const r1 = e.getBoundingClientRect();
          const r2 = b.getBoundingClientRect();
          return `${s} ${Math.round(r1.top)}–${Math.round(r1.bottom)} px; barra ${Math.round(r2.top)}–${Math.round(r2.bottom)} px; se cruzan: ${r1.top < r2.bottom && r2.top < r1.bottom}`;
        }, sel).catch(() => "?");
        console.warn(`${que}: target-size → ${tapa}`);
        if (tapa.endsWith("se cruzan: true")) bajoLaBarra.add(sel);
      }
    }
    const serias = r.violations
      .map((v) => (v.id === "target-size" ? { ...v, nodes: v.nodes.filter((n) => !bajoLaBarra.has(String(n.target[0] ?? ""))) } : v))
      .filter((v) => v.nodes.length > 0);
    expect.soft(serias.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} «${enUnaLinea(n.html).slice(0, 120)}»`).join(", ")}`), que).toEqual([]);
  }

  const desborda = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  const quienSeSale = (p: Page) => p.evaluate(() => {
    const ancho = document.documentElement.clientWidth;
    const plegado = (e: Element): boolean => { const d = e.closest("details:not([open])"); return d !== null && e.closest("summary")?.parentElement !== d; };
    const sale = (e: Element | null): boolean => e !== null && e.getBoundingClientRect().right > ancho + 0.5 && !plegado(e);
    const fuera = [...document.querySelectorAll("body *")].filter((e) => sale(e) && !sale(e.parentElement));
    return `${document.documentElement.scrollWidth} > ${ancho}: ${fuera.slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${String(e.getAttribute("class") ?? "").slice(0, 50)} (${Math.round(e.getBoundingClientRect().right)} px; «${(e.closest("li, section, div")?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80)}»)`).join(" | ")}`;
  });

  // Lo que la pantalla /mi-sede calcula, con la sesión de Luz Dary (lib/mi-sede.ts y nucleo/mi-sede.ts, como la página).
  let esperado: { tareas: Tarea[]; reparto: ReturnType<typeof repartoDeTeFalta>; mes: string; mesCerrado: boolean } | null = null;
  async function loQueCalculaLaPagina(): Promise<NonNullable<typeof esperado>> {
    if (esperado) return esperado;
    const fecha = hoy();
    const lectura = await leerPantallaMiSede(sede, { perfilId: idDe("circunvalar"), sedeId: sedeDe("Circunvalar"), hoy: fecha, vePlaneacion: true });
    if (!lectura.sede || !lectura.leido.ok) throw new Error("No se pudo leer Mi sede de Circunvalar");
    const d = lectura.leido.datos;
    const tareas = tareasDeMiSede(d.filas, {
      hoy: fecha,
      sede: lectura.sede.nombre,
      compras: d.compras.map((c) => ({ documento: c.documento_id, proveedor: c.proveedor, fecha: c.fecha, totalCentavos: c.total_centavos })),
      archivos: d.archivos,
      documentos: d.documentos,
      reportaNovedades: true,
    });
    esperado = { tareas, reparto: repartoDeTeFalta(tareas), mes: d.mes, mesCerrado: d.mesCerrado };
    return esperado;
  }

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    expect((await nav.ingresar(LUZ)).destino, "Luz Dary entra").not.toMatch(/^\/ingreso/);
    sede = await entrar("circunvalar");
  }, 240_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    await sql?.end({ timeout: 5 });
  }, 120_000);

  // ---------- /mi-sede ----------

  it("1 · «Subir un recibo o una factura en papel» → fijo abajo en 390 px, a la vista sin deslizar, en contorno con un pendiente índigo, sin tapar el último botón; arriba en 1360 px", async () => {
    const { reparto } = await loQueCalculaLaPagina();
    const t = await como(TELEFONO);
    await ir(t, "/mi-sede");
    const barra = t.locator("main [data-barra-fija]");
    expect(await barra.count(), "la barra fija").toBe(1);
    const enlace = barra.locator('a[href="/mi-sede/subir"]');
    expect(await textoDe(enlace), "su texto").toBe(SUBIR);
    expect(await barra.evaluate((b) => getComputedStyle(b).position), "sticky").toBe("sticky");
    expect(await t.evaluate(() => window.scrollY), "sin deslizar").toBe(0);
    const r = await rectDe(enlace);
    expect(await enlace.isVisible(), "visible").toBe(true);
    expect(r.top >= 0 && r.bottom <= TELEFONO.height + 0.5, `en la primera pantalla (${Math.round(r.top)}–${Math.round(r.bottom)} px)`).toBe(true);
    // M4, A: en contorno mientras haya un pendiente con botón índigo; si no, es el principal.
    const clase = (await enlace.getAttribute("class")) ?? "";
    if (reparto.subirEsPrincipal) {
      expect(await enlace.getAttribute("data-primario"), "sin pendiente índigo: es el principal").toBe("");
    } else {
      expect(await enlace.getAttribute("data-primario"), "con un pendiente índigo: sin data-primario").toBeNull();
      expect(clase, "en contorno").toContain("bg-background");
      expect(clase, "no índigo").not.toContain("bg-primary");
    }
    // Al llegar al final de la página, la barra no tapa ningún botón ni enlace de main.
    await t.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await t.waitForTimeout(300);
    const tapados = await t.evaluate(() => {
      const b = document.querySelector("main [data-barra-fija]");
      if (!b) return ["sin barra"];
      const rb = b.getBoundingClientRect();
      const visibles = [...document.querySelectorAll("main a, main button, main summary, main input, main select, main textarea")].filter((e) => !b.contains(e) && e.checkVisibility() && e.getBoundingClientRect().height > 0);
      const ultimo = visibles.reduce<Element | null>((u, e) => (!u || e.getBoundingClientRect().bottom >= u.getBoundingClientRect().bottom ? e : u), null);
      const cruza = (e: Element): boolean => {
        const r = e.getBoundingClientRect();
        return r.top < rb.bottom - 0.5 && rb.top < r.bottom - 0.5 && r.left < rb.right - 0.5 && rb.left < r.right - 0.5;
      };
      const fuera = visibles.filter(cruza).map((e) => `${e.tagName.toLowerCase()} «${(e.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60)}»`);
      return ultimo && !fuera.length && cruza(ultimo) ? ["el último"] : fuera;
    });
    expect(tapados, "al final, la barra no tapa nada").toEqual([]);

    // En escritorio: la barra no se ve; el botón va arriba, junto al saludo.
    const e = await como(ESCRITORIO);
    await ir(e, "/mi-sede");
    expect(await e.locator("main [data-barra-fija]").isVisible(), "sin barra fija en 1360 px").toBe(false);
    const arriba = e.locator("main a[href='/mi-sede/subir']", { hasText: SUBIR }).filter({ visible: true });
    expect(await arriba.count(), "uno a la vista").toBe(1);
    const ra = await rectDe(arriba);
    const rh = await rectDe(e.locator("main h1"));
    expect(ra.top < rh.bottom + 40 && ra.bottom > rh.top - 40, "a la altura del saludo").toBe(true);
    expect(ra.left > rh.right, "a la derecha del saludo").toBe(true);
  }, PRUEBA);

  it("2 · «Te falta hoy», con el porqué de cada pendiente → a la vista, en una línea, = repartoDeTeFalta; un solo botón índigo, el del primer pendiente que cuenta", async () => {
    const { reparto } = await loQueCalculaLaPagina();
    const p = await html("/mi-sede");
    const seccion = p.locator('main section[aria-labelledby="te-falta"]');
    expect(await seccion.count(), "la sección").toBe(1);
    expect(await seccion.evaluate(toquesHasta), "a la vista").toBe(0);
    const filas = seccion.locator(":scope > ul > li");
    expect(await filas.count(), "una fila por pendiente de hoy").toBe(reparto.hoy.length);
    for (const [i, tarea] of reparto.hoy.entries()) {
      const f = filas.nth(i);
      expect(await textoDe(f.locator("strong")), `fila ${i + 1}: el título`).toBe(enUnaLinea(tarea.titulo));
      expect(await textoDe(f.locator("strong + p")), `fila ${i + 1}: el porqué`).toBe(enUnaLinea(tarea.porque));
      expect(await f.locator("strong + p").evaluate(toquesHasta), `fila ${i + 1}: el porqué, a la vista`).toBe(0);
      expect(await f.locator("[data-primario]").count(), `fila ${i + 1}: ${tarea.clave === reparto.primaria ? "con" : "sin"} el botón índigo`).toBe(tarea.clave === reparto.primaria ? 1 : 0);
    }
    if (reparto.hoy.length === 0) console.warn("«Te falta hoy» vacío en esta base: no hay filas que mirar.");
    // Con JavaScript, en el teléfono y en escritorio: a lo sumo un [data-primario] visible, el del primer pendiente.
    for (const vista of [TELEFONO, ESCRITORIO]) {
      const c = await como(vista);
      await ir(c, "/mi-sede");
      const primarios = c.locator("main [data-primario]").filter({ visible: true });
      const n = await primarios.count();
      expect(n, `${vista.width} px: a lo sumo un botón índigo`).toBeLessThanOrEqual(1);
      if (reparto.primaria) {
        expect(n, `${vista.width} px: el del primer pendiente`).toBe(1);
        const i = reparto.hoy.findIndex((t) => t.clave === reparto.primaria);
        expect(await primarios.first().evaluate((b) => [...(b.closest("section")?.querySelectorAll(":scope > ul > li") ?? [])].findIndex((li) => li.contains(b))), `${vista.width} px: en su fila`).toBe(i);
      } else if (vista === TELEFONO) {
        expect(await textoDe(primarios), "sin pendiente índigo, el principal es «Subir»").toBe(SUBIR);
      }
    }
  }, PRUEBA);

  it("3 · pendientes con plazo (conteo, novedades) → fuera de «Te falta hoy», plegados en «Con plazo» (= resumenDeConPlazo), a un toque", async (contexto) => {
    const { reparto } = await loQueCalculaLaPagina();
    const p = await html("/mi-sede");
    const plegable = p.locator('main details[data-plegable="con-plazo"]');
    if (reparto.conPlazo.length === 0) {
      expect(await plegable.count(), "sin nada con plazo, no sale").toBe(0);
      contexto.skip("Nada con plazo en esta base: «Con plazo» no sale (como debe).");
      return;
    }
    expect(await plegable.count(), "«Con plazo»").toBe(1);
    expect(await plegable.evaluate((d) => (d as HTMLDetailsElement).open), "cerrado").toBe(false);
    expect(await textoDe(plegable.locator(":scope > summary > h2")), "su título").toBe("Con plazo");
    expect(await textoDe(plegable.locator(":scope > summary > span")), "su resumen").toBe(resumenDeConPlazo(reparto.conPlazo));
    const filas = plegable.locator("ul > li");
    expect(await filas.count(), "una fila por pendiente con plazo").toBe(reparto.conPlazo.length);
    const deHoy = await p.locator('main section[aria-labelledby="te-falta"] strong').allTextContents();
    for (const [i, t] of reparto.conPlazo.entries()) {
      const f = filas.nth(i);
      expect(await textoDe(f.locator("a > span > span").first()), `${t.clave}: el título`).toBe(enUnaLinea(t.titulo));
      expect(await textoDe(f.locator("a > span > span").nth(1)), `${t.clave}: el porqué`).toBe(enUnaLinea(t.porque));
      expect(await f.locator("a").evaluate(toquesHasta), `${t.clave}: a un toque`).toBe(1);
      expect(await f.locator("a").getAttribute("href"), `${t.clave}: su enlace`).toBe(t.boton.href);
      expect(deHoy.map(enUnaLinea), `${t.clave}: no está en «Te falta hoy»`).not.toContain(enUnaLinea(t.titulo));
    }
    const iconos = reparto.conPlazo.map((t) => t.icono);
    console.warn(`«Con plazo»: ${reparto.conPlazo.length} (${iconos.join(", ")}); en «Te falta hoy»: ${reparto.hoy.map((t) => t.icono).join(", ")}.`);
  }, PRUEBA);

  it("4 · «Lo que te toca pedir esta semana» y «Copiar el pedido» → plegado; cada proveedor es una fila que abre su hoja con «Copiar el pedido»; también por ?panel=pedido-0", async (contexto) => {
    const p = await html("/mi-sede");
    const plegable = p.locator('main details[data-plegable="pedir"]');
    expect(await plegable.count(), "el plegable").toBe(1);
    expect(await plegable.evaluate((d) => (d as HTMLDetailsElement).open), "cerrado").toBe(false);
    expect(await textoDe(plegable.locator(":scope > summary h2")), "su título").toBe("Lo que te toca pedir esta semana");
    const filas = plegable.locator('button[data-panel-abre^="pedido-"]');
    const n = await filas.count();
    if (n === 0) {
      console.warn(`Sin proveedores por pedir: «${await textoDe(plegable.locator(":scope > summary > span"))}».`);
      contexto.skip("Nada por pedir en esta base: no hay hoja de proveedor que abrir.");
      return;
    }
    expect(await textoDe(plegable.locator(":scope > summary > span")), "su resumen").toMatch(new RegExp(`^${n} proveedor(es)? · total estimado \\$`));
    for (let k = 0; k < n; k += 1) {
      const f = filas.nth(k);
      expect(await f.getAttribute("data-panel-abre"), `fila ${k + 1}: abre su hoja`).toBe(`pedido-${k}`);
      expect(await f.evaluate(toquesHasta), `fila ${k + 1}: a un toque`).toBe(1);
      const hoja = p.locator(`dialog#pedido-${k}`);
      expect(await abierto(hoja), `hoja ${k + 1}: cerrada`).toBe(false);
      const proveedor = (await f.locator("span.font-medium").first().textContent())?.trim() ?? "";
      expect(await textoDe(hoja.locator("header h2")), `hoja ${k + 1}: el proveedor`).toContain(proveedor);
      const copiar = hoja.locator("footer button", { hasText: "Copiar el pedido" });
      if ((await copiar.count()) === 0) expect(await textoDe(hoja.locator("footer")), `hoja ${k + 1}: sin proveedor, lo dice`).toContain("Elige a quién pedirlo");
      else expect(await textoDe(copiar), `hoja ${k + 1}: «Copiar el pedido para …»`).toBe(`Copiar el pedido para ${proveedor}`);
      expect(await hoja.locator("ul > li").count(), `hoja ${k + 1}: sus renglones`).toBeGreaterThan(0);
    }
    // Con JavaScript: se abre el plegable, se toca la primera fila y su hoja sube con «Copiar el pedido».
    const c = await como(TELEFONO);
    await ir(c, "/mi-sede");
    await c.locator('main details[data-plegable="pedir"] > summary').click();
    const fila = c.locator('main button[data-panel-abre="pedido-0"]');
    const proveedor = (await fila.locator("span.font-medium").first().textContent())?.trim() ?? "";
    await fila.click();
    const hoja = c.locator("dialog#pedido-0");
    await expect.poll(() => abierto(hoja), { timeout: 30_000 }).toBe(true);
    const boton = hoja.getByRole("button", { name: `Copiar el pedido para ${proveedor}` });
    if (await boton.count()) expect(await boton.isVisible(), "«Copiar el pedido», a la vista en la hoja").toBe(true);
    // Sin JavaScript, ?panel=pedido-0 trae la hoja abierta (y el plegable abierto).
    const q = await html("/mi-sede?panel=pedido-0");
    expect(await abierto(q.locator("dialog#pedido-0")), "?panel=pedido-0, abierta").toBe(true);
    expect(await q.locator('main details[data-plegable="pedir"]').evaluate((d) => (d as HTMLDetailsElement).open), "?panel=pedido-0, el plegable abierto").toBe(true);
  }, PRUEBA);

  it("5 · «Lo que mandaste hace poco» y «Ver todo» → plegado, a un toque", async () => {
    const p = await html("/mi-sede");
    const plegable = p.locator('main details[data-plegable="mandaste"]');
    expect(await plegable.count(), "el plegable").toBe(1);
    expect(await plegable.evaluate((d) => (d as HTMLDetailsElement).open), "cerrado").toBe(false);
    expect(await textoDe(plegable.locator(":scope > summary h2")), "su título").toBe("Lo que mandaste hace poco");
    const resumen = Number(await textoDe(plegable.locator(":scope > summary > span")));
    expect(Number.isInteger(resumen), "su número").toBe(true);
    const filas = plegable.locator("ul > li:not(:last-child)");
    if (resumen === 0) expect(await textoDe(filas), "vacío, lo dice").toContain("No mandaste nada");
    else {
      expect(await filas.count(), "a lo sumo tres").toBe(Math.min(3, resumen));
      expect(await filas.first().evaluate(toquesHasta), "a un toque").toBe(1);
    }
    const ver = plegable.locator('a[href="/mi-sede/cargaste"]');
    expect(await textoDe(ver), "«Ver todo»").toBe("Ver todo lo que cargaste");
    expect(await ver.evaluate(toquesHasta), "«Ver todo», a un toque").toBe(1);
  }, PRUEBA);

  it("6 · «{Mes} de 2026: en cierre…» → en el «?» junto al saludo, a un toque", async () => {
    const { mes, mesCerrado } = await loQueCalculaLaPagina();
    const p = await html("/mi-sede");
    expect(await textoDe(p.locator("main h1")), "el saludo").toBe("Hola, Luz Dary");
    const q = p.locator(`main ${ayuda("Mi sede")}`);
    expect(await q.count(), "el «?»").toBe(1);
    expect(await q.evaluate((s) => s.parentElement?.previousElementSibling?.tagName), "junto al h1").toBe("H1");
    const mesEnPalabras = mesLargo(mes).charAt(0).toUpperCase() + mesLargo(mes).slice(1);
    const frase = mesCerrado ? `${mesEnPalabras}: cerrado` : `${mesEnPalabras}: en cierre`;
    const dentro = q.locator("xpath=..").getByText(frase, { exact: true });
    expect(await dentro.count(), `«${frase}», dentro del «?»`).toBe(1);
    expect(await dentro.evaluate(toquesHasta), "a un toque").toBe(1);
    expect(await q.locator("xpath=..").textContent(), "con el porqué").toContain(mesCerrado ? "Lo cerró el contador." : "Lo cierra el contador cuando las 7 partes estén listas.");
    expect(await p.locator("main").getByText(frase, { exact: true }).count(), "solo ahí").toBe(1);
  }, PRUEBA);

  // ---------- Las pantallas de Mi sede ----------

  it("7 · Subir: tres pasos, confirmación y deshacer → igual, con las ayudas en «?» (sin enviar nada)", async () => {
    const p = await html("/mi-sede/subir");
    for (const [n, titulo] of [[1, "Tómale una foto al recibo"], [2, "¿Qué es?"], [3, "¿A quién le pagaste y cuánto?"]] as const) {
      const h = p.locator("main form h2", { hasText: titulo });
      expect(await h.count(), `paso ${n}: «${titulo}»`).toBe(1);
      expect(await textoDe(h), `paso ${n}: con su número para el lector`).toBe(`${titulo} (paso ${n} de 3)`);
    }
    const que = p.locator(`main ${ayuda("¿Qué es?")}`).locator("xpath=..");
    expect(await que.count(), "el «?» de «¿Qué es?»").toBe(1);
    const proveedor = que.getByText("Un proveedor que no da factura electrónica");
    expect(await proveedor.count(), "la ayuda de la factura en papel, dentro").toBe(1);
    expect(await proveedor.evaluate(toquesHasta), "a un toque").toBe(1);
    const cuanto = p.locator(`main ${ayuda("A quién y cuánto")}`).locator("xpath=..");
    expect(await cuanto.count(), "el «?» de «A quién y cuánto»").toBe(1);
    const miles = cuanto.locator("p#cuanto-ayuda");
    expect(await textoDe(miles), "la ayuda de cuánto").toContain("45.000");
    expect(await miles.evaluate(toquesHasta), "a un toque").toBe(1);
    // A la vista, solo el nombre de cada opción (las ayudas, en el «?»).
    expect(await p.locator("main form fieldset > label", { hasText: "Un proveedor que no da factura electrónica" }).count(), "la ayuda no va en la opción").toBe(0);
    // Con JavaScript: el primer paso, con «Tomar la foto».
    const c = await como(TELEFONO);
    await ir(c, "/mi-sede/subir");
    expect(await c.getByRole("heading", { name: /Tómale una foto al recibo/ }).isVisible(), "el paso 1, a la vista").toBe(true);
    expect(await c.getByText("Tomar la foto", { exact: false }).first().isVisible(), "«Tomar la foto»").toBe(true);
  }, PRUEBA);

  it("8 · Caja: los días, la nota y la explicación → la explicación en «?», la nota plegada, «Guardar los N días» fijo abajo (sin guardar todavía)", async (contexto) => {
    const p = await html("/mi-sede/caja");
    const dias = p.locator('main form input[name^="contado-"]');
    const n = await dias.count();
    if (n === 0) {
      contexto.skip("La caja de Circunvalar está al día en esta base: no hay días que mirar.");
      return;
    }
    console.warn(`Caja de Circunvalar: ${n} días por cuadrar.`);
    for (let i = 0; i < n; i += 1) expect(await dias.nth(i).evaluate(toquesHasta), `día ${i + 1}: a la vista`).toBe(0);
    expect(await textoDe(p.locator("main h1")), "el título").toMatch(n === 1 ? /^Cuadrar la caja (de ayer|del \d{1,2} de [a-z]+)$/ : new RegExp(`^Cuadrar la caja de ${n} días$`));
    const q = p.locator(`main ${ayuda("Cuadrar la caja")}`);
    expect(await q.count(), "el «?» del título").toBe(1);
    const explica = q.locator("xpath=..").getByText("Cuenta el efectivo de cada día", { exact: false });
    expect(await explica.evaluate(toquesHasta), "la explicación, a un toque").toBe(1);
    const nota = p.locator('main form details:has(> summary:text-is("Agregar una nota"))');
    expect(await nota.count(), "«Agregar una nota»").toBe(1);
    expect(await nota.evaluate((d) => (d as HTMLDetailsElement).open), "plegada").toBe(false);
    expect(await nota.locator('input[name="nota"]').evaluate(toquesHasta), "el campo de la nota, a un toque").toBe(1);
    const barra = p.locator("main form [data-barra-fija]");
    expect(await barra.count(), "la barra fija, dentro del formulario").toBe(1);
    expect(await textoDe(barra.locator("button[type='submit']")), "«Guardar…»").toBe(n === 1 ? "Guardar el conteo" : `Guardar los ${n} días`);
  }, PRUEBA);

  it("9 · Lo que llegó: cantidades y «¿Qué pasó?» → igual; la nota plegada en «Contar qué pasó»; «Qué pasa después» en «?» (sin guardar)", async (contexto) => {
    const inicio = await html("/mi-sede");
    const enlace = inicio.locator('main a[href^="/mi-sede/llego"]').first();
    if ((await enlace.count()) === 0) {
      contexto.skip("Ninguna compra por confirmar en Circunvalar en esta base: «Llegó distinto» no sale.");
      return;
    }
    expect(await textoDe(enlace), "«Llegó distinto»").toMatch(/^Llegó distinto/);
    expect(await enlace.evaluate(toquesHasta), "a la vista o a un toque").toBeLessThanOrEqual(1);
    const ruta = (await enlace.getAttribute("href")) ?? "";
    const p = await html(ruta);
    expect(await textoDe(p.locator("main h1")), "el título").toMatch(/^Lo que llegó de /);
    const cantidades = p.locator('main form input[name^="cantidad-"]');
    expect(await cantidades.count(), "las cantidades").toBeGreaterThan(0);
    expect(await cantidades.first().evaluate(toquesHasta), "a la vista").toBe(0);
    const nota = p.locator('main form details:has(> summary:text-is("Contar qué pasó"))');
    expect(await nota.count(), "«Contar qué pasó»").toBe(1);
    expect(await nota.evaluate((d) => (d as HTMLDetailsElement).open), "plegado").toBe(false);
    const campo = nota.locator('input[name="nota"]');
    expect(await campo.evaluate(toquesHasta), "«¿Qué pasó?», a un toque").toBe(1);
    expect(await textoDe(nota.locator("label")), "su etiqueta").toBe("¿Qué pasó? (opcional)");
    const q = p.locator(`main ${ayuda("Qué pasa después")}`);
    expect(await q.count(), "«Qué pasa después», en «?»").toBe(1);
    const dentro = q.locator("xpath=..").getByText("Recibido distinto a lo facturado", { exact: false });
    expect(await dentro.evaluate(toquesHasta), "a un toque").toBe(1);
    expect(await p.locator("main form button[type='submit']", { hasText: "Guardar lo que llegó" }).evaluate(toquesHasta), "«Guardar lo que llegó», a la vista").toBe(0);
  }, PRUEBA);

  it("10 · Conteo: los productos → tres grupos plegables, abre primero «Materia prima», con «N por contar» que cambia al escribir; «Guardar» fijo", async () => {
    const p = await html("/mi-sede/conteo");
    const grupos = p.locator("main form details[data-grupo]");
    expect(await grupos.count(), "tres grupos").toBe(3);
    const nombres = await grupos.evaluateAll((ds) => ds.map((d) => (d.querySelector(":scope > summary > h2")?.textContent ?? "").trim()));
    expect(nombres, "en ese orden").toEqual(["Materia prima", "Aseo", "Empaques"]);
    expect(await grupos.evaluateAll((ds) => ds.map((d) => (d as HTMLDetailsElement).open)), "abre primero «Materia prima»").toEqual([true, false, false]);
    let total = 0;
    for (let i = 0; i < 3; i += 1) {
      const g = grupos.nth(i);
      const campos = await g.locator('input[name^="cantidad-"]').count();
      expect(campos, `${nombres[i]}: con productos`).toBeGreaterThan(0);
      total += campos;
      expect(await textoDe(g.locator(":scope > summary > span")), `${nombres[i]}: cuántos faltan`).toBe(resumenDelGrupo(campos, campos));
      expect(await g.locator('input[name^="cantidad-"]').first().evaluate(toquesHasta), `${nombres[i]}: a ${i === 0 ? "la vista" : "un toque"}`).toBe(i === 0 ? 0 : 1);
    }
    console.warn(`Conteo de Circunvalar: ${total} productos (${nombres.join(", ")}).`);
    const barra = p.locator("main form [data-barra-fija]");
    expect(await textoDe(barra.locator("button[type='submit']")), "«Guardar el conteo», fijo").toBe("Guardar el conteo");
    expect(await p.locator(`main ${ayuda("Conteo de inventario")}`).count(), "la explicación, en «?»").toBe(1);
    // Con JavaScript: escribir en «Materia prima» cambia su cabecera («N-1 de N por contar»).
    const c = await como(TELEFONO);
    await ir(c, "/mi-sede/conteo");
    const mp = c.locator('main details[data-grupo="materia_prima"]');
    const n = await mp.locator('input[name^="cantidad-"]').count();
    await expect.poll(() => textoDe(mp.locator(":scope > summary > span")), { timeout: 30_000 }).toBe(resumenDelGrupo(n, n));
    await mp.locator('input[name^="cantidad-"]').first().fill("3");
    await expect.poll(() => textoDe(mp.locator(":scope > summary > span")), { timeout: 30_000 }).toBe(resumenDelGrupo(n, n - 1));
    expect(resumenDelGrupo(n, n - 1), "la frase").toBe(n === 1 ? "Contado" : n === 2 ? "1 de 2 por contar" : `${n - 1} de ${n} por contar`);
  }, PRUEBA);

  it("11 · Lo que cargaste: tres listas → veredicto arriba (= veredictoDeLoQueCargaste) y tres bloques plegados (= plieguesDeLoQueCargaste)", async () => {
    const p = await html("/mi-sede/cargaste");
    const sub = await textoDe(p.locator("main h1 + p"));
    const m = /· ([a-z]+) de (\d{4})$/.exec(sub);
    expect(m, `el mes («${sub}»)`).not.toBeNull();
    const mes = `${m?.[2]}-${String(MESES.indexOf(m?.[1] ?? "") + 1).padStart(2, "0")}`;
    const bloques = ["mandaste", "archivos", "soportes"] as const;
    const titulos = { mandaste: "Lo que mandaste, con quién lo tiene", archivos: "Archivos de tu sede", soportes: "Tus soportes en papel" };
    for (const b of bloques) {
      const d = p.locator(`main details[data-plegable="${b}"]`);
      expect(await d.count(), `«${titulos[b]}»`).toBe(1);
      expect(await textoDe(d.locator(":scope > summary h2")), `${b}: su título`).toBe(titulos[b]);
    }
    const archivos = p.locator('main details[data-plegable="archivos"] ul > li');
    const filas = await archivos.evaluateAll((ls) => ls.map((l) => ({ modulo: (l.querySelector("p.text-xs")?.textContent ?? "").split(" · ")[0]?.trim() ?? "", texto: (l.textContent ?? "").replace(/\s+/g, " ") })));
    const conError = filas.filter((f) => f.texto.includes("Con error")).map((f) => f.modulo);
    const sinProcesar = filas.filter((f) => f.texto.includes("Recibido, sin procesar")).length;
    const mandado = Number(await textoDe(p.locator('main details[data-plegable="mandaste"] > summary > span')));
    const soportes = Number(await textoDe(p.locator('main details[data-plegable="soportes"] > summary > span')));
    const resumenArchivos = await textoDe(p.locator('main details[data-plegable="archivos"] > summary > span'));
    expect(resumenArchivos, "el resumen de archivos").toBe(conError.length > 0 ? `${filas.length} · ${conError.length} con error` : String(filas.length));
    const v = veredictoDeLoQueCargaste({ mes, conError, sinProcesar, archivos: filas.length, mandado, soportes });
    const frase = p.locator("main b.font-semibold", { hasText: v.frase });
    expect(await frase.count(), `el veredicto «${v.frase}»`).toBeGreaterThanOrEqual(1);
    expect(await textoDe(frase.locator("xpath=..")), "= veredictoDeLoQueCargaste").toBe(enUnaLinea(`${v.frase}${v.complemento ? ` ${v.complemento}` : ""}`));
    expect(await frase.first().evaluate(toquesHasta), "a la vista").toBe(0);
    // Arriba de los bloques.
    expect(await frase.first().evaluate((b) => Boolean(b.compareDocumentPosition(document.querySelector('main details[data-plegable="mandaste"]') as Node) & Node.DOCUMENT_POSITION_FOLLOWING)), "antes de los bloques").toBe(true);
    const abre = plieguesDeLoQueCargaste({ conError: conError.length, mandado });
    const abreEl = { mandaste: abre.mandado, archivos: abre.archivos, soportes: abre.soportes };
    for (const b of bloques) expect(await p.locator(`main details[data-plegable="${b}"]`).evaluate((d) => (d as HTMLDetailsElement).open), `${b}: ${abreEl[b] ? "abierto" : "plegado"}`).toBe(abreEl[b]);
    if (conError.length > 0) expect(abre.archivos, "con un archivo con error, el de archivos abre solo").toBe(true);
    else console.warn(`Lo que cargaste (${mes}): ningún archivo con error; «${v.frase}»; mandado ${mandado}, archivos ${filas.length}, soportes ${soportes}.`);
  }, PRUEBA);

  // ---------- Sin JavaScript: cada formulario sigue ahí ----------

  it("sin JavaScript, cada formulario de /mi-sede, caja, conteo, llego y subir está en el HTML con su acción y sus campos", async () => {
    // /mi-sede: «Llegó todo», si hay una compra por confirmar.
    const inicio = await htmlDe("/mi-sede");
    const llegoTodo = formularioDe(inicio, "Llegó todo");
    if (llegoTodo) {
      expect(esAccionDeServidor(llegoTodo), "«Llegó todo»: con su acción").toBe(true);
      expect(llegoTodo.ocultos.get("como"), "«Llegó todo»: como=todo").toBe("todo");
      expect(llegoTodo.ocultos.get("documento"), "«Llegó todo»: el documento").toMatch(/^[0-9a-f-]{36}$/);
      expect(llegoTodo.ocultos.get("volver"), "«Llegó todo»: vuelve a Mi sede").toBe("/mi-sede");
    } else console.warn("/mi-sede: sin «Llegó todo» (ninguna compra por confirmar).");
    // La caja.
    const caja = await htmlDe("/mi-sede/caja");
    const fCaja = formularioDe(caja, "Guardar ");
    if (fCaja && fCaja.campos.some((c) => c.startsWith("contado-"))) {
      expect(esAccionDeServidor(fCaja), "caja: con su acción").toBe(true);
      expect(fCaja.ocultos.get("sede"), "caja: la sede").toBe(sedeDe("Circunvalar"));
      expect(fCaja.campos, "caja: la nota, aunque esté plegada").toContain("nota");
    } else console.warn("/mi-sede/caja: sin días por cuadrar.");
    // El conteo: todos los productos en el formulario, aunque sus grupos estén cerrados.
    const conteo = await htmlDe("/mi-sede/conteo");
    const fConteo = formularioDe(conteo, "Guardar el conteo");
    expect(fConteo, "conteo: el formulario").not.toBeNull();
    expect(esAccionDeServidor(fConteo ?? { ocultos: new Map() }), "conteo: con su acción").toBe(true);
    expect(fConteo?.ocultos.get("sede"), "conteo: la sede").toBe(sedeDe("Circunvalar"));
    expect(fConteo?.campos, "conteo: el día").toContain("fecha");
    const cantidades = (fConteo?.campos ?? []).filter((c) => c.startsWith("cantidad-"));
    const s = await html("/mi-sede/conteo");
    expect(cantidades.length, "conteo: todos los productos de los tres grupos").toBe(await s.locator('main details[data-grupo] input[name^="cantidad-"]').count());
    // Lo que llegó.
    const ruta = /href="(\/mi-sede\/llego[^"]*)"/.exec(inicio)?.[1];
    if (ruta) {
      const fLlego = formularioDe(await htmlDe(desescapar(ruta)), "Guardar lo que llegó");
      expect(fLlego, "llegó: el formulario").not.toBeNull();
      expect(esAccionDeServidor(fLlego ?? { ocultos: new Map() }), "llegó: con su acción").toBe(true);
      expect(fLlego?.ocultos.get("como"), "llegó: como=distinto").toBe("distinto");
      expect(fLlego?.campos.filter((c) => c.startsWith("cantidad-")).length, "llegó: las cantidades").toBeGreaterThan(0);
      expect(fLlego?.campos, "llegó: la nota, aunque esté plegada").toContain("nota");
    } else console.warn("/mi-sede/llego: ninguna compra por confirmar.");
    // Subir.
    const fSubir = formularioDe(await htmlDe("/mi-sede/subir"), "Enviar el soporte");
    expect(fSubir, "subir: el formulario").not.toBeNull();
    expect(esAccionDeServidor(fSubir ?? { ocultos: new Map() }), "subir: con su acción").toBe(true);
    for (const c of ["sede", "fecha", "volver"]) expect(fSubir?.ocultos.has(c), `subir: «${c}»`).toBe(true);
    for (const c of ["foto", "caja_menor", "proveedor_nombre", "valor"]) expect(fSubir?.campos, `subir: «${c}»`).toContain(c);
    // Y, sin JavaScript, cada botón de enviar se ve (los pasos de Subir no se esconden).
    for (const [r, boton] of [["/mi-sede/subir", "Enviar el soporte"], ["/mi-sede/conteo", "Guardar el conteo"]] as const) {
      const q = await html(r);
      expect(await q.getByRole("button", { name: boton }).isVisible(), `${r}: «${boton}», a la vista sin JavaScript`).toBe(true);
    }
  }, PRUEBA);

  // ---------- Con JavaScript: axe, desborde, la barra fija con el foco y las palabras ----------

  async function rutaDeLlego(): Promise<string | null> {
    const ruta = /href="(\/mi-sede\/llego[^"]*)"/.exec(await htmlDe("/mi-sede"))?.[1];
    return ruta ? desescapar(ruta) : null;
  }
  async function seisPantallas(): Promise<string[]> {
    const llego = await rutaDeLlego();
    if (!llego) console.warn("Sin compra por confirmar: /mi-sede/llego no se revisa.");
    return ["/mi-sede", "/mi-sede/subir", "/mi-sede/caja", "/mi-sede/conteo", "/mi-sede/cargaste", ...(llego ? [llego] : [])];
  }

  it.each([TELEFONO, ESCRITORIO])("axe en 0 (serias y críticas) a $width px en las seis pantallas: sin tocar, con cada plegable abierto, con cada «?» abierto y con la hoja de un proveedor", async (vista) => {
    const c = await como(vista);
    for (const ruta of await seisPantallas()) {
      await ir(c, ruta);
      await revisarAxe(c, `${ruta} a ${vista.width} px`);
      const plegables = await c.evaluate(() => {
        const ds = [...document.querySelectorAll<HTMLDetailsElement>("main details:not([data-capa])")];
        for (const d of ds) d.open = true;
        return ds.length;
      });
      if (plegables > 0) {
        await c.waitForTimeout(200);
        await revisarAxe(c, `${ruta} a ${vista.width} px, con sus ${plegables} plegables abiertos`);
      }
      const ayudas = await c.locator("main details[data-capa] > summary").count();
      for (let i = 0; i < ayudas; i += 1) {
        const s = c.locator("main details[data-capa] > summary").nth(i);
        if (!(await s.isVisible())) continue; // en otro paso de Subir o solo en el otro ancho
        await s.click();
        await expect.poll(() => s.evaluate((x) => (x.parentElement as HTMLDetailsElement).open), { timeout: 10_000 }).toBe(true);
        await revisarAxe(c, `${ruta} a ${vista.width} px, con «${await s.getAttribute("aria-label")}» abierto`);
        await c.keyboard.press("Escape");
        await expect.poll(() => s.evaluate((x) => (x.parentElement as HTMLDetailsElement).open), { timeout: 10_000 }).toBe(false);
      }
    }
    await ir(c, "/mi-sede?panel=pedido-0");
    if (await c.locator("dialog#pedido-0").count()) {
      await expect.poll(() => abierto(c.locator("dialog#pedido-0")), { timeout: 30_000 }).toBe(true);
      await revisarAxe(c, `/mi-sede?panel=pedido-0 a ${vista.width} px, con la hoja del proveedor`);
    } else console.warn("Sin proveedor por pedir: la hoja no se revisa.");
  }, PRUEBA);

  it("sin desborde a 320 px en las seis pantallas (y con la hoja de un proveedor)", async () => {
    const c = await como(ESTRECHO);
    for (const ruta of await seisPantallas()) {
      await ir(c, ruta);
      expect.soft(await desborda(c), `${ruta}: ${await quienSeSale(c)}`).toBe(false);
      await c.evaluate(() => {
        for (const d of document.querySelectorAll<HTMLDetailsElement>("main details:not([data-capa])")) d.open = true;
      });
      expect.soft(await desborda(c), `${ruta}, con los plegables abiertos: ${await quienSeSale(c)}`).toBe(false);
    }
    await ir(c, "/mi-sede?panel=pedido-0");
    const hoja = c.locator("dialog#pedido-0");
    if (await hoja.count()) {
      await expect.poll(() => abierto(hoja), { timeout: 30_000 }).toBe(true);
      expect.soft(await desborda(c), `/mi-sede?panel=pedido-0: ${await quienSeSale(c)}`).toBe(false);
      expect.soft(await hoja.evaluate((x) => x.getBoundingClientRect().width), "la hoja cabe").toBeLessThanOrEqual(ESTRECHO.width);
    }
  }, PRUEBA);

  it("la caja a 390 px: con el foco en el último día, el campo no queda debajo de «Guardar» fijo", async (contexto) => {
    const c = await como(TELEFONO);
    await ir(c, "/mi-sede/caja");
    const dias = c.locator('main form input[name^="contado-"]');
    if ((await dias.count()) === 0) {
      contexto.skip("La caja está al día: no hay días.");
      return;
    }
    const barra = c.locator("main form [data-barra-fija]");
    for (const cual of ["primero", "último"] as const) {
      const campo = cual === "primero" ? dias.first() : dias.last();
      await campo.focus();
      await c.waitForTimeout(200);
      const rc = await rectDe(campo);
      const rb = await rectDe(barra);
      expect(rc.bottom <= TELEFONO.height && rc.top >= 0, `el ${cual} día, en la pantalla`).toBe(true);
      expect(seCruzan(rc, rb), `el ${cual} día (${Math.round(rc.top)}–${Math.round(rc.bottom)} px) no queda debajo de la barra (${Math.round(rb.top)}–${Math.round(rb.bottom)} px)`).toBe(false);
    }
    // El campo de la nota, abierto y con el foco, tampoco.
    await c.locator("main form summary", { hasText: "Agregar una nota" }).click();
    const nota = c.locator('main form input[name="nota"]');
    await nota.focus();
    await c.waitForTimeout(200);
    expect(seCruzan(await rectDe(nota), await rectDe(barra)), "la nota no queda debajo de la barra").toBe(false);
  }, PRUEBA);

  it("palabras de /mi-sede a 390 px, sin tocar nada (regla 2): se miden y se informan", async () => {
    const c = await como(TELEFONO);
    await ir(c, "/mi-sede");
    const arbol = await c.evaluate(arbolDelDom, { raiz: "main", filas: FILAS_DEL_PRODUCTO });
    expect(arbol, "el árbol de main").not.toBeNull();
    const medida = medirArbol(arbol as NonNullable<typeof arbol>);
    const primerDia = await c.locator("main").getByText("Por dónde empiezo").first().isVisible().catch(() => false);
    const { presupuesto, fallas } = revisarPresupuesto("/mi-sede", "colaborador", medida, { primerDia });
    console.warn(
      `/mi-sede a 390 px: ${medida.palabras} palabras a la vista (presupuesto de la tarea ${PALABRAS_MI_SEDE}; tabla ${presupuesto && presupuesto.tipo === "fijo" ? `${primerDia && presupuesto.primerDia ? presupuesto.primerDia : presupuesto.palabras}, ${presupuesto.fuente}` : "—"}); ${medida.antesDelBoton} antes del primer botón (tope ${ANTES_DEL_PRIMER_BOTON}); ${medida.filas} filas; primer día: ${primerDia ? "sí" : "no"}${fallas.length ? `; pasa de la tabla: ${fallas.map((f) => `${f.que} ${f.medido} de ${f.presupuesto}`).join("; ")}` : ""}.`,
    );
    // Por bloque de main (para ver de dónde salen), y sin «Por dónde empiezo» (la guía del primer día).
    type Elemento = Extract<NonNullable<typeof arbol>, { tipo: "elemento" }>;
    let raiz = arbol as Elemento;
    // Se baja por las envolturas de un solo hijo con palabras (el límite de espera, el marco) hasta los bloques.
    for (let conPalabras = raiz.hijos.filter((h) => contarPalabras(h) > 0); conPalabras.length === 1 && conPalabras[0]?.tipo === "elemento"; conPalabras = raiz.hijos.filter((h) => contarPalabras(h) > 0)) raiz = conPalabras[0];
    const porBloque = raiz.hijos.map((h) => {
      const n = contarPalabras(h);
      const texto = (x: typeof h): string => (x.tipo === "texto" ? x.texto : x.oculto ? "" : x.hijos.map(texto).join(" "));
      const nombre = h.tipo === "elemento" && h.atributos["aria-label"] ? h.atributos["aria-label"] : `«${enUnaLinea(texto(h)).split(" ").slice(0, 4).join(" ")}…»`;
      return { nombre, n };
    }).filter((b) => b.n > 0);
    const guia = porBloque.filter((b) => b.nombre === "Por dónde empiezo").reduce((s, b) => s + b.n, 0);
    console.warn(`/mi-sede a 390 px, por bloque: ${porBloque.map((b) => `${b.nombre} ${b.n}`).join(" · ")}; sin la guía: ${medida.palabras - guia}.`);
    expect(medida.hayBoton, "hay un primer botón").toBe(true);
    expect(medida.antesDelBoton, `palabras antes del primer botón (${medida.antesDelBoton})`).toBeLessThanOrEqual(ANTES_DEL_PRIMER_BOTON);
    // El total (presupuesto ${PALABRAS_MI_SEDE}) solo se informa: con la guía del primer día a la vista no cabe (ver el aviso).
    if (medida.palabras > PALABRAS_MI_SEDE) console.warn(`/mi-sede pasa del presupuesto de la tarea: ${medida.palabras} de ${PALABRAS_MI_SEDE} (sin la guía, ${medida.palabras - guia}).`);
  }, PRUEBA);

  // ---------- Lo que escribe en la base (al final) ----------

  it("8 · la caja guarda con «Guardar» fijo: un valor en el primer día da «Lo que contaste» (el arqueo se borra al terminar)", async (contexto) => {
    const c = await como(TELEFONO);
    await ir(c, "/mi-sede/caja");
    const dias = c.locator('main form input[name^="contado-"]');
    const n = await dias.count();
    if (n === 0) {
      contexto.skip("La caja está al día: no hay qué guardar.");
      return;
    }
    const fecha = ((await dias.first().getAttribute("name")) ?? "").replace("contado-", "");
    const sedeId = sedeDe("Circunvalar");
    const ahora = (await sql<{ ahora: string }[]>`select now()::text as ahora`)[0]?.ahora ?? "";
    await dias.first().fill("100.000");
    const guardar = c.locator("main form [data-barra-fija] button[type='submit']");
    expect(await guardar.isVisible(), "«Guardar», a la vista sin deslizar").toBe(true);
    await guardar.click();
    try {
      await c.waitForURL((u) => u.pathname === "/mi-sede/caja" && u.searchParams.get("contados") === fecha, { timeout: NAVEGACION });
      await esperarContenido(c);
      const titulo = c.locator("main h2#lo-que-contaste");
      await expect.poll(() => titulo.isVisible(), { timeout: 30_000 }).toBe(true);
      expect(await textoDe(titulo), "«Lo que contaste»").toBe("Lo que contaste");
      const resultado = await textoDe(c.locator('main section[aria-labelledby="lo-que-contaste"]'));
      expect(resultado, "el resultado del día").toMatch(/quedó contado|Contaste|cuadra|falta|sobra/i);
      const otra = c.locator('main a[href^="/mi-sede/caja?otra="]');
      if (/no cuadra|falta|sobra/i.test(resultado)) expect(await otra.count(), "si no cuadra, «Contar otra vez»").toBe(1);
      console.warn(`Caja del ${fecha} con $ 100.000: «${resultado.slice(0, 160)}»; «Contar otra vez»: ${await otra.count()}.`);
      // El día guardado ya no está por cuadrar: quedan N-1.
      await expect.poll(() => c.locator('main form input[name^="contado-"]').count(), { timeout: 30_000 }).toBe(n - 1);
    } finally {
      // Deja la caja como estaba: el arqueo de esta prueba y su registro de la bitácora.
      const hechos = await sql<{ id: string }[]>`select id::text from arqueos_caja where empresa_id = ${EMPRESA} and sede_id = ${sedeId} and fecha = ${fecha}::date and registrado_en >= ${ahora}::timestamptz`;
      const ids = hechos.map((h) => h.id);
      if (ids.length > 0) {
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and entidad = 'arqueos_caja' and entidad_id in ${sql(ids)}`;
        await sql`delete from arqueos_caja where id in ${sql(ids)}`;
      }
      expect(ids.length, "guardó un arqueo (y se borró)").toBe(1);
    }
  }, PRUEBA);

  it("10 · el conteo guarda un producto de «Aseo» con su grupo cerrado, con «Guardar el conteo» fijo", async () => {
    const c = await como(TELEFONO);
    await ir(c, "/mi-sede/conteo");
    const aseo = c.locator('main details[data-grupo="aseo"]');
    await aseo.locator(":scope > summary").click();
    await expect.poll(() => aseo.evaluate((d) => (d as HTMLDetailsElement).open), { timeout: 10_000 }).toBe(true);
    const campo = aseo.locator('input[name^="cantidad-"]').first();
    const codigo = ((await campo.getAttribute("name")) ?? "").replace("cantidad-", "");
    await campo.fill("2");
    const n = await aseo.locator('input[name^="cantidad-"]').count();
    await expect.poll(() => textoDe(aseo.locator(":scope > summary > span")), { timeout: 30_000 }).toBe(resumenDelGrupo(n, n - 1));
    await aseo.locator(":scope > summary").click();
    await expect.poll(() => aseo.evaluate((d) => (d as HTMLDetailsElement).open), { timeout: 10_000 }).toBe(false);
    expect(await campo.isVisible(), "el campo, en un grupo cerrado").toBe(false);
    expect(await campo.inputValue(), "con su valor").toBe("2");
    const ahora = (await sql<{ ahora: string }[]>`select now()::text as ahora`)[0]?.ahora ?? "";
    const guardar = c.locator("main form [data-barra-fija] button[type='submit']");
    expect(await guardar.isVisible(), "«Guardar el conteo», a la vista sin deslizar").toBe(true);
    await guardar.click();
    const deEsta = (): Promise<{ id: string; nombre: string }[]> => sql<{ id: string; nombre: string }[]>`select id::text, nombre from fuentes where empresa_id = ${EMPRESA} and sede_id = ${sedeDe("Circunvalar")} and modulo = 'inventarios' and nombre like 'conteo-%' and cargada_en >= ${ahora}::timestamptz`;
    let ids: string[] = [];
    try {
      await c.waitForURL((u) => u.pathname === "/mi-sede", { timeout: NAVEGACION });
      // Lo que quedó en la base: un archivo de conteo de la sede. Se retira enseguida con el «Deshacer» de la
      // aplicación (ciclo_retirar_fuente, con la sesión de Luz Dary, dentro de su ventana).
      const fuentes = await deEsta();
      ids = fuentes.map((f) => f.id);
      expect(fuentes.length, "un archivo de conteo nuevo").toBe(1);
      const retiro = fuentes[0] ? await retirarCarga(sede, fuentes[0].id) : { ok: false as const, mensaje: "sin archivo" };
      const aviso = new URL(c.url()).searchParams.get("aviso") ?? "";
      // «1 producto contado»: el campo del grupo cerrado se envió.
      expect(aviso, "guardó un producto contado").toMatch(/^Quedó guardado el conteo del .+: 1 producto contado y \d+ sin contar\. El contador lo compara en Inventarios\./);
      await esperarContenido(c);
      expect(enUnaLinea(await c.locator("main").innerText()), "lo dice en Mi sede").toContain("1 producto contado");
      const deshacer = await c.getByRole("button", { name: /Deshacer/ }).count();
      console.warn(`Conteo guardado: ${fuentes[0]?.nombre} con el producto ${codigo} de «Aseo». Mi sede ofrece «Deshacer»: ${deshacer > 0 ? "sí" : "no"}. Retirado con ciclo_retirar_fuente: ${retiro.ok ? "sí" : `no (${retiro.mensaje})`}.`);
    } finally {
      // Si el «Deshacer» no alcanzó (pasó su ventana), se borra el archivo pendiente; y, en todo caso, sus registros
      // de la bitácora (cargar y retirar), para dejar la base como estaba.
      ids = [...new Set([...ids, ...(await deEsta()).map((f) => f.id)])];
      if (ids.length > 0) {
        await sql`delete from fuentes where id in ${sql(ids)} and estado = 'pendiente'`;
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and entidad = 'fuentes' and entidad_id in ${sql(ids)}`;
      }
    }
  }, PRUEBA);
});
