// R16 · El inicio de la dueña (DR-01, DR-02, DR-05; tasks/r16-inicio-de-la-duena.md): «Te toca a ti» en orden y con
// palabras, el estado de cada sede en una línea y, en el detalle de una sede, lo que falta por urgencia con quién
// actúa. Funciones puras: reciben las filas ya leídas (te_toca_a_ti() y nucleo/cierre.ts) con los permisos de quien
// mira. Las pruebas están en nucleo/inicio.test.ts.
import { PARTES_DEL_CIERRE, type ClaveParte, type FilaDelCierre } from "./cierre";
import type { Celda } from "./panel";
import type { ClaveModulo } from "./permisos";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;
// «Hernán Ospina (contador)» → «Hernán Ospina»: un rol entre paréntesis al final del nombre sobra en la frase (los
// nombres sembrados lo traían hasta #75; una base sembrada antes todavía lo trae).
export const sinRol = (nombre: string): string => nombre.replace(/\s*\([^)]*\)\s*$/, "");
const enLista = (cosas: readonly string[]): string => (cosas.length <= 1 ? (cosas[0] ?? "") : `${cosas.slice(0, -1).join(", ")} y ${cosas[cosas.length - 1]}`);

// ---------------------------------------------------------------------------------------------------------------
// «Te toca a ti»
// ---------------------------------------------------------------------------------------------------------------

// Una fila de te_toca_a_ti() (supabase/migrations/108).
export interface FilaTeToca {
  tipo: string;
  objeto: string;
  objeto_id: string;
  sede_id: string | null;
  periodo: string | null;
  creado_en: string;
  detalle: Record<string, unknown>;
}

export interface Decision {
  clave: string;
  titulo: string;
  cuales?: string; // las sedes, entre paréntesis después del título
  porque: string;
  // El único botón. `autorizar`: el formulario que autoriza las nóminas (`ids`) en lote.
  boton: { texto: string; href: string } | { texto: string; autorizar: true };
  ver?: { texto: string; href: string };
  calculoSinValidar: boolean; // «Cálculo sin validar por un contador» al lado del botón (nómina)
  ids: string[];
  // R49: la cifra que se autoriza (nóminas), en centavos como texto; sin el total de alguna fila, no hay cifra.
  valor?: string;
}

export interface ContextoTeToca {
  sedes: ReadonlyMap<string, string>; // id → nombre
  nombres: ReadonlyMap<string, string>; // perfil → nombre
}

// Con su concordancia: «las compras se aprueban solas», «los egresos se aprueban solos».
const MODULO_EN_PLURAL: Record<string, { texto: string; solos: "solos" | "solas" }> = {
  compras: { texto: "las compras", solos: "solas" }, egresos: { texto: "los egresos", solos: "solos" }, nomina: { texto: "las nóminas", solos: "solas" },
  planeacion: { texto: "las sugerencias de compra", solos: "solas" }, inventarios: { texto: "los ajustes de inventario", solos: "solos" },
  conciliacion: { texto: "las conciliaciones", solos: "solas" }, impuestos: { texto: "los impuestos", solos: "solos" },
};

// El orden de los grupos (DR-01): lo que solo ella puede destrabar primero.
const ORDEN_DE_GRUPO: Record<string, number> = { nomina_por_autorizar: 0, propuesta_sin_activar: 1, invitacion_vencida: 2, pregunta: 3, traspaso: 4 };

const texto = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));

export function textoDeDecisiones(n: number): string {
  return n === 0 ? "No te toca nada hoy" : plural(n, "decisión", "decisiones");
}

function recortar(t: string, max = 120): string {
  const limpio = t.replace(/\s+/g, " ").trim();
  return limpio.length <= max ? limpio : `${limpio.slice(0, max).trimEnd()}…`;
}

// La suma de lo que se autoriza, con bigint: el total de cada nómina llega en centavos como texto (te_toca_a_ti()).
function valorDe(nominas: readonly FilaTeToca[]): { valor?: string } {
  let suma = 0n;
  for (const n of nominas) {
    const t = texto(n.detalle.total_centavos);
    if (!/^-?\d+$/.test(t)) return {};
    suma += BigInt(t);
  }
  return { valor: suma.toString() };
}

export function decisionesDeLaDuena(filas: readonly FilaTeToca[], ctx: ContextoTeToca): Decision[] {
  const conocidas = filas
    .filter((f) => f.tipo in ORDEN_DE_GRUPO)
    .slice()
    .sort((a, b) => (ORDEN_DE_GRUPO[a.tipo] ?? 9) - (ORDEN_DE_GRUPO[b.tipo] ?? 9) || a.creado_en.localeCompare(b.creado_en));
  const decisiones: Decision[] = [];

  // Las nóminas validadas, juntas: una sola decisión con cuáles (DR-05).
  const nominas = conocidas.filter((f) => f.tipo === "nomina_por_autorizar");
  if (nominas.length > 0) {
    const porSede = nominas.slice().sort((a, b) => (ctx.sedes.get(a.sede_id ?? "") ?? "").localeCompare(ctx.sedes.get(b.sede_id ?? "") ?? "", "es"));
    const meses = [...new Set(nominas.map((n) => texto(n.periodo)))].filter((p) => p !== "").sort().map((p) => MESES[Number(p.slice(5, 7)) - 1] ?? p);
    const sedes = [...new Set(porSede.map((n) => ctx.sedes.get(n.sede_id ?? "") ?? "una sede"))];
    const una = nominas.length === 1;
    decisiones.push({
      clave: "nominas",
      titulo: `Autorizar ${plural(nominas.length, "nómina", "nóminas")}${meses.length > 0 ? ` de ${enLista(meses)}` : ""}`,
      cuales: enLista(sedes),
      porque: `El contador ya ${una ? "la" : "las"} validó.`,
      boton: { texto: una ? "Autorizar la nómina" : "Autorizar las nóminas", autorizar: true },
      ver: { texto: una ? "Verla" : "Verlas", href: "/modulos/nomina?pestana=revisar" },
      calculoSinValidar: true,
      ids: porSede.map((n) => n.objeto_id),
      ...valorDe(nominas),
    });
  }

  for (const f of conocidas) {
    if (f.tipo === "propuesta_sin_activar") {
      const modulo = MODULO_EN_PLURAL[texto(f.detalle.modulo)] ?? { texto: "los documentos", solos: "solos" };
      const quien = ctx.nombres.get(texto(f.detalle.propuesta_por));
      decisiones.push({
        clave: `propuesta:${f.objeto_id}`,
        titulo: `Decidir si ${modulo.texto} se aprueban ${modulo.solos}`,
        porque: quien ? `Lo propuso ${sinRol(quien)}, el contador.` : "Lo propuso el contador.",
        boton: { texto: "Verla", href: "/aprobacion" },
        calculoSinValidar: false,
        ids: [f.objeto_id],
      });
    } else if (f.tipo === "invitacion_vencida") {
      const quien = ctx.nombres.get(f.objeto_id);
      decisiones.push({
        clave: `invitacion:${f.objeto_id}`,
        titulo: quien ? `La invitación de ${sinRol(quien)} venció` : "Una invitación venció",
        porque: "No entró a tiempo. Copia un enlace nuevo o elimina la invitación.",
        boton: { texto: "Ver", href: `/accesos/${f.objeto_id}` },
        calculoSinValidar: false,
        ids: [f.objeto_id],
      });
    } else if (f.tipo === "pregunta") {
      const de = texto(f.detalle.de_nombre) || ctx.nombres.get(texto(f.detalle.de)) || "";
      decisiones.push({
        clave: `pregunta:${texto(f.detalle.comentario) || f.objeto_id}`,
        titulo: de ? `${sinRol(de)} te hizo una pregunta` : "Te hicieron una pregunta",
        porque: recortar(texto(f.detalle.texto)),
        boton: { texto: "Responder", href: `/documentos/${f.objeto_id}` },
        calculoSinValidar: false,
        ids: [f.objeto_id],
      });
    } else if (f.tipo === "traspaso") {
      const de = texto(f.detalle.de_nombre);
      decisiones.push({
        clave: `traspaso:${texto(f.detalle.traspaso) || f.objeto_id}`,
        titulo: de ? `Te lo pasó ${sinRol(de)}` : "Te pasaron algo",
        porque: recortar(texto(f.detalle.nota)) || "Ábrelo para ver qué necesita.",
        boton: { texto: "Abrirlo", href: f.objeto === "documento" ? `/documentos/${f.objeto_id}` : "/bandeja" },
        calculoSinValidar: false,
        ids: [f.objeto_id],
      });
    }
  }
  return decisiones;
}

// Cuántas decisiones hay, sin nombres: lo que dice el número junto a «Inicio» en la barra.
export function cuantasDecisiones(filas: readonly FilaTeToca[]): number {
  return decisionesDeLaDuena(filas, { sedes: new Map(), nombres: new Map() }).length;
}

// ---------------------------------------------------------------------------------------------------------------
// «Tus sedes»: una línea por sede
// ---------------------------------------------------------------------------------------------------------------

export type TipoDeEstadoDeSede = "problema" | "transito" | "bien";
export interface EstadoDeSede {
  tipo: TipoDeEstadoDeSede;
  icono: "atrasado" | "pendiente" | "cerrado" | "lista";
  texto: string;
  listas: number;
  detalle: string; // en escritorio, debajo del nombre
  orden: number; // la más urgente primero
}

// Cómo se nombra cada parte en «lo más urgente: …».
const CORTO: Record<ClaveParte, string> = {
  compras: "las compras", soportes: "los soportes", caja: "la caja", datafonos: "los datáfonos", nomina: "la nómina", inventario: "el inventario", ica: "el ICA",
};

const TOTAL = PARTES_DEL_CIERRE.length;

function masUrgente(fila: FilaDelCierre): ClaveParte | null {
  let peor: { clave: ClaveParte; dias: number } | null = null;
  for (const parte of PARTES_DEL_CIERRE) {
    const c = fila.celdas[parte.clave];
    if (c.estado === "atrasado" && (peor === null || c.diasDeAtraso > peor.dias)) peor = { clave: parte.clave, dias: c.diasDeAtraso };
  }
  return peor?.clave ?? null;
}

export function estadoDeSede(fila: FilaDelCierre, opciones: { enCurso?: boolean } = {}): EstadoDeSede {
  const listas = `${fila.listas} de ${TOTAL} partes listas`;
  if (fila.cerrada) return { tipo: "transito", icono: "cerrado", texto: "Cerró el mes", listas: fila.listas, detalle: listas, orden: 3_000 };
  if (fila.diasDeAtraso > 0) {
    const urgente = masUrgente(fila);
    return {
      tipo: "problema", icono: "atrasado", texto: `Atrasada ${plural(fila.diasDeAtraso, "día", "días")}`, listas: fila.listas,
      detalle: `${listas}${urgente ? ` · lo más urgente: ${CORTO[urgente]}` : ""}`, orden: -fila.diasDeAtraso,
    };
  }
  if (fila.lista) return { tipo: "bien", icono: "lista", texto: "Lista para cerrar", listas: fila.listas, detalle: `${listas} · la cierra el contador`, orden: 1_000 };
  return { tipo: "transito", icono: "pendiente", texto: opciones.enCurso ? "En curso, sin atraso" : "Con pendientes, sin atraso", listas: fila.listas, detalle: `${listas} · nada atrasado`, orden: 2_000 - fila.listas };
}

export function resumenDeSedes(filas: readonly FilaDelCierre[]): string {
  if (filas.length === 0) return "Todavía no hay sedes.";
  const cuenta = { atrasada: 0, pendientes: 0, lista: 0, cerrada: 0 };
  for (const f of filas) {
    if (f.cerrada) cuenta.cerrada += 1;
    else if (f.diasDeAtraso > 0) cuenta.atrasada += 1;
    else if (f.lista) cuenta.lista += 1;
    else cuenta.pendientes += 1;
  }
  const partes: string[] = [];
  if (cuenta.atrasada > 0) partes.push(plural(cuenta.atrasada, "sede atrasada", "sedes atrasadas"));
  if (cuenta.pendientes > 0) partes.push(`${cuenta.pendientes} con pendientes`);
  if (cuenta.lista > 0) partes.push(`${cuenta.lista} ${cuenta.lista === 1 ? "lista" : "listas"} para cerrar`);
  if (cuenta.cerrada > 0) partes.push(`${cuenta.cerrada} ${cuenta.cerrada === 1 ? "cerrada" : "cerradas"}`);
  // Solo la primera cifra lleva «sede(s)»: «1 sede atrasada, 1 con pendientes y 1 cerrada».
  const primera = partes[0] ?? "";
  if (!/sedes? /.test(primera)) partes[0] = primera.replace(/^(\d+) /, (_, n: string) => `${n} ${n === "1" ? "sede" : "sedes"} `);
  return `${enLista(partes)}.`;
}

// ---------------------------------------------------------------------------------------------------------------
// El detalle de una sede: qué falta, por urgencia, y quién actúa
// ---------------------------------------------------------------------------------------------------------------

export type RolDelEquipo = "dueno" | "contador" | "auxiliar" | "colaborador";
export interface PersonaDelEquipo {
  id: string;
  nombre: string;
  rol: RolDelEquipo;
  sedes: readonly string[]; // las del colaborador
  entro: boolean; // ya usó su cuenta (sin invitación pendiente o vencida)
}

export interface QuienActua {
  texto: string;
  teToca: boolean;
}

export interface ParteDelDetalle {
  clave: ClaveParte;
  nombre: string;
  modulo: ClaveModulo;
  celda: Celda;
  quien: QuienActua;
}

export interface DetalleDeSede {
  pendientes: ParteDelDetalle[];
  listas: { clave: ClaveParte; nombre: string; modulo: ClaveModulo }[];
}

const ROL_ENTRE_PARENTESIS: Record<RolDelEquipo, string> = { dueno: "dueña", contador: "contador", auxiliar: "auxiliar contable", colaborador: "sede" };
const ROL_SIN_PERSONA: Record<Exclude<RolDelEquipo, "colaborador">, string> = { dueno: "a la dueña", contador: "al contador", auxiliar: "a la auxiliar contable" };

const tiene = (celda: Celda, patron: RegExp): boolean => celda.detalle.some((l) => patron.test(l));

// Quién destraba cada parte (DR-02; la maqueta): la regla de la práctica, por parte y por lo que le falta.
function rolQueActua(clave: ClaveParte, celda: Celda): RolDelEquipo {
  switch (clave) {
    case "nomina":
      return tiene(celda, /Falta que la dueña la autorice/) ? "dueno" : "contador";
    case "caja":
      return tiene(celda, /^Falta: cuadrar la caja/) ? "colaborador" : "auxiliar";
    case "soportes":
      if (tiene(celda, /sin completar/)) return "colaborador";
      return tiene(celda, /registrar a mano/) ? "contador" : "auxiliar";
    case "compras":
    case "datafonos":
      return "auxiliar";
    case "inventario":
    case "ica":
      return "contador";
  }
}

function personaDe(rol: RolDelEquipo, sede: string, equipo: readonly PersonaDelEquipo[]): PersonaDelEquipo | undefined {
  const candidatas = equipo
    .filter((p) => p.rol === rol && (rol !== "colaborador" || p.sedes.includes(sede)))
    .sort((a, b) => Number(b.entro) - Number(a.entro) || a.nombre.localeCompare(b.nombre, "es"));
  return candidatas[0];
}

// `conoceLasSedes`: falso cuando quien mira no puede leer los permisos de los demás (el contador): no se sabe quién
// atiende cada sede, y se dice «la sede» sin inventar un nombre.
export interface QuienMira {
  rol: RolDelEquipo;
  yo: string;
  equipo: readonly PersonaDelEquipo[];
  conoceLasSedes?: boolean;
}

export function quienActua(clave: ClaveParte, celda: Celda, sede: string, mira: QuienMira): QuienActua {
  const rol = rolQueActua(clave, celda);
  if (rol === "colaborador" && mira.conoceLasSedes === false && mira.rol !== "colaborador") return { texto: "Le toca a la sede", teToca: false };
  const persona = personaDe(rol, sede, mira.equipo);
  if (rol === mira.rol && (rol !== "colaborador" || persona?.id === mira.yo || !persona)) return { texto: "Te toca a ti", teToca: true };
  if (!persona) return { texto: rol === "colaborador" ? "Le toca a la sede: todavía no tiene a nadie que la atienda" : `Le toca ${ROL_SIN_PERSONA[rol]}`, teToca: false };
  if (persona.id === mira.yo) return { texto: "Te toca a ti", teToca: true };
  return { texto: `Le toca a ${sinRol(persona.nombre)} (${ROL_ENTRE_PARENTESIS[rol]})`, teToca: false };
}

const atencion = (c: Celda): boolean => c.detalle.some((l) => /^Necesita atención/.test(l));

export function detalleDeSede(fila: FilaDelCierre, mira: QuienMira): DetalleDeSede {
  const pendientes: (ParteDelDetalle & { i: number })[] = [];
  const listas: DetalleDeSede["listas"] = [];
  PARTES_DEL_CIERRE.forEach((parte, i) => {
    const celda = fila.celdas[parte.clave];
    if (celda.estado === "al_dia" || celda.estado === "cerrado") {
      listas.push({ clave: parte.clave, nombre: parte.nombre, modulo: parte.modulo });
      return;
    }
    pendientes.push({ clave: parte.clave, nombre: parte.nombre, modulo: parte.modulo, celda, quien: quienActua(parte.clave, celda, fila.sede.id, mira), i });
  });
  // Por urgencia: lo atrasado (más días primero), lo que te toca a ti, lo que necesita atención y lo demás, en el
  // orden de las partes.
  const rango = (p: ParteDelDetalle): number => (p.celda.estado === "atrasado" ? 0 : p.quien.teToca ? 1 : atencion(p.celda) ? 2 : 3);
  pendientes.sort((a, b) => rango(a) - rango(b) || b.celda.diasDeAtraso - a.celda.diasDeAtraso || a.i - b.i);
  return { pendientes: pendientes.map((p) => ({ clave: p.clave, nombre: p.nombre, modulo: p.modulo, celda: p.celda, quien: p.quien })), listas };
}
