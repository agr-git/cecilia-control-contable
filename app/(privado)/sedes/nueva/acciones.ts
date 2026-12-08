"use server";

// Abrir una sede. Solo la dueña; la base lo hace cumplir (función `sede_abrir`).
import { redirect } from "next/navigation";
import { exigirRol } from "@/lib/sesion";
import { abrirSede } from "@/lib/sedes";
import { CAMPOS_DEL_PASO_UNO, validarPasoUno } from "@/nucleo/sedes";

const campo = (formulario: FormData, nombre: string): string => {
  const valor = formulario.get(nombre);
  return typeof valor === "string" ? valor : "";
};

export async function abrirSedeNueva(formulario: FormData): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const resultado = await abrirSede(cliente, {
    nombre: campo(formulario, "nombre"), municipio: campo(formulario, "municipio"), codigo_municipio: campo(formulario, "codigo_municipio"),
    centro_costo_wo: campo(formulario, "centro_costo_wo"), bodega_wo: campo(formulario, "bodega_wo"),
    cuentas_bancarias: campo(formulario, "cuentas_bancarias"), datafonos: campo(formulario, "datafonos"), hereda_de: campo(formulario, "hereda_de"), origen_ventas: campo(formulario, "origen_ventas"),
    tiene_aviso: campo(formulario, "tiene_aviso"),
  });
  // R15: si la base dice que no, vuelve al paso 1 con lo escrito (sin las cuentas ni los datáfonos) y la razón; si falta
  // lo del paso 2, al paso 2.
  if (!resultado.ok) {
    const escrito = Object.fromEntries(CAMPOS_DEL_PASO_UNO.map((c) => [c, campo(formulario, c).slice(0, 80)]));
    const alPaso2 = validarPasoUno(escrito as Record<(typeof CAMPOS_DEL_PASO_UNO)[number], string>) === null && /hereda|ventas|aviso/i.test(resultado.mensaje);
    redirect(`/sedes/nueva?${new URLSearchParams({ ...escrito, ...(alPaso2 ? { paso: "2" } : {}), error: resultado.mensaje.slice(0, 500) }).toString()}`);
  }
  // En la dirección solo viajan la sede y dos conteos; lo demás lo lee la página de la base.
  redirect(`/sedes/nueva?${new URLSearchParams({ abierta: resultado.id, reglas: String(resultado.reglasCopiadas), generales: String(resultado.reglasGenerales) }).toString()}`);
}
