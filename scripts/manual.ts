// R44 · `pnpm manual [http://localhost:3001] [--salida <carpeta>]`: el manual de uso de cada rol en PDF. Entra con la
// persona sembrada de cada rol (dueña, contador, auxiliar contable y sede), toma una captura real de cada pantalla que
// nombra su manual, la pone en «Tu manual» (/ayuda/manual) después del primer paso de esa pantalla e imprime la página
// en A4 con la hoja de impresión del navegador (page.pdf de Playwright; sin dependencia nueva, D123).
// Necesita la aplicación levantada (`pnpm dev:doble 3001`). Solo admite una dirección local. No escribe en la base:
// entra con el correo y la contraseña de prueba (DEMO_PASSWORD, de .env.local, que no se imprime) y solo pide páginas.
// Los PDF van fuera del repositorio: por omisión, ~/manual-concurso/ [S].
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { type Page } from "@playwright/test";
import { lanzarNavegador } from "./_navegador";
import { config } from "dotenv";
import { MANUAL, type Manual } from "../nucleo/ayuda";
import type { Rol } from "../nucleo/permisos";
import { entrarEnPagina } from "./_entrar";

export const ROLES_DEL_MANUAL: Rol[] = ["dueno", "contador", "auxiliar", "colaborador"];
export const ARCHIVO_DEL_MANUAL: Record<Rol, string> = {
  dueno: "manual-duena.pdf",
  contador: "manual-contador.pdf",
  auxiliar: "manual-auxiliar-contable.pdf",
  colaborador: "manual-sede.pdf",
};
// Quién entra por cada rol: las personas sembradas de octubre de 2026 (simulador/catalogo.ts).
const QUIEN: Record<Rol, string> = { dueno: "Cecilia Marulanda", contador: "Hernán Ospina", auxiliar: "Natalia Restrepo", colaborador: "Brayan Giraldo" };
// La sede trabaja en el teléfono; los demás, en el computador.
const VISTA: Record<Rol, { width: number; height: number }> = {
  dueno: { width: 1360, height: 900 },
  contador: { width: 1360, height: 900 },
  auxiliar: { width: 1360, height: 900 },
  colaborador: { width: 390, height: 844 },
};
const ESPERA = 60_000;

// Las páginas de un PDF: los objetos /Type /Page (no /Pages). Pura.
export function paginasDelPdf(pdf: Buffer): number {
  return (pdf.toString("latin1").match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
}

// Las pantallas que nombra el manual, una vez cada una y en el orden en que aparecen. Pura.
export function pantallasDelManual(m: Manual): { ruta: string; pantalla: string }[] {
  const vistas = new Map<string, string>();
  for (const paso of [...m.primerDia, ...m.cadaSemana.flatMap((t) => t.pasos), ...m.cadaMes.flatMap((t) => t.pasos)]) {
    if (paso.ruta && paso.pantalla && !vistas.has(paso.ruta)) vistas.set(paso.ruta, paso.pantalla);
  }
  return [...vistas].map(([ruta, pantalla]) => ({ ruta, pantalla }));
}

async function esperarContenido(pagina: Page): Promise<void> {
  await pagina.waitForLoadState("load", { timeout: ESPERA });
  await pagina.waitForFunction(() => !/Cargando…|Preparando el resumen/.test(document.body.innerText), undefined, { timeout: ESPERA }).catch(() => undefined);
  await pagina.waitForTimeout(300);
}

export interface ManualEscrito {
  rol: Rol;
  titulo: string;
  archivo: string;
  paginas: number;
  capturas: number;
}

export async function escribirManuales({ base, salida, roles = ROLES_DEL_MANUAL }: { base: string; salida: string; roles?: Rol[] }): Promise<ManualEscrito[]> {
  if (!/^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/.test(base)) throw new Error("manual: la dirección debe ser local, por ejemplo http://localhost:3001 (la de `pnpm dev:doble 3001`).");
  mkdirSync(salida, { recursive: true });
  const navegador = await lanzarNavegador();
  const escritos: ManualEscrito[] = [];
  try {
    for (const rol of roles) {
      const m = MANUAL[rol];
      const contexto = await navegador.newContext({ viewport: VISTA[rol], locale: "es-CO", timezoneId: "America/Bogota" });
      try {
        const pagina = await contexto.newPage();
        await entrarEnPagina(pagina, base, QUIEN[rol], { espera: ESPERA });
        // Las capturas: lo que se ve de cada pantalla al abrirla, sin tocar nada.
        const capturas: { ruta: string; pantalla: string; imagen: string }[] = [];
        for (const { ruta, pantalla } of pantallasDelManual(m)) {
          await pagina.goto(new URL(ruta, base).toString(), { timeout: ESPERA });
          await esperarContenido(pagina);
          const imagen = await pagina.screenshot({ type: "jpeg", quality: 72 });
          capturas.push({ ruta, pantalla, imagen: imagen.toString("base64") });
        }
        await pagina.goto(new URL("/ayuda/manual", base).toString(), { timeout: ESPERA });
        await esperarContenido(pagina);
        const puestas = await pagina.evaluate(
          ({ capturas: lista, telefono }) => {
            // R62: en pantalla las partes van plegadas; en el PDF, todas abiertas (la hoja de impresión también las
            // abre, app/globals.css): así las capturas cargan y el manual sale entero, como antes.
            for (const d of document.querySelectorAll<HTMLDetailsElement>(".manual details:not([data-capa])")) d.open = true;
            let n = 0;
            for (const c of lista) {
              const paso = [...document.querySelectorAll<HTMLElement>("li[data-captura]")].find((li) => li.dataset.captura === c.ruta);
              if (!paso) continue;
              const figura = document.createElement("figure");
              figura.style.margin = "0.75rem 0 0.25rem";
              const img = document.createElement("img");
              img.src = `data:image/jpeg;base64,${c.imagen}`;
              img.alt = `La pantalla «${c.pantalla}»`;
              img.style.border = "1px solid #d4d4d8";
              img.style.borderRadius = "6px";
              img.style.width = telefono ? "55%" : "100%";
              const pie = document.createElement("figcaption");
              pie.textContent = `Así se ve «${c.pantalla}».`;
              pie.style.fontSize = "9pt";
              pie.style.color = "#52525b";
              figura.append(img, pie);
              paso.append(figura);
              n += 1;
            }
            return n;
          },
          { capturas, telefono: rol === "colaborador" },
        );
        await pagina.waitForFunction(() => [...document.images].every((i) => i.complete), undefined, { timeout: ESPERA });
        await pagina.emulateMedia({ media: "print" });
        const pdf = await pagina.pdf({
          preferCSSPageSize: true,
          printBackground: true,
          displayHeaderFooter: true,
          headerTemplate: "<span></span>",
          footerTemplate: `<div style="width:100%;font-size:8pt;color:#52525b;padding:0 14mm;display:flex;justify-content:space-between"><span>${m.titulo} · Restaurantes Cecilia</span><span>Página <span class="pageNumber"></span> de <span class="totalPages"></span></span></div>`,
        });
        const archivo = join(salida, ARCHIVO_DEL_MANUAL[rol]);
        writeFileSync(archivo, pdf);
        escritos.push({ rol, titulo: m.titulo, archivo, paginas: paginasDelPdf(pdf), capturas: puestas });
      } finally {
        await contexto.close();
      }
    }
  } finally {
    await navegador.close();
  }
  return escritos;
}

async function principal(): Promise<void> {
  const argumentos = process.argv.slice(2);
  const base = argumentos.find((a) => a.startsWith("http")) ?? "http://localhost:3001";
  const i = argumentos.indexOf("--salida");
  const salida = resolve(argumentos[i + 1] && i >= 0 ? argumentos[i + 1] ?? "" : join(homedir(), "manual-concurso"));
  // La contraseña de prueba (DEMO_PASSWORD) para el formulario de /ingreso; no se imprime.
  config({ path: ".env.local", quiet: true });
  console.log(`manual: un PDF por rol desde ${base} → ${salida}`);
  for (const e of await escribirManuales({ base, salida })) console.log(`  ${e.titulo}: ${e.archivo} (${e.paginas} páginas, ${e.capturas} capturas)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  principal().catch((error: unknown) => {
    console.error("manual:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
