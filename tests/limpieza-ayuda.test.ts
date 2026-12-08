// R62 · Ayuda, «Tu manual», Novedades y Pregunta en la limpieza visual (A242) (docs/limpieza.md; maqueta aprobada):
// una comprobación por cada fila de Ayuda de docs/diseno/limpieza/04-nada-se-perdio.md (siete, para los cuatro roles):
// el párrafo de entrada en el «?» junto a «Ayuda»; «Tu manual» y «Lo que la plataforma no hace» a la vista, arriba; los
// tres momentos de la dueña en tres filas con «Ir a…»; «Tu trabajo» en cuatro filas con su número (= filasDeTuTrabajo),
// cada una con su panel (también por ?panel=cada-dia); «Volver a ver mis primeros pasos» en el panel de «La primera
// vez»; «Quién hace qué» con lo de quien mira en «Sí» o «No» (= loQuePuedeElRol) y «Ver los cuatro roles» que abre la
// tabla (= QUIEN_HACE_QUE); el camino, lo que le llega, las 15 palabras, a quién acudir y ten presente, una fila cada
// uno con su panel (= filasDeComoFunciona). «Tu manual»: seis bloques plegados (= partesDelManual), «Imprimir o guardar
// como PDF» arriba, todo a la vista al imprimir y sin el menú; el aviso con su primera frase a la vista. Novedades:
// «Aquí no ves salarios» en el «?», el plazo corto (= plazoCorto), ningún salario, el formulario sin JavaScript,
// «¿De día o de noche?» solo cuando aplica, la etiqueta de «cuánto» (= etiquetaDeCuanto), «Lo que reportaste» plegado y
// «El contador te preguntó» arriba (= preguntasDelContador). Pregunta: conversación, respuesta y botón, igual.
// Regla de alcance: cada cosa a la vista o a un toque, nunca más de dos (toquesHasta, como A238 y A240).
// Sin JavaScript: el HTML del servidor cargado en una página con JavaScript apagado (como A236, A238 y A240).
// Con Playwright: axe en 0 (serias y críticas) en 390 y 1360 px, con todo cerrado y con un panel abierto; sin desborde
// en 320 px; /muestra-limpieza ya no está (404). Las palabras a la vista en 390 px se miden y se informan.
// NO ESCRIBE EN LA BASE: entra, pide páginas y lee con la sesión de Luz Dary lo mismo que lee Novedades. No envía
// ningún formulario.
// Los datos salen de la base en cada corrida: sirve sobre la base sembrada o la del demo (`pnpm demo`); lo que falta
// (una novedad con pregunta, una pregunta sobre un documento) se salta con su mensaje. Corre con la aplicación
// levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/limpieza-ayuda.test.ts
// Sin URL_APP o sin ENTORNO=pruebas queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { NO_ENCONTRADA } from "../nucleo/no-encontrada";
import { arbolDelDom, FILAS_DEL_PRODUCTO } from "../scripts/_arbol-del-dom";
import { AYUDA, ESTADOS_EN_PALABRAS, MANUAL } from "../nucleo/ayuda";
import { etiquetaDeCuanto, filasDeComoFunciona, filasDeTuTrabajo, loQuePuedeElRol, partesDelManual, plazoCorto, preguntasDelContador } from "../nucleo/ayuda-limpia";
import { plazoDeNovedades, TIPOS_DE_NOVEDAD } from "../nucleo/mi-sede";
import type { Rol } from "../nucleo/permisos";
import { ANTES_DEL_PRIMER_BOTON, medirArbol, revisarPresupuesto } from "../nucleo/presupuesto-de-palabras";
import { CAMINO_DE_UN_DOCUMENTO, LO_QUE_LE_LLEGA, QUIEN_HACE_QUE, ROLES_EN_LA_TABLA } from "../nucleo/quien-hace-que";
import { hoy } from "../nucleo/tiempo";
import { desescapar, Navegador, URL_APP, visible } from "./_navegador";
import { entrar, PERSONAS, sedeDe } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1360, height: 900 };
const ESTRECHO = { width: 320, height: 720 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const ROLES: Rol[] = ["dueno", "contador", "auxiliar", "colaborador"];
const CORREO: Record<Rol, string> = { dueno: PERSONAS.duena, contador: PERSONAS.contador, auxiliar: PERSONAS.auxiliar, colaborador: PERSONAS.circunvalar };
const NOMBRE: Record<Rol, string> = { dueno: "la dueña", contador: "el contador", auxiliar: "la auxiliar", colaborador: "Luz Dary" };
const NOVEDADES = "/mi-sede/novedades";
const IMPRIMIR = "Imprimir o guardar como PDF";

// Cuántos toques hacen falta para ver un elemento: uno por cada <details> cerrado (salvo su <summary>) y cada <dialog>
// cerrado que lo contienen (como A236, A238 y A240).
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
// El comienzo de un texto largo (para getByText, que busca el elemento más pequeño que lo contiene): hasta 50 letras,
// cortado en una palabra entera.
const comienzo = (t: string): string => {
  const limpio = enUnaLinea(t);
  if (limpio.length <= 50) return limpio;
  const corte = limpio.slice(0, 50);
  return corte.slice(0, corte.lastIndexOf(" ")).trim();
};
const conNumero = (texto: string, n: number): boolean => new RegExp(`(^|\\D)${n}(\\D|$)`).test(texto);

// El texto de un elemento sin lo que lleva dentro un «?» (details[data-capa]): el h1 «Ayuda» lleva su «?» al lado.
const textoSinCapas = (e: Element): string => {
  const copia = e.cloneNode(true) as Element;
  for (const d of copia.querySelectorAll("details[data-capa]")) d.remove();
  return (copia.textContent ?? "").replace(/\s+/g, " ").trim();
};

type Formulario = { atributos: string; cuerpo: string; ocultos: Map<string, string>; campos: string[] };
// El formulario que Navegador.oprimir encontraría (la misma búsqueda), con sus campos ocultos y los nombres de todos
// sus campos (como A240).
function formularioDe(html: string, texto: string, contiene = ""): Formulario | null {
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
// Los toques hasta cada elemento que encuentra un localizador.
async function toquesDeTodos(l: Locator): Promise<number[]> {
  const n = await l.count();
  const toques: number[] = [];
  for (let i = 0; i < n; i += 1) toques.push(await l.nth(i).evaluate(toquesHasta));
  return toques;
}
const esAccionDeServidor = (f: { ocultos: Map<string, string> }): boolean => [...f.ocultos.keys()].some((k) => k.startsWith("$ACTION"));

type Novedad = { id: string; empleado: string; tipo: string; estado: string; pregunta: string | null };

describe.skipIf(!activa)("Ayuda, «Tu manual», Novedades y Pregunta: las filas de «nada se perdió» (R62, A242)", { timeout: PRUEBA }, () => {
  let navegador: Browser;
  let sede: SupabaseClient;
  const contextos: BrowserContext[] = [];
  const sesiones = new Map<Rol, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  const navs = new Map<Rol, Navegador>();
  const paginas = new Map<string, Page>();

  async function navDe(rol: Rol): Promise<Navegador> {
    const guardado = navs.get(rol);
    if (guardado) return guardado;
    const nav = new Navegador();
    expect((await nav.ingresar(CORREO[rol])).destino, `${NOMBRE[rol]} entra`).not.toMatch(/^\/ingreso/);
    navs.set(rol, nav);
    return nav;
  }

  async function htmlDe(rol: Rol, ruta: string): Promise<string> {
    const { estado, html } = await (await navDe(rol)).pedir(ruta);
    expect(estado, `${ruta} responde a ${NOMBRE[rol]}`).toBe(200);
    return html;
  }

  // El HTML del servidor en una página con JavaScript apagado (como A236, A238 y A240).
  async function html(rol: Rol, ruta: string): Promise<Page> {
    const llave = `${rol}:${ruta}`;
    const guardada = paginas.get(llave);
    if (guardada) return guardada;
    const crudo = await htmlDe(rol, ruta);
    const contexto = await navegador.newContext({ javaScriptEnabled: false, viewport: TELEFONO });
    contextos.push(contexto);
    const p = await contexto.newPage();
    await p.setContent(crudo.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<link[^>]*>/g, ""), { waitUntil: "domcontentloaded" });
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

  async function como(rol: Rol, vista: { width: number; height: number }): Promise<Page> {
    let sesion = sesiones.get(rol);
    if (!sesion) {
      const c = await navegador.newContext({ viewport: ESCRITORIO, locale: "es-CO" });
      contextos.push(c);
      const p = await c.newPage();
      await ir(p, "/ingreso");
      await p.getByLabel("Correo").fill(correoDe(CORREO[rol]));
      await p.getByLabel("Contraseña", { exact: true }).fill(contrasenaDePrueba());
      await p.getByRole("button", { name: "Ingresar", exact: true }).click();
      await p.waitForURL((url) => !url.pathname.startsWith("/ingreso"), { timeout: NAVEGACION });
      await esperarContenido(p);
      sesion = await c.storageState();
      sesiones.set(rol, sesion);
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

  async function revisarAxe(p: Page, que: string): Promise<void> {
    const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    const leves = r.violations.filter((v) => v.impact !== "serious" && v.impact !== "critical");
    if (leves.length > 0) console.warn(`${que}: axe, menores: ${leves.map((v) => `${v.id} (${v.nodes.length})`).join(", ")}`);
    expect.soft(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} «${enUnaLinea(n.html).slice(0, 120)}»`).join(", ")}`), que).toEqual([]);
  }

  const desborda = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  const quienSeSale = (p: Page) => p.evaluate(() => {
    const ancho = document.documentElement.clientWidth;
    const plegado = (e: Element): boolean => { const d = e.closest("details:not([open])"); return d !== null && e.closest("summary")?.parentElement !== d; };
    const sale = (e: Element | null): boolean => e !== null && e.getBoundingClientRect().right > ancho + 0.5 && !plegado(e);
    const fuera = [...document.querySelectorAll("body *")].filter((e) => sale(e) && !sale(e.parentElement));
    return `${document.documentElement.scrollWidth} > ${ancho}: ${fuera.slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${String(e.getAttribute("class") ?? "").slice(0, 50)} (${Math.round(e.getBoundingClientRect().right)} px)`).join(" | ")}`;
  });

  // Lo que lee Novedades, con la sesión de Luz Dary (la misma consulta de la página; solo lectura).
  let lecturaDeNovedades: { reportadas: Novedad[]; nombreDe: Map<string, string> } | null = null;
  async function loQueLeeNovedades(): Promise<NonNullable<typeof lecturaDeNovedades>> {
    if (lecturaDeNovedades) return lecturaDeNovedades;
    const fecha = hoy();
    const desde = new Date(Date.parse(`${fecha}T00:00:00Z`) - 60 * 86_400_000).toISOString().slice(0, 10);
    const [{ data: empleados, error: e1 }, { data: novedades, error: e2 }] = await Promise.all([
      sede.rpc("empleados_de_mi_sede"),
      sede.from("novedades_nomina").select("id, empleado, tipo, estado, pregunta").eq("sede_id", sedeDe("Circunvalar")).gte("fecha", desde).order("reportada_en", { ascending: false }).limit(100),
    ]);
    if (e1 || e2) throw new Error(`No se pudo leer lo de Novedades (${e1?.code ?? e2?.code ?? ""})`);
    const lista = (empleados ?? []) as { identificacion: string; nombre: string }[];
    lecturaDeNovedades = { reportadas: (novedades ?? []) as Novedad[], nombreDe: new Map(lista.map((x) => [x.identificacion, x.nombre])) };
    return lecturaDeNovedades;
  }

  // La pregunta sobre un documento que le llegó a Luz Dary: el enlace «Responder» de «Te falta hoy» en /mi-sede.
  let rutaDePregunta: string | null | undefined;
  async function laPregunta(): Promise<string | null> {
    if (rutaDePregunta !== undefined) return rutaDePregunta;
    const ruta = /href="(\/mi-sede\/pregunta\?[^"]*)"/.exec(await htmlDe("colaborador", "/mi-sede"))?.[1];
    rutaDePregunta = ruta ? desescapar(ruta) : null;
    return rutaDePregunta;
  }

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    navegador = await chromium.launch();
    sede = await entrar("circunvalar");
  }, 240_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
  }, 120_000);

  // ---------- /ayuda: una comprobación por fila de «nada se perdió» ----------

  it("1 · Ayuda, párrafo de entrada → en el «?» junto a «Ayuda», a un toque (los cuatro roles)", async () => {
    for (const rol of ROLES) {
      const p = await html(rol, "/ayuda");
      const h1 = p.locator("main h1");
      expect.soft(await h1.count(), `${rol}: un h1`).toBe(1);
      if ((await h1.count()) === 0) continue;
      expect.soft(await h1.first().evaluate(textoSinCapas), `${rol}: el título`).toBe("Ayuda");
      const q = p.locator(`main ${ayuda("Para qué es esta ayuda")}`);
      expect.soft(await q.count(), `${rol}: el «?»`).toBe(1);
      if ((await q.count()) === 0) continue;
      expect.soft(await q.evaluate((s) => {
        const h = document.querySelector("main h1");
        return !!h && (h.contains(s) || !!h.parentElement?.contains(s));
      }), `${rol}: junto al h1`).toBe(true);
      expect.soft(enUnaLinea(await q.locator("xpath=..").textContent()), `${rol}: con el párrafo de entrada`).toContain(enUnaLinea(AYUDA[rol].paraQue));
      const parrafos = p.locator("main").getByText(comienzo(AYUDA[rol].paraQue));
      const toques = await toquesDeTodos(parrafos);
      expect.soft(toques.length, `${rol}: el párrafo está`).toBeGreaterThan(0);
      expect.soft(toques.every((t) => t >= 1), `${rol}: el párrafo no está a la vista sin tocar (${toques.join(", ")})`).toBe(true);
    }
  }, PRUEBA);

  it("2 · «Tu manual» y «Lo que la plataforma no hace» → a la vista, arriba (los cuatro roles)", async () => {
    for (const rol of ROLES) {
      const p = await html(rol, "/ayuda");
      for (const [href, texto] of [["/ayuda/manual", "Tu manual"], ["/limites", "Lo que la plataforma no hace"]] as const) {
        const enlace = p.locator(`main a[href="${href}"]`, { hasText: texto });
        expect.soft(await enlace.count(), `${rol}: «${texto}»`).toBeGreaterThan(0);
        if ((await enlace.count()) === 0) continue;
        expect.soft(await textoDe(enlace), `${rol}: el texto de «${texto}»`).toBe(texto);
        expect.soft(await enlace.first().evaluate(toquesHasta), `${rol}: «${texto}» a la vista`).toBe(0);
        // Arriba: antes de «Tu trabajo».
        expect.soft(await enlace.first().evaluate((a) => {
          const h2 = [...document.querySelectorAll("main h2")].find((h) => (h.textContent ?? "").trim() === "Tu trabajo");
          return !!h2 && !!(a.compareDocumentPosition(h2) & Node.DOCUMENT_POSITION_FOLLOWING);
        }), `${rol}: «${texto}» antes de «Tu trabajo»`).toBe(true);
      }
    }
  }, PRUEBA);

  it("3 · Dueña: tres momentos con «Ir a…» → tres filas en ul[data-momentos]; los otros roles no la tienen", async () => {
    const momentos = AYUDA.dueno.momentos ?? [];
    expect(momentos.length, "la dueña tiene tres momentos").toBe(3);
    const p = await html("dueno", "/ayuda");
    const lista = p.locator("main ul[data-momentos]");
    expect(await lista.count(), "la lista").toBe(1);
    const filas = lista.locator(":scope > li");
    expect(await filas.count(), "tres filas").toBe(3);
    for (const [i, m] of momentos.entries()) {
      const enlace = filas.nth(i).locator(`a[href="${m.ruta ?? ""}"]`);
      expect.soft(await enlace.count(), `fila ${i + 1}: el enlace a ${m.ruta ?? ""}`).toBe(1);
      const texto = await textoDe(enlace);
      expect.soft(texto, `fila ${i + 1}: el título`).toContain(m.titulo);
      expect.soft(texto, `fila ${i + 1}: «Ir a ${m.pantalla ?? ""}»`).toContain(`Ir a ${m.pantalla ?? ""}`);
      if (await enlace.count()) expect.soft(await enlace.first().evaluate(toquesHasta), `fila ${i + 1}: a la vista`).toBe(0);
    }
    for (const rol of ["contador", "auxiliar", "colaborador"] as const) {
      expect.soft(await (await html(rol, "/ayuda")).locator("main ul[data-momentos]").count(), `${rol}: sin momentos`).toBe(0);
    }
  }, PRUEBA);

  it("4 · «La primera vez», «Cada día», «Cada semana», «En cada cierre de mes» → cuatro filas con su número (= filasDeTuTrabajo), cada una con su panel; también por ?panel=cada-dia", async () => {
    for (const rol of ROLES) {
      const filas = filasDeTuTrabajo(AYUDA[rol]);
      const p = await html(rol, "/ayuda");
      expect.soft(await p.locator("main h2", { hasText: /^\s*Tu trabajo\s*$/ }).count(), `${rol}: «Tu trabajo»`).toBe(1);
      for (const f of filas) {
        const boton = p.locator(`main button[aria-controls="${f.clave}"]`);
        expect.soft(await boton.count(), `${rol}: la fila «${f.titulo}»`).toBe(1);
        if ((await boton.count()) === 0) continue;
        const texto = await textoDe(boton);
        expect.soft(texto, `${rol}: «${f.titulo}», su título`).toContain(f.titulo);
        expect.soft(conNumero(texto, f.cuenta), `${rol}: «${f.titulo}» con ${f.cuenta} («${texto}»)`).toBe(true);
        expect.soft(await boton.first().evaluate(toquesHasta), `${rol}: «${f.titulo}» a la vista`).toBe(0);
        const panel = p.locator(`dialog#${f.clave}`);
        expect.soft(await panel.count(), `${rol}: el panel #${f.clave}`).toBe(1);
        if ((await panel.count()) === 0) continue;
        expect.soft(await panel.evaluate(toquesHasta), `${rol}: el panel, a un toque`).toBe(1);
        const contenido = enUnaLinea(await panel.textContent());
        for (const paso of f.pasos) expect.soft(contenido, `${rol}: «${f.titulo}» trae «${comienzo(paso.que)}…»`).toContain(enUnaLinea(paso.que));
      }
      // Con JavaScript: cada fila abre su panel con sus pasos.
      const c = await como(rol, TELEFONO);
      await ir(c, "/ayuda");
      for (const f of filas) {
        const boton = c.locator(`main button[aria-controls="${f.clave}"]`);
        if ((await boton.count()) === 0) {
          expect.soft(false, `${rol}: sin la fila «${f.titulo}» con JavaScript`).toBe(true);
          continue;
        }
        await boton.first().click();
        const panel = c.locator(`dialog#${f.clave}`);
        await expect.poll(() => abierto(panel), { timeout: 10_000, message: `${rol}: «${f.titulo}» abre su panel` }).toBe(true);
        const contenido = enUnaLinea(await panel.first().innerText());
        for (const paso of f.pasos) expect.soft(contenido, `${rol}: «${f.titulo}» abierto, «${comienzo(paso.que)}…»`).toContain(enUnaLinea(paso.que));
        await c.keyboard.press("Escape");
        await expect.poll(() => abierto(panel), { timeout: 10_000, message: `${rol}: Escape cierra «${f.titulo}»` }).toBe(false);
      }
      // Por dirección.
      await ir(c, "/ayuda?panel=cada-dia");
      await expect.poll(() => c.locator("dialog#cada-dia").count().then(async (n) => n > 0 && c.locator("dialog#cada-dia").first().evaluate((d) => d.hasAttribute("open"))), { timeout: 30_000, message: `${rol}: /ayuda?panel=cada-dia llega con el panel abierto` }).toBe(true);
    }
  }, PRUEBA);

  it("5 · «Volver a ver mis primeros pasos» → en un formulario dentro del panel de «La primera vez», solo ahí, a un toque", async () => {
    for (const rol of ROLES) {
      const p = await html(rol, "/ayuda");
      const botones = p.locator("button", { hasText: "Volver a ver mis primeros pasos" });
      expect.soft(await botones.count(), `${rol}: un solo botón`).toBe(1);
      if ((await botones.count()) === 0) continue;
      expect.soft(await botones.first().evaluate((b) => b.closest("dialog")?.id ?? ""), `${rol}: en el panel de «La primera vez»`).toBe("primera-vez");
      expect.soft(await botones.first().evaluate((b) => b.closest("form") !== null), `${rol}: dentro de un formulario`).toBe(true);
      expect.soft(await botones.first().evaluate(toquesHasta), `${rol}: a un toque`).toBe(1);
    }
  }, PRUEBA);

  it("6 · «Quién hace qué» → panel con lo de quien mira en «Sí» o «No» (= loQuePuedeElRol); «Ver los cuatro roles» abre la tabla (= QUIEN_HACE_QUE), a dos toques", async () => {
    for (const rol of ROLES) {
      const p = await html(rol, "/ayuda");
      expect.soft(await p.locator("main h2", { hasText: /^\s*Cómo funciona\s*$/ }).count(), `${rol}: «Cómo funciona»`).toBe(1);
      const fila = filasDeComoFunciona(AYUDA[rol]).find((f) => f.clave === "quien-hace-que");
      const boton = p.locator('main button[aria-controls="quien-hace-que"]');
      expect.soft(await boton.count(), `${rol}: la fila «Quién hace qué»`).toBe(1);
      if (await boton.count()) {
        const texto = await textoDe(boton);
        expect.soft(texto, `${rol}: su título`).toContain("Quién hace qué");
        expect.soft(conNumero(texto, fila?.cuenta ?? 16), `${rol}: con ${fila?.cuenta ?? 16} («${texto}»)`).toBe(true);
        expect.soft(await boton.first().evaluate(toquesHasta), `${rol}: la fila a la vista`).toBe(0);
      }
      const panel = p.locator("dialog#quien-hace-que");
      expect.soft(await panel.count(), `${rol}: el panel`).toBe(1);
      if ((await panel.count()) === 0) continue;
      const acciones = loQuePuedeElRol(rol);
      expect.soft(await panel.locator("li[data-accion]").count(), `${rol}: 16 acciones`).toBe(acciones.length);
      for (const a of acciones) {
        const li = panel.locator(`li[data-accion="${a.clave}"]`);
        const texto = await textoDe(li);
        expect.soft(texto, `${rol}: «${a.que}»`).toContain(a.que);
        const si = /(^|[^\p{L}])Sí([^\p{L}]|$)/u.test(texto);
        const no = /(^|[^\p{L}])No([^\p{L}]|$)/u.test(texto);
        expect.soft(a.puede ? si && !no : no && !si, `${rol}: «${a.que}» dice «${a.puede ? "Sí" : "No"}» («${texto}»)`).toBe(true);
      }
      // «Ver los cuatro roles», dentro del panel, abre la tabla.
      const cuatro = panel.locator("details", { has: p.locator("summary", { hasText: "Ver los cuatro roles" }) });
      expect.soft(await cuatro.count(), `${rol}: «Ver los cuatro roles» en el panel`).toBe(1);
      if ((await cuatro.count()) === 0) continue;
      const tabla = cuatro.locator('table[aria-label="Quién hace qué"], [aria-label="Quién hace qué"] table');
      expect.soft(await tabla.count(), `${rol}: la tabla, dentro`).toBe(1);
      if ((await tabla.count()) === 0) continue;
      expect.soft(await tabla.first().evaluate(toquesHasta), `${rol}: la tabla a dos toques`).toBe(2);
      const cabecera = await tabla.first().locator("thead th").evaluateAll((ths) => ths.map((t) => (t.textContent ?? "").replace(/\s+/g, " ").trim()));
      expect.soft(cabecera.map((c) => c.replace(/\s*\(tú\)$/, "")), `${rol}: la cabecera`).toEqual(["Qué", ...ROLES_EN_LA_TABLA.map((r) => r.nombre)]);
      const cuerpo = tabla.first().locator("tbody tr");
      expect.soft(await cuerpo.count(), `${rol}: 16 filas`).toBe(QUIEN_HACE_QUE.length);
      for (const [i, a] of QUIEN_HACE_QUE.entries()) {
        const celdas = await cuerpo.nth(i).locator("th, td").evaluateAll((cs) => cs.map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim()));
        expect.soft(celdas[0] ?? "", `${rol}: fila ${i + 1}`).toContain(a.que);
        expect.soft(celdas.slice(1), `${rol}: «${a.que}», Sí y No`).toEqual(ROLES_EN_LA_TABLA.map((r) => (a.quien[r.rol] ? "Sí" : "No")));
      }
    }
  }, PRUEBA);

  it("7 · El camino de un documento, lo que le llega a cada uno, las 15 palabras, a quién acudir y ten presente → una fila cada uno con su panel (= filasDeComoFunciona)", async () => {
    for (const rol of ROLES) {
      const pagina = AYUDA[rol];
      const p = await html(rol, "/ayuda");
      for (const f of filasDeComoFunciona(pagina).filter((x) => x.clave !== "quien-hace-que")) {
        const boton = p.locator(`main button[aria-controls="${f.clave}"]`);
        expect.soft(await boton.count(), `${rol}: la fila «${f.titulo}»`).toBe(1);
        if (await boton.count()) {
          const texto = await textoDe(boton);
          expect.soft(texto, `${rol}: su título`).toContain(f.titulo);
          if (f.cuenta === undefined) expect.soft(/\d/.test(texto.replace(f.titulo, "")), `${rol}: «${f.titulo}» sin número («${texto}»)`).toBe(false);
          else expect.soft(conNumero(texto, f.cuenta), `${rol}: «${f.titulo}» con ${f.cuenta} («${texto}»)`).toBe(true);
          expect.soft(await boton.first().evaluate(toquesHasta), `${rol}: «${f.titulo}» a la vista`).toBe(0);
        }
        const panel = p.locator(`dialog#${f.clave}`);
        expect.soft(await panel.count(), `${rol}: el panel #${f.clave}`).toBe(1);
        if ((await panel.count()) === 0) continue;
        expect.soft(await panel.evaluate(toquesHasta), `${rol}: #${f.clave} a un toque`).toBe(1);
        const contenido = enUnaLinea(await panel.textContent());
        const esperado: string[] =
          f.clave === "camino" ? CAMINO_DE_UN_DOCUMENTO.map((x) => x.paso)
          : f.clave === "palabras" ? ESTADOS_EN_PALABRAS.map((x) => x.palabra)
          : f.clave === "a-quien-acudir" ? pagina.aQuienAcudir.flatMap((x) => [x.caso, x.quien])
          : f.clave === "ten-presente" ? pagina.ojo
          : ROLES_EN_LA_TABLA.flatMap((r) => LO_QUE_LE_LLEGA[r.rol]);
        for (const e of esperado) expect.soft(contenido, `${rol}: #${f.clave} trae «${comienzo(e)}…»`).toContain(enUnaLinea(e));
        if (f.clave === "palabras") expect.soft(ESTADOS_EN_PALABRAS.length, "las 15 palabras").toBe(15);
        if (f.clave === "le-llega") {
          const mio = ROLES_EN_LA_TABLA.find((r) => r.rol === rol)?.nombre ?? "";
          const donde = contenido.indexOf(`${mio} (tú)`);
          expect.soft(donde, `${rol}: «${mio} (tú)»`).toBeGreaterThanOrEqual(0);
          for (const r of ROLES_EN_LA_TABLA.filter((x) => x.rol !== rol)) {
            const otro = contenido.indexOf(enUnaLinea(LO_QUE_LE_LLEGA[r.rol][0]));
            expect.soft(donde >= 0 && otro > donde, `${rol}: lo suyo antes que lo de ${r.nombre}`).toBe(true);
          }
        }
      }
    }
  }, PRUEBA);

  // ---------- /ayuda/manual ----------

  it("8 · «Tu manual»: cinco partes seguidas → seis bloques plegados (= partesDelManual), «Imprimir o guardar como PDF» y «Ayuda» arriba", async () => {
    for (const rol of ROLES) {
      const m = MANUAL[rol];
      const p = await html(rol, "/ayuda/manual");
      const volver = p.locator('main a[href="/ayuda"]', { hasText: "Ayuda" });
      expect.soft(await volver.count(), `${rol}: el enlace «Ayuda»`).toBeGreaterThan(0);
      if (await volver.count()) expect.soft(await volver.first().evaluate(toquesHasta), `${rol}: «Ayuda» a la vista`).toBe(0);
      expect.soft(await textoDe(p.locator("main h1")), `${rol}: el título`).toBe(m.titulo);
      const imprimir = p.locator("button", { hasText: IMPRIMIR });
      expect.soft(await imprimir.count(), `${rol}: «${IMPRIMIR}»`).toBe(1);
      if (await imprimir.count()) {
        expect.soft(await imprimir.first().evaluate(toquesHasta), `${rol}: «${IMPRIMIR}» a la vista`).toBe(0);
        expect.soft(await imprimir.first().evaluate((b) => {
          const d = document.querySelector("main details:not([data-capa])");
          return !d || !!(b.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING);
        }), `${rol}: «${IMPRIMIR}» arriba, antes de los bloques`).toBe(true);
      }
      const partes = partesDelManual(m);
      expect.soft(await p.locator("main details:not([data-capa])").count(), `${rol}: seis bloques plegados`).toBe(partes.length);
      for (const parte of partes) {
        const bloque = p.locator(`main details#${parte.id}`);
        expect.soft(await bloque.count(), `${rol}: el bloque #${parte.id}`).toBe(1);
        if ((await bloque.count()) === 0) continue;
        expect.soft(await bloque.evaluate((d) => (d as HTMLDetailsElement).open), `${rol}: #${parte.id} cerrado al llegar`).toBe(false);
        const resumen = await textoDe(bloque.locator(":scope > summary"));
        expect.soft(resumen, `${rol}: #${parte.id}, su título`).toContain(parte.titulo);
        expect.soft(resumen, `${rol}: #${parte.id}, su resumen`).toContain(parte.resumen);
      }
      // Con un bloque abierto se ve su contenido: «2. Tu primer día».
      const c = await como(rol, TELEFONO);
      await ir(c, "/ayuda/manual");
      const primerDia = c.locator("main details#primer-dia");
      if ((await primerDia.count()) === 0) continue;
      await primerDia.locator(":scope > summary").click();
      await expect.poll(() => primerDia.evaluate((d) => (d as HTMLDetailsElement).open), { timeout: 10_000 }).toBe(true);
      for (const paso of m.primerDia) {
        expect.soft(await primerDia.getByText(comienzo(paso.que)).first().isVisible().catch(() => false), `${rol}: «${comienzo(paso.que)}…» a la vista con el bloque abierto`).toBe(true);
      }
    }
  }, PRUEBA);

  it("9 · «Tu manual» al imprimir → cada parte con su contenido aunque esté cerrada, sin el menú, sin la cima y sin «Imprimir…»", async () => {
    for (const rol of ROLES) {
      const m = MANUAL[rol];
      const c = await como(rol, ESCRITORIO);
      await ir(c, "/ayuda/manual");
      const boton = c.getByRole("button", { name: IMPRIMIR });
      await c.emulateMedia({ media: "print" });
      const muestra: Record<string, string | undefined> = {
        "que-haces": m.queHace.puntos[0],
        "primer-dia": m.primerDia[0]?.que,
        "cada-semana": m.cadaSemana[0]?.titulo,
        "cada-mes": m.cadaMes[0]?.titulo,
        "si-algo-no-cuadra": m.siAlgoNoCuadra[0]?.si,
        "ten-presente": m.tenPresente[0],
      };
      for (const parte of partesDelManual(m)) {
        const texto = muestra[parte.id];
        if (!texto) continue;
        const bloque = c.locator(`main details#${parte.id}`);
        expect.soft(await bloque.count(), `${rol}: #${parte.id}`).toBe(1);
        if ((await bloque.count()) === 0) continue;
        expect.soft(await bloque.evaluate((d) => (d as HTMLDetailsElement).open), `${rol}: #${parte.id} sigue cerrado`).toBe(false);
        expect.soft(await bloque.getByText(comienzo(texto)).first().isVisible().catch(() => false), `${rol}: al imprimir, #${parte.id} muestra «${comienzo(texto)}…»`).toBe(true);
      }
      expect.soft(await c.locator("aside nav[aria-label='Menú']").isVisible(), `${rol}: sin el menú al imprimir`).toBe(false);
      expect.soft(await c.locator("header").first().isVisible().catch(() => false), `${rol}: sin la cima al imprimir`).toBe(false);
      expect.soft(await boton.isVisible().catch(() => false), `${rol}: sin «${IMPRIMIR}» al imprimir`).toBe(false);
      await c.emulateMedia({ media: "screen" });
    }
  }, PRUEBA);

  it("10 · «Tu manual», el aviso → su primera frase a la vista, el aviso entero en un «?» y entero al imprimir", async (contexto) => {
    const conAviso = ROLES.filter((r) => MANUAL[r].avisos.length > 0);
    if (conAviso.length === 0) {
      contexto.skip("Ningún manual trae aviso.");
      return;
    }
    for (const rol of conAviso) {
      for (const aviso of MANUAL[rol].avisos) {
        const [primera = "", ...demas] = enUnaLinea(aviso).split(/(?<=\.)\s+/);
        const resto = demas.join(" ");
        const p = await html(rol, "/ayuda/manual");
        const frase = p.locator("main").getByText(primera);
        expect.soft(await frase.count(), `${rol}: «${primera}»`).toBeGreaterThan(0);
        if (await frase.count()) {
          const toques = await toquesDeTodos(frase);
          expect.soft(Math.min(...toques), `${rol}: «${primera}» a la vista`).toBe(0);
        }
        if (resto) {
          const enCapa = await p.locator("main details[data-capa]").evaluateAll((ds, r) => ds.some((d) => (d.textContent ?? "").replace(/\s+/g, " ").includes(r)), resto);
          expect.soft(enCapa, `${rol}: «${comienzo(resto)}…» en un «?»`).toBe(true);
        }
        const c = await como(rol, ESCRITORIO);
        await ir(c, "/ayuda/manual");
        await c.emulateMedia({ media: "print" });
        const enPapel = enUnaLinea(await c.locator("main").innerText());
        expect.soft(enPapel, `${rol}: al imprimir, «${primera}»`).toContain(primera);
        if (resto) expect.soft(enPapel, `${rol}: al imprimir, «${comienzo(resto)}…»`).toContain(resto);
      }
    }
  }, PRUEBA);

  // ---------- /mi-sede/novedades (Luz Dary) ----------

  it("11 · Novedades, «Aquí no ves salarios» → en el «?» junto a «Novedades de nómina», con el plazo corto al lado; ningún salario en la página", async () => {
    const p = await html("colaborador", NOVEDADES);
    const h1 = p.locator("main h1");
    expect(await h1.count(), "un h1").toBe(1);
    expect.soft(await h1.evaluate(textoSinCapas), "el título").toBe("Novedades de nómina");
    const q = p.locator(`main ${ayuda("Aquí no ves salarios")}`);
    expect.soft(await q.count(), "el «?»").toBe(1);
    if (await q.count()) {
      expect.soft(enUnaLinea(await q.locator("xpath=..").textContent()), "su contenido").toContain("Solo cuentas qué pasó: el contador hace la cuenta.");
      expect.soft(await q.evaluate((s) => {
        const h = document.querySelector("main h1");
        return !!h && (h.contains(s) || !!h.parentElement?.contains(s));
      }), "junto al h1").toBe(true);
    }
    const plazo = plazoCorto(plazoDeNovedades(hoy()));
    expect.soft(await h1.locator("xpath=..").evaluate(textoSinCapas), `«${plazo}» junto al título`).toContain(plazo);
    // Ni «$» ni «salario» en la página, salvo dentro del «?».
    const sinElSigno = await p.locator("main").evaluate((m) => {
      const copia = m.cloneNode(true) as Element;
      for (const s of copia.querySelectorAll('summary[aria-label="Qué es esto: Aquí no ves salarios"]')) s.parentElement?.remove();
      return (copia.textContent ?? "").replace(/\s+/g, " ");
    });
    expect.soft(sinElSigno.includes("$"), "sin «$»").toBe(false);
    expect.soft(/salario/i.test(sinElSigno), "sin «salario» fuera del «?»").toBe(false);
  }, PRUEBA);

  it("12 · Novedades, las cinco preguntas → el formulario sin JavaScript; «¿De día o de noche?» solo con horas extra o recargo dominical; la etiqueta de «cuánto» (= etiquetaDeCuanto); «No escribas el diagnóstico» con incapacidad", async () => {
    const crudo = await htmlDe("colaborador", NOVEDADES);
    const f = formularioDe(crudo, "Mandársela al contador");
    expect(f, "el formulario con «Mandársela al contador»").not.toBeNull();
    if (!f) return;
    expect.soft(esAccionDeServidor(f), "con su acción").toBe(true);
    for (const campo of ["empleado", "tipo", "jornada", "fecha", "cuanto"]) expect.soft(f.campos, `el campo «${campo}»`).toContain(campo);
    const p = await html("colaborador", NOVEDADES);
    expect.soft(await p.locator("main form select[name=empleado]").count(), "empleado, una lista").toBe(1);
    const tipos = await p.locator('main form input[type=radio][name="tipo"]').evaluateAll((rs) => rs.map((r) => (r as HTMLInputElement).value));
    expect.soft(tipos, "los seis tipos").toEqual(TIPOS_DE_NOVEDAD.map((t) => t.clave));
    const jornadaSinJs = p.locator("main form fieldset", { has: p.locator('input[name="jornada"]') });
    expect.soft(await jornadaSinJs.count(), "sin JavaScript, el fieldset de jornada está").toBe(1);
    expect.soft(await p.locator('main form input[type=radio][name="jornada"]').evaluateAll((rs) => rs.map((r) => (r as HTMLInputElement).value)), "sus dos opciones").toEqual(["diurna", "nocturna"]);
    expect.soft(await p.locator("main form button", { hasText: "Mandársela al contador" }).count(), "el botón").toBe(1);

    // Con JavaScript, al cambiar lo que pasó.
    const c = await como("colaborador", TELEFONO);
    await ir(c, NOVEDADES);
    const jornada = c.locator("main form fieldset", { has: c.locator('input[name="jornada"]') });
    const etiqueta = (): Promise<string> => c.locator('main form input[name="cuanto"]').first().evaluate((e) => ((e as HTMLInputElement).labels?.[0]?.textContent ?? "").replace(/\s+/g, " ").trim());
    const marcar = async (clave: string): Promise<void> => {
      await c.locator(`main form input[type=radio][name="tipo"][value="${clave}"]`).evaluate((r) => (r as HTMLInputElement).click());
      await c.waitForTimeout(200);
    };
    const seVe = async (l: Locator): Promise<boolean> => (await l.count()) > 0 && l.first().isVisible();
    for (const t of TIPOS_DE_NOVEDAD) {
      await marcar(t.clave);
      const aplica = t.clave === "horas_extra" || t.clave === "recargo_dominical";
      if (t.clave === "horas_extra" || t.clave === "recargo_dominical" || t.clave === "incapacidad") {
        expect.soft(await seVe(jornada), `«${t.nombre}»: «¿De día o de noche?» ${aplica ? "se ve" : "no se ve"}`).toBe(aplica);
      }
      expect.soft(await etiqueta(), `«${t.nombre}»: la etiqueta de cuánto`).toContain(etiquetaDeCuanto(t.clave));
      if (t.clave === "incapacidad") {
        expect.soft(await c.locator("main form").getByText("No escribas el diagnóstico").filter({ visible: true }).count(), "«Incapacidad»: «No escribas el diagnóstico» a la vista").toBeGreaterThan(0);
      }
    }
    if (await seVe(jornada)) expect.soft(await jornada.locator("legend").first().textContent().then(enUnaLinea).catch(() => ""), "su pregunta").toContain("¿De día o de noche?");
  }, PRUEBA);

  it("13 · «Lo que reportaste» y la pregunta del contador → plegado, con su número; la pregunta sube como «El contador te preguntó» con «Responder», que abre su formulario (sin enviarlo)", async (contexto) => {
    const { reportadas, nombreDe } = await loQueLeeNovedades();
    const p = await html("colaborador", NOVEDADES);
    const plegado = p.locator("main details#reportadas");
    expect.soft(await plegado.count(), "«Lo que reportaste», plegado").toBe(1);
    if (await plegado.count()) {
      expect.soft(await plegado.evaluate((d) => (d as HTMLDetailsElement).open), "cerrado al llegar").toBe(false);
      const resumen = await textoDe(plegado.locator(":scope > summary"));
      expect.soft(resumen, "su título").toContain("Lo que reportaste");
      expect.soft(conNumero(resumen, reportadas.length), `con su número (${reportadas.length}; «${resumen}»)`).toBe(true);
    }
    const preguntas = preguntasDelContador(reportadas);
    if (preguntas.length === 0) {
      contexto.skip("Ninguna novedad de Circunvalar con una pregunta del contador sin responder: «El contador te preguntó» no se revisa.");
      return;
    }
    const seccion = p.locator("main section").filter({ has: p.locator("h2, h3", { hasText: "El contador te preguntó" }) });
    expect(await seccion.count(), "«El contador te preguntó»").toBeGreaterThan(0);
    expect.soft(await seccion.first().evaluate(toquesHasta), "a la vista").toBe(0);
    expect.soft(await seccion.first().evaluate((s) => {
      const d = document.querySelector("main details#reportadas");
      return !d || !!(s.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING);
    }), "arriba de «Lo que reportaste»").toBe(true);
    const texto = await textoDe(seccion);
    const crudo = await htmlDe("colaborador", NOVEDADES);
    for (const n of preguntas) {
      expect.soft(texto, "nombra al empleado").toContain(nombreDe.get(n.empleado) ?? "Alguien que ya no está en la lista");
      expect.soft(texto, "cita la pregunta").toContain(enUnaLinea(n.pregunta));
      // Sin JavaScript: el formulario de respuesta, con la novedad oculta y la respuesta, dentro de un dialog.
      const form = p.locator("form", { has: p.locator(`input[type=hidden][name="novedad"][value="${n.id}"]`) });
      expect.soft(await form.count(), `el formulario de respuesta de ${n.id}`).toBeGreaterThan(0);
      if (await form.count()) {
        expect.soft(await form.first().locator('[name="respuesta"]').count(), "con «respuesta»").toBe(1);
        expect.soft(await form.first().evaluate((x) => x.closest("dialog") !== null), "dentro de un dialog").toBe(true);
      }
      expect.soft(crudo.includes(`value="${n.id}"`), "en el HTML del servidor").toBe(true);
    }
    // Con JavaScript: «Responder» abre el dialog con el formulario.
    const c = await como("colaborador", TELEFONO);
    await ir(c, NOVEDADES);
    const responder = c.locator("main section").filter({ has: c.locator("h2, h3", { hasText: "El contador te preguntó" }) }).getByRole("button", { name: "Responder" }).first();
    expect(await responder.count(), "«Responder»").toBe(1);
    const panel = await responder.getAttribute("aria-controls");
    await responder.click();
    const dialogo = panel ? c.locator(`dialog#${panel}`) : c.locator("dialog[open]");
    await expect.poll(() => abierto(dialogo), { timeout: 10_000, message: "«Responder» abre su dialog" }).toBe(true);
    expect.soft(await dialogo.first().locator('form [name="respuesta"]').isVisible(), "el campo de respuesta, a la vista").toBe(true);
    expect.soft(await dialogo.first().locator('form input[type=hidden][name="novedad"]').count(), "la novedad, oculta").toBe(1);
  }, PRUEBA);

  // ---------- /mi-sede/pregunta (Luz Dary) ----------

  it("14 · Pregunta: conversación, respuesta, confirmación → igual (sin responder)", async (contexto) => {
    const ruta = await laPregunta();
    if (!ruta) {
      contexto.skip("Luz Dary no tiene una pregunta sobre un documento en «Te falta hoy»: /mi-sede/pregunta no se revisa.");
      return;
    }
    const p = await html("colaborador", ruta);
    expect.soft(await textoDe(p.locator("main h1")), "el título").toMatch(/^.+ te hizo una pregunta$/);
    expect.soft(await p.locator('main ul[aria-label="La conversación"]').count(), "la conversación").toBe(1);
    const campo = p.locator('main form textarea[name="texto"]');
    expect.soft(await campo.count(), "«Tu respuesta»").toBe(1);
    if (await campo.count()) expect.soft(await campo.first().evaluate((t) => ((t as HTMLTextAreaElement).labels?.[0]?.textContent ?? "").replace(/\s+/g, " ").trim()), "su etiqueta").toContain("Tu respuesta");
    expect.soft(await p.locator("main form button", { hasText: "Responder" }).count(), "el botón «Responder»").toBe(1);
    const f = formularioDe(await htmlDe("colaborador", ruta), "Responder");
    expect.soft(f && esAccionDeServidor(f), "sin JavaScript, con su acción").toBe(true);
  }, PRUEBA);

  // ---------- Para todas: axe, desborde, /muestra-limpieza y las palabras ----------

  async function pantallas(rol: Rol): Promise<string[]> {
    const base = ["/ayuda", "/ayuda/manual"];
    if (rol !== "colaborador") return base;
    const pregunta = await laPregunta();
    return [...base, NOVEDADES, ...(pregunta ? [pregunta] : [])];
  }

  const combinaciones = [TELEFONO, ESCRITORIO].flatMap((vista) => ROLES.map((rol) => ({ vista, rol, ancho: vista.width })));

  it.each(combinaciones)("axe en 0 (serias y críticas) a $ancho px, $rol: con todo cerrado y con un panel abierto", async ({ vista, rol }) => {
    const c = await como(rol, vista);
    for (const ruta of await pantallas(rol)) {
      await ir(c, ruta);
      await revisarAxe(c, `${rol}, ${ruta} a ${vista.width} px`);
      if (ruta === "/ayuda") {
        const boton = c.locator('main button[aria-controls="quien-hace-que"]');
        if ((await boton.count()) === 0) {
          expect.soft(false, `${rol}: sin la fila «Quién hace qué»`).toBe(true);
          continue;
        }
        await boton.first().click();
        const panel = c.locator("dialog#quien-hace-que");
        await expect.poll(() => abierto(panel), { timeout: 10_000 }).toBe(true);
        const cuatro = panel.locator("summary", { hasText: "Ver los cuatro roles" });
        if (await cuatro.count()) {
          await cuatro.first().click();
          await expect.poll(() => cuatro.first().evaluate((s) => (s.parentElement as HTMLDetailsElement).open), { timeout: 10_000 }).toBe(true);
        } else expect.soft(false, `${rol}: sin «Ver los cuatro roles»`).toBe(true);
        await revisarAxe(c, `${rol}, /ayuda a ${vista.width} px, con «Quién hace qué» y «Ver los cuatro roles» abiertos`);
      } else if (ruta === "/ayuda/manual") {
        const bloque = c.locator("main details#primer-dia > summary");
        if (await bloque.count()) {
          await bloque.click();
          await c.waitForTimeout(200);
          await revisarAxe(c, `${rol}, /ayuda/manual a ${vista.width} px, con «2. Tu primer día» abierto`);
        } else expect.soft(false, `${rol}: sin el bloque #primer-dia`).toBe(true);
      } else if (ruta === NOVEDADES) {
        const plegado = c.locator("main details#reportadas > summary");
        if (await plegado.count()) await plegado.click();
        else expect.soft(false, "sin «Lo que reportaste» plegado").toBe(true);
        const q = c.locator(`main ${ayuda("Aquí no ves salarios")}`);
        if (await q.count()) {
          await q.click();
          await expect.poll(() => q.evaluate((x) => (x.parentElement as HTMLDetailsElement).open), { timeout: 10_000 }).toBe(true);
        } else expect.soft(false, "sin el «?» de Novedades").toBe(true);
        await c.waitForTimeout(200);
        await revisarAxe(c, `${rol}, ${NOVEDADES} a ${vista.width} px, con «Lo que reportaste» y el «?» abiertos`);
      }
    }
  }, PRUEBA);

  it.each(ROLES)("sin desborde a 320 px (%s), con todo cerrado y con los plegables abiertos", async (rol) => {
    const c = await como(rol, ESTRECHO);
    for (const ruta of await pantallas(rol)) {
      await ir(c, ruta);
      expect.soft(await desborda(c), `${rol}, ${ruta}: ${await quienSeSale(c)}`).toBe(false);
      await c.evaluate(() => {
        for (const d of document.querySelectorAll<HTMLDetailsElement>("main details")) d.open = true;
      });
      expect.soft(await desborda(c), `${rol}, ${ruta}, con los plegables abiertos: ${await quienSeSale(c)}`).toBe(false);
    }
  }, PRUEBA);

  // La página «no encontrada» del marco (#39, app/(privado)/[...ruta]); con el marco en streaming, `next dev` la manda con
  // 200, así que se mira el texto, como tests/recorrido-accesos.test.ts.
  it("/muestra-limpieza ya no está: responde «no encontrada»", async () => {
    const { html } = await (await navDe("dueno")).pedir("/muestra-limpieza");
    expect(desescapar(html)).toContain(NO_ENCONTRADA.titulo);
    expect(html).not.toContain("Abrir el panel de ayuda");
  }, PRUEBA);

  it.each(ROLES)("palabras a la vista en 390 px (%s), sin tocar nada (regla 2): se miden y se informan", async (rol) => {
    const c = await como(rol, TELEFONO);
    for (const ruta of await pantallas(rol)) {
      await ir(c, ruta);
      const arbol = await c.evaluate(arbolDelDom, { raiz: "main", filas: FILAS_DEL_PRODUCTO });
      if (!arbol) {
        console.warn(`${rol}, ${ruta}: sin main, no se mide.`);
        continue;
      }
      const medida = medirArbol(arbol);
      const clave = ruta.startsWith("/mi-sede/pregunta") ? "/mi-sede/pregunta" : ruta;
      const { presupuesto, fallas } = revisarPresupuesto(clave, rol, medida);
      console.warn(
        `${rol}, ${clave} a 390 px: ${medida.palabras} palabras a la vista (tabla ${presupuesto && presupuesto.tipo === "fijo" ? `${presupuesto.palabras}, ${presupuesto.fuente}` : "—"}); ${medida.antesDelBoton} antes del primer botón (tope ${presupuesto?.antesDelBoton ?? ANTES_DEL_PRIMER_BOTON}); ${medida.filas} filas${fallas.length ? `; pasa de la tabla: ${fallas.map((f) => `${f.que} ${f.medido} de ${f.presupuesto}`).join("; ")}` : ""}.`,
      );
    }
  }, PRUEBA);
});
