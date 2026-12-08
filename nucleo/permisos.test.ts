import { describe, expect, it } from "vitest";
import { ACCIONES, conParametro, diferenciaDePermisos, inicioDe, MODULOS, MODULOS_DEL_AUXILIAR, NOMBRE_ROL, plantillaDePermisos, ROLES, rutaDe, type PermisoNuevo } from "./permisos";

const CENTRO = "sede-centro";
const CABLE = "sede-cable";

describe("plantillaDePermisos", () => {
  it("la dueña recibe todo, en todas las sedes, sin importar lo que se marque", () => {
    const permisos = plantillaDePermisos("dueno", { sedes: [CENTRO], modulos: ["compras"] });
    expect(permisos).toHaveLength(MODULOS.length * ACCIONES.length);
    expect(permisos.every((p) => p.sede_id === null)).toBe(true);
  });

  it("el contador recibe ver, aprobar y cerrar en todas las sedes y módulos", () => {
    const permisos = plantillaDePermisos("contador", { sedes: [], modulos: [] });
    expect(permisos).toHaveLength(MODULOS.length * 3);
    expect(new Set(permisos.map((p) => p.accion))).toEqual(new Set(["ver", "aprobar", "cerrar"]));
    expect(permisos.every((p) => p.sede_id === null)).toBe(true);
  });

  // R36: más «ver» de Planeación en su sede (la sede es la que compra), sin cargarla. Antes, 6 permisos y tres módulos.
  it("el colaborador recibe ver y cargar en su sede para compras, inventarios y conciliación, y ver de planeación", () => {
    const permisos = plantillaDePermisos("colaborador", { sedes: [CENTRO], modulos: [] });
    expect(new Set(permisos.map((p) => p.modulo))).toEqual(new Set(["compras", "inventarios", "conciliacion", "planeacion"]));
    expect(new Set(permisos.map((p) => p.accion))).toEqual(new Set(["ver", "cargar"]));
    expect(permisos.filter((p) => p.modulo === "planeacion")).toEqual([{ modulo: "planeacion", sede_id: CENTRO, accion: "ver" }]);
    expect(permisos.every((p) => p.sede_id === CENTRO)).toBe(true);
    expect(permisos).toHaveLength(7);
  });

  it("un colaborador con una sola sede y un solo módulo recibe solo eso", () => {
    const permisos = plantillaDePermisos("colaborador", { sedes: [CABLE], modulos: ["inventarios"] });
    expect(permisos).toEqual([
      { modulo: "inventarios", sede_id: CABLE, accion: "ver" },
      { modulo: "inventarios", sede_id: CABLE, accion: "cargar" },
    ]);
  });

  it("un colaborador sin sede no recibe nada", () => {
    expect(plantillaDePermisos("colaborador", { sedes: [], modulos: ["compras"] })).toEqual([]);
  });

  it("nadie recibe nómina sin que se marque, salvo la dueña y el contador por su plantilla", () => {
    const permisos = plantillaDePermisos("colaborador", { sedes: [CENTRO], modulos: [] });
    expect(permisos.some((p) => p.modulo === "nomina")).toBe(false);
  });
});

describe("diferenciaDePermisos", () => {
  const actual = (id: string, p: PermisoNuevo) => ({ id, ...p });

  it("solo quita lo que sobra y solo da lo que falta", () => {
    const actuales = [
      actual("a", { modulo: "compras", sede_id: CENTRO, accion: "ver" }),
      actual("b", { modulo: "compras", sede_id: CENTRO, accion: "cargar" }),
      actual("c", { modulo: "nomina", sede_id: null, accion: "ver" }),
    ];
    const deseados: PermisoNuevo[] = [
      { modulo: "compras", sede_id: CENTRO, accion: "ver" },
      { modulo: "nomina", sede_id: null, accion: "ver" },
      { modulo: "inventarios", sede_id: CABLE, accion: "ver" },
    ];
    expect(diferenciaDePermisos(actuales, deseados)).toEqual({
      quitar: ["b"],
      dar: [{ modulo: "inventarios", sede_id: CABLE, accion: "ver" }],
    });
  });

  it("sin cambios no hace nada", () => {
    const p: PermisoNuevo = { modulo: "compras", sede_id: null, accion: "ver" };
    expect(diferenciaDePermisos([actual("a", p)], [p, p])).toEqual({ quitar: [], dar: [] });
  });
});

describe("plantillaDePermisos del auxiliar contable (R7)", () => {
  it("ve, carga y aprueba compras, egresos, conciliación, inventarios e impuestos en todas las sedes; sin cerrar y sin nómina", () => {
    const permisos = plantillaDePermisos("auxiliar", { sedes: [], modulos: [] });
    expect(new Set(permisos.map((p) => p.modulo))).toEqual(new Set(MODULOS_DEL_AUXILIAR));
    expect(new Set(MODULOS_DEL_AUXILIAR)).toEqual(new Set(["compras", "egresos", "conciliacion", "inventarios", "impuestos"]));
    expect(new Set(permisos.map((p) => p.accion))).toEqual(new Set(["ver", "cargar", "aprobar"]));
    expect(permisos.every((p) => p.sede_id === null)).toBe(true);
    expect(permisos).toHaveLength(MODULOS_DEL_AUXILIAR.length * 3);
    expect(permisos.some((p) => p.modulo === "nomina" || p.accion === "cerrar")).toBe(false);
  });

  it("lo que se marque lo estrecha, pero nunca le da cerrar", () => {
    const permisos = plantillaDePermisos("auxiliar", { sedes: [CENTRO], modulos: ["compras", "nomina"] });
    expect(permisos.every((p) => p.sede_id === CENTRO)).toBe(true);
    expect(new Set(permisos.map((p) => p.modulo))).toEqual(new Set(["compras", "nomina"]));
    expect(permisos.some((p) => p.accion === "cerrar")).toBe(false);
  });

  it("es un rol más, con su nombre en pantalla", () => {
    expect(ROLES).toContain("auxiliar");
    expect(NOMBRE_ROL.auxiliar).toBe("Auxiliar contable");
  });
});

describe("inicioDe", () => {
  it("cada rol tiene su pantalla de inicio (decisión 0005, h)", () => {
    expect(inicioDe("dueno")).toBe("/panel");
    // R18 (DR-19): el inicio de la auxiliar es «Tu día».
    expect(inicioDe("auxiliar")).toBe("/tu-dia");
    // R19 (DR-20): el contador entra a su inicio: lo que le toca, lo que necesita atención por motivo, el cierre y lo que
    // espera a otros (antes, R7: la bandeja de atención).
    expect(inicioDe("contador")).toBe("/inicio");
    expect(inicioDe("colaborador")).toBe("/mi-sede");
  });

  it("conGuia agrega la guía sin romper el filtro de la bandeja", () => {
    // R19: el inicio del contador ya no es la bandeja; el filtro se sigue probando con la ruta de la bandeja.
    expect(conParametro("/bandeja?vista=atencion", "guia", "1")).toBe("/bandeja?vista=atencion&guia=1");
    expect(conParametro(inicioDe("contador"), "guia", "1")).toBe("/inicio?guia=1");
    expect(conParametro(inicioDe("auxiliar"), "guia", "1")).toBe("/tu-dia?guia=1");
    expect(rutaDe(inicioDe("contador"))).toBe("/inicio");
  });
});
