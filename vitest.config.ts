import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    // Las pruebas que escriben en la base de pruebas comparten datos sembrados (y cada una limpia lo suyo por
    // fecha): con ENTORNO=pruebas los archivos corren uno tras otro, no en paralelo.
    fileParallelism: process.env.ENTORNO !== "pruebas",
    include: [
      "nucleo/**/*.test.ts",
      "motores/**/*.test.ts",
      "conector-wo/**/*.test.ts",
      "simulador/**/*.test.ts",
      "tests/**/*.test.ts",
      "videos/scripts/**/*.test.ts",
      // R44: la prueba de `pnpm manual` vive junto al comando.
      "scripts/**/*.test.ts",
    ],
  },
});
