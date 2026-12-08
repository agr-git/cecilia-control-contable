"use server";

// R42 · «Cargar al histórico» en Migración: una exportación del escritorio con el contrato de R23. La dueña o el contador
// (la base decide: migraciones 150 y 151). El movimiento se guarda por lotes; los saldos al corte y las partidas abiertas
// quedan como archivo (Egresos cruza las partidas). R43: los saldos iniciales de la nube van a su tabla, para el cuadre.
// Nada de esto va a World Office (D124).
import { redirect } from "next/navigation";
import { avisoDeCarga, cargarExportacion, esTipoDeExportacion, TAMANO_MAXIMO_EXPORTACION } from "@/lib/historico";
import { sesion } from "@/lib/sesion";

export async function cargarAlHistorico(f: FormData): Promise<void> {
  const { cliente, perfil } = await sesion();
  const tipo = String(f.get("tipo") ?? "");
  const archivo = f.get("archivo");
  const ir = (params: Record<string, string>): never => {
    const destino = new URLSearchParams(params);
    redirect(`/migracion?${destino.toString()}#historico`);
  };
  if (!esTipoDeExportacion(tipo)) ir({ error: "Elige qué archivo es: el movimiento, los saldos al corte, las partidas abiertas o los saldos iniciales de la nube." });
  if (!(archivo instanceof File) || archivo.size === 0) ir({ error: "Elige el archivo de la exportación para cargarlo." });
  const elArchivo = archivo as File;
  if (elArchivo.size > TAMANO_MAXIMO_EXPORTACION) ir({ error: "El archivo es demasiado grande: pasa de unos 20.000 renglones. Exporta del escritorio por años y cárgalos uno por uno." });
  const elTipo = tipo as Parameters<typeof avisoDeCarga>[1];
  const r = await cargarExportacion(cliente, perfil, { tipo: elTipo, nombre: elArchivo.name, contenido: await elArchivo.text() });
  if (!r.ok) ir({ error: r.mensaje });
  if (r.ok) ir({ aviso: avisoDeCarga(r, elTipo), ...(r.rechazados > 0 ? { rechazados: String(r.rechazados) } : {}) });
}
