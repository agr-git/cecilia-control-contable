// R45 · `pnpm compilada [3002]`: la versión compilada de la aplicación (next build y next start), con el conector
// apuntando a su propio doble, como `pnpm dev:doble`, para medir la velocidad.
// Compila en una carpeta aparte, `.next-compilada` (NEXT_DIST_DIR; next.config.ts), para no chocar con el `.next` de
// `next dev` [S]. D122 pedía una copia de trabajo de git aparte; esa copia necesitaba las variables de esta, y pasar
// `.env.local` de una carpeta a otra quedó negado por el permiso. Así Next lee sus variables solo, como con `pnpm dev`:
// este guion no lee, no copia ni imprime ningún secreto. No compila con `next dev` corriendo en esta copia (lo revisa
// por el puerto 3001 y el 3005) ni con menos de 1000 MB libres (sale con 75). Ctrl+C (o SIGTERM) apaga el servidor y el
// buzón simulado, en el puerto de la aplicación más 1142 (4144 para el 3002).
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createConnection } from "node:net";
import { freemem } from "node:os";

const puerto = process.argv.slice(2).find((a) => /^\d{4,5}$/.test(a)) ?? "3002";
const libre = Math.round(freemem() / 1e6);
if (libre < 1000) {
  console.error(`compilada: ${libre} MB libres, menos de 1000: no se compila (D122).`);
  process.exit(75);
}

const ocupado = (p) =>
  new Promise((listo) => {
    const s = createConnection({ host: "127.0.0.1", port: p });
    s.once("connect", () => (s.destroy(), listo(true)));
    s.once("error", () => listo(false));
  });
for (const p of [3001, 3005, Number(puerto)]) {
  if (await ocupado(p)) {
    console.error(`compilada: el ${p} está ocupado; ${p === Number(puerto) ? "elige otro puerto" : "con `next dev` corriendo en esta copia no se compila"}.`);
    process.exit(1);
  }
}

const buzon = {
  BUZON_IMAP_HOST: "127.0.0.1",
  BUZON_IMAP_PUERTO: String(Number(puerto) + 1142),
  BUZON_IMAP_USUARIO: "recepcion@cecilia.test",
  BUZON_IMAP_CLAVE: `buzon-${randomUUID()}`,
  BUZON_IMAP_TLS: "no",
};
const entorno = { ...process.env, ...buzon, NEXT_DIST_DIR: ".next-compilada", WO_API_BASE_URL: `http://localhost:${puerto}/api/doble-wo`, MODELO_DE_LENGUAJE: process.env.MODELO_DE_LENGUAJE ?? "grabado", NEXT_TELEMETRY_DISABLED: "1" };

const inicio = Date.now();
const build = spawnSync("pnpm", ["exec", "next", "build"], { stdio: "inherit", env: entorno });
if (build.status !== 0) {
  console.error("compilada: falló next build");
  process.exit(build.status ?? 1);
}
console.log(`compilada: compilada en ${Math.round((Date.now() - inicio) / 1000)} s con ${libre} MB libres al empezar; sirviendo en el ${puerto}, buzón simulado en 127.0.0.1:${buzon.BUZON_IMAP_PUERTO}`);

const delBuzon = spawn("pnpm", ["exec", "tsx", "scripts/buzon-doble.ts"], { stdio: "inherit", env: entorno });
const hijo = spawn("pnpm", ["exec", "next", "start", "-p", puerto], { stdio: "inherit", env: { ...entorno, NODE_ENV: "production" } });
for (const senal of ["SIGINT", "SIGTERM"]) {
  process.on(senal, () => {
    delBuzon.kill(senal);
    hijo.kill(senal);
  });
}
hijo.on("exit", (codigo) => {
  delBuzon.kill("SIGTERM");
  process.exit(codigo ?? 0);
});
