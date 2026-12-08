import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import { RegistrarSw } from "@/components/registrar-sw";
import "./globals.css";

// Opción B (aprobada por Alejo el 01/12/2026; DESIGN.md, «Typography»): Figtree en el texto y Bricolage Grotesque
// en los títulos y las cifras grandes. De Bricolage solo se carga el 700: todo título sale en 700, aunque pida 600.
const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});
const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  weight: ["700"],
});

export const metadata: Metadata = {
  // Cada pantalla pone su título; el de la plataforma va después (WIG: un <title> por pantalla).
  title: { default: "Restaurantes Cecilia", template: "%s · Restaurantes Cecilia" },
  description: "Capa de control contable sobre World Office para una cadena de restaurantes.",
  // Instalada en el iPhone (R5, PWA): nombre bajo el ícono y barra de estado clara. El manifiesto es app/manifest.ts.
  appleWebApp: { title: "Cecilia", statusBarStyle: "default" },
  icons: { apple: "/iconos/icono-apple-180.png" },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

// Las props se tipan a mano: el tipo global LayoutProps solo existe después de `next typegen`,
// y `pnpm verificar` debe pasar en un clon recién instalado.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" className={`${figtree.variable} ${bricolage.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {children}
        <RegistrarSw />
      </body>
    </html>
  );
}
