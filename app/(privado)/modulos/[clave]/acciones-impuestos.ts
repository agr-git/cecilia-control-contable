"use server";

// R41 · «Cargar el auxiliar» en Impuestos: el auxiliar por cuenta que exporta World Office (fuente de respaldo, D121
// [S]), de toda la empresa. La base decide quién (migración 147: quien revisa Impuestos de todas las sedes, con
// «cargar» o «aprobar»; nunca un colaborador). Queda «recibido» con su «Deshacer», como toda carga; Impuestos lo lee
// al calcular, como contexto, y toma el último que se cargó para cada mes de sus fechas.
import { redirect } from "next/navigation";
import { cargarFuente, TAMANO_MAXIMO } from "@/lib/fuentes";
import { sesion } from "@/lib/sesion";
import { VENTANA_EN_LA_BASE_S } from "@/nucleo/deshacer";

const campo = (f: FormData, nombre: string): string => {
  const v = f.get(nombre);
  return typeof v === "string" ? v.trim() : "";
};

export async function cargarAuxiliar(f: FormData): Promise<void> {
  const { cliente, perfil } = await sesion();
  const mes = campo(f, "mes");
  const archivo = f.get("archivo");
  const ir = (params: Record<string, string>): never => {
    const destino = new URL("/modulos/impuestos", "http://local");
    destino.searchParams.set("pestana", "fuentes");
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) destino.searchParams.set("mes", mes);
    for (const [k, v] of Object.entries(params)) destino.searchParams.set(k, v);
    redirect(`${destino.pathname}${destino.search}`);
  };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) ir({ error: "No se reconoció el mes. Vuelve a cargar la página y elige otra vez el archivo." });
  if (!(archivo instanceof File) || archivo.size === 0) ir({ error: "Elige el archivo del auxiliar por cuenta para cargarlo." });
  const elArchivo = archivo as File;
  if (elArchivo.size > TAMANO_MAXIMO) ir({ error: "El archivo es demasiado grande. Exporta de World Office solo las cuentas de retención y del impuesto al consumo del mes, en CSV, y cárgalo otra vez." });
  const carga = await cargarFuente(cliente, perfil, { sede_id: null, modulo: "impuestos", tipo: "auxiliar_cuenta", nombre: elArchivo.name, contenido: await elArchivo.text(), periodo: mes });
  if (!carga.ok) ir({ error: carga.mensaje.replace(/Auxiliar por cuenta de World Office es de toda la empresa: lo carga quien puede cargar en Impuestos en todas las sedes\./, "El auxiliar por cuenta es de toda la empresa: lo carga quien revisa Impuestos de todas las sedes, como el contador.") });
  if (carga.ok) {
    const hasta = new Date(Date.parse(carga.cargadaEn) + VENTANA_EN_LA_BASE_S * 1000).toISOString();
    ir({ aviso: `${elArchivo.name} quedó cargado.${carga.ocurrencia > 1 ? " Ojo: ese mismo archivo ya se había cargado antes." : ""} Oprime «Calcular con los archivos de Inventarios» para cruzarlo: el cruce toma el último auxiliar de cada mes.`, carga: carga.id, hasta });
  }
}
