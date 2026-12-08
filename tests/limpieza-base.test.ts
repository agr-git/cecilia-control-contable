// R48 · La base común de la limpieza visual (tasks/r48-limpieza-base-comun.md): los siete componentes y el plegable.
// Sin base ni aplicación: cada componente se pinta a texto con react-dom/server, como lo manda el servidor, porque
// los recorridos leen las páginas sin JavaScript (tests/_navegador.ts). Lo plegado y lo del «?» tiene que llegar en
// ese HTML; el detalle por fila se abre por dirección (?panel=…).
// R62 borró la página de muestra (/muestra-limpieza): una prueba sin navegador comprueba que ya no está ni se cita.
// La parte de Playwright mira los mismos componentes en pantallas reales de la limpieza, como la dueña (Ayuda, Tu
// manual, Accesos, Sedes y Se aprueba solo), con la aplicación levantada (`pnpm dev:doble 3001`) sobre la base sembrada
// o la del demo:
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/limpieza-base.test.ts
// Sin URL_APP o sin ENTORNO=pruebas queda saltada. No escribe en la base: solo entra, abre y cierra capas.
// Los componentes se pintan con sus props en un objeto, `children` incluido, como los recibe React del servidor.
/* eslint-disable react/no-children-prop */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { EnlaceAPanel, Panel } from "@/components/panel";
import { PestanasConConteo } from "@/components/pestanas-con-conteo";
import { TarjetaConEstado } from "@/components/tarjeta-con-estado";
import { FilaCambiar, FilaDeLectura, FilaDeLista } from "@/components/fila-de-lista";
import { Veredicto } from "@/components/veredicto";
import { PorDondeEmpiezo } from "@/components/por-donde-empiezo";
import { Plegable } from "@/components/plegable";
import { direccionDePanel, panelPedido } from "@/nucleo/direccion-de-panel";
import { avanceDePasos } from "@/nucleo/por-donde-empiezo";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { URL_APP, visible } from "./_navegador";

const RAIZ = join(__dirname, "..");
const pintar = (e: ReactElement) => renderToStaticMarkup(e);

describe("«?»: la ayuda al tocar (regla 3)", () => {
  const html = pintar(createElement(AyudaAlTocar, { titulo: "Cálculo sin validar", children: "Nómina e ICA no los revisó un contador." }));

  it("es un botón con nombre accesible «Qué es esto: …» y su texto llega en el HTML del servidor", () => {
    expect(html).toMatch(/<summary[^>]*aria-label="Qué es esto: Cálculo sin validar"/);
    expect(visible(html)).toContain("Nómina e ICA no los revisó un contador.");
    // Un <details> nativo: abre al tocar, sin JavaScript y nunca con hover.
    expect(html).toMatch(/^<details/);
    expect(html).not.toMatch(/<details[^>]*\sopen(=""|\s|>)/);
    expect(html).not.toMatch(/onmouse|hover:open|group-hover/i);
  });

  it("su zona de toque es de 44 px en el teléfono", () => {
    // 24 px a la vista y 44 de toque: el ::after crece 10 px por lado, como en la maqueta (.q::after).
    expect(html).toMatch(/<summary[^>]*(size-11|min-h-11|after:-inset-2\.5)/);
  });

  it("dentro de un panel no abre otra capa: es un «ver más» que se despliega en el sitio", () => {
    const enSitio = pintar(createElement(AyudaAlTocar, { titulo: "Cálculo sin validar", enSitio: true, children: "Texto largo." }));
    expect(visible(enSitio)).toMatch(/Ver más/);
    expect(visible(enSitio)).toContain("Texto largo.");
    expect(enSitio).not.toContain('data-capa=""');
    expect(html).toContain('data-capa=""');
  });
});

describe("panel lateral, que en teléfono es hoja inferior (reglas 9 y 11)", () => {
  it("su contenido llega en el HTML aunque esté cerrado, con título, «Cerrar» y pie", () => {
    const html = pintar(createElement(Panel, { id: "p-ayuda", titulo: "Lo que la plataforma no hace", pie: createElement("button", { type: "submit" }, "Guardar"), children: createElement("p", null, "Un texto largo de ayuda.") }));
    expect(html).toMatch(/^<dialog/);
    expect(html).not.toMatch(/<dialog[^>]*\sopen(=""|\s|>)/);
    expect(html).toMatch(/aria-labelledby="p-ayuda-titulo"/);
    const texto = visible(html);
    expect(texto).toContain("Lo que la plataforma no hace");
    expect(texto).toContain("Un texto largo de ayuda.");
    expect(texto).toContain("Cerrar");
    expect(texto).toContain("Guardar");
  });

  it("abierto por dirección llega abierto, y «Cerrar» es un enlace a la misma pantalla sin ?panel", () => {
    const html = pintar(createElement(Panel, { id: "p-doc", titulo: "FV-2291", abierto: true, cerrar: "/bandeja?vista=todos", children: "Detalle" }));
    expect(html).toMatch(/<dialog[^>]*\sopen(=""|\s|>)/);
    expect(html).toMatch(/<a[^>]*href="\/bandeja\?vista=todos"[^>]*>[\s\S]*Cerrar/);
  });

  it("en el teléfono sube desde abajo hasta el 88 %; en escritorio, el detalle a la derecha en 440 px y lo corto al centro en 460 px", () => {
    const lado = pintar(createElement(Panel, { id: "a", titulo: "A", children: "x" }));
    const corto = pintar(createElement(Panel, { id: "b", titulo: "B", variante: "corto", children: "x" }));
    expect(lado).toMatch(/max-h-\[88dvh\]/);
    expect(lado).toMatch(/md:w-\[440px\]/);
    expect(corto).toMatch(/md:w-\[460px\]/);
  });

  it("el enlace que lo abre es un enlace con ?panel=, que conserva lo demás de la dirección", () => {
    const html = pintar(createElement(EnlaceAPanel, { href: direccionDePanel("/bandeja", { vista: "todos" }, "fv2291"), clave: "fv2291", children: "FV-2291" }));
    expect(html).toMatch(/<a[^>]*href="\/bandeja\?vista=todos&amp;panel=fv2291"/);
    expect(html).toContain('data-panel-abre="fv2291"');
  });

  it("la dirección del panel: abrir, cambiar y cerrar sin perder los demás parámetros", () => {
    expect(direccionDePanel("/bandeja", {}, "x")).toBe("/bandeja?panel=x");
    expect(direccionDePanel("/bandeja", { panel: "x", vista: "todos" }, null)).toBe("/bandeja?vista=todos");
    expect(direccionDePanel("/bandeja", { panel: "x" }, null)).toBe("/bandeja");
    expect(direccionDePanel("/parametros", { grupo: ["a", "b"], panel: "x" }, "y")).toBe("/parametros?grupo=a&grupo=b&panel=y");
    expect(direccionDePanel("/sedes", { nombre: "Café & té" }, "z")).toBe("/sedes?nombre=Caf%C3%A9+%26+t%C3%A9&panel=z");
    expect(panelPedido({ panel: "fv2291" })).toBe("fv2291");
    expect(panelPedido({ panel: ["a", "b"] })).toBe("a");
    expect(panelPedido({})).toBeNull();
    expect(panelPedido({ panel: "" })).toBeNull();
  });
});

describe("pestañas con conteo", () => {
  const html = pintar(
    createElement(PestanasConConteo, {
      etiqueta: "Vistas de la bandeja",
      actual: "tuyos",
      pestanas: [
        { clave: "tuyos", nombre: "Te toca a ti", n: 2, href: "/bandeja?vista=tuyos" },
        { clave: "distintos", nombre: "Distintos", n: 6, href: "/bandeja?vista=distintos" },
        { clave: "todos", nombre: "Todos", n: null, href: "/bandeja?vista=todos" },
      ],
    }),
  );

  it("son enlaces con su número, y la elegida lo dice", () => {
    expect(html).toMatch(/<nav[^>]*aria-label="Vistas de la bandeja"/);
    const etiqueta = (vista: string) => (html.match(/<a\b[^>]*>/g) ?? []).find((a) => a.includes(`href="/bandeja?vista=${vista}"`)) ?? "";
    expect(etiqueta("tuyos")).toContain('aria-current="page"');
    expect(etiqueta("distintos")).not.toContain("aria-current");
    expect(visible(html)).toMatch(/Te toca a ti 2/);
    expect(visible(html)).toMatch(/Distintos 6/);
    expect(visible(html)).toMatch(/Todos\s*$/);
  });

  it("en teléfono deslizan de lado sin desbordar la página", () => {
    expect(html).toMatch(/overflow-x-auto/);
  });
});

describe("tarjeta con estado (reglas 4 y 6)", () => {
  const html = pintar(
    createElement(TarjetaConEstado, {
      nombre: "Cable",
      estado: { tipo: "problema", texto: "Atrasada" },
      cifra: { etiqueta: "Ventas", valor: "$ 48.200.000" },
      children: createElement("p", null, "Compras $ 12.000.000"),
    }),
  );

  it("cabecera con nombre, píldora de estado y una cifra en negrilla de 14 o 16 px; lo demás plegado en el HTML", () => {
    expect(html).toMatch(/^<details/);
    const resumen = /<summary[^>]*>([\s\S]*?)<\/summary>/.exec(html)?.[1] ?? "";
    expect(visible(resumen)).toMatch(/Cable\s+Atrasada\s+Ventas\s+\$ 48\.200\.000/);
    expect(resumen).toMatch(/font-semibold[^"]*(text-sm|text-base)|(text-sm|text-base)[^"]*font-semibold/);
    expect(resumen).not.toMatch(/text-(2xl|3xl|4xl)/);
    expect(visible(html)).toContain("Compras $ 12.000.000");
  });

  it("sin nada que plegar no es un <details>", () => {
    const sola = pintar(createElement(TarjetaConEstado, { nombre: "Centro", estado: { tipo: "bien", texto: "Cerrada" } }));
    expect(sola).not.toContain("<details");
    expect(visible(sola)).toMatch(/Centro\s+Cerrada/);
  });
});

describe("fila de lista de una línea (reglas 7 y 9)", () => {
  it("quién, cuánto, de dónde y por qué, con la acción a la derecha; el estado baja a segunda línea en el teléfono", () => {
    const html = pintar(createElement(FilaDeLista, { quien: "Aseo Total S.A.S.", cuanto: "$ 1.239.700", deDonde: "Circunvalar", porque: "Ninguna regla cubre el renglón", estado: createElement("span", null, "Por revisar"), accion: createElement("a", { href: "/bandeja?panel=fv2291" }, "Ver") }));
    expect(visible(html)).toMatch(/Aseo Total S\.A\.S\.\s+\$ 1\.239\.700/);
    expect(visible(html)).toContain("Circunvalar");
    expect(visible(html)).toContain("Ninguna regla cubre el renglón");
    expect(html).toMatch(/data-estado=""[^>]*class="[^"]*basis-full[^"]*md:basis-auto/);
  });

  it("variante «nombre, valor actual, Cambiar», con nombre accesible que dice qué cambia", () => {
    const html = pintar(createElement(FilaCambiar, { nombre: "Tope para aprobar solo", valor: "$ 500.000", href: "/aprobacion?panel=tope" }));
    expect(visible(html)).toMatch(/Tope para aprobar solo\s+\$ 500\.000\s+Cambiar/);
    expect(html).toMatch(/<a[^>]*href="\/aprobacion\?panel=tope"/);
    expect(html).toMatch(/Cambiar<span class="sr-only">: Tope para aprobar solo<\/span>/);
  });

  it("variante de lectura: contraste normal y sin controles grises", () => {
    const html = pintar(createElement(FilaDeLectura, { nombre: "Tarifa de retención", valor: "2,5 %" }));
    expect(visible(html)).toMatch(/Tarifa de retención\s+2,5 %/);
    expect(html).not.toMatch(/<(a|button|input|select)\b/);
    expect(html).not.toMatch(/disabled|opacity-|text-muted-foreground/);
  });
});

describe("frase de veredicto (regla 1)", () => {
  it("icono, frase en negrilla y complemento", () => {
    const html = pintar(createElement(Veredicto, { veredicto: { tono: "problema", frase: "Faltan 13 de 21 partes.", complemento: "Cable va atrasada 12 días." } }));
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toMatch(/<b[^>]*>Faltan 13 de 21 partes\.<\/b>/);
    expect(visible(html)).toContain("Cable va atrasada 12 días.");
  });
});

describe("«Por dónde empiezo» en tres pasos (regla 10)", () => {
  const pasos = [
    { titulo: "Autoriza lo que te toca", href: "/panel#te-toca", hecho: true },
    { titulo: "Mira cómo va cada sede", href: "/cierre", hecho: false },
    { titulo: "Revisa quién tiene acceso", href: "/accesos", hecho: false },
  ];

  it("el avance: cuántos hechos, cuál sigue y si terminó", () => {
    expect(avanceDePasos(pasos)).toEqual({ hechos: 1, total: 3, sigue: 1, terminado: false });
    expect(avanceDePasos(pasos.map((p) => ({ ...p, hecho: true })))).toEqual({ hechos: 3, total: 3, sigue: null, terminado: true });
    expect(avanceDePasos([])).toEqual({ hechos: 0, total: 0, sigue: null, terminado: true });
  });

  it("tres pasos que son enlaces al lugar real, su avance, sus marcas y «Cerrar»", () => {
    const html = pintar(createElement(PorDondeEmpiezo, { pasos, cerrar: async () => {} }));
    expect(html).toMatch(/<section[^>]*aria-label="Por dónde empiezo"/);
    expect(visible(html)).toContain("1 de 3");
    expect(html).toMatch(/<a[^>]*href="\/cierre"/);
    expect(html).toMatch(/<a[^>]*href="\/accesos"/);
    expect(visible(html)).toMatch(/Autoriza lo que te toca \(hecho\)/);
    expect(html).toMatch(/<form[\s\S]*<button[^>]*type="submit"[^>]*>[\s\S]*Cerrar/);
  });

  it("con los tres hechos, «Listo» en lugar de «Cerrar»", () => {
    const html = pintar(createElement(PorDondeEmpiezo, { pasos: pasos.map((p) => ({ ...p, hecho: true })), cerrar: async () => {} }));
    expect(visible(html)).toContain("Listo");
  });
});

describe("plegable con resumen", () => {
  it("<details> cerrado con título y conteo en la cabecera; el contenido llega en el HTML", () => {
    const html = pintar(createElement(Plegable, { titulo: "Lo que debes saber", resumen: "2 por revisar", children: createElement("p", null, "El cupo va en 40 de 100.") }));
    expect(html).toMatch(/^<details/);
    expect(html).not.toMatch(/<details[^>]*\sopen(=""|\s|>)/);
    expect(visible(/<summary[^>]*>([\s\S]*?)<\/summary>/.exec(html)?.[1] ?? "")).toMatch(/Lo que debes saber\s+2 por revisar/);
    expect(visible(html)).toContain("El cupo va en 40 de 100.");
    expect(html).toMatch(/<summary[^>]*min-h-12/);
  });

  it("abierto si se pide", () => {
    expect(pintar(createElement(Plegable, { titulo: "T", abierto: true, children: "x" }))).toMatch(/<details[^>]*\sopen(=""|\s|>)/);
  });
});

describe("ningún componente nuevo usa un color fuera de los tokens", () => {
  const ARCHIVOS = ["ayuda-al-tocar", "panel", "pestanas-con-conteo", "tarjeta-con-estado", "fila-de-lista", "veredicto", "por-donde-empiezo", "plegable"].map((n) => `components/${n}.tsx`);
  // Paleta por omisión de Tailwind (red-500, slate-200…), colores escritos a mano o la marca (solo para la estructura).
  const FUERA = /(?:#[0-9a-f]{3,8}\b|rgb\(|hsl\(|oklch\(|-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d{2,3}\b|-(?:black|white)\b|(?:bg|text|border)-marca|\[#)/i;
  it.each(ARCHIVOS)("%s", (archivo) => {
    expect(readFileSync(join(RAIZ, archivo), "utf8")).not.toMatch(FUERA);
  });
});


describe("la página de muestra ya no existe (R62)", () => {
  // Los archivos que citan /muestra-limpieza solo para comprobar que ya no está: este y la prueba de Ayuda (R62), que
  // pide la dirección y espera «no encontrada».
  const QUE_COMPRUEBAN_QUE_NO_ESTA = new Set(["tests/limpieza-base.test.ts", "tests/limpieza-ayuda.test.ts"]);
  const EXTENSIONES = /\.(ts|tsx|js|jsx|mjs|cjs|json|css)$/;

  function archivosDe(carpeta: string): string[] {
    const absoluta = join(RAIZ, carpeta);
    if (!existsSync(absoluta)) return [];
    return readdirSync(absoluta, { withFileTypes: true }).flatMap((e) => {
      if (e.name === "node_modules" || e.name.startsWith(".next")) return [];
      const relativa = `${carpeta}/${e.name}`;
      if (e.isDirectory()) return archivosDe(relativa);
      return e.isFile() && EXTENSIONES.test(e.name) ? [relativa] : [];
    });
  }

  it("app/muestra-limpieza/ y su página se borraron", () => {
    expect(existsSync(join(RAIZ, "app/muestra-limpieza/page.tsx"))).toBe(false);
    expect(existsSync(join(RAIZ, "app/muestra-limpieza"))).toBe(false);
  });

  it("proxy.ts ya no la nombra", () => {
    expect(readFileSync(join(RAIZ, "proxy.ts"), "utf8")).not.toContain("muestra-limpieza");
  });

  it("ningún archivo de app/, components/, scripts/ ni tests/ cita /muestra-limpieza", () => {
    const citan = ["app", "components", "scripts", "tests"]
      .flatMap(archivosDe)
      .filter((a) => !QUE_COMPRUEBAN_QUE_NO_ESTA.has(a) && readFileSync(join(RAIZ, a), "utf8").includes("/muestra-limpieza"));
    expect(citan).toEqual([]);
  });
});

// ---------- Con la aplicación levantada: pantallas reales de la limpieza, como la dueña ----------
const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";
const NAVEGACION = 120_000;
const AYUDA = "/ayuda";
// El «?» junto al título de Ayuda y la fila «Quién hace qué», que abre su panel en la página (BotonDePanel).
const Q_DE_AYUDA = 'summary[aria-label="Qué es esto: Para qué es esta ayuda"]';
const QUIEN_HACE_QUE = 'button[data-panel-abre="quien-hace-que"]';

describe.skipIf(!activa)("los componentes de la limpieza en pantallas reales, con el navegador (R48, R62)", () => {
  let navegador: Browser;
  let sesion: Awaited<ReturnType<Awaited<ReturnType<Browser["newContext"]>>["storageState"]>>;
  // Se leen de la base en pantalla, no se fijan: la ficha de la primera persona de Accesos con el primer enlace a un
  // panel por dirección (EnlaceAPanel), y la primera sede con el «Cambiar» de su nombre (FilaCambiar).
  let porDireccion = { ruta: "", clave: "" };
  let cambiar = "";

  async function esperarContenido(p: Page): Promise<void> {
    await p.waitForLoadState("load", { timeout: NAVEGACION });
    await p.waitForFunction(() => !/Cargando…/.test(document.body.innerText), undefined, { timeout: NAVEGACION }).catch(() => undefined);
    await p.waitForTimeout(300);
  }

  async function abrir(ancho: number, ruta = AYUDA): Promise<Page> {
    // Un contexto por página: axe lo pide.
    const contexto = await navegador.newContext({ viewport: { width: ancho, height: ancho < 800 ? 844 : 900 }, hasTouch: ancho < 800, locale: "es-CO", storageState: sesion });
    // El indicador de next dev no es de la pantalla.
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
    pagina.on("close", () => void contexto.close().catch(() => undefined)); // R51: al cerrar el navegador el contexto ya no existe
    await pagina.goto(new URL(ruta, URL_APP).toString(), { timeout: NAVEGACION });
    await esperarContenido(pagina);
    return pagina;
  }
  const capasAbiertas = (p: Page) => p.evaluate(() => document.querySelectorAll("dialog[open], details[data-capa][open]").length);
  const rutaDe = (href: string) => {
    const u = new URL(href, URL_APP);
    return `${u.pathname}${u.search}`;
  };

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    navegador = await chromium.launch();
    // Una sola entrada de la dueña por el formulario de /ingreso; las páginas usan su sesión guardada.
    const c = await navegador.newContext({ viewport: { width: 1360, height: 900 }, locale: "es-CO" });
    const p = await c.newPage();
    await p.goto(new URL("/ingreso", URL_APP).toString(), { timeout: NAVEGACION });
    await p.getByLabel("Correo").fill(correoDe("Cecilia Marulanda"));
    await p.getByLabel("Contraseña", { exact: true }).fill(contrasenaDePrueba());
    await p.getByRole("button", { name: "Ingresar", exact: true }).click();
    await p.waitForURL((url) => !url.pathname.startsWith("/ingreso"), { timeout: NAVEGACION });
    sesion = await c.storageState();
    await c.close();

    const accesos = await abrir(1360, "/accesos");
    const persona = await accesos.locator('a[href^="/accesos/"]:not([href="/accesos/invitar"])').first().getAttribute("href");
    await accesos.close();
    expect(persona, "Accesos lista al menos una persona").toBeTruthy();
    const ficha = await abrir(1360, persona ?? "/accesos");
    const enlace = await ficha.evaluate(() => {
      const a = [...document.querySelectorAll<HTMLAnchorElement>("a[data-panel-abre]")].find((x) => x.getAttribute("href")?.includes("panel=") && x.checkVisibility());
      return a ? { href: a.getAttribute("href") ?? "", clave: a.getAttribute("data-panel-abre") ?? "" } : null;
    });
    await ficha.close();
    expect(enlace, "la ficha de la persona tiene un enlace a un panel por dirección").not.toBeNull();
    porDireccion = { ruta: rutaDe(enlace?.href ?? ""), clave: enlace?.clave ?? "" };

    const sedes = await abrir(1360, "/sedes");
    const sede = await sedes.locator('a[href^="/sedes/"]:not([href="/sedes/nueva"])').first().getAttribute("href");
    await sedes.close();
    expect(sede, "Sedes lista al menos una sede").toBeTruthy();
    const deLaSede = await abrir(1360, sede ?? "/sedes");
    const cambiarNombre = await deLaSede.locator('a[href*="panel=nombre"]', { hasText: "Cambiar" }).first().getAttribute("href");
    await deLaSede.close();
    expect(cambiarNombre, "la sede tiene «Cambiar» en su nombre").toBeTruthy();
    cambiar = rutaDe(cambiarNombre ?? "");
  }, 600_000);
  afterAll(async () => {
    await navegador?.close();
  });

  it("el «?» abre al tocar y no con hover (el de Ayuda)", async () => {
    const p = await abrir(390);
    const q = p.locator(Q_DE_AYUDA).first();
    await q.hover();
    expect(await capasAbiertas(p)).toBe(0);
    await q.tap();
    expect(await capasAbiertas(p)).toBe(1);
    await p.keyboard.press("Escape");
    expect(await capasAbiertas(p)).toBe(0);
    await p.close();
  }, 180_000);

  it("el panel atrapa el foco, Escape lo cierra y el foco vuelve a quien lo abrió («Quién hace qué» en Ayuda)", async () => {
    const p = await abrir(1360);
    const abre = p.locator(QUIEN_HACE_QUE);
    await expect(abre.textContent()).resolves.toContain("Quién hace qué");
    await abre.click();
    expect(await capasAbiertas(p)).toBe(1);
    expect(await p.evaluate(() => document.querySelector("dialog[open]")?.id)).toBe("quien-hace-que");
    for (let i = 0; i < 12; i++) await p.keyboard.press("Tab");
    expect(await p.evaluate(() => Boolean(document.activeElement?.closest("dialog[open]")))).toBe(true);
    await p.keyboard.press("Escape");
    expect(await capasAbiertas(p)).toBe(0);
    expect(await p.evaluate(() => document.activeElement?.getAttribute("data-panel-abre"))).toBe("quien-hace-que");
    await p.close();
  }, 180_000);

  it("por dirección: ?panel= llega abierto, «Cerrar» quita el parámetro y el foco vuelve a la fila (la ficha de una persona en Accesos)", async () => {
    const { ruta, clave } = porDireccion;
    const panel = new URL(ruta, URL_APP).searchParams.get("panel") ?? "";
    expect(panel).not.toBe("");
    const p = await abrir(1360, new URL(ruta, URL_APP).pathname);
    expect(await capasAbiertas(p)).toBe(0);
    await p.locator(`a[data-panel-abre="${clave}"]`).first().click();
    await p.waitForURL((u) => u.searchParams.get("panel") === panel);
    await p.waitForSelector("dialog[open]");
    expect(await capasAbiertas(p)).toBe(1);
    await p.keyboard.press("Escape");
    await p.waitForURL((u) => !u.search.includes("panel="));
    expect(await capasAbiertas(p)).toBe(0);
    expect(await p.evaluate(() => document.activeElement?.getAttribute("data-panel-abre"))).toBe(clave);
    await p.close();
  }, 180_000);

  it("?panel= en la dirección llega con el panel abierto (Ayuda, «Cada día»)", async () => {
    const p = await abrir(1360, `${AYUDA}?panel=cada-dia`);
    await p.waitForSelector("dialog[open]");
    expect(await p.evaluate(() => [...document.querySelectorAll("dialog[open]")].map((d) => d.id))).toEqual(["cada-dia"]);
    await p.close();
  }, 180_000);

  it("en 390 px el panel sube desde abajo; nunca hay dos capas abiertas («Nunca se aprueba solo», con su «Ver más»)", async () => {
    const p = await abrir(390, "/aprobacion?panel=nunca");
    await p.waitForSelector("dialog[open]");
    const caja = await p.locator("dialog[open]").boundingBox();
    expect(caja).not.toBeNull();
    expect(Math.round((caja?.y ?? 0) + (caja?.height ?? 0))).toBeGreaterThanOrEqual(843);
    expect(caja?.width ?? 0).toBeGreaterThanOrEqual(389);
    // El «?» de dentro es un «ver más» en el sitio: no abre otra capa.
    const verMas = p.locator("dialog[open] details:not([data-capa]) > summary").first();
    await verMas.tap();
    expect(await p.locator("dialog[open] details:not([data-capa])").first().evaluate((d) => (d as HTMLDetailsElement).open)).toBe(true);
    expect(await p.evaluate(() => document.querySelectorAll("dialog[open]").length)).toBe(1);
    expect(await p.evaluate(() => document.querySelectorAll("details[data-capa][open]").length)).toBe(0);
    await p.close();
  }, 180_000);

  // axe en 0 en 390 y 1360 px, con cada capa cerrada y abierta. Con CAPTURAS=<carpeta> guarda además cada estado.
  const estados = (): { nombre: string; ruta: string; abrir?: (p: Page) => Promise<void> }[] => [
    { nombre: "cerrado", ruta: AYUDA },
    { nombre: "ayuda", ruta: AYUDA, abrir: async (p) => p.locator(Q_DE_AYUDA).first().click() },
    { nombre: "panel-en-la-pagina", ruta: AYUDA, abrir: async (p) => p.locator(QUIEN_HACE_QUE).click() },
    { nombre: "panel-por-direccion", ruta: porDireccion.ruta, abrir: async (p) => void (await p.waitForSelector("dialog[open]")) },
    { nombre: "cambiar", ruta: cambiar, abrir: async (p) => void (await p.waitForSelector("dialog[open]")) },
    { nombre: "plegables-abiertos", ruta: "/ayuda/manual", abrir: async (p) => p.evaluate(() => document.querySelectorAll("details:not([data-capa])").forEach((d) => ((d as HTMLDetailsElement).open = true))) },
  ];
  it.each([390, 1360])("axe en 0 a %i px, con cada capa cerrada y abierta", async (ancho) => {
    const carpeta = process.env.CAPTURAS;
    if (carpeta) mkdirSync(carpeta, { recursive: true });
    const hallazgos: string[] = [];
    for (const e of estados()) {
      const p = await abrir(ancho, e.ruta);
      if (e.abrir) await e.abrir(p);
      await p.waitForTimeout(250);
      const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      hallazgos.push(...r.violations.map((v) => `${e.nombre} (${e.ruta}): ${v.id} (${v.nodes.length})`));
      if (carpeta) await p.screenshot({ path: join(carpeta, `limpieza-base-${e.nombre}-${ancho}.png`), fullPage: !e.abrir || e.nombre === "plegables-abiertos" });
      await p.close();
    }
    expect(hallazgos).toEqual([]);
  }, 900_000);

  it("sin desborde de lado en 320 px (Ayuda)", async () => {
    const p = await abrir(320);
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await p.close();
  }, 180_000);
});
