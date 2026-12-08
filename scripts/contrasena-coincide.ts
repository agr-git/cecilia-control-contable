// R22 (D129) · ENTORNO=pruebas pnpm contrasena
// Dice si la contraseña de la lista de usuarios de prueba (fuera del repositorio) coincide con DEMO_PASSWORD de
// .env.local. Solo imprime «coinciden» o «no coinciden»; ningún valor. Sale con 1 si no coinciden o falta alguna.
// La ruta de la lista cambia con USUARIOS_PRUEBA (solo para pruebas).
import { readFileSync } from "node:fs";
import { compararContrasenas, contrasenaDeLaLista } from "../nucleo/contrasena-de-prueba";
import { ErrorDeConfiguracion, principal } from "./_arranque";

export const LISTA_DE_USUARIOS = "../usuarios-prueba.md";

principal(() => {
  const ruta = process.env.USUARIOS_PRUEBA || LISTA_DE_USUARIOS;
  let texto: string;
  try {
    texto = readFileSync(ruta, "utf8");
  } catch {
    throw new ErrorDeConfiguracion(`contraseña: no se pudo leer la lista de usuarios de prueba (${ruta})`);
  }
  const resultado = compararContrasenas(contrasenaDeLaLista(texto), process.env.DEMO_PASSWORD);
  console.log(`contraseña: ${resultado}`);
  if (resultado !== "coinciden") process.exitCode = 1;
});
