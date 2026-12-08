// #67 · El asunto de un correo, como se muestra en la tarjeta del buzón. El de una factura electrónica sigue el anexo
// técnico de la DIAN («NIT;emisor;número;código del tipo;…»): se muestra «emisor · número» y el asunto tal cual queda
// aparte, en letra pequeña. Código 91: nota crédito. Lo demás, tal cual.
export function asuntoEnPantalla(asunto: string): { titulo: string; crudo: string | null } {
  const m = /^\s*\d{6,12}(?:-\d)?;([^;]+);([^;]+);(\d{2});/.exec(asunto);
  if (!m) return { titulo: asunto.trim() || "Sin asunto", crudo: null };
  const [, emisor = "", numero = "", codigo = ""] = m;
  return { titulo: `${emisor.trim()} · ${codigo === "91" ? "nota crédito " : ""}${numero.trim()}`, crudo: asunto };
}
