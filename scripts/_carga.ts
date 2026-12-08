// Encargo del 24/11/2026 (D93): lo que cuesta a la base de pruebas una corrida de `pnpm demo`, el freno ante una
// base saturada y la decisión de no resembrar en vano. Las funciones puras van primero (tests/carga-del-demo.test.ts);
// las que leen la base solo leen: estadísticas de Postgres, nunca un valor de .env.local.
import { createHash } from "node:crypto";
import type { Base } from "./_base";
import { exigirVariable } from "./_arranque";

export interface MedidaDeCarga {
  instante: number; // ms desde la época
  transacciones: number; // xact_commit de la base
  wal: string; // pg_current_wal_lsn(): solo informativo; con archive_timeout de 120 s salta de 16 MB en 16 MB
  walGenerado: number; // pg_stat_wal.wal_bytes: los bytes de WAL que se escribieron de verdad
  archivosTemporales: number;
  bytesTemporales: number;
  filasEscritas: number; // insertadas + actualizadas + borradas
  llamadasCuadre: number; // comprobar_cuadre en pg_stat_statements
  llamadasCatalogo: number; // doble_wo_catalogo en pg_stat_statements
  lecturasComprasWo: number; // lecturas de PostgREST sobre compras_wo
  temporalesComprasWo: number; // bloques temporales que escribieron esas lecturas
}

export interface CargaDeUnaCorrida {
  segundos: number;
  transacciones: number;
  walBytes: number;
  archivosTemporales: number;
  bytesTemporales: number;
  filasEscritas: number;
  llamadasCuadre: number;
  llamadasCatalogo: number;
  lecturasComprasWo: number;
  temporalesComprasWo: number;
}

// «2A/FF» → 0x2A·2³² + 0xFF.
export function lsnABytes(lsn: string): bigint {
  const m = /^([0-9A-Fa-f]{1,8})\/([0-9A-Fa-f]{1,8})$/.exec(lsn.trim());
  if (!m) throw new Error("posición del WAL ilegible");
  return BigInt(`0x${m[1]}`) * 4294967296n + BigInt(`0x${m[2]}`);
}

// Un contador acumulado que bajó se reinició entre las dos medidas (pg_stat_statements_reset, por ejemplo): lo que
// marca al final es lo que se contó desde el reinicio.
const resta = (antes: number, despues: number): number => (despues >= antes ? despues - antes : despues);

export function diferenciaDeCarga(antes: MedidaDeCarga, despues: MedidaDeCarga): CargaDeUnaCorrida {
  return {
    segundos: Math.round((despues.instante - antes.instante) / 100) / 10,
    transacciones: resta(antes.transacciones, despues.transacciones),
    walBytes: resta(antes.walGenerado, despues.walGenerado),
    archivosTemporales: resta(antes.archivosTemporales, despues.archivosTemporales),
    bytesTemporales: resta(antes.bytesTemporales, despues.bytesTemporales),
    filasEscritas: resta(antes.filasEscritas, despues.filasEscritas),
    llamadasCuadre: resta(antes.llamadasCuadre, despues.llamadasCuadre),
    llamadasCatalogo: resta(antes.llamadasCatalogo, despues.llamadasCatalogo),
    lecturasComprasWo: resta(antes.lecturasComprasWo, despues.lecturasComprasWo),
    temporalesComprasWo: resta(antes.temporalesComprasWo, despues.temporalesComprasWo),
  };
}

const MB = (bytes: number): string => `${(bytes / 1_048_576).toFixed(1)} MB`;

export function describirCarga(c: CargaDeUnaCorrida, opciones: { sentencias?: boolean } = {}): string[] {
  const lineas = [
    `  tiempo:                 ${c.segundos} s`,
    `  transacciones:          ${c.transacciones}`,
    `  WAL escrito:            ${MB(c.walBytes)}`,
    `  filas escritas:         ${c.filasEscritas}`,
    `  temporales:             ${c.archivosTemporales} archivos, ${MB(c.bytesTemporales)}`,
  ];
  if (opciones.sentencias === false) return lineas;
  return [
    ...lineas,
    `  comprobar_cuadre:       ${c.llamadasCuadre} llamadas`,
    `  doble_wo_catalogo:      ${c.llamadasCatalogo} llamadas`,
    `  lecturas de compras_wo: ${c.lecturasComprasWo} (${c.temporalesComprasWo} bloques temporales)`,
  ];
}

// La base está saturada: Postgres cortó por tiempo (57014), el servicio respondió 503 o 504, o no hubo conexión a tiempo.
export function esSaturacion(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const e = error as { code?: unknown; status?: unknown; cause?: { code?: unknown } };
  const codigos = [e.code, e.cause?.code].filter((c): c is string => typeof c === "string");
  if (codigos.some((c) => c === "57014" || c === "CONNECT_TIMEOUT" || c === "ETIMEDOUT" || c === "53300")) return true;
  return e.status === 503 || e.status === 504;
}

// Tope de la consulta de humo antes de un paso pesado. En reposo responde en menos de un segundo desde el servidor de desarrollo.
export const TOPE_DEL_HUMO_MS = 3_000;

export type Freno = { seguir: true } | { seguir: false; motivo: string };

export function frenoDeLaBase(humo: { ms: number; error?: unknown }, topeMs = TOPE_DEL_HUMO_MS): Freno {
  if (humo.error !== undefined && humo.error !== null) {
    return { seguir: false, motivo: esSaturacion(humo.error) ? "la base respondió que está saturada (tiempo agotado o 504)" : "la base no respondió a la consulta de humo" };
  }
  if (humo.ms > topeMs) return { seguir: false, motivo: `la consulta de humo tardó ${(humo.ms / 1000).toFixed(1)} s (lo normal es menos de ${(topeMs / 1000).toFixed(0)} s)` };
  return { seguir: true };
}

// El ingreso responde más lento que la base: su tope es el doble.
export function frenoDeLaApi(humo: { ms: number; error?: unknown }): Freno {
  const f = frenoDeLaBase(humo, TOPE_DEL_HUMO_MS * 2);
  return f.seguir ? f : { seguir: false, motivo: `el ingreso de Supabase: ${f.motivo.replace("la base", "el ingreso").replace("la consulta de humo", "la consulta al ingreso")}` };
}

export interface MarcaDelDemo {
  entrada: string; // huella de lo que produce el demo: el código y los datos del simulador
  estado: string; // huella de la base que dejó la última corrida completa
}

// «nada»: la base ya está como la dejaría el demo; «completa»: se siembra y se prepara todo otra vez.
export function decidirCorrida(p: { desdeCero: boolean; marca: MarcaDelDemo | null; entrada: string; estado: string }): "nada" | "completa" {
  if (p.desdeCero || !p.marca) return "completa";
  return p.marca.entrada === p.entrada && p.marca.estado === p.estado ? "nada" : "completa";
}

// ------------------------------------------------------------------------------------------------------------
// Lo que lee la base (solo lectura).

// `sentencias: false` no lee pg_stat_statements: con la instancia de pruebas, cada lectura de sus textos derrama unos
// 2 MB a disco temporal (24/11/2026); `pnpm demo --medir` mide así cada paso y deja esas cuentas para `pnpm medir`.
export async function tomarMedida(sql: Base, opciones: { sentencias?: boolean } = {}): Promise<MedidaDeCarga> {
  // Las estadísticas de la base se publican al terminar cada transacción; se pide una foto fresca.
  await sql`select pg_stat_clear_snapshot()`;
  const [d] = await sql<{ transacciones: string; wal: string; generado: string; archivos: string; bytes: string; filas: string }[]>`
    select xact_commit::text as transacciones, pg_current_wal_lsn()::text as wal, (select wal_bytes from pg_stat_wal)::text as generado, temp_files::text as archivos, temp_bytes::text as bytes,
           (tup_inserted + tup_updated + tup_deleted)::text as filas
    from pg_stat_database where datname = current_database()`;
  let s = { cuadre: "0", catalogo: "0", compras: "0", temporales: "0" };
  if (opciones.sentencias !== false) try {
    // pg_stat_statements guarda miles de consultas largas: con 2 MB de work_mem, agruparlas derramaba a disco.
    await sql.begin(async (tx) => {
      await tx`set local work_mem = '16MB'`;
      const [fila] = await tx<{ cuadre: string; catalogo: string; compras: string; temporales: string }[]>`
        select coalesce(sum(calls) filter (where query like '%comprobar_cuadre(%'), 0)::text as cuadre,
               coalesce(sum(calls) filter (where query like '%doble_wo_catalogo%'), 0)::text as catalogo,
               coalesce(sum(calls) filter (where query like '%pgrst_source%' and query like '%compras_wo%'), 0)::text as compras,
               coalesce(sum(temp_blks_written) filter (where query like '%pgrst_source%' and query like '%compras_wo%'), 0)::text as temporales
        from extensions.pg_stat_statements`;
      if (fila) s = fila;
    });
  } catch {
    // Sin pg_stat_statements (o sin permiso) la medida sigue con lo de pg_stat_database.
  }
  if (!d) throw new Error("sin estadísticas de la base");
  return {
    instante: Date.now(), transacciones: Number(d.transacciones), wal: d.wal, walGenerado: Number(d.generado), archivosTemporales: Number(d.archivos), bytesTemporales: Number(d.bytes), filasEscritas: Number(d.filas),
    llamadasCuadre: Number(s.cuadre), llamadasCatalogo: Number(s.catalogo), lecturasComprasWo: Number(s.compras), temporalesComprasWo: Number(s.temporales),
  };
}

// Consulta de humo cronometrada, con un tope propio para no quedarse esperando a una base saturada.
export async function humoCronometrado(sql: Base, topeMs = TOPE_DEL_HUMO_MS * 4): Promise<{ ms: number; error?: unknown }> {
  const desde = Date.now();
  try {
    await sql.begin(async (tx) => {
      await tx.unsafe(`set local statement_timeout = ${Math.round(topeMs)}`);
      await tx`select count(*) from pg_stat_activity`;
    });
    return { ms: Date.now() - desde };
  } catch (error) {
    return { ms: Date.now() - desde, error };
  }
}

// ------------------------------------------------------------------------------------------------------------
// La marca del demo (herramientas.marca_del_demo, migración 113).

// Lo que produce el demo: el código que lo corre (las carpetas que tocan la base o los datos, tal como están en el
// disco) y las migraciones aplicadas. Con el mismo código y la misma base, el demo deja el mismo estado.
export const CARPETAS_DEL_DEMO = ["scripts", "lib", "nucleo", "motores", "simulador", "conector-wo", "app/api/doble-wo", "supabase/migrations"] as const;

export async function huellaDeEntrada(sql: Base, codigo: string): Promise<string> {
  const migraciones = await sql<{ nombre: string; huella: string }[]>`select nombre, huella from public.migraciones order by nombre`;
  return createHash("sha256").update(codigo).update("\n").update(migraciones.map((m) => `${m.nombre}:${m.huella}`).join("\n")).digest("hex");
}

// Huella del código en el disco: el árbol de git de cada carpeta y, si hay cambios sin confirmar, su diferencia.
export function huellaDelCodigo(git: (argumentos: string[]) => string): string {
  const arbol = CARPETAS_DEL_DEMO.map((c) => `${c}:${git(["rev-parse", `HEAD:${c}`]).trim()}`).join("\n");
  const cambios = git(["status", "--porcelain", "--", ...CARPETAS_DEL_DEMO]);
  const diferencia = cambios.trim() === "" ? "" : git(["diff", "HEAD", "--", ...CARPETAS_DEL_DEMO]) + git(["ls-files", "--others", "--exclude-standard", "-s", "--", ...CARPETAS_DEL_DEMO]);
  return createHash("sha256").update(arbol).update("\n").update(diferencia).digest("hex");
}

// Huella del estado: por cada tabla de `public` (menos migraciones) y del doble, cuántas filas y la suma de la huella
// de cada fila. No depende del orden y no ordena nada: no derrama a disco. Las cuentas de Auth de la empresa entran
// por su identificador, su correo y la huella de su contraseña (nunca se imprime). Solo lee.
export async function huellaDelEstado(sql: Base, empresa: string): Promise<string> {
  const tablas = await sql<{ esquema: string; tabla: string }[]>`
    select n.nspname as esquema, c.relname as tabla from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'doble_wo') and c.relkind = 'r' and c.relname <> 'migraciones' order by 1, 2`;
  const partes: string[] = [];
  for (const { esquema, tabla } of tablas) {
    if (!/^[a-z_][a-z0-9_]*$/.test(tabla)) throw new Error("nombre de tabla inesperado");
    const [f] = await sql.unsafe<{ h: string }[]>(`select count(*)::text || ':' || coalesce(sum(hashtextextended(t::text, 0)), 0)::text as h from ${esquema}."${tabla}" t`);
    partes.push(`${esquema}.${tabla}:${f?.h ?? ""}`);
  }
  const [cuentas] = await sql<{ h: string }[]>`
    select count(*)::text || ':' || coalesce(sum(hashtextextended(u.id::text || coalesce(u.email, '') || coalesce(u.encrypted_password, ''), 0)), 0)::text as h
    from auth.users u where u.id in (select id from public.perfiles where empresa_id = ${empresa})`;
  partes.push(`auth.users:${cuentas?.h ?? ""}`);
  return createHash("sha256").update(partes.join("\n")).digest("hex");
}

export async function leerMarca(sql: Base, empresa: string): Promise<MarcaDelDemo | null> {
  const [m] = await sql<MarcaDelDemo[]>`select entrada, estado from herramientas.marca_del_demo where empresa_id = ${empresa}`;
  return m ?? null;
}

export async function borrarMarca(sql: Base, empresa: string): Promise<void> {
  await sql`delete from herramientas.marca_del_demo where empresa_id = ${empresa}`;
}

export async function guardarMarca(sql: Base, empresa: string, marca: MarcaDelDemo): Promise<void> {
  await sql`insert into herramientas.marca_del_demo (empresa_id, entrada, estado) values (${empresa}, ${marca.entrada}, ${marca.estado})
            on conflict (empresa_id) do update set entrada = excluded.entrada, estado = excluded.estado, terminada_en = now()`;
}

// ------------------------------------------------------------------------------------------------------------
// El freno: antes de cada paso pesado. Una base saturada no se martilla: el demo se detiene con este código.
export const SALIDA_BASE_SATURADA = 75; // EX_TEMPFAIL

export class BaseSaturada extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "BaseSaturada";
  }
}

// El ingreso de Supabase (Auth) es lo primero que se cae cuando la instancia se satura (504): también se mira.
export async function humoDeLaApi(topeMs = TOPE_DEL_HUMO_MS * 4): Promise<{ ms: number; error?: unknown }> {
  const desde = Date.now();
  try {
    const r = await fetch(new URL("/auth/v1/settings", exigirVariable("NEXT_PUBLIC_SUPABASE_URL")), { headers: { apikey: exigirVariable("NEXT_PUBLIC_SUPABASE_ANON_KEY") }, signal: AbortSignal.timeout(topeMs) });
    return r.ok ? { ms: Date.now() - desde } : { ms: Date.now() - desde, error: { status: r.status } };
  } catch {
    return { ms: Date.now() - desde, error: { code: "ETIMEDOUT" } };
  }
}

export async function frenar(sql: Base, paso: string): Promise<void> {
  let freno = frenoDeLaBase(await humoCronometrado(sql));
  if (freno.seguir) {
    const api = frenoDeLaApi(await humoDeLaApi());
    if (!api.seguir) freno = api;
  }
  if (!freno.seguir) throw new BaseSaturada(`demo: me detengo antes de ${paso}: ${freno.motivo}. No se reintenta: espera a que la base se recupere (D93) y corre otra vez ENTORNO=pruebas pnpm demo.`);
}

// Un error de un paso pesado que delata una base saturada: el código de Postgres o de HTTP, o el tiempo agotado del
// doble, que atiende en este mismo proceso sobre la base.
export function delataSaturacion(error: unknown): boolean {
  if (esSaturacion(error)) return true;
  const mensaje = error instanceof Error ? error.message : "";
  // «sin código»: la API de Supabase no devolvió un error de Postgres sino una página de 503 o 504, o nada.
  return /\b57014\b|\b504\b|\b503\b|no respondió a tiempo|statement timeout|sin código/i.test(mensaje);
}
