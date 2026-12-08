"use server";

// R19 (DR-20, DR-21): el contador decide lo que la auxiliar le pasó sobre el recibo de una sede (lo que llegó distinto a
// lo facturado). Esa decisión no cambia el documento: cierra el caso con lo que decidió (traspaso_resolver, migración
// 106; la base exige que lo resuelva quien lo recibió). [S] Las dos salidas: dejar la compra como la causó World Office
// o pedirle la nota crédito al proveedor, que causa World Office cuando llegue (prohibición 10: la plataforma no crea
// compras ni notas de compra).
import { redirect } from "next/navigation";
import { sesion } from "@/lib/sesion";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const campo = (f: FormData, nombre: string): string => {
  const v = f.get(nombre);
  return typeof v === "string" ? v.trim() : "";
};

const DECISIONES_DEL_RECIBO = {
  aceptado_como_llego: "Lo dejaste como llegó: la compra queda como la causó World Office. Natalia lo ve resuelto.",
  pedir_nota_credito: "Decidiste pedirle la nota crédito al proveedor: World Office la causa cuando llegue; no usa documentos del cupo. Natalia lo ve resuelto.",
} as const;

export async function decidirReciboPasado(f: FormData): Promise<void> {
  const { cliente } = await sesion();
  const documento = campo(f, "documento");
  const traspaso = campo(f, "traspaso");
  const como = campo(f, "como");
  const volverA = ES_UUID.test(documento) ? `/documentos/${documento}` : "/inicio";
  if (!ES_UUID.test(traspaso) || !(como in DECISIONES_DEL_RECIBO)) redirect(`${volverA}?error=${encodeURIComponent("No se reconoció la decisión.")}`);
  const { error } = await cliente.rpc("traspaso_resolver", { p_traspaso: traspaso, p_como: como });
  if (error) redirect(`${volverA}?error=${encodeURIComponent(error.message && error.message.length < 300 ? error.message : "No se pudo guardar. Vuelve a intentarlo en un momento.")}`);
  redirect(`${volverA}?aviso=${encodeURIComponent(DECISIONES_DEL_RECIBO[como as keyof typeof DECISIONES_DEL_RECIBO])}`);
}
