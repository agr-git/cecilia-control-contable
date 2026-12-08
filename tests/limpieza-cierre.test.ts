// R50 · «Cierre por sede» en la limpieza visual (tasks/r50-limpieza-cierre-por-sede.md): una comprobación por cada una
// de las 17 filas de «Cierre por sede» en docs/diseno/limpieza/04-nada-se-perdio.md (como la dueña) y la fila de Cierre
// de «Contador» (como el contador). Cada una dice si la fila queda a la vista, plegada o en panel, y que se alcanza en
// dos toques como máximo (regla 14).
// Lo que se puede, sin JavaScript: el HTML del servidor, leído con tests/_navegador.ts (entra con el formulario,
// ensambla los segmentos de React) y cargado en una página con JavaScript apagado, solo para buscar con selectores.
// Lo que es de toque, con Playwright: las tarjetas abiertas en escritorio y plegadas en el teléfono, el panel de una
// parte, las tres filas de «Más de …», «Fuera de la plataforma»; axe en 0 en 390 y 1360 px (recién cargada, con una sede
// abierta, con el panel de una parte y con un panel de «Más»), y sin desborde en 320 px.
// No depende del orden ni de las cifras del demo: busca por estructura (data-*) y por expresiones regulares. Sirve con la
// base recién sembrada (`pnpm sembrar`) o con la del demo (`pnpm demo`); lo que la base no trae (una sede cerrada, una
// nómina por autorizar, una parte que necesita atención) hace que esa parte se salte diciendo por qué.
// ESCRIBE EN LA BASE solo el caso «cerrar y reabrir desde el pie»: si hay una sede cerrada, la reabre y la vuelve a
// cerrar; si no, y hay una lista, la cierra y la reabre. Al terminar, los periodos de la empresa vuelven exactamente a
// como estaban (como tests/recorrido-contador.test.ts) y se borran los avisos y la bitácora del contador que dejó.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/limpieza-cierre.test.ts
// Sin URL_APP queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { FUERA_DE_LA_PLATAFORMA } from "../nucleo/contador";
import { MODULOS_DEL_CIERRE, PARTES_DEL_CIERRE } from "../nucleo/cierre";
import { mesLargo } from "../nucleo/calendario";
import { Navegador, URL_APP } from "./_navegador";
import { EMPRESA, idDe, sedeDe } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1360, height: 900 };
const ESTRECHO = { width: 320, height: 720 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const CECILIA = "Cecilia Marulanda";
const HERNAN = "Hernán Ospina";
// [S] El mes de trabajo de la base sembrada y del demo (FECHA_DEMO, 10/11/2026): octubre de 2026. Se pide explícito en
// /cierre/<sede>?mes= para comprobar que el mes se conserva.
const MES = "2026-10";
const MES_LARGO = mesLargo(MES); // «octubre de 2026»
const MES_SOLO = MES_LARGO.replace(/ de \d{4}$/, ""); // «octubre»
// [S] La sede que se abre por dirección: Circunvalar va atrasada en la siembra y en el demo, así que tiene partes
// pendientes y una lista con algo que mirar. Si no las tuviera, la prueba lo dice.
const SEDE_ABIERTA = "Circunvalar" as const;
const MOTIVO_DE_PRUEBA = "Prueba R50: reabrir desde el pie de la tarjeta.";

const ESTADO_DE_SEDE = /Atrasada \d+ días?|Con pendientes, sin atraso|Lista para cerrar|Cerró el mes|En curso, sin atraso/;
const VEREDICTO = /Faltan? \d+ de \d+ partes|cerraron|cerró|va en curso|partes están listas/;
const PILDORA_DE_PARTE = /Atrasad[oa] \d+ días?|Te toca a ti|Espera a la dueña|Necesita atención|Lista|Con pendientes|Cerrado|En curso/;
const FALTA = /^Falta: .+|^Lista para que el contador la cierre$|^Cerrada por el contador$/;
const CLAVES = PARTES_DEL_CIERRE.map((p) => p.clave);
const NOMBRE_LARGO = new Map<string, string>(PARTES_DEL_CIERRE.map((p) => [p.clave, p.nombre]));
const MODULO_DE = new Map<string, string>(PARTES_DEL_CIERRE.map((p) => [p.clave, p.modulo]));
const LISTA = /^(Lista|Cerrado)$/;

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

type Fila = Record<string, string | null>;
interface SedeLeida {
  id: string;
  nombre: string;
  cerrada: boolean;
}

describe.skipIf(!activa)("Cierre por sede: las 17 filas de «nada se perdió» y la del contador (R50)", () => {
  let navegador: Browser;
  let sql: Base;
  let inicio = "";
  const sesiones = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  const contextos: BrowserContext[] = [];
  let navDuena: Navegador;
  let navContador: Navegador;
  // El HTML del servidor, cargado en páginas sin JavaScript.
  let estatico: Page; // /cierre como la dueña
  let deSede: Page; // /cierre/<Circunvalar>?mes=2026-10 como la dueña
  let delContador: Page; // /cierre como el contador
  let conPanel: Page | null = null; // el panel de una parte pendiente de Circunvalar
  let clavePanel = ""; // la parte de ese panel
  let hrefPanel = "";
  let sedes: SedeLeida[] = [];
  const idAbierta = (): string => sedeDe(SEDE_ABIERTA);
  // Lo que la prueba puede tocar, como estaba al empezar.
  let periodos: Fila[] = [];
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
  const tarjeta = (p: Page, id: string): Locator => p.locator(`ul[data-sedes] > li[data-sede="${id}"]`);
  // La ayuda del título: el «?» (AyudaAlTocar) cuyo summary se llama «Qué es esto: Qué significa cada estado».
  const AYUDA = 'details:has(> summary[aria-label*="Qué significa cada estado"])';
  // Las partes de una tarjeta, en el orden de la página: clave y texto de su enlace.
  const partesDe = async (t: Locator): Promise<{ clave: string; texto: string; href: string }[]> =>
    t.locator("ul[data-partes] > li[data-parte]").evaluateAll((lis) =>
      lis.map((li) => {
        const a = li.querySelector("a[data-panel-abre]");
        return { clave: li.getAttribute("data-parte") ?? "", texto: (li.textContent ?? "").replace(/\s+/g, " ").trim(), href: a?.getAttribute("href") ?? "" };
      }),
    );
  // La píldora de una parte: lo que dice su fila después del nombre largo.
  const pildoraDe = (clave: string, textoDeFila: string): string => {
    const nombre = NOMBRE_LARGO.get(clave) ?? "";
    return enUnaLinea(textoDeFila.startsWith(nombre) ? textoDeFila.slice(nombre.length) : textoDeFila);
  };

  // Las sedes de una página, por estructura: id, nombre (del summary, antes del estado) y si está cerrada.
  async function leerSedes(p: Page): Promise<SedeLeida[]> {
    const lis = p.locator("ul[data-sedes] > li[data-sede]");
    const salida: SedeLeida[] = [];
    for (let i = 0; i < (await lis.count()); i += 1) {
      const li = lis.nth(i);
      const resumen = enUnaLinea(await li.locator("details[data-tarjeta-sede] > summary").first().textContent().catch(() => ""));
      const nombre = ["Centro", "Cable", "Circunvalar"].find((n) => resumen.includes(n)) ?? resumen.split(" ")[0] ?? "";
      salida.push({ id: (await li.getAttribute("data-sede")) ?? "", nombre, cerrada: /Cerró el mes/.test(resumen) || /Cerrada por el contador/.test(resumen) });
    }
    return salida;
  }

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    const [ahora] = await sql<{ t: string }[]>`select now()::text as t`;
    inicio = ahora?.t ?? "";
    periodos = await sql<Fila[]>`
      select id::text as id, estado, cerrado_por::text as cerrado_por, cerrado_en::text as cerrado_en,
             reabierto_por::text as reabierto_por, reabierto_en::text as reabierto_en, motivo_reapertura
      from periodos where empresa_id = ${EMPRESA}`;
    navDuena = new Navegador();
    expect((await navDuena.ingresar(CECILIA)).destino, "la dueña entra").not.toMatch(/^\/ingreso/);
    navContador = new Navegador();
    expect((await navContador.ingresar(HERNAN)).destino, "el contador entra").not.toMatch(/^\/ingreso/);
    estatico = await cargarSinJavaScript(navDuena, "/cierre");
    deSede = await cargarSinJavaScript(navDuena, `/cierre/${idAbierta()}?mes=${MES}`);
    delContador = await cargarSinJavaScript(navContador, "/cierre");
    sedes = await leerSedes(estatico);
    // El panel de la primera parte pendiente de la sede abierta (con la página de hoy no hay partes: queda null y las
    // filas que lo usan fallan diciendo que no está).
    const pendiente = (await partesDe(tarjeta(deSede, idAbierta()))).find((p) => !LISTA.test(pildoraDe(p.clave, p.texto)) && p.href !== "");
    if (pendiente) {
      clavePanel = pendiente.clave;
      hrefPanel = pendiente.href;
      conPanel = await cargarSinJavaScript(navDuena, pendiente.href);
    }
  }, 240_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    if (!sql) return;
    try {
      if (escribio && inicio) {
        const desde = sql`${inicio}::timestamptz`;
        const json = JSON.stringify(periodos);
        // Como recorrido-contador: lo que la prueba creó se borra; primero vuelven a abrirse los que estaban abiertos,
        // luego a cerrarse los que estaban cerrados, con sus mismas marcas.
        const ids = periodos.map((f) => f.id ?? "");
        if (ids.length > 0) await sql`delete from periodos where empresa_id = ${EMPRESA} and id not in ${sql(ids)}`;
        else await sql`delete from periodos where empresa_id = ${EMPRESA}`;
        for (const estado of ["abierto", "cerrado"]) {
          await sql`
            update periodos p set estado = x.estado, cerrado_por = x.cerrado_por, cerrado_en = x.cerrado_en,
                   reabierto_por = x.reabierto_por, reabierto_en = x.reabierto_en, motivo_reapertura = x.motivo_reapertura
            from jsonb_to_recordset(${json}::text::jsonb) as x(id uuid, estado text, cerrado_por uuid, cerrado_en timestamptz, reabierto_por uuid, reabierto_en timestamptz, motivo_reapertura text)
            where p.id = x.id and x.estado = ${estado}
              and (p.estado, p.cerrado_por, p.cerrado_en, p.reabierto_por, p.reabierto_en, p.motivo_reapertura) is distinct from (x.estado, x.cerrado_por, x.cerrado_en, x.reabierto_por, x.reabierto_en, x.motivo_reapertura)`;
        }
        await sql`delete from avisos where empresa_id = ${EMPRESA} and creado_en >= ${desde}`;
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and creado_en >= ${desde} and quien = ${idDe("contador")}`;
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  // ---------- Una comprobación por fila de «Cierre por sede» (sobre el HTML del servidor, como la dueña) ----------

  it("fila 1 · Título, fecha, meses: a la vista; el veredicto, a la vista", async () => {
    expect(await texto(estatico, "h1"), "el título").toMatch(/^Cierre por sede/);
    expect(await toques(estatico, "h1"), "el título, a la vista").toBe(0);
    expect(await cuenta(estatico, "[data-fecha]"), "la fecha en [data-fecha]").toBe(1);
    expect(await texto(estatico, "[data-fecha]"), "la fecha corta, «10 de noviembre»").toMatch(/^\d{1,2} de [a-z]+$/);
    expect(await toques(estatico, "[data-fecha]"), "la fecha, a la vista").toBe(0);
    expect(await cuenta(estatico, 'main a[href^="/cierre"][href*="mes="]'), "el selector de meses").toBeGreaterThanOrEqual(1);
    expect(await toques(estatico, 'main a[href^="/cierre"][href*="mes="]'), "los meses, a la vista").toBe(0);
    expect(await texto(estatico, "[data-veredicto]"), "la frase de veredicto").toMatch(VEREDICTO);
    expect(await toques(estatico, "[data-veredicto]"), "el veredicto, a la vista").toBe(0);
  });

  it("fila 2 · Totales con enlace (por revisar, necesitan atención, por enviar): a la vista, como tres fichas", async () => {
    const totales = "[data-totales]";
    expect(await cuenta(estatico, totales), "las fichas").toBe(1);
    // La cifra va en su propio <b>, seguida de un espacio de verdad: el texto y el nombre accesible leen «27 por revisar».
    const fichas: [string, RegExp][] = [
      ['a[href="/bandeja"]', /^\d+ por revisar$/],
      ['a[href="/bandeja?vista=atencion"]', /^\d+ necesitan? atención$/],
      ['a[href="/salida"]', /^\d+ por enviar a World Office$/],
    ];
    for (const [sel, re] of fichas) {
      expect(await cuenta(estatico, `${totales} ${sel}`), sel).toBe(1);
      expect(await texto(estatico, `${totales} ${sel}`), sel).toMatch(re);
      expect(await toques(estatico, `${totales} ${sel}`), `${sel}, a la vista`).toBe(0);
    }
    expect(await cuenta(estatico, `${totales} a`), "tres, ni una más").toBe(3);
  });

  it("fila 3 · Tabla de sedes por partes → una tarjeta por sede: nombre, estado, «n de 7», siete marcas y lo que falta, a la vista", async () => {
    // La tabla de escritorio y la lista del teléfono de antes ya no están.
    expect(await cuenta(estatico, "main table"), "sin la tabla de sedes por partes").toBe(0);
    const lis = estatico.locator("ul[data-sedes] > li[data-sede]");
    const n = await lis.count();
    expect(n, "una tarjeta por sede").toBeGreaterThanOrEqual(3);
    for (const nombre of ["Centro", "Cable", "Circunvalar"]) expect(sedes.some((s) => s.nombre === nombre), nombre).toBe(true);
    for (let i = 0; i < n; i += 1) {
      const li = lis.nth(i);
      const nombre = sedes[i]?.nombre ?? `sede ${i + 1}`;
      expect(await cuenta(li, ":scope > details[data-tarjeta-sede]"), `${nombre}: su tarjeta`).toBe(1);
      expect(await li.locator("details[data-tarjeta-sede]").evaluate((d) => (d as HTMLDetailsElement).open), `${nombre}: en el servidor llega cerrada`).toBe(false);
      const resumen = li.locator("details[data-tarjeta-sede] > summary");
      expect(enUnaLinea(await resumen.textContent()), `${nombre}: el estado`).toMatch(ESTADO_DE_SEDE);
      expect(await texto(resumen, "[data-cuenta]"), `${nombre}: «n de 7»`).toMatch(/^\d de 7$/);
      expect(await cuenta(resumen, "[data-marcas] [data-tono]"), `${nombre}: siete marcas`).toBe(7);
      expect(await resumen.locator("[data-marcas]").getAttribute("aria-hidden"), `${nombre}: las marcas, solo para el ojo`).toBe("true");
      expect(await texto(resumen, "[data-falta]"), `${nombre}: lo que falta, escrito`).toMatch(FALTA);
      expect(await toques(li, "details[data-tarjeta-sede] > summary [data-falta]"), `${nombre}: a la vista`).toBe(0);
    }
  });

  it("fila 4 · Estado y líneas de cada parte: el estado al abrir la sede (1 toque); las líneas, en el panel de la parte (2 toques)", async () => {
    const t = tarjeta(estatico, idAbierta());
    const partes = await partesDe(t);
    expect(partes.map((p) => p.clave).sort(), "las siete partes").toEqual([...CLAVES].sort());
    for (const p of partes) {
      expect(pildoraDe(p.clave, p.texto), `${p.clave}: su píldora`).toMatch(PILDORA_DE_PARTE);
      expect(p.texto, `${p.clave}: su nombre largo`).toContain(NOMBRE_LARGO.get(p.clave) ?? "");
      expect(p.href, `${p.clave}: abre su panel por dirección`).toMatch(new RegExp(`[?&]panel=parte-${idAbierta()}-${p.clave}(&|$)`));
    }
    expect(await toques(t, "ul[data-partes] > li[data-parte] a[data-panel-abre]"), "el estado, a un toque (abrir la sede)").toBe(1);
    // Sin ?panel no se pinta ningún panel de parte; con él, solo el pedido, abierto.
    expect(await cuenta(estatico, "dialog#parte"), "sin ?panel, ningún panel de parte").toBe(0);
    expect(conPanel, `el panel de una parte pendiente de ${SEDE_ABIERTA}`).not.toBeNull();
    if (!conPanel) return;
    expect(await cuenta(conPanel, "dialog[data-panel][open]#parte"), "el panel, abierto").toBe(1);
    expect(await conPanel.locator("dialog#parte").getAttribute("data-panel-parte"), "la parte pedida").toBe(clavePanel);
    const titulo = await texto(conPanel, "dialog#parte h2");
    expect(titulo, "su título, el nombre de la parte").toContain(NOMBRE_LARGO.get(clavePanel) ?? "?");
    expect(titulo, "su subtítulo, «<Sede> · octubre de 2026»").toContain(`${SEDE_ABIERTA} · ${MES_LARGO}`);
    const cuerpo = enUnaLinea(await conPanel.locator("dialog#parte").textContent());
    expect(cuerpo.length, "sus líneas").toBeGreaterThan(titulo.length + 20);
    expect(cuerpo, "su píldora").toMatch(PILDORA_DE_PARTE);
    // Dos toques desde /cierre: abrir la sede y tocar la parte.
    expect(1 + (await toques(t, "a[data-panel-abre]")), "el panel, a dos toques").toBeLessThanOrEqual(2);
  });

  it("fila 5 · «Necesita atención: …» en ámbar: la píldora de la parte (a la vista al abrir la sede); el detalle, en el panel", async (contexto) => {
    let encontrada: { href: string; clave: string } | null = null;
    for (const s of sedes) {
      for (const p of await partesDe(tarjeta(estatico, s.id))) {
        if (pildoraDe(p.clave, p.texto).includes("Necesita atención")) encontrada ??= { href: p.href, clave: p.clave };
      }
    }
    if (!encontrada) {
      expect(sedes.length, "hay tarjetas que mirar").toBeGreaterThanOrEqual(3);
      contexto.skip("Ninguna parte necesita atención en esta base: la píldora «Necesita atención» no se puede mirar.");
      return;
    }
    const panel = await cargarSinJavaScript(navDuena, encontrada.href);
    const cuerpo = enUnaLinea(await panel.locator("dialog#parte").textContent());
    expect(cuerpo, "el detalle, en el panel").toMatch(/Necesita atención: \S/);
    // [S] «En ámbar»: sin estilos no se mide el color; basta con que el detalle sea un elemento propio, aparte de las
    // demás líneas (el color lo miran critique, las capturas y axe).
    const propio = panel.locator("dialog#parte *").filter({ hasText: /^\s*Necesita atención: / });
    expect(await propio.count(), "un elemento propio para lo que necesita atención").toBeGreaterThanOrEqual(1);
  });

  it("fila 6 · Quién actúa y «Abrir {módulo}»: en el panel de la parte", async () => {
    expect(conPanel, "el panel de una parte pendiente").not.toBeNull();
    if (!conPanel) return;
    const cuerpo = enUnaLinea(await conPanel.locator("dialog#parte").textContent());
    expect(cuerpo, "quién actúa").toMatch(/Te toca a ti|Le toca a .+|Espera a /);
    const modulo = MODULO_DE.get(clavePanel) ?? "?";
    const abrir = conPanel.locator(`dialog#parte a[href^="/modulos/${modulo}"]`).filter({ hasText: /^\s*Abrir / });
    const autorizar = conPanel.locator('dialog#parte a[href="/panel"]').filter({ hasText: "Autorizarla en tu inicio" });
    expect((await abrir.count()) + (await autorizar.count()), `«Abrir {módulo}» (/modulos/${modulo}) o, en la nómina, «Autorizarla en tu inicio»`).toBeGreaterThanOrEqual(1);
    // «Cerrar» es un enlace a la misma dirección sin ?panel (y con el mes).
    const cerrar = conPanel.locator("dialog#parte a").filter({ hasText: /^\s*Cerrar\s*$/ });
    expect(await cerrar.count(), "«Cerrar», un enlace").toBe(1);
    const href = (await cerrar.getAttribute("href")) ?? "";
    expect(href, "sin ?panel").not.toMatch(/panel=/);
    expect(href, "a la misma sede").toMatch(new RegExp(`^/cierre(/${idAbierta()})?(\\?|$)`));
    expect(href, "con el mes").toContain(`mes=${MES}`);
  });

  it("fila 7 · «Autorizarla en tu inicio»: en la franja «Te toca a ti» arriba (a la vista) y en el panel de la nómina", async (contexto) => {
    const franja = "[data-te-toca]";
    // La nómina que le toca a la dueña, si la hay, en alguna tarjeta.
    let nomina: { href: string } | null = null;
    for (const s of sedes) {
      const p = (await partesDe(tarjeta(estatico, s.id))).find((x) => x.clave === "nomina" && pildoraDe(x.clave, x.texto) === "Te toca a ti");
      if (p) nomina ??= { href: p.href };
    }
    if ((await cuenta(estatico, franja)) === 0) {
      expect(nomina, "sin franja, ninguna nómina le toca a la dueña").toBeNull();
      contexto.skip("No hay una nómina por autorizar en esta base (¿ya autorizada?): la franja no sale. Siembra otra vez o corre `pnpm demo`.");
      return;
    }
    expect(await texto(estatico, franja), "la franja").toMatch(/Te toca a ti/);
    expect(await texto(estatico, franja), "cuántas").toMatch(/Autorizar \d+ nóminas?/);
    const enlace = estatico.locator(`${franja} a[href="/panel"]`);
    expect(enUnaLinea(await enlace.first().textContent()), "«Autorizarla(s) en tu inicio»").toMatch(/^Autorizarlas? en tu inicio$/);
    expect(await toques(estatico, `${franja} a[href="/panel"]`), "a la vista").toBe(0);
    expect(await antesQue(estatico, franja, "ul[data-sedes]"), "arriba, antes de las tarjetas").toBe(true);
    expect(nomina, "la parte de nómina con «Te toca a ti»").not.toBeNull();
    if (!nomina) return;
    const panel = await cargarSinJavaScript(navDuena, nomina.href);
    expect(await panel.locator('dialog#parte a[href="/panel"]').filter({ hasText: "Autorizarla en tu inicio" }).count(), "en el panel de la nómina").toBe(1);
  });

  it("fila 8 · «Listas (n): …» → las partes listas van al final de la lista de cada sede", async () => {
    for (const s of sedes) {
      const pildoras = (await partesDe(tarjeta(estatico, s.id))).map((p) => pildoraDe(p.clave, p.texto));
      expect(pildoras, `${s.nombre}: siete partes`).toHaveLength(7);
      const primeraLista = pildoras.findIndex((p) => LISTA.test(p));
      if (primeraLista < 0) continue;
      expect(pildoras.slice(primeraLista).every((p) => LISTA.test(p)), `${s.nombre}: pendientes primero, listas al final (${pildoras.join(" · ")})`).toBe(true);
    }
    expect(enUnaLinea(await estatico.locator("main").textContent()), "sin la línea «Listas (n)»").not.toMatch(/Listas \(\d+\)/);
  });

  it("fila 9 · Sede cerrada: «Ya no se puede cambiar… el contador reabre el mes y te avisa», en el panel de cada parte (2 toques)", async (contexto) => {
    const cerrada = sedes.find((s) => s.cerrada);
    if (!cerrada) {
      contexto.skip("Ninguna sede está cerrada en esta base (la recién sembrada; `pnpm demo` cierra Centro).");
      return;
    }
    const partes = await partesDe(tarjeta(estatico, cerrada.id));
    expect(partes.every((p) => pildoraDe(p.clave, p.texto) === "Cerrado"), `${cerrada.nombre}: sus siete partes, «Cerrado»`).toBe(true);
    const panel = await cargarSinJavaScript(navDuena, partes[0]?.href ?? `/cierre/${cerrada.id}`);
    expect(enUnaLinea(await panel.locator("dialog#parte").textContent()), "en el panel").toContain("Ya no se puede cambiar. Si hay que corregir algo, el contador reabre el mes y te avisa.");
    expect(1 + (await toques(tarjeta(estatico, cerrada.id), "a[data-panel-abre]")), "a dos toques").toBeLessThanOrEqual(2);
  });

  it("fila 10 · «Qué significa cada estado»: en el «?» junto al título (1 toque)", async () => {
    expect(await cuenta(estatico, AYUDA), "el «?»").toBe(1);
    expect(await estatico.locator(AYUDA).evaluate((d) => (d as HTMLDetailsElement).open), "cerrado al llegar").toBe(false);
    expect(await toques(estatico, `${AYUDA} > summary`), "el «?», a la vista").toBe(0);
    // Junto al título: dentro del h1 o en el mismo bloque que él.
    expect(await estatico.locator(AYUDA).evaluate((d) => { const h1 = document.querySelector("h1"); return Boolean(h1 && (h1.contains(d) || h1.parentElement?.contains(d))); }), "junto al título").toBe(true);
    const dentro = enUnaLinea(await estatico.locator(AYUDA).textContent());
    for (const estado of ["Cerrado", "Lista", "Con pendientes", "Atrasado"]) expect(dentro, estado).toContain(estado);
    expect(await estatico.locator(AYUDA).getByText("Con pendientes").first().evaluate(toquesHasta), "a un toque").toBe(1);
  });

  it("fila 11 · «Planeación de compras no es parte del cierre…» e «Impuestos de la empresa»: en el «?», en «Lo que no entra en el cierre» (2 toques)", async () => {
    const fuera = estatico.locator(`${AYUDA} details`).filter({ has: estatico.locator("summary", { hasText: "Lo que no entra en el cierre" }) });
    expect(await fuera.count(), "«Lo que no entra en el cierre», dentro del «?»").toBe(1);
    expect(enUnaLinea(await fuera.textContent()), "Planeación de compras").toContain("Planeación de compras no es parte del cierre");
    const impuestos = fuera.locator('a[href="/modulos/impuestos?pestana=empresa"]');
    expect(await impuestos.count(), "el enlace a Impuestos de la empresa").toBe(1);
    expect(enUnaLinea(await impuestos.textContent())).toContain("Impuestos de la empresa");
    expect(await impuestos.evaluate(toquesHasta), "a dos toques").toBeLessThanOrEqual(2);
  });

  it("fila 12 · «El mes lo cierra el contador… Tú no tienes que hacer nada más…»: en el «?» (1 toque); el contador lee la suya", async () => {
    const frase = estatico.locator(AYUDA).getByText(/El mes lo cierra el contador cuando las 7 partes están listas\./);
    expect(await frase.count(), "la frase, en el «?»").toBeGreaterThanOrEqual(1);
    expect(enUnaLinea(await estatico.locator(AYUDA).textContent())).toContain("Tú no tienes que hacer nada más que lo que dice «Te toca a ti».");
    expect(await frase.first().evaluate(toquesHasta), "a un toque").toBe(1);
    // [S] El contador no lee «Tú no tienes que hacer nada más…»: lee «Cierras el mes de cada sede al pie de su tarjeta…».
    const suya = enUnaLinea(await delContador.locator(AYUDA).textContent());
    expect(suya, "la del contador").toContain("Cierras el mes de cada sede al pie de su tarjeta");
    expect(suya, "no la de la dueña").not.toContain("Tú no tienes que hacer nada más");
  });

  it("fila 13 · «De toda la empresa, sin sede todavía: n compras…»: fila «Sin sede todavía» (a la vista) y su panel (1 toque)", async () => {
    const boton = 'section[data-mas] button[data-panel-abre="sin-sede"]';
    expect(await cuenta(estatico, boton), "la fila").toBe(1);
    expect(await texto(estatico, boton)).toContain("Sin sede todavía");
    expect(await toques(estatico, boton), "a la vista").toBe(0);
    expect(await cuenta(estatico, "dialog#sin-sede"), "el panel llega en el HTML").toBe(1);
    expect(await estatico.locator("dialog#sin-sede").evaluate((d) => (d as HTMLDialogElement).open), "cerrado al llegar").toBe(false);
    const cuerpo = enUnaLinea(await estatico.locator("dialog#sin-sede").textContent());
    expect(cuerpo, "lo de toda la empresa").toMatch(/De toda la empresa, sin sede todavía: \d+ compras? necesitan? atención|Ninguna/);
    const bandeja = estatico.locator("dialog#sin-sede a[href^='/bandeja']").filter({ hasText: "Abrir la bandeja" });
    expect(await bandeja.count(), "«Abrir la bandeja»").toBe(1);
    expect(await bandeja.evaluate(toquesHasta), "a un toque").toBe(1);
  });

  it("fila 14 · «Soportes en papel», por sede y tratamiento: fila con el total (a la vista) y panel con el detalle (1 toque)", async () => {
    const boton = 'section[data-mas] button[data-panel-abre="papel"]';
    expect(await cuenta(estatico, boton), "la fila").toBe(1);
    expect(await texto(estatico, boton), "con el total").toMatch(/Soportes en papel.*(\d+|Ninguno)/);
    expect(await toques(estatico, boton), "a la vista").toBe(0);
    expect(await cuenta(estatico, "dialog#papel"), "el panel llega en el HTML").toBe(1);
    expect(await texto(estatico, "dialog#papel h2"), "su título").toContain(`Soportes en papel en ${MES_LARGO}`);
    const cuerpo = enUnaLinea(await estatico.locator("dialog#papel").textContent());
    expect(cuerpo, "por sede y tratamiento, o «Ninguno: …»").toMatch(/Ninguno: |Centro|Cable|Circunvalar|No se pudo leer/);
    expect(await toques(estatico, "dialog#papel h2"), "a un toque").toBe(1);
  });

  it("fila 15 · «Se aprobó solo» y «Ver qué se aprueba solo»: fila y panel (1 toque); el enlace, solo para quien puede abrirlo", async () => {
    const boton = 'section[data-mas] button[data-panel-abre="solo"]';
    expect(await cuenta(estatico, boton), "la fila").toBe(1);
    expect(await texto(estatico, boton)).toContain("Se aprobó solo");
    expect(await toques(estatico, boton), "a la vista").toBe(0);
    expect(await texto(estatico, "dialog#solo h2"), "su título").toContain(`Se aprobó solo en ${MES_LARGO}`);
    const ver = estatico.locator('dialog#solo a[href^="/aprobacion"]').filter({ hasText: "Ver qué se aprueba solo" });
    expect(await ver.count(), "la dueña puede abrir /aprobacion: el enlace está").toBe(1);
    expect(await ver.evaluate(toquesHasta), "a un toque").toBe(1);
    // El contador: si ve el enlace, es porque puede abrir /aprobacion.
    const delC = delContador.locator('dialog#solo a[href^="/aprobacion"]');
    if ((await delC.count()) > 0) {
      const r = await navContador.pedir("/aprobacion");
      expect(r.estado, "si el contador ve el enlace, la ruta le abre").toBe(200);
    }
  });

  it("fila 16 · Pantalla de una sede: /cierre/<sede> abre la lista con esa sede desplegada, sin las pestañas de antes, y conserva el mes", async () => {
    expect(await texto(deSede, "h1"), "la misma lista").toMatch(/^Cierre por sede/);
    expect(await cuenta(deSede, "ul[data-sedes] > li[data-sede]"), "todas las sedes").toBeGreaterThanOrEqual(3);
    const abiertas = await deSede.locator("ul[data-sedes] > li[data-sede]").evaluateAll((lis) =>
      lis.map((li) => ({ id: li.getAttribute("data-sede"), abierta: (li.querySelector("details[data-tarjeta-sede]") as HTMLDetailsElement | null)?.open ?? false })),
    );
    expect(abiertas.filter((a) => a.abierta).map((a) => a.id), `solo ${SEDE_ABIERTA}, desplegada`).toEqual([idAbierta()]);
    expect(await cuenta(deSede, 'nav[aria-label="Sedes"]'), "sin las pestañas de sedes").toBe(0);
    expect(enUnaLinea(await deSede.locator("body").textContent()), "sin «Todas, en la grilla»").not.toContain("Todas, en la grilla");
    expect(await toques(tarjeta(deSede, idAbierta()), "ul[data-partes] a[data-panel-abre]"), "sus partes, a la vista").toBe(0);
    // El mes elegido se conserva en las partes.
    for (const p of await partesDe(tarjeta(deSede, idAbierta()))) expect(p.href, `${p.clave}: con el mes`).toContain(`mes=${MES}`);
    expect(hrefPanel, "el panel se pide con el mes").toContain(`mes=${MES}`);
  });

  it("fila 17 · Cerrar y reabrir el mes, «Fuera de la plataforma»: son del contador; la dueña no los ve", async () => {
    expect(await cuenta(estatico, "[data-pie-contador]"), "sin el pie del contador").toBe(0);
    expect(await cuenta(estatico, 'dialog[id^="reabrir-"], dialog[id^="fuera-"]'), "sin sus paneles").toBe(0);
    const main = enUnaLinea(await estatico.locator("main").textContent());
    expect(main, "sin «Cerrar <mes> de <sede>»").not.toMatch(new RegExp(`Cerrar ${MES_SOLO} de`));
    expect(main, "sin «Fuera de la plataforma»").not.toContain("Fuera de la plataforma");
    expect(await cuenta(estatico, 'textarea[name="motivo"]'), "sin el formulario de reabrir").toBe(0);
  });

  // ---------- La fila de Cierre de «Contador» ----------

  it("contador · al pie de cada sede: «Cerrar {mes} de {sede}» o «Reabrir…», y «Fuera de la plataforma» con sus cuatro casillas (≤ 2 toques)", async () => {
    const sedesC = await leerSedes(delContador);
    expect(sedesC.length, "las tarjetas del contador").toBeGreaterThanOrEqual(3);
    for (const s of sedesC) {
      const t = tarjeta(delContador, s.id);
      const pie = t.locator("[data-pie-contador]");
      expect(await pie.count(), `${s.nombre}: el pie`).toBe(1);
      expect(await pie.evaluate(toquesHasta), `${s.nombre}: el pie, a un toque (abrir la tarjeta)`).toBeLessThanOrEqual(1);
      if (!s.cerrada) {
        const form = pie.locator("form").filter({ has: delContador.locator(`input[type="hidden"][name="sede"][value="${s.id}"]`) });
        expect(await form.count(), `${s.nombre}: el formulario de cerrar, con la sede`).toBe(1);
        expect(await form.locator(`input[type="hidden"][name="mes"][value="${MES}"]`).count(), `${s.nombre}: con el mes`).toBe(1);
        const boton = form.locator("button").filter({ hasText: new RegExp(`^\\s*Cerrar ${MES_SOLO} de ${escapar(s.nombre)}\\s*$`) });
        expect(await boton.count(), `${s.nombre}: «Cerrar ${MES_SOLO} de ${s.nombre}»`).toBe(1);
        if ((await boton.getAttribute("aria-disabled")) === "true") expect(enUnaLinea(await pie.textContent()), `${s.nombre}: «Faltan N» al lado`).toMatch(/Faltan \d+/);
      } else {
        const abre = pie.locator(`button[data-panel-abre="reabrir-${s.id}"]`);
        expect(await abre.count(), `${s.nombre}: «Reabrir…»`).toBe(1);
        expect(enUnaLinea(await abre.textContent())).toMatch(/^Reabrir…$/);
        const d = delContador.locator(`dialog#reabrir-${s.id}`);
        expect(await d.count(), `${s.nombre}: el panel de reabrir llega en el HTML`).toBe(1);
        const form = d.locator("form");
        expect(await form.locator(`input[type="hidden"][name="sede"][value="${s.id}"]`).count(), `${s.nombre}: con la sede`).toBe(1);
        expect(await form.locator(`input[type="hidden"][name="mes"][value="${MES}"]`).count(), `${s.nombre}: con el mes`).toBe(1);
        const motivo = form.locator('textarea[name="motivo"]');
        expect(await motivo.count(), `${s.nombre}: el motivo`).toBe(1);
        expect(await motivo.getAttribute("required"), "el motivo es obligatorio").not.toBeNull();
        const idMotivo = (await motivo.getAttribute("id")) ?? "";
        expect(enUnaLinea(await form.locator(`label[for="${idMotivo}"]`).textContent()), "su etiqueta").toBe("¿Por qué la reabres?");
        expect(await form.locator("button").filter({ hasText: `Reabrir ${MES_SOLO} de ${s.nombre}` }).count(), `«Reabrir ${MES_SOLO} de ${s.nombre}»`).toBe(1);
        expect(await form.locator("button").first().evaluate(toquesHasta), `${s.nombre}: reabrir, a dos toques`).toBeLessThanOrEqual(2);
      }
      const fuera = pie.locator(`button[data-panel-abre="fuera-${s.id}"]`);
      expect(await fuera.count(), `${s.nombre}: «Fuera de la plataforma»`).toBe(1);
      expect(enUnaLinea(await fuera.textContent())).toContain("Fuera de la plataforma");
      const hoja = delContador.locator(`dialog#fuera-${s.id}`);
      expect(await hoja.count(), `${s.nombre}: su hoja llega en el HTML`).toBe(1);
      const tareas = (await hoja.locator("li").allTextContents()).map(enUnaLinea);
      expect(tareas, `${s.nombre}: las cuatro tareas`).toEqual([...FUERA_DE_LA_PLATAFORMA]);
      expect(await hoja.locator('input[type="checkbox"]').count(), `${s.nombre}: casillas si no está cerrada; lista si lo está`).toBe(s.cerrada ? 0 : 4);
      expect(await hoja.locator('a[href="/limites"]').filter({ hasText: "Ver lo que la plataforma no hace" }).count(), "«Ver lo que la plataforma no hace»").toBe(1);
      expect(await hoja.locator("li").first().evaluate(toquesHasta), `${s.nombre}: las casillas, a dos toques`).toBeLessThanOrEqual(2);
    }
  });

  it("contador · cerrar y reabrir desde el pie de la sede dan el mismo resultado que hoy (escribe; la base vuelve como estaba)", async (contexto) => {
    // Como hoy (app/(privado)/cierre/[sede]/acciones.ts y tests/recorrido-contador.test.ts): un <form> con acción de
    // servidor y los ocultos `sede` y `mes` (y `motivo` para reabrir); al terminar, ?aviso= «Cerraste …» o «Reabriste …»
    // y los periodos de las cinco partes del cierre de esa sede y mes, cerrados o abiertos con el motivo.
    const sedesC = await leerSedes(delContador);
    const cerrada = sedesC.find((s) => s.cerrada);
    const listaParaCerrar = async (): Promise<SedeLeida | null> => {
      for (const s of sedesC.filter((x) => !x.cerrada)) {
        const boton = tarjeta(delContador, s.id).locator("[data-pie-contador] form button").filter({ hasText: `Cerrar ${MES_SOLO} de ${s.nombre}` });
        if ((await boton.count()) === 1 && (await boton.getAttribute("aria-disabled")) !== "true") return s;
      }
      return null;
    };
    const estadoEnLaBase = async (id: string): Promise<{ modulo: string; estado: string; motivo: string | null }[]> =>
      sql<{ modulo: string; estado: string; motivo: string | null }[]>`
        select modulo::text as modulo, estado, motivo_reapertura as motivo from periodos
        where empresa_id = ${EMPRESA} and sede_id = ${id} and mes = ${MES} and modulo::text in ${sql([...MODULOS_DEL_CIERRE])}`;

    const cerrar = async (s: SedeLeida): Promise<void> => {
      escribio = true;
      const r = await navContador.oprimir("/cierre", `Cerrar ${MES_SOLO} de ${s.nombre}`, [], s.id);
      expect(r.destino ?? "", `cerrar ${s.nombre}: vuelve al cierre`).toMatch(/^\/cierre(\/[0-9a-f-]{36})?$/);
      expect(r.parametros.get("error"), `cerrar ${s.nombre}: sin error`).toBeNull();
      expect(r.parametros.get("aviso") ?? "", "el aviso de hoy").toBe(`Cerraste ${MES_LARGO} de ${s.nombre}. Ya no acepta documentos. La dueña lo ve como «Cerró el mes» en su inicio.`);
      const filas = await estadoEnLaBase(s.id);
      expect(filas.map((f) => f.modulo).sort(), "las cinco partes del cierre").toEqual([...MODULOS_DEL_CIERRE].sort());
      expect(filas.every((f) => f.estado === "cerrado"), "todas cerradas").toBe(true);
      // Y la página a la que vuelve pinta el aviso arriba y la sede cerrada, con «Reabrir…».
      const tras = await cargarSinJavaScript(navContador, `${r.destino ?? "/cierre"}?${r.parametros.toString()}`);
      expect(enUnaLinea(await tras.locator("main").textContent()), "el aviso, pintado").toContain(`Cerraste ${MES_LARGO} de ${s.nombre}.`);
      expect(await tarjeta(tras, s.id).locator(`button[data-panel-abre="reabrir-${s.id}"]`).count(), "ahora se reabre").toBe(1);
    };
    const reabrir = async (s: SedeLeida): Promise<void> => {
      escribio = true;
      const r = await navContador.oprimir("/cierre", `Reabrir ${MES_SOLO} de ${s.nombre}`, [["motivo", MOTIVO_DE_PRUEBA]], s.id);
      expect(r.destino ?? "", `reabrir ${s.nombre}: vuelve al cierre`).toMatch(/^\/cierre(\/[0-9a-f-]{36})?$/);
      expect(r.parametros.get("error"), `reabrir ${s.nombre}: sin error`).toBeNull();
      expect(r.parametros.get("aviso") ?? "", "el aviso de hoy").toBe(
        `Reabriste ${MES_LARGO} de ${s.nombre}. La dueña lo ve en su inicio con tu motivo, y quedó en la bitácora. Ciérrala otra vez cuando termines.`,
      );
      const filas = await estadoEnLaBase(s.id);
      expect(filas.length, "las partes del cierre").toBeGreaterThan(0);
      expect(filas.every((f) => f.estado === "abierto"), "todas abiertas").toBe(true);
      expect(filas.every((f) => f.motivo === MOTIVO_DE_PRUEBA), "con el motivo").toBe(true);
      const [aviso] = await sql<{ n: number }[]>`select count(*)::int as n from avisos where empresa_id = ${EMPRESA} and creado_en >= ${inicio}::timestamptz and texto like ${`%${MOTIVO_DE_PRUEBA}%`}`;
      expect(aviso?.n ?? 0, "el aviso a la dueña").toBeGreaterThanOrEqual(1);
      const tras = await cargarSinJavaScript(navContador, `${r.destino ?? "/cierre"}?${r.parametros.toString()}`);
      expect(enUnaLinea(await tras.locator("main").textContent()), "el aviso, pintado").toContain(`Reabriste ${MES_LARGO} de ${s.nombre}.`);
      expect(await tarjeta(tras, s.id).locator("[data-pie-contador] form button").filter({ hasText: `Cerrar ${MES_SOLO} de ${s.nombre}` }).count(), "ahora se cierra").toBe(1);
    };

    if (cerrada) {
      // Reabrir la cerrada (Centro, en el demo) y volver a cerrarla.
      await reabrir(cerrada);
      const otraVez = await cargarSinJavaScript(navContador, "/cierre");
      const boton = tarjeta(otraVez, cerrada.id).locator("[data-pie-contador] form button").filter({ hasText: `Cerrar ${MES_SOLO} de ${cerrada.nombre}` });
      if ((await boton.getAttribute("aria-disabled")) === "true") {
        contexto.skip(`${cerrada.nombre} se reabrió bien, pero al reabrirla no quedó lista para cerrar otra vez: cerrar no se probó aquí (la base vuelve como estaba en afterAll).`);
        return;
      }
      await cerrar(cerrada);
      return;
    }
    const lista = await listaParaCerrar();
    if (!lista) {
      expect(sedesC.length, "hay tarjetas que mirar").toBeGreaterThanOrEqual(3);
      contexto.skip("Ninguna sede está cerrada ni lista para cerrar en esta base: no hay qué cerrar ni qué reabrir (con `pnpm demo`, Centro está cerrada).");
      return;
    }
    await cerrar(lista);
    await reabrir(lista);
  }, PRUEBA);

  // ---------- De toque, con Playwright ----------

  it("las tarjetas: con JavaScript, abiertas en 1360 px las que no están cerradas; plegadas en 390 px; un toque abre una", async () => {
    const e = await como(CECILIA, ESCRITORIO);
    await ir(e, "/cierre");
    await e.waitForTimeout(500);
    for (const s of sedes) {
      const abierta = await tarjeta(e, s.id).locator("details[data-tarjeta-sede]").evaluate((d) => (d as HTMLDetailsElement).open);
      expect(abierta, `1360 px: ${s.nombre} ${s.cerrada ? "cerrada, plegada" : "abierta"}`).toBe(!s.cerrada);
    }
    await e.close();
    const t = await como(CECILIA, TELEFONO);
    await ir(t, "/cierre");
    await t.waitForTimeout(500);
    for (const s of sedes) {
      expect(await tarjeta(t, s.id).locator("details[data-tarjeta-sede]").evaluate((d) => (d as HTMLDetailsElement).open), `390 px: ${s.nombre} plegada`).toBe(false);
    }
    const primera = tarjeta(t, idAbierta()).locator("details[data-tarjeta-sede]");
    await primera.locator(":scope > summary").tap();
    expect(await primera.evaluate((d) => (d as HTMLDetailsElement).open), "abierta tras un toque").toBe(true);
    expect(await primera.locator("ul[data-partes] a[data-panel-abre]").first().isVisible(), "sus partes, visibles").toBe(true);
    await t.close();
  }, PRUEBA);

  it("el panel de una parte: un toque lo abre por dirección (?panel=, con el mes) y «Cerrar» lo quita", async () => {
    const p = await como(CECILIA, TELEFONO);
    await ir(p, `/cierre/${idAbierta()}?mes=${MES}`);
    const enlace = tarjeta(p, idAbierta()).locator("ul[data-partes] a[data-panel-abre]").first();
    await enlace.tap();
    await p.waitForURL((u) => (u.searchParams.get("panel") ?? "").startsWith(`parte-${idAbierta()}-`), { timeout: NAVEGACION });
    expect(new URL(p.url()).searchParams.get("mes"), "conserva el mes").toBe(MES);
    await p.waitForSelector("dialog#parte[open]", { timeout: 10_000 });
    expect(await p.locator("dialog#parte h2").isVisible(), "el panel, visible").toBe(true);
    await p.locator("dialog#parte a").filter({ hasText: /^\s*Cerrar\s*$/ }).click();
    await p.waitForURL((u) => !u.searchParams.has("panel"), { timeout: NAVEGACION });
    await p.waitForFunction(() => !document.querySelector("dialog#parte[open]"), undefined, { timeout: 10_000 });
    await p.close();
  }, PRUEBA);

  it("«Más de …»: cada fila abre su panel con un toque; Escape lo cierra y el foco vuelve a la fila", async () => {
    for (const vista of [TELEFONO, ESCRITORIO]) {
      const p = await como(CECILIA, vista);
      await ir(p, "/cierre");
      for (const id of ["sin-sede", "papel", "solo"]) {
        const boton = p.locator(`section[data-mas] button[data-panel-abre="${id}"]`);
        await boton.click();
        await p.waitForSelector(`dialog#${id}[open]`, { timeout: 5_000 });
        await p.keyboard.press("Escape");
        await p.waitForFunction((x) => !document.querySelector(`dialog#${x}[open]`), id, { timeout: 5_000 });
        expect(await p.evaluate(() => document.activeElement?.getAttribute("data-panel-abre") ?? ""), `${vista.width} px: el foco vuelve a «${id}»`).toBe(id);
      }
      await p.close();
    }
  }, PRUEBA);

  it("contador · «Fuera de la plataforma» abre su hoja con las cuatro tareas; Escape la cierra", async () => {
    const p = await como(HERNAN, TELEFONO);
    await ir(p, `/cierre/${idAbierta()}?mes=${MES}`);
    await p.locator(`button[data-panel-abre="fuera-${idAbierta()}"]`).click();
    await p.waitForSelector(`dialog#fuera-${idAbierta()}[open]`, { timeout: 5_000 });
    expect(await p.locator(`dialog#fuera-${idAbierta()} li`).count(), "las cuatro tareas").toBe(FUERA_DE_LA_PLATAFORMA.length);
    await p.keyboard.press("Escape");
    await p.waitForFunction((x) => !document.querySelector(`dialog#${x}[open]`), `fuera-${idAbierta()}`, { timeout: 5_000 });
    await p.close();
  }, PRUEBA);

  // axe en 0 (como limpieza-inicio-duena): recién cargada, con una sede abierta, con el panel de una parte y con un panel
  // de «Más»; y como el contador, con su sede abierta y la hoja de «Fuera de la plataforma».
  const ESTADOS: { nombre: string; quien: string; ruta: () => string; abrir?: (p: Page) => Promise<void> }[] = [
    { nombre: "recien-cargada", quien: CECILIA, ruta: () => "/cierre" },
    {
      nombre: "sede-abierta",
      quien: CECILIA,
      ruta: () => `/cierre/${idAbierta()}?mes=${MES}`,
      abrir: async (p) => p.evaluate(() => document.querySelectorAll("details[data-tarjeta-sede]").forEach((d) => ((d as HTMLDetailsElement).open = true))),
    },
    {
      nombre: "panel-de-parte",
      quien: CECILIA,
      ruta: () => hrefPanel || `/cierre/${idAbierta()}?mes=${MES}&panel=parte-${idAbierta()}-caja`,
      abrir: async (p) => {
        await p.waitForSelector("dialog#parte[open]", { timeout: 10_000 });
      },
    },
    {
      nombre: "panel-papel",
      quien: CECILIA,
      ruta: () => "/cierre",
      abrir: async (p) => {
        await p.locator('section[data-mas] button[data-panel-abre="papel"]').click();
        await p.waitForSelector("dialog#papel[open]", { timeout: 5_000 });
      },
    },
    { nombre: "contador-sede-abierta", quien: HERNAN, ruta: () => `/cierre/${idAbierta()}?mes=${MES}` },
    {
      nombre: "contador-fuera",
      quien: HERNAN,
      ruta: () => `/cierre/${idAbierta()}?mes=${MES}`,
      abrir: async (p) => {
        await p.locator(`button[data-panel-abre="fuera-${idAbierta()}"]`).click();
        await p.waitForSelector(`dialog#fuera-${idAbierta()}[open]`, { timeout: 5_000 });
      },
    },
  ];
  it.each([TELEFONO, ESCRITORIO])("axe en 0 a $width px: recién cargada, con una sede abierta, con el panel de una parte, con un panel de «Más» y como el contador", async (vista) => {
    const hallazgos: string[] = [];
    for (const e of ESTADOS) {
      const p = await como(e.quien, vista);
      await ir(p, e.ruta());
      try {
        if (e.abrir) await e.abrir(p);
      } catch (error) {
        hallazgos.push(`${e.nombre}: no se pudo abrir (${(error as Error).message.split("\n")[0]})`);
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

  it("sin desborde de lado en 320 px: la lista, una sede abierta y el panel de una parte", async () => {
    for (const ruta of ["/cierre", `/cierre/${idAbierta()}?mes=${MES}`, hrefPanel || `/cierre/${idAbierta()}?mes=${MES}`]) {
      const p = await como(CECILIA, ESTRECHO);
      await ir(p, ruta);
      await p.evaluate(() => document.querySelectorAll("details[data-tarjeta-sede]").forEach((d) => ((d as HTMLDetailsElement).open = true)));
      await p.waitForTimeout(150);
      expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), ruta).toBe(true);
      await p.close();
    }
  }, PRUEBA);

  // ¿a va antes que b en el documento?
  function antesQue(p: Page, a: string, b: string): Promise<boolean> {
    return p.evaluate(([x, y]) => {
      const ea = document.querySelector(x);
      const eb = document.querySelector(y);
      return Boolean(ea && eb && ea.compareDocumentPosition(eb) & Node.DOCUMENT_POSITION_FOLLOWING);
    }, [a, b] as const);
  }
});
