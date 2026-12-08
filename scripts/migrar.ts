// Aplica las migraciones de supabase/migrations/ en orden de nombre, cada una en su transacción.
// Lleva la cuenta en la tabla `migraciones`: sobre una base vacía las aplica todas, y sobre una base
// al día no hace nada. Una migración aplicada no se edita: se agrega otra.
//   ENTORNO=pruebas pnpm migrar            aplica lo pendiente
//   ENTORNO=pruebas pnpm migrar --ensayo   aplica lo pendiente y lo deshace: sirve para revisar el SQL
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { abrirBase } from "./_base";
import { principal } from "./_arranque";

const CARPETA = path.join("supabase", "migrations");

class Ensayo extends Error {}

principal(async (entorno) => {
  const ensayo = process.argv.includes("--ensayo");
  const archivos = readdirSync(CARPETA)
    .filter((nombre) => nombre.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));

  const sql = abrirBase();
  try {
    await sql`
      create table if not exists public.migraciones (
        nombre text primary key,
        huella text not null,
        aplicada_en timestamptz not null default now()
      )`;
    await sql`alter table public.migraciones enable row level security`;
    await sql`revoke all on table public.migraciones from anon, authenticated`;

    const aplicadas = new Map(
      (await sql<{ nombre: string; huella: string }[]>`select nombre, huella from public.migraciones`).map((m) => [m.nombre, m.huella]),
    );

    let nuevas = 0;
    for (const nombre of archivos) {
      const contenido = readFileSync(path.join(CARPETA, nombre), "utf8");
      const huella = createHash("sha256").update(contenido).digest("hex");
      const anterior = aplicadas.get(nombre);
      if (anterior !== undefined) {
        if (anterior !== huella) {
          console.error(`migrar (${entorno}): ${nombre} cambió después de aplicarse. Una migración aplicada no se edita: se agrega otra.`);
          process.exitCode = 1;
          return;
        }
        continue;
      }
      try {
        await sql.begin(async (tx) => {
          await tx.unsafe(contenido);
          await tx`insert into public.migraciones (nombre, huella) values (${nombre}, ${huella})`;
          if (ensayo) throw new Ensayo();
        });
        console.log(`migrar (${entorno}): aplicada ${nombre}`);
      } catch (error) {
        if (error instanceof Ensayo) {
          console.log(`migrar (${entorno}): ensayo de ${nombre} sin errores; no se guardó nada`);
          // Las siguientes pueden depender de esta: el ensayo llega hasta la primera pendiente.
          return;
        }
        // El mensaje de Postgres habla del SQL de la migración, no de la conexión: se puede mostrar.
        const e = error as { code?: unknown; message?: unknown; position?: unknown };
        if (typeof e.code === "string" && /^[0-9A-Z]{5}$/.test(e.code) && typeof e.message === "string") {
          console.error(`migrar (${entorno}): ${nombre} falló con ${e.code}: ${e.message}${e.position ? ` (posición ${String(e.position)})` : ""}`);
          process.exitCode = 1;
          return;
        }
        throw error;
      }
      nuevas += 1;
    }
    console.log(
      nuevas === 0
        ? `migrar (${entorno}): al día, ${archivos.length} migraciones ya aplicadas`
        : `migrar (${entorno}): ${nuevas} aplicadas de ${archivos.length}`,
    );
  } finally {
    await sql.end({ timeout: 5 });
  }
});
