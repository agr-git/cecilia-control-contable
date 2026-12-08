// Divergencia (B9, con el contrato real desde R1): compara la salida que fue a World Office con lo que World Office
// devuelve hoy al consultar ese documento por id (getComprasId, contabilidad/consultar o getDocumentoSalidaAlmacenId).
// Si alguien lo cambió o lo borró a mano allá, la plataforma abre una excepción «cambiado en World Office».
// Función pura. La consulta por id no trae asientos ni renglones (verificado en la especificación): se comparan la
// fecha, el concepto y el tercero.

export type Comparacion = { estado: "igual" } | { estado: "desaparecido" } | { estado: "cambiado"; campos: string[] };

const objeto = (valor: unknown): Record<string, unknown> => (typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {});
const texto = (valor: unknown): string => (valor === null || valor === undefined ? "" : String(valor));

// Lo enviado: la salida guardada en la cola ({ operacion, cuerpo, … }).
function deLaSalida(salida: unknown): { fecha: string; concepto: string; tercero: string } {
  const cuerpo = objeto(objeto(salida)["cuerpo"]);
  return { fecha: texto(cuerpo["fecha"]).slice(0, 10), concepto: texto(cuerpo["concepto"]), tercero: texto(cuerpo["terceroId"] ?? cuerpo["idTerceroExterno"]) };
}

// Lo que tiene World Office: DocumentoEncabezadoPOJO (fecha con hora, terceroExterno como objeto).
function deWorldOffice(actual: unknown): { fecha: string; concepto: string; tercero: string } {
  const a = objeto(actual);
  const datos = objeto(a["datos"]);
  const fuente = Object.keys(datos).length > 0 ? datos : a;
  const tercero = objeto(fuente["terceroExterno"])["id"] ?? fuente["idTerceroExterno"];
  return { fecha: texto(fuente["fecha"] ?? a["fecha"]).slice(0, 10), concepto: texto(fuente["concepto"] ?? a["concepto"]), tercero: texto(tercero) };
}

export function compararConWorldOffice(enviado: unknown, actual: unknown): Comparacion {
  if (actual === null || actual === undefined) return { estado: "desaparecido" };
  const antes = deLaSalida(enviado);
  const ahora = deWorldOffice(actual);
  const campos: string[] = [];
  if (antes.fecha !== ahora.fecha) campos.push("fecha");
  if (antes.tercero !== "" && ahora.tercero !== "" && antes.tercero !== ahora.tercero) campos.push("tercero");
  if (antes.concepto !== ahora.concepto) campos.push("concepto");
  return campos.length === 0 ? { estado: "igual" } : { estado: "cambiado", campos };
}
