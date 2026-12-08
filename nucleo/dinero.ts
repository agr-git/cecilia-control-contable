// Dinero en centavos enteros. Nunca punto flotante: los montos son bigint y las tasas, fracciones exactas.
// Hay una sola función de redondeo, `redondear`, y se aplica una vez, al final de cada cálculo.

declare const marcaCentavos: unique symbol;
export type Centavos = bigint & { readonly [marcaCentavos]: true };

export function centavos(valor: bigint): Centavos {
  if (typeof valor !== "bigint") {
    throw new TypeError(`Un monto es un bigint de centavos; llegó ${typeof valor}`);
  }
  return valor as Centavos;
}

export const CERO = centavos(0n);
const CENTAVOS_POR_PESO = 100n;

export function dePesos(pesos: bigint): Centavos {
  return centavos(centavos(pesos) * CENTAVOS_POR_PESO);
}

export function sumar(...montos: Centavos[]): Centavos {
  let total = 0n;
  for (const monto of montos) total += monto;
  return centavos(total);
}

export function restar(a: Centavos, b: Centavos): Centavos {
  return centavos(a - b);
}

// Una tasa es una fracción exacta. Se escribe como texto decimal: tasa("0.19"), tasa("0.00966").
export interface Tasa {
  readonly numerador: bigint;
  readonly denominador: bigint;
}

export function tasa(decimal: string): Tasa {
  if (typeof decimal !== "string") {
    throw new TypeError("Una tasa se escribe como texto decimal, por ejemplo tasa(\"0.19\"); nunca como número");
  }
  const partes = /^(-?)(\d+)(?:\.(\d+))?$/.exec(decimal);
  if (!partes) {
    throw new RangeError(`Tasa inválida: «${decimal}». Se espera un decimal simple, como 0.19`);
  }
  const [, signo, entero, fraccion = ""] = partes;
  const denominador = 10n ** BigInt(fraccion.length);
  const magnitud = BigInt(`${entero}${fraccion}`);
  return { numerador: signo === "-" ? -magnitud : magnitud, denominador };
}

// La regla de redondeo es un parámetro por concepto (docs/tecnico.md, «Dinero»).
// `multiplo` va en centavos: 1n redondea al centavo, 100n al peso, 100_000n al millar.
export interface ReglaRedondeo {
  readonly modo: "mitad_arriba" | "hacia_abajo" | "hacia_arriba";
  readonly multiplo: bigint;
}

// SUPUESTO: mitad arriba (lejos del cero) y al peso, hasta conocer la regla de World Office.
export const REDONDEO_SUPUESTO: ReglaRedondeo = { modo: "mitad_arriba", multiplo: 100n };

// La única función de redondeo: lleva numerador/denominador (en centavos) al múltiplo de la regla.
// Los tres modos son simétricos respecto al cero: un valor negativo redondea como su positivo.
export function redondear(numerador: bigint, denominador: bigint, regla: ReglaRedondeo): Centavos {
  if (denominador <= 0n) throw new RangeError("El denominador debe ser positivo");
  if (regla.multiplo <= 0n) throw new RangeError("El múltiplo de redondeo debe ser positivo");

  const negativo = numerador < 0n;
  const magnitud = negativo ? -numerador : numerador;
  const divisor = denominador * regla.multiplo;
  const cociente = magnitud / divisor;
  const residuo = magnitud % divisor;

  let unidades = cociente;
  if (regla.modo === "hacia_arriba" && residuo > 0n) unidades += 1n;
  if (regla.modo === "mitad_arriba" && residuo * 2n >= divisor) unidades += 1n;

  const resultado = unidades * regla.multiplo;
  return centavos(negativo ? -resultado : resultado);
}

export function multiplicarPorTasa(
  monto: Centavos,
  porTasa: Tasa,
  regla: ReglaRedondeo = REDONDEO_SUPUESTO,
): Centavos {
  return redondear(monto * porTasa.numerador, porTasa.denominador, regla);
}

// Formato en pesos colombianos: "$ 1.234.567" o "$ 1.234.567,89" si hay centavos.
export function formatoPesos(monto: Centavos): string {
  const negativo = monto < 0n;
  const magnitud = negativo ? -monto : monto;
  const pesos = (magnitud / CENTAVOS_POR_PESO).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const resto = magnitud % CENTAVOS_POR_PESO;
  const decimales = resto === 0n ? "" : `,${resto.toString().padStart(2, "0")}`;
  return `${negativo ? "-" : ""}$ ${pesos}${decimales}`;
}
