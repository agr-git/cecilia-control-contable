// R18 · «Tu día» de la auxiliar contable (DR-19; la maqueta aprobada, «Tu día»): cinco pasos en orden, cada uno con
// su estado y su enlace. Ningún paso se bloquea: todos son un enlace, aunque no sea su turno. Pura: sin red, sin base
// y sin reloj; los hechos llegan de `tu_dia()` y de la bitácora de hoy (lib/tu-dia.ts). Casos dorados en
// nucleo/tu-dia.test.ts.
import { fechaHoraLarga } from "./calendario";
import { origenEnPantalla, type CampoDeExplicacion } from "./palabras";
import type { Veredicto } from "./veredicto";

export interface HechosDelDia {
  // Las últimas lecturas de hoy (instantes ISO) y si la del buzón trajo correos nuevos.
  // R41.5: buzonSola es la hora de la última lectura de hoy si fue la sola (anotada así por la base), o null.
  leer: { worldOffice: string | null; buzon: string | null; buzonTrajoNuevos: boolean; buzonSola: string | null };
  coinciden: number; // por revisar que coinciden con su regla
  distintas: number; // por revisar con algo distinto
  deLasSedes: { soportes: number; recibosDistintos: number; paraMi: number };
  enviar: { porEnviar: number; devueltos: number; usados: number; limite: number };
  // Lo último que hizo hoy quien mira: aprobar y enviar (instantes ISO de la bitácora).
  hoy: { aprobo: string | null; envio: string | null };
}

// hecho: lo hizo hoy (con la hora) · nada: no hay nada que hacer · ahora: el primero por hacer · pendiente: después.
export type EstadoDePaso = "hecho" | "nada" | "ahora" | "pendiente";

export interface Paso {
  n: 1 | 2 | 3 | 4 | 5;
  titulo: string;
  detalle: string;
  estado: EstadoDePaso;
  href: string;
}

// «7:02 a. m.», en hora de Bogotá.
export function horaCorta(instante: string): string {
  return fechaHoraLarga(instante).split(", ").pop() ?? "";
}

const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;

function enLista(partes: string[]): string {
  if (partes.length <= 1) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}`;
}

export function pasosDelDia(h: HechosDelDia): { pasos: Paso[]; actual: Paso["n"] | null } {
  const quedan = `quedan ${Math.max(0, h.enviar.limite - h.enviar.usados)} de ${h.enviar.limite}`;
  type Base = Omit<Paso, "estado"> & { porHacer: boolean; hecho: boolean };

  // Paso 1 [S]: hecho si hoy se leyó World Office, salvo que después el buzón haya traído correos nuevos (una factura
  // que llega por correo suele tener su compra recién causada en World Office: conviene leer otra vez).
  const { worldOffice, buzon, buzonTrajoNuevos } = h.leer;
  const llegoDespues = worldOffice !== null && buzon !== null && buzonTrajoNuevos && Date.parse(buzon) > Date.parse(worldOffice);
  const leido = worldOffice !== null && !llegoDespues;
  const paso1: Base = {
    n: 1, titulo: "Leer lo nuevo", href: "/modulos/compras", porHacer: !leido, hecho: leido,
    detalle: leido && worldOffice
      ? `Hecho a las ${horaCorta(worldOffice)}${h.leer.buzonSola ? ` · buzón a las ${horaCorta(h.leer.buzonSola)} (sola)` : ""}`
      : llegoDespues && buzon ? `Llegó algo nuevo al buzón a las ${horaCorta(buzon)}`
      : h.leer.buzonSola ? `Buzón: hecho a las ${horaCorta(h.leer.buzonSola)} (sola). Falta World Office`
      : "De World Office y del buzón",
  };

  const aprobo = h.hoy.aprobo;
  const paso2: Base = {
    n: 2, titulo: "Aprobar lo que coincide", href: "/bandeja#coinciden", porHacer: h.coinciden > 0, hecho: h.coinciden === 0 && aprobo !== null,
    detalle: h.coinciden > 0 ? `${h.coinciden} ${h.coinciden === 1 ? "coincide" : "coinciden"} con su regla` : aprobo ? `Aprobaste a las ${horaCorta(aprobo)}` : "Nada que coincida",
  };
  const paso3: Base = {
    n: 3, titulo: "Revisar lo distinto", href: "/bandeja", porHacer: h.distintas > 0, hecho: h.distintas === 0 && aprobo !== null,
    detalle: h.distintas > 0 ? `${h.distintas} en la bandeja` : aprobo ? `Aprobaste a las ${horaCorta(aprobo)}` : "Nada distinto",
  };

  const s = h.deLasSedes;
  const deSedes = [
    s.soportes > 0 ? plural(s.soportes, "soporte", "soportes") : "",
    s.recibosDistintos > 0 ? plural(s.recibosDistintos, "recibido distinto", "recibidos distintos") : "",
    s.paraMi > 0 ? `${s.paraMi} que te ${s.paraMi === 1 ? "devolvió" : "devolvieron"} el contador` : "",
  ].filter((p) => p !== "");
  const paso4: Base = { n: 4, titulo: "Lo que mandan las sedes", href: "/de-las-sedes", porHacer: deSedes.length > 0, hecho: false, detalle: deSedes.length > 0 ? enLista(deSedes) : "Nada de las sedes" };

  const e = h.enviar;
  const porEnviar = e.porEnviar > 0 || e.devueltos > 0;
  const paso5: Base = {
    n: 5, titulo: "Enviar a World Office", href: "/salida", porHacer: porEnviar, hecho: !porEnviar && h.hoy.envio !== null,
    detalle: e.porEnviar > 0
      ? `${e.porEnviar} por enviar · ${quedan}`
      : e.devueltos > 0
        ? `${plural(e.devueltos, "devuelto", "devueltos")} por World Office · ${quedan}`
        : h.hoy.envio
          ? `Enviaste a las ${horaCorta(h.hoy.envio)} · ${quedan}`
          : `Nada por enviar · ${quedan}`,
  };

  const bases = [paso1, paso2, paso3, paso4, paso5];
  const actual = bases.find((p) => p.porHacer)?.n ?? null;
  const pasos: Paso[] = bases.map(({ porHacer, hecho, ...p }) => ({
    ...p,
    estado: p.n === actual ? "ahora" : porHacer ? "pendiente" : hecho ? "hecho" : "nada",
  }));
  return { pasos, actual };
}

// «Por qué tiene estos valores» (DR-19): la cuenta, la sede con su centro de costo y el total, cada uno con su
// origen, a partir de la explicación que guardó el motor. Lo que la explicación no trae se dice, no se inventa.
export interface ValorConSuPorque {
  que: "Cuenta" | "Sede y centro de costo" | "Total";
  valor: string;
  origen: string;
  detalle: string;
  sugerido: boolean;
}

const SIN_DATO = { valor: "Sin dato", origen: "No lo dice el documento", detalle: "", sugerido: false };
type Campo = Pick<CampoDeExplicacion, "campo" | "valor" | "origen" | "detalle">;

function origenDe(c: Campo): { origen: string; sugerido: boolean } {
  const sugerido = c.origen === "sugerencia" || c.origen === "historial";
  if (c.origen === "sugerencia") return { origen: "Sugerido por el modelo de lenguaje", sugerido };
  const origen = origenEnPantalla(c.origen);
  return { origen: sugerido ? `Sugerido: ${origen.charAt(0).toLowerCase()}${origen.slice(1)}` : origen, sugerido };
}

// `totalDelDocumento` (#43): el total que guardó el documento, en pesos, para cuando la explicación no trae el suyo.
export function porQueTieneEstosValores(campos: readonly Campo[], totalDelDocumento?: string): ValorConSuPorque[] {
  const de = (nombre: string): Campo | undefined => campos.find((c) => c.campo === nombre);

  const cuenta = de("Cuenta") ?? de("Cuenta sugerida");
  const causada = de("Causada por World Office");
  const filaCuenta: ValorConSuPorque = cuenta
    ? { que: "Cuenta", valor: cuenta.valor, detalle: cuenta.detalle, ...origenDe(cuenta) }
    : causada
      ? { que: "Cuenta", valor: "La del producto en World Office", origen: origenEnPantalla("world_office"), detalle: "World Office causó la compra con la cuenta de cada producto", sugerido: false }
      : { que: "Cuenta", ...SIN_DATO };

  const sede = de("Sede");
  const centro = de("Centro de costo");
  const filaSede: ValorConSuPorque = sede || centro
    ? {
        que: "Sede y centro de costo",
        valor: [sede?.valor, centro?.valor].filter((v) => v).join(" · "),
        detalle: (sede ?? centro)?.detalle ?? "",
        ...origenDe((sede ?? centro) as Campo),
      }
    : { que: "Sede y centro de costo", ...SIN_DATO };

  const total = de("Total") ?? de("Neto") ?? de("ICA del mes");
  const filaTotal: ValorConSuPorque = total
    ? { que: "Total", valor: total.valor, detalle: total.detalle, ...origenDe(total) }
    : totalDelDocumento
      ? { que: "Total", valor: totalDelDocumento, origen: "Calculado", detalle: "La suma de sus débitos, igual a la de sus créditos: la base no guarda un documento descuadrado", sugerido: false }
      : { que: "Total", ...SIN_DATO };

  return [filaCuenta, filaSede, filaTotal];
}

// R53 · Documento limpio: la tarjeta de arriba con cuatro datos (cuenta, centro de costo, sede y total), cada uno con
// su origen. Sale de «Por qué tiene estos valores» y de los renglones del documento. «Cambiar» corrige los renglones
// de la cuenta: los que no toman su cuenta de un parámetro (el IVA, la retención y el proveedor sí); si todos la toman
// de un parámetro (una nómina), todos. D171 [S], opción A: con más de una cuenta, «n cuentas», y «Cambiar» abre cada
// renglón con su desplegable, como en «Líneas».
export interface RenglonDeArriba {
  id: string;
  orden: number;
  cuenta: string;
  centro: string;
  descripcion: string;
  /** El origen de la línea (`lineas.explicacion.origen`). */
  origen: string;
  /** Si se corrigió, el origen que tenía antes de la primera corrección (`explicacion.antes.origen`). */
  origenAntes: string;
}

export interface DatoDeArriba {
  que: "Cuenta" | "Centro de costo" | "Sede" | "Total";
  valor: string;
  origen: string;
  sugerido: boolean;
}

const DE_PARAMETRO = new Set(["parametro", "calculo"]);

export function datosDeArriba(entrada: {
  campos: readonly Campo[];
  correcciones: readonly { campo: string; antes: string; despues: string; quien: string }[];
  sede: string;
  lineas: readonly RenglonDeArriba[];
  total?: string;
  nombreDeCuenta?: (codigo: string) => string;
}): { datos: [DatoDeArriba, DatoDeArriba, DatoDeArriba, DatoDeArriba]; renglones: RenglonDeArriba[]; cuentas: number } {
  const { campos, correcciones, lineas } = entrada;
  const corregido = (campo: string): boolean => correcciones.some((c) => c.campo === campo);
  const deCampo = (nombre: string): Campo | undefined => campos.find((c) => c.campo === nombre);
  const [cuentaHoy, , totalHoy] = porQueTieneEstosValores(
    [...[...correcciones].reverse().map((c) => ({ campo: c.campo, valor: c.despues, origen: "correccion", detalle: "" })), ...campos],
    entrada.total,
  ) as [ValorConSuPorque, ValorConSuPorque, ValorConSuPorque];

  const efectivo = (l: RenglonDeArriba): string => (l.origen === "correccion" && l.origenAntes ? l.origenAntes : l.origen);
  const propios = lineas.filter((l) => !DE_PARAMETRO.has(efectivo(l)));
  const renglones = [...(propios.length > 0 ? propios : lineas)];
  const distintos = (de: (l: RenglonDeArriba) => string): string[] => [...new Set(renglones.map(de).filter((v) => v !== ""))];
  const origenUnico = (): { origen: string; sugerido: boolean } | null => {
    const origenes = [...new Set(renglones.map((l) => l.origen))];
    return origenes.length === 1 && origenes[0] ? origenDe({ campo: "", valor: "", origen: origenes[0], detalle: "" }) : null;
  };
  const sinDato = (que: DatoDeArriba["que"]): DatoDeArriba => ({ que, valor: SIN_DATO.valor, origen: SIN_DATO.origen, sugerido: false });

  // Cuenta: el valor, de los renglones (con el nombre del catálogo); el origen, el de hoy.
  const cuentas = distintos((l) => l.cuenta);
  const nombreDe = (codigo: string): string => {
    const nombre = entrada.nombreDeCuenta?.(codigo) ?? "";
    return nombre ? `${codigo} · ${nombre}` : codigo;
  };
  // Con una cuenta, el origen de hoy; con varias, el de sus renglones si es uno solo (si no, cada uno en «Líneas»).
  const deHoy = cuentaHoy.valor !== SIN_DATO.valor && cuentas.length <= 1;
  const sugeridoEnAlguno = renglones.some((l) => ["sugerencia", "historial"].includes(efectivo(l)));
  const origenCuenta = deHoy ? { origen: cuentaHoy.origen, sugerido: cuentaHoy.sugerido } : origenUnico() ?? { origen: "Cada renglón con el suyo, en «Líneas»", sugerido: sugeridoEnAlguno };
  const cuenta: DatoDeArriba = cuentas.length === 0
    ? { que: "Cuenta", valor: cuentaHoy.valor, origen: cuentaHoy.origen, sugerido: cuentaHoy.sugerido }
    : {
        que: "Cuenta",
        valor: cuentas.length === 1 ? nombreDe(cuentas[0] ?? "") : plural(cuentas.length, "cuenta", "cuentas"),
        origen: origenCuenta.origen,
        sugerido: origenCuenta.sugerido,
      };

  // Centro de costo: el de los renglones; el origen, la corrección, el que guardó el motor o el de los renglones.
  const centros = distintos((l) => l.centro);
  const campoCentro = deCampo("Centro de costo");
  const origenCentro = corregido("Centro de costo")
    ? { origen: origenEnPantalla("correccion"), sugerido: false }
    : campoCentro
      ? origenDe(campoCentro)
      : origenUnico();
  const centro: DatoDeArriba = centros.length === 0
    ? campoCentro
      ? { que: "Centro de costo", valor: campoCentro.valor, ...origenDe(campoCentro) }
      : sinDato("Centro de costo")
    : {
        que: "Centro de costo",
        valor: centros.length === 1 ? (centros[0] ?? "") : plural(centros.length, "centro de costo", "centros de costo"),
        origen: origenCentro?.origen ?? "Cada renglón con el suyo, en «Líneas»",
        sugerido: origenCentro?.sugerido ?? false,
      };

  // Sede: la que decidió el motor, con su origen; si no lo dice, la del documento.
  const campoSede = deCampo("Sede");
  const sede: DatoDeArriba = campoSede
    ? { que: "Sede", valor: campoSede.valor, ...origenDe(campoSede) }
    : entrada.sede
      ? { que: "Sede", valor: entrada.sede, origen: "La sede del documento", sugerido: false }
      : sinDato("Sede");

  const total: DatoDeArriba = { que: "Total", valor: totalHoy.valor, origen: totalHoy.origen, sugerido: totalHoy.sugerido };
  return { datos: [cuenta, centro, sede, total], renglones, cuentas: cuentas.length };
}

// R21: cuántos de lo aprobado van a salir hacia World Office. Una compra que World Office ya causó («wo:») y se aprobó
// sin corrección queda revisada y no sale (`aprobarDocumentos`, R2); mientras corre la ventana de «Deshacer» sigue
// aprobada y no debe contarse como «por enviar».
export function cuantosVanPorEnviar(docs: readonly { llave_origen: string | null; explicacion: unknown }[]): number {
  return docs.filter((d) => {
    if (!String(d.llave_origen ?? "").startsWith("wo:")) return true;
    const datos = (d.explicacion as { datos?: { correccion?: unknown } } | null)?.datos;
    return datos?.correccion === "si";
  }).length;
}

// ---------------------------------------------------------------------------------------------------------------
// R59 · La limpieza (maqueta 88-auxiliar.js): una sola lista de cinco pasos; el que sigue viene abierto y tocar otro
// lo abre (?paso=n, sin JavaScript). Y la frase de veredicto de «De las sedes».
// ---------------------------------------------------------------------------------------------------------------

/** El paso que viene abierto: el pedido en la dirección (?paso=1…5) o, si no, el que sigue; null si terminó el día. */
export function pasoAbierto(actual: Paso["n"] | null, pedido: string | string[] | undefined): Paso["n"] | null {
  const v = Array.isArray(pedido) ? pedido[0] : pedido;
  const n = Number(v);
  if (v !== undefined && Number.isInteger(n) && n >= 1 && n <= 5) return n as Paso["n"];
  return actual;
}

/** «4 por revisar. 3 esperan a la sede.»: lo nuevo, lo que dijeron las sedes y lo que devolvió el contador. */
export function veredictoDeLasSedes(n: { nuevos: number; dijeron: number; delContador: number; devueltos: number }): Veredicto {
  const porRevisar = n.nuevos + n.dijeron + n.delContador;
  const espera = n.devueltos > 0 ? `${n.devueltos} ${n.devueltos === 1 ? "espera" : "esperan"} a la sede.` : "";
  if (porRevisar === 0 && !espera) return { tono: "bien", frase: "Nada de las sedes por revisar." };
  if (porRevisar === 0) return { tono: "transito", frase: "Nada por revisar.", complemento: espera };
  return { tono: "revisar", frase: `${porRevisar} por revisar.`, ...(espera ? { complemento: espera } : {}) };
}
