// R45 · `pnpm velocidad <url> [--etiqueta compilada|desarrollo|despues] [--roles dueno,colaborador] [--vistas telefono]
//   [--solo /ruta] [--sin-clics] [--solo-clics] [--corridas 5] [--salida docs/velocidad]`
// Cuánto tarda en verse algo y en verse el contenido de cada pantalla del menú de cada rol (con Ajustes, los módulos
// que ve, su inicio y las pantallas hijas) y de los clics principales, en teléfono y escritorio. Con Playwright: entra
// con la persona sembrada de cada rol, abre cada pantalla una vez para calentar (no cuenta) y después `--corridas`
// veces (5 por omisión), y guarda cada corrida en <salida>/<etiqueta>.json (lo de antes con la misma pantalla, rol y
// tamaño se reemplaza; lo demás se queda, para medir por partes).
//   · algo visible: el primer pintado con contenido (FCP) de la navegación; en un clic, el primer cambio en la página
//     (una navegación o un cambio dentro de <main>) después del clic;
//   · contenido: el título de <main> a la vista, sin «Cargando…», y la primera fila (de una tabla, una lista o un
//     renglón) a la vista, o la página entera si no tiene filas;
//   · servidor: hasta el primer byte de la respuesta (solo pantallas), para separar la consulta del pintado.
// `pnpm velocidad --reporte [--salida docs/velocidad]` escribe las tablas de docs/velocidad.md (entre sus marcas) desde
// compilada.json y desarrollo.json, sin abrir nada.
// Necesita la aplicación levantada: `pnpm dev:doble 3001` (desarrollo) o `pnpm compilada` (3002). Solo una dirección
// local. No deja nada escrito en la base: aprobar se deshace dentro de sus 5 segundos, «Ver como» vuelve a ser tú y el
// archivo no se envía. Entra con DEMO_PASSWORD (de .env.local), que no se imprime.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { freemem } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Browser, type Page } from "@playwright/test";
import { config } from "dotenv";
import { ROLES, type Rol } from "../nucleo/permisos";
import { entrarEnPagina } from "./_entrar";
import { ETIQUETAS, planDeVelocidad, QUIEN_MIDE, tablaDeVelocidad, VISTAS, type ClicAMedir, type Corrida, type CorridaDelPlan, type Medida, type Vista } from "./velocidad-plan";

const ESPERA = 60_000;

// Dentro de la página: ¿ya está el contenido? El título de <main>, sin texto de carga, y la primera fila a la vista (o
// la página entera, si no tiene filas). Devuelve performance.now() en ese momento, o null.
const LISTO = `(() => {
  const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  if (/Cargando…|Preparando el resumen/.test(document.body ? document.body.innerText : "")) return null;
  const main = document.querySelector("main");
  if (!main) return null;
  const titulo = main.querySelector("h1") || document.querySelector("h1");
  if (!vis(titulo)) return null;
  const filas = [...main.querySelectorAll("tbody tr, li, [role=row], article, dl")].slice(0, 40);
  if (!filas.some(vis) && document.readyState !== "complete") return null;
  return performance.now();
})()`;

async function esperarListo(pagina: Page, espera = ESPERA): Promise<number> {
  const h = await pagina.waitForFunction(LISTO, undefined, { polling: "raf", timeout: espera });
  return (await h.jsonValue()) as number;
}

// Una pantalla: navegación entera, como al abrirla desde el enlace o recargar.
async function medirPantalla(pagina: Page, url: string): Promise<Corrida> {
  try {
    await pagina.goto(url, { waitUntil: "commit", timeout: ESPERA });
    const contenido = await esperarListo(pagina);
    const tiempos = await pagina.evaluate(async () => {
      const fcp = () => performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null;
      for (let i = 0; i < 20 && fcp() === null; i += 1) await new Promise((r) => setTimeout(r, 50));
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      return { fcp: fcp(), servidor: nav ? nav.responseStart : null };
    });
    return { algoVisible: tiempos.fcp, contenido: Math.max(contenido, tiempos.fcp ?? 0), servidor: tiempos.servidor };
  } catch (error) {
    return { algoVisible: null, contenido: null, servidor: null, error: (error instanceof Error ? error.message : String(error)).split("\n")[0]!.slice(0, 160) };
  }
}

// Un clic: desde justo antes de la acción hasta el primer cambio y hasta «listo» (lo que dice cada clic). Con el reloj
// del proceso, porque algunos clics cambian de documento (y el reloj de la página empieza de nuevo).
async function cronometrar(pagina: Page, accion: () => Promise<void>, listo: () => Promise<void>): Promise<Corrida> {
  await pagina.evaluate(() => {
    const w = window as unknown as { __cambio?: boolean; __obs?: MutationObserver };
    w.__cambio = false;
    w.__obs?.disconnect();
    w.__obs = new MutationObserver(() => (w.__cambio = true));
    w.__obs.observe(document.querySelector("main") ?? document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  });
  let primero: number | null = null;
  const t0 = Date.now();
  const marcar = () => {
    if (primero === null) primero = Date.now() - t0;
  };
  const alNavegar = () => marcar();
  pagina.once("framenavigated", alNavegar);
  const vigilar = pagina
    .waitForFunction(() => (window as unknown as { __cambio?: boolean }).__cambio === true, undefined, { polling: "raf", timeout: ESPERA })
    .then(marcar)
    .catch(() => undefined);
  try {
    await accion();
    await listo();
    const total = Date.now() - t0;
    void vigilar;
    return { algoVisible: primero ?? total, contenido: total };
  } catch (error) {
    return { algoVisible: primero, contenido: null, error: (error instanceof Error ? error.message : String(error)).split("\n")[0]!.slice(0, 160) };
  } finally {
    pagina.off("framenavigated", alNavegar);
  }
}

async function abrir(pagina: Page, base: string, ruta: string): Promise<void> {
  await pagina.goto(new URL(ruta, base).toString(), { timeout: ESPERA });
  await esperarListo(pagina);
}

// Lo que hace cada clic, una corrida. Devuelve la ruta donde empezó, para el reporte.
async function unClic(pagina: Page, base: string, clic: ClicAMedir): Promise<{ corrida: Corrida; ruta: string }> {
  switch (clic.clave) {
    case "abrir-documento": {
      await abrir(pagina, base, "/bandeja");
      // R52: la fila abre el panel del documento por dirección (?panel=doc-<id>), no su página.
      const enlace = pagina.locator('main a[data-panel-abre^="doc-"]').first();
      await enlace.waitFor({ timeout: 10_000 });
      const clave = (await enlace.getAttribute("data-panel-abre")) ?? "";
      const corrida = await cronometrar(
        pagina,
        () => enlace.click(),
        async () => {
          await pagina.waitForURL((u) => u.pathname === "/bandeja" && u.searchParams.get("panel") === clave, { timeout: ESPERA });
          await pagina.locator("dialog#documento[open]").waitFor({ state: "visible", timeout: ESPERA });
        },
      );
      return { corrida, ruta: "/bandeja" };
    }
    case "aprobar": {
      await abrir(pagina, base, "/bandeja");
      // R52: las casillas de lo que coincide van ocultas (la T las marca): se marca la primera a la vista, de «Distintos».
      const casilla = pagina.locator('form#bandeja input[type="checkbox"][name="doc"]:not([hidden])').first();
      await casilla.check({ timeout: 10_000 });
      const deshacer = pagina.getByRole("button", { name: "Deshacer la aprobación" });
      const corrida = await cronometrar(
        pagina,
        () => pagina.locator("#aprobar-marcados").click(),
        () => deshacer.first().waitFor({ state: "visible", timeout: ESPERA }),
      );
      // Se deshace enseguida: la medida no deja nada aprobado.
      if (await deshacer.count()) {
        await deshacer.first().click();
        await pagina.waitForLoadState("load");
        await esperarListo(pagina).catch(() => undefined);
      }
      return { corrida, ruta: "/bandeja" };
    }
    case "cambiar-mes": {
      await abrir(pagina, base, "/cierre");
      const otro = pagina.locator('main [role="group"] a[href]:not([aria-current])').first();
      const href = (await otro.getAttribute("href", { timeout: 10_000 })) ?? "";
      const corrida = await cronometrar(
        pagina,
        () => otro.click(),
        async () => {
          await pagina.locator(`main [role="group"] a[aria-current="true"][href="${href}"]`).first().waitFor({ timeout: ESPERA });
          await esperarListo(pagina);
        },
      );
      return { corrida, ruta: "/cierre" };
    }
    case "abrir-parte": {
      // R50: la primera tarjeta (en el teléfono llega plegada: se despliega antes de cronometrar) y su primera parte, la
      // más urgente; su panel lo pinta el servidor con ?panel=parte-<sede>-<clave>.
      await abrir(pagina, base, "/cierre");
      const tarjeta = pagina.locator("main details[data-tarjeta-sede]").first();
      await tarjeta.waitFor({ timeout: 10_000 });
      if (!(await tarjeta.evaluate((d) => (d as HTMLDetailsElement).open))) await tarjeta.locator(":scope > summary").click();
      const parte = tarjeta.locator("ul[data-partes] > li[data-parte] a").first();
      await parte.waitFor({ state: "visible", timeout: 10_000 });
      const corrida = await cronometrar(
        pagina,
        () => parte.click(),
        async () => {
          await pagina.locator("dialog#parte[data-panel-parte]").first().waitFor({ state: "visible", timeout: ESPERA });
          await esperarListo(pagina);
        },
      );
      return { corrida, ruta: "/cierre" };
    }
    case "cargar-archivo": {
      await abrir(pagina, base, "/mi-sede/subir");
      const camara = pagina.locator('main input[type="file"]').first();
      const corrida = await cronometrar(
        pagina,
        () => camara.setInputFiles({ name: "recibo.png", mimeType: "image/png", buffer: PNG_PEQUENO }),
        () => pagina.locator("legend", { hasText: "¿Qué es?" }).first().waitFor({ state: "visible", timeout: ESPERA }),
      );
      return { corrida, ruta: "/mi-sede/subir" };
    }
    case "ver-como": {
      await abrir(pagina, base, "/accesos");
      const ficha = (await pagina.locator('main li[data-persona^="Brayan"] a').first().getAttribute("href", { timeout: 10_000 })) ?? "/accesos";
      await abrir(pagina, base, ficha);
      const corrida = await cronometrar(
        pagina,
        () => pagina.getByRole("button", { name: "Ver como esta persona" }).click(),
        async () => {
          await pagina.waitForURL((u) => u.pathname === "/mi-sede", { timeout: ESPERA });
          await pagina.getByText(/Estás viendo la plataforma como Brayan/).first().waitFor({ timeout: ESPERA });
          await esperarListo(pagina);
        },
      );
      // Vuelve a ser la dueña antes de la corrida siguiente.
      const volver = pagina.getByRole("button", { name: "Volver a ser tú" });
      if (await volver.count()) {
        await volver.first().click();
        await pagina.waitForURL((u) => u.pathname !== "/mi-sede", { timeout: ESPERA }).catch(() => undefined);
      }
      return { corrida, ruta: "/accesos/<Brayan>" };
    }
  }
}

// Un PNG de 1 × 1 (gris), para «Subir un soporte».
const PNG_PEQUENO = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==", "base64");

export async function medir({ base, plan, corridas = 5, sinClics = false, soloClics = false, alMedir }: { base: string; plan: readonly CorridaDelPlan[]; corridas?: number; sinClics?: boolean; soloClics?: boolean; alMedir?: (m: Medida) => void }): Promise<Medida[]> {
  if (!/^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/.test(base)) throw new Error("velocidad: la dirección debe ser local, por ejemplo http://localhost:3001 o http://localhost:3002.");
  const navegador: Browser = await chromium.launch();
  const medidas: Medida[] = [];
  try {
    for (const c of plan) {
      const contexto = await navegador.newContext({ viewport: VISTAS[c.vista], deviceScaleFactor: 1, locale: "es-CO", timezoneId: "America/Bogota", hasTouch: c.vista === "telefono", isMobile: c.vista === "telefono" });
      await contexto.addInitScript({ content: "window.__name = (f) => f;" });
      try {
        const pagina = await contexto.newPage();
        await entrarEnPagina(pagina, base, QUIEN_MIDE[c.rol], { espera: ESPERA });
        if (!soloClics) {
          for (const p of c.pantallas) {
            const url = new URL(p.ruta, base).toString();
            const primera = await medirPantalla(pagina, url);
            const lista: Corrida[] = [];
            for (let i = 0; i < corridas; i += 1) lista.push(await medirPantalla(pagina, url));
            const m: Medida = { rol: c.rol, vista: c.vista, tipo: "pantalla", clave: p.ruta, nombre: p.nombre, ruta: new URL(pagina.url()).pathname, primera, corridas: lista };
            medidas.push(m);
            alMedir?.(m);
          }
        }
        if (!sinClics) {
          for (const k of c.clics) {
            const lista: Corrida[] = [];
            let ruta = k.desde;
            let primera: Corrida | undefined;
            for (let i = 0; i <= corridas; i += 1) {
              const r = await unClic(pagina, base, k).catch((error: unknown) => ({ corrida: { algoVisible: null, contenido: null, error: (error instanceof Error ? error.message : String(error)).split("\n")[0]!.slice(0, 160) }, ruta: k.desde }));
              ruta = r.ruta;
              if (i === 0) primera = r.corrida;
              else lista.push(r.corrida);
            }
            const m: Medida = { rol: c.rol, vista: c.vista, tipo: "clic", clave: k.clave, nombre: k.nombre, ruta, primera, corridas: lista };
            medidas.push(m);
            alMedir?.(m);
          }
        }
      } finally {
        await contexto.close();
      }
    }
  } finally {
    await navegador.close();
  }
  return medidas;
}

interface Archivo {
  etiqueta: string;
  tandas: { fecha: string; base: string; memoriaLibreMB: number; roles: Rol[]; vistas: Vista[]; corridas: number; que: string }[];
  medidas: Medida[];
}

const clave = (m: Medida) => `${m.rol}|${m.vista}|${m.tipo}|${m.clave}`;

function leer(archivo: string, etiqueta: string): Archivo {
  return existsSync(archivo) ? (JSON.parse(readFileSync(archivo, "utf8")) as Archivo) : { etiqueta, tandas: [], medidas: [] };
}

function argumento(nombre: string): string | undefined {
  const i = process.argv.indexOf(nombre);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const MARCA_INICIO = "<!-- tablas de pnpm velocidad --reporte: inicio -->";
const MARCA_FIN = "<!-- tablas de pnpm velocidad --reporte: fin -->";

export function escribirReporte(salida: string, documento = "docs/velocidad.md"): void {
  const compilada = leer(join(salida, "compilada.json"), "compilada");
  const desarrollo = leer(join(salida, "desarrollo.json"), "desarrollo");
  // R46: el después de desarrollo, en su propio archivo; el antes (desarrollo.json, R45) no se pisa.
  const despues = leer(join(salida, "despues.json"), "despues");
  const tandas = [...compilada.tandas.map((t) => ({ ...t, etiqueta: "compilada" })), ...desarrollo.tandas.map((t) => ({ ...t, etiqueta: "desarrollo, antes (R45)" })), ...despues.tandas.map((t) => ({ ...t, etiqueta: "desarrollo, después (R46)" }))]
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .map((t) => `| ${t.etiqueta} | ${new Date(t.fecha).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" })} | ${t.memoriaLibreMB} MB | ${t.roles.join(", ")} | ${t.vistas.join(", ")} | ${t.que} | ${t.corridas} |`);
  const cuerpo = [
    MARCA_INICIO,
    "",
    "Cada celda: mediana / peor de las corridas, en milisegundos. «Algo visible»: el primer pintado con contenido (en un clic, el primer cambio en la página). «Contenido»: el título y la primera fila a la vista. La marca es la de la compilada: 🟢 llega a la meta (la peor, algo visible en menos de 300 ms y el contenido en menos de 1 s), 🔴 no llega. Sin compilada, la del después (R46) entre paréntesis y, sin después, la del antes (R45).",
    "",
    "| Versión | Hora (Colombia) | Memoria libre | Roles | Tamaños | Qué | Corridas |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...tandas,
    "",
    tablaDeVelocidad(planDeVelocidad(), { compilada: compilada.medidas, desarrollo: desarrollo.medidas, despues: despues.medidas }),
    MARCA_FIN,
  ].join("\n");
  const actual = existsSync(documento) ? readFileSync(documento, "utf8") : `# Velocidad\n\n${MARCA_INICIO}\n${MARCA_FIN}\n`;
  const i = actual.indexOf(MARCA_INICIO);
  const f = actual.indexOf(MARCA_FIN);
  const nuevo = i >= 0 && f > i ? `${actual.slice(0, i)}${cuerpo}${actual.slice(f + MARCA_FIN.length)}` : `${actual.trimEnd()}\n\n${cuerpo}\n`;
  writeFileSync(documento, nuevo);
}

async function principal(): Promise<void> {
  const salida = resolve(argumento("--salida") ?? "docs/velocidad");
  mkdirSync(salida, { recursive: true });
  if (process.argv.includes("--reporte")) {
    escribirReporte(salida);
    console.log(`velocidad: tablas escritas en docs/velocidad.md desde ${salida}`);
    return;
  }
  const base = process.argv.slice(2).find((a) => a.startsWith("http")) ?? "http://localhost:3001";
  const etiqueta = argumento("--etiqueta") ?? "desarrollo";
  if (!(ETIQUETAS as readonly string[]).includes(etiqueta)) throw new Error(`velocidad: --etiqueta es ${ETIQUETAS.join(", ")}`);
  const roles = (argumento("--roles")?.split(",") ?? [...ROLES]) as Rol[];
  const vistas = (argumento("--vistas")?.split(",") ?? ["telefono", "escritorio"]) as Vista[];
  const corridas = Number(argumento("--corridas") ?? 5);
  const solo = argumento("--solo");
  const sinClics = process.argv.includes("--sin-clics");
  const soloClics = process.argv.includes("--solo-clics");
  config({ path: ".env.local", quiet: true }); // DEMO_PASSWORD, que no se imprime
  const memoriaLibreMB = Math.round(freemem() / 1e6);
  const plan = planDeVelocidad({ roles, vistas, solo });
  const archivo = join(salida, `${etiqueta}.json`);
  console.log(`velocidad: ${etiqueta} en ${base}, ${roles.join(", ")} en ${vistas.join(" y ")}, ${corridas} corridas; memoria libre ${memoriaLibreMB} MB`);
  const fecha = new Date().toISOString();
  const guardar = (nuevas: Medida[]) => {
    const datos = leer(archivo, etiqueta);
    const nuevasClaves = new Set(nuevas.map(clave));
    datos.medidas = [...datos.medidas.filter((m) => !nuevasClaves.has(clave(m))), ...nuevas];
    writeFileSync(archivo, `${JSON.stringify(datos, null, 1)}\n`);
  };
  const hechas: Medida[] = [];
  await medir({
    base,
    plan,
    corridas,
    sinClics,
    soloClics,
    alMedir: (m) => {
      hechas.push(m);
      guardar([m]);
      const c = m.corridas.map((x) => x.contenido).filter((x): x is number => x !== null).sort((a, b) => a - b);
      const v = m.corridas.map((x) => x.algoVisible).filter((x): x is number => x !== null).sort((a, b) => a - b);
      console.log(`  ${m.rol} ${m.vista} ${m.tipo} ${m.clave}: algo visible ${Math.round(v[Math.floor(v.length / 2)] ?? -1)} ms, contenido ${Math.round(c[Math.floor(c.length / 2)] ?? -1)} ms (peor ${Math.round(c.at(-1) ?? -1)})${c.length < m.corridas.length ? `, ${m.corridas.length - c.length} fallaron` : ""}`);
    },
  });
  const datos = leer(archivo, etiqueta);
  datos.tandas.push({ fecha, base, memoriaLibreMB, roles, vistas, corridas, que: soloClics ? "clics" : sinClics ? "pantallas" : solo ? `solo ${solo}` : "pantallas y clics" });
  writeFileSync(archivo, `${JSON.stringify(datos, null, 1)}\n`);
  console.log(`velocidad: ${hechas.length} medidas en ${archivo}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  principal().catch((error: unknown) => {
    console.error("velocidad:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
