// R62 · A241: las cuentas y las frases de Ayuda, «Tu manual» y Novedades limpias, sin base.
import { describe, expect, it } from "vitest";
import { AYUDA, ESTADOS_EN_PALABRAS, MANUAL } from "./ayuda";
import { etiquetaDeCuanto, filasDeComoFunciona, filasDeTuTrabajo, loQuePuedeElRol, partesDelManual, plazoCorto, preguntasDelContador } from "./ayuda-limpia";
import { QUIEN_HACE_QUE } from "./quien-hace-que";
import { ROLES } from "./permisos";
import { TIPOS_DE_NOVEDAD } from "./mi-sede";

describe("Ayuda limpia", () => {
  it("«Tu trabajo»: cuatro filas con su número de pasos, en el orden de la maqueta", () => {
    const filas = filasDeTuTrabajo(AYUDA.dueno);
    expect(filas.map((f) => f.titulo)).toEqual(["La primera vez", "Cada día", "Cada semana", "En cada cierre de mes"]);
    expect(filas.map((f) => f.clave)).toEqual(["primera-vez", "cada-dia", "cada-semana", "en-el-cierre"]);
    expect(filas.map((f) => f.cuenta)).toEqual([AYUDA.dueno.primerosPasos.length, AYUDA.dueno.cadaDia.length, AYUDA.dueno.cadaSemana.length, AYUDA.dueno.enElCierre.length]);
    for (const f of filas) expect(f.pasos.length).toBe(f.cuenta);
    // El caso dorado de la maqueta (la dueña): 4, 3, 6 y 4.
    expect(filas.map((f) => f.cuenta)).toEqual([4, 3, 6, 4]);
  });

  it("«Cómo funciona»: seis filas; «Lo que le llega a cada uno» sin número", () => {
    for (const rol of ROLES) {
      const filas = filasDeComoFunciona(AYUDA[rol]);
      expect(filas.map((f) => f.titulo), rol).toEqual(["Quién hace qué", "El camino de un documento", "Lo que le llega a cada uno", "Qué significa cada palabra", "A quién acudir", "Ten presente"]);
      expect(filas.map((f) => f.cuenta), rol).toEqual([QUIEN_HACE_QUE.length, 5, undefined, ESTADOS_EN_PALABRAS.length, AYUDA[rol].aQuienAcudir.length, AYUDA[rol].ojo.length]);
      expect(new Set(filas.map((f) => f.clave)).size).toBe(6);
    }
    expect(filasDeComoFunciona(AYUDA.dueno)[0]?.cuenta).toBe(16);
  });

  it("«Quién hace qué» del rol que mira: las 16 acciones con su «Sí» o «No», en el orden de la tabla", () => {
    const sede = loQuePuedeElRol("colaborador");
    expect(sede.map((f) => f.que)).toEqual(QUIEN_HACE_QUE.map((a) => a.que));
    expect(sede.filter((f) => f.puede).map((f) => f.clave)).toEqual(["subir_soporte", "confirmar_recibo", "cuadrar_caja", "reportar_novedad"]);
    expect(sede.find((f) => f.clave === "aprobar")?.puede).toBe(false);
    const duena = loQuePuedeElRol("dueno");
    expect(duena.filter((f) => !f.puede).map((f) => f.clave)).toEqual(["reportar_novedad", "devolver_a_la_sede", "pasar_al_contador", "devolver_a_la_auxiliar"]);
    for (const rol of ROLES) for (const f of loQuePuedeElRol(rol)) expect(f.puede).toBe(QUIEN_HACE_QUE.find((a) => a.clave === f.clave)?.quien[rol]);
  });
});

describe("«Tu manual» en cinco bloques", () => {
  it("las cinco partes y «Ten presente», cada una con su cuenta", () => {
    const m = MANUAL.dueno;
    const partes = partesDelManual(m);
    expect(partes.map((p) => p.titulo)).toEqual(["1. Qué haces", "2. Tu primer día", "3. Cada semana", "4. Cada mes", "5. Si algo no cuadra", "Ten presente"]);
    expect(partes.map((p) => p.id)).toEqual(["que-haces", "primer-dia", "cada-semana", "cada-mes", "si-algo-no-cuadra", "ten-presente"]);
    expect(partes[0]?.resumen).toBe(`${m.queHace.puntos.length} puntos`);
    expect(partes[1]?.resumen).toBe(`${m.primerDia.length} pasos`);
    expect(partes[2]?.resumen).toBe(`${m.cadaSemana.length} ${m.cadaSemana.length === 1 ? "tarea" : "tareas"}`);
    expect(partes[4]?.resumen).toBe(`${m.siAlgoNoCuadra.length} casos`);
    expect(partes[5]?.resumen).toBe(String(m.tenPresente.length));
  });

  it("el singular: 1 punto, 1 paso, 1 tarea, 1 caso", () => {
    const uno = { ...MANUAL.colaborador, queHace: { resumen: "x", puntos: ["a"] }, primerDia: [{ que: "a" }], cadaSemana: [MANUAL.colaborador.cadaSemana[0]!], cadaMes: [MANUAL.colaborador.cadaMes[0]!], siAlgoNoCuadra: [MANUAL.colaborador.siAlgoNoCuadra[0]!] };
    expect(partesDelManual(uno).slice(0, 5).map((p) => p.resumen)).toEqual(["1 punto", "1 paso", "1 tarea", "1 tarea", "1 caso"]);
  });
});

describe("Novedades limpias", () => {
  it("la etiqueta de cuánto dice horas o días según lo que pasó", () => {
    expect(etiquetaDeCuanto("horas_extra")).toBe("¿Cuántas horas?");
    expect(etiquetaDeCuanto("recargo_nocturno")).toBe("¿Cuántas horas?");
    expect(etiquetaDeCuanto("recargo_dominical")).toBe("¿Cuántas horas?");
    for (const clave of ["incapacidad", "ausencia", "vacaciones"]) expect(etiquetaDeCuanto(clave)).toBe("¿Cuántos días?");
    // Si no se sabe qué pasó (sin JavaScript, antes de elegir), la de siempre.
    expect(etiquetaDeCuanto(null)).toBe("¿Cuántas horas o días?");
    for (const t of TIPOS_DE_NOVEDAD) expect(etiquetaDeCuanto(t.clave)).toMatch(t.unidad === "horas" ? /horas/ : /días/);
  });

  it("la pregunta del contador sube (regla 13): solo las que esperan respuesta, en el orden de la lista", () => {
    const lista = [
      { id: "1", estado: "reportada" },
      { id: "2", estado: "con_pregunta" },
      { id: "3", estado: "incluida" },
      { id: "4", estado: "con_pregunta" },
    ];
    expect(preguntasDelContador(lista).map((n) => n.id)).toEqual(["2", "4"]);
    expect(preguntasDelContador([])).toEqual([]);
  });

  it("el plazo corto junto al título", () => {
    expect(plazoCorto("2026-11-25")).toBe("Plazo 25 nov.");
    expect(plazoCorto("2026-12-05")).toBe("Plazo 5 dic.");
  });
});
