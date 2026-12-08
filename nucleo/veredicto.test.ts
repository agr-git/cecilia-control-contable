// R48 · La frase de veredicto (regla 1 de docs/diseno/limpieza/03-reglas.md): cada pantalla abre con una frase
// calculada. Casos dorados: cero, uno y varios; atrasada o no; mes en curso. Pura: sin base, sin reloj.
import { describe, expect, it } from "vitest";
import { conteo, esperanTuDecision, faltanPartes, plural, veredictoDelCierre } from "./veredicto";

describe("plural", () => {
  it("uno en singular; cero y varios en plural", () => {
    expect(plural(1, "nómina", "nóminas")).toBe("1 nómina");
    expect(plural(2, "nómina", "nóminas")).toBe("2 nóminas");
    expect(plural(0, "nómina", "nóminas")).toBe("0 nóminas");
  });
  it("los miles con punto, como el resto de la plataforma", () => {
    expect(plural(1234, "documento", "documentos")).toBe("1.234 documentos");
  });
});

describe("faltanPartes", () => {
  it("varias, una y ninguna", () => {
    expect(faltanPartes(8, 21)).toBe("Faltan 13 de 21 partes.");
    expect(faltanPartes(20, 21)).toBe("Falta 1 de 21 partes.");
    expect(faltanPartes(21, 21)).toBe("Las 21 partes están listas.");
  });
  it("una sede sola: «0 de 7» y «La parte está lista» con una", () => {
    expect(faltanPartes(0, 7)).toBe("Faltan 7 de 7 partes.");
    expect(faltanPartes(1, 1)).toBe("La parte está lista.");
  });
  it("no acepta cifras imposibles: más listas que partes se lee como todas listas, negativas como cero", () => {
    expect(faltanPartes(30, 21)).toBe("Las 21 partes están listas.");
    expect(faltanPartes(-2, 7)).toBe("Faltan 7 de 7 partes.");
  });
});

describe("esperanTuDecision", () => {
  it("varias, una y ninguna", () => {
    expect(esperanTuDecision(2)).toBe("2 esperan tu decisión.");
    expect(esperanTuDecision(1)).toBe("1 espera tu decisión.");
    expect(esperanTuDecision(0)).toBe("Nada espera tu decisión.");
  });
});

describe("conteo", () => {
  it("cero dice lo vacío en «bien»; uno y varios van en el tono pedido", () => {
    expect(conteo(0, { uno: "documento por revisar", varios: "documentos por revisar", vacio: "Nada por revisar" })).toEqual({ tono: "bien", frase: "Nada por revisar." });
    expect(conteo(1, { uno: "documento por revisar", varios: "documentos por revisar", vacio: "Nada por revisar" })).toEqual({ tono: "transito", frase: "1 documento por revisar." });
    expect(conteo(3, { uno: "caso necesita atención", varios: "casos necesitan atención", vacio: "Nada necesita atención", tono: "atencion" })).toEqual({ tono: "atencion", frase: "3 casos necesitan atención." });
  });
});

describe("veredictoDelCierre", () => {
  const base = { mes: "octubre", sedes: 3, cerradas: 0, listas: 8, total: 21, atrasadas: [] as { nombre: string; dias: number }[], mesEnCurso: false };

  it("mes en curso: va en curso, nada atrasado, sin contar partes", () => {
    expect(veredictoDelCierre({ ...base, mesEnCurso: true })).toEqual({ tono: "transito", frase: "Octubre va en curso.", complemento: "Nada atrasado." });
  });

  it("todas cerraron", () => {
    expect(veredictoDelCierre({ ...base, cerradas: 3, listas: 21 })).toEqual({ tono: "bien", frase: "Las 3 sedes cerraron octubre." });
    expect(veredictoDelCierre({ ...base, sedes: 1, cerradas: 1, listas: 7, total: 7 })).toEqual({ tono: "bien", frase: "La sede cerró octubre." });
  });

  it("faltan partes y nada atrasado", () => {
    expect(veredictoDelCierre(base)).toEqual({ tono: "transito", frase: "Faltan 13 de 21 partes.", complemento: "Nada atrasado." });
  });

  it("una sede atrasada: su nombre y los días, en singular y plural", () => {
    expect(veredictoDelCierre({ ...base, atrasadas: [{ nombre: "Cable", dias: 12 }] })).toEqual({ tono: "problema", frase: "Faltan 13 de 21 partes.", complemento: "Cable va atrasada 12 días." });
    expect(veredictoDelCierre({ ...base, atrasadas: [{ nombre: "Cable", dias: 1 }] }).complemento).toBe("Cable va atrasada 1 día.");
  });

  it("varias atrasadas: cuántas, sin nombres", () => {
    expect(veredictoDelCierre({ ...base, atrasadas: [{ nombre: "Cable", dias: 12 }, { nombre: "Centro", dias: 3 }] }).complemento).toBe("2 sedes van atrasadas.");
  });

  it("todas las partes listas pero falta que el contador cierre", () => {
    expect(veredictoDelCierre({ ...base, listas: 21, cerradas: 1 })).toEqual({ tono: "transito", frase: "Las 21 partes están listas.", complemento: "Falta que el contador cierre 2 sedes." });
    expect(veredictoDelCierre({ ...base, listas: 21, cerradas: 2 }).complemento).toBe("Falta que el contador cierre 1 sede.");
  });
});
