// Agrega una vigencia nueva a un parámetro, con la sesión de quien la agrega. Solo corre en el servidor.
// Un parámetro no se edita ni se borra: la base solo deja insertar, y solo al contador o a la dueña.
// El valor nuevo rige para los documentos fechados desde su fecha de inicio; los anteriores no cambian, porque
// cada motor toma la vigencia que corresponde a la fecha del documento.
import type { SupabaseClient } from "@supabase/supabase-js";
import { nombreDeParametro, unidadDeClaveNueva, validarVigencia } from "../nucleo/parametros";

export interface VigenciaPedida {
  clave: string;
  valor: string;
  vigente_desde: string;
  fuente: string;
  estado: string;
}

export type ResultadoDeAgregar = { ok: true; clave: string; nombre: string; valor: string; unidad: string } | { ok: false; mensaje: string };

export async function agregarVigencia(cliente: SupabaseClient, perfil: { id: string; empresa_id: string }, pedida: VigenciaPedida): Promise<ResultadoDeAgregar> {
  const clave = pedida.clave.trim();
  if (clave === "") return { ok: false, mensaje: "Elige el parámetro." };

  // La unidad es la que ya tiene el parámetro. Una clave nueva solo se abre para lo que nace con una sede o un producto.
  const { data: previas, error: errorAlLeer } = await cliente.from("parametros").select("unidad, vigente_desde").eq("clave", clave).order("vigente_desde", { ascending: false }).limit(50);
  if (errorAlLeer) return { ok: false, mensaje: "No se pudieron leer los parámetros." };
  const unidad = previas && previas.length > 0 ? String(previas[0]?.unidad ?? "") : unidadDeClaveNueva(clave);
  if (!unidad) return { ok: false, mensaje: "Ese parámetro no existe. Solo se abre uno nuevo para la tarifa de ICA de un municipio (ica.tarifa. y el código de cinco dígitos del municipio), la tolerancia de inventarios de un producto o los prefijos de World Office (wo.prefijo.causacion_dian y wo.prefijo.gastos_bancarios)." };

  const revisada = validarVigencia({ clave, unidad, valor: pedida.valor, vigente_desde: pedida.vigente_desde, fuente: pedida.fuente });
  if (!revisada.ok) return revisada;
  if ((previas ?? []).some((p) => String(p.vigente_desde).slice(0, 10) === pedida.vigente_desde)) {
    return { ok: false, mensaje: "Ese parámetro ya tiene un valor con esa misma fecha de inicio, y un parámetro no se edita. Agrega el valor con otra fecha de inicio." };
  }
  if (unidad === "cuenta") {
    const { data: cuenta } = await cliente.from("catalogo_wo").select("codigo").eq("tipo", "cuenta").eq("codigo", revisada.valor).maybeSingle();
    if (!cuenta) return { ok: false, mensaje: "Esa cuenta no está en el catálogo." };
  }

  const { error } = await cliente.from("parametros").insert({
    empresa_id: perfil.empresa_id, clave, valor: revisada.valor, unidad, vigente_desde: pedida.vigente_desde, fuente: pedida.fuente.trim(),
    estado: pedida.estado === "verificado" ? "verificado" : "supuesto", creado_por: perfil.id,
  });
  if (error) {
    if (error.code === "23505") return { ok: false, mensaje: "Ese parámetro ya tiene un valor con esa misma fecha de inicio, y un parámetro no se edita. Agrega el valor con otra fecha de inicio." };
    return { ok: false, mensaje: "No se pudo agregar el valor. Solo el contador o la dueña agregan parámetros." };
  }
  await cliente.from("bitacora").insert({
    empresa_id: perfil.empresa_id, quien: perfil.id, accion: "parametro.agregar", entidad: "parametros", entidad_id: clave,
    detalle: { parametro: nombreDeParametro(clave), valor: revisada.valor, desde: pedida.vigente_desde, norma: pedida.fuente.trim() },
  });
  return { ok: true, clave, nombre: nombreDeParametro(clave), valor: revisada.valor, unidad };
}
