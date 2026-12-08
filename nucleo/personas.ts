// R15 · Personas y accesos (DR-06 a DR-08): la ficha de una persona en palabras, la plantilla de la invitación y el
// permiso de nómina. Reglas puras: quien hace cumplir los permisos es la base.
import { fechaLarga } from "./calendario";
import { ultimoIngresoEnPalabras, type EstadoDePersona } from "./enlaces";
import { MODULOS, NOMBRE_ACCION, NOMBRE_MODULO, plantillaDePermisos, type Accion, type ClaveModulo, type PermisoNuevo, type Rol } from "./permisos";

// Las acciones que puede tener cada rol (las de su plantilla). La matriz fina solo ofrece estas.
export const ACCIONES_DEL_ROL: Record<Rol, readonly Accion[]> = {
  dueno: ["ver", "cargar", "aprobar", "cerrar"],
  contador: ["ver", "aprobar", "cerrar"],
  auxiliar: ["ver", "cargar", "aprobar"],
  colaborador: ["ver", "cargar"],
};

// La ficha del rol: lo que puede y lo que no, en dos listas cortas (maqueta, «Personas y accesos · ficha»).
export const PUEDE_Y_NO_PUEDE: Record<Rol, { puede: readonly string[]; noPuede: readonly string[] }> = {
  colaborador: {
    puede: ["Ver y cargar en su sede: compras, inventarios y conciliación bancaria", "Subir soportes y confirmar lo recibido"],
    noPuede: ["Ver otras sedes", "Aprobar, cerrar el mes o ver la nómina"],
  },
  contador: {
    puede: ["Ver, aprobar y cerrar el mes en todas las sedes", "Validar la nómina (si le das el permiso)"],
    noPuede: ["Dar accesos", "Autorizar la nómina", "Activar lo que se aprueba solo"],
  },
  auxiliar: {
    puede: ["Ver, cargar y aprobar en compras, egresos, conciliación, inventarios e impuestos, en todas las sedes"],
    noPuede: ["Cerrar el mes", "Ver la nómina", "Dar accesos"],
  },
  dueno: {
    puede: ["Todo, en todas las sedes", "Dar y quitar accesos", "Autorizar la nómina"],
    noPuede: ["Validar la nómina que ella misma autoriza"],
  },
};

// Una línea de lo que recibe cada rol, para elegirlo al invitar.
export const LO_QUE_RECIBE: Record<Rol, string> = {
  colaborador: "Carga soportes y confirma lo recibido en su sede",
  auxiliar: "Revisa y aprueba cada día, sin cerrar el mes ni ver la nómina",
  contador: "Aprueba, valida la nómina y cierra el mes",
  dueno: "Todo, también dar y quitar accesos",
};

// Lo que recibe en todas las sedes un rol que no elige sede (texto debajo del rol al invitar).
export const RECIBE_EN_TODAS: Record<Exclude<Rol, "colaborador">, string> = {
  contador: "ver, aprobar y cerrar el mes",
  auxiliar: "ver, cargar y aprobar en sus cinco módulos",
  dueno: "todo",
};

// El orden de los roles en la pantalla.
export const ROLES_AL_INVITAR: readonly Rol[] = ["colaborador", "auxiliar", "contador", "dueno"];

const yLista = (partes: readonly string[]): string =>
  partes.length <= 1 ? (partes[0] ?? "") : `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}`;

export function sedesEnPalabras(sedes: readonly (string | null)[], nombres: ReadonlyMap<string, string>): string {
  if (sedes.length === 0) return "Ninguna sede";
  if (sedes.includes(null)) return "Todas las sedes";
  return yLista([...new Set(sedes)].map((s) => nombres.get(s ?? "") ?? "otra sede"));
}

export interface RenglonDeModulos {
  modulos: string;
  acciones: string;
  sedes: string;
}

// «Ver y cargar · Cable»: un renglón por grupo de módulos con las mismas acciones en las mismas sedes. La nómina va
// aparte (tiene su propia sección en la ficha).
export function modulosEnLista(permisos: readonly PermisoNuevo[], nombres: ReadonlyMap<string, string>): RenglonDeModulos[] {
  const porModulo = new Map<ClaveModulo, { acciones: Set<Accion>; sedes: Set<string | null> }>();
  for (const p of permisos) {
    if (p.modulo === "nomina") continue;
    const m = porModulo.get(p.modulo) ?? { acciones: new Set(), sedes: new Set() };
    m.acciones.add(p.accion);
    m.sedes.add(p.sede_id);
    porModulo.set(p.modulo, m);
  }
  const grupos = new Map<string, { modulos: ClaveModulo[]; acciones: Accion[]; sedes: (string | null)[] }>();
  for (const modulo of MODULOS) {
    const m = porModulo.get(modulo);
    if (!m) continue;
    const acciones = (["ver", "cargar", "aprobar", "cerrar"] as const).filter((a) => m.acciones.has(a));
    const sedes = m.sedes.has(null) ? [null] : [...m.sedes].sort();
    const clave = `${acciones.join(",")}|${sedes.join(",")}`;
    const g = grupos.get(clave) ?? { modulos: [], acciones, sedes };
    g.modulos.push(modulo);
    grupos.set(clave, g);
  }
  return [...grupos.values()].map((g) => {
    const palabras = g.acciones.map((a, i) => (i === 0 ? NOMBRE_ACCION[a] : NOMBRE_ACCION[a].toLowerCase()));
    return { modulos: yLista(g.modulos.map((m) => NOMBRE_MODULO[m])), acciones: yLista(palabras), sedes: sedesEnPalabras(g.sedes, nombres) };
  });
}

// «Puede ver la nómina y los salarios»: solo para el contador (la dueña ya la ve; colaborador y auxiliar, nunca).
export const puedeTenerNomina = (rol: Rol): boolean => rol === "contador";
export const tieneNomina = (permisos: readonly PermisoNuevo[]): boolean => permisos.some((p) => p.modulo === "nomina" && p.accion === "ver");

// Los permisos con la nómina dada o quitada: solo cambian las filas de nómina, con las acciones del rol en todas las sedes.
export function conNominaDe(rol: Rol, permisos: readonly PermisoNuevo[], puede: boolean): PermisoNuevo[] {
  const sin = permisos.filter((p) => p.modulo !== "nomina");
  if (!puede) return sin;
  return [...sin, ...ACCIONES_DEL_ROL[rol].map((accion) => ({ modulo: "nomina" as const, sede_id: null, accion }))];
}

// Lo que recibe una persona al invitarla: la plantilla del rol, con la nómina solo si se marcó y el rol la admite.
export function plantillaDeInvitacion(d: { rol: Rol; sedes: readonly string[]; modulos: readonly ClaveModulo[]; nomina: boolean }): PermisoNuevo[] {
  const plantilla = plantillaDePermisos(d.rol, { sedes: d.sedes, modulos: d.modulos.filter((m) => m !== "nomina") });
  if (d.rol === "dueno") return plantilla;
  return conNominaDe(d.rol, plantilla, d.nomina && puedeTenerNomina(d.rol));
}

// El día en Bogotá de un instante (AAAA-MM-DD). Sin reloj: el instante llega como argumento.
export function diaEnBogota(instante: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(instante));
}

// «11 de noviembre» (o «11 de noviembre de 2025» si es de otro año que hoy). Para «vence el …» y «venció el …».
export function fechaSinHora(instante: string, hoy: string): string {
  const dia = diaEnBogota(instante);
  const larga = fechaLarga(dia);
  return dia.slice(0, 4) === hoy.slice(0, 4) ? larga.replace(/ de \d{4}$/, "") : larga;
}

// ---------- R55 · Personas y accesos en la limpieza visual (maquetas/limpieza/_partes/70-ajustes.js) ----------

type PersonaEnUnaFila = { estado: EstadoDePersona; ultimoIngreso: string | null };

const entro = (ultimo: string | null, hoy: string): string => {
  const palabras = ultimoIngresoEnPalabras(ultimo, hoy);
  return ultimo === null ? palabras : `Entró: ${palabras.charAt(0).toLowerCase()}${palabras.slice(1)}`;
};

/** Lo que anuncia la fila de una persona en la lista: «Activo» no se anuncia; la invitación y «Sin acceso», sí. */
export function anuncioDeLaFila(p: PersonaEnUnaFila, hoy: string): { estado: Exclude<EstadoDePersona["estado"], "Activo"> | null; linea: string } {
  const e = p.estado;
  if (e.estado === "Invitación pendiente") return { estado: e.estado, linea: `Vence el ${fechaSinHora(e.venceEn, hoy)}` };
  if (e.estado === "Invitación vencida") return { estado: e.estado, linea: `Venció el ${fechaSinHora(e.vencioEn, hoy)}` };
  return { estado: e.estado === "Activo" ? null : e.estado, linea: entro(p.ultimoIngreso, hoy) };
}

/** La línea bajo el nombre, en la ficha. */
export function lineaDeLaFicha(p: PersonaEnUnaFila, hoy: string): string {
  const e = p.estado;
  if (e.estado === "Invitación pendiente") return `Todavía no ha entrado. La invitación vence el ${fechaSinHora(e.venceEn, hoy)}`;
  if (e.estado === "Invitación vencida") return `La invitación venció el ${fechaSinHora(e.vencioEn, hoy)}`;
  if (e.estado === "Sin acceso") return "Ya no puede entrar";
  return entro(p.ultimoIngreso, hoy);
}

export const HOJAS_DE_PERSONA = ["rol", "datos", "sede", "eliminar", "puede", "mas"] as const;
export type HojaDePersona = (typeof HOJAS_DE_PERSONA)[number];

/** La hoja que pide la dirección (?panel=…; las de antes, ?cambiar=…, siguen sirviendo). */
export function hojaDePersona(busqueda: { panel?: string; cambiar?: string }): HojaDePersona | null {
  const pedida = busqueda.panel || busqueda.cambiar || "";
  return (HOJAS_DE_PERSONA as readonly string[]).includes(pedida) ? (pedida as HojaDePersona) : null;
}

/** «Módulos y sedes» en una fila: las sedes como valor y los módulos debajo (más de tres, contados). Sin la nómina. */
export function resumenDeModulos(rol: Rol, permisos: readonly PermisoNuevo[], nombres: ReadonlyMap<string, string>): { sedes: string; modulos: string } {
  if (rol === "dueno") return { sedes: "Todas las sedes", modulos: "Todos los módulos" };
  const sin = permisos.filter((p) => p.modulo !== "nomina");
  if (sin.length === 0) return { sedes: "Ninguna sede", modulos: "Sin módulos" };
  const modulos = MODULOS.filter((m) => sin.some((p) => p.modulo === m));
  return { sedes: sedesEnPalabras(sin.map((p) => p.sede_id), nombres), modulos: modulos.length > 3 ? `${modulos.length} módulos` : yLista(modulos.map((m) => NOMBRE_MODULO[m])) };
}
