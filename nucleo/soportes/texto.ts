// R9 · Análisis del texto que leyó el lector local (Tesseract, scripts/ocr/leer.py) en la foto de un soporte en papel.
// Reglas fijas, sin modelo: NIT con su dígito (o cédula), número, fecha, renglones, subtotal, IVA, total, forma de
// pago y CUFE. Entrega la misma forma que se le pide al modelo (lib/soportes/lectura.ts, ESQUEMA_JSON_DE_LECTURA), y
// pasa por la misma validación de R5 (validarLectura): lo que no se lee con seguridad queda en nulo, y lo que se lee va
// «Sugerido» hasta que una persona lo confirma. Función pura: sin red, sin reloj y sin base.
// Los montos salen como texto en pesos con punto de miles («45.600»): los pasa a centavos validarLectura.

// El nombre con que queda guardada una lectura del lector local: la pantalla dice «Leído en la plataforma, sin llave».
export const NOMBRE_DEL_LECTOR_LOCAL = "lector local (Tesseract)";

export interface TextoAnalizado {
  proveedor: string | null;
  nit_o_cedula: string | null;
  numero: string | null;
  fecha: string | null;
  renglones: { descripcion: string; cantidad: string; valor: string }[];
  subtotal: string | null;
  iva: string | null;
  total: string | null;
  forma_pago: string | null;
  trae_cufe_o_qr: boolean;
  cufe: string | null;
}

export interface PistasDelProveedor {
  etiquetaDelTotal?: string; // aprendida de una corrección: la etiqueta que precedía el total («NETO», «VALOR A PAGAR»)
}

// Mayúsculas y sin tildes, para buscar palabras clave.
const clave = (linea: string): string => linea.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
// Tesseract confunde la O con el cero dentro de las cifras: «9OO555» es «900555».
const cifrasArregladas = (texto: string): string => texto.replace(/[Oo](?=[\d.,]*\d)|(?<=\d[\d.,]*)[Oo]/g, "0");

// Un valor en pesos: grupos de tres con punto, coma o espacio («45.600», «12 500», «180,000») o cuatro cifras o más
// seguidas; con «,00» o «.00» de centavos opcional. Devuelve los pesos con punto de miles.
const MONTO = /\$?\s*(\d{1,3}(?:[.,\s]\d{3})+|\d{4,}|(?<=\$\s*)\d{1,3})(?:[.,](\d{2}))?(?!\d)/g;
function montosDe(linea: string): string[] {
  const salida: string[] = [];
  for (const m of cifrasArregladas(linea).matchAll(MONTO)) {
    const pesos = (m[1] ?? "").replace(/[.,\s]/g, "");
    if (pesos === "" || pesos.length > 12) continue;
    const conMiles = BigInt(pesos).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    salida.push(m[2] && m[2] !== "00" ? `${conMiles},${m[2]}` : conMiles);
  }
  return salida;
}

const ultimoMonto = (lineas: readonly string[], indice: number): string | null => {
  const enLaLinea = montosDe(lineas[indice] ?? "");
  if (enLaLinea.length > 0) return enLaLinea[enLaLinea.length - 1] ?? null;
  const siguiente = montosDe(lineas[indice + 1] ?? "");
  return siguiente[0] ?? null;
};

function montoConEtiqueta(lineas: readonly string[], etiquetas: readonly RegExp[]): string | null {
  for (const etiqueta of etiquetas) {
    for (let k = lineas.length - 1; k >= 0; k -= 1) {
      if (etiqueta.test(clave(lineas[k] ?? ""))) {
        const monto = ultimoMonto(lineas, k);
        if (monto) return monto;
      }
    }
  }
  return null;
}

function identificacionDe(lineas: readonly string[]): string | null {
  for (const linea of lineas) {
    const texto = cifrasArregladas(clave(linea));
    const nit = /\bN\.?\s?I\.?\s?T\.?[\s.:#]*((?:\d[\s.]?){5,12})(?:\s?-\s?(\d))?/.exec(texto);
    if (nit) {
      const cifras = (nit[1] ?? "").replace(/[\s.]/g, "");
      return nit[2] !== undefined ? `${cifras}-${nit[2]}` : cifras;
    }
    const cc = /\b(?:C\.?\s?C\.?|CEDULA)[\s.:#]*((?:\d[\s.]?){5,12})/.exec(texto);
    if (cc) return (cc[1] ?? "").replace(/[\s.]/g, "");
  }
  return null;
}

const ES_NUMERO = /^(?:[A-Z]{1,4}-?)?\d{2,10}$/;
function numeroDe(lineas: readonly string[]): string | null {
  for (const linea of lineas) {
    const texto = clave(linea);
    if (!/\b(RECIBO|FACTURA|CUENTA DE COBRO|REMISION|TIQUETE|TIRILLA)\b/.test(texto)) continue;
    const palabras = texto.replace(/(?<=^|\s)(N[°º*]|NO\.?|N\.|#|NUMERO)(?=\s|\d|$)/g, " ").split(/\s+/);
    for (const p of palabras) {
      const limpio = p.replace(/^[:.#]+|[:.,]+$/g, "");
      if (ES_NUMERO.test(limpio) && !/^20\d{2}$/.test(limpio)) return limpio;
    }
  }
  for (const linea of lineas) {
    const m = /\bN(?:O|°|º|\*)\.?\s*[:#]?\s*((?:[A-Z]{1,4}-?)?\d{2,10})\b/.exec(clave(linea));
    if (m) return m[1] ?? null;
  }
  return null;
}

function fechaDe(lineas: readonly string[]): string | null {
  for (const linea of lineas) {
    const texto = cifrasArregladas(linea);
    const iso = /\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/.exec(texto);
    if (iso) return `${iso[1]}-${(iso[2] ?? "").padStart(2, "0")}-${(iso[3] ?? "").padStart(2, "0")}`;
    const local = /\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/.exec(texto);
    if (local) return `${local[3]}-${(local[2] ?? "").padStart(2, "0")}-${(local[1] ?? "").padStart(2, "0")}`;
  }
  return null;
}

const FORMAS: readonly [RegExp, string][] = [
  [/\bEFECTIVO\b/, "efectivo"], [/\bTRANSFERENCIA\b/, "transferencia"], [/\bTARJETA\b/, "tarjeta"], [/\bNEQUI\b/, "nequi"],
  [/\bDAVIPLATA\b/, "daviplata"], [/\bDEBITO\b/, "débito"], [/\bCREDITO\b/, "crédito"],
];
function formaDePagoDe(lineas: readonly string[]): string | null {
  for (const linea of lineas) {
    const texto = clave(linea);
    for (const [patron, forma] of FORMAS) if (patron.test(texto)) return forma;
  }
  return null;
}

function cufeDe(lineas: readonly string[]): string | null {
  const todo = lineas.join("\n");
  const despues = /CUFE[\s:]*([0-9a-fA-F\s]{96,140})/.exec(todo);
  const candidato = (despues?.[1] ?? "").replace(/\s+/g, "").slice(0, 96).toLowerCase();
  if (/^[0-9a-f]{96}$/.test(candidato)) return candidato;
  const suelto = /[0-9a-f]{96}/i.exec(todo.replace(/\s+/g, ""));
  return suelto ? suelto[0].toLowerCase() : null;
}

const PALABRA_CLAVE = /\b(NIT|C\.?C\.?|RECIBO|FACTURA|CUENTA DE COBRO|FECHA|TOTAL|SUBTOTAL|IVA|CUFE|TEL|CALLE|CARRERA|CRA|DEBE A|POR CONCEPTO|LA SUMA|GRACIAS|FORMA DE PAGO|HORA)\b/;
function proveedorDe(lineas: readonly string[]): string | null {
  for (const linea of lineas) {
    const texto = linea.replace(/\s+/g, " ").trim();
    const letras = texto.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, "");
    if (letras.length < 4 || PALABRA_CLAVE.test(clave(texto)) || /\d{3,}/.test(texto)) continue;
    return texto.slice(0, 120);
  }
  return null;
}

const RENGLON = /^(.*[A-Za-zÁÉÍÓÚÑáéíóúñ]{3,}.*?)\s+(\d{1,4}(?:[.,]\d{1,3})?)\s+\$?\s*(\d{1,3}(?:[.,\s]\d{3})+|\d{4,})\s*$/;
function renglonesDe(lineas: readonly string[], total: string | null): TextoAnalizado["renglones"] {
  const salida: TextoAnalizado["renglones"] = [];
  for (const linea of lineas) {
    const texto = cifrasArregladas(linea.replace(/\s+/g, " ").trim());
    if (PALABRA_CLAVE.test(clave(texto))) continue;
    const m = RENGLON.exec(texto);
    if (!m) continue;
    const valor = montosDe(m[3] ?? "")[0];
    if (valor) salida.push({ descripcion: (m[1] ?? "").trim(), cantidad: (m[2] ?? "").replace(",", "."), valor });
  }
  if (salida.length > 0) return salida;
  // Una cuenta de cobro dice «por concepto de» y una sola suma: es un renglón, por el total.
  for (const linea of lineas) {
    const m = /POR CONCEPTO DE\s*:?\s*(.+)$/i.exec(linea.normalize("NFC"));
    const descripcion = m?.[1]?.trim();
    if (descripcion && total) return [{ descripcion: descripcion.slice(0, 200), cantidad: "1", valor: total }];
  }
  return [];
}

export function analizarTextoDeSoporte(lineas: readonly string[], pistas: PistasDelProveedor = {}): TextoAnalizado {
  const limpias = lineas.map((l) => l.replace(/\p{Cc}/gu, " ").trim()).filter((l) => l !== "");
  const etiquetaAprendida = (pistas.etiquetaDelTotal ?? "").trim();
  const etiquetasDelTotal: RegExp[] = [
    ...(etiquetaAprendida !== "" ? [new RegExp(`\\b${clave(etiquetaAprendida).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`)] : []),
    /\b(T[O0]TAL\s+A\s+PAGAR|VALOR\s+A\s+PAGAR|NETO\s+A\s+PAGAR|VALOR\s+TOTAL|LA\s+SUMA\s+DE)\b/,
    /\bT[O0]TAL\b/,
  ];
  const total = montoConEtiqueta(limpias, etiquetasDelTotal);
  const cufe = cufeDe(limpias);
  return {
    proveedor: proveedorDe(limpias),
    nit_o_cedula: identificacionDe(limpias),
    numero: numeroDe(limpias),
    fecha: fechaDe(limpias),
    renglones: renglonesDe(limpias, total),
    subtotal: montoConEtiqueta(limpias, [/\bSUB\s*-?\s*T[O0]TAL\b/]),
    iva: montoConEtiqueta(limpias, [/\bIVA\b/]),
    total,
    forma_pago: formaDePagoDe(limpias),
    trae_cufe_o_qr: cufe !== null || limpias.some((l) => /\bCUFE\b|\bCODIGO QR\b/.test(clave(l))),
    cufe,
  };
}
