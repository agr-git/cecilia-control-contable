// R52 · Leer la bandeja limpia sin JavaScript (contrato de marcado de /bandeja): cada documento es una fila
// `li[data-doc="<id>"]`, cada grupo por regla `li[data-grupo="<clave>"]`, cada traspaso `li[data-traspaso="<id>"]` y
// cada módulo de «Necesita atención» `li[data-modulo="<m>"]`; el detalle va en un panel por dirección
// (`?panel=doc-<id>`, `?panel=grupo-<clave>`, `?panel=traspaso-<id>`, `?vista=atencion&panel=casos-<m>`), que el
// servidor pinta como `<dialog … open>`. Los recorridos leen el HTML con estas funciones.
import { visible } from "./_navegador";

const escapar = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// El HTML de la primera etiqueta `etiqueta` que trae `atributo` («data-doc="abc"», «data-distintos», «id="documento"»),
// con lo que tiene dentro, contando las etiquetas iguales anidadas. "" si no está.
export function elemento(html: string, etiqueta: string, atributo: string, desde = 0): string {
  const apertura = new RegExp(`<${etiqueta}\\b[^>]*\\s${escapar(atributo)}(?=[\\s>=/])[^>]*>`, "g");
  apertura.lastIndex = desde;
  const m = apertura.exec(html);
  if (!m) return "";
  const etiquetas = new RegExp(`<${etiqueta}\\b[^>]*>|</${etiqueta}>`, "g");
  etiquetas.lastIndex = m.index + m[0].length;
  let profundidad = 1;
  for (let t = etiquetas.exec(html); t; t = etiquetas.exec(html)) {
    profundidad += t[0].startsWith("</") ? -1 : 1;
    if (profundidad === 0) return html.slice(m.index, t.index + t[0].length);
  }
  return html.slice(m.index);
}

// Lo que se lee de ese elemento, en una línea.
export const textoDe = (html: string, etiqueta: string, atributo: string): string => visible(elemento(html, etiqueta, atributo)).trim();

// El título (el primer h2 o h3) de una sección (`section[<atributo>]`), en una línea: «Distintos 3 ?».
export function tituloDe(html: string, seccion: string): string {
  const dentro = elemento(html, "section", seccion);
  return visible(/<h[23]\b[\s\S]*?<\/h[23]>/.exec(dentro)?.[0] ?? "").trim();
}

// La fila de un documento (`li[data-doc="<id>"]`), en una línea.
export const filaDelDocumento = (html: string, id: string): string => textoDe(html, "li", `data-doc="${id}"`);

// Los ids de los documentos de una sección («data-distintos», «data-te-toca», «data-devueltos», «data-sin-confirmar»),
// en el orden de la página.
export function documentosDe(html: string, seccion: string): string[] {
  const dentro = elemento(html, "section", seccion);
  return [...dentro.matchAll(/<li\b[^>]*\sdata-doc="([^"]+)"/g)].map((m) => m[1] ?? "");
}

// Las claves de los grupos por regla (`li[data-grupo]`), en el orden de la página.
export const gruposDe = (html: string): string[] => [...html.matchAll(/<li\b[^>]*\sdata-grupo="([^"]+)"/g)].map((m) => m[1] ?? "");

// Los ids de los traspasos que el contador le devolvió a la auxiliar (`li[data-traspaso]`).
export const traspasosDe = (html: string): string[] => [...html.matchAll(/<li\b[^>]*\sdata-traspaso="([^"]+)"/g)].map((m) => m[1] ?? "");

// El panel que el servidor pintó abierto (`<dialog … open>`), en una línea. "" si no hay ninguno.
export function panelAbierto(html: string): string {
  const m = /<dialog\b[^>]*\sopen(?=[\s>=])[^>]*>/.exec(html);
  if (!m) return "";
  const id = /\sid="([^"]+)"/.exec(m[0])?.[1];
  return id ? textoDe(html, "dialog", `id="${id}"`) : visible(html.slice(m.index)).trim();
}

// Un panel fijo de la página (`dialog#<id>`, cerrado: va en el HTML), en una línea.
export const panelFijo = (html: string, id: string): string => textoDe(html, "dialog", `id="${id}"`);

// La dirección del panel de un documento.
export const panelDelDocumento = (id: string, vista?: string): string => `/bandeja?${vista ? `vista=${vista}&` : ""}panel=doc-${encodeURIComponent(id)}`;
