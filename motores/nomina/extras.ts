// R37 · Las horas extra y los recargos dominicales y festivos. Puro: sin red, sin reloj y sin base (prohibición 8).
// AVISO: cálculo sin validar por un contador (D78).
//
// El tipo de hora sale de tres cosas: la jornada (de día o de noche, que dice la sede), si es extra o no, y el día
// (domingo o festivo, que deduce la plataforma del calendario de `nomina.festivos`). Los porcentajes, de parámetros con
// vigencia y fuente (simulador/parametros.ts):
//   extra diurna 25 % · extra nocturna 75 % · recargo nocturno 35 % (CST, art. 168)
//   recargo dominical o festivo 75 % → 80 % (1/7/2025) → 90 % (1/7/2026) → 100 % (1/7/2027) (Ley 2466 de 2025, art. 14)
//   extra diurna en domingo o festivo: 25 % + el dominical; extra nocturna: 75 % + el dominical (parámetros propios)
//   hora ordinaria de noche en domingo o festivo: 35 % + el dominical, solo el recargo [S] (se suman los dos parámetros)
// La extra se paga con la hora entera más su porcentaje; el recargo, solo el porcentaje (la hora ya está en el sueldo).
import { decimalDe } from "../../nucleo/parametros";
import { tasa } from "../../nucleo/dinero";
import { parametroVigente } from "../lectura";
import type { ParametroEntrada } from "../tipos";

export interface DiaDeLaNovedad {
  domingo: boolean;
  festivo: boolean;
  sinCalendario: boolean; // el calendario que rige no trae ese año: solo se reconocen los domingos
}

const diaDeLaSemana = (fecha: string): number => new Date(`${fecha}T12:00:00Z`).getUTCDay();

// `calendario`: el valor de `nomina.festivos` que regía en la fecha (fechas AAAA-MM-DD separadas por comas).
export function diaDe(fecha: string, calendario: string | undefined): DiaDeLaNovedad {
  const fechas = (calendario ?? "").split(",").map((f) => f.trim()).filter((f) => f !== "");
  const anio = fecha.slice(0, 4);
  const sinCalendario = !fechas.some((f) => f.startsWith(`${anio}-`));
  return { domingo: diaDeLaSemana(fecha) === 0, festivo: !sinCalendario && fechas.includes(fecha), sinCalendario };
}

export const enDominical = (dia: DiaDeLaNovedad): boolean => dia.domingo || dia.festivo;

export interface ClaseDeHora {
  tipo: string; // el tipo del archivo de novedades
  dominical: boolean; // se liquida como domingo o festivo
  parametros: string[]; // las tarifas que se suman
  soloRecargo: boolean;
  nocturna: boolean;
  una: string;
  varias: string;
}

// Los tipos del archivo de novedades. `dominical` y `dominical_nocturno` son domingo o festivo por definición (lo dice
// quien hizo el archivo); los demás, según el día.
export const TIPOS_DE_HORA = ["hora_extra_diurna", "hora_extra_nocturna", "recargo_nocturno", "dominical", "dominical_nocturno"] as const;

export function claseDeHora(tipo: string, dia: DiaDeLaNovedad): ClaseDeHora {
  const domingo = enDominical(dia);
  const en = domingo ? ` en ${dia.festivo ? "festivo" : "domingo"}` : "";
  const enVarias = domingo ? ` en ${dia.festivo ? "festivo" : "domingo"}` : "";
  switch (tipo) {
    case "hora_extra_diurna":
      return { tipo, dominical: domingo, parametros: [domingo ? "nomina.hora_extra_diurna_dominical_festiva" : "nomina.hora_extra_diurna"], soloRecargo: false, nocturna: false, una: `hora extra diurna${en}`, varias: `horas extra diurnas${enVarias}` };
    case "hora_extra_nocturna":
      return { tipo, dominical: domingo, parametros: [domingo ? "nomina.hora_extra_nocturna_dominical_festiva" : "nomina.hora_extra_nocturna"], soloRecargo: false, nocturna: true, una: `hora extra nocturna${en}`, varias: `horas extra nocturnas${enVarias}` };
    case "recargo_nocturno":
      return { tipo, dominical: domingo, parametros: domingo ? ["nomina.recargo_nocturno", "nomina.recargo_dominical_festivo"] : ["nomina.recargo_nocturno"], soloRecargo: true, nocturna: true, una: `hora de recargo nocturno${en}`, varias: `horas de recargo nocturno${enVarias}` };
    case "dominical_nocturno": {
      const cual = dia.festivo ? " en festivo" : dia.domingo ? " en domingo" : " en domingo o festivo";
      return { tipo, dominical: true, parametros: ["nomina.recargo_nocturno", "nomina.recargo_dominical_festivo"], soloRecargo: true, nocturna: true, una: `hora de recargo nocturno${cual}`, varias: `horas de recargo nocturno${cual}` };
    }
    default:
      return { tipo, dominical: true, parametros: ["nomina.recargo_dominical_festivo"], soloRecargo: true, nocturna: false, una: "hora dominical o festiva", varias: "horas dominicales o festivas" };
  }
}

// La suma de las tarifas, como fracción exacta (sin punto flotante): «0.35» + «0.90» = 125/100.
export function sumaDeTarifas(tarifas: readonly string[]): { numerador: bigint; denominador: bigint } {
  let numerador = 0n;
  let denominador = 1n;
  for (const t of tarifas.map((x) => tasa(x))) {
    numerador = numerador * t.denominador + t.numerador * denominador;
    denominador *= t.denominador;
  }
  return { numerador, denominador };
}

export const comoDecimal = (f: { numerador: bigint; denominador: bigint }): string => decimalDe(f.numerador, f.denominador);

// Cómo se nombra cada parámetro en la explicación: «75 % de la extra nocturna más 90 % del recargo dominical o festivo».
export const NOMBRE_DE_TARIFA: Record<string, string> = {
  "nomina.hora_extra_diurna": "la extra diurna",
  "nomina.hora_extra_nocturna": "la extra nocturna",
  "nomina.recargo_nocturno": "el recargo nocturno",
  "nomina.recargo_dominical_festivo": "el recargo dominical o festivo",
};
// De qué está hecha la extra dominical: la extra del día ordinario más el dominical.
export const PARTES_DE_LA_EXTRA_DOMINICAL: Record<string, readonly string[]> = {
  "nomina.hora_extra_diurna_dominical_festiva": ["nomina.hora_extra_diurna", "nomina.recargo_dominical_festivo"],
  "nomina.hora_extra_nocturna_dominical_festiva": ["nomina.hora_extra_nocturna", "nomina.recargo_dominical_festivo"],
};

// ---------------------------------------------------------------------------------------------------------------
// La novedad que reporta la sede en Mi sede (tabla novedades_nomina): su tipo, su jornada y si cayó en domingo o
// festivo (lo deduce la base, migración 121, con el mismo calendario).
// ---------------------------------------------------------------------------------------------------------------

// El tipo del archivo de novedades que le corresponde. Sin jornada (la historia de antes de R37), la extra entra como
// diurna, como antes [S].
export function tipoDelMotor(tipo: string, jornada: string | null | undefined): string | null {
  switch (tipo) {
    case "horas_extra":
      return jornada === "nocturna" ? "hora_extra_nocturna" : "hora_extra_diurna";
    case "recargo_nocturno":
      return "recargo_nocturno";
    case "recargo_dominical":
      return jornada === "nocturna" ? "dominical_nocturno" : "dominical";
    default:
      return null;
  }
}

// Lo que ven la sede y el contador junto a la novedad: cómo se va a pagar, sin montos.
export function comoSePaga(n: { tipo: string; jornada: string | null; fecha: string; dominical_o_festivo: boolean }): string | null {
  const domingo = diaDeLaSemana(n.fecha) === 0;
  const dia = !n.dominical_o_festivo ? "" : domingo ? " en domingo" : " en festivo";
  switch (n.tipo) {
    case "horas_extra":
      if (n.jornada === null) return `Se paga como hora extra diurna${dia}: no se dijo si fue de día o de noche`;
      return `Se paga como hora extra ${n.jornada === "nocturna" ? "nocturna" : "diurna"}${dia}`;
    case "recargo_nocturno":
      return `Se paga como recargo nocturno${dia}`;
    case "recargo_dominical": {
      const cual = !n.dominical_o_festivo ? "dominical o festivo" : domingo ? "dominical" : "festivo";
      const deCuando = n.jornada === "nocturna" ? "de noche" : "de día";
      if (!n.dominical_o_festivo) return `Se paga como recargo ${cual} ${deCuando}, pero esa fecha no es domingo ni festivo`;
      return `Se paga como recargo ${cual} ${deCuando}`;
    }
    default:
      return null;
  }
}

// «19:00» → «7:00 p. m.», para decirle a la sede desde qué hora es de noche (parámetro nomina.inicio_jornada_nocturna).
export function horaEnPantalla(hora: string): string | null {
  const partes = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hora.trim());
  if (!partes) return null;
  const h = Number(partes[1]);
  const doce = h % 12 === 0 ? 12 : h % 12;
  return `${doce}:${partes[2] ?? "00"} ${h < 12 ? "a. m." : "p. m."}`;
}

// #52 (B117): lo que ve el contador junto a la novedad: el porcentaje que rige en su fecha, con la misma frase que la
// explicación de la liquidación («con el 165 %» para la extra, que se paga con la hora; «125 %, solo el recargo»). Sin
// el parámetro, o si el tipo no es de horas, nada: la liquidación es la que manda.
export function porcentajeDeLaNovedad(
  n: { tipo: string; jornada: string | null; fecha: string },
  parametros: readonly ParametroEntrada[],
): string | null {
  const tipo = tipoDelMotor(n.tipo, n.jornada);
  if (!tipo) return null;
  const clase = claseDeHora(tipo, diaDe(n.fecha, parametroVigente(parametros, n.fecha, "nomina.festivos")?.valor));
  const tarifas = clase.parametros.map((clave) => parametroVigente(parametros, n.fecha, clave)?.valor);
  if (tarifas.length === 0 || tarifas.some((t) => t === undefined)) return null;
  const suma = sumaDeTarifas(tarifas as string[]);
  const porcentaje = `${decimalDe(suma.numerador * 100n, suma.denominador)} %`;
  return clase.soloRecargo ? `${porcentaje}, solo el recargo` : `con el ${porcentaje}`;
}
