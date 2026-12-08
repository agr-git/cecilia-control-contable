// R26 (D107 A): los permisos de la persona mandan sobre la pantalla. Una sola función, con el rol y los permisos de la
// persona (módulo × sede × acción), dice qué módulos ve, si una ruta de módulo abre y qué acciones ofrece cada pantalla.
// El menú (components/marco/navegacion.ts), la guarda (`puedeAbrir`), Mi sede y la matriz «Cambiar por sede» la usan.
// El tope por rol se mantiene (D115 [S]): un permiso que el rol no admite no vale aunque esté en la base.
// Pura: sin red, sin base y sin reloj. Quien hace cumplir los permisos sobre los datos sigue siendo la base (tiene_permiso).
import { ACCIONES_DEL_ROL } from "./personas";
import { MODULOS, NOMBRE_MODULO, type Accion, type ClaveModulo, type PermisoNuevo, type Rol } from "./permisos";

export type Permiso = PermisoNuevo;

// Las acciones que tienen pantalla en cada módulo [S, R26]: «ver» es la pantalla del módulo; «cargar», su archivo (o, en
// compras, el soporte y lo que llegó en Mi sede); «aprobar», la bandeja y lo que necesita atención (en planeación,
// «Calcular con los archivos de Inventarios», que no propone documentos); «cerrar», el cierre del mes. Planeación e
// impuestos no tienen archivo que cargar (sus motores leen el de inventarios); Migración (/migracion) solo se lee. Cuando un bloque le dé pantalla a una
// acción nueva (R40 o R41: el auxiliar por cuenta en impuestos), la suma aquí.
export const ACCIONES_CON_PANTALLA: Record<ClaveModulo, readonly Accion[]> = {
  compras: ["ver", "cargar", "aprobar", "cerrar"],
  egresos: ["ver", "cargar", "aprobar", "cerrar"],
  conciliacion: ["ver", "cargar", "aprobar", "cerrar"],
  inventarios: ["ver", "cargar", "aprobar", "cerrar"],
  planeacion: ["ver", "aprobar", "cerrar"],
  nomina: ["ver", "cargar", "aprobar", "cerrar"],
  impuestos: ["ver", "aprobar", "cerrar"],
  migracion: ["ver"],
};

// Los módulos que admite cada rol. La nómina, solo la dueña y el contador (este, si se la dan: su propia sección de la
// ficha). Migración es una pantalla de Ajustes de la dueña y el contador: la auxiliar y el colaborador no la tienen.
const MODULOS_DEL_ROL: Record<Rol, readonly ClaveModulo[]> = {
  dueno: MODULOS,
  contador: MODULOS,
  auxiliar: MODULOS.filter((m) => m !== "nomina" && m !== "migracion"),
  colaborador: MODULOS.filter((m) => m !== "nomina" && m !== "migracion"),
};

const admite = (rol: Rol, modulo: ClaveModulo, accion: Accion): boolean =>
  MODULOS_DEL_ROL[rol].includes(modulo) && ACCIONES_DEL_ROL[rol].includes(accion) && ACCIONES_CON_PANTALLA[modulo].includes(accion);

export interface Acceso {
  // Los módulos que ve (con «ver» en alguna sede), en el orden de MODULOS.
  modulos: ClaveModulo[];
  // Si puede hacer la acción en el módulo y la sede (nula: toda la empresa, que pide el permiso sobre todas las sedes,
  // salvo «ver», como tiene_permiso en la base).
  puede: (accion: Accion, modulo: ClaveModulo, sede: string | null) => boolean;
  // Las sedes (de las dadas) donde puede hacer la acción en el módulo.
  sedesDonde: (accion: Accion, modulo: ClaveModulo, sedes: readonly string[]) => string[];
}

export function accesoDe(rol: Rol, permisos: readonly Permiso[]): Acceso {
  const validos = permisos.filter((p) => admite(rol, p.modulo, p.accion));
  const puede = (accion: Accion, modulo: ClaveModulo, sede: string | null): boolean =>
    validos.some((p) => p.modulo === modulo && p.accion === accion && (p.sede_id === null || p.sede_id === sede || (sede === null && accion === "ver")));
  // Sin «ver» no hay pantalla: «cargar» solo no abre el módulo.
  const modulos = MODULOS.filter((m) => validos.some((p) => p.modulo === m && p.accion === "ver"));
  return { modulos, puede, sedesDonde: (accion, modulo, sedes) => sedes.filter((s) => puede(accion, modulo, s)) };
}

// Si una ruta de módulo (/modulos/<clave>) abre; nulo si la ruta no es de un módulo (la decide el rol).
export function abreRutaDeModulo(rol: Rol, permisos: readonly Permiso[], ruta: string): boolean | null {
  const limpia = ruta.split("#")[0]?.split("?")[0] ?? ruta;
  const m = /^\/modulos\/([^/]+)$/.exec(limpia);
  if (!m) return null;
  return accesoDe(rol, permisos).modulos.includes(m[1] as ClaveModulo);
}

// La matriz «Cambiar por sede»: los módulos y las acciones que ofrece a cada rol. Nómina va aparte (su sección).
export function modulosDeLaMatriz(rol: Rol): ClaveModulo[] {
  return MODULOS_DEL_ROL[rol].filter((m) => m !== "nomina");
}
export function accionesDeLaMatriz(rol: Rol, modulo: ClaveModulo): Accion[] {
  return ACCIONES_DEL_ROL[rol].filter((a) => admite(rol, modulo, a));
}

const yLista = (partes: readonly string[]): string =>
  partes.length <= 1 ? (partes[0] ?? "") : `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}`;

// Una línea debajo de la matriz: qué ve hoy la persona con lo guardado (y dónde carga, si carga). Cuenta la nómina, si
// la tiene, y dice que Migración está en Ajustes. Cambia al guardar, no al marcar.
export function loQueVeConLoMarcado(rol: Rol, permisos: readonly Permiso[]): string {
  const a = accesoDe(rol, permisos);
  const ve = a.modulos;
  if (ve.length === 0) return rol === "colaborador" ? "Hoy no ve ningún módulo: solo Mi sede, Lo que cargaste y Ayuda." : "Hoy no ve ningún módulo.";
  const carga = ve.filter((m) => permisos.some((p) => p.modulo === m && p.accion === "cargar" && admite(rol, m, "cargar")));
  const nombres = (ms: readonly ClaveModulo[]) => yLista(ms.map((m) => (m === "migracion" ? "Migración (en Ajustes)" : NOMBRE_MODULO[m])));
  return `Hoy ve ${nombres(ve)}${carga.length > 0 ? `, y puede cargar en ${nombres(carga)}` : ""}.`;
}
