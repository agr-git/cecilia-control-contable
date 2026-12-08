import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // R45: `pnpm compilada` compila en otra carpeta (.next-compilada) para no chocar con el `.next` de `next dev` (D122 [S]).
  distDir: process.env.NEXT_DIST_DIR === ".next-compilada" ? ".next-compilada" : ".next",
  cacheComponents: true,
  partialPrefetching: true,
  // R21: el indicador de desarrollo («N» y «Compiling…») tapaba botones y nombres en las capturas y saldría en el
  // video, que se graba sobre `pnpm dev:doble`. Los errores de compilación se siguen viendo en la página.
  devIndicators: false,
  // R5: un soporte en papel lleva hasta tres fotos. El navegador las reduce (lado mayor 2000 px, JPEG) antes de subir,
  // pero si no puede (un navegador viejo) llegan como salieron de la cámara. 1 MB, el valor por omisión, no alcanza.
  experimental: {
    serverActions: { bodySizeLimit: "6mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
