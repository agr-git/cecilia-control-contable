// R14: ingresar, la invitación y la sesión vencida, en un navegador de verdad (Playwright con Chromium), contra la
// aplicación levantada (`pnpm dev:doble 3001`) y la base sembrada o la del demo. Crea su propia invitada (ficticia,
// `.test`) con sus enlaces, y al terminar la borra con lo que dejó.
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/recorrido-ingreso.test.ts
// Sin URL_APP queda saltada. Nunca imprime una contraseña ni un enlace.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cuentaDeCorreo, nuevoEnlace } from "../nucleo/ingreso";
import { abrirBase, type Base } from "../scripts/_base";
import { entrarEnPagina } from "../scripts/_entrar";
import { URL_APP } from "./_navegador";
import { EMPRESA, PERSONAS, exigir, idDe, sedeDe, servicio } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";
const INVITADA = "invitada-recorrido-r14@cecilia.test";
const NADIE = "nadie-recorrido-r14@cecilia.test";
const NAVEGACION = 60_000;
const PRUEBA = 180_000;

async function ir(pagina: Page, ruta: string): Promise<void> {
  await pagina.goto(new URL(ruta, URL_APP).toString(), { timeout: NAVEGACION });
  await pagina.waitForLoadState("load", { timeout: NAVEGACION });
}

describe.skipIf(!activa)("recorrido del ingreso: contraseña, invitación, enlace vencido y sesión vencida (R14)", () => {
  let navegador: Browser;
  let sql: Base;
  let invitada = "";
  const contextos: BrowserContext[] = [];

  const pagina = async (): Promise<Page> => {
    const c = await navegador.newContext({ viewport: { width: 390, height: 844 }, locale: "es-CO" });
    contextos.push(c);
    return c.newPage();
  };

  const enlaceDe = async (desde: Date): Promise<string> => {
    const { enlace, huella } = nuevoEnlace();
    await sql`insert into enlaces_de_acceso (empresa_id, perfil_id, tipo, huella, creado_por, creado_en, vence_en)
              values (${EMPRESA}, ${invitada}, 'invitacion', ${huella}, ${idDe("duena")}, ${desde}, ${new Date(desde.getTime() + 24 * 3_600_000)})`;
    return enlace;
  };

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();
    const { data, error } = await servicio().auth.admin.createUser({ email: INVITADA, email_confirm: true });
    if (error || !data.user) throw new Error("No se pudo crear la invitada del recorrido");
    invitada = data.user.id;
    await sql`insert into perfiles (id, empresa_id, nombre, correo, rol, sede_id, activo) values (${invitada}, ${EMPRESA}, 'Invitada del recorrido R14', ${INVITADA}, 'colaborador', ${sedeDe("Cable")}, true)`;
  }, NAVEGACION);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    if (!sql) return;
    try {
      await sql`delete from intentos_de_ingreso where cuenta in ${sql([cuentaDeCorreo(NADIE), cuentaDeCorreo(INVITADA), cuentaDeCorreo(PERSONAS.duena)])}`;
      if (invitada) {
        await sql`delete from bitacora where empresa_id = ${EMPRESA} and quien = ${invitada}`;
        await sql`delete from enlaces_de_acceso where perfil_id = ${invitada}`;
        await sql`delete from perfiles where id = ${invitada}`;
        await servicio().auth.admin.deleteUser(invitada);
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  it(
    "R22: Ingresar es correo y contraseña, sin «Usuarios de prueba»; un error no dice qué campo; cecilia@cecilia.test llega a su inicio",
    async () => {
      const p = await pagina();
      await ir(p, "/ingreso");
      await expect(p.getByRole("heading", { level: 1, name: "Ingresar" }).isVisible()).resolves.toBe(true);
      await p.getByLabel("Correo").waitFor({ timeout: NAVEGACION });
      const texto = await p.locator("main").innerText();
      expect(texto).not.toContain("Usuarios de prueba");
      for (const nombre of ["Cecilia Marulanda", "Hernán Ospina", "Natalia Restrepo", "Brayan Giraldo"]) expect(texto, nombre).not.toContain(nombre);
      // Correo, contraseña, «Ingresar» y «¿Olvidaste tu contraseña?»: ningún otro botón.
      expect(await p.locator("main").getByRole("button").count()).toBe(2);
      expect(await p.getByRole("button", { name: "Mostrar la contraseña" }).count()).toBe(1);
      expect(await p.getByRole("link", { name: "¿Olvidaste tu contraseña?" }).count()).toBe(1);
      await p.getByLabel("Correo").fill(NADIE);
      await p.getByLabel("Contraseña", { exact: true }).fill("no-es-esta-r14");
      await p.getByRole("button", { name: "Ingresar", exact: true }).click();
      await p.getByText("El correo o la contraseña no coinciden.").waitFor({ timeout: NAVEGACION });
      expect(await p.getByText("Te quedan 4 intentos antes de esperar 15 minutos.").count()).toBe(1);
      // «Mostrar» deja ver lo escrito y no envía el formulario.
      await p.getByRole("button", { name: "Mostrar" }).click();
      expect(await p.getByLabel("Contraseña", { exact: true }).getAttribute("type")).toBe("text");

      await p.getByLabel("Correo").fill(PERSONAS.duena);
      // Se oculta otra vez antes de escribir la contraseña de prueba: no queda a la vista ni en una captura.
      await p.getByRole("button", { name: "Mostrar la contraseña" }).click();
      expect(await p.getByLabel("Contraseña", { exact: true }).getAttribute("type")).toBe("password");
      await p.getByLabel("Contraseña", { exact: true }).fill(exigir("DEMO_PASSWORD"));
      await p.getByRole("button", { name: "Ingresar", exact: true }).click();
      await p.waitForURL((url) => url.pathname === "/panel", { timeout: NAVEGACION });
    },
    PRUEBA,
  );

  it(
    "#39: sin haber entrado, una dirección que no existe es la página de la plataforma en español, con «Entrar», sin la 404 de Next ni el nombre de la dueña",
    async () => {
      const p = await pagina();
      // Sin sesión, el proxy manda al ingreso todo lo que no es público: lo que no existe solo se ve bajo /ingreso o /entrar.
      for (const ruta of ["/ingreso/no-existe", "/entrar/no-existe"]) {
        await ir(p, ruta);
        const cuerpo = await p.locator("body").innerText();
        expect.soft(cuerpo, `${ruta}: sin la 404 de Next`).not.toContain("could not be found");
        expect.soft(cuerpo, ruta).toContain("No encontramos esta página, o no tienes acceso a ella.");
        expect.soft(cuerpo, `${ruta}: sin el nombre de la dueña`).not.toContain("Cecilia Marulanda");
        expect.soft(await p.getByRole("heading", { level: 1, name: "No encontramos esta página" }).count(), ruta).toBe(1);
        expect.soft(await p.getByRole("link", { name: "Entrar", exact: true }).count(), `${ruta}: «Entrar»`).toBe(1);
      }
      const axe = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id), "axe").toEqual([]);
      await p.getByRole("link", { name: "Entrar", exact: true }).click();
      await p.waitForURL((url) => url.pathname === "/ingreso", { timeout: NAVEGACION });
    },
    PRUEBA,
  );

  it(
    "R22: «¿Olvidaste tu contraseña?» dice lo que pasa de verdad en pruebas: la dueña copia un enlace nuevo; nunca «Te enviamos un correo»",
    async () => {
      const p = await pagina();
      await ir(p, "/ingreso?vista=olvide");
      await p.getByRole("heading", { level: 1, name: "¿Olvidaste tu contraseña?" }).waitFor({ timeout: NAVEGACION });
      const texto = await p.locator("main").innerText();
      expect(texto).toContain("Pídele a la dueña un enlace nuevo para entrar");
      expect(texto).toContain("En la versión de prueba no se envía ningún correo");
      expect(texto).not.toMatch(/[Tt]e enviamos|[Rr]evisa tu correo/);
    },
    PRUEBA,
  );

  for (const vista of [{ width: 390, height: 844 }, { width: 1360, height: 900 }]) {
    it(
      `R22: /ingreso en ${vista.width} px, sin desborde y con axe en 0`,
      async () => {
        const c = await navegador.newContext({ viewport: vista, locale: "es-CO" });
        contextos.push(c);
        const p = await c.newPage();
        await ir(p, "/ingreso");
        await p.getByLabel("Correo").waitFor({ timeout: NAVEGACION });
        expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        const { violations } = await new AxeBuilder({ page: p }).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
      },
      PRUEBA,
    );
  }

  it(
    "la invitación: dice como qué y en qué sede, crea la contraseña con el aviso de datos, entra a Mi sede y no sirve dos veces",
    async () => {
      const enlace = await enlaceDe(new Date());
      const p = await pagina();
      await ir(p, `/entrar#${enlace}`);
      await p.getByRole("heading", { level: 1, name: /^Te invitaron a Restaurantes Cecilia/ }).waitFor({ timeout: NAVEGACION });
      // El enlace sale de la dirección en cuanto se lee.
      expect(new URL(p.url()).hash).toBe("");
      const texto = await p.locator("main").innerText();
      expect(texto).toMatch(/te invitó como Colaborador de sede en Cable/);
      expect(texto).toContain("Cómo usamos tus datos");
      expect(await p.getByLabel("Tu correo").inputValue()).toBe(INVITADA);
      await p.getByLabel("Crea tu contraseña").fill("cafe-del-recorrido-r14");
      await p.getByLabel("Leí cómo se usan mis datos").check();
      await p.getByRole("button", { name: "Crear mi contraseña y entrar" }).click();
      await p.waitForURL((url) => url.pathname === "/mi-sede", { timeout: NAVEGACION });

      const otra = await pagina();
      await ir(otra, `/entrar#${enlace}`);
      await otra.getByRole("heading", { level: 1, name: "Este enlace ya no sirve" }).waitFor({ timeout: NAVEGACION });
      expect(await otra.getByText("El enlace venció o ya se usó.").count()).toBe(1);
    },
    PRUEBA,
  );

  it(
    "el enlace vencido dice qué hacer",
    async () => {
      const enlace = await enlaceDe(new Date(Date.now() - 48 * 3_600_000));
      const p = await pagina();
      await ir(p, `/entrar#${enlace}`);
      await p.getByRole("heading", { level: 1, name: "Este enlace ya no sirve" }).waitFor({ timeout: NAVEGACION });
      expect(await p.locator("main").innerText()).toContain("Pídele a la dueña uno nuevo.");
      expect(await p.getByRole("link", { name: "Ya tengo contraseña: ingresar" }).count()).toBe(1);
    },
    PRUEBA,
  );

  it(
    "la sesión vencida en Personas y accesos: al ingresar otra vez vuelve ahí",
    async () => {
      const p = await pagina();
      await entrarEnPagina(p, URL_APP, "Cecilia Marulanda", { espera: NAVEGACION });
      await ir(p, "/accesos");
      // La sesión vence: la cookie de Supabase ya no sirve.
      const contexto = p.context();
      const deSesion = (await contexto.cookies()).filter((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));
      expect(deSesion.length).toBeGreaterThan(0);
      await contexto.addCookies(deSesion.map((c) => ({ ...c, value: "base64-eyJ2ZW5jaWRhIjp0cnVlfQ" })));
      await ir(p, "/accesos");
      const url = new URL(p.url());
      expect(url.pathname).toBe("/ingreso");
      expect(url.searchParams.get("volver")).toBe("/accesos");
      expect(url.searchParams.get("motivo")).toBe("sesion-vencida");
      await p.getByText("Tu sesión se cerró porque pasó mucho tiempo sin uso.").first().waitFor({ timeout: 60_000 }); // R21: streaming
      const texto = await p.locator("main").innerText();
      expect(texto).toContain("Tu sesión se cerró porque pasó mucho tiempo sin uso.");
      expect(texto).toContain("Al ingresar vuelves a Personas y accesos.");
      await p.getByLabel("Correo").fill(PERSONAS.duena);
      await p.getByLabel("Contraseña", { exact: true }).fill(exigir("DEMO_PASSWORD"));
      await p.getByRole("button", { name: "Ingresar", exact: true }).click();
      await p.waitForURL((u) => u.pathname === "/accesos", { timeout: NAVEGACION });
    },
    PRUEBA,
  );

  it(
    "un ?volver= ajeno se ignora",
    async () => {
      const p = await pagina();
      await entrarEnPagina(p, URL_APP, "Hernán Ospina", { ruta: "/ingreso?volver=https%3A%2F%2Fmalo.test%2Faccesos", espera: NAVEGACION });
      expect(new URL(p.url()).origin).toBe(new URL(URL_APP).origin);
      // R19 (DR-20): el inicio del contador es /inicio.
      expect(new URL(p.url()).pathname).toBe("/inicio");
    },
    PRUEBA,
  );
});
