import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-compilada/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Skills y agentes de terceros (Impeccable, shadcn, Vercel).
    ".claude/**",
    ".agents/**",
    // El montaje de los videos (Remotion) tiene su propio package.json y su propio tsc (docs/videos/README.md).
    "videos/montaje/**",
    // Guion suelto de la maqueta de la limpieza (30/11/2026): CommonJS, se corrió fuera del repositorio contra una
    // copia del código (`fuente/`) que aquí no existe. Sus tres `require` tumbaban `pnpm lint`.
    "maquetas/limpieza/_partes/extraer-textos.js",
  ]),
]);

export default eslintConfig;
