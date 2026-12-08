// R34: el filtro por clase de Inventarios. Las tres clases de producto de inventario (D118 [S]), en el orden en que la
// sede cuenta: materia prima, aseo y empaques. Lo que no dice su clase es de materia prima (lo de antes de R34).
export type ClaseDeInventario = "materia_prima" | "aseo" | "empaque";

export const CLASES_DE_INVENTARIO: readonly { clave: ClaseDeInventario; nombre: string }[] = [
  { clave: "materia_prima", nombre: "Materia prima" },
  { clave: "aseo", nombre: "Aseo" },
  { clave: "empaque", nombre: "Empaques" },
];

const porNombre = new Map(CLASES_DE_INVENTARIO.map((c) => [c.nombre, c.clave]));
const esClase = (valor: unknown): valor is ClaseDeInventario => CLASES_DE_INVENTARIO.some((c) => c.clave === valor);

// «?clase=aseo» → «aseo». Sin clase, o una que no existe, no se filtra.
export function claseElegida(valor: string): ClaseDeInventario | null {
  return esClase(valor) ? valor : null;
}

// La clase de un ajuste de inventario: explicacion.datos.clase.
export function claseDeDocumento(explicacion: unknown): ClaseDeInventario {
  const datos = ((explicacion ?? {}) as { datos?: Record<string, unknown> }).datos ?? {};
  return esClase(datos["clase"]) ? datos["clase"] : "materia_prima";
}

// R35: si el ajuste trae la clase pedida. El agrupado por sede y conteo (motores/inventarios/agrupado.ts) lleva la de
// cada producto en sus renglones (explicacion.datos.renglones) y sale en cada clase que trae.
export function tieneClase(explicacion: unknown, clase: ClaseDeInventario): boolean {
  const datos = ((explicacion ?? {}) as { datos?: Record<string, unknown> }).datos ?? {};
  if (typeof datos["renglones"] === "string") {
    try {
      const renglones = JSON.parse(datos["renglones"]) as unknown;
      if (Array.isArray(renglones)) return renglones.some((r) => (esClase((r as { clase?: unknown })?.clase) ? (r as { clase: ClaseDeInventario }).clase : "materia_prima") === clase);
    } catch {
      // sin renglones legibles, la clase del documento
    }
  }
  return claseDeDocumento(explicacion) === clase;
}

// La clase de una excepción de inventarios: detalle.clase, en palabras («Aseo»).
export function claseDeExcepcion(detalle: unknown): ClaseDeInventario {
  return porNombre.get(String(((detalle ?? {}) as Record<string, unknown>)["clase"] ?? "")) ?? "materia_prima";
}

// Las filas del reporte de la clase (la columna «clase», en palabras). Sin clase elegida, todas.
export function filasDeLaClase<T extends Record<string, string>>(filas: readonly T[], clase: ClaseDeInventario | null): T[] {
  if (clase === null) return [...filas];
  return filas.filter((f) => (porNombre.get(f["clase"] ?? "") ?? "materia_prima") === clase);
}

// Las filas de un reporte en grupos por su columna «clase», en el orden en que aparecen. Sin la columna, o con una sola
// clase, un solo grupo sin nombre: la tabla de siempre.
export function gruposDeFilas<T extends Record<string, string>>(filas: readonly T[]): { clase: string | null; filas: T[] }[] {
  const grupos: { clase: string | null; filas: T[] }[] = [];
  for (const f of filas) {
    const clase = f["clase"] ?? null;
    const grupo = grupos.find((g) => g.clase === clase);
    if (grupo) grupo.filas.push(f);
    else grupos.push({ clase, filas: [f] });
  }
  return grupos.length <= 1 ? [{ clase: null, filas: [...filas] }] : grupos;
}

// Las columnas del reporte de Inventarios en el orden en que se lee la cuenta. La base guarda cada fila en jsonb, que
// reordena las llaves por largo: Object.keys dejaría «Entradas» antes que «Producto». El aseo cuenta al revés que la
// materia prima: inicial + entradas − conteo = consumo del mes, contra el promedio de los meses anteriores.
const ORDEN_DE_COLUMNAS = ["producto", "clase", "existencia_inicial", "existencia_world_office", "entradas", "consumo_teorico", "existencia_teorica", "conteo_fisico", "diferencia", "tolerancia", "resultado"];
const ORDEN_DEL_ASEO = ["producto", "clase", "existencia_inicial", "entradas", "conteo_fisico", "consumo_del_mes", "consumo_teorico", "existencia_teorica", "diferencia", "tolerancia", "resultado"];

export function columnasDelReporte(filas: readonly Record<string, string>[]): string[] {
  const llaves = Object.keys(filas[0] ?? {});
  const orden = llaves.includes("consumo_del_mes") ? ORDEN_DEL_ASEO : ORDEN_DE_COLUMNAS;
  return [...orden.filter((c) => llaves.includes(c)), ...llaves.filter((c) => !orden.includes(c))];
}

// R34, revisión de interfaz: con una clase elegida, lo vacío y la nota del reporte hablan de esa clase, no del módulo.
const enMinuscula = (clase: ClaseDeInventario): string => (CLASES_DE_INVENTARIO.find((c) => c.clave === clase)?.nombre ?? "").toLowerCase();

export function sinNadaDeLaClase(pestana: "revisar" | "atencion", clase: ClaseDeInventario | null): string {
  if (clase === null) return pestana === "revisar" ? "No hay documentos por revisar en este módulo." : "Nada necesita atención en este módulo.";
  return pestana === "revisar" ? `No hay ajustes de ${enMinuscula(clase)} por revisar.` : `Nada de ${enMinuscula(clase)} necesita atención.`;
}

// #64: la nota del motor trae una frase por clase («En la materia prima, …», «En los empaques, …», «En el aseo, …»);
// con una clase elegida quedan las frases comunes y la de esa clase.
const FRASE_DE_CLASE: Record<ClaseDeInventario, string> = { materia_prima: "En la materia prima,", empaque: "En los empaques,", aseo: "En el aseo," };

export function notaDeLaClase(nota: string, clase: ClaseDeInventario | null): string {
  if (clase === null) return nota;
  const otras = (Object.keys(FRASE_DE_CLASE) as ClaseDeInventario[]).filter((c) => c !== clase).map((c) => FRASE_DE_CLASE[c]);
  const frases = nota.split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚÑ¿«])/).filter((f) => !otras.some((o) => f.startsWith(o)));
  return `Aquí se ve solo ${enMinuscula(clase)}. ${frases.join(" ")}`;
}
