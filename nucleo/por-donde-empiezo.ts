// R48 · «Por dónde empiezo» (regla 10): tres pasos que llevan al lugar real y se marcan solos. Cómo se marca cada
// paso lo decide quien llama (D169, supuesto A: lo que se deduce de los datos, con los datos; las visitas, en el
// navegador). Aquí solo el avance. Pura.

// `soloConDatos`: el paso se marca solo con lo que dicen los datos, no al visitarlo (R49: «Autoriza lo que te toca» no
// se cumple con abrir «Te toca a ti»).
export type PasoDeLaGuia = { titulo: string; href: string; hecho: boolean; soloConDatos?: boolean };

export function avanceDePasos(pasos: readonly Pick<PasoDeLaGuia, "hecho">[]): { hechos: number; total: number; sigue: number | null; terminado: boolean } {
  const hechos = pasos.filter((p) => p.hecho).length;
  const i = pasos.findIndex((p) => !p.hecho);
  return { hechos, total: pasos.length, sigue: i < 0 ? null : i, terminado: i < 0 };
}
