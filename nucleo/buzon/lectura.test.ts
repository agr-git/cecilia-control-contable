// R41.5 · Lo que dice la tarjeta «Buzón de recepción» sobre cómo se lee (tasks/r41.5-planilla-por-correo.md, punto 4).
// Sale de lo anotado en buzon_registro, nunca de una variable de configuración. Pura.
import { describe, expect, it } from "vitest";
import { comoSeLee, LEE_A_MANO, LEE_SOLA } from "./lectura";

const AHORA = "2026-11-10T15:00:00Z"; // 10:00 a. m. en Bogotá

describe("cómo se lee el buzón (R41.5)", () => {
  it("sin lectura nunca: se lee a mano y no hay última lectura", () => {
    expect(comoSeLee([], AHORA)).toEqual({ como: LEE_A_MANO, ultima: null, error: null });
  });

  it("una lectura sola en las últimas 48 horas: se lee sola", () => {
    const r = comoSeLee([{ origen: "sola", ok: true, leido_en: "2026-11-10T11:00:00Z", error: "", nombre: null }], AHORA);
    expect(r).toEqual({ como: LEE_SOLA, ultima: "Última lectura: 10 de noviembre de 2026, 6:00 a. m., sola", error: null });
    expect(LEE_SOLA).toBe("Se lee sola cada día a las 6:00 a. m.");
  });

  it("la lectura sola vieja (más de 48 horas) ya no dice que se lee sola; la última a mano dice quién", () => {
    const r = comoSeLee([
      { origen: "a_mano", ok: true, leido_en: "2026-11-09T20:00:00Z", error: "", nombre: "Ana Contadora" },
      { origen: "sola", ok: true, leido_en: "2026-11-08T11:00:00Z", error: "", nombre: null },
    ], AHORA);
    expect(r).toEqual({ como: LEE_A_MANO, ultima: "Última lectura: 9 de noviembre de 2026, 3:00 p. m., por Ana Contadora", error: null });
    expect(LEE_A_MANO).toBe("Se lee cuando alguien oprime «Leer el buzón».");
  });

  it("la lectura que falló dice la razón; la sola sin buzón configurado no cuenta como «se lee sola»", () => {
    const r = comoSeLee([{ origen: "sola", ok: false, leido_en: "2026-11-10T11:00:00Z", error: "Sin buzón configurado.", nombre: null }], AHORA);
    expect(r).toEqual({ como: LEE_A_MANO, ultima: "Última lectura: 10 de noviembre de 2026, 6:00 a. m., sola", error: "No se pudo leer: el correo de recepción todavía no está conectado; mientras tanto, oprime «Leer el buzón»." });
  });

  it("la razón va en minúscula después de los dos puntos y, sin razón, dice qué hacer; una fila sin hora no tumba la pantalla", () => {
    expect(comoSeLee([{ origen: "a_mano", ok: false, leido_en: "2026-11-10T11:00:00Z", error: "El buzón no respondió a tiempo: inténtalo otra vez.", nombre: "Ana" }], AHORA).error).toBe("No se pudo leer: el buzón no respondió a tiempo: inténtalo otra vez.");
    expect(comoSeLee([{ origen: "a_mano", ok: false, leido_en: "2026-11-10T11:00:00Z", error: "", nombre: "Ana" }], AHORA).error).toBe("No se pudo leer: la lectura falló; oprime «Leer el buzón» otra vez.");
    expect(comoSeLee([{ origen: "sola", ok: true, leido_en: "", error: "", nombre: null }], AHORA)).toEqual({ como: LEE_A_MANO, ultima: null, error: null });
  });

  it("en pantalla no salen palabras técnicas", () => {
    const todo = JSON.stringify([comoSeLee([{ origen: "sola", ok: false, leido_en: "2026-11-10T11:00:00Z", error: "x", nombre: null }], AHORA), LEE_A_MANO, LEE_SOLA]);
    expect(todo).not.toMatch(/IMAP|cron|conector|programad|adaptador|planilla_pila|a_mano/i);
  });
});
