// R56 · La plantilla de módulo, Compras y Egresos en la limpieza visual
// (tasks/r56-limpieza-plantilla-de-modulo-compras-y-egresos.md; maqueta 87-modulos-todos.js, lado «después»): una
// comprobación por cada fila de docs/diseno/limpieza/04-nada-se-perdio.md, «La plantilla de módulo (los siete)» (11)
// y, de «Lo propio de cada módulo», las de Compras (4) y la de Egresos (1). Cada una dice si la fila queda a la vista,
// en el «?», en una fila o en su panel, y que se alcanza en dos toques como máximo (regla 14).
// Sin JavaScript: el HTML del servidor, leído con tests/_navegador.ts y cargado en una página con JavaScript apagado,
// solo para buscar con selectores. Los paneles (caso, reporte, anticipo, buzón, carga, «Ya decididos», cierre del
// módulo) van siempre en el HTML, cerrados, y llegan abiertos con ?panel=<id>; el del soporte solo llega pedido.
// Además: como contador no aparece «Cargar un archivo» y como sede (Brayan Giraldo, Cable) sí, en Inventarios; los
// otros cinco módulos abren sin error en sus pestañas, como dueña.
// Los datos salen de la base en cada corrida (casos abiertos de Compras, soportes, anticipos de Egresos, reportes de
// Conciliación o Inventarios, archivos cargados, correos del buzón): sirve sobre la base sembrada o la del demo. Lo
// que falta en la base se salta con su mensaje.
// ESCRIBE EN LA BASE, poco y sin estropear: (1) el panel de un caso de Compras envía «Revisar si la sede ya confirmó»
// (motivo sin_recibo_del_bien) o, si no hay, «Revisar si World Office ya la causó» (no_llego_a_world_office): vuelve a
// mirar los recibos o vuelve a leer World Office (el doble) y procesar Compras; si nada cambió, el caso sigue abierto.
// Nunca «Ya está corregido: procesar otra vez» ni «Descartar». (2) El panel de un soporte envía su formulario: si está
// por decidir, «Guardar el tratamiento» sin elegir tratamiento (vuelve con «Elige uno de los cuatro tratamientos.» y no
// cambia nada); si está por completar, «Guardar los datos» con los mismos valores que trae. La prueba comprueba que el
// estado del soporte no cambió.
// Con Playwright: axe en 0 en 390 y 1360 px en Compras › Fuentes, con la hoja de carga abierta (Inventarios, la sede)
// y con el panel de un caso abierto; Escape cierra el panel; sin desborde horizontal en 320 px.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/limpieza-modulos-1.test.ts
// Sin URL_APP queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { leerAnticipos, type AnticipoEnPantalla } from "../lib/anticipos";
import { moduloDe } from "../motores/registro";
import { lineaDelAnticipo, veredictoDeAtencion, veredictoDeFuentes, veredictoDeSoportes, veredictoPorRevisar, type EstadoDeAnticipoEnFila } from "../nucleo/modulo-limpio";
import { filasPorClase, resultadoDeLaClase, resultadoDeReporte } from "../nucleo/resultado-de-reporte";
import { CLASES_DE_INVENTARIO } from "../nucleo/clases-inventario";

const claveDeLaClase = (nombre: string): string => CLASES_DE_INVENTARIO.find((c) => c.nombre === nombre)?.clave ?? "materia_prima";
import { ESTADO_DE_FUENTE, motivoEnPantalla } from "../nucleo/palabras";
import { NOMBRE_MODULO, type ClaveModulo } from "../nucleo/permisos";
import { ESTADO_CORTO_DEL_SOPORTE } from "../nucleo/soportes/palabras";
import { Navegador, URL_APP } from "./_navegador";
import { EMPRESA, entrar } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1360, height: 900 };
const ESTRECHO = { width: 320, height: 720 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const CECILIA = "Cecilia Marulanda";
const HERNAN = "Hernán Ospina";
const NATALIA = "Natalia Restrepo";
const BRAYAN = "Brayan Giraldo";

const AVISO = "Cálculo sin validar por un contador";
// Los soportes que cuentan como «por resolver» (el número de la pestaña de hoy) y los que la pestaña lista.
const POR_RESOLVER = ["por_completar", "por_decidir", "es_factura", "a_mano"];
const ABIERTOS = [...POR_RESOLVER, "esperando_factura"];
// El botón de un caso, por su motivo (el de siempre).
const BOTON_DEL_CASO = (motivo: string): string =>
  motivo === "no_llego_a_world_office" ? "Revisar si World Office ya la causó"
  : motivo === "sin_recibo_del_bien" ? "Revisar si la sede ya confirmó"
  : motivo === "recibido_distinto" ? "Ya se pidió la nota crédito o se corrigió"
  : "Ya está corregido: procesar otra vez";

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

type Caso = { id: string; motivo: string };
type Soporte = { id: string; estado: string };
type Reporte = { id: string; modulo: string; periodo: string; titulo: string; filas: number; datos: Record<string, string>[] };

describe.skipIf(!activa)("Plantilla de módulo, Compras y Egresos: las filas de «nada se perdió» (R56)", { timeout: PRUEBA }, () => {
  let navegador: Browser;
  let sql: Base;
  const contextos: BrowserContext[] = [];
  const sesiones = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  const navs = new Map<string, Navegador>();
  let casos: Caso[] = [];
  let soportes: Soporte[] = [];
  let reporte: Reporte | null = null;
  let anticipos: AnticipoEnPantalla[] = [];
  // El mes con más documentos de Compras por revisar, y el módulo y mes con más archivos (de preferencia sin procesar).
  let mesCompras = "";
  let docsCompras = 0;
  let conArchivos: { modulo: ClaveModulo; periodo: string; n: number; sin: number } | null = null;
  let correos: { clase: string; n: number }[] = [];
  const paginas = new Map<string, Page>();

  const nav = (quien: string): Navegador => {
    const n = navs.get(quien);
    if (!n) throw new Error(`Sin sesión de ${quien}`);
    return n;
  };

  async function cargarSinJavaScript(navegante: Navegador, ruta: string): Promise<Page> {
    const { estado, html } = await navegante.pedir(ruta);
    expect(estado, `${ruta} responde`).toBe(200);
    const contexto = await navegador.newContext({ javaScriptEnabled: false });
    contextos.push(contexto);
    const pagina = await contexto.newPage();
    await pagina.setContent(html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<link[^>]*>/g, ""), { waitUntil: "domcontentloaded" });
    return pagina;
  }

  // Una página sin JavaScript por persona y ruta, pedida una sola vez.
  async function html(quien: string, ruta: string): Promise<Page> {
    const llave = `${quien}|${ruta}`;
    const guardada = paginas.get(llave);
    if (guardada) return guardada;
    const p = await cargarSinJavaScript(nav(quien), ruta);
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
  // Sin el elemento, responden enseguida (false, «») en vez de esperar a que aparezca: la falla dice qué faltó.
  const abierto = async (l: Locator): Promise<boolean> => (await l.count()) > 0 && l.first().evaluate((d) => (d as HTMLDialogElement).open || d.hasAttribute("data-abierto"));
  const textoDe = async (l: Locator): Promise<string> => ((await l.count()) === 0 ? "" : enUnaLinea(await l.first().textContent()));
  const conMes = (ruta: string, mes: string): string => (mes ? `${ruta}&mes=${mes}` : ruta);

  // El veredicto: un elemento [data-veredicto] a la vista, con la frase, antes de cualquier fila de la pestaña.
  async function veredicto(p: Page, frase: string, que: string): Promise<void> {
    const v = p.locator("main [data-veredicto]");
    expect(await v.count(), `${que}: un veredicto`).toBe(1);
    expect(await textoDe(v), `${que}: la frase`).toContain(frase);
    expect(await v.evaluate(toquesHasta), `${que}: a la vista`).toBe(0);
    const fila = p.locator("main li[data-archivo], main li[data-doc], main li[data-caso], main li[data-soporte], main li[data-anticipo]");
    if ((await fila.count()) > 0) expect(await antes(v, fila), `${que}: el veredicto abre la pestaña`).toBe(true);
  }

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    for (const quien of [CECILIA, HERNAN, NATALIA, BRAYAN]) {
      const n = new Navegador();
      expect((await n.ingresar(quien)).destino, `${quien} entra`).not.toMatch(/^\/ingreso/);
      navs.set(quien, n);
    }
    casos = await sql<Caso[]>`select id::text, motivo from excepciones where empresa_id = ${EMPRESA} and modulo = 'compras' and estado = 'abierta' order by creada_en`;
    soportes = await sql<Soporte[]>`select id::text, estado from soportes where empresa_id = ${EMPRESA} order by cargado_en desc`;
    const [r] = await sql<Reporte[]>`
      select id::text, modulo, left(periodo::text, 7) as periodo, titulo,
             coalesce(case when jsonb_typeof(filas) = 'array' then jsonb_array_length(filas) end, 0)::int as filas,
             case when jsonb_typeof(filas) = 'array' then filas else '[]'::jsonb end as datos
      from reportes where empresa_id = ${EMPRESA} and modulo in ('conciliacion', 'inventarios')
      order by (modulo = 'conciliacion') desc, generado_en desc limit 1`;
    reporte = r ?? null;
    const [d] = await sql<{ periodo: string; n: number }[]>`
      select left(periodo::text, 7) as periodo, count(*)::int as n from documentos
      where empresa_id = ${EMPRESA} and modulo = 'compras' and estado = 'en_revision' group by 1 order by 2 desc limit 1`;
    mesCompras = d?.periodo ?? "";
    docsCompras = Math.min(d?.n ?? 0, 300);
    const [f] = await sql<{ modulo: ClaveModulo; periodo: string; n: number; sin: number }[]>`
      select modulo, left(periodo::text, 7) as periodo, count(*)::int as n,
             (count(*) filter (where estado = 'pendiente' and tipo <> 'auxiliar_cuenta'))::int as sin
      from fuentes where empresa_id = ${EMPRESA} and modulo in ('egresos', 'conciliacion', 'inventarios')
      group by 1, 2 order by (count(*) filter (where estado = 'pendiente' and tipo <> 'auxiliar_cuenta') > 0) desc, 3 desc limit 1`;
    conArchivos = f ?? null;
    correos = await sql<{ clase: string; n: number }[]>`select clase, count(*)::int as n from buzon_mensajes where empresa_id = ${EMPRESA} group by 1`;
    anticipos = await leerAnticipos(await entrar("duena"));
  }, 240_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    await sql?.end({ timeout: 5 });
  }, 120_000);

  // ---------- La plantilla de módulo (once filas) ----------

  it("plantilla 1 · Tira de módulos: fichas (escritorio) y lista desplegable (teléfono); cada rol solo los suyos; el actual marcado", async () => {
    const esperado: Record<string, { ruta: string; tiene: ClaveModulo[]; noTiene: ClaveModulo[] }> = {
      [CECILIA]: { ruta: "/modulos/compras", tiene: ["compras", "egresos", "nomina", "planeacion", "inventarios", "conciliacion", "impuestos"], noTiene: [] },
      [HERNAN]: { ruta: "/modulos/compras", tiene: ["compras", "egresos", "nomina", "impuestos"], noTiene: [] },
      [NATALIA]: { ruta: "/modulos/compras", tiene: ["compras", "egresos", "conciliacion", "inventarios", "impuestos"], noTiene: ["nomina"] },
      [BRAYAN]: { ruta: "/modulos/inventarios", tiene: ["compras", "inventarios", "conciliacion", "planeacion"], noTiene: ["egresos", "nomina", "impuestos"] },
    };
    for (const [quien, e] of Object.entries(esperado)) {
      const p = await html(quien, `${e.ruta}?pestana=fuentes`);
      const fichas = p.locator("nav[aria-label='Módulos'] a");
      const nombres = (await fichas.allTextContents()).map(enUnaLinea);
      for (const m of e.tiene) expect(nombres, `${quien} ve ${m}`).toContain(NOMBRE_MODULO[m]);
      for (const m of e.noTiene) expect(nombres, `${quien} no ve ${m}`).not.toContain(NOMBRE_MODULO[m]);
      const actual = p.locator("nav[aria-label='Módulos'] a[aria-current='page']");
      expect(await textoDe(actual), `${quien}: el actual`).toBe(NOMBRE_MODULO[e.ruta.split("/").at(-1) as ClaveModulo]);
      const lista = p.locator("main select[aria-label='Módulo'], select[aria-label='Módulo']");
      expect(await lista.count(), `${quien}: la lista del teléfono`).toBe(1);
      const opciones = (await lista.locator("option").allTextContents()).map(enUnaLinea);
      expect(opciones, `${quien}: la lista tiene los mismos módulos que las fichas`).toEqual(nombres);
    }
    // Con estilos: la lista en el teléfono, las fichas en el escritorio.
    for (const [vista, lista, fichas] of [[TELEFONO, true, null], [ESCRITORIO, false, true]] as const) {
      const p = await como(CECILIA, vista);
      await ir(p, "/modulos/compras");
      expect(await p.locator("select[aria-label='Módulo']").isVisible(), `lista a ${vista.width} px`).toBe(lista);
      if (fichas !== null) expect(await p.locator("nav[aria-label='Módulos']").isVisible(), `fichas a ${vista.width} px`).toBe(fichas);
    }
  }, PRUEBA);

  it("plantilla 2 · La descripción del módulo sale de la vista y queda en el «?» junto al título", async () => {
    for (const modulo of ["compras", "nomina", "conciliacion"] as const) {
      const p = await html(CECILIA, `/modulos/${modulo}?pestana=fuentes`);
      expect(await textoDe(p.locator("main h1")), `${modulo}: el h1`).toMatch(new RegExp(`^${NOMBRE_MODULO[modulo]}`));
      const descripcion = moduloDe(modulo)?.descripcion ?? "";
      expect(descripcion, `${modulo} tiene descripción`).not.toBe("");
      const q = p.locator(ayuda(NOMBRE_MODULO[modulo]));
      expect(await q.count(), `${modulo}: el «?» del título`).toBeGreaterThanOrEqual(1);
      expect(await textoDe(q), `${modulo}: la descripción, en el «?»`).toContain(descripcion.slice(0, 60));
      expect(await toques(p, `${ayuda(NOMBRE_MODULO[modulo])} > :not(summary)`), `${modulo}: a un toque`).toBe(1);
      // Ningún párrafo a la vista la repite.
      const aLaVista = await p.locator("main p", { hasText: descripcion.slice(0, 60) }).evaluateAll((ps) => ps.filter((x) => {
        for (let e: Element | null = x; e; e = e.parentElement) if (e.tagName === "DETAILS" || e.tagName === "DIALOG") return false;
        return true;
      }).length);
      expect(aLaVista, `${modulo}: la descripción no queda a la vista`).toBe(0);
    }
  });

  it("plantilla 3 · «Cálculo sin validar por un contador» (Nómina, Impuestos): a la vista, en una franja con «?»", async () => {
    for (const modulo of ["nomina", "impuestos"] as const) {
      for (const pestana of ["fuentes", "revisar", "atencion"]) {
        const p = await html(CECILIA, `/modulos/${modulo}?pestana=${pestana}`);
        const franja = p.locator("main [data-franja] b", { hasText: AVISO }); // la franja, no el título de su «?»
        expect(await franja.count(), `${modulo} ${pestana}: la franja`).toBe(1);
        expect(await franja.evaluate(toquesHasta), `${modulo} ${pestana}: a la vista, no plegada`).toBe(0);
        const q = p.locator(`main ${ayuda(AVISO)}`);
        expect(await q.count(), `${modulo} ${pestana}: su «?»`).toBe(1);
        expect(await toques(p, `main ${ayuda(AVISO)} > :not(summary)`), `${modulo} ${pestana}: el cuerpo del aviso, a un toque`).toBe(1);
        // Lo largo del aviso (lo que liquida, lo que es supuesto) va en el «?», no en la franja.
        const resto = (moduloDe(modulo)?.aviso ?? "").split(". ").slice(1).join(". ").slice(0, 50);
        if (resto) expect(await textoDe(q), `${modulo}: el cuerpo del aviso, en el «?»`).toContain(resto);
      }
    }
    // Los demás no la tienen.
    expect(await textoDe((await html(CECILIA, "/modulos/compras?pestana=fuentes")).locator("main"))).not.toContain(AVISO);
  });

  it("plantilla 4 · Pestañas con número, como fichas, con ?pestana= y la actual marcada", async () => {
    for (const actual of ["fuentes", "revisar", "atencion", "soportes"]) {
      const p = await html(CECILIA, `/modulos/compras?pestana=${actual}`);
      const fichas = p.locator("nav[aria-label='Pestañas del módulo'] a");
      const nombres: string[] = [];
      for (const a of await fichas.all()) {
        const b = a.locator("b");
        expect(await b.count(), "cada ficha con su número en <b>").toBe(1);
        const n = enUnaLinea(await b.textContent());
        expect(n, "un número").toMatch(/^[\d.]+$/);
        const nombre = enUnaLinea((await a.textContent())?.replace(n, ""));
        nombres.push(nombre);
        expect(await a.getAttribute("href"), nombre).toMatch(/[?&]pestana=(fuentes|revisar|atencion|soportes)\b/);
        const esta = (await a.getAttribute("href"))?.includes(`pestana=${actual}`) ?? false;
        expect(await a.getAttribute("aria-current"), `${actual}: ${nombre}`).toBe(esta ? "page" : null);
        if (nombre === "Necesita atención") expect(Number(n.replace(/\./g, "")), "el número de casos").toBe(casos.length);
      }
      expect(nombres).toEqual(["Fuentes", "Por revisar", "Necesita atención", "Soportes"]);
    }
  });

  it("plantilla 5 · «Cierre del mes» al final de cada pestaña: una fila a Cierre por sede (dueña y contador); los formularios, en su panel", async () => {
    for (const quien of [CECILIA, HERNAN]) {
      for (const pestana of ["fuentes", "revisar", "atencion", "soportes"]) {
        const p = await html(quien, `/modulos/compras?pestana=${pestana}`);
        const fila = p.locator("main a[href^='/cierre']", { hasText: "Cierre del mes" });
        expect(await fila.count(), `${quien} ${pestana}: la fila`).toBe(1);
        expect(await fila.evaluate(toquesHasta), `${quien} ${pestana}: a la vista`).toBe(0);
        if ((await p.locator("main [data-veredicto]").count()) > 0) expect(await antes(p.locator("main [data-veredicto]"), fila), "al final").toBe(true);
        // Cerrar y reabrir el mes del módulo, por sede: solo dentro del panel del cierre del módulo.
        const formularios = p.locator("main form", { has: p.locator("input[name='mes']") });
        for (const f of await formularios.all()) {
          expect(await f.evaluate((x) => x.closest("dialog")?.id ?? ""), `${quien} ${pestana}: el formulario del cierre, en su panel`).toBe("cierre-modulo");
          expect(await f.evaluate(toquesHasta), "a un toque (o dos, el de reabrir)").toBeLessThanOrEqual(2);
        }
      }
    }
    // El contador cierra: el panel está en el HTML, cerrado, y llega abierto con ?panel=cierre-modulo.
    const c = await html(HERNAN, "/modulos/compras?pestana=fuentes");
    expect(await c.locator(panel("cierre-modulo")).count(), "el panel del cierre, en el HTML").toBe(1);
    expect(await abierto(c.locator(panel("cierre-modulo")))).toBe(false);
    expect(await abierto((await html(HERNAN, "/modulos/compras?pestana=fuentes&panel=cierre-modulo")).locator(panel("cierre-modulo")))).toBe(true);
  });

  it("plantilla 6 · Fuentes: el veredicto («N archivos esperan que los procesen») y «Procesar», el botón principal", async (contexto) => {
    if (!conArchivos) {
      contexto.skip("Ningún módulo que carga tiene archivos en esta base: no hay Fuentes que mirar.");
      return;
    }
    const { modulo, periodo, n, sin } = conArchivos;
    const p = await html(CECILIA, `/modulos/${modulo}?pestana=fuentes&mes=${periodo}`);
    await veredicto(p, veredictoDeFuentes({ cargados: n, sinProcesar: sin }).frase, `${modulo} Fuentes`);
    const procesar = p.locator("main form button[type='submit']", { hasText: /^Procesar \d/ });
    if (sin > 0) {
      expect(await textoDe(procesar)).toBe(`Procesar ${sin} ${sin === 1 ? "archivo pendiente" : "archivos pendientes"}`);
      expect(await procesar.evaluate(toquesHasta), "a la vista").toBe(0);
    } else {
      expect(await procesar.count(), "sin pendientes, no hay «Procesar»").toBe(0);
    }
  });

  it("plantilla 7 · «Cargar un archivo»: un botón que abre una hoja con sede, qué es y archivo (la sede, en Inventarios)", async () => {
    const p = await html(BRAYAN, "/modulos/inventarios?pestana=fuentes");
    const boton = p.locator("main [data-panel-abre='cargar']");
    expect(await boton.count(), "el botón").toBe(1);
    expect(await textoDe(boton)).toBe("Cargar un archivo");
    expect(await boton.evaluate(toquesHasta), "a la vista").toBe(0);
    const hoja = p.locator(panel("cargar"));
    expect(await hoja.count(), "la hoja, en el HTML").toBe(1);
    expect(await abierto(hoja), "cerrada sin pedirla").toBe(false);
    const form = hoja.locator("form");
    expect(await form.locator("[name='sede']").count(), "la sede (oculta si carga en una sola)").toBe(1);
    expect(await form.locator("select[name='tipo']").count(), "qué es").toBe(1);
    expect(await form.locator("input[type='file'][name='archivo']").count(), "el archivo").toBe(1);
    expect(await form.locator("button[type='submit']", { hasText: /^Cargar$/ }).count()).toBe(1);
    expect(await toques(p, `${panel("cargar")} form`), "a un toque").toBe(1);
    expect(await abierto((await html(BRAYAN, "/modulos/inventarios?pestana=fuentes&panel=cargar")).locator(panel("cargar"))), "?panel=cargar la trae abierta").toBe(true);
  });

  it("plantilla 8 · «Archivos cargados»: una fila por archivo con la sede y la fecha y su estado; más de cinco, en su panel", async (contexto) => {
    if (!conArchivos) {
      contexto.skip("Ningún módulo que carga tiene archivos en esta base.");
      return;
    }
    const { modulo, periodo, n } = conArchivos;
    const p = await html(CECILIA, `/modulos/${modulo}?pestana=fuentes&mes=${periodo}`);
    expect(await p.locator("main h2#archivos", { hasText: "Archivos cargados" }).count(), "el título (el panel trae el suyo)").toBe(1);
    // R56 (revisión): a la vista, cinco filas (las que tienen error o esperan, primero); todas, en «Ver los N archivos».
    const filas = p.locator("main li[data-archivo]");
    expect(await filas.count(), "una fila por archivo, hasta cinco a la vista").toBe(Math.min(n, 5));
    if (n > 5) {
      expect(await p.locator(`main li[data-archivo-todos]`).count(), "todas, en su panel").toBe(Math.min(n, 300));
      expect(await toques(p, `${panel("archivos")} li[data-archivo-todos]`), "a un toque").toBe(1);
      expect(await textoDe(p.locator('main [data-panel-abre="archivos"]'))).toContain(`Ver los ${Math.min(n, 300)} archivos`);
    }
    const estados = Object.values(ESTADO_DE_FUENTE);
    for (const fila of (await filas.all()).slice(0, 20)) {
      const t = enUnaLinea(await fila.textContent());
      // La sede (o «Toda la empresa»), el tipo si el módulo recibe varios, y cuándo, sin el año (lineaDelArchivo).
      expect(t, "sede y fecha").toMatch(/\S.* · \d{1,2} de [a-z]+, \d{1,2}:\d{2} [ap]\. m\./);
      expect(estados.some((e) => t.includes(e)), `el estado: ${t}`).toBe(true);
      expect(await fila.evaluate(toquesHasta), "a la vista").toBe(0);
    }
  });

  it("plantilla 9 · Por revisar: el veredicto, una fila por documento y «Aprobar en lote en la bandeja»", async () => {
    const p = await html(CECILIA, conMes("/modulos/compras?pestana=revisar", mesCompras));
    await veredicto(p, veredictoPorRevisar({ documentos: docsCompras, reportes: 0 }).frase, "Compras Por revisar");
    const filas = p.locator("main li[data-doc]");
    expect(await filas.count(), "una fila por documento").toBe(docsCompras);
    for (const fila of (await filas.all()).slice(0, 20)) expect(await fila.locator("a[href^='/documentos/']").count(), "abre el documento").toBe(1);
    if (docsCompras > 0) {
      const lote = p.locator("main a[href='/bandeja']", { hasText: "Aprobar en lote en la bandeja" });
      expect(await lote.count()).toBe(1);
      expect(await lote.evaluate(toquesHasta)).toBe(0);
    }
  });

  it("plantilla 10 · Reportes: una fila por reporte con su resultado; la tabla, en el panel; «Qué es un reporte», en «?»", async (contexto) => {
    if (!reporte) {
      contexto.skip("Ni Conciliación bancaria ni Inventarios tienen reportes en esta base: corre `pnpm demo` o procesa uno.");
      return;
    }
    const r = reporte;
    const ruta = `/modulos/${r.modulo}?pestana=revisar&mes=${r.periodo}`;
    const p = await html(CECILIA, ruta);
    const seccion = p.locator("main section", { has: p.locator("h2", { hasText: /^Reportes/ }) });
    expect(await seccion.count(), "la sección «Reportes»").toBeGreaterThanOrEqual(1);
    const q = seccion.locator("details:has(> summary[aria-label^='Qué es esto: '])");
    expect(await q.count(), "su «?»").toBeGreaterThanOrEqual(1);
    expect(await textoDe(q), "«Qué es un reporte»").toMatch(/no es un asiento/);
    // R57: en Inventarios cada reporte se parte en una fila por clase (`reporte-<id>-<clase>`); lo comprueba A231.
    const clave = r.modulo === "inventarios" ? `reporte-${r.id}-${claveDeLaClase(filasPorClase(r.datos)[0]?.clase ?? "")}` : `reporte-${r.id}`;
    const fila = p.locator(`main [data-panel-abre="${clave}"]`);
    expect(await fila.count(), "la fila del reporte").toBe(1);
    expect(await fila.evaluate(toquesHasta)).toBe(0);
    const t = enUnaLinea(await fila.textContent());
    // R57: el resultado de cada reporte (la diferencia, lo sin cruzar), no «N filas».
    if (r.modulo === "conciliacion") {
      expect(t, "el título").toContain(r.titulo);
      expect(t, "el resultado").toContain(resultadoDeReporte({ titulo: r.titulo, periodo: r.periodo, filas: r.datos }).texto);
    } else expect(t, "el resultado").toContain(resultadoDeLaClase(filasPorClase(r.datos)[0]?.filas ?? []).texto);
    const hoja = p.locator(panel(clave));
    expect(await hoja.count(), "el panel, en el HTML").toBe(1);
    expect(await abierto(hoja)).toBe(false);
    if (r.filas > 0) expect(await toques(p, `${panel(clave)} table`), "la tabla, a un toque").toBe(1);
    expect(await abierto((await html(CECILIA, `${ruta}&panel=reporte-${r.id}`)).locator(panel(clave))), "?panel= lo trae abierto").toBe(true);
  });

  it("plantilla 11 · Necesita atención: una fila por caso; sus datos, «Qué sigue», el botón y «Descartar…», en el panel", async (contexto) => {
    const p = await html(CECILIA, "/modulos/compras?pestana=atencion");
    await veredicto(p, veredictoDeAtencion({ casos: casos.length, resuelve: true }).frase, "Compras Necesita atención");
    const filas = p.locator("main li[data-caso]");
    expect(await filas.count(), "una fila por caso").toBe(casos.length);
    if (casos.length === 0) {
      contexto.skip("Nada necesita atención en Compras en esta base: no hay caso cuyo panel abrir (el demo deja varios).");
      return;
    }
    for (const x of casos.slice(0, 20)) {
      const a = p.locator(`main li[data-caso] a[data-panel-abre="caso-${x.id}"]`);
      expect(await a.count(), `la fila de ${x.id}`).toBe(1);
      expect(await a.getAttribute("href")).toMatch(new RegExp(`[?&]pestana=atencion&panel=caso-${x.id}$`));
      expect(await textoDe(a), "el motivo en la fila").toContain(motivoEnPantalla(x.motivo));
      expect(await a.evaluate(toquesHasta)).toBe(0);
    }
    const x = casos[0] as Caso;
    // Sin pedirlo: el panel en el HTML, cerrado; «Qué sigue» y el botón, a un toque.
    expect(await abierto(p.locator(panel(`caso-${x.id}`))), "cerrado").toBe(false);
    expect(await toques(p, `${panel(`caso-${x.id}`)} :text("Qué sigue:")`), "«Qué sigue», a un toque").toBe(1);
    expect(await toques(p, `${panel(`caso-${x.id}`)} footer form button[type='submit']`), "el botón (abajo, fijo), a un toque").toBe(1);
    // Pedido por dirección: abierto, con sus datos, «Qué sigue», el botón y «Descartar…».
    const con = await html(CECILIA, `/modulos/compras?pestana=atencion&panel=caso-${x.id}`);
    const hoja = con.locator(panel(`caso-${x.id}`));
    expect(await abierto(hoja), "abierto").toBe(true);
    const t = enUnaLinea(await hoja.textContent());
    expect(t).toContain("Qué sigue:");
    expect(t, "el motivo").toContain(motivoEnPantalla(x.motivo));
    expect(await hoja.locator("form button[type='submit']", { hasText: BOTON_DEL_CASO(x.motivo) }).count(), "el botón de siempre").toBe(1);
    expect(await hoja.locator("form input[name='excepcion']").count()).toBeGreaterThanOrEqual(2);
    expect(t, "«Descartar…»").toContain("Descartar");
    expect(await hoja.locator("form input[name='motivo']").count(), "el motivo para descartar").toBe(1);
    expect(await toques(con, `${panel(`caso-${x.id}`)} form input[name='motivo']`), "«Descartar…», a dos toques como mucho").toBeLessThanOrEqual(1);
  });

  // ---------- Lo propio de Compras (cuatro filas) ----------

  it("Compras 1 · «Leer de World Office y procesar», el botón principal de Fuentes (dueña, contador y auxiliar); el porqué, en «?»", async () => {
    for (const quien of [CECILIA, HERNAN, NATALIA]) {
      const p = await html(quien, "/modulos/compras?pestana=fuentes");
      await veredicto(p, veredictoDeFuentes({ cargados: 0, sinProcesar: 0, leeDeWorldOffice: true, lee: true }).frase, `${quien}: Compras Fuentes`);
      const boton = p.locator("main form button[type='submit']", { hasText: "Leer de World Office y procesar" });
      expect(await boton.count(), quien).toBe(1);
      expect(await boton.evaluate(toquesHasta), `${quien}: a la vista`).toBe(0);
      const q = p.locator(`main ${ayuda("Compras causadas por World Office")}`);
      expect(await q.count(), `${quien}: el «?»`).toBe(1);
      expect(await textoDe(q)).toContain("World Office ya causó estas compras desde la DIAN.");
      expect(await toques(p, `main ${ayuda("Compras causadas por World Office")} > :not(summary)`)).toBe(1);
      // Compras no carga nadie: World Office causa.
      expect(await p.locator("main [data-panel-abre='cargar']").count(), `${quien}: sin «Cargar un archivo» en Compras`).toBe(0);
    }
    const sede = await html(BRAYAN, "/modulos/compras?pestana=fuentes");
    expect(await sede.locator("main form button", { hasText: "Leer de World Office y procesar" }).count(), "la sede no lee").toBe(0);
    expect(await sede.locator("main [data-panel-abre='cargar']").count(), "la sede no carga en Compras").toBe(0);
  });

  it("Compras 2 · «Buzón de recepción»: una fila con la última lectura; la lista, «Leer el buzón» y archivar o marcar, en el panel", async () => {
    const p = await html(CECILIA, "/modulos/compras?pestana=fuentes");
    const fila = p.locator("main [data-panel-abre='buzon']");
    expect(await fila.count(), "la fila").toBe(1);
    expect(await fila.evaluate(toquesHasta), "a la vista").toBe(0);
    expect(await textoDe(fila)).toMatch(/^Buzón de recepción\s?\S/);
    const hoja = p.locator(panel("buzon"));
    expect(await hoja.count(), "el panel, en el HTML").toBe(1);
    expect(await abierto(hoja)).toBe(false);
    expect(await hoja.locator("form button[type='submit']", { hasText: "Leer el buzón" }).count(), "«Leer el buzón»").toBe(1);
    expect(await toques(p, `${panel("buzon")} form button`), "a un toque").toBe(1);
    const total = correos.reduce((s, c) => s + c.n, 0);
    if (total > 0) expect(await hoja.locator("ul[aria-label='Correos del buzón'] > li").count(), "la lista de correos").toBeGreaterThan(0);
    if (correos.some((c) => c.clase === "soporte" || c.clase === "otro")) {
      expect(await hoja.locator("form button", { hasText: /^(Es un soporte|No es un soporte: archivar)$/ }).count(), "archivar o marcar como soporte").toBeGreaterThan(0);
    }
    expect(await p.locator("main form button", { hasText: /^(Es un soporte|No es un soporte: archivar)$/ }).evaluateAll((bs) => bs.every((b) => b.closest("dialog")?.id === "buzon")), "solo en el panel").toBe(true);
    // La explicación, dentro del panel o de su «?».
    const explicacion = p.locator("main :is(dialog, details)", { hasText: "Las facturas electrónicas llegan al correo de recepción" }).first();
    expect(await explicacion.count(), "la explicación").toBe(1);
    const enLaVista = await p.locator("main p", { hasText: "Las facturas electrónicas llegan al correo de recepción" }).evaluateAll((ps) => ps.filter((x) => !x.closest("dialog, details")).length);
    expect(enLaVista, "no a la vista").toBe(0);
    expect(await abierto((await html(CECILIA, "/modulos/compras?pestana=fuentes&panel=buzon")).locator(panel("buzon"))), "?panel=buzon lo trae abierto").toBe(true);
  });

  it("Compras 3 · Los botones por motivo y el formulario de proveedor nuevo, en el panel de cada caso", async (contexto) => {
    if (casos.length === 0) {
      contexto.skip("Nada necesita atención en Compras en esta base.");
      return;
    }
    const p = await html(CECILIA, "/modulos/compras?pestana=atencion");
    for (const x of casos.slice(0, 20)) {
      const hoja = p.locator(panel(`caso-${x.id}`));
      expect(await hoja.count(), `el panel de ${x.motivo}`).toBe(1);
      expect(await hoja.locator("form button[type='submit']", { hasText: BOTON_DEL_CASO(x.motivo) }).count(), `${x.motivo}: su botón`).toBe(1);
    }
    // Fuera de los paneles no queda ningún botón de caso.
    expect(await p.locator("main form", { has: p.locator("input[name='excepcion']") }).evaluateAll((fs) => fs.every((f) => (f.closest("dialog")?.id ?? "").startsWith("caso-"))), "todo, dentro de su panel").toBe(true);
    const conRegla = casos.find((x) => x.motivo === "proveedor_nuevo" || x.motivo === "sin_regla");
    if (!conRegla) {
      console.warn("Ningún caso de proveedor nuevo o sin regla en Compras: el formulario de la regla no se mira.");
      return;
    }
    const con = await html(CECILIA, `/modulos/compras?pestana=atencion&panel=caso-${conRegla.id}`);
    const hoja = con.locator(panel(`caso-${conRegla.id}`));
    expect(await abierto(hoja)).toBe(true);
    expect(await hoja.locator("form select[name='cuenta']").count(), "la cuenta").toBe(1);
    expect(await hoja.locator("form select[name='retencion']").count(), "la retención").toBe(1);
    expect(await hoja.locator("form button[type='submit']", { hasText: conRegla.motivo === "proveedor_nuevo" ? "Agregar el proveedor con su regla y procesar" : "Crear la regla y procesar" }).count()).toBe(1);
  });

  it("Compras 4 · Soportes: una fila por soporte con su estado; su formulario, en el panel; «Ya decididos», en una fila", async (contexto) => {
    const abiertos = soportes.filter((s) => ABIERTOS.includes(s.estado));
    const decididos = soportes.filter((s) => !ABIERTOS.includes(s.estado));
    const p = await html(CECILIA, "/modulos/compras?pestana=soportes");
    await veredicto(p, veredictoDeSoportes({ porResolver: soportes.filter((s) => POR_RESOLVER.includes(s.estado)).length, esperandoFactura: soportes.filter((s) => s.estado === "esperando_factura").length }).frase, "Soportes");
    const filas = p.locator("main li[data-soporte]");
    expect(await filas.count(), "una fila por soporte abierto").toBe(Math.min(abiertos.length, 200));
    // Sin pedirlo, ningún formulario ni «Lo que se sabe del proveedor».
    expect(await p.locator("main form input[name='soporte']").count(), "sin formularios").toBe(0);
    expect(await textoDe(p.locator("main"))).not.toContain("Lo que se sabe del proveedor");
    if (decididos.length > 0) {
      const fila = p.locator("main [data-panel-abre='decididos']");
      expect(await fila.count(), "«Ya decididos», una fila").toBe(1);
      expect(await textoDe(fila)).toContain("Ya decididos");
      expect(await fila.evaluate(toquesHasta)).toBe(0);
      expect(await toques(p, `${panel("decididos")} li`), "su lista, a un toque").toBe(1);
      expect(await abierto((await html(CECILIA, "/modulos/compras?pestana=soportes&panel=decididos")).locator(panel("decididos")))).toBe(true);
    }
    if (abiertos.length === 0) {
      contexto.skip("Ningún soporte abierto en esta base: no hay panel que abrir (el demo deja varios).");
      return;
    }
    for (const s of abiertos.slice(0, 20)) {
      const a = p.locator(`main li[data-soporte] a[href$="panel=soporte-${s.id}"]`);
      expect(await a.count(), `la fila de ${s.id}`).toBe(1);
      expect(await a.getAttribute("href")).toMatch(new RegExp(`[?&]pestana=soportes&panel=soporte-${s.id}$`));
      expect(enUnaLinea(await a.locator("xpath=ancestor::li[1]").textContent()), "su estado").toContain(ESTADO_CORTO_DEL_SOPORTE[s.estado] ?? s.estado);
    }
    const s = abiertos.find((x) => x.estado === "por_decidir") ?? (abiertos[0] as Soporte);
    const con = await html(CECILIA, `/modulos/compras?pestana=soportes&panel=soporte-${s.id}`);
    const hoja = con.locator(panel(`soporte-${s.id}`));
    expect(await abierto(hoja), "pedido, llega abierto").toBe(true);
    expect(await hoja.locator(`form input[name='soporte'][value='${s.id}']`).count(), "el formulario de siempre").toBeGreaterThanOrEqual(s.estado === "a_mano" ? 0 : 1);
    if (s.estado === "por_decidir") {
      const t = enUnaLinea(await hoja.textContent());
      expect(t).toContain("Cómo se registra");
      expect(t).toContain("Cuenta del gasto");
      expect(await hoja.locator("form button[type='submit']", { hasText: "Guardar el tratamiento" }).count()).toBe(1);
    }
    expect(enUnaLinea(await hoja.textContent())).toContain("Lo que se sabe del proveedor");
  });

  // ---------- Lo propio de Egresos (una fila) ----------

  it("Egresos 1 · «Anticipos a proveedores»: una fila por anticipo con lo que le pasó; «Proponer los cruces listos» arriba; la explicación en «?»", async (contexto) => {
    const p = await html(CECILIA, "/modulos/egresos?pestana=revisar");
    if (anticipos.length === 0) {
      expect(await p.locator("main li[data-anticipo]").count()).toBe(0);
      contexto.skip("Ningún anticipo a proveedores en esta base (el demo y la siembra dejan alguno).");
      return;
    }
    expect(await p.locator("main h2", { hasText: "Anticipos a proveedores" }).count(), "el título").toBe(1);
    const q = p.locator(`main ${ayuda("Anticipos a proveedores")}`);
    expect(await q.count(), "su «?»").toBe(1);
    expect(await textoDe(q)).toContain("Un pago sin factura queda abierto");
    expect(await toques(p, `main ${ayuda("Anticipos a proveedores")} > :not(summary)`)).toBe(1);
    const filas = p.locator("main li[data-anticipo]");
    expect(await filas.count(), "una fila por anticipo").toBe(anticipos.length);
    const hrefs = await filas.evaluateAll((lis) => lis.map((li) => ({ href: li.querySelector("a")?.getAttribute("href") ?? "", texto: (li.textContent ?? "").replace(/\s+/g, " ").trim() })));
    for (const a of anticipos) {
      const fila = hrefs.find((h) => new URLSearchParams(h.href.split("?")[1] ?? "").get("panel") === `anticipo-${a.documento}`);
      expect(fila, `la fila de ${a.llave}`).toBeTruthy();
      expect(new URLSearchParams(fila?.href.split("?")[1] ?? "").get("pestana")).toBe("revisar");
      expect(fila?.texto, "lo que le pasó").toContain(lineaDelAnticipo({ estado: a.estado as EstadoDeAnticipoEnFila, factura: a.factura ?? "" }).texto);
    }
    const proponer = p.locator("main form button[type='submit']", { hasText: "Proponer los cruces listos" });
    if (anticipos.some((a) => a.estado === "factura_llego")) {
      expect(await proponer.count(), "«Proponer los cruces listos»").toBe(1);
      expect(await proponer.evaluate(toquesHasta)).toBe(0);
      expect(await antes(proponer, filas), "arriba de la lista").toBe(true);
    } else {
      expect(await proponer.count(), "sin cruces listos, no sale").toBe(0);
    }
    const a = anticipos[0] as AnticipoEnPantalla;
    expect(await p.locator(panel(`anticipo-${a.documento}`)).count(), "el panel, en el HTML").toBe(1);
    const con = await html(CECILIA, `/modulos/egresos?pestana=revisar&panel=${encodeURIComponent(`anticipo-${a.documento}`)}`);
    const hoja = con.locator(panel(`anticipo-${a.documento}`));
    expect(await abierto(hoja), "?panel= lo trae abierto").toBe(true);
    expect(await hoja.locator(`a[href='/documentos/${a.documento}']`, { hasText: "Ver el anticipo" }).count(), "«Ver el anticipo»").toBe(1);
  });

  // ---------- Quién carga ----------

  it("como contador no aparece «Cargar un archivo»; como sede (Brayan), sí, en Inventarios y Conciliación bancaria", async () => {
    for (const modulo of ["egresos", "inventarios", "conciliacion", "nomina", "impuestos"] as const) {
      const p = await html(HERNAN, `/modulos/${modulo}?pestana=fuentes`);
      expect(await p.locator("main [data-panel-abre='cargar']").count(), `${modulo}: sin el botón`).toBe(0);
      expect(await p.locator(panel("cargar")).count(), `${modulo}: sin la hoja`).toBe(0);
      expect(await textoDe(p.locator("main")), modulo).not.toContain("Cargar un archivo");
    }
    for (const modulo of ["inventarios", "conciliacion"] as const) {
      const p = await html(BRAYAN, `/modulos/${modulo}?pestana=fuentes`);
      expect(await textoDe(p.locator(`main [data-panel-abre='cargar']`)), `${modulo}: la sede carga`).toBe("Cargar un archivo");
      expect(await p.locator(`${panel("cargar")} form input[type='file'][name='archivo']`).count()).toBe(1);
    }
  });

  // ---------- Los paneles envían el formulario de hoy ----------

  it("el panel de un caso abre por dirección y envía el formulario de hoy (revisar otra vez; si nada cambió, sigue abierto)", async (contexto) => {
    const x = casos.find((c) => c.motivo === "sin_recibo_del_bien") ?? casos.find((c) => c.motivo === "no_llego_a_world_office");
    if (!x) {
      contexto.skip("Ningún caso de Compras por «Sin recibo del bien» ni «No llegó a World Office» en esta base: no se envía nada (el demo deja los dos).");
      return;
    }
    const ruta = `/modulos/compras?pestana=atencion&panel=caso-${x.id}`;
    const p = await html(CECILIA, ruta);
    expect(await abierto(p.locator(panel(`caso-${x.id}`))), "abierto por dirección").toBe(true);
    const r = await nav(CECILIA).oprimir(ruta, BOTON_DEL_CASO(x.motivo), [], x.id);
    expect(r.destino, "vuelve a Compras").toBe("/modulos/compras");
    const mensaje = r.parametros.get("aviso") ?? r.parametros.get("error") ?? "";
    expect(mensaje, "dice lo que pasó").not.toBe("");
    const [ahora] = await sql<{ estado: string }[]>`select estado from excepciones where id = ${x.id}`;
    if (ahora?.estado === "abierta") expect(r.parametros.get("error") ?? "", "si sigue abierto, lo dice").toMatch(/todavía/);
    else expect(r.parametros.get("aviso") ?? "", "si se cerró, lo dice").toMatch(/^Listo/);
  });

  it("el panel de un soporte abre por dirección y envía el formulario de hoy, sin cambiar su estado", async (contexto) => {
    const s = soportes.find((x) => x.estado === "por_decidir") ?? soportes.find((x) => x.estado === "por_completar");
    if (!s) {
      contexto.skip("Ningún soporte por decidir ni por completar en esta base: no se envía nada.");
      return;
    }
    const ruta = `/modulos/compras?pestana=soportes&panel=soporte-${s.id}`;
    const p = await html(CECILIA, ruta);
    const hoja = p.locator(panel(`soporte-${s.id}`));
    expect(await abierto(hoja), "abierto por dirección").toBe(true);
    const boton = s.estado === "por_decidir" ? "Guardar el tratamiento" : "Guardar los datos";
    const form = hoja.locator("form", { has: p.locator("button[type='submit']", { hasText: boton }) });
    expect(await form.count(), `el formulario con «${boton}»`).toBe(1);
    // Los mismos valores que trae; en «Guardar el tratamiento», sin tratamiento: vuelve con su error y no decide nada.
    const campos = await form.evaluate((f) => {
      const pares: [string, string][] = [];
      for (const el of Array.from((f as HTMLFormElement).elements)) {
        const e = el as HTMLInputElement;
        if (!e.name || e.type === "hidden" || e.type === "file" || e.type === "submit" || e.name === "tratamiento") continue;
        if ((e.type === "checkbox" || e.type === "radio") && !e.checked) continue;
        pares.push([e.name, e.value]);
      }
      return pares;
    });
    const r = await nav(CECILIA).oprimir(ruta, boton, campos, s.id);
    expect(r.destino, "vuelve a Compras").toBe("/modulos/compras");
    if (s.estado === "por_decidir") expect(r.parametros.get("error")).toBe("Elige uno de los cuatro tratamientos.");
    else expect(r.parametros.get("aviso") ?? r.parametros.get("error") ?? "", "dice lo que pasó").not.toBe("");
    const [ahora] = await sql<{ estado: string }[]>`select estado from soportes where id = ${s.id}`;
    expect(ahora?.estado, "el estado no cambió").toBe(s.estado);
  });

  // ---------- Los otros cinco módulos ----------

  it.each([
    ["nomina", ["fuentes", "revisar", "atencion"]],
    ["planeacion", ["fuentes", "revisar", "atencion"]],
    ["inventarios", ["fuentes", "revisar", "atencion"]],
    ["conciliacion", ["fuentes", "revisar", "atencion"]],
    ["impuestos", ["fuentes", "revisar", "atencion", "empresa"]],
  ] as [ClaveModulo, string[]][])("%s abre sin error en sus pestañas, como dueña", async (modulo, pestanas) => {
    for (const pestana of pestanas) {
      const { estado, html: cuerpo } = await nav(CECILIA).pedir(`/modulos/${modulo}?pestana=${pestana}`);
      expect(estado, `${modulo} ${pestana}`).toBe(200);
      expect(cuerpo, `${modulo} ${pestana}`).not.toContain("Algo salió mal");
      const p = await html(CECILIA, `/modulos/${modulo}?pestana=${pestana}`);
      expect(await textoDe(p.locator("main h1")), `${modulo} ${pestana}: el h1`).toMatch(new RegExp(`^${NOMBRE_MODULO[modulo]}`));
    }
  });

  // ---------- Con JavaScript: Escape, axe y desborde ----------

  it("con JavaScript: el panel de un caso pedido por dirección se cierra con Escape", async (contexto) => {
    const x = casos[0];
    if (!x) {
      contexto.skip("Nada necesita atención en Compras en esta base.");
      return;
    }
    const p = await como(CECILIA, TELEFONO);
    await ir(p, `/modulos/compras?pestana=atencion&panel=caso-${x.id}`);
    await expect.poll(() => abierto(p.locator(panel(`caso-${x.id}`))), { timeout: 30_000 }).toBe(true);
    await p.keyboard.press("Escape");
    await expect.poll(() => abierto(p.locator(panel(`caso-${x.id}`))), { timeout: 30_000 }).toBe(false);
    // Cerrar quita ?panel de la dirección (sin recargar); hasta entonces la fila no se toca otra vez.
    await p.waitForURL((url) => !url.searchParams.has("panel"), { timeout: NAVEGACION });
    // Tocar la fila lo abre otra vez.
    await p.locator(`main a[data-panel-abre="caso-${x.id}"]`).click();
    await expect.poll(() => abierto(p.locator(panel(`caso-${x.id}`))), { timeout: 30_000 }).toBe(true);
  }, PRUEBA);

  it.each([TELEFONO, ESCRITORIO])("axe en 0 a $width px: Compras › Fuentes, la hoja de carga y el panel de un caso", async (vista) => {
    const revisar = async (p: Page, que: string) => {
      const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), que).toEqual([]);
    };
    const d = await como(CECILIA, vista);
    for (const ruta of ["/modulos/compras?pestana=fuentes", "/modulos/compras?pestana=fuentes&panel=buzon"]) {
      await ir(d, ruta);
      await revisar(d, ruta);
    }
    if (casos[0]) {
      const id = `caso-${casos[0].id}`;
      await ir(d, `/modulos/compras?pestana=atencion&panel=${id}`);
      await expect.poll(() => abierto(d.locator(panel(id))), { timeout: 30_000 }).toBe(true);
      await revisar(d, "el panel de un caso");
    } else console.warn("Sin casos en Compras: axe no mira el panel de un caso.");
    const s = await como(BRAYAN, vista);
    await ir(s, "/modulos/inventarios?pestana=fuentes&panel=cargar");
    await expect.poll(() => abierto(s.locator(panel("cargar"))), { timeout: 30_000 }).toBe(true);
    await revisar(s, "la hoja de carga");
  }, PRUEBA);

  it("sin desborde a 320 px: Compras (Fuentes, Necesita atención con su panel, Soportes), Egresos y la hoja de carga", async () => {
    const desborda = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    const d = await como(CECILIA, ESTRECHO);
    const rutas = ["/modulos/compras?pestana=fuentes", "/modulos/compras?pestana=atencion", "/modulos/compras?pestana=soportes", "/modulos/egresos?pestana=revisar"];
    if (casos[0]) rutas.push(`/modulos/compras?pestana=atencion&panel=caso-${casos[0].id}`);
    for (const ruta of rutas) {
      await ir(d, ruta);
      expect(await desborda(d), ruta).toBe(false);
    }
    const s = await como(BRAYAN, ESTRECHO);
    await ir(s, "/modulos/inventarios?pestana=fuentes&panel=cargar");
    expect(await desborda(s), "la hoja de carga").toBe(false);
  }, PRUEBA);
});
