// R12 · Los meses de la empresa para el selector (S18): se leen de meses_de_la_empresa() (migración 108) y se
// agrupan con nucleo/calendario.ts. «Hoy» sale de nucleo/tiempo.ts (FECHA_DEMO en el demo).
import type { SupabaseClient } from "@supabase/supabase-js";
import { grupoDelMes, mesDeTrabajo, mesElegido, selectorDeMeses, trimestresDelAnio } from "@/nucleo/calendario";
import { hoy } from "@/nucleo/tiempo";
import type { DatosDelSelector } from "@/components/selector-de-meses";

export interface MesesDeLaPantalla {
  datos: DatosDelSelector;
  elegido: string;
  trabajo: string;
  grupoElegido: string | null;
  conDatos: string[];
}

export async function mesesDeLaPantalla(cliente: SupabaseClient, pedido: unknown, fecha: string = hoy()): Promise<MesesDeLaPantalla> {
  const { data } = await cliente.rpc("meses_de_la_empresa");
  // Un mes con periodos abiertos o cerrados tiene algo que mirar; si la lectura falla, solo quedan los botones.
  const conDatos = ((data ?? []) as { mes: string }[]).map((f) => String(f.mes));
  const s = selectorDeMeses(fecha, conDatos);
  const elegido = mesElegido(pedido, fecha, conDatos);
  return {
    datos: { ...s, antesDetalle: s.antes.map((anio) => ({ anio, trimestres: trimestresDelAnio(anio, conDatos) })) },
    elegido,
    trabajo: mesDeTrabajo(fecha),
    grupoElegido: grupoDelMes(s, elegido),
    conDatos,
  };
}

// R46: lo que se lee del mes elegido no espera a saber qué meses tienen datos. Se lee con el mes que casi siempre resulta
// (el pedido en ?mes= si tiene forma de mes; sin él, el de trabajo) junto con los meses; si el selector elige otro (un
// ?mes= que no vale), se lee otra vez con ese. El resultado es siempre el del mes que elige el selector, como antes.
export async function conMesAdelantado<T>(meses: Promise<MesesDeLaPantalla>, pedido: unknown, fecha: string, leer: (mes: string) => Promise<T>): Promise<[MesesDeLaPantalla, T]> {
  const adivinado = typeof pedido === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(pedido) ? pedido : mesDeTrabajo(fecha);
  const adelantada = leer(adivinado);
  // Si el adivinado no sirve, su error no debe quedar suelto.
  adelantada.catch(() => undefined);
  const delSelector = await meses;
  return [delSelector, delSelector.elegido === adivinado ? await adelantada : await leer(delSelector.elegido)];
}
