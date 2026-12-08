"use server";

// R27 · Editar una sede, dejarla de operar y volver a operarla (D116 [S]). Solo la dueña; la base lo hace cumplir
// (migración 131). Las acciones leen el formulario y deciden a dónde volver; la lógica está en lib/sedes.ts.
import { redirect } from "next/navigation";
import { exigirRol } from "@/lib/sesion";
import { dejarDeOperar, editarSede, volverAOperar } from "@/lib/sedes";
import { fechaLarga } from "@/nucleo/calendario";
import { hoy } from "@/nucleo/tiempo";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const campo = (f: FormData, nombre: string): string => {
  const v = f.get(nombre);
  return typeof v === "string" ? v : "";
};

function aLaSede(id: string, parametros: Record<string, string> = {}): never {
  const q = new URLSearchParams(parametros).toString();
  redirect(`/sedes/${id}${q ? `?${q}` : ""}`);
}

export async function guardarSede(formulario: FormData): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const sede = campo(formulario, "sede");
  if (!ES_UUID.test(sede)) redirect("/sedes");
  // El mes llega como AAAA-MM (campo de mes): cuenta desde su primer día.
  const mes = campo(formulario, "desde");
  const datos = {
    nombre: campo(formulario, "nombre"),
    tiene_aviso: campo(formulario, "tiene_aviso") === "si",
    municipio: campo(formulario, "municipio"),
    codigo_municipio: campo(formulario, "codigo_municipio"),
    desde: /^\d{4}-\d{2}$/.test(mes) ? `${mes}-01` : mes,
  };
  const r = await editarSede(cliente, sede, datos);
  if (!r.ok) aLaSede(sede, { cambiar: "datos", error: r.mensaje, nombre: datos.nombre, municipio: datos.municipio, codigo_municipio: datos.codigo_municipio, desde: mes, aviso_calle: datos.tiene_aviso ? "si" : "no" });
  aLaSede(sede, { aviso: `Guardaste los datos de ${r.nombre}.` });
}

export async function confirmarDejarDeOperar(formulario: FormData): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const sede = campo(formulario, "sede");
  const desde = campo(formulario, "desde");
  if (!ES_UUID.test(sede)) redirect("/sedes");
  const r = await dejarDeOperar(cliente, sede, desde);
  if (!r.ok) aLaSede(sede, { cambiar: "operar", desde, error: r.mensaje });
  aLaSede(sede, {
    aviso: r.desde > hoy() ? `Deja de operar el ${fechaLarga(r.desde)}. Si cambias de idea, usa «Volver a operar».` : `No opera desde el ${fechaLarga(r.desde)}. Si fue un error, usa «Volver a operar».`,
  });
}

export async function confirmarVolverAOperar(formulario: FormData): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const sede = campo(formulario, "sede");
  if (!ES_UUID.test(sede)) redirect("/sedes");
  const r = await volverAOperar(cliente, sede);
  if (!r.ok) aLaSede(sede, { error: r.mensaje });
  aLaSede(sede, { aviso: "La sede opera otra vez: acepta documentos y su gente vuelve a tener su acceso." });
}
