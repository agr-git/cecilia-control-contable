// R41.5 · La lectura sola del buzón de recepción, para el trabajo programado (lib/buzon/diaria.ts). No pasa por la
// sesión de la aplicación (proxy.ts la excluye): la protege el secreto CRON_SECRET. Se puede repetir sin efecto.
import { atenderLecturaDiaria } from "@/lib/buzon/diaria";
import { clienteDeServicio } from "@/lib/supabase/servidor";

// Sin `export const dynamic`: con cacheComponents (next.config.ts) `next build` no la admite (#69). La ruta es dinámica
// igual, porque lee la cabecera Authorization de cada petición.

async function manejar(peticion: Request): Promise<Response> {
  try {
    return await atenderLecturaDiaria(peticion, clienteDeServicio);
  } catch {
    return Response.json({ ok: false, mensaje: "La lectura del buzón falló." }, { status: 500 });
  }
}

export const GET = manejar;
export const POST = manejar;
