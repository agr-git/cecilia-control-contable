// Estado de cierre por sede y módulo, para la grilla de la dueña y la lista del colaborador.
// Funciones puras: reciben las filas ya leídas (con los permisos de quien mira) y la fecha de hoy.
import { fraseDelCupo } from "../conector-wo/frases";
import { diasEntre, esperadasDe, fechaDeCorte, fechaLarga, MESES, mesLargo } from "./calendario";
import { esperanTuDecision, type TonoDeVeredicto, type Veredicto } from "./veredicto";

const DIA_MS = 86_400_000;
const diaSiguiente = (fecha: string): string => new Date(Date.parse(`${fecha}T00:00:00Z`) + DIA_MS).toISOString().slice(0, 10);
import { MODULOS_CON_PERIODO, type ClaveModulo } from "./permisos";

export type EstadoCelda = "cerrado" | "al_dia" | "con_pendientes" | "atrasado";

// Los cuatro datos de los que sale el estado, más las fuentes cargadas que nadie ha procesado.
export interface DatosCelda {
  cerrado: boolean;
  tiposCargados: readonly string[];
  porRevisar: number;
  necesitanAtencion: number;
  sinProcesar: number;
  // R6: las ventas de la sede salen de World Office POS: no se espera su archivo.
  ventasDeWorldOffice?: boolean;
  // R6: el primer día con ventas que la sede no ha cuadrado (solo en conciliación). Su caja se cuadra al día siguiente.
  cajaSinCuadrarDesde?: string | null;
  diasSinCuadrar?: number;
}

export interface Celda {
  estado: EstadoCelda;
  texto: string; // el estado con palabras: nunca depende solo del color
  diasDeAtraso: number;
  detalle: string[];
}

const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;

// `abiertaEl` es el día en que abrió la sede. Un corte anterior a ese día no cuenta como atraso de la sede:
// el plazo de lo que le falta empieza el día en que abrió.
export function estadoDeCelda(modulo: string, periodo: string, datos: DatosCelda, hoy: string, abiertaEl?: string): Celda {
  if (datos.cerrado) return { estado: "cerrado", texto: "Cerrado", diasDeAtraso: 0, detalle: [] };

  const detalle: string[] = [];
  let diasDeAtraso = 0;
  let faltan = 0;
  for (const esperada of esperadasDe(modulo)) {
    if (datos.tiposCargados.includes(esperada.tipo)) continue;
    if (esperada.tipo === "ventas" && datos.ventasDeWorldOffice) continue;
    faltan += 1;
    const corte = fechaDeCorte(periodo, esperada.diaDeCorte);
    const abrioDespues = abiertaEl !== undefined && abiertaEl > corte;
    const dias = diasEntre(abrioDespues ? abiertaEl : corte, hoy);
    diasDeAtraso = Math.max(diasDeAtraso, dias);
    detalle.push(`Falta: ${esperada.nombre.toLowerCase()} (${abrioDespues ? `la sede abrió el ${fechaLarga(abiertaEl)}` : `${dias > 0 ? "venció" : "vence"} el ${fechaLarga(corte)}`})`);
  }
  if (modulo === "conciliacion" && datos.cajaSinCuadrarDesde) {
    faltan += 1;
    const dias = diasEntre(diaSiguiente(datos.cajaSinCuadrarDesde), hoy);
    diasDeAtraso = Math.max(diasDeAtraso, dias);
    const mas = (datos.diasSinCuadrar ?? 1) - 1;
    detalle.push(`Falta: cuadrar la caja del ${fechaLarga(datos.cajaSinCuadrarDesde)}${mas > 0 ? ` y ${plural(mas, "día más", "días más")}` : ""}`);
  }
  if (datos.porRevisar > 0) detalle.push(`${datos.porRevisar} por revisar`);
  if (datos.necesitanAtencion > 0) detalle.push(plural(datos.necesitanAtencion, "necesita atención", "necesitan atención"));
  if (datos.sinProcesar > 0) detalle.push(plural(datos.sinProcesar, "fuente sin procesar", "fuentes sin procesar"));

  if (diasDeAtraso > 0) {
    return { estado: "atrasado", texto: `Atrasado ${plural(diasDeAtraso, "día", "días")}`, diasDeAtraso, detalle };
  }
  if (faltan > 0 || datos.porRevisar > 0 || datos.necesitanAtencion > 0 || datos.sinProcesar > 0) {
    return { estado: "con_pendientes", texto: "Con pendientes", diasDeAtraso: 0, detalle };
  }
  return { estado: "al_dia", texto: "Al día", diasDeAtraso: 0, detalle };
}

export interface EntradaGrilla {
  sedes: readonly { id: string; nombre: string; abierta_el?: string }[];
  periodo: string;
  hoy: string;
  periodos: readonly { sede_id: string; modulo: string; estado: string }[];
  fuentes: readonly { sede_id: string | null; modulo: string; tipo: string; estado: string }[];
  documentos: readonly { sede_id: string; modulo: string; estado: string }[];
  excepciones: readonly { sede_id: string | null; modulo: string }[]; // solo las abiertas
  // R6: las sedes que venden con World Office POS, y los días con ventas sin cuadrar de cada sede.
  ventasDeWorldOffice?: readonly string[];
  sinCuadrar?: readonly { sede_id: string; fecha: string }[];
}

export interface Grilla {
  modulos: readonly ClaveModulo[];
  filas: { sede: { id: string; nombre: string }; celdas: Partial<Record<ClaveModulo, Celda>> }[];
  totales: { porRevisar: number; necesitanAtencion: number; porEnviar: number };
}

export function armarGrilla(entrada: EntradaGrilla): Grilla {
  const filas = entrada.sedes.map((sede) => {
    const celdas: Partial<Record<ClaveModulo, Celda>> = {};
    for (const modulo of MODULOS_CON_PERIODO) {
      const fuentes = entrada.fuentes.filter((f) => f.sede_id === sede.id && f.modulo === modulo);
      celdas[modulo] = estadoDeCelda(
        modulo,
        entrada.periodo,
        {
          cerrado: entrada.periodos.some((p) => p.sede_id === sede.id && p.modulo === modulo && p.estado === "cerrado"),
          tiposCargados: fuentes.map((f) => f.tipo),
          porRevisar: entrada.documentos.filter((d) => d.sede_id === sede.id && d.modulo === modulo && d.estado === "en_revision").length,
          necesitanAtencion: entrada.excepciones.filter((x) => x.sede_id === sede.id && x.modulo === modulo).length,
          sinProcesar: fuentes.filter((f) => f.estado === "pendiente").length,
          ventasDeWorldOffice: (entrada.ventasDeWorldOffice ?? []).includes(sede.id),
          ...cajaDe(entrada.sinCuadrar ?? [], sede.id),
        },
        entrada.hoy,
        sede.abierta_el,
      );
    }
    return { sede: { id: sede.id, nombre: sede.nombre }, celdas };
  });

  return {
    modulos: MODULOS_CON_PERIODO,
    filas,
    totales: {
      porRevisar: entrada.documentos.filter((d) => d.estado === "en_revision").length,
      necesitanAtencion: entrada.excepciones.length,
      // Aprobado y todavía sin confirmar por World Office.
      porEnviar: entrada.documentos.filter((d) => d.estado === "aprobado" || d.estado === "en_cola" || d.estado === "incierto").length,
    },
  };
}

// El primer día sin cuadrar de una sede y cuántos son.
export function cajaDe(sinCuadrar: readonly { sede_id: string; fecha: string }[], sede: string): { cajaSinCuadrarDesde: string | null; diasSinCuadrar: number } {
  const fechas = sinCuadrar.filter((x) => x.sede_id === sede).map((x) => x.fecha).sort();
  return { cajaSinCuadrarDesde: fechas[0] ?? null, diasSinCuadrar: fechas.length };
}

export interface PendienteDeSede {
  modulo: ClaveModulo;
  tipo: string;
  nombre: string;
  corte: string;
  estado: "cargado" | "falta" | "atrasado";
  diasDeAtraso: number;
  procesado: boolean;
}

const ORDEN: Record<PendienteDeSede["estado"], number> = { atrasado: 0, falta: 1, cargado: 2 };

// Lo que una sede debe cargar en el mes, para los módulos sobre los que su colaborador carga.
export function pendientesDeSede(entrada: {
  modulos: readonly string[];
  periodo: string;
  hoy: string;
  fuentes: readonly { modulo: string; tipo: string; estado: string }[];
  abiertaEl?: string; // el día en que abrió la sede: lo anterior no cuenta como atraso
  ventasDeWorldOffice?: boolean; // R6: sus ventas se leen de World Office POS
}): PendienteDeSede[] {
  const lista: PendienteDeSede[] = [];
  for (const modulo of MODULOS_CON_PERIODO) {
    if (!entrada.modulos.includes(modulo)) continue;
    for (const esperada of esperadasDe(modulo)) {
      if (esperada.tipo === "ventas" && entrada.ventasDeWorldOffice) continue;
      const corte = fechaDeCorte(entrada.periodo, esperada.diaDeCorte);
      const cargadas = entrada.fuentes.filter((f) => f.modulo === modulo && f.tipo === esperada.tipo);
      const desde = entrada.abiertaEl !== undefined && entrada.abiertaEl > corte ? entrada.abiertaEl : corte;
      const dias = Math.max(0, diasEntre(desde, entrada.hoy));
      lista.push({
        modulo,
        tipo: esperada.tipo,
        nombre: esperada.nombre,
        corte,
        estado: cargadas.length > 0 ? "cargado" : dias > 0 ? "atrasado" : "falta",
        diasDeAtraso: cargadas.length > 0 ? 0 : dias,
        procesado: cargadas.length > 0 && cargadas.every((f) => f.estado === "procesada"),
      });
    }
  }
  return lista.sort((a, b) => ORDEN[a.estado] - ORDEN[b.estado] || b.diasDeAtraso - a.diasDeAtraso);
}

// R28 · Las cifras del mes de cada sede, para «Tus sedes» del inicio de la dueña. Llegan sumadas por sede, rubro y día
// (cifras_por_sede, migración 133), en centavos como texto; aquí se suman con bigint. Desde el día en que una sede
// deja de operar (R27, `cerrada_desde`) nada suyo cuenta. «Toda la empresa» es la suma de las sedes que se miran.
export type RubroDeCifra = "ventas" | "compras" | "nomina" | "ica" | "enviados";

export interface CifrasDelMes {
  ventas: string;
  compras: string;
  nomina: string;
  ica: string;
  enviados: { documentos: number; centavos: string };
}

export interface FilaDeCifra {
  sede_id: string;
  rubro: string;
  fecha: string;
  centavos: string | number | bigint;
  documentos: number;
}

const RUBROS_EN_PESOS = ["ventas", "compras", "nomina", "ica"] as const;

export function cifrasPorSede(entrada: {
  sedes: readonly { id: string; nombre: string; cerrada_desde?: string | null }[];
  filas: readonly FilaDeCifra[];
}): { sedes: (CifrasDelMes & { id: string; nombre: string })[]; empresa: CifrasDelMes } {
  const vacia = () => ({ ventas: 0n, compras: 0n, nomina: 0n, ica: 0n, enviados: 0n, documentos: 0 });
  const suma = new Map(entrada.sedes.map((s) => [s.id, vacia()]));
  const hasta = new Map(entrada.sedes.map((s) => [s.id, s.cerrada_desde ? String(s.cerrada_desde).slice(0, 10) : null]));
  const total = vacia();
  for (const f of entrada.filas) {
    const s = suma.get(f.sede_id);
    if (!s) continue;
    const corte = hasta.get(f.sede_id);
    if (corte && String(f.fecha).slice(0, 10) >= corte) continue;
    const valor = BigInt(typeof f.centavos === "bigint" ? f.centavos : String(f.centavos));
    if (f.rubro === "enviados") {
      s.enviados += valor;
      s.documentos += f.documentos;
      total.enviados += valor;
      total.documentos += f.documentos;
    } else if ((RUBROS_EN_PESOS as readonly string[]).includes(f.rubro)) {
      const r = f.rubro as (typeof RUBROS_EN_PESOS)[number];
      s[r] += valor;
      total[r] += valor;
    }
  }
  const aTexto = (x: ReturnType<typeof vacia>): CifrasDelMes => ({
    ventas: x.ventas.toString(),
    compras: x.compras.toString(),
    nomina: x.nomina.toString(),
    ica: x.ica.toString(),
    enviados: { documentos: x.documentos, centavos: x.enviados.toString() },
  });
  return {
    sedes: entrada.sedes.map((s) => ({ id: s.id, nombre: s.nombre, ...aTexto(suma.get(s.id) ?? vacia()) })),
    empresa: aTexto(total),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// R49 · El Inicio de la dueña limpio (docs/limpieza.md; maqueta 30-inicio.js): las frases de veredicto, la cabecera
// de «Lo que debes saber», lo que sube solo (regla 13) y las marcas con el color de cada parte. Puras: reciben lo que
// la página ya lee; no agregan ninguna lectura a la base.
// ---------------------------------------------------------------------------------------------------------------

/** «10 de noviembre»: la fecha del Inicio, sin «Hoy es» ni el año. */
export function fechaCorta(fecha: string): string {
  const [, mes, dia] = fecha.slice(0, 10).split("-").map(Number);
  const nombre = mes ? MESES[mes - 1] : undefined;
  if (!dia || !nombre) throw new RangeError(`Fecha inválida: ${fecha}`);
  return `${dia} de ${nombre}`;
}

/** «Te toca a ti»: «2 esperan tu decisión.»; sin nada, «No te toca nada hoy.». */
export function veredictoDeTeToca(n: number): Veredicto {
  if (n <= 0) return { tono: "bien", frase: "No te toca nada hoy." };
  return { tono: "revisar", frase: esperanTuDecision(n) };
}

/** «Tus sedes en {mes}»: «1 cerró · 1 atrasada.», «Las 3 cerraron.», «Va en curso.». */
export function veredictoDeTusSedes(filas: readonly { cerrada: boolean; diasDeAtraso: number; lista: boolean }[], o: { enCurso: boolean }): Veredicto {
  if (filas.length === 0) return { tono: "transito", frase: "Todavía no hay sedes." };
  if (o.enCurso) return { tono: "transito", frase: "Va en curso." };
  const cerradas = filas.filter((f) => f.cerrada).length;
  const atrasadas = filas.filter((f) => !f.cerrada && f.diasDeAtraso > 0).length;
  const listas = filas.filter((f) => !f.cerrada && f.diasDeAtraso <= 0 && f.lista).length;
  if (cerradas === filas.length) return { tono: "bien", frase: cerradas === 1 ? "La sede cerró." : `Las ${cerradas} cerraron.` };
  const partes: string[] = [];
  if (cerradas > 0) partes.push(`${cerradas} ${cerradas === 1 ? "cerró" : "cerraron"}`);
  if (atrasadas > 0) partes.push(`${atrasadas} ${atrasadas === 1 ? "atrasada" : "atrasadas"}`);
  if (listas > 0) partes.push(`${listas} ${listas === 1 ? "lista" : "listas"} para cerrar`);
  if (atrasadas === 0) partes.push(partes.length === 0 ? "Nada atrasado" : "nada atrasado");
  return { tono: atrasadas > 0 ? "problema" : "transito", frase: `${partes.join(" · ")}.` };
}

/** Los dos números de la cabecera de «Lo que debes saber», plegado: el trabajo que lleva el equipo. */
export function cabeceraDeLoQueDebesSaber(s: { porRevisar: number | null; necesitanAtencion: number | null }): string {
  const n = (x: number | null) => (x === null ? "—" : String(x));
  return `${n(s.porRevisar)} por revisar · ${n(s.necesitanAtencion)} ${s.necesitanAtencion === 1 ? "necesita" : "necesitan"} atención`;
}

export interface AvisoQueSube {
  clave: string;
  tipo: "cupo" | "reabierto" | "aviso";
  texto: string;
  creado_en?: string;
}

/**
 * Regla 13: lo plegado sube solo cuando pide atención. El cupo de World Office, cuando ya se usó el 80 % o se acabó
 * (el mismo umbral y la misma frase de «Por enviar a World Office», conector-wo/frases.ts), y cada aviso para la dueña
 * (un mes reabierto por el contador, mientras siga abierto). El cupo va primero.
 */
export function avisosQueSuben(e: {
  cupo: { usados: number; limite: number } | null;
  reabiertos: readonly { id: string; texto: string; creado_en: string; reabierto: boolean }[];
}): AvisoQueSube[] {
  const avisos: AvisoQueSube[] = [];
  const cupo = e.cupo ? fraseDelCupo(e.cupo.usados, e.cupo.limite).aviso : null;
  if (cupo) avisos.push({ clave: "cupo", tipo: "cupo", texto: cupo });
  for (const a of e.reabiertos) avisos.push({ clave: a.id, tipo: a.reabierto ? "reabierto" : "aviso", texto: a.texto, creado_en: a.creado_en });
  return avisos;
}

/** El color de cada marca de una sede, en el orden de las partes (la maqueta: cada parte con su color). */
export function marcasDeSede(celdas: readonly Pick<Celda, "estado" | "detalle">[]): TonoDeVeredicto[] {
  return celdas.map((c) => {
    if (c.estado === "cerrado" || c.estado === "al_dia") return "bien";
    if (c.estado === "atrasado") return "problema";
    if (c.detalle.some((l) => /^Necesita atención/.test(l))) return "atencion";
    if (c.detalle.some((l) => /^Falta que la dueña/.test(l))) return "revisar";
    return "transito";
  });
}

/** «Tus sedes en octubre»: el mes del título, con el año solo si no es el de hoy (la maqueta). */
export function mesDelTitulo(mes: string, hoy: string): string {
  const largo = mesLargo(mes);
  return mes.slice(0, 4) === hoy.slice(0, 4) ? largo.replace(/ de \d{4}$/, "") : largo;
}
