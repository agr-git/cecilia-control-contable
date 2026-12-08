// R23 · Migración (módulo 8), parte 1: los formatos de World Office y el plan escrito. Prueba de documentos: no toca la
// base ni la aplicación. Comprueba la forma, no la verdad: que cada campo diga de dónde sale (prohibición 9) y que el
// plan traiga sus seis partes, el cronograma en semanas y lo que sigue siendo supuesto.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLAN_DE_MIGRACION } from "../nucleo/plan-migracion";

const leer = (ruta: string) => readFileSync(ruta, "utf8");
const formatos = leer("docs/migracion/formatos-world-office.md");
const plan = leer("docs/migracion/plan.md");

const ROTULOS = ["verificado en la documentación pública", "verificado en la especificación", "supuesto"] as const;

// Las secciones «## …» de un documento, con su texto hasta la siguiente.
function secciones(texto: string): Map<string, string> {
  const mapa = new Map<string, string>();
  const partes = texto.split(/^## /m).slice(1);
  for (const parte of partes) {
    const salto = parte.indexOf("\n");
    mapa.set(parte.slice(0, salto).trim(), parte.slice(salto + 1));
  }
  return mapa;
}
const celdas = (linea: string) => linea.split("|").slice(1, -1).map((c) => c.trim());
// Las filas de datos de las tablas cuyo encabezado empieza por «| Campo |».
function filasDeCampos(texto: string): string[][] {
  const filas: string[][] = [];
  let dentro = false;
  for (const linea of texto.split("\n")) {
    if (/^\| *Campo *\|/.test(linea)) { dentro = true; continue; }
    if (dentro && /^\| *-/.test(linea)) continue;
    if (dentro && linea.startsWith("|")) { filas.push(celdas(linea)); continue; }
    dentro = false;
  }
  return filas;
}

const TIPOS: [string, RegExp][] = [
  ["compras FC y NCC", /^Compras.*\bFC\b.*\bNCC\b/],
  ["ventas FV y POS", /^Ventas.*\bFV\b.*\bPOS\b/],
  ["egresos CE", /^Comprobantes de egreso.*\bCE\b/],
  ["recibos RC", /^Recibos de caja.*\bRC\b/],
  ["notas contables NC", /^Notas contables.*\bNC\b/],
  ["nómina", /^Nómina/],
  ["salidas de almacén", /^Salidas de almacén/],
];

describe("docs/migracion/formatos-world-office.md", () => {
  const partes = secciones(formatos);
  const titulos = [...partes.keys()];

  it("tiene una sección con su tabla de campos por cada uno de los siete tipos de documento", () => {
    for (const [nombre, patron] of TIPOS) {
      const titulo = titulos.find((t) => patron.test(t));
      expect(titulo, nombre).toBeDefined();
      const filas = filasDeCampos(partes.get(titulo ?? "") ?? "");
      expect(filas.length, nombre).toBeGreaterThanOrEqual(3);
    }
  });

  it("cada campo trae uno de los tres rótulos y, si no es supuesto, una fuente con enlace y fecha de consulta", () => {
    const filas = filasDeCampos(formatos);
    expect(filas.length).toBeGreaterThanOrEqual(40);
    for (const fila of filas) {
      expect(fila, fila.join(" | ")).toHaveLength(4);
      const [campo, para, rotulo, fuente] = fila as [string, string, string, string];
      expect(campo.length, fila.join(" | ")).toBeGreaterThan(0);
      expect(para.length, fila.join(" | ")).toBeGreaterThan(0);
      expect(ROTULOS as readonly string[], fila.join(" | ")).toContain(rotulo);
      if (rotulo !== "supuesto") {
        expect(fuente, fila.join(" | ")).toMatch(/https?:\/\/\S+|docs\/wo\/openapi\.json/);
        expect(fuente, fila.join(" | ")).toMatch(/consultad[oa] el \d{1,2}\/\d{1,2}\/\d{4}/);
      }
    }
  });

  it("lo verificado en la especificación cita una ruta del OpenAPI", () => {
    for (const fila of filasDeCampos(formatos).filter((f) => f[2] === "verificado en la especificación")) {
      expect(fila[3], fila.join(" | ")).toMatch(/\/[a-zA-Z]+\/[a-zA-Z]+/);
    }
  });

  it("dice qué importa World Office Cloud, y al final lo que nadie dice en público, como preguntas", () => {
    expect(titulos.some((t) => /^Lo que importa World Office Cloud/.test(t))).toBe(true);
    const ultimo = titulos.at(-1) ?? "";
    expect(ultimo).toMatch(/^Lo que nadie dice en público/);
    const preguntas = (partes.get(ultimo) ?? "").split("\n").filter((l) => /^[-*\d]/.test(l.trim()) && l.includes("¿") && l.includes("?"));
    expect(preguntas.length).toBeGreaterThanOrEqual(5);
  });

  it("fija el contrato del archivo de carga que R25 siembra y R42 lee: columnas elegidas y justificadas", () => {
    const titulo = titulos.find((t) => /^El contrato del archivo de carga/.test(t));
    expect(titulo).toBeDefined();
    const texto = partes.get(titulo ?? "") ?? "";
    expect(texto).toMatch(/R25/);
    expect(texto).toMatch(/R42/);
    const encabezado = texto.split("\n").find((l) => /^\| *Columna *\|/.test(l)) ?? "";
    expect(celdas(encabezado)).toEqual(["Columna", "Qué lleva", "Obligatoria", "Por qué", "De dónde sale en el escritorio"]);
    const filas = texto.split("\n").filter((l) => /^\| *`[a-z_]+` *\|/.test(l)).map(celdas);
    const columnas = filas.map((f) => (f[0] ?? "").replace(/`/g, ""));
    for (const necesaria of ["fecha", "tipo_documento", "prefijo", "numero", "tercero_nit", "tercero_nombre", "cuenta", "centro_costo", "detalle", "debito", "credito"]) {
      expect(columnas, necesaria).toContain(necesaria);
    }
    for (const fila of filas) {
      expect(["sí", "no"], fila.join(" | ")).toContain(fila[2]);
      expect((fila[3] ?? "").length, fila.join(" | ")).toBeGreaterThan(15);
      expect((fila[4] ?? "").length, fila.join(" | ")).toBeGreaterThan(3);
    }
    // El dinero entra en pesos con dos decimales a lo sumo y se guarda en centavos enteros (prohibición 4).
    expect(texto).toMatch(/centavos/);
  });
});

describe("docs/migracion/plan.md", () => {
  const partes = secciones(plan);
  const titulos = [...partes.keys()];

  it("trae las seis partes, en orden", () => {
    const patrones = [/^1\. Qué migra World Office/, /^2\. Qué no migra/, /^3\. Cómo lo cubrimos/, /^4\. Los cuadres/, /^5\. El orden y el cronograma/, /^6\. Quién da el visto bueno y los riesgos/];
    const posiciones = patrones.map((p) => titulos.findIndex((t) => p.test(t)));
    for (const [i, pos] of posiciones.entries()) expect(pos, String(patrones[i])).toBeGreaterThanOrEqual(0);
    expect([...posiciones].sort((a, b) => a - b)).toEqual(posiciones);
  });

  it("los cuadres son los tres que pide la tarea: débitos y créditos por periodo, saldo por cuenta y tercero, conteo por tipo y mes", () => {
    const texto = (partes.get(titulos.find((t) => /^4\./.test(t)) ?? "") ?? "").toLowerCase();
    for (const cuadre of ["débitos y créditos", "por periodo", "cuenta y tercero", "saldo inicial", "conteo", "por tipo y mes"]) expect(texto, cuadre).toContain(cuadre);
  });

  // 05/12/2026, Alejo: «no podemos comprometernos en semanas en la migración». El orden se queda; los plazos no se
  // muestran ni se prometen por ahora. Antes, esta prueba exigía las semanas de cada paso.
  it("el orden nombra los seis pasos de nucleo/plan-migracion.ts, en su orden y con su quién, sin plazos (Alejo, 05/12/2026)", () => {
    const texto = partes.get(titulos.find((t) => /^5\./.test(t)) ?? "") ?? "";
    const encabezado = texto.split("\n").find((l) => /^\| *Orden *\|/.test(l)) ?? "";
    expect(celdas(encabezado)).toEqual(["Orden", "Paso", "Qué sale", "Quién"]);
    const filas = texto.split("\n").filter((l) => /^\| *\d+ *\|/.test(l)).map(celdas);
    for (const [i, paso] of PLAN_DE_MIGRACION.pasos.entries()) {
      expect(filas[i]?.[0], paso.titulo).toBe(String(i + 1));
      expect(filas[i]?.[1], paso.titulo).toBe(paso.titulo);
      expect(filas[i]?.[3], paso.titulo).toBe(paso.quien);
    }
    expect(filas.at(-1)?.[1]).toBe("Visto bueno");
    expect(texto).toMatch(/Alejo/);
    expect(texto).toMatch(/05\/12\/2026/);
    // La sección cita a Alejo y dice qué se retiró; la tabla y el resto del plan no llevan plazo.
    for (const fila of filas) expect(fila.join(" | "), "la tabla, sin semanas").not.toMatch(/semana/i);
    expect(plan, "ningún plazo por paso").not.toMatch(/semanas? \d|dos semanas en paralelo/i);
    expect(plan.split(/^## 5\./m)[0], "la línea de arriba, sin plazo").not.toMatch(/semana/i);
  });

  it("dice quién da el visto bueno: el contador de Cecilia y Aztec por el contrato", () => {
    const texto = partes.get(titulos.find((t) => /^6\./.test(t)) ?? "") ?? "";
    expect(texto).toMatch(/contador de Cecilia/);
    expect(texto).toMatch(/Aztec/);
    expect(texto.toLowerCase()).toContain("riesgo");
  });

  it("dice lo que todavía es supuesto, y el soporte ante la DIAN lleva su fuente", () => {
    expect(titulos.some((t) => /^Lo que todavía es supuesto/.test(t))).toBe(true);
    expect(plan).toMatch(/\[S\]/);
    const dian = plan.split("\n").filter((l) => /DIAN/.test(l) && /años/.test(l));
    expect(dian.length).toBeGreaterThan(0);
    expect(dian.some((l) => /https?:\/\//.test(l))).toBe(true);
  });

  it("no presenta como verificado nada sin fuente (prohibición 9): toda línea que dice «verificado» trae enlace o remite a los formatos", () => {
    for (const linea of plan.split("\n").filter((l) => /\bverificad[oa]s?\b/i.test(l) && !/^#/.test(l))) {
      expect(linea).toMatch(/https?:\/\/|formatos-world-office\.md|no (está |se ha )?verificad|sin verificar|nada verificado|ningún .*verificado/i);
    }
  });
});

describe("nucleo/plan-migracion.ts", () => {
  it("no promete plazos: ningún paso lleva semanas, ni en su campo ni en su texto (Alejo, 05/12/2026)", () => {
    for (const paso of PLAN_DE_MIGRACION.pasos) {
      expect(Object.keys(paso), paso.titulo).not.toContain("semanas");
      expect(JSON.stringify(paso), paso.titulo).not.toMatch(/semana/i);
    }
    expect(JSON.stringify(PLAN_DE_MIGRACION)).not.toMatch(/semana/i);
  });
});

describe("app/(privado)/migracion/page.tsx", () => {
  it("no dice plazos de la migración (Alejo, 05/12/2026)", () => {
    expect(leer("app/(privado)/migracion/page.tsx")).not.toMatch(/semana/i);
  });
});

describe("docs/investigacion-world-office-y-contador.md", () => {
  it("remite a los dos documentos nuevos en su sección de migración", () => {
    const texto = leer("docs/investigacion-world-office-y-contador.md");
    const seccion = texto.slice(texto.search(/^## .*[Mm]igraci/m));
    expect(texto.search(/^## .*[Mm]igraci/m)).toBeGreaterThan(0);
    expect(seccion).toContain("docs/migracion/formatos-world-office.md");
    expect(seccion).toContain("docs/migracion/plan.md");
  });
});
