import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { estadoDeDocumento, humanizar, leerExplicacion, loDistinto, motivoEnPantalla, origenEnPantalla, pesos } from "./palabras";

describe("palabras en pantalla", () => {
  it("ningún estado interno llega a la pantalla con su nombre técnico", () => {
    expect(estadoDeDocumento("en_revision")).toBe("Por revisar");
    expect(estadoDeDocumento("en_cola")).toBe("Por enviar a World Office");
    expect(estadoDeDocumento("aprobado")).toBe("Por enviar a World Office");
    expect(estadoDeDocumento("confirmado")).toBe("En World Office");
    expect(estadoDeDocumento("rechazado")).toBe("Devuelto por World Office");
    for (const estado of ["en_revision", "aprobado", "en_cola", "incierto", "confirmado", "rechazado", "descartado", "reversado"]) {
      expect(estadoDeDocumento(estado), estado).not.toContain("_");
      expect(estadoDeDocumento(estado), estado).not.toBe(estado);
    }
  });

  it("cada motivo y cada origen se dice con palabras; uno que aún no tiene texto propio se lee igual", () => {
    expect(motivoEnPantalla("total_distinto_a_renglones")).toBe("Total distinto a la suma de renglones");
    expect(motivoEnPantalla("pago_sin_factura")).toBe("Pago sin factura");
    expect(origenEnPantalla("regla")).toBe("De una regla");
    expect(origenEnPantalla("sugerencia")).toBe("Sugerencia del modelo");
    expect(humanizar("suma_de_renglones")).toBe("Suma de renglones");
  });

  // #38: el detalle de las excepciones de compras, egresos y conciliación trae estas claves; sin etiqueta propia salían
  // «Razon» e «Identificacion» en «Necesita atención».
  it("las claves del detalle que piden tilde salen con tilde (#38)", () => {
    expect(humanizar("razon")).toBe("Razón");
    expect(humanizar("identificacion")).toBe("Identificación");
  });

  // R34: las columnas del reporte de inventarios (las tres clases) salían «Consumo teorico» y «Conteo fisico».
  it("las columnas del reporte de inventarios salen con tilde (R34)", () => {
    expect(humanizar("consumo_teorico")).toBe("Consumo teórico");
    expect(humanizar("existencia_teorica")).toBe("Existencia teórica");
    expect(humanizar("conteo_fisico")).toBe("Conteo físico");
  });

  it("un monto de la base se muestra en pesos, llegue como número o como texto", () => {
    expect(pesos(39662000)).toBe("$ 396.620");
    expect(pesos("123456")).toBe("$ 1.234,56");
    expect(pesos("no es un monto")).toBe("");
  });

  it("lee una explicación sin confiar en su forma", () => {
    expect(leerExplicacion(null)).toEqual({ campos: [], alertas: [], correcciones: [], sugerencias: [] });
    // Fase 3: la confianza de una sugerencia solo se lee si es una de las tres; otra cosa queda sin confianza.
    const conSugerencias = leerExplicacion({ sugerencias: [{ item: "Extintor", cuenta: "514525", centro_costo: "CC-02", confianza: "baja", confianza_porque: "Nada aprobado antes respalda esta cuenta." }, { item: "Otro", cuenta: "1", confianza: "altísima", modelo: "historial de lo aprobado" }, "basura"] });
    expect(conSugerencias.sugerencias).toEqual([
      { item: "Extintor", cuenta: "514525", centro_costo: "CC-02", confianza: "baja", porque: "Nada aprobado antes respalda esta cuenta.", porHistorial: false },
      // R9: la que trae el nombre del historial dice que no la sugirió un modelo.
      { item: "Otro", cuenta: "1", centro_costo: "", confianza: null, porque: "", porHistorial: true },
    ]);
    const leida = leerExplicacion({ campos: [{ campo: "Cuenta", valor: "143505", origen: "regla" }, "basura"], alertas: ["Sin factura a la vista", 7], correcciones: [{ campo: "Cuenta", antes: "1", despues: "2", quien: "Hernán" }] });
    expect(leida.campos).toEqual([{ campo: "Cuenta", valor: "143505", origen: "regla", detalle: "" }]);
    expect(leida.alertas).toEqual(["Sin factura a la vista", "7"]);
    expect(leida.correcciones).toHaveLength(1);
  });

  it("lo distinto va primero: alertas, versión nueva, correcciones, nota crédito o documento sin regla", () => {
    const base = { tipo_documento: "FC", version: 1, regla_id: "r", explicacion: { campos: [], alertas: [] } };
    expect(loDistinto(base)).toEqual([]);
    expect(loDistinto({ ...base, tipo_documento: "NC" })).toEqual(["Es una nota crédito"]);
    expect(loDistinto({ ...base, version: 2 })).toEqual(["Volvió de World Office y se corrigió"]);
    expect(loDistinto({ ...base, regla_id: null })).toEqual(["No salió de una regla"]);
    // Un egreso o una liquidación de datáfono toman sus cuentas de los parámetros: sin regla no son «distintos».
    expect(loDistinto({ ...base, tipo_documento: "CE", regla_id: null })).toEqual([]);
    expect(loDistinto({ ...base, tipo_documento: "CC", regla_id: null })).toEqual([]);
    expect(loDistinto({ ...base, tipo_documento: "CE", regla_id: null, explicacion: { alertas: ["Es un anticipo"] } })).toEqual(["Es un anticipo"]);
    expect(loDistinto({ ...base, explicacion: { alertas: ["No se encontró la factura"], correcciones: [{ campo: "Cuenta" }] } })).toEqual(["No se encontró la factura", "Tiene correcciones hechas a mano"]);
  });
});

describe("ninguna pantalla cambia un estado directamente", () => {
  const archivosDe = (carpeta: string): string[] =>
    readdirSync(carpeta).flatMap((nombre) => {
      const ruta = path.join(carpeta, nombre);
      if (nombre === "node_modules" || nombre.startsWith(".")) return [];
      return statSync(ruta).isDirectory() ? archivosDe(ruta) : /\.(ts|tsx)$/.test(nombre) ? [ruta] : [];
    });

  it("app/, components/ y lib/ no escriben en documentos, líneas, cola, excepciones ni periodos: todo pasa por nucleo/ciclo.ts", () => {
    const escritura = /\.from\(\s*["'](documentos|lineas|cola_salida|excepciones|periodos)["']\s*\)\s*\.(update|insert|delete|upsert)\s*\(/;
    const archivos = ["app", "components", "lib"].flatMap(archivosDe);
    expect(archivos.length).toBeGreaterThan(20);
    for (const archivo of archivos) expect(readFileSync(archivo, "utf8"), archivo).not.toMatch(escritura);
    // Y el ciclo tampoco escribe a mano: solo llama a las funciones `ciclo_*` de la base.
    const ciclo = readFileSync(path.join("nucleo", "ciclo.ts"), "utf8");
    expect(ciclo).not.toMatch(escritura);
    expect(ciclo.match(/\.rpc\("ciclo_[a-z_]+"/g)?.length).toBeGreaterThanOrEqual(10);
  });
});
