// R46 · Lo que lee el marco de cada pantalla (app/(privado)/layout.tsx), en una sola vuelta a la base: el nombre de la
// sede del colaborador, el número de lo que le toca a la dueña, el aviso del enlace (D92) y los permisos. Antes iban
// uno detrás de otro (docs/velocidad.md, «Lo común: el marco»). Lee lo mismo que antes, con la sesión de la persona.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Permiso } from "@/nucleo/acceso";
import { cuantasDecisiones } from "@/nucleo/inicio";
import { leerTeTocaDeLaPeticion } from "./inicio";
import type { Perfil } from "./sesion";

export interface AvisoDelEnlace {
  enlace_id: string;
  usado_en: string;
  quien: string;
}

export interface LoDelMarco {
  nombreSede?: string;
  numero: number;
  aviso: AvisoDelEnlace | null;
  permisos: Permiso[];
}

export async function leerMarco(cliente: SupabaseClient, perfil: Perfil, vista: boolean, permisos: () => Promise<Permiso[]>): Promise<LoDelMarco> {
  const [sede, numero, aviso, lista] = await Promise.all([
    // La sede del colaborador va en su bloque y en el título de su sección del menú («En Cable»).
    perfil.rol === "colaborador" && perfil.sede_id ? Promise.resolve(cliente.from("sedes").select("nombre").eq("id", perfil.sede_id).maybeSingle()).then(({ data }) => data, () => null) : Promise.resolve(null),
    // R16: el número de lo que le toca a la dueña, junto a «Inicio» (fuera de la vista como otra persona).
    perfil.rol === "dueno" && !vista ? leerTeTocaDeLaPeticion(cliente).then((filas) => cuantasDecisiones(filas), () => 0) : Promise.resolve(0),
    // D92: si su contraseña se cambió con un enlace que copió la dueña, se le dice en este ingreso (una vez).
    vista ? Promise.resolve(null) : Promise.resolve(cliente.rpc("mi_aviso_de_enlace")).then(({ data }) => ((data ?? []) as AvisoDelEnlace[])[0] ?? null, () => null),
    permisos(),
  ]);
  const nombreSede = sede && (sede as { nombre?: unknown }).nombre ? String((sede as { nombre: unknown }).nombre) : undefined;
  return { ...(nombreSede ? { nombreSede } : {}), numero, aviso, permisos: lista };
}
