// R10: los textos de la historia anterior a la decisión 0005 («World Office causa; la plataforma controla») que no
// deben quedar en ninguna pantalla del recorrido (tasks/r10-recorrido-y-demo.md, «Restos de la historia anterior»).
// Una frase que los niega («ya no carga el XML», «no propone los gastos bancarios») no cuenta: esa es la historia
// nueva contada contra la vieja.
export const RESTOS_DE_LA_HISTORIA_ANTERIOR: readonly { cual: string; patron: RegExp }[] = [
  { cual: "carga el XML de la factura", patron: /\b(carg[aeu]\w*|sub[eai]\w*)\s+(el|los|un|tu|su)\s+(archivo\s+)?XML\b/i },
  { cual: "XML de la factura que sube la sede", patron: /\bXML de la factura\b/i },
  { cual: "gasto bancario propuesto", patron: /\bgastos? bancarios? propuestos?\b|\bpropone\w*\s+(el|los|un)\s+gastos? bancarios?\b/i },
  { cual: "extracto atrasado", patron: /\bextracto( bancario)? atrasado\b|\batrasad[ao]s? por (el|su) extracto\b|\bcargar el extracto\b/i },
  { cual: "el modelo sugirió", patron: /\bel modelo (de lenguaje )?sugiri[oó]/i },
  { cual: "planeación en el cierre", patron: /\bplaneaci[oó]n de compras\s+(es parte|cuenta para|entra en|hace parte)\b/i },
];

const NEGACION = /\b(no|ya no|nunca|nadie|ni|sin)\b[^.;:]{0,30}$/i;

// Devuelve cada resto hallado en el texto, con un pedazo de contexto. Lo que va negado justo antes no cuenta.
export function restosEn(texto: string): string[] {
  const hallados: string[] = [];
  for (const { cual, patron } of RESTOS_DE_LA_HISTORIA_ANTERIOR) {
    const global = new RegExp(patron.source, patron.flags.includes("g") ? patron.flags : `${patron.flags}g`);
    for (const m of texto.matchAll(global)) {
      const inicio = m.index ?? 0;
      const antes = texto.slice(Math.max(0, inicio - 40), inicio);
      if (NEGACION.test(antes)) continue;
      hallados.push(`${cual}: «…${texto.slice(Math.max(0, inicio - 30), inicio + m[0].length + 30).replace(/\s+/g, " ")}…»`);
    }
  }
  return hallados;
}

// R21: los textos de la navegación anterior al rediseño (decisión 0007): la pestaña «Más» del teléfono, «Accesos» como
// entrada (hoy «Personas y accesos», en Ajustes) y «Cierre por sede» como la pantalla a la que se llega al entrar
// (hoy es una entrada de «Para revisar» y de «Tu trabajo»). En documentos y datos se buscan por su texto; en una
// pantalla ya armada, por el HTML de un enlace o un botón cuyo único texto es ese nombre. R53: el botón «Más» de un
// documento abre la hoja «Más acciones» de esa página (`data-panel-abre`, components/panel.tsx): no es navegación.
export const NAVEGACION_VIEJA: readonly { cual: string; texto: RegExp; html: RegExp | null }[] = [
  { cual: "«Más» como entrada", texto: /«Más»/, html: /<(a|button)\b(?![^>]*\sdata-panel-abre=)[^>]*>(?:\s*<(?!\/(?:a|button)>)[^>]+>)*\s*Más\s*</ },
  { cual: "«Accesos» como entrada", texto: /«Accesos»/, html: /<a\b[^>]*>(?:\s*<(?!\/a>)[^>]+>)*\s*Accesos\s*</ },
  { cual: "«Cierre por sede» como inicio", texto: /\b(llega|entra|empieza)\s+(a|en|por)\s+«Cierre por sede»/i, html: null },
];

export function navegacionViejaEnTexto(texto: string): string[] {
  return NAVEGACION_VIEJA.filter((n) => n.texto.test(texto)).map((n) => n.cual);
}

export function navegacionViejaEnHtml(html: string): string[] {
  return NAVEGACION_VIEJA.filter((n) => n.html?.test(html)).map((n) => n.cual);
}
