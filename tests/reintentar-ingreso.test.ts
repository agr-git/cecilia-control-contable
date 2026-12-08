// R16: el ingreso del demo reintenta ante una respuesta pasajera de Supabase (5xx o sin estado),
// porque justo después de la siembra el servicio de autenticación agota su conexión a la base (504).
import { describe, expect, it } from "vitest";
import { conReintentos, esFallaPasajera } from "../scripts/_reintentar";

describe("conReintentos", () => {
  it("devuelve el primer resultado sin falla y no espera", async () => {
    const esperas: number[] = [];
    const r = await conReintentos(async () => ({ error: null, valor: 1 }), { esperasMs: [10, 20], dormir: async (ms) => void esperas.push(ms) });
    expect(r.valor).toBe(1);
    expect(esperas).toEqual([]);
  });
  it("reintenta las fallas pasajeras con las esperas dadas y devuelve el que sale bien", async () => {
    const esperas: number[] = [];
    let n = 0;
    const r = await conReintentos(async () => (++n < 3 ? { error: { status: 504 } } : { error: null }), { esperasMs: [10, 20, 30], dormir: async (ms) => void esperas.push(ms) });
    expect(r.error).toBeNull();
    expect(n).toBe(3);
    expect(esperas).toEqual([10, 20]);
  });
  it("no reintenta una falla que no es pasajera (contraseña mala)", async () => {
    let n = 0;
    const r = await conReintentos(async () => (n++, { error: { status: 400, code: "invalid_credentials" } }), { esperasMs: [10], dormir: async () => {} });
    expect(n).toBe(1);
    expect(r.error?.status).toBe(400);
  });
  it("se rinde al acabar las esperas y devuelve la última falla", async () => {
    let n = 0;
    const r = await conReintentos(async () => (n++, { error: { status: 503 } }), { esperasMs: [1, 2], dormir: async () => {} });
    expect(n).toBe(3);
    expect(r.error?.status).toBe(503);
  });
});

describe("esFallaPasajera", () => {
  it("5xx, 0 y sin estado son pasajeras; 4xx no", () => {
    expect(esFallaPasajera({ status: 504 })).toBe(true);
    expect(esFallaPasajera({ status: 500 })).toBe(true);
    expect(esFallaPasajera({ status: 0 })).toBe(true);
    expect(esFallaPasajera({})).toBe(true);
    expect(esFallaPasajera({ status: 429 })).toBe(true);
    expect(esFallaPasajera({ status: 400 })).toBe(false);
    expect(esFallaPasajera({ status: 401 })).toBe(false);
  });
});
