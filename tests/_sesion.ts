// R11: lo que comparten las pruebas del rediseño que hablan con la base de pruebas. Cada persona inicia sesión con
// la llave pública, como el navegador: todo pasa por la seguridad por fila. La llave de servicio solo para crear y
// borrar cuentas de Auth. Nunca imprime un valor de .env.local.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ENCABEZADO_DE_VISTA } from "../lib/vista";
import { generarMes } from "../simulador/index";

export const MES = generarMes();
export const EMPRESA = MES.empresaId;

export const exigir = (nombre: string): string => {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta ${nombre} en .env.local`);
  return valor;
};

// Las seis personas sembradas, por su clave del simulador.
export const PERSONAS = {
  duena: "cecilia@cecilia.test",
  contador: "contador@cecilia.test",
  auxiliar: "auxiliar@cecilia.test",
  centro: "centro@cecilia.test",
  cable: "cable@cecilia.test",
  circunvalar: "circunvalar@cecilia.test",
} as const;
export type Clave = keyof typeof PERSONAS;

export const idDe = (clave: Clave): string => {
  const u = MES.usuarios.find((x) => x.correo === PERSONAS[clave]);
  if (!u) throw new Error(`No está ${clave}`);
  return u.id;
};
export const sedeDe = (nombre: "Centro" | "Cable" | "Circunvalar"): string => String(MES.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");

// Una sesión por persona (y por vista) en cada archivo de prueba: Supabase limita los inicios de sesión por minuto.
const sesiones = new Map<string, Promise<SupabaseClient>>();

export function entrar(clave: Clave, verComo?: string): Promise<SupabaseClient> {
  const llave = `${clave}:${verComo ?? ""}`;
  const guardada = sesiones.get(llave);
  if (guardada) return guardada;
  const nueva = entrarSinGuardar(clave, verComo);
  sesiones.set(llave, nueva);
  nueva.catch(() => sesiones.delete(llave));
  return nueva;
}

async function entrarSinGuardar(clave: Clave, verComo?: string): Promise<SupabaseClient> {
  const cliente = createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(verComo ? { global: { headers: { [ENCABEZADO_DE_VISTA]: verComo } } } : {}),
  });
  const { error } = await cliente.auth.signInWithPassword({ email: PERSONAS[clave], password: exigir("DEMO_PASSWORD") });
  if (error) throw new Error(`No se pudo iniciar sesión como ${clave} (${error.code ?? String(error.status)})`);
  return cliente;
}

export async function entrarComo(correo: string): Promise<SupabaseClient> {
  const cliente = createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("NEXT_PUBLIC_SUPABASE_ANON_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await cliente.auth.signInWithPassword({ email: correo, password: exigir("DEMO_PASSWORD") });
  if (error) throw new Error(`No se pudo iniciar sesión como ${correo} (${error.code ?? String(error.status)})`);
  return cliente;
}

export const servicio = (): SupabaseClient =>
  createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });

export const publico = (): SupabaseClient =>
  createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("NEXT_PUBLIC_SUPABASE_ANON_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });

// Llama una función de la base y devuelve su código de error de Postgres (o null si pasó).
export async function codigoDe(cliente: SupabaseClient, funcion: string, argumentos: Record<string, unknown> = {}): Promise<string | null> {
  const { error } = await cliente.rpc(funcion, argumentos);
  return error ? (error.code ?? "sin_codigo") : null;
}

export async function rpc<T>(cliente: SupabaseClient, funcion: string, argumentos: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await cliente.rpc(funcion, argumentos);
  if (error) throw new Error(`${funcion}: ${error.code ?? ""} ${error.message}`);
  return data as T;
}
