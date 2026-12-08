// R43 · Escribe la exportación de prueba del escritorio en docs/pruebas/migracion/: el movimiento contable (enero de
// 2024 a septiembre de 2026), los saldos al corte, las partidas abiertas y los saldos iniciales de World Office Cloud
// al 30/09/2026, con las columnas de R23, y un README con las tres diferencias sembradas. Sale de la historia del demo
// (el simulador con la semilla de la siembra): correrlo otra vez deja los mismos archivos, byte por byte. Cada archivo
// dice en su primera línea que es ficticio. No lee ni escribe la base, pero como todo script de la migración exige
// ENTORNO=pruebas. Imprime la ruta de cada archivo, nada más.
//   ENTORNO=pruebas pnpm migracion:exportar
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CORTE, CUENTA_RECLASIFICADA, archivosDeLaExportacion } from "../simulador/historico";
import { generarMes } from "../simulador/index";
import { principal } from "./_arranque";

export const CARPETA_DE_LA_EXPORTACION = "docs/pruebas/migracion";

export function readmeDeLaExportacion(): string {
  const { sembradas } = generarMes().exportacionDelEscritorio;
  const e = sembradas.egresoNoExportado;
  const t = sembradas.terceroConOtroNit;
  const pesos = (centavos: string): string => `$ ${(BigInt(centavos) / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
  return [
    "# Exportación de prueba del escritorio (R43)",
    "",
    "Archivos ficticios: no son datos de ninguna empresa. Los escribe `ENTORNO=pruebas pnpm migracion:exportar` desde la historia del demo (el simulador con la semilla de la siembra), con las columnas de «El contrato del archivo de carga» de `docs/migracion/formatos-world-office.md` (R23). Correrlo otra vez deja los mismos archivos. Lo que se corrió con ellos y qué respalda está en `docs/migracion/prueba.md`.",
    "",
    "| Archivo | Qué es | Dónde se carga |",
    "| --- | --- | --- |",
    "| `movimiento.csv` | El libro auxiliar del escritorio, de enero de 2024 a septiembre de 2026, renglón por renglón | Migración, «Cargar al histórico», «Movimiento contable» (es el mismo `public/ejemplos/historico-movimiento.csv`) |",
    "| `saldos-al-corte.csv` | El balance de prueba por cuenta al corte, del escritorio | «Saldos al corte» (la siembra ya lo trae) |",
    "| `partidas-abiertas.csv` | Las facturas de proveedores abiertas al corte | «Partidas abiertas al corte» (la siembra ya lo trae) |",
    `| \`saldos-iniciales-nube.csv\` | Los saldos con que World Office Cloud arrancó al ${CORTE.split("-").reverse().join("/")} (el documento SI), por cuenta, tercero y centro de costo | «Saldos iniciales de la nube» (es el mismo \`public/ejemplos/saldos-iniciales-nube.csv\`) |`,
    "",
    "Tres diferencias sembradas a propósito en el cuadre del histórico contra la nube, y ninguna más:",
    "",
    `1. **Un documento que no se exportó**: el egreso CE ${e.numero} del ${e.fecha.split("-").reverse().join("/")} (pago de ${pesos(e.valor)} a Graneros del Ruiz, NIT ${e.nit}, en Cable) está en el escritorio y en la nube, y no en \`movimiento.csv\`. La numeración de los egresos salta del CE ${Number(e.numero) - 1} al CE ${Number(e.numero) + 1}.`,
    `2. **Un tercero con otro NIT**: en la nube, ${t.nombre} quedó con el NIT ${t.nitEnLaNube}, el suyo (${t.nit}) con el dígito de verificación pegado.`,
    `3. **Una cuenta reclasificada**: en la nube, el saldo de la cuenta ${CUENTA_RECLASIFICADA.de} (Sueldos) quedó en la ${CUENTA_RECLASIFICADA.a} (Horas extra y recargos).`,
    "",
    "Aparte, del control de saldos de B9 y R42 (movimiento contra `saldos-al-corte.csv`): la cuenta 143505 trae 250.000 pesos de más en el saldo al corte.",
    "",
  ].join("\n");
}

export function escribirExportacion(carpeta = CARPETA_DE_LA_EXPORTACION): string[] {
  mkdirSync(carpeta, { recursive: true });
  const rutas: string[] = [];
  for (const archivo of archivosDeLaExportacion(generarMes().exportacionDelEscritorio)) {
    const ruta = join(carpeta, archivo.nombre);
    writeFileSync(ruta, archivo.contenido, "utf8");
    rutas.push(ruta);
  }
  const readme = join(carpeta, "README.md");
  writeFileSync(readme, readmeDeLaExportacion(), "utf8");
  rutas.push(readme);
  return rutas;
}

if (process.argv[1]?.endsWith("migracion-exportar.ts")) {
  principal((entorno) => {
    for (const ruta of escribirExportacion()) console.log(`migracion:exportar (${entorno}): ${ruta}`);
  });
}
