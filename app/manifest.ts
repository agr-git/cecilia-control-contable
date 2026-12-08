// Manifiesto de la aplicación instalable (R5, «Instalable y con cámara (PWA)»). Next lo sirve en
// /manifest.webmanifest y pone el <link rel="manifest"> en cada página.
// Colores de DESIGN.md (dirección C · Foco): superficie blanca, como la barra de la aplicación y el
// `themeColor` de app/layout.tsx. Los íconos los genera scripts/iconos.mjs en public/iconos/.
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Restaurantes Cecilia",
    short_name: "Cecilia",
    description: "Capa de control contable sobre World Office para una cadena de restaurantes.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#FFFFFF", // surface
    theme_color: "#FFFFFF", // surface
    lang: "es-CO",
    icons: [
      { src: "/iconos/icono-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/iconos/icono-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/iconos/icono-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
