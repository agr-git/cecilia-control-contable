"use client";

import { useEffect, useRef, useState } from "react";

// R15 · Una casilla que guarda al marcar (maqueta: «El cambio se guarda al marcar»). Con JavaScript, el formulario se
// envía al cambiar y el botón sobra; sin JavaScript, el botón sigue ahí.
export function CasillaQueGuarda({ id, children }: { id: string; children: React.ReactNode }) {
  const ancla = useRef<HTMLSpanElement>(null);
  const [directo, setDirecto] = useState(false);
  useEffect(() => {
    const forma = ancla.current?.closest("form");
    const casilla = document.getElementById(id);
    if (!forma || !(casilla instanceof HTMLInputElement)) return;
    setDirecto(true);
    const alCambiar = (): void => forma.requestSubmit();
    casilla.addEventListener("change", alCambiar);
    return () => casilla.removeEventListener("change", alCambiar);
  }, [id]);
  return (
    <span ref={ancla} className="contents">
      {directo ? null : children}
    </span>
  );
}
