// R17 · Mi sede del colaborador (DR-18, DR-21; la maqueta, maquetas/rebuild/fuente/vistas-5-colaborador.js).
// Reglas puras, sin base ni reloj: el orden y las palabras de «Te falta hoy» (con lo que devuelve te_falta_hoy(),
// migración 108), «Lo que mandaste hace poco» (lo_que_mande()) con quién lo tiene ahora, y la lectura de una novedad
// de nómina antes de mandarla (D87: sin montos, sin salarios y sin diagnóstico). La base decide quién puede.
import { motivoEnPalabras, MOTIVOS_DE_DEVOLUCION, quienLoTiene, type RolQueRecibe } from "./traspasos";
import { esModulo, NOMBRE_MODULO } from "./permisos";
import { motivoEnPantalla, pesos } from "./palabras";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MESES_CORTOS = ["ene.", "feb.", "mar.", "abr.", "may.", "jun.", "jul.", "ago.", "sept.", "oct.", "nov.", "dic."];
const SEMANA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

const DIA_MS = 86_400_000;
const ms = (fecha: string): number => Date.parse(`${fecha.slice(0, 10)}T00:00:00Z`);
const diasEntre = (desde: string, hasta: string): number => Math.round((ms(hasta) - ms(desde)) / DIA_MS);
const mas = (fecha: string, dias: number): string => new Date(ms(fecha) + dias * DIA_MS).toISOString().slice(0, 10);
const partes = (fecha: string): { anio: number; mes: number; dia: number } => {
  const [anio = 0, mes = 1, dia = 1] = fecha.slice(0, 10).split("-").map(Number);
  return { anio, mes, dia };
};
// «2026-11-09» → «9 de noviembre»; «9 nov.»
const diaYMes = (fecha: string): string => `${partes(fecha).dia} de ${MESES[partes(fecha).mes - 1] ?? ""}`;
const diaCorto = (fecha: string): string => `${partes(fecha).dia} ${MESES_CORTOS[partes(fecha).mes - 1] ?? ""}`;
const dias = (n: number): string => `${n} ${n === 1 ? "día" : "días"}`;
const enLista = (cosas: readonly string[]): string => (cosas.length <= 1 ? (cosas[0] ?? "") : `${cosas.slice(0, -1).join(", ")} y ${cosas.at(-1) ?? ""}`);

// El nombre sin un rol entre paréntesis al final (una base sembrada antes de #75 lo traía); su rol, en palabras; y el
// primer nombre. El rol sale de quién atiende a la sede (#75: «Natalia Restrepo» es la auxiliar contable) o, si el nombre
// todavía lo trae, del paréntesis.
const sinRol = (nombre: string): string => nombre.replace(/\s*\([^)]*\)\s*$/, "");
const primerNombre = (nombre: string): string => sinRol(nombre).split(/\s+/)[0] ?? nombre;
function rolEnPalabras(nombre: string, quienAtiende: { auxiliar?: string; contador?: string } = {}): string {
  const delNombre = /\(([^)]*)\)\s*$/.exec(nombre)?.[1]?.trim().toLowerCase() ?? "";
  const solo = sinRol(nombre).trim();
  const rol = delNombre !== "" ? delNombre
    : quienAtiende.auxiliar && sinRol(quienAtiende.auxiliar).trim() === solo ? "auxiliar contable"
    : quienAtiende.contador && sinRol(quienAtiende.contador).trim() === solo ? "contador"
    : "";
  if (rol === "") return "";
  if (rol.startsWith("sede")) return `de la ${rol}`;
  return `${/^(contador|dueño)/.test(rol) ? "el" : "la"} ${rol}`;
}

// ---------------------------------------------------------------------------------------------------------------
// «Te falta hoy»
// ---------------------------------------------------------------------------------------------------------------

// Una fila de te_falta_hoy().
export interface FilaTeFalta {
  tipo: string;
  objeto: string;
  objeto_id: string | null;
  sede_id: string | null;
  fecha: string | null;
  creado_en: string | null;
  detalle: Record<string, unknown>;
}

export interface CompraParaConfirmar {
  documento: string;
  proveedor: string;
  fecha: string;
  totalCentavos: string;
}

// Un archivo que la sede debe cargar en el mes (pendientesDeSede, nucleo/panel.ts).
export interface ArchivoEsperado {
  modulo: string;
  tipo: string;
  nombre: string;
  corte: string;
  estado: "cargado" | "falta" | "atrasado";
  diasDeAtraso: number;
}

export interface ContextoMiSede {
  hoy: string;
  sede: string;
  compras: readonly CompraParaConfirmar[];
  archivos: readonly ArchivoEsperado[];
  // Documento → cómo se nombra en una pregunta («Ferretería El Tornillo · $ 45.000»).
  documentos: ReadonlyMap<string, string>;
  // Las novedades de nómina de la sede (D87): todo colaborador con sede.
  reportaNovedades: boolean;
  // #75: quién atiende a la sede (quien_atiende()), para decir el rol de quien devuelve algo. Los nombres no traen el rol.
  auxiliar?: string;
  contador?: string;
}

export type Urgencia = "devuelto" | "atrasado" | "hoy" | "plazo";
export type TipoDeEstadoEnPantalla = "revisar" | "atencion" | "bien" | "problema" | "transito";
export type IconoDeTarea = "devuelto" | "caja" | "archivo" | "compra" | "pregunta" | "novedad" | "soporte";

export interface Boton {
  texto: string;
  href: string;
}

export interface Tarea {
  clave: string;
  urgencia: Urgencia;
  icono: IconoDeTarea;
  titulo: string;
  porque: string;
  estado: { tipo: TipoDeEstadoEnPantalla; texto: string };
  boton: Boton;
  // «Llegó todo» se hace en un toque desde la fila: lleva el formulario, no un enlace.
  llegoTodo?: { documento: string; proveedor: string };
  segundo?: Boton;
  cuenta: boolean;
  rojo: boolean;
  // Lo que tiene plazo se ordena por su fecha.
  plazo?: string;
}

const ORDEN: Record<Urgencia, number> = { devuelto: 0, atrasado: 1, hoy: 2, plazo: 3 };
const texto = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));

function tareaDevuelta(f: FilaTeFalta, ctx: ContextoMiSede): Tarea {
  const d = f.detalle;
  const de = texto(d.de_nombre);
  const clave = texto(d.motivo);
  const motivo = MOTIVOS_DE_DEVOLUCION.find((m) => m.clave === clave);
  const nota = texto(d.nota).trim();
  const pide = nota !== "" ? nota : (motivo?.pide ?? "");
  const rol = rolEnPalabras(de, ctx);
  const quien = de === "" ? "Te lo devolvieron" : `${sinRol(de)}${rol ? `, ${rol}` : ""}`;
  const que = f.objeto === "soporte" ? "un recibo" : f.objeto === "recibo" ? "lo que confirmaste que llegó" : f.objeto === "fuente" ? "un archivo" : "algo que mandaste";
  const id = texto(f.objeto_id);
  return {
    clave: `traspaso:${texto(d.traspaso)}`,
    urgencia: "devuelto",
    icono: "devuelto",
    titulo: `Te devolvieron ${que}`,
    porque: `${quien}: «${motivo ? motivoEnPalabras(clave) : "Sin motivo"}».${pide ? ` ${pide}` : ""}`,
    estado: { tipo: "atencion", texto: "Te lo devolvieron" },
    // Lo que se completa aquí es un recibo en papel; lo demás se ve en «Lo que cargaste» [S].
    // R20: lo que confirmó que llegó se confirma otra vez (recibo_registrar reemplaza el anterior y cierra el traspaso).
    boton: f.objeto === "soporte" ? { texto: "Completarlo", href: `/mi-sede/subir?devuelto=${id}` } : f.objeto === "recibo" ? { texto: "Confirmarlo otra vez", href: `/mi-sede/llego?recibo=${id}` } : { texto: "Verlo", href: "/mi-sede/cargaste" },
    cuenta: true,
    rojo: false,
  };
}

function tareaDeCaja(fechas: readonly string[], ctx: ContextoMiSede): Tarea {
  const orden = [...fechas].sort();
  const primero = orden[0] ?? ctx.hoy;
  const ultimo = orden.at(-1) ?? primero;
  const ayer = mas(ctx.hoy, -1);
  const atraso = Math.max(0, diasEntre(primero, ctx.hoy) - 1);
  const base = { clave: "caja", icono: "caja" as const, boton: { texto: "Cuadrar", href: "/mi-sede/caja" }, cuenta: true };
  if (atraso === 0) {
    const titulo = primero === ayer ? "Cuadrar la caja de ayer" : `Cuadrar la caja del ${diaYMes(primero)}`;
    const dia = new Date(ms(primero)).getUTCDay();
    return { ...base, urgencia: "hoy", titulo, porque: `${SEMANA[dia] ?? ""} ${diaYMes(primero)}. Plazo: hoy.`, estado: { tipo: "revisar", texto: "Hoy" }, rojo: false };
  }
  let cuales: string;
  if (orden.length === 1) cuales = `El ${diaYMes(primero)}`;
  else if (orden.length <= 4 && partes(primero).mes === partes(ultimo).mes) cuales = `${enLista(orden.map((f) => String(partes(f).dia)))} de ${MESES[partes(primero).mes - 1] ?? ""}`;
  else cuales = `Del ${diaYMes(primero)} al ${diaYMes(ultimo)}`;
  return {
    ...base,
    urgencia: "atrasado",
    titulo: orden.length === 1 ? `Cuadrar la caja del ${diaYMes(primero)}` : `Cuadrar la caja de ${orden.length} días`,
    porque: `${cuales}. Por esto ${ctx.sede} lleva ${dias(atraso)} de atraso.`,
    estado: { tipo: "problema", texto: `Atrasado ${dias(atraso)}` },
    rojo: true,
  };
}

// R17 (hueco 8; issue #1): cuál fue el error de un archivo, con lo que trae la base (error_de_la_fuente, migración
// 118): la razón de su excepción; si no la tiene, el nombre del motivo; si no hay excepción, «No se pudo leer».
export function porQueTieneError(detalle: Record<string, unknown>): string {
  const razon = texto(detalle.razon).trim().replace(/\.$/, "");
  if (razon !== "") return razon;
  const motivo = texto(detalle.motivo).trim();
  return motivo !== "" ? motivoEnPantalla(motivo) : "No se pudo leer";
}

// R17 (hueco 2; la maqueta de Brayan): los soportes que la persona subió sin a quién ni cuánto, en una sola fila.
// «Completar» abre el más viejo; al completarlo, la fila baja en uno.
function tareaDeSoportes(filas: readonly FilaTeFalta[]): Tarea {
  const orden = [...filas].sort((a, b) => texto(a.creado_en ?? a.fecha).localeCompare(texto(b.creado_en ?? b.fecha)));
  const fechas = orden.map((f) => texto(f.fecha).slice(0, 10)).filter((f) => f !== "").sort();
  const primera = fechas[0] ?? "";
  const ultima = fechas.at(-1) ?? primera;
  const n = orden.length;
  const cuando = primera === "" ? "" : primera === ultima ? ` el ${diaYMes(primera)}` : ` del ${partes(primera).mes === partes(ultima).mes ? partes(primera).dia : diaYMes(primera)} al ${diaYMes(ultima)}`;
  return {
    clave: "soportes",
    urgencia: "hoy",
    icono: "soporte",
    titulo: `Completar ${n} ${n === 1 ? "soporte" : "soportes"}`,
    porque: `${n === 1 ? "Subiste la foto" : "Subiste las fotos"}${cuando}; falta a quién le pagaste y cuánto.`,
    estado: { tipo: "revisar", texto: "Por completar" },
    boton: { texto: "Completar", href: `/mi-sede/subir?completar=${texto(orden[0]?.objeto_id)}` },
    cuenta: true,
    rojo: false,
  };
}

function tareaDeError(f: FilaTeFalta): Tarea {
  const modulo = texto(f.detalle.modulo);
  const nombreModulo = esModulo(modulo) ? NOMBRE_MODULO[modulo] : "su módulo";
  return {
    clave: `archivo:${texto(f.objeto_id)}`,
    urgencia: "atrasado",
    icono: "archivo",
    titulo: `El archivo «${texto(f.detalle.nombre)}» tiene un error`,
    porque: `${porQueTieneError(f.detalle)}. Sácalo otra vez y cárgalo en ${nombreModulo}; lo que ya estaba bien no se pierde.`,
    estado: { tipo: "problema", texto: "Con error" },
    boton: { texto: "Cargarlo otra vez", href: esModulo(modulo) ? `/modulos/${modulo}?pestana=fuentes` : "/mi-sede/cargaste" },
    cuenta: true,
    rojo: true,
  };
}

function tareaDeCompra(f: FilaTeFalta, ctx: ContextoMiSede): Tarea {
  const documento = texto(f.objeto_id);
  const c = ctx.compras.find((x) => x.documento === documento);
  const proveedor = c?.proveedor ?? (texto(f.detalle.tercero) || "un proveedor");
  const fecha = c?.fecha ?? texto(f.fecha);
  const cuanto = c ? `, ${pesos(c.totalCentavos)}` : "";
  return {
    clave: `compra:${documento}`,
    urgencia: "hoy",
    icono: "compra",
    titulo: `Confirmar lo que llegó de ${proveedor}`,
    porque: `Compra del ${fecha ? diaYMes(fecha) : "mes"}${cuanto}. Sin tu confirmación, la auxiliar no puede aprobarla.`,
    estado: { tipo: "revisar", texto: "Por confirmar" },
    boton: { texto: "Llegó todo", href: `/mi-sede/llego?documento=${documento}` },
    llegoTodo: { documento, proveedor },
    segundo: { texto: "Llegó distinto", href: `/mi-sede/llego?documento=${documento}` },
    cuenta: true,
    rojo: false,
  };
}

function tareaDePregunta(f: FilaTeFalta, ctx: ContextoMiSede): Tarea {
  const documento = texto(f.objeto_id);
  const de = texto(f.detalle.de_nombre);
  const nombre = ctx.documentos.get(documento);
  const pregunta = `«${texto(f.detalle.texto)}»`;
  return {
    clave: `pregunta:${texto(f.detalle.comentario)}`,
    urgencia: "hoy",
    icono: "pregunta",
    titulo: `${de ? primerNombre(de) : "Alguien"} te hizo una pregunta`,
    porque: nombre ? `${nombre}: ${pregunta}` : pregunta,
    estado: { tipo: "revisar", texto: "Por responder" },
    boton: { texto: "Responder", href: `/mi-sede/pregunta?documento=${documento}&comentario=${texto(f.detalle.comentario)}` },
    cuenta: true,
    rojo: false,
  };
}

function tareaDeNovedadConPregunta(f: FilaTeFalta): Tarea {
  const id = texto(f.objeto_id);
  return {
    clave: `novedad:${id}`,
    urgencia: "hoy",
    icono: "novedad",
    // Sin el tipo: una incapacidad es un dato de salud (journeys.md) y la fila se ve de lejos.
    titulo: "El contador te preguntó por una novedad de nómina",
    porque: `«${texto(f.detalle.pregunta)}»`,
    estado: { tipo: "revisar", texto: "Por responder" },
    boton: { texto: "Responder", href: `/mi-sede/novedades#novedad-${id}` },
    cuenta: true,
    rojo: false,
  };
}

function tareaDeArchivo(a: ArchivoEsperado): Tarea {
  const modulo = esModulo(a.modulo) ? NOMBRE_MODULO[a.modulo] : a.modulo;
  const atrasado = a.estado === "atrasado";
  // R34: el conteo de inventario se hace en Mi sede (/mi-sede/conteo), con materia prima, aseo y empaques.
  const esConteo = a.modulo === "inventarios" && a.tipo === "conteo";
  return {
    clave: `esperado:${a.modulo}:${a.tipo}`,
    urgencia: atrasado ? "atrasado" : "plazo",
    icono: "archivo",
    titulo: a.nombre,
    porque: atrasado
      ? `${modulo} · venció el ${diaYMes(a.corte)}. Mientras falte, el mes de la sede no puede cerrar.`
      : esConteo ? `${modulo} · se cuenta hasta el ${diaYMes(a.corte)}: materia prima, aseo y empaques.` : `${modulo} · se carga hasta el ${diaYMes(a.corte)}.`,
    estado: atrasado ? { tipo: "problema", texto: `Atrasado ${dias(a.diasDeAtraso)}` } : { tipo: "transito", texto: `Plazo ${diaCorto(a.corte)}` },
    boton: esConteo ? { texto: "Contar", href: "/mi-sede/conteo" } : { texto: "Cargarlo", href: `/modulos/${a.modulo}?pestana=fuentes` },
    cuenta: atrasado,
    rojo: atrasado,
    ...(atrasado ? {} : { plazo: a.corte }),
  };
}

// El plazo de las novedades de nómina: el 25 del mes [S: la maqueta]; pasado el 25, el del mes siguiente.
export function plazoDeNovedades(hoy: string): string {
  const { anio, mes, dia } = partes(hoy);
  const [a, m] = dia > 25 ? (mes === 12 ? [anio + 1, 1] : [anio, mes + 1]) : [anio, mes];
  return `${a}-${String(m).padStart(2, "0")}-25`;
}

function tareaDeNovedades(hoy: string): Tarea {
  const plazo = plazoDeNovedades(hoy);
  return {
    clave: "novedades",
    urgencia: "plazo",
    icono: "novedad",
    titulo: `Novedades de nómina de ${MESES[partes(plazo).mes - 1] ?? ""}`,
    porque: `Horas extra, incapacidades o ausencias de tu sede. Plazo: ${diaYMes(plazo)}.`,
    estado: { tipo: "transito", texto: `Plazo ${diaCorto(plazo)}` },
    boton: { texto: "Reportar", href: "/mi-sede/novedades" },
    cuenta: false,
    rojo: false,
    plazo,
  };
}

// El orden dentro de cada urgencia sigue la maqueta: en lo atrasado, la caja, los archivos que faltan y el que tiene
// error; en lo de hoy, las preguntas, las compras por confirmar y la caja de ayer; en lo que tiene plazo, por fecha.
// R17: los soportes por completar van después de las preguntas (la maqueta de Brayan).
const SUBORDEN: Record<IconoDeTarea, number> = { devuelto: 0, caja: 1, archivo: 2, pregunta: 3, soporte: 4, novedad: 5, compra: 6 };

export function tareasDeMiSede(filas: readonly FilaTeFalta[], ctx: ContextoMiSede): Tarea[] {
  const tareas: Tarea[] = [];
  const cajas: string[] = [];
  const errores: Tarea[] = [];
  const soportes: FilaTeFalta[] = [];
  for (const f of filas) {
    switch (f.tipo) {
      case "traspaso":
        tareas.push(tareaDevuelta(f, ctx));
        break;
      case "caja_sin_cuadrar":
        if (f.fecha) cajas.push(f.fecha.slice(0, 10));
        break;
      case "archivo_con_error":
        errores.push(tareaDeError(f));
        break;
      case "compra_por_confirmar":
        tareas.push(tareaDeCompra(f, ctx));
        break;
      case "pregunta":
        tareas.push(tareaDePregunta(f, ctx));
        break;
      case "novedad_con_pregunta":
        tareas.push(tareaDeNovedadConPregunta(f));
        break;
      case "soporte_por_completar":
        soportes.push(f);
        break;
    }
  }
  if (soportes.length > 0) tareas.push(tareaDeSoportes(soportes));
  if (cajas.length > 0) tareas.push(tareaDeCaja(cajas, ctx));
  for (const a of ctx.archivos) if (a.estado !== "cargado") tareas.push(tareaDeArchivo(a));
  if (ctx.reportaNovedades) tareas.push(tareaDeNovedades(ctx.hoy));
  // La caja de hoy va después de las compras (maqueta: la pregunta, lo que llegó y, al final, la caja de ayer).
  const sub = (t: Tarea): number => (t.urgencia === "hoy" && t.icono === "caja" ? 9 : SUBORDEN[t.icono]);
  const ordenadas = tareas
    .map((t, i) => ({ t, i }))
    .sort((a, b) =>
      ORDEN[a.t.urgencia] - ORDEN[b.t.urgencia] ||
      (a.t.urgencia === "plazo" ? (a.t.plazo ?? "").localeCompare(b.t.plazo ?? "") : sub(a.t) - sub(b.t)) ||
      a.i - b.i)
    .map((x) => x.t);
  // El archivo con error va después de lo atrasado y antes de lo de hoy (la maqueta de Luz Dary).
  const fin = ordenadas.findIndex((t) => ORDEN[t.urgencia] > ORDEN.atrasado);
  const corte = fin === -1 ? ordenadas.length : fin;
  return [...ordenadas.slice(0, corte), ...errores, ...ordenadas.slice(corte)];
}

export function numeroDeTeFalta(tareas: readonly Tarea[]): number {
  return tareas.filter((t) => t.cuenta).length;
}

export function tituloDeTeFalta(n: number): string {
  return n > 0 ? "Te falta hoy" : "No te falta nada hoy";
}

// ---------------------------------------------------------------------------------------------------------------
// «Lo que mandaste hace poco»
// ---------------------------------------------------------------------------------------------------------------

export interface FilaMande {
  objeto: string;
  objeto_id: string;
  sede_id: string | null;
  cuando: string;
  estado: string;
  detalle: Record<string, unknown>;
  traspaso: { tipo: string; para: string | null; para_nombre: string | null; para_rol: string | null; motivo: string | null; de?: string | null; de_nombre?: string | null } | null;
}

export interface Mandado {
  clave: string;
  titulo: string;
  cuando: string;
  estado: { tipo: TipoDeEstadoEnPantalla; texto: string };
  detalle: string;
}

export interface ContextoMande {
  hoy: string;
  // Los nombres de quien recibe, para «Lo tiene Natalia» (si no se conocen: «Lo tiene la auxiliar contable»).
  auxiliar?: string;
  contador?: string;
  // id de World Office de la compra → proveedor.
  proveedores?: ReadonlyMap<string, string>;
}

function quienDeRol(rol: RolQueRecibe, ctx: ContextoMande): string {
  if (rol === "auxiliar") return ctx.auxiliar ? `Lo tiene ${primerNombre(ctx.auxiliar)}, la auxiliar contable` : "Lo tiene la auxiliar contable";
  if (rol === "contador") return ctx.contador ? `Lo tiene ${primerNombre(ctx.contador)}, el contador` : "Lo tiene el contador";
  if (rol === "dueno") return "Lo tiene la dueña";
  return "Lo tiene la sede";
}

function cuandoEnPalabras(instante: string, hoy: string): string {
  // El instante en hora de Bogotá (UTC−5 todo el año).
  const local = new Date(Date.parse(instante) - 5 * 3_600_000).toISOString().slice(0, 10);
  if (local === hoy) return "hoy";
  return diaCorto(local);
}

function mandadoDe(f: FilaMande, ctx: ContextoMande): Mandado {
  const t = f.traspaso;
  const base = { clave: `${f.objeto}:${f.objeto_id}`, cuando: cuandoEnPalabras(f.cuando, ctx.hoy) };
  const devueltoAMi = t?.tipo === "devolver_a_la_sede";
  const abierto = t ? { tipo: t.tipo as never, de: { id: "", nombre: t.de_nombre ?? "" }, para: t.para ? { id: t.para, nombre: t.para_nombre ?? "" } : null, paraRol: (t.para_rol ?? "auxiliar") as RolQueRecibe } : null;
  const quien = (objeto: Parameters<typeof quienLoTiene>[0]): string => {
    const q = quienLoTiene(objeto, devueltoAMi ? null : abierto);
    if (q.quien === "rol") return quienDeRol(q.rol, ctx);
    if (q.quien === "persona") return `Lo tiene ${primerNombre(q.nombre)}`;
    return q.texto;
  };
  if (devueltoAMi) {
    const de = t?.de_nombre ? primerNombre(t.de_nombre) : ctx.auxiliar ? primerNombre(ctx.auxiliar) : "la auxiliar";
    const motivo = MOTIVOS_DE_DEVOLUCION.find((m) => m.clave === t?.motivo);
    const proveedor = f.objeto === "recibo" ? ctx.proveedores?.get(texto(f.detalle.id_wo)) : undefined;
    const titulo = f.objeto === "soporte" ? texto(f.detalle.concepto) || "Recibo en papel" : f.objeto === "fuente" ? texto(f.detalle.nombre) : proveedor ? `Lo que llegó de ${proveedor}` : "Lo que mandaste";
    return { ...base, titulo, estado: { tipo: "atencion", texto: `Te lo devolvió ${de}` }, detalle: motivo ? `«${motivo.texto}»` : "Mira qué te pide arriba, en «Te falta hoy»" };
  }
  switch (f.objeto) {
    case "soporte": {
      const titulo = texto(f.detalle.concepto) || "Recibo en papel";
      if (f.estado === "por_completar" || f.estado === "por_decidir") return { ...base, titulo, estado: { tipo: "revisar", texto: "Por revisar" }, detalle: quien({ objeto: "soporte", estado: f.estado }) };
      if (f.estado === "es_factura") return { ...base, titulo, estado: { tipo: "transito", texto: "Es factura electrónica" }, detalle: "Se busca en World Office" };
      return { ...base, titulo, estado: { tipo: "bien", texto: f.estado === "hecho" ? "En World Office" : "Recibido" }, detalle: f.estado === "hecho" ? "Ya está registrado" : "Lo registra el contador" };
    }
    case "fuente": {
      const titulo = texto(f.detalle.nombre);
      // R17 (hueco 8): con la razón del error, si la base la trae.
      if (f.estado === "con_error") return { ...base, titulo, estado: { tipo: "problema", texto: "Con error" }, detalle: texto(f.detalle.razon).trim() || texto(f.detalle.motivo).trim() ? `${porQueTieneError(f.detalle)}. Hay que cargarlo otra vez` : "Hay que cargarlo otra vez" };
      if (f.estado === "procesada") return { ...base, titulo, estado: { tipo: "bien", texto: "Recibido" }, detalle: "Lo revisa el contador en el cierre" };
      return { ...base, titulo, estado: { tipo: "transito", texto: "Sin procesar" }, detalle: "Se procesa pronto; no tienes que hacer nada más" };
    }
    case "recibo": {
      const proveedor = ctx.proveedores?.get(texto(f.detalle.id_wo));
      return { ...base, titulo: proveedor ? `Lo que llegó de ${proveedor}` : "Lo que llegó distinto", estado: { tipo: "atencion", texto: "Llegó distinto" }, detalle: quien({ objeto: "recibo", estado: "distinto" }) };
    }
    case "novedad": {
      // Sin el tipo: una incapacidad es un dato de salud y esta lista se ve de lejos; el tipo, en Novedades.
      const fecha = texto(f.detalle.fecha);
      const titulo = `Novedad de nómina${fecha ? ` del ${diaYMes(fecha)}` : ""}`;
      if (f.estado === "reportada") return { ...base, titulo, estado: { tipo: "transito", texto: "Enviada" }, detalle: quienDeRol("contador", ctx) };
      if (f.estado === "con_pregunta") return { ...base, titulo, estado: { tipo: "revisar", texto: "Con una pregunta" }, detalle: "El contador te preguntó algo" };
      if (f.estado === "incluida") return { ...base, titulo, estado: { tipo: "bien", texto: "Incluida" }, detalle: "El contador la incluyó en la nómina" };
      return { ...base, titulo, estado: { tipo: "transito", texto: "Descartada" }, detalle: "El contador no la incluyó" };
    }
    default:
      return { ...base, titulo: "Lo que mandaste", estado: { tipo: "transito", texto: "Recibido" }, detalle: "" };
  }
}

export function loQueMande(filas: readonly FilaMande[], ctx: ContextoMande): Mandado[] {
  const ordenadas = [...filas].sort((a, b) => Date.parse(b.cuando) - Date.parse(a.cuando));
  const cajas = ordenadas.filter((f) => f.objeto === "caja").map((f) => texto(f.detalle.fecha).slice(0, 10)).filter((x) => x !== "").sort();
  const lista: Mandado[] = [];
  let cajaPuesta = false;
  for (const f of ordenadas) {
    if (f.objeto !== "caja") {
      lista.push(mandadoDe(f, ctx));
      continue;
    }
    if (cajaPuesta || cajas.length === 0) continue;
    cajaPuesta = true;
    const primero = cajas[0] ?? "";
    const ultimo = cajas.at(-1) ?? primero;
    const unicos = new Set(cajas).size;
    const titulo = primero === ultimo
      ? `Caja del ${diaYMes(primero)}`
      : partes(primero).mes === partes(ultimo).mes
        ? `Caja del ${partes(primero).dia} al ${diaYMes(ultimo)}`
        : `Caja del ${diaYMes(primero)} al ${diaYMes(ultimo)}`;
    lista.push({ clave: "caja", titulo, cuando: cuandoEnPalabras(f.cuando, ctx.hoy), estado: { tipo: "bien", texto: "Contada" }, detalle: dias(unicos) });
  }
  return lista;
}

// ---------------------------------------------------------------------------------------------------------------
// Una novedad de nómina (D87)
// ---------------------------------------------------------------------------------------------------------------

export interface TipoDeNovedad {
  clave: "horas_extra" | "recargo_nocturno" | "recargo_dominical" | "incapacidad" | "ausencia" | "vacaciones";
  nombre: string;
  unidad: "horas" | "dias";
}

export const TIPOS_DE_NOVEDAD: readonly TipoDeNovedad[] = [
  { clave: "horas_extra", nombre: "Horas extra", unidad: "horas" },
  { clave: "recargo_nocturno", nombre: "Recargo nocturno", unidad: "horas" },
  { clave: "recargo_dominical", nombre: "Recargo dominical o festivo", unidad: "horas" },
  { clave: "incapacidad", nombre: "Incapacidad", unidad: "dias" },
  { clave: "ausencia", nombre: "Ausencia o permiso", unidad: "dias" },
  { clave: "vacaciones", nombre: "Vacaciones", unidad: "dias" },
];

export type NovedadLeida =
  | { ok: true; empleado: string; tipo: TipoDeNovedad["clave"]; fecha: string; minutos: number | null; dias: number | null; jornada: "diurna" | "nocturna" | null }
  | { ok: false; mensaje: string };

// Lo que escribió la persona → lo que recibe novedad_reportar. Solo un número de horas o de días: nunca un monto.
// R37: las horas dicen si fueron de día o de noche. El recargo nocturno siempre es de noche; los días no la llevan. El
// domingo o festivo no lo dice nadie: lo deduce la base de la fecha (migración 121).
export function leerNovedad(entrada: { empleado: string; tipo: string; fecha: string; cuanto: string; jornada?: string; hoy: string }): NovedadLeida {
  const empleado = entrada.empleado.trim();
  if (empleado === "") return { ok: false, mensaje: "Elige a quién le pasó." };
  const tipo = TIPOS_DE_NOVEDAD.find((t) => t.clave === entrada.tipo);
  if (!tipo) return { ok: false, mensaje: "Elige qué pasó." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entrada.fecha) || Number.isNaN(ms(entrada.fecha))) return { ok: false, mensaje: "Escribe qué día pasó." };
  if (entrada.fecha > entrada.hoy) return { ok: false, mensaje: "La fecha no puede ser después de hoy." };
  const crudo = entrada.cuanto.trim().replace(",", ".");
  const numero = /^\d{1,3}(\.\d{1,2})?$/.test(crudo) ? Number(crudo) : Number.NaN;
  if (tipo.unidad === "horas") {
    if (!(numero > 0 && numero <= 24)) return { ok: false, mensaje: "Escribe cuántas horas, con un número; por ejemplo 3 o 2,5." };
    const dicha = (entrada.jornada ?? "").trim();
    const jornada = tipo.clave === "recargo_nocturno" ? "nocturna" : dicha === "diurna" || dicha === "nocturna" ? dicha : null;
    if (jornada === null) return { ok: false, mensaje: "Di si las horas fueron de día o de noche." };
    return { ok: true, empleado, tipo: tipo.clave, fecha: entrada.fecha, minutos: Math.round(numero * 60), dias: null, jornada };
  }
  if (!(numero > 0 && numero <= 180)) return { ok: false, mensaje: "Escribe cuántos días, con un número; por ejemplo 1 o 2." };
  return { ok: true, empleado, tipo: tipo.clave, fecha: entrada.fecha, minutos: null, dias: numero, jornada: null };
}

// ---------------------------------------------------------------------------------------------------------------
// D95 (Alejo, 24/11/2026, opción B): al guardar el conteo, la sede ve cuánto falta o cuánto sobra. Reemplaza el
// conteo a ciegas de R6. Si cuenta otra vez, la base lo marca y la auxiliar ve los dos conteos.
// ---------------------------------------------------------------------------------------------------------------

export interface ConteoGuardado {
  fecha: string;
  contadoCentavos: string;
  diferenciaCentavos: string; // contado − esperado (motores/caja)
  estado: "cuadrada" | "con_diferencia";
  despuesDeVerLaDiferencia: boolean;
}

export function queDiceLaCaja(d: ConteoGuardado, ctx: { auxiliar?: string }): { tipo: "bien" | "atencion"; titulo: string; texto: string; contarOtraVez: boolean } {
  const contado = pesos(d.contadoCentavos);
  const auxiliar = ctx.auxiliar ? `${primerNombre(ctx.auxiliar)}, la auxiliar` : "la auxiliar";
  const quienVe = ctx.auxiliar ? primerNombre(ctx.auxiliar) : "La auxiliar";
  const otraVez = d.despuesDeVerLaDiferencia ? `Lo contaste otra vez después de ver la diferencia: ${quienVe} ve los dos conteos.` : "";
  const diferencia = BigInt(d.diferenciaCentavos);
  if (d.estado === "cuadrada" || diferencia === 0n) return { tipo: "bien", titulo: `Contaste ${contado}: cuadra.`, texto: otraVez, contarOtraVez: false };
  const falta = diferencia < 0n;
  const cuanto = pesos((falta ? -diferencia : diferencia).toString());
  return {
    tipo: "atencion",
    titulo: `Contaste ${contado}: ${falta ? "faltan" : "sobran"} ${cuanto}.`,
    texto: otraVez || `Queda anotado y lo revisa ${auxiliar}. No tienes que hacer nada más, salvo que encuentres ${falta ? "el dinero" : "una venta sin registrar"}.`,
    contarOtraVez: true,
  };
}
