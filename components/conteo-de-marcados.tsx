"use client";

import { useEffect, useState } from "react";

// Cuántos documentos están marcados en el formulario de la bandeja. Sin JavaScript queda el texto del servidor.
export function ConteoDeMarcados({ formulario }: { formulario: string }) {
  const [marcados, setMarcados] = useState<number | null>(null);
  useEffect(() => {
    const forma = document.getElementById(formulario);
    if (!(forma instanceof HTMLFormElement)) return;
    const contar = (): void => setMarcados(forma.querySelectorAll('input[type="checkbox"][name="doc"]:checked').length);
    contar();
    forma.addEventListener("change", contar);
    return () => forma.removeEventListener("change", contar);
  }, [formulario]);
  if (marcados === null) return <span className="text-sm text-muted-foreground">Marca los que quieras aprobar</span>;
  return (
    <span role="status" className="cifra text-sm text-muted-foreground">
      {marcados === 0 ? "Ninguno marcado" : marcados === 1 ? "1 marcado" : `${marcados} marcados`}
    </span>
  );
}
