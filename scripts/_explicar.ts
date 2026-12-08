// R11 · El EXPLAIN de las lecturas nuevas del rediseño (tasks/r11-…md, «Hecho cuando» 6).
// Supabase no deja cargar auto_explain, y una función SQL con `set search_path` no se expande dentro de otra consulta:
// por eso se lee el cuerpo de cada función de pg_proc, se reemplazan sus parámetros por la fecha del demo y se
// explica con la sesión de la persona que la lee (rol authenticated y su identidad), con la seguridad por fila.
// Si el plan natural recorre una tabla vigilada de punta a punta (en una base pequeña puede ser lo más barato), se
// repite con enable_seqscan apagado para comprobar que existe un índice que la sirve, y se dice cuál de los dos es.
// Solo lee, dentro de una transacción que se deshace. No imprime nada de .env.local.
import type { Base } from "./_base";

export const VIGILADAS = ["documentos", "bitacora", "traspasos"] as const;

export type Lectura = { funcion: string; persona: string; usuario: string; parametros: Record<string, string> };
export type Explicacion = Lectura & {
  plan: string;
  recorridas: string[]; // tablas vigiladas con Seq Scan en el plan natural
  conIndice: string | null; // el plan con enable_seqscan apagado, si hizo falta
  recorridasSinSeq: string[]; // las que aun así se recorren enteras (eso sí es falla)
};

const recorridasEn = (plan: string): string[] =>
  VIGILADAS.filter((t) => new RegExp(`Seq Scan on ${t}\\b`).test(plan));

async function explicarCuerpo(sql: Base, l: Lectura, sinSeq: boolean): Promise<string> {
  let plan = "";
  await sql
    .begin(async (tx) => {
      const [fila] = await tx<{ prosrc: string }[]>`select prosrc from pg_proc where proname = ${l.funcion} and pronamespace = 'public'::regnamespace`;
      if (!fila) throw new Error(`No existe la función ${l.funcion}`);
      let cuerpo = fila.prosrc.trim().replace(/;\s*$/, "");
      for (const [nombre, valor] of Object.entries(l.parametros)) cuerpo = cuerpo.replace(new RegExp(`\\b${nombre}\\b`, "g"), valor);
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: l.usuario, role: "authenticated" })}, true)`;
      await tx.unsafe("set local role authenticated");
      if (sinSeq) await tx.unsafe("set local enable_seqscan = off");
      const filas = await tx.unsafe<{ "QUERY PLAN": string }[]>(`explain ${cuerpo}`);
      plan = filas.map((f) => f["QUERY PLAN"]).join("\n");
      throw new Error("deshacer");
    })
    .catch((e: Error) => {
      if (e.message !== "deshacer") throw e;
    });
  return plan;
}

export async function explicar(sql: Base, l: Lectura): Promise<Explicacion> {
  const plan = await explicarCuerpo(sql, l, false);
  const recorridas = recorridasEn(plan);
  if (recorridas.length === 0) return { ...l, plan, recorridas, conIndice: null, recorridasSinSeq: [] };
  const conIndice = await explicarCuerpo(sql, l, true);
  return { ...l, plan, recorridas, conIndice, recorridasSinSeq: recorridasEn(conIndice) };
}

// Las lecturas nuevas de la migración 108, cada una con quien la lee en la maqueta.
export function lecturasDelRediseno(usuario: (correo: string) => string): Lectura[] {
  const hoy = "'2026-11-10'::date";
  const ahora = "'2026-11-10T15:00:00Z'::timestamptz";
  const l = (funcion: string, correo: string, parametros: Record<string, string> = {}): Lectura => ({
    funcion,
    persona: correo.split("@")[0] ?? correo,
    usuario: usuario(correo),
    parametros,
  });
  return [
    l("te_toca_a_ti", "cecilia@cecilia.test", { p_ahora: ahora }),
    l("te_toca_a_ti", "contador@cecilia.test", { p_ahora: ahora }),
    l("te_falta_hoy", "circunvalar@cecilia.test", { p_hoy: hoy }),
    l("esperando_a_otros", "contador@cecilia.test"),
    l("esperando_a_otros", "auxiliar@cecilia.test"),
    l("lo_que_mande", "cable@cecilia.test", { p_desde: "'2026-10-27'::date" }),
    l("tu_dia", "auxiliar@cecilia.test", { p_hoy: hoy }),
    l("preguntas_sin_responder", "contador@cecilia.test"),
    l("meses_de_la_empresa", "cecilia@cecilia.test"),
  ];
}
