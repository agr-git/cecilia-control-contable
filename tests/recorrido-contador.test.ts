// R19: el inicio del contador, un caso que le pasaron, la nómina por sede con sus novedades y el cierre y la reapertura
// de una sede, en un navegador de verdad (Playwright con Chromium), en el escritorio (1280×800). Cubre: Hernán entra y
// llega a /inicio con «Te toca a ti», «Necesita atención · N» agrupado por motivo con quién actúa, «Cierre de <mes>» y
// «Esperando a otros», y axe en 0; las frutas de Cable que le pasó Natalia, con «Cómo llegó hasta ti» y lo que cuesta
// en documentos del cupo; incluir una novedad y validar una sede («Validar y pasar a la dueña»); la nómina de
// Circunvalar que devolvió la dueña, con su motivo, validada otra vez y en «Espera a la dueña»; Cable desde /cierre con
// «Fuera de la plataforma» (y cerrarla si sus 7 partes están listas) y Circunvalar con «Cerrar el mes» inactivo y su
// razón; reabrir una sede cerrada con su motivo y que la dueña vea el aviso en su inicio. R50: todo eso va al pie de la
// tarjeta de cada sede en /cierre (antes, en la pantalla de la sede).
// Sirve con la base sembrada (`pnpm sembrar`) o con la del demo (`pnpm demo`). Lo que la base no trae (un traspaso, una
// novedad, una nómina por validar o devuelta, una sede cerrada) hace que su caso se salte diciendo por qué; el caso 5
// (Circunvalar con «Cerrar» inactivo) corre con las dos.
// ESCRIBE EN LA BASE: los casos 2 (solo si lo pasado es un recibo, las frutas), 3, 4, 5 (solo si Cable está lista) y 6. Corren en serie y, al terminar, la prueba
// devuelve la nómina, los traspasos, las novedades y los periodos de la empresa a como estaban al empezar, y borra los
// avisos y la bitácora que dejó.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/recorrido-contador.test.ts
// Sin URL_APP (o sin ENTORNO=pruebas) queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { URL_APP } from "./_navegador";
import { EMPRESA, idDe, sedeDe } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const ESCRITORIO = { width: 1280, height: 800 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const HERNAN = "Hernán Ospina";
const CECILIA = "Cecilia Marulanda";
const SEDES = ["Centro", "Cable", "Circunvalar"] as const;
type NombreDeSede = (typeof SEDES)[number];
const MOTIVO_DE_PRUEBA = "Prueba R19: revisar otra vez la nómina de octubre.";
const COSTO = /(usa 1 de los \d+ documentos que quedan este mes|usa el último documento que queda este mes|no quedan documentos este mes)/;

// ---------------------------------------------------------------------------------------------------------------
// Utilidades del navegador (las de tests/recorrido-tu-dia.test.ts)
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

const enUnaLinea = (t: string): string => t.replace(/\s+/g, " ").trim();
const textoDe = async (l: Locator): Promise<string> => enUnaLinea(await l.innerText());
// R53: la página del documento pliega «Líneas», «Por qué quedó así», «Historia» y lo demás (`details[data-bloque]`):
// para leerla entera como antes, se abren sus bloques y se lee el texto de `main`.
async function textoDelDocumento(pagina: Page): Promise<string> {
  await pagina.locator("main details[data-bloque]").evaluateAll((bloques) => {
    for (const b of bloques) (b as HTMLDetailsElement).open = true;
  });
  return textoDe(pagina.locator("main"));
}

// R56: la página de módulo lleva cada reporte de «Por revisar» en una fila («título», «Sede X · mes», «N filas») y su
// nota y su tabla en un <dialog id="reporte-<id>">, cerrado en el HTML (un <dialog> cerrado no sale en innerText).
// abrirReporte toca la fila cuyo texto empieza por el título y la sede (o «Toda la empresa») con el mes, espera el panel
// abierto y lo devuelve; cerrarPanel lo cierra con Escape y espera la dirección sin ?panel.
const escapar = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
async function abrirReporte(p: Page, titulo: string, detalle: string): Promise<Locator> {
  const fila = p.getByRole("list", { name: "Reportes" }).locator("li").filter({ hasText: new RegExp(`^\\s*${escapar(titulo)}\\s+${escapar(detalle)}`) });
  expect(await fila.count(), `la fila del reporte «${titulo} · ${detalle}»`).toBe(1);
  await fila.getByRole("button").click();
  const panel = p.locator("dialog[open]");
  await panel.waitFor({ timeout: NAVEGACION });
  expect(await textoDe(panel.locator("h2").first())).toContain(`${titulo} · ${detalle}`);
  return panel;
}
async function cerrarPanel(p: Page): Promise<void> {
  await p.keyboard.press("Escape");
  await p.locator("dialog[open]").waitFor({ state: "detached", timeout: NAVEGACION });
  await p.waitForURL((url) => !url.searchParams.has("panel"), { timeout: NAVEGACION });
}
// R57: en Inventarios cada conteo es una fila por clase («Empaques (6)», con la sede y el título del reporte debajo);
// su panel trae la nota y la tabla de esa clase, con cinco columnas a la vista y las demás en «Ver todas las columnas».
async function conLaClase(p: Page, clase: string, titulo: string, sede: string, mes: string): Promise<string> {
  const fila = p.getByRole("list", { name: "Reportes" }).locator("li").filter({ hasText: new RegExp(`^\\s*${escapar(clase)} \\(\\d+\\)\\s+${escapar(sede)} · ${escapar(titulo)}`) });
  expect(await fila.count(), `la fila de «${clase}» de «${titulo} · ${sede}»`).toBe(1);
  await fila.getByRole("button").click();
  const panel = p.locator("dialog[open]");
  await panel.waitFor({ timeout: NAVEGACION });
  expect(await textoDe(panel.locator("h2").first())).toContain(`${titulo} · ${sede} · ${mes}`);
  const todas = panel.locator("details[data-columnas] > summary");
  if ((await todas.count()) > 0) await todas.click();
  return `${await textoDe(p.locator("main"))} ${await textoDe(panel)}`;
}
// R56: cada caso de «Necesita atención» es una fila (li[data-caso]) que abre su panel por dirección (?panel=caso-<id>),
// con sus datos y «Qué sigue:». Junta el texto de la lista y el de cada panel de los casos con ese motivo.
async function textoDeLosCasos(p: Page, motivo: string): Promise<string> {
  const filas = p.locator("main li[data-caso]").filter({ hasText: motivo });
  const ids = await filas.evaluateAll((ls) => ls.map((l) => l.getAttribute("data-caso") ?? ""));
  expect(ids.length, `casos de «${motivo}»`).toBeGreaterThan(0);
  let texto = await textoDe(p.locator("main"));
  for (const id of ids) {
    await p.locator(`main li[data-caso="${id}"]`).getByRole("link").click();
    await p.waitForURL((url) => url.searchParams.get("panel") === `caso-${id}`, { timeout: NAVEGACION });
    const panel = p.locator(`dialog#caso-${id}[open]`);
    await panel.waitFor({ timeout: NAVEGACION });
    texto += ` ${await textoDe(panel)}`;
    await cerrarPanel(p);
  }
  return texto;
}

// axe con las reglas de WCAG 2.2 AA, como scripts/capturas.ts. «Axe en 0» (R19, hecho cuando 5): ninguna violación.
async function sinViolaciones(pagina: Page, donde: string): Promise<void> {
  const axe = await new AxeBuilder({ page: pagina }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id} [${v.impact ?? ""}] (${v.nodes.length})`), `axe en ${donde}`).toEqual([]);
}

// R50: abre la tarjeta de una sede en /cierre (un <details>), tocando su cabecera si está plegada. En el escritorio la
// página las abre sola al cargar; se reintenta por si ese efecto llega entre la lectura y el toque.
async function abrirTarjeta(p: Page, tarjeta: Locator): Promise<void> {
  for (let intento = 0; intento < 3; intento += 1) {
    if (await tarjeta.evaluate((d) => (d as HTMLDetailsElement).open)) return;
    await tarjeta.locator(":scope > summary").click();
    await p.waitForTimeout(300);
  }
  if (!(await tarjeta.evaluate((d) => (d as HTMLDetailsElement).open))) throw new Error("la tarjeta de la sede no abre");
}

// Las secciones del inicio del contador, por el encabezado que las nombra.
const teToca = (p: Page): Locator => p.locator('section[aria-labelledby="te-toca"]');
const atencion = (p: Page): Locator => p.locator('[aria-labelledby="atencion"]');
const espera = (p: Page): Locator => p.locator('[aria-labelledby="espera"]');
// La nómina del contador, por sede y sus novedades.
const porSede = (p: Page): Locator => p.locator('section[aria-labelledby="por-sede"] > ul > li');
const filaDeSede = (p: Page, sede: string): Locator => porSede(p).filter({ has: p.locator("h3", { hasText: new RegExp(`^${sede}$`) }) });
const novedades = (p: Page): Locator => p.locator('section[aria-labelledby="novedades-t"]');
const VALIDAR = "Validar y pasar a la dueña";
// «Validar y pasar a la dueña» activo (con novedades sin decidir queda inactivo, con «Primero decide …» al lado).
const validarActivo = (l: Page | Locator): Locator => l.locator('button:not([aria-disabled="true"])', { hasText: VALIDAR });

// ---------------------------------------------------------------------------------------------------------------
// Lo que se guarda al empezar para devolverlo igual al terminar
// ---------------------------------------------------------------------------------------------------------------

type Fila = Record<string, string | null>;

describe.skipIf(!activa)("recorrido del contador, en el escritorio (R19)", () => {
  let navegador: Browser;
  let sql: Base;
  let inicio = "";
  let esDemo = false;
  let llegada = "";
  const sesiones = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  const contextos: BrowserContext[] = [];
  const llegadas = new Map<string, string>();
  // Lo que la prueba puede tocar, como estaba al empezar.
  let nominas: Fila[] = [];
  let traspasos: Fila[] = [];
  let novedadesAntes: Fila[] = [];
  let periodos: Fila[] = [];
  // La sede que cerró el caso 5, para que el caso 6 la reabra antes que una cerrada por la siembra o el demo.
  let cerradaPorLaPrueba: NombreDeSede | null = null;

  async function como(nombre: string): Promise<Page> {
    const clave = nombre;
    if (!sesiones.has(clave)) {
      const c = await navegador.newContext({ viewport: ESCRITORIO, locale: "es-CO" });
      contextos.push(c);
      const p = await c.newPage();
      await ir(p, "/ingreso");
      await p.getByLabel("Correo").fill(correoDe(nombre));
      await p.getByLabel("Contraseña", { exact: true }).fill(contrasenaDePrueba());
      await p.getByRole("button", { name: "Ingresar", exact: true }).click();
      await p.waitForURL((url) => !url.pathname.startsWith("/ingreso"), { timeout: NAVEGACION });
      await esperarContenido(p);
      llegadas.set(clave, new URL(p.url()).pathname);
      sesiones.set(clave, await c.storageState());
      await c.close();
    }
    const contexto = await navegador.newContext({ viewport: ESCRITORIO, locale: "es-CO", storageState: sesiones.get(clave) });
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

  const comoHernan = async (): Promise<Page> => {
    const p = await como(HERNAN);
    llegada = llegadas.get(HERNAN) ?? "";
    return p;
  };

  // Abre la tarjeta de una sede en la lista de /cierre (no por su dirección; R50: antes, su pantalla). Devuelve la
  // tarjeta y el mes que se ve («octubre de 2026»), leído del panel «Fuera de la plataforma» de esa sede.
  async function abrirSedeDesdeElCierre(p: Page, sede: NombreDeSede): Promise<{ tarjeta: Locator; mes: string }> {
    await ir(p, "/cierre");
    const tarjeta = p.locator(`main li[data-sede="${sedeDe(sede)}"] > details[data-tarjeta-sede]`);
    if ((await tarjeta.count()) !== 1) throw new Error(`/cierre no tiene la tarjeta de ${sede}: ${(await p.locator("main").innerText()).slice(0, 300)}`);
    await abrirTarjeta(p, tarjeta);
    const mes = /· (.+)$/.exec(await textoDe(p.locator(`#fuera-${sedeDe(sede)}-titulo`)))?.[1] ?? "";
    return { tarjeta, mes };
  }

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    const [ahora] = await sql<{ t: string }[]>`select now()::text as t`;
    inicio = ahora?.t ?? "";
    // La base del demo: la misma marca que exigen tests/recorrido-demo.test.ts y tests/recorrido-tu-dia.test.ts.
    const [marca] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where empresa_id = ${EMPRESA} and estado = 'confirmado' and cuerpo ->> 'operacion' = 'editarCompra'`;
    esDemo = (marca?.n ?? 0) === 1;
    nominas = await sql<Fila[]>`
      select id::text as id, estado, validado_en::text as validado_en, validado_por::text as validado_por,
             aprobado_en::text as aprobado_en, aprobado_por::text as aprobado_por
      from documentos where empresa_id = ${EMPRESA} and modulo = 'nomina'`;
    traspasos = await sql<Fila[]>`
      select id::text as id, estado, resuelto_por::text as resuelto_por, resuelto_en::text as resuelto_en, resuelto_como
      from traspasos where empresa_id = ${EMPRESA}`;
    novedadesAntes = await sql<Fila[]>`
      select id::text as id, estado, revisada_por::text as revisada_por, revisada_en::text as revisada_en, documento_id::text as documento_id
      from novedades_nomina where empresa_id = ${EMPRESA}`;
    periodos = await sql<Fila[]>`
      select id::text as id, estado, cerrado_por::text as cerrado_por, cerrado_en::text as cerrado_en,
             reabierto_por::text as reabierto_por, reabierto_en::text as reabierto_en, motivo_reapertura
      from periodos where empresa_id = ${EMPRESA}`;
  }, 180_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    if (!sql || !inicio) return;
    try {
      const desde = sql`${inicio}::timestamptz`;
      const json = (filas: Fila[]): string => JSON.stringify(filas);
      // 1. Los periodos que la prueba cerró (o creó) vuelven a abrirse primero: un periodo cerrado no deja cambiar sus
      //    documentos.
      const ids = periodos.map((f) => f.id ?? "");
      if (ids.length > 0) await sql`delete from periodos where empresa_id = ${EMPRESA} and id not in ${sql(ids)}`;
      else await sql`delete from periodos where empresa_id = ${EMPRESA}`;
      await sql`
        update periodos p set estado = x.estado, cerrado_por = x.cerrado_por, cerrado_en = x.cerrado_en,
               reabierto_por = x.reabierto_por, reabierto_en = x.reabierto_en, motivo_reapertura = x.motivo_reapertura
        from jsonb_to_recordset(${json(periodos)}::text::jsonb) as x(id uuid, estado text, cerrado_por uuid, cerrado_en timestamptz, reabierto_por uuid, reabierto_en timestamptz, motivo_reapertura text)
        where p.id = x.id and x.estado = 'abierto'
          and (p.estado, p.cerrado_por, p.cerrado_en, p.reabierto_por, p.reabierto_en, p.motivo_reapertura) is distinct from (x.estado, x.cerrado_por, x.cerrado_en, x.reabierto_por, x.reabierto_en, x.motivo_reapertura)`;
      // 2. La nómina, los traspasos y las novedades, solo lo que cambió.
      await sql`
        update documentos d set estado = x.estado, validado_en = x.validado_en, validado_por = x.validado_por, aprobado_en = x.aprobado_en, aprobado_por = x.aprobado_por
        from jsonb_to_recordset(${json(nominas)}::text::jsonb) as x(id uuid, estado text, validado_en timestamptz, validado_por uuid, aprobado_en timestamptz, aprobado_por uuid)
        where d.id = x.id
          and (d.estado, d.validado_en, d.validado_por, d.aprobado_en, d.aprobado_por) is distinct from (x.estado, x.validado_en, x.validado_por, x.aprobado_en, x.aprobado_por)`;
      // R30: los cruces de anticipos que propuso el caso 7 (por revisar), antes de volver a cerrar los periodos.
      await sql`delete from documentos where empresa_id = ${EMPRESA} and modulo = 'egresos' and tipo_documento = 'CC' and creado_en >= ${desde} and estado = 'en_revision'`;
      await sql`delete from traspasos where empresa_id = ${EMPRESA} and creado_en >= ${desde}`;
      await sql`
        update traspasos t set estado = x.estado, resuelto_por = x.resuelto_por, resuelto_en = x.resuelto_en, resuelto_como = x.resuelto_como
        from jsonb_to_recordset(${json(traspasos)}::text::jsonb) as x(id uuid, estado text, resuelto_por uuid, resuelto_en timestamptz, resuelto_como text)
        where t.id = x.id and (t.estado, t.resuelto_por, t.resuelto_en, t.resuelto_como) is distinct from (x.estado, x.resuelto_por, x.resuelto_en, x.resuelto_como)`;
      await sql`
        update novedades_nomina n set estado = x.estado, revisada_por = x.revisada_por, revisada_en = x.revisada_en, documento_id = x.documento_id
        from jsonb_to_recordset(${json(novedadesAntes)}::text::jsonb) as x(id uuid, estado text, revisada_por uuid, revisada_en timestamptz, documento_id uuid)
        where n.id = x.id and (n.estado, n.revisada_por, n.revisada_en, n.documento_id) is distinct from (x.estado, x.revisada_por, x.revisada_en, x.documento_id)`;
      // 3. Los periodos que estaban cerrados (y la prueba reabrió) vuelven a cerrarse como estaban.
      await sql`
        update periodos p set estado = x.estado, cerrado_por = x.cerrado_por, cerrado_en = x.cerrado_en,
               reabierto_por = x.reabierto_por, reabierto_en = x.reabierto_en, motivo_reapertura = x.motivo_reapertura
        from jsonb_to_recordset(${json(periodos)}::text::jsonb) as x(id uuid, estado text, cerrado_por uuid, cerrado_en timestamptz, reabierto_por uuid, reabierto_en timestamptz, motivo_reapertura text)
        where p.id = x.id and x.estado = 'cerrado'
          and (p.estado, p.cerrado_por, p.cerrado_en, p.reabierto_por, p.reabierto_en, p.motivo_reapertura) is distinct from (x.estado, x.cerrado_por, x.cerrado_en, x.reabierto_por, x.reabierto_en, x.motivo_reapertura)`;
      // 4. Los avisos de la reapertura y la bitácora del contador que dejó la prueba.
      await sql`delete from avisos where empresa_id = ${EMPRESA} and creado_en >= ${desde}`;
      await sql`delete from bitacora where empresa_id = ${EMPRESA} and creado_en >= ${desde} and quien = ${idDe("contador")}`;
      // 5. R42: lo que la prueba cargó al histórico y su archivo.
      await sql`delete from historico_documentos where empresa_id = ${EMPRESA} and cargado_en >= ${desde}`;
      await sql`delete from historico_terceros t where t.empresa_id = ${EMPRESA} and not exists (select 1 from historico_renglones r where r.empresa_id = t.empresa_id and r.tercero_nit = t.tercero_nit)`;
      await sql`delete from fuentes where empresa_id = ${EMPRESA} and modulo = 'migracion' and cargada_en >= ${desde}`;
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 180_000);

  // Los casos que escriben dependen del estado que dejan los anteriores: en serie y en el orden del archivo (Vitest 5
  // no tiene describe.sequential; lo mismo se pide con las opciones de la suite: sin concurrencia ni barajar).
  describe("Hernán Ospina, el contador", { concurrent: false, shuffle: false }, () => {
    // -----------------------------------------------------------------------------------------------------------
    // 1. El inicio (solo lee)
    // -----------------------------------------------------------------------------------------------------------

    it(
      "Hernán entra y llega a /inicio: «Hola, Hernán», «Te toca a ti», «Necesita atención» plegado con «n tuyos · n de la sede · n de la auxiliar» y una fila por motivo con quién actúa, «Cierre de <mes>» con sus sedes y «Esperando a otros» plegado; axe en 0",
      async () => {
        const p = await comoHernan();
        expect(llegada, "el contador llega a su inicio").toBe("/inicio");
        await ir(p, "/inicio");
        expect(await textoDe(p.getByRole("heading", { level: 1 }).first())).toBe("Hola, Hernán");

        // Te toca a ti: con algo, su número y un botón por fila; sin nada, «No te toca nada hoy».
        const tituloTeToca = await textoDe(p.locator("#te-toca"));
        const filas = teToca(p).locator("ul > li");
        const n = await filas.count();
        if (n === 0) expect(tituloTeToca).toBe("No te toca nada hoy");
        else {
          expect(tituloTeToca).toBe(`Te toca a ti ${n}`);
          for (let i = 0; i < n; i += 1) expect(await filas.nth(i).getByRole("link").count(), `la fila ${i + 1} de «Te toca a ti» tiene su botón`).toBe(1);
        }

        // Necesita atención: R59 (maqueta 84-contador.js) plegado, con «n tuyos · n de la sede · n de la auxiliar» en la
        // cabecera; al abrir, una fila por motivo con su número y quién actúa. Antes: una tabla de cuatro columnas con
        // «Necesita atención · N» y la frase «Agrupado por motivo: …». La suma y quién actúa se comprueban igual.
        expect(await textoDe(p.locator("#atencion"))).toBe("Necesita atención");
        const plegado = p.locator("details#necesita-atencion");
        expect(await plegado.evaluate((d) => (d as HTMLDetailsElement).open), "«Necesita atención» llega plegado").toBe(false);
        const cabecera = await textoDe(plegado.locator("summary"));
        await plegado.locator("summary").click();
        const grupos = atencion(p).locator("li[data-grupo]");
        if (!/Nada/.test(cabecera)) {
          const deCabecera = (re: RegExp): number => Number(re.exec(cabecera)?.[1] ?? "0");
          let tuyos = 0;
          let sede = 0;
          let auxiliar = 0;
          expect(await grupos.count(), "una fila por motivo").toBeGreaterThan(0);
          for (let i = 0; i < (await grupos.count()); i += 1) {
            const fila = grupos.nth(i);
            expect(await fila.getByRole("link").count(), `el motivo ${i + 1} es un enlace`).toBe(1);
            const casos = Number(await textoDe(fila.locator("b.cifra")));
            const quien = await textoDe(fila);
            expect(quien, `quién actúa en el grupo ${i + 1}`).toMatch(/(Te toca a ti|Espera a la sede|Lo revisa la auxiliar)$/);
            if (/Te toca a ti$/.test(quien)) tuyos += casos;
            else if (/Espera a la sede$/.test(quien)) sede += casos;
            else auxiliar += casos;
          }
          expect([tuyos, sede, auxiliar], "los grupos suman lo que dice la cabecera").toEqual([deCabecera(/(\d+) tuyos?/), deCabecera(/(\d+) de la sede/), deCabecera(/(\d+) de la auxiliar/)]);
        } else {
          expect(await textoDe(atencion(p))).toContain("Nada necesita atención.");
        }

        // Cierre de <mes>: una fila por sede, cada una un enlace a su pantalla.
        expect(await textoDe(p.locator("#cierre"))).toMatch(/^Cierre de [a-záéíóú]+$/);
        const cierre = p.locator('[aria-labelledby="cierre"]');
        for (const sede of SEDES) {
          const enlace = cierre.locator(`a[href^="/cierre/${sedeDe(sede)}"]`);
          expect(await enlace.count(), `${sede} en el cierre`).toBe(1);
          // R59: la tarjeta de R49 y R50 («N de 7 partes»); lo que le falta, solo para el lector.
          expect(await textoDe(enlace)).toMatch(/\d de 7 partes/);
        }

        // Esperando a otros: cada cosa con su estado, o «Nada espera a otra persona.». R59: plegado, con su número.
        expect(await textoDe(p.locator("#espera"))).toBe("Esperando a otros");
        await espera(p).locator("summary").click();
        const esperas = espera(p).locator("ul > li");
        if ((await esperas.count()) === 0) expect(await textoDe(espera(p))).toContain("Nada espera a otra persona.");
        else for (let i = 0; i < (await esperas.count()); i += 1) expect(await textoDe(esperas.nth(i))).toMatch(/(Espera a la dueña|Espera a la sede|Espera respuesta|Lo tiene .+)$/);

        if (esDemo) {
          const texto = await textoDe(teToca(p));
          expect(texto, "las frutas que le pasó Natalia").toMatch(/Te lo pasó Natalia/);
          expect(texto, "la nómina que le devolvió la dueña").toMatch(/te devolvió la nómina de Circunvalar/);
          expect(texto, "las novedades de las sedes").toMatch(/novedad(es)? de nómina/);
        }
        await sinViolaciones(p, "/inicio");
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // 2. Un caso que le pasaron. Con las frutas (un recibo de la sede), ESCRIBE EN LA BASE: lo resuelve con «Dejarlo
    //    como llegó» (traspaso_resolver; el traspaso vuelve a «abierto» en afterAll). Con un documento, solo lee.
    // -----------------------------------------------------------------------------------------------------------

    it(
      "las frutas de Cable que le pasó Natalia: «Resolverlo» abre el caso con «Cómo llegó hasta ti» (la sede, la auxiliar con su nota, «Decides.») y lo que cuesta en documentos del cupo; «Dejarlo como llegó» lo resuelve",
      async (contexto) => {
        const [abierto] = await sql<{ n: number }[]>`
          select count(*)::int as n from traspasos where empresa_id = ${EMPRESA} and tipo = 'pasar_al_contador' and estado = 'abierto'`;
        if ((abierto?.n ?? 0) === 0) {
          contexto.skip("Nadie le ha pasado un caso al contador en esta base (sin traspaso «pasar_al_contador» abierto; lo deja `pnpm demo`).");
          return;
        }
        const p = await comoHernan();
        await ir(p, "/inicio");
        const pasados = teToca(p).locator("ul > li").filter({ hasText: /^Te lo pasó / });
        expect(await pasados.count(), "«Te toca a ti» trae lo que le pasaron").toBeGreaterThan(0);
        // Las frutas de Cable, si están; si no, el primero que le pasaron.
        const frutas = pasados.filter({ hasText: /aguacates/ });
        const fila = (await frutas.count()) > 0 ? frutas.first() : pasados.first();
        const texto = await textoDe(fila);
        expect(texto).toMatch(/^Te lo pasó Natalia Restrepo: /);
        if (esDemo) {
          expect(texto, "la sede y la nota de Natalia").toContain("Cable");
          expect(texto).toContain("«Llegaron seis aguacates menos. ¿Pedimos nota crédito o lo dejamos así?»");
        }
        const resolver = fila.getByRole("link", { name: "Resolverlo" });
        expect(await resolver.count()).toBe(1);
        await resolver.click();
        await p.waitForURL((url) => url.pathname.startsWith("/documentos/"), { timeout: NAVEGACION });
        await esperarContenido(p);
        const ruta = new URL(p.url()).pathname;

        // R53: lo que le pasó la auxiliar, en una línea a la vista; el recorrido completo, en el bloque plegado «Cómo
        // llegó hasta ti» (antes, una sección abierta con el caso dentro). El caso («Decide cómo queda»), a la vista en
        // su sección; lo que cuesta aprobarlo, en el «?» de «Aprobar este documento».
        const teLoPaso = p.locator("p[data-te-lo-paso]");
        expect(await teLoPaso.count(), "«Te lo pasó …», a la vista").toBe(1);
        expect(await textoDe(teLoPaso)).toMatch(/^Te lo pasó Natalia: «.*»$/);
        if (esDemo) expect(await textoDe(teLoPaso)).toContain("«Llegaron seis aguacates menos. ¿Pedimos nota crédito o lo dejamos así?»");
        // Cada paso del hilo: quién (Sede, Auxiliar, Tú) y lo que pasó. El plegable llega cerrado: se abre para leerlo.
        const hilo = p.locator('details[data-bloque="llego"]');
        const pasosDelHilo = async (): Promise<{ quien: string; texto: string }[]> => {
          if (!(await hilo.evaluate((d) => (d as HTMLDetailsElement).open))) await hilo.locator(":scope > summary").click();
          const items = hilo.locator("ol > li");
          const pasos: { quien: string; texto: string }[] = [];
          for (let i = 0; i < (await items.count()); i += 1) {
            const partes = items.nth(i).locator(":scope > span");
            pasos.push({ quien: await textoDe(partes.nth(0)), texto: await textoDe(partes.nth(1)) });
          }
          return pasos;
        };
        expect(await hilo.count(), `el caso dice cómo llegó (${ruta})`).toBe(1);
        expect(await hilo.evaluate((d) => (d as HTMLDetailsElement).open), "«Cómo llegó hasta ti» llega plegado").toBe(false);
        expect(await textoDe(p.locator("h2#hilo"))).toBe("Cómo llegó hasta ti");
        const pasos = await pasosDelHilo();
        // El resumen del plegable nombra quién pasó por él («Sede, Auxiliar, Tú»).
        expect(await textoDe(hilo.locator(":scope > summary"))).toContain([...new Set(pasos.map((x) => x.quien))].join(", "));
        const auxiliar = pasos.find((x) => x.quien === "Auxiliar");
        expect(auxiliar?.texto, `el paso de la auxiliar en ${JSON.stringify(pasos)}`).toMatch(/^Natalia Restrepo, .+, te lo pasó(: «.+»|\.)$/);
        expect(pasos.at(-1), "el último paso").toEqual({ quien: "Tú", texto: "Decides." });
        if (esDemo) {
          expect(pasos[0]?.quien, "lo que dijo la sede, primero").toBe("Sede");
          expect(auxiliar?.texto).toContain("«Llegaron seis aguacates menos. ¿Pedimos nota crédito o lo dejamos así?»");
        }

        const caso = p.locator("section[data-caso]");
        const dejarlo = caso.getByRole("button", { name: "Dejarlo como llegó" });
        if ((await dejarlo.count()) === 0) {
          // Un documento que le pasaron: aprobarlo sale a World Office y usa un documento del cupo. No se oprime. Lo
          // que cuesta va en el «?» de aprobar.
          const queAprobar = p.locator('div[data-acciones] details:has(> summary[aria-label="Qué es esto: Qué pasa al aprobar"])');
          expect(await queAprobar.count(), "el «?» de aprobar").toBe(1);
          expect(enUnaLinea((await queAprobar.textContent()) ?? ""), "lo que cuesta decidir").toMatch(new RegExp(`Si lo apruebas, sale a World Office: ${COSTO.source}`));
          expect(await p.locator('section[aria-labelledby="decidir"]').count()).toBe(1);
          await sinViolaciones(p, "el caso que le pasaron");
          return;
        }

        // Las frutas (un recibo de la sede): dos salidas, ninguna usa documentos del cupo.
        const decidir = await textoDe(caso);
        expect(decidir).toContain("Decide cómo queda");
        expect(decidir).toContain("Ninguna de las dos usa documentos del cupo: la compra ya la causó World Office.");
        expect(await caso.getByRole("button", { name: "Pedirle la nota crédito al proveedor" }).count()).toBe(1);
        expect(enUnaLinea((await p.locator("main").textContent()) ?? ""), "no ofrece aprobarlo con costo").not.toMatch(/Si lo apruebas, sale a World Office/);
        await sinViolaciones(p, "el caso que le pasaron");

        // ESCRIBE: lo resuelve.
        await dejarlo.click();
        await p.waitForURL((url) => url.pathname === ruta && (url.searchParams.get("aviso") ?? "").startsWith("Lo dejaste como llegó"), { timeout: NAVEGACION });
        await esperarContenido(p);
        expect(await textoDe(p.locator("main"))).toContain("Lo dejaste como llegó: la compra queda como la causó World Office. Natalia lo ve resuelto.");
        expect((await pasosDelHilo()).at(-1), "el hilo lo da por resuelto").toEqual({ quien: "Tú", texto: "Lo resolviste." });
        expect(await p.locator("section[data-caso]").getByRole("button", { name: "Dejarlo como llegó" }).count(), "ya no se decide otra vez").toBe(0);

        await ir(p, "/inicio");
        expect(await teToca(p).locator("ul > li").filter({ hasText: /aguacates/ }).count(), "«Te toca a ti» ya no lo trae").toBe(0);
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // 3. Incluir una novedad y validar una sede. ESCRIBE EN LA BASE (se devuelve en afterAll).
    // -----------------------------------------------------------------------------------------------------------

    it(
      "Nómina: «Incluir» una novedad de una sede (la de Brayan, de Cable, si está) y «Validar y pasar a la dueña» una sede por validar, que queda en «Espera a la dueña»",
      async (contexto) => {
        const p = await comoHernan();
        await ir(p, "/modulos/nomina");
        expect(await textoDe(p.locator("h2#por-sede"))).toMatch(/^Por sede · [a-záéíóú]+ de \d{4}$/);
        // R58: con su número al lado, como la maqueta.
        expect(await textoDe(p.locator("h2#novedades-t"))).toMatch(/^Novedades de las sedes( \d+)?$/);
        expect(await textoDe(p.locator("main"))).toContain("Cálculo sin validar por un contador");

        // R58: cada novedad es una fila; «Incluir», «Descartar» y «Preguntarle a la sede», en su panel
        // (<dialog id="novedad-<id>">). Las que se deciden traen su formulario.
        const conAcciones = novedades(p).locator('dialog[id^="novedad-"]').filter({ has: p.locator('input[name="novedad"]') });
        const porValidar = porSede(p).filter({ has: validarActivo(p) }).filter({ hasNotText: "Te la devolvió la dueña" });
        const hayNovedad = (await conAcciones.count()) > 0;
        const hayPorValidar = (await porValidar.count()) > 0;
        if (!hayNovedad && !hayPorValidar) {
          contexto.skip("Esta base no trae novedades por decidir ni una nómina por validar (recién sembrada, la nómina no está liquidada; las novedades las deja `pnpm demo`).");
          return;
        }

        if (hayNovedad) {
          // La de Cable primero (Brayan reportó desde Cable).
          const deCable = conAcciones.filter({ hasText: "Cable" });
          const fila = (await deCable.count()) > 0 ? deCable.first() : conAcciones.first();
          const id = (await fila.locator('form input[name="novedad"]').first().getAttribute("value")) ?? "";
          expect(id).toMatch(/^[0-9a-f-]{36}$/i);
          await novedades(p).locator(`[data-panel-abre="novedad-${id}"]`).click();
          await fila.waitFor({ state: "visible" });
          expect(await fila.getByRole("button", { name: /^Descartar: / }).count(), "«Descartar» en el panel").toBe(1);
          expect(await fila.locator("summary", { hasText: "Preguntarle a la sede" }).count(), "«Preguntarle a la sede» en el panel").toBe(1);
          await fila.getByRole("button", { name: /^Incluir: / }).click();
          await p.waitForURL((url) => url.pathname === "/modulos/nomina" && (url.searchParams.get("aviso") ?? "").startsWith("Incluiste la novedad"), { timeout: NAVEGACION });
          await esperarContenido(p);
          expect(await textoDe(p.locator("main"))).toContain("Incluiste la novedad: entra a la liquidación de su sede como si viniera en el archivo de novedades");
          const [guardada] = await sql<{ estado: string; revisada_por: string | null }[]>`select estado, revisada_por::text as revisada_por from novedades_nomina where id = ${id}`;
          expect(guardada?.estado, "la novedad quedó incluida").toBe("incluida");
          expect(guardada?.revisada_por, "a nombre del contador").toBe(idDe("contador"));
          expect(await novedades(p).locator(`input[name="novedad"][value="${id}"]`).count(), "ya no se decide otra vez").toBe(0);
        }

        await ir(p, "/modulos/nomina");
        // Una con novedades sin decidir no se valida: su botón queda inactivo y lo dice.
        const inactivas = porSede(p).filter({ has: p.locator('button[aria-disabled="true"]', { hasText: VALIDAR }) });
        for (let i = 0; i < (await inactivas.count()); i += 1) expect(await textoDe(inactivas.nth(i))).toMatch(/Primero decide (su novedad|sus \d+ novedades)/);
        const fila = porSede(p).filter({ has: validarActivo(p) }).filter({ hasNotText: "Te la devolvió la dueña" }).first();
        if ((await fila.count()) === 0) {
          contexto.skip(hayNovedad ? "Incluyó la novedad; esta base no trae una nómina por validar que no haya devuelto la dueña (la del demo es el caso 4)." : "Sin nómina por validar en esta base.");
          return;
        }
        const sede = await textoDe(fila.locator("h3"));
        expect(await textoDe(fila)).toContain("Por validar");
        await validarActivo(fila).click();
        await p.waitForURL((url) => (url.searchParams.get("aviso") ?? "").startsWith("Nómina validada"), { timeout: NAVEGACION });
        await ir(p, "/modulos/nomina");
        const despues = await textoDe(filaDeSede(p, sede));
        expect(despues, `${sede} después de validar`).toContain("Espera a la dueña");
        expect(despues).toMatch(/La validaste el \d+ de [a-záéíóú]+\./);
        expect(await filaDeSede(p, sede).getByRole("button", { name: VALIDAR }).count(), "ya no se valida otra vez").toBe(0);
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // 4. La nómina que devolvió la dueña. ESCRIBE EN LA BASE (se devuelve en afterAll).
    // -----------------------------------------------------------------------------------------------------------

    it(
      "la nómina de Circunvalar que devolvió la dueña: «Te la devolvió la dueña» con su motivo, «Validar y pasar a la dueña» otra vez y queda en «Espera a la dueña» (también en «Esperando a otros» del inicio)",
      async (contexto) => {
        const p = await comoHernan();
        await ir(p, "/modulos/nomina");
        const devuelta = porSede(p).filter({ hasText: "Te la devolvió la dueña" });
        if ((await devuelta.count()) === 0) {
          contexto.skip("La dueña no ha devuelto ninguna nómina en esta base (la de Circunvalar la devuelve `pnpm demo`).");
          return;
        }
        const fila = devuelta.first();
        const sede = await textoDe(fila.locator("h3"));
        if (esDemo) expect(sede).toBe("Circunvalar");
        const texto = await textoDe(fila);
        expect(texto, "quién, cuándo y su motivo").toMatch(/Cecilia Marulanda, .+: «.+»\. Al validarla otra vez, vuelve a ella\./);
        if (esDemo) expect(texto).toContain("«Las horas extra de Circunvalar no coinciden con los turnos que me mandó Luz Dary. Revísalas, por favor.»");

        // En el inicio también: «… te devolvió la nómina de <sede>» con «Revisarla».
        const enInicio = await comoHernan();
        await ir(enInicio, "/inicio");
        const item = teToca(enInicio).locator("ul > li").filter({ hasText: new RegExp(`te devolvió la nómina de ${sede}`) });
        expect(await item.count(), "«Te toca a ti» la trae").toBe(1);
        expect(await item.getByRole("link", { name: "Revisarla" }).getAttribute("href")).toBe("/modulos/nomina#devuelta");
        await enInicio.close();

        if ((await validarActivo(fila).count()) === 0) {
          expect(await textoDe(fila), "por qué no se valida todavía").toMatch(/Primero decide (su novedad|sus \d+ novedades)/);
          contexto.skip(`La nómina devuelta de ${sede} tiene novedades de su mes sin decidir: «Validar y pasar a la dueña» está inactivo (se comprobó su razón).`);
          return;
        }
        await validarActivo(fila).click();
        await p.waitForURL((url) => (url.searchParams.get("aviso") ?? "").startsWith("Nómina validada"), { timeout: NAVEGACION });
        await ir(p, "/modulos/nomina");
        const despues = await textoDe(filaDeSede(p, sede));
        expect(despues, `${sede} después de validarla otra vez`).toContain("Espera a la dueña");
        expect(despues).not.toContain("Te la devolvió la dueña");

        await ir(p, "/inicio");
        expect(await teToca(p).locator("ul > li").filter({ hasText: new RegExp(`te devolvió la nómina de ${sede}`) }).count(), "ya no le toca").toBe(0);
        await espera(p).locator("summary").click(); // R59: plegado
        const esperando = espera(p).locator("ul > li").filter({ hasText: "Espera a la dueña" });
        expect(await esperando.count(), "«Esperando a otros» la trae").toBe(1);
        expect(await textoDe(esperando)).toContain(sede);
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // 5. La sede y su cierre. Solo ESCRIBE EN LA BASE si Cable tiene sus 7 partes listas (se devuelve en afterAll).
    // -----------------------------------------------------------------------------------------------------------

    it(
      "desde /cierre: Cable con «Fuera de la plataforma» (y «Cerrar …» si sus 7 partes están listas); Circunvalar con «Cerrar …» inactivo y su razón en cerrar-ayuda",
      async () => {
        const p = await comoHernan();
        const cable = sedeDe("Cable");
        const { tarjeta, mes } = await abrirSedeDesdeElCierre(p, "Cable");
        // Antes, el título «Cable · octubre de 2026»; ahora, el subtítulo del panel de la sede.
        expect(mes).toMatch(/^[a-záéíóú]+ de \d{4}$/);
        const mesSolo = mes.replace(/ de \d{4}$/, "");
        const pie = tarjeta.locator("[data-pie-contador]");
        expect(await pie.count(), "lo del contador, al pie de la tarjeta").toBe(1);

        // Fuera de la plataforma: lo que la plataforma no hace, para marcarlo (no se guarda). R50: en un panel que se abre
        // desde el pie de la sede.
        const yaCerrada = (await p.locator(`dialog#reabrir-${cable}`).count()) > 0;
        await pie.getByRole("button", { name: "Fuera de la plataforma" }).click();
        const fuera = p.locator(`dialog#fuera-${cable}`);
        await fuera.waitFor({ state: "visible", timeout: 5_000 });
        expect(await textoDe(p.locator(`#fuera-${cable}-titulo`))).toBe(`Fuera de la plataforma Cable · ${mes}`);
        const tareas = (await fuera.locator("ul > li").allInnerTexts()).map(enUnaLinea);
        expect(tareas).toEqual(["La PILA, en el operador de PILA", "Provisiones, depreciación y diferidos, en World Office", "El balance de prueba, en World Office", "Bloquear el periodo en World Office"]);
        if (yaCerrada) {
          // Cerrada, la lista no se marca: marcada diría que se hizo.
          expect(await textoDe(fuera)).toContain("La plataforma no lo hace ni comprobó que se hiciera.");
          expect(await fuera.locator('input[type="checkbox"]').count()).toBe(0);
        } else {
          // R50: «Márcalo aquí para no olvidarlo» → «Márcalo para no olvidarlo» (la maqueta lo acorta).
          expect(await textoDe(fuera)).toContain("La plataforma no lo hace ni lo comprueba. Márcalo para no olvidarlo: no se guarda.");
          expect(await fuera.locator('input[type="checkbox"]').count(), "una casilla por tarea").toBe(4);
        }
        expect(await fuera.getByRole("link", { name: "Ver lo que la plataforma no hace" }).getAttribute("href")).toBe("/limites");
        await p.keyboard.press("Escape");
        await fuera.waitFor({ state: "hidden", timeout: 5_000 });

        const cerrar = pie.getByRole("button", { name: `Cerrar ${mesSolo} de Cable` });
        if (!yaCerrada) {
          expect(await cerrar.count(), "el botón de cerrar Cable").toBe(1);
          if ((await cerrar.getAttribute("aria-disabled")) === "true") {
            // Antes, «Se puede cuando las 7 partes estén listas. Faltan N.»; ahora, «Faltan N» al lado.
            expect(await cerrar.getAttribute("aria-describedby")).toBe(`faltan-${cable}`);
            expect(await textoDe(p.locator(`#faltan-${cable}`))).toMatch(/^Faltan \d+$/);
          } else {
            // ESCRIBE: cierra el mes de Cable. Antes, «Las 7 partes están listas. Al cerrar, …» al lado del botón; ahora
            // el botón activo y la cabecera «Lista para que el contador la cierre».
            expect(await textoDe(tarjeta.locator("[data-falta]"))).toBe("Lista para que el contador la cierre");
            expect(await tarjeta.locator("[data-cuenta]").innerText()).toBe("7 de 7");
            await cerrar.click();
            await p.waitForURL((url) => (url.searchParams.get("aviso") ?? "").startsWith("Cerraste"), { timeout: NAVEGACION });
            await esperarContenido(p);
            expect(await textoDe(p.locator("main"))).toContain(`Cerraste ${mesSolo} de`);
            // Antes, el recuadro «Cable cerró octubre de 2026.»; ahora, la cabecera de su tarjeta.
            const cerrada = p.locator(`main li[data-sede="${cable}"] > details[data-tarjeta-sede]`);
            expect(await textoDe(cerrada.locator("[data-falta]"))).toBe("Cerrada por el contador");
            expect(await p.locator(`dialog#reabrir-${cable}`).count(), "ahora se puede reabrir").toBe(1);
            expect(await cerrada.locator("[data-pie-contador]").getByRole("button", { name: "Reabrir…" }).count()).toBe(1);
            cerradaPorLaPrueba = "Cable";
          }
        }
        await sinViolaciones(p, "/cierre, Cable abierta");

        // Circunvalar: va atrasada; «Cerrar» inactivo con la razón al lado.
        const circunvalar = sedeDe("Circunvalar");
        const deCircunvalar = await abrirSedeDesdeElCierre(p, "Circunvalar");
        const inactivo = deCircunvalar.tarjeta.locator("[data-pie-contador]").getByRole("button", { name: `Cerrar ${mesSolo} de Circunvalar` });
        expect(await inactivo.count(), "el botón de cerrar Circunvalar").toBe(1);
        expect(await inactivo.getAttribute("aria-disabled")).toBe("true");
        expect(await inactivo.getAttribute("aria-describedby")).toBe(`faltan-${circunvalar}`);
        expect(await inactivo.getAttribute("type")).toBe("button");
        const razon = p.locator(`#faltan-${circunvalar}`);
        expect(await razon.isVisible(), "la razón se ve").toBe(true);
        // Antes, «Se puede cuando las 7 partes estén listas. Faltan N.», «No ha cerrado el mes: N de 7 partes listas.» y
        // «Lo que falta para cerrar (N)»; ahora, «Faltan N», «n de 7» y «Falta: …» en la cabecera de la tarjeta.
        const faltan = Number(/^Faltan (\d+)$/.exec(await textoDe(razon))?.[1] ?? "-1");
        expect(faltan, "Faltan N").toBeGreaterThanOrEqual(1);
        const cuenta = /^(\d) de 7$/.exec((await deCircunvalar.tarjeta.locator("[data-cuenta]").innerText()).trim());
        expect(cuenta, "n de 7").not.toBeNull();
        expect(Number(cuenta?.[1]) + faltan, "las listas y las que faltan suman 7").toBe(7);
        expect(await textoDe(deCircunvalar.tarjeta.locator("[data-falta]"))).toMatch(/^Falta: /);
        await sinViolaciones(p, "/cierre, Circunvalar abierta");
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // 6. Reabrir con motivo. ESCRIBE EN LA BASE (se devuelve en afterAll).
    // -----------------------------------------------------------------------------------------------------------

    it(
      "reabrir una sede cerrada con su motivo («Reabrir <mes> de <sede>») y que la dueña vea el aviso en su inicio, con el motivo",
      async (contexto) => {
        const p = await comoHernan();
        // La que cerró el caso 5 primero; si no, la que encuentre cerrada (Centro, en el demo).
        const orden: NombreDeSede[] = cerradaPorLaPrueba ? [cerradaPorLaPrueba, ...SEDES.filter((s) => s !== cerradaPorLaPrueba)] : ["Centro", "Cable", "Circunvalar"];
        let sede: NombreDeSede | null = null;
        let mes = "";
        let tarjeta: Locator | null = null;
        for (const s of orden) {
          const abierta = await abrirSedeDesdeElCierre(p, s);
          if ((await p.locator(`dialog#reabrir-${sedeDe(s)}`).count()) > 0) {
            sede = s;
            mes = abierta.mes;
            tarjeta = abierta.tarjeta;
            break;
          }
        }
        if (!sede || !tarjeta) {
          contexto.skip("Ninguna sede está cerrada en esta base y Cable no tenía sus 7 partes listas para cerrarla en el caso 5 (Centro la cierra `pnpm demo`).");
          return;
        }
        const id = sedeDe(sede);
        const mesSolo = mes.replace(/ de \d{4}$/, "");
        // Antes, el recuadro «<Sede> cerró octubre de 2026.» y la sección «Reabrir»; ahora, la cabecera de la tarjeta y
        // «Reabrir…» al pie, que abre el panel del formulario.
        expect(await textoDe(tarjeta.locator("[data-falta]"))).toBe("Cerrada por el contador");
        await tarjeta.locator("[data-pie-contador]").getByRole("button", { name: "Reabrir…" }).click();
        const panel = p.locator(`dialog#reabrir-${id}`);
        await panel.waitFor({ state: "visible", timeout: 5_000 });
        expect(await textoDe(p.locator(`#reabrir-${id}-titulo`))).toBe(`Reabrir ${mesSolo} de ${sede}`);
        // Antes, «Si hay que corregir algo, reábrela con un motivo. La dueña recibe …»; la maqueta quita la primera frase.
        expect(await textoDe(p.locator(`#motivo-ayuda-${id}`))).toBe("La dueña recibe el aviso en su inicio y queda en la bitácora.");
        const motivo = panel.getByLabel("¿Por qué la reabres?");
        expect(await motivo.getAttribute("required"), "el motivo es obligatorio").not.toBeNull();

        await motivo.fill(MOTIVO_DE_PRUEBA);
        await panel.getByRole("button", { name: `Reabrir ${mesSolo} de ${sede}` }).click();
        await p.waitForURL((url) => (url.searchParams.get("aviso") ?? "").startsWith("Reabriste"), { timeout: NAVEGACION });
        await esperarContenido(p);
        expect(await textoDe(p.locator("main"))).toContain(`Reabriste ${mes} de ${sede}. La dueña lo ve en su inicio con tu motivo, y quedó en la bitácora.`);
        expect(await p.locator(`dialog#reabrir-${id}`).count(), "ya no está cerrada").toBe(0);

        // La dueña lo ve en su inicio, con el motivo, mientras siga abierta.
        const duena = await como(CECILIA);
        await ir(duena, "/panel");
        const avisos = duena.locator("main p").filter({ hasText: `en la sede ${sede}` }).filter({ hasText: MOTIVO_DE_PRUEBA });
        expect(await avisos.count(), "el aviso de la reapertura en el inicio de la dueña").toBe(1);
        const aviso = await textoDe(avisos.first());
        expect(aviso).toMatch(new RegExp(`^Hernán Ospina.* reabrió ${mes}( de [a-z_]+)? en la sede ${sede}( \\(\\d+ partes del cierre\\))?\\. Motivo: ${MOTIVO_DE_PRUEBA.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
        expect(aviso).toContain("Te avisa aquí mientras siga abierto.");
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // 7. R30: el anticipo de Cable se cruza con su factura (Egresos › Por revisar)
    // -----------------------------------------------------------------------------------------------------------

    it(
      "Egresos › Por revisar: el anticipo de Cable dice «Llegó la factura FS-1482»; un solo «Proponer los cruces listos», arriba de la lista (D146, #44), propone el cruce con el saldo que queda, y la nota muestra la factura y el anticipo; axe en 0",
      async (contexto) => {
        if (!esDemo) {
          contexto.skip("Los anticipos están en la historia de `pnpm demo` (R25); la base recién sembrada no los tiene.");
          return;
        }
        const p = await comoHernan();
        await ir(p, "/modulos/egresos?pestana=revisar");
        const deCable = () => p.getByRole("list", { name: "Anticipos a proveedores" }).locator("li").filter({ hasText: "Cable" }).filter({ hasText: "FS-1482" });
        expect(await deCable().count(), "el anticipo de Cable con su factura").toBe(1);
        expect(await textoDe(deCable())).toContain("Llegó la factura FS-1482");
        // R56: una fila por anticipo; el saldo, en su panel (?panel=anticipo-<id>), que cierra con Escape.
        const abrirElDeCable = async () => {
          await deCable().getByRole("link").first().click();
          await p.waitForURL((url) => (url.searchParams.get("panel") ?? "").startsWith("anticipo-"), { timeout: NAVEGACION });
          const panel = p.locator("dialog[open]");
          await panel.waitFor({ timeout: NAVEGACION });
          return panel;
        };
        expect(await textoDe(await abrirElDeCable())).toContain("Saldo al cruzar: Ninguno: el anticipo cubre lo que se debía de la factura.");
        await p.keyboard.press("Escape");
        await p.waitForURL((url) => !url.searchParams.has("panel"), { timeout: NAVEGACION });
        await sinViolaciones(p, "Egresos › Por revisar, con los anticipos");

        // D146 (#44): un solo botón arriba de la lista, porque el motor propone todos los cruces listos; ninguno por anticipo.
        const anticipos = p.locator('section[aria-labelledby="anticipos"]');
        expect(await anticipos.getByRole("button", { name: /^Cruzar con/ }).count(), "ningún «Cruzar con …» por anticipo").toBe(0);
        const proponer = anticipos.getByRole("button", { name: "Proponer los cruces listos" });
        expect(await proponer.count(), "un solo «Proponer los cruces listos»").toBe(1);
        const arriba = await anticipos.evaluate((seccion) => {
          const boton = seccion.querySelector("button");
          const lista = seccion.querySelector("ul");
          return Boolean(boton && lista && boton.compareDocumentPosition(lista) & Node.DOCUMENT_POSITION_FOLLOWING);
        });
        expect(arriba, "arriba de la lista").toBe(true);
        await proponer.click();
        await p.waitForURL((url) => /cruces? de anticipos?/.test(url.searchParams.get("aviso") ?? ""), { timeout: NAVEGACION });
        await esperarContenido(p);
        expect(await textoDe(p.locator("main"))).toMatch(/(Quedó 1 cruce de anticipo|Quedaron \d+ cruces de anticipos) por revisar/);
        expect(await textoDe(deCable())).toContain("Cruce con FS-1482 por aprobar");

        // La nota del cruce: la factura y el anticipo con su número, y el saldo que queda.
        await (await abrirElDeCable()).getByRole("link", { name: "Ver el cruce con FS-1482" }).click();
        await p.waitForURL((url) => url.pathname.startsWith("/documentos/"), { timeout: NAVEGACION });
        await esperarContenido(p);
        const nota = await textoDelDocumento(p);
        expect(nota).toContain("FS-1482");
        expect(nota).toMatch(/CE [A-Z]+-\d+/);
        expect(nota).toContain("Ninguno: el anticipo cubre lo que se debía de la factura");
        expect(nota).toContain("World Office no recibe por la API a qué factura se cruza");
        await sinViolaciones(p, "el cruce del anticipo");
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // 8. R31: la tarjeta de crédito de la empresa (Conciliación bancaria › Por revisar y Necesita atención; solo lee)
    // -----------------------------------------------------------------------------------------------------------

    it(
      "Conciliación bancaria: «Tarjeta de crédito» de octubre muestra lo cruzado, lo que falta y la nota con sus totales; la nota dice sus cuentas; axe en 0",
      async (contexto) => {
        if (!esDemo) {
          contexto.skip("La tarjeta se procesa en `pnpm demo`; la base recién sembrada solo tiene el extracto.");
          return;
        }
        const p = await comoHernan();
        await ir(p, "/modulos/conciliacion?pestana=revisar&mes=2026-10");
        // R56: el reporte es una fila; su nota y su tabla, en su panel.
        const tarjeta = await abrirReporte(p, "Tarjeta de crédito", "Toda la empresa · octubre de 2026");
        expect(await tarjeta.count(), "el reporte de la tarjeta").toBe(1);
        const pagina = await textoDe(tarjeta);
        expect(pagina).toContain("1 compra cruzada por $ 347.760, 2 sin factura por $ 300.400, 1 por revisar e intereses y cuota de manejo por $ 74.280");
        for (const texto of ["Cruzada con la factura AL-1298 (Circunvalar)", "Sin factura", "Llegó la factura GC-1408, en «Necesita atención» de Compras", "Pago a la tarjeta: lo trae el extracto del banco, no va en la nota", "En la nota del mes"]) expect(pagina, texto).toContain(texto);
        await sinViolaciones(p, "Conciliación bancaria › Por revisar, con la tarjeta");
        await cerrarPanel(p);

        await ir(p, "/modulos/conciliacion?pestana=atencion&mes=2026-10");
        // R56: los datos del caso y «Qué sigue», en el panel de cada caso.
        const atencion = await textoDeLosCasos(p, "Compra de la tarjeta sin factura");
        for (const texto of ["Compra de la tarjeta sin factura", "PAPELERIA LA ESTRELLA DEL EJE", "Pida la factura al comercio", "documento soporte"]) expect(atencion, texto).toContain(texto);

        // La nota del mes: cada cuenta con su centro de costo, y de dónde salió cada valor.
        const [nota] = await sql<{ id: string }[]>`select id::text as id from documentos where empresa_id = ${EMPRESA} and llave_origen = 'tarjeta:2026-10-30'`;
        await ir(p, `/documentos/${nota?.id ?? ""}`);
        const documento = await textoDelDocumento(p);
        for (const texto of ["Tarjeta de crédito, corte del 2026-10-30", "210520", "530520", "530505", "220505", "CC-03", "AL-1298", "$ 41.380", "$ 32.900"]) expect(documento, texto).toContain(texto);
        await sinViolaciones(p, "la nota de la tarjeta");
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // 9. R32: el crédito bancario (Conciliación bancaria › Por revisar y Necesita atención; solo lee)
    // -----------------------------------------------------------------------------------------------------------

    it(
      "Conciliación bancaria: «Créditos» muestra el crédito de marzo, el saldo, la cuota de octubre con su capital e intereses y la diferencia del banco con su cálculo; axe en 0",
      async (contexto) => {
        if (!esDemo) {
          contexto.skip("El crédito se procesa en `pnpm demo`; la base recién sembrada solo tiene la tabla.");
          return;
        }
        const p = await comoHernan();
        await ir(p, "/modulos/conciliacion?pestana=revisar&mes=2026-10");
        // R56: el reporte «Créditos» es una fila; su nota y su tabla, en su panel (el alta del crédito sigue en la página).
        const fuera = await textoDe(p.locator("main"));
        const creditos = await abrirReporte(p, "Créditos", "Toda la empresa · octubre de 2026");
        expect(await creditos.count(), "la sección del crédito").toBe(1);
        const pagina = `${fuera} ${await textoDe(creditos)}`;
        for (const texto of [
          "Crédito CR-4410-0326", "$ 60.000.000 desembolsados el 2026-03-13", "36 cuotas al 1,45 % mes vencido", "Saldo después de la cuota 7",
          "el banco cobró $ 2.166.427 y la cuota recalculada es $ 2.151.127: diferencia de $ 15.300", "Desembolso", "En World Office", "El banco cobró distinto: por revisar",
        ]) expect(pagina, texto).toContain(texto);
        await sinViolaciones(p, "Conciliación bancaria › Por revisar, con el crédito");
        await cerrarPanel(p);

        await ir(p, "/modulos/conciliacion?pestana=atencion&mes=2026-10");
        // R56: los datos del caso y «Qué sigue», en el panel de cada caso.
        const atencion = await textoDeLosCasos(p, "Crédito bancario por revisar");
        for (const texto of ["Crédito bancario por revisar", "El banco cobró distinto en la cuota 7", "$ 15.300", "Cómo se calcula", "Reclame la diferencia al banco"]) expect(atencion, texto).toContain(texto);

        // La nota de la cuota: capital, intereses y el total contra bancos, y de dónde salió cada valor.
        const [nota] = await sql<{ id: string }[]>`select id::text as id from documentos where empresa_id = ${EMPRESA} and llave_origen = 'credito:CR-4410-0326:cuota:7'`;
        expect(nota, "la nota de la cuota 7").toBeDefined();
        await ir(p, `/documentos/${nota?.id ?? ""}`);
        const documento = await textoDelDocumento(p);
        for (const texto of ["Crédito CR-4410-0326, cuota 7 de 36", "210505", "530520", "111005", "$ 2.166.427", "DEBITO CUOTA CREDITO", "$ 15.300"]) expect(documento, texto).toContain(texto);
        await sinViolaciones(p, "la nota de la cuota del crédito");
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // 10. R33: el extracto entero y los gastos bancarios (Conciliación bancaria › Por revisar; solo lee)
    // -----------------------------------------------------------------------------------------------------------

    it(
      "Conciliación bancaria: «Extracto del banco» de Cable con cada línea en un estado y sus totales, y «Gastos bancarios» con la comisión que World Office no causó; nada sale a World Office; axe en 0",
      async (contexto) => {
        if (!esDemo) {
          contexto.skip("La vista del extracto sale al procesar Conciliación con el conector, en `pnpm demo`; la base recién sembrada no la tiene.");
          return;
        }
        const [antes] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${EMPRESA}`;
        const p = await comoHernan();
        await ir(p, "/modulos/conciliacion?pestana=revisar&mes=2026-10");
        // R56: cada reporte es una fila; su nota y su tabla, en su panel (uno abierto a la vez).
        const extracto = await abrirReporte(p, "Extracto del banco", "Sede Cable · octubre de 2026");
        expect(await extracto.count(), "la vista del extracto de Cable").toBeGreaterThan(0);
        const nota = await textoDe(extracto);
        expect(nota).toMatch(/Cruzó la plataforma: \d+ líneas?, [-$ \d.,]+ · La concilia World Office: \d+ líneas?, [-$ \d.,]+ · Sin cruzar: \d+ líneas?, [-$ \d.,]+\. Total del extracto: /);
        expect(nota).toContain("World Office causa y concilia; la plataforma controla que esté bien");
        // Plegado: al abrirlo, las líneas con su estado y con qué cruzó.
        await extracto.getByText(/^Ver las \d+ filas$/).click();
        const filas = await textoDe(extracto);
        for (const texto of ["Con qué", "Cruzó la plataforma", "La concilia World Office", "Sin cruzar", "Gasto bancario que World Office no causó", "CE-7101, registrado en World Office"]) expect(filas, texto).toContain(texto);
        await sinViolaciones(p, "Conciliación bancaria › Por revisar, con el extracto entero");
        await cerrarPanel(p);
        const gastos = await textoDe(await abrirReporte(p, "Gastos bancarios", "Sede Cable · octubre de 2026"));
        for (const texto of ["El extracto trae $ 130.929 en gastos bancarios; World Office causó $ 126.729 (diferencia: $ 4.200)", "Comisiones", "Cuota de manejo", "4×1000", "Causado por World Office", "Qué hacer", "pídele a World Office", "COMISION TRANSFERENCIA del 2026-10-12 por $ 4.200"]) expect(gastos, texto).toContain(texto);
        await sinViolaciones(p, "Conciliación bancaria › Por revisar, con los gastos bancarios");
        await cerrarPanel(p);
        expect(await textoDe(await abrirReporte(p, "Gastos bancarios", "Sede Centro · octubre de 2026"))).toContain("(diferencia: $ 0)");
        await cerrarPanel(p);
        const [despues] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${EMPRESA}`;
        expect(despues?.n, "mirar la vista no crea documentos").toBe(antes?.n);
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // 11. R34: Inventarios por clase de producto (materia prima, aseo y empaques)
    // -----------------------------------------------------------------------------------------------------------

    it(
      "Inventarios › Por revisar de Cable: el filtro «Empaques» deja las cajas para llevar con lo que gastaron los platos para llevar, la diferencia con el conteo y su ajuste; «Aseo», el consumo del mes contra los meses anteriores; axe en 0",
      async (contexto) => {
        if (!esDemo) {
          contexto.skip("El conteo de octubre se compara con la historia de aseo y empaques de `pnpm demo` (R24); la base recién sembrada no la tiene.");
          return;
        }
        const p = await comoHernan();
        const cable = `/modulos/inventarios?pestana=revisar&mes=2026-10&sede=${sedeDe("Cable")}`;
        await ir(p, cable);
        const filtro = p.getByRole("navigation", { name: "Clase de producto" });
        expect(await filtro.getByRole("link").allInnerTexts()).toEqual(["Todas las clases", "Materia prima", "Aseo", "Empaques"]);
        // Sin filtro, el reporte trae una tabla por clase.
        // R57: una fila por clase, a la vista; la tabla de cada una, en su panel.
        const todas = await textoDe(p.locator("main"));
        for (const texto of ["Materia prima (20)", "Aseo (8)", "Empaques (6)"]) expect(todas, texto).toContain(texto);
        await sinViolaciones(p, "Inventarios › Por revisar de Cable, todas las clases");

        await filtro.getByRole("link", { name: "Empaques", exact: true }).click();
        await p.waitForURL((url) => url.searchParams.get("clase") === "empaque", { timeout: NAVEGACION });
        await esperarContenido(p);
        expect(await filtro.getByRole("link", { name: "Empaques", exact: true }).getAttribute("aria-current")).toBe("page");
        const empaques = await conLaClase(p, "Empaques", "Conteo físico contra la existencia de World Office", "Sede Cable", "octubre de 2026");
        expect(empaques).toContain("En los empaques, el consumo teórico es lo que gastan los platos para llevar");
        expect(empaques).toMatch(/Caja para llevar \(E001\)\s+\d+ und\s+\d+ und\s+\d+ und\s+\d+ und\s+\d+ und\s+Faltan \d+ und\s+\d+(,\d+)? und\s+Ajuste por revisar/);
        expect(empaques).not.toContain("Carne de res (P001)");
        expect(empaques).not.toContain("Detergente industrial");
        // R35: las cajas van en el SA de Cable del conteo (uno por sede y conteo), que sale en cada clase que trae.
        expect(empaques).toContain("Ajuste de inventario Faltantes del 2026-10-31");
        expect(empaques).not.toContain("Ajuste de inventario Carne de res");
        await sinViolaciones(p, "Inventarios › Por revisar de Cable, Empaques");
        await cerrarPanel(p);

        await ir(p, `${cable}&clase=aseo`);
        const aseo = await conLaClase(p, "Aseo", "Conteo físico contra la existencia de World Office", "Sede Cable", "octubre de 2026");
        for (const texto of ["Consumo del mes", "Detergente industrial (galón) (A001)", "Ajuste por revisar"]) expect(aseo, texto).toContain(texto);
        expect(aseo).not.toContain("Caja para llevar (E001)");
        expect(aseo).not.toContain("Sin meses anteriores");
        await sinViolaciones(p, "Inventarios › Por revisar de Cable, Aseo");
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // R38: la prima de junio de 2026 de Centro, en «Prestaciones» de Nómina (B118)
    // -----------------------------------------------------------------------------------------------------------

    it(
      "Nómina de junio de 2026, «Prestaciones»: Centro con la prima de cada persona, lo provisionado y la diferencia, y el documento que correspondía (el mes está cerrado); en octubre no hay sección; axe en 0",
      async (contexto) => {
        if (!esDemo) {
          contexto.skip("La nómina de junio de 2026 está en la historia de `pnpm demo`; la base recién sembrada no la tiene.");
          return;
        }
        const p = await comoHernan();
        await ir(p, "/modulos/nomina?mes=2026-06");
        expect(await textoDe(p.locator("h2#prestaciones"))).toBe("Prestaciones · junio de 2026");
        // R58: una fila por prestación, con lo liquidado y lo que falta o sobra; el detalle, en su panel.
        const fila = p.locator('section[aria-labelledby="prestaciones"] [data-panel-abre="prestaciones-prima"]');
        expect(await textoDe(fila)).toMatch(/^Prima de servicios de enero a junio de 2026 · \d+ sedes? \$ [\d.,]+ · (falta \$ [\d.,]+|sobra \$ [\d.,]+|sin diferencia)$/);
        await fila.click();
        const seccion = p.locator('dialog[id="prestaciones-prima"]');
        await seccion.waitFor({ state: "visible" });
        expect(await textoDe(seccion)).toContain("En junio de 2026 se liquida la prima de servicios, por persona y contra lo que provisionó la nómina de cada mes");
        expect(await textoDe(p.locator("main"))).toContain("Cálculo sin validar por un contador");
        const centro = seccion.locator("div.rounded-xl").filter({ has: p.locator("h3", { hasText: /^Centro$/ }) });
        expect(await textoDe(centro.locator("h4"))).toBe("Prima de servicios · de enero a junio de 2026");
        const tabla = centro.getByRole("table", { name: "Prima de servicios de Centro, por persona" });
        for (const columna of ["Persona", "Días", "Base", "Liquidado", "Provisionado", "Diferencia"]) expect(await tabla.getByRole("columnheader", { name: columna, exact: true }).count(), columna).toBe(1);
        const filas = tabla.locator("tbody tr");
        expect(await filas.count()).toBeGreaterThanOrEqual(12);
        // Lo provisionado de la historia lleva centavos: la provisión del comprobante de cada mes se repartió entre las personas.
        expect(await textoDe(filas.first())).toMatch(/^.+ La cuenta de .+ 180 \$ [\d.]+ \$ [\d.]+ \$ [\d.]+(,\d{2})? \$ [\d.]+(,\d{2})? (falta|sobra|sin diferencia)$/);
        expect(await textoDe(tabla.locator("tfoot"))).toMatch(/^Total \$ [\d.]+ \$ [\d.]+(,\d{2})? \$ [\d.]+(,\d{2})? (falta|sobra|sin diferencia)$/);
        // La cuenta de una persona, plegada.
        await filas.first().locator("summary", { hasText: "La cuenta" }).click();
        expect(await textoDe(filas.first())).toMatch(/Prima: base \$ [\d.]+ \(sueldo(,| y) extras.*× 180 días × 15 días por semestre ÷ \(30 × 180\)/);
        // Junio está cerrado en Centro: el documento se muestra, no se propone.
        const documento = centro.locator("details").filter({ has: p.locator("summary", { hasText: "El documento que correspondía" }) });
        await documento.locator("summary").click();
        expect(await textoDe(documento)).toContain("El mes ya está cerrado en Centro: este documento no se puede proponer.");
        const lineas = await textoDe(documento.getByRole("table"));
        for (const texto of ["261020", "lo provisionado en el periodo", "252005", "Sumas iguales"]) expect(lineas, texto).toContain(texto);
        // Débitos y créditos iguales, a la vista.
        const sumas = /Sumas iguales (\$ [\d.,]+) (\$ [\d.,]+)/.exec(lineas);
        expect(sumas?.[1]).toBe(sumas?.[2]);
        await sinViolaciones(p, "Nómina de junio de 2026, Prestaciones");

        await ir(p, "/modulos/nomina?mes=2026-10");
        expect(await p.locator("h2#prestaciones").count()).toBe(0);
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // R40: avisos y tableros en el ICA de Centro, y la retención de ICA de la empresa por municipio (B120)
    // -----------------------------------------------------------------------------------------------------------

    it(
      "Impuestos de octubre: la NC de ICA de Centro (que tiene aviso) trae una línea de avisos y tableros con su cálculo; «Retención de ICA» separa la practicada a proveedores, por municipio, de la que practicaron los datáfonos; axe en 0",
      async (contexto) => {
        const [ica] = await sql<{ id: string }[]>`
          select id from documentos where empresa_id = ${EMPRESA} and sede_id = ${sedeDe("Centro")} and modulo = 'impuestos' and periodo = '2026-10' and estado <> 'descartado' order by id limit 1`;
        if (!ica) {
          contexto.skip("Impuestos de octubre no se ha procesado en esta base (recién sembrada); el ICA de Centro lo deja `pnpm demo`.");
          return;
        }
        const p = await comoHernan();
        await ir(p, `/documentos/${ica.id}`);
        const documento = await textoDelDocumento(p);
        expect(documento).toContain("Avisos y tableros de 2026-10 en el municipio 17001");
        expect(documento).toContain("Avisos y tableros");
        expect(documento).toMatch(/La sede tiene aviso \(se cambia en Sedes\): \$ [\d.]+ × 0\.15 = \$ [\d.]+/);
        expect(documento).toContain("Ley 14 de 1983, art. 37");
        expect(documento).toContain("Cálculo sin validar por un contador");
        await sinViolaciones(p, "El ICA de Centro, con avisos y tableros");

        await ir(p, "/modulos/impuestos?pestana=empresa&mes=2026-10");
        const seccion = p.locator('section[aria-labelledby="reteica"]');
        expect(await textoDe(seccion.locator("h2"))).toBe("Retención de ICA de octubre de 2026");
        // R58: cada bloque llega plegado, con su cifra y su diferencia en la cabecera; se abre para leer las tablas.
        expect(await textoDe(seccion.locator("[data-cabecera]"))).toMatch(/^\$ [\d.,]+ · (difiere \$ [\d.,]+|cuadra|falta el auxiliar|sin calcular)$/);
        await seccion.locator("details > summary").first().click();
        const texto = await textoDe(seccion);
        for (const dato of ["Practicada a proveedores", "Manizales (17001)", "Pereira (66001)", "Según la tarifa", "En World Office", "A declarar, toda la empresa", "Que le practicaron los datáfonos"]) expect(texto, dato).toContain(dato);
        // La diferencia sembrada: AT-1373 de Circunvalar (Pereira) con la tarifa de Manizales.
        expect(texto).toMatch(/Circunvalar · Factura AT-1373/);
        // #58: cada «según la tarifa» se rehace a mano: base × tarifa + lo que World Office registró y la plataforma no
        // pudo recalcular, que la tabla dice debajo del municipio (tarifas de ejemplo: 5 por mil en Manizales, 6 en Pereira).
        const aCentavos = (escrito: string): bigint => BigInt((/-?\$ ([\d.]+)/.exec(escrito)?.[1] ?? "0").replace(/\./g, "")) * 100n * (escrito.trim().startsWith("-") ? -1n : 1n);
        for (const [municipio, milesimas] of [["Manizales (17001)", 5n], ["Pereira (66001)", 6n]] as const) {
          const celdas = seccion.locator("tbody tr").filter({ hasText: municipio }).locator("td");
          const [primera, base, segun] = await Promise.all([textoDe(celdas.nth(0)), textoDe(celdas.nth(1)), textoDe(celdas.nth(2))]);
          const incluye = /Incluye (\$ [\d.]+) de (\d+) retenci(?:ón|ones) que World Office registró y la plataforma no pudo recalcular \(su compra está en «Necesita atención» de Compras\)\./.exec(primera);
          const sinRecalcular = incluye ? aCentavos(incluye[1] ?? "") : 0n;
          // Redondeo al peso, factura por factura: se admite un peso por cada compra recalculada [S].
          const aMano = (aCentavos(base) * milesimas) / 1000n + sinRecalcular;
          expect(Number(aCentavos(segun) - aMano), `${municipio}: ${base} × 0,00${milesimas} + lo sin recalcular contra ${segun}`).toBeLessThanOrEqual(100 * 20);
          expect(Number(aMano - aCentavos(segun)), municipio).toBeLessThanOrEqual(100 * 20);
        }
        // En el demo, Manizales tiene retenciones de World Office cuya compra no está en la plataforma (QA de T6, #58).
        expect(texto).toMatch(/Incluye \$ [\d.]+ de \d+ retenci(?:ón|ones) que World Office registró y la plataforma no pudo recalcular/);
        await sinViolaciones(p, "Impuestos de la empresa, Retención de ICA");
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // R39: la planilla PILA de cada sede contra la nómina, en «Seguridad social» de Nómina (B119)
    // -----------------------------------------------------------------------------------------------------------

    it(
      "Nómina de octubre, «Seguridad social»: sin planilla dice qué archivo es y quién lo carga; el contador carga la de Cable y la de Centro; con la nómina liquidada (demo), Cable no cuadra en dos personas, con el IBC de la planilla, el calculado y la razón probable, y Centro cuadra; axe en 0",
      async () => {
        const p = await comoHernan();
        // R58: «Seguridad social» es una fila con su resultado; el detalle, en su panel (<dialog id="seguridad-social">).
        const seccion = p.locator('dialog[id="seguridad-social"]');
        const sede = (nombre: string) => seccion.locator("div.rounded-xl").filter({ has: p.locator("h3", { hasText: new RegExp(`^${nombre}$`) }) });
        const abrir = async (): Promise<void> => {
          if (await seccion.isVisible()) return;
          await p.locator('[data-panel-abre="seguridad-social"]').click();
          await seccion.waitFor({ state: "visible" });
        };
        try {
          await ir(p, "/modulos/nomina?mes=2026-10");
          expect(await textoDe(p.locator('[data-panel-abre="seguridad-social"]'))).toMatch(/^Seguridad social Planilla PILA contra la nómina .+$/);
          await abrir();
          expect(await textoDe(p.locator("h2#seguridad-social-titulo"))).toBe("Seguridad social · octubre de 2026");
          expect(await textoDe(seccion)).toContain("cruzada por persona con lo que calculó la nómina: pensión, salud, riesgos laborales, caja de compensación, SENA e ICBF");
          for (const nombre of ["Centro", "Cable", "Circunvalar"]) {
            expect(await textoDe(sede(nombre)), nombre).toContain("Sin planilla");
            // D156 (A): la sección vive en la Nómina del contador; la dueña no la tiene (#54).
            expect(await textoDe(sede(nombre)), nombre).toContain("La carga el contador.");
            expect(await textoDe(sede(nombre)), nombre).not.toContain("o la dueña");
          }
          for (const [nombre, clave] of [["Cable", "cable"], ["Centro", "centro"]] as const) {
            await abrir();
            await sede(nombre).getByLabel(`Planilla de ${nombre} (CSV)`).setInputFiles(`docs/pruebas/planillas/planilla-pila-${clave}-2026-10.csv`);
            await sede(nombre).getByRole("button", { name: `Cargar la planilla de ${nombre}` }).click();
            await p.waitForURL((url) => url.searchParams.has("aviso"), { timeout: NAVEGACION });
            await esperarContenido(p);
            expect(await textoDe(p.locator("main"))).toContain(`planilla-pila-${clave}-2026-10.csv quedó cargada: el cruce con la nómina está más abajo, en «Seguridad social».`);
          }
          await abrir();
          expect(await textoDe(sede("Cable"))).toContain("planilla-pila-cable-2026-10.csv · cargada el");
          if (!esDemo) {
            // Recién sembrada, la nómina de octubre no está liquidada: no hay con qué cruzar.
            expect(await textoDe(sede("Cable"))).toContain("La plataforma no tiene la nómina de este mes de la sede: procésala y después se cruza la planilla.");
          } else {
            expect(await textoDe(sede("Cable"))).toContain("No cuadra en 2 personas");
            const gloria = sede("Cable").getByRole("region", { name: "Diferencias de Gloria Patiño, por subsistema" });
            for (const columna of ["Subsistema", "IBC en la planilla", "IBC calculado", "Aporte en la planilla", "Aporte calculado"]) expect(await gloria.getByRole("columnheader", { name: columna, exact: true }).count(), columna).toBe(1);
            expect(await textoDe(gloria.locator("tbody tr").first())).toBe("Pensión $ 2.223.333 $ 2.337.785 $ 355.800 $ 374.100");
            expect(await gloria.locator("tbody tr").count()).toBe(4);
            const lista = sede("Cable").getByRole("list", { name: "Diferencias de Cable, por persona" });
            expect(await textoDe(lista)).toContain("Razón probable: IBC menor: la planilla no suma las horas extra y recargos del mes ($ 114.452)");
            expect(await textoDe(lista)).toContain("Elkin Montoya Razón probable: Falta: la nómina la liquidó con 30 días e IBC de $ 1.965.143, y no está en la planilla: no tiene aportes este mes");
            expect(await textoDe(lista)).toContain("Qué hacer: Pídele al operador de PILA una planilla de corrección que la incluya");
            expect(await textoDe(sede("Centro"))).toMatch(/^Centro Cuadra planilla-pila-centro-2026-10\.csv · cargada el .+ Las \d+ personas cuadran en los seis subsistemas: la planilla suma \$ [\d.]+ en aportes, lo mismo que calculó la nómina\./);
          }
          expect(await textoDe(sede("Circunvalar"))).toContain("Sin planilla");
          await sinViolaciones(p, "Nómina de octubre, Seguridad social");
        } finally {
          await sql`delete from fuentes where empresa_id = ${EMPRESA} and tipo = 'planilla_pila' and cargada_en >= ${inicio}::timestamptz`;
        }
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // R41.5: el pago de la planilla que llegó al buzón, avisado en «Seguridad social» (B130)
    // -----------------------------------------------------------------------------------------------------------

    it(
      "Nómina de octubre, «Seguridad social»: «Llegó el pago de la planilla N.º 00000002 el 7 de octubre de 2026.» una vez, arriba de las sedes, sin periodo ni total y sin cambiar el estado de ninguna sede; la dueña lo ve en una línea de su Nómina; axe en 0",
      async (contexto) => {
        const [leido] = await sql<{ n: number }[]>`select count(*)::int as n from buzon_planillas where empresa_id = ${EMPRESA}`;
        if ((leido?.n ?? 0) === 0) {
          contexto.skip("El buzón no se ha leído en esta base (recién sembrada); los correos del operador los deja `pnpm demo`.");
          return;
        }
        const TITULO = "Llegó el pago de la planilla N.º 00000002 el 7 de octubre de 2026.";
        const p = await comoHernan();
        await ir(p, "/modulos/nomina?mes=2026-10");
        // R58: en el panel de «Seguridad social»; la fila dice «… · llegó el pago».
        expect(await textoDe(p.locator('[data-panel-abre="seguridad-social"]'))).toContain("llegó el pago");
        await p.locator('[data-panel-abre="seguridad-social"]').click();
        const seccion = p.locator('dialog[id="seguridad-social"]');
        await seccion.waitFor({ state: "visible" });
        const texto = await textoDe(seccion);
        expect(texto.split(TITULO).length - 1).toBe(1);
        expect(texto).toContain("El correo no dice de qué mes es: míralo en el operador antes de cargarla. Falta cargar su archivo para cruzarla: bájalo del operador y carga en cada sede las filas de su gente.");
        // Arriba de las sedes, y fuera de ellas: ninguna sede lo trae ni cambia de estado.
        expect(texto.indexOf(TITULO)).toBeLessThan(texto.indexOf("Centro"));
        const cargadas = await sql<{ nombre: string }[]>`
          select distinct s.nombre from fuentes f join sedes s on s.id = f.sede_id where f.empresa_id = ${EMPRESA} and f.tipo = 'planilla_pila' and f.periodo = '2026-10'`;
        for (const nombre of ["Centro", "Cable", "Circunvalar"]) {
          const sede = await textoDe(seccion.locator("div.rounded-xl").filter({ has: p.locator("h3", { hasText: new RegExp(`^${nombre}$`) }) }));
          expect(sede, nombre).not.toContain("Llegó el pago");
          if (!cargadas.some((c) => c.nombre === nombre)) expect(sede, nombre).toContain("Sin planilla");
        }
        expect(texto).not.toMatch(/Llegó el pago[^.]*(septiembre|octubre de 2026 al|\$)/);
        await sinViolaciones(p, "Nómina de octubre, el aviso de la planilla del correo");

        // En Compras, los dos correos del operador, sin «Es un soporte».
        // R56: la lista de correos va en el panel del buzón (?panel=buzon).
        await ir(p, "/modulos/compras?pestana=fuentes&panel=buzon");
        const correos = p.locator("dialog#buzon[open]").getByRole("list", { name: "Correos del buzón" }).locator("li").filter({ hasText: "Planilla de seguridad social" });
        expect(await correos.count()).toBe(2);
        expect(await correos.getByRole("button").count()).toBe(0);

        // La dueña no tiene la sección (D156, C): una línea en su Nómina.
        const d = await como(CECILIA);
        await ir(d, "/modulos/nomina?mes=2026-10");
        expect(await d.locator("h2#seguridad-social-titulo").count()).toBe(0);
        expect(await textoDe(d.getByLabel("Planilla de seguridad social"))).toBe(`${TITULO} El correo no dice de qué mes es.`);
        await sinViolaciones(d, "Nómina de la dueña, la línea de la planilla del correo");

        // #62: el aviso es del mes del correo y del anterior; en diciembre no sale, ni para el contador ni para la dueña.
        await ir(p, "/modulos/nomina?mes=2026-12");
        expect(await textoDe(p.locator("main"))).not.toContain("Llegó el pago");
        // R58: el aviso del contador vive en el panel cerrado (innerText no lo lee): la fila dice si llegó.
        expect(await textoDe(p.locator('[data-panel-abre="seguridad-social"]'))).not.toContain("llegó el pago");
        await ir(d, "/modulos/nomina?mes=2026-12");
        expect(await d.getByLabel("Planilla de seguridad social").count()).toBe(0);
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // R42: cargar la exportación del escritorio y buscar en el histórico (B122)
    // -----------------------------------------------------------------------------------------------------------

    it(
      "Migración: carga el archivo de ejemplo («1.084 documentos de 2024 a 2026, ninguno con problemas»), busca los documentos de un proveedor en 2024, abre una compra con su cuenta, centro de costo y sede, y una búsqueda sin resultados lo dice; axe en 0",
      async () => {
        const [antes] = await sql<{ n: number }[]>`select count(*)::int as n from historico_documentos where empresa_id = ${EMPRESA}`;
        const p = await comoHernan();
        await ir(p, "/migracion");
        const historico = p.locator("section#historico");
        if ((antes?.n ?? 0) === 0) {
          const vacio = await textoDe(historico);
          expect(vacio).toContain("Todavía no hay histórico cargado.");
          expect(vacio).toContain("Qué pedirle a la empresa");
          expect(vacio).toContain("estado de cuenta 30-60-90");
          expect(await historico.getByRole("link", { name: "Descargar el archivo de ejemplo del movimiento" }).getAttribute("href")).toBe("/ejemplos/historico-movimiento.csv");
          await sinViolaciones(p, "Migración sin histórico");
        }
        // R60: «Cargar al histórico» abre su panel, con el formulario.
        await p.locator('[data-panel-abre="cargar"]').click();
        await p.locator("#cargar #exportacion").setInputFiles("public/ejemplos/historico-movimiento.csv");
        await p.locator("#cargar").getByRole("button", { name: "Cargar al histórico" }).click();
        await p.waitForURL((url) => url.searchParams.has("aviso") || url.searchParams.has("error"), { timeout: PRUEBA });
        await esperarContenido(p);
        const cargado = await textoDe(historico);
        expect(cargado).toContain("1.084 documentos de 2024 a 2026, ninguno con problemas.");
        expect(cargado).toContain((antes?.n ?? 0) === 0 ? "Quedaron guardados 1.084 en el histórico." : "ya estaban y no se repiten");
        expect(cargado).toContain("Archivo histórico de 2024 a 2026");
        expect(cargado).toContain("1 cuenta no cuadra");
        // R60: las partidas, una fila con su resultado («6»); la tabla, en su panel.
        expect(cargado).toMatch(/Partidas abiertas al corte\s+6(?!\d)/);
        await sinViolaciones(p, "Migración con el histórico cargado");

        // R60: «Buscar» abre su panel; con la búsqueda en la dirección, el panel llega abierto con lo encontrado.
        await p.locator('[data-panel-abre="buscar"]').click();
        const buscar = p.locator("#buscar");
        await buscar.getByLabel("Tercero").fill("900100001");
        await buscar.getByLabel("Desde").fill("2024-01-01");
        await buscar.getByLabel("Hasta").fill("2024-12-31");
        await buscar.getByRole("button", { name: "Buscar en el histórico" }).click();
        await p.waitForURL((url) => url.searchParams.get("tercero") === "900100001", { timeout: NAVEGACION });
        await esperarContenido(p);
        expect(await textoDe(buscar)).toMatch(/\d+ documentos encontrados/);
        const tabla = p.getByRole("region", { name: "Documentos encontrados en el histórico" });
        const filas = tabla.locator("tbody tr");
        expect(await filas.count()).toBeGreaterThan(20);
        for (const fila of await filas.all()) expect(await textoDe(fila)).toMatch(/^2024-.*Carnes La Pradera/);
        const compra = filas.filter({ has: p.locator("td:nth-child(2)", { hasText: /^FC / }) }).filter({ has: p.locator("td:nth-child(4)", { hasText: "Centro" }) }).first();
        await compra.getByRole("link").click();
        await p.waitForURL((url) => url.searchParams.has("doc"), { timeout: NAVEGACION });
        await esperarContenido(p);
        const renglones = await textoDe(p.getByRole("region", { name: "Renglones del documento" }));
        expect(renglones).toMatch(/143505.*CC-01 Centro 900100001/);
        expect(renglones).toMatch(/220505.*CC-01 Centro 900100001.*vence el 202[45]-/);
        await sinViolaciones(p, "Migración, una compra de 2024 abierta");

        await ir(p, "/migracion?tercero=Nadie+con+este+nombre#historico");
        expect(await textoDe(p.locator("#buscar"))).toContain("Ningún documento cumple esas condiciones.");
      },
      PRUEBA,
    );

    // -----------------------------------------------------------------------------------------------------------
    // R43: el cuadre contra los saldos iniciales de la nube (B123)
    // -----------------------------------------------------------------------------------------------------------

    it(
      "Migración, «Cuadre»: sin los saldos de la nube dice qué archivo falta; con el ejemplo cargado, las tres diferencias con su razón y el conteo por tipo con el número que falta; axe en 0",
      async () => {
        const p = await comoHernan();
        await ir(p, "/migracion");
        // R60: «Cuadre» es una fila con su resultado que abre su panel (#cuadre); la carga, en el panel de «Cargar al histórico».
        const cuadre = p.locator("#cuadre");
        const [nube] = await sql<{ n: number }[]>`select count(*)::int as n from saldos_iniciales_nube where empresa_id = ${EMPRESA}`;
        if ((nube?.n ?? 0) === 0) {
          expect(await textoDe(p.locator('[data-panel-abre="cuadre"]'))).toContain("Falta un archivo");
          await p.locator('[data-panel-abre="cuadre"]').click();
          expect(await textoDe(cuadre)).toContain("Falta el archivo de saldos iniciales de la nube");
          expect(await cuadre.getByRole("link", { name: "Descargar el ejemplo de los saldos iniciales de la nube" }).getAttribute("href")).toBe("/ejemplos/saldos-iniciales-nube.csv");
          await p.keyboard.press("Escape");
        }
        await p.locator('[data-panel-abre="cargar"]').click();
        await p.locator("#cargar").getByLabel("Qué archivo es").selectOption("saldos_iniciales_nube");
        await p.locator("#cargar #exportacion").setInputFiles("public/ejemplos/saldos-iniciales-nube.csv");
        await p.locator("#cargar").getByRole("button", { name: "Cargar al histórico" }).click();
        await p.waitForURL((url) => url.searchParams.has("aviso") || url.searchParams.has("error"), { timeout: PRUEBA });
        await esperarContenido(p);
        expect(new URL(p.url()).searchParams.get("error")).toBeNull();
        expect(await textoDe(p.locator('[data-panel-abre="cuadre"]'))).toContain("3 diferencias");
        await p.locator('[data-panel-abre="cuadre"]').click();
        const texto = await textoDe(cuadre);
        expect(texto).toContain("3 diferencias");
        expect(texto).toMatch(/Falta en el histórico un documento: CE \d+, de junio de 2025/);
        expect(texto).toContain("no vino en la exportación del movimiento");
        expect(texto).toContain("Bebidas del Eje S.A.S. está en la nube con el NIT 9001000074");
        expect(texto).toContain("dígito de verificación");
        expect(texto).toContain("La cuenta 510506 está en la nube como 510515");
        expect(await textoDe(cuadre.getByRole("region", { name: "Documentos por tipo" }))).toMatch(/CE.*Falta 1 CE \d+/);
        await sinViolaciones(p, "Migración, el cuadre contra la nube");
      },
      PRUEBA,
    );
  });
});
