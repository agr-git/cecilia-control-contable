// Letra y color, opción B «Mora y mango» (encargo del 01/12/2026, aprobada por Alejo: «me gusta opcion B,
// implementa y continua con lo pendiente»). Solo letra, color y profundidad: los tokens viven en app/globals.css y
// las fuentes en app/layout.tsx. Pura: lee archivos, sin base ni navegador. Los contrastes están en tests/color.test.ts.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = join(__dirname, "..");
const leer = (p: string) => readFileSync(join(RAIZ, p), "utf8");
const CSS = leer("app/globals.css");
const LAYOUT = leer("app/layout.tsx");

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "node_modules" ? [] : archivos(p);
    return /\.tsx?$/.test(n) && !n.endsWith(".test.ts") ? [p] : [];
  });
}

describe("las fuentes: Bricolage Grotesque en los títulos y Figtree en el texto", () => {
  it("app/layout.tsx las carga con next/font/google y ya no carga Public Sans", () => {
    expect(LAYOUT).toMatch(/import\s*\{[^}]*Bricolage_Grotesque[^}]*\}\s*from\s*"next\/font\/google"/);
    expect(LAYOUT).toMatch(/import\s*\{[^}]*Figtree[^}]*\}\s*from\s*"next\/font\/google"/);
    expect(LAYOUT).not.toMatch(/Public_Sans/);
    expect(LAYOUT).toMatch(/variable:\s*"--font-bricolage"/);
    expect(LAYOUT).toMatch(/variable:\s*"--font-figtree"/);
  });

  it("Bricolage solo en 700 (todo título sale en 700, aunque pida 600) y Figtree de 400 a 700", () => {
    expect(LAYOUT).toMatch(/Bricolage_Grotesque\(\{[^}]*weight:\s*\["700"\]/);
    expect(LAYOUT).toMatch(/Figtree\(\{[^}]*weight:\s*\["400",\s*"500",\s*"600",\s*"700"\]/);
  });

  it("los tokens de familia apuntan a las dos fuentes", () => {
    expect(CSS).toMatch(/--font-sans:\s*var\(--font-figtree\)/);
    expect(CSS).toMatch(/--font-heading:\s*var\(--font-bricolage\)/);
    expect(CSS).not.toMatch(/--font-public-sans/);
  });

  it("los títulos h1 a h3 van en la familia de títulos, con espaciado −0,02em", () => {
    expect(CSS).toMatch(/h1,\s*h2,\s*h3\s*\{[^}]*font-family:\s*var\(--font-heading\)[^}]*letter-spacing:\s*-0\.02em/);
  });

  it("las cifras en columna quedan en Figtree con números tabulares", () => {
    expect(CSS).toMatch(/\.cifra,\s*td,\s*th\s*\{[^}]*font-variant-numeric:\s*tabular-nums/);
  });

  it("las cifras grandes y sueltas tienen su clase, en la familia de títulos", () => {
    expect(CSS).toMatch(/\.cifra-grande\s*\{[^}]*font-family:\s*var\(--font-heading\)/);
    for (const p of ["app/(privado)/panel/page.tsx", "app/(privado)/documentos/[id]/page.tsx", "app/(privado)/bandeja/page.tsx"]) {
      expect(leer(p), p).toMatch(/cifra-grande/);
    }
  });

  it("el saludo del Inicio sube a 30 px (text-3xl)", () => {
    expect(leer("app/(privado)/panel/page.tsx")).toMatch(/<h1 className="[^"]*text-3xl[^"]*">\{nombre \? `Hola, \$\{nombre\}`/);
  });
});

describe("la profundidad: las tarjetas y el botón principal", () => {
  it("la sombra de tarjeta es la del encargo", () => {
    expect(CSS).toMatch(/--shadow-tarjeta:\s*0 1px 2px rgb\(44 20 48 \/ 0\.06\), 0 12px 26px -16px rgb\(44 20 48 \/ 0\.3\);/);
  });

  it("el bloque de shadcn y los bloques blancos redondeados la llevan desde un solo lugar", () => {
    expect(CSS).toMatch(/\[data-slot="card"\],\s*\.bg-card\.rounded-xl\s*\{[^}]*box-shadow:\s*var\(--shadow-tarjeta\)/);
  });

  it("el botón principal va en degradado, con su sombra", () => {
    expect(CSS).toMatch(/--primary-degradado:\s*linear-gradient\(180deg, var\(--primary-claro\), var\(--primary-oscuro\)\)/);
    expect(CSS).toMatch(/--shadow-boton:\s*0 6px 14px -6px rgb\(142 42 110 \/ 0\.55\)/);
    const boton = leer("components/ui/button.tsx");
    expect(boton).toMatch(/default:\s*"[^"]*bg-primary[^"]*bg-\(image:--primary-degradado\)[^"]*shadow-\(--shadow-boton\)/);
  });
});

describe("ninguna pantalla lleva un color ni una fuente escritos a mano", () => {
  const codigo = [...archivos(join(RAIZ, "app")), ...archivos(join(RAIZ, "components"))].map((p) => [relative(RAIZ, p), readFileSync(p, "utf8")] as const);

  it("ningún hex fuera de globals.css (salvo el color de la barra del navegador y el manifiesto)", () => {
    const con = codigo.filter(([p, s]) => !["app/layout.tsx", "app/manifest.ts"].includes(p) && /#[0-9a-f]{6}\b/i.test(s)).map(([p]) => p);
    expect(con).toEqual([]);
  });

  it("ninguna familia escrita a mano (font-[…] ni fontFamily)", () => {
    const con = codigo.filter(([, s]) => /font-\[|fontFamily/.test(s)).map(([p]) => p);
    expect(con).toEqual([]);
  });
});
