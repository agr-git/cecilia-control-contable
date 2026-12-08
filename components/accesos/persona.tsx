import { Estado, EstadoQuieto } from "@/components/estado";
import type { Persona } from "@/lib/personas";
import { ultimoIngresoEnPalabras } from "@/nucleo/enlaces";
import { hoy } from "@/nucleo/tiempo";

// R15 · El estado de una persona, con el mismo color en la lista y en la ficha (maqueta: activo, pendiente, vencida,
// sin acceso). La vencida pide algo a la dueña: lleva fondo.
export function EstadoDePersona({ persona }: { persona: Pick<Persona, "estado"> }) {
  const e = persona.estado.estado;
  if (e === "Activo") return <EstadoQuieto tipo="bien">Activo</EstadoQuieto>;
  if (e === "Invitación vencida") return <Estado tipo="atencion">Invitación vencida</Estado>;
  return <EstadoQuieto tipo="transito">{e}</EstadoQuieto>;
}

// «Último ingreso» como fecha sin hora (D85). «Hoy» es el de Bogotá según el reloj, no la fecha fija del demo: el
// último ingreso es un hecho del reloj de Supabase.
export const ultimoIngreso = (p: Pick<Persona, "ultimoIngreso">): string => ultimoIngresoEnPalabras(p.ultimoIngreso, hoy({}));
export const hoyReal = (): string => hoy({});
