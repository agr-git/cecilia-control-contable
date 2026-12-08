// Azar con semilla fija e identificadores deterministas. Sin reloj y sin Math.random:
// la misma semilla produce siempre la misma salida.
import { createHash } from "node:crypto";

export interface Azar {
  entero(minimo: number, maximo: number): number; // los dos extremos incluidos
  elegir<T>(lista: readonly T[]): T;
}

// mulberry32. El número con decimales solo sirve para elegir; nunca toca un monto.
export function crearAzar(semilla: number): Azar {
  let estado = semilla >>> 0;
  const siguiente = (): number => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const entero = (minimo: number, maximo: number): number => minimo + Math.floor(siguiente() * (maximo - minimo + 1));
  return {
    entero,
    elegir<T>(lista: readonly T[]): T {
      const elegido = lista[entero(0, lista.length - 1)];
      if (elegido === undefined) throw new RangeError("No se puede elegir de una lista vacía");
      return elegido;
    },
  };
}

// Identificador estable a partir de un nombre: el mismo nombre da siempre el mismo uuid.
export function idDe(...partes: string[]): string {
  const h = createHash("sha256").update(["concurso-cecilia", ...partes].join("|")).digest("hex");
  const variante = ((parseInt(h.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variante}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function huellaDe(contenido: string): string {
  return createHash("sha256").update(contenido, "utf8").digest("hex");
}

// CUFE inventado: 96 dígitos hexadecimales, como un SHA-384. No corresponde a ninguna factura real.
export function cufeDe(...partes: string[]): string {
  return createHash("sha384").update(["cufe-ficticio", ...partes].join("|")).digest("hex");
}
