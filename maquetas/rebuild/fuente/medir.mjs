// Mide la maqueta como `pnpm capturas` mide la aplicación: axe (WCAG 2.2 AA), desborde lateral a 390 y 320 px,
// controles pequeños (44 px en el teléfono, 24 en escritorio), palabras en el primer pantallazo, bloques y anidación.
// No levanta la aplicación ni toca la base: abre el HTML como archivo.
//   node maquetas/rebuild/fuente/medir.mjs [--capturas]      → maquetas/rebuild/medidas.json y .md (y capturas/)
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, "..", "..", "..");
const req = createRequire(join(raiz, "package.json"));
const { chromium } = req("@playwright/test");
const AxeBuilder = req("@axe-core/playwright").default;
const archivo = "file://" + join(raiz, "maquetas", "rebuild", "rediseno-cuatro-roles.html");
const conCapturas = process.argv.includes("--capturas");

// Cada vista de la dueña con sus estados y variantes, en las dos paletas.
import { readFileSync } from "node:fs";
const html = readFileSync(join(raiz, "maquetas", "rebuild", "rediseno-cuatro-roles.html"), "utf8");

const DISP = { telefono: { width: 390, height: 844 }, escritorio: { width: 1360, height: 900 } };

const b = await chromium.launch();
const pag = await b.newPage({ viewport: DISP.telefono });
await pag.goto(archivo + "#v=inicio");
await pag.waitForTimeout(200);
// La lista de vistas, estados y variantes sale del propio HTML (VISTAS), por rol (fase 3): cada rol con las vistas que
// puede abrir, sus estados y variantes; y en cada rol, una vista que no es suya («sin permiso»), el cajón con Ajustes
// abierto y el selector de meses con un trimestre y un año abiertos. Luz Dary y Yuliana, solo en sus vistas propias.
const ROLES = [["dueno", ""], ["contador", ""], ["auxiliar", ""], ["colaborador", "brayan"], ["colaborador", "luzdary"], ["colaborador", "yuliana"]];
const casos = [];
for (const [rol, yo] of ROLES) {
  await pag.goto(archivo + `#v=inicio&rol=${rol}${yo ? "&yo=" + yo : ""}`);
  await pag.evaluate(() => dispatchEvent(new HashChangeEvent("hashchange")));
  await pag.waitForTimeout(80);
  const deRol = await pag.evaluate(([rol, yo]) => Object.entries(VISTAS).filter(([, v]) => !v.meta && puedeVer(v, rol)).flatMap(([k]) => {
    const v = infoVista(k);
    const estados = v.estados || ["contenido"];
    const vars = v.variantes ? v.variantes.map(([x]) => x) : [""];
    const res = [];
    for (const e of estados) res.push({ v: k, e, va: "", clave: v.varEs || "va", rol, yo });
    for (const va of vars.slice(1)) res.push({ v: k, e: "contenido", va, clave: v.varEs || "va", rol, yo });
    return res;
  }), [rol, yo]);
  if (yo && yo !== "brayan") casos.push(...deRol.filter((c) => ["inicio", "subir", "caja", "cargado"].includes(c.v)));
  else casos.push(...deRol);
  casos.push({ v: rol === "dueno" ? "caso" : "accesos", e: "contenido", va: "", clave: "va", rol, yo, extra: "sinpermiso" });
  casos.push({ v: "inicio", e: "contenido", va: "", clave: "va", rol, yo, extra: "menu=1&aj=1" });
  casos.push({ v: rol === "colaborador" ? "cargado" : "inicio", e: "contenido", va: "", clave: "va", rol, yo, extra: "mq=2026-T3" });
  casos.push({ v: rol === "colaborador" ? "cargado" : "inicio", e: "contenido", va: "", clave: "va", rol, yo, extra: "mq=2025&mes=2025-12" });
}
await pag.close();

const filas = [];
if (conCapturas) mkdirSync(join(raiz, "maquetas", "rebuild", "capturas"), { recursive: true });
for (const disp of ["telefono", "escritorio"]) {
  const ctx = await b.newContext({ viewport: DISP[disp] }); const p = await ctx.newPage();
  for (const color of ["c", "p"]) {
    for (const caso of casos) {
      if (color === "c" && caso.rol !== "dueno") continue; // La paleta actual se compara solo en la dueña (B62).
      const params = new URLSearchParams({ v: caso.v, d: disp, c: color, limpio: "1" });
      if (caso.e !== "contenido") params.set("e", caso.e);
      if (caso.va) params.set(caso.clave, caso.va);
      if (caso.rol) params.set("rol", caso.rol);
      if (caso.yo) params.set("yo", caso.yo);
      let hash = params.toString(); if (caso.extra && caso.extra !== "sinpermiso") hash += "&" + caso.extra;
      await p.goto(archivo + "#" + hash);
      await p.evaluate(() => window.dispatchEvent(new HashChangeEvent("hashchange")));
      await p.waitForTimeout(80);
      const axe = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      const m = await p.evaluate((alto) => {
        const app = document.querySelector(".marco-disp");
        const desborda = document.documentElement.scrollWidth > innerWidth + 1;
        const min = innerWidth < 600 ? 44 : 24;
        const pequenos = [...app.querySelectorAll("a, button, input, select, summary, [role=button]")].filter((el) => {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return false;
          if (el.closest("p, li > p") && el.tagName === "A" && !el.classList.contains("btn")) return false; // enlace dentro de una frase
          if (el.type === "checkbox" || el.type === "radio") return false; // cuenta la etiqueta que lo envuelve
          return r.height < min - 0.5 && r.width < min - 0.5 || r.height < min - 0.5 && !el.closest("label");
        }).map((el) => (el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 40));
        // Palabras visibles en el primer pantallazo, dentro del producto.
        let palabras = 0;
        const w = document.createTreeWalker(app, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) {
          const n = w.currentNode; const t = n.textContent.trim(); if (!t) continue;
          const el = n.parentElement; if (!el || el.closest(".pliegue, .sr, [aria-hidden=true]")) continue;
          const cs = getComputedStyle(el); if (cs.display === "none" || cs.visibility === "hidden") continue;
          const r = document.createRange(); r.selectNodeContents(n); const rr = r.getBoundingClientRect();
          if (rr.width === 0 || rr.top >= alto || rr.bottom <= 0) continue;
          if (el.closest(".barra") && innerWidth >= 900 && false) continue;
          palabras += t.split(/\s+/).filter((x) => /[\p{L}\p{N}]/u.test(x)).length;
        }
        const main = app.querySelector("main") || app;
        const palabrasMain = (() => { let c = 0; const w2 = document.createTreeWalker(main, NodeFilter.SHOW_TEXT); while (w2.nextNode()) { const n = w2.currentNode; const t = n.textContent.trim(); if (!t) continue; const el = n.parentElement; if (el.closest(".sr, [aria-hidden=true]")) continue; const r = document.createRange(); r.selectNodeContents(n); const rr = r.getBoundingClientRect(); if (rr.width === 0 || rr.top >= alto || rr.bottom <= 0) continue; c += t.split(/\s+/).filter((x) => /[\p{L}\p{N}]/u.test(x)).length; } return c; })();
        const bloques = main.querySelectorAll(".bloque, .toca, .aviso, .pasos").length;
        let anid = 0;
        for (const el of main.querySelectorAll(".bloque, .toca, .aviso, .pasos")) { let d = 0, x = el; while ((x = x.parentElement?.closest(".bloque, .toca, .aviso, .pasos"))) d++; anid = Math.max(anid, d); }
        return { desborda, pequenos, palabras, palabrasMain, bloques, anid, alto: Math.round(document.documentElement.scrollHeight) };
      }, DISP[disp].height);
      let desborda320 = null;
      if (disp === "telefono") {
        await p.setViewportSize({ width: 320, height: 844 });
        await p.waitForTimeout(50);
        desborda320 = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        await p.setViewportSize(DISP.telefono);
      }
      const nombre = `${caso.rol}${caso.yo ? "-" + caso.yo : ""}-${caso.v}-${caso.e}${caso.va ? "-" + caso.va : ""}${caso.extra ? "-" + caso.extra.replace(/[=&]/g, "") : ""}-${disp}-${color}`;
      if (conCapturas && color === "p" && (caso.e === "contenido")) await p.screenshot({ path: join(raiz, "maquetas", "rebuild", "capturas", `${nombre}.png`) });
      filas.push({ rol: caso.rol + (caso.yo ? ` (${caso.yo})` : ""), vista: caso.v, estado: caso.extra ? (caso.extra === "sinpermiso" ? "sin permiso" : caso.extra) : caso.e, variante: caso.va, disp, color, axe: axe.violations.map((v) => `${v.id} (${v.nodes.length})`), ...m, desborda320 });
    }
  }
  await ctx.close();
}
await b.close();

writeFileSync(join(raiz, "maquetas", "rebuild", "medidas.json"), JSON.stringify(filas, null, 1));
const tot = { casos: filas.length, axe: filas.filter((f) => f.axe.length).length, desborda: filas.filter((f) => f.desborda).length, desborda320: filas.filter((f) => f.desborda320).length, pequenos: filas.filter((f) => f.pequenos.length).length };
const md = [`# Medidas de la maqueta (rediseño, los cuatro roles)`, ``, `Generadas por \`node maquetas/rebuild/fuente/medir.mjs\` el ${new Date().toISOString()} sobre \`maquetas/rebuild/rediseno-cuatro-roles.html\`, abierto como archivo. Teléfono 390×844 (y 320 px para el desborde), escritorio 1360×900. axe con WCAG 2.0, 2.1 y 2.2 A y AA.`, ``,
  `**Totales:** ${tot.casos} casos (rol × vista × estado o variante × dispositivo × paleta; la actual, solo en la dueña). Con violaciones de axe: ${tot.axe}. Con desborde lateral a 390 px: ${tot.desborda}; a 320 px: ${tot.desborda320}. Con controles pequeños: ${tot.pequenos}.`, ``,
  `| Rol | Vista | Estado o variante | Dispositivo | Color | Palabras 1.er pantallazo (contenido) | Bloques | Anidación | axe | Desborde 390 / 320 | Controles pequeños |`, `| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |`,
  ...filas.map((f) => `| ${f.rol} | ${f.vista} | ${f.variante || f.estado} | ${f.disp} | ${f.color === "c" ? "C" : "Propuesta"} | ${f.palabrasMain} | ${f.bloques} | ${f.anid} | ${f.axe.join(", ") || "0"} | ${f.desborda ? "Sí" : "No"} / ${f.desborda320 == null ? "—" : f.desborda320 ? "Sí" : "No"} | ${f.pequenos.length ? f.pequenos.join("; ") : "0"} |`)].join("\n");
writeFileSync(join(raiz, "maquetas", "rebuild", "medidas.md"), md + "\n");
console.log(JSON.stringify(tot));
const malos = filas.filter((f) => f.axe.length || f.desborda || f.desborda320 || f.pequenos.length);
for (const f of malos.slice(0, 60)) console.log(f.rol, f.vista, f.estado, f.variante, f.disp, f.color, f.axe.join(","), f.desborda ? "DESB" : "", f.desborda320 ? "DESB320" : "", f.pequenos.join("|"));
