// El estado de un documento de nómina (el mensual o el de las prestaciones, R38) con las palabras de nucleo/contador.ts.
import { Lock } from "lucide-react";
import { Estado, EstadoQuieto, ICONO } from "@/components/estado";
import type { EstadoDeLaNomina } from "@/nucleo/contador";

export function EstadoDeNomina({ e }: { e: EstadoDeLaNomina }) {
  if (e.tipo === "problema" || e.tipo === "atencion" || e.tipo === "revisar") {
    return (
      <Estado tipo={e.tipo} icono={e.tipo === "problema" ? ICONO.problema : undefined}>
        {e.texto}
      </Estado>
    );
  }
  return (
    <EstadoQuieto tipo={e.tipo} icono={e.texto === "Cerrado" ? Lock : undefined}>
      {e.texto}
    </EstadoQuieto>
  );
}
