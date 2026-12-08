// Cada código de error de World Office, en lenguaje llano y con su acción sugerida (docs/contrato-wo.md,
// «Frases para la bandeja»). Los códigos están en la guía; las frases son redacción propia.

export interface Frase {
  frase: string;
  accion: string;
}

const FRASES: Record<string, Frase> = {
  DUPLICATE_KEY: { frase: "World Office ya tiene este documento", accion: "No hacer nada; queda como recibido" },
  TERCERO_ERRADO: { frase: "World Office no reconoce a este proveedor", accion: "Crearlo en World Office o corregir la identificación, y reenviar" },
  CENTRO_COSTO_NO_EXISTE: { frase: "El centro de costo de esta sede no existe en World Office", accion: "Revisar la equivalencia de la sede" },
  BODEGA_NO_EXISTE: { frase: "La bodega de esta sede no existe en World Office", accion: "Revisar la equivalencia de la sede" },
  CUENTA_CONTABLE_NO_ENCONTRADA: { frase: "La cuenta no existe en el plan de cuentas de World Office", accion: "Corregir la regla" },
  TIPO_DOCUMENTO_NO_ADMITO_API: { frase: "World Office no deja crear este tipo de documento por la API", accion: "Exportar para importar a mano" },
  FECHA_ERRADA: { frase: "La fecha no es válida para World Office", accion: "Corregir la fecha o revisar el periodo" },
  // La guía de World Office (consultada el 28/11/2026): «Para el proceso de eliminar varios registros, el límite es de
  // 5 registros por petición». No es el tope del mes: ese va en FRASE_SIN_CUPO.
  MAXIMO_ALCANZADO: { frase: "World Office no deja eliminar más de 5 registros en una petición", accion: "Hacerlo en tandas de 5 o menos" },
  PETICION_INVALIDA: { frase: "World Office no entendió el documento que le llegó", accion: "Abrir el documento, revisar la respuesta completa y corregir antes de reenviar" },
};

// Lo que dice la plataforma cuando se acabó el cupo del mes: por su propio contador o porque World Office respondió
// el código de WO_CODIGO_SIN_CUPO. Es redacción propia: World Office no publica qué responde al pasarse del tope.
export const FRASE_SIN_CUPO: Frase = { frase: "Se acabó el cupo de documentos de World Office de este mes", accion: "Esperar al mes siguiente o hacerlo a mano con el archivo" };

// El cupo de World Office (100 documentos procesados al mes por la API, docs/contrato-wo.md). Se avisa desde el 80 %.
export const AVISO_DEL_CUPO = 0.8;

export function fraseDelCupo(usados: number, limite: number): { frase: string; aviso: string | null } {
  const quedan = Math.max(0, limite - usados);
  const frase = `Quedan ${quedan} de ${limite} documentos este mes`;
  if (quedan === 0) return { frase, aviso: "Se acabó el cupo de documentos de World Office de este mes: lo que falte espera al mes siguiente o se hace a mano con el archivo." };
  if (usados >= Math.ceil(limite * AVISO_DEL_CUPO)) return { frase, aviso: `Ya se usó el ${Math.floor((usados * 100) / limite)} % del cupo de World Office de este mes.` };
  return { frase, aviso: null };
}

const DESCONOCIDO: Frase = { frase: "World Office devolvió el documento sin decir por qué de una forma que la plataforma conozca", accion: "Abrir el documento, revisar la respuesta completa y corregir antes de reenviar" };

export function fraseDe(codigo: string | null | undefined): Frase {
  return (codigo ? FRASES[codigo] : undefined) ?? DESCONOCIDO;
}

export const CODIGOS_CON_FRASE: readonly string[] = Object.keys(FRASES);
