// R42 · Carga una exportación del escritorio al histórico de la empresa sembrada, por el mismo camino que «Cargar al
// histórico» en /migracion (lib/historico.ts: lectura con el contrato de R23 y lotes con historico_guardar_lote), con la
// llave de servicio y a nombre del contador. Sirve para medir la carga sin navegador:
//   ENTORNO=pruebas pnpm medir -- pnpm historico            carga public/ejemplos/historico-movimiento.csv
//   ENTORNO=pruebas pnpm historico <archivo.csv>           carga otro archivo de movimiento
//   ENTORNO=pruebas pnpm historico --vaciar                antes de cargar, borra el histórico de la empresa sembrada
// Cargar dos veces no repite documentos. Nunca imprime un valor de .env.local.
import { readFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { cargarExportacion } from "../lib/historico";
import { generarMes } from "../simulador/index";
import { abrirBase } from "./_base";
import { ErrorDeConfiguracion, exigirVariable, principal } from "./_arranque";

principal(async (entorno) => {
  const archivo = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? path.join("public", "ejemplos", "historico-movimiento.csv");
  const mes = generarMes();
  const contador = mes.usuarios.find((u) => u.rol === "contador");
  if (!contador) throw new ErrorDeConfiguracion("historico: la siembra no tiene contador");
  if (process.argv.includes("--vaciar")) {
    const sql = abrirBase();
    try {
      await sql`delete from historico_documentos where empresa_id = ${mes.empresaId}`;
      await sql`delete from historico_terceros where empresa_id = ${mes.empresaId}`;
      await sql`delete from fuentes where empresa_id = ${mes.empresaId} and modulo = 'migracion' and tipo = 'historico_movimiento'`;
    } finally {
      await sql.end({ timeout: 5 });
    }
    console.log(`historico (${entorno}): histórico de la empresa sembrada vaciado`);
  }
  const cliente = createClient(exigirVariable("NEXT_PUBLIC_SUPABASE_URL"), exigirVariable("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  const inicio = Date.now();
  const r = await cargarExportacion(cliente, { id: contador.id, empresa_id: mes.empresaId }, { tipo: "historico_movimiento", nombre: path.basename(archivo), contenido: readFileSync(archivo, "utf8") }, (a) => {
    console.log(`historico (${entorno}): lote ${a.lote} de ${a.lotes}, ${a.guardados} de ${a.total} documentos`);
  });
  if (!r.ok) throw new ErrorDeConfiguracion(`historico: ${r.mensaje}`);
  console.log(`historico (${entorno}): ${r.resumen} ${r.nuevos} nuevos, ${r.yaEstaban} ya estaban, en ${((Date.now() - inicio) / 1000).toFixed(1)} s`);
});
