// Una propuesta vista como documento ya existente: lo que un motor lee de los documentos de otro módulo.
// lib/procesar.ts arma lo mismo desde la base; aquí está la forma, para las pruebas y para encadenar motores.
import type { DocumentoExistente, DocumentoPropuesto } from "./tipos";

export function comoExistente(propuesta: DocumentoPropuesto, estado = "en_revision"): DocumentoExistente {
  return {
    llave_origen: propuesta.llave_origen,
    estado,
    tipo_documento: propuesta.tipo_documento,
    // Por JSON, como llega de la base.
    explicacion: JSON.parse(JSON.stringify(propuesta.explicacion)) as Record<string, unknown>,
    modulo: propuesta.modulo,
    sede_id: propuesta.sede_id,
    fecha: propuesta.fecha,
    tercero: propuesta.tercero,
    total: propuesta.total,
    lineas: propuesta.lineas.map((l) => ({ cuenta: l.cuenta, tercero: l.tercero, debito: l.debito, credito: l.credito })),
  };
}
