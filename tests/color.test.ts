// R13 · Color: el matiz de marca en la estructura (decisión 0008; DR-12 y su tabla de pares medidos). Pura: sin base.
// Lee app/globals.css, resuelve cada token (hex u oklch, con sus var()) y mide con la fórmula de WCAG 2.x.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { tipoDeDocumento } from "@/components/estado";

const RAIZ = join(__dirname, "..");
const CSS = readFileSync(join(RAIZ, "app/globals.css"), "utf8");

function tokensDeRaiz(css: string): Map<string, string> {
  const bloque = /:root\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  const tokens = new Map<string, string>();
  for (const m of bloque.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) tokens.set(m[1]!, m[2]!.trim());
  return tokens;
}
const TOKENS = tokensDeRaiz(CSS);

function crudo(nombre: string): string {
  let valor = TOKENS.get(nombre);
  for (let i = 0; i < 10 && valor; i++) {
    const v = /^var\((--[\w-]+)\)$/.exec(valor);
    if (!v) return valor;
    valor = TOKENS.get(v[1]!);
  }
  if (!valor) throw new Error(`falta el token ${nombre}`);
  return valor;
}

type RGB = [number, number, number];

function oklchARgb(l: number, c: number, h: number): RGB {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lineal = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return lineal.map((x) => {
    const v = Math.min(1, Math.max(0, x));
    const g = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(g * 255);
  }) as RGB;
}

// Letra y color, opción B: un token translúcido («blanco al 14 %») se mide compuesto sobre el tono más claro de la
// barra (--marca), que es el peor caso para el texto claro.
function rgb(nombre: string): RGB {
  const v = crudo(nombre);
  const traslucido = /^rgb\((\d+)\s+(\d+)\s+(\d+)\s*\/\s*([\d.]+)\)$/.exec(v);
  if (traslucido) {
    const a = Number(traslucido[4]);
    const fondo = rgb("--marca");
    return [1, 2, 3].map((i, k) => Math.round(fondo[k]! * (1 - a) + Number(traslucido[i]) * a)) as RGB;
  }
  const hex = /^#([0-9a-f]{6})$/i.exec(v);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1]!.slice(i, i + 2), 16)) as RGB;
  const ok = /^oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)\)$/.exec(v);
  if (ok) return oklchARgb(Number(ok[1]), Number(ok[2]), Number(ok[3]));
  throw new Error(`no sé leer ${nombre}: ${v}`);
}

function luminancia([r, g, b]: RGB): number {
  const f = (x: number) => {
    const s = x / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(rgb(a)), luminancia(rgb(b))].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

const hexDe = (nombre: string) => `#${rgb(nombre).map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase()}`;

describe("los tokens de la marca existen con sus valores (0008, punto 3)", () => {
  it.each([
    // Letra y color, opción B «Mora y mango» (aprobada por Alejo el 01/12/2026): la barra va en degradado de
    // --marca (#48234D) a --marca-fin (#2C1430); la entrada activa es blanco al 14 % compuesto sobre la barra.
    ["--marca", "#48234D"],
    ["--marca-fin", "#2C1430"],
    ["--marca-foreground", "#FFFFFF"],
    ["--marca-tinte", "#F7F1F6"],
    ["--marca-tinte-2", "#EFE3EC"],
    ["--marca-borde", "#E5BDD7"],
    ["--marca-activa", "#624266"],
    ["--marca-texto", "#F8EDF7"],
    ["--marca-seccion", "#D5B6D5"],
    ["--marca-chispa", "#F5A524"],
  ])("%s es %s", (token, valor) => {
    expect(hexDe(token)).toBe(valor);
  });

  it("la barra y el cajón toman la marca por los tokens de shadcn (sidebar)", () => {
    expect(hexDe("--sidebar")).toBe("#48234D");
    expect(hexDe("--sidebar-foreground")).toBe("#F8EDF7");
    expect(hexDe("--sidebar-accent")).toBe("#624266");
    expect(TOKENS.get("--marca-activa")).toBe("rgb(255 255 255 / 0.14)");
    expect(hexDe("--sidebar-accent-foreground")).toBe("#FFFFFF");
    expect(hexDe("--sidebar-ring")).toBe("#FFFFFF");
    expect(hexDe("--sidebar-primary")).toBe("#F5A524"); // la marca de 3 px en mango de la entrada activa
  });

  it("la barra, el cajón y la identidad del ingreso llevan el degradado vertical de la marca", () => {
    expect(TOKENS.get("--marca-degradado")).toBe("linear-gradient(180deg, var(--marca), var(--marca-fin))");
    expect(CSS).toMatch(/\[data-superficie="marca"\]\s*\{[^}]*background-image:\s*var\(--marca-degradado\)/);
  });

  it("ningún token nuevo reemplaza a --primary, --ring ni --revisar", () => {
    // Opción B: el principal pasa a mora; «Por revisar» se queda en índigo (es un estado, ya no el principal).
    expect(hexDe("--primary")).toBe("#8E2A6E");
    expect(hexDe("--ring")).toBe("#8E2A6E");
    expect(hexDe("--revisar")).toBe("#F0F1FE");
    expect(hexDe("--revisar-foreground")).toBe("#5753C6");
    expect(hexDe("--revisar-border")).toBe("#C6C8F7");
    // «Sugerido» quedaría casi igual al principal nuevo: pasa al petróleo de antes.
    expect(hexDe("--sugerido")).toBe("#E9F7FB");
    expect(hexDe("--sugerido-border")).toBe("#AAD3DD");
    expect(hexDe("--sugerido-foreground")).toBe("#0D5361");
    expect(hexDe("--foreground")).toBe("#251627");
    expect(hexDe("--muted-foreground")).toBe("#6A5A6C");
    expect(hexDe("--border")).toBe("#E8DCE6");
    expect(hexDe("--toca")).toBe("#FCF0F8");
    expect(hexDe("--toca-fin")).toBe("#F5DFEE");
    expect(hexDe("--toca-border")).toBe("#E5BDD7");
    expect(hexDe("--toca-foreground")).toBe("#7A215E");
    for (const t of ["--primary", "--ring", "--revisar", "--revisar-foreground", "--background", "--card"]) {
      expect(TOKENS.get(t), t).not.toMatch(/marca|sidebar/);
    }
  });

  it("los bloques siguen en blanco y el fondo de la aplicación es el tinte", () => {
    expect(hexDe("--card")).toBe("#FFFFFF");
    expect(hexDe("--background")).toBe("#FFFFFF");
    expect(CSS).toMatch(/body\s*\{[^}]*bg-marca-tinte/);
  });
});

// La tabla de DR-12: cada par con su mínimo (4,5 texto; 3 foco, raya y bordes de campo).
const PARES: [string, string, string, number][] = [
  ["texto del menú sobre la barra", "--sidebar-foreground", "--sidebar", 4.5],
  ["texto blanco (activo, nombre) sobre la barra", "--marca-foreground", "--sidebar", 4.5],
  ["títulos de sección del menú", "--marca-seccion", "--sidebar", 4.5],
  ["entrada activa: texto blanco sobre su fondo", "--sidebar-accent-foreground", "--sidebar-accent", 4.5],
  ["raya blanca de la entrada activa contra la barra", "--sidebar-primary", "--sidebar", 3],
  ["raya blanca de la entrada activa contra su fondo", "--sidebar-primary", "--sidebar-accent", 3],
  ["foco blanco sobre la barra", "--sidebar-ring", "--sidebar", 3],
  ["foco blanco sobre la entrada activa", "--sidebar-ring", "--sidebar-accent", 3],
  ["texto blanco sobre el tono oscuro de la barra", "--marca-foreground", "--marca-fin", 4.5],
  ["texto del menú sobre el tono oscuro de la barra", "--sidebar-foreground", "--marca-fin", 4.5],
  ["títulos de sección sobre el tono oscuro de la barra", "--marca-seccion", "--marca-fin", 4.5],
  ["la cuenta de la entrada: mora sobre mango", "--sidebar-primary-foreground", "--sidebar-primary", 4.5],
  ["título de bloque sobre su franja", "--marca", "--marca-tinte-2", 4.5],
  ["texto sobre el fondo de la aplicación", "--foreground", "--marca-tinte", 4.5],
  ["texto tenue sobre el fondo", "--muted-foreground", "--marca-tinte", 4.5],
  ["texto tenue sobre la franja", "--muted-foreground", "--marca-tinte-2", 4.5],
  ["foco índigo sobre el fondo", "--ring", "--marca-tinte", 3],
  ["foco índigo sobre la franja", "--ring", "--marca-tinte-2", 3],
  ["foco índigo sobre un bloque", "--ring", "--card", 3],
  ["título de «Te toca a ti» sobre el tono claro de su degradado", "--toca-foreground", "--toca", 4.5],
  ["título de «Te toca a ti» sobre el tono oscuro de su degradado", "--toca-foreground", "--toca-fin", 4.5],
  ["texto tenue dentro de «Te toca a ti»", "--muted-foreground", "--toca-fin", 4.5],
  ["la píldora «Por revisar» (índigo)", "--revisar-foreground", "--revisar", 4.5],
  ["la píldora «Sugerido» (petróleo)", "--sugerido-foreground", "--sugerido", 4.5],
  ["borde de campo sobre blanco", "--input", "--background", 3],
  ["botón principal", "--primary-foreground", "--primary", 4.5],
  ["botón principal, tono claro del degradado", "--primary-foreground", "--primary-claro", 4.5],
  ["botón principal, tono oscuro del degradado", "--primary-foreground", "--primary-oscuro", 4.5],
  ["por revisar sobre el tinte", "--revisar-foreground", "--marca-tinte", 4.5],
  ["atención sobre el tinte", "--warning-foreground", "--marca-tinte", 4.5],
  ["sugerido sobre el tinte", "--sugerido-foreground", "--marca-tinte", 4.5],
  ["bien sobre el tinte", "--success-foreground", "--marca-tinte", 4.5],
  ["problema sobre el tinte", "--destructive", "--marca-tinte", 4.5],
  ["la marca en el ingreso: blanco sobre mora", "--marca-foreground", "--marca", 4.5],
  ["texto de la identidad sobre mora", "--marca-texto", "--marca", 4.5],
  ["la raya mango contra la entrada activa", "--marca-chispa", "--sidebar-accent", 3],
];

describe("los pares de DR-12 cumplen su mínimo (WCAG 2.x)", () => {
  it.each(PARES)("%s", (_nombre, texto, fondo, minimo) => {
    expect(contraste(texto, fondo)).toBeGreaterThanOrEqual(minimo);
  });

  it("los valores coinciden con la tabla medida (±0,02)", () => {
    expect(contraste("--sidebar-foreground", "--sidebar")).toBeCloseTo(11.37, 1);
    expect(contraste("--marca-foreground", "--sidebar")).toBeCloseTo(12.94, 1);
    expect(contraste("--marca-seccion", "--sidebar")).toBeCloseTo(7.07, 1);
    expect(contraste("--sidebar-accent-foreground", "--sidebar-accent")).toBeCloseTo(8.43, 1);
    expect(contraste("--marca", "--marca-tinte-2")).toBeCloseTo(10.39, 1);
    expect(contraste("--foreground", "--marca-tinte")).toBeCloseTo(15.43, 1);
    expect(contraste("--muted-foreground", "--marca-tinte")).toBeCloseTo(5.73, 1);
    expect(contraste("--primary-foreground", "--primary-claro")).toBeCloseTo(6.66, 1);
    expect(contraste("--toca-foreground", "--toca-fin")).toBeCloseTo(7.56, 1);
  });

  it("la entrada activa no se distingue solo por su fondo (1,53:1): por eso lleva raya y negrita", () => {
    expect(contraste("--sidebar-accent", "--sidebar")).toBeLessThan(3);
    const marco = readFileSync(join(RAIZ, "components/marco/marco.tsx"), "utf8");
    expect(marco).toMatch(/inset_3px_0_0_var\(--sidebar-primary\)/);
  });

  it("sobre la barra el foco es blanco, y vuelve al índigo en un panel claro dentro de ella", () => {
    expect(CSS).toMatch(/\[data-superficie="marca"\][^{]*:focus-visible\s*\{[^}]*outline-color:\s*var\(--sidebar-ring\)/);
    expect(CSS).toMatch(/\[data-superficie="clara"\][^{]*:focus-visible\s*\{[^}]*outline-color:\s*var\(--ring\)/);
    const marco = readFileSync(join(RAIZ, "components/marco/marco.tsx"), "utf8");
    expect(marco.match(/data-superficie="marca"/g)?.length).toBeGreaterThanOrEqual(2); // barra y cajón
    expect(marco).toMatch(/data-superficie="clara"/); // el panel de Ajustes
  });
});

// 0008, punto 4: nunca en un estado, un botón, por módulo, por sede ni en un gráfico.
function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "node_modules" ? [] : archivos(p);
    return /\.(tsx?|css)$/.test(n) && !n.endsWith(".test.ts") ? [p] : [];
  });
}
const USO_DE_MARCA = /(?:^|[\s"'`:!])(?:[\w-]+:)*(?:bg|text|border|ring|outline|fill|stroke|from|to|via|divide|decoration|shadow)-(?:marca|sidebar)\b|var\(--(?:marca|sidebar)/;
// La estructura: la barra y el cajón, el bloque (su franja y su borde) y la identidad del ingreso.
const PERMITIDOS = new Set(["app/globals.css", "components/marco/marco.tsx", "components/ui/card.tsx", "components/ingreso/identidad.tsx"]);
// R14: la identidad de «Ingresar» y de la invitación pasó de app/ingreso/page.tsx a components/ingreso/identidad.tsx.

describe("ningún estado, botón, módulo, sede ni gráfico con color de marca", () => {
  const usos = [...archivos(join(RAIZ, "app")), ...archivos(join(RAIZ, "components")), ...archivos(join(RAIZ, "lib")), ...archivos(join(RAIZ, "nucleo"))]
    .map((p) => relative(RAIZ, p))
    .filter((p) => USO_DE_MARCA.test(readFileSync(join(RAIZ, p), "utf8")));

  it("la marca solo aparece en la estructura", () => {
    expect(usos.filter((p) => !PERMITIDOS.has(p))).toEqual([]);
  });

  it.each(["components/estado.tsx", "components/ui/button.tsx", "components/ui/badge.tsx", "components/ui/alert.tsx", "components/confianza.tsx"])(
    "%s no usa la marca",
    (p) => {
      expect(readFileSync(join(RAIZ, p), "utf8")).not.toMatch(USO_DE_MARCA);
    },
  );

  it("los botones dentro de la barra no se pintan de marca: van con borde claro, sin relleno de marca", () => {
    const marco = readFileSync(join(RAIZ, "components/marco/marco.tsx"), "utf8");
    expect(marco).not.toMatch(/<Button\b[^>]*(?:bg|text)-marca/);
  });

  // Opción B: «Te toca a ti» deja el índigo de «Por revisar» y toma su propio token, el degradado mora (--toca).
  it.each(["app/(privado)/panel/page.tsx", "app/(privado)/inicio/page.tsx", "app/(privado)/cierre/vista.tsx", "app/(privado)/bandeja/page.tsx"])(
    "«Te toca a ti» lleva el tinte de la acción en %s",
    (p) => {
      const pagina = readFileSync(join(RAIZ, p), "utf8");
      expect(pagina).toMatch(/border-toca-border fondo-toca/);
      expect(pagina).not.toMatch(/id="te-toca"[^>]*bg-revisar|bg-revisar[^>]*id="te-toca"/);
    },
  );

  it("«Te toca a ti» va en degradado a 135°", () => {
    expect(TOKENS.get("--toca-degradado")).toBe("linear-gradient(135deg, var(--toca), var(--toca-fin))");
    expect(CSS).toMatch(/@utility fondo-toca\s*\{[^}]*background-image:\s*var\(--toca-degradado\)/);
  });

  it("el título del bloque va en petróleo sobre su franja, y un bloque de estado puede quitarla", () => {
    const card = readFileSync(join(RAIZ, "components/ui/card.tsx"), "utf8");
    expect(card).toMatch(/bg-marca-tinte-2/);
    expect(card).toMatch(/text-marca\b/);
    expect(card).toMatch(/franja/);
  });
});

describe("un bloque con color de estado no lleva franja (el paquete cn no fusiona entre variantes)", () => {
  it("ningún Card de components/ui/card con color de estado sin franja={false}", () => {
    const malos = archivos(join(RAIZ, "app"))
      .filter((p) => /from "@\/components\/ui\/card"/.test(readFileSync(p, "utf8")))
      .flatMap((p) =>
        [...readFileSync(p, "utf8").matchAll(/<Card\b[^>]*>/g)]
          .map((m) => m[0])
          .filter((t) => /(warning|destructive|success|sugerido|revisar)/.test(t) && !/franja=\{false\}/.test(t))
          .map((t) => `${relative(RAIZ, p)}: ${t}`),
      );
    expect(malos).toEqual([]);
  });
});

describe("«En World Office» y «Devuelto» con deuteranopia (revision.md, sección 2, punto 7)", () => {
  it("no dependen del matiz: uno va sin fondo y el otro con su píldora, con iconos y palabras distintas", () => {
    const enWo = tipoDeDocumento("confirmado");
    const devuelto = tipoDeDocumento("rechazado");
    expect(enWo.conFondo).toBe(false);
    expect(devuelto.conFondo).toBe(true);
    expect(enWo.icono).not.toBe(devuelto.icono);
  });
});
