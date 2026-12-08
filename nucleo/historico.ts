// Archivo histórico (módulo 8). R42: lee la exportación del escritorio con el contrato de R23
// (docs/migracion/formatos-world-office.md, «El contrato del archivo de carga»): tres archivos (movimiento, saldos al
// corte y partidas abiertas), CSV en UTF-8 con «;», fechas dd/mm/aaaa y coma decimal. El dinero queda en centavos
// enteros (prohibición 4). Un archivo al que le falta una columna obligatoria se rechaza entero diciendo cuál; un
// documento que no cumple (descuadrado, fecha, valor, NIT o cuenta) se rechaza entero diciendo por qué, y los demás
// entran (prohibición 3). Función pura: sin red, sin reloj y sin base. Quien guarda es lib/historico.ts.
// Que el escritorio exporte estas columnas es supuesto (D124): el día que llegue la exportación real, un traductor la
// pasa a este contrato.
import type { PartidaAbierta } from "../motores/tipos";
import { CERO, centavos, formatoPesos, restar, type Centavos } from "./dinero";

export const COLUMNAS_MOVIMIENTO = [
  "fecha", "tipo_documento", "prefijo", "numero", "tercero_nit", "tercero_nombre", "cuenta", "centro_costo", "detalle",
  "debito", "credito", "documento_cruce", "documento_externo", "vencimiento", "anulado",
] as const;
export const COLUMNAS_OBLIGATORIAS_MOVIMIENTO = ["fecha", "tipo_documento", "numero", "cuenta", "debito", "credito"] as const;
export const COLUMNAS_SALDOS = ["fecha_corte", "cuenta", "tercero_nit", "centro_costo", "saldo_debito", "saldo_credito"] as const;
const OBLIGATORIAS_SALDOS = ["fecha_corte", "cuenta", "saldo_debito", "saldo_credito"] as const;
export const COLUMNAS_PARTIDAS = ["tercero_nit", "tercero_nombre", "tipo_documento", "prefijo", "numero", "documento_externo", "fecha", "vencimiento", "centro_costo", "saldo"] as const;
const OBLIGATORIAS_PARTIDAS = ["tercero_nit", "tipo_documento", "numero", "fecha", "vencimiento", "saldo"] as const;

export interface RenglonHistorico {
  orden: number; // 1, 2, … en el orden del archivo
  fila: number; // la fila del archivo (el encabezado es la 1)
  fecha: string; // AAAA-MM-DD
  cuenta: string;
  tercero_nit: string;
  tercero_nombre: string;
  centro_costo: string;
  detalle: string;
  debito: Centavos;
  credito: Centavos;
  documento_cruce: string;
  vencimiento: string; // AAAA-MM-DD o vacío
}

export interface DocumentoHistorico {
  tipo_documento: string;
  prefijo: string;
  numero: string;
  fecha: string;
  // El del primer renglón que lo trae (la compra, el pago y la nómina lo llevan en el renglón del tercero).
  tercero_nit: string;
  tercero_nombre: string;
  centro_costo: string; // el del primer renglón que lo trae: de ahí sale la sede
  documento_externo: string;
  anulado: boolean;
  renglones: RenglonHistorico[];
}

export interface Rechazo {
  documento: string; // «FC 1001», «CE CE 12» o «fila 7»
  filas: number[];
  motivo: string;
}

export type LecturaMovimiento =
  | { legible: true; documentos: DocumentoHistorico[]; rechazados: Rechazo[]; renglones: number; ignoradas: string[] }
  | { legible: false; motivo: string };

// --- Lo común: celdas, encabezado, fechas y pesos ---------------------------------------------------------------------

// Una línea separada por «;», con comillas dobles opcionales (un detalle puede traer «;»).
function celdas(linea: string): string[] {
  const salida: string[] = [];
  let actual = "";
  let entreComillas = false;
  for (let k = 0; k < linea.length; k += 1) {
    const c = linea[k];
    if (entreComillas) {
      if (c === '"' && linea[k + 1] === '"') {
        actual += '"';
        k += 1;
      } else if (c === '"') entreComillas = false;
      else actual += c;
    } else if (c === '"') entreComillas = true;
    else if (c === ";") {
      salida.push(actual.trim());
      actual = "";
    } else actual += c;
  }
  salida.push(actual.trim());
  return salida;
}

type Tabla = { legible: true; filas: { fila: number; de: (columna: string) => string }[]; ignoradas: string[] } | { legible: false; motivo: string };

function leerTabla(contenido: string, columnas: readonly string[], obligatorias: readonly string[], nombre: string): Tabla {
  const lineas = contenido.replace(/^﻿/, "").split(/\r?\n/);
  // R43: las líneas que empiezan por «#» antes del encabezado son comentarios (la exportación de prueba dice ahí que
  // es ficticia). Después del encabezado, no: una fila es una fila.
  const primera = lineas.findIndex((l) => l.trim() !== "" && !l.trim().startsWith("#"));
  if (primera < 0) return { legible: false, motivo: `El archivo de ${nombre} está vacío.` };
  const encabezado = celdas(lineas[primera] ?? "").map((c) => c.toLowerCase());
  const faltan = obligatorias.filter((c) => !encabezado.includes(c));
  if (faltan.length > 0) {
    const separador = (lineas[primera] ?? "").includes(";") ? "" : " Las columnas van separadas por punto y coma (;).";
    return { legible: false, motivo: `Al archivo de ${nombre} le ${faltan.length === 1 ? "falta la columna" : "faltan las columnas"} ${faltan.join(", ")}.${separador} Se esperan: ${columnas.join(", ")}.` };
  }
  const indice = new Map(encabezado.map((c, i) => [c, i]));
  const filas: { fila: number; de: (columna: string) => string }[] = [];
  for (let k = primera + 1; k < lineas.length; k += 1) {
    const linea = lineas[k] ?? "";
    if (linea.trim() === "") continue;
    const valores = celdas(linea);
    if (valores.length !== encabezado.length) return { legible: false, motivo: `La fila ${k + 1} del archivo de ${nombre} trae ${valores.length} columnas y el encabezado ${encabezado.length}.` };
    filas.push({ fila: k + 1, de: (columna) => { const i = indice.get(columna); return i === undefined ? "" : (valores[i] ?? ""); } });
  }
  return { legible: true, filas, ignoradas: encabezado.filter((c) => c !== "" && !columnas.includes(c)) };
}

const DIAS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
// dd/mm/aaaa a AAAA-MM-DD; nulo si no es una fecha.
export function fechaDe(texto: string): string | null {
  const partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto.trim());
  if (!partes) return null;
  const [dia, mes, anio] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  const bisiesto = (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
  if (mes < 1 || mes > 12 || dia < 1 || dia > (mes === 2 && !bisiesto ? 28 : (DIAS[mes - 1] ?? 0))) return null;
  return `${partes[3]}-${partes[2]}-${partes[1]}`;
}

// Pesos con coma decimal (hasta dos decimales) y, si viene, punto de miles: a centavos. Nulo si no se puede.
// «mas_decimales» si trae más de dos decimales (no se redondea un valor del histórico).
export function pesosConComa(texto: string): Centavos | null | "mas_decimales" {
  const limpio = texto.trim();
  if (limpio === "") return CERO;
  const partes = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?$/.exec(limpio);
  if (!partes) return null;
  const decimales = partes[2] ?? "";
  if (decimales.length > 2) return "mas_decimales";
  return centavos(BigInt((partes[1] ?? "0").replace(/\./g, "")) * 100n + BigInt(decimales.padEnd(2, "0")));
}

const ES_NIT = /^\d{5,15}$/;
const ES_CUENTA = /^\d{4,10}$/;
const nombreDe = (tipo: string, prefijo: string, numero: string): string => [tipo, prefijo, numero].filter((x) => x !== "").join(" ");
const yLista = (filas: number[]): string => (filas.length === 1 ? `fila ${filas[0]}` : `filas ${filas.slice(0, -1).join(", ")} y ${filas.at(-1)}`);

// --- El movimiento ----------------------------------------------------------------------------------------------------

export function leerMovimiento(contenido: string): LecturaMovimiento {
  const tabla = leerTabla(contenido, COLUMNAS_MOVIMIENTO, COLUMNAS_OBLIGATORIAS_MOVIMIENTO, "movimiento");
  if (!tabla.legible) return tabla;
  const rechazados: Rechazo[] = [];
  const grupos = new Map<string, { tipo: string; prefijo: string; numero: string; filas: { fila: number; de: (c: string) => string }[] }>();
  for (const f of tabla.filas) {
    const tipo = f.de("tipo_documento").toUpperCase();
    const prefijo = f.de("prefijo");
    const numero = f.de("numero");
    if (tipo === "" || numero === "") {
      rechazados.push({ documento: `fila ${f.fila}`, filas: [f.fila], motivo: "no trae tipo_documento o numero" });
      continue;
    }
    const llave = `${tipo}\u0000${prefijo}\u0000${numero}`;
    const grupo = grupos.get(llave) ?? { tipo, prefijo, numero, filas: [] };
    grupo.filas.push(f);
    grupos.set(llave, grupo);
  }

  const documentos: DocumentoHistorico[] = [];
  for (const g of grupos.values()) {
    const nombre = nombreDe(g.tipo, g.prefijo, g.numero);
    const filas = g.filas.map((f) => f.fila);
    const rechazar = (motivo: string): void => { rechazados.push({ documento: nombre, filas, motivo }); };
    const renglones: RenglonHistorico[] = [];
    let motivo: string | null = null;
    let anulado: boolean | null = null;
    for (const [k, f] of g.filas.entries()) {
      const fecha = fechaDe(f.de("fecha"));
      const debito = pesosConComa(f.de("debito"));
      const credito = pesosConComa(f.de("credito"));
      const nit = f.de("tercero_nit");
      const cuenta = f.de("cuenta");
      const vence = f.de("vencimiento");
      const marca = f.de("anulado");
      const esAnulado = marca === "-1" ? true : marca === "0" || marca === "" ? false : null;
      if (fecha === null) motivo = `la fecha de la fila ${f.fila} no es dd/mm/aaaa`;
      else if (!ES_CUENTA.test(cuenta)) motivo = `la cuenta de la fila ${f.fila} no es un código del PUC (de 4 a 10 dígitos)`;
      else if (debito === "mas_decimales" || credito === "mas_decimales") motivo = `el valor de la fila ${f.fila} trae más de dos decimales`;
      else if (debito === null) motivo = `el débito de la fila ${f.fila} no es un valor en pesos`;
      else if (credito === null) motivo = `el crédito de la fila ${f.fila} no es un valor en pesos`;
      else if (debito > 0n && credito > 0n) motivo = `la fila ${f.fila} trae débito y crédito a la vez`;
      else if (nit !== "" && !ES_NIT.test(nit)) motivo = `el NIT de la fila ${f.fila} debe ir solo con números, sin dígito de verificación`;
      else if (vence !== "" && fechaDe(vence) === null) motivo = `el vencimiento de la fila ${f.fila} no es dd/mm/aaaa`;
      else if (esAnulado === null) motivo = `la columna anulado de la fila ${f.fila} debe ser -1 o 0`;
      else if (anulado !== null && anulado !== esAnulado) motivo = "unos renglones dicen anulado y otros no";
      else if (renglones[0] && renglones[0].fecha !== fecha) motivo = `trae dos fechas (${f.de("fecha")} en la fila ${f.fila})`;
      if (motivo !== null || fecha === null || debito === null || credito === null || debito === "mas_decimales" || credito === "mas_decimales") break;
      anulado = esAnulado;
      renglones.push({
        orden: k + 1, fila: f.fila, fecha, cuenta, tercero_nit: nit, tercero_nombre: f.de("tercero_nombre"), centro_costo: f.de("centro_costo"),
        detalle: f.de("detalle"), debito, credito, documento_cruce: f.de("documento_cruce"), vencimiento: vence === "" ? "" : (fechaDe(vence) ?? ""),
      });
    }
    if (motivo !== null) {
      rechazar(motivo);
      continue;
    }
    const debitos = renglones.reduce((s, r) => s + r.debito, 0n);
    const creditos = renglones.reduce((s, r) => s + r.credito, 0n);
    if (debitos !== creditos) {
      rechazar(`débitos ${formatoPesos(centavos(debitos))} y créditos ${formatoPesos(centavos(creditos))} no son iguales`);
      continue;
    }
    const conTercero = renglones.find((r) => r.tercero_nit !== "");
    const externo = g.filas.map((f) => f.de("documento_externo")).find((x) => x !== "") ?? "";
    documentos.push({
      tipo_documento: g.tipo, prefijo: g.prefijo, numero: g.numero, fecha: renglones[0]?.fecha ?? "",
      tercero_nit: conTercero?.tercero_nit ?? "", tercero_nombre: conTercero?.tercero_nombre ?? "",
      centro_costo: renglones.find((r) => r.centro_costo !== "")?.centro_costo ?? "", documento_externo: externo,
      anulado: anulado ?? false, renglones,
    });
  }
  rechazados.sort((a, b) => (a.filas[0] ?? 0) - (b.filas[0] ?? 0));
  return { legible: true, documentos, rechazados, renglones: tabla.filas.length, ignoradas: tabla.ignoradas };
}

export const miles = (n: number): string => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");

// «1.234 documentos de 2019 a 2026; 3 con problemas no entran: …» (la tarea decía «rechazados»; en pantalla esa
// palabra es de World Office, nucleo/palabras.ts). Lo que la pantalla dice al terminar la lectura.
export function resumenDeCarga(lectura: LecturaMovimiento): string {
  if (!lectura.legible) return lectura.motivo;
  const anios = lectura.documentos.map((d) => d.fecha.slice(0, 4)).sort();
  const desde = anios[0];
  const hasta = anios.at(-1);
  const cuantos = `${miles(lectura.documentos.length)} ${lectura.documentos.length === 1 ? "documento" : "documentos"}`;
  const cuando = desde === undefined ? "" : desde === hasta ? ` de ${desde}` : ` de ${desde} a ${hasta}`;
  const n = lectura.rechazados.length;
  if (n === 0) return `${cuantos}${cuando}, ninguno con problemas.`;
  const cuales = lectura.rechazados.slice(0, 5).map((r) => `${r.documento} (${yLista(r.filas)}), ${r.motivo}`).join("; ");
  return `${cuantos}${cuando}; ${miles(n)} con problemas no ${n === 1 ? "entra" : "entran"}: ${cuales}${n > 5 ? `; y ${miles(n - 5)} más` : ""}.`;
}

// Lo que se guarda: cada documento con su sede (la del centro de costo, como en el resto de la plataforma) y sus
// renglones con el dinero en centavos como texto (viaja en JSON a la base, que lo guarda en bigint).
export interface DocumentoParaGuardar {
  tipo_documento: string; prefijo: string; numero: string; fecha: string;
  tercero_nit: string | null; tercero_nombre: string | null; centro_costo: string | null; sede_id: string | null;
  documento_externo: string | null; anulado: boolean;
  renglones: {
    orden: number; fecha: string; cuenta: string; tercero_nit: string | null; tercero_nombre: string | null; centro_costo: string | null;
    sede_id: string | null; detalle: string; debito_centavos: string; credito_centavos: string; documento_cruce: string | null; vencimiento: string | null;
  }[];
}
const oNulo = (texto: string): string | null => (texto === "" ? null : texto);

export function documentosParaGuardar(documentos: readonly DocumentoHistorico[], sedes: readonly { id: string; centro_costo_wo: string }[]): DocumentoParaGuardar[] {
  const sedeDe = new Map(sedes.map((s) => [s.centro_costo_wo.trim().toUpperCase(), s.id]));
  const sede = (centro: string): string | null => (centro === "" ? null : (sedeDe.get(centro.trim().toUpperCase()) ?? null));
  return documentos.map((d) => ({
    tipo_documento: d.tipo_documento, prefijo: d.prefijo, numero: d.numero, fecha: d.fecha,
    tercero_nit: oNulo(d.tercero_nit), tercero_nombre: oNulo(d.tercero_nombre), centro_costo: oNulo(d.centro_costo), sede_id: sede(d.centro_costo),
    documento_externo: oNulo(d.documento_externo), anulado: d.anulado,
    renglones: d.renglones.map((r) => ({
      orden: r.orden, fecha: r.fecha, cuenta: r.cuenta, tercero_nit: oNulo(r.tercero_nit), tercero_nombre: oNulo(r.tercero_nombre),
      centro_costo: oNulo(r.centro_costo), sede_id: sede(r.centro_costo), detalle: r.detalle,
      debito_centavos: r.debito.toString(), credito_centavos: r.credito.toString(), documento_cruce: oNulo(r.documento_cruce), vencimiento: oNulo(r.vencimiento),
    })),
  }));
}

// La suma del movimiento por cuenta (débitos menos créditos), sin los anulados. La base hace lo mismo
// (historico_por_cuenta, migración 150).
export function sumaPorCuenta(documentos: readonly DocumentoHistorico[]): Map<string, Centavos> {
  const suma = new Map<string, Centavos>();
  for (const d of documentos) {
    if (d.anulado) continue;
    for (const r of d.renglones) suma.set(r.cuenta, centavos((suma.get(r.cuenta) ?? CERO) + r.debito - r.credito));
  }
  return suma;
}

// --- Los saldos al corte ----------------------------------------------------------------------------------------------

export interface SaldoMigrado {
  corte: string;
  cuenta: string;
  tercero_nit: string;
  centro_costo: string;
  saldo: Centavos; // débito menos crédito
}

export function leerSaldos(contenido: string): { legible: true; saldos: SaldoMigrado[] } | { legible: false; motivo: string } {
  const tabla = leerTabla(contenido, COLUMNAS_SALDOS, OBLIGATORIAS_SALDOS, "saldos al corte");
  if (!tabla.legible) return tabla;
  const saldos: SaldoMigrado[] = [];
  for (const f of tabla.filas) {
    const corte = fechaDe(f.de("fecha_corte"));
    const debito = pesosConComa(f.de("saldo_debito"));
    const credito = pesosConComa(f.de("saldo_credito"));
    if (corte === null) return { legible: false, motivo: `La fecha de corte de la fila ${f.fila} del archivo de saldos no es dd/mm/aaaa.` };
    if (!ES_CUENTA.test(f.de("cuenta"))) return { legible: false, motivo: `La cuenta de la fila ${f.fila} del archivo de saldos no es un código del PUC.` };
    if (typeof debito !== "bigint" || typeof credito !== "bigint") return { legible: false, motivo: `El saldo de la fila ${f.fila} del archivo de saldos no es un valor en pesos con dos decimales a lo sumo.` };
    saldos.push({ corte, cuenta: f.de("cuenta"), tercero_nit: f.de("tercero_nit"), centro_costo: f.de("centro_costo"), saldo: restar(debito, credito) });
  }
  return { legible: true, saldos };
}

export interface ControlDeCuenta {
  cuenta: string;
  movimiento: Centavos; // suma del movimiento histórico: débitos menos créditos
  migrado: Centavos; // saldo al corte (la suma de sus terceros y centros de costo)
  diferencia: Centavos; // migrado menos movimiento
  cuadra: boolean;
}

// La suma del movimiento de cada cuenta debe igualar su saldo al corte. Si no, se muestra la diferencia.
export function controlDeSaldos(movimiento: ReadonlyMap<string, Centavos>, saldos: readonly SaldoMigrado[]): ControlDeCuenta[] {
  const migrado = new Map<string, Centavos>();
  for (const s of saldos) migrado.set(s.cuenta, centavos((migrado.get(s.cuenta) ?? CERO) + s.saldo));
  const cuentas = [...new Set([...movimiento.keys(), ...migrado.keys()])].sort();
  return cuentas.map((cuenta) => {
    const suma = movimiento.get(cuenta) ?? CERO;
    const saldo = migrado.get(cuenta) ?? CERO;
    const diferencia = restar(saldo, suma);
    return { cuenta, movimiento: suma, migrado: saldo, diferencia, cuadra: diferencia === CERO };
  });
}

// --- R43 · El cuadre contra los saldos iniciales de la nube ---------------------------------------------------------
// Por cuenta y tercero, el saldo del histórico (débitos menos créditos, sin anulados, hasta el corte) contra el saldo
// inicial que World Office Cloud cargó al corte (documento SI; el centro de costo se suma). Por tipo y mes, cuántos
// documentos hay y si la numeración de cada tipo tiene huecos. Cada diferencia lleva su razón probable, de tres clases
// que se reconocen por su forma, y lo que no se parece a ninguna queda «sin explicar», a la vista (plan, parte 4):
//   · tercero con otro NIT: en la misma cuenta, el saldo de un tercero que la nube no tiene es igual al de un tercero
//     que el histórico no tiene;
//   · cuenta reclasificada: el saldo de una cuenta que la nube no tiene está, igual y con el mismo tercero, en una
//     cuenta que el histórico no tiene;
//   · documento que falta: lo que queda, si la numeración de algún tipo tiene un hueco.
// La razón es probable, no un hecho: la confirma el contador en el escritorio.

export interface SaldoPorCuentaYTercero { cuenta: string; tercero_nit: string; saldo: Centavos }
export interface Numeracion { tipo_documento: string; prefijo: string; mes: string; numeros: string[] } // mes AAAA-MM
// diferencia: nube menos histórico. enHistorico y enNube: si el par está en ese lado, aunque su saldo sea cero.
export interface FilaDeCuadre { cuenta: string; tercero_nit: string; historico: Centavos; nube: Centavos; diferencia: Centavos; enHistorico: boolean; enNube: boolean }
export interface Hueco { tipo_documento: string; prefijo: string; numero: string; antes: { numero: string; mes: string }; despues: { numero: string; mes: string } }
export type ClaseDeDiferencia = "documento_que_falta" | "tercero_con_otro_nit" | "cuenta_reclasificada" | "sin_explicar";
export interface DiferenciaDeCuadre { clase: ClaseDeDiferencia; titulo: string; razon: string; filas: FilaDeCuadre[]; huecos: Hueco[] }
// numeracion: si se revisó y qué dio. Con más de 20 saltos no se listan: parece otra numeración.
export type EstadoDeNumeracion = "seguida" | "con_huecos" | "muchos_huecos" | "no_numerica" | "un_documento";
export interface ConteoPorTipo { tipo_documento: string; prefijo: string; total: number; meses: { mes: string; documentos: number }[]; huecos: Hueco[]; numeracion: EstadoDeNumeracion }
export interface Cuadre {
  corte: string | null; // nulo sin saldos de la nube
  comparadas: number; // cuántas parejas de cuenta y tercero se compararon
  cuadran: number;
  diferencias: DiferenciaDeCuadre[];
  conteo: ConteoPorTipo[];
  cuadra: boolean;
}

// Lo mismo que hace la base (historico_por_cuenta_y_tercero, migración 152), para las pruebas sin base.
export function saldosPorCuentaYTercero(documentos: readonly DocumentoHistorico[], corte?: string): SaldoPorCuentaYTercero[] {
  const suma = new Map<string, SaldoPorCuentaYTercero>();
  for (const d of documentos) {
    if (d.anulado || (corte !== undefined && d.fecha > corte)) continue;
    for (const r of d.renglones) {
      const llave = `${r.cuenta}\u0000${r.tercero_nit}`;
      const actual = suma.get(llave) ?? { cuenta: r.cuenta, tercero_nit: r.tercero_nit, saldo: CERO };
      suma.set(llave, { ...actual, saldo: centavos(actual.saldo + r.debito - r.credito) });
    }
  }
  return [...suma.values()];
}

// Lo mismo que hace la base (historico_numeracion, migración 152): los números de cada tipo y prefijo, por mes.
export function numeracionDe(documentos: readonly DocumentoHistorico[]): Numeracion[] {
  const grupos = new Map<string, Numeracion>();
  for (const d of documentos) {
    const mes = d.fecha.slice(0, 7);
    const llave = `${d.tipo_documento}\u0000${d.prefijo}\u0000${mes}`;
    const g = grupos.get(llave) ?? { tipo_documento: d.tipo_documento, prefijo: d.prefijo, mes, numeros: [] };
    g.numeros.push(d.numero);
    grupos.set(llave, g);
  }
  return [...grupos.values()];
}

const NOMBRE_DEL_MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const mesLargo = (mes: string): string => `${NOMBRE_DEL_MES[Number(mes.slice(5, 7)) - 1] ?? mes} de ${mes.slice(0, 4)}`;
const TIPOS_EN_PALABRAS: Record<string, string> = { FC: "las compras", CE: "los egresos", NC: "las notas de contabilidad", NO: "la nómina", FV: "las ventas", RC: "los recibos de caja", NCC: "las notas crédito de compra", SA: "las salidas de almacén" };
const enPalabras = (tipo: string): string => TIPOS_EN_PALABRAS[tipo] ?? `los documentos ${tipo}`;
const yLosDemas = (cosas: readonly string[]): string => (cosas.length <= 1 ? (cosas[0] ?? "") : `${cosas.slice(0, -1).join(", ")} y ${cosas.at(-1) ?? ""}`);
const conTercero = (nit: string, nombres: ReadonlyMap<string, string>): string => (nit === "" ? "sin tercero" : `${nombres.get(nit) ? `${nombres.get(nit) ?? ""}, ` : ""}NIT ${nit}`);
const MAXIMO_DE_HUECOS = 20; // por tipo: más que eso no es un documento que falta, es otra numeración

// El conteo por tipo y mes, y los huecos de la numeración de cada tipo y prefijo (solo si todos sus números son enteros).
function conteoYHuecos(numeracion: readonly Numeracion[]): ConteoPorTipo[] {
  const porTipo = new Map<string, Numeracion[]>();
  for (const n of numeracion) {
    const llave = `${n.tipo_documento}\u0000${n.prefijo}`;
    porTipo.set(llave, [...(porTipo.get(llave) ?? []), n]);
  }
  const conteo: ConteoPorTipo[] = [];
  for (const grupo of porTipo.values()) {
    const { tipo_documento, prefijo } = grupo[0] ?? { tipo_documento: "", prefijo: "" };
    const meses = grupo.map((g) => ({ mes: g.mes, documentos: g.numeros.length })).sort((a, b) => a.mes.localeCompare(b.mes));
    const numeros = grupo.flatMap((g) => g.numeros.map((numero) => ({ numero, mes: g.mes })));
    const huecos: Hueco[] = [];
    const numerica = numeros.every((x) => /^\d{1,15}$/.test(x.numero));
    if (numeros.length > 1 && numerica) {
      const orden = [...numeros].sort((a, b) => (BigInt(a.numero) < BigInt(b.numero) ? -1 : BigInt(a.numero) > BigInt(b.numero) ? 1 : 0));
      for (let k = 1; k < orden.length && huecos.length <= MAXIMO_DE_HUECOS; k += 1) {
        const antes = orden[k - 1];
        const despues = orden[k];
        if (!antes || !despues) continue;
        for (let n = BigInt(antes.numero) + 1n; n < BigInt(despues.numero) && huecos.length <= MAXIMO_DE_HUECOS; n += 1n) {
          huecos.push({ tipo_documento, prefijo, numero: n.toString(), antes, despues });
        }
      }
    }
    const muchos = huecos.length > MAXIMO_DE_HUECOS;
    const numeracion: EstadoDeNumeracion = numeros.length <= 1 ? "un_documento" : !numerica ? "no_numerica" : muchos ? "muchos_huecos" : huecos.length > 0 ? "con_huecos" : "seguida";
    conteo.push({ tipo_documento, prefijo, total: numeros.length, meses, huecos: muchos ? [] : huecos, numeracion });
  }
  return conteo.sort((a, b) => a.tipo_documento.localeCompare(b.tipo_documento) || a.prefijo.localeCompare(b.prefijo));
}

export function cuadreContraLaNube(
  historico: readonly SaldoPorCuentaYTercero[],
  nube: readonly SaldoMigrado[],
  numeracion: readonly Numeracion[],
  nombres: ReadonlyMap<string, string> = new Map(),
): Cuadre {
  const conteo = conteoYHuecos(numeracion);
  const corte = [...new Set(nube.map((s) => s.corte))].sort().at(-1) ?? null;
  if (corte === null) return { corte, comparadas: 0, cuadran: 0, diferencias: [], conteo, cuadra: false };

  // Las dos columnas, por cuenta y tercero (la nube puede traer el mismo par en varios centros de costo).
  const llave = (cuenta: string, nit: string): string => `${cuenta}\u0000${nit}`;
  const pares = new Map<string, FilaDeCuadre>();
  const sumar = (cuenta: string, nit: string, lado: "historico" | "nube", valor: Centavos): void => {
    const f = pares.get(llave(cuenta, nit)) ?? { cuenta, tercero_nit: nit, historico: CERO, nube: CERO, diferencia: CERO, enHistorico: false, enNube: false };
    f[lado] = centavos(f[lado] + valor);
    if (lado === "historico") f.enHistorico = true;
    else f.enNube = true;
    f.diferencia = restar(f.nube, f.historico);
    pares.set(llave(cuenta, nit), f);
  };
  for (const h of historico) sumar(h.cuenta, h.tercero_nit, "historico", h.saldo);
  for (const s of nube) if (s.corte === corte) sumar(s.cuenta, s.tercero_nit, "nube", s.saldo);
  const todas = [...pares.values()].filter((f) => f.historico !== CERO || f.nube !== CERO);
  const distintas = todas.filter((f) => f.diferencia !== CERO).sort((a, b) => a.cuenta.localeCompare(b.cuenta) || a.tercero_nit.localeCompare(b.tercero_nit));
  const usadas = new Set<FilaDeCuadre>();
  const soloHistorico = (f: FilaDeCuadre): boolean => f.nube === CERO && f.historico !== CERO;
  const soloNube = (f: FilaDeCuadre): boolean => f.historico === CERO && f.nube !== CERO;
  // La pareja de `a` que cumple `es`, si es una sola.
  const parejaDe = (a: FilaDeCuadre, es: (b: FilaDeCuadre) => boolean): FilaDeCuadre | null => {
    const candidatas = distintas.filter((b) => !usadas.has(b) && b !== a && soloNube(b) && b.nube === a.historico && es(b));
    return candidatas.length === 1 ? (candidatas[0] ?? null) : null;
  };
  const diferencias: DiferenciaDeCuadre[] = [];

  // 1. Tercero con otro NIT.
  const porNit = new Map<string, { de: string; a: string; filas: FilaDeCuadre[] }>();
  for (const a of distintas) {
    if (usadas.has(a) || !soloHistorico(a) || a.tercero_nit === "") continue;
    const b = parejaDe(a, (x) => x.cuenta === a.cuenta && x.tercero_nit !== "" && x.tercero_nit !== a.tercero_nit);
    if (!b) continue;
    usadas.add(a).add(b);
    const k = `${a.tercero_nit}>${b.tercero_nit}`;
    const g = porNit.get(k) ?? { de: a.tercero_nit, a: b.tercero_nit, filas: [] };
    g.filas.push(a, b);
    porNit.set(k, g);
  }
  for (const g of porNit.values()) {
    const cuentas = yLosDemas([...new Set(g.filas.map((f) => f.cuenta))]);
    const nombre = nombres.get(g.de);
    const conDigito = g.a.length === g.de.length + 1 && g.a.startsWith(g.de);
    diferencias.push({
      clase: "tercero_con_otro_nit",
      titulo: `${nombre ?? `El tercero ${g.de}`} está en la nube con el NIT ${g.a}`,
      razon: `En ${cuentas.includes(" y ") ? "las cuentas" : "la cuenta"} ${cuentas}, el saldo del NIT ${g.de} en el histórico es el mismo que tiene el NIT ${g.a} en la nube, y ninguno está en los dos lados. ${
        conDigito ? `El NIT de la nube es el del histórico con un dígito más al final: probablemente el dígito de verificación, que no va en el número. ` : "Probablemente el tercero se creó en la nube con otro número. "
      }Los valores están bien; se corrige la identificación del tercero en World Office Cloud.`,
      filas: g.filas,
      huecos: [],
    });
  }

  // 2. Cuenta reclasificada.
  const porCuenta = new Map<string, { de: string; a: string; filas: FilaDeCuadre[] }>();
  for (const a of distintas) {
    if (usadas.has(a) || !soloHistorico(a)) continue;
    const b = parejaDe(a, (x) => x.cuenta !== a.cuenta && x.tercero_nit === a.tercero_nit);
    if (!b) continue;
    usadas.add(a).add(b);
    const k = `${a.cuenta}>${b.cuenta}`;
    const g = porCuenta.get(k) ?? { de: a.cuenta, a: b.cuenta, filas: [] };
    g.filas.push(a, b);
    porCuenta.set(k, g);
  }
  for (const g of porCuenta.values()) {
    const terceros = yLosDemas([...new Set(g.filas.map((f) => conTercero(f.tercero_nit, nombres)))]);
    diferencias.push({
      clase: "cuenta_reclasificada",
      titulo: `La cuenta ${g.de} está en la nube como ${g.a}`,
      razon: `El saldo de la cuenta ${g.de} (${terceros}) no está en la nube, y la cuenta ${g.a}, que el histórico no tiene, trae el mismo valor. Probablemente se reclasificó al migrar. Si fue a propósito, se anota en el acta; si no, se corrige con una nota de contabilidad en World Office Cloud.`,
      filas: g.filas,
      huecos: [],
    });
  }

  // 3. Lo que queda: el documento que falta, si la numeración tiene huecos; si no, sin explicar.
  const quedan = distintas.filter((f) => !usadas.has(f));
  const huecos = conteo.flatMap((c) => c.huecos);
  if (huecos.length > 0) {
    const nombreDe = (h: Hueco): string => [h.tipo_documento, h.prefijo, h.numero].filter((x) => x !== "").join(" ");
    const cuales = yLosDemas(huecos.map((h) => `${nombreDe(h)}, de ${mesLargo(h.antes.mes === h.despues.mes ? h.antes.mes : h.despues.mes)}`));
    const saltos = yLosDemas(huecos.map((h) => `${enPalabras(h.tipo_documento)} salta del ${[h.tipo_documento, h.prefijo, h.antes.numero].filter((x) => x !== "").join(" ")} (${mesLargo(h.antes.mes)}) al ${[h.tipo_documento, h.prefijo, h.despues.numero].filter((x) => x !== "").join(" ")} (${mesLargo(h.despues.mes)})`));
    const cuentas = yLosDemas([...new Set(quedan.map((f) => f.cuenta))]);
    const suma = quedan.reduce((s, f) => s + f.diferencia, 0n);
    diferencias.push({
      clase: "documento_que_falta",
      titulo: huecos.length === 1 ? `Falta en el histórico un documento: ${cuales}` : `Faltan ${huecos.length} documentos en el histórico`,
      razon: `${huecos.length === 1 ? "" : `Son ${cuales}. `}La numeración de ${saltos}: ${huecos.length === 1 ? "ese documento no vino" : "esos documentos no vinieron"} en la exportación del movimiento. ${
        quedan.length === 0
          ? "Las cuentas cuadran sin él: puede ser un número anulado o que no se usó."
          : `Lo que no cuadra en ${quedan.length === 1 ? "la cuenta" : "las cuentas"} ${cuentas}${suma === 0n ? ", y se compensa entre ellas como un documento entero," : ""} es probablemente eso.`
      } Se exporta otra vez del escritorio y se carga: lo que ya está no se repite.`,
      filas: quedan,
      huecos,
    });
  } else if (quedan.length > 0) {
    diferencias.push({
      clase: "sin_explicar",
      titulo: `${quedan.length === 1 ? "Una cuenta no cuadra" : `${quedan.length} cuentas y terceros no cuadran`} sin una razón a la vista`,
      razon: "No se parecen a un tercero con otro NIT, a una cuenta reclasificada ni a un documento que falta. Las revisa el contador en el escritorio; si nadie las explica, quedan en el acta y no se ajustan solas.",
      filas: quedan,
      huecos: [],
    });
  }

  return { corte, comparadas: todas.length, cuadran: todas.length - distintas.length, diferencias, conteo, cuadra: diferencias.length === 0 };
}

// --- Las partidas abiertas al corte -----------------------------------------------------------------------------------

export interface PartidaDelHistorico {
  tercero_nit: string;
  tercero_nombre: string;
  tipo_documento: string;
  prefijo: string;
  numero: string;
  documento_externo: string;
  fecha: string;
  vencimiento: string;
  centro_costo: string;
  saldo: Centavos;
}

export function leerPartidas(contenido: string): { legible: true; partidas: PartidaDelHistorico[] } | { legible: false; motivo: string } {
  const tabla = leerTabla(contenido, COLUMNAS_PARTIDAS, OBLIGATORIAS_PARTIDAS, "partidas abiertas");
  if (!tabla.legible) return tabla;
  const partidas: PartidaDelHistorico[] = [];
  for (const f of tabla.filas) {
    const fecha = fechaDe(f.de("fecha"));
    const vence = fechaDe(f.de("vencimiento"));
    const saldo = pesosConComa(f.de("saldo"));
    if (fecha === null || vence === null) return { legible: false, motivo: `La fecha o el vencimiento de la fila ${f.fila} del archivo de partidas no es dd/mm/aaaa.` };
    if (!ES_NIT.test(f.de("tercero_nit"))) return { legible: false, motivo: `El NIT de la fila ${f.fila} del archivo de partidas debe ir solo con números, sin dígito de verificación.` };
    if (typeof saldo !== "bigint" || saldo <= 0n) return { legible: false, motivo: `El saldo de la fila ${f.fila} del archivo de partidas no es un valor en pesos mayor que cero.` };
    partidas.push({
      tercero_nit: f.de("tercero_nit"), tercero_nombre: f.de("tercero_nombre"), tipo_documento: f.de("tipo_documento").toUpperCase(), prefijo: f.de("prefijo"),
      numero: f.de("numero"), documento_externo: f.de("documento_externo"), fecha, vencimiento: vence, centro_costo: f.de("centro_costo"), saldo,
    });
  }
  return { legible: true, partidas };
}

// El número con que se conoce la factura afuera: el del proveedor si lo trae, si no el de World Office.
export const numeroDePartida = (p: PartidaDelHistorico): string => p.documento_externo || [p.prefijo, p.numero].filter((x) => x !== "").join("-");

// Las facturas abiertas al corte, como las cruza egresos: con la sede de su centro de costo y una llave propia.
// Una partida de un centro de costo que la plataforma no conoce no se asigna a ninguna sede.
export function partidasParaMotor(partidas: readonly PartidaDelHistorico[], sedes: readonly { id: string; centro_costo_wo: string }[]): PartidaAbierta[] {
  const sedeDe = new Map(sedes.map((s) => [s.centro_costo_wo.trim().toUpperCase(), s.id]));
  return partidas.flatMap((p) => {
    const sede_id = sedeDe.get(p.centro_costo.trim().toUpperCase());
    const numero = numeroDePartida(p);
    return sede_id ? [{ llave: llaveDePartida(p.tercero_nit, numero), numero, nit: p.tercero_nit, sede_id, fecha: p.fecha, valor: p.saldo }] : [];
  });
}

export const llaveDePartida = (nit: string, documento: string): string => `partida:${nit}:${documento}`;

// --- La búsqueda ------------------------------------------------------------------------------------------------------

export interface Busqueda {
  nit?: string; // el NIT entero: usa el índice por tercero
  nombre?: string; // un pedazo del nombre: primero se buscan sus NIT entre los terceros del histórico
  tipo?: string;
  prefijo?: string;
  numero?: string;
  desde?: string; // AAAA-MM-DD
  hasta?: string;
  sede?: string; // id de la sede
}

const ES_FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const ES_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ES_TIPO = /^[A-Za-z]{1,4}$/;

// Lo que viene en la dirección (?tercero=&documento=&desde=&hasta=&sede=), limpio. Lo que no sirve se descarta.
export function busquedaDe(parametros: Record<string, string | undefined>): Busqueda {
  const limpio = (clave: string): string => (parametros[clave] ?? "").trim().slice(0, 60);
  const b: Busqueda = {};
  const tercero = limpio("tercero");
  if (/^\d{5,15}$/.test(tercero)) b.nit = tercero;
  else if (/[\p{L}\d]{2,}/u.test(tercero)) b.nombre = tercero.replace(/[%_\\,()]/g, " ").replace(/\s+/g, " ").trim();
  const documento = limpio("documento").split(/\s+/).filter((x) => x !== "");
  if (documento.length === 1 && /^[\w-]+$/.test(documento[0] ?? "")) b.numero = documento[0];
  else if (documento.length === 2 && ES_TIPO.test(documento[0] ?? "")) Object.assign(b, { tipo: documento[0]?.toUpperCase(), numero: documento[1] });
  else if (documento.length === 3 && ES_TIPO.test(documento[0] ?? "")) Object.assign(b, { tipo: documento[0]?.toUpperCase(), prefijo: documento[1], numero: documento[2] });
  const desde = limpio("desde");
  const hasta = limpio("hasta");
  if (ES_FECHA_ISO.test(desde)) b.desde = desde;
  if (ES_FECHA_ISO.test(hasta)) b.hasta = hasta;
  const sede = limpio("sede");
  if (ES_ID.test(sede)) b.sede = sede.toLowerCase();
  return b;
}

// --- Lo que se le pide a la empresa (R42, estado «sin nada cargado») ---------------------------------------------------
// De qué informe del escritorio sale cada archivo, según R23 (docs/migracion/formatos-world-office.md, «Los informes del
// escritorio»). Los informes están verificados en la documentación pública; el menú exacto y sus columnas, no [S].
export const QUE_PEDIR: readonly { archivo: string; deDonde: string }[] = [
  { archivo: "Movimiento contable de todos los años", deDonde: "el libro auxiliar del escritorio con «mostrar solo el movimiento», exportado a Excel y guardado como CSV con punto y coma. Es el histórico entero, renglón por renglón." },
  { archivo: "Saldos al corte", deDonde: "el balance de prueba por tercero a la fecha de corte, el mismo que World Office lleva a la nube como saldo inicial." },
  { archivo: "Partidas abiertas al corte", deDonde: "el estado de cuenta 30-60-90 de proveedores, factura por factura. Egresos las cruza con los pagos que llegan después." },
  // R43: de World Office Cloud, no del escritorio. Que World Office lo entregue como archivo es supuesto (D134).
  { archivo: "Saldos iniciales de la nube", deDonde: "de World Office Cloud: los saldos con que arrancó al corte, por cuenta, tercero y centro de costo, con las mismas columnas de los saldos al corte. Es la plantilla de saldos iniciales que World Office carga al migrar; con ella se hace el cuadre." },
];
export const AVISO_DEL_FORMATO = "Las columnas son las mismas para los dos archivos de saldos. El escritorio no publica cómo exporta: cuando llegue la exportación real, se traduce a este formato y se dice lo que falte.";
