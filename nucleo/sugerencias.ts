// Sugerencia del modelo de lenguaje para un renglón sin regla: qué se le pregunta y cómo se valida lo que
// responde. Funciones puras; la llamada al modelo vive en lib/modelo.ts, fuera de los motores.
// El modelo solo elige una cuenta y un centro de costo entre candidatos del catálogo. Nunca fija ni escribe un
// monto: el esquema no tiene dónde, y una respuesta con un campo de más se descarta entera.
import { z } from "zod";

// Cambia cuando cambia el texto de la petición: cada sugerencia guardada dice con cuál se pidió.
export const VERSION_PROMPT = "sugerencia-cuenta-v1";

export interface Candidato {
  codigo: string;
  nombre: string;
}

export interface Candidatos {
  cuentas: Candidato[];
  centros: Candidato[];
}

interface FilaDeCatalogo {
  tipo: string;
  codigo: string;
  nombre?: string;
}

// SUPUESTO sin validar por un contador: una compra sin regla va a inventarios (1435) o a un gasto de operación
// (51), nunca a nómina (5105) ni a impuestos (5115). Es la «lista corta» que ve el modelo.
const esCuentaCandidata = (codigo: string): boolean => codigo.startsWith("1435") || (codigo.startsWith("51") && !codigo.startsWith("5105") && !codigo.startsWith("5115"));

// Los candidatos salen del catálogo traído de World Office. El centro de costo de la sede que cargó va primero.
export function candidatosDe(catalogo: readonly FilaDeCatalogo[], centroDeLaSede: string): Candidatos {
  const porCodigo = (a: Candidato, b: Candidato): number => a.codigo.localeCompare(b.codigo);
  const cuentas = catalogo.filter((c) => c.tipo === "cuenta" && esCuentaCandidata(c.codigo)).map((c) => ({ codigo: c.codigo, nombre: c.nombre ?? "" })).sort(porCodigo);
  const centros = catalogo.filter((c) => c.tipo === "centro_costo").map((c) => ({ codigo: c.codigo, nombre: c.nombre ?? "" })).sort(porCodigo);
  return { cuentas, centros: [...centros.filter((c) => c.codigo === centroDeLaSede), ...centros.filter((c) => c.codigo !== centroDeLaSede)] };
}

export interface Peticion {
  sistema: string;
  usuario: string;
}

// Lo que ve el modelo: la descripción del renglón, el nombre del proveedor y los candidatos.
// No ve identificaciones, montos, cantidades ni nada de nómina (docs/prd.md, punto ciego 32).
export function peticionDeSugerencia(renglon: { proveedor: string; item: string }, candidatos: Candidatos): Peticion {
  const lista = (filas: readonly Candidato[]): string => filas.map((c) => `- ${c.codigo}: ${c.nombre}`).join("\n");
  return {
    sistema: [
      "Ayudas a un contador de una cadena de restaurantes en Colombia a clasificar un renglón de una factura de compra.",
      "Elige exactamente una cuenta contable y un centro de costo de las listas que recibes, por su código.",
      "No inventes códigos, no escribas montos y no agregues explicaciones. Si dudas del centro de costo, elige el primero de la lista: es el de la sede que recibió la compra.",
      "Tu respuesta es solo una sugerencia: una persona la revisa antes de aprobarla.",
    ].join(" "),
    usuario: [
      `Proveedor: ${renglon.proveedor}`,
      `Renglón de la factura: ${renglon.item}`,
      "",
      "Cuentas posibles:",
      lista(candidatos.cuentas),
      "",
      "Centros de costo posibles:",
      lista(candidatos.centros),
    ].join("\n"),
  };
}

// El mismo esquema, dos veces: como JSON Schema para pedírselo al modelo y como Zod para validarlo en el servidor.
export const ESQUEMA_JSON_DE_SUGERENCIA = {
  type: "object",
  properties: {
    cuenta: { type: "string", description: "Código de una de las cuentas posibles" },
    centro_costo: { type: "string", description: "Código de uno de los centros de costo posibles" },
  },
  required: ["cuenta", "centro_costo"],
  additionalProperties: false,
} as const;

export const EsquemaDeSugerencia = z.strictObject({ cuenta: z.string().min(1).max(40), centro_costo: z.string().min(1).max(40) });
export type Sugerencia = z.infer<typeof EsquemaDeSugerencia>;

export type SugerenciaValidada = { ok: true; sugerencia: Sugerencia } | { ok: false; razon: string };

// Lo que llega de la API es texto; se lee como JSON sin confiar en su forma.
export function comoJson(respuesta: unknown): unknown {
  if (typeof respuesta !== "string") return respuesta;
  try {
    return JSON.parse(respuesta) as unknown;
  } catch {
    return undefined;
  }
}

// Tres filtros, en orden: el esquema (ni un campo de más, ni un monto), los candidatos que se le ofrecieron y
// el catálogo vigente. Lo que no pasa no llega a ningún documento: el renglón queda «sin regla».
export function validarSugerencia(respuesta: unknown, candidatos: Candidatos, catalogo: readonly FilaDeCatalogo[]): SugerenciaValidada {
  const leida = EsquemaDeSugerencia.safeParse(comoJson(respuesta));
  if (!leida.success) return { ok: false, razon: "La respuesta del modelo no tiene la forma pedida: solo puede traer una cuenta y un centro de costo." };
  const { cuenta, centro_costo } = leida.data;
  if (!candidatos.cuentas.some((c) => c.codigo === cuenta)) return { ok: false, razon: `La cuenta ${cuenta} no estaba entre las cuentas ofrecidas al modelo.` };
  if (!candidatos.centros.some((c) => c.codigo === centro_costo)) return { ok: false, razon: `El centro de costo ${centro_costo} no estaba entre los ofrecidos al modelo.` };
  if (!catalogo.some((c) => c.tipo === "cuenta" && c.codigo === cuenta)) return { ok: false, razon: `La cuenta ${cuenta} no está en el catálogo.` };
  if (!catalogo.some((c) => c.tipo === "centro_costo" && c.codigo === centro_costo)) return { ok: false, razon: `El centro de costo ${centro_costo} no está en el catálogo.` };
  return { ok: true, sugerencia: { cuenta, centro_costo } };
}

// ---------------------------------------------------------------------------------------------
// Confianza de una sugerencia (fase 3 del rediseño)
// ---------------------------------------------------------------------------------------------
// No la dice el modelo: sale de lo que personas ya aprobaron, y cualquiera puede comprobarla contra la base.
//   alta  el mismo proveedor tiene renglones aprobados por una persona en esa cuenta;
//   media el proveedor no la ha usado, pero un renglón parecido (comparte una palabra que importa) ya se aprobó en ella;
//   baja  nada aprobado la respalda.
// Se calcula al sugerir y se guarda con la sugerencia: dice lo que se sabía en ese momento.

export type NivelDeConfianza = "alta" | "media" | "baja";
export interface Confianza {
  nivel: NivelDeConfianza;
  porque: string;
}
export interface RenglonAprobado {
  proveedor: string; // identificación del tercero
  descripcion: string;
  cuenta: string;
}

// Palabras que no dicen qué se compró: unidades, empaques y conectores.
const SIN_PESO = new Set([
  "para", "por", "con", "sin", "del", "las", "los", "una", "uno", "tipo", "unidad", "unidades", "libra", "libras", "kilo", "kilos", "gramo", "gramos",
  "litro", "litros", "galon", "galones", "paquete", "paquetes", "caja", "cajas", "bolsa", "bolsas", "ciento", "docena", "bulto", "bultos", "mes",
]);
const palabrasDe = (texto: string): Set<string> =>
  new Set(texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z0-9ñ]+/).filter((p) => p.length >= 4 && !SIN_PESO.has(p) && !/^\d+$/.test(p)));

export function confianzaDe(sugerencia: { proveedor: string; item: string; cuenta: string }, aprobados: readonly RenglonAprobado[]): Confianza {
  const enLaCuenta = aprobados.filter((r) => r.cuenta === sugerencia.cuenta);
  const delProveedor = enLaCuenta.filter((r) => r.proveedor === sugerencia.proveedor).length;
  if (delProveedor > 0) {
    return { nivel: "alta", porque: `Este proveedor ya tiene ${delProveedor} ${delProveedor === 1 ? "renglón aprobado" : "renglones aprobados"} en la cuenta ${sugerencia.cuenta}.` };
  }
  const buscadas = palabrasDe(sugerencia.item);
  const parecidos = enLaCuenta
    .filter((r) => [...palabrasDe(r.descripcion)].some((p) => buscadas.has(p)))
    .map((r) => r.descripcion)
    .sort((a, b) => a.localeCompare(b, "es"));
  if (parecidos[0] !== undefined) {
    return { nivel: "media", porque: `La cuenta ${sugerencia.cuenta} ya se aprobó para un renglón parecido: «${parecidos[0]}».` };
  }
  return { nivel: "baja", porque: "Nada aprobado antes respalda esta cuenta: este proveedor no la ha usado y no hay renglones parecidos en ella." };
}

// ---------------------------------------------------------------------------------------------
// Sugerencia por historial (R9, decisión 0005 j)
// ---------------------------------------------------------------------------------------------
// La sugerencia de cuenta sale de un script, no de un modelo. Busca, entre lo que personas aprobaron:
//   1. el mismo proveedor con el mismo renglón (palabras normalizadas iguales): la cuenta con más aprobaciones;
//   2. si no, un renglón parecido de cualquier proveedor (comparte palabras que importan): el que comparte más
//      palabras y, a igual parecido, la cuenta con más aprobaciones.
// Solo cuentas de la lista corta de candidatos; el centro de costo es el de la sede (el primero de la lista). Sin
// candidato devuelve nulo y el renglón queda «sin regla». A igual cuenta gana el código menor: no depende del orden.
export const POR_HISTORIAL = "historial de lo aprobado";
export const VERSION_HISTORIAL = "historial-v1";

export interface SugerenciaPorHistorial {
  cuenta: string;
  centro_costo: string;
  veces: number;
  porque: string;
}

const renglonNormalizado = (texto: string): string => [...palabrasDe(texto)].sort().join(" ");
const vecesEnPalabras = (n: number): string => (n === 1 ? "1 vez" : `${n} veces`);

export function sugerirPorHistorial(renglon: { proveedor: string; item: string }, candidatos: Candidatos, aprobados: readonly RenglonAprobado[]): SugerenciaPorHistorial | null {
  const centro = candidatos.centros[0]?.codigo;
  if (!centro) return null;
  const cuentasPosibles = new Set(candidatos.cuentas.map((c) => c.codigo));
  const utiles = aprobados.filter((r) => cuentasPosibles.has(r.cuenta));
  const mejorCuenta = (filas: readonly RenglonAprobado[]): { cuenta: string; veces: number } | null => {
    const conteo = new Map<string, number>();
    for (const f of filas) conteo.set(f.cuenta, (conteo.get(f.cuenta) ?? 0) + 1);
    const orden = [...conteo.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return orden[0] ? { cuenta: orden[0][0], veces: orden[0][1] } : null;
  };

  const buscado = renglonNormalizado(renglon.item);
  if (buscado !== "") {
    const mismos = utiles.filter((r) => r.proveedor === renglon.proveedor && renglonNormalizado(r.descripcion) === buscado);
    const mejor = mejorCuenta(mismos);
    if (mejor) return { ...mejor, centro_costo: centro, porque: `Así se aprobó ${vecesEnPalabras(mejor.veces)} para este proveedor y este renglón.` };
  }

  const palabras = palabrasDe(renglon.item);
  if (palabras.size === 0) return null;
  const conParecido = utiles
    .map((r) => ({ r, comunes: [...palabrasDe(r.descripcion)].filter((p) => palabras.has(p)).length }))
    .filter((x) => x.comunes > 0);
  const maximo = Math.max(0, ...conParecido.map((x) => x.comunes));
  if (maximo === 0) return null;
  const masParecidos = conParecido.filter((x) => x.comunes === maximo).map((x) => x.r);
  const mejor = mejorCuenta(masParecidos);
  if (!mejor) return null;
  const ejemplo = masParecidos.filter((r) => r.cuenta === mejor.cuenta).map((r) => r.descripcion).sort((a, b) => a.localeCompare(b, "es"))[0] ?? "";
  return { ...mejor, centro_costo: centro, porque: `Así se aprobó ${vecesEnPalabras(mejor.veces)} para un renglón parecido: «${ejemplo}».` };
}

export const NIVEL_EN_PANTALLA: Record<NivelDeConfianza, string> = { alta: "Alta", media: "Media", baja: "Baja" };
export const esNivelDeConfianza = (valor: unknown): valor is NivelDeConfianza => valor === "alta" || valor === "media" || valor === "baja";
