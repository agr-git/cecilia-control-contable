"use server";

// R19 (N7, D87): el contador decide cada novedad de nómina que reportó una sede: «Incluir» (entra a la liquidación como
// si viniera en el archivo de novedades), «Descartar» o «Preguntarle a la sede». La base decide si puede
// (novedad_revisar y novedad_preguntar, migración 107: dueña o contador con el permiso de nómina, no en vista).
import { redirect } from "next/navigation";
import { cargarFuente, TAMANO_MAXIMO } from "@/lib/fuentes";
import { sesion } from "@/lib/sesion";
import { PLANILLA_PILA } from "@/motores/nomina/pila";
import { VENTANA_EN_LA_BASE_S } from "@/nucleo/deshacer";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const campo = (f: FormData, nombre: string): string => {
  const v = f.get(nombre);
  return typeof v === "string" ? v.trim() : "";
};

function volver(f: FormData, mensajes: { aviso?: string; error?: string }): never {
  const pedido = campo(f, "volver");
  const destino = new URL(/^\/modulos\/nomina/.test(pedido) && !pedido.includes("//") ? pedido : "/modulos/nomina", "http://local");
  destino.searchParams.delete("aviso");
  destino.searchParams.delete("error");
  if (mensajes.aviso) destino.searchParams.set("aviso", mensajes.aviso);
  if (mensajes.error) destino.searchParams.set("error", mensajes.error);
  redirect(`${destino.pathname}${destino.search}#novedades`);
}

const mensajeDe = (error: { message?: string } | null): string => (error?.message && error.message.length < 300 ? error.message : "No se pudo guardar. Vuelve a intentarlo en un momento.");

async function revisar(f: FormData, estado: "incluida" | "descartada", aviso: string): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(f, "novedad");
  if (!ES_UUID.test(id)) volver(f, { error: "No se reconoció la novedad." });
  const { error } = await cliente.rpc("novedad_revisar", { p_id: id, p_estado: estado });
  if (error) volver(f, { error: mensajeDe(error) });
  volver(f, { aviso });
}

export async function incluirNovedad(f: FormData): Promise<void> {
  await revisar(f, "incluida", "Incluiste la novedad: entra a la liquidación de su sede como si viniera en el archivo de novedades, la próxima vez que proceses Nómina.");
}

export async function descartarNovedad(f: FormData): Promise<void> {
  await revisar(f, "descartada", "Descartaste la novedad: no entra a la liquidación. La sede la ve como descartada.");
}

export async function preguntarPorNovedad(f: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(f, "novedad");
  const texto = campo(f, "pregunta");
  if (!ES_UUID.test(id)) volver(f, { error: "No se reconoció la novedad." });
  if (texto.length < 3) volver(f, { error: "Escribe la pregunta para la sede." });
  const { error } = await cliente.rpc("novedad_preguntar", { p_id: id, p_texto: texto.slice(0, 280) });
  if (error) volver(f, { error: mensajeDe(error) });
  volver(f, { aviso: "Le preguntaste a la sede: le aparece en Mi sede, en «Te falta hoy». Cuando responda, vuelve a tu inicio." });
}

// R39 · «Cargar la planilla» de una sede en «Seguridad social»: la planilla PILA del mes que se está mirando. La base
// decide quién (migración 144: la dueña o el contador, con la nómina de la sede). Queda «recibido, sin procesar» con
// su «Deshacer», como toda carga; el cruce sale al leer, sin procesar.
export async function cargarPlanilla(f: FormData): Promise<void> {
  const { cliente, perfil } = await sesion();
  const sede = campo(f, "sede");
  const mes = campo(f, "mes");
  const archivo = f.get("archivo");
  const ir = (params: Record<string, string>): never => {
    const destino = new URL("/modulos/nomina", "http://local");
    destino.searchParams.set("pestana", "fuentes");
    destino.searchParams.set("de", "planilla"); // page.tsx muestra el aviso arriba de la Nómina del contador
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) destino.searchParams.set("mes", mes);
    for (const [k, v] of Object.entries(params)) destino.searchParams.set(k, v);
    // Sin ancla: el aviso y «Deshacer» van arriba de la Nómina del contador (page.tsx).
    redirect(`${destino.pathname}${destino.search}`);
  };
  if (!ES_UUID.test(sede) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) ir({ error: "No se reconoció la sede o el mes de la planilla. Vuelve a cargar la página y elige otra vez el archivo." });
  if (!(archivo instanceof File) || archivo.size === 0) ir({ error: "Elige el archivo de la planilla para cargarlo." });
  const elArchivo = archivo as File;
  if (elArchivo.size > TAMANO_MAXIMO) ir({ error: "El archivo es demasiado grande para una planilla. Revisa que sea la planilla del mes en CSV y cárgala otra vez." });
  const carga = await cargarFuente(cliente, perfil, { sede_id: sede, modulo: "nomina", tipo: PLANILLA_PILA, nombre: elArchivo.name, contenido: await elArchivo.text(), periodo: mes });
  if (!carga.ok) ir({ error: carga.mensaje.replace("Revisa que tengas permiso de cargar en esta sede y este módulo.", "La planilla la cargan la dueña o el contador, con la nómina de la sede. Si te falta ese permiso, pídeselo a la dueña.") });
  if (carga.ok) {
    const hasta = new Date(Date.parse(carga.cargadaEn) + VENTANA_EN_LA_BASE_S * 1000).toISOString();
    ir({ aviso: `${elArchivo.name} quedó cargada: el cruce con la nómina está más abajo, en «Seguridad social».${carga.ocurrencia > 1 ? " Ojo: ese mismo archivo ya se había cargado antes." : ""}`, carga: carga.id, hasta });
  }
}
