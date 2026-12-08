// Clientes de Supabase para el servidor. Ninguno llega al navegador.
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { ENCABEZADO_DE_VISTA } from "../vista";

function exigir(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta ${nombre} en .env.local (ver .env.example)`);
  return valor;
}

// Cliente con la sesión de quien navega: llave pública más su cookie. Todo lo que lee o escribe pasa por
// la seguridad por fila de la base.
// `verComo`: la dueña mira con los permisos de esa persona. La base atiende el encabezado solo si la sesión es
// de una dueña, y con él no deja escribir nada (lib/vista.ts).
export async function clienteDeSesion(verComo?: string): Promise<SupabaseClient> {
  // La sesión depende de la petición y del reloj (vencimiento del token): nada de esto se prerenderiza.
  await connection();
  const almacen = await cookies();
  return createServerClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    ...(verComo ? { global: { headers: { [ENCABEZADO_DE_VISTA]: verComo } } } : {}),
    cookies: {
      getAll: () => almacen.getAll(),
      setAll: (lista) => {
        try {
          for (const { name, value, options } of lista) almacen.set(name, value, options);
        } catch {
          // Desde un componente del servidor no se pueden escribir cookies: la sesión la refresca proxy.ts.
        }
      },
    },
  });
}

// Cliente con la llave de servicio. Se salta la seguridad por fila: lo usan el alta de usuarios, para crear la cuenta
// en Auth (app/(privado)/accesos/acciones.ts), y la lectura sola del buzón (R41.5, app/api/buzon/diaria/route.ts),
// que filtra la empresa a mano.
export function clienteDeServicio(): SupabaseClient {
  return createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
