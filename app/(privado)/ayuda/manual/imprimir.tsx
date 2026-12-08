"use client";
// R44 · «Imprimir o guardar como PDF»: abre el diálogo de impresión del navegador, que también guarda en PDF. La hoja
// de impresión (app/globals.css, @media print) deja un A4 sin la barra, la cima ni este botón.
// R62: en contorno, como la maqueta (la pantalla no tiene otra acción). Las partes del manual van plegadas en pantalla:
// la hoja de impresión las abre (`::details-content`) y, para los navegadores que no lo entienden (un iPhone con iOS
// anterior a 18.4), se abren también antes de imprimir y vuelven a como estaban después (`beforeprint`/`afterprint`,
// que cubren este botón, Ctrl+P y el menú del navegador).
import { useEffect } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Imprimir() {
  return (
    <Button type="button" variant="outline" onClick={() => window.print()} className="min-h-11 md:min-h-9 print:hidden">
      <Printer aria-hidden="true" />
      Imprimir o guardar como PDF
    </Button>
  );
}

export function AbrirAlImprimir() {
  useEffect(() => {
    let cerrados: HTMLDetailsElement[] = [];
    const antes = () => {
      cerrados = [...document.querySelectorAll<HTMLDetailsElement>(".manual details:not([data-capa]):not([open])")];
      for (const d of cerrados) d.open = true;
    };
    const despues = () => {
      for (const d of cerrados) d.open = false;
      cerrados = [];
    };
    window.addEventListener("beforeprint", antes);
    window.addEventListener("afterprint", despues);
    return () => {
      window.removeEventListener("beforeprint", antes);
      window.removeEventListener("afterprint", despues);
    };
  }, []);
  return null;
}
