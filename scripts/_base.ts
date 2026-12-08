// Conexión directa a Postgres para los scripts y las pruebas de integridad.
// Nunca imprime la cadena de conexión: los errores salen por su código (ver codigoDe en _arranque).
import postgres from "postgres";
import { exigirVariable } from "./_arranque";

export type Base = ReturnType<typeof abrirBase>;
export type Transaccion = postgres.TransactionSql;

export function abrirBase() {
  return postgres(exigirVariable("SUPABASE_DB_URL"), {
    max: 1,
    connect_timeout: 20,
    idle_timeout: 5,
    prepare: false, // sirve igual por conexión directa o por el agrupador en modo transacción
    onnotice: () => {},
  });
}
