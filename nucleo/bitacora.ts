// Cómo se lee en pantalla cada acción de la bitácora. Funciones puras.
// Cada bloque agrega aquí las acciones que empieza a registrar.
import { MOTIVOS_DE_DEVOLUCION } from "./traspasos";

export const ACCIONES_DE_BITACORA: Record<string, string> = {
  "fuente.cargar": "Cargó un archivo",
  "fuentes.procesar": "Procesó fuentes",
  "documento.aprobar": "Aprobó un documento",
  "documento.deshacer_aprobacion": "Deshizo una aprobación dentro de los 5 segundos: volvió a «Por revisar»",
  "fuente.retirar": "Retiró un archivo recién cargado, antes de procesarlo",
  "documento.validar": "Validó una nómina (paso 1 de 2)",
  "parametro.agregar": "Agregó un valor de parámetro con fecha de inicio",
  "sede.abrir": "Abrió una sede",
  "documento.comentar": "Comentó un documento",
  "documento.corregir": "Corrigió un documento",
  "documento.descartar": "Descartó un documento",
  "documento.confirmar": "Envió un documento y World Office lo recibió",
  "documento.devolver": "Envió un documento y World Office lo devolvió",
  "documento.incierto": "Envió un documento y no hubo confirmación",
  "documento.reabrir": "Devolvió a revisión un documento devuelto",
  "documento.reenviar": "Puso a reenviar un documento",
  "documento.verificar": "Preguntó a World Office por un documento sin confirmar y ya lo tenía",
  "documento.no_responde": "Dejó de insistir con un documento: World Office no responde",
  "documento.divergencia": "Encontró un documento cambiado a mano en World Office",
  "documento.reversar": "Reversó un documento que ya estaba en World Office",
  "excepcion.resolver": "Resolvió algo que necesitaba atención",
  "excepcion.descartar": "Descartó algo que necesitaba atención",
  "tercero.crear_en_wo": "Creó un proveedor en World Office",
  "regla.crear": "Creó una regla",
  "documento.reprocesar": "Procesó otra vez un documento con una regla nueva",
  "documento.aprobar_solo": "Un documento se aprobó solo, por cumplir lo que la dueña activó",
  "politica.proponer": "Propuso qué se aprueba solo",
  "politica.activar": "Activó qué se aprueba solo en un módulo",
  "politica.desactivar": "Apagó qué se aprueba solo en un módulo",
  "vista.entrar": "Empezó a ver la plataforma como otra persona",
  "vista.salir": "Dejó de ver la plataforma como otra persona",
  "periodo.cerrar": "Cerró un mes",
  "periodo.reabrir": "Reabrió un mes",
  "permiso.dar": "Dio un permiso",
  "permiso.quitar": "Quitó un permiso",
  "permiso.cambiar": "Cambió un permiso",
  "usuario.crear": "Creó un usuario",
  "usuario.desactivar": "Desactivó un usuario",
  "usuario.reactivar": "Reactivó un usuario",
  "usuario.cambiar": "Cambió un usuario",
  "enlace.crear": "Copió un enlace para entrar",
  "enlace.eliminar": "Eliminó una invitación",
  "enlace.restaurar": "Deshizo la eliminación de una invitación",
  "enlace.usar": "Usó su enlace para entrar",
  // R27
  "persona.eliminar": "Eliminó a una persona: salió de la lista y no puede entrar",
  "persona.eliminar_deshacer": "Deshizo, dentro de los 5 segundos, la eliminación de una persona",
  "sede.editar": "Cambió los datos de una sede",
  "sede.dejar_de_operar": "Dejó de operar una sede desde una fecha",
  "sede.volver_a_operar": "Volvió a operar una sede",
  // D92 (migración 118): el aviso del enlace de la dueña, en el ingreso siguiente al que hizo el enlace.
  "enlace.avisar": "Se le avisó que su contraseña se cambió con un enlace de la dueña",
  "enlace.aviso_visto": "Leyó el aviso del enlace de la dueña",
  // R2
  "compras_wo.leer": "Leyó de World Office las compras que causó desde la DIAN",
  "documento.revisar_en_wo": "Aprobó una compra que World Office ya tenía: quedó revisada, sin enviarse",
  "documento.digitado_en_wo": "Dijo que ya digitó el sobrante en World Office: quedó «Digitado», sin escribir allá",
  "recibo.registrar": "Confirmó en la sede lo que llegó de una compra",
  "recibo.deshacer": "Deshizo, dentro de los 5 segundos, lo que había dicho que llegó de una compra",
  // R4
  "buzon.leer": "Leyó el buzón de recepción de la empresa",
  "buzon.reclasificar": "Reclasificó a mano un correo del buzón",
  "buzon.llego_a_world_office": "Una factura del buzón llegó a World Office: «No llegó a World Office» se cerró sola",
  // R16: las que la base ya escribía sin frase (DR-11: nada de claves técnicas en pantalla)
  "caja.cuadrar": "Cuadró la caja de un día",
  "caja.resuelta": "Resolvió una diferencia de caja",
  // R20 (DR-21): la pregunta con destinatario, en un documento
  "documento.preguntar": "Le hizo una pregunta a la sede en un documento",
  "ventas.leer": "Leyó de World Office las ventas del punto de venta",
  "modelo.activado": "Activó el modelo de lenguaje",
  "modelo.apagado": "Apagó el modelo de lenguaje",
  "modelo.lectura_de_fotos": "Cambió cómo se leen las fotos de los soportes",
  "modelo.llave_demo_dejada": "Dejó de usar la llave de demostración del modelo de lenguaje",
  "modelo.llave_demo_elegida": "Eligió la llave de demostración del modelo de lenguaje",
  "modelo.llave_puesta": "Puso una llave propia para el modelo de lenguaje",
  "modelo.llave_quitada": "Quitó la llave del modelo de lenguaje",
  "nomina.devolver": "Devolvió una nómina al contador, con su motivo",
  "novedad.reportar": "Reportó una novedad de nómina",
  "novedad.responder": "Respondió la pregunta sobre una novedad de nómina",
  "novedad.revisar": "Revisó una novedad de nómina",
  "soporte.cargar": "Subió un soporte sin factura electrónica",
  "soporte.completar": "Completó los datos de un soporte",
  "soporte.decidir": "Decidió cómo se registra un soporte",
  "soporte.desde_buzon": "Un soporte llegó por el buzón de recepción",
  "soporte.hecho_a_mano": "Registró a mano en World Office un soporte",
  "soporte.llego_la_factura": "Llegó la factura electrónica que se le pidió al proveedor",
  "soporte.retirar": "Retiró un soporte recién subido",
  "traspaso.devolver_a_la_auxiliar": "Le devolvió un caso a la auxiliar contable",
  "traspaso.devolver_a_la_sede": "Le devolvió algo a la sede, con su motivo",
  "traspaso.pasar_al_contador": "Le pasó un caso al contador, con una nota",
  "traspaso.resolver": "Resolvió lo que le pasaron",
  "traspaso.retirar": "Retiró lo que había pasado a otra persona",
};

// R16 (DR-11): los tipos para filtrar la bitácora. Cada acción cae en uno.
export const TIPOS_DE_BITACORA = [
  { clave: "accesos", nombre: "Accesos" },
  { clave: "cierre", nombre: "Cierre" },
  { clave: "nomina", nombre: "Nómina" },
  { clave: "compras", nombre: "Compras y soportes" },
  { clave: "aprobaciones", nombre: "Aprobaciones" },
  { clave: "world_office", nombre: "World Office" },
  { clave: "reglas", nombre: "Reglas y parámetros" },
  { clave: "ventas", nombre: "Ventas y caja" },
] as const;
export type TipoDeBitacora = (typeof TIPOS_DE_BITACORA)[number]["clave"];

const POR_ACCION: Record<string, TipoDeBitacora> = {
  "documento.validar": "nomina", "nomina.devolver": "nomina",
  "documento.aprobar": "aprobaciones", "documento.aprobar_solo": "aprobaciones", "documento.deshacer_aprobacion": "aprobaciones",
  "documento.descartar": "aprobaciones", "documento.corregir": "aprobaciones", "documento.comentar": "aprobaciones", "documento.preguntar": "compras",
  "documento.revisar_en_wo": "aprobaciones", "documento.digitado_en_wo": "aprobaciones", "documento.reprocesar": "aprobaciones", "documento.reabrir": "aprobaciones",
  "excepcion.resolver": "aprobaciones", "excepcion.descartar": "aprobaciones",
  "sede.abrir": "cierre", "sede.editar": "cierre", "sede.dejar_de_operar": "cierre", "sede.volver_a_operar": "cierre",
  "fuentes.procesar": "compras", "tercero.crear_en_wo": "world_office",
};
const POR_PREFIJO: Record<string, TipoDeBitacora> = {
  usuario: "accesos", permiso: "accesos", enlace: "accesos", vista: "accesos", modelo: "accesos", politica: "accesos", persona: "accesos",
  periodo: "cierre", novedad: "nomina", documento: "world_office",
  compras_wo: "compras", buzon: "compras", recibo: "compras", soporte: "compras", fuente: "compras", traspaso: "compras",
  regla: "reglas", parametro: "reglas", caja: "ventas", ventas: "ventas",
};

export function tipoDeAccion(accion: string): TipoDeBitacora | null {
  return POR_ACCION[accion] ?? POR_PREFIJO[accion.split(".")[0] ?? ""] ?? null;
}

export function accionesDelTipo(tipo: string): string[] {
  return Object.keys(ACCIONES_DE_BITACORA).filter((a) => tipoDeAccion(a) === tipo);
}

// De 50 en 50 (DR-11), con un tope: la pantalla no pide más de mil de una vez.
export const DE_A = 50;
export const TOPE_DE_LA_BITACORA = 1000;
export function cuantosVer(pedido: unknown): number {
  const n = typeof pedido === "string" && /^\d{1,7}$/.test(pedido) ? Number(pedido) : 0;
  if (n <= 0) return DE_A;
  return Math.min(TOPE_DE_LA_BITACORA, Math.ceil(n / DE_A) * DE_A);
}

const MESES_B = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIA_MS = 86_400_000;

// Por día de Bogotá (UTC−5, sin horario de verano), del más reciente al más viejo; «Hoy» y «Ayer» con `hoy`.
export function agruparPorDia<T extends { creado_en: string }>(filas: readonly T[], hoy: string): { dia: string; titulo: string; filas: (T & { hora: string })[] }[] {
  const ayer = new Date(Date.parse(`${hoy}T00:00:00Z`) - DIA_MS).toISOString().slice(0, 10);
  const dias: { dia: string; titulo: string; filas: (T & { hora: string })[] }[] = [];
  const ordenadas = filas.slice().sort((a, b) => Date.parse(b.creado_en) - Date.parse(a.creado_en));
  for (const fila of ordenadas) {
    const local = new Date(Date.parse(fila.creado_en) - 5 * 60 * 60 * 1000).toISOString();
    const dia = local.slice(0, 10);
    const hora24 = Number(local.slice(11, 13));
    const hora = `${hora24 % 12 === 0 ? 12 : hora24 % 12}:${local.slice(14, 16)} ${hora24 < 12 ? "a. m." : "p. m."}`;
    let grupo = dias[dias.length - 1];
    if (!grupo || grupo.dia !== dia) {
      const [a, m, d] = dia.split("-").map(Number);
      const fecha = `${d} de ${MESES_B[(m ?? 1) - 1]}`;
      grupo = { dia, titulo: dia === hoy ? `Hoy, ${fecha}` : dia === ayer ? `Ayer, ${fecha}` : `${fecha} de ${a}`, filas: [] };
      dias.push(grupo);
    }
    grupo.filas.push({ ...fila, hora });
  }
  return dias;
}

export function nombreDeAccion(accion: string): string {
  return ACCIONES_DE_BITACORA[accion] ?? "Hizo un cambio que esta pantalla todavía no sabe nombrar";
}

const ETIQUETAS: Record<string, string> = {
  usuario: "usuario",
  correo: "correo",
  rol: "rol",
  sede: "sede",
  modulo: "módulo",
  mes: "mes",
  permiso: "permiso",
  motivo: "motivo",
  origen: "origen",
  documento: "documento",
  tercero: "tercero",
  archivo: "archivo",
  cambios: "cambios",
  codigo: "código de World Office",
  id_en_world_office: "identificador en World Office",
  intento: "intento",
  version: "versión",
  por_revisar: "por revisar",
  necesitan_atencion: "necesitan atención",
  motivo_de_atencion: "por",
  cuenta: "cuenta",
  item: "ítem",
  parametro: "parámetro",
  valor: "valor",
  desde: "rige desde",
  norma: "norma",
  municipio: "municipio",
  centro_de_costo: "centro de costo",
  bodega: "bodega",
  hereda_de: "hereda las reglas de",
  reglas_copiadas: "reglas copiadas",
  meses_abiertos: "meses abiertos",
  alcance: "alcance",
  pendientes: "pendientes a los que aplicaba",
  reprocesados: "procesados otra vez",
  confirmaciones_minimas: "confirmaciones mínimas de la regla",
  tope_centavos: "tope, en centavos",
};

// El detalle guardado como JSON, en una línea legible. Los identificadores internos no se muestran.
// R20 (Hecho cuando 4): a quién se le devolvió o pasó, y qué, en palabras; el motivo de la lista, no su clave.
const OBJETO_EN_PALABRAS: Record<string, string> = { soporte: "un recibo o factura en papel", recibo: "lo que llegó de una compra", documento: "un documento" };
const ROL_EN_PALABRAS_B: Record<string, string> = { contador: "el contador", auxiliar: "la auxiliar contable", dueno: "la dueña", colaborador: "la sede" };
const aQuien = (para: string): string => {
  const r = ROL_EN_PALABRAS_B[para];
  if (!r) return `a ${para}`;
  return r.startsWith("el ") ? `al ${r.slice(3)}` : `a ${r}`;
};

export function detalleLegible(detalle: unknown): string {
  if (typeof detalle !== "object" || detalle === null || Array.isArray(detalle)) return "";
  const partes: string[] = [];
  const d = detalle as Record<string, unknown>;
  if (typeof d.objeto === "string" && OBJETO_EN_PALABRAS[d.objeto]) partes.push(`qué: ${OBJETO_EN_PALABRAS[d.objeto]}`);
  if (typeof d.para === "string" && d.para.trim() !== "") partes.push(aQuien(d.para.trim()));
  for (const [clave, bruto] of Object.entries(d)) {
    const valor = clave === "motivo" && typeof bruto === "string" ? (MOTIVOS_DE_DEVOLUCION.find((m) => m.clave === bruto)?.texto ?? bruto) : bruto;
    const etiqueta = ETIQUETAS[clave];
    if (!etiqueta || valor === null || valor === undefined || valor === "") continue;
    if (typeof valor !== "string" && typeof valor !== "number" && typeof valor !== "boolean") continue;
    partes.push(`${etiqueta}: ${String(valor)}`);
  }
  return partes.join(" · ");
}
