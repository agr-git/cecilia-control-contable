// R32 · El alta de un crédito bancario desde la pantalla de Conciliación bancaria: lo que escribe la persona se vuelve
// los datos que guarda credito_alta (migración 137), o un error que dice qué corregir. Funciones puras.

export interface AltaDeCredito {
  numero: string;
  banco: string;
  sede: string;
  valorCentavos: bigint;
  tasaMensual: string; // decimal: «0.0145» es 1,45 %
  plazo: number;
  desembolso: string;
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// «1,45» (por ciento) → «0.0145». Mayor que 0 y menor que 100, con hasta seis decimales.
export function tasaDesdePorcentaje(texto: string): string | null {
  const limpio = texto.replace(/%/g, "").trim().replace(",", ".");
  const partes = /^(\d{1,2})(?:\.(\d{1,6}))?$/.exec(limpio);
  if (!partes) return null;
  const [, entero = "0", fraccion = ""] = partes;
  const digitos = `${entero}${fraccion}`.replace(/^0+/, "");
  if (digitos === "") return null;
  // Correr la coma dos lugares a la izquierda: el porcentaje con su fracción, sobre 100.
  const decimales = fraccion.length + 2;
  const texto_ = digitos.padStart(decimales + 1, "0");
  const resultado = `${texto_.slice(0, -decimales)}.${texto_.slice(-decimales)}`.replace(/0+$/, "");
  return resultado.startsWith("0.") ? resultado : null;
}

export function leerAltaDeCredito(datos: Record<"numero" | "banco" | "sede" | "valor" | "tasa" | "plazo" | "desembolso", string>): { ok: true; alta: AltaDeCredito } | { ok: false; error: string } {
  const numero = datos.numero.trim().toUpperCase();
  if (!/^[A-Z0-9-]{3,40}$/.test(numero)) return { ok: false, error: "Escribe el número del crédito como lo trae el banco (letras, números y guiones)." };
  const banco = datos.banco.replace(/[.\s]/g, "");
  if (!/^\d{5,15}$/.test(banco)) return { ok: false, error: "Escribe el NIT del banco, sin el dígito de verificación." };
  if (!ES_UUID.test(datos.sede)) return { ok: false, error: "Elige la sede cuya cuenta recibió el crédito." };
  const valor = datos.valor.replace(/[$.\s]/g, "");
  if (!/^\d{1,13}$/.test(valor) || BigInt(valor) === 0n) return { ok: false, error: "Escribe el valor del crédito en pesos enteros, mayor que cero." };
  const tasaMensual = tasaDesdePorcentaje(datos.tasa);
  if (tasaMensual === null) return { ok: false, error: "Escribe la tasa mensual vencida en porcentaje, por ejemplo 1,45." };
  if (!/^\d{1,3}$/.test(datos.plazo.trim()) || Number(datos.plazo) < 1 || Number(datos.plazo) > 600) return { ok: false, error: "Escribe el número de cuotas, de 1 a 600." };
  const desembolso = datos.desembolso.trim();
  const comoFecha = /^\d{4}-\d{2}-\d{2}$/.test(desembolso) ? new Date(`${desembolso}T00:00:00Z`) : null;
  // El 30 de febrero no existe: la fecha tiene que volver igual.
  if (!comoFecha || Number.isNaN(comoFecha.getTime()) || comoFecha.toISOString().slice(0, 10) !== desembolso) return { ok: false, error: "Elige la fecha del desembolso." };
  return { ok: true, alta: { numero, banco, sede: datos.sede, valorCentavos: BigInt(valor) * 100n, tasaMensual, plazo: Number(datos.plazo), desembolso } };
}
