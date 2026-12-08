// R5 · Los soportes que no son factura electrónica, vistos desde el servidor: cargar desde Mi sede, completar,
// decidir el tratamiento y procesar los que salen por la API. Todo corre con la sesión de quien actúa; la base
// decide si puede (migración 99). El modelo de lenguaje solo lee la foto, y solo si está encendido: lo que lee
// llega «Sugerido», lo valida nucleo/soportes/validar.ts y lo confirma una persona. El motor (motores/soportes) no
// lo llama nunca.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ResultadoSoportes } from "../../motores/soportes/motor";
import { motorDeSoportes } from "../../motores/soportes/modulo";
import type { CatalogoEntrada, DocumentoExistente, ParametroEntrada, SedeEntrada } from "../../motores/tipos";
import { guardarResultado, mensajeDe } from "../../nucleo/ciclo";
import { partirIdentificacion, validarSoporte, type ContextoDeValidacion, type ResultadoDeValidacion } from "../../nucleo/soportes/validar";
import { CAMPOS_DEL_SOPORTE, esTratamiento, type CampoDelSoporte, type DatosDelSoporte, type OrigenDeDato, type SoporteEntrada, type Tratamiento } from "../../nucleo/soportes/tipos";
import { hoy as hoyEnBogota } from "../../nucleo/tiempo";
import type { Modelo } from "../modelo";
import { leerFoto } from "./lectura";

export type ImagenDeSoporte = { mime: "image/jpeg" | "image/png" | "image/webp" | "application/pdf"; base64: string };

const texto = (valor: unknown): string => (typeof valor === "string" ? valor : valor === null || valor === undefined ? "" : String(valor));
const objeto = (valor: unknown): Record<string, unknown> => (typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {});

// La huella de las imágenes de un soporte, igual que la calcula la base (soporte_guardar_imagenes).
export const huellaDeImagenes = (imagenes: readonly { base64: string }[]): string => (imagenes.length === 0 ? "" : createHash("sha256").update(imagenes.map((i) => i.base64).join(""), "utf8").digest("hex"));

// Lo que necesita la validación por script: periodos cerrados, tarifas, tolerancia, terceros y los demás soportes.
export async function contextoDeValidacion(cliente: SupabaseClient, sede: string | null, opciones: { excluir?: string; huella?: string; hoy?: string } = {}): Promise<ContextoDeValidacion> {
  const dia = opciones.hoy ?? hoyEnBogota();
  const [{ data: periodos }, { data: parametros }, { data: terceros }, { data: otros }] = await Promise.all([
    sede ? cliente.from("periodos").select("mes").eq("sede_id", sede).eq("modulo", "compras").eq("estado", "cerrado") : Promise.resolve({ data: [] as { mes: string }[] }),
    cliente.from("parametros").select("clave, valor, vigente_desde").in("clave", ["soportes.tarifas_iva", "soportes.tolerancia"]).lte("vigente_desde", dia).order("vigente_desde", { ascending: false }),
    cliente.from("catalogo_wo").select("codigo, nombre").eq("tipo", "tercero").limit(2000),
    cliente.from("soportes").select("id, huella, proveedor, fecha, valor_centavos, datos").limit(2000),
  ]);
  const vigente = (clave: string): string => texto((parametros ?? []).find((p) => p.clave === clave)?.valor);
  const tarifas = vigente("soportes.tarifas_iva").split(",").map((t) => t.trim()).filter((t) => /^\d+(\.\d+)?$/.test(t));
  const tolerancia = /^\d+$/.test(vigente("soportes.tolerancia")) ? BigInt(vigente("soportes.tolerancia")) : 100n;
  return {
    hoy: dia, periodosCerrados: (periodos ?? []).map((p) => texto(p.mes)), tarifasIva: tarifas.length > 0 ? tarifas : ["0", "0.05", "0.19"], toleranciaCentavos: tolerancia,
    terceros: (terceros ?? []).map((t) => ({ identificacion: texto(t.codigo), nombre: texto(t.nombre) })),
    otros: (otros ?? []).filter((o) => texto(o.id) !== opciones.excluir).map((o) => ({
      id: texto(o.id), huella: texto(o.huella), proveedor: texto(o.proveedor), numero: texto(objeto(o.datos).numero), fecha: texto(o.fecha), valor: o.valor_centavos === null ? "" : texto(o.valor_centavos),
    })),
    huella: opciones.huella ?? "",
  };
}

export const validacionParaGuardar = (r: ResultadoDeValidacion): Record<string, unknown> => ({ validaciones: r.validaciones, confianza: r.confianza, esFactura: r.esFactura, completo: r.completo, faltan: r.faltan });

// Limpia lo que llega de un formulario: textos recortados, montos en centavos enteros, sin campos vacíos.
export function datosLimpios(crudos: DatosDelSoporte): DatosDelSoporte {
  const limpio: DatosDelSoporte = {};
  const t = (v: string | undefined, max = 200) => (v ?? "").trim().slice(0, max);
  if (t(crudos.proveedor_identificacion)) limpio.proveedor_identificacion = t(crudos.proveedor_identificacion, 20);
  if (t(crudos.proveedor_nombre)) limpio.proveedor_nombre = t(crudos.proveedor_nombre, 120);
  if (crudos.proveedor_nuevo) limpio.proveedor_nuevo = true;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t(crudos.fecha))) limpio.fecha = t(crudos.fecha);
  for (const campo of ["valor", "subtotal", "iva"] as const) if (/^\d{1,15}$/.test(t(crudos[campo]))) limpio[campo] = String(BigInt(t(crudos[campo])));
  if (t(crudos.concepto)) limpio.concepto = t(crudos.concepto);
  if (crudos.caja_menor) limpio.caja_menor = true;
  if (t(crudos.numero)) limpio.numero = t(crudos.numero, 40);
  if (t(crudos.forma_pago)) limpio.forma_pago = t(crudos.forma_pago, 40);
  if (crudos.trae_cufe) limpio.trae_cufe = true;
  if (t(crudos.cufe)) limpio.cufe = t(crudos.cufe, 120);
  if (crudos.renglones && crudos.renglones.length > 0) limpio.renglones = crudos.renglones.slice(0, 40);
  return limpio;
}

// Junta lo que escribió la persona con lo que leyó el modelo: lo de la persona gana; lo leído llena solo lo vacío
// y queda con origen «foto» («Sugerido»).
export function juntarConLectura(persona: DatosDelSoporte, leido: DatosDelSoporte | null, leidos: readonly CampoDelSoporte[]): { datos: DatosDelSoporte; origenes: Record<string, OrigenDeDato> } {
  const datos: DatosDelSoporte = { ...persona };
  const origenes: Record<string, OrigenDeDato> = {};
  for (const campo of CAMPOS_DEL_SOPORTE) if (persona[campo] !== undefined) origenes[campo] = "persona";
  if (persona.caja_menor !== undefined) origenes.caja_menor = "persona";
  if (leido) {
    for (const campo of leidos) {
      if (datos[campo] !== undefined) continue;
      const valor = leido[campo];
      if (valor === undefined) continue;
      (datos as Record<string, unknown>)[campo] = valor;
      origenes[campo] = "foto";
    }
    if (datos.renglones === undefined && leido.renglones) datos.renglones = leido.renglones;
    if (leido.trae_cufe) datos.trae_cufe = true;
    if (leido.cufe && !datos.cufe) datos.cufe = leido.cufe;
  }
  return { datos, origenes };
}

export type ResultadoDeCargarSoporte = { ok: true; id: string; cargadoEn: string; estado: string; leidos: number } | { ok: false; mensaje: string };

// La sede sube una foto (hasta tres) o un archivo con los cinco datos. Si el modelo está encendido y la persona dejó
// campos vacíos, la foto los prellena como «Sugerido». Con el modelo apagado, caído o sin llave, el camino es el mismo.
export async function cargarSoporteDeSede(cliente: SupabaseClient, entrada: { sede: string; datos: DatosDelSoporte; imagenes: ImagenDeSoporte[]; modelo: Modelo | null }): Promise<ResultadoDeCargarSoporte> {
  if (entrada.imagenes.length === 0) return { ok: false, mensaje: "Falta la foto o el archivo del soporte." };
  if (entrada.imagenes.length > 3) return { ok: false, mensaje: "Un soporte lleva hasta tres fotos." };
  const persona = datosLimpios(entrada.datos);
  const fotos = entrada.imagenes.filter((i): i is { mime: "image/jpeg" | "image/png" | "image/webp"; base64: string } => i.mime !== "application/pdf");
  const lectura = entrada.modelo && fotos.length > 0 ? await leerFoto(entrada.modelo, fotos) : null;
  const leido = lectura?.ok ? lectura : null;
  const { datos, origenes } = juntarConLectura(persona, leido?.datos ?? null, leido?.leidos ?? []);
  const huella = huellaDeImagenes(entrada.imagenes);
  const validacion = validarSoporte(datos, await contextoDeValidacion(cliente, entrada.sede, { huella }));
  const { data, error } = await cliente.rpc("soporte_cargar", {
    p_sede: entrada.sede, p_datos: datos, p_origenes: origenes,
    p_lectura: leido ? { modelo: leido.modelo, leidos: leido.leidos, datos: leido.datos } : lectura ? { fallo: lectura.ok ? "" : lectura.motivo } : {},
    p_validacion: validacionParaGuardar(validacion), p_imagenes: entrada.imagenes,
  });
  if (error) return { ok: false, mensaje: mensajeDe(error) };
  const d = objeto(data);
  return { ok: true, id: texto(d.id), cargadoEn: texto(d.cargado_en), estado: texto(d.estado), leidos: Object.values(origenes).filter((o) => o === "foto").length };
}

export async function retirarSoporte(cliente: SupabaseClient, id: string): Promise<{ ok: true } | { ok: false; mensaje: string; codigo?: string }> {
  const { error } = await cliente.rpc("soporte_retirar", { p_soporte: id });
  return error ? { ok: false, mensaje: mensajeDe(error), ...(error.code ? { codigo: error.code } : {}) } : { ok: true };
}

// Completar (y confirmar lo «Sugerido»): todo lo que llega en el formulario queda con origen «persona»; lo que la
// persona no tocó conserva el suyo.
export async function completarSoporte(cliente: SupabaseClient, entrada: { id: string; sede: string | null; datos: DatosDelSoporte; confirmados: readonly string[] }): Promise<{ ok: true; estado: string } | { ok: false; mensaje: string }> {
  const { data: actual, error: alLeer } = await cliente.from("soportes").select("id, sede_id, datos, origenes, huella").eq("id", entrada.id).maybeSingle();
  if (alLeer || !actual) return { ok: false, mensaje: "No se encontró ese soporte." };
  const anteriores = objeto(actual.datos) as DatosDelSoporte;
  const datos = datosLimpios({ ...entrada.datos, ...(anteriores.renglones && !entrada.datos.renglones ? { renglones: anteriores.renglones } : {}) });
  const correo = objeto(anteriores).correo;
  const origenesAntes = objeto(actual.origenes) as Record<string, OrigenDeDato>;
  const origenes: Record<string, OrigenDeDato> = {};
  for (const campo of [...CAMPOS_DEL_SOPORTE, "caja_menor"] as const) {
    if ((datos as Record<string, unknown>)[campo] === undefined) continue;
    const cambio = texto((datos as Record<string, unknown>)[campo]) !== texto((anteriores as Record<string, unknown>)[campo]);
    origenes[campo] = cambio || entrada.confirmados.includes(campo) ? "persona" : origenesAntes[campo] ?? "persona";
  }
  const sede = entrada.sede ?? (actual.sede_id === null ? null : texto(actual.sede_id));
  const validacion = validarSoporte(datos, await contextoDeValidacion(cliente, sede, { excluir: entrada.id, huella: texto(actual.huella) }));
  const { data, error } = await cliente.rpc("soporte_completar", {
    p_soporte: entrada.id, p_sede: sede, p_datos: correo ? { ...datos, correo } : datos, p_origenes: origenes, p_validacion: validacionParaGuardar(validacion),
  });
  if (error) return { ok: false, mensaje: mensajeDe(error) };
  return { ok: true, estado: texto(objeto(data).estado) };
}

export async function decidirSoporte(cliente: SupabaseClient, entrada: { id: string; tratamiento: Tratamiento; cuenta: string; noDeducible: boolean; origen?: "contador" | "regla" }): Promise<{ ok: true; estado: string } | { ok: false; mensaje: string }> {
  const { data: actual } = await cliente.from("soportes").select("origenes").eq("id", entrada.id).maybeSingle();
  // Lo leído en la foto no se aprueba sin una persona: primero se confirma cada campo «Sugerido».
  const sugeridos = Object.entries(objeto(actual?.origenes)).filter(([, o]) => o === "foto").map(([c]) => c);
  if (sugeridos.length > 0) return { ok: false, mensaje: `Primero confirma lo que se leyó en la foto (${sugeridos.length === 1 ? "1 campo «Sugerido»" : `${sugeridos.length} campos «Sugerido»`}).` };
  const { data, error } = await cliente.rpc("soporte_decidir", { p_soporte: entrada.id, p_tratamiento: entrada.tratamiento, p_cuenta: entrada.cuenta, p_no_deducible: entrada.noDeducible, p_origen: entrada.origen ?? "contador" });
  if (error) return { ok: false, mensaje: mensajeDe(error) };
  return { ok: true, estado: texto(objeto(data).estado) };
}

export async function marcarHechoAMano(cliente: SupabaseClient, id: string): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  const { error } = await cliente.rpc("soporte_marcar_hecho", { p_soporte: id });
  return error ? { ok: false, mensaje: mensajeDe(error) } : { ok: true };
}

// Del buzón a la lista de soportes (R4 → R5), y las facturas pedidas que ya llegaron.
export async function soportesDelBuzon(cliente: SupabaseClient): Promise<{ ok: true; nuevos: number; llegaron: number } | { ok: false; mensaje: string }> {
  const { data, error } = await cliente.rpc("soportes_desde_buzon");
  if (error) return { ok: false, mensaje: mensajeDe(error) };
  const d = objeto(data);
  return { ok: true, nuevos: Number(d.nuevos ?? 0), llegaron: Number(d.llegaron ?? 0) };
}

// ---------------------------------------------------------------------------------------------
// La regla por proveedor y lo que se sabe de él
// ---------------------------------------------------------------------------------------------

export interface ReglaDeTratamiento {
  id: string;
  clave: string;
  tratamiento: Tratamiento;
  cuenta: string | null;
  no_deducible: boolean;
  vigente_desde: string;
}

export const claveDeProveedor = (proveedor: string, nombre: string): string => (proveedor !== "" ? proveedor : `nombre:${nombre.trim().toUpperCase()}`);

export async function reglasDeTratamiento(cliente: SupabaseClient): Promise<Map<string, ReglaDeTratamiento>> {
  const { data } = await cliente.from("reglas").select("id, condicion, resultado").eq("modulo", "compras").eq("activa", true).not("condicion->>proveedor_soporte", "is", null).order("creada_en").limit(2000);
  const mapa = new Map<string, ReglaDeTratamiento>();
  for (const r of data ?? []) {
    const c = objeto(r.condicion);
    const res = objeto(r.resultado);
    if (!esTratamiento(res.tratamiento)) continue;
    mapa.set(texto(c.proveedor_soporte), { id: texto(r.id), clave: texto(c.proveedor_soporte), tratamiento: res.tratamiento, cuenta: texto(res.cuenta) || null, no_deducible: res.no_deducible === true, vigente_desde: texto(res.vigente_desde) });
  }
  return mapa;
}

// ---------------------------------------------------------------------------------------------
// Procesar: aplicar la regla del proveedor a lo que espera y agrupar lo que sale por la API
// ---------------------------------------------------------------------------------------------

export interface ResultadoDeSoportes {
  ok: true;
  aplicadosPorRegla: number;
  propuestas: number;
  excepciones: number;
  esperan: number;
  avisos: string[];
}

export async function procesarSoportesPendientes(cliente: SupabaseClient, opciones: { hoy?: string } = {}): Promise<ResultadoDeSoportes | { ok: false; mensaje: string }> {
  const dia = opciones.hoy ?? hoyEnBogota();
  try {
    // 1. Lo que espera tratamiento y tiene regla del proveedor (sin campos «Sugerido» sin confirmar): la regla lo propone.
    const reglas = await reglasDeTratamiento(cliente);
    const { data: porDecidir } = await cliente.from("soportes").select("id, proveedor, datos, origenes").eq("estado", "por_decidir").limit(1000);
    let aplicadosPorRegla = 0;
    for (const s of porDecidir ?? []) {
      const regla = reglas.get(claveDeProveedor(texto(s.proveedor), texto(objeto(s.datos).proveedor_nombre)));
      if (!regla || Object.values(objeto(s.origenes)).includes("foto")) continue;
      const hecho = await decidirSoporte(cliente, { id: texto(s.id), tratamiento: regla.tratamiento, cuenta: regla.cuenta ?? "", noDeducible: regla.no_deducible, origen: "regla" });
      if (hecho.ok) aplicadosPorRegla += 1;
    }

    // 2. Lo que sale por la API, al motor puro.
    const [{ data: soportes, error }, { data: sedes }, { data: catalogo }, { data: parametros }, { data: documentos }, { data: cerrados }] = await Promise.all([
      cliente.from("soportes").select("id, sede_id, fecha, proveedor, datos, valor_centavos, tratamiento, cuenta, no_deducible, huella, llave_documento, cargado_en").in("estado", ["listo", "en_documento"]).limit(2000),
      cliente.from("sedes").select("id, nombre, centro_costo_wo, bodega_wo, codigo_municipio"),
      cliente.from("catalogo_wo").select("tipo, codigo, nombre, datos").in("tipo", ["tercero", "cuenta"]).limit(5000),
      cliente.from("parametros").select("clave, valor, unidad, vigente_desde, estado, fuente").limit(1000),
      cliente.from("documentos").select("llave_origen, estado, tipo_documento, explicacion").eq("modulo", "compras").like("llave_origen", "soportes:%").neq("estado", "descartado").limit(5000),
      cliente.from("periodos").select("sede_id, mes").eq("modulo", "compras").eq("estado", "cerrado"),
    ]);
    if (error) return { ok: false, mensaje: `No se pudieron leer los soportes (${error.code ?? "sin código"}).` };
    const entrada: SoporteEntrada[] = (soportes ?? []).filter((s) => s.sede_id !== null && (s.tratamiento === "documento_soporte" || s.tratamiento === "nota_contabilidad")).map((s) => {
      const datos = objeto(s.datos) as DatosDelSoporte;
      return {
        id: texto(s.id), sede_id: texto(s.sede_id), fecha: texto(s.fecha), proveedor: texto(s.proveedor) || partirIdentificacion(datos.proveedor_identificacion ?? "").numero,
        proveedor_nombre: datos.proveedor_nombre ?? "", valor: s.valor_centavos === null ? "" : texto(s.valor_centavos), concepto: datos.concepto ?? "", caja_menor: datos.caja_menor === true,
        tratamiento: s.tratamiento as SoporteEntrada["tratamiento"], cuenta: texto(s.cuenta) || null, no_deducible: s.no_deducible === true, huella: texto(s.huella), numero: datos.numero ?? "",
        llave_documento: texto(s.llave_documento) || null, cargado_en: texto(s.cargado_en),
      };
    });
    if (entrada.length === 0) return { ok: true, aplicadosPorRegla, propuestas: 0, excepciones: 0, esperan: 0, avisos: [] };
    const resultado: ResultadoSoportes = motorDeSoportes.procesar({
      soportes: entrada,
      sedes: (sedes ?? []).map((s): SedeEntrada => ({ id: texto(s.id), nombre: texto(s.nombre), centro_costo_wo: texto(s.centro_costo_wo), bodega_wo: texto(s.bodega_wo), codigo_municipio: texto(s.codigo_municipio) })),
      catalogo: (catalogo ?? []).map((c): CatalogoEntrada => ({ tipo: texto(c.tipo), codigo: texto(c.codigo), nombre: texto(c.nombre), datos: objeto(c.datos) })),
      parametros: (parametros ?? []).map((p): ParametroEntrada => ({ clave: texto(p.clave), valor: texto(p.valor), unidad: texto(p.unidad), vigente_desde: texto(p.vigente_desde), estado: p.estado === "verificado" ? "verificado" : "supuesto", fuente: texto(p.fuente) })),
      existentes: (documentos ?? []).map((d): DocumentoExistente => ({ llave_origen: texto(d.llave_origen), estado: texto(d.estado), tipo_documento: texto(d.tipo_documento), explicacion: objeto(d.explicacion) })),
      periodosCerrados: (cerrados ?? []).map((p) => ({ sede_id: texto(p.sede_id), mes: texto(p.mes) })),
      hoy: dia,
    });
    const guardado = await guardarResultado(cliente, "compras", resultado);
    if (!guardado.ok) return { ok: false, mensaje: guardado.mensaje };
    if (resultado.asignaciones.length > 0 || (soportes ?? []).some((s) => s.llave_documento)) {
      const { error: alVincular } = await cliente.rpc("soportes_vincular", { p_asignaciones: resultado.asignaciones });
      if (alVincular) guardado.guardado.avisos.push(`Los documentos se propusieron, pero no se pudo marcar en qué documento quedó cada soporte: ${mensajeDe(alVincular)}`);
    }
    return { ok: true, aplicadosPorRegla, propuestas: guardado.guardado.propuestas, excepciones: guardado.guardado.excepciones, esperan: resultado.esperan.length, avisos: guardado.guardado.avisos };
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : "No se pudieron procesar los soportes." };
  }
}

export function notasDeSoportes(r: ResultadoDeSoportes): string[] {
  const notas: string[] = [];
  if (r.aplicadosPorRegla > 0) notas.push(r.aplicadosPorRegla === 1 ? "1 soporte tomó el tratamiento de la regla de su proveedor." : `${r.aplicadosPorRegla} soportes tomaron el tratamiento de la regla de su proveedor.`);
  if (r.propuestas > 0) notas.push(r.propuestas === 1 ? "Los soportes de la semana dejaron 1 documento por revisar." : `Los soportes de la semana dejaron ${r.propuestas} documentos por revisar.`);
  if (r.esperan > 0) notas.push(r.esperan === 1 ? "1 soporte es de la semana en curso: sale cuando cierre el domingo." : `${r.esperan} soportes son de la semana en curso: salen cuando cierre el domingo.`);
  return notas;
}
