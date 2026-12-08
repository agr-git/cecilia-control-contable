"use server";

// Agregar una vigencia a un parámetro. Solo el contador y la dueña; la base lo hace cumplir.
import { redirect } from "next/navigation";
import { agregarVigencia } from "@/lib/parametros";
import { exigirRol } from "@/lib/sesion";
import { fechaLarga } from "@/nucleo/calendario";
import { valorEnPantalla } from "@/nucleo/parametros";

const campo = (formulario: FormData, nombre: string): string => {
  const valor = formulario.get(nombre);
  return typeof valor === "string" ? valor.trim() : "";
};

function volver(mensajes: { aviso?: string; error?: string }): never {
  const parametros = new URLSearchParams();
  if (mensajes.aviso) parametros.set("aviso", mensajes.aviso.slice(0, 500));
  if (mensajes.error) parametros.set("error", mensajes.error.slice(0, 500));
  redirect(`/parametros?${parametros.toString()}`);
}

export async function agregarParametro(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await exigirRol("contador", "dueno");
  // Una clave escrita a mano (la tarifa de ICA de un municipio nuevo) manda sobre la de la lista.
  const clave = campo(formulario, "clave_nueva") || campo(formulario, "clave");
  const desde = campo(formulario, "vigente_desde");
  const resultado = await agregarVigencia(cliente, perfil, { clave, valor: campo(formulario, "valor"), vigente_desde: desde, fuente: campo(formulario, "fuente"), estado: campo(formulario, "estado") });
  if (!resultado.ok) volver({ error: resultado.mensaje });
  volver({ aviso: `${resultado.nombre}: ${valorEnPantalla(resultado.valor, resultado.unidad)} rige para los documentos fechados desde el ${fechaLarga(desde)}. Los documentos anteriores no cambian, y el valor anterior sigue en la lista. Quedó en la bitácora.` });
}
