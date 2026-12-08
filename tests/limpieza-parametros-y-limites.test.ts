// R54 · «Parámetros» y «Límites» en la limpieza visual (tasks/r54-limpieza-parametros-y-limites.md): una comprobación
// por cada fila de Parámetros (5) y de Límites (1) de docs/diseno/limpieza/04-nada-se-perdio.md, como la dueña y como
// el contador. Cada una dice si la fila queda a la vista, en el «?», plegada o en un panel, y que se alcanza en dos
// toques como máximo (regla 14).
// Sin JavaScript: el HTML del servidor, leído con tests/_navegador.ts y cargado en una página con JavaScript apagado,
// solo para buscar con selectores. El panel de un parámetro, de un módulo o de un tema de World Office se pide por
// dirección (?panel=…): el servidor lo pinta abierto solo entonces.
// Con Playwright: el buscador encuentra un parámetro que está en «Ver los fijos»; el botón abre el formulario; axe en 0
// en 390 y 1360 px con «Ver los fijos», un panel y el formulario abiertos, y sin desborde en 320 px.
// ESCRIBE EN LA BASE una sola vez: el contador agrega una tarifa de ICA de Manizales que rige desde el 1 de enero de
// 2099, para ver el aviso de siempre; al terminar, esa vigencia y su bitácora se borran directo en la base.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`), sobre la base sembrada o la del demo:
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/limpieza-parametros-y-limites.test.ts
// Sin URL_APP queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { limitesPara } from "../nucleo/limites";
import { esDecisionDeLaEmpresa } from "../nucleo/parametros";
import { Navegador, URL_APP } from "./_navegador";
import { EMPRESA } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1360, height: 900 };
const ESTRECHO = { width: 320, height: 720 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const CECILIA = "Cecilia Marulanda";
const HERNAN = "Hernán Ospina";
const FUENTE_DE_PRUEBA = "Acuerdo municipal de ejemplo R54, no el real";
const DESDE_DE_PRUEBA = "2099-01-01";
const SALARIO = "nomina.salario_minimo";

function toquesHasta(el: Element | null): number {
  if (!el) return 99;
  let n = 0;
  for (let p: Element | null = el; p; p = p.parentElement) {
    const padre = p.parentElement;
    if (padre && padre.tagName === "DETAILS" && !(padre as HTMLDetailsElement).open && p.tagName !== "SUMMARY") n += 1;
    if (p.tagName === "DIALOG" && !(p as HTMLDialogElement).open) n += 1;
  }
  return n;
}

const enUnaLinea = (t: string | null | undefined): string => (t ?? "").replace(/\s+/g, " ").trim();
const ayuda = (titulo: string): string => `details:has(> summary[aria-label="Qué es esto: ${titulo}"])`;
const panelDe = (clave: string): string => `?panel=${encodeURIComponent(clave)}`;

describe.skipIf(!activa)("Parámetros y Límites: las filas de «nada se perdió» (R54)", { timeout: PRUEBA }, () => {
  let navegador: Browser;
  let sql: Base;
  const contextos: BrowserContext[] = [];
  const sesiones = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  let navDuena: Navegador;
  let navContador: Navegador;
  let claves: string[] = [];
  let historiaSalario = 0;
  // El HTML del servidor, sin JavaScript.
  let paramDuena: Page;
  let paramContador: Page;
  let panelSalario: Page;
  let panelDecision: Page;
  let decisionDeMuestra = "";
  let limites: Page;
  let panelModulo: Page;
  let panelWo: Page;
  let escribio = false;

  async function cargarSinJavaScript(nav: Navegador, ruta: string): Promise<Page> {
    const { estado, html } = await nav.pedir(ruta);
    expect(estado, `${ruta} responde`).toBe(200);
    const contexto = await navegador.newContext({ javaScriptEnabled: false });
    contextos.push(contexto);
    const pagina = await contexto.newPage();
    await pagina.setContent(html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<link[^>]*>/g, ""), { waitUntil: "domcontentloaded" });
    return pagina;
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
  const texto = async (p: Page | Locator, selector: string): Promise<string> => enUnaLinea(await p.locator(selector).first().textContent().catch(() => ""));
  const cuenta = (p: Page | Locator, selector: string): Promise<number> => p.locator(selector).count();
  const abierto = (l: Locator): Promise<boolean> => l.first().evaluate((d) => (d as HTMLDetailsElement | HTMLDialogElement).open);

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    claves = (await sql<{ clave: string }[]>`select distinct clave from parametros where empresa_id = ${EMPRESA} order by clave`).map((f) => f.clave);
    const [h] = await sql<{ n: number }[]>`select count(*)::int as n from parametros where empresa_id = ${EMPRESA} and clave = ${SALARIO}`;
    historiaSalario = h?.n ?? 0;
    decisionDeMuestra = claves.find((c) => c === "cruce.tolerancia") ?? claves.find(esDecisionDeLaEmpresa) ?? "";

    navDuena = new Navegador();
    expect((await navDuena.ingresar(CECILIA)).destino, "la dueña entra").not.toMatch(/^\/ingreso/);
    navContador = new Navegador();
    expect((await navContador.ingresar(HERNAN)).destino, "el contador entra").not.toMatch(/^\/ingreso/);
    paramDuena = await cargarSinJavaScript(navDuena, "/parametros");
    paramContador = await cargarSinJavaScript(navContador, "/parametros");
    panelSalario = await cargarSinJavaScript(navContador, `/parametros${panelDe(`parametro-${SALARIO}`)}`);
    panelDecision = await cargarSinJavaScript(navDuena, `/parametros${panelDe(`parametro-${decisionDeMuestra}`)}`);
    limites = await cargarSinJavaScript(navDuena, "/limites");
    panelModulo = await cargarSinJavaScript(navDuena, `/limites${panelDe("modulo-compras")}`);
    panelWo = await cargarSinJavaScript(navDuena, `/limites${panelDe("wo-0")}`);
  }, 240_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    if (!sql) return;
    try {
      if (escribio) {
        // La vigencia de prueba no sirve a nadie: se borra directo en la base (la aplicación no deja borrar), con su bitácora.
        await sql`delete from parametros where empresa_id = ${EMPRESA} and fuente = ${FUENTE_DE_PRUEBA}`;
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and accion = 'parametro.agregar' and detalle->>'norma' = ${FUENTE_DE_PRUEBA}`;
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  // ---------- Parámetros: las cinco filas (HTML del servidor) ----------

  it("fila 1 · Párrafo de entrada: en el «?» junto a «Parámetros» (1 toque); ya no a la vista", async () => {
    for (const p of [paramDuena, paramContador]) {
      expect(await texto(p, "h1"), "el título").toMatch(/^Parámetros/);
      expect(await cuenta(p, ayuda("Parámetros")), "el «?» de Parámetros").toBe(1);
      expect(await abierto(p.locator(ayuda("Parámetros"))), "cerrado al llegar").toBe(false);
      const parrafo = p.locator(ayuda("Parámetros")).getByText(/Un valor no se edita: se agrega otro con su fecha de inicio/);
      expect(await parrafo.count(), "el párrafo dentro del «?»").toBe(1);
      expect(await parrafo.first().evaluate(toquesHasta), "un toque").toBe(1);
    }
  });

  it("fila 2 · «Ningún valor fue validado por un contador»: a la vista, en una franja, con su «?»", async () => {
    for (const p of [paramDuena, paramContador]) {
      const franja = p.locator("[data-franja='sin-validar']");
      expect(await franja.count(), "la franja").toBe(1);
      expect(enUnaLinea(await franja.locator("b, strong").first().textContent())).toBe("Ningún valor fue validado por un contador");
      expect(await toques(p, "[data-franja='sin-validar'] b"), "a la vista").toBe(0);
      expect(await franja.locator("details").count(), "solo el «?»: la franja no se pliega").toBe(1);
      expect(await toques(p, "[data-franja='sin-validar'] details > div"), "el porqué, en el «?»").toBe(1);
      expect(enUnaLinea(await franja.locator("details").textContent())).toContain("«Supuesto» quiere decir que es el valor de uso corriente o un ejemplo");
    }
  });

  it("fila 3 · El formulario: un solo botón arriba que abre el mismo formulario; «Cambiar una decisión» (dueña) y «Agregar un valor» (contador)", async () => {
    const boton = (p: Page) => p.locator("main button[aria-controls='agregar']");
    expect(enUnaLinea(await boton(paramDuena).textContent())).toBe("Cambiar una decisión");
    expect(enUnaLinea(await boton(paramContador).textContent())).toBe("Agregar un valor");
    for (const [p, quien] of [[paramDuena, "dueña"], [paramContador, "contador"]] as const) {
      expect(await cuenta(p, "main button[aria-controls='agregar']"), `un solo botón (${quien})`).toBe(1);
      const form = p.locator("dialog#agregar form");
      expect(await form.count(), `el formulario está en el panel (${quien})`).toBe(1);
      for (const campo of ["clave", "clave_nueva", "valor", "vigente_desde", "fuente", "estado"]) expect(await form.locator(`[name="${campo}"]`).count(), `${campo} (${quien})`).toBe(1);
      expect(await form.locator("button[type='submit']", { hasText: "Agregar la vigencia" }).count(), quien).toBe(1);
      expect(await toques(p, "dialog#agregar form"), `un toque (${quien})`).toBe(1);
    }
    // La dueña solo ve en la lista las decisiones de la empresa; el contador, todas.
    const opciones = async (p: Page) => (await p.locator("dialog#agregar select[name='clave'] option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))).filter(Boolean);
    const deLaDuena = await opciones(paramDuena);
    expect(deLaDuena.length).toBeGreaterThan(0);
    for (const c of deLaDuena) expect(esDecisionDeLaEmpresa(c), c).toBe(true);
    expect(deLaDuena).not.toContain(SALARIO);
    expect((await opciones(paramContador)).sort()).toEqual([...claves].sort());
    expect(enUnaLinea(await paramDuena.locator("dialog#agregar h2").first().textContent())).toContain("Cambiar una decisión de la empresa");
    expect(enUnaLinea(await paramContador.locator("dialog#agregar h2").first().textContent())).toContain("Agregar un valor con fecha de inicio");
  });

  it("fila 4 · Las tablas: buscador y grupos; las decisiones a la vista, nómina, impuestos y cuentas en «Ver los fijos»; una fila por parámetro", async () => {
    for (const p of [paramDuena, paramContador]) {
      expect(await cuenta(p, "input[type='search'][aria-label='Buscar un parámetro']"), "el buscador").toBe(1);
      expect(await toques(p, "[data-zona='decisiones'] h2"), "«Decisiones de la empresa» a la vista").toBe(0);
      expect(await texto(p, "[data-zona='decisiones'] h2")).toMatch(/^Decisiones de la empresa \d+$/);
      const fijos = p.locator("details[data-zona='fijos']");
      expect(await fijos.count()).toBe(1);
      expect(enUnaLinea(await fijos.locator(":scope > summary").textContent())).toMatch(/^Ver los fijos \d+$/);
      expect(await abierto(fijos), "«Ver los fijos» llega cerrado").toBe(false);
      const gruposFijos = await fijos.locator("details[data-grupo]").evaluateAll((ds) => ds.map((d) => d.getAttribute("data-grupo")));
      expect(gruposFijos).toEqual(["Nómina", "Impuestos y retenciones", "Cuentas contables"]);
      // Una fila por parámetro: cada clave, una vez, y ninguna tabla.
      const filas = await p.locator("li[data-parametro]").evaluateAll((ls) => ls.map((l) => l.getAttribute("data-parametro") ?? ""));
      expect([...filas].sort()).toEqual([...claves].sort());
      expect(await cuenta(p, "main table"), "ya no hay tablas").toBe(0);
      // Cada fila: nombre y valor que rige hoy; lo técnico ya no está en la fila.
      const salario = p.locator(`li[data-parametro='${SALARIO}']`);
      expect(enUnaLinea(await salario.textContent())).toMatch(/^Salario mínimo mensual \$ [\d.]+$/);
      expect(await toques(p, `li[data-parametro='${SALARIO}'] a`), "un fijo, a dos toques (Ver los fijos y su grupo)").toBe(2);
      // Las decisiones se ven en sus grupos, plegados, a un toque.
      const decision = p.locator(`[data-zona='decisiones'] li[data-parametro='${decisionDeMuestra}'] a`);
      expect(await decision.count(), decisionDeMuestra).toBe(1);
      expect(await decision.evaluate(toquesHasta)).toBe(1);
    }
  });

  it("fila 5 · Nombre técnico, fecha, «Rige hoy», fuente, estado y valores anteriores: en el panel de cada parámetro (por dirección)", async () => {
    const enlace = paramContador.locator(`li[data-parametro='${SALARIO}'] a`);
    expect(await enlace.getAttribute("href")).toBe(`/parametros${panelDe(`parametro-${SALARIO}`)}`);
    // Sin ?panel, ningún panel de parámetro llega en la página.
    expect(await cuenta(paramContador, "dialog#parametro"), "sin panel de entrada").toBe(0);
    const panel = panelSalario.locator("dialog#parametro");
    expect(await abierto(panel), "llega abierto").toBe(true);
    // Detrás del panel, la fila se ve: «Ver los fijos» y su grupo llegan abiertos (al cerrar, el foco vuelve a ella).
    expect(await toques(panelSalario, `li[data-parametro='${SALARIO}'] a`)).toBe(0);
    // innerText: cada dato y su etiqueta son elementos de bloque (dt, dd), y así quedan separados.
    const t = enUnaLinea(await panel.innerText());
    expect(t).toContain("Salario mínimo mensual");
    expect(t).toContain(`Nombre técnico: ${SALARIO}`);
    expect(t).toMatch(/Rige desde \d{1,2} de [a-z]+ de \d{4}/);
    expect(t).toContain("Rige hoy");
    expect(t).toMatch(/Fuente .{5,}/);
    expect(t).toMatch(/Estado (Supuesto|Verificado)/);
    expect(t).toContain("Es fijo: lo pone la norma");
    if (historiaSalario > 1) {
      const otros = panel.locator("details[data-otros-valores]");
      expect(enUnaLinea(await otros.locator("summary").textContent())).toBe(`Otros valores (${historiaSalario - 1})`);
      expect(await otros.locator("li").count()).toBe(historiaSalario - 1);
    }
    // El contador agrega desde el panel; a la dueña, un fijo no le ofrece cambiarlo, una decisión sí.
    expect(await panelSalario.locator("dialog#parametro a[href*='panel=agregar']").count()).toBe(1);
    const duenaFijo = await cargarSinJavaScript(navDuena, `/parametros${panelDe(`parametro-${SALARIO}`)}`);
    expect(await duenaFijo.locator("dialog#parametro a[href*='panel=agregar']").count(), "la dueña no cambia un fijo").toBe(0);
    expect(enUnaLinea(await panelDecision.locator("dialog#parametro").textContent())).toContain("Tú o el contador, con un valor nuevo y su fecha de inicio.");
    const cambiar = panelDecision.locator("dialog#parametro a[href*='panel=agregar']");
    expect(enUnaLinea(await cambiar.textContent())).toBe("Cambiar este valor");
    // «Cambiar este valor» abre el formulario con el parámetro ya elegido.
    const conClave = await cargarSinJavaScript(navDuena, (await cambiar.getAttribute("href")) ?? "");
    expect(await abierto(conClave.locator("dialog#agregar"))).toBe(true);
    expect(await conClave.locator("dialog#agregar select[name='clave']").inputValue()).toBe(decisionDeMuestra);
  });

  it("agregar una tarifa da el mismo aviso que antes de R54, y el valor anterior queda en su panel", async () => {
    escribio = true;
    const r = await navContador.oprimir("/parametros", "Agregar la vigencia", [["clave", "ica.tarifa.17001"], ["valor", "0.0095"], ["vigente_desde", DESDE_DE_PRUEBA], ["fuente", FUENTE_DE_PRUEBA], ["estado", "supuesto"]]);
    expect(r.parametros.get("error")).toBeNull();
    expect(r.parametros.get("aviso")).toBe("Tarifa de ICA del municipio 17001: 0.0095 (0,95 %) rige para los documentos fechados desde el 1 de enero de 2099. Los documentos anteriores no cambian, y el valor anterior sigue en la lista. Quedó en la bitácora.");
    const panel = await cargarSinJavaScript(navContador, `/parametros${panelDe("parametro-ica.tarifa.17001")}`);
    const t = enUnaLinea(await panel.locator("dialog#parametro").textContent());
    expect(t).toContain("Regirá desde el 1 de enero de 2099");
    expect(t).toContain("Rige hoy");
 
    // Un valor mal escrito vuelve con el error dentro del formulario, abierto.
    const malo = await navContador.oprimir("/parametros", "Agregar la vigencia", [["clave", "ica.tarifa.17001"], ["valor", "9 por mil"], ["vigente_desde", DESDE_DE_PRUEBA], ["fuente", FUENTE_DE_PRUEBA], ["estado", "supuesto"]]);
    const error = malo.parametros.get("error") ?? "";
    expect(error).toContain("decimal");
    const conError = await cargarSinJavaScript(navContador, `/parametros?error=${encodeURIComponent(error)}`);
    expect(await abierto(conError.locator("dialog#agregar"))).toBe(true);
    expect(enUnaLinea(await conError.locator("dialog#agregar").textContent())).toContain(error);
  });

  // ---------- Límites: la fila (HTML del servidor) ----------

  it("Límites · cuatro bloques plegados con su conteo; módulos y temas de World Office abren su panel; los textos son los del código", async () => {
    const l = limitesPara("dueno");
    const bloques = limites.locator("details[data-limites]");
    expect(await bloques.evaluateAll((ds) => ds.map((d) => d.getAttribute("data-limites")))).toEqual(["fuera", "modulos", "world-office", "supuestos"]);
    for (const d of await bloques.all()) expect(await abierto(d), "plegado").toBe(false);
    // innerText: el título y el resumen son dos elementos de bloque (sin hojas de estilo), y así quedan separados.
    const resumen = async (clave: string) => enUnaLinea(await limites.locator(`details[data-limites='${clave}'] > summary`).innerText());
    expect(await resumen("fuera")).toBe(`Lo que no entra ${l.fueraDelCierre.length} cosas`);
    expect(await resumen("modulos")).toBe(`Por módulo ${l.modulos.length} módulos`);
    expect(await resumen("world-office")).toMatch(/^Qué sabemos de World Office \d+ verificados · \d+ sin verificar$/);
    expect(await resumen("supuestos")).toBe(`Supuestos abiertos ${l.supuestos.length} por confirmar`);
    // «Lo que no entra» y «Supuestos abiertos», enteros y a un toque.
    for (const t of [...l.fueraDelCierre, ...l.supuestos]) {
      const el = limites.locator("details[data-limites] li").filter({ hasText: t.slice(0, 60) });
      expect(await el.count(), t).toBeGreaterThan(0);
      expect(enUnaLinea(await el.first().textContent())).toBe(enUnaLinea(t));
      expect(await el.first().evaluate(toquesHasta)).toBe(1);
    }
    // Cada módulo, una fila que abre su panel (dos toques: el bloque y la fila).
    const modulos = limites.locator("details[data-limites='modulos'] a[data-panel-abre]");
    expect(await modulos.count()).toBe(l.modulos.length);
    expect(await modulos.first().getAttribute("href")).toBe(`/limites${panelDe(`modulo-${l.modulos[0]?.modulo}`)}`);
    expect(await cuenta(limites, "dialog#limite"), "sin panel de entrada").toBe(0);
    const compras = l.modulos.find((m) => m.modulo === "compras");
    const panel = panelModulo.locator("dialog#limite");
    expect(await abierto(panel)).toBe(true);
    expect(await abierto(panelModulo.locator("details[data-limites='modulos']")), "el bloque del módulo, abierto detrás").toBe(true);
    const t = enUnaLinea(await panel.textContent());
    expect(t).toContain("Sí hace");
    expect(t).toContain("No hace");
    for (const linea of [...(compras?.siHace ?? []), ...(compras?.noHace ?? [])]) expect(t).toContain(enUnaLinea(linea));
    // Cada tema de World Office, su fila con el estado y su panel.
    expect(await cuenta(limites, "details[data-limites='world-office'] a[data-panel-abre]")).toBe(l.worldOffice.length);
    const tema = l.worldOffice[0];
    const tw = enUnaLinea(await panelWo.locator("dialog#limite").textContent());
    expect(tw).toContain(enUnaLinea(tema?.tema));
    expect(tw).toContain(enUnaLinea(tema?.loQueSabemos));
    expect(tw).toContain(tema?.estado ?? "?");
  });

  // ---------- Con JavaScript ----------

  it("el buscador encuentra un parámetro que está en «Ver los fijos» (ICA), y borrar la búsqueda lo deja como estaba", async () => {
    const p = await como(CECILIA, TELEFONO);
    await ir(p, "/parametros");
    const fila = p.locator("li[data-parametro='ica.tarifa.17001']");
    expect(await fila.isVisible()).toBe(false);
    const buscar = p.getByRole("searchbox", { name: "Buscar un parámetro" });
    await buscar.fill("ICA");
    await expect.poll(() => fila.isVisible()).toBe(true);
    expect(await p.locator("li[data-parametro='cruce.tolerancia']").isVisible(), "lo que no coincide se esconde").toBe(false);
    await buscar.fill("zzzz no existe");
    await expect.poll(() => p.getByText("Ningún parámetro se llama así.").isVisible()).toBe(true);
    await buscar.fill("");
    await expect.poll(() => abierto(p.locator("details[data-zona='fijos']"))).toBe(false);
    expect(await p.getByText("Ningún parámetro se llama así.").isVisible()).toBe(false);
  }, PRUEBA);

  it("el botón abre el formulario en un panel, Escape lo cierra y el foco vuelve al botón", async () => {
    const p = await como(CECILIA, TELEFONO);
    await ir(p, "/parametros");
    await p.getByRole("button", { name: "Cambiar una decisión" }).click();
    await expect.poll(() => abierto(p.locator("dialog#agregar"))).toBe(true);
    await p.keyboard.press("Escape");
    await expect.poll(() => abierto(p.locator("dialog#agregar"))).toBe(false);
    expect(await p.evaluate(() => document.activeElement?.textContent?.trim())).toBe("Cambiar una decisión");
  }, PRUEBA);

  it.each([TELEFONO, ESCRITORIO])("axe en 0 a $width px: Parámetros con «Ver los fijos», un panel y el formulario abiertos, y Límites con un bloque y un panel", async (vista) => {
    const revisar = async (p: Page, que: string) => {
      const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), que).toEqual([]);
    };
    for (const quien of [CECILIA, HERNAN]) {
      const p = await como(quien, vista);
      await ir(p, "/parametros");
      await revisar(p, `${quien}: Parámetros`);
      await p.locator("details[data-zona='fijos'] > summary").click();
      await p.locator("details[data-grupo='Nómina'] > summary").click();
      await revisar(p, `${quien}: Ver los fijos`);
      await ir(p, `/parametros${panelDe(`parametro-${SALARIO}`)}`);
      await expect.poll(() => abierto(p.locator("dialog#parametro"))).toBe(true);
      await revisar(p, `${quien}: el panel del parámetro`);
      await ir(p, "/parametros?panel=agregar");
      await expect.poll(() => abierto(p.locator("dialog#agregar"))).toBe(true);
      await revisar(p, `${quien}: el formulario`);
    }
    const p = await como(CECILIA, vista);
    await ir(p, "/limites");
    await revisar(p, "Límites");
    await p.locator("details[data-limites='modulos'] > summary").click();
    await revisar(p, "Límites, Por módulo abierto");
    await ir(p, `/limites${panelDe("modulo-nomina")}`);
    await expect.poll(() => abierto(p.locator("dialog#limite"))).toBe(true);
    await revisar(p, "Límites, el panel de Nómina");
  }, PRUEBA);

  it("sin desborde a 320 px: Parámetros (con los fijos abiertos) y Límites (con sus bloques abiertos)", async () => {
    const p = await como(HERNAN, ESTRECHO);
    const desborda = () => p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    await ir(p, "/parametros");
    await p.locator("details[data-zona='fijos'] > summary").click();
    for (const g of await p.locator("details[data-grupo] > summary").all()) await g.click();
    expect(await desborda(), "Parámetros").toBe(false);
    await ir(p, "/limites");
    for (const s of await p.locator("details[data-limites] > summary").all()) await s.click();
    expect(await desborda(), "Límites").toBe(false);
  }, PRUEBA);
});
