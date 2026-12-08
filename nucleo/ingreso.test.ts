// R11 · N4: el bloqueo por intentos (arquitectura-de-datos.md, sección 3). Casos dorados, sin base y sin reloj.
import { describe, expect, it } from "vitest";
import { bloqueadoHasta, cuentaDeCorreo, INTENTOS_PARA_BLOQUEAR, MINUTOS_DE_BLOQUEO, type Intento } from "./ingreso";

const a = (minuto: number, exito = false): Intento => ({ exito, en: new Date(Date.UTC(2026, 10, 10, 15, minuto)).toISOString() });
const ahora = (minuto: number): string => new Date(Date.UTC(2026, 10, 10, 15, minuto)).toISOString();

describe("el bloqueo por intentos", () => {
  it("son 5 intentos fallidos en 15 minutos y 15 minutos de espera [S]", () => {
    expect(INTENTOS_PARA_BLOQUEAR).toBe(5);
    expect(MINUTOS_DE_BLOQUEO).toBe(15);
  });

  it("4 fallidos no bloquean", () => {
    expect(bloqueadoHasta([a(0), a(1), a(2), a(3)], ahora(4))).toBeNull();
  });

  it("el quinto bloquea 15 minutos desde ese intento", () => {
    const intentos = [a(0), a(1), a(2), a(3), a(4)];
    expect(bloqueadoHasta(intentos, ahora(5))).toBe(ahora(19));
    expect(bloqueadoHasta(intentos, ahora(18))).toBe(ahora(19));
  });

  it("pasados los 15 minutos se puede otra vez", () => {
    expect(bloqueadoHasta([a(0), a(1), a(2), a(3), a(4)], ahora(19))).toBeNull();
    expect(bloqueadoHasta([a(0), a(1), a(2), a(3), a(4)], ahora(30))).toBeNull();
  });

  it("un acierto en medio reinicia la cuenta", () => {
    expect(bloqueadoHasta([a(0), a(1), a(2), a(3, true), a(4), a(5)], ahora(6))).toBeNull();
  });

  it("cinco fallidos repartidos en más de 15 minutos no bloquean", () => {
    expect(bloqueadoHasta([a(0), a(5), a(10), a(15), a(20)], ahora(21))).toBeNull();
  });

  it("no depende del orden en que llegan los intentos", () => {
    expect(bloqueadoHasta([a(4), a(2), a(0), a(3), a(1)], ahora(5))).toBe(ahora(19));
  });

  it("la cuenta es la huella del correo en minúsculas y sin espacios, nunca el correo", () => {
    const cuenta = cuentaDeCorreo("  Cecilia@Cecilia.TEST ");
    expect(cuenta).toBe(cuentaDeCorreo("cecilia@cecilia.test"));
    expect(cuenta).toMatch(/^[0-9a-f]{64}$/);
    expect(cuenta.includes("cecilia")).toBe(false);
  });
});

// R14 · lo que el servidor le dice a la persona después de cada intento, y la contraseña nueva.
describe("R14: lo que queda y la contraseña nueva", () => {
  it("cuenta los intentos que quedan antes de esperar", async () => {
    const { intentosQueQuedan } = await import("./ingreso");
    expect(intentosQueQuedan([], ahora(0))).toBe(5);
    expect(intentosQueQuedan([a(0), a(1)], ahora(2))).toBe(3);
    expect(intentosQueQuedan([a(0), a(1), a(2), a(3)], ahora(4))).toBe(1);
    expect(intentosQueQuedan([a(0), a(1), a(2), a(3), a(4)], ahora(5))).toBe(0);
    // Un acierto reinicia; los de hace más de 15 minutos no cuentan.
    expect(intentosQueQuedan([a(0), a(1), a(2, true), a(3)], ahora(4))).toBe(4);
    expect(intentosQueQuedan([a(0), a(1), a(20)], ahora(21))).toBe(4);
  });

  it("la contraseña nueva: 8 caracteres o más, y no más de 72", async () => {
    const { validarContrasenaNueva } = await import("./ingreso");
    expect(validarContrasenaNueva("1234567")).toBe("Usa al menos 8 caracteres.");
    expect(validarContrasenaNueva("        ")).toBe("Usa al menos 8 caracteres.");
    expect(validarContrasenaNueva("12345678")).toBeNull();
    expect(validarContrasenaNueva("ñ".repeat(37))).toBe("Usa 72 caracteres o menos.");
    expect(validarContrasenaNueva(undefined)).toBe("Usa al menos 8 caracteres.");
  });

  it("R22: ya no hay «Usuarios de prueba»: ni el interruptor ni una lista que la pantalla pueda pintar", async () => {
    const nucleo: Record<string, unknown> = await import("./ingreso");
    expect(Object.keys(nucleo).filter((n) => /prueba|demo/i.test(n))).toEqual([]);
    const lib: Record<string, unknown> = await import("../lib/ingreso");
    expect(Object.keys(lib).filter((n) => /prueba|demo/i.test(n))).toEqual([]);
  });

  it("el enlace tiene la forma esperada y su huella es SHA-256", async () => {
    const { formaDeEnlace, huellaDeEnlace, nuevoEnlace } = await import("./ingreso");
    const { enlace, huella } = nuevoEnlace();
    expect(formaDeEnlace(enlace)).toBe(true);
    expect(huella).toMatch(/^[0-9a-f]{64}$/);
    expect(huellaDeEnlace(enlace)).toBe(huella);
    expect(nuevoEnlace().enlace).not.toBe(enlace);
    expect(formaDeEnlace("corto")).toBe(false);
    expect(formaDeEnlace(`${enlace}/x`)).toBe(false);
    expect(formaDeEnlace(undefined)).toBe(false);
  });
});

// D90 (Alejo, 24/11/2026): la dueña que olvidó su contraseña le escribe a este correo; ya no es provisional.
// D92 (Alejo, 24/11/2026): quien puso una contraseña nueva con un enlace que copió la dueña lo ve en su próximo ingreso.
describe("D90 y D92 · soporte y el aviso del enlace de la dueña", () => {
  it("D90: el correo de soporte de la dueña es el que dio Alejo", async () => {
    const { CORREO_DE_SOPORTE } = await import("./ingreso");
    expect(CORREO_DE_SOPORTE).toBe("flow.fernandez@autonomia.tech");
  });

  it("D90: «¿Olvidaste tu contraseña?» lo dice sin el rótulo de provisional", async () => {
    const { readFileSync } = await import("node:fs");
    const pantalla = readFileSync("app/ingreso/page.tsx", "utf8");
    expect(pantalla).not.toMatch(/soporte@plataforma\.test|provisional|por definir/);
    expect(pantalla).toMatch(/CORREO_DE_SOPORTE/);
  });

  it("D92: el aviso dice cuándo y quién copió el enlace, y qué hacer si no fue la persona", async () => {
    const { avisoDelEnlaceDeLaDuena } = await import("./ingreso");
    expect(avisoDelEnlaceDeLaDuena({ quien: "Patricia Gómez (dueña)", usadoEn: "2026-11-09T20:10:00Z" })).toEqual({
      titulo: "Tu contraseña se cambió con un enlace que copió Patricia Gómez, la dueña",
      texto: "Fue el 9 de noviembre de 2026, 3:10 p. m. Si no fuiste tú, cámbiala con un enlace nuevo y escríbele a soporte, a flow.fernandez@autonomia.tech.",
    });
    expect(avisoDelEnlaceDeLaDuena({ quien: "", usadoEn: "2026-11-09T20:10:00Z" }).titulo).toBe("Tu contraseña se cambió con un enlace que copió la dueña");
  });
});
