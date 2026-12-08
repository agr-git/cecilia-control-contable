// R60 · «Por enviar a World Office» limpio (tasks/r60-limpieza-por-enviar-bitacora-y-migracion.md; maqueta
// 91-pestanas.js, salidaDespues): el cupo con su barra, cuándo sube el aviso ámbar (regla 13), las cinco fichas con su
// número y cuál viene elegida. Casos dorados con los números del demo (quedan 46 de 100; 3 por enviar, 1 sin confirmar,
// 1 devuelto, 54 en World Office). Escritas antes que nucleo/por-enviar.ts.
import { describe, expect, it } from "vitest";
import { proyeccionDeConteos } from "./cupo";
import { avisosDelCupo, cupoALaVista, fichasDeSalida, resumenDeLoQueFalta, vistaDeSalida, VISTAS_DE_SALIDA } from "./por-enviar";

const SEDES = [{ id: "a", nombre: "Cable" }, { id: "b", nombre: "Centro" }];

describe("el cupo a la vista", () => {
  it("dice cuántos quedan y la barra mide lo que queda", () => {
    expect(cupoALaVista(54, 100)).toEqual({ frase: "Quedan 46 de 100 documentos este mes", quedan: 46, porcentaje: 46 });
  });
  it("no baja de cero ni pasa de cien", () => {
    expect(cupoALaVista(130, 100)).toEqual({ frase: "Quedan 0 de 100 documentos este mes", quedan: 0, porcentaje: 0 });
    expect(cupoALaVista(0, 100).porcentaje).toBe(100);
    expect(cupoALaVista(0, 0).porcentaje).toBe(0);
  });
});

describe("cuándo sube el aviso del cupo (regla 13)", () => {
  it("con cupo de sobra y todo lo del mes cabe, no sube nada", () => {
    const p = proyeccionDeConteos([{ sede_id: "a", porEnviar: 3, enRevision: 10, porDigitar: 0, gasta: 13 }], SEDES, 54, 100);
    expect(avisosDelCupo(54, 100, p)).toEqual([]);
  });
  it("sube cuando se acabó", () => {
    expect(avisosDelCupo(100, 100, null)).toEqual(["Se acabó el cupo de documentos de World Office de este mes: lo que falte espera al mes siguiente o se hace a mano con el archivo."]);
  });
  it("sube al pasar del 80 %", () => {
    expect(avisosDelCupo(80, 100, null)).toEqual(["Ya se usó el 80 % del cupo de World Office de este mes."]);
    expect(avisosDelCupo(79, 100, null)).toEqual([]);
  });
  it("sube cuando lo de este mes no cabe, aunque quede cupo", () => {
    const p = proyeccionDeConteos([{ sede_id: "a", porEnviar: 20, enRevision: 40, porDigitar: 0, gasta: 60 }], SEDES, 54, 100);
    expect(avisosDelCupo(54, 100, p)).toEqual(["Lo de este mes pide 60 documentos y quedan 46 de 100: faltan 14. Lo que no quepa queda aprobado y espera al mes siguiente, o se digita a mano en World Office."]);
  });
  it("con el cupo acabado y lo del mes sin caber, los dos", () => {
    const p = proyeccionDeConteos([{ sede_id: "a", porEnviar: 1, enRevision: 0, porDigitar: 0, gasta: 1 }], SEDES, 100, 100);
    expect(avisosDelCupo(100, 100, p)).toHaveLength(2);
  });
});

describe("lo que falta por salir, en una fila", () => {
  it("dice cuántos gastan del cupo", () => {
    const p = proyeccionDeConteos([{ sede_id: "a", porEnviar: 3, enRevision: 44, porDigitar: 1, gasta: 47 }], SEDES, 50, 100);
    expect(resumenDeLoQueFalta(p)).toEqual({ cifra: 47, texto: "gastan del cupo", alcanza: true });
  });
  it("uno, en singular, y nada", () => {
    expect(resumenDeLoQueFalta(proyeccionDeConteos([{ sede_id: "a", porEnviar: 1, enRevision: 0, porDigitar: 0, gasta: 1 }], SEDES, 0, 100)).texto).toBe("gasta del cupo");
    expect(resumenDeLoQueFalta(proyeccionDeConteos([], SEDES, 0, 100))).toEqual({ cifra: 0, texto: "nada gasta del cupo", alcanza: true });
  });
});

describe("las cinco fichas", () => {
  const conteos = { enviar: 3, "sin-confirmar": 1, devueltos: 1, "en-wo": 54, reversados: 0 };
  it("van en el orden de la maqueta, con su número y la dirección de cada una", () => {
    expect(fichasDeSalida(conteos, "/salida").map((f) => [f.clave, f.nombre, f.n, f.href])).toEqual([
      ["enviar", "Por enviar", 3, "/salida?vista=enviar"],
      ["sin-confirmar", "Sin confirmar", 1, "/salida?vista=sin-confirmar"],
      ["devueltos", "Devueltos", 1, "/salida?vista=devueltos"],
      ["en-wo", "En World Office", 54, "/salida?vista=en-wo"],
      ["reversados", "Reversados", 0, "/salida?vista=reversados"],
    ]);
  });
  it("cada estado de documento cae en una sola ficha", () => {
    const todos = VISTAS_DE_SALIDA.flatMap((v) => v.estados);
    expect(new Set(todos).size).toBe(todos.length);
    expect([...todos].sort()).toEqual(["aprobado", "confirmado", "en_cola", "incierto", "rechazado", "reversado"]);
  });
});

describe("la ficha elegida", () => {
  const vacio = { enviar: 0, "sin-confirmar": 0, devueltos: 0, "en-wo": 0, reversados: 0 };
  it("la que pide la dirección, si existe", () => {
    expect(vistaDeSalida("en-wo", { ...vacio, enviar: 3 })).toBe("en-wo");
    expect(vistaDeSalida("reversados", vacio)).toBe("reversados");
  });
  it("sin pedirla, la primera que pide atención: por enviar, luego sin confirmar, luego devueltos", () => {
    expect(vistaDeSalida(undefined, { ...vacio, enviar: 3, "sin-confirmar": 1 })).toBe("enviar");
    expect(vistaDeSalida(undefined, { ...vacio, "sin-confirmar": 1, devueltos: 2 })).toBe("sin-confirmar");
    expect(vistaDeSalida(undefined, { ...vacio, devueltos: 2, "en-wo": 9 })).toBe("devueltos");
  });
  it("sin nada que pida atención, por enviar (dice «No hay nada por enviar.»)", () => {
    expect(vistaDeSalida(undefined, { ...vacio, "en-wo": 54 })).toBe("enviar");
    expect(vistaDeSalida("otra", vacio)).toBe("enviar");
  });
});
