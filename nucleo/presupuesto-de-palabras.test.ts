import { describe, expect, it } from "vitest";
import {
  ANTES_DEL_PRIMER_BOTON,
  analizarHtml,
  contarPalabras,
  contarPalabrasDeTexto,
  contarFilas,
  medirArbol,
  palabrasAntesDelPrimerBoton,
  presupuestoDe,
  revisarPresupuesto,
  TABLA_DE_PRESUPUESTO,
} from "./presupuesto-de-palabras";

const contar = (html: string) => contarPalabras(analizarHtml(html));

describe("la cuenta de palabras a la vista (igual a contarPalabras de la maqueta)", () => {
  it("cuenta palabras con la misma expresión: cifras con punto y coma, apóstrofos y guiones son una palabra", () => {
    expect(contarPalabrasDeTexto("Faltan 13 de 21 partes")).toBe(5);
    expect(contarPalabrasDeTexto("$ 1.250.000,50 en Cable–Norte")).toBe(3);
    expect(contarPalabrasDeTexto("l’agua co-op . , –")).toBe(2);
    expect(contarPalabrasDeTexto("")).toBe(0);
  });

  it("un <details> cerrado solo cuenta su summary; abierto cuenta todo", () => {
    expect(contar("<details><summary>Ver los fijos</summary><p>Tres palabras más</p></details>")).toBe(3);
    expect(contar("<details open><summary>Ver los fijos</summary><p>Tres palabras más</p></details>")).toBe(6);
    expect(contar('<details open=""><summary>Ver</summary>uno dos</details>')).toBe(3);
  });

  it("un campo cuenta su valor, no su etiqueta interna; el oculto no cuenta", () => {
    expect(contar('<input value="Hernán Ospina">')).toBe(2);
    expect(contar('<input type="hidden" value="no se ve">')).toBe(0);
    expect(contar('<input placeholder="Escribe el nombre">')).toBe(0);
    expect(contar("<textarea>Llegó incompleto el pedido</textarea>")).toBe(4);
    expect(contar("<select><option>Uno</option><option selected>Dos tres</option></select>")).toBe(2);
    expect(contar("<select><option>Primera opción</option><option>Segunda</option></select>")).toBe(2);
  });

  it("no cuenta svg, script, style, hidden, display:none ni lo que es solo para lector de pantalla", () => {
    expect(contar('<p>Hola <svg aria-hidden="true"><text>icono</text></svg>mundo</p>')).toBe(2);
    expect(contar("<script>var una = 'dos tres';</script><style>.a{b:c}</style><p>uno</p>")).toBe(1);
    expect(contar("<p hidden>no se ve</p><p>sí</p>")).toBe(1);
    expect(contar('<p style="display: none">no se ve</p><p style="color:red">se ve</p>')).toBe(2);
    expect(contar('<span class="sr-only">Abrir el menú</span><span class="sr">Rol</span><b>Bandeja</b>')).toBe(1);
  });

  it("entiende entidades, comentarios y elementos vacíos", () => {
    expect(contar("<p>Caf&eacute;&nbsp;y&#160;pan &amp; <!-- nota oculta --> sal<br>dulce<img alt='foto'></p>")).toBe(5);
    expect(contar("<p>Cecilia&#x2019;s &lt;b&gt;</p>")).toBe(2);
  });

  it("el árbol serializado del navegador se cuenta con la misma función", () => {
    const arbol = { tipo: "elemento" as const, etiqueta: "main", oculto: false, clases: [], atributos: {}, hijos: [
      { tipo: "texto" as const, texto: "Faltan 13 de 21 partes" },
      { tipo: "elemento" as const, etiqueta: "select", oculto: false, clases: [], atributos: {}, valor: "Octubre", hijos: [] },
      { tipo: "elemento" as const, etiqueta: "div", oculto: true, clases: [], atributos: {}, hijos: [{ tipo: "texto" as const, texto: "invisible" }] },
    ] };
    expect(contarPalabras(arbol)).toBe(6);
  });
});

describe("palabras antes del primer botón", () => {
  it("cuenta en orden de documento hasta el primer botón, sin contar el botón", () => {
    const r = palabrasAntesDelPrimerBoton(analizarHtml("<h1>Bandeja</h1><p>2 esperan tu decisión</p><button>Aprobar todo</button><p>después</p>"));
    expect(r).toEqual({ palabras: 5, hayBoton: true });
  });

  it("un enlace con forma de botón cuenta como botón; un enlace normal no", () => {
    expect(palabrasAntesDelPrimerBoton(analizarHtml('<p>Lee <a href="/x">la guía</a> y</p><a data-slot="button" href="/y">Ir</a>')).palabras).toBe(4);
    expect(palabrasAntesDelPrimerBoton(analizarHtml('<p>uno</p><a class="btn prim" href="#x">Invitar</a>')).palabras).toBe(1);
    expect(palabrasAntesDelPrimerBoton(analizarHtml('<p>uno</p><input type="submit" value="Guardar">')).palabras).toBe(1);
    expect(palabrasAntesDelPrimerBoton(analizarHtml('<p>uno</p><div role="button">Abrir</div>')).palabras).toBe(1);
  });

  it("[S] el «?», los conmutadores (pestañas, plegables) y las filas no son el primer botón; lo oculto tampoco", () => {
    const html = `<h1>Bandeja <button class="q" aria-label="Qué es esto: Bandeja">?</button></h1>
      <button aria-pressed="true">Todo 12</button><button aria-expanded="false">Coinciden</button>
      <ul><li data-fila><button>Ferretería Central 120.000</button></li></ul>
      <details><summary>Más</summary><button>Escondido</button></details>
      <button>Aprobar</button>`;
    // Bandeja · Todo 12 · Coinciden · Ferretería Central 120.000 · Más = 8
    expect(palabrasAntesDelPrimerBoton(analizarHtml(html))).toEqual({ palabras: 8, hayBoton: true });
  });

  it("sin botón, las palabras antes del botón son todas", () => {
    expect(palabrasAntesDelPrimerBoton(analizarHtml("<p>uno dos</p>"))).toEqual({ palabras: 2, hayBoton: false });
  });
});

describe("filas a la vista", () => {
  it("cuenta las filas visibles más externas", () => {
    const html = `<ul><li data-fila>a</li><li data-fila>b<span data-fila>c</span></li><li data-fila hidden>d</li></ul>
      <table><tbody><tr data-fila><td>x</td></tr></tbody></table><details><summary>s</summary><div data-fila>z</div></details>`;
    expect(contarFilas(analizarHtml(html))).toBe(3);
  });
});

describe("la tabla de la regla 2 (docs/diseno/limpieza/03-reglas.md)", () => {
  it("Inicio de la dueña: 120, y 137 el primer día con la guía", () => {
    expect(presupuestoDe("/panel", "dueno")).toMatchObject({ tipo: "fijo", palabras: 120, primerDia: 137, fuente: "regla 2" });
  });

  it("Cierre por sede: 120", () => {
    expect(presupuestoDe("/cierre", "dueno")).toMatchObject({ tipo: "fijo", palabras: 120, fuente: "regla 2" });
    expect(presupuestoDe("/cierre", "contador")).toMatchObject({ palabras: 120 });
  });

  it("listas (Bandeja y Personas y accesos): 40 de texto fijo y 12 por fila", () => {
    for (const rol of ["dueno", "contador", "auxiliar"] as const) expect(presupuestoDe("/bandeja", rol)).toMatchObject({ tipo: "lista", fijo: 40, porFila: 12, fuente: "regla 2" });
    expect(presupuestoDe("/accesos", "dueno")).toMatchObject({ tipo: "lista", fijo: 40, porFila: 12 });
    // R60: Por enviar a World Office y Bitácora, como listas (antes, lo medido en la maqueta: 48 y 137).
    for (const rol of ["dueno", "contador", "auxiliar"] as const) {
      expect(presupuestoDe("/salida", rol)).toMatchObject({ tipo: "lista", fijo: 40, porFila: 12, fuente: "regla 2" });
      expect(presupuestoDe("/bitacora", rol)).toMatchObject({ tipo: "lista", fijo: 40, porFila: 12, fuente: "regla 2" });
    }
  });

  it("Ajustes: 60", () => {
    for (const ruta of ["/parametros", "/limites", "/aprobacion", "/modelo", "/sedes", "/accesos/invitar"]) expect(presupuestoDe(ruta, "dueno")).toMatchObject({ tipo: "fijo", palabras: 60 });
    expect(presupuestoDe("/parametros", "contador")).toMatchObject({ palabras: 60 });
    expect(presupuestoDe("/migracion", "contador")).toMatchObject({ palabras: 60 });
  });

  it("en toda pantalla, no más de 40 antes del primer botón", () => {
    expect(ANTES_DEL_PRIMER_BOTON).toBe(40);
    for (const fila of TABLA_DE_PRESUPUESTO) expect(fila.antesDelBoton).toBe(40);
  });

  it("las pantallas que la regla 2 no nombra llevan lo medido en la maqueta (D170 [S]) y lo dicen", () => {
    const tuDia = presupuestoDe("/tu-dia", "auxiliar");
    expect(tuDia).toMatchObject({ tipo: "fijo", fuente: "maqueta" });
    expect(presupuestoDe("/inicio", "contador")).toMatchObject({ fuente: "maqueta" });
    // R61 (la tarea): Mi sede es el inicio de la colaboradora: 120, como el Inicio de la regla 2 (137 el primer día).
    expect(presupuestoDe("/mi-sede", "colaborador")).toMatchObject({ tipo: "fijo", palabras: 120, primerDia: 137, fuente: "regla 2" });
  });

  it("las rutas con identificador caen en su patrón; una ruta desconocida no tiene presupuesto de palabras", () => {
    expect(presupuestoDe("/cierre/3f1c-uuid", "dueno")).toMatchObject({ palabras: 120 });
    expect(presupuestoDe("/accesos/abc123", "dueno")).toMatchObject({ palabras: 60 });
    expect(presupuestoDe("/documentos/abc", "contador")).toMatchObject({ fuente: "maqueta" });
    expect(presupuestoDe("/bandeja?vista=atencion", "contador")).toMatchObject({ tipo: "lista" });
    expect(presupuestoDe("/no-existe", "dueno")).toBeNull();
  });

  it("cada fila de la tabla es única por ruta y rol", () => {
    const claves = TABLA_DE_PRESUPUESTO.map((f) => `${f.ruta}|${f.rol}`);
    expect(new Set(claves).size).toBe(claves.length);
  });
});

describe("revisar una medida contra el presupuesto", () => {
  it("pasa, y falla por palabras, por filas o por antes del botón", () => {
    const medida = (html: string) => medirArbol(analizarHtml(html));
    const corta = medida("<h1>Cierre</h1><button>Cerrar</button>");
    expect(revisarPresupuesto("/cierre", "dueno", corta)).toEqual({ presupuesto: expect.anything(), fallas: [] });

    const larga = medida(`<p>${"palabra ".repeat(121)}</p><button>Cerrar</button>`);
    const r = revisarPresupuesto("/cierre", "dueno", larga);
    expect(r.fallas.map((f) => f.que)).toEqual(["palabras", "antes del primer botón"]);
    expect(r.fallas[0]).toMatchObject({ medido: 122, presupuesto: 120 }); // 121 y «Cerrar»

    const lista = medida(`<h1>Bandeja</h1><ul>${"<li data-fila>uno dos tres</li>".repeat(3)}</ul>`);
    expect(lista).toMatchObject({ palabras: 10, filas: 3 });
    expect(revisarPresupuesto("/bandeja", "dueno", lista).fallas).toEqual([]);
  });

  it("el primer día (con «Por dónde empiezo») el Inicio admite 137", () => {
    const m = { palabras: 130, antesDelBoton: 10, filas: 0, hayBoton: true };
    expect(revisarPresupuesto("/panel", "dueno", m).fallas).toHaveLength(1);
    expect(revisarPresupuesto("/panel", "dueno", m, { primerDia: true }).fallas).toHaveLength(0);
  });

  it("[S] una pantalla sin ningún botón no se revisa por antes del botón (no hay acción que esperar)", () => {
    expect(revisarPresupuesto("/de-las-sedes", "auxiliar", { palabras: 94, antesDelBoton: 94, filas: 6, hayBoton: false }).fallas).toEqual([]);
  });

  it("los módulos, Mi sede y Tu manual tienen su cifra de la maqueta por rol", () => {
    expect(presupuestoDe("/modulos/nomina", "contador")).toMatchObject({ fuente: "maqueta", palabras: 94 });
    expect(presupuestoDe("/modulos/compras?pestana=soportes", "colaborador")).toMatchObject({ palabras: 48 });
    expect(presupuestoDe("/modulos/nomina", "auxiliar")).toBeNull();
    expect(presupuestoDe("/mi-sede/conteo", "colaborador")).toMatchObject({ fuente: "maqueta" });
    expect(presupuestoDe("/ayuda/manual", "dueno")).toMatchObject({ fuente: "maqueta" });
    expect(presupuestoDe("/inicio", "contador")).toMatchObject({ palabras: 121, primerDia: 144 });
  });

  it("una ruta sin presupuesto solo se revisa por antes del botón", () => {
    expect(revisarPresupuesto("/no-existe", "dueno", { palabras: 999, antesDelBoton: 41, filas: 0, hayBoton: true }).fallas.map((f) => f.que)).toEqual(["antes del primer botón"]);
  });
});
