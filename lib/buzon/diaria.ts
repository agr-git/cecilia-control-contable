// R41.5 · La lectura sola del buzón, la que llama el trabajo programado (D157: un cron de Vercel a las 6:00 a. m. de
// Bogotá, 11:00 UTC [S]; lo activa Alejo). La ruta /api/buzon/diaria exige el secreto del entorno CRON_SECRET en
// «Authorization: Bearer …», que es como lo manda Vercel. Sin el secreto configurado, o con otro, responde «no
// autorizado» y no lee nada. Con él, lee con la llave de servicio (docs/tecnico.md, «los trabajos programados»).
import { createHash, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { leerElBuzonSolo, resumenDelBuzon } from "./leer";

export function autorizado(encabezado: string | null, secreto: string | undefined): boolean {
  if (!secreto || secreto.length < 16 || !encabezado) return false;
  const pedido = /^Bearer\s+(.+)$/i.exec(encabezado.trim())?.[1] ?? "";
  // Se comparan las huellas: mismo largo y sin atajos por el tiempo que tarda.
  const a = createHash("sha256").update(pedido, "utf8").digest();
  const b = createHash("sha256").update(secreto, "utf8").digest();
  return timingSafeEqual(a, b);
}

export async function atenderLecturaDiaria(peticion: Request, servicio: () => SupabaseClient, variables: Record<string, string | undefined> = process.env): Promise<Response> {
  if (!autorizado(peticion.headers.get("authorization"), variables.CRON_SECRET)) {
    return Response.json({ ok: false, mensaje: "No autorizado." }, { status: 401 });
  }
  const r = await leerElBuzonSolo(servicio(), { variables });
  if (!r.ok) return Response.json({ ok: false, mensaje: r.mensaje }, { status: 500 });
  return Response.json({ ok: true, mensaje: r.sinBuzon ? r.mensaje : resumenDelBuzon(r) });
}
