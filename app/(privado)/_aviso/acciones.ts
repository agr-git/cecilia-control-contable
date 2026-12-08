"use server";

// D92 · «Entendido» en el aviso del enlace de la dueña: la base lo marca como visto (solo el de la persona que mira)
// y lo anota en la bitácora (aviso_de_enlace_visto, migración 118). Vuelve a la misma pantalla, ya sin el aviso.
import { revalidatePath } from "next/cache";
import { sesion } from "@/lib/sesion";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function avisoDelEnlaceVisto(formulario: FormData): Promise<void> {
  const enlace = formulario.get("enlace");
  if (typeof enlace !== "string" || !ES_UUID.test(enlace)) return;
  const { cliente } = await sesion();
  await cliente.rpc("aviso_de_enlace_visto", { p_enlace: enlace });
  revalidatePath("/", "layout");
}
