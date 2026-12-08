// R49 · El Inicio de la dueña en la limpieza visual (tasks/r49-limpieza-inicio-de-la-duena.md): una comprobación por
// cada una de las 15 filas de «Inicio» en docs/diseno/limpieza/04-nada-se-perdio.md. Cada una dice si la fila queda a
// la vista, plegada o en panel, y que se alcanza en dos toques como máximo.
// Lo que se puede, sin JavaScript: el HTML del servidor, leído con tests/_navegador.ts (entra con el formulario,
// ensambla los segmentos de React) y cargado en una página con JavaScript apagado, solo para buscar con selectores.
// Lo que es de toque, con Playwright: el mes junto a «Tus sedes» en 390 px, abrir los plegables, el panel del resumen,
// cerrar y reabrir «Por dónde empiezo»; axe en 0 en 390 y 1360 px con todo cerrado, con los plegables abiertos y con el
// panel abierto, y sin desborde en 320 px.
// No escribe en la base: autorizar y deshacer la nómina los prueba tests/recorrido-inicio-duena.test.ts. La única
// escritura es oprimir «Cerrar» en «Por dónde empiezo» (la primera vez queda hecha); la fila de primeros_usos de la
// dueña se lee antes y se deja exactamente como estaba.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`) sobre la base sembrada o la del demo:
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/limpieza-inicio-duena.test.ts
// Sin URL_APP queda saltada.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { Navegador, URL_APP } from "./_navegador";
import { idDe } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const RAIZ = join(__dirname, "..");
const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1360, height: 900 };
const ESTRECHO = { width: 320, height: 720 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const ESTADO_DE_SEDE = /Atrasada \d+ días?|Con pendientes, sin atraso|Lista para cerrar|Cerró el mes|En curso, sin atraso/;
const OTRAS_CIFRAS = ["Compras", "Nómina", "ICA", "En World Office"] as const;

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

describe.skipIf(!activa)("Inicio de la dueña: las 15 filas de «nada se perdió» (R49)", () => {
  let navegador: Browser;
  let sql: Base;
  let sesion: Awaited<ReturnType<BrowserContext["storageState"]>> | undefined;
  const contextos: BrowserContext[] = [];
  // El HTML del servidor, sin ?guia y con ?guia=1, cargado en páginas sin JavaScript.
  let estatico: Page;
  let conGuia: Page;
  // La primera vez de la dueña como estaba al empezar: sin fila, pendiente; con fila, hecha en esa fecha.
  let perfilDuena = "";
  let primeraVez: { visto_en: string } | null | undefined;

  async function cargarSinJavaScript(navegadorSinJs: Navegador, ruta: string): Promise<Page> {
    const { estado, html } = await navegadorSinJs.pedir(ruta);
    expect(estado, `${ruta} responde`).toBe(200);
    const contexto = await navegador.newContext({ javaScriptEnabled: false });
    contextos.push(contexto);
    const pagina = await contexto.newPage();
    // Sin hojas de estilo ni guiones: solo la estructura que manda el servidor.
    await pagina.setContent(html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<link[^>]*>/g, ""), { waitUntil: "domcontentloaded" });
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

  // Como en recorrido-inicio-duena: la dueña entra una vez con su correo y la contraseña de prueba, y cada vista
  // reutiliza la sesión.
  async function como(vista: { width: number; height: number }): Promise<Page> {
    if (!sesion) {
      const c = await navegador.newContext({ viewport: ESCRITORIO, locale: "es-CO" });
      contextos.push(c);
      const p = await c.newPage();
      await ir(p, "/ingreso");
      await p.getByLabel("Correo").fill(correoDe("Cecilia Marulanda"));
      await p.getByLabel("Contraseña", { exact: true }).fill(contrasenaDePrueba());
      await p.getByRole("button", { name: "Ingresar", exact: true }).click();
      await p.waitForURL((url) => !url.pathname.startsWith("/ingreso"), { timeout: NAVEGACION });
      await esperarContenido(p);
      sesion = await c.storageState();
      await c.close();
    }
    const contexto = await navegador.newContext({ viewport: vista, locale: "es-CO", storageState: sesion, hasTouch: vista.width < 800 });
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

  // Toques hasta el primer elemento que cumple el selector en el HTML del servidor (99 si no está).
  const toques = async (p: Page, selector: string): Promise<number> => {
    const el = p.locator(selector).first();
    return (await el.count()) === 0 ? 99 : el.evaluate(toquesHasta);
  };
  const texto = async (p: Page, selector: string): Promise<string> => ((await p.locator(selector).first().textContent()) ?? "").replace(/\s+/g, " ").trim();
  const cuenta = (p: Page, selector: string): Promise<number> => p.locator(selector).count();
  // ¿a va antes que b en el documento?
  const antesQue = (p: Page, a: string, b: string): Promise<boolean> =>
    p.evaluate(([x, y]) => {
      const ea = document.querySelector(x);
      const eb = document.querySelector(y);
      return Boolean(ea && eb && ea.compareDocumentPosition(eb) & Node.DOCUMENT_POSITION_FOLLOWING);
    }, [a, b] as const);

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    perfilDuena = idDe("duena");
    const [fila] = await sql<{ visto_en: string }[]>`select visto_en::text as visto_en from primeros_usos where perfil_id = ${perfilDuena}`;
    primeraVez = fila ?? null;
    const sinJs = new Navegador();
    const entrada = await sinJs.ingresar("Cecilia Marulanda");
    expect(entrada.destino, "la dueña entra").not.toMatch(/^\/ingreso/);
    estatico = await cargarSinJavaScript(sinJs, "/panel");
    conGuia = await cargarSinJavaScript(sinJs, "/panel?guia=1");
  }, 180_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    if (!sql) return;
    try {
      // La primera vez de la dueña, exactamente como estaba.
      if (primeraVez === null) await sql`delete from primeros_usos where perfil_id = ${perfilDuena}`;
      else if (primeraVez) {
        await sql`insert into primeros_usos (perfil_id, visto_en) values (${perfilDuena}, ${primeraVez.visto_en}::timestamptz)
                  on conflict (perfil_id) do update set visto_en = excluded.visto_en`;
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  // ---------- Una comprobación por fila (sobre el HTML del servidor) ----------

  it("fila 1 · «Hola, Cecilia» y la fecha: a la vista, la fecha sin «Hoy es» ni el año", async () => {
    expect(await texto(estatico, "h1"), "el saludo").toBe("Hola, Cecilia");
    expect(await toques(estatico, "h1"), "el saludo, a la vista").toBe(0);
    expect(await cuenta(estatico, "p[data-fecha]"), "la fecha en p[data-fecha]").toBe(1);
    const fecha = await texto(estatico, "p[data-fecha]");
    expect(fecha, "la fecha, «10 de noviembre»").toMatch(/^\d{1,2} de [a-z]+$/);
    expect(await toques(estatico, "p[data-fecha]"), "la fecha, a la vista").toBe(0);
    expect(await estatico.locator("main").textContent(), "sin «Hoy es»").not.toMatch(/Hoy es/);
  });

  it("fila 2 · Selector de meses por trimestre: a la vista, arriba en escritorio y junto a «Tus sedes» en el teléfono", async () => {
    expect(await cuenta(estatico, '[data-meses="arriba"] a[href*="mes="]'), "el selector de arriba").toBeGreaterThanOrEqual(1);
    expect(await cuenta(estatico, 'section[aria-labelledby="sedes"] [data-meses="sedes"] a[href*="mes="]'), "el selector dentro de «Tus sedes»").toBeGreaterThanOrEqual(1);
    expect(await toques(estatico, '[data-meses="arriba"] a[href*="mes="]'), "arriba, a la vista").toBe(0);
    expect(await toques(estatico, '[data-meses="sedes"] a[href*="mes="]'), "junto a sedes, a la vista").toBe(0);
    // Justo bajo el título: después de h2#sedes y antes de la lista de sedes.
    expect(await antesQue(estatico, "h2#sedes", '[data-meses="sedes"]'), "bajo el título de «Tus sedes»").toBe(true);
    expect(await antesQue(estatico, '[data-meses="sedes"]', "ul[data-sedes]"), "antes de la lista de sedes").toBe(true);
  });

  it("fila 3 · «Te toca a ti»: a la vista, con la cifra de lo que se autoriza, «Autorizar» y «Verla(s)»", async (contexto) => {
    expect(await cuenta(estatico, 'section[aria-labelledby="te-toca"] h2#te-toca'), "la sección y su título").toBe(1);
    expect(await toques(estatico, "h2#te-toca"), "a la vista").toBe(0);
    const titulo = await texto(estatico, "h2#te-toca");
    const decisiones = await cuenta(estatico, 'section[aria-labelledby="te-toca"] li');
    if (decisiones === 0) {
      expect(titulo).toContain("No te toca nada hoy");
      contexto.skip("La base no tiene decisiones para la dueña: «No te toca nada hoy» está; la decisión de nómina no se puede mirar.");
      return;
    }
    expect(titulo, "el título").toMatch(/^Te toca a ti/);
    expect(await estatico.locator('section[aria-labelledby="te-toca"]').textContent(), "la frase de veredicto").toMatch(/\d+ esperan? tu decisión/);
    const nomina = estatico.locator('section[aria-labelledby="te-toca"] li').filter({ has: estatico.locator("button", { hasText: /Autorizar (la nómina|las nóminas)/ }) });
    if ((await nomina.count()) === 0) {
      contexto.skip("No hay una nómina por autorizar en esta base (¿ya autorizada?): siembra otra vez o corre `pnpm demo`.");
      return;
    }
    const li = nomina.first();
    expect((await li.locator("[data-cifra-autoriza]").textContent()) ?? "", "la cifra que se autoriza").toContain("$");
    expect(await li.getByRole("link", { name: /^Verlas?$/ }).count(), "«Verla» o «Verlas»").toBeGreaterThanOrEqual(1);
    expect(await toques(estatico, 'section[aria-labelledby="te-toca"] [data-cifra-autoriza]'), "la cifra, a la vista").toBe(0);
  });

  // Encargo del 01/12/2026 (pedido de Alejo): la auxiliar de reemplazo del demo se llama Paula Rodríguez.
  it("la invitación vencida del demo es la tercera decisión y dice «La invitación de Paula Rodríguez venció»", async (contexto) => {
    const filas = estatico.locator('section[aria-labelledby="te-toca"] li');
    const vencida = filas.filter({ hasText: /La invitación de .* venció/ });
    if ((await vencida.count()) === 0) {
      contexto.skip("La base no tiene invitaciones vencidas (la sembrada no la trae): corre `pnpm demo`.");
      return;
    }
    const titulos = (await filas.allTextContents()).map((t) => t.replace(/\s+/g, " ").trim());
    expect(titulos[2] ?? "", "la tercera decisión").toContain("La invitación de Paula Rodríguez venció");
    expect(titulos.join(" | ")).not.toContain("Andrea Gil");
  });

  it("fila 4 · «Cálculo sin validar por un contador»: a la vista, en píldora, con su «?»", async (contexto) => {
    const nomina = estatico.locator('section[aria-labelledby="te-toca"] li').filter({ has: estatico.locator("button", { hasText: /Autorizar (la nómina|las nóminas)/ }) });
    if ((await nomina.count()) === 0) {
      contexto.skip("No hay una nómina por autorizar en esta base: la píldora no se puede mirar.");
      return;
    }
    const li = nomina.first();
    expect((await li.textContent()) ?? "", "la píldora").toContain("Cálculo sin validar por un contador");
    const ayuda = li.locator('details > summary[aria-label^="Qué es esto"]');
    expect(await ayuda.count(), "su «?»").toBeGreaterThanOrEqual(1);
    expect(await li.getByText("Cálculo sin validar por un contador").first().evaluate(toquesHasta), "la píldora, a la vista").toBe(0);
    expect(await ayuda.first().evaluate(toquesHasta), "el «?», a la vista (su texto, a un toque)").toBe(0);
  });

  it("fila 5 · Deshacer la autorización, 5 segundos: a la vista, igual (lo prueba en la base recorrido-inicio-duena)", () => {
    // Autorizar escribe en la base: el caso completo (autorizar, «Deshacer» dentro de los 5 s, la base vuelve) es de
    // tests/recorrido-inicio-duena.test.ts. Aquí: ese caso sigue existiendo y la pantalla sigue ofreciendo «Deshacer».
    const recorrido = readFileSync(join(RAIZ, "tests/recorrido-inicio-duena.test.ts"), "utf8");
    expect(recorrido, "el caso de autorizar y deshacer").toMatch(/deshacer dentro de los 5 s/);
    expect(recorrido).toMatch(/Deshacer la autorización/);
    const carpeta = join(RAIZ, "app/(privado)/panel");
    const codigo = readdirSync(carpeta, { recursive: true })
      .map(String)
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => readFileSync(join(carpeta, f), "utf8"))
      .join("\n");
    expect(codigo, "el Inicio ofrece «Deshacer la autorización»").toMatch(/Deshacer la autorización/);
  });

  it("fila 6 · «Toda la empresa»: Ventas a la vista; las otras cuatro, plegadas en la flecha (1 toque)", async () => {
    const empresa = 'section[aria-labelledby="toda-la-empresa"]';
    expect(await cuenta(estatico, `${empresa} h3#toda-la-empresa`), "la sección y su título").toBe(1);
    // Recién sembrada no hay cifras del mes: la empresa lo dice y no hay nada que plegar (con `pnpm demo`, sí).
    if ((await estatico.locator(empresa).textContent())?.includes("Sin cifras de")) {
      expect(await cuenta(estatico, `${empresa} details[data-mas-cifras]`), "sin cifras, nada plegado").toBe(0);
      return;
    }
    expect(await toques(estatico, `${empresa} a[data-cifra="Ventas"]`), "Ventas, a la vista").toBe(0);
    const mas = `${empresa} details[data-mas-cifras]`;
    expect(await cuenta(estatico, mas), "el plegable de las otras cuatro").toBe(1);
    expect(await estatico.locator(mas).evaluate((d) => (d as HTMLDetailsElement).open), "cerrado al llegar").toBe(false);
    expect(await estatico.locator(`${mas} > summary`).getAttribute("aria-label"), "su nombre").toBe("Más cifras de toda la empresa");
    for (const cifra of OTRAS_CIFRAS) {
      expect(await cuenta(estatico, `${mas} [data-cifra="${cifra}"]`), `${cifra}, dentro del plegable`).toBe(1);
      expect(await toques(estatico, `${mas} [data-cifra="${cifra}"]`), `${cifra}, a un toque`).toBe(1);
    }
  });

  it("fila 7 · «Nómina e ICA: cálculo sin validar por un contador»: plegado, junto a esas dos cifras (1 toque)", async () => {
    const mas = estatico.locator('section[aria-labelledby="toda-la-empresa"] details[data-mas-cifras]');
    // Sin cifras del mes no hay nómina ni ICA calculados: no hay aviso que poner junto a ellas (fila 6).
    if ((await estatico.locator('section[aria-labelledby="toda-la-empresa"]').textContent())?.includes("Sin cifras de")) {
      expect(await mas.count(), "sin cifras, nada plegado").toBe(0);
      return;
    }
    expect((await mas.textContent()) ?? "", "dentro del plegable de toda la empresa").toContain("Nómina e ICA: cálculo sin validar por un contador");
    expect(await mas.getByText("Nómina e ICA: cálculo sin validar por un contador").first().evaluate(toquesHasta), "a un toque").toBe(1);
  });

  it("fila 8 · Sedes: nombre, estado, partes listas y marcas, a la vista, una tarjeta por sede", async () => {
    expect(await texto(estatico, "section[aria-labelledby=\"sedes\"] h2#sedes"), "el título").toBe("Tus sedes en octubre");
    expect(await texto(estatico, '[data-veredicto="sedes"]'), "la frase de veredicto").not.toBe("");
    expect(await toques(estatico, '[data-veredicto="sedes"]'), "el veredicto, a la vista").toBe(0);
    const filas = estatico.locator('section[aria-labelledby="sedes"] ul[data-sedes] > li');
    const n = await filas.count();
    expect(n, "una por sede").toBeGreaterThanOrEqual(3);
    const nombres: string[] = [];
    for (let i = 0; i < n; i += 1) {
      const fila = filas.nth(i);
      const enlace = (await fila.locator("a").first().textContent()) ?? "";
      expect(enlace, `sede ${i + 1}: el estado en palabras`).toMatch(ESTADO_DE_SEDE);
      expect(enlace, `sede ${i + 1}: las partes listas`).toMatch(/\d de 7 partes/);
      nombres.push(enlace);
      expect(await fila.locator("[data-marcas] > [data-tono]").count(), `sede ${i + 1}: siete marcas`).toBe(7);
      expect(await fila.locator("a").first().evaluate(toquesHasta), `sede ${i + 1}: a la vista`).toBe(0);
    }
    for (const nombre of ["Centro", "Cable", "Circunvalar"]) expect(nombres.some((t) => t.includes(nombre)), nombre).toBe(true);
  });

  // R50: antes, «lo más urgente: …» seguía a la vista en el Inicio de escritorio hasta R50; ahora ya no está en el Inicio
  // (en los dos anchos, «n de 7 partes») y lo que falta va escrito en la cabecera de la tarjeta de la sede en «Cierre por
  // sede» (`[data-falta]`, «Falta: Caja, Nómina y 5 más»), a la vista en 1360 px.
  it("fila 9 · «Lo más urgente: la caja» (escritorio): desde R50, en la tarjeta de la sede en «Cierre por sede», no en el Inicio", async (contexto) => {
    const filas = estatico.locator('section[aria-labelledby="sedes"] ul[data-sedes] > li');
    const atrasadas = filas.filter({ hasText: /Atrasada \d+ días?/ });
    if ((await atrasadas.count()) === 0) {
      contexto.skip("La base no tiene una sede atrasada: «lo más urgente» no aparece.");
      return;
    }
    const p = await como(ESCRITORIO);
    await ir(p, "/panel");
    const enElInicio = p.locator('section[aria-labelledby="sedes"] ul[data-sedes] > li').filter({ hasText: /Atrasada \d+ días?/ }).first();
    const delInicio = await enElInicio.innerText();
    expect(delInicio, "ya no en el Inicio de 1360 px").not.toMatch(/lo más urgente: /i);
    expect(delInicio, "en su lugar, las partes listas").toMatch(/\d de 7 partes/);
    const nombre = /^\s*(.+?)\s*Atrasada/.exec(delInicio)?.[1] ?? "";
    expect(nombre, "el nombre de la sede atrasada").not.toBe("");

    await ir(p, "/cierre");
    const tarjeta = p.locator("main ul[data-sedes] > li[data-sede]").filter({ hasText: nombre }).filter({ hasText: /Atrasada \d+ días?/ }).first();
    const falta = tarjeta.locator("[data-falta]");
    expect(await falta.isVisible(), "lo que falta, a la vista en 1360 px").toBe(true);
    expect(await falta.innerText(), "lo que falta, escrito").toMatch(/^Falta: \S/);
    // Lo más urgente primero: la parte atrasada encabeza «Falta: …» y la lista de partes.
    const primera = tarjeta.locator("ul[data-partes] > li[data-parte]").first();
    expect(await primera.textContent(), "la atrasada, primera").toMatch(/Atrasado \d+ días?/);
    await p.close();
  }, PRUEBA);

  it("fila 10 · Cinco cifras por sede: Ventas a la vista; las otras cuatro, plegadas (1 toque)", async () => {
    const filas = estatico.locator('section[aria-labelledby="sedes"] ul[data-sedes] > li');
    for (let i = 0; i < (await filas.count()); i += 1) {
      const fila = filas.nth(i);
      const nombre = ((await fila.locator("a").first().textContent()) ?? "").match(/^\s*(.+?)\s*(?:Atrasada|Con pendientes|Lista para|Cerró|En curso)/)?.[1] ?? `sede ${i + 1}`;
      const ventas = fila.locator('a[data-cifra="Ventas"]');
      if ((await fila.textContent())?.includes("Sin cifras de")) {
        expect(await fila.locator("details[data-mas-cifras]").count(), `${nombre}: sin cifras, nada plegado`).toBe(0);
        continue;
      }
      expect(await ventas.count(), `${nombre}: Ventas`).toBeGreaterThanOrEqual(1);
      expect(await ventas.first().evaluate(toquesHasta), `${nombre}: Ventas a la vista`).toBe(0);
      const mas = fila.locator("details[data-mas-cifras]");
      expect(await mas.count(), `${nombre}: su plegable de cifras`).toBe(1);
      expect(await mas.evaluate((d) => (d as HTMLDetailsElement).open), `${nombre}: cerrado al llegar`).toBe(false);
      const flecha = (await mas.locator(":scope > summary").getAttribute("aria-label")) ?? "";
      expect(flecha, `${nombre}: el nombre de su flecha`).toMatch(/^Más cifras de /);
      expect(flecha, `${nombre}: el nombre de su flecha dice la sede`).toContain(nombre);
      for (const c of OTRAS_CIFRAS) {
        const cifra = mas.locator(`[data-cifra="${c}"]`);
        expect(await cifra.count(), `${nombre}: ${c}, dentro del plegable`).toBe(1);
        expect(await cifra.evaluate(toquesHasta), `${nombre}: ${c}, a un toque`).toBe(1);
      }
      const wo = mas.locator('[data-cifra="En World Office"]');
      expect(await wo.evaluate((e) => e.tagName === "A" || e.querySelector("a") !== null), `${nombre}: «En World Office» no es enlace`).toBe(false);
    }
  });

  it("fila 11 · Tocar una sede abre su cierre: el primer enlace de cada sede va a /cierre/<id> (1 toque)", async () => {
    const filas = estatico.locator('section[aria-labelledby="sedes"] ul[data-sedes] > li');
    for (let i = 0; i < (await filas.count()); i += 1) {
      expect(await filas.nth(i).locator("a").first().getAttribute("href"), `sede ${i + 1}`).toMatch(/^\/cierre\/[0-9a-f-]{36}(\?.*)?$/);
    }
    // Y de verdad abre: un toque en la primera sede.
    const p = await como(TELEFONO);
    await ir(p, "/panel");
    await p.locator('section[aria-labelledby="sedes"] ul[data-sedes] > li').first().locator("a").first().tap();
    await p.waitForURL(/\/cierre\/[0-9a-f-]{36}/, { timeout: NAVEGACION });
    await p.close();
  }, PRUEBA);

  it("fila 12 · «Lo que debes saber»: plegado, con los dos números en la cabecera; cupo, se aprobó solo, por revisar y necesitan atención con quién (1 toque)", async () => {
    const saber = 'section[aria-labelledby="saber"] details[data-saber]';
    expect(await cuenta(estatico, saber), "el plegable").toBe(1);
    expect(await estatico.locator(saber).evaluate((d) => (d as HTMLDetailsElement).open), "cerrado al llegar").toBe(false);
    expect(await texto(estatico, `${saber} > summary h2#saber`), "su título en la cabecera").toBe("Lo que debes saber");
    expect(await texto(estatico, `${saber} > summary`), "los dos números en la cabecera").toMatch(/\d+ por revisar · \d+ necesitan? atención/);
    expect(await toques(estatico, "h2#saber"), "la cabecera, a la vista").toBe(0);
    const dentro = (await estatico.locator(saber).textContent())?.replace(/\s+/g, " ") ?? "";
    expect(dentro, "el cupo").toMatch(/Quedan \d+ de 100 documentos este mes/);
    expect(dentro, "se aprobó solo").toContain("Se aprobó solo en octubre");
    expect(dentro, "por revisar").toContain("Por revisar");
    expect(dentro, "necesitan atención").toContain("Necesitan atención");
    expect(dentro, "quién revisa").toContain("Natalia Restrepo");
    expect(dentro, "quién resuelve").toContain("Hernán Ospina");
    const cupo = `${saber} a[aria-label^="Ver el cupo"]`;
    expect(await estatico.locator(cupo).getAttribute("href"), "el cupo lleva a la salida").toMatch(/^\/salida/);
    expect(await toques(estatico, cupo), "el cupo, a un toque").toBe(1);
    expect(await toques(estatico, `${saber} a[href="/bandeja"]`), "por revisar, a un toque").toBe(1);
    expect(await toques(estatico, `${saber} a[href="/bandeja?vista=atencion"]`), "necesitan atención, a un toque").toBe(1);
  });

  it("fila 13 · «Resumen de la semana» y su nota sobre el modelo: en panel, desde «Lo que debes saber» (2 toques)", async () => {
    const boton = estatico.locator('details[data-saber] button').filter({ hasText: "Resumen de la semana" });
    expect(await boton.count(), "el botón, dentro de «Lo que debes saber»").toBe(1);
    expect(await toques(estatico, 'details[data-saber] button'), "el botón, a un toque").toBeLessThanOrEqual(1);
    expect(await cuenta(estatico, "dialog#resumen-semana"), "el panel llega en el HTML").toBe(1);
    expect(await estatico.locator("dialog#resumen-semana").evaluate((d) => (d as HTMLDialogElement).open), "cerrado al llegar").toBe(false);
    expect(await cuenta(estatico, "dialog#resumen-semana ol > li"), "sus líneas").toBeGreaterThanOrEqual(1);
    expect(await texto(estatico, "dialog#resumen-semana"), "la nota sobre el modelo").toMatch(/Versión sin redactar|Redactado por un modelo de lenguaje/);
    // Abrir «Lo que debes saber» y tocar el botón: dos toques.
    expect(1 + (await toques(estatico, "details[data-saber] button")), "el panel, a dos toques").toBeLessThanOrEqual(2);
  });

  it("fila 14 · «Tus primeros pasos»: a la vista, arriba, «Por dónde empiezo» en tres pasos; cerrada, se reabre desde «Lo que debes saber» (2 toques)", async () => {
    const guia = 'section[aria-label="Por dónde empiezo"]';
    expect(await cuenta(conGuia, guia), "con ?guia=1, la guía").toBe(1);
    expect(await toques(conGuia, guia), "a la vista").toBe(0);
    expect(await antesQue(conGuia, guia, 'section[aria-labelledby="te-toca"]'), "arriba, antes de «Te toca a ti»").toBe(true);
    const hrefs = await conGuia.locator(`${guia} a`).evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    expect(hrefs, "los tres pasos").toEqual(expect.arrayContaining(["/panel#te-toca", "/cierre", "/accesos"]));
    expect(hrefs.filter((h) => h === "/panel#te-toca" || h === "/cierre" || h === "/accesos"), "tres pasos").toHaveLength(3);
    expect(await texto(conGuia, guia), "el avance").toMatch(/\d de 3/);
    expect(await conGuia.locator(`${guia} form button`).filter({ hasText: /^(Cerrar|Listo)$/ }).count(), "«Cerrar» o «Listo», en un formulario").toBe(1);
    // Sin ?guia: o la guía sigue pendiente (y se ve), o está cerrada y «Ver otra vez» la reabre desde «Lo que debes saber».
    if (primeraVez === null) {
      expect(await cuenta(estatico, guia), "pendiente: se ve sin ?guia").toBe(1);
    } else {
      expect(await cuenta(estatico, guia), "hecha: no se ve sin ?guia").toBe(0);
      const ver = estatico.locator('details[data-saber] a').filter({ hasText: "Ver otra vez" });
      expect(await ver.getAttribute("href"), "«Ver otra vez»").toBe("/panel?guia=1");
      expect(await toques(estatico, 'details[data-saber] a[href="/panel?guia=1"]'), "a un toque").toBe(1);
    }
  });

  it("fila 15 · Aviso de mes reabierto por el contador: sin cambio, sube arriba de «Te toca a ti» (regla 13)", async () => {
    const n = await cuenta(estatico, "[data-sube]");
    if (n === 0) {
      console.info("fila 15: la base no tiene avisos que suben; no hay nada que ordenar.");
      return;
    }
    const todosAntes = await estatico.evaluate(() => {
      const ancla = document.querySelector('section[aria-labelledby="te-toca"]');
      return Boolean(ancla) && [...document.querySelectorAll("[data-sube]")].every((a) => a.compareDocumentPosition(ancla as Node) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(todosAntes, `los ${n} avisos van antes de «Te toca a ti»`).toBe(true);
    expect(await toques(estatico, "[data-sube]"), "a la vista").toBe(0);
  });

  // ---------- De toque, con Playwright ----------

  it("el mes: junto a «Tus sedes» en 390 px (el de arriba oculto) y arriba en 1360 px (el de sedes oculto)", async () => {
    const t = await como(TELEFONO);
    await ir(t, "/panel");
    expect(await t.locator('[data-meses="sedes"]').isVisible(), "390 px: el de sedes, visible").toBe(true);
    expect(await t.locator('[data-meses="arriba"]').isVisible(), "390 px: el de arriba, oculto").toBe(false);
    const titulo = await t.locator("h2#sedes").boundingBox();
    const meses = await t.locator('[data-meses="sedes"]').boundingBox();
    expect(titulo && meses, "los dos se ven").toBeTruthy();
    expect((meses?.y ?? 0) + 1, "bajo el título").toBeGreaterThanOrEqual((titulo?.y ?? 0) + (titulo?.height ?? 0));
    expect(meses?.y ?? 0, "justo bajo el título").toBeLessThanOrEqual((titulo?.y ?? 0) + (titulo?.height ?? 0) + 80);
    await t.close();
    const e = await como(ESCRITORIO);
    await ir(e, "/panel");
    expect(await e.locator('[data-meses="arriba"]').isVisible(), "1360 px: el de arriba, visible").toBe(true);
    expect(await e.locator('[data-meses="sedes"]').isVisible(), "1360 px: el de sedes, oculto").toBe(false);
    await e.close();
  }, PRUEBA);

  it("los plegables abren con un toque en el teléfono: «Lo que debes saber», las cifras de la empresa y las de una sede", async () => {
    const p = await como(TELEFONO);
    await ir(p, "/panel");
    const plegables = [
      'section[aria-labelledby="saber"] details[data-saber]',
      'section[aria-labelledby="toda-la-empresa"] details[data-mas-cifras]',
      'ul[data-sedes] > li details[data-mas-cifras]',
    ];
    for (const sel of plegables) {
      const d = p.locator(sel).first();
      // Sin cifras del mes (base recién sembrada) las cifras no se pliegan: «Lo que debes saber» siempre está.
      if (sel !== plegables[0] && (await p.locator(sel).count()) === 0) continue;
      expect(await d.evaluate((x) => (x as HTMLDetailsElement).open), `${sel}: cerrado`).toBe(false);
      await d.locator(":scope > summary").tap();
      expect(await d.evaluate((x) => (x as HTMLDetailsElement).open), `${sel}: abierto tras un toque`).toBe(true);
    }
    // La píldora y su «?», a la vista en el teléfono.
    const nomina = p.locator('section[aria-labelledby="te-toca"] li').filter({ has: p.locator("button", { hasText: /Autorizar (la nómina|las nóminas)/ }) });
    if ((await nomina.count()) > 0) {
      expect(await nomina.first().getByText("Cálculo sin validar por un contador").first().isVisible(), "la píldora, visible").toBe(true);
      expect(await nomina.first().locator('details > summary[aria-label^="Qué es esto"]').first().isVisible(), "su «?», visible").toBe(true);
    }
    await p.close();
  }, PRUEBA);

  it("el panel del resumen: se abre desde «Lo que debes saber», Escape lo cierra y el foco vuelve al botón", async () => {
    for (const vista of [TELEFONO, ESCRITORIO]) {
      const p = await como(vista);
      await ir(p, "/panel");
      await p.locator("details[data-saber] > summary").click();
      const boton = p.locator("details[data-saber] button").filter({ hasText: "Resumen de la semana" });
      await boton.click();
      await p.waitForSelector("dialog#resumen-semana[open]", { timeout: 5_000 });
      expect(await p.locator("dialog#resumen-semana ol > li").first().isVisible(), `${vista.width} px: sus líneas`).toBe(true);
      await p.keyboard.press("Escape");
      await p.waitForFunction(() => !document.querySelector("dialog#resumen-semana[open]"), undefined, { timeout: 5_000 });
      expect(await p.evaluate(() => document.activeElement?.textContent ?? ""), `${vista.width} px: el foco vuelve al botón`).toContain("Resumen de la semana");
      await p.close();
    }
  }, PRUEBA);

  it("«Por dónde empiezo»: «Cerrar» la quita y «Ver otra vez», en «Lo que debes saber», la reabre (la primera vez queda como estaba)", async () => {
    const p = await como(ESCRITORIO);
    await ir(p, "/panel?guia=1");
    const guia = p.locator('section[aria-label="Por dónde empiezo"]');
    expect(await guia.isVisible(), "con ?guia=1 se ve").toBe(true);
    // Escribe en la base: la primera vez queda hecha. afterAll la deja como estaba (primeraVez).
    await guia.locator("form button").filter({ hasText: /^(Cerrar|Listo)$/ }).click();
    await p.waitForURL((u) => !u.search.includes("guia="), { timeout: NAVEGACION });
    await esperarContenido(p);
    expect(await p.locator('section[aria-label="Por dónde empiezo"]').count(), "cerrada").toBe(0);
    // Dos toques: abrir «Lo que debes saber» y «Ver otra vez».
    await p.locator("details[data-saber] > summary").click();
    await p.locator("details[data-saber] a").filter({ hasText: "Ver otra vez" }).click();
    await p.waitForURL(/guia=1/, { timeout: NAVEGACION });
    await esperarContenido(p);
    expect(await p.locator('section[aria-label="Por dónde empiezo"]').isVisible(), "reabierta").toBe(true);
    await p.close();
  }, PRUEBA);

  // axe en 0, como limpieza-base.test.ts: con todo cerrado, con los plegables abiertos, con el panel abierto y con la guía.
  const ESTADOS: { nombre: string; ruta: string; abrir?: (p: Page) => Promise<void> }[] = [
    { nombre: "cerrado", ruta: "/panel" },
    {
      nombre: "plegables-abiertos",
      ruta: "/panel",
      abrir: async (p) => p.evaluate(() => document.querySelectorAll("details[data-saber], details[data-mas-cifras]").forEach((d) => ((d as HTMLDetailsElement).open = true))),
    },
    {
      nombre: "resumen-abierto",
      ruta: "/panel",
      abrir: async (p) => {
        await p.locator("details[data-saber] > summary").click();
        await p.locator("details[data-saber] button").filter({ hasText: "Resumen de la semana" }).click();
        await p.waitForSelector("dialog#resumen-semana[open]", { timeout: 5_000 });
      },
    },
    { nombre: "guia", ruta: "/panel?guia=1" },
  ];
  it.each([TELEFONO, ESCRITORIO])("axe en 0 a $width px, con todo cerrado, los plegables abiertos, el panel del resumen y la guía", async (vista) => {
    const hallazgos: string[] = [];
    for (const e of ESTADOS) {
      const p = await como(vista);
      await ir(p, e.ruta);
      if (e.abrir) await e.abrir(p);
      await p.waitForTimeout(250);
      const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      hallazgos.push(...r.violations.map((v) => `${e.nombre}: ${v.id} (${v.nodes.length})`));
      await p.close();
    }
    expect(hallazgos).toEqual([]);
  }, 600_000);

  it("sin desborde de lado en 320 px, con y sin la guía", async () => {
    for (const ruta of ["/panel", "/panel?guia=1"]) {
      const p = await como(ESTRECHO);
      await ir(p, ruta);
      expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), ruta).toBe(true);
      await p.close();
    }
  }, PRUEBA);
});
