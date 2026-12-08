// R16: el inicio de la dueña, el cierre por sede y la bitácora, en un navegador de verdad (Playwright con Chromium),
// como la dueña, en el teléfono (390×844) y en el escritorio (1360×900). Cubre: «Hola, Cecilia» con «Te toca a ti»,
// «Tus sedes en octubre» y «Lo que debes saber» (plegado, R49); el orden de una columna de la maqueta de la limpieza
// (R49: ya no hay dos columnas en el escritorio); «Por dónde empiezo»; el primer pantallazo del
// teléfono (lo que te toca y la primera sede sin desplazarse); autorizar la nómina desde el inicio y deshacer dentro de
// los 5 s, comprobado en la base; cambiar de mes sin que cambie lo que te toca; «Cierre por sede» desde el menú, con
// una tarjeta por sede y sus siete partes (R50; antes, la tabla); Circunvalar abierta en su tarjeta, con lo que falta en
// orden de urgencia y, en el panel de cada parte, a quién le toca (R50; antes, la pantalla de la sede); la
// bitácora agrupada por día, en palabras, con «Ver 50 más» y el filtro por persona. Sin desborde de lado en 390 y
// 320 px, y axe (WCAG 2.2 AA, sin violaciones serias ni críticas) en las cuatro pantallas.
// Sirve con la base sembrada (`pnpm sembrar`, solo octubre de 2026) o con la del demo (`pnpm demo`, catorce meses).
// Para autorizar deja la nómina de Cable de octubre validada y sin autorizar, y al terminar la devuelve exactamente
// como la encontró (solo queda lo que la aplicación escribió en la bitácora).
// Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/recorrido-inicio-duena.test.ts
// Sin URL_APP queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { URL_APP } from "./_navegador";
import { EMPRESA, sedeDe } from "./_sesion";
import { pesos } from "../nucleo/palabras";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1360, height: 900 };
const ESTRECHO = { width: 320, height: 720 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const MES_DE_TRABAJO = "2026-10";
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const mesEnPalabras = (mes: string): string => `${MESES[Number(mes.slice(5, 7)) - 1] ?? ""} de ${mes.slice(0, 4)}`;
// R49: el título de «Tus sedes» lleva el año solo si el mes no es del año de hoy (mesDelTitulo, nucleo/panel.ts). Hoy,
// en la base de pruebas, es el 10 de noviembre de 2026.
const ANO_DE_HOY = "2026";
const mesDelTitulo = (mes: string): string => (mes.slice(0, 4) === ANO_DE_HOY ? (MESES[Number(mes.slice(5, 7)) - 1] ?? "") : mesEnPalabras(mes));

const PARTES = ["Compras causadas y recibidas", "Soportes no electrónicos", "Ventas y caja", "Datáfonos", "Nómina", "Inventario", "ICA de la sede"];
const ESTADO_DE_SEDE = /Atrasada \d+ días?|Con pendientes, sin atraso|Lista para cerrar|Cerró el mes|En curso, sin atraso/;
const DECISION_NOMINA = /Autorizar \d+ nóminas? de octubre/;
// Una clave técnica de la bitácora («documento.aprobar») no debe llegar a la pantalla.
const CLAVE_TECNICA = /\b[a-z_]+\.[a-z_]+\b/;

type Nomina = {
  id: string;
  estado: string;
  validado_en: string | null;
  validado_por: string | null;
  aprobado_por: string | null;
  aprobado_en: string | null;
};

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
  const serias = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id} (${v.nodes.length})`);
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

// Las secciones del inicio, por el encabezado que las nombra.
const teToca = (pagina: Page) => pagina.locator('section[aria-labelledby="te-toca"]');
const sedes = (pagina: Page) => pagina.locator('section[aria-labelledby="sedes"]');
const saber = (pagina: Page) => pagina.locator('section[aria-labelledby="saber"]');
const decisionNomina = (pagina: Page) => teToca(pagina).getByRole("listitem").filter({ hasText: DECISION_NOMINA });
// R49: una tarjeta por sede (antes, cualquier «ul > li» de la sección).
const tarjetasDeSede = (pagina: Page) => sedes(pagina).locator("ul[data-sedes] > li");

// R49: abre un <details> si está cerrado (lo plegado no se ve con innerText ni con getByRole) y espera a que abra.
async function abrir(detalles: ReturnType<Page["locator"]>): Promise<void> {
  if (await detalles.evaluate((d) => (d as HTMLDetailsElement).open)) return;
  await detalles.locator(":scope > summary").click();
  await expect.poll(() => detalles.evaluate((d) => (d as HTMLDetailsElement).open), { timeout: 5_000 }).toBe(true);
}

async function titulosDeDecisiones(pagina: Page): Promise<string[]> {
  const items = teToca(pagina).getByRole("listitem");
  const titulos: string[] = [];
  for (let i = 0; i < (await items.count()); i += 1) {
    const negrita = items.nth(i).locator("strong, b").first();
    titulos.push(((await negrita.count()) > 0 ? await negrita.innerText() : await items.nth(i).innerText()).trim());
  }
  return titulos;
}

describe.skipIf(!activa)("recorrido del inicio de la dueña, el cierre por sede y la bitácora (R16)", () => {
  let navegador: Browser;
  let sql: Base;
  let sesion: Awaited<ReturnType<BrowserContext["storageState"]>> | undefined;
  let llegada = "";
  const contextos: BrowserContext[] = [];
  // La nómina de Cable de octubre como estaba al empezar, para devolverla igual.
  let original: Nomina | undefined;
  let yaAutorizada = false;
  let sinNomina = false;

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
      llegada = new URL(p.url()).pathname;
      sesion = await c.storageState();
      await c.close();
    }
    const contexto = await navegador.newContext({ viewport: vista, locale: "es-CO", storageState: sesion });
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

  // Las nóminas de octubre validadas por el contador que esperan la autorización de la dueña.
  const nominasPorAutorizar = (): Promise<{ id: string; sede: string }[]> => sql<{ id: string; sede: string }[]>`
    select d.id::text as id, s.nombre as sede from documentos d join sedes s on s.id = d.sede_id
    where d.empresa_id = ${EMPRESA} and d.modulo = 'nomina' and d.periodo = ${MES_DE_TRABAJO}
      and d.estado = 'en_revision' and d.validado_en is not null
    order by s.nombre`;

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    const [nomina] = await sql<Nomina[]>`
      select id::text as id, estado, validado_en::text as validado_en, validado_por::text as validado_por,
             aprobado_por::text as aprobado_por, aprobado_en::text as aprobado_en
      from documentos
      where empresa_id = ${EMPRESA} and modulo = 'nomina' and periodo = ${MES_DE_TRABAJO} and sede_id = ${sedeDe("Cable")}
        and estado not in ('descartado', 'reversado', 'rechazado')
      order by creado_en desc limit 1`;
    // Recién sembrada, la nómina no está liquidada (la procesa el contador): el caso de autorizar solo corre sobre la
    // base del demo (`pnpm demo`), que la deja validada. Lo demás corre con las dos.
    if (!nomina) {
      sinNomina = true;
      return;
    }
    original = nomina;
    yaAutorizada = nomina.estado === "aprobado" || nomina.estado === "confirmado";
    if (!yaAutorizada && (nomina.estado !== "en_revision" || nomina.validado_en === null)) {
      // Validada por el contador y sin autorizar: lo que la dueña ve en «Te toca a ti».
      const [contador] = await sql<{ id: string }[]>`
        select id::text as id from perfiles where empresa_id = ${EMPRESA} and rol = 'contador' order by nombre limit 1`;
      if (!contador) throw new Error("No hay un contador sembrado.");
      await sql`update documentos set estado = 'en_revision', validado_en = now(), validado_por = ${contador.id},
                  aprobado_por = null, aprobado_en = null
                where id = ${nomina.id}`;
    }
  }, 120_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    if (!sql) return;
    try {
      if (original) {
        await sql`update documentos set estado = ${original.estado}, validado_en = ${original.validado_en}::timestamptz,
                    validado_por = ${original.validado_por}::uuid, aprobado_por = ${original.aprobado_por}::uuid,
                    aprobado_en = ${original.aprobado_en}::timestamptz
                  where id = ${original.id}`;
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  it(
    "la dueña entra y llega a /panel: «Hola, Cecilia», hoy, el selector de meses, «Te toca a ti», sus sedes y «Lo que debes saber»",
    async () => {
      const p = await como(TELEFONO);
      expect(llegada, "la dueña llega a su inicio").toBe("/panel");
      await ir(p, "/panel");
      await expect(p.getByRole("heading", { level: 1, name: "Hola, Cecilia" }).isVisible()).resolves.toBe(true);
      // R49: la fecha corta, sin «Hoy es» ni el año.
      await expect(p.locator("p[data-fecha]").innerText()).resolves.toBe("10 de noviembre");
      // R49: en el teléfono el selector de meses baja a «Tus sedes»; el de arriba es del escritorio.
      expect(await sedes(p).locator('[data-meses="sedes"] a[href*="mes="]').count(), "el selector de meses, en «Tus sedes»").toBeGreaterThanOrEqual(1);
      expect(await p.locator('[data-meses="sedes"]').isVisible(), "el selector de «Tus sedes» se ve en el teléfono").toBe(true);
      expect(await p.locator('[data-meses="arriba"]').isVisible(), "el de arriba no, en el teléfono").toBe(false);

      // Te toca a ti: con decisiones, su insignia con el número; sin ellas, «No te toca nada hoy».
      const encabezado = (await p.locator("h2#te-toca").innerText()).trim();
      const decisiones = await teToca(p).getByRole("listitem").count();
      if (decisiones === 0) expect(encabezado).toContain("No te toca nada hoy");
      else expect(encabezado).toMatch(new RegExp(`^Te toca a ti\\s*${decisiones} ${decisiones === 1 ? "espera" : "esperan"} tu decisión$`));

      // Tus sedes: un enlace por sede al detalle de su cierre, con su estado en palabras.
      await expect(p.locator("h2#sedes").innerText()).resolves.toBe(`Tus sedes en ${mesDelTitulo(MES_DE_TRABAJO)}`);
      const filas = tarjetasDeSede(p);
      expect(await filas.count()).toBeGreaterThanOrEqual(3);
      for (let i = 0; i < (await filas.count()); i += 1) {
        const enlace = filas.nth(i).getByRole("link").first();
        expect(await enlace.getAttribute("href")).toMatch(/^\/cierre\/[0-9a-f-]{36}$/);
        expect(await enlace.innerText()).toMatch(ESTADO_DE_SEDE);
        // R49: en el teléfono, el avance corto de la sede.
        expect(await enlace.innerText()).toMatch(/\d de 7 partes/);
      }
      for (const nombre of ["Centro", "Cable", "Circunvalar"]) expect(await filas.filter({ hasText: nombre }).count(), nombre).toBeGreaterThanOrEqual(1);

      // Lo que debes saber: R49, plegado, con la cuenta en su cabecera; se abre para leer lo de dentro.
      await expect(p.locator("h2#saber").innerText()).resolves.toBe("Lo que debes saber");
      const plegado = saber(p).locator("details[data-saber]");
      expect(await plegado.evaluate((d) => (d as HTMLDetailsElement).open), "«Lo que debes saber» empieza plegado").toBe(false);
      expect(await plegado.locator(":scope > summary").innerText()).toMatch(/(\d+|—) por revisar · (\d+|—) necesitan? atención/);
      await abrir(plegado);
      const deSaber = await saber(p).innerText();
      expect(deSaber).toMatch(/Quedan \d+ de 100 documentos este mes/);
      expect(await saber(p).getByRole("link", { name: /^Ver el cupo/ }).getAttribute("href")).toMatch(/^\/salida/);
      for (const frase of ["Se aprobó solo", "Por revisar", "Las revisa Natalia Restrepo, la auxiliar contable", "Necesitan atención", "Las resuelve Hernán Ospina, el contador"]) {
        expect(deSaber, frase).toContain(frase);
      }
      // R49: el resumen de la semana ya no es un <details>: un botón de «Lo que debes saber» abre su panel.
      const resumen = p.locator("dialog#resumen-semana");
      expect(await resumen.count()).toBe(1);
      expect(await resumen.evaluate((d) => (d as HTMLDialogElement).open), "el resumen empieza cerrado").toBe(false);
      const abreResumen = saber(p).getByRole("button", { name: "Resumen de la semana" });
      // El botón abre con JavaScript: se toca otra vez si la página aún no había hidratado.
      await expect
        .poll(async () => {
          if (!(await resumen.evaluate((d) => (d as HTMLDialogElement).open))) await abreResumen.click();
          return resumen.evaluate((d) => (d as HTMLDialogElement).open);
        }, { timeout: 20_000 })
        .toBe(true);
      expect(await resumen.innerText()).toContain("Resumen de la semana");
      await p.keyboard.press("Escape");
      await expect.poll(() => resumen.evaluate((d) => (d as HTMLDialogElement).open), { timeout: 5_000 }).toBe(false);
      // R49: la guía de la dueña es «Por dónde empiezo», a la vista: tres pasos que llevan al lugar real, su avance y
      // «Cerrar». «Tus primeros pasos» ya no sale en su inicio.
      const guia = p.locator('section[aria-label="Por dónde empiezo"]');
      expect(await guia.count()).toBe(1);
      expect(await guia.locator("ol > li a").evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual(["/panel#te-toca", "/cierre", "/accesos"]);
      expect(await guia.innerText()).toMatch(/[0-3] de 3/);
      expect(await guia.getByRole("button", { name: /^(Cerrar la guía|Listo: cerrar la guía)$/ }).count()).toBe(1);
      expect(await p.locator("main").getByText("Tus primeros pasos").count()).toBe(0);
    },
    PRUEBA,
  );

  it(
    "primer pantallazo del teléfono: «Te toca a ti» y «Tus sedes» con su frase caben en 844 px sin desplazarse",
    async () => {
      const p = await como(TELEFONO);
      await ir(p, "/panel");
      await p.evaluate(() => window.scrollTo(0, 0));
      const caja = await p.locator("h2#te-toca").boundingBox();
      expect(caja, "«Te toca a ti» se ve").not.toBeNull();
      expect((caja?.y ?? 0) + (caja?.height ?? 0), "«Te toca a ti» en el primer pantallazo").toBeLessThanOrEqual(TELEFONO.height);
      // R49: antes la primera tarjeta de sede entera debía caber (B80). Con «Por dónde empiezo» arriba (L4, opción A) ni
      // la maqueta aprobada la mete en 844 px: lo que cabe es el título de las sedes con su frase («1 cerró · 1
      // atrasada»), que dice cómo va cada una. Eso se comprueba; la tarjeta, que esté justo debajo (D177 [S]).
      const veredicto = await p.locator('[data-veredicto="sedes"]').boundingBox();
      expect(veredicto, "la frase de las sedes se ve").not.toBeNull();
      expect((veredicto?.y ?? 0) + (veredicto?.height ?? 0), "«Tus sedes» y su frase en el primer pantallazo").toBeLessThanOrEqual(TELEFONO.height);
      const sede = await tarjetasDeSede(p).first().boundingBox();
      expect(sede, "la primera sede se ve").not.toBeNull();
    },
    PRUEBA,
  );

  it(
    "escritorio: una columna en el orden de la maqueta (Te toca → Tus sedes → Lo que debes saber), y cada sede con «N de 7 partes» (R50: sin «lo más urgente»)",
    async () => {
      const p = await como(ESCRITORIO);
      await ir(p, "/panel");
      // R49: ya no hay dos columnas; todo va en una, como la maqueta de la limpieza, de arriba abajo.
      const cajas = await Promise.all([teToca(p), sedes(p), saber(p)].map((s) => s.boundingBox()));
      expect(cajas.every(Boolean), "las tres secciones se ven").toBe(true);
      const [arriba, medio, abajo] = cajas.map((c) => c?.y ?? 0);
      expect(medio, "«Tus sedes» debajo de «Te toca a ti»").toBeGreaterThan(arriba ?? 0);
      expect(abajo, "«Lo que debes saber» debajo de «Tus sedes»").toBeGreaterThan(medio ?? 0);
      // En el escritorio el selector de meses va arriba, junto al saludo.
      expect(await p.locator('[data-meses="arriba"]').isVisible(), "el selector de arriba se ve en el escritorio").toBe(true);
      expect(await p.locator('[data-meses="sedes"]').isVisible(), "el de «Tus sedes» no, en el escritorio").toBe(false);
      const filas = tarjetasDeSede(p);
      // R50: el escritorio ya no dice «N de 7 partes listas · lo más urgente: …»; dice «N de 7 partes», como el teléfono
      // y la maqueta. Lo que falta, escrito, está en la tarjeta de la sede en Cierre por sede.
      for (let i = 0; i < (await filas.count()); i += 1) {
        const texto = await filas.nth(i).innerText();
        expect(texto).toMatch(/\d de 7 partes/);
        expect(texto).not.toMatch(/lo más urgente/);
      }
      expect(await sinDesborde(p), "inicio en escritorio").toBe(true);
      await sinViolacionesSerias(p, "/panel, escritorio");
    },
    PRUEBA,
  );

  it(
    "/panel sin desborde en 390 y 320 px y sin violaciones serias de axe en el teléfono",
    async () => {
      const p = await como(TELEFONO);
      await ir(p, "/panel");
      await sinViolacionesSerias(p, "/panel, teléfono");
      await sinDesbordeEnTelefono(p, "/panel");
    },
    PRUEBA,
  );

  it(
    "autorizar la nómina desde el inicio y deshacer dentro de los 5 s: la base lo refleja y la decisión vuelve",
    async (contexto) => {
      if (sinNomina) {
        contexto.skip("La base recién sembrada no tiene la nómina de Cable liquidada: este caso corre sobre la del demo (`pnpm demo`).");
        return;
      }
      if (yaAutorizada) {
        contexto.skip(`La nómina de Cable de octubre ya estaba autorizada (${original?.estado ?? "?"}): no se cambia. Siembra otra vez para probar autorizar.`);
        return;
      }
      const pendientes = await nominasPorAutorizar();
      expect(pendientes.map((n) => n.id), "la de Cable espera la autorización").toContain(original?.id);
      const n = pendientes.length;
      const plural = n > 1;

      const p = await como(TELEFONO);
      await ir(p, "/panel");
      const decision = decisionNomina(p);
      expect(await decision.count()).toBe(1);
      const texto = await decision.innerText();
      expect(texto).toContain(plural ? `Autorizar ${n} nóminas de octubre` : "Autorizar 1 nómina de octubre");
      for (const { sede } of pendientes) expect(texto, sede).toContain(sede);
      // R49: el valor va junto al título, y las sedes pasan a la línea de abajo, antes del porqué («Cable · El contador
      // ya la validó.»; antes, «… de octubre (Cable). El contador ya la validó.»).
      const lista = plural ? `${pendientes.slice(0, -1).map((x) => x.sede).join(", ")} y ${pendientes.at(-1)?.sede ?? ""}` : (pendientes[0]?.sede ?? "");
      expect(texto).toContain(`${lista} · El contador ya ${plural ? "las" : "la"} validó.`);
      if ((await decision.locator("[data-cifra-autoriza]").count()) > 0) {
        expect(texto).toMatch(new RegExp(`Autorizar ${n} nóminas? de octubre · \\$ [\\d.]+`));
      }
      expect(texto).toContain("Cálculo sin validar por un contador");
      // R49: el aviso de honestidad trae su «?» al lado.
      expect(await decision.locator('summary[aria-label="Qué es esto: Cálculo sin validar por un contador"]').count(), "el «?» del aviso").toBe(1);
      const verla = decision.getByRole("link", { name: plural ? "Verlas" : "Verla", exact: true });
      expect(await verla.getAttribute("href")).toBe("/modulos/nomina?pestana=revisar");
      const titulosAntes = await titulosDeDecisiones(p);

      await decision.getByRole("button", { name: plural ? "Autorizar las nóminas" : "Autorizar la nómina", exact: true }).click();
      const aviso = p.getByRole("status").filter({ hasText: plural ? `Autorizaste ${n} nóminas.` : "Autorizaste 1 nómina." });
      await aviso.first().waitFor({ timeout: NAVEGACION });
      expect(new URL(p.url()).pathname).toBe("/panel");
      const deshacer = p.getByRole("button", { name: /^Deshacer la autorización/ });
      await deshacer.first().waitFor({ timeout: 2_000 });

      // En la base: autorizadas, con quién las autorizó.
      const autorizadas = await sql<{ estado: string; aprobado_por: string | null }[]>`
        select estado, aprobado_por::text as aprobado_por from documentos where id in ${sql(pendientes.map((x) => x.id))}`;
      expect(autorizadas.length).toBe(n);
      for (const d of autorizadas) {
        expect(d.estado).toBe("aprobado");
        expect(d.aprobado_por).not.toBeNull();
      }

      await deshacer.first().click({ timeout: 3_000 });
      const deshecho = plural
        ? "Se deshizo la autorización: las nóminas volvieron a esperar tu autorización."
        : "Se deshizo la autorización: la nómina volvió a esperar tu autorización.";
      await p.getByRole("status").filter({ hasText: deshecho }).first().waitFor({ timeout: NAVEGACION });
      await expect
        .poll(async () => {
          const filas = await sql<{ estado: string; aprobado_por: string | null }[]>`
            select estado, aprobado_por::text as aprobado_por from documentos where id in ${sql(pendientes.map((x) => x.id))}`;
          return filas.every((d) => d.estado === "en_revision" && d.aprobado_por === null);
        }, { timeout: 15_000 })
        .toBe(true);

      // La decisión vuelve a «Te toca a ti».
      await ir(p, "/panel");
      expect(await decisionNomina(p).count()).toBe(1);
      expect(await titulosDeDecisiones(p)).toEqual(titulosAntes);
    },
    PRUEBA,
  );

  it(
    "cambiar de mes: «Te toca a ti» no cambia y «Tus sedes» dice el otro mes",
    async (contexto) => {
      const [otro] = await sql<{ mes: string }[]>`
        select mes::text as mes from (select distinct mes from periodos where empresa_id = ${EMPRESA} and mes < ${MES_DE_TRABAJO}) m
        order by (mes = '2025-09') desc, mes desc limit 1`;
      if (!otro) {
        // Base sembrada: solo octubre de 2026, no hay otro mes con datos.
        contexto.skip("La base solo tiene octubre de 2026 (base sembrada): no hay otro mes con datos.");
        return;
      }
      const p = await como(ESCRITORIO);
      await ir(p, "/panel");
      const encabezado = (await p.locator("h2#te-toca").innerText()).trim();
      const titulos = await titulosDeDecisiones(p);

      await ir(p, `/panel?mes=${otro.mes}`);
      expect((await p.locator("h2#te-toca").innerText()).trim()).toBe(encabezado);
      expect(await titulosDeDecisiones(p)).toEqual(titulos);
      // R49: con el año solo si el mes no es del año de hoy («Tus sedes en septiembre de 2025»).
      await expect(p.locator("h2#sedes").innerText()).resolves.toBe(`Tus sedes en ${mesDelTitulo(otro.mes)}`);
      // Los enlaces a cada sede llevan el mes que se está viendo.
      const enlace = tarjetasDeSede(p).first().getByRole("link").first();
      expect(await enlace.getAttribute("href")).toMatch(new RegExp(`^/cierre/[0-9a-f-]{36}\\?mes=${otro.mes}$`));
    },
    PRUEBA,
  );

  it(
    "«Cierre por sede» en el menú de la dueña (barra en escritorio, cajón en el teléfono) y sus siete partes en la tarjeta de cada sede",
    async () => {
      const e = await como(ESCRITORIO);
      await ir(e, "/panel");
      await e.locator("aside").getByRole("navigation", { name: "Menú" }).getByRole("link", { name: "Cierre por sede", exact: true }).click();
      await e.waitForURL((url) => url.pathname === "/cierre", { timeout: NAVEGACION });
      await esperarContenido(e);
      await expect(e.getByRole("heading", { level: 1, name: "Cierre por sede" }).isVisible()).resolves.toBe(true);
      // R50: ya no hay tabla de sedes × partes: una tarjeta por sede, con sus siete partes dentro.
      const tarjetas = e.locator("main ul[data-sedes] > li[data-sede]");
      expect(await tarjetas.count(), "una tarjeta por sede").toBeGreaterThanOrEqual(3);
      for (let i = 0; i < (await tarjetas.count()); i += 1) {
        const partes = (await tarjetas.nth(i).locator("ul[data-partes] > li[data-parte]").allTextContents()).map((t) => t.trim());
        for (const parte of PARTES) expect(partes.filter((t) => t.startsWith(parte)), `${parte} en la sede ${i + 1}`).toHaveLength(1);
      }
      expect(await sinDesborde(e), "/cierre en escritorio").toBe(true);
      await sinViolacionesSerias(e, "/cierre, escritorio");

      const t = await como(TELEFONO);
      await ir(t, "/panel");
      await t.getByRole("button", { name: "Abrir el menú" }).click();
      const cajon = t.locator('dialog[aria-label="Menú"]');
      const enlace = cajon.getByRole("navigation", { name: "Menú" }).getByRole("link", { name: "Cierre por sede", exact: true });
      await enlace.waitFor({ state: "visible", timeout: 5_000 });
      await enlace.click();
      await t.waitForURL((url) => url.pathname === "/cierre", { timeout: NAVEGACION });
      await esperarContenido(t);
      await expect(t.getByRole("heading", { level: 1, name: "Cierre por sede" }).isVisible()).resolves.toBe(true);
      await sinViolacionesSerias(t, "/cierre, teléfono");
    },
    PRUEBA,
  );

  it(
    "Circunvalar, tocando la sede desde el inicio en el teléfono: abierta en «Cierre por sede», lo que falta en orden de urgencia y, en el panel de cada parte, a quién le toca",
    async () => {
      const p = await como(TELEFONO);
      await ir(p, "/panel");
      await sedes(p).getByRole("link", { name: /Circunvalar/ }).first().click();
      const id = sedeDe("Circunvalar");
      await p.waitForURL((url) => url.pathname === `/cierre/${id}`, { timeout: NAVEGACION });
      await esperarContenido(p);
      // R50: la pantalla de una sede se fundió con la lista: el título es «Cierre por sede» y Circunvalar va abierta.
      await expect(p.getByRole("heading", { level: 1, name: "Cierre por sede" }).isVisible()).resolves.toBe(true);
      const tarjeta = p.locator(`main li[data-sede="${id}"] > details[data-tarjeta-sede]`);
      expect(await tarjeta.evaluate((d) => (d as HTMLDetailsElement).open), "Circunvalar abierta").toBe(true);

      // Antes, «Lo que falta para cerrar (N)»; ahora, «n de 7» en la cabecera y «Falta: …» escrito.
      const listas = Number(/^(\d+) de 7$/.exec((await tarjeta.locator("[data-cuenta]").innerText()).trim())?.[1] ?? "-1");
      expect(listas, "n de 7").toBeGreaterThanOrEqual(0);
      const cuantas = 7 - listas;
      expect(cuantas, "le falta algo").toBeGreaterThanOrEqual(1);
      expect(await tarjeta.locator("[data-falta]").innerText()).toMatch(/^Falta: /);
      const partes = tarjeta.locator("ul[data-partes] > li[data-parte]");
      expect(await partes.count()).toBe(7);
      // Lo pendiente primero; lo listo, al final (antes, plegado en «Listas (N): …»).
      for (let i = 0; i < 7; i += 1) {
        const texto = await partes.nth(i).innerText();
        if (i < cuantas) expect(texto, `parte ${i + 1}, pendiente`).not.toMatch(/\b(Lista|Cerrado)$/);
        else expect(texto, `parte ${i + 1}, lista al final`).toMatch(/\b(Lista|Cerrado)$/);
      }
      const primera = partes.first();
      expect(await primera.getAttribute("data-parte"), "la atrasada primero").toBe("caja");
      expect(await primera.innerText(), "la atrasada primero").toContain("Ventas y caja");
      expect(await primera.innerText()).toMatch(/Atrasado \d+ días?/);

      // Lo que falta y a quién le toca, en el panel de la parte (antes, en la pantalla de la sede): se abre tocándola.
      await primera.getByRole("link").click();
      await p.waitForURL((url) => url.searchParams.get("panel") === `parte-${id}-caja`, { timeout: NAVEGACION });
      const panel = p.locator("dialog#parte[data-panel-parte]");
      await panel.waitFor({ state: "visible", timeout: NAVEGACION });
      expect(await panel.locator("#parte-titulo").innerText()).toContain("Circunvalar · octubre de 2026");
      const delPanel = await panel.innerText();
      expect(delPanel).toContain("Falta: cuadrar la caja del 28 de octubre de 2026");
      expect(delPanel).toContain("Le toca a Luz Dary Henao");
      await sinViolacionesSerias(p, "/cierre/<Circunvalar> con el panel de la caja, teléfono");

      // Cada parte pendiente: quién actúa y adónde ir, en su panel.
      const quienes: string[] = [];
      for (let i = 0; i < cuantas; i += 1) {
        const clave = await partes.nth(i).getAttribute("data-parte");
        expect(await partes.nth(i).getByRole("link").getAttribute("href"), `enlace al panel de ${clave}`).toContain(`panel=parte-${id}-${clave}`);
        await ir(p, `/cierre/${id}?panel=parte-${id}-${clave}`);
        const suyo = p.locator(`dialog#parte[data-panel-parte="${clave}"]`);
        const texto = await suyo.innerText();
        expect(texto, `quién actúa en ${clave}`).toMatch(/Le toca a |Te toca a ti/);
        expect(await suyo.getByRole("link", { name: /^(Abrir |Autorizarla en tu inicio)/ }).count(), `enlace «Abrir …» en ${clave}`).toBeGreaterThanOrEqual(1);
        quienes.push(texto);
      }
      expect(quienes.filter((t) => t.includes("Le toca a Natalia Restrepo (auxiliar contable)")).length).toBeGreaterThanOrEqual(1);
      expect(quienes.filter((t) => t.includes("Le toca a Hernán Ospina (contador)")).length).toBeGreaterThanOrEqual(1);
      await ir(p, `/cierre/${id}`);

      await sinViolacionesSerias(p, "/cierre/<Circunvalar>, teléfono");
      await sinDesbordeEnTelefono(p, "/cierre/<Circunvalar>");
    },
    PRUEBA,
  );

  it(
    "/bitacora: agrupada por día, en palabras, 50 al empezar con «Ver 50 más», y el filtro por persona, que filtra al elegir",
    async () => {
      const p = await como(ESCRITORIO);
      await ir(p, "/bitacora");
      const persona = p.locator("select[name=persona]");
      const tipo = p.locator("select[name=tipo]");
      expect(await persona.count()).toBe(1);
      expect(await tipo.count()).toBe(1);
      const tipos = (await tipo.locator("option").allInnerTexts()).map((x) => x.trim());
      for (const t of ["Todo", "Accesos", "Cierre", "Nómina", "Compras y soportes", "Aprobaciones", "World Office", "Reglas y parámetros", "Ventas y caja"]) expect(tipos, t).toContain(t);
      const personas = (await persona.locator("option").allInnerTexts()).map((x) => x.trim());
      expect(personas[0]).toBe("Todas");
      // R60: con JavaScript las listas filtran al elegir y el botón «Filtrar» sobra (sin JavaScript sigue: A238).
      expect(await p.getByRole("button", { name: "Filtrar", exact: true }).count()).toBe(0);

      // Un día por sección, con su encabezado en palabras (contado con el reloj real de Bogotá).
      const dias = p.locator("main section").filter({ has: p.locator("h2") });
      expect(await dias.count()).toBeGreaterThanOrEqual(1);
      for (const h of await dias.locator("h2").allInnerTexts()) {
        expect(h.trim()).toMatch(/^(Hoy|Ayer), \d{1,2} de [a-z]+$|^\d{1,2} de [a-z]+ de \d{4}$/);
      }
      const registros = dias.locator("li");
      const al_empezar = await registros.count();
      expect(al_empezar).toBeGreaterThanOrEqual(1);
      expect(al_empezar).toBeLessThanOrEqual(50);
      for (const r of await registros.allInnerTexts()) expect(CLAVE_TECNICA.test(r), `sin claves técnicas: «${r}»`).toBe(false);

      const mas = p.getByRole("link", { name: "Ver 50 más", exact: true });
      if ((await mas.count()) > 0) {
        expect(al_empezar).toBe(50);
        await mas.click();
        await p.waitForURL((url) => url.searchParams.get("ver") === "100", { timeout: NAVEGACION });
        await esperarContenido(p);
        expect(await p.locator("main section").filter({ has: p.locator("h2") }).locator("li").count()).toBeGreaterThan(50);
      }
      await sinViolacionesSerias(p, "/bitacora, escritorio");

      // Filtrar por Natalia Restrepo: solo lo suyo, o «Nada con ese filtro.».
      await ir(p, "/bitacora");
      const opcion = p.locator("select[name=persona] option").filter({ hasText: "Natalia Restrepo" }).first();
      const valor = await opcion.getAttribute("value");
      expect(valor, "Natalia está en el filtro").toBeTruthy();
      await p.locator("select[name=persona]").selectOption(valor ?? "");
      await p.waitForURL((url) => url.searchParams.get("persona") === valor, { timeout: NAVEGACION });
      await esperarContenido(p);
      const suyos = p.locator("main section").filter({ has: p.locator("h2") }).locator("li");
      if ((await suyos.count()) === 0) expect(await textoDe(p)).toContain("Nada con ese filtro.");
      else for (const r of await suyos.allInnerTexts()) expect(r).toContain("Natalia Restrepo");

      const t = await como(TELEFONO);
      await ir(t, "/bitacora");
      await sinViolacionesSerias(t, "/bitacora, teléfono");
      await sinDesbordeEnTelefono(t, "/bitacora");
    },
    PRUEBA,
  );

  // R28 (A95): las cifras del mes por sede en «Tus sedes» (ventas, compras, nómina, ICA y lo enviado a World Office),
  // con «Toda la empresa» arriba; cada cifra abre su módulo filtrado por la sede; y /limites plegado por módulo.
  it(
    "R28: «Cable» trae sus ventas del mes, el enlace abre Ventas de Cable, y /limites se lee plegado por módulo",
    async () => {
      const cable = sedeDe("Cable");
      const [suma] = await sql<{ ventas: string; empresa: string }[]>`
        select coalesce(sum(base_centavos) filter (where sede_id = ${cable}), 0)::text as ventas,
               coalesce(sum(base_centavos) filter (where sede_id is not null), 0)::text as empresa
        from ventas_pos where empresa_id = ${EMPRESA} and fecha >= '2026-10-01' and fecha < '2026-11-01'`;
      // Recién sembrada no hay ventas leídas ni documentos: cada sede dice «Sin cifras de octubre de 2026 todavía.». Con
      // `pnpm demo`, Cable trae las suyas y el enlace se toca.
      const p = await como(TELEFONO);
      await ir(p, "/panel");
      const fila = tarjetasDeSede(p).filter({ hasText: "Cable" }).first();
      const ventas = fila.locator('a[data-cifra="Ventas"]');
      const empresa = sedes(p).locator('section[aria-labelledby="toda-la-empresa"]');
      expect(await empresa.locator("h3").innerText()).toBe("Toda la empresa");
      // R49: las ventas a la vista; Compras, Nómina, ICA, En World Office y el aviso de nómina e ICA, plegados en la
      // flecha. Se abren para leerlos (el aviso ya no lleva punto final).
      const masDeLaEmpresa = empresa.locator("details[data-mas-cifras]");
      if ((await masDeLaEmpresa.count()) > 0) {
        expect(await masDeLaEmpresa.evaluate((d) => (d as HTMLDetailsElement).open), "las otras cifras empiezan plegadas").toBe(false);
        await abrir(masDeLaEmpresa);
      }
      // Sin cifras del mes, la empresa lo dice; con cifras, el aviso de nómina e ICA va junto a ellas (R49).
      if ((await masDeLaEmpresa.count()) > 0) expect(await empresa.innerText()).toContain("Nómina e ICA: cálculo sin validar por un contador");
      else expect(await empresa.innerText()).toContain("Sin cifras de octubre de 2026 todavía.");
      if ((await ventas.count()) === 0) {
        expect(BigInt(suma!.ventas), "sin cifras solo si Cable no vendió").toBe(0n);
        expect(await fila.innerText()).toContain("Sin cifras de octubre de 2026 todavía.");
      } else {
        await abrir(fila.locator("details[data-mas-cifras]"));
        expect(await ventas.innerText()).toContain(pesos(suma!.ventas));
        expect(await ventas.getAttribute("href")).toBe(`/modulos/conciliacion?sede=${cable}`);
        for (const [cifra, modulo] of [["Compras", "compras"], ["Nómina", "nomina"], ["ICA", "impuestos"]] as const) {
          expect(await fila.locator(`a[data-cifra="${cifra}"]`).getAttribute("href"), cifra).toBe(`/modulos/${modulo}?sede=${cable}`);
        }
        // Lo enviado de una sede no enlaza (la salida no se filtra por sede); el de toda la empresa, sí.
        expect(await fila.locator('[data-cifra="En World Office"]').innerText()).toMatch(/\d+ documentos?/);
        expect(await fila.locator('a[data-cifra="En World Office"]').count()).toBe(0);
        expect(await empresa.locator('a[data-cifra="Ventas"]').innerText()).toContain(pesos(suma!.empresa));
        expect(await empresa.locator('a[data-cifra="Ventas"]').getAttribute("href")).toBe("/modulos/conciliacion");
        expect(await empresa.locator('a[data-cifra="En World Office"]').getAttribute("href")).toBe("/salida");
      }

      // La franja de cada sede se lee sin desplazarse de lado.
      await sinDesbordeEnTelefono(p, "/panel con las cifras");
      await sinViolacionesSerias(p, "/panel con las cifras, teléfono");

      // El enlace abre Ventas de Cable: Conciliación bancaria, solo Cable, con sus ventas del mes.
      if ((await ventas.count()) > 0) {
        await ventas.click();
        await p.waitForURL((url) => url.pathname === "/modulos/conciliacion" && url.searchParams.get("sede") === cable, { timeout: NAVEGACION });
        await esperarContenido(p);
      } else {
        await ir(p, `/modulos/conciliacion?sede=${cable}`);
      }
      await expect(p.getByRole("heading", { level: 1 }).innerText()).resolves.toBe("Conciliación bancaria");
      const modulo = await textoDe(p);
      expect(modulo).toContain("Solo Cable.");
      expect(modulo).toContain(`Ventas de octubre de 2026: ${pesos(suma!.ventas)}.`);
      expect(await p.getByRole("link", { name: "Ver todas las sedes" }).getAttribute("href")).toBe("/modulos/conciliacion?pestana=fuentes");
      // Las pestañas conservan la sede.
      expect(await p.getByRole("navigation", { name: "Pestañas del módulo" }).getByRole("link").first().getAttribute("href")).toContain(`sede=${cable}`);
      // Ninguna fila visible de otra sede (las opciones del formulario para cargar sí las nombran; Next deja oculta la
      // página anterior).
      for (const otra of ["Centro", "Circunvalar"]) expect(await p.locator("main").getByText(new RegExp(`^${otra}$`)).and(p.locator(":not(option)")).filter({ visible: true }).count(), otra).toBe(0);
      await sinDesbordeEnTelefono(p, "/modulos/conciliacion?sede=");
      await sinViolacionesSerias(p, "/modulos/conciliacion?sede=, teléfono");

      // /limites (R54): «Por módulo» es un bloque plegado con una fila por módulo; cada fila abre el panel del módulo
      // por dirección (?panel=modulo-<clave>). Lo que todavía no existe diría con qué bloque llega.
      await ir(p, "/limites");
      const porModulo = p.locator('details[data-limites="modulos"]');
      expect(await porModulo.evaluate((d) => (d as HTMLDetailsElement).open)).toBe(false);
      expect(await porModulo.locator("a[data-panel-abre]").count()).toBe(8);
      const panelDe = async (modulo: string): Promise<string> => {
        await ir(p, `/limites?panel=modulo-${modulo}`);
        const d = p.locator("dialog#limite");
        await expect.poll(() => d.evaluate((x) => (x as HTMLDialogElement).open)).toBe(true);
        return d.innerText();
      };
      // R31 construyó la tarjeta, R32 el crédito bancario y R33 el extracto entero: Conciliación ya no tiene nada en
      // camino y dice quién causa y concilia. R35 agrupó el ajuste de inventario y le dio un camino al sobrante:
      // Inventarios tampoco tiene nada en camino. R36 dijo a qué proveedor pedir y la sede ve su sugerencia: Planeación
      // tampoco tiene nada en camino. R37 pagó los domingos y festivos, R38 liquidó las prestaciones y R39 cruzó la
      // planilla PILA: Nómina tampoco tiene nada en camino.
      const conciliacion = await panelDe("conciliacion");
      expect(conciliacion).toMatch(/World Office causa y concilia; la plataforma controla que esté bien/);
      expect(conciliacion).not.toMatch(/Llega en una próxima versión|\(R3[123]\)/);
      const inventarios = await panelDe("inventarios");
      expect(inventarios).toMatch(/una salida de almacén por sede y conteo, con un renglón por producto/i);
      expect(inventarios).toMatch(/Se descarga y se digita como entrada de almacén en World Office; la plataforma lo da por hecho cuando World Office muestra la existencia/);
      expect(inventarios).toMatch(/Lleva el aseo y los empaques como inventario/);
      expect(inventarios).not.toMatch(/Llega en una próxima versión|\(R3[45]\)/);
      const planeacion = await panelDe("planeacion");
      expect(planeacion).toMatch(/al proveedor de la última compra/);
      expect(planeacion).not.toMatch(/Llega en una próxima versión|\(R36\)/);
      const nomina = await panelDe("nomina");
      expect(nomina).toMatch(/Cruza la planilla PILA que liquidó el operador, persona por persona y subsistema por subsistema/);
      expect(nomina).not.toMatch(/Llega en una próxima versión|\(R39\)/);
      expect(nomina).toMatch(/Liquida la prima de junio y diciembre/);
      expect(nomina).toMatch(/la sede dice en «Mi sede» si las horas fueron de día o de noche/i);
      expect(nomina).not.toMatch(/\(R3[78]\)/);
      for (const t of [conciliacion, inventarios, planeacion, nomina]) expect(t).not.toMatch(/otro bloque|el bloque que los? propone|Los registra el contador/i);
      await ir(p, "/limites");
      const todo = await p.locator("main").textContent();
      expect(todo).not.toMatch(/otro bloque|el bloque que los? propone|Los registra el contador/i);
      await sinDesbordeEnTelefono(p, "/limites");
      await sinViolacionesSerias(p, "/limites, teléfono");
    },
    PRUEBA,
  );

  // [S] no hay siembra de 8 sedes; la variante compacta la cubre nucleo/inicio.test.ts
  it.skip("con 8 sedes, «Tus sedes» pasa a la variante compacta", () => undefined);
});
