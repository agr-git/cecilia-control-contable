// R16 (revisión con impeccable audit): si la lectura de lo aprobado solo falla, la pantalla no puede decir «Nada».
// `aprobadoSolo` dice si leyó (`leido`), con un cliente falso que no toca la base.
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { aprobadoSolo } from "@/lib/politicas";

function clienteFalso(respuesta: { data: unknown; error: unknown }): SupabaseClient {
  const consulta: Record<string, unknown> = {};
  for (const metodo of ["select", "eq", "not", "limit", "gte", "in", "order"]) consulta[metodo] = () => consulta;
  consulta.then = (resolver: (r: unknown) => unknown) => Promise.resolve(respuesta).then(resolver);
  return { from: () => consulta } as unknown as SupabaseClient;
}

describe("aprobadoSolo dice si pudo leer (R16)", () => {
  it("con un error de la base, no se presenta como cero", async () => {
    const r = await aprobadoSolo(clienteFalso({ data: null, error: { message: "57014" } }), "2026-10");
    expect(r.leido).toBe(false);
  });

  it("sin documentos aprobados solos, leyó y son cero", async () => {
    const r = await aprobadoSolo(clienteFalso({ data: [], error: null }), "2026-10");
    expect(r).toEqual({ leido: true, documentos: 0, centavos: "0", politicas: [] });
  });
});
