"use server";

// R20 (DR-21): los traspasos entre personas, desde la pantalla de quien los manda. La base decide quién puede y a
// quién va (traspaso_devolver_a_la_sede, traspaso_pasar_al_contador, traspaso_devolver_a_la_auxiliar y
// traspaso_retirar, migración 106; nomina_devolver, 107; la pregunta con destinatario, comentarios_escribir, 106) y
// escribe la bitácora con quién, qué y a quién. Aquí solo se lee el formulario y se vuelve a la pantalla con un aviso.
// Ninguna de estas acciones cambia el estado del documento ni pasa por el tope: un traspaso es una marca aparte.
import { redirect } from "next/navigation";
import { sesion } from "@/lib/sesion";
import { LARGO_MAXIMO_DE_COMENTARIO } from "@/lib/comentarios";
import { leerDevolucion, leerNotaDeTraspaso } from "@/nucleo/traspasos";
import { volverSeguro } from "@/nucleo/volver";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OBJETOS = new Set(["documento", "soporte", "recibo"]);
const campo = (f: FormData, nombre: string): string => {
  const v = f.get(nombre);
  return typeof v === "string" ? v.trim() : "";
};
const con = (ruta: string, clave: string, valor: string): string => `${ruta}${ruta.includes("?") ? "&" : "?"}${clave}=${encodeURIComponent(valor)}`;
// El mensaje de la base solo si es una frase suya (los códigos que escriben las funciones de 106 y 107); si no, uno
// general: nada técnico en pantalla.
const CODIGOS_CON_FRASE = new Set(["CC003", "CC005", "CC008", "CC019", "CC020", "42501", "22023"]);
const mensajeDe = (error: { message?: string; code?: string } | null): string =>
  error?.code && CODIGOS_CON_FRASE.has(error.code) && error.message && error.message.length < 200 ? error.message : "No se pudo guardar. Vuelve a intentarlo en un momento.";
const sinAncla = (ruta: string): string => ruta.split("#")[0] ?? ruta;

function destino(f: FormData, porOmision: string): string {
  return sinAncla(volverSeguro(campo(f, "volver")) ?? porOmision);
}

// Auxiliar o contador → la sede, a quien lo subió o lo confirmó, con un motivo de la lista. 5 s para deshacer.
export async function devolverALaSede(f: FormData): Promise<void> {
  const { cliente } = await sesion();
  const objeto = campo(f, "objeto");
  const id = campo(f, "id");
  const volver = destino(f, objeto === "documento" && ES_UUID.test(id) ? `/documentos/${id}` : "/de-las-sedes");
  if (!OBJETOS.has(objeto) || !ES_UUID.test(id)) redirect(con(volver, "error", "No se reconoció qué devolver."));
  const leido = leerDevolucion({ motivo: campo(f, "motivo"), nota: campo(f, "nota") });
  if (!leido.ok) redirect(con(volver, "error", leido.mensaje));
  const { data, error } = await cliente.rpc("traspaso_devolver_a_la_sede", { p_objeto: objeto, p_id: id, p_motivo: leido.motivo, p_nota: leido.nota });
  if (error || typeof data !== "string") redirect(con(volver, "error", mensajeDe(error)));
  redirect(con(volver, "devuelto", data));
}

// Quien lo devolvió o lo pasó lo retira mientras siga abierto (traspaso_retirar): no le llega a nadie.
export async function deshacerTraspaso(f: FormData): Promise<void> {
  const { cliente } = await sesion();
  const traspaso = campo(f, "traspaso");
  const volver = destino(f, "/tu-dia");
  if (!ES_UUID.test(traspaso)) redirect(con(volver, "error", "No se reconoció qué deshacer."));
  const { error } = await cliente.rpc("traspaso_retirar", { p_traspaso: traspaso });
  if (error) redirect(con(volver, "error", error.code === "CC020" ? "Ya no se puede deshacer: la otra persona ya lo atendió." : mensajeDe(error)));
  redirect(con(volver, "aviso", "Deshecho: no le llegó a nadie y sigue contigo."));
}

// Auxiliar → contador, con una nota.
export async function pasarAlContador(f: FormData): Promise<void> {
  const { cliente } = await sesion();
  const objeto = campo(f, "objeto");
  const id = campo(f, "id");
  const volver = destino(f, objeto === "documento" && ES_UUID.test(id) ? `/documentos/${id}` : "/de-las-sedes");
  if (!OBJETOS.has(objeto) || !ES_UUID.test(id)) redirect(con(volver, "error", "No se reconoció qué pasar."));
  const nota = leerNotaDeTraspaso(campo(f, "nota"));
  if (!nota.ok) redirect(con(volver, "error", nota.mensaje));
  const { data, error } = await cliente.rpc("traspaso_pasar_al_contador", { p_objeto: objeto, p_id: id, p_nota: nota.nota });
  if (error || typeof data !== "string") redirect(con(volver, "error", mensajeDe(error)));
  redirect(con(volver, "pasado", data));
}

// Contador → la auxiliar que se lo pasó, con una nota.
export async function devolverALaAuxiliar(f: FormData): Promise<void> {
  const { cliente } = await sesion();
  const traspaso = campo(f, "traspaso");
  const volver = destino(f, "/inicio");
  if (!ES_UUID.test(traspaso)) redirect(con(volver, "error", "No se reconoció el caso."));
  const nota = leerNotaDeTraspaso(campo(f, "nota"));
  if (!nota.ok) redirect(con(volver, "error", nota.mensaje));
  const { data, error } = await cliente.rpc("traspaso_devolver_a_la_auxiliar", { p_traspaso: traspaso, p_nota: nota.nota });
  if (error || typeof data !== "string") redirect(con(volver, "error", mensajeDe(error)));
  redirect(con(volver, "devuelto", data));
}

// Dueña → contador: la nómina validada vuelve sin validar, con su motivo (N8, D88).
export async function devolverNomina(f: FormData): Promise<void> {
  const { cliente } = await sesion();
  const documento = campo(f, "documento");
  const volver = destino(f, ES_UUID.test(documento) ? `/documentos/${documento}` : "/inicio");
  if (!ES_UUID.test(documento)) redirect(con(volver, "error", "No se reconoció la nómina."));
  const motivo = leerNotaDeTraspaso(campo(f, "motivo"), 5);
  if (!motivo.ok) redirect(con(volver, "error", "Escribe el motivo para el contador (al menos cinco letras)."));
  const { error } = await cliente.rpc("nomina_devolver", { p_documento: documento, p_motivo: motivo.nota });
  if (error) redirect(con(volver, "error", mensajeDe(error)));
  redirect(con(volver, "aviso", "Se la devolviste al contador con tu motivo. Vuelve a ti cuando la valide otra vez."));
}

// Auxiliar o contador → la persona de la sede que lo subió: una pregunta en el mismo documento (N6). Ella la ve en
// «Te falta hoy» y responde ahí. La base comprueba que esa persona pueda ver el documento.
export async function preguntarALaSede(f: FormData): Promise<void> {
  const { cliente, perfil } = await sesion();
  const documento = campo(f, "documento");
  const para = campo(f, "para");
  const volver = destino(f, ES_UUID.test(documento) ? `/documentos/${documento}` : "/tu-dia");
  if (!ES_UUID.test(documento) || !ES_UUID.test(para)) redirect(con(volver, "error", "No se reconoció a quién preguntarle."));
  const texto = campo(f, "texto");
  if (texto.length < 3) redirect(con(volver, "error", "Escribe la pregunta."));
  if (texto.length > LARGO_MAXIMO_DE_COMENTARIO) redirect(con(volver, "error", "La pregunta es demasiado larga: máximo dos mil letras."));
  const { error } = await cliente.from("comentarios").insert({ empresa_id: perfil.empresa_id, documento_id: documento, autor: perfil.id, para, texto });
  if (error) redirect(con(volver, "error", error.code === "42501" ? "No se pudo mandar la pregunta: esa persona no ve este documento." : "No se pudo mandar la pregunta. Vuelve a intentarlo en un momento."));
  const { data: nombre } = await cliente.rpc("nombre_en_la_empresa", { p_perfil: para });
  await cliente.from("bitacora").insert({ empresa_id: perfil.empresa_id, quien: perfil.id, accion: "documento.preguntar", entidad: "documentos", entidad_id: documento, detalle: { para: typeof nombre === "string" ? nombre : "" } });
  redirect(con(volver, "aviso", `Le preguntaste a ${typeof nombre === "string" && nombre ? nombre : "la sede"}. Lo ve en «Te falta hoy» y responde aquí mismo.`));
}

// La auxiliar da por atendido lo que el contador le devolvió (traspaso_resolver: solo quien lo recibió). Aprobar o
// descartar el documento también lo cierra (disparador de la 106).
export async function atenderTraspaso(f: FormData): Promise<void> {
  const { cliente } = await sesion();
  const traspaso = campo(f, "traspaso");
  const volver = destino(f, "/bandeja");
  if (!ES_UUID.test(traspaso)) redirect(con(volver, "error", "No se reconoció el caso."));
  const { error } = await cliente.rpc("traspaso_resolver", { p_traspaso: traspaso, p_como: "atendido" });
  if (error) redirect(con(volver, "error", mensajeDe(error)));
  redirect(con(volver, "aviso", "Listo: quedó atendido y sale de tu bandeja."));
}
