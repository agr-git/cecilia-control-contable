// R12: el marco nuevo, recorrido en un navegador de verdad (Playwright con Chromium), en el teléfono (390×844) y en el
// escritorio (1360×900). Cubre: la barra por secciones de cada rol (components/marco/navegacion.ts, navegacionDe), el
// panel de Ajustes (solo dueña y contador) con su foco, Escape y el toque fuera; la cima «Ajustes › …» y el foco en el
// título al cambiar de pantalla; el cajón del teléfono (abrir, Escape, Ajustes dentro con «Volver al menú»); Ctrl K
// («Ir a una pantalla»); y el selector de meses (sin desborde de lado en 390 y 320 px, octubre elegido, diciembre
// apagado, un mes de un grupo plegado a dos toques y octubre a uno). Sirve con la base recién sembrada (solo octubre
// de 2026) y con la del demo (catorce meses): el grupo «2025» solo se exige si existe.
// Solo lee: entra con el correo y la contraseña de prueba de cada persona en /ingreso (R22) y no envía ningún formulario que escriba en la base.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/recorrido-marco.test.ts
// Sin URL_APP queda saltada.
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { navegacionDe } from "../components/marco/navegacion";
import type { Rol } from "../nucleo/permisos";
import { URL_APP } from "./_navegador";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const QUIEN: Record<Rol, string> = { dueno: "Cecilia Marulanda", contador: "Hernán Ospina", auxiliar: "Natalia Restrepo", colaborador: "Luz Dary Henao" };
const SEDE: Partial<Record<Rol, string>> = { colaborador: "Circunvalar" };
const ROLES: Rol[] = ["dueno", "contador", "auxiliar", "colaborador"];
const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1360, height: 900 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const exacto = (texto: string): RegExp => new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);

async function esperarContenido(pagina: Page): Promise<void> {
  await pagina.waitForLoadState("load", { timeout: NAVEGACION });
  await pagina
    .waitForFunction(() => !/Cargando…|Preparando el resumen/.test(document.body.innerText), undefined, { timeout: NAVEGACION })
    .catch(() => undefined);
  await pagina.waitForTimeout(400);
}

async function ir(pagina: Page, ruta: string): Promise<void> {
  await pagina.goto(new URL(ruta, URL_APP).toString(), { timeout: NAVEGACION });
  await esperarContenido(pagina);
}

// El foco: el elemento activo, descrito para leerlo en un fallo.
const foco = (pagina: Page): Promise<string> =>
  pagina.evaluate(() => {
    const e = document.activeElement;
    if (!e) return "(nada)";
    return `${e.tagName.toLowerCase()}|${e.getAttribute("aria-label") ?? ""}|${(e.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80)}`;
  });

const focoDentro = (pagina: Page, selector: string): Promise<boolean> =>
  pagina.evaluate((s) => {
    const c = document.querySelector(s);
    return Boolean(c && document.activeElement && c.contains(document.activeElement));
  }, selector);

const abierto = (dialogo: Locator): Promise<boolean> => dialogo.evaluate((d) => (d as HTMLDialogElement).open);

describe.skipIf(!activa)("recorrido del marco: barra, Ajustes, cajón, Ir a… y selector de meses (R12)", () => {
  let navegador: Browser;
  // La sesión de cada persona, una sola vez: se entra con su correo y se reusa la cookie en cada vista.
  const sesiones = new Map<Rol, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  const contextos: BrowserContext[] = [];
  const errores = new Set<string>();

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    navegador = await chromium.launch();
  }, NAVEGACION);

  afterAll(async () => {
    if (errores.size > 0) console.log(`Errores en la consola del navegador (no hacen fallar la prueba):\n${[...errores].join("\n")}`);
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
  });

  async function como(rol: Rol, vista: { width: number; height: number }): Promise<Page> {
    let estado = sesiones.get(rol);
    if (!estado) {
      const c = await navegador.newContext({ viewport: ESCRITORIO, locale: "es-CO" });
      contextos.push(c);
      const p = await c.newPage();
      await ir(p, "/ingreso");
      await p.getByLabel("Correo").fill(correoDe(QUIEN[rol]));
      await p.getByLabel("Contraseña", { exact: true }).fill(contrasenaDePrueba());
      await p.getByRole("button", { name: "Ingresar", exact: true }).click();
      await p.waitForURL((url) => !url.pathname.startsWith("/ingreso"), { timeout: NAVEGACION });
      await esperarContenido(p);
      estado = await c.storageState();
      sesiones.set(rol, estado);
      await c.close();
    }
    const contexto = await navegador.newContext({ viewport: vista, locale: "es-CO", storageState: estado });
    contextos.push(contexto);
    // El indicador de Next en desarrollo («N», «1 Issue») flota abajo a la izquierda, encima de «Ajustes»: no existe
    // en producción y se esconde aquí. Lo que reporta (errores de la consola) se anota y se imprime al final.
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
    pagina.on("console", (m) => {
      if (m.type() === "error") errores.add(`${QUIEN[rol]} ${new URL(pagina.url()).pathname}: ${m.text().replace(/\s+/g, " ").slice(0, 200)}`);
    });
    pagina.setDefaultTimeout(NAVEGACION);
    return pagina;
  }

  const inicioDe = (rol: Rol): string => navegacionDe(rol).secciones[0]?.entradas[0]?.ruta ?? "/";

  // R29 (#4): con `pnpm dev:doble`, que es como se graba, no se ve el indicador «N» de Next (next.config.ts,
  // `devIndicators: false`, desde R21). Contexto propio, sin el estilo que esconde `nextjs-portal` en las demás.
  it("teléfono y escritorio, Cecilia Marulanda: no se ve el indicador «N» de Next (#4)", async () => {
    await como("dueno", ESCRITORIO); // deja guardada la sesión
    for (const vista of [TELEFONO, ESCRITORIO]) {
      const contexto = await navegador.newContext({ viewport: vista, locale: "es-CO", storageState: sesiones.get("dueno") });
      contextos.push(contexto);
      const pagina = await contexto.newPage();
      for (const ruta of ["/panel", "/limites"]) {
        await ir(pagina, ruta);
        const indicador = await pagina.evaluate(() => {
          const portales = [...document.querySelectorAll("nextjs-portal")];
          const dentro = portales.flatMap((p) => [...(p.shadowRoot?.querySelectorAll("[data-nextjs-dev-tools-button], [data-next-badge-root], [data-next-badge], #devtools-indicator") ?? [])]);
          return dentro.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map((e) => e.outerHTML.slice(0, 120));
        });
        expect(indicador, `${vista.width} px ${ruta}`).toEqual([]);
      }
    }
  }, PRUEBA);

  // 1. Escritorio, cada rol.
  for (const rol of ROLES) {
    it(`escritorio, ${QUIEN[rol]}: la barra muestra sus secciones; Ajustes ${navegacionDe(rol).ajustes.length > 0 ? "abre, recibe el foco y se cierra con Escape y con un toque fuera" : "no existe"}`, async () => {
      const nav = navegacionDe(rol, { sede: SEDE[rol] });
      const pagina = await como(rol, ESCRITORIO);
      await ir(pagina, inicioDe(rol));
      const barra = pagina.locator("aside");
      await expect(barra.isVisible()).resolves.toBe(true);
      const menu = barra.getByRole("navigation", { name: "Menú" });
      for (const s of nav.secciones) {
        if (s.titulo) expect(await menu.getByRole("heading", { level: 2, name: s.titulo }).count(), `título «${s.titulo}»`).toBe(1);
        for (const e of s.entradas) expect(await menu.getByRole("link", { name: exacto(e.nombre) }).count(), `entrada «${e.nombre}»`).toBeGreaterThanOrEqual(1);
      }
      const botonAjustes = barra.getByRole("button", { name: /^Ajustes/ });
      expect(await barra.getByRole("button", { name: "Salir" }).count()).toBe(1);
      if (nav.ajustes.length === 0) {
        expect(await botonAjustes.count(), "la auxiliar y la colaboradora no tienen Ajustes").toBe(0);
        return;
      }
      expect(await botonAjustes.count()).toBe(1);
      expect(await botonAjustes.getAttribute("aria-expanded")).toBe("false");

      // Abrir: los grupos de Ajustes y el foco en su primer enlace.
      await botonAjustes.click();
      const panel = pagina.getByRole("region", { name: "Ajustes" });
      await panel.waitFor({ state: "visible" });
      expect(await botonAjustes.getAttribute("aria-expanded")).toBe("true");
      for (const g of nav.ajustes) {
        if (g.titulo) expect(await panel.getByRole("heading", { level: 3, name: g.titulo }).count(), `grupo «${g.titulo}»`).toBe(1);
        for (const e of g.entradas) expect(await panel.getByRole("link", { name: exacto(e.nombre) }).count(), `ajuste «${e.nombre}»`).toBe(1);
      }
      const primero = nav.ajustes[0]?.entradas[0]?.nombre ?? "";
      await expect.poll(() => foco(pagina), { timeout: 5_000 }).toMatch(new RegExp(`^a\\|.*${primero}`));

      // Escape: se cierra y el foco vuelve a «Ajustes».
      await pagina.keyboard.press("Escape");
      await panel.waitFor({ state: "detached" });
      expect(await botonAjustes.getAttribute("aria-expanded")).toBe("false");
      await expect.poll(() => foco(pagina), { timeout: 5_000 }).toMatch(/^button\|\|.*Ajustes/);

      // Un toque en el contenido lo cierra.
      await botonAjustes.click();
      await panel.waitFor({ state: "visible" });
      await pagina.locator("main").click({ position: { x: 4, y: 4 } });
      await panel.waitFor({ state: "detached" });
      expect(await botonAjustes.getAttribute("aria-expanded")).toBe("false");
    }, PRUEBA);
  }

  // 2. Escritorio, dueña: de Ajustes a Personas y accesos.
  it("escritorio, Cecilia Marulanda: Ajustes › Personas y accesos en la cima y el foco en el título", async () => {
    const pagina = await como("dueno", ESCRITORIO);
    await ir(pagina, "/panel");
    await pagina.locator("aside").getByRole("button", { name: /^Ajustes/ }).click();
    await pagina.getByRole("region", { name: "Ajustes" }).getByRole("link", { name: "Personas y accesos" }).click();
    await pagina.waitForURL((url) => url.pathname === "/accesos", { timeout: NAVEGACION });
    await esperarContenido(pagina);
    const cima = pagina.locator("header p").first();
    await expect.poll(async () => (await cima.innerText()).replace(/\s+/g, " ").trim(), { timeout: 10_000 }).toBe("Ajustes › Personas y accesos");
    await expect.poll(() => pagina.evaluate(() => document.activeElement === document.querySelector("main h1")), { timeout: 10_000 }).toBe(true);
    expect(await pagina.locator("aside").getByRole("button", { name: /^Ajustes/ }).getAttribute("aria-expanded")).toBe("false");
  }, PRUEBA);

  // 3. Teléfono, cada rol: el cajón.
  for (const rol of ROLES) {
    it(`teléfono, ${QUIEN[rol]}: el cajón abre, recibe el foco y se cierra con Escape${rol === "dueno" ? "; Ajustes reemplaza al menú" : ""}`, async () => {
      const nav = navegacionDe(rol, { sede: SEDE[rol] });
      const pagina = await como(rol, TELEFONO);
      await ir(pagina, inicioDe(rol));
      expect(await pagina.locator("aside").isVisible(), "la barra no se ve en el teléfono").toBe(false);
      const botonMenu = pagina.getByRole("button", { name: "Abrir el menú" });
      const cajon = pagina.locator('dialog[aria-label="Menú"]');
      expect(await abierto(cajon)).toBe(false);

      await botonMenu.click();
      await expect.poll(() => abierto(cajon), { timeout: 5_000 }).toBe(true);
      await expect.poll(() => focoDentro(pagina, 'dialog[aria-label="Menú"]'), { timeout: 5_000 }).toBe(true);
      const menu = cajon.getByRole("navigation", { name: "Menú" });
      for (const s of nav.secciones) for (const e of s.entradas) expect(await menu.getByRole("link", { name: exacto(e.nombre) }).count(), `entrada «${e.nombre}»`).toBeGreaterThanOrEqual(1);
      expect(await cajon.getByRole("button", { name: "Salir" }).count()).toBe(1);
      const ajustes = cajon.getByRole("button", { name: /^Ajustes/ });

      if (nav.ajustes.length === 0) {
        expect(await ajustes.count(), "sin Ajustes para este rol").toBe(0);
      } else {
        expect(await ajustes.count()).toBe(1);
        if (rol === "dueno") {
          await ajustes.click();
          const volver = cajon.getByRole("button", { name: "Volver al menú" });
          await volver.waitFor({ state: "visible" });
          expect(await cajon.getByRole("navigation", { name: "Menú" }).count(), "Ajustes reemplaza al menú").toBe(0);
          const region = cajon.getByRole("region", { name: "Ajustes" });
          for (const g of nav.ajustes) for (const e of g.entradas) expect(await region.getByRole("link", { name: exacto(e.nombre) }).count(), `ajuste «${e.nombre}»`).toBe(1);
          await expect.poll(() => foco(pagina), { timeout: 5_000 }).toMatch(/Volver al menú/);
          await volver.click();
          await cajon.getByRole("navigation", { name: "Menú" }).waitFor({ state: "visible" });
          expect(await volver.count()).toBe(0);
        }
      }

      await pagina.keyboard.press("Escape");
      await expect.poll(() => abierto(cajon), { timeout: 5_000 }).toBe(false);
      await expect.poll(() => foco(pagina), { timeout: 5_000 }).toMatch(/^button\|Abrir el menú\|/);
    }, PRUEBA);
  }

  // 4. Ctrl K en el escritorio.
  it("escritorio, Cecilia Marulanda: Ctrl K abre «Ir a una pantalla», «bitácora» encuentra Bitácora y Escape cierra", async () => {
    const pagina = await como("dueno", ESCRITORIO);
    await ir(pagina, "/panel");
    const dialogo = pagina.locator('dialog[aria-label="Ir a una pantalla"]');
    expect(await abierto(dialogo)).toBe(false);
    await pagina.locator("main").click({ position: { x: 4, y: 4 } });
    await pagina.keyboard.press("Control+k");
    await expect.poll(() => abierto(dialogo), { timeout: 5_000 }).toBe(true);
    const campo = dialogo.getByRole("combobox");
    await expect.poll(() => campo.evaluate((c) => c === document.activeElement), { timeout: 5_000 }).toBe(true);
    await campo.fill("bitácora");
    await dialogo.getByRole("option", { name: "Bitácora" }).waitFor({ state: "visible" });
    expect(await dialogo.getByRole("option").count()).toBeGreaterThanOrEqual(1);
    await pagina.keyboard.press("Escape");
    await expect.poll(() => abierto(dialogo), { timeout: 5_000 }).toBe(false);
  }, PRUEBA);

  // 5. El selector de meses en el teléfono (390 y 320 px).
  for (const vista of [TELEFONO, { width: 320, height: 800 }]) {
    it(`selector de meses en ${vista.width}×${vista.height} (Cecilia Marulanda, Compras): sin desborde, octubre elegido, diciembre apagado, dos toques y vuelta en uno`, async (contexto) => {
      const pagina = await como("dueno", vista);
      await ir(pagina, "/modulos/compras");
      const desborda = (): Promise<{ ancho: number; ventana: number }> =>
        pagina.evaluate(() => ({ ancho: document.documentElement.scrollWidth, ventana: window.innerWidth }));
      const sinDesborde = async (cuando: string): Promise<void> => {
        const m = await desborda();
        expect(m.ancho, `desborde de lado ${cuando} (${m.ancho} px en ${m.ventana} px)`).toBeLessThanOrEqual(m.ventana);
      };
      await sinDesborde("al llegar");

      const selector = pagina.getByRole("group", { name: "Mes", exact: true });
      await selector.waitFor({ state: "visible" });
      const elegido = selector.locator('a[aria-current="true"]');
      expect(await elegido.count()).toBe(1);
      expect(await elegido.innerText(), "octubre es el elegido").toMatch(/^Oct/);
      expect(await elegido.textContent()).toContain("2026");
      const octubre = elegido;
      const octubreHref = await octubre.getAttribute("href");
      expect(octubreHref ?? "").not.toContain("mes=");
      expect(await selector.locator("a", { hasText: /^Dic/ }).count(), "diciembre no es enlace").toBe(0);
      expect(await selector.locator('span[aria-disabled="true"]', { hasText: /^Dic/ }).count(), "diciembre está apagado").toBe(1);

      // Dos toques: el primer grupo plegado y su primer mes con datos.
      const grupos = selector.locator("button[aria-expanded]");
      const cuantos = await grupos.count();
      expect(cuantos, "hay al menos un grupo plegado").toBeGreaterThan(0);
      const nombreDe = async (b: Locator): Promise<string> => /\(([^):]+)/.exec((await b.textContent()) ?? "")?.[1]?.trim() ?? "";
      let elegidoEnGrupo: { nombre: string; mes: string } | null = null;
      for (let i = 0; i < cuantos && !elegidoEnGrupo; i += 1) {
        const boton = grupos.nth(i);
        const nombre = await nombreDe(boton);
        await boton.click();
        expect(await boton.getAttribute("aria-expanded")).toBe("true");
        const panel = selector.getByRole("group").first();
        await panel.waitFor({ state: "visible" });
        await sinDesborde(`con «${nombre}» abierto`);
        const mes = panel.locator("a").first();
        if ((await mes.count()) === 0) {
          await boton.click(); // un grupo sin meses con datos: se cierra y se prueba el siguiente
          continue;
        }
        const texto = ((await mes.textContent()) ?? "").replace(/\s+/g, " ").trim();
        await mes.click();
        await pagina.waitForURL((url) => url.searchParams.has("mes"), { timeout: NAVEGACION });
        await esperarContenido(pagina);
        elegidoEnGrupo = { nombre, mes: texto };
      }
      expect(elegidoEnGrupo, "un mes con datos dentro de algún grupo plegado").not.toBeNull();
      const grupo = grupos.filter({ hasText: `(${elegidoEnGrupo?.nombre ?? ""}` });
      expect(await grupo.count()).toBe(1);
      const mesEnUrl = new URL(pagina.url()).searchParams.get("mes") ?? "";
      expect(mesEnUrl).toMatch(/^\d{4}-\d{2}/);
      const [anioElegido, mesElegido] = mesEnUrl.split("-").map(Number);
      const CORTOS = ["Ene.", "Feb.", "Mar.", "Abr.", "May.", "Jun.", "Jul.", "Ago.", "Sept.", "Oct.", "Nov.", "Dic."];
      expect(await grupo.textContent(), `el grupo «${elegidoEnGrupo?.nombre}» muestra el mes elegido`).toContain("elegido");
      expect(await grupo.innerText()).toContain(CORTOS[(mesElegido ?? 1) - 1]);
      if (anioElegido !== 2026) expect(await grupo.innerText()).toContain(String(anioElegido));
      await sinDesborde("con un mes de un grupo elegido");

      // Un toque de vuelta a octubre.
      await selector.locator("a", { hasText: /^Oct/ }).first().click();
      await pagina.waitForURL((url) => !url.searchParams.has("mes"), { timeout: NAVEGACION });
      await esperarContenido(pagina);
      expect(await selector.locator('a[aria-current="true"]').innerText()).toMatch(/^Oct/);

      // Con la base del demo: el grupo «2025» y septiembre de 2025 a dos toques.
      const anio2025 = grupos.filter({ hasText: "(Año 2025" });
      if ((await anio2025.count()) === 0) {
        console.log("Sin el grupo «2025»: la base está recién sembrada (solo octubre de 2026). Para probarlo, `pnpm demo`.");
        contexto.skip();
        return;
      }
      if ((await anio2025.getAttribute("aria-expanded")) !== "true") await anio2025.click();
      const panel2025 = selector.getByRole("group", { name: "Meses de 2025, por trimestre" });
      await panel2025.waitFor({ state: "visible" });
      await sinDesborde("con «2025» abierto");
      await panel2025.locator("a", { hasText: /^Septiembre/ }).click();
      await pagina.waitForURL((url) => url.searchParams.get("mes")?.startsWith("2025-09") ?? false, { timeout: NAVEGACION });
      await esperarContenido(pagina);
      const grupo2025 = grupos.filter({ hasText: "(Año 2025" });
      expect(await grupo2025.innerText()).toMatch(/Sept\. 2025/);
      await sinDesborde("con septiembre de 2025 elegido");
    }, PRUEBA);
  }
});
