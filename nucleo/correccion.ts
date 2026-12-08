// Corrección que enseña (docs/prd.md, flujo 5): cuando el contador cambia la cuenta o el centro de costo de un
// renglón, la plataforma ofrece guardar el cambio como regla y dice a cuántos documentos por revisar aplicaría.
// Funciones puras: reciben lo ya leído y devuelven la regla y la lista de pendientes.
import { normalizar } from "../motores/lectura";
import { motivoEnPantalla } from "./palabras";
import { plural } from "./veredicto";

export interface ReglaNueva {
  condicion: { proveedor: string; item: string; sede?: string };
  resultado: { cuenta: string; centro_costo?: string; retencion: string | null };
}

export interface LineaCorregida {
  descripcion: string;
  cuenta: string;
  centro_costo: string | null;
  // Cómo estaba la línea antes de la primera corrección (lo guarda la base al corregir).
  antes: { origen: string; cuenta: string; centro_costo: string | null } | null;
}

// Solo un renglón que salió de una regla o de una sugerencia del modelo enseña una regla: las líneas del
// proveedor, de la retención o del IVA toman su cuenta de los parámetros, no del ítem.
export function reglaDeLaCorreccion(entrada: {
  documento: { tercero: string | null; sede_id: string };
  linea: LineaCorregida;
  centroDeLaSede: string;
  retencionAnterior: string | null;
  soloEstaSede: boolean;
}): ReglaNueva | null {
  const { documento, linea } = entrada;
  if (!documento.tercero || !linea.antes || (linea.antes.origen !== "regla" && linea.antes.origen !== "sugerencia")) return null;
  const item = linea.descripcion.trim();
  if (item === "" || linea.cuenta === "") return null;
  // El centro de costo solo entra a la regla si se apartó del de la sede: sin él, cada sede sigue usando el suyo.
  const centro = linea.centro_costo && linea.centro_costo !== entrada.centroDeLaSede ? linea.centro_costo : null;
  return {
    condicion: { proveedor: documento.tercero, item, ...(entrada.soloEstaSede ? { sede: documento.sede_id } : {}) },
    resultado: { cuenta: linea.cuenta, ...(centro ? { centro_costo: centro } : {}), retencion: entrada.retencionAnterior },
  };
}

export interface DocumentoPendiente {
  id: string;
  tercero: string | null;
  sede_id: string;
  estado: string;
  numero: number | null;
  fuente_id: string | null;
  lineas: { descripcion: string; cuenta: string; centro_costo: string | null }[];
}

// Los documentos por revisar que la regla nueva cambiaría: mismo proveedor, mismo ítem y, si la regla es de una
// sede, esa sede. No entra el que se acaba de corregir, ni lo que ya tiene número para World Office (volvió
// devuelto: se corrige a mano para no perder su número), ni lo que no viene de un archivo que se pueda leer otra vez.
export function pendientesDeLaRegla(regla: ReglaNueva, documentos: readonly DocumentoPendiente[], corregido: string): DocumentoPendiente[] {
  const item = normalizar(regla.condicion.item);
  return documentos.filter((d) => {
    if (d.id === corregido || d.estado !== "en_revision" || d.numero !== null || d.fuente_id === null) return false;
    if (d.tercero !== regla.condicion.proveedor) return false;
    if (regla.condicion.sede !== undefined && d.sede_id !== regla.condicion.sede) return false;
    return d.lineas.some((l) => normalizar(l.descripcion) === item
      && (l.cuenta !== regla.resultado.cuenta || (regla.resultado.centro_costo !== undefined && l.centro_costo !== regla.resultado.centro_costo)));
  });
}

// #78: por qué un pendiente procesado otra vez con la regla nueva quedó en «Necesita atención», en palabras de la
// pantalla. La de «Cuenta distinta a la regla» dice las dos cuentas: en una compra que World Office causó, la cuenta
// sale del producto que puso World Office, y la plataforma no la cambia allá.
export function razonDeLaExcepcion(motivo: string, detalle: Record<string, unknown>): string {
  const cuenta = (clave: string) => (typeof detalle[clave] === "string" ? (detalle[clave] as string) : "");
  if (motivo === "cuenta_distinta_a_la_regla" && cuenta("cuenta_del_producto") && cuenta("cuenta_de_la_regla")) {
    return `World Office la causó con un producto que va a ${cuenta("cuenta_del_producto")}, y la regla dice ${cuenta("cuenta_de_la_regla")}`;
  }
  return motivoEnPantalla(motivo);
}

// #78: el aviso al guardar una corrección como regla dice lo que pasó con cada pendiente que se procesó otra vez: los
// que salieron por revisar con la regla, los que quedaron en «Necesita atención» (con su número y su razón) y los que
// no se pudieron leer otra vez. Antes decía que todos «ya traen la cuenta de la regla», aunque no fuera cierto.
export function avisoDeReglaGuardada(r: { soloEstaSede: boolean; pendientes: number; porRevisar: number; enAtencion: readonly { numero: string; razon: string }[] }): string {
  const inicio = `Regla guardada, ${r.soloEstaSede ? "solo para esta sede" : "para todas las sedes"}.`;
  if (r.pendientes === 0) return `${inicio} No había otros documentos por revisar a los que aplicara: rige para los que lleguen. Quedó en la bitácora.`;
  const aplicaba = `Aplicaba a ${plural(r.pendientes, "documento", "documentos")} por revisar`;
  const atencion = r.enAtencion.map((e) => `${e.numero} quedó en «Necesita atención»: ${e.razon}.`).join(" ");
  const sinLeer = Math.max(0, r.pendientes - r.porRevisar - r.enAtencion.length);
  if (r.porRevisar === r.pendientes) {
    return `${inicio} ${aplicaba}: ${plural(r.pendientes, "se procesó", "se procesaron")} otra vez y ya ${r.pendientes === 1 ? "trae" : "traen"} la cuenta de la regla. Quedó en la bitácora.`;
  }
  if (r.porRevisar === 0 && sinLeer === 0) {
    return `${inicio} ${aplicaba}. ${r.pendientes === 1 ? "Se procesó otra vez y no salió" : "Se procesaron otra vez y no salieron"} con la regla: ${atencion} Quedó en la bitácora.`;
  }
  const partes = [
    r.porRevisar > 0 ? `${r.porRevisar} ${r.porRevisar === 1 ? "se procesó otra vez y ya trae" : "se procesaron otra vez y ya traen"} la cuenta de la regla.` : "",
    r.enAtencion.length > 0 ? `${r.enAtencion.length} ${r.enAtencion.length === 1 ? "no salió" : "no salieron"} con la regla: ${atencion}` : "",
    sinLeer > 0 ? `${sinLeer} no se ${sinLeer === 1 ? "pudo" : "pudieron"} leer otra vez: ${sinLeer === 1 ? "está" : "están"} en Fuentes, «Archivos cargados».` : "",
  ].filter(Boolean);
  return `${inicio} ${aplicaba}. ${partes.join(" ")} Quedó en la bitácora.`;
}
