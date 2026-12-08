// R48 · El DOM de una página convertido en el árbol de nucleo/presupuesto-de-palabras.ts, para contarlo con la
// función pura. Corre dentro del navegador con `pagina.evaluate(arbolDelDom, { raiz, filas })`: no usa nada de fuera
// de sí misma (Playwright la manda como texto). display:none sale del estilo calculado, como en la maqueta.
import type { Nodo, NodoElemento } from "../nucleo/presupuesto-de-palabras";

/** Filas de lista en el producto: `data-fila` (los componentes de R48), filas de tabla y [role=row] sin encabezados. */
export const FILAS_DEL_PRODUCTO = "[data-fila], tbody > tr, [role='row']:not(:has([role='columnheader']))";
/** Filas de lista en la maqueta: los documentos de la bandeja y las personas de «Personas y accesos». */
export const FILAS_DE_LA_MAQUETA = "[data-fila], li.doc-f, li.a-pers";

export function arbolDelDom(o: { raiz: string; filas: string }): Nodo | null {
  const ATRIBUTOS = ["type", "role", "data-slot", "aria-label", "aria-pressed", "aria-expanded", "data-fila", "open", "hidden"];
  const convertir = (n: Node): Nodo | null => {
    if (n.nodeType === 3) return { tipo: "texto", texto: n.nodeValue ?? "" };
    if (n.nodeType !== 1) return null;
    const el = n as Element;
    const etiqueta = el.tagName.toLowerCase();
    const atributos: Record<string, string> = {};
    for (const a of ATRIBUTOS) if (el.hasAttribute(a)) atributos[a] = el.getAttribute(a) ?? "";
    const oculto = (el as HTMLElement).hidden === true || getComputedStyle(el).display === "none";
    const nodo: NodoElemento = { tipo: "elemento", etiqueta, oculto, clases: [...el.classList], atributos, hijos: [] };
    if (oculto || etiqueta === "svg" || etiqueta === "script" || etiqueta === "style") return nodo;
    if (el.matches(o.filas)) nodo.fila = true;
    if (etiqueta === "details") nodo.abierto = (el as HTMLDetailsElement).open;
    if (etiqueta === "select") {
      const s = el as HTMLSelectElement;
      nodo.valor = s.options[s.selectedIndex]?.text ?? "";
      return nodo;
    }
    if (etiqueta === "input" || etiqueta === "textarea") {
      nodo.valor = (el as HTMLInputElement).value ?? "";
      if (etiqueta === "input") nodo.atributos.type = (el as HTMLInputElement).type;
      return nodo;
    }
    for (const h of el.childNodes) {
      const c = convertir(h);
      if (c) nodo.hijos.push(c);
    }
    return nodo;
  };
  const raiz = document.querySelector(o.raiz);
  return raiz ? convertir(raiz) : null;
}
