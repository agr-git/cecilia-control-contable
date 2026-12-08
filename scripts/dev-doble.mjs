// Levanta la aplicación en un puerto fijo y apunta el conector de World Office al servidor doble de esa
// misma aplicación: WO_API_BASE_URL = http://localhost:<puerto>/api/doble-wo, solo para este proceso.
//   pnpm dev:doble          puerto 3001
//   pnpm dev:doble 3005     otro puerto
// Sirve cuando `pnpm dev` no queda en el puerto que dice .env.local (en el servidor de desarrollo el 3000 es de otro proyecto):
// sin esto, el conector le hablaría a otra aplicación. No lee ni cambia .env.local, y no imprime ningún valor suyo.
// R4: levanta también el buzón de recepción simulado (scripts/buzon-doble.ts) en 127.0.0.1, en el puerto de la
// aplicación más 1142 (4143 para el 3001), con una clave de un solo uso, y apunta BUZON_IMAP_* de la aplicación a él.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";

const puerto = process.argv[2] ?? "3001";
if (!/^\d{4,5}$/.test(puerto)) {
  console.error("dev:doble: el puerto debe ser un número, por ejemplo: pnpm dev:doble 3001");
  process.exit(1);
}

const buzon = {
  BUZON_IMAP_HOST: "127.0.0.1",
  BUZON_IMAP_PUERTO: String(Number(puerto) + 1142),
  BUZON_IMAP_USUARIO: "recepcion@cecilia.test",
  BUZON_IMAP_CLAVE: `buzon-${randomUUID()}`,
  BUZON_IMAP_TLS: "no",
};

console.log(`dev:doble: aplicación y servidor doble en el puerto ${puerto}; el conector apunta a este mismo proceso; buzón simulado en 127.0.0.1:${buzon.BUZON_IMAP_PUERTO}; modelo de lenguaje: ${process.env.MODELO_DE_LENGUAJE ?? "grabado"}`);
const delBuzon = spawn("pnpm", ["exec", "tsx", "scripts/buzon-doble.ts"], { stdio: "inherit", env: { ...process.env, ...buzon } });
const hijo = spawn("pnpm", ["exec", "next", "dev", "-p", puerto], {
  stdio: "inherit",
  // El modelo de lenguaje va en «grabado» (lib/modelo.ts): respuestas fijas, sin llamar a nadie, para que los
  // recorridos den siempre lo mismo y no gasten. Para probar con el modelo real: MODELO_DE_LENGUAJE=real pnpm dev:doble
  env: { ...process.env, ...buzon, WO_API_BASE_URL: `http://localhost:${puerto}/api/doble-wo`, MODELO_DE_LENGUAJE: process.env.MODELO_DE_LENGUAJE ?? "grabado" },
});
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
