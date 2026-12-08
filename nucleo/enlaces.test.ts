// R11 · N2 y N3: el estado de una persona y su último ingreso, en palabras (arquitectura-de-datos.md, sección 3).
// Con el reloj como parámetro: sin base y sin reloj.
import { describe, expect, it } from "vitest";
import { enlaceVivo, estadoDePersona, HORAS_DE_VIGENCIA, ultimoIngresoEnPalabras, type EnlaceDePersona } from "./enlaces";

const AHORA = "2026-11-10T15:00:00Z"; // 10 de noviembre, 10 a. m. en Bogotá
const invitacion = (extra: Partial<EnlaceDePersona> = {}): EnlaceDePersona => ({
  tipo: "invitacion", creadoEn: "2026-11-10T14:00:00Z", venceEn: "2026-11-11T14:00:00Z", usadoEn: null, eliminadoEn: null, reemplazadoPor: null, ...extra,
});

describe("el estado de una persona", () => {
  it("el enlace dura 24 horas", () => {
    expect(HORAS_DE_VIGENCIA).toBe(24);
  });

  it("activa, sin invitación por usar: «Activo»", () => {
    expect(estadoDePersona({ activo: true, enlaces: [] }, AHORA)).toEqual({ estado: "Activo" });
    expect(estadoDePersona({ activo: true, enlaces: [invitacion({ usadoEn: "2026-11-10T14:30:00Z" })] }, AHORA)).toEqual({ estado: "Activo" });
  });

  it("invitada y sin usar el enlace, antes de que venza: «Invitación pendiente», con su vencimiento", () => {
    expect(estadoDePersona({ activo: true, enlaces: [invitacion()] }, AHORA)).toEqual({ estado: "Invitación pendiente", venceEn: "2026-11-11T14:00:00Z" });
  });

  it("invitada y vencida sin usar: «Invitación vencida»", () => {
    const vencida = invitacion({ creadoEn: "2026-11-05T14:00:00Z", venceEn: "2026-11-06T14:00:00Z" });
    expect(estadoDePersona({ activo: true, enlaces: [vencida] }, AHORA)).toEqual({ estado: "Invitación vencida", vencioEn: "2026-11-06T14:00:00Z" });
  });

  it("una invitación eliminada o sin acceso: «Sin acceso»", () => {
    expect(estadoDePersona({ activo: false, enlaces: [invitacion({ eliminadoEn: "2026-11-10T14:10:00Z" })] }, AHORA)).toEqual({ estado: "Sin acceso" });
    expect(estadoDePersona({ activo: false, enlaces: [] }, AHORA)).toEqual({ estado: "Sin acceso" });
  });

  it("el enlace de contraseña no cambia el estado de una persona activa", () => {
    const contrasena = invitacion({ tipo: "contrasena" });
    expect(estadoDePersona({ activo: true, enlaces: [contrasena] }, AHORA)).toEqual({ estado: "Activo" });
  });

  it("un enlace reemplazado no cuenta: rige el nuevo", () => {
    const viejo = invitacion({ creadoEn: "2026-11-05T14:00:00Z", venceEn: "2026-11-06T14:00:00Z", reemplazadoPor: "otro" });
    const nuevo = invitacion();
    expect(estadoDePersona({ activo: true, enlaces: [viejo, nuevo] }, AHORA).estado).toBe("Invitación pendiente");
  });

  it("un enlace sirve si no venció, no se usó, no se eliminó y no fue reemplazado", () => {
    expect(enlaceVivo(invitacion(), AHORA)).toBe(true);
    expect(enlaceVivo(invitacion({ venceEn: AHORA }), AHORA)).toBe(false);
    expect(enlaceVivo(invitacion({ usadoEn: AHORA }), AHORA)).toBe(false);
    expect(enlaceVivo(invitacion({ eliminadoEn: AHORA }), AHORA)).toBe(false);
    expect(enlaceVivo(invitacion({ reemplazadoPor: "x" }), AHORA)).toBe(false);
  });
});

describe("el último ingreso, sin hora", () => {
  it("«Nunca ha ingresado» si no hay fecha", () => {
    expect(ultimoIngresoEnPalabras(null, "2026-11-10")).toBe("Nunca ha ingresado");
  });
  it("«Hoy» y «Ayer»", () => {
    expect(ultimoIngresoEnPalabras("2026-11-10", "2026-11-10")).toBe("Hoy");
    expect(ultimoIngresoEnPalabras("2026-11-09", "2026-11-10")).toBe("Ayer");
  });
  it("el día y el mes, y el año si es otro", () => {
    expect(ultimoIngresoEnPalabras("2026-11-02", "2026-11-10")).toBe("2 de noviembre");
    expect(ultimoIngresoEnPalabras("2025-12-31", "2026-01-02")).toBe("31 de diciembre de 2025");
    expect(ultimoIngresoEnPalabras("2025-12-31", "2026-01-01")).toBe("Ayer");
  });
  it("nunca escribe una hora", () => {
    expect(ultimoIngresoEnPalabras("2026-10-01", "2026-11-10")).not.toMatch(/\d:\d|a\. m\.|p\. m\./);
  });
});

describe("el estado que da la base (R15)", () => {
  it("se lee igual que el calculado aquí; lo que no se reconoce queda «Sin acceso»", async () => {
    const { estadoDePersonaDeLaBase } = await import("./enlaces");
    expect(estadoDePersonaDeLaBase("Activo", null)).toEqual({ estado: "Activo" });
    expect(estadoDePersonaDeLaBase("Invitación pendiente", "2026-11-11T14:00:00Z")).toEqual({ estado: "Invitación pendiente", venceEn: "2026-11-11T14:00:00Z" });
    expect(estadoDePersonaDeLaBase("Invitación vencida", "2026-11-06T14:00:00Z")).toEqual({ estado: "Invitación vencida", vencioEn: "2026-11-06T14:00:00Z" });
    expect(estadoDePersonaDeLaBase("Sin acceso", null)).toEqual({ estado: "Sin acceso" });
    expect(estadoDePersonaDeLaBase("otra cosa", null)).toEqual({ estado: "Sin acceso" });
  });
});
