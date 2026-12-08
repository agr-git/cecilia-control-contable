// R55 · Personas y accesos, «Se aprueba solo» y Modelo de lenguaje en la limpieza visual
// (tasks/r55-limpieza-personas-aprobacion-y-modelo.md): una comprobación por cada fila de Personas (10), «Se aprueba
// solo» (6) y Modelo (1) de docs/diseno/limpieza/04-nada-se-perdio.md. Cada una dice si la fila queda a la vista, en
// el «?», en una fila o en su hoja, y que se alcanza en dos toques como máximo (regla 14).
// Sin JavaScript: el HTML del servidor, leído con tests/_navegador.ts y cargado en una página con JavaScript apagado,
// solo para buscar con selectores. Una hoja pedida por dirección (?panel=…) llega abierta.
// Lo que hacen los botones, igual que antes: cambiar el rol desde su hoja (sin rol elegido, vuelve con el error dentro
// de la hoja; no cambia nada), quitar y devolver el acceso a Brayan, y proponer, activar y apagar una condición.
// ESCRIBE EN LA BASE: quita y devuelve el acceso a Brayan (queda como estaba, con sus líneas en la bitácora), y el
// contador propone una condición de Impuestos que nada cumple (100 confirmaciones y un tope de $ 1), que la dueña activa
// y apaga; al terminar, esa condición y su bitácora se borran directo en la base. Si Impuestos ya tiene una condición
// activa, no se activa nada (lo dice la prueba).
// Con Playwright: axe en 0 en 390 y 1360 px con cada hoja abierta, Escape y el foco, y sin desborde en 320 px.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`), sobre la base sembrada o la del demo:
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/limpieza-ajustes.test.ts
// Sin URL_APP queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { LO_QUE_RECIBE, PUEDE_Y_NO_PUEDE } from "../nucleo/personas";
import { NUNCA_SE_APRUEBA_SOLO } from "../nucleo/politicas";
import { Navegador, URL_APP } from "./_navegador";
import { EMPRESA, idDe, type Clave } from "./_sesion";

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
const ayuda = (titulo: string): string => `details:has(> summary[aria-label="Qué es esto: ${titulo}"])`;

describe.skipIf(!activa)("Personas, «Se aprueba solo» y Modelo: las filas de «nada se perdió» (R55)", { timeout: PRUEBA }, () => {
  let navegador: Browser;
  let sql: Base;
  const contextos: BrowserContext[] = [];
  const sesiones = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  let navDuena: Navegador;
  let navContador: Navegador;
  let navAuxiliar: Navegador;
  const ids = new Map<string, string>();
  let lista: Page;
  let fichaBrayan: Page;
  let fichaHernan: Page;
  let fichaCecilia: Page;
  let invitar: Page;
  let aprobacionDuena: Page;
  let aprobacionContador: Page;
  let modelo: Page;
  let politicaDePrueba = "";

  async function cargarSinJavaScript(nav: Navegador, ruta: string): Promise<Page> {
    const { estado, html } = await nav.pedir(ruta);
    expect(estado, `${ruta} responde`).toBe(200);
    const contexto = await navegador.newContext({ javaScriptEnabled: false });
    contextos.push(contexto);
    const pagina = await contexto.newPage();
    await pagina.setContent(html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<link[^>]*>/g, ""), { waitUntil: "domcontentloaded" });
    return pagina;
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
  const cuenta = (p: Page | Locator, selector: string): Promise<number> => p.locator(selector).count();
  const abierto = (l: Locator): Promise<boolean> => l.first().evaluate((d) => (d as HTMLDetailsElement | HTMLDialogElement).open);
  const ficha = (nombre: string): string => `/accesos/${ids.get(nombre) ?? "?"}`;

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    for (const [nombre, clave] of [[CECILIA, "duena"], [HERNAN, "contador"], [NATALIA, "auxiliar"], [BRAYAN, "cable"]] as [string, Clave][]) ids.set(nombre, idDe(clave));
    navDuena = new Navegador();
    expect((await navDuena.ingresar(CECILIA)).destino, "la dueña entra").not.toMatch(/^\/ingreso/);
    navContador = new Navegador();
    expect((await navContador.ingresar(HERNAN)).destino, "el contador entra").not.toMatch(/^\/ingreso/);
    navAuxiliar = new Navegador();
    expect((await navAuxiliar.ingresar(NATALIA)).destino, "la auxiliar entra").not.toMatch(/^\/ingreso/);
    lista = await cargarSinJavaScript(navDuena, "/accesos");
    fichaBrayan = await cargarSinJavaScript(navDuena, ficha(BRAYAN));
    fichaHernan = await cargarSinJavaScript(navDuena, ficha(HERNAN));
    fichaCecilia = await cargarSinJavaScript(navDuena, ficha(CECILIA));
    invitar = await cargarSinJavaScript(navDuena, "/accesos/invitar");
    aprobacionDuena = await cargarSinJavaScript(navDuena, "/aprobacion");
    aprobacionContador = await cargarSinJavaScript(navContador, "/aprobacion");
    modelo = await cargarSinJavaScript(navDuena, "/modelo");
  }, 240_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    if (!sql) return;
    try {
      if (politicaDePrueba) {
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and entidad = 'politicas_aprobacion' and entidad_id = ${politicaDePrueba}`;
        await sql`delete from politicas_aprobacion where empresa_id = ${EMPRESA} and id = ${politicaDePrueba}`;
      }
      // Si algo falló a medias, Brayan vuelve a tener acceso.
      const brayan = ids.get(BRAYAN);
      if (brayan) await sql`update perfiles set activo = true where id = ${brayan} and not activo`;
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  // ---------- Personas (diez filas; HTML del servidor) ----------

  it("Personas 1 · una fila por persona; «Activo» no se anuncia; el correo y el último ingreso, dentro de la persona", async () => {
    const filas = lista.locator("ul[aria-label='Personas'] > li[data-persona]");
    expect(await filas.count()).toBeGreaterThanOrEqual(6);
    for (const fila of await filas.all()) {
      const t = enUnaLinea(await fila.textContent());
      expect(t, "«Activo» no se anuncia").not.toMatch(/\bActivo\b/);
      expect(t, "sin correo en la fila").not.toContain("@");
      expect(t, "cuándo entró o la invitación").toMatch(/Entró: |Nunca ha ingresado|Vence el |Venció el /);
      expect(await fila.locator("a[href^='/accesos/']").count(), "toda la fila abre la persona").toBe(1);
    }
    const brayan = lista.locator(`li[data-persona^='${BRAYAN}'] a`);
    expect(await brayan.getAttribute("href")).toBe(ficha(BRAYAN));
    // Lo que no es activo, sí se anuncia (en la base del demo hay una invitación pendiente o vencida).
    const conEstado = await lista.locator("[data-columna='estado']").allTextContents();
    for (const e of conEstado) expect(enUnaLinea(e)).toMatch(/^(Invitación pendiente|Invitación vencida|Sin acceso)$/);
    // Dentro de la persona: el correo y «Entró: …» (el último ingreso).
    const t = enUnaLinea(await fichaBrayan.locator("main").textContent());
    expect(t).toContain("cable@cecilia.test");
    expect(await fichaBrayan.locator("h1 + p").textContent()).toMatch(/^(Entró: .+|Nunca ha ingresado)$/);
    // «Solo tú das y quitas accesos…» y «Último ingreso lo ves solo tú», en el «?» del título.
    expect(await toques(lista, `${ayuda("Personas y accesos")} p`), "el párrafo, a un toque").toBe(1);
    expect(enUnaLinea(await lista.locator(ayuda("Personas y accesos")).textContent())).toContain("Solo tú das y quitas accesos. Cada cambio queda en la bitácora.");
    expect(await lista.locator("main a[href='/accesos/invitar']").count(), "«Invitar a una persona», el botón principal").toBe(1);
  });

  it("Personas 2 · «Rol, Cambiar» abre su hoja; «Lo que puede y lo que no» abre la suya con «Puede / No puede»", async () => {
    const rol = fichaBrayan.locator("[data-datos] li", { hasText: "Rol" }).first();
    expect(enUnaLinea(await rol.textContent())).toMatch(/^Rol Colaborador de sede Cambiar/);
    expect(await rol.locator("a").getAttribute("href")).toBe(`${ficha(BRAYAN)}?panel=rol`);
    // La hoja llega en el HTML (cerrada); pedida por dirección, abierta, con el formulario de siempre.
    expect(await toques(fichaBrayan, "dialog#hoja-rol form"), "un toque").toBe(1);
    const conRol = await cargarSinJavaScript(navDuena, `${ficha(BRAYAN)}?panel=rol`);
    expect(await abierto(conRol.locator("dialog#hoja-rol"))).toBe(true);
    expect(await conRol.locator("dialog#hoja-rol input[type='radio'][name='rol']").count()).toBe(4);
    expect(await conRol.locator("dialog#hoja-rol select[name='sede']").count()).toBe(1);
    expect(await conRol.locator("dialog#hoja-rol button[type='submit']", { hasText: "Guardar el rol" }).count()).toBe(1);
    // ?cambiar=rol, la dirección de antes, sigue abriendo la hoja.
    expect(await abierto((await cargarSinJavaScript(navDuena, `${ficha(BRAYAN)}?cambiar=rol`)).locator("dialog#hoja-rol"))).toBe(true);
    // Lo que puede y lo que no: su fila y su hoja.
    const puede = fichaBrayan.locator("[data-datos] a", { hasText: "Lo que puede y lo que no" });
    expect(await puede.getAttribute("href")).toBe(`${ficha(BRAYAN)}?panel=puede`);
    const hoja = fichaBrayan.locator("dialog#hoja-puede");
    expect(await toques(fichaBrayan, "dialog#hoja-puede ul")).toBe(1);
    const t = enUnaLinea(await hoja.textContent());
    for (const x of [...PUEDE_Y_NO_PUEDE.colaborador.puede, ...PUEDE_Y_NO_PUEDE.colaborador.noPuede]) expect(t).toContain(x);
  });

  it("Personas 3 · «Módulos y sedes, Cambiar» abre el panel de casillas de «Cambiar por sede»", async () => {
    const fila = fichaBrayan.locator("[data-datos] li", { hasText: "Módulos y sedes" }).first();
    expect(enUnaLinea(await fila.textContent())).toMatch(/^Módulos y sedes Cable ?.+ ?Cambiar/);
    expect(await fila.locator("a").getAttribute("href")).toBe(`${ficha(BRAYAN)}?panel=sede`);
    // Sin pedirla no llega (cientos de casillas en el contador); pedida, sí, con la dirección nueva y la de antes.
    expect(await cuenta(fichaBrayan, "dialog#hoja-sede")).toBe(0);
    for (const q of ["?panel=sede", "?cambiar=sede"]) {
      const p = await cargarSinJavaScript(navDuena, `${ficha(BRAYAN)}${q}`);
      const hoja = p.locator("dialog#hoja-sede");
      expect(await abierto(hoja), q).toBe(true);
      expect(enUnaLinea(await hoja.locator("h2").textContent())).toContain("Cambiar por sede");
      expect(enUnaLinea(await hoja.textContent())).toContain("Marca qué puede hacer en cada sede. Lo que no marques, no lo ve.");
      expect(await hoja.locator("input[type='checkbox'][name='p']").count()).toBeGreaterThan(3);
      expect(await hoja.locator("button[type='submit']", { hasText: "Guardar los permisos" }).count()).toBe(1);
    }
  });

  it("Personas 4 · La nómina: interruptor en el contador; fila de lectura con «?» en los demás", async () => {
    const interruptor = fichaHernan.locator("[data-datos] input[type='checkbox'][role='switch'][name='nomina']");
    expect(await interruptor.count()).toBe(1);
    expect(await toques(fichaHernan, "[data-datos] input[role='switch']"), "a la vista").toBe(0);
    expect(await fichaHernan.locator(`[data-datos] ${ayuda("Quién ve la nómina")}`).count()).toBe(1);
    const nomina = fichaBrayan.locator("[data-datos] li", { hasText: "Nómina" }).first();
    expect(enUnaLinea(await nomina.locator(":scope > div > div").first().textContent())).toMatch(/^Nómina/);
    expect(enUnaLinea(await nomina.textContent())).toContain("No la ve");
    expect(await nomina.locator("input").count(), "sin controles").toBe(0);
    expect(await nomina.locator(ayuda("Quién ve la nómina")).count()).toBe(1);
    expect(enUnaLinea(await nomina.locator(ayuda("Quién ve la nómina")).textContent())).toContain("Un colaborador de sede o un auxiliar contable no puede tenerlo.");
  });

  it("Personas 5 · «Editar nombre y correo» es la fila «Correo, Cambiar»", async () => {
    const fila = fichaBrayan.locator("[data-datos] li", { hasText: "Correo" }).first();
    expect(enUnaLinea(await fila.textContent())).toMatch(/^Correo cable@cecilia\.test Cambiar/);
    expect(await fila.locator("a").getAttribute("href")).toBe(`${ficha(BRAYAN)}?panel=datos`);
    const hoja = (await cargarSinJavaScript(navDuena, `${ficha(BRAYAN)}?cambiar=datos`)).locator("dialog#hoja-datos");
    expect(await abierto(hoja)).toBe(true);
    for (const campo of ["nombre", "correo"]) expect(await hoja.locator(`input[name='${campo}']`).count()).toBe(1);
    expect(await hoja.locator("button[type='submit']", { hasText: "Guardar" }).count()).toBe(1);
  });

  it("Personas 6 y 7 · «Ver como esta persona» y «Quitar el acceso» a la vista; «Copiar un enlace nuevo para entrar» y «Eliminar», en «Más»", async () => {
    expect(await toques(fichaBrayan, "main form[action='/accesos/vista'] button"), "Ver como esta persona").toBe(0);
    const quitar = fichaBrayan.locator("main form button", { hasText: "Quitar el acceso" });
    expect(await quitar.count()).toBe(1);
    expect(await quitar.evaluate(toquesHasta)).toBe(0);
    const mas = fichaBrayan.locator("main a[data-panel-abre='hoja-mas']");
    expect(enUnaLinea(await mas.textContent())).toBe("Más");
    expect(await mas.getAttribute("href")).toBe(`${ficha(BRAYAN)}?panel=mas`);
    const hojaMas = fichaBrayan.locator("dialog#hoja-mas");
    expect(enUnaLinea(await hojaMas.locator("form button").first().textContent())).toBe("Copiar un enlace nuevo para entrar");
    expect(await toques(fichaBrayan, "dialog#hoja-mas form button"), "un toque").toBe(1);
    // «Eliminar», en «Más», abre su confirmación: dos tiempos (y 5 s para deshacer).
    const eliminar = hojaMas.locator("a", { hasText: "Eliminar" });
    expect(await eliminar.getAttribute("href")).toBe(`${ficha(BRAYAN)}?panel=eliminar`);
    const conf = (await cargarSinJavaScript(navDuena, `${ficha(BRAYAN)}?cambiar=eliminar`)).locator("dialog#hoja-eliminar");
    expect(await abierto(conf)).toBe(true);
    const t = enUnaLinea(await conf.textContent());
    expect(t).toContain("Sale de la lista y no podrá entrar. Lo que hizo queda en la bitácora.");
    expect(t).toContain("Tendrás 5 segundos para deshacerlo.");
    expect(await conf.locator("form button[type='submit']", { hasText: `Eliminar a ${BRAYAN}` }).count()).toBe(1);
    expect(await conf.locator("a", { hasText: "No eliminar" }).count()).toBe(1);
  });

  it("Personas 8 · las dos notas de los botones, en el «?»", async () => {
    const q = fichaBrayan.locator(ayuda("Quitar el acceso o eliminar"));
    expect(await q.count()).toBe(1);
    const t = enUnaLinea(await q.textContent());
    expect(t).toContain("«Quitar el acceso» es una pausa: sigue en la lista y se lo puedes devolver. «Eliminar» la saca de la lista.");
    expect(t).toContain("El enlace nuevo sirve si olvidó su contraseña. Vence en 24 horas.");
    expect(await toques(fichaBrayan, `${ayuda("Quitar el acceso o eliminar")} p`)).toBe(1);
  });

  it("Personas 9 · «Eres la única dueña…», una línea con «?»", async () => {
    expect(enUnaLinea(await fichaCecilia.locator("h1").textContent())).toMatch(new RegExp(`^${CECILIA}.*\\(tú\\)$`));
    const q = fichaCecilia.locator(ayuda("Eres la única dueña"));
    expect(await q.count()).toBe(1);
    expect(enUnaLinea(await q.textContent())).toContain("No puedes quitarte el acceso, eliminarte ni cambiar tu rol. Para hacerlo, primero nombra a otra persona como dueña.");
    // Sin los botones que no hacen nada, sin «Cambiar» en el rol y sin «Cambiar por sede».
    expect(await fichaCecilia.locator("main form button", { hasText: "Quitar el acceso" }).count()).toBe(0);
    expect(await fichaCecilia.locator("main a[href$='?panel=rol'], main a[href$='?panel=sede']").count()).toBe(0);
  });

  it("Personas 10 · Invitar: nombre, correo, rol, sedes y módulos; lo que recibe cada rol y la nota del correo, en «?»", async () => {
    const form = invitar.locator("main form");
    for (const campo of ["nombre", "correo"]) expect(await form.locator(`input[name='${campo}']`).count(), campo).toBe(1);
    expect(await form.locator("input[type='radio'][name='rol']").count()).toBe(4);
    expect(await form.locator("input[type='checkbox'][name='sedes']").count()).toBeGreaterThanOrEqual(3);
    expect(await form.locator("input[type='checkbox'][name='modulos']").count()).toBeGreaterThanOrEqual(3);
    expect(await form.locator("button[type='submit']", { hasText: "Crear la invitación" }).count()).toBe(1);
    const roles = enUnaLinea(await invitar.locator(ayuda("Qué recibe cada rol")).textContent());
    for (const t of Object.values(LO_QUE_RECIBE)) expect(roles).toContain(t);
    expect(await toques(invitar, `${ayuda("Qué recibe cada rol")} dl`)).toBe(1);
    expect(enUnaLinea(await invitar.locator(ayuda("Correo")).textContent())).toContain("En la versión de prueba, solo correos que terminan en .test.");
    expect(await toques(invitar, `${ayuda("Correo")} p`)).toBe(1);
  });

  it("Personas · la nómina al invitar a un contador y el enlace (con JavaScript)", async () => {
    const p = await como(CECILIA, TELEFONO);
    await ir(p, "/accesos/invitar");
    expect(await p.getByText("Puede ver la nómina y los salarios").count()).toBe(0);
    await p.getByRole("radio", { name: "Contador" }).check();
    await expect.poll(() => p.getByText("Puede ver la nómina y los salarios").isVisible()).toBe(true);
    expect(await p.getByText("Recibe ver, aprobar y cerrar el mes en todas las sedes.").isVisible()).toBe(true);
  }, PRUEBA);

  // ---------- Lo que hacen los botones de Personas: igual que antes ----------

  it("cambiar el rol desde su hoja: sin rol, vuelve con el error dentro de la hoja y nada cambia", async () => {
    const r = await navDuena.oprimir(ficha(BRAYAN), "Guardar el rol", [["sede", ""]]);
    expect(r.destino).toBe(ficha(BRAYAN));
    expect(r.parametros.get("cambiar")).toBe("rol");
    expect(r.parametros.get("error")).toBe("Elige un rol.");
    const vuelta = await cargarSinJavaScript(navDuena, `${ficha(BRAYAN)}?${r.parametros.toString()}`);
    expect(await abierto(vuelta.locator("dialog#hoja-rol"))).toBe(true);
    expect(enUnaLinea(await vuelta.locator("dialog#hoja-rol [role='alert']").textContent())).toBe("Elige un rol.");
    const [f] = await sql<{ rol: string }[]>`select rol from perfiles where id = ${ids.get(BRAYAN) ?? ""}`;
    expect(f?.rol).toBe("colaborador");
  });

  it("quitar y devolver el acceso dan lo mismo que antes", async () => {
    const quitado = await navDuena.oprimir(ficha(BRAYAN), "Quitar el acceso");
    expect(quitado.destino).toBe(ficha(BRAYAN));
    expect(quitado.parametros.get("quitado")).toBeTruthy();
    const sin = await cargarSinJavaScript(navDuena, ficha(BRAYAN));
    expect(enUnaLinea(await sin.locator("h1 + p").textContent())).toBe("Ya no puede entrar");
    expect(enUnaLinea(await sin.locator("main").textContent())).toContain("Sin acceso");
    expect(await sin.locator("main form button", { hasText: "Devolver el acceso" }).count()).toBe(1);
    // En la lista, «Sin acceso» sí se anuncia.
    const enLista = await cargarSinJavaScript(navDuena, "/accesos");
    expect(enUnaLinea(await enLista.locator(`li[data-persona^='${BRAYAN}'] [data-columna='estado']`).textContent())).toBe("Sin acceso");
    const devuelto = await navDuena.oprimir(ficha(BRAYAN), "Devolver el acceso");
    expect(devuelto.parametros.get("aviso") ?? "").toMatch(new RegExp(`^${BRAYAN}.* puede entrar otra vez\\.$`));
    const otraVez = await cargarSinJavaScript(navDuena, ficha(BRAYAN));
    expect(enUnaLinea(await otraVez.locator("main").textContent())).toContain("Activo");
  });

  // ---------- Se aprueba solo (seis filas) ----------

  it("Se aprueba solo 1 · el párrafo de entrada, en el «?»; arriba, la frase de veredicto", async () => {
    for (const p of [aprobacionDuena, aprobacionContador]) {
      expect(enUnaLinea(await p.locator("h1").textContent())).toBe("Se aprueba solo cuando…");
      const q = p.locator(ayuda("Se aprueba solo cuando…"));
      expect(enUnaLinea(await q.textContent())).toContain("Lo que sale de una regla ya confirmada varias veces a mano, de un proveedor conocido y por debajo de un tope puede aprobarse solo");
      expect(await toques(p, `${ayuda("Se aprueba solo cuando…")} p`)).toBe(1);
      expect(enUnaLinea(await p.locator("main").textContent())).toMatch(/Hoy nada se aprueba solo\. Todo espera revisión\.|\d+ condici(ón activa|ones activas)\./);
    }
  });

  it("Se aprueba solo 4 · «Nunca se aprueba solo» y las dos definiciones: fila de lectura con su hoja", async () => {
    const fila = aprobacionDuena.locator("main li button[aria-controls='nunca']");
    expect(enUnaLinea(await fila.textContent())).toBe(`Nunca se aprueba solo ${NUNCA_SE_APRUEBA_SOLO.length} fijos`);
    const hoja = aprobacionDuena.locator("dialog#nunca");
    const t = enUnaLinea(await hoja.textContent());
    for (const x of NUNCA_SE_APRUEBA_SOLO) expect(t.toLowerCase()).toContain(x.toLowerCase());
    expect(t).toContain("«Proveedor conocido» quiere decir que está en el catálogo");
    expect(t).toContain("Una regla gana una confirmación cada vez que alguien aprueba a mano");
    expect(await toques(aprobacionDuena, "dialog#nunca ul")).toBe(1);
    expect(await toques(aprobacionDuena, "dialog#nunca details p"), "las definiciones, en «Ver más»").toBe(2);
    expect(await abierto((await cargarSinJavaScript(navDuena, "/aprobacion?panel=nunca")).locator("dialog#nunca"))).toBe(true);
  });

  it("Se aprueba solo 5 y 6 · «Proponer una condición» y «Ya no rigen»: fila y hoja (el formulario de siempre; la auxiliar no propone)", async () => {
    for (const p of [aprobacionDuena, aprobacionContador]) {
      expect(enUnaLinea(await p.locator("main li button[aria-controls='proponer']").textContent())).toBe("Proponer una condición La propone el contador");
      expect(enUnaLinea(await p.locator("main li button[aria-controls='ya-no']").textContent())).toMatch(/^Ya no rigen \d+$/);
      expect(await toques(p, "dialog#ya-no p")).toBe(1);
    }
    const form = aprobacionContador.locator("dialog#proponer form");
    for (const campo of ["modulo", "confirmaciones", "tope"]) expect(await form.locator(`[name='${campo}']`).count(), campo).toBe(1);
    expect(await form.locator("button[type='submit']", { hasText: "Proponer" }).count()).toBe(1);
    expect(await toques(aprobacionContador, "dialog#proponer form")).toBe(1);
    // La auxiliar: «Se aprueba solo» no es de su menú (R7), igual que antes.
    expect(enUnaLinea((await navAuxiliar.pedir("/aprobacion")).html)).toContain("No tienes acceso a esta parte");
  });

  it("Se aprueba solo 2 y 3 · proponer, «Te toca a ti» con «Activar», lo que rige con «Apagar» y «Ya no rigen»: lo mismo que antes", async () => {
    const [yaActiva] = await sql<{ n: number }[]>`select count(*)::int as n from politicas_aprobacion where empresa_id = ${EMPRESA} and modulo = 'impuestos' and activa`;
    const propuesta = await navContador.oprimir("/aprobacion", "Proponer", [["modulo", "impuestos"], ["confirmaciones", "100"], ["tope", "1"]]);
    expect(propuesta.parametros.get("error")).toBeNull();
    expect(propuesta.parametros.get("aviso")).toBe("Propuesta guardada. Todavía no rige: la activa la dueña.");
    const [nueva] = await sql<{ id: string }[]>`select id::text from politicas_aprobacion where empresa_id = ${EMPRESA} and modulo = 'impuestos' and not activa and activada_en is null order by propuesta_en desc limit 1`;
    politicaDePrueba = nueva?.id ?? "";
    expect(politicaDePrueba).not.toBe("");
    // El contador la ve esperando a la dueña, sin «Activar».
    const delContador = await cargarSinJavaScript(navContador, "/aprobacion");
    expect(enUnaLinea(await delContador.locator("section[aria-labelledby='propuestas']").textContent())).toContain("Espera a la dueña");
    expect(await delContador.locator("main form button", { hasText: "Activar" }).count()).toBe(0);
    // La dueña: «Te toca a ti», con «Activar» a la vista.
    const toca = await cargarSinJavaScript(navDuena, "/aprobacion");
    const seccion = toca.locator("section[data-toca]");
    expect(enUnaLinea(await seccion.locator("h2").textContent())).toMatch(/^Te toca a ti ?\d+/);
    const li = seccion.locator("li[data-propuesta]", { hasText: "Impuestos: se aprueba solo cuando sale de una regla confirmada a mano al menos 100 veces" });
    expect(await li.count()).toBe(1);
    expect(await li.locator("button", { hasText: "Activar" }).evaluate(toquesHasta)).toBe(0);
    if (yaActiva?.n) {
      console.warn("Impuestos ya tiene una condición activa: la prueba no activa la suya.");
      return;
    }
    const activada = await navDuena.oprimir("/aprobacion", "Activar", [], politicaDePrueba);
    expect(activada.parametros.get("error")).toBeNull();
    expect(activada.parametros.get("aviso") ?? "").toMatch(/^Activada\. Desde ahora, en Impuestos se aprueba solo cuando .* Hoy ningún documento por revisar la cumple\. Quedó en la bitácora\.$/);
    const rige = await cargarSinJavaScript(navDuena, "/aprobacion");
    const activa = rige.locator("section[aria-labelledby='rige'] li[data-activa]", { hasText: "al menos 100 veces" });
    expect(enUnaLinea(await activa.textContent())).toContain("Activa Impuestos: se aprueba solo cuando");
    expect(enUnaLinea(await activa.textContent())).toContain("la activó Cecilia Marulanda");
    expect(await activa.locator("button", { hasText: "Apagar" }).evaluate(toquesHasta), "«Apagar», a la vista").toBe(0);
    const apagada = await navDuena.oprimir("/aprobacion", "Apagar", [], politicaDePrueba);
    expect(apagada.parametros.get("apagada")).toBe(politicaDePrueba);
    const yaNo = await cargarSinJavaScript(navDuena, "/aprobacion?panel=ya-no");
    expect(await abierto(yaNo.locator("dialog#ya-no"))).toBe(true);
    expect(enUnaLinea(await yaNo.locator("dialog#ya-no").textContent())).toContain("al menos 100 veces");
  });

  // ---------- Modelo de lenguaje (una fila) ----------

  it("Modelo · estado y botón a la vista; «La llave y los proveedores» y las fotos, dos filas con su panel; la llave nunca se muestra", async () => {
    expect(await modelo.locator("[data-estado-modelo]").count()).toBe(1);
    expect(await toques(modelo, "[data-estado-modelo]")).toBe(0);
    const boton = modelo.locator("section[aria-label='Estado del modelo'] :is(a, button)").first();
    expect(enUnaLinea(await boton.textContent())).toMatch(/^(Poner una llave y activarlo|Activar el modelo|Apagar el modelo)$/);
    expect(await boton.evaluate(toquesHasta)).toBe(0);
    expect(enUnaLinea(await modelo.locator("main li button[aria-controls='llave']").textContent())).toMatch(/^La llave y los proveedores (Sin llave|Llave de demostración|Terminada en …\S{1,4}|Llave propia)$/);
    expect(enUnaLinea(await modelo.locator("main li button[aria-controls='fotos']").textContent())).toMatch(/^Cómo se leen las fotos de los soportes (Apagado|Lector local|Con el modelo)$/);
    const llave = modelo.locator("dialog#llave");
    expect(await llave.locator("form button", { hasText: /Usar la llave de demostración de la plataforma|Dejar la llave de demostración/ }).count()).toBe(1);
    expect(await llave.locator("input[name='llave'][type='password']").count()).toBe(1);
    expect(await llave.locator("input[name='llave']").getAttribute("value"), "el campo llega vacío").toBeNull();
    expect(await toques(modelo, "dialog#llave form")).toBe(1);
    expect(await modelo.locator("dialog#fotos select[name='lectura_fotos']").count()).toBe(1);
    expect(await toques(modelo, "dialog#fotos form")).toBe(1);
    for (const q of ["?panel=llave", "?abrir=llave"]) expect(await abierto((await cargarSinJavaScript(navDuena, `/modelo${q}`)).locator("dialog#llave")), q).toBe(true);
    const html = (await navDuena.pedir("/modelo")).html;
    for (const secreto of [process.env.ANTHROPIC_API_KEY, process.env.MODELO_LLAVE_DEMO].filter((v): v is string => !!v && v.length > 8)) expect(html.includes(secreto), "una llave en el HTML").toBe(false);
  });

  // ---------- Con JavaScript: capas, axe y desborde ----------

  it("con JavaScript: «Cambiar» del rol abre la hoja sin recargar, Escape la cierra y el foco vuelve a la fila", async () => {
    const p = await como(CECILIA, TELEFONO);
    await ir(p, ficha(BRAYAN));
    await p.locator("[data-datos] a[href$='?panel=rol']").click();
    await expect.poll(() => abierto(p.locator("dialog#hoja-rol")), { timeout: 30_000 }).toBe(true);
    await p.keyboard.press("Escape");
    await expect.poll(() => abierto(p.locator("dialog#hoja-rol")), { timeout: 30_000 }).toBe(false);
    await expect.poll(() => p.evaluate(() => document.activeElement?.getAttribute("data-panel-abre")), { timeout: 30_000 }).toBe("hoja-rol");
    await ir(p, "/aprobacion");
    await p.getByRole("button", { name: /Nunca se aprueba solo/ }).click();
    await expect.poll(() => abierto(p.locator("dialog#nunca")), { timeout: 30_000 }).toBe(true);
    await p.keyboard.press("Escape");
    await expect.poll(() => abierto(p.locator("dialog#nunca"))).toBe(false);
    expect(await p.evaluate(() => document.activeElement?.getAttribute("aria-controls"))).toBe("nunca");
  }, PRUEBA);

  it.each([TELEFONO, ESCRITORIO])("axe en 0 a $width px, con cada hoja abierta", async (vista) => {
    const revisar = async (p: Page, que: string) => {
      const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), que).toEqual([]);
    };
    const p = await como(CECILIA, vista);
    await ir(p, "/accesos");
    await revisar(p, "la lista");
    for (const [nombre, hojas] of [[BRAYAN, ["", "rol", "sede", "datos", "puede", "mas", "eliminar"]], [HERNAN, [""]], [CECILIA, [""]]] as const) {
      for (const h of hojas) {
        await ir(p, `${ficha(nombre)}${h ? `?panel=${h}` : ""}`);
        if (h) await expect.poll(() => abierto(p.locator(`dialog#hoja-${h}`)), { timeout: 30_000 }).toBe(true);
        await revisar(p, `${nombre} ${h}`);
      }
    }
    await ir(p, "/accesos/invitar");
    await revisar(p, "invitar");
    await p.locator(`${ayuda("Qué recibe cada rol")} > summary`).click();
    await revisar(p, "invitar, el «?» del rol");
    for (const h of ["", "nunca", "proponer", "ya-no"]) {
      await ir(p, `/aprobacion${h ? `?panel=${h}` : ""}`);
      if (h) await expect.poll(() => abierto(p.locator(`dialog#${h}`)), { timeout: 30_000 }).toBe(true);
      await revisar(p, `aprobación ${h}`);
    }
    for (const h of ["", "llave", "fotos"]) {
      await ir(p, `/modelo${h ? `?panel=${h}` : ""}`);
      if (h) await expect.poll(() => abierto(p.locator(`dialog#${h}`)), { timeout: 30_000 }).toBe(true);
      await revisar(p, `modelo ${h}`);
    }
    const c = await como(HERNAN, vista);
    await ir(c, "/aprobacion?panel=proponer");
    await expect.poll(() => abierto(c.locator("dialog#proponer")), { timeout: 30_000 }).toBe(true);
    await revisar(c, "aprobación del contador, proponer");
  }, PRUEBA);

  it("sin desborde a 320 px: la lista, la ficha con su hoja, invitar, «Se aprueba solo» y el modelo", async () => {
    const p = await como(CECILIA, ESTRECHO);
    const desborda = () => p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    for (const ruta of ["/accesos", ficha(BRAYAN), `${ficha(BRAYAN)}?panel=sede`, `${ficha(HERNAN)}?panel=rol`, "/accesos/invitar", "/aprobacion?panel=proponer", "/modelo?panel=llave"]) {
      await ir(p, ruta);
      expect(await desborda(), ruta).toBe(false);
    }
  }, PRUEBA);
});
