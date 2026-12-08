// Atajos de teclado de la bandeja, como función pura: qué hace cada tecla según dónde está el foco. El componente
// (components/atajos-de-bandeja.tsx) solo lee el estado de la página y aplica la acción. Sin JavaScript todo sigue
// funcionando con Tab, Espacio y Enter: las casillas y los botones son los del navegador.
//   J / K  bajar y subir entre documentos   ·   X  marcar o desmarcar el enfocado
//   T      marcar o desmarcar todos          ·   A  aprobar los marcados
//   U      usar la cuenta sugerida del documento abierto (lo aprueba con esa cuenta)
//   E      abrir el documento para elegir otra cuenta
//   D / P  (R20) devolver a la sede o pasar al contador el enfocado: llevan a esa salida en su documento
// U y E actúan sobre el documento abierto en la tarjeta, nunca sobre los marcados, y solo si la tarjeta se ve y el
// foco está en ella o en su renglón (eso lo decide el componente y llega aquí como `haySugerida`). T marca lo que
// coincide con su regla; lo distinto se marca de a uno, después de abrirlo.

export interface EstadoDeBandeja {
  casillas: number; // cuántos documentos hay en la lista
  actual: number; // el índice del enfocado, o -1
  hayMarcados: boolean;
  haySugerida: boolean; // el documento abierto trae una cuenta sugerida por el modelo
  enCampoDeTexto: boolean; // se está escribiendo: las letras son letras
  modificador: boolean; // Ctrl, Cmd o Alt
  parejos?: number; // R52: lo que coincide con su regla, sin casilla a la vista (los grupos van en su panel); T lo marca
}

export type AccionDeTecla =
  | { tipo: "mover"; a: number }
  | { tipo: "marcar"; indice: number }
  | { tipo: "todos" }
  | { tipo: "aprobar" }
  | { tipo: "usar-sugerida" }
  | { tipo: "elegir-otra" }
  | { tipo: "traspaso"; tecla: "d" | "p"; indice: number };

export function accionDeTecla(tecla: string, e: EstadoDeBandeja): AccionDeTecla | null {
  if (e.enCampoDeTexto || e.modificador || tecla.length !== 1) return null;
  const t = tecla.toLowerCase();
  if (t === "u") return e.haySugerida ? { tipo: "usar-sugerida" } : null;
  if (t === "e") return e.haySugerida ? { tipo: "elegir-otra" } : null;
  // R52: lo que coincide ya no tiene casillas a la vista, pero T lo marca y A aprueba lo marcado.
  if (e.casillas === 0 && (e.parejos ?? 0) > 0) return t === "t" ? { tipo: "todos" } : t === "a" && e.hayMarcados ? { tipo: "aprobar" } : null;
  if (e.casillas === 0) return null;
  if (t === "j") return { tipo: "mover", a: Math.min(e.casillas - 1, e.actual + 1) };
  if (t === "k") return { tipo: "mover", a: Math.max(0, e.actual === -1 ? 0 : e.actual - 1) };
  if (t === "x") return e.actual >= 0 ? { tipo: "marcar", indice: e.actual } : null;
  if (t === "t") return { tipo: "todos" };
  if (t === "a") return e.hayMarcados ? { tipo: "aprobar" } : null;
  if (t === "d" || t === "p") return e.actual >= 0 ? { tipo: "traspaso", tecla: t, indice: e.actual } : null;
  return null;
}
