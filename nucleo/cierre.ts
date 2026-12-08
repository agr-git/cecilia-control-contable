// Cierre por sede ajustado a la práctica (R8; decisión 0005, i; tasks/r8-cierre-ajustado.md).
// El cierre de una sede pide siete partes, cada una con su regla de «lista». Planeación de compras y egresos no
// cuentan: planeación es operación, y los pagos no son parte del cierre de la sede (docs/preguntas.md, D58).
// Los impuestos nacionales se ven aparte, a nivel empresa (nucleo/impuestos-empresa.ts); de impuestos, aquí solo el ICA.
// Función pura: recibe las filas ya leídas (con los permisos de quien mira) y la fecha de hoy.
// La base sigue cerrando por módulo (ciclo_cerrar_periodo): cerrar la sede es cerrar sus cinco módulos.
import { diasEntre, esperadasDe, fechaDeCorte, fechaLarga } from "./calendario";
import { MOTIVOS_DE_CAJA } from "../motores/caja/motor";
import type { Celda } from "./panel";
import { veredictoDelCierre, type Veredicto } from "./veredicto";
import { motivoEnPantalla } from "./palabras";
import type { ClaveModulo } from "./permisos";
import { SUFIJO_POR_DIGITAR } from "../motores/inventarios/agrupado";

export const PARTES_DEL_CIERRE = [
  { clave: "compras", nombre: "Compras causadas y recibidas", modulo: "compras" },
  { clave: "soportes", nombre: "Soportes no electrónicos", modulo: "compras" },
  { clave: "caja", nombre: "Ventas y caja", modulo: "conciliacion" },
  { clave: "datafonos", nombre: "Datáfonos", modulo: "conciliacion" },
  { clave: "nomina", nombre: "Nómina", modulo: "nomina" },
  { clave: "inventario", nombre: "Inventario", modulo: "inventarios" },
  { clave: "ica", nombre: "ICA de la sede", modulo: "impuestos" },
] as const satisfies readonly { clave: string; nombre: string; modulo: ClaveModulo }[];

export type ClaveParte = (typeof PARTES_DEL_CIERRE)[number]["clave"];

// Los módulos que se cierran al cerrar la sede, en el orden en que se cierran.
export const MODULOS_DEL_CIERRE: readonly ClaveModulo[] = ["compras", "conciliacion", "inventarios", "nomina", "impuestos"];

export interface SedeDelCierre {
  id: string;
  nombre: string;
  municipio: string;
  ventasDeWorldOffice: boolean;
  abierta_el?: string;
}

export interface EntradaCierre {
  sedes: readonly SedeDelCierre[];
  periodo: string;
  hoy: string;
  periodos: readonly { sede_id: string; modulo: string; estado: string }[];
  fuentes: readonly { sede_id: string | null; modulo: string; tipo: string; estado: string }[];
  // tarifa: la de ICA con que se causó (solo documentos de impuestos).
  documentos: readonly { sede_id: string; modulo: string; estado: string; llave_origen: string; validado: boolean; tarifa?: string }[];
  excepciones: readonly { sede_id: string | null; modulo: string; motivo: string }[]; // solo las abiertas
  // documento: el estado del documento en que quedó el soporte, si ya está en uno.
  soportes: readonly { sede_id: string | null; estado: string; documento: string | null }[];
  creditoSinRecibo: readonly { sede_id: string; proveedor: string; factura: string }[];
  sinCuadrar: readonly { sede_id: string; fecha: string }[];
  tarifasIca: Readonly<Record<string, string | null | undefined>>; // la vigente al último día del mes, por municipio
  cupoLibre: boolean; // queda cupo de World Office este mes
}

export interface FilaDelCierre {
  sede: { id: string; nombre: string };
  celdas: Record<ClaveParte, Celda>;
  cerrada: boolean;
  lista: boolean; // todas las partes listas: el contador puede cerrar la sede
  listas: number;
  diasDeAtraso: number;
  resumen: string;
}

export interface Cierre {
  partes: typeof PARTES_DEL_CIERRE;
  filas: FilaDelCierre[];
}

const DIA_MS = 86_400_000;
const diaSiguiente = (fecha: string): string => new Date(Date.parse(`${fecha}T00:00:00Z`) + DIA_MS).toISOString().slice(0, 10);
const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;
const CAJA = new Set<string>(MOTIVOS_DE_CAJA);
// Lo que ya dice la parte con su propia frase: no se cuenta dos veces.
const YA_DICHOS = new Set(["sin_recibo_del_bien", "caja_sin_cuadrar"]);
// A qué parte va una excepción abierta de un módulo del cierre. Planeación y egresos no van a ninguna. De impuestos
// todo va al ICA: también las diferencias de retenciones, que se leen a nivel empresa pero se explican en la sede
// (la base no cierra el mes de impuestos de una sede con algo abierto).
function parteDeExcepcion(modulo: string, motivo: string): ClaveParte | null {
  if (modulo === "compras") return "compras";
  if (modulo === "conciliacion") return CAJA.has(motivo) ? "caja" : "datafonos";
  if (modulo === "nomina") return "nomina";
  if (modulo === "inventarios") return "inventario";
  if (modulo === "impuestos") return "ica";
  return null;
}

function parteDeDocumento(modulo: string, llave: string): ClaveParte | null {
  if (modulo === "compras") return llave.startsWith("soportes:") ? "soportes" : "compras";
  if (modulo === "conciliacion") return "datafonos";
  if (modulo === "nomina") return "nomina";
  if (modulo === "inventarios") return "inventario";
  if (modulo === "impuestos") return "ica";
  return null;
}

// Los archivos que espera cada parte (nucleo/calendario.ts); sus archivos sin procesar también son suyos.
const ESPERADAS: Partial<Record<ClaveParte, { modulo: ClaveModulo }>> = {
  datafonos: { modulo: "conciliacion" },
  nomina: { modulo: "nomina" },
  inventario: { modulo: "inventarios" },
};

interface Armado {
  pendientes: string[]; // frenan el cierre
  notas: string[]; // se dicen y no frenan
  dias: number;
}

export function armarCierre(entrada: EntradaCierre): Cierre {
  const filas = entrada.sedes.map((sede): FilaDelCierre => {
    const de = <T extends { sede_id: string | null }>(lista: readonly T[]): T[] => lista.filter((x) => x.sede_id === sede.id);
    const armado = Object.fromEntries(PARTES_DEL_CIERRE.map((p) => [p.clave, { pendientes: [], notas: [], dias: 0 } as Armado])) as Record<ClaveParte, Armado>;
    const fuentes = de(entrada.fuentes);

    // --- Archivos esperados, con su fecha de corte ---------------------------------------------------
    for (const [parte, { modulo }] of Object.entries(ESPERADAS) as [ClaveParte, { modulo: ClaveModulo }][]) {
      for (const esperada of esperadasDe(modulo)) {
        if (esperada.tipo === "ventas" && sede.ventasDeWorldOffice) continue;
        if (fuentes.some((f) => f.modulo === modulo && f.tipo === esperada.tipo)) continue;
        const corte = fechaDeCorte(entrada.periodo, esperada.diaDeCorte);
        const abrioDespues = sede.abierta_el !== undefined && sede.abierta_el > corte;
        const dias = diasEntre(abrioDespues ? sede.abierta_el ?? corte : corte, entrada.hoy);
        armado[parte].dias = Math.max(armado[parte].dias, dias);
        armado[parte].pendientes.push(`Falta: ${esperada.nombre.toLowerCase()} (${abrioDespues ? `la sede abrió el ${fechaLarga(sede.abierta_el ?? corte)}` : `${dias > 0 ? "venció" : "vence"} el ${fechaLarga(corte)}`})`);
      }
      const sinProcesar = fuentes.filter((f) => f.modulo === modulo && f.estado === "pendiente").length;
      if (sinProcesar > 0) armado[parte].pendientes.push(plural(sinProcesar, "archivo sin procesar", "archivos sin procesar"));
    }
    const comprasSinProcesar = fuentes.filter((f) => f.modulo === "compras" && f.estado === "pendiente").length;
    if (comprasSinProcesar > 0) armado.compras.pendientes.push(plural(comprasSinProcesar, "compra leída sin procesar", "compras leídas sin procesar"));

    // --- Documentos ---------------------------------------------------------------------------------
    const cuenta: Record<ClaveParte, Record<string, number>> = Object.fromEntries(PARTES_DEL_CIERRE.map((p) => [p.clave, {}])) as Record<ClaveParte, Record<string, number>>;
    const docs = de(entrada.documentos);
    for (const d of docs) {
      const parte = parteDeDocumento(d.modulo, d.llave_origen);
      if (!parte || d.estado === "descartado" || d.estado === "reversado") continue;
      cuenta[parte][d.estado] = (cuenta[parte][d.estado] ?? 0) + 1;
    }
    for (const parte of PARTES_DEL_CIERRE) {
      const n = cuenta[parte.clave];
      const a = armado[parte.clave];
      if (parte.clave === "nomina") {
        const nominas = docs.filter((d) => d.modulo === "nomina" && d.estado === "en_revision");
        if (nominas.some((d) => !d.validado)) a.pendientes.push("Falta que el contador la valide");
        else if (nominas.length > 0) a.pendientes.push("Falta que la dueña la autorice: el contador ya la validó");
        if (!docs.some((d) => d.modulo === "nomina" && d.estado !== "descartado") && a.pendientes.length === 0) a.pendientes.push("Falta liquidar la nómina del mes");
      } else if (parte.clave === "compras" && (n.en_revision ?? 0) > 0) {
        a.pendientes.push(plural(n.en_revision ?? 0, "compra sin revisar", "compras sin revisar"));
      } else if (parte.clave === "ica" && (n.en_revision ?? 0) > 0) {
        a.pendientes.push("El ICA del mes espera revisión");
      } else if ((n.en_revision ?? 0) > 0) {
        a.pendientes.push(`${n.en_revision} por revisar`);
      }
      // R35: el sobrante de inventario aprobado no sale por la API: queda por digitar en World Office, sin cupo (D131 [S]).
      const porDigitar = parte.clave === "inventario" ? docs.filter((d) => d.modulo === "inventarios" && d.estado === "aprobado" && d.llave_origen.endsWith(SUFIJO_POR_DIGITAR)).length : 0;
      if (porDigitar > 0) a.notas.push(`${porDigitar} por digitar en World Office: no gasta cupo`);
      const porEnviar = (n.aprobado ?? 0) + (n.en_cola ?? 0) - porDigitar;
      if (porEnviar > 0) {
        if (entrada.cupoLibre) a.notas.push(`${porEnviar} por enviar a World Office: queda cupo este mes`);
        else a.pendientes.push(`${porEnviar} por enviar y no queda cupo de World Office este mes: se digitan a mano`);
      }
      if ((n.incierto ?? 0) > 0) a.pendientes.push(plural(n.incierto ?? 0, "sin confirmar en World Office", "sin confirmar en World Office"));
      if ((n.rechazado ?? 0) > 0) a.pendientes.push(plural(n.rechazado ?? 0, "devuelto por World Office", "devueltos por World Office"));
    }

    // --- Compras a crédito sin recibo del bien --------------------------------------------------------
    const sinRecibo = de(entrada.creditoSinRecibo);
    if (sinRecibo.length > 0) {
      const cuales = sinRecibo.slice(0, 3).map((c) => [c.proveedor, c.factura].filter((x) => x !== "").join(", ")).join("; ");
      a("compras").pendientes.push(`${plural(sinRecibo.length, "compra a crédito sin recibo del bien", "compras a crédito sin recibo del bien")}: ${cuales}${sinRecibo.length > 3 ? "…" : ""}`);
    }

    // --- Soportes ------------------------------------------------------------------------------------
    const soportes = de(entrada.soportes);
    const sinCompletar = soportes.filter((s) => s.estado === "por_completar" || s.estado === "por_decidir").length;
    if (sinCompletar > 0) armado.soportes.pendientes.push(plural(sinCompletar, "soporte sin completar", "soportes sin completar"));
    const sinSemana = soportes.filter((s) => s.estado === "listo").length;
    if (sinSemana > 0) armado.soportes.pendientes.push(plural(sinSemana, "soporte espera que se proponga su semana: procese Compras", "soportes esperan que se proponga su semana: procese Compras"));
    const aMano = soportes.filter((s) => s.estado === "a_mano").length;
    if (aMano > 0) armado.soportes.pendientes.push(plural(aMano, "soporte por registrar a mano en World Office", "soportes por registrar a mano en World Office"));
    const esperando = soportes.filter((s) => s.estado === "esperando_factura").length;
    if (esperando > 0) armado.soportes.notas.push(plural(esperando, "espera la factura electrónica que se le pidió al proveedor", "esperan la factura electrónica que se les pidió a los proveedores"));

    // --- Caja: el primer día sin cuadrar, que se cuadra al día siguiente --------------------------------
    const fechas = de(entrada.sinCuadrar).map((x) => x.fecha).sort();
    const primera = fechas[0];
    if (primera) {
      armado.caja.dias = Math.max(armado.caja.dias, diasEntre(diaSiguiente(primera), entrada.hoy));
      const mas = fechas.length - 1;
      armado.caja.pendientes.push(`Falta: cuadrar la caja del ${fechaLarga(primera)}${mas > 0 ? ` y ${plural(mas, "día más", "días más")}` : ""}`);
    }

    // --- Lo que necesita atención, con su motivo -----------------------------------------------------
    const porParte = new Map<ClaveParte, Map<string, number>>();
    for (const x of de(entrada.excepciones)) {
      if (YA_DICHOS.has(x.motivo)) continue;
      const parte = parteDeExcepcion(x.modulo, x.motivo);
      if (!parte) continue;
      const motivos = porParte.get(parte) ?? new Map<string, number>();
      motivos.set(x.motivo, (motivos.get(x.motivo) ?? 0) + 1);
      porParte.set(parte, motivos);
    }
    for (const [parte, motivos] of porParte) {
      const texto = [...motivos].map(([motivo, n]) => `${motivoEnPantalla(motivo)}${n > 1 ? ` (${n})` : ""}`).join(", ");
      armado[parte].pendientes.push(`Necesita atención: ${texto}`);
    }

    // --- Inventario: contra qué se compara el conteo ---------------------------------------------------
    armado.inventario.notas.push(sede.ventasDeWorldOffice ? "El conteo se compara contra la existencia de World Office" : "El conteo se compara contra el consumo teórico");

    // --- ICA: causado con la tarifa vigente de su municipio --------------------------------------------
    const vigente = entrada.tarifasIca[sede.municipio] ?? null;
    const icas = docs.filter((d) => d.modulo === "impuestos" && d.llave_origen.startsWith("ica:") && d.estado !== "descartado" && d.estado !== "reversado");
    if (icas.length === 0) {
      armado.ica.pendientes.push(vigente === null ? `Falta la tarifa de ICA de su municipio (${sede.municipio})` : "Falta causar el ICA del mes");
    } else {
      for (const d of icas) {
        if (vigente === null) armado.ica.pendientes.push(`Su municipio (${sede.municipio}) ya no tiene tarifa de ICA vigente`);
        else if ((d.tarifa ?? "") !== "" && d.tarifa !== vigente) armado.ica.pendientes.push(`Se causó con la tarifa ${d.tarifa} y la vigente de su municipio es ${vigente}: calcule otra vez Impuestos`);
      }
    }

    // --- Estado de cada parte ----------------------------------------------------------------------------
    const cerrado = (modulo: string): boolean => entrada.periodos.some((p) => p.sede_id === sede.id && p.modulo === modulo && p.estado === "cerrado");
    const celdas = Object.fromEntries(PARTES_DEL_CIERRE.map((parte) => {
      const x = armado[parte.clave];
      const detalle = [...x.pendientes, ...x.notas];
      let celda: Celda;
      if (cerrado(parte.modulo)) celda = { estado: "cerrado", texto: "Cerrado", diasDeAtraso: 0, detalle: [] };
      else if (x.dias > 0 && x.pendientes.length > 0) celda = { estado: "atrasado", texto: `Atrasado ${plural(x.dias, "día", "días")}`, diasDeAtraso: x.dias, detalle };
      else if (x.pendientes.length > 0) celda = { estado: "con_pendientes", texto: "Con pendientes", diasDeAtraso: 0, detalle };
      else celda = { estado: "al_dia", texto: "Lista", diasDeAtraso: 0, detalle };
      return [parte.clave, celda];
    })) as Record<ClaveParte, Celda>;

    const todas = Object.values(celdas);
    const cerrada = MODULOS_DEL_CIERRE.every(cerrado);
    const listas = todas.filter((c) => c.estado === "al_dia" || c.estado === "cerrado").length;
    const lista = !cerrada && listas === todas.length;
    const diasDeAtraso = Math.max(0, ...todas.map((c) => c.diasDeAtraso));
    const avance = `No ha cerrado el mes: ${listas} de ${todas.length} partes listas`;
    const resumen = cerrada ? "Cerró el mes" : lista ? `Lista para cerrar: las ${todas.length} partes están listas` : diasDeAtraso > 0 ? `${avance}. Atrasada ${plural(diasDeAtraso, "día", "días")}` : avance;
    return { sede: { id: sede.id, nombre: sede.nombre }, celdas, cerrada, lista, listas, diasDeAtraso, resumen };

    function a(parte: ClaveParte): Armado {
      return armado[parte];
    }
  });
  return { partes: PARTES_DEL_CIERRE, filas };
}

// Por qué una sede no se puede cerrar todavía, con palabras: lo que frena cada parte.
export function porQueNoCierra(fila: FilaDelCierre): string[] {
  return PARTES_DEL_CIERRE.flatMap((parte) => {
    const c = fila.celdas[parte.clave];
    return c.estado === "con_pendientes" || c.estado === "atrasado" ? [`${parte.nombre}: ${c.detalle.filter((d) => !/^(El conteo se compara|.*queda cupo este mes)/.test(d)).join("; ")}`] : [];
  });
}

// ---------------------------------------------------------------------------------------------------------------
// R50 · Cierre por sede limpio (docs/limpieza.md; maqueta 40-cierre.js y 84-contador.js): la frase de veredicto, el
// orden de las partes de una sede (lo pendiente primero, lo listo al final), «Falta: … y n más» y la píldora de cada
// parte. Puras: reciben las filas que la pantalla ya lee; no agregan ninguna lectura a la base.
// ---------------------------------------------------------------------------------------------------------------

/** El nombre corto de cada parte, el de la cabecera de la sede («Falta: Caja, Nómina y 5 más»). */
export const NOMBRE_CORTO_DE_PARTE: Record<ClaveParte, string> = {
  compras: "Compras", soportes: "Soportes", caja: "Caja", datafonos: "Datáfonos", nomina: "Nómina", inventario: "Inventario", ica: "ICA",
};

const NECESITA_ATENCION = /^Necesita atención/;
const ESPERA_A_LA_DUENA = /^Falta que la dueña/;
const esLista = (c: Celda): boolean => c.estado === "al_dia" || c.estado === "cerrado";

/** La frase de veredicto de «Cierre por sede»: «Faltan 13 de 21 partes. Circunvalar va atrasada 12 días.». */
export function veredictoDeCierre(filas: readonly FilaDelCierre[], o: { mes: string; enCurso: boolean }): Veredicto {
  return veredictoDelCierre({
    mes: o.mes,
    sedes: filas.length,
    cerradas: filas.filter((f) => f.cerrada).length,
    listas: filas.reduce((a, f) => a + f.listas, 0),
    total: filas.length * PARTES_DEL_CIERRE.length,
    atrasadas: filas.filter((f) => !f.cerrada && f.diasDeAtraso > 0).map((f) => ({ nombre: f.sede.nombre, dias: f.diasDeAtraso })),
    mesEnCurso: o.enCurso,
  });
}

/**
 * Las siete partes de una sede en el orden de su tarjeta: lo atrasado (más días primero), lo que le toca a quien mira,
 * lo que necesita atención, lo demás pendiente y, al final, lo listo; dentro de cada grupo, en el orden de las partes.
 * Es el mismo orden de nucleo/inicio.ts (detalleDeSede).
 */
export function partesEnOrden(fila: FilaDelCierre, o: { teToca?: ReadonlySet<ClaveParte> } = {}): ClaveParte[] {
  const rango = (clave: ClaveParte): number => {
    const c = fila.celdas[clave];
    if (esLista(c)) return 4;
    if (c.estado === "atrasado") return 0;
    if (o.teToca?.has(clave)) return 1;
    if (c.detalle.some((l) => NECESITA_ATENCION.test(l))) return 2;
    return 3;
  };
  return PARTES_DEL_CIERRE.map((p, i) => ({ clave: p.clave, i }))
    .sort((a, b) => rango(a.clave) - rango(b.clave) || fila.celdas[b.clave].diasDeAtraso - fila.celdas[a.clave].diasDeAtraso || a.i - b.i)
    .map((x) => x.clave);
}

/** Lo que falta, escrito en la cabecera de la sede: «Falta: Caja, Nómina y 5 más». */
export function faltaDeSede(fila: FilaDelCierre, o: { teToca?: ReadonlySet<ClaveParte> } = {}): string {
  if (fila.cerrada) return "Cerrada por el contador";
  const pendientes = partesEnOrden(fila, o).filter((clave) => !esLista(fila.celdas[clave])).map((clave) => NOMBRE_CORTO_DE_PARTE[clave]);
  if (pendientes.length === 0) return "Lista para que el contador la cierre";
  if (pendientes.length === 1) return `Falta: ${pendientes[0]}`;
  if (pendientes.length === 2) return `Falta: ${pendientes[0]} y ${pendientes[1]}`;
  return `Falta: ${pendientes.slice(0, 2).join(", ")} y ${pendientes.length - 2} más`;
}

export interface PildoraDeParte {
  tipo: "transito" | "problema" | "revisar" | "atencion" | "bien";
  texto: string;
  /** Sin fondo (EstadoQuieto): lo que no pide nada a quien mira. */
  quieta: boolean;
  icono?: "cerrado" | "atrasado";
}

/**
 * La píldora de una parte (la maqueta: en el «después», lo que necesita atención y lo que te toca se ven en la
 * píldora). `teToca`: la parte le toca a quien mira. `esperaALaDuena`: el contador mira una nómina que ya validó.
 */
export function pildoraDeParte(celda: Celda, o: { teToca?: boolean; esperaALaDuena?: boolean } = {}): PildoraDeParte {
  if (celda.estado === "cerrado") return { tipo: "transito", texto: "Cerrado", quieta: true, icono: "cerrado" };
  if (celda.estado === "atrasado") return { tipo: "problema", texto: celda.texto, quieta: false, icono: "atrasado" };
  if (celda.estado === "al_dia") return { tipo: "bien", texto: "Lista", quieta: true };
  if (o.teToca) return { tipo: "revisar", texto: "Te toca a ti", quieta: false };
  if (o.esperaALaDuena) return { tipo: "transito", texto: "Espera a la dueña", quieta: true };
  if (celda.detalle.some((l) => NECESITA_ATENCION.test(l))) return { tipo: "atencion", texto: "Necesita atención", quieta: false };
  return { tipo: "transito", texto: celda.texto, quieta: true };
}

/** Las líneas del panel de una parte, aparte lo que necesita atención (va en ámbar). */
export function lineasDeParte(celda: Celda): { lineas: string[]; atencion: string[] } {
  return { lineas: celda.detalle.filter((l) => !NECESITA_ATENCION.test(l)), atencion: celda.detalle.filter((l) => NECESITA_ATENCION.test(l)) };
}

/** La nómina de una sede espera a la dueña: el contador ya la validó. */
export const nominaEsperaALaDuena = (fila: FilaDelCierre): boolean => !fila.cerrada && fila.celdas.nomina.detalle.some((l) => ESPERA_A_LA_DUENA.test(l));

/** Cuántas nóminas esperan que la dueña las autorice: una por sede (la franja «Te toca a ti»). */
export function nominasPorAutorizar(filas: readonly FilaDelCierre[]): number {
  return filas.filter(nominaEsperaALaDuena).length;
}
