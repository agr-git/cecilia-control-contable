// Permisos: módulos, acciones, plantillas por rol y pantalla de inicio.
// Aquí solo se calcula qué permisos dar. Quien los hace cumplir es la base, con seguridad por fila
// (supabase/migrations/20_accesos.sql): estas funciones no deciden qué lee nadie.

export const MODULOS = ["compras", "egresos", "nomina", "planeacion", "inventarios", "conciliacion", "impuestos", "migracion"] as const;
export type ClaveModulo = (typeof MODULOS)[number];

// Los módulos que llevan cierre mensual. Migración no tiene periodo.
export const MODULOS_CON_PERIODO = ["compras", "egresos", "nomina", "planeacion", "inventarios", "conciliacion", "impuestos"] as const;

export const NOMBRE_MODULO: Record<ClaveModulo, string> = {
  compras: "Compras",
  egresos: "Egresos",
  nomina: "Nómina",
  planeacion: "Planeación de compras",
  inventarios: "Inventarios",
  conciliacion: "Conciliación bancaria",
  impuestos: "Impuestos",
  migracion: "Migración",
};

export const ACCIONES = ["ver", "cargar", "aprobar", "cerrar"] as const;
export type Accion = (typeof ACCIONES)[number];

export const NOMBRE_ACCION: Record<Accion, string> = { ver: "Ver", cargar: "Cargar", aprobar: "Aprobar", cerrar: "Cerrar el mes" };

// R7 (decisión 0005, h): el auxiliar contable es dueño de la bandeja diaria; el contador supervisa.
export const ROLES = ["dueno", "contador", "auxiliar", "colaborador"] as const;
export type Rol = (typeof ROLES)[number];

export const NOMBRE_ROL: Record<Rol, string> = { dueno: "Dueña", contador: "Contador", auxiliar: "Auxiliar contable", colaborador: "Colaborador de sede" };

// R36: el colaborador ve la planeación de compras de su sede (la sede es la que compra); solo la ve: ni la calcula ni la cierra.
export const MODULOS_DEL_COLABORADOR: readonly ClaveModulo[] = ["compras", "inventarios", "conciliacion", "planeacion"];
export const SOLO_VER_DEL_COLABORADOR: readonly ClaveModulo[] = ["planeacion"];
// Compras (con los soportes), egresos, conciliación (con ventas, caja y datáfonos), inventarios e impuestos. Sin nómina.
export const MODULOS_DEL_AUXILIAR: readonly ClaveModulo[] = ["compras", "egresos", "conciliacion", "inventarios", "impuestos"];

export function esModulo(valor: unknown): valor is ClaveModulo {
  return typeof valor === "string" && (MODULOS as readonly string[]).includes(valor);
}
export function esAccion(valor: unknown): valor is Accion {
  return typeof valor === "string" && (ACCIONES as readonly string[]).includes(valor);
}
export function esRol(valor: unknown): valor is Rol {
  return typeof valor === "string" && (ROLES as readonly string[]).includes(valor);
}

// A quién puede mirar la dueña con «Ver como esta persona»: a todos los roles menos al suyo (también lo dice la base,
// en quien_mira()).
export const ROLES_MIRABLES = ["contador", "auxiliar", "colaborador"] as const satisfies readonly Rol[];
export function esRolMirable(valor: unknown): valor is (typeof ROLES_MIRABLES)[number] {
  return typeof valor === "string" && (ROLES_MIRABLES as readonly string[]).includes(valor);
}

// sede_id nula significa todas las sedes.
export interface PermisoNuevo {
  modulo: ClaveModulo;
  sede_id: string | null;
  accion: Accion;
}

// Plantillas de tasks/b2-accesos-y-panel.md:
// la dueña, todo; el contador, ver, aprobar y cerrar en todas las sedes y módulos;
// el colaborador, ver y cargar en su sede para compras, inventarios y conciliación, y desde R36 ver la planeación.
// R7: el auxiliar contable, ver, cargar y aprobar en sus módulos y en todas las sedes; nunca cerrar.
// Lo que se marque en el formulario estrecha la plantilla del contador, del auxiliar y del colaborador; nunca la de la dueña.
export function plantillaDePermisos(rol: Rol, elegido: { sedes: readonly string[]; modulos: readonly ClaveModulo[] }): PermisoNuevo[] {
  const acciones: readonly Accion[] = rol === "dueno" ? ACCIONES : rol === "contador" ? ["ver", "aprobar", "cerrar"] : rol === "auxiliar" ? ["ver", "cargar", "aprobar"] : ["ver", "cargar"];
  const porDefecto: readonly ClaveModulo[] = rol === "colaborador" ? MODULOS_DEL_COLABORADOR : rol === "auxiliar" ? MODULOS_DEL_AUXILIAR : MODULOS;
  const modulos = rol === "dueno" || elegido.modulos.length === 0 ? porDefecto : MODULOS.filter((m) => elegido.modulos.includes(m));
  // Un colaborador siempre trabaja en sedes concretas. La dueña, en todas.
  const sedes: readonly (string | null)[] =
    rol === "dueno" ? [null] : (rol === "contador" || rol === "auxiliar") && elegido.sedes.length === 0 ? [null] : [...new Set(elegido.sedes)];

  const permisos: PermisoNuevo[] = [];
  for (const modulo of modulos) {
    for (const sede_id of sedes) {
      for (const accion of acciones) if (rol !== "colaborador" || accion === "ver" || !SOLO_VER_DEL_COLABORADOR.includes(modulo)) permisos.push({ modulo, sede_id, accion });
    }
  }
  return permisos;
}

export function clavePermiso(p: PermisoNuevo): string {
  return `${p.modulo}|${p.sede_id ?? "todas"}|${p.accion}`;
}

// Qué filas borrar y cuáles agregar para pasar de los permisos actuales a los deseados.
export function diferenciaDePermisos(
  actuales: readonly (PermisoNuevo & { id: string })[],
  deseados: readonly PermisoNuevo[],
): { quitar: string[]; dar: PermisoNuevo[] } {
  const quiere = new Map(deseados.map((p) => [clavePermiso(p), p]));
  const tiene = new Set(actuales.map(clavePermiso));
  return {
    quitar: actuales.filter((p) => !quiere.has(clavePermiso(p))).map((p) => p.id),
    dar: [...quiere.entries()].filter(([clave]) => !tiene.has(clave)).map(([, p]) => p),
  };
}

// R18 (DR-19): la auxiliar entra a «Tu día», sus cinco pasos en orden (antes, R7: la bandeja). R19 (DR-20): el
// contador, a su inicio (/inicio): lo que le toca, lo que necesita atención por motivo, el cierre y lo que espera a
// otros (antes, R7: la bandeja de atención).
export type Inicio = "/panel" | "/tu-dia" | "/inicio" | "/mi-sede";

export function inicioDe(rol: Rol): Inicio {
  return rol === "dueno" ? "/panel" : rol === "contador" ? "/inicio" : rol === "auxiliar" ? "/tu-dia" : "/mi-sede";
}

// La ruta sin sus parámetros: para saber si una pantalla es la de inicio.
export function rutaDe(destino: string): string {
  return destino.split("?")[0] ?? destino;
}

// Agrega un parámetro a un destino que puede traer ya los suyos.
export function conParametro(destino: string, clave: string, valor: string): string {
  return `${destino}${destino.includes("?") ? "&" : "?"}${encodeURIComponent(clave)}=${encodeURIComponent(valor)}`;
}
