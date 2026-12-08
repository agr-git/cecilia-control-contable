// Lo que comparten las pruebas con base desde R2: las compras ya no se cargan, se leen del doble de World Office.
// El conector es el real; su `fetch` entrega la petición al manejador del doble en este mismo proceso, sobre su
// esquema en la base de pruebas. Para una compra nueva (otra factura del mismo proveedor) se agrega al doble, como
// si World Office la hubiera causado desde la DIAN.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { almacenDeSupabase } from "../app/api/doble-wo/_doble/almacen-supabase";
import { atender } from "../app/api/doble-wo/_doble/servidor";
import { crearConector, type Conector } from "../conector-wo/cliente";
import { leerComprasDeWo } from "../lib/compras-wo";
import type { Modelo } from "../lib/modelo";
import { procesarModulo, type ResultadoDeProcesar } from "../lib/procesar";

export function conectorAlDoble(): Conector {
  const token = `prueba-${randomUUID()}`;
  const almacen = almacenDeSupabase();
  return crearConector({
    variables: { WO_API_BASE_URL: "http://doble.test/api/doble-wo", WO_API_TOKEN: token },
    tiempoMs: 20_000,
    registrar: () => {},
    fetch: async (entrada, init) => atender(new Request(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.toString() : entrada.url, init), almacen, token),
  });
}

// Lee de World Office las compras de octubre y procesa compras, como «Leer de World Office y procesar».
export async function leerYProcesarCompras(cliente: SupabaseClient, filtro: { sede?: string } = {}, opciones: { modelo?: Modelo | null } = {}): Promise<ResultadoDeProcesar> {
  const lectura = await leerComprasDeWo(cliente, conectorAlDoble(), "2026-10");
  if (!lectura.ok) return { ok: false, mensaje: lectura.mensaje };
  return procesarModulo(cliente, "compras", filtro, opciones);
}

// R29: causarEnElDoble vive en scripts/_demo-paso.ts, que comparte con `pnpm demo:paso 3b`.
export { causarEnElDoble } from "../scripts/_demo-paso";
