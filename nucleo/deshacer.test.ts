// «Deshacer» de 5 s (fase 3 del rediseño, decisión 0004): lo que ve la persona y cuánto espera un envío.
// La base da tres segundos más que la pantalla, por la carga de la página y el viaje de la petición: un toque en el
// último segundo visible todavía llega a tiempo.
import { describe, expect, it } from "vitest";
import { esperaAntesDeEnviar, MARGEN_S, segundosParaDeshacer, VENTANA_DESHACER_S, VENTANA_EN_LA_BASE_S } from "./deshacer";

const ahora = Date.parse("2026-11-21T18:00:00.000Z");
const en = (ms: number): string => new Date(ahora + ms).toISOString();

describe("la ventana para deshacer", () => {
  it("son 5 s en pantalla y tres más en la base", () => {
    expect(VENTANA_DESHACER_S).toBe(5);
    expect(VENTANA_EN_LA_BASE_S).toBe(8);
    expect(VENTANA_EN_LA_BASE_S).toBe(VENTANA_DESHACER_S + MARGEN_S);
  });

  it("la pantalla cuenta los segundos enteros que quedan, sin el margen, y nunca más de 5", () => {
    expect(segundosParaDeshacer(en(8_000), ahora)).toBe(5);
    expect(segundosParaDeshacer(en(7_400), ahora)).toBe(5);
    expect(segundosParaDeshacer(en(4_100), ahora)).toBe(2);
    expect(segundosParaDeshacer(en(3_000), ahora)).toBe(0);
    expect(segundosParaDeshacer(en(-500), ahora)).toBe(0);
    expect(segundosParaDeshacer(en(60_000), ahora)).toBe(5);
    expect(segundosParaDeshacer("no es una fecha", ahora)).toBe(0);
  });

  it("un envío espera a la última ventana que siga abierta, con un tope", () => {
    expect(esperaAntesDeEnviar([], ahora)).toBe(0);
    expect(esperaAntesDeEnviar([null, en(-1_000)], ahora)).toBe(0);
    expect(esperaAntesDeEnviar([en(2_000), en(4_500), null], ahora)).toBe(4_500 + 250);
    expect(esperaAntesDeEnviar([en(120_000)], ahora)).toBe(11_000);
  });
});
