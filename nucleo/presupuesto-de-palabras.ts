// R48 · La medida de palabras de la limpieza visual (docs/diseno/limpieza/03-reglas.md, regla 2; docs/limpieza.md).
// Puro: sin red, sin reloj y sin base. La cuenta es la de `contarPalabras` de la maqueta
// (maquetas/limpieza/_partes/10-base.js): palabras «a la vista sin tocar nada». En el navegador,
// scripts/_arbol-del-dom.ts convierte el DOM en el árbol de aquí (con getComputedStyle para display:none) y la cuenta
// la hace esta función; en las pruebas, `analizarHtml` arma el mismo árbol desde HTML escrito a mano.
import type { Rol } from "./permisos";

// ---------- El árbol ----------
export type NodoTexto = { tipo: "texto"; texto: string };
export type NodoElemento = {
  tipo: "elemento";
  /** En minúsculas: «main», «details», «svg»… */
  etiqueta: string;
  /** `hidden` o display:none (en el navegador, el estilo calculado; en HTML a mano, el atributo style). */
  oculto: boolean;
  clases: string[];
  /** Solo los que usa la cuenta: type, role, data-slot, aria-label, aria-pressed, aria-expanded, data-fila, open. */
  atributos: Record<string, string>;
  /** `<details open>`. */
  abierto?: boolean;
  /** De un campo: su valor (input, textarea) o el texto de la opción elegida (select). */
  valor?: string;
  /** Lo marca quien arma el árbol: una fila de lista (la regla 2 da 12 palabras por fila). */
  fila?: boolean;
  hijos: Nodo[];
};
export type Nodo = NodoTexto | NodoElemento;

// ---------- La cuenta ----------
// La misma expresión que la maqueta: «1.250.000,50», «co-op», «l’agua» y «Cable–Norte» son una palabra.
const PALABRA = /[\p{L}\p{N}]+(?:[.,’'\-–][\p{L}\p{N}]+)*/gu;

export function contarPalabrasDeTexto(texto: string): number {
  return (texto.match(PALABRA) ?? []).length;
}

const NUNCA = new Set(["svg", "script", "style", "template", "noscript"]);
const CAMPOS = new Set(["input", "textarea", "select"]);

/** Lo que la maqueta no cuenta: svg, script, style, `hidden`, display:none y lo que es solo para lector de pantalla. */
function noSeVe(n: NodoElemento): boolean {
  // [S] «template» y «noscript» no están en la maqueta; en el navegador no se pintan, y en el DOM de la maqueta no hay.
  return NUNCA.has(n.etiqueta) || n.oculto || "hidden" in n.atributos || n.clases.includes("sr") || n.clases.includes("sr-only");
}

/** El texto que un campo pone a la vista: su valor, salvo un input oculto. [S] Como en la maqueta, un checkbox nativo vale «on». */
function textoDeCampo(n: NodoElemento): string {
  if (n.etiqueta === "input" && (n.atributos.type ?? "").toLowerCase() === "hidden") return "";
  return n.valor ?? "";
}

/** Los hijos que se ven: de un `<details>` cerrado, solo su `<summary>`. */
function hijosVisibles(n: NodoElemento): Nodo[] {
  if (n.etiqueta === "details" && !n.abierto) return n.hijos.filter((h) => h.tipo === "elemento" && h.etiqueta === "summary");
  return n.hijos;
}

/** Palabras a la vista sin tocar nada (la cuenta de la maqueta). */
export function contarPalabras(nodo: Nodo): number {
  if (nodo.tipo === "texto") return contarPalabrasDeTexto(nodo.texto);
  if (noSeVe(nodo)) return 0;
  if (CAMPOS.has(nodo.etiqueta)) return contarPalabrasDeTexto(textoDeCampo(nodo));
  let n = 0;
  for (const h of hijosVisibles(nodo)) n += contarPalabras(h);
  return n;
}

// ---------- El primer botón ----------
// [S] «Botón» es un control de acción: button, input submit/button/reset, [role=button], o un enlace con forma de
// botón (clase «btn» de la maqueta o data-slot="button" de shadcn). No son «el primer botón»: el «?» (clase «q» o
// nombre «Qué es esto…»), los conmutadores (aria-pressed o aria-expanded: pestañas, plegables, el selector de meses),
// lo que está dentro de una fila (abre su panel, no es la acción de la pantalla) ni lo que no se ve.
// La regla 2 habla de lo que se lee antes de poder actuar; el «?», una pestaña o una fila no son esa acción.
function esControlDeAccion(n: NodoElemento): boolean {
  const tipo = (n.atributos.type ?? "").toLowerCase();
  const rol = (n.atributos.role ?? "").toLowerCase();
  const esBoton =
    n.etiqueta === "button" ||
    (n.etiqueta === "input" && ["submit", "button", "reset"].includes(tipo)) ||
    rol === "button" ||
    (n.etiqueta === "a" && (n.clases.includes("btn") || n.atributos["data-slot"] === "button"));
  if (!esBoton) return false;
  if (n.clases.includes("q") || /^qué es esto/i.test(n.atributos["aria-label"] ?? "")) return false;
  if ("aria-pressed" in n.atributos || "aria-expanded" in n.atributos) return false;
  return true;
}

function esFila(n: NodoElemento): boolean {
  return n.fila === true || "data-fila" in n.atributos;
}

/** Palabras en orden de documento hasta el primer control de acción, sin contar el control. */
export function palabrasAntesDelPrimerBoton(raiz: Nodo): { palabras: number; hayBoton: boolean } {
  let palabras = 0;
  const recorrer = (nodo: Nodo, enFila: boolean): boolean => {
    if (nodo.tipo === "texto") {
      palabras += contarPalabrasDeTexto(nodo.texto);
      return false;
    }
    if (noSeVe(nodo)) return false;
    const dentroDeFila = enFila || esFila(nodo);
    if (!dentroDeFila && esControlDeAccion(nodo)) return true;
    if (CAMPOS.has(nodo.etiqueta)) {
      palabras += contarPalabrasDeTexto(textoDeCampo(nodo));
      return false;
    }
    for (const h of hijosVisibles(nodo)) if (recorrer(h, dentroDeFila)) return true;
    return false;
  };
  const hayBoton = recorrer(raiz, false);
  return { palabras, hayBoton };
}

/** Filas de lista a la vista: las más externas (una fila dentro de otra no suma). */
export function contarFilas(nodo: Nodo): number {
  if (nodo.tipo === "texto" || noSeVe(nodo)) return 0;
  if (esFila(nodo)) return 1;
  let n = 0;
  for (const h of hijosVisibles(nodo)) n += contarFilas(h);
  return n;
}

export interface Medida {
  palabras: number;
  antesDelBoton: number;
  hayBoton: boolean;
  filas: number;
}

export function medirArbol(raiz: Nodo): Medida {
  const antes = palabrasAntesDelPrimerBoton(raiz);
  return { palabras: contarPalabras(raiz), antesDelBoton: antes.palabras, hayBoton: antes.hayBoton, filas: contarFilas(raiz) };
}

// ---------- Un analizador pequeño de HTML (para las pruebas y para medir HTML guardado) ----------
const VACIOS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const TEXTO_CRUDO = new Set(["script", "style", "textarea", "title"]);
const ENTIDADES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú",
  ntilde: "ñ", Ntilde: "Ñ", uuml: "ü", Uuml: "Ü", iexcl: "¡", iquest: "¿", laquo: "«", raquo: "»", middot: "·",
  ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", times: "×", copy: "©",
};

export function decodificarEntidades(texto: string): string {
  return texto.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (todo, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : todo;
    }
    return ENTIDADES[e] ?? todo;
  });
}

const ATRIBUTO = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function elemento(etiqueta: string, crudo: string): NodoElemento {
  const atributos: Record<string, string> = {};
  for (const m of crudo.matchAll(ATRIBUTO)) atributos[(m[1] ?? "").toLowerCase()] = decodificarEntidades(m[2] ?? m[3] ?? m[4] ?? "");
  const estilo = (atributos.style ?? "").replace(/\s+/g, "").toLowerCase();
  const n: NodoElemento = {
    tipo: "elemento",
    etiqueta,
    oculto: /(^|;)display:none/.test(estilo),
    clases: (atributos.class ?? "").split(/\s+/).filter(Boolean),
    atributos,
    hijos: [],
  };
  if (etiqueta === "details") n.abierto = "open" in atributos;
  if (etiqueta === "input") n.valor = atributos.value ?? "";
  return n;
}

function textoPlano(n: Nodo): string {
  return n.tipo === "texto" ? n.texto : n.hijos.map(textoPlano).join("");
}

/** Lo que un campo armado a mano pone a la vista, una vez cerrado: el texto del textarea o la opción elegida del select. */
function cerrarCampo(n: NodoElemento): void {
  if (n.etiqueta === "textarea") n.valor = textoPlano(n);
  if (n.etiqueta === "select") {
    const opciones = n.hijos.flatMap(function opcionesDe(h: Nodo): NodoElemento[] {
      if (h.tipo !== "elemento") return [];
      return h.etiqueta === "option" ? [h] : h.hijos.flatMap(opcionesDe);
    });
    const elegida = opciones.find((o) => "selected" in o.atributos) ?? opciones[0];
    n.valor = elegida ? textoPlano(elegida).trim() : "";
  }
}

/** HTML a árbol: etiquetas, atributos, texto, entidades básicas, comentarios y elementos vacíos. Determinista y tolerante. */
export function analizarHtml(html: string): NodoElemento {
  const raiz = elemento("#raiz", "");
  const pila: NodoElemento[] = [raiz];
  const actual = (): NodoElemento => pila[pila.length - 1] ?? raiz;
  let i = 0;
  while (i < html.length) {
    if (html.startsWith("<!--", i)) {
      const fin = html.indexOf("-->", i + 4);
      i = fin < 0 ? html.length : fin + 3;
      continue;
    }
    if (html.startsWith("<!", i) || html.startsWith("<?", i)) {
      const fin = html.indexOf(">", i);
      i = fin < 0 ? html.length : fin + 1;
      continue;
    }
    const cierre = /^<\/([a-zA-Z][\w:-]*)\s*>/.exec(html.slice(i));
    if (cierre) {
      const etiqueta = (cierre[1] ?? "").toLowerCase();
      const k = pila.map((n) => n.etiqueta).lastIndexOf(etiqueta);
      if (k > 0) while (pila.length > k) cerrarCampo(pila.pop() as NodoElemento);
      i += cierre[0].length;
      continue;
    }
    const apertura = /^<([a-zA-Z][\w:-]*)((?:\s+[^\s"'=<>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/.exec(html.slice(i));
    if (apertura) {
      const etiqueta = (apertura[1] ?? "").toLowerCase();
      const n = elemento(etiqueta, apertura[2] ?? "");
      actual().hijos.push(n);
      i += apertura[0].length;
      if (VACIOS.has(etiqueta) || apertura[3] === "/") continue;
      if (TEXTO_CRUDO.has(etiqueta)) {
        const fin = html.toLowerCase().indexOf(`</${etiqueta}`, i);
        const contenido = html.slice(i, fin < 0 ? html.length : fin);
        n.hijos.push({ tipo: "texto", texto: etiqueta === "textarea" || etiqueta === "title" ? decodificarEntidades(contenido) : contenido });
        cerrarCampo(n);
        i = fin < 0 ? html.length : html.indexOf(">", fin) + 1;
        continue;
      }
      pila.push(n);
      continue;
    }
    const siguiente = html.indexOf("<", i + 1);
    const fin = siguiente < 0 ? html.length : siguiente;
    actual().hijos.push({ tipo: "texto", texto: decodificarEntidades(html.slice(i, fin)) });
    i = fin;
  }
  while (pila.length > 1) cerrarCampo(pila.pop() as NodoElemento);
  return raiz;
}

// ---------- La tabla de presupuesto (regla 2 y, para lo que no nombra, la maqueta: D170 [S]) ----------
export const ANTES_DEL_PRIMER_BOTON = 40;

export type Presupuesto =
  | { tipo: "fijo"; palabras: number; primerDia?: number; antesDelBoton: number; fuente: "regla 2" | "maqueta"; pantalla: string }
  | { tipo: "lista"; fijo: number; porFila: number; antesDelBoton: number; fuente: "regla 2"; pantalla: string };

export type FilaDePresupuesto = Presupuesto & { ruta: string; rol: Rol };

const TODOS: Rol[] = ["dueno", "contador", "auxiliar", "colaborador"];
const regla = (pantalla: string, palabras: number, primerDia?: number) =>
  ({ tipo: "fijo", palabras, ...(primerDia ? { primerDia } : {}), antesDelBoton: ANTES_DEL_PRIMER_BOTON, fuente: "regla 2", pantalla }) as const;
const lista = (pantalla: string) => ({ tipo: "lista", fijo: 40, porFila: 12, antesDelBoton: ANTES_DEL_PRIMER_BOTON, fuente: "regla 2", pantalla }) as const;
const maqueta = (pantalla: string, palabras: number, primerDia?: number) =>
  ({ tipo: "fijo", palabras, ...(primerDia ? { primerDia } : {}), antesDelBoton: ANTES_DEL_PRIMER_BOTON, fuente: "maqueta", pantalla }) as const;
const filas = (rutas: string[], roles: Rol[], p: Presupuesto): FilaDePresupuesto[] => rutas.flatMap((ruta) => roles.map((rol) => ({ ...p, ruta, rol })));
const porRol = (ruta: string, pantalla: string, cifras: Partial<Record<Rol, number>>): FilaDePresupuesto[] =>
  (Object.entries(cifras) as [Rol, number][]).map(([rol, palabras]) => ({ ...maqueta(pantalla, palabras), ruta, rol }));
const modulo = (clave: string, nombre: string, cifras: Partial<Record<Rol, number>>) => porRol(`/modulos/${clave}`, `Módulo ${nombre}`, cifras);

// Las cifras «maqueta» son las de `pnpm tsx scripts/capturas-maqueta.ts` (lado «después», teléfono, 390 px), escritas
// en docs/diseno/limpieza/capturas/maqueta/medidas.md. Si la maqueta cambia, se vuelve a correr y se copian aquí.
// «primerDia» es la medida con la guía («Por dónde empiezo» o su par), que la maqueta enseña por omisión.
// Las rutas con «:id» admiten cualquier segmento; con «:clave», cualquier módulo.
export const TABLA_DE_PRESUPUESTO: FilaDePresupuesto[] = [
  // Regla 2: Inicio y Cierre, 120 (el Inicio de la dueña el primer día, con la guía, 137).
  ...filas(["/panel"], ["dueno"], regla("Inicio", 120, 137)),
  // [S] «Cierre» rige para quien lo abre (dueña y contador) y para el detalle de una sede.
  ...filas(["/cierre", "/cierre/:id"], ["dueno", "contador"], regla("Cierre por sede", 120)),
  // Regla 2: listas, 40 de texto fijo y 12 por fila.
  ...filas(["/bandeja"], ["dueno", "contador", "auxiliar"], lista("Bandeja")),
  ...filas(["/accesos"], ["dueno"], lista("Personas y accesos")),
  // R60: Por enviar a World Office y Bitácora, también como listas (tasks/r60…, «Hecho cuando» 2; antes, lo de la maqueta).
  ...filas(["/salida"], ["dueno", "contador", "auxiliar"], lista("Por enviar a World Office")),
  ...filas(["/bitacora"], ["dueno", "contador", "auxiliar"], lista("Bitácora")),
  // Regla 2: Ajustes, 60. [S] La ficha, invitar, una sede y la sede nueva son pantallas de Ajustes.
  ...filas(["/accesos/invitar", "/accesos/:id"], ["dueno"], regla("Personas y accesos (ficha o invitar)", 60)),
  ...filas(["/sedes", "/sedes/nueva", "/sedes/:id"], ["dueno"], regla("Sedes", 60)),
  ...filas(["/modelo"], ["dueno"], regla("Modelo de lenguaje", 60)),
  ...filas(["/aprobacion"], ["dueno", "contador", "auxiliar"], regla("Se aprueba solo", 60)),
  ...filas(["/parametros"], ["dueno", "contador"], regla("Parámetros", 60)),
  ...filas(["/migracion"], ["dueno", "contador"], regla("Migración", 60)),
  ...filas(["/limites"], TODOS, regla("Lo que la plataforma no hace", 60)),
  // D170 [S]: lo que la regla 2 no nombra, lo medido en la maqueta (sin la guía; con ella, «primerDia»).
  ...filas(["/inicio"], ["contador"], maqueta("Inicio del contador", 121, 144)),
  ...filas(["/tu-dia"], ["auxiliar"], maqueta("Tu día", 93, 96)),
  ...filas(["/de-las-sedes"], ["auxiliar"], maqueta("De las sedes", 94)),
  // R61 (la tarea): Mi sede es el inicio de la colaboradora: 120, como el Inicio (la maqueta mide 106 y 131).
  ...filas(["/mi-sede"], ["colaborador"], regla("Mi sede", 120, 137)),
  ...filas(["/documentos/:id"], ["dueno", "auxiliar", "colaborador"], maqueta("Documento", 86)),
  ...filas(["/documentos/:id"], ["contador"], maqueta("Documento", 104)),
  ...filas(["/ayuda"], ["dueno"], maqueta("Ayuda", 81)),
  ...filas(["/ayuda"], ["contador", "auxiliar", "colaborador"], maqueta("Ayuda", 58)),
  ...porRol("/ayuda/manual", "Tu manual", { dueno: 57, contador: 61, auxiliar: 63, colaborador: 54 }),
  // Los módulos que abre cada rol (MOD_ROL de la maqueta). La pestaña (?pestana=…) no cambia el presupuesto.
  ...modulo("compras", "Compras", { dueno: 80, contador: 80, auxiliar: 75, colaborador: 48 }),
  ...modulo("egresos", "Egresos", { dueno: 50, contador: 47, auxiliar: 45 }),
  ...modulo("nomina", "Nómina", { dueno: 94, contador: 94 }),
  ...modulo("planeacion", "Planeación de compras", { dueno: 69, contador: 69, colaborador: 48 }),
  ...modulo("inventarios", "Inventarios", { dueno: 71, contador: 68, auxiliar: 66, colaborador: 54 }),
  ...modulo("conciliacion", "Conciliación bancaria", { dueno: 69, contador: 66, auxiliar: 64, colaborador: 47 }),
  ...modulo("impuestos", "Impuestos", { dueno: 69, contador: 76, auxiliar: 64 }),
  // Las pantallas de Mi sede de la colaboradora.
  ...filas(["/mi-sede/subir"], ["colaborador"], maqueta("Subir", 29)),
  ...filas(["/mi-sede/caja"], ["colaborador"], maqueta("Caja", 65)),
  ...filas(["/mi-sede/llego"], ["colaborador"], maqueta("Llegó", 49)),
  ...filas(["/mi-sede/conteo"], ["colaborador"], maqueta("Conteo", 85)),
  ...filas(["/mi-sede/cargaste"], ["colaborador"], maqueta("Lo que cargaste", 92)),
  ...filas(["/mi-sede/novedades"], ["colaborador"], maqueta("Novedades", 70)),
  ...filas(["/mi-sede/pregunta"], ["colaborador"], maqueta("Pregunta", 21)),
];

function coincide(patron: string, ruta: string): boolean {
  const a = patron.split("/");
  const b = ruta.split("/");
  if (a.length !== b.length) return false;
  return a.every((s, k) => (s.startsWith(":") ? (b[k] ?? "").length > 0 : s === b[k]));
}

/** El presupuesto de una ruta del producto para un rol. La consulta y el fragmento no cuentan; lo exacto gana a «:id». */
export function presupuestoDe(ruta: string, rol: Rol): FilaDePresupuesto | null {
  const limpia = (ruta.split(/[?#]/)[0] ?? "").replace(/\/+$/, "") || "/";
  const delRol = TABLA_DE_PRESUPUESTO.filter((f) => f.rol === rol);
  return delRol.find((f) => f.ruta === limpia) ?? delRol.find((f) => coincide(f.ruta, limpia)) ?? null;
}

export interface Falla {
  que: "palabras" | "antes del primer botón";
  medido: number;
  presupuesto: number;
}

/** Compara una medida con el presupuesto de su ruta. Sin presupuesto de palabras, solo rige el de antes del botón; sin botón, solo el total. */
export function revisarPresupuesto(ruta: string, rol: Rol, medida: Omit<Medida, "hayBoton"> & { hayBoton?: boolean }, o: { primerDia?: boolean } = {}): { presupuesto: FilaDePresupuesto | null; fallas: Falla[] } {
  const presupuesto = presupuestoDe(ruta, rol);
  const fallas: Falla[] = [];
  if (presupuesto) {
    const tope = presupuesto.tipo === "lista" ? presupuesto.fijo + presupuesto.porFila * medida.filas : o.primerDia && presupuesto.primerDia ? presupuesto.primerDia : presupuesto.palabras;
    if (medida.palabras > tope) fallas.push({ que: "palabras", medido: medida.palabras, presupuesto: tope });
  }
  // [S] Sin ningún botón a la vista no hay acción que esperar: solo rige el total.
  const antes = presupuesto?.antesDelBoton ?? ANTES_DEL_PRIMER_BOTON;
  if (medida.hayBoton !== false && medida.antesDelBoton > antes) fallas.push({ que: "antes del primer botón", medido: medida.antesDelBoton, presupuesto: antes });
  return { presupuesto, fallas };
}
