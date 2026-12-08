// D155 (A) · La proyección del cupo de World Office en /salida, la misma para todos los roles que la ven: la cuenta la
// base (cupo_por_salir, migración 145) por sede, sin devolver filas, con las reglas de nucleo/cupo.ts. Así la auxiliar,
// que no lee la nómina, ve el número de la empresa (#53).
import type { SupabaseClient } from "@supabase/supabase-js";
import { proyeccionDeConteos, type Proyeccion } from "../nucleo/cupo";

interface FilaDeCupo { sede_id: string; por_enviar: number; en_revision: number; por_digitar: number; gasta: number }

export async function leerProyeccionDelCupo(cliente: SupabaseClient, sedes: readonly { id: string; nombre: string }[], usados: number, limite: number): Promise<Proyeccion | null> {
  const { data, error } = await cliente.rpc("cupo_por_salir");
  if (error) return null;
  const filas = (data ?? []) as FilaDeCupo[];
  return proyeccionDeConteos(
    filas.map((f) => ({ sede_id: String(f.sede_id), porEnviar: Number(f.por_enviar), enRevision: Number(f.en_revision), porDigitar: Number(f.por_digitar), gasta: Number(f.gasta) })),
    sedes, usados, limite,
  );
}
