// R15: personas y accesos, en un navegador de verdad (Playwright con Chromium), como la dueña, en el teléfono
// (390×844) y en el escritorio (1360×900). Cubre las «Pruebas que se escriben primero» de tasks/r15-personas-y-accesos.md:
// invitar a un colaborador con una sede y un módulo y copiar el enlace (que no queda en la dirección ni en la
// bitácora y se muestra una sola vez); la ficha de Brayan con sus módulos en lista y la matriz «Cambiar por sede» sin
// desborde en 390 y 320 px; quitar el acceso y deshacer, y «Devolver el acceso»; la única dueña sin el botón (R55:
// «Eres la única dueña» con su «?»); la invitación vencida y «Eliminar la invitación»; «Ver como esta persona» y «Volver a ser tú»; abrir
// Norte en dos pasos y llegar a «Invitar a una persona de Norte»; y la lectura de /modelo y /aprobacion. Pasa axe
// (WCAG 2.2 AA, sin violaciones serias ni críticas) por las pantallas nuevas.
// R27: las columnas de /accesos alineadas en el escritorio (#2); eliminar a una persona con confirmación y deshacer, y
// que pasada la ventana su cuenta de Auth se borre; «Eliminar» inactivo para la única dueña; y /sedes con Norte:
// dejar de operar, volver a operar y cambiar el municipio desde el mes siguiente, sin decir nunca «cerrar».
// Sirve con la base sembrada o con la del demo. Crea sus propias personas (ficticias, `r15-…@cecilia.test`) y su
// sede Norte (centro de costo CC-R15, bodega BOD-R15), y al terminar las borra con lo que dejaron. De las personas
// sembradas solo lee, salvo una prueba (R26): la dueña le da Egresos a Brayan y le quita Inventarios por «Cambiar por
// sede»; antes guarda sus permisos tal cual (con su id y su fecha) y al terminar, pase lo que pase, los deja como
// estaban y borra de la bitácora el rastro de esos cambios.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/recorrido-accesos.test.ts
// Sin URL_APP queda saltada. Nunca imprime un enlace ni una contraseña.
import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { huellaDeEnlace, nuevoEnlace } from "../nucleo/ingreso";
import { fechaLarga } from "../nucleo/calendario";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { URL_APP } from "./_navegador";
import { EMPRESA, idDe, publico, sedeDe, servicio } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1360, height: 900 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

// Las personas que crea la prueba. Ninguna es sembrada.
const INVITADA = { nombre: "Invitada Recorrido R15", correo: "r15-invitada@cecilia.test" };
const ACTIVA = { nombre: "Activa Recorrido R15", correo: "r15-activa@cecilia.test" };
const VENCIDA = { nombre: "Vencida Recorrido R15", correo: "r15-vencida@cecilia.test" };
// R27: la que se elimina. Pasada la ventana de deshacer ya no tiene cuenta de Auth; su perfil (eliminado) se borra igual.
const DANIELA = { nombre: "Daniela Prueba R27", correo: "r15-daniela-r27@cecilia.test" };
const CORREOS = [INVITADA.correo, ACTIVA.correo, VENCIDA.correo, DANIELA.correo];
// La sede que abre la prueba: centro de costo y bodega propios, para no chocar con recorrido-sede (CC-04, BOD-04).
const NORTE = { nombre: "Norte", municipio: "Armenia", codigo: "63001", centro: "CC-R15", bodega: "BOD-R15" };

// R55: cada fila de /accesos es un solo enlace, sin «Ver a …»; su nombre es el texto de la fila, que empieza con el nombre.
const BRAYAN = /^Brayan Giraldo/;
// #39: la página de lo que no se encontró o no se puede ver (app/(privado)/not-found.tsx y app/not-found.tsx).
const NO_ENCONTRADA = "No encontramos esta página, o no tienes acceso a ella.";
const DUENA = /^Cecilia Marulanda/;
// R55: lo que se movió a un «?» (components/ayuda-al-tocar.tsx: un <details> con su <summary aria-label="Qué es esto: …">).
const AYUDA = (titulo: string): string => `details:has(> summary[aria-label="Qué es esto: ${titulo}"])`;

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

// R55: abre un «?» con un clic, devuelve su texto visible y lo cierra con Escape (para que no tape lo que sigue).
async function textoDeLaAyuda(pagina: Page, titulo: string): Promise<string> {
  const ayuda = pagina.locator(AYUDA(titulo)).first();
  await ayuda.locator(":scope > summary").click();
  await pagina.waitForFunction((sel) => (document.querySelector(sel) as HTMLDetailsElement | null)?.open === true, AYUDA(titulo), { timeout: NAVEGACION });
  const texto = await ayuda.innerText();
  await pagina.keyboard.press("Escape");
  await pagina.waitForFunction((sel) => (document.querySelector(sel) as HTMLDetailsElement | null)?.open === false, AYUDA(titulo), { timeout: NAVEGACION });
  return texto;
}

// R55: una hoja de la ficha (<dialog id="hoja-…">) abierta o no.
const hojaAbierta = (pagina: Page, id: string): Promise<boolean> =>
  pagina.locator(`dialog#${id}`).evaluate((d) => (d as HTMLDialogElement).open).catch(() => false);

const sinDesborde = (pagina: Page): Promise<boolean> =>
  pagina.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

// axe con las reglas de WCAG 2.2 AA, como scripts/capturas.ts. Falla solo con violaciones serias o críticas.
async function sinViolacionesSerias(pagina: Page, donde: string): Promise<void> {
  const axe = await new AxeBuilder({ page: pagina }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const serias = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id} (${v.nodes.length})`);
  expect(serias, `axe en ${donde}`).toEqual([]);
}

describe.skipIf(!activa)("recorrido de personas y accesos, como la dueña (R15)", () => {
  let navegador: Browser;
  let sql: Base;
  let inicio = "";
  let sesion: Awaited<ReturnType<BrowserContext["storageState"]>> | undefined;
  const contextos: BrowserContext[] = [];
  const ids: Record<"activa" | "vencida" | "daniela", string> = { activa: "", vencida: "", daniela: "" };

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
    const contexto = await navegador.newContext({
      viewport: vista,
      locale: "es-CO",
      storageState: sesion,
      permissions: ["clipboard-read", "clipboard-write"],
    });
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

  // De la lista de /accesos a la ficha, por el enlace de la fila (R55: toda la fila; antes, «Ver a <nombre>»).
  async function abrirFicha(pagina: Page, nombre: RegExp): Promise<string> {
    await ir(pagina, "/accesos");
    const lista = pagina.getByRole("list", { name: "Personas" });
    await lista.getByRole("link", { name: nombre }).first().click();
    await pagina.waitForURL((url) => /^\/accesos\/[0-9a-f-]{36}$/.test(url.pathname), { timeout: NAVEGACION });
    await esperarContenido(pagina);
    return new URL(pagina.url()).pathname;
  }

  const filaDe = (pagina: Page, nombre: string) => pagina.getByRole("list", { name: "Personas" }).getByRole("listitem").filter({ hasText: nombre });

  // Una persona de la prueba, directo en la base: su cuenta de Auth y su perfil de colaboradora de Cable.
  async function crearPersona(datos: { nombre: string; correo: string }, entra: boolean): Promise<string> {
    const contrasena = randomBytes(18).toString("base64url");
    const { data, error } = await servicio().auth.admin.createUser({ email: datos.correo, email_confirm: true, ...(entra ? { password: contrasena } : {}) });
    if (error || !data.user) throw new Error(`No se pudo crear a ${datos.nombre}`);
    const id = data.user.id;
    await sql`insert into perfiles (id, empresa_id, nombre, correo, rol, sede_id, activo) values (${id}, ${EMPRESA}, ${datos.nombre}, ${datos.correo}, 'colaborador', ${sedeDe("Cable")}, true)`;
    await sql`insert into permisos (empresa_id, perfil_id, modulo, sede_id, accion) values (${EMPRESA}, ${id}, 'compras', ${sedeDe("Cable")}, 'ver')`;
    if (entra) {
      // Que haya ingresado una vez: la lista la muestra «Activo» con su último ingreso. La contraseña no sale de aquí.
      const cliente = publico();
      const ingreso = await cliente.auth.signInWithPassword({ email: datos.correo, password: contrasena });
      if (ingreso.error) throw new Error(`No pudo ingresar ${datos.nombre}`);
      await cliente.auth.signOut().catch(() => undefined);
    }
    return id;
  }

  // Borra a las personas de la prueba con lo que dejaron: bitácora, enlaces, permisos, perfil y cuenta de Auth.
  async function borrarPersonas(): Promise<void> {
    const perfiles = await sql<{ id: string }[]>`select id from perfiles where empresa_id = ${EMPRESA} and correo in ${sql(CORREOS)}`;
    const { data } = await servicio().auth.admin.listUsers({ perPage: 1000 });
    const cuentas = (data?.users ?? []).filter((u) => u.email && CORREOS.includes(u.email.toLowerCase())).map((u) => u.id);
    const todos = [...new Set([...perfiles.map((p) => p.id), ...cuentas])];
    for (const id of todos) {
      await sql`delete from bitacora where empresa_id = ${EMPRESA} and (quien = ${id} or entidad_id = ${id} or strpos(detalle::text, ${id}) > 0)`;
    }
    for (const correo of CORREOS) await sql`delete from bitacora where empresa_id = ${EMPRESA} and strpos(detalle::text, ${correo}) > 0`;
    if (todos.length > 0) {
      await sql`delete from enlaces_de_acceso where perfil_id in ${sql(todos)}`;
      await sql`delete from permisos where perfil_id in ${sql(todos)}`;
      await sql`delete from primeros_usos where perfil_id in ${sql(todos)}`;
      await sql`delete from perfiles where id in ${sql(todos)}`;
    }
    for (const id of todos) await servicio().auth.admin.deleteUser(id).catch(() => undefined);
  }

  // Borra la sede Norte de la prueba (la reconoce por su centro de costo) y lo que cuelga de ella.
  async function borrarNorte(): Promise<void> {
    const sedes = await sql<{ id: string }[]>`select id from sedes where empresa_id = ${EMPRESA} and nombre = ${NORTE.nombre} and centro_costo_wo = ${NORTE.centro}`;
    for (const { id } of sedes) {
      await sql`delete from reglas where empresa_id = ${EMPRESA} and condicion ->> 'sede' = ${id}`;
      await sql`delete from excepciones where empresa_id = ${EMPRESA} and sede_id = ${id}`;
      await sql`delete from permisos where empresa_id = ${EMPRESA} and sede_id = ${id}`;
      await sql`delete from bitacora where empresa_id = ${EMPRESA} and (entidad_id = ${id} or strpos(detalle::text, ${id}) > 0)`;
      await sql`delete from sedes where id = ${id}`;
    }
    await sql`delete from bitacora where empresa_id = ${EMPRESA} and strpos(detalle::text, ${NORTE.centro}) > 0`;
  }

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    // Lo que haya dejado una corrida anterior que falló a mitad.
    await borrarPersonas();
    await borrarNorte();
    ids.activa = await crearPersona(ACTIVA, true);
    ids.vencida = await crearPersona(VENCIDA, false);
    ids.daniela = await crearPersona(DANIELA, true);
    // Su invitación venció: se creó hace dos días y vencía a las 24 horas.
    const { huella } = nuevoEnlace();
    const creado = new Date(Date.now() - 48 * 3_600_000);
    await sql`insert into enlaces_de_acceso (empresa_id, perfil_id, tipo, huella, creado_por, creado_en, vence_en)
              values (${EMPRESA}, ${ids.vencida}, 'invitacion', ${huella}, ${idDe("duena")}, ${creado}, ${new Date(creado.getTime() + 24 * 3_600_000)})`;
  }, 120_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    if (!sql) return;
    try {
      await borrarPersonas();
      await borrarNorte();
      if (inicio) {
        // «Ver como» y las pantallas vistas por primera vez: lo de la dueña y de Brayan desde que empezó la prueba.
        const quienes = [idDe("duena"), idDe("cable")];
        await sql`delete from primeros_usos where perfil_id in ${sql(quienes)} and visto_en >= ${inicio}::timestamptz`;
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and creado_en >= ${inicio}::timestamptz and quien = ${idDe("duena")}
                    and (entidad_id = ${idDe("cable")} or strpos(detalle::text, ${idDe("cable")}) > 0)`;
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  it(
    "invitar a un colaborador con una sede y un módulo: el enlace se copia, no viaja en la dirección ni en la bitácora y se ve una sola vez",
    async () => {
      const p = await como(TELEFONO);
      await ir(p, "/accesos");
      await expect(p.getByRole("heading", { level: 1, name: "Personas y accesos" }).isVisible()).resolves.toBe(true);
      // R55: el párrafo pasó al «?» del título.
      expect(await textoDeLaAyuda(p, "Personas y accesos")).toContain("Solo tú das y quitas accesos. Cada cambio queda en la bitácora.");
      await sinViolacionesSerias(p, "/accesos, teléfono");
      await p.getByRole("link", { name: "Invitar a una persona" }).first().click();
      await p.waitForURL((url) => url.pathname === "/accesos/invitar", { timeout: NAVEGACION });
      await esperarContenido(p);
      await expect(p.getByRole("heading", { level: 1, name: "Invitar a una persona" }).isVisible()).resolves.toBe(true);
      // R55: la nota de .test pasó al «?» «Correo», junto a la etiqueta.
      expect(await textoDeLaAyuda(p, "Correo")).toContain("En la versión de prueba, solo correos que terminan en .test.");
      await sinViolacionesSerias(p, "/accesos/invitar, teléfono");

      await p.getByLabel("Nombre", { exact: true }).fill(INVITADA.nombre);
      // R55: el «?» «Correo» también se llama «Correo» (role=note); el campo es la caja de texto.
      await p.getByRole("textbox", { name: "Correo", exact: true }).fill(INVITADA.correo);
      const rol = p.getByRole("group", { name: /^Rol/ });
      // R55: los radios ya no traen la descripción debajo: su nombre es solo el del rol. Lo que recibe cada uno, en el «?».
      for (const r of ["Colaborador de sede", "Auxiliar contable", "Contador", "Dueña"]) expect(await rol.getByRole("radio", { name: r, exact: true }).count(), r).toBe(1);
      expect(await rol.getByRole("radio", { name: "Colaborador de sede", exact: true }).isChecked(), "por omisión, colaborador").toBe(true);
      expect(await textoDeLaAyuda(p, "Qué recibe cada rol")).toContain("Al colaborador de sede le marcamos los módulos de su rol: desmarca lo que no necesite.");

      const sedes = p.getByRole("group", { name: "Sedes" });
      for (const sede of ["Centro", "Circunvalar"]) {
        const casilla = sedes.getByRole("checkbox", { name: sede, exact: true });
        if (await casilla.isChecked()) await casilla.uncheck();
      }
      await sedes.getByRole("checkbox", { name: "Cable", exact: true }).check();
      const modulos = p.getByRole("group", { name: "Módulos" });
      for (const m of ["Compras", "Inventarios", "Conciliación bancaria"]) expect(await modulos.getByRole("checkbox", { name: m, exact: true }).isChecked(), `${m} marcado por omisión`).toBe(true);
      await modulos.getByRole("checkbox", { name: "Inventarios", exact: true }).uncheck();
      await modulos.getByRole("checkbox", { name: "Conciliación bancaria", exact: true }).uncheck();
      await p.getByRole("button", { name: "Crear la invitación" }).click();

      await p.getByRole("heading", { level: 1, name: "Invitación lista" }).waitFor({ timeout: NAVEGACION });
      const texto = await textoDe(p);
      expect(texto).toContain(`Invitaste a ${INVITADA.nombre} como Colaborador de sede en Cable.`);
      expect(texto).toContain("Copia este enlace y mándaselo por WhatsApp. Vence en 24 horas y sirve una sola vez.");
      const campo = p.getByLabel("Enlace para entrar");
      expect(await campo.getAttribute("readonly")).not.toBeNull();
      const valor = await campo.inputValue();
      const forma = new RegExp(`^${new URL(URL_APP).origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/entrar#.+$`);
      expect(forma.test(valor), "el enlace tiene la forma <origen>/entrar#…").toBe(true);
      const enlace = valor.slice(valor.indexOf("#") + 1);
      expect(enlace.length).toBeGreaterThan(10);
      // El enlace no viaja en la dirección de la página.
      const direccion = new URL(p.url());
      expect(direccion.pathname).toBe("/accesos/invitar");
      expect(p.url().includes(enlace), "el enlace no está en la dirección").toBe(false);

      await p.getByRole("button", { name: "Copiar el enlace" }).click();
      await p.getByText("Enlace copiado. Pégalo en WhatsApp.").waitFor({ timeout: NAVEGACION });
      const copiado = await p.evaluate(() => navigator.clipboard.readText());
      expect(copiado === valor, "el portapapeles tiene el enlace").toBe(true);
      await sinViolacionesSerias(p, "Invitación lista, teléfono");

      // Ni el enlace ni su huella quedan en la bitácora.
      const [enBitacora] = await sql<{ n: number }[]>`
        select count(*)::int as n from bitacora
        where empresa_id = ${EMPRESA} and creado_en >= ${inicio}::timestamptz
          and (strpos(detalle::text, ${enlace}) > 0 or strpos(detalle::text, ${huellaDeEnlace(enlace)}) > 0)`;
      expect(enBitacora?.n).toBe(0);

      // Recibe Compras de Cable y nada de Inventarios ni de Conciliación bancaria. [S] claves del módulo en la base.
      const permisos = await sql<{ modulo: string; sede_id: string | null }[]>`
        select p.modulo::text as modulo, p.sede_id::text as sede_id from permisos p join perfiles f on f.id = p.perfil_id
        where f.empresa_id = ${EMPRESA} and f.correo = ${INVITADA.correo}`;
      expect(permisos.some((x) => x.modulo === "compras")).toBe(true);
      expect(permisos.filter((x) => x.modulo === "inventarios" || x.modulo === "conciliacion")).toEqual([]);
      expect(permisos.filter((x) => x.sede_id !== sedeDe("Cable"))).toEqual([]);

      // Al recargar, el enlace ya no se ve: se muestra una sola vez.
      await p.reload({ timeout: NAVEGACION });
      await esperarContenido(p);
      expect(await p.getByLabel("Enlace para entrar").count()).toBe(0);
      expect((await p.content()).includes(enlace)).toBe(false);

      // En la lista: «Invitación pendiente», con su vencimiento.
      await ir(p, "/accesos");
      const fila = filaDe(p, INVITADA.nombre);
      expect(await fila.count()).toBe(1);
      const deLaFila = await fila.innerText();
      expect(deLaFila).toContain("Invitación pendiente");
      expect(deLaFila).toContain("Vence el"); // R55: «vence el» → «Vence el …», en su columna
      // R55: el correo ya no va en la fila; está en la ficha, en la fila «Correo».
      await fila.getByRole("link").click();
      await p.waitForURL((url) => /^\/accesos\/[0-9a-f-]{36}$/.test(url.pathname), { timeout: NAVEGACION });
      await esperarContenido(p);
      const correo = p.locator('section[aria-label="Datos de la persona"] ul[data-datos] > li').filter({ hasText: /^Correo/ });
      expect(await correo.innerText()).toContain(INVITADA.correo);
    },
    PRUEBA,
  );

  it(
    "la ficha de Brayan: sus módulos en lista, la nómina aparte, y «Cambiar por sede» sin desborde en 390 y 320 px",
    async () => {
      const p = await como(TELEFONO);
      await abrirFicha(p, BRAYAN);
      await expect(p.getByRole("heading", { level: 1, name: /^Brayan Giraldo/ }).isVisible()).resolves.toBe(true);
      // R55: los títulos «Colaborador de sede», «Módulos y sedes» y «Nómina» pasaron a filas «nombre · valor · Cambiar».
      const datos = p.locator('section[aria-label="Datos de la persona"] ul[data-datos] > li');
      const filaDeDato = (nombre: string) => datos.filter({ hasText: new RegExp(`^${nombre}`) });
      expect(await filaDeDato("Rol").innerText()).toContain("Colaborador de sede");
      // «Cambiar el rol» (enlace) → «Cambiar: Rol», que abre la hoja «Cambiar el rol».
      const cambiarRol = p.getByRole("link", { name: /^Cambiar\s*:\s*Rol$/ });
      expect(await cambiarRol.count()).toBe(1);
      expect(new URL((await cambiarRol.getAttribute("href")) ?? "", URL_APP).searchParams.get("panel")).toBe("rol");
      expect(await p.locator("dialog#hoja-rol h2").innerText()).toContain("Cambiar el rol");
      expect(await filaDeDato("Módulos y sedes").innerText()).toContain("Cable");
      expect(await p.getByRole("link", { name: /^Cambiar\s*:\s*Módulos y sedes$/ }).count()).toBe(1);
      // «No ve la nómina ni los salarios.» → la fila de lectura «Nómina · No la ve».
      expect(await filaDeDato("Nómina").innerText()).toContain("No la ve");
      // «Puede» y «No puede», en la hoja de «Lo que puede y lo que no».
      await p.getByRole("link", { name: "Lo que puede y lo que no" }).click();
      await expect.poll(() => hojaAbierta(p, "hoja-puede"), { timeout: NAVEGACION }).toBe(true);
      const puede = await p.locator("dialog#hoja-puede").innerText();
      expect(puede).toContain("Lo que puede: Colaborador de sede");
      expect(puede).toContain("Puede");
      expect(puede).toContain("No puede");
      await p.locator("dialog#hoja-puede").getByRole("link", { name: "Cerrar" }).click();
      await expect.poll(() => hojaAbierta(p, "hoja-puede"), { timeout: NAVEGACION }).toBe(false);
      // A la vista, «Ver como esta persona» y «Quitar el acceso»; «Copiar un enlace nuevo para entrar», en «Más».
      for (const boton of ["Ver como esta persona", "Quitar el acceso"]) expect(await p.getByRole("button", { name: boton }).count(), boton).toBe(1);
      const mas = p.locator("main").getByRole("link", { name: "Más", exact: true });
      expect(await mas.getAttribute("data-panel-abre")).toBe("hoja-mas");
      await mas.click();
      await expect.poll(() => hojaAbierta(p, "hoja-mas"), { timeout: NAVEGACION }).toBe(true);
      expect(await p.locator("dialog#hoja-mas").getByRole("button", { name: "Copiar un enlace nuevo para entrar" }).count()).toBe(1);
      await p.locator("dialog#hoja-mas").getByRole("link", { name: "Cerrar" }).click();
      await expect.poll(() => hojaAbierta(p, "hoja-mas"), { timeout: NAVEGACION }).toBe(false);
      // La nota del enlace nuevo, en el «?» «Quitar el acceso o eliminar».
      expect(await textoDeLaAyuda(p, "Quitar el acceso o eliminar")).toContain("El enlace nuevo sirve si olvidó su contraseña. Vence en 24 horas.");
      expect(await sinDesborde(p), "ficha en 390 px").toBe(true);
      await sinViolacionesSerias(p, "ficha de Brayan, teléfono");

      // R55: «Cambiar por sede» → «Cambiar: Módulos y sedes», que abre la hoja por ?panel=sede (antes, ?cambiar=sede).
      await p.getByRole("link", { name: /^Cambiar\s*:\s*Módulos y sedes$/ }).click();
      await p.waitForURL((url) => url.searchParams.get("panel") === "sede", { timeout: NAVEGACION });
      await esperarContenido(p);
      await p.getByRole("heading", { level: 2, name: "Cambiar por sede" }).waitFor({ timeout: NAVEGACION });
      expect(await textoDe(p)).toContain("Marca qué puede hacer en cada sede. Lo que no marques, no lo ve.");
      // «Ver y cargar · Cable», antes en la ficha: ahora en «Lo que tiene hoy», plegado dentro de la hoja.
      const hoy = p.locator("dialog#hoja-sede details").filter({ has: p.locator("summary", { hasText: "Lo que tiene hoy" }) });
      await hoy.locator(":scope > summary").click();
      expect(await hoy.innerText()).toContain("Ver y cargar · Cable");
      expect(await p.getByRole("group", { name: "Compras" }).count()).toBeGreaterThanOrEqual(1);
      expect(await p.getByRole("checkbox", { name: "Ver · Compras · Cable" }).isChecked()).toBe(true);
      expect(await p.getByRole("button", { name: "Guardar los permisos" }).count()).toBe(1);
      expect(await p.getByRole("link", { name: "Cancelar" }).count()).toBeGreaterThanOrEqual(1);
      expect(await sinDesborde(p), "matriz en 390 px").toBe(true);
      await sinViolacionesSerias(p, "Cambiar por sede, teléfono");
      await p.setViewportSize({ width: 320, height: 720 });
      await p.waitForTimeout(300);
      expect(await sinDesborde(p), "matriz en 320 px").toBe(true);

      // En el escritorio, lo mismo sin desborde. No se guarda nada.
      const e = await como(ESCRITORIO);
      const ruta = await abrirFicha(e, BRAYAN);
      await ir(e, `${ruta}?cambiar=sede`);
      expect(await e.getByRole("checkbox", { name: "Ver · Compras · Cable" }).count()).toBe(1);
      expect(await sinDesborde(e), "matriz en escritorio").toBe(true);
      await sinViolacionesSerias(e, "Cambiar por sede, escritorio");
    },
    PRUEBA,
  );

  it(
    "quitar el acceso y deshacer dentro de los 5 s; quitarlo otra vez y «Devolver el acceso»",
    async () => {
      const p = await como(TELEFONO);
      await abrirFicha(p, new RegExp(`^${ACTIVA.nombre}`));
      await expect(p.getByRole("heading", { level: 1, name: ACTIVA.nombre }).isVisible()).resolves.toBe(true);
      expect(await textoDe(p)).toContain("Activo");

      await p.getByRole("button", { name: "Quitar el acceso" }).click();
      await p.getByText(`Listo. Le quitaste el acceso a ${ACTIVA.nombre}.`).waitFor({ timeout: NAVEGACION });
      let texto = await textoDe(p);
      // R55: «<nombre> ya no puede entrar.» → bajo el nombre, «Ya no puede entrar»; la frase entera, en el «?» «Sin acceso»
      // (se mira abajo, pasado el plazo de deshacer).
      expect(texto).toContain("Ya no puede entrar");
      expect(texto).toContain("Sin acceso");
      expect(await p.getByRole("button", { name: "Devolver el acceso" }).count()).toBe(1);
      await p.getByRole("button", { name: /^Deshacer/ }).click({ timeout: 4_000 });
      await p.waitForFunction(() => !document.querySelector("main")?.textContent?.includes("Sin acceso"), undefined, { timeout: NAVEGACION });
      await esperarContenido(p);
      texto = await textoDe(p);
      expect(texto).not.toContain("Sin acceso");
      expect(texto).toContain("Activo");
      const [deshecho] = await sql<{ activo: boolean }[]>`select activo from perfiles where id = ${ids.activa}`;
      expect(deshecho?.activo).toBe(true);

      // Otra vez, y se deja pasar el plazo de deshacer: «Devolver el acceso» la deja activa.
      await p.getByRole("button", { name: "Quitar el acceso" }).click();
      await p.getByText(`Listo. Le quitaste el acceso a ${ACTIVA.nombre}.`).waitFor({ timeout: NAVEGACION });
      await p.waitForTimeout(6_000);
      const [quitado] = await sql<{ activo: boolean }[]>`select activo from perfiles where id = ${ids.activa}`;
      expect(quitado?.activo).toBe(false);
      expect(await textoDeLaAyuda(p, "Sin acceso")).toContain(`${ACTIVA.nombre} ya no puede entrar. Lo que hizo sigue en la bitácora.`);
      await p.getByRole("button", { name: "Devolver el acceso" }).click();
      await p.waitForFunction(() => !document.querySelector("main")?.textContent?.includes("Sin acceso"), undefined, { timeout: NAVEGACION });
      await esperarContenido(p);
      expect(await textoDe(p)).toContain("Activo");
      const [devuelto] = await sql<{ activo: boolean }[]>`select activo from perfiles where id = ${ids.activa}`;
      expect(devuelto?.activo).toBe(true);
    },
    PRUEBA,
  );

  it(
    "la única dueña: en su ficha, «Eres la única dueña» con su «?», y sin «Quitar el acceso» (R55: antes, inactivo)",
    async () => {
      for (const vista of [TELEFONO, ESCRITORIO]) {
        const p = await como(vista);
        await abrirFicha(p, DUENA);
        await expect(p.getByRole("heading", { level: 1, name: /^Cecilia Marulanda.*\(tú\)$/ }).isVisible()).resolves.toBe(true);
        // R55: «Eres la única dueña.» y el botón inactivo con «No disponible: eres la única dueña.» → la línea «Eres la única
        // dueña» con su «?», y ningún botón «Quitar el acceso» (ni a la vista ni en una hoja).
        expect(await textoDe(p)).toContain("Eres la única dueña");
        expect(await textoDeLaAyuda(p, "Eres la única dueña")).toContain(
          "No puedes quitarte el acceso, eliminarte ni cambiar tu rol. Para hacerlo, primero nombra a otra persona como dueña.",
        );
        expect(await p.getByRole("button", { name: "Quitar el acceso" }).count()).toBe(0);
        expect(await p.locator("main form button", { hasText: "Quitar el acceso" }).count(), "ningún formulario «Quitar el acceso»").toBe(0);
        // Para una dueña no hay «Ver como esta persona», ni «Cambiar el rol» en su propia ficha, ni «Cambiar por sede».
        // R55: los enlaces son «Cambiar: Rol» y «Cambiar: Módulos y sedes»; sus filas quedan de lectura.
        expect(await p.getByRole("button", { name: "Ver como esta persona" }).count()).toBe(0);
        expect(await p.getByRole("link", { name: /^Cambiar\s*:\s*Rol$/ }).count()).toBe(0);
        expect(await p.locator("dialog#hoja-rol").count(), "sin la hoja «Cambiar el rol»").toBe(0);
        expect(await p.getByRole("link", { name: /^Cambiar\s*:\s*Módulos y sedes$/ }).count()).toBe(0);
        const datos = await p.locator('section[aria-label="Datos de la persona"] ul[data-datos]').innerText();
        expect(datos).toContain("Dueña");
        expect(datos).toContain("Todo · Todas las sedes");
        // Pedirlo por la dirección no abre nada ni le quita nada (antes: oprimir el botón inactivo).
        await ir(p, `${new URL(p.url()).pathname}?cambiar=rol`);
        expect(await p.locator("dialog#hoja-rol").count()).toBe(0);
        await ir(p, `${new URL(p.url()).pathname}?panel=sede`);
        expect(await p.locator("dialog#hoja-sede").count()).toBe(0);
        const [duena] = await sql<{ activo: boolean }[]>`select activo from perfiles where id = ${idDe("duena")}`;
        expect(duena?.activo).toBe(true);
        await sinViolacionesSerias(p, `ficha de la dueña, ${vista.width} px`);
      }
    },
    PRUEBA,
  );

  // R27 (#2): las columnas de la lista se alinean en todas las filas, también la de la dueña, que no tiene las mismas
  // acciones.
  it(
    "R27 (#2): en el escritorio, cada columna de /accesos empieza en el mismo x en todas las filas; en 390 y 320 px, sin desborde",
    async () => {
      const e = await como(ESCRITORIO);
      await ir(e, "/accesos");
      const filas = e.locator("li[data-persona]");
      const n = await filas.count();
      expect(n, "filas de la lista").toBeGreaterThan(2);
      const nombres = await filas.evaluateAll((lis) => lis.map((li) => li.getAttribute("data-persona") ?? ""));
      expect(nombres.some((x) => x.startsWith("Cecilia Marulanda")), "la fila de la dueña está").toBe(true);
      // R55: las columnas son nombre, rol, estado (solo si no es activo) y cuándo entró; «Ver» ya no existe (toda la fila es
      // el enlace). El nombre mide lo mismo en todas y «ingreso» va a la derecha con ancho fijo: se comparan su x, su
      // ancho y su borde derecho. El estado no tiene x fijo (está solo en algunas filas): no pisa a «ingreso».
      const medidas = (c: string) =>
        filas.evaluateAll(
          (lis, col) =>
            lis.map((li) => {
              const r = li.querySelector(`[data-columna="${col}"]`)?.getBoundingClientRect();
              return r ? { x: r.x, ancho: r.width, derecha: r.right } : { x: Number.NaN, ancho: Number.NaN, derecha: Number.NaN };
            }),
          c,
        );
      const iguales = (valores: number[], que: string): void => {
        expect(valores.every((x) => Number.isFinite(x)), `todas las filas tienen ${que}`).toBe(true);
        expect(Math.max(...valores) - Math.min(...valores), `${que}: ${valores.map((x) => x.toFixed(1)).join(", ")}`).toBeLessThanOrEqual(1);
      };
      for (const columna of ["persona", "ingreso"]) {
        const m = await medidas(columna);
        iguales(m.map((x) => x.x), `columna ${columna}, x`);
        iguales(m.map((x) => x.ancho), `columna ${columna}, ancho`);
        if (columna === "ingreso") iguales(m.map((x) => x.derecha), "columna ingreso, borde derecho");
      }
      const estadoAntesDelIngreso = await filas.evaluateAll((lis) =>
        lis.flatMap((li) => {
          const estado = li.querySelector('[data-columna="estado"]')?.getBoundingClientRect();
          const ingreso = li.querySelector('[data-columna="ingreso"]')?.getBoundingClientRect();
          return estado && ingreso ? [{ persona: li.getAttribute("data-persona"), pisa: estado.right > ingreso.x + 0.5 || Math.abs(estado.top - ingreso.top) > ingreso.height }] : [];
        }),
      );
      expect(estadoAntesDelIngreso.length, "alguna fila con estado (la invitación de la prueba)").toBeGreaterThan(0);
      expect(estadoAntesDelIngreso.filter((x) => x.pisa), "el estado va en la misma línea, antes de «ingreso»").toEqual([]);
      // «ver» → cada fila es un solo enlace a la persona, del mismo ancho en todas.
      const enlaces = await filas.evaluateAll((lis) => lis.map((li) => ({ n: li.querySelectorAll('a[href^="/accesos/"]').length, ancho: li.querySelector("a")?.getBoundingClientRect().width ?? Number.NaN })));
      expect(enlaces.every((x) => x.n === 1), "un enlace por fila").toBe(true);
      iguales(enlaces.map((x) => x.ancho), "el enlace de la fila, ancho");

      const p = await como(TELEFONO);
      await ir(p, "/accesos");
      expect(await sinDesborde(p), "/accesos en 390 px").toBe(true);
      await p.setViewportSize({ width: 320, height: 720 });
      await p.waitForTimeout(300);
      expect(await sinDesborde(p), "/accesos en 320 px").toBe(true);
    },
    PRUEBA,
  );

  it(
    "R27: eliminar a Daniela pide confirmación, deja deshacer y, pasada la ventana, su cuenta de Auth se borra y su fila queda eliminada",
    async () => {
      const p = await como(TELEFONO);
      const ficha = await abrirFicha(p, new RegExp(`^${DANIELA.nombre}`));
      // R55: «Eliminar» pasó a la hoja «Más acciones» y abre su confirmación por ?panel=eliminar (antes, ?cambiar=eliminar).
      await p.locator("main").getByRole("link", { name: "Más", exact: true }).click();
      await expect.poll(() => hojaAbierta(p, "hoja-mas"), { timeout: NAVEGACION }).toBe(true);
      await p.locator("dialog#hoja-mas").getByRole("link", { name: "Eliminar", exact: true }).click();
      await p.waitForURL((url) => url.searchParams.get("panel") === "eliminar", { timeout: NAVEGACION });
      await expect.poll(() => hojaAbierta(p, "hoja-eliminar"), { timeout: NAVEGACION }).toBe(true);
      await esperarContenido(p);
      let texto = await textoDe(p);
      expect(texto).toContain(`Eliminar a ${DANIELA.nombre}`);
      expect(texto).toContain("Sale de la lista y no podrá entrar. Lo que hizo queda en la bitácora.");
      expect(await p.getByRole("link", { name: "No eliminar" }).count()).toBe(1);
      await sinViolacionesSerias(p, "confirmar eliminar, teléfono");

      // Eliminar y deshacer dentro de los 5 s.
      await p.getByRole("button", { name: `Eliminar a ${DANIELA.nombre}` }).click();
      await p.waitForURL((url) => url.pathname === "/accesos" && url.searchParams.has("eliminada_persona"), { timeout: NAVEGACION });
      await p.getByText(`Eliminaste a ${DANIELA.nombre}.`, { exact: false }).first().waitFor({ timeout: NAVEGACION });
      texto = await textoDe(p);
      expect(texto).toMatch(new RegExp(`Eliminaste a ${DANIELA.nombre}\\.`));
      const deshacer = p.getByRole("button", { name: new RegExp(`^Deshacer.*eliminar a ${DANIELA.nombre}`) });
      expect(await deshacer.count(), "«Deshacer: eliminar a Daniela Prueba R27»").toBe(1);
      expect(await filaDe(p, DANIELA.nombre).count(), "ya no está en la lista").toBe(0);
      await deshacer.click({ timeout: 4_000 });
      await p.waitForURL((url) => url.pathname === ficha, { timeout: NAVEGACION });
      await esperarContenido(p);
      expect(await textoDe(p)).toContain("Deshiciste la eliminación");
      const [deshecha] = await sql<{ activo: boolean; pedido: Date | null; eliminada: Date | null }[]>`
        select activo, eliminar_pedido_en as pedido, eliminada_en as eliminada from perfiles where id = ${ids.daniela}`;
      expect(deshecha).toEqual({ activo: true, pedido: null, eliminada: null });

      // Otra vez, y se deja pasar la ventana: el servidor la completa después de responder.
      await ir(p, `${ficha}?cambiar=eliminar`);
      await p.getByRole("button", { name: `Eliminar a ${DANIELA.nombre}` }).click();
      await p.waitForURL((url) => url.pathname === "/accesos" && url.searchParams.has("eliminada_persona"), { timeout: NAVEGACION });
      let eliminada: Date | null = null;
      let enAuth = true;
      for (let i = 0; i < 30 && (eliminada === null || enAuth); i += 1) {
        await p.waitForTimeout(1_000);
        const [fila] = await sql<{ eliminada: Date | null }[]>`select eliminada_en as eliminada from perfiles where id = ${ids.daniela}`;
        eliminada = fila?.eliminada ?? null;
        // R27 (migración 132): la cuenta no se borra; queda bloqueada y con otro correo, y no puede entrar.
        const { data } = await servicio().auth.admin.getUserById(ids.daniela);
        enAuth = data?.user?.email === DANIELA.correo;
      }
      expect(eliminada, "perfiles.eliminada_en").not.toBeNull();
      expect(enAuth, "su correo ya no es de una cuenta").toBe(false);
      const { error: alEntrar } = await publico().auth.signInWithPassword({ email: DANIELA.correo, password: contrasenaDePrueba() });
      expect(alEntrar, "no puede entrar").not.toBeNull();
      await ir(p, "/accesos");
      expect(await filaDe(p, DANIELA.nombre).count(), "sigue fuera de la lista").toBe(0);
    },
    PRUEBA,
  );

  it(
    "R27: la única dueña: en su ficha no hay «Eliminar» (R55: antes, inactivo) y el «?» dice que no puede eliminarse",
    async () => {
      for (const vista of [TELEFONO, ESCRITORIO]) {
        const p = await como(vista);
        await abrirFicha(p, DUENA);
        // R55: ni botón ni enlace «Eliminar» (tampoco en una hoja, ni «Más»); la razón, en el «?» «Eres la única dueña».
        expect(await p.getByRole("button", { name: "Eliminar", exact: true }).count()).toBe(0);
        expect(await p.getByRole("link", { name: "Eliminar", exact: true }).count()).toBe(0);
        expect(await p.locator('main a[href*="panel=eliminar"]').count(), "ningún enlace a la hoja de eliminar").toBe(0);
        expect(await p.locator("dialog#hoja-eliminar, dialog#hoja-mas").count()).toBe(0);
        expect(await textoDeLaAyuda(p, "Eres la única dueña")).toContain("eliminarte");
        // Pedir la confirmación por la dirección no la abre ni elimina nada (antes: oprimir el botón inactivo).
        await ir(p, `${new URL(p.url()).pathname}?panel=eliminar`);
        expect(await p.locator("dialog#hoja-eliminar").count()).toBe(0);
        expect(await p.getByRole("button", { name: /^Eliminar a / }).count()).toBe(0);
        const [duena] = await sql<{ activo: boolean; pedido: Date | null }[]>`select activo, eliminar_pedido_en as pedido from perfiles where id = ${idDe("duena")}`;
        expect(duena).toEqual({ activo: true, pedido: null });
      }
    },
    PRUEBA,
  );

  it(
    "la invitación vencida: lo dice la ficha y la lista, y «Eliminar la invitación» deja deshacer",
    async () => {
      const p = await como(TELEFONO);
      await ir(p, "/accesos");
      expect(await filaDe(p, VENCIDA.nombre).innerText()).toContain("Invitación vencida");
      await abrirFicha(p, new RegExp(`^${VENCIDA.nombre}`));
      const texto = await textoDe(p);
      expect(texto).toMatch(/La invitación venció el \d/);
      // R55: la nota pasó al «?» «La invitación».
      expect(await textoDeLaAyuda(p, "La invitación")).toContain("Copia un enlace nuevo y mándaselo por WhatsApp. El anterior deja de servir.");
      expect(await p.getByRole("button", { name: "Copiar un enlace nuevo", exact: true }).count()).toBe(1);
      await sinViolacionesSerias(p, "ficha de una invitación vencida, teléfono");

      await p.getByRole("button", { name: "Eliminar la invitación" }).click();
      await p.waitForURL((url) => url.pathname === "/accesos", { timeout: NAVEGACION });
      await p.getByText(`Listo. Eliminaste la invitación de ${VENCIDA.nombre}.`).waitFor({ timeout: NAVEGACION });
      expect(await p.getByRole("button", { name: /^Deshacer/ }).count()).toBe(1);
    },
    PRUEBA,
  );

  it(
    "«Ver como esta persona» desde la ficha de Brayan lleva a su inicio con la franja; «Volver a ser tú» regresa a la ficha",
    async () => {
      const p = await como(ESCRITORIO);
      const ficha = await abrirFicha(p, BRAYAN);
      await p.getByRole("button", { name: "Ver como esta persona" }).click();
      await p.waitForURL((url) => url.pathname === "/mi-sede", { timeout: NAVEGACION });
      await esperarContenido(p);
      await p.getByText(/Estás viendo la plataforma como Brayan Giraldo/).first().waitFor({ timeout: NAVEGACION });
      await p.getByRole("button", { name: "Volver a ser tú" }).first().click();
      await p.waitForURL((url) => url.pathname === ficha, { timeout: NAVEGACION });
      await esperarContenido(p);
      expect(await p.locator("body").innerText()).toContain("Volviste a ser tú.");
      expect(await p.getByText(/Estás viendo la plataforma como/).count()).toBe(0);
    },
    PRUEBA,
  );

  it(
    "abrir Norte en dos pasos y llegar a «Invitar a una persona de Norte» con Norte marcada",
    async () => {
      const [ya] = await sql<{ n: number }[]>`select count(*)::int as n from sedes where empresa_id = ${EMPRESA} and lower(nombre) = 'norte'`;
      if ((ya?.n ?? 0) > 0) throw new Error("La base ya tiene una sede Norte (¿la abrió otro recorrido o el demo?). Este caso la abre: siembra otra vez.");
      const p = await como(TELEFONO);
      await ir(p, "/sedes/nueva");
      await expect(p.getByRole("heading", { level: 1, name: "Abrir una sede" }).isVisible()).resolves.toBe(true);
      expect(await textoDe(p)).toContain("Paso 1 de 2 · la sede");
      await sinViolacionesSerias(p, "/sedes/nueva paso 1, teléfono");
      await p.getByLabel("Nombre de la sede").fill(NORTE.nombre);
      await p.getByLabel("Municipio", { exact: true }).fill(NORTE.municipio);
      await p.getByLabel(/^Código del municipio/).fill(NORTE.codigo);
      await p.getByLabel("Centro de costo en World Office").fill(NORTE.centro);
      await p.getByLabel("Bodega en World Office").fill(NORTE.bodega);
      await p.getByRole("button", { name: "Seguir" }).click();
      await p.waitForURL((url) => url.searchParams.get("paso") === "2", { timeout: NAVEGACION });
      await esperarContenido(p);
      expect(await textoDe(p)).toContain("Paso 2 de 2 · lo que hereda");
      expect(await sinDesborde(p), "paso 2 en 390 px").toBe(true);
      await sinViolacionesSerias(p, "/sedes/nueva paso 2, teléfono");
      const hereda = p.getByRole("group", { name: "¿De qué sede copia las reglas?" });
      for (const sede of ["Centro", "Cable", "Circunvalar"]) expect(await hereda.getByRole("radio", { name: sede, exact: true }).isChecked(), `${sede} sin marcar`).toBe(false);
      await hereda.getByRole("radio", { name: "Centro", exact: true }).check();
      await p.getByRole("group", { name: "¿Cómo llegan sus ventas?" }).getByRole("radio", { name: "De otro punto de venta, por archivo" }).check();
      await p.getByRole("button", { name: "Abrir la sede" }).click();

      await p.getByText(`Abriste ${NORTE.nombre}.`).waitFor({ timeout: NAVEGACION });
      const norte = new URL(p.url()).searchParams.get("abierta") ?? "";
      expect(norte).toMatch(/^[0-9a-f-]{36}$/);
      expect(await textoDe(p)).toContain("Ya aparece en tu inicio, todavía sin movimientos.");
      expect(await p.getByRole("link", { name: "Ir al inicio" }).count()).toBe(1);
      const [sede] = await sql<{ centro_costo_wo: string; origen_ventas: string; hereda_de: string }[]>`
        select centro_costo_wo, origen_ventas, hereda_de::text as hereda_de from sedes where id = ${norte}`;
      expect(sede).toEqual({ centro_costo_wo: NORTE.centro, origen_ventas: "otro_pos", hereda_de: sedeDe("Centro") });

      await p.getByRole("link", { name: `Invitar a una persona de ${NORTE.nombre}` }).click();
      await p.waitForURL((url) => url.pathname === "/accesos/invitar" && url.searchParams.get("sede") === norte, { timeout: NAVEGACION });
      await esperarContenido(p);
      expect(await p.getByRole("group", { name: "Sedes" }).getByRole("checkbox", { name: NORTE.nombre, exact: true }).isChecked()).toBe(true);
    },
    PRUEBA,
  );

  // R27 (D116): la sede Norte que abrió la prueba anterior. En pantalla nunca dice «cerrar»: en Inicio y en el
  // contador, «cerrar» es el cierre del mes.
  it(
    "R27: /sedes lista Norte; dejarla de operar desde mañana, volver a operarla y cambiar su municipio desde el mes siguiente, sin decir «cerrar»",
    async () => {
      const [fila] = await sql<{ id: string }[]>`select id::text as id from sedes where empresa_id = ${EMPRESA} and nombre = ${NORTE.nombre} and centro_costo_wo = ${NORTE.centro}`;
      if (!fila) throw new Error("No está la sede Norte de la prueba anterior.");
      const norte = fila.id;
      const ruta = `/sedes/${norte}`;
      const sinCerrar = async (pagina: Page, donde: string): Promise<void> => {
        const texto = await textoDe(pagina);
        expect(texto, `${donde}: no dice «cerrar» ni «cerró»`).not.toMatch(/cerr(ar|ó)/i);
        expect(texto, `${donde}: no dice «cerrada»`).not.toMatch(/cerrada/i);
      };
      const enAnchos = async (pagina: Page, donde: string): Promise<void> => {
        expect(await sinDesborde(pagina), `${donde} en 390 px`).toBe(true);
        await pagina.setViewportSize({ width: 320, height: 720 });
        await pagina.waitForTimeout(300);
        expect(await sinDesborde(pagina), `${donde} en 320 px`).toBe(true);
        await pagina.setViewportSize(TELEFONO);
        await pagina.waitForTimeout(300);
      };

      const p = await como(TELEFONO);
      await ir(p, "/sedes");
      await expect(p.getByRole("heading", { level: 1, name: "Sedes" }).isVisible()).resolves.toBe(true);
      const lista = p.getByRole("list", { name: "Sedes" });
      expect(await lista.getByRole("listitem").filter({ hasText: NORTE.nombre }).count()).toBe(1);
      await sinCerrar(p, "/sedes");
      await enAnchos(p, "/sedes");
      await sinViolacionesSerias(p, "/sedes, teléfono");
      await lista.getByRole("link", { name: `Ver la sede ${NORTE.nombre}` }).click();
      await p.waitForURL((url) => url.pathname === ruta, { timeout: NAVEGACION });
      await esperarContenido(p);
      await expect(p.getByRole("heading", { level: 1, name: NORTE.nombre }).isVisible()).resolves.toBe(true);
      expect(await textoDe(p)).toMatch(/\bOpera\b/); // R51: «Opera.» → «Opera», junto al nombre
      expect(await p.getByRole("link", { name: "Dejar de operar la sede" }).count()).toBe(1);
      await sinCerrar(p, "/sedes/<norte>");
      await enAnchos(p, "/sedes/<norte>");
      await sinViolacionesSerias(p, "/sedes/<norte>, teléfono");

      // Dejar de operar: primero lo que queda pendiente, después la confirmación con la fecha.
      await ir(p, `${ruta}?cambiar=operar`);
      await sinCerrar(p, "?cambiar=operar");
      const fecha = p.getByLabel("Desde el día");
      const minimo = (await fecha.getAttribute("min")) ?? "";
      const manana = new Date(Date.now() - 5 * 3_600_000 + 24 * 3_600_000).toISOString().slice(0, 10);
      const desde = manana >= minimo ? manana : minimo;
      await fecha.fill(desde);
      await p.getByRole("button", { name: "Ver lo que queda pendiente" }).click();
      await p.waitForURL((url) => url.searchParams.get("desde") === desde, { timeout: NAVEGACION });
      await esperarContenido(p);
      // R51: los pendientes, en cuatro filas de la hoja «Dejar de operar» (antes, «Antes de confirmar, lo que queda pendiente de Norte:»).
      expect(await textoDe(p)).toContain("Lo que queda pendiente");
      expect(await p.locator("dialog#hoja-operar dl[data-pendientes] dt").allInnerTexts()).toEqual(["Documentos por enviar", "Meses abiertos", "Pierde el acceso", "Su historia"]);
      const confirmar = p.getByRole("button", { name: `Dejar de operar ${NORTE.nombre} desde el ${fechaLarga(desde)}` });
      expect(await confirmar.count()).toBe(1);
      await sinCerrar(p, "?cambiar=operar&desde=…");
      await enAnchos(p, "?cambiar=operar&desde=…");
      await sinViolacionesSerias(p, "?cambiar=operar&desde=…, teléfono");
      await confirmar.click();
      // R51: la hoja va por ?panel=operar (el GET de «Ver lo que queda pendiente» ya no lleva ?cambiar): se espera la vuelta
      // con su aviso, sin hoja.
      await p.waitForURL((url) => url.pathname === ruta && url.searchParams.get("panel") === null && url.searchParams.get("aviso") !== null, { timeout: NAVEGACION });
      await esperarContenido(p);
      const dejo = await textoDe(p);
      expect(dejo).toMatch(new RegExp(`(No opera desde el|Deja de operar el) ${fechaLarga(desde)}`));
      expect(await p.getByRole("button", { name: "Volver a operar" }).count()).toBe(1);
      await sinCerrar(p, "/sedes/<norte> sin operar");
      await enAnchos(p, "/sedes/<norte> sin operar");
      await sinViolacionesSerias(p, "/sedes/<norte> sin operar, teléfono");
      await ir(p, "/sedes");
      expect(await lista.getByRole("listitem").filter({ hasText: NORTE.nombre }).innerText()).toMatch(/(No opera desde el|Deja de operar el) /);
      await sinCerrar(p, "/sedes con Norte sin operar");
      const [enLaBase] = await sql<{ desde: string | null }[]>`select cerrada_desde::text as desde from sedes where id = ${norte}`;
      expect(enLaBase?.desde).toBe(desde);

      // Volver a operar.
      await ir(p, ruta);
      await p.getByRole("button", { name: "Volver a operar" }).click();
      await p.getByRole("link", { name: "Dejar de operar la sede" }).waitFor({ timeout: NAVEGACION });
      await esperarContenido(p);
      expect(await p.getByRole("button", { name: "Volver a operar" }).count()).toBe(0);
      expect(await textoDe(p)).toMatch(/\bOpera\b/);
      expect(await p.getByRole("link", { name: "Dejar de operar la sede" }).count()).toBe(1);
      await sinCerrar(p, "/sedes/<norte> opera otra vez");
      const [otraVez] = await sql<{ desde: string | null }[]>`select cerrada_desde::text as desde from sedes where id = ${norte}`;
      expect(otraVez?.desde).toBeNull();

      // Editar: el municipio cambia desde el mes siguiente (el que propone el formulario). R51: ya no hay «Editar» con
      // todo; se cambia en la hoja del municipio, desde «Cambiar» en su fila (?panel=municipio).
      await p.getByRole("link", { name: /^Cambiar\s*:\s*Municipio$/ }).click();
      await p.waitForURL((url) => url.searchParams.get("panel") === "municipio", { timeout: NAVEGACION });
      await p.waitForSelector("dialog#hoja-municipio[open]", { timeout: NAVEGACION });
      await esperarContenido(p);
      await sinCerrar(p, "?panel=municipio");
      await enAnchos(p, "?panel=municipio");
      await sinViolacionesSerias(p, "?panel=municipio, teléfono");
      const hoja = p.locator("dialog#hoja-municipio");
      await hoja.getByLabel("Municipio", { exact: true }).fill("Pereira");
      await hoja.getByLabel("Código del municipio (cinco dígitos)").fill("66001");
      const mes = await hoja.getByLabel("Desde qué mes cuenta").inputValue();
      expect(mes).toMatch(/^\d{4}-\d{2}$/);
      await p.getByRole("button", { name: "Guardar", exact: true }).click();
      await p.waitForURL((url) => url.pathname === ruta && url.searchParams.get("panel") === null && url.searchParams.get("aviso") !== null, { timeout: NAVEGACION });
      await esperarContenido(p);
      const datos = await textoDe(p);
      expect(datos).toContain("Municipio"); // R51: la fila del municipio (antes, la tarjeta «Datos de la sede»)
      expect(datos).toContain(`Desde el ${fechaLarga(`${mes}-01`)}, Pereira`);
      await sinCerrar(p, "/sedes/<norte> editada");
      const municipios = await sql<{ desde: string; codigo: string }[]>`select desde::text as desde, codigo_municipio as codigo from sedes_municipios where sede_id = ${norte}`;
      expect(municipios).toEqual([{ desde: `${mes}-01`, codigo: "66001" }]);
    },
    PRUEBA,
  );

  it(
    "/modelo dice si el modelo está apagado o activo y tiene sus plegables; /aprobacion abre",
    async () => {
      const p = await como(ESCRITORIO);
      await ir(p, "/modelo");
      await expect(p.getByRole("heading", { level: 1, name: "Modelo de lenguaje" }).isVisible()).resolves.toBe(true);
      // R55: el párrafo, en el «?» del título; el h2 «Modelo de lenguaje: apagado|activo» → la píldora junto al h1.
      expect(await textoDeLaAyuda(p, "Modelo de lenguaje")).toContain("Solo tú lo enciendes o lo apagas. Viene apagado.");
      const estado = p.locator("span[data-estado-modelo]");
      expect(await estado.count()).toBe(1);
      const cual = (await estado.getAttribute("data-estado-modelo")) ?? "";
      expect(cual).toMatch(/^(apagado|activo)$/);
      expect((await estado.innerText()).trim()).toBe(cual === "activo" ? "Activo" : "Apagado");
      // Los plegables (details > summary) → dos filas que abren su hoja (dialog#llave y dialog#fotos).
      for (const [plegable, hoja] of [["La llave y los proveedores", "llave"], ["Cómo se leen las fotos de los soportes", "fotos"]] as const) {
        const fila = p.locator(`main button[aria-controls="${hoja}"]`).filter({ hasText: plegable });
        expect(await fila.count(), plegable).toBe(1);
        await fila.click();
        await expect.poll(() => hojaAbierta(p, hoja), { timeout: NAVEGACION }).toBe(true);
        expect(await p.locator(`dialog#${hoja}`).innerText()).toContain(plegable);
        await p.keyboard.press("Escape");
        await expect.poll(() => hojaAbierta(p, hoja), { timeout: NAVEGACION }).toBe(false);
      }
      await sinViolacionesSerias(p, "/modelo, escritorio");

      const respuesta = await p.goto(new URL("/aprobacion", URL_APP).toString(), { timeout: NAVEGACION });
      await esperarContenido(p);
      expect(respuesta?.status() ?? 0).toBeLessThan(400);
      expect(await p.getByRole("heading", { level: 1 }).count()).toBe(1);
      expect(await textoDe(p)).not.toContain("No tienes acceso a esta parte");
      await sinViolacionesSerias(p, "/aprobacion, escritorio");
    },
    PRUEBA,
  );

  // R26 (D107 A, brief R6): lo que la dueña marca en «Cambiar por sede» manda sobre el menú y la guarda de cada
  // pantalla, no el menú fijo del rol.
  it(
    "R26: la dueña le da Egresos de Cable a Brayan y le quita Inventarios; como Brayan, Egresos está en el menú y abre, Inventarios no",
    async () => {
      type Permiso = { id: string; empresa_id: string; perfil_id: string; modulo: string; sede_id: string | null; accion: string; creado_en: Date };
      const brayan = idDe("cable");
      const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
      const desde = reloj?.ahora ?? inicio;
      const originales = await sql<Permiso[]>`select id, empresa_id, perfil_id, modulo, sede_id, accion, creado_en from permisos where perfil_id = ${brayan}`;
      expect(originales.length, "Brayan tiene permisos sembrados").toBeGreaterThan(0);
      let entrada: BrowserContext | undefined;
      try {
        // 1. Como la dueña: «Cambiar por sede» en la ficha de Brayan.
        const p = await como(ESCRITORIO);
        const ruta = await abrirFicha(p, BRAYAN);
        await ir(p, `${ruta}?cambiar=sede`);
        await p.getByRole("heading", { level: 2, name: "Cambiar por sede" }).waitFor({ timeout: NAVEGACION });
        for (const casilla of ["Ver · Egresos · Cable", "Cargar · Egresos · Cable"]) await p.getByRole("checkbox", { name: casilla, exact: true }).check();
        const deInventarios = p.getByRole("checkbox", { name: /^.+ · Inventarios · Cable$/ });
        expect(await deInventarios.count(), "casillas de Inventarios en Cable").toBeGreaterThan(0);
        for (let i = 0; i < (await deInventarios.count()); i += 1) await deInventarios.nth(i).uncheck();
        await p.getByRole("button", { name: "Guardar los permisos" }).click();
        await p.waitForURL((url) => url.pathname === ruta && url.searchParams.get("cambiar") !== "sede", { timeout: NAVEGACION });
        await esperarContenido(p);
        const guardados = await sql<{ modulo: string; accion: string }[]>`
          select modulo, accion from permisos where perfil_id = ${brayan} and sede_id = ${sedeDe("Cable")} and modulo in ('egresos', 'inventarios')`;
        expect(guardados.filter((x) => x.modulo === "egresos").map((x) => x.accion).sort(), "Egresos de Cable guardado").toEqual(["cargar", "ver"]);
        expect(guardados.filter((x) => x.modulo === "inventarios"), "Inventarios de Cable quitado").toEqual([]);

        // 2. En otro navegador, como Brayan.
        entrada = await navegador.newContext({ viewport: ESCRITORIO, locale: "es-CO" });
        const b = await entrada.newPage();
        b.setDefaultTimeout(NAVEGACION);
        await ir(b, "/ingreso");
        await b.getByLabel("Correo").fill(correoDe("Brayan Giraldo"));
        await b.getByLabel("Contraseña", { exact: true }).fill(contrasenaDePrueba());
        await b.getByRole("button", { name: "Ingresar", exact: true }).click();
        await b.waitForURL((url) => !url.pathname.startsWith("/ingreso"), { timeout: NAVEGACION });
        await esperarContenido(b);

        const menu = b.locator("aside").getByRole("navigation", { name: "Menú" });
        await menu.waitFor({ timeout: NAVEGACION });
        expect.soft(await menu.getByRole("link", { name: "Egresos", exact: true }).count(), "«Egresos» en el menú de Brayan").toBeGreaterThanOrEqual(1);
        expect.soft(await menu.getByRole("link", { name: "Inventarios", exact: true }).count(), "«Inventarios» fuera del menú de Brayan").toBe(0);

        await ir(b, "/modulos/egresos");
        const egresos = await textoDe(b);
        expect.soft(egresos, "/modulos/egresos abre").not.toContain("No tienes acceso a esta parte");
        expect.soft(egresos, "/modulos/egresos abre").not.toContain("No tienes acceso a esta parte");
        expect.soft(await b.getByRole("heading", { level: 1, name: "Egresos", exact: true }).count(), "título Egresos").toBe(1);

        await ir(b, "/modulos/inventarios");
        expect.soft(await textoDe(b), "/modulos/inventarios cerrado").toContain("No tienes acceso a esta parte. Pídeselo a Cecilia Marulanda.");

        // #39: lo que Brayan no puede ver, o lo que no existe, es una página de la plataforma, en español y dentro
        // del marco (con el menú), sin la 404 de Next y sin ningún dato del documento. La seguridad por fila no deja
        // distinguir «no existe» de «no tienes acceso»: el texto cubre los dos. Un documento de Inventarios de Cable;
        // si la base aún no tiene ninguno (la sembrada sin procesar), uno de otra sede, que tampoco ve.
        const [ajeno] = await sql<{ id: string; tercero: string | null; numero: string | null }[]>`
          select id, tercero, numero::text as numero from documentos
          where empresa_id = ${EMPRESA} and ((modulo = 'inventarios' and sede_id = ${sedeDe("Cable")}) or sede_id <> ${sedeDe("Cable")})
          order by (modulo = 'inventarios' and sede_id = ${sedeDe("Cable")}) desc, creado_en limit 1`;
        // R34 (tercera sesión): la base recién sembrada no trae ningún documento hasta que algún recorrido procesa, y
        // este caso no puede depender del orden de los archivos. Sin ninguno, un id bien formado que no existe: la
        // seguridad por fila hace que se vea igual que uno sin acceso, y es la misma página.
        const idDelAjeno = ajeno?.id ?? "00000000-0000-4000-8000-0000000000a1";
        const noEncontrada = async (pagina: Page, ruta: string, pedirA: string | null): Promise<void> => {
          await ir(pagina, ruta);
          const cuerpo = await pagina.locator("body").innerText();
          expect.soft(cuerpo, `${ruta}: sin la 404 de Next`).not.toContain("could not be found");
          expect.soft(cuerpo, `${ruta}: el texto`).toContain(NO_ENCONTRADA);
          if (pedirA) expect.soft(cuerpo, `${ruta}: a quién pedirla`).toContain(`Si la necesitas, pídesela a ${pedirA}.`);
          expect.soft(await pagina.getByRole("heading", { level: 1, name: "No encontramos esta página" }).count(), `${ruta}: un título`).toBe(1);
          expect.soft(await pagina.getByRole("link", { name: "Volver a Inicio" }).count(), `${ruta}: «Volver a Inicio»`).toBe(1);
          expect.soft(await pagina.locator("aside").getByRole("navigation", { name: "Menú" }).count(), `${ruta}: dentro del marco`).toBe(1);
          if (ruta.startsWith("/documentos/") && ajeno?.tercero) expect.soft(cuerpo, `${ruta}: sin datos del documento`).not.toContain(ajeno.tercero);
        };
        for (const ruta of [`/documentos/${idDelAjeno}`, "/documentos/no-es-un-id", "/modulos/no-existe", "/esto-no-existe"]) await noEncontrada(b, ruta, "Cecilia Marulanda");
        // Sedes y accesos: Brayan no abre esas pantallas (dicen «No tienes acceso a esta parte», la guarda va antes);
        // una sede o una persona que no existe se mira como la dueña, que no se pide a sí misma la página.
        for (const ruta of ["/sedes/00000000-0000-4000-8000-000000000000", "/accesos/00000000-0000-4000-8000-000000000000"]) {
          await noEncontrada(p, ruta, null);
          expect.soft(await p.locator("body").innerText(), `${ruta}: la dueña no se la pide a sí misma`).not.toContain("pídesela a");
        }
        await ir(b, `/documentos/${idDelAjeno}`);
        await sinViolacionesSerias(b, "no encontrada, escritorio");
        await b.getByRole("link", { name: "Volver a Inicio" }).click();
        await b.waitForURL((url) => !url.pathname.startsWith("/documentos"), { timeout: NAVEGACION });
      } finally {
        await entrada?.close().catch(() => undefined);
        // Brayan queda exactamente como estaba: las mismas filas, con su id y su fecha.
        await sql.begin(async (t) => {
          await t`delete from permisos where perfil_id = ${brayan}`;
          for (const o of originales) {
            await t`insert into permisos (id, empresa_id, perfil_id, modulo, sede_id, accion, creado_en)
                    values (${o.id}, ${o.empresa_id}, ${o.perfil_id}, ${o.modulo}, ${o.sede_id}, ${o.accion}, ${o.creado_en})`;
          }
        });
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and entidad = 'permisos' and creado_en >= ${desde}::timestamptz and detalle ->> 'perfil_id' = ${brayan}`;
        const despues = await sql<{ id: string }[]>`select id from permisos where perfil_id = ${brayan} order by id`;
        expect(despues.map((x) => x.id).sort(), "los permisos de Brayan quedan como estaban").toEqual(originales.map((x) => x.id).sort());
      }
    },
    PRUEBA,
  );
});
