"use client";

import { useEffect, useState } from "react";
import { resumenDelGrupo } from "@/nucleo/conteo";

// R61 · El conteo de Mi sede, en tres grupos plegables (<details> nativos; los campos de un grupo cerrado se envían
// igual). Dos ayudas con JavaScript; sin él, el formulario funciona igual:
// · la cabecera de cada grupo dice cuántos faltan por contar, y cambia al escribir (también al volver un borrador);
// · si un campo de un grupo cerrado no es válido, el navegador no puede señalarlo y no envía: se abre ese grupo.

export function CuentaDelGrupo({ grupo, total }: { grupo: string; total: number }) {
  const [faltan, setFaltan] = useState(total);
  useEffect(() => {
    const d = document.getElementById(grupo);
    const forma = d?.closest("form");
    if (!d || !forma) return;
    const contar = (): void => setFaltan([...d.querySelectorAll<HTMLInputElement>('input[name^="cantidad-"]')].filter((c) => c.value.trim() === "").length);
    contar();
    // El borrador del conteo llena los campos sin «input»: se cuenta otra vez un momento después.
    const vuelta = window.setTimeout(contar, 0);
    const alVaciar = (): void => void window.setTimeout(contar, 0);
    forma.addEventListener("input", contar);
    forma.addEventListener("reset", alVaciar);
    return () => {
      window.clearTimeout(vuelta);
      forma.removeEventListener("input", contar);
      forma.removeEventListener("reset", alVaciar);
    };
  }, [grupo]);
  return <span>{resumenDelGrupo(total, faltan)}</span>;
}

export function AbrirGrupoConError({ formulario }: { formulario: string }) {
  useEffect(() => {
    const forma = document.getElementById(formulario);
    if (!(forma instanceof HTMLFormElement)) return;
    const alFallar = (e: Event): void => {
      const grupo = e.target instanceof Element ? e.target.closest("details") : null;
      if (grupo && !grupo.open) grupo.open = true;
    };
    // «invalid» no sube: se escucha en la captura.
    forma.addEventListener("invalid", alFallar, true);
    return () => forma.removeEventListener("invalid", alFallar, true);
  }, [formulario]);
  return null;
}
