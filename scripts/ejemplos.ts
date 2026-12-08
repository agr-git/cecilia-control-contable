// R42 · Escribe los archivos de ejemplo del histórico en public/ejemplos/: el movimiento contable ficticio del
// escritorio, de enero de 2024 a septiembre de 2026, con el contrato de R23, y (R43) los saldos iniciales de World
// Office Cloud al corte, con sus tres diferencias sembradas. Son dos de los archivos de `pnpm migracion:exportar`, con
// la misma primera línea que dice que son ficticios. Los descarga quien prueba «Cargar al histórico» y «Cuadre» en
// /migracion (B122, B123). Salen del simulador con la semilla fija: correrlo otra vez deja los mismos archivos. No toca
// la base.
//   pnpm ejemplos
import { writeFileSync } from "node:fs";
import path from "node:path";
import { generarMes } from "../simulador/index";
import { archivosDeLaExportacion } from "../simulador/historico";

export const EJEMPLOS = { "movimiento.csv": "historico-movimiento.csv", "saldos-iniciales-nube.csv": "saldos-iniciales-nube.csv" } as const;

for (const archivo of archivosDeLaExportacion(generarMes().exportacionDelEscritorio)) {
  const nombre = EJEMPLOS[archivo.nombre as keyof typeof EJEMPLOS];
  if (!nombre) continue;
  const destino = path.join("public", "ejemplos", nombre);
  writeFileSync(destino, archivo.contenido, "utf8");
  console.log(`ejemplos: ${destino}, ${archivo.contenido.trim().split("\n").length - 2} filas`);
}
