// R15 · Personas y accesos: la ficha en palabras, la plantilla de la invitación y la matriz fina en lista.
import { describe, expect, it } from "vitest";
import {
  ACCIONES_DEL_ROL,
  anuncioDeLaFila,
  hojaDePersona,
  lineaDeLaFicha,
  resumenDeModulos,
  LO_QUE_RECIBE,
  PUEDE_Y_NO_PUEDE,
  conNominaDe,
  modulosEnLista,
  plantillaDeInvitacion,
  puedeTenerNomina,
  sedesEnPalabras,
  tieneNomina,
} from "./personas";
import type { PermisoNuevo } from "./permisos";

const CENTRO = "11111111-1111-4111-8111-111111111111";
const CABLE = "22222222-2222-4222-8222-222222222222";
const SEDES = new Map([
  [CENTRO, "Centro"],
  [CABLE, "Cable"],
]);
const p = (modulo: PermisoNuevo["modulo"], sede_id: string | null, accion: PermisoNuevo["accion"]): PermisoNuevo => ({ modulo, sede_id, accion });

describe("los módulos de una persona, en lista (DR-07)", () => {
  it("el colaborador de Cable: un renglón con sus tres módulos, «Ver y cargar · Cable»", () => {
    const permisos = ["compras", "inventarios", "conciliacion"].flatMap((m) => [p(m as PermisoNuevo["modulo"], CABLE, "ver"), p(m as PermisoNuevo["modulo"], CABLE, "cargar")]);
    expect(modulosEnLista(permisos, SEDES)).toEqual([{ modulos: "Compras, Inventarios y Conciliación bancaria", acciones: "Ver y cargar", sedes: "Cable" }]);
  });

  it("agrupa por acciones y sedes; la nómina no va en la lista (tiene su propia sección)", () => {
    const permisos = [
      p("compras", null, "ver"),
      p("compras", null, "aprobar"),
      p("egresos", null, "ver"),
      p("egresos", null, "aprobar"),
      p("nomina", null, "ver"),
      p("inventarios", CENTRO, "ver"),
    ];
    expect(modulosEnLista(permisos, SEDES)).toEqual([
      { modulos: "Compras y Egresos", acciones: "Ver y aprobar", sedes: "Todas las sedes" },
      { modulos: "Inventarios", acciones: "Ver", sedes: "Centro" },
    ]);
  });

  it("sin permisos: nada que listar", () => {
    expect(modulosEnLista([], SEDES)).toEqual([]);
    expect(modulosEnLista([p("nomina", null, "ver")], SEDES)).toEqual([]);
  });

  it("las sedes en palabras", () => {
    expect(sedesEnPalabras([null], SEDES)).toBe("Todas las sedes");
    expect(sedesEnPalabras([CABLE, CENTRO], SEDES)).toBe("Cable y Centro");
    expect(sedesEnPalabras([], SEDES)).toBe("Ninguna sede");
  });
});

describe("la nómina (DR-07, I-C11)", () => {
  it("solo el contador puede tener el permiso; la dueña ya lo tiene; colaborador y auxiliar, nunca", () => {
    expect(puedeTenerNomina("contador")).toBe(true);
    expect(puedeTenerNomina("colaborador")).toBe(false);
    expect(puedeTenerNomina("auxiliar")).toBe(false);
    expect(puedeTenerNomina("dueno")).toBe(false);
  });

  it("tiene nómina quien puede verla", () => {
    expect(tieneNomina([p("nomina", null, "ver")])).toBe(true);
    expect(tieneNomina([p("compras", null, "ver")])).toBe(false);
  });

  it("darla o quitarla toca solo las filas de nómina, con las acciones del rol en todas las sedes", () => {
    const base = [p("compras", null, "ver"), p("compras", null, "aprobar")];
    expect(conNominaDe("contador", base, true)).toEqual([...base, p("nomina", null, "ver"), p("nomina", null, "aprobar"), p("nomina", null, "cerrar")]);
    expect(conNominaDe("contador", [...base, p("nomina", null, "ver")], false)).toEqual(base);
  });
});

describe("la plantilla de la invitación", () => {
  it("el colaborador con una sede y un módulo: ver y cargar solo ahí", () => {
    expect(plantillaDeInvitacion({ rol: "colaborador", sedes: [CABLE], modulos: ["compras"], nomina: false })).toEqual([p("compras", CABLE, "ver"), p("compras", CABLE, "cargar")]);
  });

  it("el contador, sin nómina salvo que se marque", () => {
    const sin = plantillaDeInvitacion({ rol: "contador", sedes: [], modulos: [], nomina: false });
    expect(sin.some((x) => x.modulo === "nomina")).toBe(false);
    expect(sin.every((x) => x.sede_id === null)).toBe(true);
    const con = plantillaDeInvitacion({ rol: "contador", sedes: [], modulos: [], nomina: true });
    expect(con.filter((x) => x.modulo === "nomina").map((x) => x.accion)).toEqual(["ver", "aprobar", "cerrar"]);
  });

  it("la auxiliar nunca recibe nómina, aunque se marque", () => {
    expect(plantillaDeInvitacion({ rol: "auxiliar", sedes: [], modulos: [], nomina: true }).some((x) => x.modulo === "nomina")).toBe(false);
  });

  it("la dueña recibe todo", () => {
    expect(plantillaDeInvitacion({ rol: "dueno", sedes: [], modulos: [], nomina: false }).some((x) => x.modulo === "nomina" && x.accion === "cerrar")).toBe(true);
  });
});

describe("los textos de cada rol", () => {
  it("cada rol dice lo que puede, lo que no y lo que recibe al invitarlo", () => {
    for (const rol of ["dueno", "contador", "auxiliar", "colaborador"] as const) {
      expect(PUEDE_Y_NO_PUEDE[rol].puede.length).toBeGreaterThan(0);
      expect(PUEDE_Y_NO_PUEDE[rol].noPuede.length).toBeGreaterThan(0);
      expect(LO_QUE_RECIBE[rol].length).toBeGreaterThan(0);
    }
    expect(ACCIONES_DEL_ROL.colaborador).toEqual(["ver", "cargar"]);
    expect(ACCIONES_DEL_ROL.auxiliar).not.toContain("cerrar");
  });
});

describe("las fechas sin hora (D85)", () => {
  it("el día es el de Bogotá y el año sobra si es el de hoy", async () => {
    const { diaEnBogota, fechaSinHora } = await import("./personas");
    expect(diaEnBogota("2026-11-11T03:00:00Z")).toBe("2026-11-10");
    expect(fechaSinHora("2026-11-11T14:00:00Z", "2026-11-10")).toBe("11 de noviembre");
    expect(fechaSinHora("2025-12-31T14:00:00Z", "2026-11-10")).toBe("31 de diciembre de 2025");
  });
});

// R55 · La limpieza de Personas y accesos: lo que anuncia la fila, la línea de la ficha, la hoja pedida y el resumen
// de «Módulos y sedes».
describe("R55 · lo que anuncia la fila de una persona", () => {
  const HOY = "2026-11-10";
  it("«Activo» no se anuncia: la fila dice cuándo entró", () => {
    expect(anuncioDeLaFila({ estado: { estado: "Activo" }, ultimoIngreso: "2026-11-10" }, HOY)).toEqual({ estado: null, linea: "Entró: hoy" });
    expect(anuncioDeLaFila({ estado: { estado: "Activo" }, ultimoIngreso: "2026-11-09" }, HOY)).toEqual({ estado: null, linea: "Entró: ayer" });
    expect(anuncioDeLaFila({ estado: { estado: "Activo" }, ultimoIngreso: "2026-10-27" }, HOY)).toEqual({ estado: null, linea: "Entró: 27 de octubre" });
    expect(anuncioDeLaFila({ estado: { estado: "Activo" }, ultimoIngreso: null }, HOY)).toEqual({ estado: null, linea: "Nunca ha ingresado" });
  });
  it("la invitación pendiente, la vencida y «Sin acceso» sí se anuncian", () => {
    expect(anuncioDeLaFila({ estado: { estado: "Invitación pendiente", venceEn: "2026-11-17T14:00:00Z" }, ultimoIngreso: null }, HOY)).toEqual({ estado: "Invitación pendiente", linea: "Vence el 17 de noviembre" });
    expect(anuncioDeLaFila({ estado: { estado: "Invitación vencida", vencioEn: "2026-11-06T14:00:00Z" }, ultimoIngreso: null }, HOY)).toEqual({ estado: "Invitación vencida", linea: "Venció el 6 de noviembre" });
    expect(anuncioDeLaFila({ estado: { estado: "Sin acceso" }, ultimoIngreso: "2026-11-02" }, HOY)).toEqual({ estado: "Sin acceso", linea: "Entró: 2 de noviembre" });
  });
  it("la línea de la ficha", () => {
    expect(lineaDeLaFicha({ estado: { estado: "Activo" }, ultimoIngreso: "2026-11-10" }, HOY)).toBe("Entró: hoy");
    expect(lineaDeLaFicha({ estado: { estado: "Invitación pendiente", venceEn: "2026-11-17T14:00:00Z" }, ultimoIngreso: null }, HOY)).toBe("Todavía no ha entrado. La invitación vence el 17 de noviembre");
    expect(lineaDeLaFicha({ estado: { estado: "Invitación vencida", vencioEn: "2026-11-06T14:00:00Z" }, ultimoIngreso: null }, HOY)).toBe("La invitación venció el 6 de noviembre");
    expect(lineaDeLaFicha({ estado: { estado: "Sin acceso" }, ultimoIngreso: "2026-11-02" }, HOY)).toBe("Ya no puede entrar");
  });
  it("la hoja pedida por la dirección: ?panel= y, como antes, ?cambiar=", () => {
    expect(hojaDePersona({})).toBeNull();
    expect(hojaDePersona({ panel: "rol" })).toBe("rol");
    expect(hojaDePersona({ cambiar: "sede" })).toBe("sede");
    expect(hojaDePersona({ cambiar: "datos" })).toBe("datos");
    expect(hojaDePersona({ panel: "eliminar", cambiar: "rol" })).toBe("eliminar");
    for (const h of ["puede", "mas"]) expect(hojaDePersona({ panel: h })).toBe(h);
    expect(hojaDePersona({ panel: "otra" })).toBeNull();
  });
  it("«Módulos y sedes» en una fila: las sedes como valor y los módulos debajo (más de tres, contados)", () => {
    const col: PermisoNuevo[] = ["compras", "inventarios", "conciliacion"].flatMap((m) => (["ver", "cargar"] as const).map((accion) => ({ modulo: m as PermisoNuevo["modulo"], sede_id: CABLE, accion })));
    expect(resumenDeModulos("colaborador", col, SEDES)).toEqual({ sedes: "Cable", modulos: "Compras, Inventarios y Conciliación bancaria" });
    const cont: PermisoNuevo[] = ["compras", "egresos", "conciliacion", "inventarios", "impuestos", "nomina"].map((m) => ({ modulo: m as PermisoNuevo["modulo"], sede_id: null, accion: "ver" }));
    expect(resumenDeModulos("contador", cont, SEDES)).toEqual({ sedes: "Todas las sedes", modulos: "5 módulos" });
    expect(resumenDeModulos("auxiliar", [], SEDES)).toEqual({ sedes: "Ninguna sede", modulos: "Sin módulos" });
    expect(resumenDeModulos("dueno", [], SEDES)).toEqual({ sedes: "Todas las sedes", modulos: "Todos los módulos" });
  });
});
