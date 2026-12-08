"use server";

// R16 · «Autorizar las nóminas» desde «Te toca a ti» (DR-05, S6, D86): autoriza en lote las nóminas que el contador
// ya validó, con la ventana de deshacer de la base (decisión 0004), y vuelve al inicio con «Autorizaste N nóminas» y
// «Deshacer». La regla de dos pasos la sigue haciendo cumplir la base (ciclo_aprobar): una nómina sin validar, o
// validada por la misma persona, no se autoriza. Mientras corre la ventana nada sale hacia World Office.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirRol } from "@/lib/sesion";
import { aprobar, deshacerAprobacion } from "@/nucleo/ciclo";
import { VENTANA_EN_LA_BASE_S } from "@/nucleo/deshacer";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;

function alInicio(parametros: Record<string, string>): never {
  // El número junto a «Inicio» (la barra) también cambia.
  revalidatePath("/", "layout");
  const q = new URLSearchParams(parametros);
  redirect(`/panel${q.size > 0 ? `?${q.toString()}` : ""}`);
}

export async function autorizarNominas(formulario: FormData): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const pedidas = formulario.getAll("nomina").filter((v): v is string => typeof v === "string" && ES_UUID.test(v));
  if (pedidas.length === 0) alInicio({ error: "No se reconoció qué nómina autorizar." });
  // Solo nóminas validadas que siguen por revisar: lo que llegue en el formulario no basta.
  const { data } = await cliente.from("documentos").select("id").in("id", pedidas).eq("modulo", "nomina").eq("estado", "en_revision").not("validado_en", "is", null);
  const ids = (data ?? []).map((d) => String(d.id));
  if (ids.length === 0) alInicio({ error: "Esa nómina ya no espera tu autorización: alguien la autorizó o la devolvió." });
  const resultado = await aprobar(cliente, ids, { deshacerSegundos: VENTANA_EN_LA_BASE_S });
  const motivos = [...new Set(resultado.fallidos.map((f) => f.motivo))];
  const n = resultado.aprobados.length;
  alInicio({
    ...(n > 0 ? { aviso: `Autorizaste ${plural(n, "nómina", "nóminas")}.` } : {}),
    ...(motivos.length > 0 ? { error: `${plural(resultado.fallidos.length, "nómina no se autorizó", "nóminas no se autorizaron")}: ${motivos.join(" ")}` } : {}),
    ...(resultado.lote && resultado.hasta ? { deshacer: resultado.lote, hasta: resultado.hasta } : {}),
  });
}

export async function deshacerAutorizacion(formulario: FormData): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const lote = formulario.get("lote");
  if (typeof lote !== "string" || !ES_UUID.test(lote)) alInicio({ error: "No se reconoció qué deshacer." });
  const resultado = await deshacerAprobacion(cliente, lote);
  const n = resultado.revertidos.length;
  const motivos = [...new Set(resultado.fallidos.map((f) => f.motivo))];
  alInicio({
    ...(n > 0 ? { aviso: n === 1 ? "Se deshizo la autorización: la nómina volvió a esperar tu autorización." : `Se deshizo la autorización: las ${n} nóminas volvieron a esperar tu autorización.` } : {}),
    ...(motivos.length > 0 ? { error: motivos.join(" ") } : n === 0 ? { error: "No había nada que deshacer: esa autorización ya se había deshecho." } : {}),
  });
}
