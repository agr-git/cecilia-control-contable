// R48 · Capturas y medidas de la maqueta de la limpieza (maquetas/limpieza/limpieza-cuatro-roles.html), lado «después».
//   pnpm capturas:maqueta                                   todas las pantallas de los cuatro roles, en 390 y 1360 px
//   … --solo inicio,cierre,modulos/compras                  solo esas pantallas (claves de la maqueta, las de su dirección #…)
//   … --salida <carpeta>                                    otro destino (por omisión docs/diseno/limpieza/capturas/maqueta)
// No necesita la aplicación ni la base: abre el HTML como file:// con el chromium de Playwright. El rol se cambia con el
// selector de la maqueta ([data-cambia="rol"]), el lado con su botón «Después» y la pantalla con la dirección (#inicio,
// #modulos/compras…). Guarda lo que se ve sin desplazarse en <rol>-<pantalla>-<390|1360>.png y escribe medidas.json y
// medidas.md con:
//   · lo que devuelve window.medirTodo() por rol (todas las pantallas de primer nivel, antes y después, teléfono y
//     escritorio), con la guía del primer día y sin ella;
//   · por cada pantalla capturada, las palabras a la vista con la función pura de nucleo/presupuesto-de-palabras.ts
//     (debe dar lo mismo que medirTodo), las de antes del primer botón, las filas y el presupuesto de su ruta.
// Las cifras «después · tel» son el presupuesto de las pantallas que la regla 2 no nombra (D170 [S]): se copian a mano
// a TABLA_DE_PRESUPUESTO. No escribe nada fuera de la carpeta de salida.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { type Page } from "@playwright/test";
import { lanzarNavegador } from "./_navegador";
import { medirArbol, revisarPresupuesto, type Medida } from "../nucleo/presupuesto-de-palabras";
import type { Rol } from "../nucleo/permisos";
import { arbolDelDom, FILAS_DE_LA_MAQUETA } from "./_arbol-del-dom";
import { argumentoDe, clavesDeSolo } from "./_argumentos";

const MAQUETA = "maquetas/limpieza/limpieza-cuatro-roles.html";
const ROLES: Rol[] = ["dueno", "contador", "auxiliar", "colaborador"];
const ANCHOS = { 390: { width: 390, height: 844 }, 1360: { width: 1360, height: 900 } } as const;
type Ancho = keyof typeof ANCHOS;

/** De la clave de la maqueta (su dirección) a la ruta del producto (docs/limpieza.md, tabla de bloques). */
export function rutaDelProducto(clave: string, rol: Rol): string {
  const [p, sub] = clave.split("/");
  const conSub = (base: string) => (sub ? `${base}/${sub}` : base);
  switch (p) {
    case "inicio":
      return rol === "dueno" ? "/panel" : "/inicio";
    case "tudia":
      return "/tu-dia";
    case "delassedes":
      return "/de-las-sedes";
    case "misede":
      return conSub("/mi-sede");
    case "documento":
      return "/documentos/maqueta";
    default:
      return conSub(`/${p}`);
  }
}

/** Las pantallas de un rol: las de primer nivel que puede abrir y las subpantallas de docs/limpieza.md. */
async function pantallasDe(pagina: Page): Promise<string[]> {
  return pagina.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    const P = w.P as Record<string, unknown> | undefined;
    // Las constantes de la maqueta viven en su ámbito global de script: se leen por nombre con Function.
    const leer = (nombre: string): unknown => {
      try {
        return new Function(`return typeof ${nombre} === "undefined" ? undefined : ${nombre};`)();
      } catch {
        return undefined;
      }
    };
    const pantallas = (P ?? (leer("P") as Record<string, unknown>)) || {};
    const puede = leer("puedeAbrir") as (p: string) => boolean;
    const E = leer("E") as { rol: string };
    const primer = Object.keys(pantallas).filter((p) => p !== "modulos" && puede(p));
    const subs: string[] = [];
    const sedes = ((leer("D") as { sedes?: { clave: string }[] })?.sedes ?? []).map((s) => s.clave);
    if (puede("cierre") && sedes[0]) subs.push(`cierre/${sedes[0]}`);
    if (E.rol === "dueno") subs.push(...(sedes[0] ? [`sedes/${sedes[0]}`] : []), "sedes/nueva", "accesos/brayan", "accesos/invitar");
    if (puede("ayuda")) subs.push("ayuda/manual");
    const modulos = ((leer("MOD_ROL") as Record<string, string[]>) ?? {})[E.rol] ?? [];
    if (puede("modulos")) subs.push(...modulos.map((m) => `modulos/${m}`));
    const ms = leer("MS_SUB") as Record<string, unknown> | undefined;
    if (E.rol === "colaborador" && ms) subs.push(...Object.keys(ms).map((s) => `misede/${s}`));
    return [...primer, ...subs];
  });
}

interface LineaDeMedirTodo {
  pantalla: string;
  lado: "antes" | "despues";
  modo: "tel" | "esc";
  palabras: number;
  pantallasDeTelefono: number;
  alto: number;
}

export function leerMedirTodo(texto: string): LineaDeMedirTodo[] {
  return texto
    .split("\n")
    .map((l) => /^(\S+) (antes|despues) (tel|esc): (\d+) palabras, ([\d.]+) pantallas \((\d+)px\)$/.exec(l.trim()))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ pantalla: m[1] ?? "", lado: m[2] as "antes" | "despues", modo: m[3] as "tel" | "esc", palabras: Number(m[4]), pantallasDeTelefono: Number(m[5]), alto: Number(m[6]) }));
}

interface Captura extends Medida {
  rol: Rol;
  pantalla: string;
  ancho: Ancho;
  ruta: string;
  archivo: string;
  presupuesto: string;
  fallas: string[];
}

async function elegirRol(pagina: Page, rol: Rol): Promise<void> {
  await pagina.evaluate(() => document.body.classList.remove("captura"));
  await pagina.selectOption('[data-cambia="rol"]', rol);
  await pagina.waitForTimeout(150);
  await pagina.click('[data-a="lado"][data-l="despues"]');
  await pagina.waitForTimeout(150);
}

async function irA(pagina: Page, clave: string): Promise<void> {
  await pagina.evaluate((h) => {
    location.hash = h;
  }, `#${clave}`);
  await pagina.waitForTimeout(200);
}

function textoDePresupuesto(r: ReturnType<typeof revisarPresupuesto>["presupuesto"]): string {
  if (!r) return "—";
  return r.tipo === "lista" ? `${r.fijo} + ${r.porFila} por fila (${r.fuente})` : `${r.palabras}${r.primerDia ? ` (${r.primerDia} el primer día)` : ""} (${r.fuente})`;
}

async function principal(): Promise<void> {
  if (!existsSync(MAQUETA)) {
    console.error(`capturas-maqueta: no está ${MAQUETA}. Ármala con python3 maquetas/limpieza/_partes/armar.py.`);
    process.exitCode = 1;
    return;
  }
  const salida = argumentoDe(process.argv, "--salida") ?? "docs/diseno/limpieza/capturas/maqueta";
  const solo = clavesDeSolo(process.argv);
  mkdirSync(salida, { recursive: true });
  const direccion = pathToFileURL(resolve(MAQUETA)).toString();

  let navegador;
  try {
    navegador = await lanzarNavegador();
  } catch (error) {
    console.error("capturas-maqueta: no abre chromium (¿falta `pnpm exec playwright install chromium`?):", error instanceof Error ? error.message.split("\n")[0] : error);
    process.exitCode = 1;
    return;
  }

  const medirTodo: Record<string, { conGuia: LineaDeMedirTodo[]; sinGuia: LineaDeMedirTodo[] }> = {};
  const capturas: Captura[] = [];
  try {
    for (const ancho of [390, 1360] as Ancho[]) {
      const contexto = await navegador.newContext({ viewport: ANCHOS[ancho], deviceScaleFactor: 1, locale: "es-CO" });
      // tsx (esbuild con keepNames) envuelve las funciones con `__name`, que no existe en la página.
      await contexto.addInitScript({ content: "window.__name = (f) => f;" });
      const pagina = await contexto.newPage();
      await pagina.goto(direccion);
      await pagina.waitForFunction(() => typeof (window as unknown as { medirTodo?: unknown }).medirTodo === "function", undefined, { timeout: 10_000 }).catch(() => {
        throw new Error("la maqueta no expone window.medirTodo()");
      });
      await pagina.addStyleTag({ content: "body.captura #mq, body.captura #mq-volver { display: none !important; }" });
      for (const rol of ROLES) {
        await elegirRol(pagina, rol);
        if (ancho === 390) {
          // medirTodo mide en el ancho que le pide (teléfono y escritorio), con la guía del primer día y sin ella.
          const conGuia = leerMedirTodo(await pagina.evaluate(() => (window as unknown as { medirTodo: () => string }).medirTodo()));
          const sinGuia = leerMedirTodo(
            await pagina.evaluate(() => {
              const fijar = new Function("v", "E.primera = v;") as (v: boolean) => void;
              fijar(false);
              try {
                return (window as unknown as { medirTodo: () => string }).medirTodo();
              } finally {
                fijar(true);
              }
            }),
          );
          medirTodo[rol] = { conGuia, sinGuia };
        }
        const pantallas = (await pantallasDe(pagina)).filter((p) => !solo || solo.includes(p) || solo.includes(p.split("/")[0] ?? p));
        for (const clave of pantallas) {
          await irA(pagina, clave);
          await pagina.evaluate(() => document.body.classList.add("captura"));
          const archivo = `${rol}-${clave.replace(/\//g, "-")}-${ancho}.png`;
          await pagina.screenshot({ path: join(salida, archivo) });
          const arbol = await pagina.evaluate(arbolDelDom, { raiz: "#contenido", filas: FILAS_DE_LA_MAQUETA });
          await pagina.evaluate(() => document.body.classList.remove("captura"));
          if (!arbol) {
            console.log(`  ${rol} ${clave} ${ancho}: sin #contenido; se salta`);
            continue;
          }
          const medida = medirArbol(arbol);
          const ruta = rutaDelProducto(clave, rol);
          const revision = revisarPresupuesto(ruta, rol, medida, { primerDia: true });
          capturas.push({ rol, pantalla: clave, ancho, ruta, archivo, ...medida, presupuesto: textoDePresupuesto(revision.presupuesto), fallas: revision.fallas.map((f) => `${f.que}: ${f.medido} de ${f.presupuesto}`) });
          console.log(`  ${archivo}: ${medida.palabras} palabras · ${medida.antesDelBoton} antes del primer botón · ${medida.filas} filas`);
        }
      }
      await contexto.close();
    }
  } finally {
    await navegador.close();
  }

  writeFileSync(join(salida, "medidas.json"), `${JSON.stringify({ maqueta: MAQUETA, fecha: new Date().toISOString(), anchos: ANCHOS, medirTodo, capturas }, null, 2)}\n`);
  writeFileSync(join(salida, "medidas.md"), informe(medirTodo, capturas));
  console.log(`capturas-maqueta: ${capturas.length} capturas en ${salida}; resumen en ${join(salida, "medidas.md")}`);
}

function informe(medirTodo: Record<string, { conGuia: LineaDeMedirTodo[]; sinGuia: LineaDeMedirTodo[] }>, capturas: Captura[]): string {
  const partes: string[] = [
    "# Medidas de la maqueta de la limpieza",
    "",
    `Generadas por \`pnpm capturas:maqueta\` el ${new Date().toISOString().slice(0, 10)} sobre \`${MAQUETA}\`, lado «después».`,
    "Palabras a la vista sin tocar nada, con la cuenta de la maqueta. «Con guía» es como abre la maqueta (el primer día, con «Por dónde empiezo» o su par); «sin guía», con la guía ya cerrada.",
    "Las cifras «después · tel» son el presupuesto de las pantallas que la regla 2 no nombra (D170 [S]), copiado a `TABLA_DE_PRESUPUESTO` de `nucleo/presupuesto-de-palabras.ts`.",
    "",
    "## Lo que devuelve `window.medirTodo()`, después · teléfono",
    "",
    "| Pantalla | Dueña (con guía / sin) | Contador | Auxiliar | Colaboradora |",
    "| --- | --- | --- | --- | --- |",
  ];
  const despuesTel = (rol: string, cual: "conGuia" | "sinGuia") => new Map((medirTodo[rol]?.[cual] ?? []).filter((l) => l.lado === "despues" && l.modo === "tel").map((l) => [l.pantalla, l.palabras]));
  const nombres = [...new Set(Object.values(medirTodo).flatMap((m) => m.conGuia.map((l) => l.pantalla)))];
  for (const p of nombres) {
    const celda = (rol: string) => {
      const a = despuesTel(rol, "conGuia").get(p);
      const b = despuesTel(rol, "sinGuia").get(p);
      return a === undefined ? "—" : a === b ? `${a}` : `${a} / ${b}`;
    };
    partes.push(`| ${p} | ${ROLES.map(celda).join(" | ")} |`);
  }
  partes.push(
    "",
    "Mide todas las pantallas de primer nivel aunque el rol no las abra; las que abre cada rol están abajo.",
    "",
    "## Cada pantalla capturada, con la función pura",
    "",
    "| Rol | Pantalla | Ruta del producto | Ancho | Palabras | Antes del primer botón | Filas | Presupuesto | Pasa | Captura |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...capturas.map((c) => `| ${c.rol} | ${c.pantalla} | \`${c.ruta}\` | ${c.ancho} | ${c.palabras} | ${c.antesDelBoton}${c.hayBoton ? "" : " (sin botón)"} | ${c.filas} | ${c.presupuesto} | ${c.ancho === 1360 ? "—" : c.fallas.length ? `No: ${c.fallas.join("; ")}` : "Sí"} | [${c.archivo}](${c.archivo}) |`),
    "",
    "«Pasa» solo se juzga en 390 px, con el presupuesto del primer día donde lo hay (la maqueta abre con la guía).",
    "",
  );
  return partes.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  principal().catch((error: unknown) => {
    console.error("capturas-maqueta:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
