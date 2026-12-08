// R5 · Lo que la dueña ve en su panel de los soportes en papel del mes: cuántos hubo por sede y por tratamiento, y su
// valor. Función pura.
import { NOMBRE_TRATAMIENTO, TRATAMIENTOS, type Tratamiento } from "./tipos";

export interface SoporteDelMes {
  sede_id: string | null;
  tratamiento: string | null;
  valor_centavos: string | null;
}

export interface FilaDeSoportes {
  sede: string;
  cuantos: number;
  centavos: bigint;
  porTratamiento: { tratamiento: Tratamiento | "sin_decidir"; nombre: string; cuantos: number; centavos: bigint }[];
}

export function resumenDeSoportes(soportes: readonly SoporteDelMes[], sedes: readonly { id: string; nombre: string }[]): FilaDeSoportes[] {
  const filas: FilaDeSoportes[] = [];
  for (const sede of sedes) {
    const deLaSede = soportes.filter((s) => s.sede_id === sede.id);
    if (deLaSede.length === 0) continue;
    const valor = (lista: readonly SoporteDelMes[]) => lista.reduce((suma, s) => suma + (s.valor_centavos && /^\d+$/.test(s.valor_centavos) ? BigInt(s.valor_centavos) : 0n), 0n);
    const grupos = [...TRATAMIENTOS, "sin_decidir" as const].map((t) => {
      const delGrupo = deLaSede.filter((s) => (t === "sin_decidir" ? !s.tratamiento : s.tratamiento === t));
      return { tratamiento: t, nombre: t === "sin_decidir" ? "Sin decidir todavía" : NOMBRE_TRATAMIENTO[t], cuantos: delGrupo.length, centavos: valor(delGrupo) };
    }).filter((g) => g.cuantos > 0);
    filas.push({ sede: sede.nombre, cuantos: deLaSede.length, centavos: valor(deLaSede), porTratamiento: grupos });
  }
  return filas;
}
