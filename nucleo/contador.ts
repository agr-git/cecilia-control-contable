// R19 · El contador (DR-20, DR-21; tasks/r19-inicio-del-contador.md): «Te toca a ti» y «Esperando a otros» de su
// inicio, el estado de la nómina de cada sede, una novedad en palabras, lo que cuesta una decisión en documentos del
// cupo, «Fuera de la plataforma» y los avisos de una sede reabierta, juntos. Puras: reciben las filas ya leídas
// (te_toca_a_ti() y esperando_a_otros(), migración 108) con los permisos de quien mira. Sin reloj: las fechas llegan.
// Pruebas: nucleo/contador.test.ts.
import { fechaHoraLarga, mesLargo } from "./calendario";
import { sinRol, type FilaTeToca } from "./inicio";
import { TIPOS_DE_NOVEDAD } from "./mi-sede";

const texto = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;
const enLista = (cosas: readonly string[]): string => (cosas.length <= 1 ? (cosas[0] ?? "") : `${cosas.slice(0, -1).join(", ")} y ${cosas[cosas.length - 1]}`);
const sinAnio = (fechaYHora: string): string => fechaYHora.replace(/ de \d{4}/, "");
// «8 de noviembre» (en hora de Bogotá)
const diaCorto = (instante: string): string => sinAnio(fechaHoraLarga(instante).split(", ")[0] ?? "");
const nombresDeSedes = (ids: readonly (string | null)[], sedes: ReadonlyMap<string, string>): string[] =>
  [...new Set(ids.map((id) => (id ? sedes.get(id) ?? "" : "")).filter((n) => n !== ""))].sort((a, b) => a.localeCompare(b, "es"));

// Cómo se nombra un documento, un soporte o un recibo en las listas del contador (lo arma lib/contador.ts).
export interface CosaDelContador {
  titulo: string;
  sede: string;
  total: string;
  href: string;
}

export interface Contexto {
  sedes: ReadonlyMap<string, string>;
  cosas: ReadonlyMap<string, CosaDelContador>; // «<objeto>:<id>» (documento, recibo o soporte) → la cosa
}

// A dónde lleva algo que no se encontró: un documento, a su página; un recibo o un soporte, a Compras.
const rutaPorOmision = (objeto: string, id: string): string =>
  objeto === "documento" ? `/documentos/${id}` : objeto === "soporte" ? "/modulos/compras?pestana=soportes" : objeto === "novedad" ? "/modulos/nomina#novedades" : "/modulos/compras?pestana=atencion";
const nombrePorOmision = (objeto: string): string => (objeto === "recibo" ? "un recibo de una sede" : objeto === "soporte" ? "un soporte en papel" : "un documento");

// ---------------------------------------------------------------------------------------------------------------
// «Te toca a ti»
// ---------------------------------------------------------------------------------------------------------------

export interface ItemTeToca {
  clave: string;
  titulo: string;
  porque: string;
  boton: { texto: string; href: string };
  primario: boolean;
  calculoSinValidar: boolean; // «Cálculo sin validar por un contador» al lado (nómina e ICA)
  devolver?: { traspaso: string; aQuien: string }; // R20: lo que le pasó la auxiliar, para devolvérselo con una nota
}

// El orden de la tarea: lo que le pasó la auxiliar, la nómina devuelta por la dueña, las novedades, el ICA y las
// preguntas; dentro de cada uno, lo más viejo primero. Un solo botón primario: el del primero.
export function teTocaAlContador(filas: readonly FilaTeToca[], ctx: Contexto): ItemTeToca[] {
  const items: (ItemTeToca & { orden: number; cuando: string })[] = [];
  for (const f of filas) {
    const d = f.detalle;
    const cosa = ctx.cosas.get(`${f.objeto}:${f.objeto_id}`);
    const ruta = cosa?.href ?? rutaPorOmision(f.objeto, f.objeto_id);
    if (f.tipo === "traspaso") {
      const de = sinRol(texto(d.de_nombre)) || "Alguien";
      const nota = texto(d.nota);
      const sede = (f.sede_id ? ctx.sedes.get(f.sede_id) : undefined) ?? cosa?.sede ?? "";
      if (texto(d.tipo) === "devolver_nomina") {
        items.push({
          clave: `traspaso:${f.objeto_id}`, titulo: `${de} te devolvió la nómina${sede ? ` de ${sede}` : ""}`, porque: nota ? `«${nota}»` : "Sin motivo escrito.",
          boton: { texto: "Revisarla", href: "/modulos/nomina#devuelta" }, primario: false, calculoSinValidar: true, orden: 1, cuando: f.creado_en,
        });
      } else {
        items.push({
          clave: `traspaso:${f.objeto_id}`, titulo: `Te lo pasó ${de}: ${cosa?.titulo ?? nombrePorOmision(f.objeto)}`,
          porque: [sede, cosa?.total ?? "", nota ? `«${nota}»` : ""].filter((x) => x !== "").join(" · "),
          boton: { texto: "Resolverlo", href: ruta }, primario: false, calculoSinValidar: false, orden: 0, cuando: f.creado_en,
          ...(texto(d.tipo) === "pasar_al_contador" && texto(d.traspaso) ? { devolver: { traspaso: texto(d.traspaso), aQuien: de } } : {}),
        });
      }
    } else if (f.tipo === "pregunta") {
      items.push({
        clave: `pregunta:${texto(d.comentario) || f.objeto_id}`, titulo: `${sinRol(texto(d.de_nombre)) || "Alguien"} te preguntó en ${cosa?.titulo ?? nombrePorOmision(f.objeto)}`, porque: `«${texto(d.texto)}»`,
        boton: { texto: "Responder", href: `${ruta}#comentarios` }, primario: false, calculoSinValidar: false, orden: 4, cuando: f.creado_en,
      });
    }
  }
  const novedades = filas.filter((f) => f.tipo === "novedad");
  if (novedades.length > 0) {
    const respondidas = novedades.filter((f) => f.detalle.respondida === true).length;
    items.push({
      clave: "novedades", titulo: `${plural(novedades.length, "novedad de nómina", "novedades de nómina")} (${enLista(nombresDeSedes(novedades.map((f) => f.sede_id), ctx.sedes))})`,
      porque: `${novedades.length === 1 ? "Inclúyela, pregúntale a la sede o descártala" : "Inclúyelas, pregúntale a la sede o descártalas"} antes de validar.${respondidas > 0 ? ` ${respondidas} ${respondidas === 1 ? "trae" : "traen"} la respuesta de la sede.` : ""}`,
      boton: { texto: "Verlas", href: "/modulos/nomina#novedades" }, primario: false, calculoSinValidar: false, orden: 2, cuando: "",
    });
  }
  const ica = filas.filter((f) => f.tipo === "ica_por_revisar");
  if (ica.length > 0) {
    const periodos = [...new Set(ica.map((f) => f.periodo ?? "").filter((p) => p !== ""))].sort();
    const meses = periodos.map((p) => mesLargo(p).replace(/ de \d{4}$/, ""));
    items.push({
      clave: "ica", titulo: `Revisar el ICA${meses.length > 0 ? ` de ${enLista(meses)}` : ""} (${enLista(nombresDeSedes(ica.map((f) => f.sede_id), ctx.sedes))})`,
      porque: "La plataforma lo calculó con reglas; revísalo antes de aprobarlo.", boton: { texto: "Revisarlo", href: "/modulos/impuestos" }, primario: false, calculoSinValidar: true, orden: 3, cuando: "",
    });
  }
  const ordenados = items.sort((a, b) => a.orden - b.orden || a.cuando.localeCompare(b.cuando)).map((i): ItemTeToca => ({ clave: i.clave, titulo: i.titulo, porque: i.porque, boton: i.boton, primario: i.primario, calculoSinValidar: i.calculoSinValidar, ...(i.devolver ? { devolver: i.devolver } : {}) }));
  return ordenados.map((i, k) => ({ ...i, primario: k === 0 }));
}

// ---------------------------------------------------------------------------------------------------------------
// «Esperando a otros»
// ---------------------------------------------------------------------------------------------------------------

// Una fila de esperando_a_otros() (migración 108).
export interface FilaEspera {
  tipo: string;
  objeto: string;
  objeto_id: string;
  sede_id: string | null;
  creado_en: string;
  detalle: Record<string, unknown>;
}

export interface ItemEspera {
  clave: string;
  titulo: string;
  porque: string;
  estado: string;
  href: string;
}

export function esperandoAlContador(filas: readonly FilaEspera[], ctx: Contexto & { cajas: readonly { id?: string; sede: string; dias: number }[] }): ItemEspera[] {
  const items: ItemEspera[] = [];
  const nominas = filas.filter((f) => f.tipo === "nomina_espera_a_la_duena");
  if (nominas.length > 0) {
    const periodos = [...new Set(nominas.map((f) => texto(f.detalle.periodo)).filter((p) => p !== ""))].sort();
    const meses = periodos.map((p) => mesLargo(p).replace(/ de \d{4}$/, ""));
    const primera = [...nominas].sort((a, b) => a.creado_en.localeCompare(b.creado_en))[0];
    const una = nominas.length === 1;
    items.push({
      clave: "nominas", titulo: `${una ? "Nómina" : "Nóminas"}${meses.length > 0 ? ` de ${enLista(meses)}` : ""} (${enLista(nombresDeSedes(nominas.map((f) => f.sede_id), ctx.sedes))})`,
      porque: `${una ? "La validaste" : "Las validaste"} el ${primera ? diaCorto(primera.creado_en) : ""}; ${una ? "espera" : "esperan"} a la dueña para ${una ? "autorizarla" : "autorizarlas"}.`,
      estado: "Espera a la dueña", href: "/modulos/nomina",
    });
  }
  for (const c of ctx.cajas) {
    items.push({ clave: `caja:${c.sede}`, titulo: `Caja de ${c.sede}${c.dias > 0 ? `, ${plural(c.dias, "día", "días")}` : ""}`, porque: `La cuadra la sede desde Mi sede. Sin eso, ${c.sede} no cierra.`, estado: "Espera a la sede", href: c.id ? `/cierre/${c.id}` : "/cierre" });
  }
  for (const f of filas) {
    const cosa = ctx.cosas.get(`${f.objeto}:${f.objeto_id}`);
    const ruta = cosa?.href ?? rutaPorOmision(f.objeto, f.objeto_id);
    if (f.tipo === "traspaso") {
      const para = sinRol(texto(f.detalle.para_nombre));
      items.push({
        clave: `traspaso:${f.objeto_id}`, titulo: cosa?.titulo ?? nombrePorOmision(f.objeto).replace(/^u/, "U"), porque: texto(f.detalle.tipo) === "devolver_a_la_auxiliar" ? "Se lo devolviste con tu nota." : "Lo mandaste con tu nota.",
        estado: para ? `Lo tiene ${para}` : "Espera a la sede", href: ruta,
      });
    } else if (f.tipo === "pregunta_sin_respuesta") {
      items.push({ clave: `pregunta:${f.objeto_id}`, titulo: `Tu pregunta en ${cosa?.titulo ?? nombrePorOmision(f.objeto)}`, porque: `«${texto(f.detalle.texto)}»`, estado: "Espera respuesta", href: `${ruta}#comentarios` });
    }
  }
  return items;
}

// ---------------------------------------------------------------------------------------------------------------
// La nómina de una sede, para el contador
// ---------------------------------------------------------------------------------------------------------------

export type TipoDeEstado = "problema" | "atencion" | "revisar" | "transito" | "bien";

export interface EntradaDeLaNomina {
  documento: { id: string; estado: string; validadoEn: string | null } | null;
  devuelta: { de: string; cuando: string; motivo: string } | null; // el traspaso devolver_nomina abierto
  novedadesSinDecidir: number;
  mesCerrado: boolean;
}

export interface EstadoDeLaNomina {
  tipo: TipoDeEstado;
  texto: string;
  detalle: string;
  accion: "validar" | null;
}

export function estadoDeLaNomina(e: EntradaDeLaNomina): EstadoDeLaNomina {
  if (e.mesCerrado) return { tipo: "transito", texto: "Cerrado", detalle: "El mes de la sede está cerrado.", accion: null };
  const doc = e.documento;
  if (!doc) return { tipo: "transito", texto: "Sin liquidar", detalle: "Se liquida al procesar el archivo de empleados de la sede.", accion: null };
  switch (doc.estado) {
    case "en_revision": {
      if (e.devuelta) {
        return {
          tipo: "atencion", texto: "Te la devolvió la dueña", accion: "validar",
          detalle: `${sinRol(e.devuelta.de)}, ${sinAnio(fechaHoraLarga(e.devuelta.cuando))}: «${e.devuelta.motivo}». Al validarla otra vez, vuelve a ella.`,
        };
      }
      if (doc.validadoEn) return { tipo: "transito", texto: "Espera a la dueña", detalle: `La validaste el ${diaCorto(doc.validadoEn)}.`, accion: null };
      if (e.novedadesSinDecidir > 0) {
        return { tipo: "atencion", texto: "Por validar", detalle: `Tiene ${plural(e.novedadesSinDecidir, "novedad", "novedades")} sin decidir: ${e.novedadesSinDecidir === 1 ? "decídela" : "decídelas"} antes de validar.`, accion: "validar" };
      }
      return { tipo: "revisar", texto: "Por validar", detalle: "Liquidada con las novedades que incluiste y el archivo de la sede.", accion: "validar" };
    }
    case "aprobado":
    case "en_cola":
    case "incierto":
      return { tipo: "transito", texto: "Por enviar a World Office", detalle: "La dueña la autorizó.", accion: null };
    case "confirmado":
      return { tipo: "bien", texto: "En World Office", detalle: "La dueña la autorizó y World Office la recibió.", accion: null };
    case "rechazado":
      return { tipo: "problema", texto: "Devuelto por World Office", detalle: "Mira el motivo en el documento.", accion: null };
    default:
      return { tipo: "transito", texto: "Sin liquidar", detalle: "La liquidación anterior se descartó.", accion: null };
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Una novedad en palabras (sin montos ni diagnóstico)
// ---------------------------------------------------------------------------------------------------------------

export function novedadEnPalabras(n: { tipo: string; minutos: number | null; dias: string | number | null }): string {
  const nombre = TIPOS_DE_NOVEDAD.find((t) => t.clave === n.tipo)?.nombre ?? n.tipo;
  if (n.minutos !== null && n.minutos !== undefined) {
    const h = Math.floor(n.minutos / 60);
    const m = n.minutos % 60;
    return `${nombre} · ${[h > 0 ? `${h} h` : "", m > 0 ? `${m} min` : ""].filter((x) => x !== "").join(" ") || "0 h"}`;
  }
  const dias = Number(n.dias ?? 0);
  const escrito = Number.isInteger(dias) ? String(dias) : String(dias).replace(".", ",");
  return `${nombre} · ${escrito} ${dias === 1 ? "día" : "días"}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Lo que cuesta una decisión que sale a World Office (el tope de 100 al mes; prohibición 11)
// ---------------------------------------------------------------------------------------------------------------

export function costoEnDocumentos(tope: { usados: number; limite: number } | null): string {
  if (!tope) return "Usa 1 documento del cupo del mes; no se pudo leer cuántos quedan.";
  const quedan = Math.max(0, tope.limite - tope.usados);
  if (quedan === 0) return "No quedan documentos este mes: queda en «Por enviar a World Office» hasta el mes siguiente.";
  if (quedan === 1) return "Usa el último documento que queda este mes.";
  return `Usa 1 de los ${quedan} documentos que quedan este mes.`;
}

// ---------------------------------------------------------------------------------------------------------------
// El cierre de una sede
// ---------------------------------------------------------------------------------------------------------------

// Lo que el contador hace fuera de la plataforma al cerrar (I-A15 [S]). La lista se marca en pantalla y no se guarda.
export const FUERA_DE_LA_PLATAFORMA: readonly string[] = [
  "La PILA, en el operador de PILA",
  "Provisiones, depreciación y diferidos, en World Office",
  "El balance de prueba, en World Office",
  "Bloquear el periodo en World Office",
];

// Reabrir una sede reabre cada parte del cierre, y la base deja un aviso por parte (ciclo_reabrir_periodo, 90). La
// dueña lee uno solo por sede, mes y motivo: «… reabrió octubre de 2026 en la sede Centro (5 partes del cierre)».
const AVISO_DE_PARTE = /^(.*) reabrió (.+ de \d{4}) de [a-z_]+ en la sede (.+)\. Motivo: (.*)$/s;

export function juntarReaperturas<T extends { id: string; texto: string; creado_en: string; reabierto: boolean }>(avisos: readonly T[]): T[] {
  const salida: T[] = [];
  const grupos = new Map<string, { primero: T; n: number; quien: string; mes: string; sede: string; motivo: string }>();
  for (const a of avisos) {
    const m = a.reabierto ? AVISO_DE_PARTE.exec(a.texto) : null;
    if (!m) {
      salida.push(a);
      continue;
    }
    const [, quien = "", mes = "", sede = "", motivo = ""] = m;
    const clave = `${quien}|${mes}|${sede}|${motivo}`;
    const g = grupos.get(clave);
    if (g) {
      g.n += 1;
      continue;
    }
    const nuevo = { primero: a, n: 1, quien, mes, sede, motivo };
    grupos.set(clave, nuevo);
    salida.push(a);
  }
  return salida.map((a) => {
    const g = [...grupos.values()].find((x) => x.primero === a);
    if (!g || g.n === 1) return a;
    return { ...a, texto: `${g.quien} reabrió ${g.mes} en la sede ${g.sede} (${g.n} partes del cierre). Motivo: ${g.motivo}` };
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Un caso que le pasaron: cómo llegó hasta él (DR-20, DR-21)
// ---------------------------------------------------------------------------------------------------------------

export interface PasoDelTraspaso {
  tipo: string;
  de: string;
  cuando: string;
  nota: string;
  estado: string;
  paraMi: boolean;
  para?: string;
}

export interface PasoDelHilo {
  quien: "Sede" | "Auxiliar" | "Tú" | "Dueña";
  texto: string;
}

const cuandoCorto = (instante: string): string => sinAnio(fechaHoraLarga(instante));

export function hiloDelCaso(e: { sede: { quien: string; cuando: string; dijo: string } | null; traspasos: readonly PasoDelTraspaso[] }): PasoDelHilo[] {
  if (e.traspasos.length === 0) return [];
  const pasos: PasoDelHilo[] = [];
  if (e.sede) pasos.push({ quien: "Sede", texto: `${sinRol(e.sede.quien) || "La sede"}, ${cuandoCorto(e.sede.cuando)}: «${e.sede.dijo}»` });
  const ordenados = [...e.traspasos].sort((a, b) => a.cuando.localeCompare(b.cuando));
  for (const t of ordenados) {
    if (t.tipo === "pasar_al_contador") pasos.push({ quien: "Auxiliar", texto: `${sinRol(t.de)}, ${cuandoCorto(t.cuando)}, te lo pasó${t.nota ? `: «${t.nota}»` : "."}` });
    else if (t.tipo === "devolver_a_la_auxiliar") {
      const para = sinRol(t.para ?? "") || "la auxiliar";
      pasos.push({ quien: "Tú", texto: `Se lo devolviste a ${para}, ${cuandoCorto(t.cuando)}${t.nota ? `: «${t.nota}»` : ""}.${t.estado === "abierto" ? ` Lo tiene ${para}.` : ""}` });
    }
  }
  const ultimo = ordenados.at(-1);
  if (ultimo?.tipo === "pasar_al_contador") pasos.push({ quien: "Tú", texto: ultimo.estado === "abierto" && ultimo.paraMi ? "Decides." : "Lo resolviste." });
  return pasos;
}

// ---------------------------------------------------------------------------------------------------------------
// R59 · La cabecera de «Necesita atención», plegado (maqueta 84-contador.js): «9 tuyos · 6 de la sede · 10 de la
// auxiliar». Lo que está en cero no se dice; sin nada, «Nada». Se cuenta con los grupos que ya arma agruparPorMotivo.
// ---------------------------------------------------------------------------------------------------------------

export interface CabeceraDeAtencion {
  tuyos: number;
  deLaSede: number;
  deLaAuxiliar: number;
  total: number;
  texto: string;
}

export function cabeceraDeAtencion(grupos: readonly { n: number; quien: { teToca: boolean; espera: boolean } }[]): CabeceraDeAtencion {
  const suma = (f: (g: (typeof grupos)[number]) => boolean): number => grupos.filter(f).reduce((a, g) => a + g.n, 0);
  const tuyos = suma((g) => g.quien.teToca);
  const deLaSede = suma((g) => !g.quien.teToca && g.quien.espera);
  const deLaAuxiliar = suma((g) => !g.quien.teToca && !g.quien.espera);
  const total = tuyos + deLaSede + deLaAuxiliar;
  const partes = [tuyos > 0 ? `${tuyos} ${tuyos === 1 ? "tuyo" : "tuyos"}` : "", deLaSede > 0 ? `${deLaSede} de la sede` : "", deLaAuxiliar > 0 ? `${deLaAuxiliar} de la auxiliar` : ""].filter((p) => p !== "");
  return { tuyos, deLaSede, deLaAuxiliar, total, texto: partes.length > 0 ? partes.join(" · ") : "Nada" };
}
