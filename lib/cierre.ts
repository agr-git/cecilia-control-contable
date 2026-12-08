// R8: lo que necesita el cierre por sede (nucleo/cierre.ts) leído con la sesión de quien mira, y cerrar una sede.
// Lo usan la grilla de la dueña (/panel), «Cierre del mes» del contador (/bandeja?vista=atencion) y el demo.
// Cerrar la sede es cerrar sus cinco módulos del mes por la función de la base (ciclo_cerrar_periodo), que vuelve a
// comprobar lo suyo: nada por revisar, por enviar ni que necesite atención.
import type { SupabaseClient } from "@supabase/supabase-js";
import { finDeMes, parametroVigente } from "../motores/lectura";
import { cerrarPeriodo, reabrirPeriodo } from "../nucleo/ciclo";
import { armarCierre, MODULOS_DEL_CIERRE, porQueNoCierra, type Cierre, type EntradaCierre } from "../nucleo/cierre";
import { fechaEnBogota } from "../nucleo/tiempo";
import { municipioEn, operaEl } from "../nucleo/sedes";
import { pendientesDeRecibo } from "./recibos";
import { estadoDeCajasDeLaPeticion, parametrosDe } from "./ventas";

const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
const LIMITE = 5000;

// Lo que se lee para un mes. `periodos`: las filas de periodos de ese mes (ya leídas por quien llama, o se leen aquí).
export async function entradaDelCierre(cliente: SupabaseClient, mes: string, hoy: string): Promise<EntradaCierre> {
  // R46: las sedes y sus municipios salen primero, y las tarifas de ICA se piden en cuanto llegan, sin esperar a las
  // ventas del mes (estadoDeCajas), que son lo más pesado. Antes, los municipios y las tarifas iban después de todo.
  const lasSedes = Promise.all([
    cliente.from("sedes").select("id, nombre, creada_en, codigo_municipio, origen_ventas, cerrada_desde").eq("activa", true).order("nombre"),
    // R27: el municipio que rige en el mes (sedes_municipios).
    cliente.from("sedes_municipios").select("sede_id, desde, codigo_municipio").order("desde"),
  ]).then(([{ data: sedesLeidas }, { data: cambios }]) => ({ sedesLeidas: sedesLeidas ?? [], cambios: cambios ?? [] }));
  // Las tarifas de todo municipio que una sede tuvo o tiene (un superconjunto): abajo se toma la del municipio que rige.
  const losParametros = lasSedes.then(({ sedesLeidas, cambios }) =>
    parametrosDe(cliente, [...new Set([...sedesLeidas.map((s) => texto(s.codigo_municipio)), ...cambios.map((c) => texto(c.codigo_municipio))].map((m) => `ica.tarifa.${m}`)), "compras.formas_pago_contado"]),
  );
  const [{ sedesLeidas, cambios }, parametros, { data: periodos }, { data: fuentes }, { data: documentos }, { data: impuestos }, { data: excepciones }, { data: soportes }, recibos, cajas, { data: tope }] = await Promise.all([
    lasSedes,
    losParametros,
    cliente.from("periodos").select("sede_id, modulo, estado").eq("mes", mes),
    cliente.from("fuentes").select("sede_id, modulo, tipo, estado").eq("periodo", mes).limit(LIMITE),
    cliente.from("documentos").select("id, sede_id, modulo, estado, llave_origen, validado_en").eq("periodo", mes).limit(LIMITE),
    cliente.from("documentos").select("id, explicacion").eq("periodo", mes).eq("modulo", "impuestos").like("llave_origen", "ica:%").limit(500),
    cliente.from("excepciones").select("sede_id, modulo, motivo").eq("periodo", mes).eq("estado", "abierta").limit(LIMITE),
    cliente.from("soportes").select("sede_id, estado, periodo, llave_documento").or(`periodo.eq.${mes},periodo.is.null`).neq("estado", "es_factura").limit(LIMITE),
    pendientesDeRecibo(cliente),
    estadoDeCajasDeLaPeticion(cliente, mes, hoy),
    cliente.rpc("tope_del_mes"),
  ]);
  // Sin las sedes que no operan desde antes del mes, con el municipio que rige en el mes.
  const primero = `${mes}-01`;
  const sedes = (sedesLeidas ?? [])
    .filter((s) => operaEl(s.cerrada_desde ? texto(s.cerrada_desde).slice(0, 10) : null, primero))
    .map((s) => ({
      ...s,
      codigo_municipio: municipioEn(
        { codigo_municipio: texto(s.codigo_municipio), municipios: cambios.filter((c) => texto(c.sede_id) === texto(s.id)).map((c) => ({ desde: texto(c.desde).slice(0, 10), codigo_municipio: texto(c.codigo_municipio) })) },
        primero,
      ),
    }));
  const fin = finDeMes(mes);
  const contado = (parametroVigente(parametros, fin, "compras.formas_pago_contado")?.valor ?? "").toUpperCase().replace(/\s/g, "").split(",").filter((x) => x !== "");
  const tarifaDe = new Map((impuestos ?? []).map((d) => [texto(d.id), texto(((d.explicacion ?? {}) as { datos?: Record<string, unknown> }).datos?.tarifa)]));
  const estadoDe = new Map((documentos ?? []).map((d) => [texto(d.llave_origen), texto(d.estado)]));
  const usados = Number((tope as { usados?: unknown } | null)?.usados ?? 0);
  const limite = Number((tope as { limite?: unknown } | null)?.limite ?? 100);

  return {
    sedes: sedes.map((s) => ({
      id: texto(s.id), nombre: texto(s.nombre), municipio: texto(s.codigo_municipio), ventasDeWorldOffice: cajas.ventasDeWorldOffice.includes(texto(s.id)),
      abierta_el: fechaEnBogota(texto(s.creada_en)),
    })),
    periodo: mes,
    hoy,
    periodos: (periodos ?? []).map((p) => ({ sede_id: texto(p.sede_id), modulo: texto(p.modulo), estado: texto(p.estado) })),
    fuentes: (fuentes ?? []).map((f) => ({ sede_id: f.sede_id === null ? null : texto(f.sede_id), modulo: texto(f.modulo), tipo: texto(f.tipo), estado: texto(f.estado) })),
    documentos: (documentos ?? []).map((d) => ({
      sede_id: texto(d.sede_id), modulo: texto(d.modulo), estado: texto(d.estado), llave_origen: texto(d.llave_origen), validado: d.validado_en !== null && d.validado_en !== undefined,
      ...(tarifaDe.has(texto(d.id)) ? { tarifa: tarifaDe.get(texto(d.id)) } : {}),
    })),
    excepciones: (excepciones ?? []).map((x) => ({ sede_id: x.sede_id === null ? null : texto(x.sede_id), modulo: texto(x.modulo), motivo: texto(x.motivo) })),
    soportes: (soportes ?? []).map((s) => ({ sede_id: s.sede_id === null ? null : texto(s.sede_id), estado: texto(s.estado), documento: s.llave_documento ? (estadoDe.get(texto(s.llave_documento)) ?? null) : null })),
    // A crédito: la forma de pago no es de contado (o no se conoce), como en la base (supabase/migrations/97).
    creditoSinRecibo: recibos.filter((r) => r.fecha.slice(0, 7) === mes && !contado.includes(r.forma_pago.toUpperCase())).map((r) => ({ sede_id: r.sede_id, proveedor: r.proveedor, factura: r.factura })),
    sinCuadrar: cajas.sinCuadrar,
    tarifasIca: Object.fromEntries(sedes.map((s) => [texto(s.codigo_municipio), parametroVigente(parametros, fin, `ica.tarifa.${texto(s.codigo_municipio)}`)?.valor ?? null])),
    cupoLibre: usados < limite,
  };
}

export async function leerCierre(cliente: SupabaseClient, mes: string, hoy: string): Promise<Cierre & { entrada: EntradaCierre }> {
  const entrada = await entradaDelCierre(cliente, mes, hoy);
  return { ...armarCierre(entrada), entrada };
}

// Los tres totales de arriba de la grilla, de todas las sedes (y de lo que es de toda la empresa).
export function totalesDelCierre(entrada: EntradaCierre): { porRevisar: number; necesitanAtencion: number; porEnviar: number; deLaEmpresa: number } {
  return {
    porRevisar: entrada.documentos.filter((d) => d.estado === "en_revision").length,
    necesitanAtencion: entrada.excepciones.length,
    porEnviar: entrada.documentos.filter((d) => d.estado === "aprobado" || d.estado === "en_cola" || d.estado === "incierto").length,
    // De compras sin sede (sin sede, no llegó a World Office): no frenan a ninguna sede, pero se dicen.
    deLaEmpresa: entrada.excepciones.filter((x) => x.sede_id === null && x.modulo === "compras").length,
  };
}

// El contador cierra la sede cuando sus siete partes están listas: se cierran sus cinco módulos del mes, en orden.
// Planeación de compras y egresos no se tocan. Lo que ya estaba cerrado se deja.
export async function cerrarSede(cliente: SupabaseClient, sede: string, mes: string, hoy: string): Promise<{ ok: true; cerrados: number } | { ok: false; mensaje: string }> {
  const cierre = await leerCierre(cliente, mes, hoy);
  const fila = cierre.filas.find((f) => f.sede.id === sede);
  if (!fila) return { ok: false, mensaje: "No se encontró la sede." };
  if (fila.cerrada) return { ok: false, mensaje: `${fila.sede.nombre} ya cerró el mes.` };
  if (!fila.lista) return { ok: false, mensaje: `Todavía no se puede cerrar ${fila.sede.nombre}. ${porQueNoCierra(fila).join(". ")}.` };
  const { data: periodos } = await cliente.from("periodos").select("modulo, estado").eq("sede_id", sede).eq("mes", mes);
  let cerrados = 0;
  for (const modulo of MODULOS_DEL_CIERRE) {
    if ((periodos ?? []).some((p) => p.modulo === modulo && p.estado === "cerrado")) continue;
    const r = await cerrarPeriodo(cliente, { sede, modulo, mes });
    if (!r.ok) return { ok: false, mensaje: cerrados > 0 ? `Se cerraron ${cerrados} de ${MODULOS_DEL_CIERRE.length} partes del mes; la siguiente no: ${r.mensaje}` : r.mensaje };
    cerrados += 1;
  }
  return { ok: true, cerrados };
}

// R19 (S25): el contador reabre la sede con un motivo: se reabre cada parte del cierre que estaba cerrada, por la base
// (ciclo_reabrir_periodo, que exige el motivo y deja un aviso para la dueña por parte). Planeación y egresos no se tocan.
export async function reabrirSede(cliente: SupabaseClient, sede: string, mes: string, motivo: string): Promise<{ ok: true; reabiertos: number } | { ok: false; mensaje: string }> {
  const porQue = motivo.trim();
  if (porQue === "") return { ok: false, mensaje: "Escribe por qué la reabres." };
  const { data: periodos, error } = await cliente.from("periodos").select("modulo, estado").eq("sede_id", sede).eq("mes", mes);
  if (error) return { ok: false, mensaje: "No se pudo leer el mes de la sede. Vuelve a intentarlo en un momento." };
  const cerrados = MODULOS_DEL_CIERRE.filter((modulo) => (periodos ?? []).some((p) => p.modulo === modulo && p.estado === "cerrado"));
  if (cerrados.length === 0) return { ok: false, mensaje: "Ese mes no está cerrado." };
  let reabiertos = 0;
  for (const modulo of cerrados) {
    const r = await reabrirPeriodo(cliente, { sede, modulo, mes, motivo: porQue });
    if (!r.ok) return { ok: false, mensaje: reabiertos > 0 ? `Se reabrieron ${reabiertos} de ${cerrados.length} partes del mes; la siguiente no: ${r.mensaje}` : r.mensaje };
    reabiertos += 1;
  }
  return { ok: true, reabiertos };
}
