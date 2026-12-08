// R48 · La frase de veredicto (regla 1 de docs/diseno/limpieza/03-reglas.md): cada pantalla abre con una frase
// calculada con lo que ya lee («Faltan 13 de 21 partes.», «2 esperan tu decisión.»). Funciones puras: sin base, sin
// reloj; quien llama pasa las cifras. El componente que las pinta es components/veredicto.tsx.

export type TonoDeVeredicto = "bien" | "problema" | "atencion" | "transito" | "revisar";
export type Veredicto = { tono: TonoDeVeredicto; frase: string; complemento?: string };

const miles = (n: number) => String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** «1 nómina», «2 nóminas», «0 nóminas». */
export function plural(n: number, uno: string, varios: string): string {
  return `${miles(n)} ${n === 1 ? uno : varios}`;
}

/** «Faltan 13 de 21 partes.», «Falta 1 de 21 partes.», «Las 21 partes están listas.». */
export function faltanPartes(listas: number, total: number): string {
  const faltan = total - Math.min(Math.max(0, listas), total);
  if (faltan === 0) return total === 1 ? "La parte está lista." : `Las ${miles(total)} partes están listas.`;
  return `${faltan === 1 ? "Falta" : "Faltan"} ${miles(faltan)} de ${miles(total)} ${total === 1 ? "parte" : "partes"}.`;
}

/** «2 esperan tu decisión.», «1 espera tu decisión.», «Nada espera tu decisión.». */
export function esperanTuDecision(n: number): string {
  if (n <= 0) return "Nada espera tu decisión.";
  return `${miles(n)} ${n === 1 ? "espera" : "esperan"} tu decisión.`;
}

/** Un conteo con su frase vacía: «Nada por revisar.» (bien) o «3 documentos por revisar.» (en el tono pedido). */
export function conteo(n: number, o: { uno: string; varios: string; vacio: string; tono?: TonoDeVeredicto }): Veredicto {
  if (n <= 0) return { tono: "bien", frase: `${o.vacio}.` };
  return { tono: o.tono ?? "transito", frase: `${plural(n, o.uno, o.varios)}.` };
}

/** El veredicto del cierre de un mes, de todas las sedes o de una (la maqueta, 40-cierre.js). */
export function veredictoDelCierre(c: {
  mes: string;
  sedes: number;
  cerradas: number;
  listas: number;
  total: number;
  atrasadas: readonly { nombre: string; dias: number }[];
  mesEnCurso: boolean;
}): Veredicto {
  if (c.mesEnCurso) return { tono: "transito", frase: `${mayuscula(c.mes)} va en curso.`, complemento: "Nada atrasado." };
  if (c.sedes > 0 && c.cerradas >= c.sedes) return { tono: "bien", frase: c.sedes === 1 ? `La sede cerró ${c.mes}.` : `Las ${miles(c.sedes)} sedes cerraron ${c.mes}.` };
  const frase = faltanPartes(c.listas, c.total);
  if (c.atrasadas.length === 1) {
    const a = c.atrasadas[0]!;
    return { tono: "problema", frase, complemento: `${a.nombre} va atrasada ${plural(a.dias, "día", "días")}.` };
  }
  if (c.atrasadas.length > 1) return { tono: "problema", frase, complemento: `${plural(c.atrasadas.length, "sede va atrasada", "sedes van atrasadas")}.` };
  if (c.listas >= c.total) return { tono: "transito", frase, complemento: `Falta que el contador cierre ${plural(c.sedes - c.cerradas, "sede", "sedes")}.` };
  return { tono: "transito", frase, complemento: "Nada atrasado." };
}
