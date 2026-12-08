// R45 · La parte pura de `pnpm velocidad`: qué se mide (cada pantalla del menú de cada rol, con Ajustes, sus módulos,
// su inicio y las pantallas hijas que abre, y los clics principales), la mediana y la peor de las corridas, y la tabla
// del reporte. Sin red, sin base y sin reloj: las pruebas están en scripts/velocidad.test.ts.
import { navegacionDe, puedeAbrir } from "../components/marco/navegacion";
import { PANTALLAS_HIJAS } from "../nucleo/ayuda";
import { inicioDe, NOMBRE_ROL, ROLES, type Rol } from "../nucleo/permisos";

// La meta del bloque (tasks/r45-velocidad-medicion.md): algo visible en menos de 300 ms y el contenido en menos de 1 s,
// en la versión compilada.
export const META = { algoVisibleMs: 300, contenidoMs: 1000 } as const;

export type Vista = "telefono" | "escritorio";
export const VISTAS: Record<Vista, { width: number; height: number }> = {
  telefono: { width: 390, height: 844 },
  escritorio: { width: 1360, height: 900 },
};

// Quién entra por cada rol: las personas sembradas (simulador/catalogo.ts); la sede, Brayan de Cable.
export const QUIEN_MIDE: Record<Rol, string> = { dueno: "Cecilia Marulanda", contador: "Hernán Ospina", auxiliar: "Natalia Restrepo", colaborador: "Brayan Giraldo" };

export interface PantallaAMedir {
  ruta: string;
  nombre: string;
}

export type ClaveClic = "aprobar" | "abrir-documento" | "cambiar-mes" | "abrir-parte" | "cargar-archivo" | "ver-como";

export interface ClicAMedir {
  clave: ClaveClic;
  rol: Rol;
  nombre: string;
  // Dónde empieza el clic y qué se cuenta como «listo».
  desde: string;
  hasta: string;
}

// Los clics principales, cada uno por el rol que lo hace a diario. Ninguno deja nada escrito: aprobar se deshace dentro
// de sus 5 segundos, «ver como» vuelve a ser tú, y cargar un archivo mide hasta el paso 2 de «Subir un soporte», sin
// enviarlo [S].
export const CLICS: readonly ClicAMedir[] = [
  // R52: la fila de la Bandeja ya no lleva a /documentos/<id>: abre el panel del documento por dirección
  // (?panel=doc-<id>), con la sugerencia y sus acciones. Desde R52 se mide hasta ese panel (antes, hasta la página).
  { clave: "abrir-documento", rol: "auxiliar", nombre: "Abrir un documento desde la Bandeja", desde: "/bandeja", hasta: "el panel del documento (desde R52; antes, el título de su página y su primer renglón)" },
  // R52: la casilla es la de un documento de «Distintos» (las de lo que coincide van ocultas); la barra «Aprobar los
  // marcados» sale al marcarla.
  { clave: "aprobar", rol: "auxiliar", nombre: "Aprobar un documento marcado (y deshacerlo)", desde: "/bandeja", hasta: "«Deshacer la aprobación» a la vista" },
  { clave: "cambiar-mes", rol: "dueno", nombre: "Cambiar de mes en Cierre por sede", desde: "/cierre", hasta: "las sedes del otro mes" },
  // R50: «Cambiar de sede en el detalle de una sede» (`cambiar-sede`) dejó de existir: la pantalla de una sede y sus
  // pestañas se fundieron con la lista, y abrir otra sede es desplegar su tarjeta, sin ir al servidor. Lo que sí va al
  // servidor es abrir el panel de una parte (?panel=parte-<sede>-<clave>), con sus líneas y quién actúa.
  { clave: "abrir-parte", rol: "dueno", nombre: "Abrir una parte de una sede en Cierre por sede", desde: "/cierre", hasta: "el panel de la parte" },
  { clave: "cargar-archivo", rol: "colaborador", nombre: "Elegir la foto en «Subir un soporte» (sin enviar)", desde: "/mi-sede/subir", hasta: "«¿Qué es?», el paso 2" },
  { clave: "ver-como", rol: "dueno", nombre: "«Ver como esta persona» desde la ficha de Brayan", desde: "/accesos/<Brayan>", hasta: "Mi sede de Brayan con la franja" },
];

export interface CorridaDelPlan {
  rol: Rol;
  vista: Vista;
  pantallas: PantallaAMedir[];
  clics: ClicAMedir[];
}

// Las pantallas de un rol: su inicio, todo lo de su menú y Ajustes (con los módulos que ve y Límites) y las pantallas
// hijas que abre (Mi sede, Abrir una sede, Tu manual). Una vez cada ruta, en ese orden.
export function pantallasDe(rol: Rol): PantallaAMedir[] {
  const nav = navegacionDe(rol);
  const vistas = new Map<string, string>();
  const inicio = inicioDe(rol);
  vistas.set(inicio, nav.todas.find((e) => e.ruta === inicio)?.nombre ?? "Inicio");
  for (const e of nav.todas) if (!vistas.has(e.ruta)) vistas.set(e.ruta, e.nombre);
  for (const [ruta, nombre] of Object.entries(PANTALLAS_HIJAS)) if (!vistas.has(ruta) && puedeAbrir(rol, ruta)) vistas.set(ruta, nombre);
  return [...vistas].map(([ruta, nombre]) => ({ ruta, nombre }));
}

export function planDeVelocidad({ roles = [...ROLES], vistas = ["telefono", "escritorio"], solo }: { roles?: readonly Rol[]; vistas?: readonly Vista[]; solo?: string } = {}): CorridaDelPlan[] {
  const plan: CorridaDelPlan[] = [];
  for (const rol of roles) {
    for (const vista of vistas) {
      const todas = pantallasDe(rol);
      const pantallas = solo ? todas.filter((p) => p.ruta === solo) : todas;
      if (solo && pantallas.length === 0) continue;
      plan.push({ rol, vista, pantallas, clics: solo ? [] : CLICS.filter((c) => c.rol === rol) });
    }
  }
  return plan;
}

// Una corrida: milisegundos desde que empieza la navegación (o el clic) hasta el primer pintado con contenido
// («algo visible») y hasta el título y la primera fila a la vista («contenido»). null si no llegó.
export interface Corrida {
  algoVisible: number | null;
  contenido: number | null;
  servidor?: number | null; // hasta el primer byte de la respuesta (solo pantallas)
  error?: string;
}

export interface Medida {
  rol: Rol;
  vista: Vista;
  tipo: "pantalla" | "clic";
  clave: string; // la ruta de la pantalla o la clave del clic
  nombre: string;
  ruta?: string; // la ruta de verdad que se abrió (la del documento, la de la sede)
  primera?: Corrida; // la de calentar, que no cuenta
  corridas: Corrida[];
}

export function mediana(valores: readonly number[]): number | null {
  if (valores.length === 0) return null;
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2 === 1 ? orden[medio]! : (orden[medio - 1]! + orden[medio]!) / 2;
}

export function peor(valores: readonly number[]): number | null {
  return valores.length === 0 ? null : Math.max(...valores);
}

export interface Resumen {
  algoVisible: { mediana: number | null; peor: number | null };
  contenido: { mediana: number | null; peor: number | null };
  servidor: { mediana: number | null; peor: number | null };
  fallas: number;
}

export function resumir(corridas: readonly Corrida[]): Resumen {
  const de = (f: (c: Corrida) => number | null | undefined) => {
    const v = corridas.map(f).filter((x): x is number => typeof x === "number");
    return { mediana: mediana(v), peor: peor(v) };
  };
  return {
    algoVisible: de((c) => c.algoVisible),
    contenido: de((c) => c.contenido),
    servidor: de((c) => c.servidor),
    fallas: corridas.filter((c) => c.contenido === null).length,
  };
}

// Verde si la mediana y la peor llegan a la meta; rojo si alguna no llega o alguna corrida falló.
export function llegaALaMeta(r: Resumen): boolean | null {
  if (r.contenido.mediana === null) return null;
  if (r.fallas > 0) return false;
  const visible = r.algoVisible.peor === null || r.algoVisible.peor < META.algoVisibleMs;
  return visible && (r.contenido.peor ?? Infinity) < META.contenidoMs;
}

const ms = (v: number | null): string => (v === null ? "—" : String(Math.round(v)));
const par = (p: { mediana: number | null; peor: number | null }): string => `${ms(p.mediana)} / ${ms(p.peor)}`;
const NOMBRE_VISTA: Record<Vista, string> = { telefono: "teléfono (390 × 844)", escritorio: "escritorio (1360 × 900)" };

function celdas(m: Medida | undefined): string {
  if (!m) return "sin medir | sin medir";
  const r = resumir(m.corridas);
  const fallas = r.fallas > 0 ? ` (${r.fallas} de ${m.corridas.length} no llegaron)` : "";
  return `${par(r.algoVisible)} | ${par(r.contenido)}${fallas}`;
}

function marca(m: Medida | undefined): string {
  if (!m) return "sin medir";
  const llega = llegaALaMeta(resumir(m.corridas));
  return llega === null ? "sin medir" : llega ? "🟢" : "🔴";
}

// La tabla del reporte: una por rol y tamaño, una fila por pantalla y por clic del plan (también las que no se
// midieron, que dicen «sin medir»), con la compilada, el antes de desarrollo (R45) y el después de desarrollo (R46),
// mediana / peor en ms. La marca es la de la compilada (la meta es de la compilada); sin compilada, la del después y,
// sin después, la del antes, entre paréntesis.
export const ETIQUETAS = ["compilada", "desarrollo", "despues"] as const;
export type Etiqueta = (typeof ETIQUETAS)[number];
export function tablaDeVelocidad(plan: readonly CorridaDelPlan[], { compilada = [], desarrollo = [], despues = [] }: { compilada?: readonly Medida[]; desarrollo?: readonly Medida[]; despues?: readonly Medida[] }): string {
  const buscar = (lista: readonly Medida[], rol: Rol, vista: Vista, tipo: Medida["tipo"], clave: string) => lista.find((m) => m.rol === rol && m.vista === vista && m.tipo === tipo && m.clave === clave);
  const partes: string[] = [];
  for (const c of plan) {
    partes.push(`### ${NOMBRE_ROL[c.rol]} (${QUIEN_MIDE[c.rol]}), ${NOMBRE_VISTA[c.vista]}`);
    partes.push("");
    partes.push("| Meta | Pantalla o clic | Ruta | Compilada: algo visible | Compilada: contenido | Antes (R45, desarrollo): algo visible | Antes (R45, desarrollo): contenido | Después (R46, desarrollo): algo visible | Después (R46, desarrollo): contenido |");
    partes.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
    const fila = (tipo: Medida["tipo"], clave: string, nombre: string, ruta: string) => {
      const comp = buscar(compilada, c.rol, c.vista, tipo, clave);
      const antes = buscar(desarrollo, c.rol, c.vista, tipo, clave);
      const desp = buscar(despues, c.rol, c.vista, tipo, clave);
      const m = comp ? marca(comp) : desp ? `(${marca(desp)} después)` : antes ? `(${marca(antes)} antes)` : "sin medir";
      partes.push(`| ${m} | ${nombre} | ${ruta} | ${celdas(comp)} | ${celdas(antes)} | ${celdas(desp)} |`);
    };
    for (const p of c.pantallas) fila("pantalla", p.ruta, p.nombre, `\`${p.ruta}\``);
    for (const k of c.clics) fila("clic", k.clave, `Clic: ${k.nombre}`, `desde \`${k.desde}\` hasta ${k.hasta}`);
    partes.push("");
  }
  return partes.join("\n");
}
