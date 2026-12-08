import { Estado, EstadoQuieto } from "@/components/estado";
import { NIVEL_EN_PANTALLA, type NivelDeConfianza } from "@/nucleo/sugerencias";

// La confianza de una sugerencia del modelo (fase 3): no la dice el modelo, sale de lo que personas ya aprobaron
// (nucleo/sugerencias.ts, confianzaDe). La baja se marca, como pide la investigación (Ramp): es la que hay que mirar.
// Lo normal no se anuncia: alta y media van sin fondo. Sin confianza guardada, no se muestra nada.
export function InsigniaDeConfianza({ nivel }: { nivel: NivelDeConfianza }) {
  const texto = `Confianza ${NIVEL_EN_PANTALLA[nivel].toLowerCase()}`;
  if (nivel === "baja") return <Estado tipo="atencion">{texto}</Estado>;
  return <EstadoQuieto tipo={nivel === "alta" ? "bien" : "transito"}>{texto}</EstadoQuieto>;
}

// De varios renglones sugeridos, el de menos confianza: es el que hay que mirar. Sin confianza guardada, nada.
const ORDEN: Record<NivelDeConfianza, number> = { baja: 0, media: 1, alta: 2 };
export function peorConfianza<T extends { confianza: NivelDeConfianza | null }>(sugerencias: readonly T[]): (T & { confianza: NivelDeConfianza }) | undefined {
  return sugerencias.filter((x): x is T & { confianza: NivelDeConfianza } => x.confianza !== null).sort((a, b) => ORDEN[a.confianza] - ORDEN[b.confianza])[0];
}
