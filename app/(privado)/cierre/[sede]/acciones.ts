"use server";

// R19 (S25): el contador cierra y reabre el mes de una sede desde su pantalla (/cierre/<sede>). Cerrar exige las 7
// partes listas (lib/cierre.ts, y la base lo vuelve a comprobar); reabrir exige un motivo y le deja el aviso a la dueña.
import { redirect } from "next/navigation";
import { cerrarSede, reabrirSede } from "@/lib/cierre";
import { sesion } from "@/lib/sesion";
import { mesLargo } from "@/nucleo/calendario";
import { hoy } from "@/nucleo/tiempo";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ES_MES = /^\d{4}-(0[1-9]|1[0-2])$/;

const campo = (formulario: FormData, nombre: string): string => {
  const valor = formulario.get(nombre);
  return typeof valor === "string" ? valor.trim() : "";
};

// Vuelve a la pantalla de la sede, en el mes del formulario, con lo que pasó.
function volver(sede: string, mes: string, mensajes: { aviso?: string; error?: string }): never {
  const destino = new URL(ES_UUID.test(sede) ? `/cierre/${sede}` : "/cierre", "http://local");
  if (ES_MES.test(mes)) destino.searchParams.set("mes", mes);
  if (mensajes.aviso) destino.searchParams.set("aviso", mensajes.aviso.slice(0, 500));
  if (mensajes.error) destino.searchParams.set("error", mensajes.error.slice(0, 500));
  redirect(`${destino.pathname}${destino.search}`);
}

async function datosDelFormulario(formulario: FormData, que: string) {
  const actual = await sesion();
  const sede = campo(formulario, "sede");
  const mes = campo(formulario, "mes");
  if (!ES_UUID.test(sede) || !ES_MES.test(mes)) volver(sede, mes, { error: `No se reconoció qué sede ${que}.` });
  if (actual.perfil.rol !== "contador") volver(sede, mes, { error: `El mes de la sede lo ${que === "cerrar" ? "cierra" : "reabre"} el contador.` });
  const { data } = await actual.cliente.from("sedes").select("nombre").eq("id", sede).maybeSingle();
  const nombre = typeof data?.nombre === "string" && data.nombre !== "" ? data.nombre : "la sede";
  return { cliente: actual.cliente, sede, mes, nombre };
}

export async function cerrarLaSede(formulario: FormData): Promise<void> {
  const { cliente, sede, mes, nombre } = await datosDelFormulario(formulario, "cerrar");
  const resultado = await cerrarSede(cliente, sede, mes, hoy());
  if (!resultado.ok) volver(sede, mes, { error: resultado.mensaje });
  volver(sede, mes, { aviso: `Cerraste ${mesLargo(mes)} de ${nombre}. Ya no acepta documentos. La dueña lo ve como «Cerró el mes» en su inicio.` });
}

export async function reabrirLaSede(formulario: FormData): Promise<void> {
  const { cliente, sede, mes, nombre } = await datosDelFormulario(formulario, "reabrir");
  const resultado = await reabrirSede(cliente, sede, mes, campo(formulario, "motivo"));
  if (!resultado.ok) volver(sede, mes, { error: resultado.mensaje });
  volver(sede, mes, { aviso: `Reabriste ${mesLargo(mes)} de ${nombre}. La dueña lo ve en su inicio con tu motivo, y quedó en la bitácora. Ciérrala otra vez cuando termines.` });
}
