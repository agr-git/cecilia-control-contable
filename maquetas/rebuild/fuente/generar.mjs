// Arma el HTML autocontenido de la maqueta: estilos, datos, vistas, la fuente Public Sans en base64 y los iconos de
// Lucide como símbolos SVG. Sin red ni dependencias en el resultado.
//   node maquetas/rebuild/fuente/generar.mjs
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, "..", "..", "..");
const leer = (f) => readFileSync(join(aqui, f), "utf8");

// Fuente: el archivo latino de Public Sans que ya usa la aplicación (next/font), copiado en fuente/.
const fuente = readFileSync(join(aqui, "public-sans-latin.woff2")).toString("base64");

const js = ["datos.js", "app.js", ...readdirSync(aqui).filter((f) => /^vistas-.*\.js$/.test(f)).sort(), "principal.js"].map(leer).join("\n");

// Iconos: todos los «#i-nombre» que se usan en el código.
const require = createRequire(join(raiz, "package.json"));
const dirIconos = join(dirname(require.resolve("lucide-react")), "..", "esm", "icons");
const disponibles = new Set(readdirSync(dirIconos).filter((f) => f.endsWith(".mjs")).map((f) => f.slice(0, -4)));
// Todo texto entre comillas que sea el nombre de un icono de Lucide (así entran también los del menú).
const usados = [...new Set([...js.matchAll(/"([a-z0-9-]+)"/g)].map((m) => m[1]))].filter((n) => disponibles.has(n));
const simbolos = [];
for (const n of [...new Set([...usados, "x"])].sort()) {
  let src = readFileSync(join(dirIconos, `${n}.mjs`), "utf8");
  // Algunos nombres son alias que reexportan otro icono.
  if (!src.includes("node: [")) src = readFileSync(join(dirIconos, src.match(/from '\.\/([^']+)'/)[1]), "utf8");
  // El archivo trae «node: [...]» como literal de JavaScript: se evalúa solo esa parte, sin importar el módulo.
  const inicio = src.indexOf("node: [") + 6;
  let prof = 0, fin = inicio;
  for (; fin < src.length; fin++) { if (src[fin] === "[") prof++; else if (src[fin] === "]" && --prof === 0) break; }
  const nodo = Function(`return ${src.slice(inicio, fin + 1)}`)();
  const partes = nodo.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== "key").map(([k, v]) => `${k}="${v}"`).join(" ")}/>`);
  simbolos.push(`<symbol id="i-${n}" viewBox="0 0 24 24">${partes.join("")}</symbol>`);
}

const css = leer("estilos.css").replace("__FUENTE__", fuente);
const html = `<!doctype html>
<html lang="es-CO">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Maqueta de los cuatro roles · rediseño UX</title>
<style>${css}</style>
</head>
<body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
<filter id="deuteranopia"><feColorMatrix type="matrix" values="0.367 0.861 -0.228 0 0  0.280 0.673 0.047 0 0  -0.012 0.043 0.969 0 0  0 0 0 1 0"/></filter>
${simbolos.join("\n")}
</defs></svg>
<div id="raiz"></div>
<div id="voz" class="voz" role="status" aria-live="polite"></div>
<noscript>Esta maqueta necesita JavaScript para cambiar de pantalla.</noscript>
<script>${js}</script>
</body>
</html>
`;
const salida = join(raiz, "maquetas", "rebuild", "rediseno-cuatro-roles.html");
writeFileSync(salida, html);
// El nombre viejo (fase 2) queda como redirección al nuevo, conservando la pantalla pedida en el hash.
writeFileSync(join(raiz, "maquetas", "rebuild", "rediseno-fase2-duena.html"), `<!doctype html>
<html lang="es-CO"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>La maqueta cambió de nombre</title>
<script>location.replace("rediseno-cuatro-roles.html" + location.hash)</script></head>
<body><p>La maqueta ahora se llama <a href="rediseno-cuatro-roles.html">rediseno-cuatro-roles.html</a> y tiene los cuatro roles.</p></body></html>
`);
console.log(`Escrito ${salida} (${(html.length / 1024).toFixed(0)} KB, ${simbolos.length} iconos)`);
