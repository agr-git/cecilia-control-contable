// R52 · «Bandeja» en la limpieza visual (tasks/r52-limpieza-bandeja.md): una comprobación por cada una de las 17 filas de
// «Bandeja» en docs/diseno/limpieza/04-nada-se-perdio.md (como la dueña), la fila de Bandeja de «Contador» («Esperan a la
// dueña», como el contador) y las dos de «Auxiliar contable» («Te devolvieron», «Ya lo atendí», y sin acceso a «Se
// aprueba solo», como la auxiliar). Cada una dice si la fila queda a la vista, en el «?», plegada o en un panel, y que
// se alcanza en dos toques como máximo (regla 14). El marcado que se busca es el contrato de R52 (data-*, ids de los
// paneles y ?panel=<clave>), fijado por Sara antes de construir.
// Lo que se puede, sin JavaScript: el HTML del servidor, leído con tests/_navegador.ts (entra con el formulario,
// ensambla los segmentos de React) y cargado en una página con JavaScript apagado, solo para buscar con selectores.
// El panel de un documento se pide por dirección (?panel=doc-<id>; la de antes, ?doc=<id>, abre el mismo): el servidor
// lo pinta abierto solo entonces, así que sin ?panel el detalle no viaja con la lista.
// Lo que es de toque, con Playwright: en 390 px tocar la fila abre el panel como hoja inferior modal con su pie fijo, y
// Escape lo cierra, la dirección pierde ?panel y el foco vuelve a la fila; «Atajos de teclado» solo en escritorio; la
// barra «Aprobar los marcados» sale al marcar una casilla; axe en 0 en 390 y 1360 px (la página, con el panel de un
// documento abierto, y «Necesita atención» con el panel de casos), para la dueña y la auxiliar; sin desborde en 320 px.
// No depende de las cifras del demo: lo que cada sección debe mostrar se calcula de la base (documentos, excepciones,
// soportes y traspasos de la empresa sembrada) con las mismas reglas de la página, y lo que la base no trae (nada
// devuelto, nada sin confirmar, ninguna nómina validada, nada devuelto a la auxiliar) hace que esa parte se salte
// diciendo por qué. Sirve con la base recién sembrada (`pnpm sembrar`) o con la del demo (`pnpm demo`).
// NO ESCRIBE EN LA BASE: no aprueba, no deshace, no autoriza, no marca «Ya lo atendí» ni pregunta a World Office; solo
// mira y abre paneles. El «Deshacer» se mira con un lote inventado en la dirección, sin oprimirlo.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/limpieza-bandeja.test.ts
// Sin URL_APP queda saltada.
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { fraseDe } from "../conector-wo/frases";
import { loDistinto } from "../nucleo/palabras";
import { MODULOS_DEL_AUXILIAR, NOMBRE_MODULO } from "../nucleo/permisos";
import { Navegador, URL_APP } from "./_navegador";
import { EMPRESA, idDe } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1360, height: 900 };
const ESTRECHO = { width: 320, height: 720 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const CECILIA = "Cecilia Marulanda";
const HERNAN = "Hernán Ospina";
const NATALIA = "Natalia Restrepo";

const AYUDA = 'details:has(> summary[aria-label^="Qué es esto"])';
const ayuda = (titulo: string): string => `details:has(> summary[aria-label="Qué es esto: ${titulo}"])`;
const PARRAFO_DE_HOY =
  "Lo que espera revisión, de todos los módulos. La trabaja cada día el auxiliar contable: lo que coincide con su regla se aprueba en lote, arriba; lo distinto se abre uno por uno.";
const PARRAFO_DE_ATENCION = "Lo que la plataforma no supo resolver, de todos los módulos, y lo que le falta a cada sede para cerrar el mes.";
const PESTANAS: { nombre: string; href: string; numero: boolean }[] = [
  { nombre: "Todo", href: "/bandeja", numero: false },
  { nombre: "Por revisar", href: "/bandeja?vista=revisar", numero: true },
  { nombre: "Necesita atención", href: "/bandeja?vista=atencion", numero: true },
  { nombre: "Devueltos", href: "/bandeja?vista=devueltos", numero: true },
  { nombre: "Sin confirmar", href: "/bandeja?vista=sin-confirmar", numero: true },
];
const TECLAS = ["J", "K", "X", "T", "A", "D", "U", "E"];

// ---------- Sin JavaScript: el HTML del servidor ----------

// Cuántos toques hacen falta para llegar a un elemento desde la página recién abierta: uno por cada <details> cerrado
// que lo envuelve (salvo si está en su propio <summary>) y uno por cada <dialog> cerrado. Corre en el navegador.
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
const escapar = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

interface DocEnLaBase {
  id: string;
  modulo: string;
  estado: string;
  tipo_documento: string;
  version: number;
  regla_id: string | null;
  explicacion: unknown;
  validado_en: string | null;
  sugerido: boolean;
  aprobacion_automatica: boolean;
}

// Cada prueba pide páginas al servidor de desarrollo, que compila la primera vez: el tiempo de 5 s de vitest no alcanza.
describe.skipIf(!activa)("Bandeja: las 17 filas de «nada se perdió», las del contador y las de la auxiliar (R52)", { timeout: PRUEBA }, () => {
  let navegador: Browser;
  let sql: Base;
  const sesiones = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  const contextos: BrowserContext[] = [];
  const navs = new Map<string, Navegador>();
  const cargadas = new Map<string, Page>();

  // Lo que la base trae, con las reglas de la página (app/(privado)/bandeja/page.tsx).
  let docs: DocEnLaBase[] = [];
  let porRevisar: DocEnLaBase[] = [];
  let coinciden: DocEnLaBase[] = [];
  let distintos: DocEnLaBase[] = []; // sin las nóminas validadas (esas van en «Te toca a ti» o «Esperan a la dueña»)
  let nominasValidadas: DocEnLaBase[] = [];
  let devueltos: DocEnLaBase[] = [];
  let sinConfirmar: DocEnLaBase[] = [];
  let porEnviar: DocEnLaBase[] = [];
  let sugeridos: DocEnLaBase[] = [];
  let aprobadosSolos = 0;
  let excepciones: { modulo: string }[] = [];
  let soportesAbiertos = 0;
  let traspasos: { id: string }[] = [];
  const codigoDe = new Map<string, string>();
  // El documento cuyo panel se abre: uno distinto de un módulo que también ve la auxiliar (con sugerencia si hay).
  let docPanel: DocEnLaBase | undefined;
  let docSugerido: DocEnLaBase | undefined;

  const delAuxiliar = (d: DocEnLaBase): boolean => (MODULOS_DEL_AUXILIAR as readonly string[]).includes(d.modulo);
  const esDistinto = (d: DocEnLaBase): boolean =>
    d.modulo === "nomina" ||
    loDistinto({ tipo_documento: d.tipo_documento, version: Number(d.version ?? 1), regla_id: d.regla_id, explicacion: typeof d.explicacion === "string" ? (JSON.parse(d.explicacion) as unknown) : d.explicacion }).length > 0;
  const hayFilaDeDocumento = (): boolean => distintos.length + devueltos.length + sinConfirmar.length + nominasValidadas.length > 0;

  function nav(quien: string): Navegador {
    const n = navs.get(quien);
    if (!n) throw new Error(`${quien} no entró`);
    return n;
  }

  // El HTML del servidor de una ruta, como una persona, cargado en una página sin JavaScript (una vez por ruta).
  async function html(quien: string, ruta: string): Promise<Page> {
    const llave = `${quien}|${ruta}`;
    const guardada = cargadas.get(llave);
    if (guardada) return guardada;
    const { estado, html: cuerpo } = await nav(quien).pedir(ruta);
    expect(estado, `${ruta} responde (${quien})`).toBe(200);
    const contexto = await navegador.newContext({ javaScriptEnabled: false });
    contextos.push(contexto);
    const pagina = await contexto.newPage();
    // Sin hojas de estilo ni guiones: solo la estructura que manda el servidor.
    await pagina.setContent(cuerpo.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<link[^>]*>/g, ""), { waitUntil: "domcontentloaded" });
    cargadas.set(llave, pagina);
    return pagina;
  }

  async function esperarContenido(pagina: Page): Promise<void> {
    await pagina.waitForLoadState("load", { timeout: NAVEGACION });
    await pagina
      .waitForFunction(() => !/Cargando…/.test(document.body.innerText), undefined, { timeout: NAVEGACION })
      .catch(() => undefined);
    await pagina.waitForTimeout(300);
  }

  async function ir(pagina: Page, ruta: string): Promise<void> {
    await pagina.goto(new URL(ruta, URL_APP).toString(), { timeout: NAVEGACION });
    await esperarContenido(pagina);
  }

  // Entra una vez por persona con su correo y la contraseña de prueba; cada vista reutiliza la sesión.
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
    // El indicador de Next en desarrollo flota encima de la página; no existe en producción.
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
  const abierto = (l: Locator): Promise<boolean> => l.evaluate((d) => (d as HTMLDetailsElement | HTMLDialogElement).open);
  // Un <details> por el texto de su summary, dentro de `dentro`.
  const plegado = (p: Page, dentro: string, resumen: string | RegExp): Locator =>
    p.locator(`${dentro} details`).filter({ has: p.locator(":scope > summary", { hasText: resumen }) });
  // El texto de `dentro` sin lo que va en los «?» ni en los paneles (lo que se ve sin tocar nada).
  const aLaVista = (p: Page, dentro = "main"): Promise<string> =>
    p.locator(dentro).first().evaluate((m, sel) => {
      const copia = m.cloneNode(true) as HTMLElement;
      copia.querySelectorAll(sel).forEach((d) => d.remove());
      return (copia.textContent ?? "").replace(/\s+/g, " ");
    }, `${AYUDA}, dialog:not([open])`);
  // El número de un encabezado: «Distintos 3», «Devuelto por World Office (2)»…
  const numeroDe = (t: string): number | null => {
    const m = /(\d+)\D*$/.exec(t);
    return m ? Number(m[1]) : null;
  };
  const panelDoc = (id: string): string => `/bandeja?panel=doc-${id}`;

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();

    docs = await sql<DocEnLaBase[]>`
      select id::text as id, modulo::text as modulo, estado, tipo_documento, version, regla_id::text as regla_id, explicacion,
        validado_en::text as validado_en, sugerido, aprobacion_automatica
      from documentos
      where empresa_id = ${EMPRESA} and estado in ('en_revision', 'rechazado', 'incierto', 'aprobado', 'en_cola')
      order by fecha, id`;
    porRevisar = docs.filter((d) => d.estado === "en_revision");
    nominasValidadas = porRevisar.filter((d) => d.modulo === "nomina" && d.validado_en !== null);
    coinciden = porRevisar.filter((d) => !esDistinto(d));
    distintos = porRevisar.filter((d) => esDistinto(d) && !nominasValidadas.includes(d));
    devueltos = docs.filter((d) => d.estado === "rechazado");
    sinConfirmar = docs.filter((d) => d.estado === "incierto");
    porEnviar = docs.filter((d) => d.estado === "aprobado" || d.estado === "en_cola");
    sugeridos = porRevisar.filter((d) => d.sugerido);
    aprobadosSolos = porEnviar.filter((d) => d.aprobacion_automatica).length;
    excepciones = await sql<{ modulo: string }[]>`select modulo::text as modulo from excepciones where empresa_id = ${EMPRESA} and estado = 'abierta'`;
    const [s] = await sql<{ n: number }[]>`
      select count(*)::int as n from soportes where empresa_id = ${EMPRESA} and estado in ('por_completar', 'por_decidir', 'es_factura', 'a_mano')`;
    soportesAbiertos = s?.n ?? 0;
    traspasos = await sql<{ id: string }[]>`
      select id::text as id from traspasos
      where empresa_id = ${EMPRESA} and estado = 'abierto' and tipo = 'devolver_a_la_auxiliar' and para_perfil = ${idDe("auxiliar")}`;
    const cola = await sql<{ documento_id: string; codigo_error: string | null }[]>`
      select c.documento_id::text as documento_id, c.codigo_error
      from cola_salida c join documentos d on d.id = c.documento_id
      where d.empresa_id = ${EMPRESA} and c.estado = 'rechazado'
      order by c.creado_en desc`;
    for (const c of cola) if (!codigoDe.has(c.documento_id)) codigoDe.set(c.documento_id, c.codigo_error ?? "");
    docSugerido = distintos.find((d) => d.sugerido && delAuxiliar(d)) ?? distintos.find((d) => d.sugerido);
    docPanel = docSugerido && delAuxiliar(docSugerido) ? docSugerido : (distintos.find(delAuxiliar) ?? devueltos.find(delAuxiliar) ?? sinConfirmar.find(delAuxiliar));

    for (const quien of [CECILIA, HERNAN, NATALIA]) {
      const n = new Navegador();
      expect((await n.ingresar(quien)).destino, `${quien} entra`).not.toMatch(/^\/ingreso/);
      navs.set(quien, n);
    }
  }, 240_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    await sql?.end({ timeout: 5 });
  }, 120_000);

  // ---------- Una comprobación por fila de «Bandeja» (sobre el HTML del servidor, como la dueña) ----------

  it("fila 1 · Párrafo de ayuda: en el «?» junto a «Bandeja» (1 toque); ya no a la vista", async () => {
    for (const [ruta, frase] of [
      ["/bandeja", PARRAFO_DE_HOY],
      ["/bandeja?vista=atencion", PARRAFO_DE_ATENCION],
    ] as const) {
      const p = await html(CECILIA, ruta);
      expect(await texto(p, "h1"), `${ruta}: el título`).toMatch(/^Bandeja/);
      const q = p.locator(ayuda("Bandeja"));
      expect(await q.count(), `${ruta}: el «?» de Bandeja`).toBe(1);
      expect(await abierto(q), `${ruta}: cerrado al llegar`).toBe(false);
      expect(await toques(p, `${ayuda("Bandeja")} > summary`), `${ruta}: el «?», a la vista`).toBe(0);
      expect(await q.evaluate((d) => {
        const h1 = document.querySelector("h1");
        return Boolean(h1 && (h1.contains(d) || h1.parentElement?.contains(d)));
      }), `${ruta}: junto al título`).toBe(true);
      expect(enUnaLinea(await q.textContent()), `${ruta}: el párrafo, en el «?»`).toContain(frase);
      expect(await q.getByText(frase.slice(0, 30)).first().evaluate(toquesHasta), `${ruta}: a un toque`).toBe(1);
      expect(await aLaVista(p), `${ruta}: sin el párrafo a la vista`).not.toContain(frase.slice(0, 40));
    }
    // Para la dueña se agrega a quién le toca qué.
    const p = await html(CECILIA, "/bandeja");
    expect(enUnaLinea(await p.locator("main").textContent()), "la dueña: «A ti solo te toca…»").toContain("A ti solo te toca lo que dice «Te toca a ti».");
    expect(await p.getByText("A ti solo te toca lo que dice").first().evaluate(toquesHasta), "a un toque como mucho").toBeLessThanOrEqual(1);
  });

  it("veredicto: la dueña lee lo que espera su decisión; el contador y la auxiliar, cuántos por revisar", async () => {
    const pd = await html(CECILIA, "/bandeja");
    const vd = await texto(pd, "div[data-veredicto]");
    expect(vd, "la dueña: el veredicto").toMatch(/^(\d+ esperan tu decisión\.|1 espera tu decisión\.|Nada espera tu decisión\.)/);
    expect(vd, "la dueña: lo demás").toContain("Lo demás lo lleva tu equipo.");
    if (nominasValidadas.length > 1) expect(vd, "la dueña: cuántas").toContain(`${nominasValidadas.length} esperan tu decisión.`);
    for (const quien of [HERNAN, NATALIA]) {
      const v = await texto(await html(quien, "/bandeja"), "div[data-veredicto]");
      expect(v, `${quien}: el veredicto`).toMatch(/^(\d+ por revisar\.|Nada por revisar\.)/);
      if (/^\d+ por revisar/.test(v)) expect(v, `${quien}: coinciden y distintos`).toMatch(/\d+ coinciden con su regla y \d+ traen algo distinto|coinciden con su regla, \d+ traen algo distinto y \d+ esperan? a la dueña/);
    }
    expect(await toques(pd, "div[data-veredicto]"), "a la vista").toBe(0);
  });

  it("fila 2 · Cinco pestañas con número: fichas en «Vistas de la bandeja», con los números de hoy", async () => {
    const numeros: Record<string, number> = {
      "Por revisar": porRevisar.length,
      "Necesita atención": excepciones.length,
      Devueltos: devueltos.length,
      "Sin confirmar": sinConfirmar.length,
    };
    for (const [ruta, actual] of [
      ["/bandeja", "Todo"],
      ["/bandeja?vista=atencion", "Necesita atención"],
    ] as const) {
      const p = await html(CECILIA, ruta);
      const navP = p.locator('nav[aria-label="Vistas de la bandeja"]');
      expect(await navP.count(), `${ruta}: «Vistas de la bandeja»`).toBe(1);
      const enlaces = navP.locator("a");
      expect(await enlaces.count(), `${ruta}: cinco pestañas`).toBe(5);
      for (const [i, e] of PESTANAS.entries()) {
        const a = enlaces.nth(i);
        expect(enUnaLinea(await a.textContent()), `${e.nombre}: su nombre`).toMatch(new RegExp(`^${escapar(e.nombre)}`));
        expect(await a.getAttribute("href"), `${e.nombre}: su dirección`).toBe(e.href);
        expect(await a.evaluate(toquesHasta), `${e.nombre}: a la vista`).toBe(0);
        const b = a.locator("b");
        if (!e.numero) {
          expect(await b.count(), "«Todo», sin número").toBe(0);
        } else {
          expect(await b.count(), `${e.nombre}: con número`).toBe(1);
          expect(Number(enUnaLinea(await b.textContent())), `${e.nombre}: el número de hoy`).toBe(numeros[e.nombre]);
        }
        expect(await a.getAttribute("aria-current"), `${ruta}: ${e.nombre}`).toBe(e.nombre === actual ? "page" : null);
      }
    }
  });

  it("fila 3 · Devuelto por World Office: el porqué en la fila; «Qué hacer» y «Abrir y corregir», en el panel; el párrafo, en «?»", async (contexto) => {
    if (devueltos.length === 0) {
      // Vacía: la vista «Devueltos» lo dice.
      const v = await html(CECILIA, "/bandeja?vista=devueltos");
      expect(enUnaLinea(await v.locator("main").textContent()), "vacía").toContain("Nada devuelto por World Office.");
      contexto.skip("Nada devuelto por World Office en esta base: la fila y su panel no se pueden mirar (el demo deja facturas en «Error al crear»).");
      return;
    }
    const p = await html(CECILIA, "/bandeja");
    const sec = p.locator("section[data-devueltos]");
    expect(await sec.count(), "la sección").toBe(1);
    const h2 = await texto(sec, "h2");
    expect(h2, "su título").toContain("Devuelto por World Office");
    expect(numeroDe(h2), "con su número").toBe(devueltos.length);
    const q = sec.locator(AYUDA);
    expect(await q.count(), "su «?»").toBe(1);
    expect(enUnaLinea(await q.textContent()), "el párrafo, en el «?»").toContain("World Office no los recibió.");
    expect(await aLaVista(p, "section[data-devueltos]"), "el párrafo no queda a la vista").not.toContain("World Office no los recibió.");
    const ids = await sec.locator("li[data-doc]").evaluateAll((xs) => xs.map((x) => x.getAttribute("data-doc") ?? ""));
    expect(ids.sort(), "una fila por documento devuelto").toEqual(devueltos.map((d) => d.id).sort());
    for (const d of devueltos.slice(0, 5)) {
      const li = sec.locator(`li[data-doc="${d.id}"]`);
      const t = enUnaLinea(await li.textContent());
      expect(t, "el porqué, en la fila").toContain(fraseDe(codigoDe.get(d.id)).frase);
      expect(t, "«Qué hacer», ya no en la fila").not.toContain("Qué hacer");
      const a = li.locator(`a[data-panel-abre="doc-${d.id}"]`);
      expect(await a.count(), "la fila abre su panel").toBe(1);
      expect((await a.getAttribute("href")) ?? "", "por dirección").toContain(`panel=doc-${d.id}`);
      expect(await a.evaluate(toquesHasta), "a la vista").toBe(0);
    }
    const d = devueltos[0];
    if (!d) return;
    const pp = await html(CECILIA, panelDoc(d.id));
    const dlg = pp.locator(`dialog#documento[open][data-panel-documento="${d.id}"]`);
    expect(await dlg.count(), "el panel, abierto").toBe(1);
    expect(enUnaLinea(await dlg.textContent()), "«Qué hacer: …», en el panel").toContain(`Qué hacer: ${fraseDe(codigoDe.get(d.id)).accion}`);
    const corregir = dlg.locator("footer a").filter({ hasText: /^\s*Abrir y corregir(:|\s*$)/ });
    expect(await corregir.count(), "«Abrir y corregir», al pie").toBe(1);
    expect(await corregir.getAttribute("href"), "a /documentos/<id>").toBe(`/documentos/${d.id}`);
  });

  it("fila 4 · Sin confirmar y «Preguntar a World Office y reintentar si hace falta»: fila y panel; el párrafo, en «?»", async (contexto) => {
    if (sinConfirmar.length === 0) {
      const v = await html(CECILIA, "/bandeja?vista=sin-confirmar");
      expect(enUnaLinea(await v.locator("main").textContent()), "vacía").toContain("Nada sin confirmar");
      contexto.skip("Nada sin confirmar en esta base: la fila y su panel no se pueden mirar.");
      return;
    }
    const p = await html(CECILIA, "/bandeja");
    const sec = p.locator("section[data-sin-confirmar]");
    expect(await sec.count(), "la sección").toBe(1);
    const h2 = await texto(sec, "h2");
    expect(h2, "su título").toContain("Sin confirmar");
    expect(numeroDe(h2), "con su número").toBe(sinConfirmar.length);
    const q = sec.locator(AYUDA);
    expect(await q.count(), "su «?»").toBe(1);
    expect(enUnaLinea(await q.textContent()), "el párrafo, en el «?»").toContain("no se sabe si los recibió");
    const ids = await sec.locator("li[data-doc]").evaluateAll((xs) => xs.map((x) => x.getAttribute("data-doc") ?? ""));
    expect(ids.sort(), "una fila por documento").toEqual(sinConfirmar.map((d) => d.id).sort());
    const d = sinConfirmar[0];
    if (!d) return;
    const li = sec.locator(`li[data-doc="${d.id}"]`);
    expect(enUnaLinea(await li.textContent()), "la fila lo dice").toContain("No se sabe si World Office lo recibió");
    expect(await li.locator(`a[data-panel-abre="doc-${d.id}"]`).evaluate(toquesHasta), "abre su panel, a la vista").toBe(0);
    expect(await li.locator("button").filter({ hasText: "Preguntar a World Office" }).count(), "el botón ya no va en la fila").toBe(0);
    const pp = await html(CECILIA, panelDoc(d.id));
    const pie = pp.locator(`dialog#documento[open][data-panel-documento="${d.id}"] footer`);
    expect(await pie.count(), "el panel, abierto, con su pie").toBe(1);
    expect(await pie.locator("button").filter({ hasText: /^\s*Preguntar a World Office y reintentar si hace falta\s*$/ }).count(), "el botón, al pie").toBe(1);
  });

  it("fila 5 · «Coinciden con su regla» y «Aprobar las n»: a la vista (0 toques), con su número", async (contexto) => {
    if (coinciden.length === 0) {
      contexto.skip("Nada coincide con su regla en esta base (todo lo por revisar trae algo distinto): «Aprobar las n» no sale.");
      return;
    }
    const p = await html(CECILIA, "/bandeja");
    const sec = p.locator("form#bandeja section[data-coinciden]");
    expect(await sec.count(), "«Coinciden con su regla», dentro del formulario de la bandeja").toBe(1);
    const t = enUnaLinea(await sec.textContent());
    expect(t, "su título").toContain("Coinciden con su regla");
    const boton = sec.locator('button[name="grupo"][value="coinciden"]');
    expect(await boton.count(), "«Aprobar las n»").toBe(1);
    expect(enUnaLinea(await boton.textContent()), "con el número").toBe(coinciden.length === 1 ? "Aprobar este documento" : `Aprobar las ${coinciden.length}`);
    expect(await boton.evaluate(toquesHasta), "a la vista").toBe(0);
    // Las casillas ocultas de lo que coincide siguen (la T las marca).
    expect(await cuenta(p, "form#bandeja input[type=checkbox][name=doc][data-coincide][hidden]"), "una casilla oculta por documento").toBe(coinciden.length);
  });

  it("fila 6 · Grupos por regla y «Aprobar los n de este grupo»: plegados en «Coinciden»; cada grupo abre su panel (2 toques)", async (contexto) => {
    if (coinciden.length === 0) {
      contexto.skip("Nada coincide con su regla en esta base: no hay grupos.");
      return;
    }
    const p = await html(CECILIA, "/bandeja");
    const grupos = p.locator("section[data-coinciden] details[data-grupos]");
    expect(await grupos.count(), "los grupos, en un plegable").toBe(1);
    expect(await abierto(grupos), "plegados").toBe(false);
    const filas = grupos.locator("li[data-grupo]");
    const n = await filas.count();
    expect(n, "una fila por regla").toBeGreaterThanOrEqual(1);
    const claves = await filas.evaluateAll((xs) => xs.map((x) => x.getAttribute("data-grupo") ?? ""));
    for (const clave of claves) {
      const a = grupos.locator(`li[data-grupo="${clave}"] a[data-panel-abre="grupo-${clave}"]`);
      expect(await a.count(), `${clave}: abre su panel`).toBe(1);
      expect((await a.getAttribute("href")) ?? "", `${clave}: por dirección`).toContain(`panel=grupo-${clave}`);
      expect(await a.evaluate(toquesHasta), `${clave}: a un toque (el plegable)`).toBe(1);
    }
    const clave = claves[0] ?? "";
    const pp = await html(CECILIA, `/bandeja?panel=grupo-${encodeURIComponent(clave)}`);
    const dlg = pp.locator(`dialog#grupo[open][data-panel-grupo]`);
    expect(await dlg.count(), "el panel del grupo, abierto").toBe(1);
    expect(await dlg.evaluate((d) => d.closest("form#bandeja") !== null), "dentro del formulario de la bandeja").toBe(true);
    const docsDelGrupo = await dlg.locator('a[href^="/documentos/"]').count();
    expect(docsDelGrupo, "una fila por documento").toBeGreaterThanOrEqual(1);
    const aprobar = dlg.locator(`footer button[name="grupo"][value="${clave}"]`);
    expect(await aprobar.count(), "«Aprobar los n de este grupo», al pie").toBe(1);
    expect(enUnaLinea(await aprobar.textContent()), "con su número").toBe(docsDelGrupo === 1 ? "Aprobar este documento" : `Aprobar los ${docsDelGrupo} de este grupo`);
    // 1 (el plegable) + 1 (el enlace) = 2.
    expect(1 + (await grupos.locator("a[data-panel-abre]").first().evaluate(toquesHasta)), "a dos toques").toBeLessThanOrEqual(2);
  });

  it("fila 7 · «Distintos»: casilla, proveedor, total, lo distinto, «Sugerido», «Confianza baja»: a la vista, una fila por documento", async (contexto) => {
    if (distintos.length === 0) {
      contexto.skip("Nada distinto por revisar en esta base: «Distintos» no sale.");
      return;
    }
    const p = await html(CECILIA, "/bandeja");
    const sec = p.locator("form#bandeja section[data-distintos]");
    expect(await sec.count(), "«Distintos», dentro del formulario").toBe(1);
    const h3 = await texto(sec, "h3");
    expect(h3, "su título").toMatch(/^Distintos/);
    expect(numeroDe(h3), "con su número").toBe(distintos.length);
    const q = sec.locator(AYUDA);
    expect(await q.count(), "su «?»").toBe(1);
    expect(enUnaLinea(await q.textContent()), "lo que dice").toContain("Conviene abrirlos. Cada uno dice qué trae de distinto. No se marcan solos.");
    const ids = await sec.locator("li[data-doc]").evaluateAll((xs) => xs.map((x) => x.getAttribute("data-doc") ?? ""));
    expect(ids.sort(), "una fila por documento distinto").toEqual(distintos.map((d) => d.id).sort());
    for (const d of distintos.slice(0, 8)) {
      const li = sec.locator(`li[data-doc="${d.id}"]`);
      const casilla = li.locator('input[type="checkbox"][name="doc"]');
      expect(await casilla.count(), "su casilla").toBe(1);
      expect((await casilla.getAttribute("aria-label")) ?? "", "la casilla dice qué marca").toMatch(/^Seleccionar .+ de .+/);
      expect(await casilla.evaluate(toquesHasta), "a la vista").toBe(0);
      const a = li.locator(`a[data-panel-abre="doc-${d.id}"]`);
      expect(await a.count(), "abre su panel").toBe(1);
      expect((await a.getAttribute("href")) ?? "", "por dirección").toContain(`panel=doc-${d.id}`);
      const t = enUnaLinea(await a.textContent());
      expect(t, "el total").toMatch(/\$\s?[\d.]+/);
      if (d.sugerido) expect(t, "«Sugerido»").toContain("Sugerido");
    }
    // «Confianza baja» va en la fila cuando la sugerencia la trae; no se exige que haya una.
    const baja = sec.locator("li[data-doc]").filter({ hasText: "Confianza baja" });
    if ((await baja.count()) > 0) expect(await baja.first().getByText("Confianza baja").first().evaluate(toquesHasta), "«Confianza baja», a la vista").toBe(0);
  });

  it("fila 8 · Las nóminas que le tocan a la dueña: arriba, en «Te toca a ti», y ya no en «Distintos»", async (contexto) => {
    const p = await html(CECILIA, "/bandeja");
    for (const quien of [HERNAN, NATALIA]) expect(await cuenta(await html(quien, "/bandeja"), "section[data-te-toca]"), `${quien}: sin «Te toca a ti»`).toBe(0);
    if (nominasValidadas.length === 0) {
      expect(await cuenta(p, "section[data-te-toca]"), "sin nóminas validadas, sin la sección").toBe(0);
      contexto.skip("Ninguna nómina validada espera a la dueña en esta base (¿ya autorizada?): «Te toca a ti» no sale. Siembra otra vez o corre `pnpm demo`.");
      return;
    }
    const sec = p.locator("section[data-te-toca]");
    expect(await sec.count(), "«Te toca a ti»").toBe(1);
    const h2 = await texto(sec, "h2");
    expect(h2, "su título").toMatch(/^Te toca a ti/);
    expect(numeroDe(h2), "con su número").toBe(nominasValidadas.length);
    // Arriba: antes que el formulario de la bandeja.
    expect(await p.evaluate(() => {
      const a = document.querySelector("section[data-te-toca]");
      const b = document.querySelector("form#bandeja");
      return Boolean(a && (!b || a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
    }), "arriba").toBe(true);
    const ids = await sec.locator("li[data-doc]").evaluateAll((xs) => xs.map((x) => x.getAttribute("data-doc") ?? ""));
    expect(ids.sort(), "una fila por nómina").toEqual(nominasValidadas.map((d) => d.id).sort());
    for (const d of nominasValidadas) {
      const a = sec.locator(`li[data-doc="${d.id}"] a[data-panel-abre="doc-${d.id}"]`);
      expect(await a.count(), "abre su panel").toBe(1);
      expect((await a.getAttribute("href")) ?? "", "por dirección").toBe(panelDoc(d.id));
      expect(enUnaLinea(await a.textContent()), "la píldora").toContain("Te toca a ti");
      expect(await a.evaluate(toquesHasta), "a la vista").toBe(0);
      expect(await cuenta(p, `section[data-distintos] li[data-doc="${d.id}"]`), "ya no en «Distintos»").toBe(0);
    }
    const d = nominasValidadas[0];
    if (!d) return;
    const pp = await html(CECILIA, panelDoc(d.id));
    const dlg = pp.locator(`dialog#documento[open][data-panel-documento="${d.id}"]`);
    expect(await dlg.count(), "su panel").toBe(1);
    expect(enUnaLinea(await dlg.textContent()), "«Paso 2 de 2.»").toContain("Paso 2 de 2.");
    expect(await dlg.locator("footer").getByRole("button", { name: "Autorizar la nómina y dejarla por enviar" }).count(), "«Autorizar…», al pie").toBe(1);
  });

  it("fila 9 · Tarjeta del documento (sugerencia, origen, confianza, porqué, pares «campo · origen»): en el panel; «Por qué esta cuenta» y «De dónde salió cada valor» plegados", async (contexto) => {
    const d = docSugerido ?? docPanel;
    if (!d) {
      contexto.skip("Nada distinto, devuelto ni sin confirmar en esta base: no hay un documento cuyo panel abrir.");
      return;
    }
    const pp = await html(CECILIA, panelDoc(d.id));
    const sel = `dialog#documento[open][data-panel-documento="${d.id}"]`;
    const dlg = pp.locator(sel);
    expect(await dlg.count(), "el panel, abierto por dirección").toBe(1);
    expect(await dlg.evaluate(toquesHasta), "con la dirección, a la vista").toBe(0);
    const valores = plegado(pp, sel, "De dónde salió cada valor");
    expect(await valores.count(), "«De dónde salió cada valor»").toBe(1);
    expect(await abierto(valores), "plegado").toBe(false);
    const dts = (await valores.locator("dt").allTextContents()).map(enUnaLinea);
    expect(dts.length, "los pares").toBeGreaterThan(0);
    for (const t of dts) expect(t, "«campo · origen»").toMatch(/^.+ · .+$/);
    expect(await valores.locator("dd").count(), "cada par con su valor").toBe(dts.length);
    expect(1 + (await valores.locator("dt").first().evaluate(toquesHasta)), "a dos toques desde la lista").toBeLessThanOrEqual(2);
    if (!docSugerido) {
      contexto.skip("Ningún documento por revisar trae una cuenta sugerida en esta base: la caja «Sugerido» y «Por qué esta cuenta» no se pueden mirar.");
      return;
    }
    const t = enUnaLinea(await dlg.textContent());
    expect(t, "«Sugerido»").toContain("Sugerido");
    expect(t, "«Confianza …»").toMatch(/Confianza \S+/);
    expect(t, "«Cuenta»").toContain("Cuenta");
    const porQue = plegado(pp, sel, "Por qué esta cuenta");
    expect(await porQue.count(), "«Por qué esta cuenta»").toBe(1);
    expect(await abierto(porQue), "plegado").toBe(false);
    expect(enUnaLinea(await porQue.textContent()), "el origen").toMatch(/Sugerido por el modelo de lenguaje; no fijó ningún monto|historial/);
    expect(await porQue.locator(":scope > :not(summary)").first().evaluate(toquesHasta), "a un toque dentro del panel").toBe(1);
  });

  it("fila 10 · «Usar esta cuenta y aprobar», «Elegir otra cuenta…», «Abrir el documento completo»: en el panel, las dos primeras fijas al pie", async (contexto) => {
    const d = docSugerido ?? docPanel;
    if (!d) {
      contexto.skip("No hay un documento cuyo panel abrir en esta base.");
      return;
    }
    const pp = await html(CECILIA, panelDoc(d.id));
    const dlg = pp.locator(`dialog#documento[open][data-panel-documento="${d.id}"]`);
    expect(await dlg.count(), "el panel").toBe(1);
    const completo = dlg.locator("a").filter({ hasText: /^\s*Abrir el documento completo\s*$/ });
    expect(await completo.count(), "«Abrir el documento completo»").toBe(1);
    expect(await completo.getAttribute("href"), "a /documentos/<id>").toBe(`/documentos/${d.id}`);
    const pie = dlg.locator("footer");
    expect(await pie.count(), "el pie").toBe(1);
    const acciones = await pie.locator("a, button").count();
    expect(acciones, "una o dos acciones").toBeGreaterThanOrEqual(1);
    expect(acciones, "una o dos acciones").toBeLessThanOrEqual(2);
    if (!docSugerido) {
      contexto.skip("Ningún documento trae una cuenta sugerida en esta base: «Usar esta cuenta y aprobar» no sale.");
      return;
    }
    const usar = pie.locator("button#usar-sugerida");
    expect(await usar.count(), "«Usar esta cuenta y aprobar»").toBe(1);
    // [S] El botón puede llevar su tecla («U», en un <kbd>): se lee el texto sin ella.
    expect(enUnaLinea(await usar.evaluate((b) => { const c = b.cloneNode(true) as HTMLElement; c.querySelectorAll("kbd").forEach((k) => k.remove()); return c.textContent; })), "su texto").toBe("Usar esta cuenta y aprobar");
    expect(await usar.getAttribute("name"), "envía grupo").toBe("grupo");
    expect(await usar.getAttribute("value"), "solo este documento").toBe(`solo-${d.id}`);
    expect(await usar.evaluate((b) => (b as HTMLButtonElement).form !== null || b.hasAttribute("form")), "va con un formulario").toBe(true);
    const otra = pie.locator("a#elegir-otra");
    expect(await otra.count(), "«Elegir otra cuenta…»").toBe(1);
    expect(enUnaLinea(await otra.evaluate((b) => { const c = b.cloneNode(true) as HTMLElement; c.querySelectorAll("kbd").forEach((k) => k.remove()); return c.textContent; })), "su texto").toBe("Elegir otra cuenta…");
  });

  it("fila 11 · Barra «Aprobar los marcados»: en el HTML, dentro del formulario (sale al marcar; ver la prueba con Playwright)", async (contexto) => {
    if (porRevisar.length === 0) {
      contexto.skip("Nada por revisar en esta base: el formulario de la bandeja no sale.");
      return;
    }
    const p = await html(CECILIA, "/bandeja");
    const barra = p.locator("form#bandeja div[data-barra]");
    expect(await barra.count(), "la barra").toBe(1);
    const b = barra.locator("button#aprobar-marcados");
    expect(await b.count(), "«Aprobar los marcados»").toBe(1);
    expect(enUnaLinea(await b.textContent()), "su texto").toContain("Aprobar los marcados");
  });

  it("fila 12 · Deshacer, 5 segundos: igual (con un lote inventado en la dirección; no se oprime)", async () => {
    const hasta = new Date(Date.now() + 5 * 60_000).toISOString();
    const ruta = `/bandeja?${new URLSearchParams({ deshacer: randomUUID(), hasta, aviso: "Aprobaste 2 documentos." }).toString()}`;
    const p = await html(CECILIA, ruta);
    const boton = p.locator("main button").filter({ hasText: /^\s*Deshacer/ });
    expect(await boton.count(), "«Deshacer»").toBeGreaterThanOrEqual(1);
    expect(await boton.first().evaluate(toquesHasta), "a la vista").toBe(0);
    expect(enUnaLinea(await p.locator("main").textContent()), "el aviso").toContain("Aprobaste 2 documentos.");
  });

  it("fila 13 · Línea de atajos de teclado → botón «Atajos de teclado», solo en escritorio, que abre su panel con las teclas", async (contexto) => {
    let conLista = 0;
    for (const quien of [CECILIA, HERNAN, NATALIA]) {
      const p = await html(quien, "/bandeja");
      const boton = p.locator('button[data-panel-abre="atajos"]');
      // Sin nada por revisar (otra prueba del recorrido lo aprobó) no hay lista sobre la que actúen los atajos: no sale.
      if ((await p.locator("form#bandeja").count()) === 0) {
        expect(await boton.count(), `${quien}: sin lista, sin «Atajos de teclado»`).toBe(0);
        continue;
      }
      conLista += 1;
      expect(await boton.count(), `${quien}: «Atajos de teclado»`).toBe(1);
      expect(enUnaLinea(await boton.textContent()), `${quien}: su texto`).toBe("Atajos de teclado");
      const clases = ((await boton.getAttribute("class")) ?? "").split(/\s+/);
      expect(clases, `${quien}: oculto en el teléfono`).toContain("hidden");
      expect(clases, `${quien}: visible en escritorio`).toContain("md:inline-flex");
      const dlg = p.locator("dialog#atajos");
      expect(await dlg.count(), `${quien}: su panel, en la página`).toBe(1);
      expect(await abierto(dlg), `${quien}: cerrado`).toBe(false);
      const letras = await dlg.evaluate((d) =>
        [...d.querySelectorAll("*")].filter((e) => e.children.length === 0).map((e) => (e.textContent ?? "").trim()).filter((t) => /^[A-Z]$/.test(t)),
      );
      for (const t of TECLAS) expect(letras, `${quien}: la tecla ${t}`).toContain(t);
      if (quien === NATALIA) expect(letras, "la auxiliar: P (pasar al contador)").toContain("P");
      else expect(letras, `${quien}: sin P`).not.toContain("P");
      // La línea de teclas ya no va a la vista.
      expect(await p.locator("main kbd").evaluateAll((ks) => ks.filter((k) => !k.closest("dialog")).length), `${quien}: sin teclas a la vista`).toBe(0);
    }
    if (conLista === 0) contexto.skip("Nadie tiene nada por revisar en esta base: los atajos no salen (comprobado que no salen).");
  });

  it("fila 14 · «Lo que la plataforma hizo por su cuenta», Soportes en papel, Por enviar y Por módulo: filas en «Lo demás», cada una con su panel o su enlace", async (contexto) => {
    const p = await html(CECILIA, "/bandeja");
    const esperadas = {
      "por-su-cuenta": sugeridos.length > 0 || aprobadosSolos > 0,
      soportes: soportesAbiertos > 0,
      "por-enviar": porEnviar.length > 0,
      "por-modulo": porRevisar.length + excepciones.length > 0,
    };
    if (!Object.values(esperadas).some(Boolean)) {
      contexto.skip("Nada sugerido, ni soportes, ni por enviar, ni por revisar en esta base: «Lo demás» no tiene filas.");
      return;
    }
    const sec = p.locator("section[data-lo-demas]");
    expect(await sec.count(), "«Lo demás»").toBe(1);
    expect(await texto(sec, "h2"), "su título").toMatch(/^Lo demás/);
    for (const [clave, hay] of Object.entries(esperadas)) {
      const fila = sec.locator(`[data-demas="${clave}"]`);
      if (!hay) continue;
      expect(await fila.count(), `«${clave}»: su fila`).toBe(1);
      expect(await fila.evaluate(toquesHasta), `«${clave}»: a la vista`).toBe(0);
      if (clave === "por-enviar") {
        const a = fila.locator('a[href="/salida"]').or(sec.locator(`a[data-demas="por-enviar"][href="/salida"]`));
        expect(await a.count(), "«Por enviar»: un enlace a /salida").toBeGreaterThanOrEqual(1);
        const t = enUnaLinea(await fila.textContent());
        expect(t, "«Por enviar a World Office»").toContain("Por enviar a World Office");
        expect(t, "con su número").toContain(String(porEnviar.length));
        continue;
      }
      const abre = fila.locator(`[data-panel-abre="${clave}"]`).or(sec.locator(`[data-demas="${clave}"][data-panel-abre="${clave}"]`));
      expect(await abre.count(), `«${clave}»: abre su panel`).toBeGreaterThanOrEqual(1);
      const dlg = p.locator(`dialog#${clave}`);
      expect(await dlg.count(), `«${clave}»: su panel, en la página`).toBe(1);
      expect(await abierto(dlg), `«${clave}»: cerrado`).toBe(false);
      const t = enUnaLinea(await dlg.textContent());
      if (clave === "por-su-cuenta") {
        if (sugeridos.length > 0) expect(t, "el párrafo de hoy").toContain("marcada «Sugerido»");
      } else if (clave === "soportes") {
        expect(t, "«Soportes en papel (n)»").toContain(`Soportes en papel (${soportesAbiertos})`);
        expect(t, "el desglose").toContain("Recibos, cuentas de cobro y caja menor, con su foto.");
        const ver = dlg.locator('a[href="/modulos/compras?pestana=soportes"]').filter({ hasText: "Ver los soportes" });
        expect(await ver.count(), "«Ver los soportes»").toBe(1);
        expect(await ver.evaluate(toquesHasta), "a un toque").toBe(1);
      } else if (clave === "por-modulo") {
        expect(t, "el permiso").toContain("Solo aparecen los módulos y las sedes sobre los que tienes permiso.");
        for (const pestana of ["revisar", "atencion", "fuentes"]) {
          expect(await dlg.locator(`a[href*="?pestana=${pestana}"]`).count(), `los enlaces «${pestana}»`).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });

  it("fila 15 · Pestaña «Necesita atención»: una fila por módulo; los casos y «Atender en {módulo}», en el panel", async () => {
    const p = await html(CECILIA, "/bandeja?vista=atencion");
    const sec = p.locator("section[data-atencion]");
    expect(await sec.count(), "la sección").toBe(1);
    const h2 = await texto(sec, "h2");
    expect(h2, "su título").toMatch(/^Necesita atención/);
    if (excepciones.length === 0) {
      expect(enUnaLinea(await sec.textContent()), "vacía").toContain("Nada necesita atención en ningún módulo.");
      return;
    }
    expect(numeroDe(h2), "con su número").toBe(excepciones.length);
    const q = sec.locator(AYUDA);
    expect(await q.count(), "su «?»").toBe(1);
    expect(enUnaLinea(await q.textContent()), "lo que dice").toContain("Cada caso dice por qué quedó ahí y qué sigue; uno solo no detiene a los demás. Se resuelve en su módulo.");
    const modulos = [...new Set(excepciones.map((x) => x.modulo))].sort();
    const filas = await sec.locator("li[data-modulo]").evaluateAll((xs) => xs.map((x) => x.getAttribute("data-modulo") ?? ""));
    expect([...filas].sort(), "una fila por módulo").toEqual(modulos);
    for (const m of modulos) {
      const n = excepciones.filter((x) => x.modulo === m).length;
      const a = sec.locator(`li[data-modulo="${m}"] a[data-panel-abre="casos-${m}"]`);
      expect(await a.count(), `${m}: abre su panel`).toBe(1);
      expect(await a.getAttribute("href"), `${m}: por dirección`).toBe(`/bandeja?vista=atencion&panel=casos-${m}`);
      const t = enUnaLinea(await a.textContent());
      expect(t, `${m}: su nombre`).toContain(NOMBRE_MODULO[m as keyof typeof NOMBRE_MODULO]);
      expect(t, `${m}: cuántos casos`).toContain(n === 1 ? "1 caso" : `${n} casos`);
      expect(await a.evaluate(toquesHasta), `${m}: a la vista`).toBe(0);
    }
    const m = modulos[0] ?? "";
    const pp = await html(CECILIA, `/bandeja?vista=atencion&panel=casos-${m}`);
    const dlg = pp.locator(`dialog#casos[open][data-panel-casos="${m}"]`);
    expect(await dlg.count(), "el panel de casos, abierto").toBe(1);
    expect(enUnaLinea(await dlg.textContent()), "los casos, con qué sigue").toContain("Qué sigue:");
    const atender = dlg.locator("footer a").filter({ hasText: `Atender en ${NOMBRE_MODULO[m as keyof typeof NOMBRE_MODULO]}` });
    expect(await atender.count(), "«Atender en {módulo}», al pie").toBe(1);
    expect(await atender.getAttribute("href"), "a su módulo").toBe(`/modulos/${m}?pestana=atencion`);
  });

  it("fila 16 · «Cierre del mes» dentro de esa pestaña → una fila que lleva a Cierre por sede", async () => {
    const p = await html(CECILIA, "/bandeja?vista=atencion");
    const a = p.locator("a[data-cierre]");
    expect(await a.count(), "la fila").toBe(1);
    expect((await a.getAttribute("href")) ?? "", "a /cierre").toMatch(/^\/cierre(\?|$)/);
    expect(await a.evaluate(toquesHasta), "a la vista").toBe(0);
    const t = enUnaLinea(await a.textContent());
    expect(t, "«Cierre del mes»").toContain("Cierre del mes");
    expect(t, "«Lo que le falta a cada sede»").toContain("Lo que le falta a cada sede");
    expect(t, "cuántas partes faltan").toMatch(/Faltan \d+ de \d+ partes\.?|Las \d+ partes están listas\.?/);
    // El cierre por sede ya no está aquí: está en /cierre (R50).
    expect(enUnaLinea(await p.locator("main").textContent()), "sin «Cerrar el mes de …»").not.toContain("Cerrar el mes de");
  });

  it("fila 17 · Pantalla «Documento»: sigue como hoy, y el panel lleva a ella", async (contexto) => {
    const d = docPanel ?? docSugerido;
    if (!d) {
      contexto.skip("No hay un documento cuyo panel abrir en esta base.");
      return;
    }
    const doc = await html(CECILIA, `/documentos/${d.id}`);
    expect(enUnaLinea(await doc.locator("h1").first().textContent()).length, "la pantalla del documento abre").toBeGreaterThan(0);
    const pp = await html(CECILIA, panelDoc(d.id));
    expect(await pp.locator(`dialog#documento[open] a[href="/documentos/${d.id}"]`).count(), "el panel lleva a ella").toBeGreaterThanOrEqual(1);
  });

  // ---------- Las filas de Bandeja del contador y de la auxiliar ----------

  it("contador · «Esperan a la dueña»: fila en «Lo demás»; «Aprobar las n» va en índigo", async (contexto) => {
    const p = await html(HERNAN, "/bandeja");
    if (coinciden.length > 0) {
      const boton = p.locator('section[data-coinciden] button[name="grupo"][value="coinciden"]');
      expect(await boton.count(), "«Aprobar las n»").toBe(1);
      expect(await boton.getAttribute("data-primario"), "el botón principal").not.toBeNull();
    }
    if (nominasValidadas.length === 0) {
      expect(await cuenta(p, '[data-demas="esperan-duena"]'), "sin nóminas validadas, sin la fila").toBe(0);
      contexto.skip("Ninguna nómina validada espera a la dueña en esta base: «Esperan a la dueña» no sale.");
      return;
    }
    const fila = p.locator('section[data-lo-demas] [data-demas="esperan-duena"]');
    expect(await fila.count(), "la fila, en «Lo demás»").toBe(1);
    expect(await fila.evaluate(toquesHasta), "a la vista").toBe(0);
    const dlg = p.locator("dialog#esperan-duena");
    expect(await dlg.count(), "su panel").toBe(1);
    expect(enUnaLinea(await dlg.textContent()), "lo que dice").toContain("Nóminas ya validadas. La dueña las autoriza desde su inicio.");
    for (const d of nominasValidadas) {
      expect(await dlg.locator(`a[href="/documentos/${d.id}"]`).count(), "cada una con su enlace").toBe(1);
      expect(await cuenta(p, `section[data-distintos] li[data-doc="${d.id}"]`), "no en «Distintos»").toBe(0);
    }
    expect(await dlg.locator("a").first().evaluate(toquesHasta), "a un toque").toBe(1);
  });

  it("auxiliar · «Te devolvieron», «Ya lo atendí»: arriba, a la vista, como su «te toca»; la nota y «Abrir y corregir», en el panel", async (contexto) => {
    const p = await html(NATALIA, "/bandeja");
    for (const quien of [CECILIA, HERNAN]) expect(await cuenta(await html(quien, "/bandeja"), "section[data-te-devolvieron]"), `${quien}: sin «Te devolvieron»`).toBe(0);
    if (traspasos.length === 0) {
      expect(await cuenta(p, "section[data-te-devolvieron]"), "sin nada devuelto, sin la sección").toBe(0);
      contexto.skip("El contador no le devolvió nada a la auxiliar en esta base: «Te devolvieron» no sale (tests/recorrido-traspasos.test.ts lo crea).");
      return;
    }
    const sec = p.locator("section[data-te-devolvieron]");
    expect(await sec.count(), "la sección").toBe(1);
    const h2 = await texto(sec, "h2");
    expect(h2, "su título").toMatch(traspasos.length === 1 ? /^Te lo devolvió \S+/ : /^Te devolvieron/);
    if (traspasos.length > 1) expect(numeroDe(h2), "con su número").toBe(traspasos.length);
    const ids = await sec.locator("li[data-traspaso]").evaluateAll((xs) => xs.map((x) => x.getAttribute("data-traspaso") ?? ""));
    expect(ids.sort(), "una fila por devolución").toEqual(traspasos.map((t) => t.id).sort());
    const t = traspasos[0];
    if (!t) return;
    const li = sec.locator(`li[data-traspaso="${t.id}"]`);
    const a = li.locator(`a[data-panel-abre="traspaso-${t.id}"]`);
    expect(await a.count(), "abre su panel").toBe(1);
    expect((await a.getAttribute("href")) ?? "", "por dirección").toContain(`panel=traspaso-${t.id}`);
    expect(enUnaLinea(await a.textContent()), "quién y su nota").toMatch(/: «.+»/);
    // El botón lleva el título para el lector de pantalla («Ya lo atendí: <título>», sr-only).
    const atendi = li.locator("form button").filter({ hasText: /^\s*Ya lo atendí/ });
    expect(await atendi.count(), "«Ya lo atendí», en la fila").toBe(1);
    expect(await atendi.evaluate(toquesHasta), "a la vista").toBe(0);
    const pp = await html(NATALIA, `/bandeja?panel=traspaso-${t.id}`);
    const dlg = pp.locator("dialog#traspaso[open]");
    expect(await dlg.count(), "el panel, abierto").toBe(1);
    expect(await dlg.locator("footer a").filter({ hasText: /^\s*Abrir y corregir(:|\s*$)/ }).count(), "«Abrir y corregir», al pie").toBe(1);
    expect(await dlg.locator("footer button").filter({ hasText: /^\s*Ya lo atendí/ }).count(), "«Ya lo atendí», al pie").toBe(1);
  });

  it("auxiliar · sin acceso a «Se aprueba solo»: no se le ofrece «Ver qué se aprueba solo»; /aprobacion sigue diciendo «No tienes acceso»", async () => {
    const p = await html(NATALIA, "/bandeja");
    expect(enUnaLinea(await p.locator("body").textContent()), "sin «Ver qué se aprueba solo»").not.toContain("Ver qué se aprueba solo");
    expect(await cuenta(p, 'a[href="/aprobacion"]'), "sin enlace a /aprobacion").toBe(0);
    expect(await cuenta(p, 'dialog#por-su-cuenta a[href="/aprobacion"]'), "tampoco en su panel").toBe(0);
    const { html: cuerpo } = await nav(NATALIA).pedir("/aprobacion");
    const q = await navegador.newContext({ javaScriptEnabled: false });
    contextos.push(q);
    const pa = await q.newPage();
    await pa.setContent(cuerpo.replace(/<script[\s\S]*?<\/script>/g, ""), { waitUntil: "domcontentloaded" });
    expect(enUnaLinea(await pa.locator("body").textContent()), "/aprobacion la niega").toContain(`No tienes acceso a esta parte. Pídeselo a ${CECILIA}.`);
  });

  // ---------- Lo demás del contrato, sin JavaScript ----------

  it("el panel de un documento abre por dirección y sin JavaScript (?panel=doc-<id>), y la dirección de antes (?doc=<id>) abre el mismo", async (contexto) => {
    if (!docPanel) {
      contexto.skip("Nada distinto, devuelto ni sin confirmar en los módulos de la auxiliar: no hay un documento cuyo panel abrir.");
      return;
    }
    const id = docPanel.id;
    for (const ruta of [panelDoc(id), `/bandeja?doc=${id}`]) {
      for (const quien of [CECILIA, NATALIA]) {
        const pp = await html(quien, ruta);
        const dlg = pp.locator(`dialog#documento[open][data-panel-documento="${id}"]`);
        expect(await dlg.count(), `${quien} · ${ruta}: el panel, abierto`).toBe(1);
        expect(await cuenta(pp, "dialog[data-panel][open]"), `${quien} · ${ruta}: uno solo`).toBe(1);
        expect(await dlg.evaluate((d) => d.closest("form#bandeja") === null), `${quien} · ${ruta}: fuera del formulario`).toBe(true);
        expect(await dlg.locator("a").filter({ hasText: /^\s*Abrir el documento completo\s*$/ }).count(), `${quien} · ${ruta}: «Abrir el documento completo»`).toBe(1);
        const cerrar = dlg.locator("header a");
        expect(await cerrar.count(), `${quien} · ${ruta}: «Cerrar», un enlace`).toBe(1);
        expect((await cerrar.getAttribute("href")) ?? "", `${quien} · ${ruta}: vuelve sin ?panel`).not.toMatch(/[?&](panel|doc)=/);
      }
    }
  });

  it("sin ?panel, el detalle no viaja con la lista: ni dialog#documento ni dialog#grupo", async () => {
    for (const quien of [CECILIA, HERNAN, NATALIA]) {
      for (const ruta of ["/bandeja", "/bandeja?vista=revisar"]) {
        const p = await html(quien, ruta);
        expect(await cuenta(p, "dialog#documento"), `${quien} · ${ruta}: sin el panel del documento`).toBe(0);
        expect(await cuenta(p, "dialog#grupo"), `${quien} · ${ruta}: sin el panel del grupo`).toBe(0);
        expect(await cuenta(p, "article#foco"), `${quien} · ${ruta}: sin la tarjeta de antes`).toBe(0);
      }
    }
  });

  it("«Aprobar las n»: en contorno para la dueña (sin data-primario) y el botón principal para la auxiliar y el contador", async (contexto) => {
    if (coinciden.length === 0) {
      contexto.skip("Nada coincide con su regla en esta base: «Aprobar las n» no sale.");
      return;
    }
    const sel = 'section[data-coinciden] button[name="grupo"][value="coinciden"]';
    const duena = (await html(CECILIA, "/bandeja")).locator(sel);
    expect(await duena.count(), "la dueña: el botón").toBe(1);
    expect(await duena.getAttribute("data-primario"), "la dueña: no es el principal").toBeNull();
    for (const quien of [NATALIA, HERNAN]) {
      if (quien === NATALIA && !coinciden.some(delAuxiliar)) continue;
      const b = (await html(quien, "/bandeja")).locator(sel);
      expect(await b.count(), `${quien}: el botón`).toBe(1);
      expect(await b.getAttribute("data-primario"), `${quien}: el principal`).not.toBeNull();
    }
  });

  it("«Ver qué se aprueba solo»: en el panel «Lo que la plataforma hizo por su cuenta» para la dueña y el contador", async (contexto) => {
    if (sugeridos.length === 0 && aprobadosSolos === 0) {
      contexto.skip("Nada sugerido ni aprobado solo en esta base: la fila «Lo que la plataforma hizo por su cuenta» no sale.");
      return;
    }
    for (const quien of [CECILIA, HERNAN]) {
      const p = await html(quien, "/bandeja");
      const ver = p.locator('dialog#por-su-cuenta a[href="/aprobacion"]').filter({ hasText: "Ver qué se aprueba solo" });
      expect(await ver.count(), `${quien}: «Ver qué se aprueba solo»`).toBe(1);
      expect(await ver.evaluate(toquesHasta), `${quien}: a un toque`).toBe(1);
    }
  });

  // ---------- De toque, con Playwright ----------

  it("390 px: tocar la fila abre el panel como hoja inferior modal con su pie fijo; Escape lo cierra, la dirección pierde ?panel y el foco vuelve a la fila", async (contexto) => {
    const p = await como(CECILIA, TELEFONO);
    try {
      await ir(p, "/bandeja");
      const fila = p.locator('main li[data-doc] a[data-panel-abre^="doc-"]').first();
      if ((await fila.count()) === 0) {
        expect(hayFilaDeDocumento(), "la base trae documentos con fila, y la página no los muestra").toBe(false);
        contexto.skip("Ningún documento con fila en esta base (nada distinto, devuelto, sin confirmar ni por autorizar).");
        return;
      }
      const clave = (await fila.getAttribute("data-panel-abre")) ?? "";
      await fila.tap();
      await p.waitForURL((u) => u.searchParams.get("panel") === clave, { timeout: NAVEGACION });
      await p.waitForSelector("dialog#documento[open]", { timeout: 10_000 });
      await p.waitForFunction(() => document.querySelector("dialog#documento")?.matches(":modal") ?? false, undefined, { timeout: 10_000 });
      await p.waitForTimeout(400); // la hoja termina de subir
      const medida = await p.evaluate(() => {
        const d = document.querySelector("dialog#documento");
        const f = d?.querySelector(":scope > footer");
        const r = d?.getBoundingClientRect();
        const rf = f?.getBoundingClientRect();
        return {
          alto: window.innerHeight,
          arriba: r?.top ?? -1,
          abajo: r?.bottom ?? -1,
          pieArriba: rf?.top ?? -1,
          pieAbajo: rf?.bottom ?? -1,
          acciones: f ? f.querySelectorAll("a, button").length : 0,
        };
      });
      expect(Math.abs(medida.abajo - medida.alto), "la hoja llega al borde de abajo").toBeLessThanOrEqual(1);
      expect(medida.arriba, "sube desde abajo: no ocupa toda la pantalla").toBeGreaterThan(0);
      expect(medida.pieAbajo, "el pie, dentro de la pantalla").toBeLessThanOrEqual(medida.alto + 1);
      expect(medida.pieArriba, "el pie, a la vista").toBeGreaterThanOrEqual(medida.arriba);
      expect(await p.locator("dialog#documento > footer").isVisible(), "el pie se ve").toBe(true);
      expect(medida.acciones, "una o dos acciones").toBeGreaterThanOrEqual(1);
      expect(medida.acciones, "una o dos acciones").toBeLessThanOrEqual(2);
      await p.keyboard.press("Escape");
      await p.waitForFunction(() => !document.querySelector("dialog#documento[open]"), undefined, { timeout: 10_000 });
      await p.waitForURL((u) => !u.searchParams.has("panel"), { timeout: NAVEGACION });
      await p.waitForTimeout(200);
      const foco = await p.evaluate(() => document.activeElement?.closest("[data-panel-abre]")?.getAttribute("data-panel-abre") ?? "");
      expect(foco, "el foco vuelve a la fila").toBe(clave);
    } finally {
      await p.close();
    }
  }, PRUEBA);

  it("«Atajos de teclado»: no se ve en 390 px; en 1360 px se ve y abre su panel con las teclas", async (contexto) => {
    const t = await como(CECILIA, TELEFONO);
    await ir(t, "/bandeja");
    if ((await t.locator("form#bandeja").count()) === 0) {
      await t.close();
      contexto.skip("La dueña no tiene nada por revisar en esta base (otra prueba lo aprobó): sin lista no hay atajos.");
      return;
    }
    expect(await t.locator('button[data-panel-abre="atajos"]').isVisible(), "390 px: oculto").toBe(false);
    await t.close();
    const e = await como(CECILIA, ESCRITORIO);
    try {
      await ir(e, "/bandeja");
      const boton = e.locator('button[data-panel-abre="atajos"]');
      expect(await boton.isVisible(), "1360 px: visible").toBe(true);
      await boton.click();
      await e.waitForFunction(() => document.querySelector("dialog#atajos")?.matches(":modal") ?? false, undefined, { timeout: 10_000 });
      expect(enUnaLinea(await e.locator("dialog#atajos").innerText()), "con la tecla J").toMatch(/\bJ\b/);
      await e.keyboard.press("Escape");
      await e.waitForFunction(() => !document.querySelector("dialog#atajos[open]"), undefined, { timeout: 10_000 });
    } finally {
      await e.close();
    }
  }, PRUEBA);

  it("la barra «Aprobar los marcados» no se ve sin nada marcado y se ve al marcar una casilla de «Distintos» (no se envía)", async (contexto) => {
    if (distintos.length === 0) {
      contexto.skip("Nada distinto por revisar en esta base: no hay casillas que marcar.");
      return;
    }
    for (const vista of [TELEFONO, ESCRITORIO]) {
      const p = await como(CECILIA, vista);
      try {
        await ir(p, "/bandeja");
        const barra = p.locator("form#bandeja div[data-barra]");
        expect(await barra.count(), `${vista.width} px: la barra`).toBe(1);
        expect(await barra.isVisible(), `${vista.width} px: oculta sin nada marcado`).toBe(false);
        const casilla = p.locator('section[data-distintos] input[type="checkbox"][name="doc"]').first();
        expect(await casilla.count(), `${vista.width} px: una casilla`).toBe(1);
        await casilla.evaluate((c) => (c as HTMLInputElement).click());
        await p.waitForTimeout(200);
        expect(await casilla.isChecked(), `${vista.width} px: marcada`).toBe(true);
        expect(await barra.isVisible(), `${vista.width} px: la barra sale`).toBe(true);
        expect(await p.locator("button#aprobar-marcados").isVisible(), `${vista.width} px: «Aprobar los marcados»`).toBe(true);
        await casilla.evaluate((c) => (c as HTMLInputElement).click());
        await p.waitForTimeout(200);
        expect(await barra.isVisible(), `${vista.width} px: se va al desmarcar`).toBe(false);
      } finally {
        await p.close();
      }
    }
  }, PRUEBA);

  // axe en 0: la página, con el panel de un documento, y «Necesita atención» sola y con un panel de casos; para la
  // dueña y la auxiliar.
  const rutasDeAxe = (): { nombre: string; ruta: string; espera?: string }[] => {
    const modulo = [...new Set(excepciones.map((x) => x.modulo))].sort()[0];
    return [
      { nombre: "bandeja", ruta: "/bandeja" },
      ...(docPanel ? [{ nombre: "panel-documento", ruta: panelDoc(docPanel.id), espera: "dialog#documento[open]" }] : []),
      { nombre: "atencion", ruta: "/bandeja?vista=atencion" },
      ...(modulo ? [{ nombre: "panel-casos", ruta: `/bandeja?vista=atencion&panel=casos-${modulo}`, espera: "dialog#casos[open]" }] : []),
    ];
  };
  it.each([TELEFONO, ESCRITORIO])("axe en 0 a $width px: la página, el panel de un documento, «Necesita atención» y su panel de casos (dueña y auxiliar)", async (vista) => {
    const hallazgos: string[] = [];
    for (const quien of [CECILIA, NATALIA]) {
      for (const e of rutasDeAxe()) {
        // La auxiliar no ve los casos de nómina ni de los módulos que no son suyos.
        if (quien === NATALIA && e.nombre === "panel-casos" && !excepciones.some((x) => (MODULOS_DEL_AUXILIAR as readonly string[]).includes(x.modulo) && e.ruta.endsWith(`casos-${x.modulo}`))) continue;
        const p = await como(quien, vista);
        await ir(p, e.ruta);
        try {
          if (e.espera) await p.waitForSelector(e.espera, { timeout: 10_000 });
        } catch (error) {
          hallazgos.push(`${quien} · ${e.nombre}: no se abrió (${(error as Error).message.split("\n")[0]})`);
          await p.close();
          continue;
        }
        await p.waitForTimeout(250);
        const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        hallazgos.push(...r.violations.map((v) => `${quien} · ${e.nombre}: ${v.id} (${v.nodes.length})`));
        await p.close();
      }
    }
    expect(hallazgos).toEqual([]);
  }, 600_000);

  it("sin desborde de lado en 320 px: la página, el panel de un documento y «Necesita atención» (dueña y auxiliar)", async () => {
    const desbordes: string[] = [];
    for (const quien of [CECILIA, NATALIA]) {
      for (const e of rutasDeAxe()) {
        if (e.nombre === "panel-casos") continue;
        const p = await como(quien, ESTRECHO);
        await ir(p, e.ruta);
        if (e.espera) await p.waitForSelector(e.espera, { timeout: 10_000 }).catch(() => undefined);
        await p.waitForTimeout(150);
        const ancho = await p.evaluate(() => document.documentElement.scrollWidth);
        if (ancho > 320) desbordes.push(`${quien} · ${e.nombre}: ${ancho} px`);
        await p.close();
      }
    }
    expect(desbordes).toEqual([]);
  }, PRUEBA);
});
