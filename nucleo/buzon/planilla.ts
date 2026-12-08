// R41.5 · El correo del operador de PILA (tasks/r41.5-planilla-por-correo.md). Función pura: sin red, sin reloj y sin
// base. El correo se reconoce por datos: un parámetro por operador («buzon.operador_pila.<clave>», con su remitente,
// sus dos asuntos y la expresión que saca el número de planilla del cuerpo). Se reconoce por remitente y asunto, no
// por Return-Path. De ese correo solo se guarda si es confirmación o pago, el número si el cuerpo lo trae y la fecha
// en hora de Bogotá: el periodo y los totales vienen dentro del PDF del operador, que la plataforma no abre (D159).
import { z } from "zod";
import { fechaLarga } from "../calendario";
import { fechaEnBogota } from "../tiempo";

export const PREFIJO_DEL_OPERADOR = "buzon.operador_pila.";

export interface OperadorPila {
  clave: string; // lo que sigue al prefijo del parámetro, por ejemplo «aportes»
  nombre: string;
  remitente: string; // la dirección, en minúsculas
  asuntoConfirmacion: string;
  asuntoPago: string;
  numero: RegExp; // el primer grupo es el número de la planilla
}

export interface PlanillaDelCorreo {
  operador: string;
  tipo: "confirmacion" | "pago";
  numero: string | null;
  fecha: string | null; // AAAA-MM-DD en hora de Bogotá, la del encabezado Date
}

// El valor del parámetro, en JSON: {"nombre", "remitente", "asunto_confirmacion", "asunto_pago", "numero"}.
const VALOR = z.object({
  nombre: z.string().trim().min(1),
  remitente: z.string().trim().toLowerCase().regex(/^[^\s@<>]+@[^\s@<>]+$/),
  asunto_confirmacion: z.string().trim().min(1),
  asunto_pago: z.string().trim().min(1),
  numero: z.string().min(1),
});

export function revisarOperador(valor: string): { ok: true; valor: z.infer<typeof VALOR> } | { ok: false; mensaje: string } {
  let crudo: unknown;
  try {
    crudo = JSON.parse(valor);
  } catch {
    return { ok: false, mensaje: "El operador se escribe en JSON: nombre, remitente, asunto_confirmacion, asunto_pago y numero." };
  }
  const r = VALOR.safeParse(crudo);
  if (!r.success) return { ok: false, mensaje: "Al operador le falta el nombre, el remitente, uno de los dos asuntos o la expresión del número." };
  try {
    new RegExp(r.data.numero, "iu");
  } catch {
    return { ok: false, mensaje: "La expresión del número de planilla no se puede leer." };
  }
  return { ok: true, valor: r.data };
}

// La vigencia más reciente de cada operador (la que empieza antes o el mismo día de `hoy`, si se da). Un valor mal
// escrito no se usa: el correo queda como hoy.
export function operadoresDeParametros(parametros: readonly { clave: string; valor: string; vigente_desde: string }[], hoy?: string): OperadorPila[] {
  const ultimo = new Map<string, { valor: string; desde: string }>();
  for (const p of parametros) {
    if (!p.clave.startsWith(PREFIJO_DEL_OPERADOR)) continue;
    const desde = String(p.vigente_desde).slice(0, 10);
    if (hoy && desde > hoy) continue;
    const previo = ultimo.get(p.clave);
    if (!previo || desde > previo.desde) ultimo.set(p.clave, { valor: p.valor, desde });
  }
  const operadores: OperadorPila[] = [];
  for (const [clave, { valor }] of [...ultimo.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const r = revisarOperador(valor);
    if (!r.ok) continue;
    operadores.push({
      clave: clave.slice(PREFIJO_DEL_OPERADOR.length), nombre: r.valor.nombre, remitente: r.valor.remitente,
      asuntoConfirmacion: r.valor.asunto_confirmacion, asuntoPago: r.valor.asunto_pago, numero: new RegExp(r.valor.numero, "iu"),
    });
  }
  return operadores;
}

const ENTIDADES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", uuml: "ü",
  Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Ntilde: "Ñ", Uuml: "Ü", deg: "°", ordm: "º", ordf: "ª",
};

// El texto de un cuerpo HTML: sin estilos ni guiones, un salto por cada párrafo, fila o <br>, y las entidades leídas.
export function textoDelHtml(html: string): string {
  return html
    .replace(/<(style|script|head)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6]|table)>/gi, "\n")
    .replace(/<\/t[dh]>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (todo: string, nombre: string) => ENTIDADES[nombre] ?? todo)
    .split("\n").map((l) => l.replace(/[ \t ]+/g, " ").trim()).filter((l) => l !== "").join("\n");
}

const direccionDe = (remitente: string): string => (/<([^<>]+)>/.exec(remitente)?.[1] ?? remitente).trim().toLowerCase();
const normal = (asunto: string): string => asunto.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

export function reconocerPlanilla(m: { remitente: string; asunto: string; fecha: string | null; texto: string }, operadores: readonly OperadorPila[]): PlanillaDelCorreo | null {
  const de = direccionDe(m.remitente);
  const asunto = normal(m.asunto);
  for (const o of operadores) {
    if (de !== o.remitente) continue;
    // [S] El asunto puede traer algo antes o después (un «RV:», el nombre del aportante): basta con que lo contenga.
    const tipo = asunto.includes(normal(o.asuntoPago)) ? "pago" : asunto.includes(normal(o.asuntoConfirmacion)) ? "confirmacion" : null;
    if (!tipo) continue;
    const numero = tipo === "pago" ? (o.numero.exec(m.texto)?.[1] ?? null) : null;
    return { operador: o.nombre, tipo, numero, fecha: m.fecha ? fechaEnBogota(m.fecha) : null };
  }
  return null;
}

export interface CorreoDePlanilla {
  tipo: "confirmacion" | "pago";
  numero: string | null;
  fecha: string | null; // AAAA-MM-DD, en Bogotá
  recibido_en: string; // instante ISO, para ordenar
}

// El aviso de «Seguridad social», uno por empresa: el del día del último correo del operador. Las planillas pagadas
// ese día, la más reciente primero y cada una una vez; si ese día solo llegó la confirmación, lo dice. Sin periodo
// ni total: el correo no los trae. #62: con el mes que se mira (AAAA-MM), solo cuentan los correos de ese mes y del
// siguiente, que es cuando se paga la PILA del mes [S]; y el texto dice que el mes no se sabe. La planilla es de la
// empresa: en cada sede se cargan las filas de su gente.
const NBSP = "\u00a0";

function mesSiguiente(mes: string): string {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}

export function avisoDePlanillas(correos: readonly CorreoDePlanilla[], mes?: string): { titulo: string; detalle: string } | null {
  const ventana = mes ? [mes, mesSiguiente(mes)] : null;
  const ordenados = correos
    .filter((c) => c.fecha && (!ventana || ventana.includes(c.fecha.slice(0, 7))))
    .slice()
    .sort((a, b) => b.recibido_en.localeCompare(a.recibido_en));
  const ultimo = ordenados[0];
  if (!ultimo?.fecha) return null;
  const delDia = ordenados.filter((c) => c.fecha === ultimo.fecha);
  const numeros = [...new Set(delDia.filter((c) => c.tipo === "pago" && c.numero).map((c) => c.numero as string))];
  const dia = fechaLarga(ultimo.fecha);
  const una = "El correo no dice de qué mes es: míralo en el operador antes de cargarla. Falta cargar su archivo para cruzarla: bájalo del operador y carga en cada sede las filas de su gente.";
  if (numeros.length === 0) {
    return {
      titulo: `Llegó la confirmación de una planilla el ${dia}; el número viene en el PDF del operador, que la plataforma todavía no abre.`,
      detalle: una,
    };
  }
  const lista = numeros.map((n) => `N.º${NBSP}${n}`);
  const enTexto = lista.length === 1 ? lista[0] : `${lista.slice(0, -1).join(", ")} y ${lista[lista.length - 1]}`;
  return {
    titulo: `Llegó el pago de ${lista.length === 1 ? "la planilla" : "las planillas"} ${enTexto} el ${dia}.`,
    detalle: lista.length === 1 ? una : "El correo no dice de qué mes es: míralo en el operador antes de cargarlas. Falta cargar sus archivos para cruzarlas: bájalos del operador y carga en cada sede las filas de su gente.",
  };
}
