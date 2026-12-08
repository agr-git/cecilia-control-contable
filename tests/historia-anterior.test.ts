// R10 (hecho cuando 6): ningún texto de la historia anterior a la decisión 0005 en lo que se muestra o se lee para
// grabar. Sin base ni aplicación: los textos de pantalla que viven en datos (ayuda y primeros pasos, límites, palabras,
// el plan de migración), los textos visibles de las páginas de app/ (sin comentarios), el README y el recorrido.
// Las pantallas mismas, ya armadas sobre el demo, las revisa tests/recorrido-demo.test.ts con la misma lista.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AYUDA, ESTADOS_EN_PALABRAS } from "../nucleo/ayuda";
import { LIMITES } from "../nucleo/limites";
import { navegacionDe } from "../components/marco/navegacion";
import { inicioDe, type Rol } from "../nucleo/permisos";
import { navegacionViejaEnHtml, navegacionViejaEnTexto, restosEn } from "./_historia-anterior";

const archivos = (carpeta: string): string[] =>
  readdirSync(carpeta).flatMap((nombre) => {
    const ruta = join(carpeta, nombre);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return /\.tsx?$/.test(nombre) && !/\.test\.tsx?$/.test(nombre) ? [ruta] : [];
  });

// Sin comentarios de línea ni de bloque: un comentario puede contar la historia vieja para explicar la nueva.
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");

describe("restos de la historia anterior (R10)", () => {
  it("la lista los reconoce, y no cuenta lo que va negado", () => {
    expect(restosEn("Carga el XML de la factura de compra")).toHaveLength(2);
    expect(restosEn("La sede ya no sube el XML: World Office la causa")).toEqual([]);
    expect(restosEn("Conciliación: 3 gastos bancarios propuestos")).toHaveLength(1);
    expect(restosEn("Los gastos bancarios no se proponen: los causa World Office")).toEqual([]);
    expect(restosEn("Circunvalar, extracto atrasado 4 días")).toHaveLength(1);
    expect(restosEn("El modelo sugirió la cuenta 519530")).toHaveLength(1);
    expect(restosEn("Planeación de compras es parte del cierre")).toHaveLength(1);
    expect(restosEn("Planeación de compras no es parte del cierre")).toEqual([]);
  });

  it("no están en la ayuda, los primeros pasos, los límites ni las palabras de estado", () => {
    expect(restosEn(JSON.stringify(AYUDA))).toEqual([]);
    expect(restosEn(JSON.stringify(ESTADOS_EN_PALABRAS))).toEqual([]);
    expect(restosEn(JSON.stringify(LIMITES))).toEqual([]);
  });

  it("no están en los textos de las páginas de app/ ni en nucleo/ (sin comentarios)", () => {
    const hallados = [...archivos("app"), ...archivos("nucleo")].flatMap((ruta) => restosEn(sinComentarios(readFileSync(ruta, "utf8"))).map((r) => `${ruta}: ${r}`));
    expect(hallados).toEqual([]);
  });

  it("no están en el README ni en docs/recorrido.md", () => {
    expect(restosEn(readFileSync("README.md", "utf8"))).toEqual([]);
    expect(restosEn(readFileSync("docs/recorrido.md", "utf8"))).toEqual([]);
  });
});

// R21 (tasks/r21-…md, «Pruebas que se escriben primero»): ni la navegación vieja («Más», «Accesos» como entrada,
// «Cierre por sede» como inicio) en lo que se lee para grabar ni en la navegación de cada rol.
describe("textos de la navegación vieja (R21)", () => {
  it("la lista los reconoce en un texto y en una pantalla ya armada", () => {
    expect(navegacionViejaEnTexto("En el teléfono, abrir «Más» y después «Accesos»")).toEqual(["«Más» como entrada", "«Accesos» como entrada"]);
    expect(navegacionViejaEnTexto("Entrar: llega a «Cierre por sede»")).toEqual(["«Cierre por sede» como inicio"]);
    expect(navegacionViejaEnTexto("Abrir «Personas y accesos»; «Cierre por sede» está en el menú")).toEqual([]);
    expect(navegacionViejaEnHtml('<nav><a href="/accesos"><svg></svg><span>Accesos</span></a></nav>')).toEqual(["«Accesos» como entrada"]);
    expect(navegacionViejaEnHtml('<button type="button"><span>Más</span></button>')).toEqual(["«Más» como entrada"]);
    expect(navegacionViejaEnHtml('<option value="accesos">Accesos</option><a href="/bitacora">Ver 50 más</a>')).toEqual([]);
    // R53: «Más» de un documento abre su hoja «Más acciones» en la misma página; no es una entrada de navegación.
    expect(navegacionViejaEnHtml('<button type="button" aria-haspopup="dialog" aria-controls="mas" data-panel-abre="mas" class="x">Más</button>')).toEqual([]);
  });

  it("no están en docs/recorrido.md, el README, la ayuda ni los textos de app/ y nucleo/", () => {
    expect(navegacionViejaEnTexto(readFileSync("docs/recorrido.md", "utf8"))).toEqual([]);
    expect(navegacionViejaEnTexto(readFileSync("README.md", "utf8"))).toEqual([]);
    expect(navegacionViejaEnTexto(JSON.stringify(AYUDA))).toEqual([]);
    const hallados = [...archivos("app"), ...archivos("nucleo"), ...archivos("components")].flatMap((ruta) => navegacionViejaEnTexto(sinComentarios(readFileSync(ruta, "utf8"))).map((r) => `${ruta}: ${r}`));
    expect(hallados).toEqual([]);
  });

  it("ningún rol tiene «Más» ni «Accesos» en su navegación, y ninguno entra a «Cierre por sede»", () => {
    for (const rol of ["dueno", "contador", "auxiliar", "colaborador"] as Rol[]) {
      const nav = navegacionDe(rol, { sede: "Cable" });
      const nombres = [...nav.secciones, ...nav.ajustes].flatMap((s) => s.entradas.map((e) => e.nombre));
      expect(nombres, rol).not.toContain("Más");
      expect(nombres, rol).not.toContain("Accesos");
      expect(inicioDe(rol), rol).not.toBe("/cierre");
    }
  });
});
