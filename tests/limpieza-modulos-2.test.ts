// R57 · Conciliación bancaria, Inventarios y Planeación de compras en la limpieza visual (A231)
// (tasks/r57-limpieza-modulos-conciliacion-inventarios-y-planeacion.md; maquetas 86-modulos.js y 87-modulos-todos.js,
// lado «después»): una comprobación por cada fila de docs/diseno/limpieza/04-nada-se-perdio.md que el bloque toca:
// «Inventarios: filtro por clase y una tabla de diez columnas por clase», «Planeación: Calcular con los archivos de
// Inventarios», «Planeación: sugerencia por sede y proveedor, tabla de siete columnas, Copiar el pedido» y, de
// «Contador», «Conciliación: cinco reportes abiertos y Créditos bancarios». Cada cosa, a la vista o a un toque (nunca a
// más de dos).
// Además: el panel de un reporte de Conciliación trae las mismas filas que el reporte en la base y su fila dice su
// resultado (resultadoDeReporte); «Copiar el pedido» copia textoDelPedido(...); con «Empaques», la fila y el panel son
// de esa clase; las columnas de Inventarios: cinco a la vista y las demás detrás de «Ver todas las columnas»; la
// colaboradora (Brayan Giraldo, Cable) en Planeación no calcula, ve solo su sede y copia el pedido.
// Sin JavaScript: el HTML del servidor (tests/_navegador.ts) cargado en una página con JavaScript apagado, como A229.
// Con Playwright: «Copiar el pedido», las columnas, axe en 0 en 390 y 1360 px con un panel abierto en cada módulo y sin
// desborde horizontal de la página en 320 px con el panel de Inventarios abierto.
// Los datos salen de la base en cada corrida (reportes de los tres módulos, créditos, documentos por revisar): sirve
// sobre la base del demo (`pnpm demo`). Lo que falta en la base se salta con su mensaje.
// SOLO LEE: no envía ningún formulario.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/limpieza-modulos-2.test.ts
// Sin URL_APP queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { hayQueComprar, pedidosPorProveedor, textoDelPedido, type PedidoDeProveedor } from "../motores/planeacion/proveedor";
import { mesLargo } from "../nucleo/calendario";
import { CLASES_DE_INVENTARIO, columnasDelReporte, notaDeLaClase, type ClaseDeInventario } from "../nucleo/clases-inventario";
import { formatoPesos } from "../nucleo/dinero";
import { veredictoPorRevisar } from "../nucleo/modulo-limpio";
import { columnasALaVista, filaDelPedido, filasPorClase, reportesConDiferencia, resultadoDeLaClase, resultadoDeReporte, resumenDePlaneacion, veredictoDePlaneacion } from "../nucleo/resultado-de-reporte";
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
const BRAYAN = "Brayan Giraldo";
const SEDE_DE_BRAYAN = "Cable";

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
const ayuda = (titulo: string): string => `details:has(> summary[aria-label="Qué es esto: ${titulo}"])`;
const panel = (id: string): string => `dialog[id="${id}"]`;
const antes = async (a: Locator, b: Locator): Promise<boolean> => {
  const otro = await b.first().elementHandle();
  return a.first().evaluate((x, y) => Boolean(x.compareDocumentPosition(y as Node) & Node.DOCUMENT_POSITION_FOLLOWING), otro);
};

type Fila = Record<string, string>;
type Reporte = { id: string; modulo: string; periodo: string; mes: string; titulo: string; nota: string; sedeId: string | null; sede: string; filas: Fila[] };

// Como la página (filasDe): cada fila, un objeto de textos.
function filasDe(filas: unknown): Fila[] {
  if (!Array.isArray(filas)) return [];
  return filas
    .filter((f): f is Record<string, unknown> => typeof f === "object" && f !== null && !Array.isArray(f))
    .map((f) => Object.fromEntries(Object.entries(f).map(([clave, valor]) => [clave, typeof valor === "string" ? valor : ""])));
}
const lugarDe = (r: Reporte): string => (r.sede ? `Sede ${r.sede}` : "Toda la empresa");
const claveDe = (nombre: string): ClaseDeInventario => CLASES_DE_INVENTARIO.find((c) => c.nombre === nombre)?.clave ?? "materia_prima";
const idDelPedido = (r: Reporte, p: PedidoDeProveedor, k: number): string => `pedido-${r.id}-${p.nit || `sin-${k}`}`;

describe.skipIf(!activa)("Conciliación bancaria, Inventarios y Planeación de compras: las filas de «nada se perdió» (R57, A231)", { timeout: PRUEBA }, () => {
  let navegador: Browser;
  let sql: Base;
  const contextos: BrowserContext[] = [];
  const sesiones = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  const navs = new Map<string, Navegador>();
  const paginas = new Map<string, Page>();
  let reportes: Reporte[] = [];
  let creditos: string[] = [];
  // El mes con más reportes de cada módulo (el del demo: octubre de 2026).
  const mesDe = new Map<string, string>();
  let docsConciliacion = 0;

  const nav = (quien: string): Navegador => {
    const n = navs.get(quien);
    if (!n) throw new Error(`Sin sesión de ${quien}`);
    return n;
  };
  const delModulo = (modulo: string): Reporte[] => reportes.filter((r) => r.modulo === modulo && r.mes === mesDe.get(modulo));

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

  // R57: con JavaScript, una página por persona y ruta (escritorio). React manda las filas de una tabla grande en
  // segmentos aparte (`<table hidden id="S:…">`) que tests/_navegador.ts no vuelve a poner en su lugar: las filas se
  // cuentan aquí, donde el navegador ya los puso. Los paneles cerrados también están en el DOM.
  const vivas = new Map<string, Page>();
  async function vivo(quien: string, ruta: string): Promise<Page> {
    const llave = `${quien}|${ruta}`;
    const guardada = vivas.get(llave);
    if (guardada) return guardada;
    const p = await como(quien, ESCRITORIO);
    await ir(p, ruta);
    await p.locator("main [data-veredicto]").first().waitFor({ timeout: NAVEGACION });
    vivas.set(llave, p);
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

  async function veredicto(p: Page, frase: string, que: string): Promise<void> {
    const v = p.locator("main [data-veredicto]");
    expect(await v.count(), `${que}: un veredicto`).toBe(1);
    expect(await textoDe(v), `${que}: la frase`).toContain(frase);
    expect(await v.evaluate(toquesHasta), `${que}: a la vista`).toBe(0);
  }

  async function revisarAxe(p: Page, que: string): Promise<void> {
    const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), que).toEqual([]);
  }

  // La sugerencia (reporte) y el primer proveedor con algo por pedir y NIT (el que tiene «Copiar el pedido»).
  function conPedido(lista: Reporte[]): { r: Reporte; p: PedidoDeProveedor; k: number } | null {
    for (const r of lista) {
      const pedidos = pedidosPorProveedor(r.filas, { conTodo: true });
      const k = pedidos.findIndex((p) => p.nit !== "" && p.renglones.some(hayQueComprar));
      if (k >= 0) return { r, p: pedidos[k] as PedidoDeProveedor, k };
    }
    return null;
  }

  // Inventarios: el reporte (de una sede) con filas de Empaques y, si hay, de otra clase también.
  function conEmpaques(): Reporte | null {
    const lista = delModulo("inventarios").filter((r) => r.sedeId && filasPorClase(r.filas).some((g) => g.clase === "Empaques"));
    return lista.find((r) => filasPorClase(r.filas).length > 1) ?? lista[0] ?? null;
  }

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    for (const quien of [CECILIA, HERNAN, BRAYAN]) {
      const n = new Navegador();
      expect((await n.ingresar(quien)).destino, `${quien} entra`).not.toMatch(/^\/ingreso/);
      navs.set(quien, n);
    }
    const leidos = await sql<{ id: string; modulo: string; periodo: string; titulo: string; nota: string | null; sede_id: string | null; sede: string | null; filas: unknown }[]>`
      select r.id::text, r.modulo, r.periodo::text as periodo, r.titulo, r.nota, r.sede_id::text, s.nombre as sede, r.filas
      from reportes r left join sedes s on s.id = r.sede_id
      where r.empresa_id = ${EMPRESA} and r.modulo in ('conciliacion', 'inventarios', 'planeacion')
      order by r.generado_en`;
    reportes = leidos.map((r) => ({ id: r.id, modulo: r.modulo, periodo: r.periodo, mes: r.periodo.slice(0, 7), titulo: r.titulo, nota: r.nota ?? "", sedeId: r.sede_id, sede: r.sede ?? "", filas: filasDe(r.filas) }));
    for (const modulo of ["conciliacion", "inventarios", "planeacion"]) {
      const cuenta = new Map<string, number>();
      for (const r of reportes.filter((x) => x.modulo === modulo)) cuenta.set(r.mes, (cuenta.get(r.mes) ?? 0) + 1);
      const [mes] = [...cuenta].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0] ?? [];
      if (mes) mesDe.set(modulo, mes);
    }
    creditos = (await sql<{ numero: string }[]>`select numero::text from creditos where empresa_id = ${EMPRESA} order by desembolso`).map((c) => c.numero);
    const mesC = mesDe.get("conciliacion");
    if (mesC) {
      const [d] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${EMPRESA} and modulo = 'conciliacion' and estado = 'en_revision' and left(periodo::text, 7) = ${mesC}`;
      docsConciliacion = d?.n ?? 0;
    }
  }, 240_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    await sql?.end({ timeout: 5 });
  }, 120_000);

  // ---------- Conciliación bancaria (Contador: «cinco reportes abiertos y Créditos bancarios») ----------

  it("R57 · Conciliación 1 · una fila por reporte con su resultado, antes de los documentos; el detalle en el panel; «Créditos bancarios» con su «?»", async (contexto) => {
    const lista = delModulo("conciliacion");
    if (lista.length === 0) {
      contexto.skip("Conciliación bancaria no tiene reportes en esta base: corre `pnpm demo`.");
      return;
    }
    const mes = mesDe.get("conciliacion") as string;
    for (const quien of [CECILIA, HERNAN]) {
      const ruta = `/modulos/conciliacion?pestana=revisar&mes=${mes}`;
      const p = await html(quien, ruta);
      await veredicto(p, veredictoPorRevisar({ documentos: docsConciliacion, reportes: lista.length, conDiferencia: reportesConDiferencia("conciliacion", lista) }).frase, `${quien}: Conciliación Por revisar`);
      const v = await textoDe(p.locator("main [data-veredicto]"));
      const conDiferencia = reportesConDiferencia("conciliacion", lista);
      if (conDiferencia > 0) expect(v, `${quien}: cuántos con diferencia`).toContain(`${conDiferencia} ${conDiferencia === 1 ? "reporte con diferencia" : "reportes con diferencia"}`);
      const ul = p.locator('main ul[aria-label="Reportes"]');
      expect(await ul.count(), `${quien}: la lista de reportes`).toBe(1);
      expect(await ul.locator(":scope > li").count(), `${quien}: una fila por reporte`).toBe(lista.length);
      const docs = p.locator('main ul[aria-label="Documentos por revisar"]');
      if ((await docs.count()) > 0) expect(await antes(ul, docs), `${quien}: los reportes, antes de los documentos`).toBe(true);
      for (const r of lista) {
        const fila = p.locator(`main [data-panel-abre="reporte-${r.id}"]`);
        expect(await fila.count(), `${quien}: la fila de ${r.titulo} (${lugarDe(r)})`).toBe(1);
        expect(await fila.evaluate(toquesHasta), "a la vista").toBe(0);
        const t = enUnaLinea(await fila.textContent());
        expect(t, "el título").toContain(r.titulo);
        expect(t, "el lugar y el mes").toContain(`${lugarDe(r)} · ${mesLargo(r.periodo)}`);
        expect(t, `${r.titulo}: el resultado`).toContain(resultadoDeReporte(r).texto);
        expect(await p.locator(panel(`reporte-${r.id}`)).count(), "su panel, en el HTML").toBe(1);
        expect(await abierto(p.locator(panel(`reporte-${r.id}`))), "cerrado sin pedirlo").toBe(false);
        if (r.filas.length > 0) expect(await toques(p, `${panel(`reporte-${r.id}`)} table`), "la tabla, a uno o dos toques").toBeLessThanOrEqual(2);
      }
      // «Créditos bancarios»: una fila con el número y su «?»; la lista y «Dar de alta un crédito», en el panel.
      const fila = p.locator('main [data-panel-abre="creditos"]');
      expect(await fila.count(), `${quien}: la fila «Créditos bancarios»`).toBe(1);
      expect(await fila.evaluate(toquesHasta)).toBe(0);
      expect(await textoDe(fila)).toMatch(new RegExp(`^Créditos bancarios\\s*${creditos.length}$`));
      const q = p.locator(`main ${ayuda("Créditos bancarios")}`);
      expect(await q.count(), "su «?»").toBe(1);
      expect(await textoDe(q)).toContain("Con el alta y la tabla del banco");
      expect(await toques(p, `main ${ayuda("Créditos bancarios")} > :not(summary)`)).toBe(1);
      const hoja = p.locator(panel("creditos"));
      expect(await hoja.count(), "el panel, en el HTML").toBe(1);
      expect(await abierto(hoja)).toBe(false);
      const t = enUnaLinea(await hoja.textContent());
      for (const numero of creditos) expect(t, `el crédito ${numero}`).toContain(`Crédito ${numero}`);
      const alta = hoja.locator("details", { has: p.locator("summary", { hasText: "Dar de alta un crédito" }) });
      expect(await alta.count(), `${quien}: «Dar de alta un crédito»`).toBe(1);
      const form = alta.locator("form");
      for (const campo of ["numero", "banco", "sede", "valor", "tasa", "plazo", "desembolso"]) expect(await form.locator(`[name="${campo}"]`).count(), campo).toBe(1);
      expect(await form.locator("button[type='submit']", { hasText: "Dar de alta el crédito" }).count()).toBe(1);
      expect(await toques(p, `${panel("creditos")} form button[type='submit']`), "el alta, a dos toques").toBe(2);
      expect(await abierto((await html(quien, `${ruta}&panel=creditos`)).locator(panel("creditos"))), "?panel=creditos lo trae abierto").toBe(true);
    }
    // La sede no da de alta créditos.
    const s = await html(BRAYAN, `/modulos/conciliacion?pestana=revisar&mes=${mes}`);
    expect(await s.locator(`${panel("creditos")} form button`, { hasText: "Dar de alta el crédito" }).count(), "la sede no da de alta").toBe(0);
  }, PRUEBA);

  it("R57 · Conciliación 2 · el panel de Tarjeta de crédito, Créditos y Gastos bancarios trae las mismas filas que el reporte en la base", async (contexto) => {
    const lista = delModulo("conciliacion");
    const mes = mesDe.get("conciliacion");
    const mirados: string[] = [];
    for (const titulo of ["Tarjeta de crédito", "Créditos", "Gastos bancarios", "Extracto del banco", "Cierre de caja diario"]) {
      const r = lista.find((x) => x.titulo === titulo && x.filas.length > 0);
      if (!r) {
        if (["Tarjeta de crédito", "Créditos", "Gastos bancarios"].includes(titulo)) console.warn(`Sin reporte «${titulo}» con filas en esta base.`);
        continue;
      }
      const p = await html(CECILIA, `/modulos/conciliacion?pestana=revisar&mes=${mes}&panel=reporte-${r.id}`);
      const hoja = p.locator(panel(`reporte-${r.id}`));
      expect(await abierto(hoja), `${titulo}: ?panel= lo trae abierto`).toBe(true);
      expect(await textoDe(hoja.locator("h2").first()), `${titulo}: el título del panel`).toContain(`${r.titulo} · ${lugarDe(r)} · ${mesLargo(r.periodo)}`);
      if (r.nota) expect(await textoDe(hoja), `${titulo}: la nota`).toContain(enUnaLinea(r.nota).slice(0, 60));
      const filas = (await vivo(CECILIA, `/modulos/conciliacion?pestana=revisar&mes=${mes}`)).locator(`${panel(`reporte-${r.id}`)} table tbody tr`);
      expect(await filas.count(), `${titulo} (${lugarDe(r)}): las mismas filas que en la base`).toBe(r.filas.length);
      const plegada = hoja.locator("details", { has: p.locator("summary", { hasText: /^Ver las \d+ filas$/ }) });
      if (r.filas.length > 40) {
        expect(await textoDe(plegada.locator("summary")), `${titulo}: más de 40, plegadas`).toBe(`Ver las ${r.filas.length} filas`);
        expect(await toques(hoja, "table"), "a un toque dentro del panel abierto").toBe(1);
      } else {
        expect(await plegada.count(), `${titulo}: 40 o menos, a la vista`).toBe(0);
      }
      // Cada celda de la primera y la última fila, igual que en la base.
      const columnas = Object.keys(r.filas[0] ?? {}).filter((c) => c !== "sin_recalcular" && c !== "sin_recalcular_cuantas");
      for (const k of [0, r.filas.length - 1]) {
        const celdas = (await filas.nth(k).locator("td").allTextContents()).map(enUnaLinea);
        expect(celdas, `${titulo}: la fila ${k + 1}`).toEqual(columnas.map((c) => enUnaLinea(r.filas[k]?.[c] ?? "")));
      }
      mirados.push(titulo);
    }
    if (mirados.length === 0) contexto.skip("Conciliación bancaria no tiene reportes con filas en esta base: corre `pnpm demo`.");
    else for (const t of ["Tarjeta de crédito", "Créditos", "Gastos bancarios"]) expect.soft(mirados, `el reporte «${t}»`).toContain(t);
  }, PRUEBA);

  // ---------- Inventarios: «filtro por clase y una tabla de diez columnas por clase» ----------

  it("R57 · Inventarios 1 · el filtro por clase; una fila por clase con su resultado; la tabla, en el panel", async (contexto) => {
    const lista = delModulo("inventarios");
    if (lista.length === 0) {
      contexto.skip("Inventarios no tiene reportes en esta base: corre `pnpm demo`.");
      return;
    }
    const mes = mesDe.get("inventarios") as string;
    const ruta = `/modulos/inventarios?pestana=revisar&mes=${mes}`;
    const p = await html(CECILIA, ruta);
    const filtro = p.locator('main nav[aria-label="Clase de producto"] a');
    expect((await filtro.allTextContents()).map(enUnaLinea), "el filtro").toEqual(["Todas las clases", "Materia prima", "Aseo", "Empaques"]);
    expect(await filtro.first().evaluate(toquesHasta), "a la vista").toBe(0);
    expect(await filtro.first().getAttribute("aria-current"), "sin clase, «Todas las clases»").toBe("page");
    for (const [i, c] of CLASES_DE_INVENTARIO.entries()) expect(await filtro.nth(i + 1).getAttribute("href"), c.nombre).toMatch(new RegExp(`[?&]clase=${c.clave}\\b`));
    const ul = p.locator('main ul[aria-label="Reportes"]');
    const grupos = lista.flatMap((r) => filasPorClase(r.filas).map((g) => ({ r, ...g, clave: claveDe(g.clase) })));
    expect(await ul.locator(":scope > li").count(), "una fila por reporte y clase").toBe(grupos.length);
    for (const g of grupos) {
      const id = `reporte-${g.r.id}-${g.clave}`;
      const fila = p.locator(`main [data-panel-abre="${id}"]`);
      expect(await fila.count(), `la fila de ${g.clase} de ${lugarDe(g.r)}`).toBe(1);
      expect(await fila.evaluate(toquesHasta)).toBe(0);
      const t = enUnaLinea(await fila.textContent());
      expect(t, "la clase y cuántas").toContain(`${g.clase} (${g.filas.length})`);
      expect(t, "la sede y el reporte").toContain(`${lugarDe(g.r)} · ${g.r.titulo}`);
      expect(t, `${g.clase} de ${lugarDe(g.r)}: el resultado`).toContain(resultadoDeLaClase(g.filas).texto);
      const hoja = p.locator(panel(id));
      expect(await hoja.count(), "su panel, en el HTML").toBe(1);
      expect(await abierto(hoja)).toBe(false);
      expect(await (await vivo(CECILIA, ruta)).locator(`${panel(id)} table tbody tr`).count(), `${g.clase} de ${lugarDe(g.r)}: las filas de la clase`).toBe(g.filas.length);
      expect(await toques(p, `${panel(id)} table`), "la tabla, a uno o dos toques").toBeLessThanOrEqual(2);
      // Todas las columnas del reporte, en su orden (sin «clase», que ya dice la fila).
      const columnas = columnasDelReporte(g.filas).filter((c) => c !== "clase");
      expect(await (await vivo(CECILIA, ruta)).locator(`${panel(id)} table thead th`).count(), `${g.clase} de ${lugarDe(g.r)}: todas las columnas`).toBe(columnas.length);
    }
    // ?panel=reporte-<id> (sin clave) abre la primera clase de ese reporte.
    const r = lista[0] as Reporte;
    const primera = filasPorClase(r.filas)[0];
    if (primera) {
      const con = await html(CECILIA, `${ruta}&panel=reporte-${r.id}`);
      expect(await abierto(con.locator(panel(`reporte-${r.id}-${claveDe(primera.clase)}`))), "?panel=reporte-<id> abre su primera clase").toBe(true);
    }
  }, PRUEBA);

  it("R57 · Inventarios 2 · con «Empaques»: solo filas de Empaques; la fila trae su resultado y el panel su tabla y «Aquí se ve solo empaques.»", async (contexto) => {
    const r = conEmpaques();
    if (!r) {
      contexto.skip("Ningún conteo de Inventarios de una sede trae empaques en esta base: corre `pnpm demo`.");
      return;
    }
    const mes = mesDe.get("inventarios") as string;
    const empaques = filasPorClase(r.filas).find((g) => g.clase === "Empaques")?.filas ?? [];
    const ruta = `/modulos/inventarios?pestana=revisar&mes=${mes}&sede=${r.sedeId}&clase=empaque`;
    const p = await html(CECILIA, ruta);
    expect(await textoDe(p.locator('main nav[aria-label="Clase de producto"] a[aria-current="page"]')), "«Empaques», marcada").toBe("Empaques");
    const filas = p.locator('main ul[aria-label="Reportes"] > li');
    const textos = (await filas.allTextContents()).map(enUnaLinea);
    expect(textos.length, "alguna fila").toBeGreaterThan(0);
    for (const t of textos) expect(t, "solo Empaques").toMatch(/^Empaques \(\d+\)/);
    expect(await p.locator('main [data-panel-abre^="reporte-"]:not([data-panel-abre$="-empaque"])').count(), "ninguna fila de otra clase").toBe(0);
    const id = `reporte-${r.id}-empaque`;
    const fila = p.locator(`main [data-panel-abre="${id}"]`);
    expect(await fila.count(), `la fila de Empaques de ${lugarDe(r)}`).toBe(1);
    expect(await textoDe(fila), "su resultado").toContain(resultadoDeLaClase(empaques).texto);
    expect(await textoDe(fila)).toContain(`Empaques (${empaques.length})`);
    const con = await html(CECILIA, `${ruta}&panel=${id}`);
    const hoja = con.locator(panel(id));
    expect(await abierto(hoja), "?panel= lo trae abierto").toBe(true);
    expect(await textoDe(hoja.locator("h2").first()), "el título").toContain(`${r.titulo} · ${lugarDe(r)} · ${mesLargo(r.periodo)}`);
    const t = enUnaLinea(await hoja.textContent());
    expect(t, "la nota de la clase").toContain("Aquí se ve solo empaques.");
    expect(t).toContain(enUnaLinea(notaDeLaClase(r.nota, "empaque")).slice(0, 80));
    const enVivo = (await vivo(CECILIA, ruta)).locator(`${panel(id)} table tbody tr`);
    expect(await enVivo.count(), "las filas de Empaques").toBe(empaques.length);
    const productos = (await enVivo.locator("td:first-child").allTextContents()).map(enUnaLinea);
    expect(productos, "los productos de Empaques, en su orden").toEqual(empaques.map((f) => enUnaLinea(f["producto"])));
  }, PRUEBA);

  it("R57 · Inventarios 3 · las columnas: cinco a la vista y las demás al abrir «Ver todas las columnas» (con JavaScript)", async (contexto) => {
    const r = conEmpaques() ?? delModulo("inventarios").find((x) => x.filas.length > 0) ?? null;
    if (!r) {
      contexto.skip("Inventarios no tiene reportes con filas en esta base.");
      return;
    }
    const mes = mesDe.get("inventarios") as string;
    // La clase con menos filas (así la tabla no va plegada) y, entre las de Empaques, Empaques.
    const grupos = filasPorClase(r.filas);
    const g = grupos.find((x) => x.clase === "Empaques" && x.filas.length <= 40) ?? [...grupos].sort((a, b) => a.filas.length - b.filas.length)[0];
    if (!g) return;
    const columnas = columnasDelReporte(g.filas).filter((c) => c !== "clase");
    const aLaVista = columnasALaVista(columnas);
    expect(aLaVista.length, "la maqueta muestra cinco").toBe(5);
    const id = `reporte-${r.id}-${claveDe(g.clase)}`;
    for (const vista of [TELEFONO, ESCRITORIO]) {
      const p = await como(CECILIA, vista);
      await ir(p, `/modulos/inventarios?pestana=revisar&mes=${mes}&panel=${id}`);
      const hoja = p.locator(panel(id));
      await expect.poll(() => abierto(hoja), { timeout: 30_000 }).toBe(true);
      const plegada = hoja.locator("details:not([data-columnas])", { has: p.locator("summary", { hasText: /^Ver las \d+ filas$/ }) });
      if ((await plegada.count()) > 0) await plegada.locator("summary").click();
      const visibles = async (): Promise<string[]> => (await hoja.locator("table thead th").evaluateAll((ths) => ths.filter((th) => getComputedStyle(th).display !== "none" && (th as HTMLElement).offsetWidth > 0).map((th) => (th.textContent ?? "").trim())));
      const antesDeAbrir = await visibles();
      expect(antesDeAbrir.length, `${vista.width} px: cinco columnas a la vista`).toBe(5);
      const resumen = hoja.locator("details[data-columnas] > summary");
      expect(enUnaLinea(await resumen.textContent()), "«Ver todas las columnas (N)»").toBe(`Ver todas las columnas (${columnas.length})`);
      await resumen.click();
      await expect.poll(async () => (await visibles()).length, { timeout: 10_000, message: `${vista.width} px: todas al abrir` }).toBe(columnas.length);
      // Las celdas siguen a sus encabezados.
      const celdas = await hoja.locator("table tbody tr").first().locator("td").evaluateAll((tds) => tds.filter((td) => getComputedStyle(td).display !== "none").length);
      expect(celdas, "las celdas de la primera fila, todas").toBe(columnas.length);
    }
  }, PRUEBA);

  // ---------- Planeación de compras ----------

  it("R57 · Planeación 1 · «Calcular con los archivos de Inventarios», el botón principal de Fuentes (dueña); la colaboradora no lo tiene", async () => {
    const p = await html(CECILIA, "/modulos/planeacion?pestana=fuentes");
    const boton = p.locator("main form button[type='submit']", { hasText: "Calcular con los archivos de Inventarios" });
    expect(await boton.count(), "el botón").toBe(1);
    expect(await boton.evaluate(toquesHasta), "a la vista").toBe(0);
    // Es el principal: el único botón de envío a la vista de la pestaña (lo demás va en un panel o plegado).
    const principales = await p.locator("main button[type='submit']").evaluateAll((bs) => bs.filter((b) => !b.closest("dialog") && !b.closest("details")).map((b) => (b.textContent ?? "").trim()));
    expect(principales, "un solo botón principal").toEqual(["Calcular con los archivos de Inventarios"]);
    const s = await html(BRAYAN, "/modulos/planeacion?pestana=fuentes");
    expect(await s.locator("main button", { hasText: /^Calcular con los archivos/ }).count(), "la colaboradora no calcula").toBe(0);
    expect(await textoDe(s.locator("main"))).toContain("Lo calcula quien tenga permiso");
  });

  it("R57 · Planeación 2 · Por revisar: el veredicto; una sección por sede; una fila por proveedor; los renglones (siete columnas) y «Copiar el pedido», en la hoja", async (contexto) => {
    const lista = delModulo("planeacion");
    if (lista.length === 0) {
      contexto.skip("Planeación de compras no tiene sugerencias en esta base: corre `pnpm demo` o calcula.");
      return;
    }
    const mes = mesDe.get("planeacion") as string;
    const ruta = `/modulos/planeacion?pestana=revisar&mes=${mes}`;
    const p = await html(CECILIA, ruta);
    await veredicto(p, veredictoDePlaneacion({ ...resumenDePlaneacion(lista), calculado: true }).frase, "Planeación Por revisar");
    for (const r of lista) {
      const sede = lugarDe(r);
      const pedidos = pedidosPorProveedor(r.filas, { conTodo: true });
      const h3 = p.locator(`main h3[id="sede-${r.id}"]`);
      expect(await textoDe(h3), `${sede}: el título con el número de proveedores`).toBe(`${r.sede || "Toda la empresa"} ${pedidos.length}`);
      const q = p.locator(`main ${ayuda(`Cómo se calculó la sugerencia de ${sede}`)}`);
      expect(await q.count(), `${sede}: el «?» con la nota`).toBe(1);
      if (r.nota) expect(await textoDe(q)).toContain(enUnaLinea(r.nota).slice(0, 60));
      if (pedidos.length === 0) continue;
      const ul = p.locator(`main ul[aria-label="Proveedores de ${sede}"]`);
      expect(await ul.count(), `${sede}: la lista`).toBe(1);
      expect(await ul.locator(":scope > li").count(), `${sede}: una fila por proveedor`).toBe(pedidos.length);
      for (const [k, pedido] of pedidos.entries()) {
        const id = idDelPedido(r, pedido, k);
        const fila = p.locator(`main [data-panel-abre="${id}"]`);
        expect(await fila.count(), `${sede}: la fila de ${pedido.proveedor}`).toBe(1);
        expect(await fila.evaluate(toquesHasta)).toBe(0);
        const t = enUnaLinea(await fila.textContent());
        const esperado = filaDelPedido(pedido);
        expect(t).toContain(pedido.proveedor);
        expect(t, `${pedido.proveedor}: el detalle`).toContain(esperado.detalle);
        if (esperado.valor) expect(t, `${pedido.proveedor}: el total`).toContain(esperado.valor);
        const hoja = p.locator(panel(id));
        expect(await hoja.count(), "su hoja, en el HTML").toBe(1);
        expect(await abierto(hoja)).toBe(false);
        expect(await toques(p, `${panel(id)} table`), "los renglones, a un toque").toBe(1);
      }
      // Una hoja entera: la del primer proveedor con algo por pedir (o la primera).
      const k = Math.max(0, pedidos.findIndex((x) => x.renglones.some(hayQueComprar) && x.nit !== ""));
      const pedido = pedidos[k] as PedidoDeProveedor;
      const id = idDelPedido(r, pedido, k);
      const con = await html(CECILIA, `${ruta}&panel=${encodeURIComponent(id)}`);
      const hoja = con.locator(panel(id));
      expect(await abierto(hoja), `${id}: ?panel= la trae abierta`).toBe(true);
      const titulo = enUnaLinea(await hoja.locator("h2").first().textContent());
      expect(titulo, "el proveedor").toContain(pedido.proveedor);
      expect(titulo, "el subtítulo").toContain(`${r.titulo} · ${sede} · ${mesLargo(r.periodo)}`);
      const porPedir = pedido.renglones.filter(hayQueComprar).length;
      const t = enUnaLinea(await hoja.textContent());
      if (porPedir > 0) expect(t, "cuántos y el total").toContain(`${porPedir} por pedir · total estimado ${formatoPesos(pedido.total)}`);
      else expect(t).toContain("Alcanza: no hace falta pedirle nada");
      expect((await hoja.locator("table thead th").allTextContents()).map(enUnaLinea), "las siete columnas").toEqual(["Producto", "Comprar", "Costo estimado", "Existencia", "Consumo diario", "Clase", "Cómo se calculó"]);
      expect(await hoja.locator("table tbody tr").count(), "los renglones de ese proveedor").toBe(pedido.renglones.length);
      if (porPedir > 0 && pedido.nit !== "") {
        expect(await hoja.locator("button", { hasText: "Copiar el pedido" }).count(), "«Copiar el pedido»").toBe(1);
        expect(enUnaLinea(await hoja.locator("button", { hasText: "Copiar el pedido" }).textContent())).toBe(`Copiar el pedido para ${pedido.proveedor}`);
      }
    }
    // ?panel=reporte-<id> abre el primer proveedor de esa sede.
    const r = lista[0] as Reporte;
    const primero = pedidosPorProveedor(r.filas, { conTodo: true })[0];
    if (primero) expect(await abierto((await html(CECILIA, `${ruta}&panel=reporte-${r.id}`)).locator(panel(idDelPedido(r, primero, 0)))), "?panel=reporte-<id>").toBe(true);
  }, PRUEBA);

  it("R57 · Planeación 3 · «Copiar el pedido» copia el mismo texto que textoDelPedido (con JavaScript, la dueña en el escritorio)", async (contexto) => {
    const elegido = conPedido(delModulo("planeacion"));
    if (!elegido) {
      contexto.skip("Ninguna sugerencia de compra trae algo por pedir a un proveedor conocido en esta base.");
      return;
    }
    await copiar(CECILIA, ESCRITORIO, elegido);
  }, PRUEBA);

  it("R57 · Planeación 4 · la colaboradora (Brayan, Cable): no calcula, ve solo su sede, abre la hoja y copia (teléfono)", async (contexto) => {
    const lista = delModulo("planeacion");
    if (lista.length === 0) {
      contexto.skip("Planeación de compras no tiene sugerencias en esta base.");
      return;
    }
    const mes = mesDe.get("planeacion") as string;
    const p = await html(BRAYAN, `/modulos/planeacion?pestana=revisar&mes=${mes}`);
    const suyas = lista.filter((r) => r.sede === SEDE_DE_BRAYAN);
    const titulos = (await p.locator("main h3[id^='sede-']").allTextContents()).map(enUnaLinea);
    expect(titulos.length, "una sección por sugerencia de su sede").toBe(suyas.length);
    for (const t of titulos) expect(t, "solo su sede").toMatch(new RegExp(`^${SEDE_DE_BRAYAN} \\d+$`));
    const otras = await p.locator("main ul[aria-label^='Proveedores de ']").evaluateAll((uls) => uls.map((u) => u.getAttribute("aria-label")));
    for (const o of otras) expect(o, "ninguna lista de otra sede").toBe(`Proveedores de Sede ${SEDE_DE_BRAYAN}`);
    expect(await p.locator("main form button", { hasText: /^Calcular/ }).count(), "no calcula").toBe(0);
    await veredicto(p, veredictoDePlaneacion({ ...resumenDePlaneacion(suyas), calculado: suyas.length > 0 }).frase, "Brayan: Planeación Por revisar");
    const elegido = conPedido(suyas);
    if (!elegido) {
      contexto.skip(`La sugerencia de ${SEDE_DE_BRAYAN} no trae nada por pedir a un proveedor conocido: no hay pedido que copiar.`);
      return;
    }
    await copiar(BRAYAN, TELEFONO, elegido);
  }, PRUEBA);

  // Toca la fila del proveedor, espera la hoja, pulsa «Copiar el pedido para …» y lee el portapapeles o, sin él, el
  // texto seleccionado que queda a la vista (como R36 en recorrido-mi-sede).
  async function copiar(quien: string, vista: { width: number; height: number }, { r, p: pedido, k }: { r: Reporte; p: PedidoDeProveedor; k: number }): Promise<void> {
    const mes = mesDe.get("planeacion") as string;
    const id = idDelPedido(r, pedido, k);
    const p = await como(quien, vista);
    await p.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: URL_APP });
    await ir(p, `/modulos/planeacion?pestana=revisar&mes=${mes}`);
    await p.locator(`main [data-panel-abre="${id}"]`).click();
    const hoja = p.locator(panel(id));
    await expect.poll(() => abierto(hoja), { timeout: 30_000 }).toBe(true);
    const boton = hoja.getByRole("button", { name: `Copiar el pedido para ${pedido.proveedor}`, exact: true });
    expect(await boton.count(), "el botón, por su nombre accesible").toBe(1);
    await boton.click();
    await hoja.getByRole("status").filter({ hasText: /Pedido copiado|Selecciona el texto/ }).first().waitFor({ timeout: 10_000 });
    const esperado = textoDelPedido(r.sede || "sin sede", pedido);
    const copiado = await p.evaluate(() => navigator.clipboard.readText()).catch(() => "");
    if (copiado !== "") expect(copiado, "el portapapeles").toBe(esperado);
    else expect(await hoja.getByRole("textbox", { name: `Pedido para ${pedido.proveedor}` }).inputValue(), "el texto de respaldo").toBe(esperado);
  }

  // ---------- Con JavaScript: axe y desborde ----------

  for (const vista of [TELEFONO, ESCRITORIO]) it(`R57 · axe en 0 a ${vista.width} px con un panel abierto en Conciliación bancaria, Inventarios y Planeación de compras`, async (contexto) => {
    const d = await como(CECILIA, vista);
    let mirados = 0;
    const conc = delModulo("conciliacion");
    const tarjeta = conc.find((r) => r.titulo === "Tarjeta de crédito") ?? conc[0];
    if (tarjeta) {
      const id = `reporte-${tarjeta.id}`;
      await ir(d, `/modulos/conciliacion?pestana=revisar&mes=${tarjeta.mes}&panel=${id}`);
      await expect.poll(() => abierto(d.locator(panel(id))), { timeout: 30_000 }).toBe(true);
      await revisarAxe(d, `Conciliación, el panel de ${tarjeta.titulo}`);
      await ir(d, `/modulos/conciliacion?pestana=revisar&mes=${tarjeta.mes}&panel=creditos`);
      await expect.poll(() => abierto(d.locator(panel("creditos"))), { timeout: 30_000 }).toBe(true);
      await revisarAxe(d, "Conciliación, el panel de Créditos bancarios");
      mirados += 1;
    } else console.warn("Sin reportes de Conciliación: axe no mira su panel.");
    const inv = conEmpaques() ?? delModulo("inventarios")[0];
    const grupo = inv ? filasPorClase(inv.filas).find((g) => g.clase === "Empaques") ?? filasPorClase(inv.filas)[0] : undefined;
    if (inv && grupo) {
      const id = `reporte-${inv.id}-${claveDe(grupo.clase)}`;
      await ir(d, `/modulos/inventarios?pestana=revisar&mes=${inv.mes}&panel=${id}`);
      await expect.poll(() => abierto(d.locator(panel(id))), { timeout: 30_000 }).toBe(true);
      await revisarAxe(d, `Inventarios, el panel de ${grupo.clase}`);
      mirados += 1;
    } else console.warn("Sin reportes de Inventarios: axe no mira su panel.");
    const plan = conPedido(delModulo("planeacion"));
    if (plan) {
      const id = idDelPedido(plan.r, plan.p, plan.k);
      await ir(d, `/modulos/planeacion?pestana=revisar&mes=${plan.r.mes}&panel=${encodeURIComponent(id)}`);
      await expect.poll(() => abierto(d.locator(panel(id))), { timeout: 30_000 }).toBe(true);
      await revisarAxe(d, `Planeación, la hoja de ${plan.p.proveedor}`);
      mirados += 1;
    } else console.warn("Sin sugerencia de compra con pedido: axe no mira su hoja.");
    // #76: como las demás de la limpieza, sin nada que mirar se salta con su porqué (la base sembrada, después de los
    // recorridos que limpian sus reportes); sobre el demo mira los tres.
    if (mirados === 0) contexto.skip("Sin reportes de Conciliación ni de Inventarios ni pedido de Planeación en esta base: axe no mira ningún panel (corre `pnpm demo`).");
  }, PRUEBA);

  it("R57 · sin desborde a 320 px: la página con el panel de Inventarios abierto (la tabla desliza dentro del panel)", async (contexto) => {
    const inv = conEmpaques() ?? delModulo("inventarios").find((r) => r.filas.length > 0);
    if (!inv) {
      contexto.skip("Sin reportes de Inventarios en esta base.");
      return;
    }
    const grupo = filasPorClase(inv.filas).find((g) => g.clase === "Empaques") ?? (filasPorClase(inv.filas)[0] as { clase: string });
    const id = `reporte-${inv.id}-${claveDe(grupo.clase)}`;
    const d = await como(CECILIA, ESTRECHO);
    const desborda = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    // Si desborda, qué se sale (para la falla): los elementos más afuera cuyo borde derecho pasa del ancho.
    const quienSeSale = (p: Page) => p.evaluate(() => {
      const ancho = document.documentElement.clientWidth;
      const plegado = (e: Element): boolean => { const d = e.closest("details:not([open])"); return d !== null && e.closest("summary")?.parentElement !== d; };
      const sale = (e: Element | null): boolean => e !== null && e.getBoundingClientRect().right > ancho + 0.5 && !plegado(e);
      const fuera = [...document.querySelectorAll("body *")].filter((e) => sale(e) && !sale(e.parentElement));
      return `${document.documentElement.scrollWidth} > ${ancho}: ${fuera.slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${String(e.getAttribute("class") ?? "").slice(0, 50)} (${Math.round(e.getBoundingClientRect().right)} px; «${(e.closest("li, section, div")?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80)}»)`).join(" | ")}`;
    });
    await ir(d, `/modulos/inventarios?pestana=revisar&mes=${inv.mes}`);
    expect.soft(await desborda(d), `sin el panel: ${await quienSeSale(d)}`).toBe(false);
    await ir(d, `/modulos/inventarios?pestana=revisar&mes=${inv.mes}&panel=${id}`);
    const hoja = d.locator(panel(id));
    await expect.poll(() => abierto(hoja), { timeout: 30_000 }).toBe(true);
    expect(await desborda(d), `con el panel abierto: ${await quienSeSale(d)}`).toBe(false);
    // Con todas las columnas a la vista, tampoco: la tabla desliza dentro de su panel.
    const resumen = hoja.locator("details[data-columnas] > summary");
    if ((await resumen.count()) > 0) await resumen.click();
    expect(await desborda(d), `con todas las columnas: ${await quienSeSale(d)}`).toBe(false);
    const anchoDelPanel = await hoja.evaluate((x) => x.getBoundingClientRect().width);
    expect(anchoDelPanel, "el panel cabe en la pantalla").toBeLessThanOrEqual(ESTRECHO.width);
    for (const ruta of [`/modulos/conciliacion?pestana=revisar&mes=${mesDe.get("conciliacion") ?? ""}`, `/modulos/planeacion?pestana=revisar&mes=${mesDe.get("planeacion") ?? ""}`]) {
      if (ruta.endsWith("mes=")) continue;
      await ir(d, ruta);
      expect.soft(await desborda(d), `${ruta}: ${await quienSeSale(d)}`).toBe(false);
    }
  }, PRUEBA);
});
