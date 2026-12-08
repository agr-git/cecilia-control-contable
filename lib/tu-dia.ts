// R18 · Lo que leen «Tu día» y «De las sedes» de la auxiliar contable (DR-19; arquitectura-de-datos.md, la tabla de la
// auxiliar), con su sesión: la seguridad por fila decide qué ve. `tu_dia()` y `esperando_a_otros()` (migraciones 108 y
// 110) traen los conteos y los traspasos; la bitácora de hoy dice a qué hora aprobó y envió; lo demás son listas
// cortas para el contenido del paso. El estado de cada paso es nucleo/tu-dia.ts. Solo corre en el servidor.
import type { SupabaseClient } from "@supabase/supabase-js";
import { fraseDe } from "@/conector-wo/frases";
import { MODULOS_DEL_AUXILIAR } from "@/nucleo/permisos";
import { sinRol } from "@/nucleo/inicio";
import { leerExplicacion, loDistinto, motivoEnPantalla, pesos, soporteDe, tipoEnPantalla } from "@/nucleo/palabras";
import { MOTIVOS_DE_DEVOLUCION } from "@/nucleo/traspasos";
import { cuantosVanPorEnviar, type HechosDelDia } from "@/nucleo/tu-dia";

const texto = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
const numero = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0) || 0);
const DIA_MS = 86_400_000;
const inicioDelDia = (hoy: string): string => `${hoy}T05:00:00.000Z`; // 00:00 en Bogotá (UTC−5 todo el año)
const motivoDe = (clave: string): string => MOTIVOS_DE_DEVOLUCION.find((m) => m.clave === clave)?.texto ?? (clave ? motivoEnPantalla(clave) : "");

// El nombre de cada persona, sin su rol («Natalia Restrepo»), con la función de la base: la auxiliar no lee perfiles.
async function nombres(cliente: SupabaseClient, ids: readonly string[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter((x) => x))];
  const pares = await Promise.all(unicos.map(async (id) => {
    const { data } = await cliente.rpc("nombre_en_la_empresa", { p_perfil: id });
    return [id, typeof data === "string" ? sinRol(data) : ""] as const;
  }));
  return new Map(pares);
}

// R20: el nombre de quien atiende un rol (quien_atiende, 115), sin su rol; vacío si no se pudo leer.
async function quienAtiende(cliente: SupabaseClient, rol: "contador" | "auxiliar" | "dueno"): Promise<string> {
  const { data } = await cliente.rpc("quien_atiende", { p_rol: rol });
  return typeof data === "string" ? sinRol(data) : "";
}

// Nulo si no se pudo leer: sin las sedes, cada fila saldría sin su sede y las cajas vacías.
async function nombresDeSedes(cliente: SupabaseClient): Promise<Map<string, string> | null> {
  const { data, error } = await cliente.from("sedes").select("id, nombre").order("nombre");
  if (error) return null;
  return new Map((data ?? []).map((s) => [texto(s.id), texto(s.nombre)]));
}

// ---------------------------------------------------------------------------------------------
// Cómo se nombra cada cosa de las listas: un documento, un soporte en papel o un recibo del bien
// ---------------------------------------------------------------------------------------------

export interface Cosa {
  titulo: string; // «Frutas del Quindío», «Recibo de caja menor»
  sede: string;
  href: string;
  total: string;
}

// R19: el inicio del contador la usa para los recibos y soportes que le pasan.
export async function cosas(cliente: SupabaseClient, pedidas: readonly { objeto: string; id: string }[], sedes: Map<string, string>): Promise<Map<string, Cosa>> {
  const de = (objeto: string): string[] => [...new Set(pedidas.filter((p) => p.objeto === objeto).map((p) => p.id))];
  const [docs, sops, recs] = await Promise.all([
    de("documento").length ? cliente.from("documentos").select("id, sede_id, tipo_documento, tercero, total_centavos, explicacion").in("id", de("documento")) : Promise.resolve({ data: [] }),
    de("soporte").length ? cliente.from("soportes").select("id, sede_id, datos, valor_centavos").in("id", de("soporte")) : Promise.resolve({ data: [] }),
    de("recibo").length ? cliente.from("recibos_bien").select("id, sede_id, id_wo").in("id", de("recibo")) : Promise.resolve({ data: [] }),
  ]);
  const salida = new Map<string, Cosa>();
  for (const d of docs.data ?? []) {
    const campos = leerExplicacion(d.explicacion).campos;
    const proveedor = (campos.find((c) => c.campo === "Proveedor")?.valor ?? texto(d.tercero)).replace(/\s*\(NIT [^)]*\)$/, "");
    salida.set(`documento:${texto(d.id)}`, { titulo: proveedor || `${tipoEnPantalla(texto(d.tipo_documento))} ${soporteDe(campos)}`, sede: sedes.get(texto(d.sede_id)) ?? "", href: `/documentos/${texto(d.id)}`, total: pesos(d.total_centavos) });
  }
  for (const s of sops.data ?? []) {
    const datos = (s.datos ?? {}) as Record<string, unknown>;
    const quien = texto(datos.proveedor_nombre);
    salida.set(`soporte:${texto(s.id)}`, { titulo: quien ? `Recibo de ${quien}` : "Recibo en papel", sede: sedes.get(texto(s.sede_id)) ?? "", href: `/modulos/compras?pestana=soportes&panel=soporte-${texto(s.id)}`, total: s.valor_centavos === null || s.valor_centavos === undefined ? "" : pesos(s.valor_centavos) });
  }
  // El recibo del bien lleva a su compra, si ya es un documento.
  const idsWo = (recs.data ?? []).map((r) => `wo:${texto(r.id_wo)}`);
  const { data: compras } = idsWo.length ? await cliente.from("documentos").select("id, llave_origen, explicacion, tercero, total_centavos").in("llave_origen", idsWo) : { data: [] };
  for (const r of recs.data ?? []) {
    const compra = (compras ?? []).find((c) => texto(c.llave_origen) === `wo:${texto(r.id_wo)}`);
    const proveedor = compra ? (leerExplicacion(compra.explicacion).campos.find((c) => c.campo === "Proveedor")?.valor ?? texto(compra.tercero)).replace(/\s*\(NIT [^)]*\)$/, "") : "";
    salida.set(`recibo:${texto(r.id)}`, { titulo: proveedor || `Compra ${texto(r.id_wo)} de World Office`, sede: sedes.get(texto(r.sede_id)) ?? "", href: compra ? `/documentos/${texto(compra.id)}` : "/modulos/compras", total: compra ? pesos(compra.total_centavos) : "" });
  }
  return salida;
}

// ---------------------------------------------------------------------------------------------
// De las sedes
// ---------------------------------------------------------------------------------------------

// R20: `autor` (quien lo subió, a quien se le devuelve) y `loTiene` (si ya se le pasó al contador).
export interface NuevoDeSede { id: string; titulo: string; sede: string; quien: string; cuando: string; completo: boolean; href: string; total: string; autor: string; loTiene: string }
export interface DevueltoALaSede { id: string; titulo: string; sede: string; a: string; motivo: string; nota: string; cuando: string; href: string }
export interface DichoPorLaSede { id: string; titulo: string; sede: string; quien: string; cuando: string; nota: string; diferencias: string[]; href: string; autor: string; loTiene: string }
export interface DelContador { id: string; titulo: string; sede: string; quien: string; nota: string; cuando: string; href: string }
// Sin conteos en la ventana que se mira, `diasSinCuadrar` es nulo: no se inventa un número.
export interface CajaDeSede { sede: string; cuadradaHasta: string | null; diasSinCuadrar: number | null }

export interface DeLasSedes {
  nuevos: NuevoDeSede[];
  devueltos: DevueltoALaSede[];
  dijeron: DichoPorLaSede[];
  delContador: DelContador[];
  cajas: CajaDeSede[] | null; // nulo si no se pudieron leer
}

// Días de caja que se miran hacia atrás (te_falta_hoy() empieza en el mes abierto más viejo; aquí basta mes y medio) [S].
const DIAS_DE_CAJA = 45;

export async function leerDeLasSedes(cliente: SupabaseClient, entrada: { yo: string; hoy: string }): Promise<{ ok: true; datos: DeLasSedes } | { ok: false }> {
  const { yo, hoy } = entrada;
  const desdeCaja = new Date(Date.parse(`${hoy}T00:00:00Z`) - DIAS_DE_CAJA * DIA_MS).toISOString().slice(0, 10);
  const [sedes, soportes, traspasos, recibos, arqueos] = await Promise.all([
    nombresDeSedes(cliente),
    cliente.from("soportes").select("id, sede_id, datos, valor_centavos, proveedor, cargado_por, cargado_en, estado").in("estado", ["por_completar", "por_decidir"]).order("cargado_en", { ascending: false }).limit(100),
    cliente.from("traspasos").select("id, sede_id, objeto, objeto_id, tipo, de_perfil, para_perfil, motivo, nota, creado_en").eq("estado", "abierto").order("creado_en", { ascending: false }).limit(100),
    cliente.from("recibos_bien").select("id, sede_id, id_wo, nota, diferencias, registrado_por, registrado_en").eq("como", "distinto").is("deshecho_en", null).is("reemplazado_por", null).order("registrado_en", { ascending: false }).limit(50),
    cliente.from("arqueos_caja").select("sede_id, fecha").gte("fecha", desdeCaja).order("fecha", { ascending: false }).limit(1000),
  ]);
  if (!sedes || soportes.error || traspasos.error || recibos.error) return { ok: false };

  const abiertos = traspasos.data ?? [];
  const devueltosALaSede = abiertos.filter((t) => texto(t.tipo) === "devolver_a_la_sede" && texto(t.de_perfil) === yo);
  const paraMi = abiertos.filter((t) => texto(t.para_perfil) === yo);
  const esperanALaSede = new Set(abiertos.filter((t) => texto(t.tipo) === "devolver_a_la_sede").map((t) => `${texto(t.objeto)}:${texto(t.objeto_id)}`));
  // R20: lo que ya se le pasó al contador (o él devolvió) no se devuelve ni se pasa otra vez: se dice quién lo tiene.
  const contador = abiertos.some((t) => texto(t.tipo) === "pasar_al_contador" || texto(t.tipo) === "devolver_a_la_auxiliar") ? (await quienAtiende(cliente, "contador")).split(" ")[0] ?? "" : "";
  // Lo que el contador le devolvió a alguien: a quien lo recibió se le dice arriba («Te lo devolvió el contador»); a los
  // demás, quién lo tiene. Nunca una frase sin nombre que no sea verdad para quien la lee.
  const loTiene = new Map(abiertos.filter((t) => texto(t.tipo) !== "devolver_a_la_sede").map((t) => [`${texto(t.objeto)}:${texto(t.objeto_id)}`, texto(t.tipo) === "pasar_al_contador" ? `Lo tiene ${contador || "el contador"}` : texto(t.para_perfil) === yo ? `Te lo devolvió ${contador || "el contador"}` : "Lo tiene la auxiliar contable"]));

  const personas = await nombres(cliente, [
    ...(soportes.data ?? []).map((s) => texto(s.cargado_por)),
    ...devueltosALaSede.map((t) => texto(t.para_perfil)),
    ...paraMi.map((t) => texto(t.de_perfil)),
    ...(recibos.data ?? []).map((r) => texto(r.registrado_por)),
  ]);
  // R20: solo se ofrece «Devolver a la sede» si quien lo subió es de la sede (la base lo exige: CC019).
  const autores = [...new Set([...(soportes.data ?? []).map((s) => texto(s.cargado_por)), ...(recibos.data ?? []).map((r) => texto(r.registrado_por))].filter((x) => x))];
  // R21: la auxiliar no lee perfiles ajenos (perfiles_leer): lo responde la base sin abrirlos (migración 117).
  const { data: deLaSedeIds } = autores.length ? await cliente.rpc("son_de_la_sede", { p_perfiles: autores }) : { data: [] };
  const deLaSede = new Set(((deLaSedeIds ?? []) as unknown[]).map((x) => texto(x)));
  const nombrados = await cosas(cliente, [...devueltosALaSede, ...paraMi].map((t) => ({ objeto: texto(t.objeto), id: texto(t.objeto_id) })).concat((recibos.data ?? []).map((r) => ({ objeto: "recibo", id: texto(r.id) }))), sedes);

  // Lo nuevo: lo que subieron las sedes y nadie ha completado, sin lo que ya se les devolvió (eso espera a la sede).
  const nuevos: NuevoDeSede[] = (soportes.data ?? []).filter((s) => !esperanALaSede.has(`soporte:${texto(s.id)}`)).map((s) => {
    const datos = (s.datos ?? {}) as Record<string, unknown>;
    const proveedor = texto(datos.proveedor_nombre);
    const conValor = s.valor_centavos !== null && s.valor_centavos !== undefined;
    return {
      id: texto(s.id), titulo: proveedor ? `Recibo de ${proveedor}` : "Recibo en papel", sede: sedes.get(texto(s.sede_id)) ?? "",
      quien: personas.get(texto(s.cargado_por)) ?? "", cuando: texto(s.cargado_en), completo: Boolean(proveedor) && conValor,
      href: `/modulos/compras?pestana=soportes&panel=soporte-${texto(s.id)}`, total: conValor ? pesos(s.valor_centavos) : "",
      autor: deLaSede.has(texto(s.cargado_por)) ? texto(s.cargado_por) : "", loTiene: loTiene.get(`soporte:${texto(s.id)}`) ?? "",
    };
  });

  const devueltos: DevueltoALaSede[] = devueltosALaSede.map((t) => {
    const cosa = nombrados.get(`${texto(t.objeto)}:${texto(t.objeto_id)}`);
    return { id: texto(t.id), titulo: cosa?.titulo ?? "Lo que subió la sede", sede: cosa?.sede || (sedes.get(texto(t.sede_id)) ?? ""), a: personas.get(texto(t.para_perfil)) ?? "", motivo: motivoDe(texto(t.motivo)), nota: texto(t.nota), cuando: texto(t.creado_en), href: cosa?.href ?? "/modulos/compras" };
  });

  const dijeron: DichoPorLaSede[] = (recibos.data ?? []).map((r) => {
    const cosa = nombrados.get(`recibo:${texto(r.id)}`);
    const diferencias = Array.isArray(r.diferencias) ? (r.diferencias as Record<string, unknown>[]).map((d) => `${texto(d.descripcion)}: facturado ${texto(d.facturada)}, recibido ${texto(d.recibida)}`) : [];
    return { id: texto(r.id), titulo: cosa?.titulo ?? "Una compra", sede: cosa?.sede || (sedes.get(texto(r.sede_id)) ?? ""), quien: personas.get(texto(r.registrado_por)) ?? "", cuando: texto(r.registrado_en), nota: texto(r.nota), diferencias, href: cosa?.href ?? "/modulos/compras", autor: deLaSede.has(texto(r.registrado_por)) ? texto(r.registrado_por) : "", loTiene: esperanALaSede.has(`recibo:${texto(r.id)}`) ? "Espera a la sede" : (loTiene.get(`recibo:${texto(r.id)}`) ?? "") };
  });

  const delContador: DelContador[] = paraMi.map((t) => {
    const cosa = nombrados.get(`${texto(t.objeto)}:${texto(t.objeto_id)}`);
    return { id: texto(t.id), titulo: cosa?.titulo ?? "Un caso", sede: cosa?.sede || (sedes.get(texto(t.sede_id)) ?? ""), quien: personas.get(texto(t.de_perfil)) ?? "", nota: texto(t.nota), cuando: texto(t.creado_en), href: cosa?.href ?? "/bandeja" };
  });

  // Las cajas [S]: el último día cuadrado de cada sede; lo que falta hasta ayer es de la sede (lo ve en Mi sede).
  const ayer = new Date(Date.parse(`${hoy}T00:00:00Z`) - DIA_MS).toISOString().slice(0, 10);
  const ultimo = new Map<string, string>();
  for (const a of arqueos.data ?? []) if (!ultimo.has(texto(a.sede_id))) ultimo.set(texto(a.sede_id), texto(a.fecha).slice(0, 10));
  const cajas: CajaDeSede[] | null = arqueos.error ? null : [...sedes.entries()].map(([id, nombre]) => {
    const hasta = ultimo.get(id) ?? null;
    const dias = hasta ? Math.max(0, Math.round((Date.parse(`${ayer}T00:00:00Z`) - Date.parse(`${hasta}T00:00:00Z`)) / DIA_MS)) : null;
    return { sede: nombre, cuadradaHasta: hasta, diasSinCuadrar: dias };
  });

  return { ok: true, datos: { nuevos, devueltos, dijeron, delContador, cajas } };
}

// ---------------------------------------------------------------------------------------------
// Tu día
// ---------------------------------------------------------------------------------------------

export interface Distinta { id: string; proveedor: string; sede: string; porque: string; total: string; sugerido: boolean }
export interface Esperando { clave: string; titulo: string; sede: string; que: string; estado: string; href: string }
export interface DevueltaPorWo { id: string; titulo: string; sede: string; codigo: string; frase: string; accion: string }

export interface TuDia {
  hechos: HechosDelDia;
  distintas: Distinta[];
  esperando: Esperando[] | null; // nulo si no se pudo leer: nunca «Nada espera a otra persona» por un error
  devueltas: DevueltaPorWo[] | null; // igual: nunca «Nada devuelto» por un error
}

export async function leerTuDia(cliente: SupabaseClient, entrada: { hoy: string; yo: string }): Promise<{ ok: true; datos: TuDia } | { ok: false }> {
  const { hoy, yo } = entrada;
  const desde = inicioDelDia(hoy);
  // #66: hasta el final del día que se muestra, como la función tu_dia (con el reloj del demo, no cuenta lo de después).
  const hasta = inicioDelDia(new Date(Date.parse(`${hoy}T00:00:00Z`) + DIA_MS).toISOString().slice(0, 10));
  const modulos = [...MODULOS_DEL_AUXILIAR];
  const [dia, aprobo, envio, buzon, registro, porEnviar, revisar, excepciones, esperando, rechazados, sedes] = await Promise.all([
    cliente.rpc("tu_dia", { p_hoy: hoy }),
    cliente.from("bitacora").select("creado_en").eq("accion", "documento.aprobar").eq("quien", yo).gte("creado_en", desde).lt("creado_en", hasta).order("creado_en", { ascending: false }).limit(1),
    cliente.from("bitacora").select("creado_en").eq("accion", "documento.confirmar").gte("creado_en", desde).lt("creado_en", hasta).order("creado_en", { ascending: false }).limit(1),
    cliente.from("bitacora").select("creado_en, detalle").eq("accion", "buzon.leer").gte("creado_en", desde).lt("creado_en", hasta).order("creado_en", { ascending: false }).limit(1),
    // R41.5: la última lectura anotada de hoy, para saber si fue la sola (el origen lo pone la base).
    cliente.from("buzon_registro").select("leido_en, origen, ok").eq("ok", true).gte("leido_en", desde).lt("leido_en", hasta).order("leido_en", { ascending: false }).limit(1),
    // R21: con su llave y su explicación, para no contar las compras de World Office que no salen (cuantosVanPorEnviar).
    cliente.from("documentos").select("llave_origen, explicacion").in("estado", ["aprobado", "en_cola"]).in("modulo", modulos).limit(2000),
    cliente.from("documentos").select("id, sede_id, tipo_documento, tercero, total_centavos, regla_id, version, explicacion, sugerido, fecha").eq("estado", "en_revision").in("modulo", modulos).order("fecha").order("id").limit(300),
    cliente.from("excepciones").select("documento_id, motivo").eq("estado", "abierta").in("modulo", modulos).not("documento_id", "is", null).limit(500),
    cliente.rpc("esperando_a_otros"),
    cliente.from("documentos").select("id, sede_id, tipo_documento, tercero, explicacion").eq("estado", "rechazado").in("modulo", modulos).limit(20),
    nombresDeSedes(cliente),
  ]);
  // Sin `tu_dia()` no se sabe en qué paso va: mejor decir que no se pudo leer que mostrar pasos vacíos.
  if (dia.error || !dia.data || !sedes) return { ok: false };
  const d = dia.data as Record<string, unknown>;
  const leer = (d.leer ?? {}) as Record<string, unknown>;
  const deSedes = (d.de_las_sedes ?? {}) as Record<string, unknown>;
  const enviar = (d.enviar ?? {}) as Record<string, unknown>;
  const tope = (enviar.tope ?? {}) as Record<string, unknown>;
  const ultimoBuzon = buzon.data?.[0];

  const hechos: HechosDelDia = {
    leer: {
      worldOffice: texto(leer.world_office) || null,
      buzon: texto(leer.buzon) || null,
      buzonTrajoNuevos: numero(((ultimoBuzon?.detalle ?? {}) as Record<string, unknown>).nuevos) > 0,
      buzonSola: registro.data?.[0]?.origen === "sola" ? texto(registro.data[0].leido_en) || null : null,
    },
    coinciden: numero(d.coinciden),
    distintas: numero(d.distintas),
    deLasSedes: { soportes: numero(deSedes.soportes), recibosDistintos: numero(deSedes.recibos_distintos), paraMi: numero(deSedes.para_mi) },
    // Por enviar: lo aprobado que aún no sale (aprobado o en la cola), no solo lo que falta encolar.
    enviar: { porEnviar: porEnviar.error ? numero(enviar.aprobados_sin_encolar) : cuantosVanPorEnviar(porEnviar.data ?? []), devueltos: numero(enviar.devueltos_por_world_office), usados: numero(tope.usados), limite: numero(tope.limite) || 100 },
    hoy: { aprobo: texto(aprobo.data?.[0]?.creado_en) || null, envio: texto(envio.data?.[0]?.creado_en) || null },
  };

  // Lo distinto, con el mismo criterio de `tu_dia()`: sin regla, sugerido o con un caso abierto. El porqué en palabras.
  const motivoDeExcepcion = new Map<string, string>();
  for (const x of excepciones.data ?? []) if (!motivoDeExcepcion.has(texto(x.documento_id))) motivoDeExcepcion.set(texto(x.documento_id), motivoEnPantalla(texto(x.motivo)));
  const distintas: Distinta[] = (revisar.data ?? [])
    .filter((r) => r.regla_id === null || r.sugerido === true || motivoDeExcepcion.has(texto(r.id)))
    .map((r) => {
      const campos = leerExplicacion(r.explicacion).campos;
      const razones = [
        motivoDeExcepcion.get(texto(r.id)) ?? "",
        r.sugerido === true ? "Cuenta sugerida: ninguna regla la cubría" : "",
        ...loDistinto({ tipo_documento: texto(r.tipo_documento), version: numero(r.version) || 1, regla_id: r.regla_id === null ? null : texto(r.regla_id), explicacion: r.explicacion }),
      ].filter((x) => x);
      const proveedor = (campos.find((c) => c.campo === "Proveedor" || c.campo === "Tercero")?.valor ?? texto(r.tercero)).replace(/\s*\(NIT [^)]*\)$/, "");
      return { id: texto(r.id), proveedor: proveedor || `${tipoEnPantalla(texto(r.tipo_documento))} ${soporteDe(campos)}`, sede: sedes.get(texto(r.sede_id)) ?? "", porque: razones[0] ?? "Sin regla que la cubra", total: pesos(r.total_centavos), sugerido: r.sugerido === true };
    })
    .sort((a, b) => Number(b.sugerido) - Number(a.sugerido));

  // Esperando a otros: sus traspasos abiertos y las preguntas que hizo sin respuesta.
  const filas = (esperando.data ?? []) as { tipo: string; objeto: string; objeto_id: string; sede_id: string | null; creado_en: string; detalle: Record<string, unknown> }[];
  // R20 (DR-21): lo pasado al contador va para el rol; se dice con el nombre de quien lo atiende («Lo tiene Hernán»).
  // Devuelto por World Office, con su código y lo que hay que hacer. R46: las tres lecturas salen juntas.
  const idsRechazados = (rechazados.data ?? []).map((r) => texto(r.id));
  const [nombrados, contador, { data: cola }] = await Promise.all([
    cosas(cliente, filas.map((f) => ({ objeto: f.objeto, id: f.objeto_id })), sedes),
    filas.some((f) => texto(f.detalle.tipo) === "pasar_al_contador") ? quienAtiende(cliente, "contador") : Promise.resolve(""),
    idsRechazados.length ? cliente.from("cola_salida").select("documento_id, codigo_error, creado_en").eq("estado", "rechazado").in("documento_id", idsRechazados).order("creado_en", { ascending: false }) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);
  const esperandoA: Esperando[] | null = esperando.error ? null : filas.map((f, k) => {
    const cosa = nombrados.get(`${f.objeto}:${f.objeto_id}`);
    const para = sinRol(texto(f.detalle.para_nombre)) || (texto(f.detalle.tipo) === "pasar_al_contador" ? contador : "");
    const base = { clave: `${f.tipo}-${f.objeto_id}-${k}`, titulo: cosa?.titulo ?? "Un documento", sede: cosa?.sede || (sedes.get(texto(f.sede_id)) ?? ""), href: cosa?.href ?? "/bandeja" };
    if (f.tipo === "pregunta_sin_respuesta") return { ...base, que: `Le preguntaste: «${texto(f.detalle.texto)}»`, estado: "Espera respuesta" };
    if (texto(f.detalle.tipo) === "pasar_al_contador") return { ...base, que: `Se lo pasaste a ${para || "el contador"}`, estado: para ? `Lo tiene ${para.split(" ")[0]}` : "Lo tiene el contador" };
    const motivo = motivoDe(texto(f.detalle.motivo));
    return { ...base, que: `Se lo devolviste a ${para || "la sede"}${motivo ? `: «${motivo}»` : ""}`, estado: "Espera a la sede" };
  });

  const devueltas: DevueltaPorWo[] | null = rechazados.error ? null : (rechazados.data ?? []).map((r) => {
    const codigo = texto((cola ?? []).find((c) => texto(c.documento_id) === texto(r.id))?.codigo_error);
    const frase = fraseDe(codigo);
    const proveedor = (leerExplicacion(r.explicacion).campos.find((c) => c.campo === "Proveedor" || c.campo === "Tercero")?.valor ?? texto(r.tercero)).replace(/\s*\(NIT [^)]*\)$/, "");
    return { id: texto(r.id), titulo: proveedor || tipoEnPantalla(texto(r.tipo_documento)), sede: sedes.get(texto(r.sede_id)) ?? "", codigo, frase: frase.frase, accion: frase.accion };
  });

  return { ok: true, datos: { hechos, distintas, esperando: esperandoA, devueltas } };
}


// ---------------------------------------------------------------------------------------------
// R20 (DR-21): lo que el contador le devolvió a la auxiliar, arriba en la bandeja, con su nombre y su nota
// ---------------------------------------------------------------------------------------------

export interface DevueltoAMi { id: string; titulo: string; sede: string; quien: string; nota: string; cuando: string; href: string }

export async function devueltosAMi(cliente: SupabaseClient, yo: string): Promise<DevueltoAMi[] | null> {
  const { data, error } = await cliente.from("traspasos").select("id, sede_id, objeto, objeto_id, de_perfil, nota, creado_en")
    .eq("estado", "abierto").eq("tipo", "devolver_a_la_auxiliar").eq("para_perfil", yo).order("creado_en", { ascending: false }).limit(50);
  if (error) return null;
  if ((data ?? []).length === 0) return [];
  const sedes = (await nombresDeSedes(cliente)) ?? new Map<string, string>();
  const [personas, nombrados] = await Promise.all([
    nombres(cliente, (data ?? []).map((t) => texto(t.de_perfil))),
    cosas(cliente, (data ?? []).map((t) => ({ objeto: texto(t.objeto), id: texto(t.objeto_id) })), sedes),
  ]);
  return (data ?? []).map((t) => {
    const cosa = nombrados.get(`${texto(t.objeto)}:${texto(t.objeto_id)}`);
    return { id: texto(t.id), titulo: cosa?.titulo ?? "Un caso", sede: cosa?.sede || (sedes.get(texto(t.sede_id)) ?? ""), quien: personas.get(texto(t.de_perfil)) ?? "", nota: texto(t.nota), cuando: texto(t.creado_en), href: cosa?.href ?? "/de-las-sedes" };
  });
}
