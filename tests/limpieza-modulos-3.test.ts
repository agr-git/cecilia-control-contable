// R58 · Nómina e Impuestos en la limpieza visual (A234)
// (tasks/r58-limpieza-modulos-nomina-e-impuestos.md; maquetas 86-modulos.js y 87-modulos-todos.js, lado «después»): una
// comprobación por cada fila de docs/diseno/limpieza/04-nada-se-perdio.md que el bloque toca. Del contador (4 de
// Nómina y 1 de Impuestos): «Nómina: Por sede y Validar y pasar a la dueña», «Novedades: tabla con Incluir, Descartar y
// Preguntarle a la sede», «Seguridad social: párrafo, aviso del pago y una tarjeta por sede», «Archivos cargados y
// Cierre del mes del módulo» e «Impuestos de la empresa: seis tablas y ocho notas». Propias (1 de Nómina y 2 de
// Impuestos): «Nómina › Por revisar: desprendibles y, para la dueña, Devolverla al contador…», «Impuestos › Fuentes:
// Calcular y Auxiliar por cuenta de World Office» e «Impuestos › Necesita atención: Agregar ese valor en Parámetros».
// Cada cosa, a la vista o a un toque (nunca a más de dos).
// Además: el aviso «Cálculo sin validar por un contador» a la vista en 390 px sin tocar ni desplazar nada, en las dos
// pantallas y en todas sus pestañas, como contador y como dueña; como auxiliar (Natalia Restrepo), Nómina no se abre;
// las cabeceras de los cuatro bloques de Impuestos de la empresa y el veredicto, iguales a cabecerasDeImpuestos y
// veredictoDeImpuestos sobre lo que lee la página (lib/impuestos-empresa.ts) con la sesión de quien mira.
// Sin JavaScript: el HTML del servidor (tests/_navegador.ts) cargado en una página con JavaScript apagado, como A229.
// Con Playwright: el aviso en 390 px, axe en 0 en 390 y 1360 px con un bloque de Impuestos abierto y con el panel de una
// novedad abierto (?panel=novedad-<id>), sin desborde horizontal de la página en 320 px, y las tres acciones de una
// novedad desde su panel.
// Los datos salen de la base en cada corrida: sirve sobre la base del demo (`pnpm demo`). Lo que falta se salta con su
// mensaje.
// ESCRIBE EN LA BASE, y lo deja como estaba: «Incluir», «Descartar» y «Preguntarle a la sede» de una novedad por
// decidir cambian su fila de novedades_nomina (estado, pregunta, respuesta, revisada_por, revisada_en: novedad_revisar
// y novedad_preguntar, migración 107) y anotan en la bitácora (novedad_anotar). Antes de cada una se guarda la fila; en
// un `finally` se le devuelven esos campos y se borra lo que la acción anotó en la bitácora; luego se comprueba que la
// fila quedó idéntica. Nada más escribe.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/limpieza-modulos-3.test.ts
// Sin URL_APP queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { leerImpuestosDeLaEmpresa } from "../lib/impuestos-empresa";
import { leerSeguridadSocial } from "../lib/pila";
import { avisoDePlanillas } from "../nucleo/buzon/planilla";
import { estadoDeLaNomina } from "../nucleo/contador";
import { cabecerasDeImpuestos, veredictoDeImpuestos, type CabeceraDeBloque } from "../nucleo/impuestos-empresa";
import { lineaDeArchivosCargados, resumenDeSeguridadSocial } from "../nucleo/nomina-limpia";
import { Navegador, URL_APP } from "./_navegador";
import { EMPRESA, entrar, idDe } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1360, height: 900 };
const ESTRECHO = { width: 320, height: 720 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const CECILIA = "Cecilia Marulanda";
const HERNAN = "Hernán Ospina";
const NATALIA = "Natalia Restrepo";

const AVISO = "Cálculo sin validar por un contador";
const SIN_DECIDIR = new Set(["reportada", "con_pregunta"]);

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
const texto = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
const textoDeCabecera = (c: CabeceraDeBloque): string => (c.diferencia ? `${c.cifra} · ${c.diferencia}` : c.cifra);

type Novedad = { id: string; sede_id: string; periodo: string; estado: string; respuesta: string | null };

describe.skipIf(!activa)("Nómina e Impuestos: las filas de «nada se perdió» (R58, A234)", { timeout: PRUEBA }, () => {
  let navegador: Browser;
  let sql: Base;
  const contextos: BrowserContext[] = [];
  const sesiones = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  const navs = new Map<string, Navegador>();
  const paginas = new Map<string, Page>();
  // El mes de Nómina (el último con periodo: el del demo, octubre de 2026) y el de Impuestos de la empresa (el que usa
  // la página: el último mes con periodo de Impuestos).
  let mesNomina = "";
  let mesImpuestos = "";
  let contador: SupabaseClient;
  let duena: SupabaseClient;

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
  const abierto = async (l: Locator): Promise<boolean> => (await l.count()) > 0 && l.first().evaluate((d) => (d as HTMLDialogElement).open || d.hasAttribute("data-abierto"));
  const textoDe = async (l: Locator): Promise<string> => ((await l.count()) === 0 ? "" : enUnaLinea(await l.first().textContent()));

  async function revisarAxe(p: Page, que: string): Promise<void> {
    const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), que).toEqual([]);
  }

  const desborda = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  // Si desborda, qué se sale (para la falla): los elementos más afuera cuyo borde derecho pasa del ancho.
  const quienSeSale = (p: Page) => p.evaluate(() => {
    const ancho = document.documentElement.clientWidth;
    const plegado = (e: Element): boolean => { const d = e.closest("details:not([open])"); return d !== null && e.closest("summary")?.parentElement !== d; };
    const sale = (e: Element | null): boolean => e !== null && e.getBoundingClientRect().right > ancho + 0.5 && !plegado(e);
    const fuera = [...document.querySelectorAll("body *")].filter((e) => sale(e) && !sale(e.parentElement));
    return `${document.documentElement.scrollWidth} > ${ancho}: ${fuera.slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${String(e.getAttribute("class") ?? "").slice(0, 50)} (${Math.round(e.getBoundingClientRect().right)} px; «${(e.closest("li, section, div")?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80)}»)`).join(" | ")}`;
  });

  // ---------- Lo que lee la página, leído aquí con la sesión del contador ----------

  // Las novedades que lista la Nómina del contador (nomina-contador.tsx: las del mes y las que siguen sin decidir).
  async function novedadesDelContador(): Promise<Novedad[]> {
    const { data, error } = await contador.from("novedades_nomina").select("id, sede_id, periodo, estado, respuesta").or(`periodo.eq.${mesNomina},estado.in.(reportada,con_pregunta)`).order("fecha").limit(300);
    expect(error, "las novedades, con la sesión del contador").toBeNull();
    return (data ?? []).map((n) => ({ id: texto(n.id), sede_id: texto(n.sede_id), periodo: texto(n.periodo), estado: texto(n.estado), respuesta: n.respuesta === null ? null : texto(n.respuesta) }));
  }

  async function sedesDelContador(): Promise<{ id: string; nombre: string }[]> {
    const { data } = await contador.from("sedes").select("id, nombre").order("nombre");
    return (data ?? []).map((s) => ({ id: texto(s.id), nombre: texto(s.nombre) }));
  }

  // Lo que la página calcula por sede (nomina-contador.tsx, porSede).
  async function porSedeEsperado() {
    const sedes = await sedesDelContador();
    const [{ data: documentos }, { data: devueltas }, novedades, { data: periodos }] = await Promise.all([
      contador.from("documentos").select("id, sede_id, estado, validado_en, creado_en, llave_origen, tipo:explicacion->>tipo").eq("modulo", "nomina").eq("periodo", mesNomina).neq("estado", "descartado").order("creado_en", { ascending: false }),
      contador.from("traspasos").select("id, objeto_id, de_perfil, nota, creado_en").eq("tipo", "devolver_nomina").eq("estado", "abierto"),
      novedadesDelContador(),
      contador.from("periodos").select("sede_id, estado").eq("modulo", "nomina").eq("mes", mesNomina),
    ]);
    const cerradas = new Set((periodos ?? []).filter((p) => p.estado === "cerrado").map((p) => texto(p.sede_id)));
    return sedes.map((s) => {
      const doc = (documentos ?? []).find((d) => texto(d.sede_id) === s.id && !texto(d.llave_origen).startsWith("prestaciones:") && !["prima", "cesantias"].includes(texto(d.tipo)));
      const devuelta = doc ? (devueltas ?? []).find((t) => texto(t.objeto_id) === texto(doc.id)) : undefined;
      const sinDecidir = novedades.filter((n) => n.sede_id === s.id && n.periodo === mesNomina && SIN_DECIDIR.has(n.estado)).length;
      const e = estadoDeLaNomina({
        documento: doc ? { id: texto(doc.id), estado: texto(doc.estado), validadoEn: doc.validado_en ? texto(doc.validado_en) : null } : null,
        devuelta: devuelta ? { de: "La dueña", cuando: texto(devuelta.creado_en), motivo: texto(devuelta.nota) } : null,
        novedadesSinDecidir: sinDecidir,
        mesCerrado: cerradas.has(s.id),
      });
      return { s, doc: doc ? texto(doc.id) : null, e, sinDecidir };
    });
  }

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    for (const quien of [CECILIA, HERNAN, NATALIA]) {
      const n = new Navegador();
      expect((await n.ingresar(quien)).destino, `${quien} entra`).not.toMatch(/^\/ingreso/);
      navs.set(quien, n);
    }
    contador = await entrar("contador");
    duena = await entrar("duena");
    const [n] = await sql<{ mes: string | null }[]>`select max(mes)::text as mes from periodos where empresa_id = ${EMPRESA} and modulo = 'nomina'`;
    mesNomina = n?.mes ?? "";
    const [i] = await sql<{ mes: string | null }[]>`select max(mes)::text as mes from periodos where empresa_id = ${EMPRESA} and modulo = 'impuestos'`;
    mesImpuestos = i?.mes ?? "";
  }, 240_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    await sql?.end({ timeout: 5 });
  }, 120_000);

  const rutaNomina = (pestana = "fuentes", extra = ""): string => `/modulos/nomina?pestana=${pestana}&mes=${mesNomina}${extra}`;

  // ---------- Nómina del contador ----------

  it("R58 · Nómina 1 · «Por sede»: una fila por sede con su estado; «Validar y pasar a la dueña» cuando hay algo por validar; «Dos pasos» en su «?»", async (contexto) => {
    if (!mesNomina) {
      contexto.skip("Nómina no tiene ningún mes con periodo en esta base: corre `pnpm demo`.");
      return;
    }
    const p = await html(HERNAN, rutaNomina());
    const seccion = p.locator('main section[aria-labelledby="por-sede"]');
    expect(await seccion.count(), "la sección «Por sede»").toBe(1);
    expect(await textoDe(seccion.locator("h2#por-sede")), "su título").toMatch(/^Por sede/);
    expect(await antes(p.locator("main [data-veredicto]"), seccion), "después del veredicto de Fuentes").toBe(true);
    const q = seccion.locator(ayuda("Dos pasos"));
    expect(await q.count(), "«Dos pasos», en su «?»").toBe(1);
    expect(await textoDe(q)).toContain("Tú la validas; la dueña la autoriza.");
    expect(await toques(seccion, `${ayuda("Dos pasos")} > :not(summary)`), "a un toque").toBe(1);
    const esperado = await porSedeEsperado();
    const filas = seccion.locator(":scope > ul > li[data-sede-nomina]");
    expect(await filas.count(), "una fila por sede").toBe(esperado.length);
    let conBoton = 0;
    for (const { s, doc, e, sinDecidir } of esperado) {
      const fila = seccion.locator(`li[data-sede-nomina="${s.id}"]`);
      expect(await fila.count(), `la fila de ${s.nombre}`).toBe(1);
      expect(await fila.evaluate(toquesHasta), `${s.nombre}: a la vista`).toBe(0);
      expect(await textoDe(fila.locator("h3")), `${s.nombre}: el nombre`).toBe(s.nombre);
      expect(await textoDe(fila), `${s.nombre}: el estado`).toContain(e.texto);
      const boton = fila.locator("button", { hasText: "Validar y pasar a la dueña" });
      if (e.accion === "validar" && doc) {
        conBoton += 1;
        expect(await boton.count(), `${s.nombre}: «Validar y pasar a la dueña»`).toBe(1);
        expect(await boton.evaluate(toquesHasta), "a la vista").toBe(0);
        if (sinDecidir > 0) {
          expect(await boton.getAttribute("aria-disabled"), `${s.nombre}: inactivo con novedades sin decidir`).toBe("true");
          expect(await textoDe(fila.locator(`a[id="validar-ayuda-${s.id}"]`)), "con su razón").toMatch(/^Primero decide/);
        } else {
          expect(await boton.getAttribute("aria-disabled"), `${s.nombre}: activo`).toBeNull();
          expect(await fila.locator("form input[name='documento']").getAttribute("value"), "valida su liquidación").toBe(doc);
        }
      } else {
        expect(await boton.count(), `${s.nombre}: sin nada por validar, sin el botón`).toBe(0);
      }
      if (doc) {
        const ver = fila.locator(`a[aria-label="Ver la liquidación de ${s.nombre}"]`);
        expect(await ver.count(), `${s.nombre}: «Ver»`).toBe(1);
        expect(await ver.getAttribute("href")).toBe(`/documentos/${doc}`);
      }
    }
    if (conBoton === 0) console.warn(`Ninguna sede tiene la nómina de ${mesNomina} por validar: el botón no se vio.`);
    // La dueña no ve la nómina del contador (la autoriza en Por revisar).
    const d = await html(CECILIA, rutaNomina());
    expect(await d.locator('main section[aria-labelledby="por-sede"]').count(), "la dueña no tiene «Por sede»").toBe(0);
  }, PRUEBA);

  it("R58 · Nómina 2 · Novedades: una fila por novedad; «Incluir», «Descartar» y «Preguntarle a la sede», en su panel, a un toque", async (contexto) => {
    const novedades = await novedadesDelContador();
    const p = await html(HERNAN, rutaNomina());
    const seccion = p.locator("main section#novedades");
    expect(await seccion.count(), "la sección de novedades").toBe(1);
    if (novedades.length === 0) {
      expect(await textoDe(seccion)).toContain("Ninguna sede reportó novedades");
      contexto.skip("Ninguna novedad que mostrar en esta base: corre `pnpm demo`.");
      return;
    }
    const filas = seccion.locator('ul[aria-label="Novedades de nómina de las sedes"] > li[data-novedad]');
    expect(await filas.count(), "una fila por novedad").toBe(novedades.length);
    expect(await textoDe(seccion.locator("h2")), "el número en el título").toContain(String(novedades.length));
    let porDecidir = 0;
    for (const n of novedades) {
      const abre = seccion.locator(`li[data-novedad="${n.id}"] button[data-panel-abre="novedad-${n.id}"]`);
      expect(await abre.count(), `la fila de la novedad ${n.id}`).toBe(1);
      expect(await abre.evaluate(toquesHasta), "a la vista").toBe(0);
      const hoja = p.locator(panel(`novedad-${n.id}`));
      expect(await hoja.count(), "su panel, en el HTML").toBe(1);
      expect(await abierto(hoja), "cerrado sin pedirlo").toBe(false);
      const incluir = `${panel(`novedad-${n.id}`)} footer form:has(input[name='novedad'][value='${n.id}']) button[type='submit']`;
      if (SIN_DECIDIR.has(n.estado)) {
        porDecidir += 1;
        expect((await p.locator(incluir).allTextContents()).map(enUnaLinea), "«Incluir» y «Descartar», en el pie del panel").toEqual(["Incluir", "Descartar"]);
        expect(await toques(p, incluir), "a un toque").toBe(1);
        const preguntar = hoja.locator("details > summary", { hasText: "Preguntarle a la sede" });
        expect(await preguntar.count(), "«Preguntarle a la sede»").toBe(1);
        expect(await preguntar.evaluate(toquesHasta), "a un toque").toBe(1);
        expect(await toques(hoja, "textarea[name='pregunta']"), "la pregunta, a dos toques").toBe(2);
        expect(await hoja.locator("button[type='submit']", { hasText: "Mandarle la pregunta" }).count()).toBe(1);
      } else {
        expect(await p.locator(incluir).count(), "decidida: sin acciones").toBe(0);
        expect(await hoja.locator("summary", { hasText: "Preguntarle a la sede" }).count()).toBe(0);
      }
      // Fuera de su panel no hay formularios de la novedad.
      expect(await p.locator(`main form:has(input[name='novedad'][value='${n.id}'])`).evaluateAll((fs) => fs.every((f) => f.closest("dialog") !== null)), "todo, dentro del panel").toBe(true);
    }
    const primera = novedades.find((n) => SIN_DECIDIR.has(n.estado)) ?? (novedades[0] as Novedad);
    expect(await abierto((await html(HERNAN, rutaNomina("fuentes", `&panel=novedad-${primera.id}`))).locator(panel(`novedad-${primera.id}`))), "?panel=novedad-<id> lo trae abierto").toBe(true);
    if (porDecidir === 0) console.warn("Ninguna novedad por decidir: las acciones del panel no se vieron.");
  }, PRUEBA);

  it("R58 · Nómina 3 · Seguridad social: una fila con el resultado; el cruce por sede y «Cargar la planilla de X», en el panel", async () => {
    const p = await html(HERNAN, rutaNomina());
    const fila = p.locator('main [data-panel-abre="seguridad-social"]');
    expect(await fila.count(), "la fila «Seguridad social»").toBe(1);
    expect(await fila.evaluate(toquesHasta), "a la vista").toBe(0);
    const sedes = await sedesDelContador();
    const r = await leerSeguridadSocial(contador, mesNomina, sedes);
    expect(r.ok, "la seguridad social se lee").toBe(true);
    if (!r.ok) return;
    const { data: correos } = await contador.from("buzon_planillas").select("tipo, numero, fecha, recibido_en").order("recibido_en", { ascending: false }).limit(20);
    const aviso = avisoDePlanillas((correos ?? []).map((c) => ({
      tipo: c.tipo === "pago" ? "pago" as const : "confirmacion" as const, numero: c.numero ? String(c.numero) : null, fecha: c.fecha ? String(c.fecha).slice(0, 10) : null, recibido_en: String(c.recibido_en ?? ""),
    })), mesNomina);
    const resumen = resumenDeSeguridadSocial(r.sedes.map((s) => ({ planilla: Boolean(s.planilla), error: Boolean(s.error), cruce: s.cruce ? { cuadra: s.cruce.cuadra } : null })), Boolean(aviso));
    const t = await textoDe(fila);
    expect(t).toContain("Seguridad social");
    expect(t, "el resultado del cruce").toContain(resumen.texto);
    const hoja = p.locator(panel("seguridad-social"));
    expect(await hoja.count(), "su panel, en el HTML").toBe(1);
    expect(await abierto(hoja), "cerrado").toBe(false);
    if (aviso) expect(await textoDe(hoja.locator('[role="note"]')), "el aviso del pago, en el panel").toContain(enUnaLinea(aviso.titulo));
    for (const s of r.sedes) {
      const h3 = hoja.locator("h3", { hasText: s.sede.nombre });
      expect(await h3.count(), `el cruce de ${s.sede.nombre}`).toBeGreaterThanOrEqual(1);
      expect(await h3.first().evaluate(toquesHasta), "a un toque").toBe(1);
      const cargar = hoja.locator("button[type='submit']").filter({ hasText: `Cargar la planilla de ${s.sede.nombre}` });
      expect(await cargar.count(), `«Cargar la planilla de ${s.sede.nombre}»`).toBe(1);
      expect(await cargar.evaluate(toquesHasta), "a uno o dos toques").toBeLessThanOrEqual(2);
    }
    // Lo del panel no queda a la vista fuera de él.
    expect(await p.locator("main button[type='submit']", { hasText: "Cargar la planilla" }).evaluateAll((bs) => bs.every((b) => b.closest("dialog")?.id === "seguridad-social")), "las cargas, solo en el panel").toBe(true);
    expect(await abierto((await html(HERNAN, rutaNomina("fuentes", "&panel=seguridad-social"))).locator(panel("seguridad-social"))), "?panel=seguridad-social").toBe(true);
    // La dueña no tiene la sección (D156).
    expect(await (await html(CECILIA, rutaNomina())).locator('main [data-panel-abre="seguridad-social"]').count(), "la dueña no la tiene").toBe(0);
  }, PRUEBA);

  it("R58 · Nómina 4 · «Archivos cargados» y «Cierre del mes»: dos filas al final; los archivos, en su panel", async (contexto) => {
    const { data: fuentes } = await contador.from("fuentes").select("estado").eq("modulo", "nomina").eq("periodo", mesNomina).limit(300);
    const lista = (fuentes ?? []).map((f) => texto(f.estado));
    const p = await html(HERNAN, rutaNomina());
    const cierre = p.locator("main a[href^='/cierre']", { hasText: "Cierre del mes" });
    expect(await cierre.count(), "la fila «Cierre del mes»").toBe(1);
    expect(await cierre.evaluate(toquesHasta)).toBe(0);
    // «Cierre del mes» es lo último de la pestaña (fuera de los paneles).
    const ultima = await p.locator("main li[data-fila]").evaluateAll((ls) => ls.filter((l) => !l.closest("dialog") && !l.closest("details:not([open])")).at(-1)?.closest("ul")?.getAttribute("aria-label") ?? "");
    expect(ultima, "la última fila, la del cierre").toBe("Cierre del mes");
    if (lista.length === 0) {
      contexto.skip(`Nómina no tiene archivos cargados en ${mesNomina}: la fila «Archivos cargados» no sale.`);
      return;
    }
    const fila = p.locator('main [data-panel-abre="archivos"]');
    expect(await fila.count(), "la fila «Archivos cargados»").toBe(1);
    expect(await fila.evaluate(toquesHasta)).toBe(0);
    const t = await textoDe(fila);
    expect(t).toContain("Archivos cargados");
    expect(t, "cuántos y cómo están").toContain(lineaDeArchivosCargados(lista));
    expect(await antes(p.locator('main [data-panel-abre="seguridad-social"]'), fila), "después de la seguridad social").toBe(true);
    expect(await antes(fila, cierre), "justo antes del cierre").toBe(true);
    const hoja = p.locator(panel("archivos"));
    expect(await hoja.count(), "su panel").toBe(1);
    expect(await abierto(hoja)).toBe(false);
    expect(await hoja.locator("li[data-archivo]").count(), "un archivo por fila, en el panel").toBe(lista.length);
    expect(await p.locator("main li[data-archivo]").evaluateAll((ls) => ls.every((l) => l.closest("dialog")?.id === "archivos")), "ninguno a la vista").toBe(true);
    expect(await toques(p, `${panel("archivos")} li[data-archivo]`), "a un toque").toBe(1);
    expect(await abierto((await html(HERNAN, rutaNomina("fuentes", "&panel=archivos"))).locator(panel("archivos"))), "?panel=archivos").toBe(true);
    // Lo mismo para la dueña: las dos filas al final.
    const d = await html(CECILIA, rutaNomina());
    expect(await d.locator('main [data-panel-abre="archivos"]').count(), "la dueña: «Archivos cargados»").toBe(1);
    expect(await d.locator("main a[href^='/cierre']", { hasText: "Cierre del mes" }).count(), "la dueña: «Cierre del mes»").toBe(1);
  }, PRUEBA);

  // ---------- Nómina propia: Por revisar ----------

  it("R58 · Nómina 5 · Por revisar: los documentos y los reportes en filas; para la dueña, «Devolverla al contador…» junto a cada nómina validada", async (contexto) => {
    const docs = await sql<{ id: string; validada: boolean; validado_por: string | null }[]>`
      select id::text, (validado_en is not null) as validada, validado_por::text from documentos
      where empresa_id = ${EMPRESA} and modulo = 'nomina' and periodo = ${mesNomina} and estado = 'en_revision' order by fecha`;
    const reportes = await sql<{ id: string }[]>`select id::text from reportes where empresa_id = ${EMPRESA} and modulo = 'nomina' and periodo = ${mesNomina}`;
    const ruta = rutaNomina("revisar");
    const cecilia = idDe("duena");
    for (const quien of [CECILIA, HERNAN]) {
      const p = await html(quien, ruta);
      expect(await p.locator("main [data-veredicto]").count(), `${quien}: el veredicto`).toBe(1);
      const filas = p.locator('main ul[aria-label="Documentos por revisar"] > li[data-doc]');
      expect(await filas.count(), `${quien}: una fila por documento`).toBe(docs.length);
      for (const d of docs) {
        const fila = p.locator(`main li[data-doc="${d.id}"]`);
        expect(await fila.evaluate(toquesHasta), "a la vista").toBe(0);
        const devolver = fila.locator("summary", { hasText: "Devolverla al contador…" });
        const espera = quien === CECILIA && d.validada && d.validado_por !== cecilia;
        expect(await devolver.count(), `${quien}: «Devolverla al contador…» en ${d.id}`).toBe(espera ? 1 : 0);
        if (espera) {
          expect(await devolver.evaluate(toquesHasta), "junto a la nómina, a la vista").toBe(0);
          expect(await toques(fila, "input[name='motivo']"), "el motivo, a un toque").toBe(1);
          expect(await fila.locator("input[name='documento']").getAttribute("value")).toBe(d.id);
        }
      }
      expect(await p.locator('main ul[aria-label="Reportes"] > li').count(), `${quien}: una fila por reporte (desprendibles)`).toBe(reportes.length);
      for (const r of reportes) expect(await p.locator(`main [data-panel-abre="reporte-${r.id}"]`).evaluate(toquesHasta), "a la vista").toBe(0);
    }
    if (!docs.some((d) => d.validada && d.validado_por !== cecilia)) contexto.skip(`Ninguna nómina de ${mesNomina} está validada por el contador: «Devolverla al contador…» no se pudo ver.`);
  }, PRUEBA);

  // ---------- Impuestos de la empresa (contador y dueña) ----------

  it("R58 · Impuestos 1 · veredicto y cuatro bloques plegados con su cifra y su diferencia en la cabecera; cada nota en su «?»", async (contexto) => {
    if (!mesImpuestos) {
      contexto.skip("Impuestos no tiene ningún mes con periodo en esta base.");
      return;
    }
    for (const [quien, cliente] of [[HERNAN, contador], [CECILIA, duena]] as const) {
      const r = await leerImpuestosDeLaEmpresa(cliente, mesImpuestos);
      const k = cabecerasDeImpuestos(r);
      const p = await html(quien, "/modulos/impuestos?pestana=empresa");
      const v = p.locator("main [data-veredicto]");
      expect(await v.count(), `${quien}: un veredicto`).toBe(1);
      expect(await textoDe(v), `${quien}: la frase`).toContain(veredictoDeImpuestos(r).frase);
      expect(await v.evaluate(toquesHasta)).toBe(0);
      const bloques = [
        { id: "retencion", cabecera: k.retencion, titulo: "Retención en la fuente", nota: "Practicada a proveedores" },
        { id: "reteica", cabecera: k.reteica, titulo: "Retención de ICA", nota: "Que le practicaron los datáfonos" },
        { id: "ventas", cabecera: k.consumo, titulo: r.ventas.nombre, nota: "Día por día" },
        { id: "diferencias", cabecera: k.diferencias, titulo: "Cómo se calcula la diferencia", nota: "Diferencia = registrado − esperado" },
      ];
      expect(await p.locator("main section[data-bloque]").evaluateAll((ss) => ss.map((s) => s.getAttribute("data-bloque"))), `${quien}: los cuatro bloques, en orden`).toEqual(bloques.map((b) => b.id));
      for (const b of bloques) {
        const s = p.locator(`main section[data-bloque="${b.id}"]`);
        const det = s.locator(":scope > details:first-child");
        expect(await det.count(), `${b.id}: plegado`).toBe(1);
        expect(await det.evaluate((d) => (d as HTMLDetailsElement).open), `${b.id}: cerrado`).toBe(false);
        const cab = det.locator(":scope > summary [data-cabecera]");
        expect(await cab.count(), `${b.id}: la cabecera, en el <summary>`).toBe(1);
        expect(await cab.evaluate(toquesHasta), "a la vista").toBe(0);
        expect(await textoDe(cab), `${quien} · ${b.id}: la cifra y la diferencia`).toBe(textoDeCabecera(b.cabecera));
        // Lo de dentro (tablas, listas), a un toque.
        expect(await toques(det, ":scope > div > *"), `${b.id}: el detalle, a un toque`).toBe(1);
        // La nota, en su «?» al lado (fuera del <summary>), a un toque; no a la vista.
        const q = s.locator(ayuda(b.titulo));
        expect(await q.count(), `${b.id}: su «?» (${b.titulo})`).toBe(1);
        expect(await textoDe(q), `${b.id}: la nota`).toContain(b.nota);
        expect(await toques(s, `${ayuda(b.titulo)} > :not(summary)`), "a un toque").toBe(1);
        // R58 (revisión): el «?» va en un <div> que lo alinea con el título, hijo de la sección.
        expect(await q.evaluate((d) => d.closest("summary") === null && (d.parentElement?.tagName === "SECTION" || d.parentElement?.parentElement?.tagName === "SECTION")), `${b.id}: el «?» al lado, fuera de la cabecera`).toBe(true);
      }
      // Ninguna nota larga a la vista: fuera de los «?» y de los bloques cerrados no hay párrafos.
      const aLaVista = await p.locator("main section[data-bloque] p").evaluateAll((ps) => ps.filter((x) => !x.closest("details")).length);
      expect(aLaVista, `${quien}: ningún párrafo a la vista en los bloques`).toBe(0);
    }
  }, PRUEBA);

  // ---------- Impuestos propias ----------

  it("R58 · Impuestos 2 · Fuentes: «Calcular con los archivos de Inventarios», el botón principal; la fila del auxiliar con «Cargar otro» y su panel", async () => {
    const { data: auxiliares } = await contador.from("fuentes").select("id").eq("modulo", "impuestos").eq("tipo", "auxiliar_cuenta").limit(1);
    const hay = (auxiliares ?? []).length > 0;
    for (const quien of [HERNAN, CECILIA]) {
      const p = await html(quien, "/modulos/impuestos?pestana=fuentes");
      const boton = p.locator("main form button[type='submit']", { hasText: "Calcular con los archivos de Inventarios" });
      expect(await boton.count(), `${quien}: el botón`).toBe(1);
      expect(await boton.evaluate(toquesHasta), "a la vista").toBe(0);
      const principales = await p.locator("main button[type='submit']").evaluateAll((bs) => bs.filter((b) => !b.closest("dialog") && !b.closest("details")).map((b) => (b.textContent ?? "").trim()));
      expect(principales, `${quien}: un solo botón principal`).toEqual(["Calcular con los archivos de Inventarios"]);
      const fila = p.locator('main [data-panel-abre="auxiliar"]');
      expect(await fila.count(), `${quien}: la fila del auxiliar`).toBe(1);
      expect(await fila.evaluate(toquesHasta)).toBe(0);
      const t = await textoDe(fila);
      expect(t).toContain("Auxiliar por cuenta de World Office");
      expect(t, hay ? "«Cargar otro»" : "«Cargar»").toMatch(hay ? /Cargar otro$/ : /Cargar$/);
      expect(await antes(boton, fila), "después del botón principal").toBe(true);
      const hoja = p.locator(panel("auxiliar"));
      expect(await hoja.count(), "su panel").toBe(1);
      expect(await abierto(hoja)).toBe(false);
      expect(await hoja.locator("form input[name='archivo'][type='file']").count(), "el archivo").toBe(1);
      expect(await hoja.locator("form button[type='submit']", { hasText: "Cargar el auxiliar" }).count(), "«Cargar el auxiliar»").toBe(1);
      expect(await toques(p, `${panel("auxiliar")} form button[type='submit']`), "a un toque").toBe(1);
      expect(await textoDe(hoja), "para qué sirve").toContain("Con él, Impuestos cruza la retención en la fuente");
      expect(await abierto((await html(quien, "/modulos/impuestos?pestana=fuentes&panel=auxiliar")).locator(panel("auxiliar"))), "?panel=auxiliar").toBe(true);
    }
  }, PRUEBA);

  it("R58 · Impuestos 3 · Necesita atención: «Agregar ese valor en Parámetros», en el panel del caso", async (contexto) => {
    const casos = await sql<{ id: string; parametro: string }[]>`
      select id::text, detalle->>'parametro' as parametro from excepciones
      where empresa_id = ${EMPRESA} and modulo = 'impuestos' and estado = 'abierta' and motivo in ('municipio_sin_tarifa', 'parametro_sin_vigencia')
        and coalesce(detalle->>'parametro', '') ~ '^[a-z0-9_.]{3,60}$'
      order by creada_en`;
    if (casos.length === 0) {
      contexto.skip("Ningún caso abierto de Impuestos pide un valor de Parámetros (municipio sin tarifa o parámetro sin vigencia) en esta base.");
      return;
    }
    for (const quien of [HERNAN, CECILIA]) {
      const p = await html(quien, "/modulos/impuestos?pestana=atencion");
      for (const x of casos) {
        const enlace = p.locator(`${panel(`caso-${x.id}`)} a`, { hasText: "Agregar ese valor en Parámetros" });
        expect(await enlace.count(), `${quien}: el caso ${x.id}`).toBe(1);
        expect(await enlace.getAttribute("href")).toBe(`/parametros?clave=${x.parametro}`);
        expect(await enlace.evaluate(toquesHasta), "a un toque").toBe(1);
        expect(await p.locator(`main [data-panel-abre="caso-${x.id}"]`).evaluate(toquesHasta), "la fila del caso, a la vista").toBe(0);
      }
    }
  }, PRUEBA);

  // ---------- El aviso, a la vista; la auxiliar sin Nómina ----------

  it("R58 · «Cálculo sin validar por un contador», a la vista en 390 px sin tocar ni desplazar, en las dos pantallas y sus pestañas (contador y dueña)", async () => {
    const rutas = [
      ...["fuentes", "revisar", "atencion"].map((x) => `/modulos/nomina?pestana=${x}`),
      ...["fuentes", "revisar", "atencion", "empresa"].map((x) => `/modulos/impuestos?pestana=${x}`),
    ];
    for (const quien of [HERNAN, CECILIA]) {
      const p = await como(quien, TELEFONO);
      for (const ruta of rutas) {
        await ir(p, ruta);
        const franja = p.locator('main [data-franja="sin-validar"]');
        expect(await franja.count(), `${quien} ${ruta}: la franja`).toBe(1);
        expect(await textoDe(franja.locator("b")), `${quien} ${ruta}: el aviso`).toBe(AVISO);
        expect(await franja.evaluate(toquesHasta), `${quien} ${ruta}: sin abrir nada`).toBe(0);
        const caja = await franja.evaluate((f) => { const r = f.getBoundingClientRect(); return { arriba: r.top, abajo: r.bottom, alto: window.innerHeight, y: window.scrollY, visible: getComputedStyle(f).visibility !== "hidden" && r.height > 0 }; });
        expect(caja.y, `${quien} ${ruta}: sin desplazar`).toBe(0);
        expect(caja.visible, `${quien} ${ruta}: visible`).toBe(true);
        expect(caja.arriba, `${quien} ${ruta}: dentro de la pantalla`).toBeGreaterThanOrEqual(0);
        expect(caja.abajo, `${quien} ${ruta}: dentro de la pantalla (${caja.abajo} de ${caja.alto} px)`).toBeLessThanOrEqual(caja.alto);
      }
    }
  }, PRUEBA);

  it("R58 · como auxiliar (Natalia), Nómina no se abre", async () => {
    for (const ruta of ["/modulos/nomina", "/modulos/nomina?pestana=fuentes", "/modulos/nomina?pestana=revisar"]) {
      const { html: h } = await nav(NATALIA).pedir(ruta);
      const t = await textoDe((await html(NATALIA, ruta)).locator("main"));
      expect(t, `${ruta}: niega`).toContain(`No tienes acceso a esta parte. Pídeselo a ${CECILIA}.`);
      expect(t, `${ruta}: nada de la nómina`).not.toContain("Por sede");
      expect(t).not.toContain("Novedades de las sedes");
      expect(h).not.toContain('data-franja="sin-validar"');
    }
  }, PRUEBA);

  // ---------- Con JavaScript: axe y desborde ----------

  it.each([TELEFONO, ESCRITORIO])("R58 · axe en 0 a $width px con un bloque de Impuestos de la empresa abierto y con el panel de una novedad abierto", async (vista) => {
    const p = await como(HERNAN, vista);
    await ir(p, "/modulos/impuestos?pestana=empresa");
    const bloque = p.locator('main section[data-bloque="retencion"] > details:first-child');
    await bloque.locator(":scope > summary").click();
    await expect.poll(() => bloque.evaluate((d) => (d as HTMLDetailsElement).open), { timeout: 10_000 }).toBe(true);
    await revisarAxe(p, "Impuestos de la empresa, «Retención en la fuente» abierto");
    const novedades = await novedadesDelContador();
    const n = novedades.find((x) => SIN_DECIDIR.has(x.estado)) ?? novedades[0];
    if (!n) {
      console.warn("Sin novedades: axe no mira su panel.");
      return;
    }
    await ir(p, rutaNomina("fuentes", `&panel=novedad-${n.id}`));
    await expect.poll(() => abierto(p.locator(panel(`novedad-${n.id}`))), { timeout: 30_000 }).toBe(true);
    await revisarAxe(p, "Nómina, el panel de una novedad");
    await ir(p, rutaNomina("fuentes", "&panel=seguridad-social"));
    await expect.poll(() => abierto(p.locator(panel("seguridad-social"))), { timeout: 30_000 }).toBe(true);
    await revisarAxe(p, "Nómina, el panel de Seguridad social");
  }, PRUEBA);

  it("R58 · sin desborde a 320 px: Nómina con un panel abierto e Impuestos de la empresa con cada bloque abierto", async () => {
    const d = await como(HERNAN, ESTRECHO);
    await ir(d, rutaNomina());
    expect.soft(await desborda(d), `Nómina, sin panel: ${await quienSeSale(d)}`).toBe(false);
    const novedades = await novedadesDelContador();
    const n = novedades.find((x) => SIN_DECIDIR.has(x.estado)) ?? novedades[0];
    for (const clave of [...(n ? [`novedad-${n.id}`] : []), "seguridad-social"]) {
      await ir(d, rutaNomina("fuentes", `&panel=${clave}`));
      const hoja = d.locator(panel(clave));
      await expect.poll(() => abierto(hoja), { timeout: 30_000 }).toBe(true);
      expect(await desborda(d), `Nómina con ${clave} abierto: ${await quienSeSale(d)}`).toBe(false);
      expect(await hoja.evaluate((x) => x.getBoundingClientRect().width), `${clave}: el panel cabe`).toBeLessThanOrEqual(ESTRECHO.width);
    }
    await ir(d, "/modulos/impuestos?pestana=empresa");
    expect.soft(await desborda(d), `Impuestos de la empresa, plegado: ${await quienSeSale(d)}`).toBe(false);
    for (const id of ["retencion", "reteica", "ventas", "diferencias"]) {
      const det = d.locator(`main section[data-bloque="${id}"] > details:first-child`);
      await det.locator(":scope > summary").click();
      await expect.poll(() => det.evaluate((x) => (x as HTMLDetailsElement).open), { timeout: 10_000 }).toBe(true);
      expect(await desborda(d), `Impuestos de la empresa con «${id}» abierto: ${await quienSeSale(d)}`).toBe(false);
      await det.locator(":scope > summary").click();
    }
  }, PRUEBA);

  // ---------- Las tres acciones de una novedad, desde su panel (escriben y se deshacen) ----------

  type Fila = { estado: string; pregunta: string | null; respuesta: string | null; revisada_por: string | null; revisada_en: Date | null; todo: string };
  const leerFila = async (id: string): Promise<Fila | undefined> =>
    (await sql<Fila[]>`select estado, pregunta, respuesta, revisada_por::text, revisada_en, to_jsonb(n)::text as todo from novedades_nomina n where id = ${id}`)[0];

  // Hace `accion` sobre la novedad y, pase lo que pase, la deja como estaba (la fila y la bitácora).
  async function conLaNovedad(n: Novedad, accion: () => Promise<void>): Promise<void> {
    const guardada = await leerFila(n.id);
    if (!guardada) throw new Error(`La novedad ${n.id} ya no está`);
    const [marca] = await sql<{ ahora: Date }[]>`select now() as ahora`;
    const ahora = marca?.ahora ?? new Date();
    try {
      await accion();
    } finally {
      await sql`update novedades_nomina set estado = ${guardada.estado}, pregunta = ${guardada.pregunta}, respuesta = ${guardada.respuesta},
        revisada_por = ${guardada.revisada_por}::uuid, revisada_en = ${guardada.revisada_en} where id = ${n.id}`;
      await sql`delete from bitacora where empresa_id = ${EMPRESA} and entidad = 'novedades_nomina' and entidad_id = ${n.id} and creado_en >= ${ahora}`;
      const despues = await leerFila(n.id);
      expect(despues?.todo, "la novedad quedó como estaba").toBe(guardada.todo);
    }
  }

  async function abrirLaNovedad(n: Novedad): Promise<{ p: Page; hoja: Locator }> {
    const p = await como(HERNAN, ESCRITORIO);
    await ir(p, rutaNomina());
    await p.locator(`main button[data-panel-abre="novedad-${n.id}"]`).click();
    const hoja = p.locator(panel(`novedad-${n.id}`));
    await expect.poll(() => abierto(hoja), { timeout: 30_000 }).toBe(true);
    return { p, hoja };
  }

  async function despuesDeOprimir(p: Page, inicio: string): Promise<void> {
    await p.waitForURL((u) => u.pathname === "/modulos/nomina" && u.searchParams.has("aviso"), { timeout: NAVEGACION });
    await esperarContenido(p);
    const aviso = new URL(p.url()).searchParams.get("aviso") ?? "";
    expect(aviso, "el aviso de la dirección").toMatch(new RegExp(`^${inicio}`));
    expect(await p.getByText(new RegExp(`^${inicio}`)).count(), "el aviso, en pantalla").toBeGreaterThanOrEqual(1);
  }

  const porDecidir = async (): Promise<Novedad | undefined> => {
    const lista = (await novedadesDelContador()).filter((n) => SIN_DECIDIR.has(n.estado));
    return lista.find((n) => n.estado === "reportada" && !n.respuesta) ?? lista[0];
  };

  it.for([
    { accion: "Incluir", inicio: "Incluiste la novedad", estado: "incluida" },
    { accion: "Descartar", inicio: "Descartaste la novedad", estado: "descartada" },
  ])("R58 · Novedad · «$accion», desde su panel: vuelve a Nómina con «$inicio…» y la novedad ya no está por decidir (se deshace)", { timeout: PRUEBA }, async ({ accion, inicio, estado }, contexto) => {
    const n = await porDecidir();
    if (!n) {
      contexto.skip("Ninguna novedad por decidir en esta base: corre `pnpm demo`.");
      return;
    }
    await conLaNovedad(n, async () => {
      const { p, hoja } = await abrirLaNovedad(n);
      const boton = hoja.locator("footer button[type='submit']", { hasText: new RegExp(`^${accion}$`) });
      expect(await boton.count(), `«${accion}», en el pie del panel`).toBe(1);
      await boton.click();
      await despuesDeOprimir(p, inicio);
      const fila = await leerFila(n.id);
      expect(fila?.estado, "en la base").toBe(estado);
      expect(SIN_DECIDIR.has(fila?.estado ?? ""), "ya no está por decidir").toBe(false);
      // En pantalla: o ya no se lista (no es del mes que se mira) o su panel ya no ofrece las acciones.
      expect(await p.locator(`${panel(`novedad-${n.id}`)} footer button[type='submit']`).count(), "sin acciones").toBe(0);
    });
  });

  it("R58 · Novedad · «Preguntarle a la sede», desde su panel: vuelve con «Le preguntaste a la sede…» y la novedad queda con la pregunta (se deshace)", async (contexto) => {
    const n = await porDecidir();
    if (!n) {
      contexto.skip("Ninguna novedad por decidir en esta base: corre `pnpm demo`.");
      return;
    }
    const pregunta = "Prueba A234: ¿fue en la jornada nocturna?";
    await conLaNovedad(n, async () => {
      const { p, hoja } = await abrirLaNovedad(n);
      await hoja.locator("details > summary", { hasText: "Preguntarle a la sede" }).click();
      await hoja.locator("textarea[name='pregunta']").fill(pregunta);
      await hoja.locator("button[type='submit']", { hasText: "Mandarle la pregunta" }).click();
      await despuesDeOprimir(p, "Le preguntaste a la sede");
      const fila = await leerFila(n.id);
      expect(fila?.estado, "en la base").toBe("con_pregunta");
      expect(fila?.pregunta).toBe(pregunta);
      // Sigue en la lista (sin decidir), ahora con la pregunta en su panel.
      const otra = p.locator(panel(`novedad-${n.id}`));
      expect(await otra.count(), "sigue en la lista").toBe(1);
      expect(enUnaLinea(await otra.textContent()), "la pregunta, en el panel").toContain(`«${pregunta}»`);
    });
  }, PRUEBA);
});
