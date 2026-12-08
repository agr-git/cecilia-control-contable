// Servidor doble de World Office, montado en /api/doble-wo. Lleva su propio token (WO_API_TOKEN) y no pasa
// por la sesión de la aplicación (proxy.ts lo excluye). Todo su comportamiento está en _doble/servidor.ts:
// desde R1 atiende GET, POST y PUT, como las rutas de la especificación real.
import { almacenDeSupabase } from "../_doble/almacen-supabase";
import { atender } from "../_doble/servidor";

const almacen = almacenDeSupabase();

async function manejar(peticion: Request): Promise<Response> {
  try {
    return await atender(peticion, almacen, process.env.WO_API_TOKEN);
  } catch {
    // Una falla del propio doble (por ejemplo, su base no responde) sale como error del servidor, sin detalles.
    return Response.json({ status: "INTERNAL_SERVER_ERROR", userMessage: "El servidor doble falló.", developerMessage: null, errorCode: "ERROR_INTERNO", moreInfo: null, data: null }, { status: 500 });
  }
}

export const GET = manejar;
export const POST = manejar;
export const PUT = manejar;
