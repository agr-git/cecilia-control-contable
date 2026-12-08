// R11 · N5: los motivos de un traspaso y «quién lo tiene ahora» (arquitectura-de-datos.md, secciones 3 y 4).
// Regla pura, sin base.
import { describe, expect, it } from "vitest";
import { MOTIVOS_DE_DEVOLUCION, motivoEnPalabras, quienLoTiene, type EstadoDelObjeto, type TraspasoAbierto } from "./traspasos";

const NATALIA = { id: "n", nombre: "Natalia Restrepo" };
const HERNAN = { id: "h", nombre: "Hernán Ospina" };
const LUZ = { id: "l", nombre: "Luz Dary Henao" };

describe("los motivos de devolver a la sede", () => {
  it("es una lista cerrada con sus palabras, y cada motivo dice qué hacer", () => {
    expect(MOTIVOS_DE_DEVOLUCION.length).toBeGreaterThanOrEqual(4);
    const claves = MOTIVOS_DE_DEVOLUCION.map((m) => m.clave);
    expect(new Set(claves).size).toBe(claves.length);
    for (const m of MOTIVOS_DE_DEVOLUCION) {
      expect(m.clave).toMatch(/^[a-z_]+$/);
      expect(m.texto.length).toBeGreaterThan(5);
      expect(m.pide.length).toBeGreaterThan(5);
    }
    expect(motivoEnPalabras("valor_ilegible")).toBe("No se ve el valor en la foto");
  });

  it("un motivo que no está en la lista no se inventa", () => {
    expect(() => motivoEnPalabras("lo_que_sea")).toThrow(/motivo/);
  });
});

describe("quién lo tiene ahora", () => {
  const devuelto: TraspasoAbierto = { tipo: "devolver_a_la_sede", de: NATALIA, para: LUZ, paraRol: "colaborador" };
  const pasado: TraspasoAbierto = { tipo: "pasar_al_contador", de: NATALIA, para: null, paraRol: "contador" };

  it("un traspaso abierto manda: lo tiene quien lo recibió", () => {
    expect(quienLoTiene({ objeto: "soporte", estado: "por_completar" }, devuelto)).toEqual({ quien: "persona", nombre: LUZ.nombre, texto: "Lo tiene Luz Dary Henao" });
    expect(quienLoTiene({ objeto: "documento", estado: "en_revision" }, pasado)).toEqual({ quien: "rol", rol: "contador", texto: "Lo tiene el contador" });
    expect(quienLoTiene({ objeto: "documento", estado: "en_revision" }, { ...pasado, para: HERNAN })).toMatchObject({ texto: "Lo tiene Hernán Ospina" });
  });

  const casos: [EstadoDelObjeto, string][] = [
    [{ objeto: "soporte", estado: "por_completar" }, "Lo tiene la auxiliar contable"],
    [{ objeto: "soporte", estado: "por_decidir" }, "Lo tiene la auxiliar contable"],
    [{ objeto: "recibo", estado: "distinto" }, "Lo tiene la auxiliar contable"],
    [{ objeto: "documento", estado: "en_revision", modulo: "compras" }, "Lo tiene la auxiliar contable"],
    [{ objeto: "documento", estado: "en_revision", modulo: "nomina", validado: false }, "Lo tiene el contador"],
    [{ objeto: "documento", estado: "en_revision", modulo: "nomina", validado: true }, "Lo tiene la dueña"],
    [{ objeto: "documento", estado: "aprobado" }, "Por enviar a World Office"],
    [{ objeto: "documento", estado: "en_cola" }, "Por enviar a World Office"],
    [{ objeto: "documento", estado: "incierto" }, "Por enviar a World Office"],
    [{ objeto: "documento", estado: "confirmado" }, "En World Office"],
    [{ objeto: "documento", estado: "rechazado" }, "Devuelto por World Office: lo tiene la auxiliar contable"],
    [{ objeto: "novedad", estado: "reportada" }, "Lo tiene el contador"],
    [{ objeto: "novedad", estado: "con_pregunta" }, "El contador te hizo una pregunta"],
    [{ objeto: "novedad", estado: "incluida" }, "Incluida en la nómina"],
    [{ objeto: "soporte", estado: "registrado" }, "Listo"],
  ];
  it.each(casos)("sin traspaso abierto, por el estado: %o", (estado, texto) => {
    expect(quienLoTiene(estado, null).texto).toBe(texto);
  });
});

// R20 · Las salidas de un documento según quién mira (DR-19, DR-20, DR-21) y lo que se escribe al devolver o pasar.
import { leerDevolucion, leerNotaDeTraspaso, salidasDelDocumento, teclaDeTraspaso, type VistaDelDocumento } from "./traspasos";

const base: VistaDelDocumento = { rol: "auxiliar", estado: "en_revision", modulo: "compras", aprueba: true, autorEsDeLaSede: true, abierto: null, validada: false, puedeAutorizar: false };

describe("R20 · las salidas de un documento", () => {
  it("la auxiliar que aprueba tiene sus tres salidas y puede preguntarle a la sede", () => {
    expect(salidasDelDocumento(base)).toEqual({ devolverALaSede: true, pasarAlContador: true, devolverALaAuxiliar: false, preguntarALaSede: true, devolverNomina: false });
  });
  it("sin nadie de la sede que lo subiera, no hay a quién devolverlo ni a quién preguntarle", () => {
    const s = salidasDelDocumento({ ...base, autorEsDeLaSede: false });
    expect(s.devolverALaSede).toBe(false);
    expect(s.preguntarALaSede).toBe(false);
    expect(s.pasarAlContador).toBe(true);
  });
  it("con un traspaso abierto no se devuelve ni se pasa otra vez (uno abierto por objeto)", () => {
    const s = salidasDelDocumento({ ...base, abierto: { tipo: "pasar_al_contador", paraMi: false, deMi: true } });
    expect(s.devolverALaSede).toBe(false);
    expect(s.pasarAlContador).toBe(false);
  });
  it("lo que ya salió de revisión no se devuelve ni se pasa", () => {
    for (const estado of ["aprobado", "en_cola", "confirmado", "rechazado", "descartado"]) {
      const s = salidasDelDocumento({ ...base, estado });
      expect(s.devolverALaSede).toBe(false);
      expect(s.pasarAlContador).toBe(false);
    }
  });
  it("lo que la sede dijo que llegó se devuelve o se pasa aunque la compra ya esté en World Office", () => {
    const s = salidasDelDocumento({ ...base, estado: "confirmado", objeto: "recibo" });
    expect(s.devolverALaSede).toBe(true);
    expect(s.pasarAlContador).toBe(true);
  });
  it("sin permiso de aprobar en esa sede, no hay salidas", () => {
    expect(Object.values(salidasDelDocumento({ ...base, aprueba: false })).some(Boolean)).toBe(false);
  });
  it("el contador con lo que le pasaron: devolvérselo a la auxiliar; no lo pasa al contador", () => {
    const s = salidasDelDocumento({ ...base, rol: "contador", abierto: { tipo: "pasar_al_contador", paraMi: true, deMi: false } });
    expect(s.devolverALaAuxiliar).toBe(true);
    expect(s.pasarAlContador).toBe(false);
    expect(s.devolverALaSede).toBe(false);
    expect(s.preguntarALaSede).toBe(true);
  });
  it("el contador sin traspaso abierto puede devolver a la sede, no devolver a la auxiliar", () => {
    const s = salidasDelDocumento({ ...base, rol: "contador" });
    expect(s.devolverALaSede).toBe(true);
    expect(s.devolverALaAuxiliar).toBe(false);
    expect(s.pasarAlContador).toBe(false);
  });
  it("la dueña devuelve al contador la nómina validada que le toca autorizar, y nada más", () => {
    const nomina: VistaDelDocumento = { ...base, rol: "dueno", modulo: "nomina", validada: true, puedeAutorizar: true, autorEsDeLaSede: false };
    expect(salidasDelDocumento(nomina)).toEqual({ devolverALaSede: false, pasarAlContador: false, devolverALaAuxiliar: false, preguntarALaSede: false, devolverNomina: true });
    expect(salidasDelDocumento({ ...nomina, validada: false }).devolverNomina).toBe(false);
    expect(salidasDelDocumento({ ...nomina, puedeAutorizar: false }).devolverNomina).toBe(false);
    expect(salidasDelDocumento({ ...nomina, modulo: "compras" }).devolverNomina).toBe(false);
  });
  it("la colaboradora no tiene ninguna de estas salidas", () => {
    expect(Object.values(salidasDelDocumento({ ...base, rol: "colaborador" })).some(Boolean)).toBe(false);
  });
  it("la nómina no se devuelve a la sede ni se pasa al contador (es del contador)", () => {
    const s = salidasDelDocumento({ ...base, modulo: "nomina" });
    expect(s.devolverALaSede).toBe(false);
    expect(s.pasarAlContador).toBe(false);
  });
});

describe("R20 · lo que se escribe al devolver o pasar", () => {
  it("devolver pide un motivo de la lista; la nota es opcional y se recorta", () => {
    expect(leerDevolucion({ motivo: "valor_ilegible", nota: "  " })).toEqual({ ok: true, motivo: "valor_ilegible", nota: "" });
    expect(leerDevolucion({ motivo: "inventado", nota: "" })).toEqual({ ok: false, mensaje: "Elige el motivo de la lista." });
    expect(leerDevolucion({ motivo: "", nota: "x" }).ok).toBe(false);
    const larga = leerDevolucion({ motivo: "otro", nota: "a".repeat(400) });
    expect(larga.ok && larga.nota.length).toBe(280);
  });
  it("con «Otro motivo», la nota es obligatoria (si no, la sede no sabe qué hacer)", () => {
    expect(leerDevolucion({ motivo: "otro", nota: "" })).toEqual({ ok: false, mensaje: "Con «Otro motivo», escribe qué tiene que hacer la sede." });
  });
  it("pasar, devolver a la auxiliar o devolver la nómina piden una nota de al menos tres letras (la base pide lo mismo)", () => {
    expect(leerNotaDeTraspaso("ok")).toEqual({ ok: false, mensaje: "Escribe una nota para quien lo recibe." });
    expect(leerNotaDeTraspaso("  Revisa el IVA  ")).toEqual({ ok: true, nota: "Revisa el IVA" });
    expect(leerNotaDeTraspaso("Por favor", 5)).toEqual({ ok: true, nota: "Por favor" });
    expect(leerNotaDeTraspaso("Mal", 5).ok).toBe(false);
  });
});

describe("R20 · las teclas D y P de la bandeja", () => {
  it("D lleva a devolver y P a pasar, en el documento enfocado; las demás no son de traspasos", () => {
    expect(teclaDeTraspaso("d", "abc")).toBe("/documentos/abc#devolver");
    expect(teclaDeTraspaso("D", "abc")).toBe("/documentos/abc#devolver");
    expect(teclaDeTraspaso("p", "abc")).toBe("/documentos/abc#pasar");
    expect(teclaDeTraspaso("a", "abc")).toBeNull();
    expect(teclaDeTraspaso("d", null)).toBeNull();
  });
});
