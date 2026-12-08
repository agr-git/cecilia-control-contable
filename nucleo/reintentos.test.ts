// Reintentos hacia World Office (B9): espera creciente y tope. Función pura: el reloj llega como dato.
import { describe, expect, it } from "vitest";
import { decidirReintento, esperaTrasFallos } from "./reintentos";

describe("reintentos con espera creciente y tope", () => {
  it("la espera se duplica con cada falla y tiene un techo", () => {
    expect(esperaTrasFallos(1, 30_000)).toBe(30_000);
    expect(esperaTrasFallos(2, 30_000)).toBe(60_000);
    expect(esperaTrasFallos(3, 30_000)).toBe(120_000);
    expect(esperaTrasFallos(30, 30_000)).toBe(3_600_000);
    expect(esperaTrasFallos(0, 30_000)).toBe(0);
  });

  it("antes de la espera no se consulta; después sí; al llegar al tope ya no se reintenta", () => {
    const base = { esperaBaseMs: 30_000, tope: 4 };
    expect(decidirReintento({ ...base, fallos: 1, ultimoFallo: "2026-10-20T10:00:00.000Z", ahora: "2026-10-20T10:00:10.000Z" })).toEqual({ accion: "esperar", hasta: "2026-10-20T10:00:30.000Z" });
    expect(decidirReintento({ ...base, fallos: 1, ultimoFallo: "2026-10-20T10:00:00.000Z", ahora: "2026-10-20T10:00:30.000Z" })).toEqual({ accion: "consultar" });
    expect(decidirReintento({ ...base, fallos: 3, ultimoFallo: "2026-10-20T10:00:00.000Z", ahora: "2026-10-20T10:01:00.000Z" })).toEqual({ accion: "esperar", hasta: "2026-10-20T10:02:00.000Z" });
    expect(decidirReintento({ ...base, fallos: 4, ultimoFallo: "2026-10-20T10:00:00.000Z", ahora: "2026-10-20T10:00:01.000Z" })).toEqual({ accion: "agotado" });
    expect(decidirReintento({ ...base, fallos: 0, ultimoFallo: null, ahora: "2026-10-20T10:00:00.000Z" })).toEqual({ accion: "consultar" });
  });

  it("sin espera (una persona oprime «verificar ahora») se consulta enseguida, pero el tope sigue valiendo", () => {
    expect(decidirReintento({ esperaBaseMs: 0, tope: 3, fallos: 2, ultimoFallo: "2026-10-20T10:00:00.000Z", ahora: "2026-10-20T10:00:00.000Z" })).toEqual({ accion: "consultar" });
    expect(decidirReintento({ esperaBaseMs: 0, tope: 3, fallos: 3, ultimoFallo: "2026-10-20T10:00:00.000Z", ahora: "2026-10-20T10:00:00.000Z" })).toEqual({ accion: "agotado" });
  });
});
