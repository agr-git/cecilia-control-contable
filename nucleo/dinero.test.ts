import { describe, expect, it } from "vitest";
import {
  centavos,
  dePesos,
  formatoPesos,
  multiplicarPorTasa,
  redondear,
  restar,
  sumar,
  tasa,
} from "./dinero";

describe("centavos", () => {
  it("solo acepta enteros bigint", () => {
    expect(centavos(150n)).toBe(150n);
    // @ts-expect-error un número de punto flotante no es dinero
    expect(() => centavos(1.5)).toThrow();
  });

  it("dePesos convierte pesos enteros a centavos", () => {
    expect(dePesos(1_300_000n)).toBe(130_000_000n);
  });
});

describe("sumar y restar", () => {
  it("sumar centavos no pierde precisión donde el punto flotante sí", () => {
    // 0.1 + 0.2 !== 0.3 en punto flotante; en centavos enteros sí.
    expect(sumar(centavos(10n), centavos(20n))).toBe(30n);
  });

  it("sumar no pierde precisión por encima de Number.MAX_SAFE_INTEGER", () => {
    const grande = centavos(9_007_199_254_740_993n); // 2^53 + 1
    expect(sumar(grande, centavos(2n))).toBe(9_007_199_254_740_995n);
    expect(sumar(grande, grande, grande)).toBe(27_021_597_764_222_979n);
  });

  it("sumar sin argumentos es cero", () => {
    expect(sumar()).toBe(0n);
  });

  it("restar puede dar negativo", () => {
    expect(restar(centavos(100n), centavos(250n))).toBe(-150n);
  });
});

describe("tasa", () => {
  it("se escribe como texto decimal y se guarda como fracción exacta", () => {
    expect(tasa("0.19")).toEqual({ numerador: 19n, denominador: 100n });
    expect(tasa("0.00966")).toEqual({ numerador: 966n, denominador: 100000n });
    expect(tasa("2")).toEqual({ numerador: 2n, denominador: 1n });
  });

  it("rechaza lo que no es un decimal simple", () => {
    expect(() => tasa("19%")).toThrow();
    expect(() => tasa("1e-3")).toThrow();
    expect(() => tasa("")).toThrow();
    // @ts-expect-error una tasa nunca entra como número de punto flotante
    expect(() => tasa(0.19)).toThrow();
  });
});

describe("redondear", () => {
  const alCentavo = { modo: "mitad_arriba", multiplo: 1n } as const;

  it("mitad_arriba aleja del cero en el empate", () => {
    expect(redondear(5n, 10n, alCentavo)).toBe(1n);
    expect(redondear(4n, 10n, alCentavo)).toBe(0n);
    expect(redondear(-5n, 10n, alCentavo)).toBe(-1n);
    expect(redondear(-4n, 10n, alCentavo)).toBe(0n);
    expect(redondear(15n, 10n, alCentavo)).toBe(2n);
  });

  it("hacia_abajo y hacia_arriba son simétricos respecto al cero", () => {
    expect(redondear(19n, 10n, { modo: "hacia_abajo", multiplo: 1n })).toBe(1n);
    expect(redondear(-19n, 10n, { modo: "hacia_abajo", multiplo: 1n })).toBe(-1n);
    expect(redondear(11n, 10n, { modo: "hacia_arriba", multiplo: 1n })).toBe(2n);
    expect(redondear(-11n, 10n, { modo: "hacia_arriba", multiplo: 1n })).toBe(-2n);
    expect(redondear(20n, 10n, { modo: "hacia_arriba", multiplo: 1n })).toBe(2n);
  });

  it("redondea al múltiplo pedido: al peso o al millar", () => {
    expect(redondear(12_350n, 1n, { modo: "mitad_arriba", multiplo: 100n })).toBe(12_400n);
    expect(redondear(12_349n, 1n, { modo: "mitad_arriba", multiplo: 100n })).toBe(12_300n);
    expect(redondear(149_999n, 1n, { modo: "mitad_arriba", multiplo: 100_000n })).toBe(100_000n);
  });

  it("rechaza denominador o múltiplo no positivos", () => {
    expect(() => redondear(1n, 0n, alCentavo)).toThrow();
    expect(() => redondear(1n, 1n, { modo: "mitad_arriba", multiplo: 0n })).toThrow();
  });
});

describe("multiplicarPorTasa", () => {
  const alCentavo = { modo: "mitad_arriba", multiplo: 1n } as const;

  it("redondea una sola vez, al final", () => {
    // 33 centavos × 0,5 = 16,5 → 17. Exacto, sin pasar por punto flotante.
    expect(multiplicarPorTasa(centavos(33n), tasa("0.5"), alCentavo)).toBe(17n);
  });

  it("no acumula redondeos intermedios", () => {
    // 1.005 × 0,1 = 100,5 → 101 con un solo redondeo.
    // En punto flotante 1005 * 0.1 = 100.50000000000001 y otros casos caen del lado equivocado.
    expect(multiplicarPorTasa(centavos(1005n), tasa("0.1"), alCentavo)).toBe(101n);
    // 1 centavo × 0,333 tres veces da 0 cada vez; sobre la suma (3) da 1.
    const unaVez = multiplicarPorTasa(sumar(centavos(1n), centavos(1n), centavos(1n)), tasa("0.333"), alCentavo);
    expect(unaVez).toBe(1n);
  });

  it("es exacto con montos que no caben en un number", () => {
    const monto = centavos(9_007_199_254_740_993n);
    expect(multiplicarPorTasa(monto, tasa("0.19"), alCentavo)).toBe(1_711_367_858_400_789n);
    // 9007199254740993 × 19 = 171136785840078867; ÷ 100 = 1711367858400788,67 → …789
  });

  it("IVA del 19 % sobre $ 100.000 da $ 19.000 exactos", () => {
    expect(multiplicarPorTasa(dePesos(100_000n), tasa("0.19"), alCentavo)).toBe(dePesos(19_000n));
  });

  it("sin regla explícita usa la regla por defecto: mitad arriba, al peso", () => {
    // $ 1.234,50 × 0,5 = $ 617,25 → $ 617
    expect(multiplicarPorTasa(centavos(123_450n), tasa("0.5"))).toBe(61_700n);
    // $ 1.235 × 0,5 = $ 617,50 → $ 618
    expect(multiplicarPorTasa(centavos(123_500n), tasa("0.5"))).toBe(61_800n);
  });
});

describe("formatoPesos", () => {
  it("usa punto de miles y signo de pesos, sin decimales cuando son cero", () => {
    expect(formatoPesos(dePesos(1_300_000n))).toBe("$ 1.300.000");
    expect(formatoPesos(centavos(0n))).toBe("$ 0");
  });

  it("muestra los centavos con coma cuando existen", () => {
    expect(formatoPesos(centavos(123_456_789n))).toBe("$ 1.234.567,89");
    expect(formatoPesos(centavos(5n))).toBe("$ 0,05");
  });

  it("pone el signo negativo antes del símbolo", () => {
    expect(formatoPesos(centavos(-150_000n))).toBe("-$ 1.500");
  });

  it("no pierde precisión con montos enormes", () => {
    expect(formatoPesos(centavos(9_007_199_254_740_993n))).toBe("$ 90.071.992.547.409,93");
  });
});
