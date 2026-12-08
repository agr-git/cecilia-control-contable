"use server";
// R5 · Acciones de los soportes que no son factura electrónica: subir desde Mi sede (con «Deshacer»), completar,
// decidir el tratamiento y marcar hecho lo que se registra a mano en World Office. Cada una corre con la sesión de
// quien la llama; la base decide si puede (migración 99).
import { redirect } from "next/navigation";
import { lectorDeFotos } from "@/lib/modelo-empresa";
import { sesion } from "@/lib/sesion";
import { cargarSoporteDeSede, completarSoporte, decidirSoporte, marcarHechoAMano, retirarSoporte, type ImagenDeSoporte } from "@/lib/soportes/servicio";
import { VENTANA_EN_LA_BASE_S } from "@/nucleo/deshacer";
import { esTratamiento, NOMBRE_TRATAMIENTO, type DatosDelSoporte } from "@/nucleo/soportes/tipos";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIMES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const TAMANO_FOTO = 2_000_000; // bytes por foto, ya reducida en el navegador

const campo = (formulario: FormData, nombre: string): string => {
  const valor = formulario.get(nombre);
  return typeof valor === "string" ? valor.trim() : "";
};

const DE_LA_ACCION = ["aviso", "error", "soporte", "hasta", "foco"];
function volver(formulario: FormData, porDefecto: string, mensajes: { aviso?: string; error?: string }, extra: Record<string, string> = {}): never {
  const pedido = campo(formulario, "volver");
  const destino = new URL(/^\/[a-z]/.test(pedido) && !pedido.includes("//") ? pedido : porDefecto, "http://local");
  for (const nombre of DE_LA_ACCION) destino.searchParams.delete(nombre);
  if (mensajes.aviso) destino.searchParams.set("aviso", mensajes.aviso.slice(0, 500));
  if (mensajes.error) destino.searchParams.set("error", mensajes.error.slice(0, 500));
  for (const [nombre, valor] of Object.entries(extra)) destino.searchParams.set(nombre, valor);
  redirect(`${destino.pathname}${destino.search}`);
}

// «23.800», «$ 23.800», «23800» o «23.800,50» → centavos enteros en texto. Nunca pasa por punto flotante.
function centavosDe(entrada: string): string {
  const limpio = entrada.replace(/[$\s]/g, "");
  if (limpio === "") return "";
  const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(limpio);
  if (!m) return "";
  const pesos = (m[1] ?? "").replace(/\./g, "");
  const decimales = (m[2] ?? "").padEnd(2, "0");
  return String(BigInt(pesos) * 100n + BigInt(decimales || "0"));
}

// Los datos del formulario de un soporte, como los escribió la persona.
function datosDelFormulario(formulario: FormData): DatosDelSoporte {
  const elegido = campo(formulario, "proveedor");
  // «escrito»: el contador escribe nombre e identificación en su formulario. «nuevo»: la sede eligió «Otro».
  const aMano = elegido === "" || elegido === "nuevo" || elegido === "escrito";
  const [identificacion, ...nombre] = aMano ? ["", ""] : elegido.split("|");
  return {
    proveedor_identificacion: aMano ? campo(formulario, "proveedor_identificacion") : identificacion ?? "",
    proveedor_nombre: aMano ? campo(formulario, "proveedor_nombre") : nombre.join("|"),
    ...(elegido === "nuevo" && (campo(formulario, "proveedor_identificacion") || campo(formulario, "proveedor_nombre")) ? { proveedor_nuevo: true } : {}),
    fecha: campo(formulario, "fecha"),
    valor: centavosDe(campo(formulario, "valor")),
    concepto: campo(formulario, "concepto"),
    caja_menor: campo(formulario, "caja_menor") === "si",
    numero: campo(formulario, "numero"),
  };
}

export async function subirSoporte(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const sede = campo(formulario, "sede");
  const destino = "/mi-sede";
  if (!ES_UUID.test(sede)) volver(formulario, destino, { error: "Tu usuario no tiene una sede para cargar soportes." });
  const archivos = formulario.getAll("foto").filter((f): f is File => f instanceof File && f.size > 0);
  if (archivos.length === 0) volver(formulario, destino, { error: "Toma la foto del recibo o elige el archivo." }, { foco: "subir-soporte" });
  if (archivos.length > 3) volver(formulario, destino, { error: "Un soporte lleva hasta tres fotos." }, { foco: "subir-soporte" });
  const imagenes: ImagenDeSoporte[] = [];
  for (const archivo of archivos) {
    if (!MIMES.has(archivo.type)) volver(formulario, destino, { error: "Ese archivo no es una foto ni un PDF." }, { foco: "subir-soporte" });
    if (archivo.size > TAMANO_FOTO) volver(formulario, destino, { error: "La foto es demasiado grande. Tómala otra vez o elige una más liviana." }, { foco: "subir-soporte" });
    imagenes.push({ mime: archivo.type as ImagenDeSoporte["mime"], base64: Buffer.from(await archivo.arrayBuffer()).toString("base64") });
  }
  const hecho = await cargarSoporteDeSede(cliente, { sede, datos: datosDelFormulario(formulario), imagenes, modelo: await lectorDeFotos(cliente) });
  if (!hecho.ok) volver(formulario, destino, { error: hecho.mensaje }, { foco: "subir-soporte" });
  const hasta = new Date(Date.parse(hecho.cargadoEn) + VENTANA_EN_LA_BASE_S * 1000).toISOString();
  const que = hecho.estado === "por_decidir" ? "El contador decide cómo se registra." : hecho.estado === "es_factura" ? "Trae el código de la DIAN: es una factura electrónica, y el contador la busca en World Office." : "Al contador le faltan datos: los completa él.";
  volver(formulario, destino, { aviso: `Soporte recibido. ${que}${hecho.leidos > 0 ? ` La foto prellenó ${hecho.leidos === 1 ? "1 dato" : `${hecho.leidos} datos`}, marcados «Sugerido».` : ""}` }, { soporte: hecho.id, hasta, foco: "soporte-recibido" });
}

export async function retirarSoporteReciente(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(formulario, "soporte");
  if (!ES_UUID.test(id)) volver(formulario, "/mi-sede", { error: "No se reconoció el soporte." });
  const hecho = await retirarSoporte(cliente, id);
  if (!hecho.ok) volver(formulario, "/mi-sede", { error: hecho.mensaje });
  volver(formulario, "/mi-sede", { aviso: "Se retiró el soporte: no quedó cargado." }, { foco: "subir-soporte" });
}

export async function porQueYaNoSeRetiraElSoporte(id: string): Promise<string | null> {
  if (!ES_UUID.test(id)) return null;
  const { cliente } = await sesion();
  const { data } = await cliente.from("soportes").select("tratamiento").eq("id", id).maybeSingle();
  if (!data) return null;
  return data.tratamiento ? "Ya se revisó: el soporte no se retira. Si era otro, avísale al contador." : null;
}

const RUTA_DE_SOPORTES = "/modulos/compras?pestana=soportes";

export async function guardarDatosDelSoporte(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(formulario, "soporte");
  if (!ES_UUID.test(id)) volver(formulario, RUTA_DE_SOPORTES, { error: "No se reconoció el soporte." });
  const sede = campo(formulario, "sede_soporte");
  const hecho = await completarSoporte(cliente, { id, sede: ES_UUID.test(sede) ? sede : null, datos: datosDelFormulario(formulario), confirmados: formulario.getAll("confirmado").filter((v): v is string => typeof v === "string") });
  if (!hecho.ok) volver(formulario, RUTA_DE_SOPORTES, { error: hecho.mensaje }, { foco: `soporte-${id}` });
  const aviso = hecho.estado === "por_decidir" ? "Soporte completo: falta elegir cómo se registra." : hecho.estado === "es_factura" ? "Trae CUFE o el código QR de la DIAN: es factura electrónica, no un soporte. Búscala en el buzón y en las compras de World Office." : "Guardado. Todavía le faltan datos.";
  volver(formulario, RUTA_DE_SOPORTES, { aviso }, { foco: `soporte-${id}` });
}

// Elegir el tratamiento: primero se guardan los datos del formulario (así lo «Sugerido» queda confirmado por una
// persona) y luego se decide. La elección queda como regla del proveedor.
export async function decidirTratamiento(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(formulario, "soporte");
  const tratamiento = campo(formulario, "tratamiento");
  if (!ES_UUID.test(id)) volver(formulario, RUTA_DE_SOPORTES, { error: "No se reconoció el soporte." });
  if (!esTratamiento(tratamiento)) volver(formulario, RUTA_DE_SOPORTES, { error: "Elige uno de los cuatro tratamientos." }, { foco: `soporte-${id}` });
  if (campo(formulario, "con_datos") === "si") {
    const sede = campo(formulario, "sede_soporte");
    const guardado = await completarSoporte(cliente, { id, sede: ES_UUID.test(sede) ? sede : null, datos: datosDelFormulario(formulario), confirmados: ["proveedor_identificacion", "proveedor_nombre", "fecha", "valor", "concepto", "numero", "subtotal", "iva", "forma_pago", "caja_menor"] });
    if (!guardado.ok) volver(formulario, RUTA_DE_SOPORTES, { error: guardado.mensaje }, { foco: `soporte-${id}` });
  }
  const hecho = await decidirSoporte(cliente, { id, tratamiento, cuenta: campo(formulario, "cuenta"), noDeducible: campo(formulario, "no_deducible") === "si", origen: campo(formulario, "origen") === "regla" ? "regla" : "contador" });
  if (!hecho.ok) volver(formulario, RUTA_DE_SOPORTES, { error: hecho.mensaje }, { foco: `soporte-${id}` });
  const sigue: Record<string, string> = {
    documento_soporte: "Sale a World Office con los demás soportes del proveedor de la semana, cuando cierre el domingo y lo apruebes en «Por revisar».",
    nota_contabilidad: "Sale a World Office en la nota de la sede de la semana, cuando cierre el domingo y la apruebes en «Por revisar».",
    pedir_factura: "Queda en espera, con su recordatorio. Si la factura llega al buzón, se cierra sola.",
    a_mano: "Quedó la ficha para digitarlo en World Office. Márcalo hecho cuando lo registres.",
  };
  volver(formulario, RUTA_DE_SOPORTES, { aviso: `${NOMBRE_TRATAMIENTO[tratamiento]}. ${sigue[tratamiento]} Quedó como regla del proveedor para el próximo soporte.` }, { foco: `soporte-${id}` });
}

export async function marcarSoporteHecho(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(formulario, "soporte");
  if (!ES_UUID.test(id)) volver(formulario, RUTA_DE_SOPORTES, { error: "No se reconoció el soporte." });
  const hecho = await marcarHechoAMano(cliente, id);
  if (!hecho.ok) volver(formulario, RUTA_DE_SOPORTES, { error: hecho.mensaje }, { foco: `soporte-${id}` });
  volver(formulario, RUTA_DE_SOPORTES, { aviso: "Listo: quedó registrado a mano en World Office." });
}
