// R18: «Tu día» de la auxiliar contable, la bandeja, el documento y «De las sedes», en un navegador de verdad
// (Playwright con Chromium), en el escritorio (1280×800). Cubre: Natalia entra y llega a /tu-dia, con cinco pasos en
// orden, cada uno un enlace, a lo sumo uno resaltado y el cupo en el paso 5 («quedan N de 100»); el menú de la
// auxiliar (Tu día; «Tu trabajo»: Bandeja, De las sedes, Módulos, Por enviar a World Office; Bitácora y Ayuda; sin Se
// aprueba solo ni Parámetros); aprobar en lote «Coinciden con su regla» desde Tu día, con su «Deshacer», y que el
// paso 5 cuente lo que quedó por enviar; abrir uno distinto y ver «Por qué tiene estos valores» (R53: la tarjeta
// de arriba con cuenta, centro de costo, sede y total, cada uno con su origen, y la hoja «Cambiar» del centro de
// costo); «De las sedes» (con el demo, el recibo nuevo de Brayan y el de Luz Dary que espera a la sede); el teclado (Tab por los cinco pasos con el foco visible; J en la bandeja); aprobar
// lo que coincide a dos toques o menos; y axe (WCAG 2.2 AA, sin violaciones serias ni críticas).
// Sirve con la base sembrada (`pnpm sembrar`) o con la del demo (`pnpm demo`); lo que solo existe en el demo se
// comprueba solo si la base es la del demo (trae meses antes de octubre de 2026). Si la base no tiene nada que
// coincida o nada distinto, el caso se salta diciendo por qué. Lo que aprueba lo deshace con «Deshacer»; si la
// ventana ya pasó, lo devuelve a «Por revisar» con la función de la base (ciclo_deshacer_aprobacion) después de
// alargar la ventana con la conexión de migraciones. Al terminar borra la bitácora que dejó.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/recorrido-tu-dia.test.ts
// Sin URL_APP (o sin ENTORNO=pruebas) queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { fechaEnBogota, hoy } from "../nucleo/tiempo";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { limpiarDesde } from "./_limpieza";
import { URL_APP } from "./_navegador";
import { EMPRESA, entrar, idDe, rpc } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const ESCRITORIO = { width: 1280, height: 800 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const NATALIA = "Natalia Restrepo";
const PASOS = [
  { titulo: "Leer lo nuevo", href: "/modulos/compras" },
  { titulo: "Aprobar lo que coincide", href: "/bandeja#coinciden" },
  { titulo: "Revisar lo distinto", href: "/bandeja" },
  { titulo: "Lo que mandan las sedes", href: "/de-las-sedes" },
  { titulo: "Enviar a World Office", href: "/salida" },
] as const;

// ---------------------------------------------------------------------------------------------------------------
// Utilidades del navegador (las de tests/recorrido-mi-sede.test.ts)
// ---------------------------------------------------------------------------------------------------------------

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

// axe con las reglas de WCAG 2.2 AA, como scripts/capturas.ts. Falla solo con violaciones serias o críticas.
async function sinViolacionesSerias(pagina: Page, donde: string): Promise<void> {
  const axe = await new AxeBuilder({ page: pagina }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const serias = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id} (${v.nodes.length})`);
  expect(serias, `axe en ${donde}`).toEqual([]);
}

// ---------------------------------------------------------------------------------------------------------------
// Tu día, la bandeja y el documento, por sus secciones
// ---------------------------------------------------------------------------------------------------------------

const lista = (pagina: Page): Locator => pagina.locator('main ol[aria-label="Tu día, en orden"]');
const pasos = (pagina: Page): Locator => lista(pagina).locator(":scope > li");
// R52: las secciones de la bandeja limpia se marcan con data-* (contrato de marcado de /bandeja).
const coinciden = (pagina: Page): Locator => pagina.locator("section[data-coinciden]");
const distintos = (pagina: Page): Locator => pagina.locator("section[data-distintos]");
const botonAprobarLas = (pagina: Page): Locator => coinciden(pagina).locator('button[name="grupo"][value="coinciden"]');

// Lo que dice el paso 5, en una línea.
async function textoDelPaso5(pagina: Page): Promise<string> {
  return (await pasos(pagina).nth(4).innerText()).replace(/\s+/g, " ").trim();
}

// R59: del paso 2 a la bandeja. Si es el que sigue, viene abierto y su botón está a la vista (1 toque); si no, se toca
// su cabecera para abrirlo y después su botón (2). Devuelve los toques.
async function alPaso2(pagina: Page): Promise<number> {
  let toques = 0;
  const boton = (): Locator => pasos(pagina).nth(1).locator('section[aria-labelledby="paso-actual"]').getByRole("link", { name: "Abrir la bandeja para aprobarlos" });
  if ((await boton().count()) === 0) {
    await pasos(pagina).nth(1).getByRole("link").first().click();
    toques += 1;
    await pagina.waitForURL((url) => url.searchParams.get("paso") === "2", { timeout: NAVEGACION });
    await boton().waitFor({ state: "visible", timeout: NAVEGACION });
  }
  await boton().click();
  return toques + 1;
}

// Cuántos documentos dice el paso 5 que esperan por enviar («N por enviar»; 0 si no lo dice).
const porEnviarEn = (texto: string): number => Number(/(\d+) por enviar/.exec(texto)?.[1] ?? "0");

// Cuántos quedaron por enviar según el aviso de la aprobación («N documentos aprobados: quedaron por enviar…»).
function porEnviarDelAviso(aviso: string): number {
  const m = /(\d+) documentos? aprobados?: (?:quedó|quedaron) por enviar/.exec(aviso);
  // R21: el paso 5 cuenta todo lo aprobado; el aviso aparte lo que quedó aprobado y no sale (sin ruta o sin cupo, R1).
  const retenidos = /(\d+) (?:quedó aprobado|quedaron aprobados) y no/.exec(aviso);
  return (m ? Number(m[1]) : 0) + (retenidos ? Number(retenidos[1]) : 0);
}

describe.skipIf(!activa)("recorrido de Tu día de la auxiliar, en el escritorio (R18)", () => {
  let navegador: Browser;
  let sql: Base;
  let inicio = "";
  let esDemo = false;
  let llegada = "";
  let sesion: Awaited<ReturnType<BrowserContext["storageState"]>> | null = null;
  const contextos: BrowserContext[] = [];
  // Los lotes que esta prueba aprobó y que todavía hay que devolver a «Por revisar».
  const lotesSinDeshacer = new Set<string>();

  async function comoNatalia(): Promise<Page> {
    if (!sesion) {
      const c = await navegador.newContext({ viewport: ESCRITORIO, locale: "es-CO" });
      contextos.push(c);
      const p = await c.newPage();
      await ir(p, "/ingreso");
      await p.getByLabel("Correo").fill(correoDe(NATALIA));
      await p.getByLabel("Contraseña", { exact: true }).fill(contrasenaDePrueba());
      await p.getByRole("button", { name: "Ingresar", exact: true }).click();
      await p.waitForURL((url) => !url.pathname.startsWith("/ingreso"), { timeout: NAVEGACION });
      await esperarContenido(p);
      llegada = new URL(p.url()).pathname;
      sesion = await c.storageState();
      await c.close();
    }
    const contexto = await navegador.newContext({ viewport: ESCRITORIO, locale: "es-CO", storageState: sesion });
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

  // Devuelve un lote a «Por revisar» aunque su ventana de 5 s ya haya pasado: la conexión de migraciones alarga la
  // ventana y la sesión de Natalia (quien aprobó) llama a la misma función que el botón «Deshacer».
  async function deshacerPorLaBase(lote: string): Promise<void> {
    await sql`update documentos set deshacer_hasta = now() + interval '1 minute'
              where empresa_id = ${EMPRESA} and deshacer_lote = ${lote} and estado = 'aprobado'`;
    const r = await rpc<{ revertidos: unknown[]; fallidos: unknown[] }>(await entrar("auxiliar"), "ciclo_deshacer_aprobacion", { p_lote: lote });
    expect(r.fallidos, `deshacer el lote ${lote} por la base`).toEqual([]);
    lotesSinDeshacer.delete(lote);
  }

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    const [ahora] = await sql<{ t: string }[]>`select now()::text as t`;
    inicio = ahora?.t ?? "";
    // La base del demo: la misma marca que exige tests/recorrido-demo.test.ts (la corrección de compra confirmada que
    // deja `pnpm demo`). Los meses viejos no bastan: la siembra de R11 también los trae, y un demo a medias también.
    const [marca] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where empresa_id = ${EMPRESA} and estado = 'confirmado' and cuerpo ->> 'operacion' = 'editarCompra'`;
    esDemo = (marca?.n ?? 0) === 1;
  }, 180_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    if (!sql || !inicio) return;
    try {
      for (const lote of [...lotesSinDeshacer]) await deshacerPorLaBase(lote).catch(() => undefined);
      if (esDemo) {
        // Sobre el demo no se llama limpiarDesde: devuelve las fuentes a «pendiente» y los recibos a la siembra, y
        // eso deshace el demo. Se borra solo lo que esta prueba pudo dejar: la bitácora de Natalia.
        const desde = sql`${inicio}::timestamptz`;
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and creado_en >= ${desde} and quien = ${idDe("auxiliar")}`;
      } else {
        await limpiarDesde(sql, EMPRESA, inicio);
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 180_000);

  // -------------------------------------------------------------------------------------------------------------
  // 1. Tu día
  // -------------------------------------------------------------------------------------------------------------

  it(
    "Natalia entra y llega a /tu-dia: «Hola, Natalia», cinco pasos en orden, cada uno un enlace, a lo sumo uno resaltado y el cupo en el paso 5",
    async () => {
      const p = await comoNatalia();
      expect(llegada, "la auxiliar llega a Tu día").toBe("/tu-dia");
      await ir(p, "/tu-dia");
      expect((await p.getByRole("heading", { level: 1 }).first().innerText()).trim()).toBe("Hola, Natalia");

      const filas = pasos(p);
      expect(await filas.count(), "cinco pasos").toBe(5);
      // R59 (una sola lista, maqueta 88-auxiliar.js): la cabecera de cada paso es un enlace que lo abre (?paso=n);
      // el abierto trae debajo su botón al lugar real. Antes cada paso era un enlace directo a ese lugar.
      for (const [i, paso] of PASOS.entries()) {
        const fila = filas.nth(i);
        expect(await fila.innerText(), `paso ${i + 1}`).toContain(paso.titulo);
        expect(await fila.getByRole("link").first().getAttribute("href"), `la cabecera del paso ${i + 1} lo abre`).toBe(`/tu-dia?paso=${i + 1}`);
      }
      expect(await lista(p).locator(':scope > li [aria-current="step"]').count(), "a lo sumo un paso actual").toBeLessThanOrEqual(1);
      expect(await textoDelPaso5(p)).toMatch(/quedan \d+ de 100/);
      // Lo del paso abierto va dentro de su paso, en una sola sección.
      expect(await p.locator('main section[aria-labelledby="paso-actual"]').count()).toBe(1);
      for (const [i, paso] of PASOS.entries()) {
        await ir(p, `/tu-dia?paso=${i + 1}`);
        const abierto = pasos(p).nth(i);
        expect(await abierto.getAttribute("data-abierto"), `?paso=${i + 1} abre el paso ${i + 1}`).toBe("");
        const destinos = await abierto.locator('section[aria-labelledby="paso-actual"] a').evaluateAll((as) => as.map((a) => a.getAttribute("href")));
        expect(destinos, `el paso ${i + 1} abierto lleva a su lugar`).toContain(paso.href);
      }
      await ir(p, "/tu-dia");

      // Debajo, lo devuelto por World Office (a la vista, con su número) y lo que espera a otros (plegado).
      expect((await p.locator("h2#esperando").innerText()).trim()).toBe("Esperando a otros");
      expect((await p.locator("h2#devuelto-wo").innerText()).trim()).toMatch(/^Devuelto por World Office( \d+)?$/);
      await sinViolacionesSerias(p, "/tu-dia");
    },
    PRUEBA,
  );

  // -------------------------------------------------------------------------------------------------------------
  // 2. El menú
  // -------------------------------------------------------------------------------------------------------------

  it(
    "el menú de la auxiliar: Tu día; «Tu trabajo» con Bandeja, De las sedes, Módulos y Por enviar a World Office; Bitácora y Ayuda; sin Se aprueba solo ni Parámetros",
    async () => {
      const p = await comoNatalia();
      await ir(p, "/tu-dia");
      const menu = p.locator("aside").getByRole("navigation", { name: "Menú" });
      await menu.getByRole("link", { name: /Tu día/ }).first().waitFor({ state: "visible", timeout: 10_000 });
      const esperadas: [RegExp, string | RegExp][] = [
        [/Tu día/, "/tu-dia"],
        [/^Bandeja/, "/bandeja"],
        [/De las sedes/, "/de-las-sedes"],
        [/Módulos/, /^\/modulos\//],
        [/Por enviar a World Office/, "/salida"],
        [/Bitácora/, "/bitacora"],
        [/Ayuda/, "/ayuda"],
      ];
      for (const [nombre, href] of esperadas) {
        const enlace = menu.getByRole("link", { name: nombre }).first();
        expect(await enlace.count(), `«${String(nombre)}» en el menú`).toBe(1);
        const destino = (await enlace.getAttribute("href")) ?? "";
        if (typeof href === "string") expect(destino, `a dónde lleva «${String(nombre)}»`).toBe(href);
        else expect(destino, `a dónde lleva «${String(nombre)}»`).toMatch(href);
      }
      const texto = await menu.innerText();
      expect(texto).toContain("Tu trabajo");
      expect(texto).not.toContain("Se aprueba solo");
      expect(texto).not.toContain("Parámetros");
      expect(await p.locator('aside a[href="/aprobacion"], aside a[href="/parametros"]').count(), "ni en la barra ni en Ajustes").toBe(0);

      for (const ruta of ["/aprobacion", "/parametros"]) {
        await ir(p, ruta);
        expect(await p.locator("main").innerText(), ruta).toContain("No tienes acceso a esta parte");
      }
    },
    PRUEBA,
  );

  // -------------------------------------------------------------------------------------------------------------
  // 3. Aprobar en lote
  // -------------------------------------------------------------------------------------------------------------

  it(
    "aprobar en lote desde Tu día: «Aprobar las N» deja el aviso con «Deshacer», el paso 5 cuenta lo que quedó por enviar y «Deshacer» lo devuelve a «Por revisar»",
    async (contexto) => {
      const p = await comoNatalia();
      await ir(p, "/tu-dia");
      const antes = await textoDelPaso5(p);

      // Desde Tu día: el paso 2 lleva a la bandeja (R59: abierto, con su botón; si no es el que sigue, se abre antes).
      let clics = await alPaso2(p);
      const paso2Abierto = clics === 1;
      await p.waitForURL((url) => url.pathname === "/bandeja", { timeout: NAVEGACION });
      await esperarContenido(p);
      if ((await botonAprobarLas(p).count()) === 0) {
        contexto.skip("La bandeja no tiene nada en «Coinciden con su regla» en esta base.");
        return;
      }
      // R52: el título lleva su número al lado («Coinciden con su regla» + número).
      expect((await coinciden(p).innerText()).replace(/\s+/g, " ").trim()).toMatch(/^Coinciden con su regla \d+/);
      const etiqueta = (await botonAprobarLas(p).innerText()).trim();
      expect(etiqueta).toMatch(/^Aprobar (las \d+|este documento)$/);

      await botonAprobarLas(p).click();
      clics += 1;
      await p.waitForURL((url) => url.pathname === "/bandeja" && url.searchParams.has("deshacer"), { timeout: NAVEGACION });
      const url = new URL(p.url());
      const lote = url.searchParams.get("deshacer") ?? "";
      expect(lote).toMatch(/^[0-9a-f-]{36}$/i);
      lotesSinDeshacer.add(lote);
      const deshacer = p.getByRole("button", { name: /^Deshacer/ }).first();
      await deshacer.waitFor({ state: "visible", timeout: NAVEGACION });
      // R59: 2 toques si el paso 2 es el que sigue; uno más si hay que abrirlo antes (antes, siempre 2).
      expect(clics, "aprobar lo que coincide desde Tu día").toBeLessThanOrEqual(paso2Abierto ? 2 : 3);

      // En otra pestaña, Tu día: el paso 5 suma lo que quedó por enviar (las compras que World Office causó y se
      // aprueban sin cambios quedan revisadas allá y no se envían).
      const otra = await p.context().newPage();
      await ir(otra, "/tu-dia");
      const despues = await textoDelPaso5(otra);
      const porEnviar = porEnviarDelAviso(url.searchParams.get("aviso") ?? "");
      if (porEnviar > 0) {
        expect(despues, "el paso 5 dice cuántos esperan").toMatch(/\d+ por enviar/);
        expect(porEnviarEn(despues), `paso 5 antes «${antes}», después «${despues}»`).toBe(porEnviarEn(antes) + porEnviar);
      } else {
        expect(porEnviarEn(despues), `paso 5 antes «${antes}», después «${despues}»`).toBe(porEnviarEn(antes));
      }
      expect(despues).toMatch(/quedan \d+ de 100/);
      await otra.close();

      // Deshacer: si la ventana sigue abierta, con el botón; si ya pasó, por la base.
      if (await deshacer.isVisible().catch(() => false)) {
        await deshacer.click();
        await p.waitForURL((u) => u.pathname === "/bandeja" && !u.searchParams.has("deshacer"), { timeout: NAVEGACION }).catch(() => undefined);
        await esperarContenido(p);
        const aviso = new URL(p.url()).searchParams.get("aviso") ?? "";
        if (aviso.startsWith("Se deshizo la aprobación")) lotesSinDeshacer.delete(lote);
      }
      if (lotesSinDeshacer.has(lote)) await deshacerPorLaBase(lote);
      const [quedan] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${EMPRESA} and deshacer_lote = ${lote} and estado = 'aprobado'`;
      expect(quedan?.n, "el lote volvió a «Por revisar»").toBe(0);
    },
    PRUEBA,
  );

  // -------------------------------------------------------------------------------------------------------------
  // 4. Uno distinto, con el porqué de cada valor
  // -------------------------------------------------------------------------------------------------------------

  it(
    "abrir uno distinto desde la bandeja: su fila abre el panel y «Abrir el documento completo» lleva a «Por qué tiene estos valores»: la tarjeta con Cuenta, Centro de costo, Sede y Total, cada uno con su origen, y «Cambiar» el centro de costo abre su hoja",
    async (contexto) => {
      const p = await comoNatalia();
      await ir(p, "/bandeja");
      // R52: la fila abre el panel del documento por dirección (?panel=doc-<id>); de ahí, el documento completo.
      const fila = distintos(p).locator('a[data-panel-abre^="doc-"]').first();
      if ((await fila.count()) === 0) {
        contexto.skip("La bandeja no tiene documentos distintos en esta base.");
        return;
      }
      const id = ((await fila.getAttribute("data-panel-abre")) ?? "").replace(/^doc-/, "");
      const href = `/documentos/${id}`;
      await fila.click();
      await p.waitForURL((url) => url.pathname === "/bandeja" && url.searchParams.get("panel") === `doc-${id}`, { timeout: NAVEGACION });
      const panel = p.locator(`dialog#documento[data-panel-documento="${id}"]`);
      await panel.waitFor({ state: "visible", timeout: NAVEGACION });
      await panel.getByRole("link", { name: "Abrir el documento completo" }).click();
      await p.waitForURL((url) => url.pathname === href, { timeout: NAVEGACION });
      await esperarContenido(p);

      // R53: «Por qué tiene estos valores» es la tarjeta de arriba (su título, solo para lector de pantalla) con cuatro
      // datos: cuenta, centro de costo, sede y total, cada uno con su valor y su origen (antes, tres filas: «Cuenta»,
      // «Sede y centro de costo» y «Total»).
      const valores = p.locator('section[aria-labelledby="valores"]');
      expect(((await p.locator("h2#valores").textContent()) ?? "").trim()).toBe("Por qué tiene estos valores");
      const filas = valores.locator("dl > div[data-dato]");
      expect(await filas.count(), "cuatro datos").toBe(4);
      const nombres: string[] = [];
      for (let i = 0; i < 4; i += 1) {
        const fila = filas.nth(i);
        nombres.push((await fila.locator("dt").innerText()).trim());
        expect((await fila.locator("dd[data-valor]").innerText()).trim(), `valor de ${nombres[i] ?? ""}`).not.toBe("");
        expect((await fila.locator("dd[data-origen]").innerText()).trim(), `origen de ${nombres[i] ?? ""}`).not.toBe("");
      }
      expect(nombres).toEqual(["Cuenta", "Centro de costo", "Sede", "Total"]);
      expect(await filas.evaluateAll((divs) => divs.map((d) => d.getAttribute("data-dato")))).toEqual(["cuenta", "centro", "sede", "total"]);
      // «Cambiar» el centro de costo abre su hoja con un desplegable por renglón (las opciones de «Líneas») y
      // «Guardar la corrección»; se cierra con Escape sin guardar nada.
      const cambiarCentro = valores.locator('button[data-panel-abre="cambiar-centro"]');
      if ((await cambiarCentro.count()) > 0) {
        await cambiarCentro.click();
        const hoja = p.locator("dialog#cambiar-centro");
        await hoja.waitFor({ state: "visible", timeout: NAVEGACION });
        expect(await hoja.locator('select[name^="centro:"]').count(), "un desplegable de centro de costo por renglón").toBeGreaterThan(0);
        expect(await hoja.getByRole("button", { name: "Guardar la corrección" }).count()).toBe(1);
        await p.keyboard.press("Escape");
        await hoja.waitFor({ state: "hidden", timeout: NAVEGACION });
      }
      // Si la sede dijo que llegó distinto, el aviso lo dice con sus palabras.
      const dijo = p.getByText(/^Lo que dijo la sede: /);
      if ((await dijo.count()) > 0) expect((await dijo.first().innerText()).trim()).toMatch(/^Lo que dijo la sede: .+\.$/);
      await sinViolacionesSerias(p, href);
    },
    PRUEBA,
  );

  // -------------------------------------------------------------------------------------------------------------
  // 5. De las sedes
  // -------------------------------------------------------------------------------------------------------------

  it(
    "De las sedes: Nuevo, Devuelto (espera a la sede), Lo que dijeron las sedes y Cajas; con el demo, el recibo de Brayan y el de Luz Dary",
    async () => {
      const p = await comoNatalia();
      await ir(p, "/de-las-sedes");
      expect((await p.getByRole("heading", { level: 1 }).first().innerText()).trim()).toBe("De las sedes");
      const seccion = (id: string): Locator => p.locator(`main section[aria-labelledby="${id}"]`);
      for (const [id, titulo] of [["nuevo", "Nuevo"], ["devuelto", "Devuelto, espera a la sede"], ["dijeron", "Lo que dijeron las sedes"], ["cajas", "Cajas"]] as const) {
        expect(await seccion(id).count(), `la sección «${titulo}»`).toBe(1);
        expect((await p.locator(`h2#${id}`).innerText()).replace(/\s+/g, " ").trim(), `el título de «${titulo}»`).toContain(titulo);
      }
      if (esDemo) {
        const nuevo = await seccion("nuevo").innerText();
        expect(nuevo, "el recibo nuevo de Brayan").toMatch(/Brayan/);
        expect(nuevo).toContain("Cable");
        const devuelto = await seccion("devuelto").innerText();
        expect(devuelto, "el recibo de Luz Dary que espera a la sede").toMatch(/Luz Dary/);
        expect(devuelto).toContain("Circunvalar");
        expect(devuelto).toContain("Espera a la sede");
      }
      await sinViolacionesSerias(p, "/de-las-sedes");
    },
    PRUEBA,
  );

  // -------------------------------------------------------------------------------------------------------------
  // 6. Teclado
  // -------------------------------------------------------------------------------------------------------------

  it(
    "con teclado: Tab recorre los cinco pasos en orden con el foco visible; en la bandeja, J lleva a la primera casilla sin salir de /bandeja",
    async (contexto) => {
      const p = await comoNatalia();
      await ir(p, "/tu-dia");
      await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

      const vistos: string[] = [];
      for (let i = 0; i < 80 && vistos.length < 5; i += 1) {
        await p.keyboard.press("Tab");
        const foco = await p.evaluate(() => {
          const activo = document.activeElement;
          if (!(activo instanceof HTMLElement)) return null;
          // R59: cuentan las cabeceras de los pasos (el enlace que abre cada uno); el botón del paso abierto va en medio.
          const enPasos = activo.closest('ol[aria-label="Tu día, en orden"]') !== null && activo.closest('section[aria-labelledby="paso-actual"]') === null;
          const estilo = getComputedStyle(activo);
          const visible = (estilo.outlineStyle !== "none" && estilo.outlineWidth !== "0px") || (estilo.boxShadow !== "none" && estilo.boxShadow !== "");
          return { enPasos, href: activo.getAttribute("href") ?? "", visible };
        });
        if (!foco?.enPasos) continue;
        expect(foco.visible, `el foco se ve en el paso ${vistos.length + 1}`).toBe(true);
        vistos.push(foco.href);
      }
      expect(vistos, "Tab llega a los cinco pasos, en orden").toEqual(PASOS.map((_, i) => `/tu-dia?paso=${i + 1}`));

      await ir(p, "/bandeja");
      // R52: las casillas de lo que coincide van ocultas (la T las marca); J recorre las de «Distintos».
      const casillas = p.locator('form#bandeja input[type="checkbox"][name="doc"]:not([hidden])');
      if ((await casillas.count()) === 0) {
        contexto.skip("La bandeja no tiene documentos distintos (con casilla a la vista) en esta base.");
        return;
      }
      await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await p.keyboard.press("j");
      await p.waitForTimeout(300);
      const enCasilla = await p.evaluate(() => {
        const activo = document.activeElement;
        return activo instanceof HTMLInputElement && activo.type === "checkbox" && activo.name === "doc" && activo.closest("form#bandeja") !== null;
      });
      expect(enCasilla, "J lleva el foco a una casilla de la bandeja").toBe(true);
      const primera = await p.evaluate(() => {
        const visibles = [...document.querySelectorAll<HTMLInputElement>('form#bandeja input[type="checkbox"][name="doc"]')].filter((c) => c.checkVisibility());
        return visibles[0] === document.activeElement;
      });
      expect(primera, "la primera casilla a la vista").toBe(true);
      expect(new URL(p.url()).pathname, "sin perder la página").toBe("/bandeja");
    },
    PRUEBA,
  );

  // -------------------------------------------------------------------------------------------------------------
  // 7. Toques
  // -------------------------------------------------------------------------------------------------------------

  it(
    "aprobar lo que coincide cuesta dos toques desde Tu día: el paso 2 (o el botón del paso actual) y «Aprobar las N» (sin oprimirlo)",
    async (contexto) => {
      const p = await comoNatalia();
      await ir(p, "/tu-dia");
      let clics = 0;
      const lista2 = p.locator('main ol[aria-label="Tu día, en orden"]');
      if ((await lista2.count()) === 0) throw new Error(`/tu-dia no mostró sus pasos: ${(await p.locator("main").innerText()).slice(0, 300)}`);
      if (/Nada que coincida/.test(await pasos(p).nth(1).innerText())) {
        contexto.skip("Nada coincide con su regla en esta base (el paso 2 dice «Nada que coincida»).");
        return;
      }
      // Si el paso actual es el 2, su botón lleva directo a lo que coincide; si no, se abre el paso 2 y su botón (R59).
      clics += await alPaso2(p);
      const paso2Abierto = clics === 1;
      await p.waitForURL((url) => url.pathname === "/bandeja", { timeout: NAVEGACION });
      await esperarContenido(p);
      if ((await botonAprobarLas(p).count()) === 0) {
        contexto.skip("La bandeja no tiene nada en «Coinciden con su regla» en esta base.");
        return;
      }
      // El segundo toque sería «Aprobar las N»: está a la vista, sin abrir nada antes. No se oprime (el caso 3 ya
      // aprueba y deshace).
      await expect(botonAprobarLas(p).isVisible()).resolves.toBe(true);
      clics += 1;
      expect(clics).toBeLessThanOrEqual(paso2Abierto ? 2 : 3);
    },
    PRUEBA,
  );

  // -------------------------------------------------------------------------------------------------------------
  // 8. R41.5: el buzón leído solo (B131)
  // -------------------------------------------------------------------------------------------------------------

  it(
    "R41.5: sin lectura sola, la tarjeta del buzón dice «Se lee cuando alguien oprime «Leer el buzón».»; con una lectura sola anotada hoy, dice «Se lee sola cada día a las 6:00 a. m.» y «…, sola», y el paso 1 de Tu día «hecho a las … (sola)»; Nómina no le abre",
    async () => {
      const p = await comoNatalia();
      const tarjeta = async () => (await p.locator("main").innerText()).replace(/\s+/g, " ");
      // Sola, solo si la base la anotó así: la que deja esta prueba se borra al final.
      const [sola] = await sql<{ n: number }[]>`select count(*)::int as n from buzon_registro where empresa_id = ${EMPRESA} and origen = 'sola' and ok and leido_en > now() - interval '48 hours'`;
      // R56: el buzón es una fila («Buzón de recepción», con la última lectura); cómo se lee va en su panel (?panel=buzon).
      await ir(p, "/modulos/compras?pestana=fuentes&panel=buzon");
      if ((sola?.n ?? 0) === 0) {
        expect(await tarjeta()).toContain("Se lee cuando alguien oprime «Leer el buzón».");
        expect(await tarjeta()).not.toContain("Se lee sola");
      }
      const [anotada] = await sql<{ id: string }[]>`insert into buzon_registro (empresa_id, origen, ok, nuevos) values (${EMPRESA}, 'sola', true, 0) returning id`;
      const otras: string[] = [];
      try {
        // R56: la última lectura sale también en la fila, con el panel cerrado.
        await ir(p, "/modulos/compras?pestana=fuentes");
        expect(await tarjeta()).toMatch(/Última lectura: [^.]+ [ap]\. m\., sola\./);
        await ir(p, "/modulos/compras?pestana=fuentes&panel=buzon");
        expect(await tarjeta()).toContain("Se lee sola cada día a las 6:00 a. m.");
        expect(await tarjeta()).toMatch(/Última lectura: [^.]+ [ap]\. m\., sola\./);
        await sinViolacionesSerias(p, "Compras, el buzón leído solo");
        // #66: Tu día solo cuenta lo del día que muestra. Con FECHA_DEMO ese día no es el de hoy, y la lectura de arriba
        // (anotada ahora) cae después: se anota otra al mediodía de ese día, en hora de Bogotá (R48 la vio fallar así).
        const diaMostrado = hoy();
        if (diaMostrado !== fechaEnBogota(new Date())) {
          const [enElDia] = await sql<{ id: string }[]>`insert into buzon_registro (empresa_id, origen, ok, nuevos, leido_en) values (${EMPRESA}, 'sola', true, 0, ${`${diaMostrado}T17:00:00Z`}) returning id`;
          if (enElDia) otras.push(enElDia.id);
        }
        await ir(p, "/tu-dia");
        expect(await pasos(p).first().innerText()).toMatch(/hecho a las \d{1,2}:\d{2} [ap]\. m\. \(sola\)/i);
        await sinViolacionesSerias(p, "/tu-dia con el buzón leído solo");
      } finally {
        await sql`delete from buzon_registro where id = ${anotada?.id ?? ""}`;
        for (const id of otras) await sql`delete from buzon_registro where id = ${id}`;
      }
      // La auxiliar no tiene la Nómina (ni el aviso de la planilla).
      await ir(p, "/modulos/nomina?mes=2026-10");
      expect(await p.locator("main").innerText()).toContain("No tienes acceso a esta parte");
    },
    PRUEBA,
  );
});
