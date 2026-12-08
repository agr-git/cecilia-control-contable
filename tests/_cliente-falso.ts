// R46 · Un cliente de Supabase de mentira para contar cuántas idas a la base van una detrás de otra.
// Cada lectura (`from(...)…` o `rpc(...)`) se resuelve en su propio turno del reloj (setTimeout 0). Su «profundidad» es
// 1 más la mayor profundidad de las lecturas ya resueltas cuando empezó: las que salen juntas (Promise.all) tienen la
// misma; una que espera a otra tiene una más. La mayor profundidad es la cadena en serie más larga.
// Filtra filas con eq, in, lte, gte, lt, match e is, y corta con range; los demás (like, not, or, order, limit) no cambian las filas.
// No toca la red ni la base.
import type { SupabaseClient } from "@supabase/supabase-js";

type Fila = Record<string, unknown>;
type Rpc = unknown | ((args: Record<string, unknown>) => unknown);

export interface Llamada {
  tipo: "tabla" | "rpc";
  nombre: string;
  profundidad: number;
  filtros: [string, string, unknown][];
  args?: Record<string, unknown>;
}

export interface ClienteFalso {
  cliente: SupabaseClient;
  llamadas: Llamada[];
  // La cadena en serie más larga (0 si no se leyó nada).
  profundidad: () => number;
}

export function clienteFalso(datos: { tablas?: Record<string, Fila[]>; rpc?: Record<string, Rpc> } = {}): ClienteFalso {
  const llamadas: Llamada[] = [];
  let resuelta = 0;

  const resolver = <T>(llamada: Llamada, valor: () => T): Promise<T> =>
    new Promise((ok) =>
      setTimeout(() => {
        resuelta = Math.max(resuelta, llamada.profundidad);
        ok(valor());
      }, 0),
    );

  const filtrar = (filas: Fila[], filtros: [string, string, unknown][]): Fila[] =>
    filas.filter((f) =>
      filtros.every(([op, col, v]) => {
        const x = f[col];
        if (op === "eq") return x === v;
        if (op === "is") return (x ?? null) === v;
        if (op === "in") return (v as unknown[]).includes(x);
        if (op === "lte") return x !== null && x !== undefined && String(x) <= String(v);
        if (op === "gte") return x !== null && x !== undefined && String(x) >= String(v);
        if (op === "lt") return x !== null && x !== undefined && String(x) < String(v);
        return true;
      }),
    );

  const tabla = (nombre: string) => {
    const llamada: Llamada = { tipo: "tabla", nombre, profundidad: resuelta + 1, filtros: [] };
    llamadas.push(llamada);
    let modo: "lista" | "una" = "lista";
    const filas = () => {
      const todas = filtrar(datos.tablas?.[nombre] ?? [], llamada.filtros);
      return rango ? todas.slice(rango[0], rango[1] + 1) : todas;
    };
    const consulta: Record<string, unknown> = {};
    const encadena = (op: string) => (col: unknown, v?: unknown) => {
      if (op === "match") for (const [c, valor] of Object.entries((col ?? {}) as Fila)) llamada.filtros.push(["eq", c, valor]);
      else llamada.filtros.push([op, String(col), v]);
      return consulta;
    };
    for (const op of ["eq", "in", "lte", "gte", "is", "match", "like", "not", "neq", "or", "ilike", "lt", "gt"]) consulta[op] = encadena(op);
    for (const op of ["select", "order", "limit"]) consulta[op] = () => consulta;
    let rango: [number, number] | null = null;
    consulta.range = (desde: number, hasta: number) => {
      rango = [desde, hasta];
      return consulta;
    };
    consulta.maybeSingle = () => {
      modo = "una";
      return consulta;
    };
    consulta.single = consulta.maybeSingle;
    consulta.then = (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => {
      // La profundidad se fija al pedir el resultado (cuando la consulta sale de verdad), no al armarla.
      llamada.profundidad = resuelta + 1;
      return resolver(llamada, () => (modo === "una" ? { data: filas()[0] ?? null, error: null } : { data: filas(), error: null, count: filas().length })).then(ok, mal);
    };
    return consulta;
  };

  const rpc = (nombre: string, args: Record<string, unknown> = {}) => {
    const llamada: Llamada = { tipo: "rpc", nombre, profundidad: resuelta + 1, filtros: [], args };
    llamadas.push(llamada);
    const r = datos.rpc?.[nombre];
    return resolver(llamada, () => ({ data: typeof r === "function" ? (r as (a: Record<string, unknown>) => unknown)(args) : (r ?? null), error: null }));
  };

  const cliente = { from: tabla, rpc } as unknown as SupabaseClient;
  return { cliente, llamadas, profundidad: () => Math.max(0, ...llamadas.map((l) => l.profundidad)) };
}
