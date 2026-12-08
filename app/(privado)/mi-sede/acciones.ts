"use server";
// R17 · Lo que hace el colaborador desde Mi sede (DR-18): mandar otra vez lo que le devolvieron, cuadrar uno o varios
// días de caja, responder una pregunta en un documento y reportar o responder una novedad de nómina. Cada acción corre
// con la sesión de quien la llama; la base decide si puede (traspasos, comentarios, caja_cuadrar, novedad_*). En la
// vista como otra persona, lib/sesion.ts devuelve antes de llegar aquí.
import { redirect } from "next/navigation";
import { quienAtiende } from "@/lib/mi-sede";
import { comentar } from "@/lib/comentarios";
import { sesion } from "@/lib/sesion";
import { completarSoporte } from "@/lib/soportes/servicio";
import { cuadrarCaja } from "@/lib/ventas";
import { leerNovedad } from "@/nucleo/mi-sede";
import { pesos } from "@/nucleo/palabras";
import type { DatosDelSoporte } from "@/nucleo/soportes/tipos";
import { hoy } from "@/nucleo/tiempo";
import { cargarFuente } from "@/lib/fuentes";
import { csvDelConteo, gruposDelConteo, mensajeDelConteoRechazado } from "@/nucleo/conteo";
import { VENTANA_EN_LA_BASE_S } from "@/nucleo/deshacer";
import { fechaLarga } from "@/nucleo/calendario";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/;

const campo = (formulario: FormData, nombre: string): string => {
  const valor = formulario.get(nombre);
  return typeof valor === "string" ? valor.trim() : "";
};
const sinRol = (nombre: string): string => nombre.replace(/\s*\([^)]*\)\s*$/, "");
const primerNombre = (nombre: string): string => sinRol(nombre).split(/\s+/)[0] ?? nombre;

const DE_LA_ACCION = ["aviso", "error", "foco"];
function volver(destino: string, mensajes: { aviso?: string; error?: string }, extra: Record<string, string> = {}, ancla = ""): never {
  const url = new URL(destino, "http://local");
  for (const nombre of DE_LA_ACCION) url.searchParams.delete(nombre);
  if (mensajes.aviso) url.searchParams.set("aviso", mensajes.aviso.slice(0, 500));
  if (mensajes.error) url.searchParams.set("error", mensajes.error.slice(0, 500));
  for (const [nombre, valor] of Object.entries(extra)) url.searchParams.set(nombre, valor);
  redirect(`${url.pathname}${url.search}${ancla}`);
}

// «45.000», «$ 45.000», «45000» o «45.000,50» → centavos enteros en texto; vacío si no se entiende. Sin punto flotante.
function centavosDe(entrada: string): string | null {
  const limpio = entrada.replace(/[$\s]/g, "");
  if (limpio === "") return "";
  const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(limpio);
  if (!m) return null;
  return String(BigInt((m[1] ?? "").replace(/\./g, "")) * 100n + BigInt((m[2] ?? "").padEnd(2, "0") || "0"));
}

// ---------------------------------------------------------------------------------------------------------------
// Lo devuelto: completar a quién y cuánto, y mandárselo otra vez a la auxiliar. El disparador de la base (106)
// resuelve el traspaso al salir el soporte de «por completar».
// ---------------------------------------------------------------------------------------------------------------

export async function mandarOtraVez(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(formulario, "soporte");
  const aqui = `/mi-sede/subir?devuelto=${id}`;
  if (!ES_UUID.test(id)) volver("/mi-sede", { error: "No se reconoció el recibo." });
  const valor = centavosDe(campo(formulario, "valor"));
  if (valor === null) volver(aqui, { error: "Escribe cuánto fue en pesos, por ejemplo 45.000." });
  const aQuien = campo(formulario, "proveedor_nombre").slice(0, 120);
  // Se completa sobre lo que ya tenía: lo que no se escribe aquí no se borra.
  const { data: actual } = await cliente.from("soportes").select("datos").eq("id", id).maybeSingle();
  if (!actual) volver("/mi-sede", { error: "No se encontró ese recibo. Puede que ya lo hayan revisado." });
  const datos: DatosDelSoporte = { ...((actual.datos ?? {}) as DatosDelSoporte), ...(aQuien ? { proveedor_nombre: aQuien } : {}), ...(valor ? { valor } : {}) };
  const hecho = await completarSoporte(cliente, { id, sede: null, datos, confirmados: [] });
  if (!hecho.ok) volver(aqui, { error: hecho.mensaje });
  const auxiliar = await quienAtiende(cliente, "auxiliar");
  volver("/mi-sede", { aviso: `Se lo mandaste otra vez a ${auxiliar ? primerNombre(auxiliar) : "la auxiliar"}. Si le falta algo, te lo vuelve a devolver aquí.` }, { foco: "te-falta" });
}

// R17 (hueco 2; la maqueta de Brayan, «Completar 2 soportes»): quien subió un soporte sin a quién ni cuánto lo
// completa mientras siga «por completar» (soporte_completar lo deja desde la migración 118). Lo que no se escribe aquí
// no se borra. Si no escribe nada, no cambia nada: la auxiliar lo completa.
export async function completarLoQueSubi(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(formulario, "soporte");
  const aqui = `/mi-sede/subir?completar=${id}`;
  if (!ES_UUID.test(id)) volver("/mi-sede", { error: "No se reconoció el soporte." });
  const valor = centavosDe(campo(formulario, "valor"));
  if (valor === null) volver(aqui, { error: "Escribe cuánto fue en pesos, por ejemplo 45.000." });
  const aQuien = campo(formulario, "proveedor_nombre").slice(0, 120);
  if (!aQuien && !valor) volver(aqui, { error: "Escribe a quién le pagaste o cuánto fue. Si no lo sabes, déjalo: la auxiliar lo completa." });
  const { data: actual } = await cliente.from("soportes").select("datos").eq("id", id).maybeSingle();
  if (!actual) volver("/mi-sede", { error: "No se encontró ese soporte. Puede que ya lo hayan revisado." });
  const datos: DatosDelSoporte = { ...((actual.datos ?? {}) as DatosDelSoporte), ...(aQuien ? { proveedor_nombre: aQuien } : {}), ...(valor ? { valor } : {}) };
  const hecho = await completarSoporte(cliente, { id, sede: null, datos, confirmados: [] });
  if (!hecho.ok) volver(aqui, { error: hecho.mensaje });
  const auxiliar = await quienAtiende(cliente, "auxiliar");
  volver("/mi-sede", { aviso: `Listo: ${auxiliar ? primerNombre(auxiliar) : "la auxiliar"} ya ve a quién y cuánto.` }, { foco: "te-falta" });
}

// ---------------------------------------------------------------------------------------------------------------
// La caja de uno o varios días: un campo por día («contado-AAAA-MM-DD»). Los vacíos se dejan para después.
// ---------------------------------------------------------------------------------------------------------------

export async function cuadrarDias(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const sede = campo(formulario, "sede");
  if (!ES_UUID.test(sede)) volver("/mi-sede/caja", { error: "No se reconoció la caja." });
  const dias: { fecha: string; contado: bigint }[] = [];
  for (const [nombre, valor] of formulario.entries()) {
    const fecha = /^contado-(\d{4}-\d{2}-\d{2})$/.exec(nombre)?.[1];
    if (!fecha || typeof valor !== "string" || valor.trim() === "") continue;
    const centavos = centavosDe(valor);
    if (centavos === null || centavos === "") volver("/mi-sede/caja", { error: `Escribe el efectivo del ${fecha} en pesos, por ejemplo 84.760.` });
    dias.push({ fecha, contado: BigInt(centavos) });
  }
  if (dias.length === 0) volver("/mi-sede/caja", { error: "Escribe lo que contaste de al menos un día." });
  const nota = campo(formulario, "nota").slice(0, 280);
  const hechos: string[] = [];
  let corrige = false;
  for (const d of dias.sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    if (!ES_FECHA.test(d.fecha)) continue;
    const hecho = await cuadrarCaja(cliente, sede, d.fecha, d.contado, nota);
    if (!hecho.ok) {
      const antes = hechos.length > 0 ? ` Sí quedaron ${hechos.length === 1 ? "1 día" : `${hechos.length} días`}.` : "";
      volver("/mi-sede/caja", { error: `${hecho.mensaje}${antes}` });
    }
    corrige ||= hecho.corrige;
    hechos.push(d.fecha);
  }
  // D95 (Alejo, 24/11/2026, opción B; reemplaza el conteo a ciegas de R6): vuelve a «Cuadrar la caja» con lo que
  // contó, y ahí ve si cuadra o cuánto falta o sobra (LoQueContaste). Si cuenta otra vez, la base marca el segundo.
  const uno = dias[0];
  const aviso = dias.length === 1 && uno
    ? `Listo: quedó la caja del ${uno.fecha} con ${pesos(uno.contado.toString())} contados.${corrige ? " Reemplaza el conteo anterior de ese día: la auxiliar ve los dos." : ""}`
    : `Listo: quedaron ${dias.length} días contados.${corrige ? " Los que ya tenían conteo quedan con el nuevo: la auxiliar ve los dos." : ""}`;
  volver("/mi-sede/caja", { aviso }, { contados: hechos.join(",") }, "#lo-que-contaste");
}

// ---------------------------------------------------------------------------------------------------------------
// Responder la pregunta en el mismo documento (N6): un comentario de quien la recibió la deja respondida.
// ---------------------------------------------------------------------------------------------------------------

export async function responderPregunta(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await sesion();
  const documento = campo(formulario, "documento");
  const comentario = campo(formulario, "comentario");
  const aqui = `/mi-sede/pregunta?documento=${documento}&comentario=${comentario}`;
  if (!ES_UUID.test(documento) || !ES_UUID.test(comentario)) volver("/mi-sede", { error: "No se reconoció la pregunta." });
  const hecho = await comentar(cliente, perfil, documento, campo(formulario, "texto"));
  if (!hecho.ok) volver(aqui, { error: hecho.mensaje });
  const de = campo(formulario, "de").slice(0, 80);
  volver(aqui, { aviso: `${de || "Quien preguntó"} ya ve tu respuesta.` }, { respondida: "1" });
}

// ---------------------------------------------------------------------------------------------------------------
// Novedades de nómina (N7, D87): qué pasó, a quién, qué día y cuánto. Sin montos ni diagnóstico.
// ---------------------------------------------------------------------------------------------------------------

export async function reportarNovedad(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const leida = leerNovedad({ empleado: campo(formulario, "empleado"), tipo: campo(formulario, "tipo"), fecha: campo(formulario, "fecha"), cuanto: campo(formulario, "cuanto"), jornada: campo(formulario, "jornada"), hoy: hoy() });
  if (!leida.ok) volver("/mi-sede/novedades", { error: leida.mensaje });
  const { error } = await cliente.rpc("novedad_reportar", { p_empleado: leida.empleado, p_tipo: leida.tipo, p_fecha: leida.fecha, p_minutos: leida.minutos, p_dias: leida.dias, p_nota: "", p_jornada: leida.jornada });
  if (error) {
    const propio = /^CC\d{3}$|42501/.test(error.code ?? "") && !/permission denied|row-level/i.test(error.message);
    volver("/mi-sede/novedades", { error: propio ? error.message : "No se pudo mandar la novedad. Vuelve a intentarlo en un momento." });
  }
  const contador = await quienAtiende(cliente, "contador");
  volver("/mi-sede/novedades", { aviso: contador ? `Le mandaste la novedad a ${sinRol(contador)}, el contador.` : "Le mandaste la novedad al contador." });
}

export async function responderNovedad(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(formulario, "novedad");
  if (!ES_UUID.test(id)) volver("/mi-sede/novedades", { error: "No se reconoció la novedad." });
  const { error } = await cliente.rpc("novedad_responder", { p_id: id, p_texto: campo(formulario, "respuesta").slice(0, 280) });
  if (error) {
    const propio = /^CC\d{3}$|42501/.test(error.code ?? "") && !/permission denied|row-level/i.test(error.message);
    volver("/mi-sede/novedades", { error: propio ? error.message : "No se pudo mandar la respuesta. Vuelve a intentarlo en un momento." }, {}, `#novedad-${id}`);
  }
  // R62: la pregunta ya no sube; la novedad queda en «Lo que reportaste», que se abre por su ancla (AbrirPorAncla).
  volver("/mi-sede/novedades", { aviso: "Le mandaste tu respuesta al contador." }, {}, "#reportadas");
}

// ---------------------------------------------------------------------------------------------------------------
// R34: el conteo de inventario del mes, desde el teléfono: materia prima, aseo y empaques. Se guarda como el archivo de
// conteo de la sede en Inventarios (el mismo que se subía), con la sesión de quien cuenta: la base decide si puede
// cargar en esa sede. Vuelve a Mi sede con «Deshacer» mientras nadie lo procese.
// ---------------------------------------------------------------------------------------------------------------

export async function guardarConteo(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await sesion();
  const aqui = "/mi-sede/conteo";
  const sede = campo(formulario, "sede");
  const fecha = campo(formulario, "fecha");
  if (!ES_UUID.test(sede) || sede !== perfil.sede_id) volver(aqui, { error: "No se reconoció tu sede." });
  if (!ES_FECHA.test(fecha) || fecha > hoy()) volver(aqui, { error: "Elige el día del conteo: hoy o un día anterior." });
  const { data: catalogo, error } = await cliente.from("catalogo_wo").select("tipo, codigo, nombre, datos").eq("tipo", "producto").order("codigo").limit(2000);
  if (error) volver(aqui, { error: "No se pudo leer la lista de productos. Nada se guardó: vuelve a intentarlo en un momento." });
  const valores: Record<string, string> = {};
  for (const [nombre, valor] of formulario.entries()) {
    const codigo = /^cantidad-(.{1,40})$/.exec(nombre)?.[1];
    if (codigo && typeof valor === "string") valores[codigo] = valor;
  }
  const armado = csvDelConteo(fecha, gruposDelConteo((catalogo ?? []).map((c) => ({ tipo: String(c.tipo), codigo: String(c.codigo), nombre: String(c.nombre), datos: c.datos }))), valores);
  if (!armado.ok) volver(aqui, { error: mensajeDelConteoRechazado(armado.errores) });
  const carga = await cargarFuente(cliente, perfil, { sede_id: sede, modulo: "inventarios", tipo: "conteo", nombre: `conteo-${fecha}.csv`, contenido: armado.csv, periodo: fecha.slice(0, 7) });
  if (!carga.ok) volver(aqui, { error: carga.mensaje });
  const hasta = new Date(Date.parse(carga.cargadaEn) + VENTANA_EN_LA_BASE_S * 1000).toISOString();
  volver("/mi-sede", {
    aviso: `Quedó guardado el conteo del ${fechaLarga(fecha)}: ${armado.contados} ${armado.contados === 1 ? "producto contado" : "productos contados"}${armado.sinContar > 0 ? ` y ${armado.sinContar} sin contar` : ""}. El contador lo compara en Inventarios.${carga.ocurrencia > 1 ? " Ojo: ese mismo conteo ya se había guardado antes." : ""}`,
  }, { carga: carga.id, hasta });
}
