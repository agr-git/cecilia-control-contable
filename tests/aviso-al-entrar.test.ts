// D92 (Alejo, 24/11/2026): cada ingreso le pide a la base que encienda el aviso del enlace de la dueña
// (aviso_de_enlace_al_entrar, migración 118). Con contraseña, p_por_enlace = false; con el enlace, true (así el enlace
// recién usado no se avisa en el mismo ingreso que lo usó). Clientes de mentira: sin red y sin base.
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { aceptarEnlace, ingresarConContrasena } from "../lib/ingreso";

type Llamada = { fn: string; args: unknown };

function consulta(datos: unknown): unknown {
  const c: Record<string, unknown> = {};
  for (const m of ["select", "eq", "gte", "is", "in", "order", "limit"]) c[m] = () => c;
  c.maybeSingle = async () => ({ data: datos, error: null });
  c.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
  return c;
}

function clientes(fila?: unknown): { sesion: SupabaseClient; servicio: SupabaseClient; llamadas: Llamada[] } {
  const llamadas: Llamada[] = [];
  const rpc = async (fn: string, args: unknown) => {
    llamadas.push({ fn, args });
    if (fn === "mi_perfil") return { data: { rol: "contador", activo: true }, error: null };
    if (fn === "enlace_usar") return { data: [{ perfil_id: "p-1" }], error: null };
    return { data: [], error: null };
  };
  const auth = { signInWithPassword: async () => ({ error: null }), signOut: async () => ({ error: null }), admin: { updateUserById: async () => ({ error: null }) } };
  const sesion = { rpc, auth, from: () => consulta(null) } as unknown as SupabaseClient;
  const servicio = { rpc, auth, from: () => consulta(fila ?? null) } as unknown as SupabaseClient;
  return { sesion, servicio, llamadas };
}

describe("D92 · el ingreso enciende el aviso del enlace de la dueña", () => {
  it("con contraseña: p_por_enlace = false", async () => {
    const { sesion, servicio, llamadas } = clientes();
    const r = await ingresarConContrasena({ correo: "contador@cecilia.test", contrasena: "una-clave-larga" }, { sesion, servicio });
    expect(r.tipo).toBe("ok");
    expect(llamadas.filter((l) => l.fn === "aviso_de_enlace_al_entrar")).toEqual([{ fn: "aviso_de_enlace_al_entrar", args: { p_por_enlace: false } }]);
  });

  it("con el enlace: p_por_enlace = true", async () => {
    const fila = { tipo: "contrasena", vence_en: new Date(Date.now() + 3_600_000).toISOString(), usado_en: null, eliminado_en: null, reemplazado_por: null, perfil: { nombre: "Hernán", correo: "contador@cecilia.test", rol: "contador", activo: true, sede: null, empresa: { nombre: "E" } }, autor: { nombre: "Patricia" } };
    const { sesion, servicio, llamadas } = clientes(fila);
    const r = await aceptarEnlace({ enlace: "a".repeat(43), contrasena: "una-clave-larga", aviso: false }, { sesion, servicio });
    expect(r.tipo).toBe("ok");
    expect(llamadas.filter((l) => l.fn === "aviso_de_enlace_al_entrar")).toEqual([{ fn: "aviso_de_enlace_al_entrar", args: { p_por_enlace: true } }]);
  });
});
