// R44 · «Tu manual», dentro de Ayuda, en un navegador de verdad (Playwright con Chromium): abre para cada rol desde
// Ayuda, trae sus cinco partes con el botón «Imprimir o guardar como PDF», y la vista de impresión (A4) no trae el
// menú, la cima ni el botón. No escribe en la base: solo entra y pide páginas.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`) y la base sembrada o la del demo:
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/recorrido-ayuda.test.ts
// Sin URL_APP (o sin ENTORNO=pruebas) queda saltada.
import { chromium, type Browser, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { entrarEnPagina } from "../scripts/_entrar";
import { MANUAL, PARTES_DEL_MANUAL } from "../nucleo/ayuda";
import type { Rol } from "../nucleo/permisos";
import { URL_APP } from "./_navegador";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";
const QUIEN: Record<Rol, string> = { dueno: "Cecilia Marulanda", contador: "Hernán Ospina", auxiliar: "Natalia Restrepo", colaborador: "Luz Dary Henao" };
const ROLES: Rol[] = ["dueno", "contador", "auxiliar", "colaborador"];
const NAVEGACION = 60_000;
const PRUEBA = 180_000;

async function esperarContenido(pagina: Page): Promise<void> {
  await pagina.waitForLoadState("load", { timeout: NAVEGACION });
  await pagina.waitForFunction(() => !/Cargando…/.test(document.body.innerText), undefined, { timeout: NAVEGACION }).catch(() => undefined);
}

describe.skipIf(!activa)("Tu manual, dentro de Ayuda, y su vista de impresión (R44)", () => {
  let navegador: Browser;

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    navegador = await chromium.launch();
  }, NAVEGACION);

  afterAll(async () => {
    await navegador?.close();
  });

  for (const rol of ROLES) {
    it(
      `${QUIEN[rol]} abre «Tu manual» desde Ayuda y lo imprime sin el menú`,
      async () => {
        const contexto = await navegador.newContext({ viewport: { width: 1360, height: 900 } });
        try {
          const pagina = await contexto.newPage();
          await entrarEnPagina(pagina, URL_APP, QUIEN[rol]);
          await pagina.goto(new URL("/ayuda", URL_APP).toString(), { timeout: NAVEGACION });
          await esperarContenido(pagina);
          await pagina.getByRole("link", { name: "Tu manual", exact: true }).first().click();
          await pagina.waitForURL((url) => url.pathname === "/ayuda/manual", { timeout: NAVEGACION });
          await esperarContenido(pagina);

          await expect(pagina.getByRole("heading", { level: 1, name: MANUAL[rol].titulo }).isVisible()).resolves.toBe(true);
          // R62: cada parte es un bloque plegado con su título numerado a la vista («1. Qué haces»); lo de dentro, al abrirlo.
          for (const parte of PARTES_DEL_MANUAL) await expect(pagina.locator("main details > summary", { hasText: new RegExp(`^\\d\\. ${parte}`) }).isVisible(), parte).resolves.toBe(true);
          const boton = pagina.getByRole("button", { name: "Imprimir o guardar como PDF" });
          await expect(boton.isVisible()).resolves.toBe(true);
          await expect(pagina.locator("aside nav[aria-label='Menú']").isVisible()).resolves.toBe(true);

          // La vista de impresión: sin la barra, sin la cima y sin el botón; el manual sí.
          await pagina.emulateMedia({ media: "print" });
          await expect(pagina.locator("aside nav[aria-label='Menú']").isVisible()).resolves.toBe(false);
          await expect(pagina.locator("header").first().isVisible()).resolves.toBe(false);
          await expect(boton.isVisible()).resolves.toBe(false);
          await expect(pagina.getByRole("heading", { level: 1, name: MANUAL[rol].titulo }).isVisible()).resolves.toBe(true);
          // R62: en papel, cada parte sale abierta aunque en pantalla esté plegada: las tareas de la semana y del mes, por
          // su título.
          for (const tarea of [...MANUAL[rol].cadaSemana, ...MANUAL[rol].cadaMes]) await expect(pagina.getByRole("heading", { level: 3, name: tarea.titulo, exact: true }).first().isVisible(), tarea.titulo).resolves.toBe(true);
          // En papel, cada «Ir a …» dice el nombre de la pantalla, no un enlace que no se puede tocar.
          const enPapel = await pagina.locator("main").innerText();
          expect(enPapel).toContain(MANUAL[rol].primerDia[0]?.pantalla ?? "");
          // A4: la hoja de estilo de impresión lo pide (@page) y el PDF sale con ese tamaño.
          const pdf = await pagina.pdf({ preferCSSPageSize: true });
          const caja = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(pdf.toString("latin1"));
          expect(Math.round(Number(caja?.[1]))).toBe(595);
          expect(Math.round(Number(caja?.[2]))).toBe(842);
        } finally {
          await contexto.close();
        }
      },
      PRUEBA,
    );
  }
});
