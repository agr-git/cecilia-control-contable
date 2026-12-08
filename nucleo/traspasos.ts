// R11 · N5: los traspasos entre personas (DR-21; arquitectura-de-datos.md, secciones 3 y 4). La lista cerrada de
// motivos para devolver a la sede, con sus palabras, y la regla «quién lo tiene ahora». Puras: sin base.
// La base guarda la clave del motivo (tabla traspasos, migración 106) y comprueba que esté en esta lista.

export interface MotivoDeDevolucion {
  clave: string;
  texto: string; // lo que lee quien lo recibe, arriba del caso
  pide: string; // qué tiene que hacer
}

// La primera es la de la maqueta (fuente/datos.js). Las demás, [S].
export const MOTIVOS_DE_DEVOLUCION: readonly MotivoDeDevolucion[] = [
  { clave: "valor_ilegible", texto: "No se ve el valor en la foto", pide: "Escribe cuánto fue y a quién le pagaste, o sube otra foto donde se lea." },
  { clave: "falta_proveedor", texto: "Falta a quién se le pagó", pide: "Escribe el nombre o el NIT de quien te vendió." },
  { clave: "foto_ilegible", texto: "La foto no se lee", pide: "Sube otra foto con buena luz, de frente y completa." },
  { clave: "no_es_de_la_sede", texto: "No parece de esta sede", pide: "Confirma si es de tu sede o dinos de cuál es." },
  { clave: "cantidad_distinta", texto: "Lo que llegó no coincide con lo que dijiste", pide: "Revisa qué llegó y confírmalo otra vez." },
  { clave: "otro", texto: "Otro motivo", pide: "Lee la nota y responde con lo que te piden." },
];

export function motivoEnPalabras(clave: string): string {
  const m = MOTIVOS_DE_DEVOLUCION.find((x) => x.clave === clave);
  if (!m) throw new RangeError(`No existe el motivo de devolución «${clave}»`);
  return m.texto;
}

export type TipoDeTraspaso = "devolver_a_la_sede" | "pasar_al_contador" | "devolver_a_la_auxiliar" | "devolver_nomina";
export type RolQueRecibe = "dueno" | "contador" | "auxiliar" | "colaborador";

export interface Persona {
  id: string;
  nombre: string;
}

export interface TraspasoAbierto {
  tipo: TipoDeTraspaso;
  de: Persona;
  para: Persona | null; // null: va para el rol, no para una persona
  paraRol: RolQueRecibe;
}

export type EstadoDelObjeto =
  | { objeto: "documento"; estado: "en_revision" | "aprobado" | "en_cola" | "incierto" | "confirmado" | "rechazado" | "descartado" | "reversado"; modulo?: string; validado?: boolean }
  | { objeto: "soporte"; estado: string }
  | { objeto: "recibo"; estado: "todo" | "distinto" }
  | { objeto: "novedad"; estado: "reportada" | "con_pregunta" | "incluida" | "descartada" };

export type QuienLoTiene =
  | { quien: "persona"; nombre: string; texto: string }
  | { quien: "rol"; rol: RolQueRecibe; texto: string }
  | { quien: "world_office"; texto: string }
  | { quien: "nadie"; texto: string };

const ROL_EN_PALABRAS: Record<RolQueRecibe, string> = { dueno: "la dueña", contador: "el contador", auxiliar: "la auxiliar contable", colaborador: "la sede" };

// «Hernán Ospina (contador)» → «Hernán Ospina»: un rol entre paréntesis al final del nombre sobra en la frase (los
// nombres sembrados lo traían hasta #75; una base sembrada antes todavía lo trae).
const sinRol = (nombre: string): string => nombre.replace(/\s*\([^)]*\)\s*$/, "");

const delRol = (rol: RolQueRecibe): QuienLoTiene => ({ quien: "rol", rol, texto: `Lo tiene ${ROL_EN_PALABRAS[rol]}` });

// Un traspaso abierto manda; si no hay, lo dice el estado del objeto (arquitectura-de-datos.md, sección 4).
export function quienLoTiene(objeto: EstadoDelObjeto, abierto: TraspasoAbierto | null): QuienLoTiene {
  if (abierto) {
    if (abierto.para) return { quien: "persona", nombre: abierto.para.nombre, texto: `Lo tiene ${sinRol(abierto.para.nombre)}` };
    return delRol(abierto.paraRol);
  }
  switch (objeto.objeto) {
    case "soporte":
      return objeto.estado === "por_completar" || objeto.estado === "por_decidir" ? delRol("auxiliar") : { quien: "nadie", texto: "Listo" };
    case "recibo":
      return objeto.estado === "distinto" ? delRol("auxiliar") : { quien: "nadie", texto: "Listo" };
    case "novedad":
      if (objeto.estado === "reportada") return delRol("contador");
      if (objeto.estado === "con_pregunta") return { quien: "rol", rol: "colaborador", texto: "El contador te hizo una pregunta" };
      return { quien: "nadie", texto: objeto.estado === "incluida" ? "Incluida en la nómina" : "Descartada por el contador" };
    case "documento":
      switch (objeto.estado) {
        case "en_revision":
          if (objeto.modulo === "nomina") return objeto.validado ? delRol("dueno") : delRol("contador");
          return delRol("auxiliar");
        case "aprobado":
        case "en_cola":
        case "incierto":
          return { quien: "world_office", texto: "Por enviar a World Office" };
        case "confirmado":
          return { quien: "world_office", texto: "En World Office" };
        case "rechazado":
          return { quien: "rol", rol: "auxiliar", texto: "Devuelto por World Office: lo tiene la auxiliar contable" };
        default:
          return { quien: "nadie", texto: "Listo" };
      }
  }
}

// ---------------------------------------------------------------------------------------------
// R20 · Las salidas de un documento según quién mira (DR-19, DR-20, DR-21). La base decide de nuevo al actuar
// (traspaso_devolver_a_la_sede, traspaso_pasar_al_contador, traspaso_devolver_a_la_auxiliar, migración 106;
// nomina_devolver, 107; la pregunta con destinatario, comentarios_escribir, 106): aquí solo se decide qué se ofrece.
// ---------------------------------------------------------------------------------------------

export interface VistaDelDocumento {
  rol: RolQueRecibe;
  estado: string;
  modulo: string;
  aprueba: boolean; // tiene permiso de aprobar ese módulo en esa sede
  autorEsDeLaSede: boolean; // lo subió o lo confirmó alguien de la sede (un colaborador activo)
  abierto: { tipo: TipoDeTraspaso; paraMi: boolean; deMi: boolean } | null;
  validada: boolean; // nómina: paso 1 de 2 cumplido
  puedeAutorizar: boolean; // nómina: la dueña que no la validó
  // Sobre qué se devuelve o se pasa: lo que la sede dijo que llegó (un recibo del bien) no depende del estado de la
  // compra, que causó World Office; el documento, sí (solo mientras está por revisar).
  objeto?: "documento" | "recibo";
}

export interface SalidasDelDocumento {
  devolverALaSede: boolean;
  pasarAlContador: boolean;
  devolverALaAuxiliar: boolean;
  preguntarALaSede: boolean;
  devolverNomina: boolean;
}

export function salidasDelDocumento(v: VistaDelDocumento): SalidasDelDocumento {
  const enRevision = v.estado === "en_revision";
  const revisa = (v.rol === "auxiliar" || v.rol === "contador") && v.aprueba && (enRevision || v.objeto === "recibo");
  const deLaOficina = revisa && v.modulo !== "nomina";
  return {
    // Uno abierto por objeto (traspasos_uno_abierto): mientras alguien lo tiene, no se devuelve ni se pasa otra vez.
    devolverALaSede: deLaOficina && v.autorEsDeLaSede && v.abierto === null,
    pasarAlContador: deLaOficina && v.rol === "auxiliar" && v.abierto === null,
    devolverALaAuxiliar: revisa && v.rol === "contador" && v.abierto?.tipo === "pasar_al_contador" && v.abierto.paraMi,
    preguntarALaSede: revisa && v.autorEsDeLaSede,
    devolverNomina: v.rol === "dueno" && enRevision && v.modulo === "nomina" && v.validada && v.puedeAutorizar,
  };
}

export const LARGO_DE_NOTA = 280;

export function leerDevolucion(f: { motivo: string; nota: string }): { ok: true; motivo: string; nota: string } | { ok: false; mensaje: string } {
  const motivo = f.motivo.trim();
  if (!MOTIVOS_DE_DEVOLUCION.some((m) => m.clave === motivo)) return { ok: false, mensaje: "Elige el motivo de la lista." };
  const nota = f.nota.trim().slice(0, LARGO_DE_NOTA);
  if (motivo === "otro" && nota.length < 3) return { ok: false, mensaje: "Con «Otro motivo», escribe qué tiene que hacer la sede." };
  return { ok: true, motivo, nota };
}

// La base pide tres letras para la nota de un traspaso (traspasos_con_nota) y cinco para el motivo de la nómina.
export function leerNotaDeTraspaso(texto: string, minimo = 3): { ok: true; nota: string } | { ok: false; mensaje: string } {
  const nota = texto.trim().slice(0, LARGO_DE_NOTA);
  if (nota.length < minimo) return { ok: false, mensaje: "Escribe una nota para quien lo recibe." };
  return { ok: true, nota };
}

// DR-19: en la bandeja, D devuelve a la sede y P pasa al contador, sobre el documento enfocado: llevan a su salida.
export function teclaDeTraspaso(tecla: string, documento: string | null): string | null {
  if (!documento) return null;
  const t = tecla.toLowerCase();
  if (t === "d") return `/documentos/${documento}#devolver`;
  if (t === "p") return `/documentos/${documento}#pasar`;
  return null;
}
