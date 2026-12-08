// Saca del código de la versión 3 los párrafos largos de los módulos, para que el «antes» los lleve enteros.
// Uso: node extraer-textos.js  (escribe textos-mod.json). Cada clave es «archivo:línea».
const fs = require("fs"), path = require("path"), m = require("module");
const raiz = path.join(__dirname, "..", "..", "fuente");
const REFS = {
  "app/(privado)/modulos/[clave]/impuestos-empresa.tsx": [48, 82, 112, 164, 174, 217, 219, 252],
  "app/(privado)/modulos/[clave]/page.tsx": [842, 416, 435, 260, 382],
  "app/(privado)/modulos/[clave]/seguridad-social.tsx": [174, 103],
  "app/(privado)/modulos/[clave]/nomina-contador.tsx": [156],
  "app/(privado)/modulos/[clave]/creditos.tsx": [32, 92],
  "app/(privado)/migracion/page.tsx": [121, 130, 168, 220, 234, 391, 437],
  "app/(privado)/migracion/cuadre.tsx": [92, 107],
  "app/(privado)/modulos/[clave]/soportes.tsx": [76],
  "app/(privado)/modulos/[clave]/anticipos.tsx": [78],
  "app/(privado)/modulos/[clave]/auxiliar-impuestos.tsx": [20],
  "app/(privado)/salida/page.tsx": [[219, "salida:219"], [162, "salida:162"], [211, "salida:211"], [291, "salida:291"]],
  "nucleo/impuestos-empresa.ts": [66],
  "nucleo/buzon/planilla.ts": [144],
};
const limpia = (t) => t.replace(/\{" "\}/g, " ").replace(/\{[^{}]*mes[^{}]*\}/gi, "octubre de 2026").replace(/\$\{[^{}]*\}/g, "…").replace(/\{[^{}]*\}/g, "…").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const out = {};
for (const [archivo, lineas] of Object.entries(REFS)) {
  const L = fs.readFileSync(path.join(raiz, archivo), "utf8").split("\n");
  for (const ref of lineas) {
    const n = Array.isArray(ref) ? ref[0] : ref, clave = Array.isArray(ref) ? ref[1] : `${path.basename(archivo)}:${n}`;
    let i = n - 1, t = L[i];
    if (archivo.endsWith(".ts")) { const q = /["`]((?:[^"`\\]|\\.){20,})["`]/.exec(t); out[clave] = limpia(q ? q[1] : t); continue; }
    // JSX: desde la línea hasta que cierre la etiqueta que la contiene (máximo 12 líneas).
    let k = 0;
    while (k < 12 && !/<\/(p|AlertDescription|CardDescription|span|li)>/.test(t)) { i += 1; k += 1; t += " " + (L[i] || ""); }
    out[clave] = limpia(t.replace(/^.*?>(?=[^<]*[A-Za-zÁÉÍÓÚáéíóú«])/, ""));
  }
}
// El plan de migración es dato puro: va entero.
let s = fs.readFileSync(path.join(raiz, "nucleo/plan-migracion.ts"), "utf8").replace(/^import .*$/gm, "");
s = m.stripTypeScriptTypes(s);
const nombres = [...s.matchAll(/export const (\w+)/g)].map((x) => x[1]);
const plan = new Function(s.replace(/export /g, "") + `; return {${nombres.join(",")}};`)();
// La ayuda, el manual y «Quién hace qué» también son dato puro.
const modulo = (f) => { let t = fs.readFileSync(path.join(raiz, "nucleo", f), "utf8").replace(/^import .*$/gm, ""); t = m.stripTypeScriptTypes(t); const ns = [...t.matchAll(/export const (\w+)/g)].map((x) => x[1]); return new Function(t.replace(/export /g, "") + `; return {${ns.join(",")}};`)(); };
const ay = modulo("ayuda.ts"), qh = modulo("quien-hace-que.ts");
const limpiaTx = (o) => { for (const k of Object.keys(o)) o[k] = o[k].replace(/\s*: null\}$/, "").replace(/^: `/, "").replace(/`\}$/, "").trim(); o["impuestos-empresa.ts:66"] = "Incluye … de … retenciones que World Office registró sin recalcular."; return o; };
fs.writeFileSync(path.join(__dirname, "textos-mod.json"), JSON.stringify({ tx: limpiaTx(out), plan, ayuda: ay.AYUDA, manual: ay.MANUAL, palabras: ay.ESTADOS_EN_PALABRAS, quien: qh.QUIEN_HACE_QUE, camino: qh.CAMINO_DE_UN_DOCUMENTO, llega: qh.LO_QUE_LE_LLEGA }));
for (const [k, v] of Object.entries(out)) console.log(k, v.split(" ").length, "|", v.slice(0, 70), "…", v.slice(-30));
console.log("plan:", Object.keys(plan).map((k) => k + ":" + (Array.isArray(plan[k]) ? plan[k].length : typeof plan[k])).join(" "));
