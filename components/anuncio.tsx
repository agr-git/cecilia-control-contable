"use client";

import { useEffect, useState } from "react";

// Región cortés para lectores de pantalla. Llega vacía en el primer render y recibe el texto después de montar,
// para que el lector lo anuncie como algo que acaba de pasar (WIG: «aria-live="polite"» para avisos). El texto
// visible del aviso va aparte, en el HTML del servidor.
export function Anuncio({ texto }: { texto: string }) {
  const [dicho, setDicho] = useState("");
  useEffect(() => {
    const espera = window.setTimeout(() => setDicho(texto), 150);
    return () => window.clearTimeout(espera);
  }, [texto]);
  return (
    <div aria-live="polite" role="status" className="sr-only">
      {dicho}
    </div>
  );
}
