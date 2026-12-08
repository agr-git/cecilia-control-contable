// R39 · Escribe las planillas PILA ficticias de octubre de 2026 en docs/pruebas/planillas/ (una por sede) y su
// README. Salen de la nómina sembrada (simulador/planilla-pila.ts): no lee la base ni necesita ENTORNO. Correrlo otra
// vez deja los mismos archivos. Imprime la ruta de cada archivo, nada más.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { planillasDeOctubre } from "../simulador/planilla-pila";

export function readmeDeLasPlanillas(diferencias: readonly string[]): string {
  return [
    "# Planillas PILA de octubre de 2026",
    "",
    "Archivos de carga ficticios, uno por sede, en el formato reducido de la planilla PILA (D119 [S]; columnas en `motores/nomina/pila.ts`). Salen de la nómina sembrada de octubre de 2026: cada fila es lo que la plataforma calcula de la persona, con el redondeo de la PILA.",
    "",
    "Centro y Circunvalar cuadran con la nómina. Cable trae dos diferencias a propósito:",
    "",
    ...diferencias.map((d) => `- ${d}`),
    "",
    "Se cargan como el contador, en Nómina, «Seguridad social», uno por sede.",
    "",
    "`pnpm planilla` o `pnpm demo` los vuelven a escribir igual; `simulador/planilla-pila.test.ts` comprueba que no se desvíen de lo que genera `simulador/planilla-pila.ts`.",
    "",
  ].join("\n");
}

/** Escribe las tres planillas y el README en la carpeta; devuelve las rutas escritas. */
export function escribirPlanillas(carpeta = "docs/pruebas/planillas"): string[] {
  mkdirSync(carpeta, { recursive: true });
  const planillas = planillasDeOctubre();
  const rutas: string[] = [];
  for (const p of planillas) {
    const ruta = join(carpeta, p.nombreArchivo);
    writeFileSync(ruta, p.contenido, "utf8");
    rutas.push(ruta);
  }
  const readme = join(carpeta, "README.md");
  writeFileSync(readme, readmeDeLasPlanillas(planillas.flatMap((p) => p.diferencias)), "utf8");
  rutas.push(readme);
  return rutas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const ruta of escribirPlanillas()) console.log(ruta);
}
