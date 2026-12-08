// R35 · La proyección del cupo de World Office del mes, por sede (decisión 0005, §g; tasks/r35). Función pura.
// Cuenta lo que falta por salir este mes: lo aprobado por enviar (o en la cola) y lo que sigue en revisión, un
// documento por cada uno que sale por la API. No cuentan: el sobrante de inventario «Por digitar en World Office» (sin
// ruta en la API, D131 [S]), el gasto bancario (lo causa la conciliación de World Office), la compra que World Office ya
// causó (solo gasta si se corrige: supuesto, se cuenta al aprobarla) y el egreso que World Office ya tiene (R30).
// Lo confirmado, devuelto, sin confirmar o descartado ya no se proyecta: lo que gastó ya está en lo usado. Lo aprobado
// que ya entró a la cola sale en «por enviar», pero su cupo también está ya en lo usado (#48).

export interface DocumentoParaCupo {
  sede_id: string | null;
  estado: string;
  tipo_documento: string;
  llave_origen: string;
  explicacion: unknown;
  // #48: ya tiene su fila en la cola de salida, y la base descontó su cupo al entrar (migración 95): está en lo usado.
  enLaCola?: boolean;
}

const datosDe = (explicacion: unknown): Record<string, unknown> => ((explicacion ?? {}) as { datos?: Record<string, unknown> }).datos ?? {};

export const esPorDigitar = (doc: Pick<DocumentoParaCupo, "tipo_documento" | "explicacion">): boolean => {
  if (doc.tipo_documento !== "AI") return false;
  const datos = datosDe(doc.explicacion);
  if (datos["ajuste"] === "sobrantes") return true;
  if (datos["ajuste"] === "faltantes") return false;
  return typeof datos["diferencia_milesimas"] === "string" && datos["diferencia_milesimas"].startsWith("-");
};

export function gastaCupo(doc: DocumentoParaCupo): boolean {
  if (doc.tipo_documento === "NB" || esPorDigitar(doc)) return false;
  if (doc.llave_origen.startsWith("wo:")) return false;
  if (datosDe(doc.explicacion)["ya_en_world_office"]) return false;
  return true;
}

export interface ProyeccionDeSede {
  sede_id: string;
  nombre: string;
  porEnviar: number; // aprobado o en la cola, y gasta
  enRevision: number; // en la bandeja, y gastaría al salir
  porDigitar: number; // sobrantes aprobados por digitar en World Office: no gastan
  gasta: number; // lo que todavía no descontó el cupo: lo en revisión y lo aprobado que no ha entrado a la cola
}

export interface Proyeccion {
  sedes: ProyeccionDeSede[];
  gasta: number;
  quedarian: number;
  alcanza: boolean;
  frase: string;
}

const POR_ENVIAR = new Set(["aprobado", "en_cola"]);
const EN_REVISION = new Set(["en_revision", "validado"]);

export function proyeccionDelCupo(documentos: readonly DocumentoParaCupo[], sedes: readonly { id: string; nombre: string }[], usados: number, limite: number): Proyeccion {
  const filas = sedes.map((s): ProyeccionDeSede => ({ sede_id: s.id, nombre: s.nombre, porEnviar: 0, enRevision: 0, porDigitar: 0, gasta: 0 }));
  for (const d of documentos) {
    const fila = filas.find((f) => f.sede_id === d.sede_id);
    if (!fila) continue;
    if (POR_ENVIAR.has(d.estado) && esPorDigitar(d)) fila.porDigitar += 1;
    if (!gastaCupo(d)) continue;
    if (POR_ENVIAR.has(d.estado)) {
      fila.porEnviar += 1;
      // #48: lo que ya entró a la cola ya está en «Quedan»: no gasta otra vez.
      if (!(d.enLaCola || d.estado === "en_cola")) fila.gasta += 1;
    } else if (EN_REVISION.has(d.estado)) {
      fila.enRevision += 1;
      fila.gasta += 1;
    }
  }
  return proyeccionDeConteos(filas, sedes, usados, limite);
}

/** D155: la proyección desde los conteos por sede (los que da la base con cupo_por_salir, o los de arriba). */
export function proyeccionDeConteos(conteos: readonly Omit<ProyeccionDeSede, "nombre">[], sedes: readonly { id: string; nombre: string }[], usados: number, limite: number): Proyeccion {
  const filas = sedes.map((s): ProyeccionDeSede => {
    const c = conteos.find((x) => x.sede_id === s.id);
    return { sede_id: s.id, nombre: s.nombre, porEnviar: c?.porEnviar ?? 0, enRevision: c?.enRevision ?? 0, porDigitar: c?.porDigitar ?? 0, gasta: c?.gasta ?? 0 };
  });
  const gasta = filas.reduce((n, f) => n + f.gasta, 0);
  const quedan = Math.max(0, limite - usados);
  const quedarian = Math.max(0, quedan - gasta);
  const alcanza = gasta <= quedan;
  const frase = alcanza
    ? `Si sale todo lo de este mes, quedan ${quedarian} de ${limite} documentos.`
    : `Lo de este mes pide ${gasta} documentos y quedan ${quedan} de ${limite}: faltan ${gasta - quedan}.`;
  return { sedes: filas, gasta, quedarian, alcanza, frase };
}
