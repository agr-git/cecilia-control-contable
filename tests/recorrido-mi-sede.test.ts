// R17: «Mi sede» del colaborador de sede, en un navegador de verdad (Playwright con Chromium), en el teléfono
// (390×844). Cubre: el inicio de Luz Dary (lo devuelto arriba con el nombre de Natalia y su motivo, lo atrasado, el
// archivo con error si lo hay, lo de hoy y al final lo que tiene plazo) y el número de «Te falta hoy» de las tres
// sedes contra te_falta_hoy() (la caja cuenta como una fila; lo que tiene plazo no cuenta); completar lo devuelto y
// que desaparezca, con «Lo tiene Natalia» en «Lo que mandaste hace poco»; cuadrar la caja de varios días en una
// pantalla, a ciegas (sin guardar); Brayan responde una pregunta del contador, abre «Llegó distinto» si tiene una
// compra por confirmar, sube un recibo en tres preguntas en menos de un minuto (cronometrado) y reporta tres horas
// extra de un empleado de Cable sin ver salarios; el contador la ve, le pregunta y Brayan responde en la misma fila;
// «Lo que cargaste», el menú del colaborador, cada tarea diaria a dos toques o menos, un solo botón primario por
// pantalla, y axe (WCAG 2.2 AA, sin violaciones serias ni críticas) y sin desborde en 390 y 320 px.
// Sirve con la base sembrada (`pnpm sembrar`, octubre de 2026) o con la del demo (`pnpm demo`). Como la sembrada no
// trae traspasos, preguntas ni novedades, al empezar los crea con las funciones de la base y la sesión de cada
// persona; al terminar borra lo que creó (traspasos, novedades, comentarios, soportes y la bitácora de después del
// inicio). Lo que solo existe en el demo (las cajas del 28 de octubre al 9 de noviembre, Yuliana con una sola tarea)
// se compara con lo que la base devuelve. No guarda conteos de caja ni lo que llegó.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/recorrido-mi-sede.test.ts
// Sin URL_APP (o sin ENTORNO=pruebas) queda saltada.
import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargarSoporteDeSede } from "../lib/soportes/servicio";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { limpiarDesde } from "./_limpieza";
import { URL_APP } from "./_navegador";
import { HOY } from "./_sobre-el-demo";
import { EMPRESA, entrar, idDe, rpc, sedeDe } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const TELEFONO = { width: 390, height: 844 };
const ESTRECHO = { width: 320, height: 720 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

type Colaborador = "circunvalar" | "cable" | "centro";
const QUIEN: Record<Colaborador | "contador", string> = {
  circunvalar: "Luz Dary Henao",
  cable: "Brayan Giraldo",
  centro: "Yuliana Cardona",
  contador: "Hernán Ospina",
};
const SEDE: Record<Colaborador, "Circunvalar" | "Cable" | "Centro"> = { circunvalar: "Circunvalar", cable: "Cable", centro: "Centro" };

const PORQUE_DEVUELTO = "Natalia Restrepo, la auxiliar contable: «No se ve el valor en la foto».";
const CONCEPTO_DEVUELTO = `Gaseosas para el turno · prueba R17 ${randomUUID().slice(0, 8)}`;
const PREGUNTA = `¿La factura de esta compra llegó con el sello de recibido? (prueba R17 ${randomUUID().slice(0, 8)})`;
const PREGUNTA_NOVEDAD = "¿Fueron tres horas completas o dos y media?";
const TIPOS_DE_NOVEDAD = ["Horas extra", "Recargo nocturno", "Recargo dominical o festivo", "Incapacidad", "Ausencia o permiso", "Vacaciones"];

type Fila = { tipo: string; objeto: string; objeto_id: string | null; fecha: string | null; detalle: Record<string, unknown> };

// ---------------------------------------------------------------------------------------------------------------
// Utilidades del navegador (las de tests/recorrido-inicio-duena.test.ts)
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

const textoDe = (pagina: Page): Promise<string> => pagina.locator("main").innerText();

const sinDesborde = (pagina: Page): Promise<boolean> =>
  pagina.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

// axe con las reglas de WCAG 2.2 AA, como scripts/capturas.ts. Falla solo con violaciones serias o críticas.
async function sinViolacionesSerias(pagina: Page, donde: string): Promise<void> {
  const axe = await new AxeBuilder({ page: pagina }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  // [S] (R61, D189): el campo que en ese momento queda bajo «Guardar» fijo (la barra de la maqueta, [data-barra-fija])
  // no cuenta para target-size: al deslizar o al enfocarlo sale entero (A240 lo comprueba). Cualquier otro, sí.
  const bajoLaBarra = async (selector: string): Promise<boolean> =>
    pagina.evaluate((s) => {
      const e = document.querySelector(s);
      const b = [...document.querySelectorAll("[data-barra-fija]")].find((x) => x.checkVisibility());
      if (!e || !b) return false;
      const r1 = e.getBoundingClientRect();
      const r2 = b.getBoundingClientRect();
      return r1.top < r2.bottom && r2.top < r1.bottom;
    }, selector);
  const serias: string[] = [];
  for (const v of axe.violations.filter((x) => x.impact === "serious" || x.impact === "critical")) {
    const nodos = v.id === "target-size" ? (await Promise.all(v.nodes.map(async (n) => ((await bajoLaBarra(String(n.target[0] ?? ""))) ? null : n)))).filter((n) => n !== null) : v.nodes;
    if (nodos.length > 0) serias.push(`${v.id} (${nodos.length})`);
  }
  expect(serias, `axe en ${donde}`).toEqual([]);
}

// Sin desborde de lado en 390 y en 320 px; deja la vista como estaba.
async function sinDesbordeEnTelefono(pagina: Page, donde: string): Promise<void> {
  const antes = pagina.viewportSize() ?? TELEFONO;
  await pagina.setViewportSize(TELEFONO);
  await pagina.waitForTimeout(300);
  expect(await sinDesborde(pagina), `${donde} en 390 px`).toBe(true);
  await pagina.setViewportSize(ESTRECHO);
  await pagina.waitForTimeout(300);
  expect(await sinDesborde(pagina), `${donde} en 320 px`).toBe(true);
  await pagina.setViewportSize(antes);
  await pagina.waitForTimeout(300);
}

// Un solo botón primario por pantalla: la página marca el suyo con data-primario.
async function unSoloPrimario(pagina: Page, donde: string): Promise<void> {
  // R21: con cacheComponents, Next deja la pantalla anterior oculta en el DOM (<Activity>): se cuentan los visibles.
  expect(await pagina.locator("main [data-primario]:visible").count(), `botones primarios en ${donde}`).toBeLessThanOrEqual(1);
}

// ---------------------------------------------------------------------------------------------------------------
// Mi sede, por sus secciones
// ---------------------------------------------------------------------------------------------------------------

const teFalta = (pagina: Page): Locator => pagina.locator('section[aria-labelledby="te-falta"]');
const tareas = (pagina: Page): Locator => teFalta(pagina).locator("ul").first().locator(":scope > li");
const mandaste = (pagina: Page): Locator => pagina.locator('section[aria-labelledby="mandaste"]');
// R61: «Con plazo», «Lo que te toca pedir esta semana» y «Lo que mandaste hace poco» van plegados (<details>): se abren
// con un toque antes de leerlos (innerText no lee lo cerrado).
const conPlazo = (pagina: Page): Locator => pagina.locator('details[data-plegable="con-plazo"]');
async function abrirPlegable(plegable: Locator): Promise<Locator> {
  const d = (await plegable.evaluate((e) => e.tagName)) === "DETAILS" ? plegable : plegable.locator("details").first();
  if (!(await d.evaluate((e) => (e as HTMLDetailsElement).open))) await d.locator(":scope > summary").click();
  return d;
}

// La urgencia de una fila por su estado: 0 lo devuelto, 1 lo atrasado, 2 lo de hoy, 3 lo que tiene plazo.
function urgenciaDe(texto: string): number {
  if (texto.includes("Te lo devolvieron")) return 0;
  if (/Atrasado \d+ días?|Con error/.test(texto)) return 1;
  if (/Plazo \d{1,2} [a-zé]+\./.test(texto)) return 3;
  return 2;
}

async function titulosDe(pagina: Page): Promise<string[]> {
  const filas = tareas(pagina);
  const titulos: string[] = [];
  for (let i = 0; i < (await filas.count()); i += 1) titulos.push((await filas.nth(i).locator("strong").first().innerText()).trim());
  return titulos;
}

async function numeroEnPantalla(pagina: Page): Promise<number> {
  const encabezado = (await pagina.locator("h2#te-falta").innerText()).replace(/\s+/g, " ").trim();
  if (encabezado === "No te falta nada hoy") return 0;
  const n = /^Te falta hoy\s*:?\s*(\d+)$/.exec(encabezado)?.[1]; // R21: el número lleva «: » solo para el lector de pantalla
  expect(n, `encabezado «${encabezado}»`).toBeDefined();
  return Number(n);
}

// Lo que te_falta_hoy() le da a la persona, con la caja de varios días contada como UNA fila.
const contadas = (filas: readonly Fila[]): number =>
  filas.filter((f) => f.tipo !== "caja_sin_cuadrar").length + (filas.some((f) => f.tipo === "caja_sin_cuadrar") ? 1 : 0);

// PNG de 1×1 generado en memoria, distinto en cada corrida (lleva un texto al azar) para no chocar con la huella.
function pngPequeno(): Buffer {
  const tabla = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (datos: Buffer): number => {
    let c = 0xffffffff;
    for (const b of datos) c = (tabla[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const trozo = (tipo: string, datos: Buffer): Buffer => {
    const largo = Buffer.alloc(4);
    largo.writeUInt32BE(datos.length);
    const cuerpo = Buffer.concat([Buffer.from(tipo, "ascii"), datos]);
    const suma = Buffer.alloc(4);
    suma.writeUInt32BE(crc(cuerpo));
    return Buffer.concat([largo, cuerpo, suma]);
  };
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(1, 0);
  cabecera.writeUInt32BE(1, 4);
  cabecera[8] = 8; // bits por canal
  cabecera[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo("IHDR", cabecera),
    trozo("tEXt", Buffer.from(`Comment\0prueba R17 ${randomUUID()}`, "latin1")),
    trozo("IDAT", deflateSync(Buffer.from([0, 200, 180, 160]))),
    trozo("IEND", Buffer.alloc(0)),
  ]);
}

describe.skipIf(!activa)("recorrido de Mi sede del colaborador, en el teléfono (R17)", () => {
  let navegador: Browser;
  let sql: Base;
  let inicio = "";
  let esDemo = false;
  const contextos: BrowserContext[] = [];
  const sesiones = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  const llegadas = new Map<string, string>();

  // Lo que prepara beforeAll (vacío si no se pudo, y el caso se salta diciendo por qué).
  let devuelto = "";
  let sinDevuelto = "";
  let documentoPregunta = "";
  let comentarioPregunta = "";
  let sinPregunta = "";

  async function como(persona: Colaborador | "contador"): Promise<Page> {
    if (!sesiones.has(persona)) {
      const c = await navegador.newContext({ viewport: TELEFONO, locale: "es-CO" });
      contextos.push(c);
      const p = await c.newPage();
      await ir(p, "/ingreso");
      await p.getByLabel("Correo").fill(correoDe(QUIEN[persona]));
      await p.getByLabel("Contraseña", { exact: true }).fill(contrasenaDePrueba());
      await p.getByRole("button", { name: "Ingresar", exact: true }).click();
      await p.waitForURL((url) => !url.pathname.startsWith("/ingreso"), { timeout: NAVEGACION });
      await esperarContenido(p);
      llegadas.set(persona, new URL(p.url()).pathname);
      sesiones.set(persona, await c.storageState());
      await c.close();
    }
    const contexto = await navegador.newContext({ viewport: TELEFONO, locale: "es-CO", storageState: sesiones.get(persona) });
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

  const teFaltaHoy = async (persona: Colaborador): Promise<Fila[]> => rpc<Fila[]>(await entrar(persona), "te_falta_hoy", { p_hoy: HOY });

  // El número de la pantalla: lo de te_falta_hoy() más los archivos esperados que ya vencieron (esos no vienen de
  // te_falta_hoy(): salen de los archivos que la sede debe cargar en el mes y se cargan con «Cargarlo»; R34: el conteo de inventario, con «Contar»).
  async function comprobarNumero(p: Page, persona: Colaborador): Promise<void> {
    const filas = await teFaltaHoy(persona);
    const n = await numeroEnPantalla(p);
    const filasEnPantalla = tareas(p);
    let atrasadosPorCargar = 0;
    let conPlazo = 0;
    for (let i = 0; i < (await filasEnPantalla.count()); i += 1) {
      const fila = filasEnPantalla.nth(i);
      const texto = await fila.innerText();
      if (urgenciaDe(texto) === 3) conPlazo += 1;
      else if (/Atrasado/.test(texto) && (await fila.getByRole("link", { name: /^(Cargarlo(?! otra vez)|Contar$)/ }).count()) > 0) atrasadosPorCargar += 1;
    }
    expect(n, `«Te falta hoy» de ${persona} contra te_falta_hoy()`).toBe(contadas(filas) + atrasadosPorCargar);
    expect(await filasEnPantalla.count(), "una fila por tarea, y las de plazo sin contar").toBe(n + conPlazo);
    // Nunca «No te falta nada» con un archivo con error.
    if (filas.some((f) => f.tipo === "archivo_con_error")) expect(n).toBeGreaterThan(0);
  }

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    const [ahora] = await sql<{ t: string }[]>`select now()::text as t`;
    inicio = ahora?.t ?? "";
    // La base del demo trae los catorce meses; la sembrada, solo octubre de 2026.
    const [viejo] = await sql<{ n: number }[]>`select count(*)::int as n from periodos where empresa_id = ${EMPRESA} and mes < '2026-10'`;
    esDemo = (viejo?.n ?? 0) > 0;

    // Un recibo de caja menor de Luz Dary, sin a quién ni cuánto, que Natalia le devuelve: «No se ve el valor en la foto».
    const luz = await entrar("circunvalar");
    const r = await cargarSoporteDeSede(luz, {
      sede: sedeDe("Circunvalar"), modelo: null,
      datos: { fecha: "2026-11-09", concepto: CONCEPTO_DEVUELTO, caja_menor: true },
      imagenes: [{ mime: "image/png", base64: pngPequeno().toString("base64") }],
    });
    if (!r.ok) sinDevuelto = `No se pudo cargar el recibo de Luz Dary: ${r.mensaje}`;
    else {
      const natalia = await entrar("auxiliar");
      await rpc<string>(natalia, "traspaso_devolver_a_la_sede", { p_objeto: "soporte", p_id: r.id, p_motivo: "valor_ilegible", p_nota: "" });
      devuelto = r.id;
    }

    // Hernán le pregunta a Brayan en una compra de Cable.
    const [compra] = await sql<{ id: string }[]>`
      select id::text as id from documentos
      where empresa_id = ${EMPRESA} and sede_id = ${sedeDe("Cable")} and modulo = 'compras' and estado not in ('descartado', 'reversado')
      order by fecha desc, creado_en desc limit 1`;
    if (!compra) sinPregunta = "No hay una compra de Cable en la base donde preguntarle a Brayan.";
    else {
      const hernan = await entrar("contador");
      const { data, error } = await hernan
        .from("comentarios")
        .insert({ empresa_id: EMPRESA, documento_id: compra.id, autor: idDe("contador"), para: idDe("cable"), texto: PREGUNTA })
        .select("id")
        .single();
      if (error || !data) sinPregunta = `El contador no pudo preguntarle a Brayan en la compra (${error?.code ?? "sin fila"}).`;
      else {
        documentoPregunta = compra.id;
        comentarioPregunta = String((data as { id: string }).id);
      }
    }
  }, 180_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    if (!sql || !inicio) return;
    try {
      const desde = sql`${inicio}::timestamptz`;
      await sql`delete from traspasos where empresa_id = ${EMPRESA} and creado_en >= ${desde}`;
      await sql`delete from novedades_nomina where empresa_id = ${EMPRESA} and reportada_en >= ${desde}`;
      await sql`delete from comentarios where empresa_id = ${EMPRESA} and creado_en >= ${desde}`;
      await sql`delete from soportes where empresa_id = ${EMPRESA} and cargado_en >= ${desde}`;
      if (esDemo) {
        // Sobre el demo no se llama limpiarDesde: devuelve las fuentes a «pendiente» y los recibos a la siembra, y
        // eso deshace el demo. Se borra solo lo que esta prueba pudo dejar.
        await sql`delete from fuentes where empresa_id = ${EMPRESA} and cargada_en >= ${desde}`;
        await sql`delete from arqueos_caja where empresa_id = ${EMPRESA} and registrado_en >= ${desde}`;
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and creado_en >= ${desde}
                    and quien in ${sql([idDe("circunvalar"), idDe("cable"), idDe("centro"), idDe("auxiliar"), idDe("contador")])}`;
      } else {
        await limpiarDesde(sql, EMPRESA, inicio);
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 180_000);

  // -------------------------------------------------------------------------------------------------------------
  // Luz Dary (Circunvalar)
  // -------------------------------------------------------------------------------------------------------------

  it(
    "Luz Dary entra y llega a /mi-sede: saludo, sede, «Subir…», lo devuelto primero con el nombre de Natalia, el orden de urgencia y el número",
    async () => {
      const p = await como("circunvalar");
      expect(llegadas.get("circunvalar"), "el colaborador llega a Mi sede").toBe("/mi-sede");
      await ir(p, "/mi-sede");
      expect((await p.getByRole("heading", { level: 1 }).first().innerText()).trim()).toMatch(/^Hola, /);
      const texto = await textoDe(p);
      expect(texto).toContain("Sede Circunvalar");
      // R61: la fecha corta («Sede Circunvalar · 10 de noviembre»), sin «hoy es»; el estado del mes, en el «?» del saludo.
      expect(texto).toMatch(/Sede Circunvalar · \d+ de [a-z]+/);
      const ayudaDelSaludo = p.locator("main details:has(summary[aria-label=\"Qué es esto: Mi sede\"])");
      await ayudaDelSaludo.locator("summary").click();
      expect(await ayudaDelSaludo.innerText(), "la línea del estado del mes de la sede, en el «?»").toContain("Octubre");
      await p.keyboard.press("Escape");
      expect(await p.getByRole("link", { name: "Subir un recibo o una factura en papel" }).first().getAttribute("href")).toBe("/mi-sede/subir");
      await unSoloPrimario(p, "/mi-sede de Luz Dary");

      // Orden: lo devuelto, lo atrasado, lo de hoy y al final lo que tiene plazo.
      const filas = tareas(p);
      const urgencias: number[] = [];
      for (let i = 0; i < (await filas.count()); i += 1) urgencias.push(urgenciaDe(await filas.nth(i).innerText()));
      expect(urgencias, "en orden de urgencia").toEqual([...urgencias].sort((a, b) => a - b));
      const titulos = await titulosDe(p);

      if (devuelto) {
        expect(titulos[0], "lo devuelto primero").toBe("Te devolvieron un recibo");
        // R21: el demo ya trae otro recibo devuelto a Luz Dary; el de la prueba se reconoce por su enlace.
        const primera = filas.filter({ has: p.locator(`a[href="/mi-sede/subir?devuelto=${devuelto}"]`) }).first();
        expect((await primera.locator("p").first().innerText()).trim().startsWith(PORQUE_DEVUELTO), "el porqué con quién y el motivo").toBe(true);
        expect(await primera.innerText()).toContain("Te lo devolvieron");
      }

      // Lo atrasado: la caja (una sola fila por todos los días) y el archivo con error, en rojo con qué hacer.
      const falta = await teFaltaHoy("circunvalar");
      const cajas = falta.filter((f) => f.tipo === "caja_sin_cuadrar");
      if (cajas.length > 0) {
        const caja = filas.filter({ has: p.locator("strong", { hasText: /^Cuadrar la caja / }) });
        expect(await caja.count(), "la caja en una sola fila").toBe(1);
        expect(await caja.locator("strong").first().innerText()).toMatch(cajas.length > 1 ? new RegExp(`^Cuadrar la caja de ${cajas.length} días$`) : /^Cuadrar la caja (de ayer|del .+)$/);
        expect(await caja.getByRole("link", { name: /^Cuadrar/ }).getAttribute("href")).toBe("/mi-sede/caja");
        if (cajas.length > 1) expect(await caja.innerText()).toMatch(/Atrasado \d+ días?/);
      }
      for (const error of falta.filter((f) => f.tipo === "archivo_con_error")) {
        const nombre = String(error.detalle.nombre ?? "");
        const fila = filas.filter({ hasText: `El archivo «${nombre}» tiene un error` });
        expect(await fila.count(), `el archivo con error «${nombre}»`).toBe(1);
        expect(await fila.innerText()).toContain("Con error");
        expect(await fila.getByRole("link", { name: /^Cargarlo otra vez\b/ }).count()).toBe(1);
      }

      // R61: lo que tiene plazo (las novedades de nómina de noviembre) sale de «Te falta hoy» y va plegado en «Con plazo».
      expect(await filas.filter({ hasText: "Novedades de nómina de noviembre" }).count(), "las novedades no están en «Te falta hoy»").toBe(0);
      expect(urgencias, "en «Te falta hoy» no queda nada con plazo").not.toContain(3);
      expect(await conPlazo(p).locator("summary").innerText()).toMatch(/Con plazo[\s\S]*\d+ · (el más cercano, |plazo )25 nov\./);
      await abrirPlegable(conPlazo(p));
      const novedades = conPlazo(p).locator("li", { hasText: "Novedades de nómina de noviembre" });
      expect(await novedades.count()).toBe(1);
      expect(await novedades.innerText()).toContain("Plazo: 25 de noviembre.");
      expect(await novedades.getByRole("link", { name: /^Novedades de nómina de noviembre/ }).getAttribute("href")).toBe("/mi-sede/novedades");
      expect(await novedades.innerText()).toContain("Reportar");

      await comprobarNumero(p, "circunvalar");

      // Lo que mandaste hace poco, con quién lo tiene.
      await expect(p.locator("h2#mandaste").innerText()).resolves.toBe("Lo que mandaste hace poco");
      await abrirPlegable(mandaste(p));
      expect(await mandaste(p).getByRole("link", { name: "Ver todo" }).getAttribute("href")).toBe("/mi-sede/cargaste");
      if (devuelto) expect(await mandaste(p).innerText()).toContain("Te lo devolvió Natalia");
    },
    PRUEBA,
  );

  it(
    // D95 (Alejo, 24/11/2026): ya no es a ciegas del todo: al guardar ve cuánto falta. Antes de contar sigue sin ver
    // las ventas en efectivo (el esperado), para que cuente lo que hay y no lo que espera.
    "Luz Dary abre «Cuadrar»: un campo por día en una sola pantalla, sin las ventas en efectivo antes de contar; no guarda",
    async (contexto) => {
      const cajas = (await teFaltaHoy("circunvalar")).filter((f) => f.tipo === "caja_sin_cuadrar").map((f) => String(f.fecha).slice(0, 10)).sort();
      if (cajas.length === 0) {
        contexto.skip("Luz Dary no tiene cajas por cuadrar en esta base.");
        return;
      }
      const p = await como("circunvalar");
      await ir(p, "/mi-sede/caja");
      const titulo = (await p.getByRole("heading", { level: 1 }).first().innerText()).trim();
      expect(titulo).toMatch(cajas.length > 1 ? new RegExp(`^Cuadrar la caja de ${cajas.length} días$`) : /^Cuadrar la caja (de ayer|del .+)$/);
      const campos = p.locator('main input[name^="contado-"]');
      expect(await campos.count(), "un campo por día").toBe(cajas.length);
      const nombres: string[] = [];
      for (let i = 0; i < (await campos.count()); i += 1) {
        nombres.push((await campos.nth(i).getAttribute("name")) ?? "");
        expect(await campos.nth(i).getAttribute("inputmode")).toBe("decimal");
      }
      expect(nombres.sort()).toEqual(cajas.map((f) => `contado-${f}`));
      // La etiqueta de cada campo es el día en palabras («28 de octubre»).
      const primero = cajas[0] ?? "";
      const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
      const etiqueta = `${Number(primero.slice(8, 10))} de ${MESES[Number(primero.slice(5, 7)) - 1] ?? ""}`;
      expect(await p.getByLabel(etiqueta, { exact: false }).first().getAttribute("name")).toBe(`contado-${primero}`);
      // Sobre el demo: del 28 de octubre al 9 de noviembre, juntos (13 campos).
      if (primero === "2026-10-28" && cajas.at(-1) === "2026-11-09") expect(cajas.length).toBe(13);
      const guardar = cajas.length === 1 ? "Guardar el conteo" : `Guardar los ${cajas.length} días`;
      expect(await p.getByRole("button", { name: guardar, exact: true }).count()).toBe(1);
      expect(await textoDe(p), "el esperado no se ve antes de contar (D95)").not.toContain("Ventas en efectivo");
      await unSoloPrimario(p, "/mi-sede/caja");
      await sinViolacionesSerias(p, "/mi-sede/caja");
      await sinDesbordeEnTelefono(p, "/mi-sede/caja");
    },
    PRUEBA,
  );

  it(
    "Luz Dary completa lo devuelto y se lo manda otra vez a Natalia: la fila desaparece, «Lo tiene Natalia» y el traspaso queda resuelto",
    async (contexto) => {
      if (!devuelto) {
        contexto.skip(sinDevuelto || "No se preparó el recibo devuelto.");
        return;
      }
      const p = await como("circunvalar");
      await ir(p, "/mi-sede");
      await p.locator(`a[href="/mi-sede/subir?devuelto=${devuelto}"]`).first().click(); // R21: el demo trae otro devuelto
      await p.waitForURL((url) => url.pathname === "/mi-sede/subir" && url.searchParams.get("devuelto") === devuelto, { timeout: NAVEGACION });
      await esperarContenido(p);
      expect(await textoDe(p)).toContain("Natalia Restrepo te lo devolvió: «No se ve el valor en la foto».");
      await p.getByLabel("A quién (opcional)").fill("Tienda La Esquina");
      await p.getByLabel("Cuánto (opcional)").fill("12000");
      await unSoloPrimario(p, "/mi-sede/subir?devuelto");
      await p.getByRole("button", { name: "Mandárselo otra vez a Natalia", exact: true }).click();
      await p.waitForURL((url) => url.pathname === "/mi-sede", { timeout: NAVEGACION });
      await esperarContenido(p);

      // R21: el demo trae otro recibo devuelto a Luz Dary; el de la prueba es el que ya no está.
      expect(await p.locator(`a[href="/mi-sede/subir?devuelto=${devuelto}"]`).count(), "lo devuelto ya no está").toBe(0);
      await abrirPlegable(mandaste(p));
      const fila = mandaste(p).locator("li").filter({ hasText: CONCEPTO_DEVUELTO });
      expect(await fila.count()).toBeGreaterThanOrEqual(1);
      expect(await fila.first().innerText()).toContain("Lo tiene Natalia");

      await expect
        .poll(async () => {
          const filas = await sql<{ estado: string }[]>`select estado from traspasos where objeto = 'soporte' and objeto_id = ${devuelto}`;
          return filas.map((t) => t.estado);
        }, { timeout: 15_000 })
        .toEqual(["resuelto"]);
    },
    PRUEBA,
  );

  // -------------------------------------------------------------------------------------------------------------
  // Las tres sedes: el número contra la base
  // -------------------------------------------------------------------------------------------------------------

  it(
    "Brayan y Yuliana: el número de «Te falta hoy» coincide con te_falta_hoy() (en el demo, Yuliana con una sola tarea)",
    async () => {
      for (const persona of ["cable", "centro"] as const) {
        const p = await como(persona);
        await ir(p, "/mi-sede");
        expect(await textoDe(p)).toContain(`Sede ${SEDE[persona]}`);
        await comprobarNumero(p, persona);
        await unSoloPrimario(p, `/mi-sede de ${persona}`);
        if (persona === "centro" && esDemo && contadas(await teFaltaHoy("centro")) === 1) {
          expect(await numeroEnPantalla(p), "Yuliana, una sola tarea").toBeGreaterThanOrEqual(1);
        }
      }
    },
    PRUEBA,
  );

  // -------------------------------------------------------------------------------------------------------------
  // Brayan (Cable)
  // -------------------------------------------------------------------------------------------------------------

  it(
    "toques: desde /mi-sede, «Llegó todo» es un toque (form en la fila), «Cuadrar» → guardar y «Responder» → «Responder» son dos",
    async () => {
      const p = await como("cable");
      await ir(p, "/mi-sede");
      const filas = tareas(p);
      const falta = await teFaltaHoy("cable");

      if (falta.some((f) => f.tipo === "compra_por_confirmar")) {
        const compra = filas.filter({ has: p.locator("strong", { hasText: /^Confirmar lo que llegó de / }) }).first();
        expect(await compra.locator("form").getByRole("button", { name: /^Llegó todo/ }).count(), "«Llegó todo» en un toque").toBe(1);
        expect(await compra.getByRole("link", { name: /^Llegó distinto/ }).getAttribute("href")).toMatch(/^\/mi-sede\/llego\?documento=[0-9a-f-]{36}$/);
      }
      if (falta.some((f) => f.tipo === "caja_sin_cuadrar")) {
        const caja = filas.filter({ has: p.locator("strong", { hasText: /^Cuadrar la caja / }) }).first();
        expect(await caja.getByRole("link", { name: /^Cuadrar/ }).getAttribute("href")).toBe("/mi-sede/caja");
        const destino = await como("cable");
        await ir(destino, "/mi-sede/caja");
        expect(await destino.getByRole("button", { name: /^Guardar (el conteo|los \d+ días)$/ }).count(), "guardar en el segundo toque").toBe(1);
      }
      if (documentoPregunta) {
        const pregunta = filas.filter({ hasText: PREGUNTA }).first();
        const href = await pregunta.getByRole("link", { name: /^Responder/ }).getAttribute("href");
        expect(href).toBe(`/mi-sede/pregunta?documento=${documentoPregunta}&comentario=${comentarioPregunta}`);
        const destino = await como("cable");
        await ir(destino, href ?? "/mi-sede");
        expect(await destino.getByRole("button", { name: /^Responder/ }).count(), "responder en el segundo toque").toBe(1);
      }
    },
    PRUEBA,
  );

  it(
    "Brayan responde la pregunta de Hernán en el mismo documento: «Hernán ya ve tu respuesta.» y la fila desaparece",
    async (contexto) => {
      if (!documentoPregunta) {
        contexto.skip(sinPregunta || "No se preparó la pregunta.");
        return;
      }
      const p = await como("cable");
      await ir(p, "/mi-sede");
      const fila = tareas(p).filter({ hasText: PREGUNTA });
      expect(await fila.count()).toBe(1);
      expect(await fila.locator("strong").first().innerText()).toBe("Hernán te hizo una pregunta");
      expect(await fila.innerText()).toContain("Por responder");
      await fila.getByRole("link", { name: /^Responder/ }).click();
      await p.waitForURL((url) => url.pathname === "/mi-sede/pregunta", { timeout: NAVEGACION });
      await esperarContenido(p);
      await expect(p.getByRole("heading", { level: 1, name: "Hernán te hizo una pregunta" }).isVisible()).resolves.toBe(true);
      expect(await textoDe(p)).toContain(PREGUNTA);
      await unSoloPrimario(p, "/mi-sede/pregunta");
      await sinViolacionesSerias(p, "/mi-sede/pregunta");
      await sinDesbordeEnTelefono(p, "/mi-sede/pregunta");

      await p.getByLabel("Tu respuesta").fill("Sí, llegó con el sello de recibido.");
      await p.getByRole("button", { name: /^Responder/ }).click();
      await p.getByText("Hernán ya ve tu respuesta.").first().waitFor({ timeout: NAVEGACION });

      await ir(p, "/mi-sede");
      expect(await tareas(p).filter({ hasText: PREGUNTA }).count(), "la pregunta respondida ya no está").toBe(0);
    },
    PRUEBA,
  );

  it(
    "«Llegó distinto» abre lo que llegó de la compra por confirmar: un campo por renglón, sin guardar",
    async (contexto) => {
      const compra = (await teFaltaHoy("cable")).find((f) => f.tipo === "compra_por_confirmar");
      if (!compra?.objeto_id) {
        contexto.skip("Brayan no tiene compras por confirmar en esta base.");
        return;
      }
      const p = await como("cable");
      await ir(p, "/mi-sede");
      const fila = tareas(p).filter({ has: p.locator(`a[href="/mi-sede/llego?documento=${compra.objeto_id}"]`) }).first();
      await fila.getByRole("link", { name: /^Llegó distinto/ }).click();
      await p.waitForURL((url) => url.pathname === "/mi-sede/llego" && url.searchParams.get("documento") === compra.objeto_id, { timeout: NAVEGACION });
      await esperarContenido(p);
      expect((await p.getByRole("heading", { level: 1 }).first().innerText()).trim()).toMatch(/^Lo que llegó de /);
      const texto = await textoDe(p);
      expect(texto).toContain("Dice la factura:");
      // R61: la nota va plegada en «Contar qué pasó»; un toque la abre y el campo sigue en el formulario.
      expect(texto).toContain("Contar qué pasó");
      await p.locator("main details summary", { hasText: "Contar qué pasó" }).click();
      expect(await textoDe(p)).toContain("¿Qué pasó? (opcional)");
      expect(await p.getByRole("button", { name: "Guardar lo que llegó", exact: true }).count()).toBe(1);
      await unSoloPrimario(p, "/mi-sede/llego");
    },
    PRUEBA,
  );

  it(
    "Brayan sube la foto de un recibo en tres preguntas, sin a quién ni cuánto, en menos de un minuto; queda por revisar y «Lo tiene» Natalia",
    async () => {
      const p = await como("cable");
      const arranque = Date.now();
      await ir(p, "/mi-sede");
      await p.getByRole("link", { name: "Subir un recibo o una factura en papel" }).first().click();
      await p.waitForURL((url) => url.pathname === "/mi-sede/subir", { timeout: NAVEGACION });
      await esperarContenido(p);

      // Paso 1: la foto.
      await expect(p.getByRole("heading", { level: 1, name: "Tómale una foto al recibo" }).isVisible()).resolves.toBe(true);
      const texto1 = await textoDe(p);
      expect(texto1).toContain("Tomar la foto");
      expect(texto1).toContain("Elegir una foto que ya tengo");
      const camara = p.locator('main input[type="file"][capture]');
      expect(await camara.count()).toBeGreaterThanOrEqual(1);
      expect(await camara.first().getAttribute("capture")).toBe("environment");
      expect(await camara.first().getAttribute("name")).toBe("foto");
      await unSoloPrimario(p, "/mi-sede/subir, paso 1");
      await camara.first().setInputFiles({ name: "recibo.png", mimeType: "image/png", buffer: pngPequeno() });

      // Paso 2: ¿qué es? (pasa solo al elegir la foto).
      await p.locator("legend", { hasText: "¿Qué es?" }).first().waitFor({ timeout: NAVEGACION });
      for (const opcion of ["Factura en papel de un proveedor", "Recibo de caja menor", "No sé"]) {
        expect(await p.getByRole("radio", { name: new RegExp(`^${opcion}`) }).count(), opcion).toBe(1); // R21: la etiqueta trae también su ayuda
      }
      await p.getByRole("radio", { name: /^No sé/ }).check();
      await p.getByRole("button", { name: "Seguir", exact: true }).click();

      // Paso 3: a quién y cuánto, los dos opcionales.
      await p.getByRole("heading", { level: 1, name: "¿A quién le pagaste y cuánto?" }).waitFor({ timeout: NAVEGACION });
      expect(await p.getByLabel("A quién (opcional)").count()).toBe(1);
      expect(await p.getByLabel("Cuánto (opcional)").count()).toBe(1);
      await p.getByRole("button", { name: "Enviar el soporte", exact: true }).click();

      await p.getByText(/Listo\. Lo recibió/).first().waitFor({ timeout: NAVEGACION });
      const segundos = (Date.now() - arranque) / 1000;
      expect(segundos, "subir en menos de un minuto (pregunta 2 del colaborador)").toBeLessThan(60);
      const listo = await textoDe(p);
      expect(listo).toContain("Natalia");
      expect(listo).toContain("Por revisar");
      expect(await p.getByRole("button", { name: "Deshacer" }).count()).toBe(1);
      expect(await p.getByText("Volver a Mi sede").count()).toBeGreaterThanOrEqual(1);

      // Pasan los 5 s de deshacer; en la base, el soporte queda por completar o por decidir.
      await p.waitForTimeout(6_000);
      await expect
        .poll(async () => {
          const [s] = await sql<{ estado: string }[]>`
            select estado from soportes where empresa_id = ${EMPRESA} and cargado_por = ${idDe("cable")} and cargado_en >= ${inicio}::timestamptz
            order by cargado_en desc limit 1`;
          return s?.estado ?? "";
        }, { timeout: 30_000 })
        .toMatch(/^(por_completar|por_decidir)$/);

      await ir(p, "/mi-sede");
      await abrirPlegable(mandaste(p));
      const mandados = await mandaste(p).innerText();
      expect(mandados).toContain("Por revisar");
      expect(mandados).toContain("Lo tiene");
    },
    PRUEBA,
  );

  it(
    "Brayan reporta tres horas extra de un empleado de Cable el 7 de noviembre sin ver salarios; Hernán la ve, pregunta y Brayan responde en la misma fila",
    async () => {
      const brayan = await entrar("cable");
      const empleados = await rpc<{ identificacion: string; nombre: string }[]>(brayan, "empleados_de_mi_sede");
      expect(empleados.length).toBeGreaterThan(0);

      const p = await como("cable");
      await ir(p, "/mi-sede/novedades");
      // R62: el título sin el mes; «Aquí no ves salarios» en su «?», y «No escribas el diagnóstico» junto a «Incapacidad»,
      // cuando se marca.
      await expect(p.getByRole("heading", { level: 1, name: /^Novedades de nómina/ }).isVisible()).resolves.toBe(true);
      const salarios = p.locator('details:has(> summary[aria-label="Qué es esto: Aquí no ves salarios"])');
      expect(await salarios.count()).toBe(1);
      expect(await salarios.textContent()).toContain("Solo cuentas qué pasó: el contador hace la cuenta.");
      await p.getByRole("radio", { name: /^Incapacidad/ }).check();
      expect(await textoDe(p)).toContain("No escribas el diagnóstico: solo los días.");
      await p.getByRole("radio", { name: /^Horas extra/ }).check();
      expect(await textoDe(p)).not.toContain("No escribas el diagnóstico: solo los días.");
      const quien = p.getByLabel("¿Quién?");
      expect(await quien.evaluate((e) => e.tagName)).toBe("SELECT");
      for (const tipo of TIPOS_DE_NOVEDAD) expect(await p.getByRole("radio", { name: new RegExp(`^${tipo}`) }).count(), tipo).toBe(1);
      expect(await p.getByLabel("¿Qué día?").getAttribute("type")).toBe("date");
      // R62: con «Horas extra» marcada, la etiqueta dice horas (nucleo/ayuda-limpia.ts, etiquetaDeCuanto).
      expect(await p.locator('label[for="cuanto"]').innerText()).toBe("¿Cuántas horas?");
      await unSoloPrimario(p, "/mi-sede/novedades");
      await sinViolacionesSerias(p, "/mi-sede/novedades");
      await sinDesbordeEnTelefono(p, "/mi-sede/novedades");

      // El empleado elegido: la primera opción con valor.
      const valores = await quien.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter((v) => v !== ""));
      const empleado = empleados.find((e) => valores.includes(e.identificacion)) ?? empleados[0];
      expect(empleado, "un empleado de Cable en «¿Quién?»").toBeDefined();
      await quien.selectOption(empleado?.identificacion ?? "");
      await p.getByRole("radio", { name: /^Horas extra/ }).check();
      await p.getByRole("radio", { name: /^De día/ }).check(); // R37: la jornada es obligatoria en las horas
      await p.getByLabel("¿Qué día?").fill("2026-11-07");
      await p.locator("#cuanto").fill("3");
      await p.getByRole("button", { name: "Mandársela al contador", exact: true }).click();
      await p.getByText("Le mandaste la novedad a Hernán Ospina, el contador.").first().waitFor({ timeout: NAVEGACION });

      // Sin salarios en la página: ni la palabra, ni «$», ni una cifra de seis o más dígitos que no sea una cédula.
      // R21: menos el aviso que la misma prueba exige arriba («Aquí no ves salarios.»; desde R62, en su «?», cerrado).
      let despues = (await p.locator("body").innerText()).split("Aquí no ves salarios.").join("");
      expect(despues.toLowerCase()).not.toContain("salario");
      expect(despues).not.toContain("$");
      for (const e of empleados) despues = despues.split(e.identificacion).join("");
      expect(despues).not.toMatch(/\d{6,}/);
      expect(despues, "ni un monto con puntos de mil").not.toMatch(/\d{1,3}(\.\d{3}){2,}/);

      // En la base: la novedad, con 180 minutos.
      const [novedad] = await sql<{ id: string; tipo: string; minutos: number; fecha: string; empleado: string }[]>`
        select id::text as id, tipo, minutos, fecha::text as fecha, empleado from novedades_nomina
        where empresa_id = ${EMPRESA} and reportada_por = ${idDe("cable")} and reportada_en >= ${inicio}::timestamptz
        order by reportada_en desc limit 1`;
      expect(novedad).toMatchObject({ tipo: "horas_extra", minutos: 180, fecha: "2026-11-07", empleado: empleado?.identificacion });
      const id = novedad?.id ?? "";

      // Le llega al contador.
      const hernan = await entrar("contador");
      expect((await rpc<Fila[]>(hernan, "te_toca_a_ti")).some((f) => f.tipo === "novedad" && f.objeto_id === id), "en «Te toca a ti» de Hernán").toBe(true);

      // La bitácora no trae quién, su identificación ni qué pasó.
      const bitacora = await sql<{ detalle: unknown }[]>`
        select detalle from bitacora where empresa_id = ${EMPRESA} and accion = 'novedad.reportar' and entidad_id = ${id}`;
      expect(bitacora.length).toBe(1);
      const registro = JSON.stringify(bitacora);
      expect(registro).not.toContain(empleado?.identificacion ?? "-");
      expect(registro).not.toContain(empleado?.nombre ?? "-");
      expect(registro).not.toMatch(/horas_extra|horas extra/i);

      // Hernán pregunta; Brayan responde y queda «Enviada». R62: la pregunta sube como «El contador te preguntó», con
      // «Responder», que abre su panel; la novedad sigue en «Lo que reportaste», plegado.
      await rpc(hernan, "novedad_preguntar", { p_id: id, p_texto: PREGUNTA_NOVEDAD });
      await ir(p, "/mi-sede");
      const tarea = tareas(p).filter({ hasText: "El contador te preguntó por una novedad de nómina" });
      expect(await tarea.count()).toBe(1);
      expect(await tarea.getByRole("link", { name: /^Responder/ }).getAttribute("href")).toBe(`/mi-sede/novedades#novedad-${id}`);

      await ir(p, `/mi-sede/novedades#novedad-${id}`);
      // El ancla de Mi sede es el panel de la pregunta: llega abierto (AbrirPorAncla), con la pregunta.
      const hoja = p.locator(`dialog[id="novedad-${id}"][open]`);
      await hoja.waitFor({ timeout: NAVEGACION });
      expect(await hoja.innerText()).toContain(PREGUNTA_NOVEDAD);
      expect(await p.locator('section[aria-labelledby="te-pregunto"]').innerText()).toContain(PREGUNTA_NOVEDAD);
      await hoja.getByLabel("Tu respuesta").fill("Fueron tres horas completas.");
      await hoja.getByRole("button", { name: /^Responder/ }).click();
      await expect.poll(async () => ((await p.locator(`[id="reportada-${id}"]`).textContent().catch(() => "")) ?? "").includes("Enviada"), { timeout: NAVEGACION }).toBe(true);
      expect(await p.locator(`[id="novedad-${id}"]`).count(), "ya no está en «El contador te preguntó»").toBe(0);
      expect(p.url(), "vuelve a «Lo que reportaste»").toContain("#reportadas");
    },
    PRUEBA,
  );

  // R37: la sede dice la jornada; el festivo lo deduce la plataforma por la fecha; la novedad dice cómo se va a pagar.
  it(
    "R37: Brayan reporta 3 horas extra de noche el festivo del 2 de noviembre y la novedad dice «Se paga como hora extra nocturna en festivo»",
    async () => {
      const brayan = await entrar("cable");
      const empleados = await rpc<{ identificacion: string; nombre: string }[]>(brayan, "empleados_de_mi_sede");
      const p = await como("cable");
      await ir(p, "/mi-sede/novedades");
      const jornada = p.getByRole("group", { name: "¿De día o de noche?" });
      expect(await jornada.getByRole("radio").count()).toBe(2);
      // R62: las horas de cada jornada y lo del festivo, en el «?» de la pregunta.
      expect(await jornada.getByRole("radio", { name: "De día", exact: true }).count()).toBe(1);
      expect(await jornada.getByRole("radio", { name: "De noche", exact: true }).count()).toBe(1);
      const cuando = (await p.locator('details:has(> summary[aria-label="Qué es esto: Cuándo es de día y cuándo de noche"])').textContent()) ?? "";
      expect(cuando).toContain("De día va de 6:00 a. m. a 7:00 p. m., y de noche, de 7:00 p. m. a 6:00 a. m.");
      expect(cuando).not.toContain("..");
      expect(cuando).toContain("Si fue domingo o festivo, la plataforma lo sabe por la fecha.");
      // Sin decir de día o de noche no se manda.
      const quien = p.getByLabel("¿Quién?");
      const valores = await quien.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter((v) => v !== ""));
      const empleado = empleados.find((e) => valores.includes(e.identificacion)) ?? empleados[0];
      await quien.selectOption(empleado?.identificacion ?? "");
      await p.getByRole("radio", { name: /^Horas extra/ }).check();
      await p.getByLabel("¿Qué día?").fill("2026-11-02");
      await p.locator("#cuanto").fill("3");
      await p.getByRole("button", { name: "Mandársela al contador", exact: true }).click();
      await p.getByText("Di si las horas fueron de día o de noche.").first().waitFor({ timeout: NAVEGACION });
      // Con «De noche».
      await p.getByLabel("¿Quién?").selectOption(empleado?.identificacion ?? "");
      await p.getByRole("radio", { name: /^Horas extra/ }).check();
      await p.getByRole("radio", { name: /^De noche/ }).check();
      await p.getByLabel("¿Qué día?").fill("2026-11-02");
      await p.locator("#cuanto").fill("3");
      await p.getByRole("button", { name: "Mandársela al contador", exact: true }).click();
      await p.getByText("Le mandaste la novedad a Hernán Ospina, el contador.").first().waitFor({ timeout: NAVEGACION });

      const [novedad] = await sql<{ id: string; jornada: string; dominical_o_festivo: boolean; minutos: number }[]>`
        select id::text as id, jornada, dominical_o_festivo, minutos from novedades_nomina
        where empresa_id = ${EMPRESA} and reportada_por = ${idDe("cable")} and reportada_en >= ${inicio}::timestamptz and fecha = '2026-11-02'
        order by reportada_en desc limit 1`;
      expect(novedad).toMatchObject({ jornada: "nocturna", dominical_o_festivo: true, minutos: 180 });
      // R62: la novedad, en «Lo que reportaste», plegado (textContent: lo plegado no entra en innerText).
      const fila = p.locator(`[id="reportada-${novedad?.id ?? ""}"]`);
      expect(await fila.textContent()).toContain("Se paga como hora extra nocturna en festivo.");
      // Con un tipo de días, la pregunta no se ve (app/globals.css).
      await p.getByRole("radio", { name: /^Incapacidad/ }).check();
      expect(await p.getByRole("group", { name: "¿De día o de noche?" }).isVisible()).toBe(false);
      await p.getByRole("radio", { name: /^Horas extra/ }).check();
      expect(await p.getByRole("group", { name: "¿De día o de noche?" }).isVisible()).toBe(true);
      expect(await fila.textContent()).not.toContain("$");
      await sinViolacionesSerias(p, "/mi-sede/novedades, con la jornada");
      await sinDesbordeEnTelefono(p, "/mi-sede/novedades");
      // #52 (B117): el contador la ve en Nómina con el porcentaje que rige el 2 de noviembre (75 % + 90 % del festivo).
      const contador = await como("contador");
      // R58: la novedad es una fila; «Cómo se paga», en su panel.
      await ir(contador, `/modulos/nomina?panel=novedad-${novedad?.id ?? ""}`);
      const suya = contador.locator(`dialog[id="novedad-${novedad?.id ?? ""}"]`);
      await suya.waitFor({ state: "visible" });
      expect(await suya.innerText()).toContain("Se paga como hora extra nocturna en festivo, con el 165 %.");
    },
    PRUEBA,
  );

  it(
    "«Lo que cargaste» y el menú del colaborador: Mi sede, «En Cable» con Lo que cargaste y los módulos, Ayuda; sin Ajustes ni Migración",
    async () => {
      const p = await como("cable");
      await ir(p, "/mi-sede/cargaste");
      await expect(p.getByRole("heading", { level: 1, name: "Lo que cargaste" }).isVisible()).resolves.toBe(true);
      await sinViolacionesSerias(p, "/mi-sede/cargaste");

      await ir(p, "/mi-sede");
      await p.getByRole("button", { name: "Abrir el menú" }).click();
      const menu = p.locator('dialog[aria-label="Menú"]').getByRole("navigation", { name: "Menú" });
      await menu.getByRole("link", { name: "Mi sede", exact: true }).waitFor({ state: "visible", timeout: 5_000 });
      const texto = await menu.innerText();
      expect(texto).toContain("En Cable");
      expect(await menu.getByRole("link", { name: "Lo que cargaste", exact: true }).getAttribute("href")).toBe("/mi-sede/cargaste");
      expect(await menu.getByRole("link", { name: /Ayuda/ }).count()).toBeGreaterThanOrEqual(1);
      expect(await menu.locator('a[href^="/modulos/"]').count(), "los módulos que la dueña le dio").toBeGreaterThanOrEqual(1);
      expect(texto).not.toContain("Ajustes");
      expect(texto).not.toContain("Migración");
    },
    PRUEBA,
  );

  it(
    "/mi-sede y /mi-sede/subir sin violaciones serias de axe y sin desborde en 390 y 320 px",
    async () => {
      for (const persona of ["circunvalar", "cable", "centro"] as const) {
        const p = await como(persona);
        await ir(p, "/mi-sede");
        await sinViolacionesSerias(p, `/mi-sede de ${persona}`);
        await sinDesbordeEnTelefono(p, `/mi-sede de ${persona}`);
      }
      const p = await como("cable");
      await ir(p, "/mi-sede/subir");
      await sinViolacionesSerias(p, "/mi-sede/subir");
      await sinDesbordeEnTelefono(p, "/mi-sede/subir");
    },
    PRUEBA,
  );

  // R34: la sede cuenta materia prima, aseo y empaques desde el teléfono. Lo guardado es el archivo de conteo de la sede
  // en Inventarios, con las tres clases; la prueba lo borra al terminar (nadie lo procesó).
  it(
    "R34: Brayan cuenta en /mi-sede/conteo materia prima, aseo y empaques, en ese orden, en 390 px, y queda el conteo de Cable",
    async () => {
      const [reloj] = await sql<{ t: string }[]>`select now()::text as t`;
      const desde = reloj?.t ?? inicio;
      const p = await como("cable");
      try {
        await ir(p, "/mi-sede/conteo");
        const texto = await textoDe(p);
        expect(texto).toContain("Conteo de inventario");
        // R61: tres grupos plegables, en orden; abre primero «Materia prima»; cada cabecera dice cuántos faltan por contar.
        const grupos = p.locator("main details[data-grupo]");
        expect(await grupos.locator(":scope > summary h2").allInnerTexts()).toEqual(["Materia prima", "Aseo", "Empaques"]);
        expect(await grupos.evaluateAll((ds) => ds.map((d) => (d as HTMLDetailsElement).open))).toEqual([true, false, false]);
        // Los 8 de aseo y los 6 de empaques del catálogo sembrado.
        const resumenes = await grupos.locator(":scope > summary").allInnerTexts();
        expect(resumenes[1]).toContain("8 por contar");
        expect(resumenes[2]).toContain("6 por contar");
        await unSoloPrimario(p, "/mi-sede/conteo");
        await sinViolacionesSerias(p, "/mi-sede/conteo");
        await sinDesbordeEnTelefono(p, "/mi-sede/conteo");

        await p.locator("#cantidad-P001").fill("12,5");
        // Aseo y Empaques están cerrados: se abren, se llenan y se vuelven a cerrar; lo de un grupo cerrado se envía igual.
        for (const [grupo, campo, valor] of [["aseo", "#cantidad-A001", "3"], ["empaque", "#cantidad-E001", "100"]] as const) {
          const d = p.locator(`main details[data-grupo="${grupo}"]`);
          await d.locator(":scope > summary").click();
          await p.locator(campo).fill(valor);
          await d.locator(":scope > summary").click();
        }
        expect(await grupos.nth(1).locator(":scope > summary").innerText()).toContain("7 de 8 por contar");
        await p.getByRole("button", { name: "Guardar el conteo", exact: true }).click();
        await p.waitForURL((url) => url.pathname === "/mi-sede", { timeout: NAVEGACION });
        await esperarContenido(p);
        expect(await textoDe(p)).toMatch(/Quedó guardado el conteo del \d+ de \w+ de 2026: 3 productos contados y \d+ sin contar\./);
        await sinViolacionesSerias(p, "/mi-sede después de guardar el conteo");

        const guardados = await sql<{ contenido: string; nombre: string }[]>`
          select contenido, nombre from fuentes where empresa_id = ${EMPRESA} and sede_id = ${sedeDe("Cable")} and modulo = 'inventarios' and tipo = 'conteo' and cargada_en >= ${desde}::timestamptz`;
        expect(guardados).toHaveLength(1);
        const lineas = (guardados[0]?.contenido ?? "").trim().split("\n");
        expect(lineas[0]).toBe("fecha,producto,nombre,cantidad,unidad");
        expect(lineas.slice(1).map((l) => [l.split(",")[1], l.split(",")[3]])).toEqual([["P001", "12.5"], ["A001", "3"], ["E001", "100"]]);
      } finally {
        await sql`delete from fuentes where empresa_id = ${EMPRESA} and sede_id = ${sedeDe("Cable")} and modulo = 'inventarios' and tipo = 'conteo' and estado = 'pendiente' and cargada_en >= ${desde}::timestamptz`;
      }
    },
    PRUEBA,
  );

  // R34, revisión de interfaz: lo escrito en el conteo no se pierde si el servidor lo devuelve con un error, y salir
  // con algo escrito pide confirmar. No guarda nada en la base.
  it(
    "R34: el conteo de Brayan vuelve lleno si la pantalla regresa con un error, y salir sin guardar pide confirmar",
    async () => {
      const p = await como("cable");
      await ir(p, "/mi-sede/conteo");
      await p.locator("#cantidad-P001").fill("7");
      await p.locator('main details[data-grupo="aseo"] > summary').click(); // R61: «Aseo» llega plegado
      await p.locator("#cantidad-A001").fill("2,5");
      // Lo que hace la acción cuando rechaza: vuelve a la misma pantalla con «?error=».
      await ir(p, "/mi-sede/conteo?error=No%20se%20guard%C3%B3");
      expect([await p.locator("#cantidad-P001").inputValue(), await p.locator("#cantidad-A001").inputValue()]).toEqual(["7", "2,5"]);
      let pregunta = "";
      p.once("dialog", (d) => {
        pregunta = d.message();
        void d.dismiss();
      });
      await p.getByRole("link", { name: "Mi sede", exact: true }).first().click();
      await p.waitForTimeout(500);
      expect(pregunta).toBe("Tienes un conteo sin guardar. ¿Salir sin guardarlo?");
      expect(new URL(p.url()).pathname).toBe("/mi-sede/conteo");
      // Sin error, el borrador se descarta: lo guardado ya está en la plataforma.
      await ir(p, "/mi-sede/conteo");
      expect(await p.locator("#cantidad-P001").inputValue()).toBe("");
    },
    PRUEBA,
  );

  // R26, issue #6: «Confirmar lo que llegó» sale del permiso `cargar` en compras de la sede, no del rol. Se le quita a
  // Brayan por la base (guardando la fila tal cual) y al final se le devuelve, pase lo que pase.
  it(
    "R26 (#6): sin «Cargar» en compras de Cable, Mi sede no ofrece «Llegó todo» ni «Confirmar lo que llegó» y /mi-sede/llego no deja confirmar; con el permiso, sí",
    async () => {
      type Permiso = { id: string; empresa_id: string; perfil_id: string; modulo: string; sede_id: string | null; accion: string; creado_en: Date };
      const brayan = idDe("cable");
      const [reloj] = await sql<{ t: string }[]>`select now()::text as t`;
      const desde = reloj?.t ?? inicio;
      const originales = await sql<Permiso[]>`
        select id, empresa_id, perfil_id, modulo, sede_id, accion, creado_en from permisos
        where perfil_id = ${brayan} and modulo = 'compras' and sede_id = ${sedeDe("Cable")} and accion = 'cargar'`;
      expect(originales.length, "Brayan tiene «Cargar» en compras de Cable sembrado").toBe(1);
      // Lo que tiene por confirmar se decide con el permiso puesto, como lo decide el resto del archivo.
      const compra = (await teFaltaHoy("cable")).find((f) => f.tipo === "compra_por_confirmar");
      const confirmar = (p: Page): Locator => tareas(p).filter({ has: p.locator("strong", { hasText: /^Confirmar lo que llegó de / }) });

      // Con el permiso: si hay compras por confirmar, se ofrece «Llegó todo».
      if (compra?.objeto_id) {
        const p = await como("cable");
        await ir(p, "/mi-sede");
        expect(await confirmar(p).count(), "«Confirmar lo que llegó» con el permiso").toBeGreaterThanOrEqual(1);
        expect(await confirmar(p).first().locator("form").getByRole("button", { name: /^Llegó todo/ }).count(), "«Llegó todo» con el permiso").toBe(1);
      }

      try {
        await sql`delete from permisos where id = ${originales[0]?.id ?? ""}`;
        const p = await como("cable");
        await ir(p, "/mi-sede");
        expect.soft(await p.locator("main").getByRole("button", { name: /^Llegó todo/ }).count(), "«Llegó todo» sin el permiso").toBe(0);
        expect.soft(await confirmar(p).count(), "«Confirmar lo que llegó» sin el permiso").toBe(0);
        expect.soft(await textoDe(p), "«Confirmar lo que llegó» sin el permiso").not.toContain("Confirmar lo que llegó");
        if (compra?.objeto_id) {
          await ir(p, `/mi-sede/llego?documento=${compra.objeto_id}`);
          expect.soft(await p.getByRole("button", { name: "Guardar lo que llegó", exact: true }).count(), "/mi-sede/llego sin el permiso: sin formulario").toBe(0);
        }
      } finally {
        // Brayan queda exactamente como estaba: la misma fila, con su id y su fecha.
        for (const o of originales) {
          await sql`insert into permisos (id, empresa_id, perfil_id, modulo, sede_id, accion, creado_en)
                    values (${o.id}, ${o.empresa_id}, ${o.perfil_id}, ${o.modulo}, ${o.sede_id}, ${o.accion}, ${o.creado_en})
                    on conflict (id) do nothing`;
        }
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and entidad = 'permisos' and creado_en >= ${desde}::timestamptz and detalle ->> 'perfil_id' = ${brayan}`;
        const [vuelta] = await sql<{ n: number }[]>`select count(*)::int as n from permisos where id = ${originales[0]?.id ?? ""}`;
        expect(vuelta?.n, "el permiso de Brayan vuelve").toBe(1);
      }
    },
    PRUEBA,
  );

  // R36: la sede ve lo que le toca pedir, por proveedor, en Mi sede, y la de otra sede no. Para no depender de qué se
  // calculó antes, la prueba deja dos sugerencias de un mes que nadie usa (el más reciente, el que lee Mi sede), una de
  // Cable y una de Centro, y las borra al terminar.
  it(
    "R36: Brayan ve en Mi sede lo que le toca pedir a Cable, por proveedor, en 390 px, y no la de Centro; «Copiar el pedido» deja el texto",
    async () => {
      const titulo = `Sugerencia de compra de la semana · prueba R36 ${randomUUID().slice(0, 8)}`;
      const fila = (proveedor: string, nit: string, producto: string, comprar: string, costo: string, centavos: string): Record<string, string> => ({
        ingrediente: producto, clase: "Materia prima", proveedor, proveedor_nit: nit, consumo_de_cuatro_semanas: "70 kg", consumo_diario: "2,5 kg", existencia: "8,2 kg",
        comprar, costo_estimado: costo, costo_estimado_centavos: centavos, cuenta: "prueba", de_donde_sale_la_existencia: "prueba", de_donde_sale_el_proveedor: "prueba",
      });
      const deCable = [
        fila("Proveedor de Cable de prueba R36", "900999361", "Carne de res (P001)", "15 kg", "$ 480.000", "48000000"),
        fila("Proveedor de Cable de prueba R36", "900999361", "Arroz (P003)", "0 kg", "$ 0", "0"),
        fila("Empaques de Cable de prueba R36", "900999362", "Caja para llevar (E001)", "8 und", "$ 4.000", "400000"),
      ];
      const deCentro = [fila("Proveedor de Centro de prueba R36", "900999363", "Huevo (P012)", "5 und", "$ 3.000", "300000")];
      await sql`insert into reportes (empresa_id, sede_id, modulo, periodo, titulo, filas) values
        (${EMPRESA}, ${sedeDe("Cable")}, 'planeacion', '2031-01', ${titulo}, ${sql.json(deCable)}),
        (${EMPRESA}, ${sedeDe("Centro")}, 'planeacion', '2031-01', ${titulo}, ${sql.json(deCentro)})`;
      const p = await como("cable");
      try {
        await p.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: URL_APP });
        await ir(p, "/mi-sede");
        const pedir = p.locator('section[aria-labelledby="pedir"]');
        await expect(pedir.getByRole("heading", { name: "Lo que te toca pedir esta semana" }).count()).resolves.toBe(1);
        // #65 → R61: el plegable dice cuántos proveedores y el total; dentro, una fila por proveedor con cuántos productos y
        // su total, y cada fila abre su hoja con los renglones y «Copiar el pedido».
        expect(await pedir.locator("details[data-plegable] > summary").first().innerText()).toContain("2 proveedores · total estimado $ 484.000");
        await abrirPlegable(pedir);
        const cerrado = await pedir.innerText();
        expect(cerrado).toMatch(/Proveedor de Cable de prueba R36\s*1 producto\s*\$ 480\.000/);
        expect(cerrado).not.toMatch(/15 kg\s*de Carne de res/);
        const textos: string[] = [];
        for (const fila of await pedir.locator("[data-panel-abre^='pedido-']").all()) {
          const id = (await fila.getAttribute("data-panel-abre")) ?? "";
          await fila.click();
          const hoja = p.locator(`dialog[id="${id}"]`);
          await expect.poll(() => hoja.evaluate((d) => (d as HTMLDialogElement).open)).toBe(true);
          textos.push(await hoja.innerText());
          await p.keyboard.press("Escape");
          await expect.poll(() => hoja.evaluate((d) => (d as HTMLDialogElement).open)).toBe(false);
        }
        const texto = textos.join("\n");
        expect(texto).toContain("Proveedor de Cable de prueba R36");
        expect(texto).toContain("Empaques de Cable de prueba R36");
        expect(texto).toMatch(/15 kg\s*de Carne de res/);
        // Lo que alcanza no se pide, y el código interno no sale.
        expect(texto).not.toContain("Arroz");
        expect(texto).not.toContain("(P001)");
        // La de Centro no llega: la base no se la deja leer.
        expect(await textoDe(p)).not.toContain("Proveedor de Centro de prueba R36");
        expect(await textoDe(p)).not.toContain("Huevo");

        await pedir.locator("[data-panel-abre^='pedido-']", { hasText: "Proveedor de Cable de prueba R36" }).click();
        const hoja = p.locator("dialog[open]", { hasText: "Proveedor de Cable de prueba R36" });
        await hoja.getByRole("button", { name: "Copiar el pedido para Proveedor de Cable de prueba R36" }).click();
        // El aviso se vacía y vuelve a escribirse en el cuadro siguiente (para que se anuncie otra vez): se espera.
        await hoja.getByRole("status").filter({ hasText: /Pedido copiado|Selecciona el texto/ }).first().waitFor({ timeout: 10_000 });
        const copiado = await p.evaluate(() => navigator.clipboard.readText()).catch(() => "");
        const esperado = "Pedido para Proveedor de Cable de prueba R36, sede Cable:\n- 15 kg de Carne de res\nTotal estimado: $ 480.000";
        if (copiado !== "") expect(copiado).toContain(esperado);
        else expect(await hoja.getByRole("textbox", { name: "Pedido para Proveedor de Cable de prueba R36" }).inputValue()).toContain(esperado);
        await sinViolacionesSerias(p, "/mi-sede, con la hoja de un proveedor abierta");
        await p.keyboard.press("Escape");

        await unSoloPrimario(p, "/mi-sede, con lo que toca pedir");
        await sinViolacionesSerias(p, "/mi-sede, con lo que toca pedir");
        await sinDesbordeEnTelefono(p, "/mi-sede, con lo que toca pedir");
      } finally {
        await sql`delete from reportes where empresa_id = ${EMPRESA} and titulo = ${titulo}`;
      }
    },
    PRUEBA,
  );
});
