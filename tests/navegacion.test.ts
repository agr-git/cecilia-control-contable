// R12 · La barra por secciones (decisión 0007, puntos 1, 2 y 7; DR-03 y DR-15; la maqueta aprobada). Pura: sin base.
import { describe, expect, it } from "vitest";
import { entradaActiva, navegacionDe, puedeAbrir, tituloDe, type Navegacion } from "@/components/marco/navegacion";
import type { Rol } from "@/nucleo/permisos";

const nombres = (nav: Navegacion) => nav.secciones.map((s) => [s.titulo, s.entradas.map((e) => e.nombre)]);
const ajustes = (nav: Navegacion) => nav.ajustes.map((s) => [s.titulo, s.entradas.map((e) => e.nombre)]);
const rutasDe = (nav: Navegacion) => new Set(nav.todas.map((e) => e.ruta.split("#")[0]?.split("?")[0]));

describe("las secciones de cada rol, como la 0007 y la maqueta", () => {
  it("dueña: Inicio · Para revisar · Ayuda", () => {
    expect(nombres(navegacionDe("dueno"))).toEqual([
      [null, ["Inicio"]],
      ["Para revisar", ["Cierre por sede", "Módulos", "Por enviar a World Office", "Bitácora", "Bandeja"]],
      [null, ["Ayuda"]],
    ]);
  });
  it("contador: Inicio · Tu trabajo · Bitácora y Ayuda", () => {
    expect(nombres(navegacionDe("contador"))).toEqual([
      [null, ["Inicio"]],
      ["Tu trabajo", ["Cierre por sede", "Nómina", "Módulos", "Bandeja", "Por enviar a World Office"]],
      [null, ["Bitácora", "Ayuda"]],
    ]);
  });
  it("auxiliar: Tu día · Tu trabajo · Bitácora y Ayuda; sin Se aprueba solo ni Parámetros", () => {
    const nav = navegacionDe("auxiliar");
    expect(nombres(nav)).toEqual([
      [null, ["Tu día"]],
      // R18 (DR-19): «De las sedes» entra en «Tu trabajo», después de la Bandeja.
      ["Tu trabajo", ["Bandeja", "De las sedes", "Módulos", "Por enviar a World Office"]],
      [null, ["Bitácora", "Ayuda"]],
    ]);
    // R18: «Tu día» es su propia pantalla, no la bandeja.
    expect(nav.secciones[0]?.entradas[0]?.ruta).toBe("/tu-dia");
    expect(rutasDe(nav).has("/aprobacion")).toBe(false);
    expect(rutasDe(nav).has("/parametros")).toBe(false);
  });
  it("colaborador: Mi sede · En <sede>, con sus módulos · Ayuda", () => {
    expect(nombres(navegacionDe("colaborador", { sede: "Cable" }))).toEqual([
      [null, ["Mi sede"]],
      // R17 (DR-18): «Lo que cargaste» va primero en «En <sede>».
      // R36: más Planeación de compras, que la sede ve (solo la suya).
      ["En Cable", ["Lo que cargaste", "Compras", "Conciliación bancaria", "Inventarios", "Planeación de compras"]],
      [null, ["Ayuda"]],
    ]);
    expect(navegacionDe("colaborador").secciones[1]?.titulo).toBe("En tu sede");
  });
  it("ninguna sección pasa de cinco entradas", () => {
    for (const rol of ["dueno", "contador", "auxiliar", "colaborador"] as Rol[]) {
      for (const s of [...navegacionDe(rol).secciones, ...navegacionDe(rol).ajustes]) expect(s.entradas.length).toBeLessThanOrEqual(5);
    }
  });
});

describe("Ajustes por rol (DR-15)", () => {
  it("dueña: lo que decide y lo que mira", () => {
    expect(ajustes(navegacionDe("dueno"))).toEqual([
      ["Lo que decides tú", ["Personas y accesos", "Se aprueba solo", "Sedes", "Modelo de lenguaje"]],
      ["Para mirar (los mantiene el contador)", ["Parámetros", "Migración"]],
    ]);
  });
  // R15: «Modelo de lenguaje» es su propia pantalla en Ajustes (antes, /accesos#modelo).
  it("R15: «Modelo de lenguaje» lleva a /modelo, en Ajustes, y se marca ahí", () => {
    const modelo = navegacionDe("dueno").todas.find((e) => e.nombre === "Modelo de lenguaje");
    expect(modelo?.ruta).toBe("/modelo");
    expect(modelo?.ajuste).toBe(true);
    expect(entradaActiva(navegacionDe("dueno"), "/modelo", "")?.nombre).toBe("Modelo de lenguaje");
    expect(navegacionDe("dueno").todas.some((e) => e.ruta.includes("#"))).toBe(false);
  });
  it("contador: lo que mantiene", () => {
    expect(ajustes(navegacionDe("contador"))).toEqual([["Lo que mantienes tú", ["Parámetros", "Se aprueba solo", "Migración"]]]);
  });
  it("auxiliar y colaborador: nada", () => {
    expect(navegacionDe("auxiliar").ajustes).toEqual([]);
    expect(navegacionDe("colaborador").ajustes).toEqual([]);
  });
});

// El registro de accesos de antes de R12 (el menú plano con «Más»), escrito aquí para compararlo.
const MODULOS = ["compras", "egresos", "conciliacion", "inventarios", "planeacion", "nomina", "impuestos"].map((m) => `/modulos/${m}`);
const ANTES: Record<Rol, string[]> = {
  dueno: ["/panel", "/bandeja", "/accesos", "/aprobacion", "/bitacora", ...MODULOS, "/salida", "/parametros", "/sedes/nueva", "/migracion", "/ayuda", "/limites"],
  contador: ["/bandeja", ...MODULOS, "/salida", "/parametros", "/bitacora", "/aprobacion", "/migracion", "/ayuda", "/limites"],
  auxiliar: ["/bandeja", "/modulos/compras", "/modulos/egresos", "/modulos/conciliacion", "/modulos/inventarios", "/modulos/impuestos", "/salida", "/bitacora", "/ayuda", "/aprobacion", "/parametros", "/limites"],
  colaborador: ["/mi-sede", "/modulos/compras", "/modulos/inventarios", "/modulos/conciliacion", "/ayuda", "/migracion", "/limites"],
};
// Lo que la 0007 quita a propósito: las pantallas que a ese rol solo le decían «no» (I-A17, I-A27).
const QUITA_LA_0007: Record<Rol, string[]> = { dueno: [], contador: [], auxiliar: ["/aprobacion", "/parametros"], colaborador: ["/migracion"] };
// Lo que la 0007 suma a propósito.
// R16: «Cierre por sede» se mudó de /panel a /cierre; lo que la 0007 sumó al contador es ahora /cierre.
const SUMA_LA_0007: Record<Rol, string[]> = { dueno: [], contador: ["/cierre"], auxiliar: [], colaborador: [] };
// R16: la dueña tiene su inicio (/panel) y, aparte, «Cierre por sede» (/cierre).
const SUMA_R16: Record<Rol, string[]> = { dueno: ["/cierre"], contador: [], auxiliar: [], colaborador: [] };
// R15: «Modelo de lenguaje» deja de ser la tarjeta de /accesos (/accesos#modelo) y tiene su propia pantalla, /modelo.
const SUMA_R15: Record<Rol, string[]> = { dueno: ["/modelo"], contador: [], auxiliar: [], colaborador: [] };
// R17: el colaborador suma «Lo que cargaste» (/mi-sede/cargaste).
const SUMA_R17: Record<Rol, string[]> = { dueno: [], contador: [], auxiliar: [], colaborador: ["/mi-sede/cargaste"] };
// R18: la auxiliar suma «Tu día» (/tu-dia, su inicio) y «De las sedes» (/de-las-sedes).
const SUMA_R18: Record<Rol, string[]> = { dueno: [], contador: [], auxiliar: ["/tu-dia", "/de-las-sedes"], colaborador: [] };
// R19 (DR-20): el inicio del contador.
const SUMA_R19: Record<Rol, string[]> = { dueno: [], contador: ["/inicio"], auxiliar: [], colaborador: [] };
// R36: el colaborador ve la planeación de compras de su sede.
const SUMA_R36: Record<Rol, string[]> = { dueno: [], contador: [], auxiliar: [], colaborador: ["/modulos/planeacion"] };
// R27: «Abrir una sede» (/sedes/nueva) pasa a «Sedes» (/sedes), con /sedes/nueva como pantalla hija.
const CAMBIA_R27 = (rol: Rol, r: string): string => (rol === "dueno" && r === "/sedes/nueva" ? "/sedes" : r);

describe("el registro no gana ni pierde entradas: se regrupa (0007, punto 7)", () => {
  for (const rol of ["dueno", "contador", "auxiliar", "colaborador"] as Rol[]) {
    it(rol, () => {
      const ahora = rutasDe(navegacionDe(rol));
      const esperadas = new Set([...ANTES[rol].filter((r) => !QUITA_LA_0007[rol].includes(r)).map((r) => CAMBIA_R27(rol, r)), ...SUMA_LA_0007[rol], ...SUMA_R15[rol], ...SUMA_R16[rol], ...SUMA_R17[rol], ...SUMA_R18[rol], ...SUMA_R19[rol], ...SUMA_R36[rol]]);
      expect([...ahora].sort()).toEqual([...esperadas].sort());
    });
  }
  it("Límites vive dentro de Ayuda y conserva su ruta para todos", () => {
    for (const rol of ["dueno", "contador", "auxiliar", "colaborador"] as Rol[]) {
      const limites = navegacionDe(rol).todas.find((e) => e.ruta === "/limites");
      expect(limites?.nombre).toBe("Lo que la plataforma no hace");
      expect(navegacionDe(rol).secciones.flatMap((s) => s.entradas).some((e) => e.ruta === "/limites")).toBe(false);
      expect(entradaActiva(navegacionDe(rol), "/limites", "")?.nombre).toBe("Ayuda");
    }
  });
});

describe("la entrada marcada", () => {
  // R19: el inicio del contador es /inicio; la bandeja de atención es su Bandeja.
  it("el contador: Inicio en su inicio, Bandeja en la bandeja y en la de atención", () => {
    const nav = navegacionDe("contador");
    expect(entradaActiva(nav, "/inicio", "")?.nombre).toBe("Inicio");
    expect(entradaActiva(nav, "/bandeja", "?vista=atencion")?.nombre).toBe("Bandeja");
    expect(entradaActiva(nav, "/bandeja", "")?.nombre).toBe("Bandeja");
  });
  it("Nómina antes que Módulos; otro módulo, Módulos", () => {
    const nav = navegacionDe("contador");
    expect(entradaActiva(nav, "/modulos/nomina", "")?.nombre).toBe("Nómina");
    expect(entradaActiva(nav, "/modulos/egresos", "")?.nombre).toBe("Módulos");
  });
  it("una pantalla de Ajustes marca su entrada de Ajustes", () => {
    const a = entradaActiva(navegacionDe("dueno"), "/accesos", "");
    expect(a?.nombre).toBe("Personas y accesos");
    expect(a?.ajuste).toBe(true);
  });
  it("el colaborador: cada módulo es su propia entrada", () => {
    expect(entradaActiva(navegacionDe("colaborador"), "/modulos/inventarios", "")?.nombre).toBe("Inventarios");
  });
});

describe("puedeAbrir: la guarda del servidor es el menú (S15)", () => {
  it("cada ruta del menú, de Ajustes y de «Ir a…» se abre", () => {
    for (const rol of ["dueno", "contador", "auxiliar", "colaborador"] as Rol[]) {
      for (const e of navegacionDe(rol).todas) expect(puedeAbrir(rol, e.ruta.split("#")[0] ?? e.ruta), `${rol} ${e.ruta}`).toBe(true);
    }
  });
  it("lo que no está en el menú de un rol, no", () => {
    expect(puedeAbrir("auxiliar", "/aprobacion")).toBe(false);
    expect(puedeAbrir("auxiliar", "/parametros")).toBe(false);
    expect(puedeAbrir("auxiliar", "/modulos/nomina")).toBe(false);
    expect(puedeAbrir("auxiliar", "/migracion")).toBe(false);
    expect(puedeAbrir("colaborador", "/migracion")).toBe(false);
    expect(puedeAbrir("colaborador", "/modulos/egresos")).toBe(false);
    expect(puedeAbrir("colaborador", "/bandeja")).toBe(false);
    expect(puedeAbrir("contador", "/accesos")).toBe(false);
    expect(puedeAbrir("contador", "/sedes/nueva")).toBe(false);
    expect(puedeAbrir("dueno", "/mi-sede")).toBe(false);
    // R17: las pantallas hijas de Mi sede, solo para quien abre Mi sede.
    expect(puedeAbrir("colaborador", "/mi-sede/novedades")).toBe(true);
    expect(puedeAbrir("colaborador", "/mi-sede/subir?devuelto=x")).toBe(true);
    expect(puedeAbrir("contador", "/mi-sede/novedades")).toBe(false);
    expect(puedeAbrir("dueno", "/mi-sede/caja")).toBe(false);
  });
  // R15: la ficha de una persona, invitar y el modelo de lenguaje son de la dueña; a nadie más se le abren.
  it("R15: la ficha, invitar y el modelo se le abren a la dueña y a nadie más", () => {
    const rutas = ["/accesos/0b6f3b1e-2f4a-4c1d-9a7e-5d2c8b3f4a10", "/accesos/0b6f3b1e-2f4a-4c1d-9a7e-5d2c8b3f4a10?cambiar=sede", "/accesos/invitar", "/accesos/invitar?sede=0b6f3b1e-2f4a-4c1d-9a7e-5d2c8b3f4a10", "/modelo"];
    for (const ruta of rutas) expect(puedeAbrir("dueno", ruta), `dueno ${ruta}`).toBe(true);
    for (const rol of ["contador", "auxiliar", "colaborador"] as Rol[]) {
      for (const ruta of rutas) expect(puedeAbrir(rol, ruta), `${rol} ${ruta}`).toBe(false);
    }
  });
  it("una clave de módulo que no existe no se abre", () => {
    expect(puedeAbrir("dueno", "/modulos/nada")).toBe(false);
  });
});

describe("la ayuda de cada rol solo lleva a pantallas que ese rol abre", () => {
  it("cada paso con ruta pasa la guarda", async () => {
    const { AYUDA } = await import("@/nucleo/ayuda");
    for (const rol of ["dueno", "contador", "auxiliar", "colaborador"] as Rol[]) {
      const p = AYUDA[rol];
      for (const paso of [...p.primerosPasos, ...p.cadaDia, ...p.cadaSemana, ...p.enElCierre]) {
        if (paso.ruta) expect(puedeAbrir(rol, paso.ruta), `${rol} ${paso.ruta}`).toBe(true);
      }
    }
  });
});

describe("el título de la cima", () => {
  it("una pantalla fuera del menú del rol lleva su nombre, no el de la empresa", () => {
    expect(tituloDe(navegacionDe("auxiliar"), "/aprobacion", "")).toBe("Se aprueba solo");
    expect(tituloDe(navegacionDe("colaborador"), "/modulos/nomina", "")).toBe("Nómina");
    expect(tituloDe(navegacionDe("dueno"), "/limites", "")).toBe("Lo que la plataforma no hace");
  });
});

// R44: «Tu manual» es una pantalla hija de Ayuda: la abre cada rol, con «Ayuda» en la cima.
describe("R44: Tu manual, dentro de Ayuda", () => {
  it("cada rol abre /ayuda/manual y la cima dice Ayuda; una ruta inventada debajo de otra pantalla sigue cerrada", () => {
    for (const rol of ["dueno", "contador", "auxiliar", "colaborador"] as const) {
      expect(puedeAbrir(rol, "/ayuda/manual"), rol).toBe(true);
      expect(tituloDe(navegacionDe(rol), "/ayuda/manual", ""), rol).toBe("Ayuda");
    }
    expect(puedeAbrir("colaborador", "/bitacora/manual")).toBe(false);
  });
});
