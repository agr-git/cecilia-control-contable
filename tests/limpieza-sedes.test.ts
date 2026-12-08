// R51 · «Sedes» en la limpieza visual (tasks/r51-limpieza-sedes.md): una comprobación por cada una de las 11 filas de
// «Sedes» en docs/diseno/limpieza/04-nada-se-perdio.md (como la dueña). Cada una dice si la fila queda a la vista, en el
// «?», plegada o en una hoja, y que se alcanza en dos toques como máximo (regla 14).
// Lo que se puede, sin JavaScript: el HTML del servidor, leído con tests/_navegador.ts (entra con el formulario,
// ensambla los segmentos de React) y cargado en una página con JavaScript apagado, solo para buscar con selectores.
// Las hojas de /sedes/<id> se piden por dirección (?panel=nombre, municipio, aviso, operar): el servidor las pinta
// abiertas solo entonces, así que «en hoja» es un toque (el enlace) y lo que va dentro de un «Ver …» plegado, dos.
// Lo que es de toque, con Playwright: «Cambiar» abre la hoja como modal, Escape la cierra y el foco vuelve a la fila;
// cambiar solo el nombre por su hoja deja lo demás como estaba; «Dejar de operar» muestra los cuatro pendientes y
// «No cambiar nada» vuelve sin cambiar nada; axe en 0 en 390 y 1360 px con cada hoja abierta, y sin desborde en 320 px.
// No depende del orden ni de las cifras del demo. Sirve con la base recién sembrada (`pnpm sembrar`) o con la del demo
// (`pnpm demo`); lo que la base no trae (una sede que deja de operar, una sede abierta por otra prueba) hace que esa
// parte se salte diciendo por qué. NO abre sedes nuevas.
// ESCRIBE EN LA BASE solo el caso «cambiar el nombre»: Circunvalar pasa a «Circunvalar R51» y vuelve por la misma hoja;
// si algo falla a medias, el nombre vuelve directo en la base, y la bitácora que dejó se borra.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/limpieza-sedes.test.ts
// Sin URL_APP queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { fechaLarga } from "../nucleo/calendario";
import { Navegador, URL_APP } from "./_navegador";
import { EMPRESA, idDe, sedeDe } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1360, height: 900 };
const ESTRECHO = { width: 320, height: 720 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const CECILIA = "Cecilia Marulanda";
// [S] La sede que se mira y se cambia: Circunvalar opera en la siembra y en el demo (el demo deja de operar ninguna).
const SEDE = "Circunvalar" as const;
const NOMBRE_DE_PRUEBA = "Circunvalar R51";
// [S] Un paso 2 válido para mirar (no se envía): pasa validarPasoUno y no abre nada.
const PASO_2 = `/sedes/nueva?${new URLSearchParams({ paso: "2", nombre: "Prueba R51", municipio: "Manizales", codigo_municipio: "17001", centro_costo_wo: "R51", bodega_wo: "R51" }).toString()}`;

const ESTADO = /Opera\b|Deja de operar el \d{1,2} de [a-z]+ de \d{4}|No opera desde el \d{1,2} de [a-z]+ de \d{4}/;
const FILAS = ["Nombre", "Municipio", "Aviso a la calle"] as const;
const CLAVE_DE_FILA: Record<(typeof FILAS)[number], string> = { Nombre: "nombre", Municipio: "municipio", "Aviso a la calle": "aviso" };
const PENDIENTES = ["Documentos por enviar", "Meses abiertos", "Pierde el acceso", "Su historia"];
const ayuda = (titulo: string): string => `details:has(> summary[aria-label="Qué es esto: ${titulo}"])`;
const AYUDA_SEDES = ayuda("Sedes");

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
// Mañana en Bogotá (UTC-5 todo el año), AAAA-MM-DD.
const hoyEnBogota = (): string => new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
const mananaEnBogota = (): string => new Date(Date.now() - 5 * 3_600_000 + 24 * 3_600_000).toISOString().slice(0, 10);

interface SedeEnLaBase {
  id: string;
  nombre: string;
  municipio: string;
  codigo_municipio: string;
  centro_costo_wo: string;
  bodega_wo: string;
  tiene_aviso: boolean;
  cerrada_desde: string | null;
}
interface CambioEnLaBase {
  desde: string;
  municipio: string;
  codigo_municipio: string;
}

describe.skipIf(!activa)("Sedes: las 11 filas de «nada se perdió» (R51)", () => {
  let navegador: Browser;
  let sql: Base;
  let inicio = "";
  const sesiones = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  const contextos: BrowserContext[] = [];
  let navDuena: Navegador;
  const id = (): string => sedeDe(SEDE);
  const ficha = (): string => `/sedes/${id()}`;
  // El HTML del servidor, cargado en páginas sin JavaScript.
  let lista: Page; // /sedes
  let deSede: Page; // /sedes/<Circunvalar>
  const hojas = new Map<string, Page>(); // ?panel=nombre | municipio | aviso | operar
  let pendientes: Page; // ?panel=operar&desde=…
  let nueva: Page; // /sedes/nueva
  let paso2: Page; // /sedes/nueva?paso=2&…
  let desdeOperar = ""; // el día que se pide en «Dejar de operar» (no se confirma)
  // Lo que la prueba puede tocar, como estaba al empezar.
  let sedes: SedeEnLaBase[] = [];
  let original: SedeEnLaBase | null = null;
  let cambiosOriginales: CambioEnLaBase[] = [];
  let escribio = false;

  async function cargarSinJavaScript(nav: Navegador, ruta: string): Promise<Page> {
    const { estado, html } = await nav.pedir(ruta);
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
  // Un <details> por el texto de su summary.
  const plegado = (p: Page | Locator, resumen: string | RegExp): Locator =>
    // `has` se busca desde cada <details>: el localizador interior sale de la página, no del diálogo (R51).
    p.locator("details").filter({ has: ("page" in p && typeof p.page === "function" ? (p as Locator).page() : (p as Page)).locator(":scope > summary", { hasText: resumen }) });
  // Una fila de la ficha por su etiqueta (el texto de la fila empieza por ella).
  const fila = (p: Page, etiqueta: string): Locator => p.locator("ul[data-datos] > li[data-fila]").filter({ hasText: new RegExp(`^\\s*${escapar(etiqueta)}`) });
  const oculto = async (form: Locator, nombre: string): Promise<string | null> => {
    const i = form.locator(`input[type="hidden"][name="${nombre}"]`);
    return (await i.count()) === 0 ? null : i.first().getAttribute("value");
  };
  // El formulario de una hoja: el que está dentro del dialog.
  const formDe = (p: Page, hoja: string): Locator => p.locator(`dialog#${hoja} form`).first();
  // El botón de envío de una hoja, dentro del form o en el pie con form="<id del form>".
  async function envioDe(p: Page, hoja: string, nombre: string | RegExp): Promise<Locator> {
    const form = formDe(p, hoja);
    const idForm = (await form.getAttribute("id")) ?? "";
    const dentro = form.getByRole("button", { name: nombre });
    if ((await dentro.count()) > 0) return dentro;
    return p.locator(`dialog#${hoja} button[form="${idForm}"]`).filter({ hasText: nombre });
  }

  async function leerSede(sede: string): Promise<{ sede: SedeEnLaBase | null; cambios: CambioEnLaBase[] }> {
    const [s] = await sql<SedeEnLaBase[]>`
      select id::text as id, nombre, municipio, codigo_municipio, centro_costo_wo, bodega_wo, tiene_aviso, cerrada_desde::text as cerrada_desde
      from sedes where id = ${sede}`;
    const cambios = await sql<CambioEnLaBase[]>`
      select desde::text as desde, municipio, codigo_municipio from sedes_municipios where sede_id = ${sede} order by desde`;
    return { sede: s ?? null, cambios };
  }

  // El municipio que rige hoy: el último cambio con `desde` <= hoy, o el de cuando se abrió (nucleo/sedes.ts, municipioEn).
  const municipioDeHoy = (s: SedeEnLaBase, cambios: CambioEnLaBase[]): { municipio: string; codigo: string } => {
    const hoy = hoyEnBogota();
    const vigente = [...cambios].filter((c) => c.desde.slice(0, 10) <= hoy).pop();
    return vigente ? { municipio: vigente.municipio, codigo: vigente.codigo_municipio } : { municipio: s.municipio, codigo: s.codigo_municipio };
  };

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    const [ahora] = await sql<{ t: string }[]>`select now()::text as t`;
    inicio = ahora?.t ?? "";
    sedes = await sql<SedeEnLaBase[]>`
      select id::text as id, nombre, municipio, codigo_municipio, centro_costo_wo, bodega_wo, tiene_aviso, cerrada_desde::text as cerrada_desde
      from sedes where empresa_id = ${EMPRESA}`;
    const leida = await leerSede(id());
    original = leida.sede;
    cambiosOriginales = leida.cambios;
    expect(original, `${SEDE} está en la base`).not.toBeNull();
    expect(original?.nombre, `${SEDE} tiene su nombre (¿quedó «${NOMBRE_DE_PRUEBA}» de una corrida anterior?)`).toBe(SEDE);
    expect(original?.cerrada_desde ?? null, `${SEDE} opera`).toBeNull();

    navDuena = new Navegador();
    expect((await navDuena.ingresar(CECILIA)).destino, "la dueña entra").not.toMatch(/^\/ingreso/);
    lista = await cargarSinJavaScript(navDuena, "/sedes");
    deSede = await cargarSinJavaScript(navDuena, ficha());
    for (const clave of ["nombre", "municipio", "aviso", "operar"]) hojas.set(clave, await cargarSinJavaScript(navDuena, `${ficha()}?panel=${clave}`));
    // El día de «Dejar de operar»: mañana, o el primero que la hoja deja elegir (su `min`) si es después.
    const minimo = (await hojas.get("operar")?.locator('dialog#hoja-operar input[name="desde"]').first().getAttribute("min").catch(() => null)) ?? "";
    desdeOperar = mananaEnBogota() >= minimo ? mananaEnBogota() : minimo;
    pendientes = await cargarSinJavaScript(navDuena, `${ficha()}?panel=operar&desde=${desdeOperar}`);
    nueva = await cargarSinJavaScript(navDuena, "/sedes/nueva");
    paso2 = await cargarSinJavaScript(navDuena, PASO_2);
  }, 240_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    if (!sql) return;
    try {
      if (escribio && original) {
        // Si algo falló a medias, el nombre vuelve directo en la base; la bitácora que dejó la prueba se borra.
        await sql`update sedes set nombre = ${original.nombre} where id = ${original.id} and nombre <> ${original.nombre}`;
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and accion = 'sede.editar' and creado_en >= ${inicio}::timestamptz and quien = ${idDe("duena")}`;
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  // ---------- Una comprobación por fila de «Sedes» (sobre el HTML del servidor, como la dueña) ----------

  it("fila 1 · Párrafo de ayuda: en el «?» junto a «Sedes» (1 toque); ya no a la vista", async () => {
    expect(await texto(lista, "h1"), "el título").toMatch(/^Sedes/);
    expect(await cuenta(lista, AYUDA_SEDES), "el «?» de Sedes").toBe(1);
    expect(await abierto(lista.locator(AYUDA_SEDES)), "cerrado al llegar").toBe(false);
    expect(await toques(lista, `${AYUDA_SEDES} > summary`), "el «?», a la vista").toBe(0);
    expect(
      await lista.locator(AYUDA_SEDES).evaluate((d) => {
        const h1 = document.querySelector("h1");
        return Boolean(h1 && (h1.contains(d) || h1.parentElement?.contains(d)));
      }),
      "junto al título",
    ).toBe(true);
    const frase = "Cambia el nombre, el municipio o el aviso de una sede, o deja de operarla. Su historia se sigue viendo.";
    expect(enUnaLinea(await lista.locator(AYUDA_SEDES).textContent()), "la ayuda, en el «?»").toContain(frase);
    expect(await lista.locator(AYUDA_SEDES).getByText(/Cambia el nombre, el municipio o el aviso/).first().evaluate(toquesHasta), "a un toque").toBe(1);
    // Fuera del «?», el párrafo ya no está.
    const fuera = await lista.locator("main").evaluate((m, sel) => {
      const copia = m.cloneNode(true) as HTMLElement;
      copia.querySelectorAll(sel).forEach((d) => d.remove());
      return (copia.textContent ?? "").replace(/\s+/g, " ");
    }, AYUDA_SEDES);
    expect(fuera, "sin el párrafo a la vista").not.toContain("Cambia el nombre, el municipio o el aviso");
  });

  it("fila 2 · «Abrir una sede»: a la vista (0 toques), a /sedes/nueva", async () => {
    const abrir = lista.locator('main a[href="/sedes/nueva"]').filter({ hasText: /^\s*Abrir una sede\s*$/ });
    expect(await abrir.count(), "el enlace").toBe(1);
    expect(await abrir.evaluate(toquesHasta), "a la vista").toBe(0);
  });

  it("fila 3 · Lista con municipio, centro de costo y bodega → una tarjeta por sede con estado y municipio; centro y bodega en «Ver los fijos» de la sede (1 toque más)", async () => {
    const ul = lista.locator('ul[aria-label="Sedes"]');
    expect(await ul.count(), "la lista de sedes").toBe(1);
    const lis = ul.locator(":scope > li[data-sede]");
    const n = await lis.count();
    expect(n, "una tarjeta por sede").toBeGreaterThanOrEqual(3);
    const ids = await lis.evaluateAll((xs) => xs.map((x) => x.getAttribute("data-sede") ?? ""));
    for (const nombre of ["Centro", "Cable", "Circunvalar"] as const) expect(ids, `${nombre}, en la lista`).toContain(sedeDe(nombre));
    for (const idSede of ids) {
      const s = sedes.find((x) => x.id === idSede);
      expect(s, `la sede ${idSede}, en la base`).toBeDefined();
      if (!s) continue;
      const li = ul.locator(`:scope > li[data-sede="${idSede}"]`);
      const enlace = li.locator(`a[href="/sedes/${idSede}"]`);
      expect(await enlace.count(), `${s.nombre}: un enlace a su ficha`).toBe(1);
      expect(await enlace.evaluate(toquesHasta), `${s.nombre}: a la vista`).toBe(0);
      expect(await li.getByRole("link", { name: new RegExp(`^Ver la sede ${escapar(s.nombre)}`) }).count(), `${s.nombre}: «Ver la sede ${s.nombre}» (nombre accesible)`).toBe(1);
      const t = enUnaLinea(await enlace.textContent());
      expect(t, `${s.nombre}: el nombre`).toContain(s.nombre);
      expect(t, `${s.nombre}: el estado`).toMatch(ESTADO);
      const cambios = await sql<CambioEnLaBase[]>`select desde::text as desde, municipio, codigo_municipio from sedes_municipios where sede_id = ${idSede} order by desde`;
      expect(t, `${s.nombre}: el municipio de hoy`).toContain(municipioDeHoy(s, cambios).municipio);
      const tarjeta = enUnaLinea(await li.textContent());
      expect(tarjeta, `${s.nombre}: sin «Centro de costo»`).not.toMatch(/Centro de costo/i);
      expect(tarjeta, `${s.nombre}: sin «Bodega»`).not.toMatch(/Bodega/i);
      // [S] Los códigos cortos («01») pueden aparecer en otro texto; solo se buscan los de tres letras o más.
      for (const codigo of [s.centro_costo_wo, s.bodega_wo].filter((c) => c.length >= 3 && !s.nombre.includes(c) && !s.municipio.includes(c))) {
        expect(tarjeta.replace(s.nombre, ""), `${s.nombre}: sin el código ${codigo}`).not.toContain(codigo);
      }
    }
    // Centro de costo y bodega, dentro de la sede, en «Ver los fijos»: 1 toque (la tarjeta) + 1 (Ver los fijos) = 2.
    const fijos = deSede.locator("details[data-fijos]");
    expect(await fijos.count(), "«Ver los fijos»").toBe(1);
    expect(await fijos.getByText(/Centro de costo en World Office/).first().evaluate(toquesHasta), "centro de costo, plegado").toBe(1);
    expect(1 + (await fijos.getByText(/Bodega en World Office/).first().evaluate(toquesHasta)), "a dos toques desde /sedes").toBeLessThanOrEqual(2);
  });

  it("fila 4 · «Editar» (un formulario con todo) → tres filas con «Cambiar», cada una en su hoja con un solo dato (1 toque)", async () => {
    const s = original;
    expect(s).not.toBeNull();
    if (!s) return;
    const hoy = municipioDeHoy(s, cambiosOriginales);
    expect(await texto(deSede, "h1"), "el nombre, en el título").toBe(s.nombre);
    expect(await deSede.locator('main a[href="/sedes"]').filter({ hasText: /^\s*Sedes\s*$/ }).count(), "«Sedes», de vuelta").toBeGreaterThanOrEqual(1);
    expect(enUnaLinea(await deSede.locator("main h1 + *").textContent()), "el estado, junto al título").toMatch(/^Opera$|^Deja de operar el |^No opera desde el /);
    // Sin el formulario de antes ni su «Editar»; sin ?panel no se pinta ninguna hoja.
    expect(await deSede.locator("main a, main button").filter({ hasText: /^\s*Editar\s*$/ }).count(), "sin «Editar»").toBe(0);
    expect(await cuenta(deSede, "dialog[data-panel]"), "sin ?panel, ninguna hoja").toBe(0);

    const etiquetas = await deSede.locator("ul[data-datos] > li[data-fila]").evaluateAll((xs) => xs.map((x) => (x.textContent ?? "").replace(/\s+/g, " ").trim()));
    expect(etiquetas.length, "tres filas").toBe(3);
    FILAS.forEach((f, i) => expect(etiquetas[i] ?? "", `fila ${i + 1}: «${f}»`).toMatch(new RegExp(`^${escapar(f)}`)));
    expect(etiquetas[0], "Nombre: su valor").toContain(s.nombre);
    expect(etiquetas[1], "Municipio: «<municipio> (<código>)»").toContain(`${hoy.municipio} (${hoy.codigo})`);
    const programado = cambiosOriginales.find((c) => c.desde.slice(0, 10) > hoyEnBogota());
    if (programado) expect(etiquetas[1], "con el cambio programado").toContain(`desde el ${fechaLarga(programado.desde)}, ${programado.municipio}`);
    expect(etiquetas[2], "Aviso a la calle: Sí o No").toMatch(s.tiene_aviso ? /\bSí\b/ : /\bNo\b/);

    for (const f of FILAS) {
      const clave = CLAVE_DE_FILA[f];
      const cambiar = fila(deSede, f).getByRole("link", { name: new RegExp(`^Cambiar\\s*:\\s*${escapar(f)}$`) });
      expect(await cambiar.count(), `«Cambiar: ${f}»`).toBe(1);
      expect((await cambiar.getAttribute("href")) ?? "", `${f}: abre su hoja por dirección`).toMatch(new RegExp(`[?&]panel=${clave}(&|$)`));
      expect(await cambiar.evaluate(toquesHasta), `${f}: «Cambiar», a la vista`).toBe(0);
      const p = hojas.get(clave);
      expect(p, `la hoja de ${f}`).toBeDefined();
      if (!p) continue;
      expect(await cuenta(p, `dialog[data-panel][open]#hoja-${clave}`), `${f}: la hoja llega abierta`).toBe(1);
      expect(await cuenta(p, "dialog[data-panel][open]"), `${f}: una sola hoja`).toBe(1);
      // R51: el botón de salir dice «Volver», no «Cerrar»: en Sedes nunca se dice «cerrar» (D116; choca con el cierre del mes).
      const cerrar = p.locator(`dialog#hoja-${clave} header a`).filter({ hasText: /^\s*Volver\s*$/ });
      expect(await cerrar.count(), `${f}: «Volver», un enlace`).toBe(1);
      expect(await cerrar.getAttribute("href"), `${f}: «Volver» vuelve a la sede sin ?panel`).toBe(ficha());
      expect(await p.locator(`dialog#hoja-${clave}`).innerText(), `${f}: no dice «cerrar»`).not.toMatch(/cerr(ar|ó)/i);
      // Un solo dato a la vista: las demás van ocultas con su valor (la acción recibe lo mismo que hoy).
      const form = formDe(p, `hoja-${clave}`);
      expect(await oculto(form, "sede"), `${f}: la sede, oculta`).toBe(s.id);
      const visibles = await form.locator('input:not([type="hidden"])').evaluateAll((xs) => [...new Set(xs.map((x) => x.getAttribute("name") ?? ""))]);
      const esperados: Record<string, string[]> = { nombre: ["nombre"], municipio: ["municipio", "codigo_municipio", "desde"], aviso: ["tiene_aviso"] };
      expect(visibles.sort(), `${f}: solo su dato`).toEqual([...(esperados[clave] ?? [])].sort());
      expect(await form.locator('input[name="centro_costo_wo"], input[name="bodega_wo"]').count(), `${f}: centro y bodega no se cambian`).toBe(0);
      if (clave !== "nombre") expect(await oculto(form, "nombre"), `${f}: el nombre, oculto con su valor`).toBe(s.nombre);
      if (clave !== "aviso") expect(await oculto(form, "tiene_aviso"), `${f}: el aviso, oculto con su valor`).toBe(s.tiene_aviso ? "si" : "no");
      if (clave !== "municipio") {
        // [S] El municipio oculto es el de hoy o el de cuando se abrió (el formulario de antes llevaba el primero).
        expect([hoy.municipio, s.municipio], `${f}: el municipio, oculto con su valor`).toContain(await oculto(form, "municipio"));
        expect([hoy.codigo, s.codigo_municipio], `${f}: el código, oculto con su valor`).toContain(await oculto(form, "codigo_municipio"));
        expect(await oculto(form, "desde"), `${f}: el mes, oculto`).not.toBeNull();
      }
    }

    // La hoja del nombre: «Nombre de la sede», «Guardar» y «Cancelar».
    const pn = hojas.get("nombre");
    if (pn) {
      expect(await texto(pn, "dialog#hoja-nombre h2"), "su título").toContain("Cambiar el nombre");
      const nombre = pn.locator("dialog#hoja-nombre").getByLabel("Nombre de la sede", { exact: true });
      expect(await nombre.count(), "«Nombre de la sede»").toBe(1);
      expect(await nombre.inputValue(), "con el nombre de hoy").toBe(s.nombre);
      expect(await (await envioDe(pn, "hoja-nombre", /^\s*Guardar\s*$/)).count(), "«Guardar»").toBe(1);
      const cancelar = pn.locator("dialog#hoja-nombre a").filter({ hasText: /^\s*Cancelar\s*$/ });
      expect(await cancelar.count(), "«Cancelar»").toBe(1);
      expect(await cancelar.getAttribute("href"), "«Cancelar» vuelve a la sede").toBe(ficha());
    }
    // La hoja del aviso: dos opciones y para qué sirve.
    const pa = hojas.get("aviso");
    if (pa) {
      const h = pa.locator("dialog#hoja-aviso");
      expect(await texto(pa, "dialog#hoja-aviso h2"), "su título").toContain("Aviso a la calle");
      expect(await h.getByRole("radio", { name: "Sí, tiene aviso" }).count(), "«Sí, tiene aviso»").toBe(1);
      expect(await h.getByRole("radio", { name: "No tiene aviso" }).count(), "«No tiene aviso»").toBe(1);
      expect(await h.locator('input[type="radio"][name="tiene_aviso"][value="si"]').count(), "value=si").toBe(1);
      expect(await h.locator('input[type="radio"][name="tiene_aviso"][value="no"]').count(), "value=no").toBe(1);
      expect(await h.locator(`input[type="radio"][name="tiene_aviso"][value="${s.tiene_aviso ? "si" : "no"}"]`).isChecked(), "marcada la de hoy").toBe(true);
      expect(enUnaLinea(await h.textContent()), "para qué sirve").toContain("Para el impuesto de avisos y tableros, que va con el ICA.");
    }
    // La dirección de antes, ?cambiar=datos, abre la hoja del nombre.
    const vieja = await cargarSinJavaScript(navDuena, `${ficha()}?cambiar=datos`);
    expect(await cuenta(vieja, "dialog[data-panel][open]#hoja-nombre"), "?cambiar=datos abre la hoja del nombre").toBe(1);
  });

  it("fila 5 · «Desde qué mes cuenta» y su explicación: en la hoja del municipio (1 toque); la explicación, en «Por qué se pide el mes» (2 toques)", async () => {
    const p = hojas.get("municipio");
    expect(p).toBeDefined();
    if (!p) return;
    const h = p.locator("dialog#hoja-municipio");
    expect(await texto(p, "dialog#hoja-municipio h2"), "su título").toContain("Cambiar el municipio");
    expect(await h.getByLabel("Municipio", { exact: true }).count(), "«Municipio»").toBe(1);
    expect(await h.getByLabel("Código del municipio (cinco dígitos)").count(), "«Código del municipio (cinco dígitos)»").toBe(1);
    const mes = h.getByLabel("Desde qué mes cuenta");
    expect(await mes.count(), "«Desde qué mes cuenta»").toBe(1);
    expect(await mes.getAttribute("type"), "un campo de mes").toBe("month");
    expect(await mes.getAttribute("name"), "name=desde").toBe("desde");
    const porQue = plegado(h, "Por qué se pide el mes");
    expect(await porQue.count(), "«Por qué se pide el mes»").toBe(1);
    expect(await abierto(porQue), "plegado").toBe(false);
    expect(enUnaLinea(await porQue.textContent()), "la explicación").toContain(
      "El ICA se liquida por mes: el municipio nuevo cuenta desde el primer día de ese mes. Un mes que ya terminó su cierre no cambia.",
    );
    expect(await porQue.getByText(/El ICA se liquida por mes/).first().evaluate(toquesHasta), "un toque dentro de la hoja").toBe(1);
    expect(1 + (await porQue.getByText(/El ICA se liquida por mes/).first().evaluate(toquesHasta)), "a dos toques desde la sede").toBeLessThanOrEqual(2);
    expect(await (await envioDe(p, "hoja-municipio", /^\s*Guardar\s*$/)).count(), "«Guardar»").toBe(1);
  });

  it("fila 6 · «El centro de costo y la bodega vienen de World Office»: plegado, en «Ver los fijos» (1 toque)", async () => {
    const s = original;
    if (!s) return;
    const fijos = deSede.locator("details[data-fijos]");
    expect(await fijos.count(), "«Ver los fijos»").toBe(1);
    expect(await abierto(fijos), "cerrado al llegar").toBe(false);
    const resumen = enUnaLinea(await fijos.locator(":scope > summary").textContent());
    expect(resumen, "«Ver los fijos»").toContain("Ver los fijos");
    expect(resumen, "con cuántos").toMatch(/\b2\b/);
    expect(await toques(fijos, ":scope > summary"), "el summary, a la vista").toBe(0);
    const dentro = enUnaLinea(await fijos.textContent());
    expect(dentro, "centro de costo, con su código").toMatch(new RegExp(`Centro de costo en World Office\\s*${escapar(s.centro_costo_wo)}`));
    expect(dentro, "bodega, con su código").toMatch(new RegExp(`Bodega en World Office\\s*${escapar(s.bodega_wo)}`));
    expect(dentro, "vienen de World Office").toContain("Vienen de World Office: no se cambian aquí.");
    expect(await fijos.getByText(/Vienen de World Office/).first().evaluate(toquesHasta), "a un toque").toBe(1);
    // De lectura: sin campos ni «Cambiar».
    expect(await fijos.locator("input, a, button").count(), "de solo lectura").toBe(0);
  });

  it("fila 7 · «Dejar de operar la sede», el día, «Ver lo que queda pendiente», los cuatro pendientes y la confirmación: hoja con los mismos dos pasos (1 y 2 toques)", async () => {
    const s = original;
    if (!s) return;
    const enlace = deSede.locator("main a").filter({ hasText: /^\s*Dejar de operar la sede\s*$/ });
    expect(await enlace.count(), "«Dejar de operar la sede»").toBe(1);
    expect((await enlace.getAttribute("href")) ?? "", "abre su hoja por dirección").toMatch(/[?&]panel=operar(&|$)/);
    expect(await enlace.evaluate(toquesHasta), "a la vista").toBe(0);
    const q = ayuda("Dejar de operar la sede");
    expect(await cuenta(deSede, q), "su «?»").toBe(1);
    expect(enUnaLinea(await deSede.locator(q).textContent()), "lo que dice el «?»").toContain(
      "Antes de confirmar, la pantalla te dice lo que queda pendiente. Lo puedes deshacer con «Volver a operar».",
    );

    // Paso 1: el día.
    const p = hojas.get("operar");
    expect(p).toBeDefined();
    if (!p) return;
    const h = p.locator("dialog#hoja-operar");
    expect(await cuenta(p, "dialog[data-panel][open]#hoja-operar"), "la hoja llega abierta").toBe(1);
    expect(await texto(p, "dialog#hoja-operar h2"), "su título").toContain(`Dejar de operar ${s.nombre}`);
    const form = h.locator("form").filter({ has: p.locator('input[type="hidden"][name="panel"][value="operar"]') });
    expect(await form.count(), "un formulario GET con panel=operar").toBe(1);
    expect(((await form.getAttribute("method")) ?? "get").toLowerCase(), "por GET (no guarda nada)").toBe("get");
    const dia = form.getByLabel("Desde el día");
    expect(await dia.count(), "«Desde el día»").toBe(1);
    expect(await dia.getAttribute("type"), "un campo de fecha").toBe("date");
    expect(await dia.getAttribute("name"), "name=desde").toBe("desde");
    expect(await form.getByRole("button", { name: "Ver lo que queda pendiente" }).count(), "«Ver lo que queda pendiente»").toBe(1);
    const dias = plegado(h, "Qué días se pueden elegir");
    expect(await dias.count(), "«Qué días se pueden elegir»").toBe(1);
    expect(enUnaLinea(await dias.textContent()), "qué días").toMatch(/Tiene que ser después del \d{1,2} de [a-z]+ de \d{4}|No tiene documentos enviados a World Office: puede ser desde hoy\./);
    expect(await cuenta(p, "dl[data-pendientes]"), "sin el día, todavía sin pendientes").toBe(0);

    // Paso 2: los cuatro pendientes, en cuatro filas, y la confirmación.
    const revisar = async (pagina: Page, donde: string): Promise<void> => {
      expect(await cuenta(pagina, "dialog[data-panel][open]#hoja-operar"), `${donde}: la hoja, abierta`).toBe(1);
      const dl = pagina.locator("dialog#hoja-operar dl[data-pendientes]");
      expect(await dl.count(), `${donde}: los pendientes`).toBe(1);
      const filas = await dl.locator(":scope > div").evaluateAll((xs) =>
        xs.map((x) => ({ dt: (x.querySelector("dt")?.textContent ?? "").replace(/\s+/g, " ").trim(), dd: (x.querySelector("dd")?.textContent ?? "").replace(/\s+/g, " ").trim() })),
      );
      expect(filas.map((f) => f.dt), `${donde}: cuatro filas, en orden`).toEqual(PENDIENTES);
      for (const f of filas) expect(f.dd.length, `${donde}: «${f.dt}» dice algo`).toBeGreaterThan(0);
      const confirmar = pagina.locator("dialog#hoja-operar button").filter({ hasText: new RegExp(`^\\s*Dejar de operar ${escapar(s.nombre)} desde el ${escapar(fechaLarga(desdeOperar))}\\s*$`) });
      expect(await confirmar.count(), `${donde}: la confirmación con la fecha larga`).toBe(1);
      const noCambiar = pagina.locator("dialog#hoja-operar a").filter({ hasText: /^\s*No cambiar nada\s*$/ });
      expect(await noCambiar.count(), `${donde}: «No cambiar nada»`).toBe(1);
      expect(await noCambiar.getAttribute("href"), `${donde}: vuelve a la sede`).toBe(ficha());
      expect(await dl.evaluate(toquesHasta), `${donde}: a la vista con la hoja abierta`).toBe(0);
    };
    await revisar(pendientes, "?panel=operar&desde=");
    // La dirección de antes sigue abriendo la misma hoja.
    const vieja = await cargarSinJavaScript(navDuena, `${ficha()}?cambiar=operar`);
    expect(await cuenta(vieja, "dialog[data-panel][open]#hoja-operar"), "?cambiar=operar abre la hoja").toBe(1);
    await revisar(await cargarSinJavaScript(navDuena, `${ficha()}?cambiar=operar&desde=${desdeOperar}`), "?cambiar=operar&desde=");
    // Dos toques: el enlace (a la vista) y «Ver lo que queda pendiente» (a la vista en la hoja abierta).
    const verPendientes = form.getByRole("button", { name: "Ver lo que queda pendiente" });
    expect(1 + (await verPendientes.evaluate(toquesHasta)), "los pendientes, a dos toques").toBeLessThanOrEqual(2);
  });

  it("fila 8 · «Volver a operar»: a la vista en la sede que deja de operar, sin «Dejar de operar la sede»", async (contexto) => {
    // La que opera no lo muestra.
    expect(await deSede.locator("main button").filter({ hasText: /^\s*Volver a operar\s*$/ }).count(), `${SEDE} opera: sin «Volver a operar»`).toBe(0);
    const sinOperar = sedes.find((s) => s.cerrada_desde !== null);
    if (!sinOperar?.cerrada_desde) {
      contexto.skip("Ninguna sede deja de operar en esta base (ni la sembrada ni el demo): «Volver a operar» lo mira tests/recorrido-accesos.test.ts con Norte. Esta prueba no deja de operar ninguna.");
      return;
    }
    const p = await cargarSinJavaScript(navDuena, `/sedes/${sinOperar.id}`);
    const fecha = fechaLarga(sinOperar.cerrada_desde);
    expect(enUnaLinea(await p.locator("main").textContent()), "el texto, a la vista").toMatch(new RegExp(`(Deja de operar el|No opera desde el) ${escapar(fecha)}`));
    const boton = p.locator("main form button").filter({ hasText: /^\s*Volver a operar\s*$/ });
    expect(await boton.count(), "«Volver a operar», un botón de formulario").toBe(1);
    expect(await boton.evaluate(toquesHasta), "a la vista").toBe(0);
    expect(await p.locator("main a").filter({ hasText: /^\s*Dejar de operar la sede\s*$/ }).count(), "sin «Dejar de operar la sede»").toBe(0);
  });

  it("fila 9 · Abrir una sede: dos pasos y resultado, igual; las ayudas en «?» (1 toque); «Lo que quedó abierto» plegado", async (contexto) => {
    // Paso 1.
    expect(await texto(nueva, "h1"), "el título").toMatch(/^Abrir una sede/);
    const cuerpo1 = enUnaLinea(await nueva.locator("main").textContent());
    expect(cuerpo1, "«Paso 1 de 2 · la sede», para el lector").toContain("Paso 1 de 2 · la sede");
    expect(cuerpo1, "el indicador: «La sede»").toContain("La sede");
    expect(cuerpo1, "el indicador: «Lo que hereda»").toContain("Lo que hereda");
    for (const etiqueta of ["Nombre de la sede", "Municipio", "Centro de costo en World Office", "Bodega en World Office"]) {
      expect(await nueva.getByLabel(etiqueta, { exact: true }).count(), `«${etiqueta}»`).toBe(1);
    }
    expect(await nueva.getByLabel(/^Código del municipio/).count(), "«Código del municipio»").toBe(1);
    const qCodigo = ayuda("Código del DANE");
    expect(await cuenta(nueva, qCodigo), "el «?» del código").toBe(1);
    const tCodigo = enUnaLinea(await nueva.locator(qCodigo).textContent());
    for (const t of ["Es el código del DANE", "Manizales", "17001"]) expect(tCodigo, `el «?» del código: ${t}`).toContain(t);
    const qCentro = ayuda("Centro de costo y bodega");
    expect(await cuenta(nueva, qCentro), "el «?» de centro de costo y bodega").toBe(1);
    expect(enUnaLinea(await nueva.locator(qCentro).textContent())).toContain("Deben existir en World Office con ese mismo código.");
    for (const q of [qCodigo, qCentro]) {
      expect(await toques(nueva, `${q} > summary`), `${q}: a la vista`).toBe(0);
      expect(await nueva.locator(q).locator("div").last().evaluate(toquesHasta), `${q}: a un toque`).toBe(1);
    }
    expect(await nueva.getByRole("button", { name: "Seguir" }).count(), "«Seguir»").toBe(1);

    // Paso 2.
    const cuerpo2 = enUnaLinea(await paso2.locator("main").textContent());
    expect(cuerpo2, "«Paso 2 de 2 · lo que hereda»").toContain("Paso 2 de 2 · lo que hereda");
    const grupos: [string, string[]][] = [
      ["¿De qué sede copia las reglas?", ["Se copian sus reglas propias de cuenta."]],
      ["¿Cómo llegan sus ventas?", ["Se leen de World Office: la sede no carga sus ventas.", "La sede sube cada mes la exportación de su caja."]],
      ["¿Tiene aviso a la calle?", ["avisos y tableros", "Se puede cambiar después, en la sede."]],
    ];
    for (const [leyenda, frases] of grupos) {
      const fs = paso2.locator("fieldset").filter({ has: paso2.locator("legend", { hasText: leyenda }) });
      expect(await fs.count(), `«${leyenda}»`).toBe(1);
      const q = fs.locator('details:has(> summary[aria-label^="Qué es esto"])');
      expect(await q.count(), `«${leyenda}»: su «?»`).toBe(1);
      expect(await abierto(q), `«${leyenda}»: el «?», cerrado`).toBe(false);
      const dentro = enUnaLinea(await q.textContent());
      for (const f of frases) expect(dentro, `«${leyenda}»: ${f}`).toContain(f);
      expect(await q.getByText(frases[0] ?? "").first().evaluate(toquesHasta), `«${leyenda}»: a un toque`).toBe(1);
    }
    const aviso = paso2.getByRole("group", { name: "¿Tiene aviso a la calle?" });
    expect(await aviso.getByRole("radio", { name: "Sí", exact: true }).count(), "«Sí»").toBe(1);
    expect(await aviso.getByRole("radio", { name: "No", exact: true }).count(), "«No»").toBe(1);
    const cuentas = plegado(paso2, "Cuentas bancarias y datáfonos");
    expect(await cuentas.count(), "«Cuentas bancarias y datáfonos»").toBe(1);
    expect(await abierto(cuentas), "plegado").toBe(false);
    expect(await cuentas.locator("textarea").count(), "sus dos campos").toBe(2);
    expect(await cuentas.locator("textarea").first().evaluate(toquesHasta), "a un toque").toBe(1);
    expect(await paso2.getByRole("button", { name: "Abrir la sede" }).count(), "«Abrir la sede»").toBe(1);
    expect(await paso2.locator("main a, main button").filter({ hasText: /^\s*Volver\s*$/ }).count(), "«Volver»").toBe(1);

    // El resultado: solo si otra prueba ya abrió una sede (esta no abre ninguna).
    const otra = sedes.find((s) => !["Centro", "Cable", "Circunvalar"].includes(s.nombre) && ![sedeDe("Centro"), sedeDe("Cable"), sedeDe("Circunvalar")].includes(s.id));
    if (!otra) {
      contexto.skip("No hay una sede abierta por otra prueba (como Norte, de tests/recorrido-accesos.test.ts): el resultado de «Abrir una sede» no se mira aquí, porque esta prueba no abre sedes.");
      return;
    }
    const r = await cargarSinJavaScript(navDuena, `/sedes/nueva?abierta=${otra.id}&reglas=0&generales=0`);
    const cuerpo = enUnaLinea(await r.locator("main").textContent());
    expect(cuerpo, "«Abriste …»").toContain(`Abriste ${otra.nombre}.`);
    const invitar = r.locator("main a").filter({ hasText: `Invitar a una persona de ${otra.nombre}` });
    expect(await invitar.count(), "«Invitar a una persona de …»").toBe(1);
    expect(await invitar.evaluate(toquesHasta), "a la vista").toBe(0);
    expect(await r.locator("main a").filter({ hasText: /^\s*Ir al inicio\s*$/ }).count(), "«Ir al inicio»").toBe(1);
    const quedo = plegado(r, "Lo que quedó abierto");
    expect(await quedo.count(), "«Lo que quedó abierto»").toBe(1);
    expect(await abierto(quedo), "sigue plegado").toBe(false);
    expect(await r.locator('main a[href="/sedes/nueva"]').filter({ hasText: /^\s*Abrir otra sede\s*$/ }).count(), "«Abrir otra sede»").toBe(1);
  });

  it("fila 10 · Nota «Solo la dueña abre una sede… Sedes de hoy: …»: en el «?» de Sedes (1 toque); la lista de hoy, en la pantalla anterior", async () => {
    const dentro = enUnaLinea(await lista.locator(AYUDA_SEDES).textContent());
    expect(dentro, "«Solo la dueña abre una sede.»").toContain("Solo la dueña abre una sede.");
    expect(dentro, "el centro de costo y la bodega").toContain("El centro de costo y la bodega deben existir en World Office con ese mismo código.");
    expect(await lista.locator(AYUDA_SEDES).getByText(/Solo la dueña abre una sede/).first().evaluate(toquesHasta), "a un toque").toBe(1);
    expect(enUnaLinea(await nueva.locator("main").textContent()), "/sedes/nueva sin «Sedes de hoy»").not.toContain("Sedes de hoy");
    expect(enUnaLinea(await paso2.locator("main").textContent()), "el paso 2 sin «Sedes de hoy»").not.toContain("Sedes de hoy");
  });

  it("fila 11 · Alertas de tarifa de ICA y de catálogo de World Office: a la vista, en una línea, con su enlace a Parámetros", async (contexto) => {
    // [S] Salen donde aplican: en /sedes (si una sede no tiene tarifa o falta en el catálogo) y en el resultado de
    // «Abrir una sede». Esta prueba no abre sedes, así que mira las que la base ya trae.
    const paginas: [string, Page][] = [["/sedes", lista]];
    const otra = sedes.find((s) => ![sedeDe("Centro"), sedeDe("Cable"), sedeDe("Circunvalar")].includes(s.id));
    if (otra) paginas.push([`resultado de ${otra.nombre}`, await cargarSinJavaScript(navDuena, `/sedes/nueva?abierta=${otra.id}&reglas=0&generales=0`)]);
    let vistas = 0;
    for (const [donde, p] of paginas) {
      for (const clase of ["tarifa", "catalogo"]) {
        const alertas = p.locator(`[data-alerta="${clase}"]`);
        for (let i = 0; i < (await alertas.count()); i += 1) {
          vistas += 1;
          const a = alertas.nth(i);
          expect(await a.evaluate(toquesHasta), `${donde} · ${clase}: a la vista`).toBe(0);
          // «En una línea»: sin saltos dentro ni párrafos apilados [S] (el ancho lo miran las capturas).
          expect(await a.locator("br, p + p").count(), `${donde} · ${clase}: en una línea`).toBe(0);
          if (clase === "tarifa") {
            const enlace = a.locator('a[href^="/parametros"]').filter({ hasText: "Agregar la tarifa en Parámetros" });
            expect(await enlace.count(), `${donde} · tarifa: «Agregar la tarifa en Parámetros»`).toBe(1);
          } else {
            expect(enUnaLinea(await a.textContent()), `${donde} · catálogo: lo que falta`).toContain("Falta crear en World Office");
          }
        }
      }
    }
    if (vistas === 0) {
      contexto.skip("Ninguna alerta de tarifa ni de catálogo en esta base: las sedes sembradas tienen tarifa y están en el catálogo, y no hay una sede abierta por otra prueba.");
    }
  });

  // ---------- De toque, con Playwright ----------

  it("cambiar solo el nombre desde su hoja deja el municipio, el código, el cambio programado y el aviso como estaban; después vuelve (escribe)", async () => {
    const s = original;
    expect(s).not.toBeNull();
    if (!s) return;
    const antes = await leerSede(s.id);
    const p = await como(CECILIA, TELEFONO);
    const cambiarNombre = async (nuevo: string): Promise<void> => {
      await ir(p, ficha());
      await fila(p, "Nombre").getByRole("link", { name: /^Cambiar\s*:\s*Nombre$/ }).click();
      await p.waitForSelector("dialog#hoja-nombre[open]", { timeout: 10_000 });
      const campo = p.locator("dialog#hoja-nombre").getByLabel("Nombre de la sede", { exact: true });
      await campo.fill(nuevo);
      escribio = true;
      await (await envioDe(p, "hoja-nombre", /^\s*Guardar\s*$/)).click();
      // [S] guardarSede vuelve a /sedes/<id>?aviso=«Guardaste los datos de …».
      await p.waitForURL((u) => u.pathname === ficha() && !u.searchParams.has("panel") && u.searchParams.has("aviso"), { timeout: NAVEGACION });
      await esperarContenido(p);
      expect(new URL(p.url()).searchParams.get("error"), "sin error").toBeNull();
      await p.getByRole("heading", { level: 1, name: nuevo, exact: true }).waitFor({ timeout: NAVEGACION });
    };
    try {
      await cambiarNombre(NOMBRE_DE_PRUEBA);
      const tras = await leerSede(s.id);
      expect(tras.sede?.nombre, "el nombre cambió").toBe(NOMBRE_DE_PRUEBA);
      const sinNombre = (x: SedeEnLaBase | null): Partial<SedeEnLaBase> => ({ ...x, nombre: undefined });
      expect(sinNombre(tras.sede), "municipio, código, centro, bodega, aviso y «deja de operar», como estaban").toEqual(sinNombre(antes.sede));
      expect(tras.cambios, "los cambios de municipio (y el programado), como estaban").toEqual(antes.cambios);
      await cambiarNombre(s.nombre);
      const vuelta = await leerSede(s.id);
      expect(vuelta.sede, "todo como al empezar").toEqual(antes.sede);
      expect(vuelta.cambios, "los cambios de municipio, como al empezar").toEqual(antes.cambios);
    } finally {
      await sql`update sedes set nombre = ${s.nombre} where id = ${s.id} and nombre <> ${s.nombre}`;
      await p.close();
    }
  }, PRUEBA);

  it("«Dejar de operar»: la hoja muestra los cuatro pendientes antes de confirmar; «No cambiar nada» vuelve sin cambiar nada", async () => {
    const s = original;
    if (!s) return;
    const [antes] = await sql<{ desde: string | null }[]>`select cerrada_desde::text as desde from sedes where id = ${s.id}`;
    const p = await como(CECILIA, TELEFONO);
    await ir(p, ficha());
    await p.locator("main a").filter({ hasText: /^\s*Dejar de operar la sede\s*$/ }).click();
    await p.waitForSelector("dialog#hoja-operar[open]", { timeout: 10_000 });
    await p.locator("dialog#hoja-operar").getByLabel("Desde el día").fill(desdeOperar);
    await p.locator("dialog#hoja-operar").getByRole("button", { name: "Ver lo que queda pendiente" }).click();
    await p.waitForURL((u) => u.searchParams.get("desde") === desdeOperar, { timeout: NAVEGACION });
    await esperarContenido(p);
    await p.waitForSelector("dialog#hoja-operar[open] dl[data-pendientes]", { timeout: 10_000 });
    const dts = (await p.locator("dialog#hoja-operar dl[data-pendientes] > div > dt").allTextContents()).map(enUnaLinea);
    expect(dts, "los cuatro pendientes, antes de confirmar").toEqual(PENDIENTES);
    expect(await p.locator("dialog#hoja-operar dl[data-pendientes]").isVisible(), "visibles").toBe(true);
    const confirmar = p.locator("dialog#hoja-operar").getByRole("button", { name: `Dejar de operar ${s.nombre} desde el ${fechaLarga(desdeOperar)}` });
    expect(await confirmar.isVisible(), "la confirmación, visible").toBe(true);
    await p.locator("dialog#hoja-operar a").filter({ hasText: /^\s*No cambiar nada\s*$/ }).click();
    await p.waitForURL((u) => u.pathname === ficha() && !u.searchParams.has("panel") && !u.searchParams.has("cambiar"), { timeout: NAVEGACION });
    await p.waitForFunction(() => !document.querySelector("dialog#hoja-operar[open]"), undefined, { timeout: 10_000 });
    const [despues] = await sql<{ desde: string | null }[]>`select cerrada_desde::text as desde from sedes where id = ${s.id}`;
    expect(despues?.desde ?? null, "cerrada_desde, como estaba").toBe(antes?.desde ?? null);
    await p.close();
  }, PRUEBA);

  it("con JavaScript: «Cambiar» abre la hoja como modal; Escape la cierra, la dirección pierde ?panel y el foco vuelve a la fila", async () => {
    for (const vista of [TELEFONO, ESCRITORIO]) {
      const p = await como(CECILIA, vista);
      await ir(p, ficha());
      for (const f of FILAS) {
        const clave = CLAVE_DE_FILA[f];
        await fila(p, f).getByRole("link", { name: new RegExp(`^Cambiar\\s*:\\s*${escapar(f)}$`) }).click();
        await p.waitForURL((u) => u.searchParams.get("panel") === clave, { timeout: NAVEGACION });
        await p.waitForSelector(`dialog#hoja-${clave}[open]`, { timeout: 10_000 });
        await p.waitForFunction((x) => document.querySelector(`dialog#${x}`)?.matches(":modal") ?? false, `hoja-${clave}`, { timeout: 10_000 });
        await p.keyboard.press("Escape");
        await p.waitForFunction((x) => !document.querySelector(`dialog#${x}[open]`), `hoja-${clave}`, { timeout: 10_000 });
        await p.waitForURL((u) => !u.searchParams.has("panel"), { timeout: NAVEGACION });
        await p.waitForTimeout(200);
        const enLaFila = await p.evaluate(() => {
          const li = document.activeElement?.closest("li[data-fila]");
          return (li?.textContent ?? "").replace(/\s+/g, " ").trim();
        });
        expect(enLaFila, `${vista.width} px: el foco vuelve a la fila «${f}»`).toMatch(new RegExp(`^${escapar(f)}`));
      }
      await p.close();
    }
  }, PRUEBA);

  // axe en 0 (como R50): la lista, la sede, cada hoja abierta (por dirección), los pendientes y los dos pasos de
  // «Abrir una sede».
  const RUTAS: { nombre: string; ruta: () => string; espera?: string }[] = [
    { nombre: "sedes", ruta: () => "/sedes" },
    { nombre: "sede", ruta: () => ficha() },
    { nombre: "hoja-nombre", ruta: () => `${ficha()}?panel=nombre`, espera: "dialog#hoja-nombre[open]" },
    { nombre: "hoja-municipio", ruta: () => `${ficha()}?panel=municipio`, espera: "dialog#hoja-municipio[open]" },
    { nombre: "hoja-aviso", ruta: () => `${ficha()}?panel=aviso`, espera: "dialog#hoja-aviso[open]" },
    { nombre: "hoja-operar", ruta: () => `${ficha()}?panel=operar&desde=${desdeOperar}`, espera: "dialog#hoja-operar[open] dl[data-pendientes]" },
    { nombre: "nueva", ruta: () => "/sedes/nueva" },
    { nombre: "nueva-paso-2", ruta: () => PASO_2 },
  ];
  it.each([TELEFONO, ESCRITORIO])("axe en 0 a $width px: la lista, la sede, cada hoja abierta, los pendientes y los dos pasos de «Abrir una sede»", async (vista) => {
    const hallazgos: string[] = [];
    for (const e of RUTAS) {
      const p = await como(CECILIA, vista);
      await ir(p, e.ruta());
      try {
        if (e.espera) await p.waitForSelector(e.espera, { timeout: 10_000 });
      } catch (error) {
        hallazgos.push(`${e.nombre}: no se abrió (${(error as Error).message.split("\n")[0]})`);
        await p.close();
        continue;
      }
      await p.waitForTimeout(250);
      const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      hallazgos.push(...r.violations.map((v) => `${e.nombre}: ${v.id} (${v.nodes.length})`));
      await p.close();
    }
    expect(hallazgos).toEqual([]);
  }, 600_000);

  it("sin desborde de lado en 320 px: la lista, la sede con «Ver los fijos» abierto, cada hoja y los dos pasos de «Abrir una sede»", async () => {
    for (const e of RUTAS) {
      const p = await como(CECILIA, ESTRECHO);
      await ir(p, e.ruta());
      if (e.espera) await p.waitForSelector(e.espera, { timeout: 10_000 }).catch(() => undefined);
      await p.evaluate(() => document.querySelectorAll("main details:not([data-capa])").forEach((d) => ((d as HTMLDetailsElement).open = true)));
      await p.waitForTimeout(150);
      expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), e.nombre).toBe(true);
      await p.close();
    }
  }, PRUEBA);
});
