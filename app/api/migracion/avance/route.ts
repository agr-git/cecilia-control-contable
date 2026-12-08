// R42 · El avance de una carga al histórico: cuántos documentos hay guardados, con la sesión de quien pregunta (la
// seguridad por fila decide: quien no ve Migración de toda la empresa recibe cero). La pantalla lo pregunta cada
// segundo mientras «Cargar al histórico» trabaja, y lo compara con lo que había al empezar.
import { sesion } from "@/lib/sesion";

export async function GET(): Promise<Response> {
  const { cliente } = await sesion();
  const { count, error } = await cliente.from("historico_documentos").select("id", { count: "exact", head: true });
  return Response.json({ documentos: error ? null : (count ?? 0) }, { headers: { "cache-control": "no-store" } });
}
