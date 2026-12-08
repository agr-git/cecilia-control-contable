// Qué pantallas ofrece la navegación a cada rol (decisión 0007; DR-03 y DR-15; la maqueta aprobada). Una barra con
// secciones de cinco entradas o menos, y lo administrativo en «Ajustes», junto al nombre. Es el registro de accesos
// por rol de antes, regrupado: solo quita lo que la 0007 quita (lo que a ese rol solo le decía «no») y solo suma lo
// que la 0007 suma («Cierre por sede» al contador). La guarda del servidor es esta misma lista (S15): `puedeAbrir`.
// R26 (D107 A): los módulos del menú y de la guarda salen de los permisos de la persona (nucleo/acceso.ts), no del rol;
// sin permisos dados, la navegación es la de la plantilla del rol (la de la invitación).
// Pura: sin red, sin base y sin reloj; las pruebas están en tests/navegacion.test.ts.
import { modulos } from "@/motores/registro";
import { abreRutaDeModulo, accesoDe, type Permiso } from "@/nucleo/acceso";
import { inicioDe, plantillaDePermisos, type ClaveModulo, type Rol } from "@/nucleo/permisos";

export type Icono =
  | "inicio"
  | "cierre"
  | "bandeja"
  | "accesos"
  | "aprobacion"
  | "bitacora"
  | "modulos"
  | "salida"
  | "parametros"
  | "sede"
  | "migracion"
  | "ayuda"
  | "limites"
  | "mi-sede"
  | "cargaste"
  | "modelo"
  | "tu-dia"
  | "de-las-sedes"
  | "compras"
  | "egresos"
  | "nomina"
  | "planeacion"
  | "inventarios"
  | "conciliacion"
  | "impuestos";

export interface Entrada {
  ruta: string;
  nombre: string;
  icono: Icono;
  // Rutas que también cuentan como esta entrada (por ejemplo, todos los módulos para «Módulos»).
  prefijo?: string;
  // Está en «Ajustes», no en la barra.
  ajuste?: boolean;
  // R16: cuántas decisiones esperan a quien mira (junto a «Inicio» de la dueña). Lo pone el marco, no el registro.
  numero?: number;
}

// R16: la misma navegación con el número de lo que le toca junto a la entrada de inicio.
export function conNumeroEnInicio(nav: Navegacion, inicio: string, numero: number): Navegacion {
  if (numero <= 0) return nav;
  return { ...nav, secciones: nav.secciones.map((s) => ({ ...s, entradas: s.entradas.map((e) => (e.ruta === inicio ? { ...e, numero } : e)) })) };
}

export interface Seccion {
  titulo: string | null;
  entradas: Entrada[];
}

export interface Navegacion {
  secciones: Seccion[];
  // Lo que muestra «Ajustes»; vacío para la auxiliar y el colaborador.
  ajustes: Seccion[];
  // Todo lo que el rol puede abrir, para «Ir a…» y para la guarda: cada módulo por su nombre, Ajustes y Límites.
  todas: Entrada[];
}

const modulo = (clave: ClaveModulo): Entrada => {
  const m = modulos().find((x) => x.clave === clave);
  return { ruta: `/modulos/${clave}`, nombre: m?.nombre ?? clave, icono: clave as Icono };
};
const DE_MODULOS: Entrada[] = modulos().map((m) => modulo(m.clave));
// R26: los módulos que ve la persona, en el orden del registro.
const losQueVe = (vistos: readonly ClaveModulo[]): Entrada[] => DE_MODULOS.filter((m) => vistos.some((c) => m.ruta === `/modulos/${c}`));

// «Módulos» en una entrada, al primero que ve; sin ninguno, no hay entrada.
const modulosEnUna = (de: Entrada[]): Entrada[] => (de[0] ? [{ ruta: de[0].ruta, nombre: "Módulos", icono: "modulos", prefijo: "/modulos/" }] : []);

// R16: la grilla se mudó del inicio de la dueña a su entrada; el detalle de cada sede es /cierre/<sede>.
const CIERRE: Entrada = { ruta: "/cierre", nombre: "Cierre por sede", icono: "cierre" };
const BANDEJA: Entrada = { ruta: "/bandeja", nombre: "Bandeja", icono: "bandeja" };
// R18 (DR-19): lo que suben y confirman las sedes, y lo que la auxiliar les devolvió.
const DE_LAS_SEDES: Entrada = { ruta: "/de-las-sedes", nombre: "De las sedes", icono: "de-las-sedes" };
const SALIDA: Entrada = { ruta: "/salida", nombre: "Por enviar a World Office", icono: "salida" };
const BITACORA: Entrada = { ruta: "/bitacora", nombre: "Bitácora", icono: "bitacora" };
const AYUDA: Entrada = { ruta: "/ayuda", nombre: "Ayuda", icono: "ayuda" };
// Límites vive dentro de Ayuda (DR-15): no está en la barra, pero conserva su ruta (paso 9 del recorrido e «Ir a…»).
// R17: el historial del colaborador, dentro de Mi sede (sus pantallas hijas: subir, caja, novedades…).
const CARGASTE: Entrada = { ruta: "/mi-sede/cargaste", nombre: "Lo que cargaste", icono: "cargaste" };
const LIMITES: Entrada = { ruta: "/limites", nombre: "Lo que la plataforma no hace", icono: "limites" };

const ajuste = (e: Omit<Entrada, "ajuste">): Entrada => ({ ...e, ajuste: true });
const ACCESOS = ajuste({ ruta: "/accesos", nombre: "Personas y accesos", icono: "accesos" });
const APROBACION = ajuste({ ruta: "/aprobacion", nombre: "Se aprueba solo", icono: "aprobacion" });
// R27: «Sedes» lista las sedes (editar, dejar de operar, volver a operar) y abre una nueva (/sedes/nueva, pantalla hija).
const SEDES = ajuste({ ruta: "/sedes", nombre: "Sedes", icono: "sede" });
// SUPUESTO [S]: hasta R15, «Modelo de lenguaje» es la tarjeta de Personas y accesos; R15 le da su propia pantalla.
const MODELO = ajuste({ ruta: "/modelo", nombre: "Modelo de lenguaje", icono: "modelo" });
const PARAMETROS = ajuste({ ruta: "/parametros", nombre: "Parámetros", icono: "parametros" });
const MIGRACION = ajuste({ ruta: "/migracion", nombre: "Migración", icono: "migracion" });

interface Armado {
  secciones: Seccion[];
  ajustes: Seccion[];
  modulos: Entrada[]; // los módulos que abre, para «Ir a…» y la guarda
}

function armar(rol: Rol, sede: string | undefined, permisos: readonly Permiso[]): Armado {
  const inicio = inicioDe(rol);
  const vistos = accesoDe(rol, permisos).modulos;
  const suyos = losQueVe(vistos);
  const nomina = vistos.includes("nomina") ? [modulo("nomina")] : [];
  const migracion = vistos.includes("migracion") ? [MIGRACION] : [];
  switch (rol) {
    case "dueno":
      // R16: el inicio de la dueña (/panel) es su panel de decisiones; la grilla está en «Cierre por sede» (/cierre).
      return {
        secciones: [
          { titulo: null, entradas: [{ ruta: inicio, nombre: "Inicio", icono: "inicio" }] },
          { titulo: "Para revisar", entradas: [CIERRE, ...modulosEnUna(suyos), SALIDA, BITACORA, BANDEJA] },
          { titulo: null, entradas: [AYUDA] },
        ],
        ajustes: [
          { titulo: "Lo que decides tú", entradas: [ACCESOS, APROBACION, SEDES, MODELO] },
          { titulo: "Para mirar (los mantiene el contador)", entradas: [PARAMETROS, ...migracion] },
        ],
        modulos: suyos,
      };
    case "contador":
      return {
        secciones: [
          { titulo: null, entradas: [{ ruta: inicio, nombre: "Inicio", icono: "inicio" }] },
          { titulo: "Tu trabajo", entradas: [CIERRE, ...nomina, ...modulosEnUna(suyos), BANDEJA, SALIDA] },
          { titulo: null, entradas: [BITACORA, AYUDA] },
        ],
        ajustes: [{ titulo: "Lo que mantienes tú", entradas: [PARAMETROS, APROBACION, ...migracion] }],
        modulos: suyos,
      };
    case "auxiliar":
      // R18 (DR-19): «Tu día» es su inicio; «Tu trabajo»: Bandeja, De las sedes, Módulos y Por enviar a World Office.
      return {
        secciones: [
          { titulo: null, entradas: [{ ruta: inicio, nombre: "Tu día", icono: "tu-dia" }] },
          { titulo: "Tu trabajo", entradas: [BANDEJA, DE_LAS_SEDES, ...modulosEnUna(suyos), SALIDA] },
          { titulo: null, entradas: [BITACORA, AYUDA] },
        ],
        ajustes: [],
        modulos: suyos,
      };
    case "colaborador":
      // R17 (DR-18): Mi sede; «En <sede>»: Lo que cargaste y los módulos que ve (R26: los de sus permisos); Ayuda.
      return {
        secciones: [
          { titulo: null, entradas: [{ ruta: inicio, nombre: "Mi sede", icono: "mi-sede" }] },
          { titulo: sede ? `En ${sede}` : "En tu sede", entradas: [CARGASTE, ...suyos] },
          { titulo: null, entradas: [AYUDA] },
        ],
        ajustes: [],
        modulos: suyos,
      };
  }
}

// La plantilla del rol, para cuando no se dan los permisos de la persona (la sede da igual: el menú no la mira).
const plantillaDe = (rol: Rol): Permiso[] => plantillaDePermisos(rol, { sedes: rol === "colaborador" ? ["sede"] : [], modulos: [] });

export function navegacionDe(rol: Rol, opciones: { sede?: string; permisos?: readonly Permiso[] } = {}): Navegacion {
  const { secciones, ajustes, modulos: suyos } = armar(rol, opciones.sede, opciones.permisos ?? plantillaDe(rol));
  const vistas = new Set<string>();
  const todas: Entrada[] = [];
  const barra = secciones.flatMap((s) => s.entradas);
  // En «Ir a…» van los módulos por su nombre en lugar de «Módulos», y cada nombre una vez.
  for (const e of [...barra.filter((x) => !x.prefijo), ...suyos, ...ajustes.flatMap((s) => s.entradas), LIMITES]) {
    const clave = `${e.ruta}|${e.nombre}`;
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    todas.push(e);
  }
  return { secciones, ajustes, todas };
}

const sinParametros = (ruta: string): string => ruta.split("#")[0]?.split("?")[0] ?? ruta;
const consulta = (ruta: string): string => {
  const q = ruta.split("#")[0]?.split("?")[1];
  return q ? `?${q}` : "";
};

// La entrada de la barra o de Ajustes que corresponde a la pantalla: la que coincide con la ruta y sus parámetros;
// si no, la ruta exacta; si no, la que la cubre (un módulo, Límites dentro de Ayuda, un documento en la Bandeja).
export function entradaActiva(nav: Navegacion, ruta: string, busqueda: string): Entrada | undefined {
  const candidatas = [...nav.secciones.flatMap((s) => s.entradas), ...nav.ajustes.flatMap((s) => s.entradas)];
  const q = new URLSearchParams(busqueda);
  const conConsulta = candidatas.find((e) => {
    const c = consulta(e.ruta);
    if (!c || sinParametros(e.ruta) !== ruta) return false;
    return [...new URLSearchParams(c)].every(([k, v]) => q.get(k) === v);
  });
  if (conConsulta) return conConsulta;
  const exacta = candidatas.find((e) => !consulta(e.ruta) && !e.ruta.includes("#") && sinParametros(e.ruta) === ruta);
  if (exacta) return exacta;
  const hija = candidatas.find((e) => !e.prefijo && !consulta(e.ruta) && ruta.startsWith(`${sinParametros(e.ruta)}/`));
  if (hija) return hija;
  const porPrefijo = candidatas.find((e) => e.prefijo && ruta.startsWith(e.prefijo));
  if (porPrefijo) return porPrefijo;
  if (ruta === LIMITES.ruta) return candidatas.find((e) => e.ruta === AYUDA.ruta);
  if (ruta.startsWith("/documentos/")) return candidatas.find((e) => e.ruta === BANDEJA.ruta) ?? candidatas.find((e) => e.prefijo);
  return undefined;
}

// El título de la pantalla en la cima: el de la entrada, el del módulo o «Documento».
export function tituloDe(nav: Navegacion, ruta: string, busqueda: string): string {
  const modulo = nav.todas.find((e) => e.ruta === ruta && e.ruta.startsWith("/modulos/"));
  if (modulo) return modulo.nombre;
  if (ruta === LIMITES.ruta) return LIMITES.nombre;
  if (ruta.startsWith("/documentos/")) return "Documento";
  // Una pantalla que no es de este rol (la de «sin permiso») lleva igual su nombre en la cima.
  const deOtroRol = (["dueno", "contador", "auxiliar", "colaborador"] as const)
    .flatMap((r) => navegacionDe(r).todas)
    .find((e) => sinParametros(e.ruta) === ruta && !e.ruta.includes("?"));
  return entradaActiva(nav, ruta, busqueda)?.nombre ?? deOtroRol?.nombre ?? "Restaurantes Cecilia";
}

// La guarda del servidor (S15): una persona abre una ruta solo si está en su menú, en sus Ajustes o en «Ir a…» (que
// incluye cada módulo que abre y Límites). R26: los módulos los deciden sus permisos (nucleo/acceso.ts); sin permisos
// dados, la plantilla del rol. El documento lo abre quien tiene la Bandeja o algún módulo: qué documento ve cada quien
// lo decide la base por fila.
export function puedeAbrir(rol: Rol, ruta: string, permisos?: readonly Permiso[]): boolean {
  const limpia = sinParametros(ruta);
  const dados = permisos ?? plantillaDe(rol);
  const deModulo = abreRutaDeModulo(rol, dados, limpia);
  if (deModulo !== null) return deModulo;
  const nav = navegacionDe(rol, { permisos: dados });
  if (nav.todas.some((e) => sinParametros(e.ruta) === limpia)) return true;
  if (limpia.startsWith("/documentos/")) return true;
  // R17: las pantallas de Mi sede (subir, la caja, una pregunta, novedades) las abre quien abre Mi sede.
  if (limpia.startsWith("/mi-sede/") && nav.todas.some((e) => e.ruta === "/mi-sede")) return true;
  // R44: «Tu manual» (/ayuda/manual) lo abre quien abre Ayuda.
  if (limpia.startsWith(`${AYUDA.ruta}/`) && nav.todas.some((e) => e.ruta === AYUDA.ruta)) return true;
  // R16: el detalle de una sede (/cierre/<sede>) lo abre quien abre «Cierre por sede».
  if (limpia.startsWith(`${CIERRE.ruta}/`) && nav.todas.some((e) => e.ruta === CIERRE.ruta)) return true;
  // R15: las pantallas hijas de una de Ajustes (la ficha de una persona, invitar) las abre quien abre la de arriba.
  if (nav.ajustes.flatMap((s) => s.entradas).some((e) => limpia.startsWith(`${sinParametros(e.ruta)}/`))) return true;
  return false;
}

// Compatibilidad: la entrada de una ruta en «Ir a…» (la usaban las pantallas antes de R12).
export function entradaDe(nav: Navegacion, ruta: string): Entrada | undefined {
  return nav.todas.find((e) => sinParametros(e.ruta) === ruta) ?? entradaActiva(nav, ruta, "");
}
