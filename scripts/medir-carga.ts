// Lo que cuesta a la base de pruebas un comando: ENTORNO=pruebas pnpm medir -- pnpm demo
// Toma una medida de solo lectura (transacciones, WAL, archivos temporales y llamadas de pg_stat_statements), corre
// el comando, toma otra y escribe la diferencia. Sin comando, imprime la medida de ahora. Nunca imprime un valor de
// .env.local. Encargo del 24/11/2026 (D93).
import { spawnSync } from "node:child_process";
import { abrirBase } from "./_base";
import { principal } from "./_arranque";
import { describirCarga, diferenciaDeCarga, tomarMedida } from "./_carga";

principal(async (entorno) => {
  const separador = process.argv.indexOf("--");
  const comando = separador >= 0 ? process.argv.slice(separador + 1) : process.argv.slice(2);
  const sql = abrirBase();
  try {
    const antes = await tomarMedida(sql);
    if (comando.length === 0) {
      console.log(`medir (${entorno}): ${JSON.stringify(antes)}`);
      return;
    }
    await sql.end({ timeout: 5 });
    const [programa, ...argumentos] = comando as [string, ...string[]];
    const corrida = spawnSync(programa, argumentos, { stdio: "inherit", env: { ...process.env, ENTORNO: entorno } });
    // Las estadísticas de los otros procesos se publican con un poco de retraso.
    await new Promise((r) => setTimeout(r, 1_500));
    const despues = await tomarMedida(abrirDeNuevo());
    console.log(`medir (${entorno}): «${comando.join(" ")}» terminó con código ${corrida.status ?? "sin código"}`);
    for (const linea of describirCarga(diferenciaDeCarga(antes, despues))) console.log(linea);
    console.log("  (la base es compartida: lo que otros hicieron en el mismo rato también cuenta)");
    if (corrida.status !== 0) process.exitCode = corrida.status ?? 1;
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
    await otra?.end({ timeout: 5 }).catch(() => {});
  }
});

let otra: ReturnType<typeof abrirBase> | undefined;
function abrirDeNuevo() {
  otra = abrirBase();
  return otra;
}
