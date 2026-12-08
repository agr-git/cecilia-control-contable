// La cuenta y el centro de costo de los renglones que ninguna regla cubre. Desde R9 (decisión 0005, j) primero un
// script: el historial de lo que personas aprobaron (nucleo/sugerencias.ts, sugerirPorHistorial), con la confianza
// calculada de la fase 3. Solo si el script no tiene candidato y la empresa activó el modelo, se le pregunta al
// modelo; su respuesta se valida contra el esquema y el catálogo (B8). Corre en el servidor, fuera del motor: el
// motor recibe después las sugerencias ya validadas.
// Al modelo le llegan la descripción del renglón, el nombre del proveedor y una lista corta del catálogo;
// nunca una identificación, un monto ni una cantidad. Lo que no pasa la validación no toca ningún documento.
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizar } from "../motores/lectura";
import type { CatalogoEntrada, RenglonPorSugerir, SedeEntrada, SugerenciaEntrada } from "../motores/tipos";
import type { RegistroDeSugerencia } from "../nucleo/ciclo";
import {
  candidatosDe, comoJson, confianzaDe, ESQUEMA_JSON_DE_SUGERENCIA, peticionDeSugerencia, POR_HISTORIAL, sugerirPorHistorial, validarSugerencia, VERSION_HISTORIAL, VERSION_PROMPT,
  type RenglonAprobado,
} from "../nucleo/sugerencias";
import { pedirSinFallar, type Modelo } from "./modelo";

export interface Sugeridos {
  sugerencias: SugerenciaEntrada[]; // las que pasaron: van al motor
  registro: RegistroDeSugerencia[]; // todas las respuestas, para guardarlas
}

// De dónde lee lo que necesita: lo aprobado por personas y una sugerencia del modelo ya guardada para el mismo renglón.
export interface FuentesDeSugerencia {
  aprobados(): Promise<RenglonAprobado[]>;
  previa(renglon: { proveedor: string; item: string; sede_id: string }): Promise<{ modelo: string; respuesta: unknown } | null>;
}

// Los renglones de compras que una persona aprobó (no los que se aprobaron solos), con su proveedor y su cuenta:
// de ahí salen la sugerencia por historial y la confianza (nucleo/sugerencias.ts). Solo lo que puede ver quien procesa.
async function renglonesAprobados(cliente: SupabaseClient): Promise<RenglonAprobado[]> {
  const { data: documentos } = await cliente
    .from("documentos").select("id, tercero")
    .eq("modulo", "compras").eq("aprobacion_automatica", false).not("aprobado_por", "is", null).in("estado", ["aprobado", "en_cola", "incierto", "confirmado"])
    .limit(2000);
  const terceroDe = new Map((documentos ?? []).map((d) => [String(d.id), String(d.tercero ?? "")]));
  const ids = [...terceroDe.keys()];
  const grupos: string[][] = [];
  for (let k = 0; k < ids.length; k += 60) grupos.push(ids.slice(k, k + 60));
  const lecturas = await Promise.all(grupos.map((grupo) => cliente.from("lineas").select("documento_id, cuenta, descripcion").in("documento_id", grupo).limit(5000)));
  return lecturas.flatMap(({ data }) => (data ?? []).map((l) => ({ proveedor: terceroDe.get(String(l.documento_id)) ?? "", descripcion: String(l.descripcion ?? ""), cuenta: String(l.cuenta) })));
}

export const fuentesDeLaBase = (cliente: SupabaseClient): FuentesDeSugerencia => ({
  aprobados: () => renglonesAprobados(cliente),
  previa: async (r) => {
    const { data } = await cliente
      .from("sugerencias").select("modelo, respuesta")
      .eq("proveedor", r.proveedor).eq("item", r.item).eq("sede_id", r.sede_id).eq("valida", true).eq("version_prompt", VERSION_PROMPT)
      .order("creada_en", { ascending: false }).limit(1);
    const fila = data?.[0];
    return fila ? { modelo: String(fila.modelo), respuesta: fila.respuesta as unknown } : null;
  },
});

const TOPE_POR_CORRIDA = 25; // renglones distintos por corrida: lo demás queda «sin regla» y se procesa otra vez

export function sugerirRenglones(
  cliente: SupabaseClient, modelo: Modelo | null, porSugerir: readonly RenglonPorSugerir[], catalogo: readonly CatalogoEntrada[], sedes: readonly SedeEntrada[],
): Promise<Sugeridos> {
  return sugerirConFuentes(fuentesDeLaBase(cliente), modelo, porSugerir, catalogo, sedes);
}

export async function sugerirConFuentes(
  fuentes: FuentesDeSugerencia, modelo: Modelo | null, porSugerir: readonly RenglonPorSugerir[], catalogo: readonly CatalogoEntrada[], sedes: readonly SedeEntrada[],
): Promise<Sugeridos> {
  const salida: Sugeridos = { sugerencias: [], registro: [] };
  const vistos = new Map<string, SugerenciaEntrada | null>();
  let aprobados: RenglonAprobado[] | null = null;
  const conConfianza = async (sugerencia: SugerenciaEntrada): Promise<SugerenciaEntrada> => {
    aprobados ??= await fuentes.aprobados();
    const confianza = confianzaDe(sugerencia, aprobados);
    return { ...sugerencia, confianza: confianza.nivel, confianza_porque: confianza.porque };
  };

  for (const renglon of porSugerir) {
    const sede = sedes.find((s) => s.id === renglon.sede_id);
    if (!sede) continue;
    const clave = `${renglon.proveedor}|${normalizar(renglon.item)}|${sede.id}`;
    if (vistos.has(clave)) continue;
    if (vistos.size >= TOPE_POR_CORRIDA) break;
    vistos.set(clave, null);
    const candidatos = candidatosDe(catalogo, sede.centro_costo_wo);
    if (candidatos.cuentas.length === 0 || candidatos.centros.length === 0) continue;

    // 1. El script: el historial de lo aprobado. Su confianza es la de la fase 3; su porqué, el del historial.
    aprobados ??= await fuentes.aprobados();
    const delHistorial = sugerirPorHistorial({ proveedor: renglon.proveedor, item: renglon.item }, candidatos, aprobados);
    if (delHistorial) {
      const elegida = { cuenta: delHistorial.cuenta, centro_costo: delHistorial.centro_costo };
      const validada = validarSugerencia(elegida, candidatos, catalogo);
      if (validada.ok) {
        const nivel = confianzaDe({ proveedor: renglon.proveedor, item: renglon.item, cuenta: elegida.cuenta }, aprobados).nivel;
        const sugerencia: SugerenciaEntrada = {
          proveedor: renglon.proveedor, item: renglon.item, sede_id: sede.id, ...validada.sugerencia, modelo: POR_HISTORIAL, version_prompt: VERSION_HISTORIAL,
          confianza: nivel, confianza_porque: delHistorial.porque,
        };
        vistos.set(clave, sugerencia);
        salida.sugerencias.push(sugerencia);
        salida.registro.push({
          fuente_id: renglon.fuente_id, sede_id: sede.id, proveedor: renglon.proveedor, item: renglon.item, version_prompt: VERSION_HISTORIAL, candidatos,
          modelo: POR_HISTORIAL, respuesta: validada.sugerencia, valida: true, razon: delHistorial.porque, confianza: nivel, confianza_porque: delHistorial.porque,
        });
        continue;
      }
    }

    // 2. Sin candidato del script: solo si la empresa activó el modelo. Con el modelo apagado no se llama a nadie
    // ni se reutiliza lo que respondió antes: el renglón queda «sin regla».
    if (!modelo) continue;
    const base = { fuente_id: renglon.fuente_id, sede_id: sede.id, proveedor: renglon.proveedor, item: renglon.item, version_prompt: VERSION_PROMPT, candidatos };

    // Una sugerencia ya guardada para el mismo renglón y la misma sede se reutiliza: no se llama otra vez al modelo.
    const previa = await fuentes.previa({ proveedor: renglon.proveedor, item: renglon.item, sede_id: sede.id });
    if (previa) {
      const validada = validarSugerencia(previa.respuesta, candidatos, catalogo);
      if (validada.ok) {
        // La confianza se calcula otra vez: dice lo que se sabe hoy, no lo que se sabía la primera vez.
        const sugerencia = await conConfianza({ proveedor: renglon.proveedor, item: renglon.item, sede_id: sede.id, ...validada.sugerencia, modelo: previa.modelo, version_prompt: VERSION_PROMPT });
        vistos.set(clave, sugerencia);
        salida.sugerencias.push(sugerencia);
        salida.registro.push({ ...base, modelo: previa.modelo, respuesta: validada.sugerencia, valida: true, razon: "Reutilizada de una sugerencia anterior: no se llamó otra vez al modelo.", ...confianzaDelRegistro(sugerencia) });
        continue;
      }
    }

    // El nombre del proveedor viaja; su identificación, no.
    const pedido = await pedirSinFallar(modelo, peticionDeSugerencia({ proveedor: renglon.nombre, item: renglon.item }, candidatos), ESQUEMA_JSON_DE_SUGERENCIA);
    if (!pedido) continue; // el modelo no respondió: el renglón queda «sin regla»
    const validada = validarSugerencia(pedido.respuesta, candidatos, catalogo);
    const leida = comoJson(pedido.respuesta);
    const respuesta = leida === undefined || leida === null ? { texto: String(pedido.respuesta).slice(0, 2000) } : leida;
    if (!validada.ok) {
      salida.registro.push({ ...base, modelo: modelo.nombre, respuesta, valida: false, razon: validada.razon });
      continue;
    }
    const sugerencia = await conConfianza({ proveedor: renglon.proveedor, item: renglon.item, sede_id: sede.id, ...validada.sugerencia, modelo: modelo.nombre, version_prompt: VERSION_PROMPT });
    vistos.set(clave, sugerencia);
    salida.sugerencias.push(sugerencia);
    salida.registro.push({ ...base, modelo: modelo.nombre, respuesta: validada.sugerencia, valida: true, razon: null, ...confianzaDelRegistro(sugerencia) });
  }
  return salida;
}

const confianzaDelRegistro = (s: SugerenciaEntrada): { confianza?: SugerenciaEntrada["confianza"]; confianza_porque?: string } =>
  s.confianza ? { confianza: s.confianza, ...(s.confianza_porque ? { confianza_porque: s.confianza_porque } : {}) } : {};
