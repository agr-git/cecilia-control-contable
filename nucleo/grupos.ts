import { diasEntre } from "./calendario";
import { motivoEnPantalla, pesos } from "./palabras";
// Leer una lista larga de identificadores en grupos (la dirección de una consulta tiene un largo máximo).
// `porGrupos` pide todos los grupos a la vez y junta las respuestas en el orden de los grupos: da lo mismo que
// pedirlos uno tras otro (`porGruposEnSerie`, como hacía /salida hasta la fase 3), en menos tiempo.

export function enGrupos<T>(lista: readonly T[], tamano: number): T[][] {
  const grupos: T[][] = [];
  for (let k = 0; k < lista.length; k += tamano) grupos.push(lista.slice(k, k + tamano));
  return grupos;
}

export async function porGrupos<T, R>(lista: readonly T[], tamano: number, leer: (grupo: T[]) => Promise<readonly R[]>): Promise<R[]> {
  const respuestas = await Promise.all(enGrupos(lista, tamano).map(leer));
  return respuestas.flat();
}

export async function porGruposEnSerie<T, R>(lista: readonly T[], tamano: number, leer: (grupo: T[]) => Promise<readonly R[]>): Promise<R[]> {
  const salida: R[] = [];
  for (const grupo of enGrupos(lista, tamano)) salida.push(...(await leer(grupo)));
  return salida;
}

// ---------------------------------------------------------------------------------------------------------------
// R19 (DR-20): «Necesita atención» del contador, agrupado por motivo y sede
// ---------------------------------------------------------------------------------------------------------------
// Cada grupo dice cuántos casos tiene y quién actúa; dentro del grupo, primero el de más plata y, a igual plata (o sin
// monto), el de más días (journeys.md, el contador: «agrupar esconde el caso grave» [S]). Puro: el día llega como
// parámetro. Quién actúa sale del motivo, con la práctica de la investigación (decisión 0005, h) [S]: lo que solo la
// sede puede destrabar espera a la sede; lo que pide criterio contable (tarifas, parámetros, nómina, inventario,
// migración) es del contador; lo diario de la bandeja lo revisa la auxiliar. Lo que la auxiliar le pasó al contador
// (traspaso abierto) va en su propio grupo, primero.

export interface CasoAbierto {
  id: string;
  motivo: string;
  modulo: string;
  sedeId: string | null;
  sede: string; // el nombre; «Toda la empresa» si no tiene
  creadaEn: string; // instante
  montoCentavos: bigint | null;
  documentoId: string | null;
  pasadoPorLaAuxiliar: boolean;
}

export interface QuienActuaEnElGrupo {
  texto: string;
  teToca: boolean;
  espera: boolean; // espera a otra persona fuera de la oficina (la sede)
}

export interface GrupoDeAtencion {
  clave: string;
  motivo: string;
  texto: string;
  modulo: string;
  sede: string;
  sedeId: string | null;
  n: number;
  pasado: boolean;
  quien: QuienActuaEnElGrupo;
  masGrave: string; // «El mayor: $ 820.000 · 9 días», o «El más viejo: 9 días»
  casos: CasoAbierto[];
}

const DE_LA_SEDE = new Set(["caja_sin_cuadrar", "sin_recibo_del_bien", "soporte_sin_datos", "conteo_incompleto", "dia_sin_ventas"]);
const DEL_CONTADOR = new Set([
  "municipio_sin_tarifa", "novedad_incompleta", "empleado_sin_parametros", "parametro_sin_vigencia", "ingreso_distinto_al_libro", "diferencia_de_retenciones",
  "saldo_migrado_no_cuadra", "diferencia_fuera_de_tolerancia", "receta_sin_ingrediente", "sede_sin_historia_de_ventas",
]);

export function quienActuaPorMotivo(motivo: string, pasado: boolean): QuienActuaEnElGrupo {
  if (pasado || DEL_CONTADOR.has(motivo)) return { texto: "Te toca a ti", teToca: true, espera: false };
  if (DE_LA_SEDE.has(motivo)) return { texto: "Espera a la sede", teToca: false, espera: true };
  return { texto: "Lo revisa la auxiliar", teToca: false, espera: false };
}

const BOGOTA_MS = 5 * 60 * 60 * 1000; // UTC−5 todo el año
const diaEnBogota = (instante: string): string => new Date(Date.parse(instante) - BOGOTA_MS).toISOString().slice(0, 10);
const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;

function masGraveDe(primero: CasoAbierto | undefined, hoy: string): string {
  if (!primero) return "";
  const dias = Math.max(0, diasEntre(diaEnBogota(primero.creadaEn), hoy));
  if (primero.montoCentavos !== null && primero.montoCentavos > 0n) return `El mayor: ${pesos(primero.montoCentavos)} · ${plural(dias, "día", "días")}`;
  return `El más viejo: ${plural(dias, "día", "días")}`;
}

const rangoDeGrupo = (g: GrupoDeAtencion): number => (g.pasado ? 0 : g.quien.teToca ? 1 : g.quien.espera ? 3 : 2);

export function agruparPorMotivo(casos: readonly CasoAbierto[], hoy: string): GrupoDeAtencion[] {
  const grupos = new Map<string, CasoAbierto[]>();
  for (const c of casos) {
    const clave = `${c.pasadoPorLaAuxiliar ? "pasado" : "abierto"}|${c.motivo}|${c.sedeId ?? ""}`;
    grupos.set(clave, [...(grupos.get(clave) ?? []), c]);
  }
  const salida: GrupoDeAtencion[] = [];
  for (const [clave, delGrupo] of grupos) {
    const ordenados = [...delGrupo].sort((a, b) => {
      const ma = a.montoCentavos ?? -1n;
      const mb = b.montoCentavos ?? -1n;
      if (ma !== mb) return mb > ma ? 1 : -1;
      return a.creadaEn.localeCompare(b.creadaEn) || a.id.localeCompare(b.id);
    });
    const primero = ordenados[0];
    if (!primero) continue;
    salida.push({
      clave, motivo: primero.motivo, texto: motivoEnPantalla(primero.motivo), modulo: primero.modulo, sede: primero.sede, sedeId: primero.sedeId, n: ordenados.length,
      pasado: primero.pasadoPorLaAuxiliar, quien: quienActuaPorMotivo(primero.motivo, primero.pasadoPorLaAuxiliar), masGrave: masGraveDe(primero, hoy), casos: ordenados,
    });
  }
  return salida.sort((a, b) => rangoDeGrupo(a) - rangoDeGrupo(b) || b.n - a.n || a.texto.localeCompare(b.texto, "es") || a.sede.localeCompare(b.sede, "es"));
}

// ---------------------------------------------------------------------------------------------------------------
// R52 · La bandeja limpia (docs/limpieza.md; maqueta 50-bandeja.js): la frase de veredicto por rol, las cinco
// pestañas con su número y el panel que pide la dirección. Puras: la página pasa las cifras que ya lee.
// ---------------------------------------------------------------------------------------------------------------

export interface CifrasDeBandeja {
  rol: string;
  teToca: number; // la dueña: las nóminas ya validadas que esperan su autorización
  coinciden: number;
  distintos: number;
  esperanDuena: number; // contador y auxiliar: las nóminas ya validadas, que no les tocan
}

const enLista = (partes: readonly string[]): string => (partes.length <= 1 ? (partes[0] ?? "") : `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}`);

/** «2 esperan tu decisión.» para la dueña; «41 por revisar.» con lo que coincide y lo distinto para quien revisa. */
export function veredictoDeBandeja(c: CifrasDeBandeja): { tono: "bien" | "transito" | "revisar"; frase: string; complemento?: string } {
  if (c.rol === "dueno") {
    if (c.teToca <= 0) return { tono: "bien", frase: "Nada espera tu decisión.", complemento: "Lo demás lo lleva tu equipo." };
    return { tono: "revisar", frase: `${c.teToca} ${c.teToca === 1 ? "espera" : "esperan"} tu decisión.`, complemento: "Lo demás lo lleva tu equipo." };
  }
  const total = c.coinciden + c.distintos + c.esperanDuena;
  if (total <= 0) return { tono: "bien", frase: "Nada por revisar." };
  const partes = [
    c.coinciden > 0 ? `${c.coinciden} ${c.coinciden === 1 ? "coincide" : "coinciden"} con su regla` : "",
    c.distintos > 0 ? `${c.distintos} ${c.distintos === 1 ? "trae" : "traen"} algo distinto` : "",
    c.esperanDuena > 0 ? `${c.esperanDuena} ${c.esperanDuena === 1 ? "espera" : "esperan"} a la dueña` : "",
  ].filter((p) => p !== "");
  return { tono: "transito", frase: `${total} por revisar.`, complemento: `${enLista(partes)}.` };
}

export type VistaDeBandeja = "todo" | "revisar" | "atencion" | "devueltos" | "sin-confirmar";

/** Las cinco pestañas, en el orden de hoy. «Todo» no lleva número; las demás, el suyo (también 0). */
export function pestanasDeBandeja(n: { porRevisar: number; atencion: number; devueltos: number; sinConfirmar: number }): { clave: VistaDeBandeja; nombre: string; n: number | null; href: string }[] {
  const href = (v: VistaDeBandeja) => (v === "todo" ? "/bandeja" : `/bandeja?vista=${v}`);
  const filas: [VistaDeBandeja, string, number | null][] = [
    ["todo", "Todo", null],
    ["revisar", "Por revisar", n.porRevisar],
    ["atencion", "Necesita atención", n.atencion],
    ["devueltos", "Devueltos", n.devueltos],
    ["sin-confirmar", "Sin confirmar", n.sinConfirmar],
  ];
  return filas.map(([clave, nombre, cuenta]) => ({ clave, nombre, n: cuenta, href: href(clave) }));
}

export type PanelDeBandeja = { tipo: "doc" | "grupo" | "traspaso" | "casos"; clave: string };

/** El panel que pide la dirección (?panel=doc-<id>, grupo-<clave>, traspaso-<id>, casos-<módulo>). La dirección
 * de antes, ?doc=<id> (la tarjeta del documento abierto), abre el mismo panel del documento. */
export function panelDeBandeja(busqueda: { panel?: string | string[]; doc?: string | string[] }): PanelDeBandeja | null {
  const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const pedido = /^(doc|grupo|traspaso|casos)-(.+)$/.exec(uno(busqueda.panel));
  if (pedido) return { tipo: pedido[1] as PanelDeBandeja["tipo"], clave: pedido[2]! };
  const doc = uno(busqueda.doc);
  return doc ? { tipo: "doc", clave: doc } : null;
}
