"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";

// R60 · Filtros que filtran al elegir (la bitácora; maqueta 91-pestanas.js, «Dos listas que filtran al elegir»). Va
// dentro de un formulario GET y envuelve su botón de enviar. Con JavaScript, elegir en cualquiera de sus listas lleva a
// la misma pantalla con lo elegido en la dirección (sin recargar) y el botón sobra; sin JavaScript, el botón sigue ahí.
// Los valores vacíos («Todas», «Todo») no van en la dirección. Espera 350 ms antes de ir: con el teclado, las flechas
// sobre una lista cerrada disparan «change» en cada tecla, y la pantalla no debe cambiar mientras se recorren las
// opciones (WCAG 3.2.2). Mientras va, el formulario queda con aria-busy.
export function EnvioAlCambiar({ children }: { children: ReactNode }) {
  const ancla = useRef<HTMLSpanElement>(null);
  const [directo, setDirecto] = useState(false);
  const router = useRouter();
  const [yendo, empezar] = useTransition();
  useEffect(() => {
    const forma = ancla.current?.closest("form");
    if (!forma) return;
    if (yendo) forma.setAttribute("aria-busy", "true");
    else forma.removeAttribute("aria-busy");
  }, [yendo]);
  useEffect(() => {
    const forma = ancla.current?.closest("form");
    if (!forma) return;
    setDirecto(true);
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const ir = (): void => {
      const q = new URLSearchParams();
      for (const [nombre, valor] of new FormData(forma)) if (typeof valor === "string" && valor !== "") q.append(nombre, valor);
      const destino = new URL(forma.action || window.location.href, window.location.href);
      empezar(() => router.push(`${destino.pathname}${q.size > 0 ? `?${q.toString()}` : ""}`, { scroll: false }));
    };
    const alCambiar = (e: Event): void => {
      if (!(e.target instanceof HTMLSelectElement)) return;
      clearTimeout(reloj);
      reloj = setTimeout(ir, 350);
    };
    forma.addEventListener("change", alCambiar);
    return () => {
      clearTimeout(reloj);
      forma.removeEventListener("change", alCambiar);
    };
  }, [router]);
  return (
    <span ref={ancla} className="contents">
      {directo ? null : children}
    </span>
  );
}
