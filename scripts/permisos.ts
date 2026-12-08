// Prueba de permisos por rol contra la base: ENTORNO=pruebas pnpm permisos
// Corre tests/permisos.test.ts, que inicia sesión como cada usuario sembrado con la llave pública.
// Como todo lo que escribe en la base, falla sin ENTORNO=pruebas.
import { spawnSync } from "node:child_process";
import { principal } from "./_arranque";

principal((entorno) => {
  console.log(`permisos (${entorno}): prueba de permisos por rol, con la llave pública`);
  const corrida = spawnSync("pnpm", ["vitest", "run", "tests/permisos.test.ts"], { stdio: "inherit", env: process.env });
  process.exitCode = corrida.status ?? 1;
});
