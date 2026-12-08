// R26 (D107 A): los permisos de la persona mandan sobre la pantalla. Una sola función dice qué módulos ve, qué ruta de
// módulo abre y qué acciones ofrece; el tope por rol (D115 [S]) se mantiene: un colaborador nunca aprueba ni ve nómina.
import { describe, expect, it } from "vitest";
import { accesoDe, accionesDeLaMatriz, loQueVeConLoMarcado, modulosDeLaMatriz, type Permiso } from "./acceso";
import { navegacionDe, puedeAbrir } from "@/components/marco/navegacion";
import { plantillaDePermisos, ACCIONES, MODULOS, type ClaveModulo } from "./permisos";

const CABLE = "11111111-1111-1111-1111-111111111111";
const CENTRO = "22222222-2222-2222-2222-222222222222";

// Brayan, colaborador de Cable, con la plantilla de su rol: ver y cargar en compras, inventarios y conciliación.
const BRAYAN: Permiso[] = plantillaDePermisos("colaborador", { sedes: [CABLE], modulos: [] });
const conEgresos: Permiso[] = [...BRAYAN, { modulo: "egresos", sede_id: CABLE, accion: "ver" }, { modulo: "egresos", sede_id: CABLE, accion: "cargar" }];
const sinInventarios: Permiso[] = conEgresos.filter((p) => p.modulo !== "inventarios");

const enMenu = (p: Permiso[]): string[] => navegacionDe("colaborador", { sede: "Cable", permisos: p }).secciones.flatMap((s) => s.entradas.map((e) => e.nombre));

describe("los permisos de la persona mandan (R26)", () => {
  it("con Egresos de Cable habilitado, el menú de Brayan trae Egresos y la ruta abre", () => {
    expect(enMenu(BRAYAN)).not.toContain("Egresos");
    expect(puedeAbrir("colaborador", "/modulos/egresos", BRAYAN)).toBe(false);
    expect(enMenu(conEgresos)).toContain("Egresos");
    expect(puedeAbrir("colaborador", "/modulos/egresos", conEgresos)).toBe(true);
    expect(puedeAbrir("colaborador", "/modulos/egresos?sede=x", conEgresos)).toBe(true);
    expect(accesoDe("colaborador", conEgresos).puede("cargar", "egresos", CABLE)).toBe(true);
    expect(accesoDe("colaborador", conEgresos).puede("cargar", "egresos", CENTRO)).toBe(false);
  });

  it("sin Inventarios, el menú no lo trae y la ruta no abre", () => {
    expect(enMenu(conEgresos)).toContain("Inventarios");
    expect(enMenu(sinInventarios)).not.toContain("Inventarios");
    expect(puedeAbrir("colaborador", "/modulos/inventarios", sinInventarios)).toBe(false);
    // Mi sede y Ayuda siguen: son del rol, no de un módulo.
    expect(puedeAbrir("colaborador", "/mi-sede", sinInventarios)).toBe(true);
    expect(puedeAbrir("colaborador", "/mi-sede/subir", sinInventarios)).toBe(true);
    expect(puedeAbrir("colaborador", "/ayuda", sinInventarios)).toBe(true);
  });

  it("solo «cargar» sin «ver» no abre el módulo", () => {
    const soloCargar: Permiso[] = [{ modulo: "egresos", sede_id: CABLE, accion: "cargar" }];
    expect(accesoDe("colaborador", soloCargar).modulos).toEqual([]);
    expect(puedeAbrir("colaborador", "/modulos/egresos", soloCargar)).toBe(false);
  });

  it("ningún permiso marcado da «aprobar» ni nómina a un colaborador (el tope del rol)", () => {
    const todo: Permiso[] = MODULOS.flatMap((modulo) => ACCIONES.map((accion) => ({ modulo, sede_id: null, accion })));
    const a = accesoDe("colaborador", todo);
    for (const m of MODULOS) {
      expect(a.puede("aprobar", m, CABLE), m).toBe(false);
      expect(a.puede("cerrar", m, CABLE), m).toBe(false);
    }
    expect(a.modulos).not.toContain("nomina");
    expect(a.modulos).not.toContain("migracion");
    expect(puedeAbrir("colaborador", "/modulos/nomina", todo)).toBe(false);
    expect(enMenu(todo)).not.toContain("Nómina");
    // La auxiliar tampoco ve nómina ni cierra; el contador no carga.
    expect(accesoDe("auxiliar", todo).modulos).not.toContain("nomina");
    expect(accesoDe("auxiliar", todo).puede("cerrar", "compras", CABLE)).toBe(false);
    expect(accesoDe("contador", todo).puede("cargar", "compras", CABLE)).toBe(false);
    expect(accesoDe("contador", todo).modulos).toContain("nomina");
  });

  it("el contador ve Nómina en su menú solo con el permiso", () => {
    const sinNomina = plantillaDePermisos("contador", { sedes: [], modulos: [] }).filter((p) => p.modulo !== "nomina");
    const nombresDe = (p: Permiso[]): string[] => navegacionDe("contador", { permisos: p }).secciones.flatMap((s) => s.entradas.map((e) => e.nombre));
    expect(nombresDe(plantillaDePermisos("contador", { sedes: [], modulos: [] }))).toContain("Nómina");
    expect(nombresDe(sinNomina)).not.toContain("Nómina");
    expect(puedeAbrir("contador", "/modulos/nomina", sinNomina)).toBe(false);
    expect(puedeAbrir("contador", "/bandeja", sinNomina)).toBe(true);
  });

  it("la auxiliar sin ningún módulo no tiene «Módulos» en la barra, pero sí su Bandeja", () => {
    const nav = navegacionDe("auxiliar", { permisos: [] });
    const barra = nav.secciones.flatMap((s) => s.entradas.map((e) => e.nombre));
    expect(barra).not.toContain("Módulos");
    expect(barra).toContain("Bandeja");
    expect(puedeAbrir("auxiliar", "/modulos/compras", [])).toBe(false);
  });

  it("«Módulos» de la auxiliar lleva al primer módulo que ve", () => {
    const soloEgresos: Permiso[] = [{ modulo: "egresos", sede_id: null, accion: "ver" }];
    const modulos = navegacionDe("auxiliar", { permisos: soloEgresos }).secciones.flatMap((s) => s.entradas).find((e) => e.nombre === "Módulos");
    expect(modulos?.ruta).toBe("/modulos/egresos");
  });

  it("sin permisos dados, la navegación es la plantilla del rol (la de la invitación)", () => {
    for (const rol of ["dueno", "contador", "auxiliar", "colaborador"] as const) {
      const plantilla = plantillaDePermisos(rol, { sedes: rol === "colaborador" ? [CABLE] : [], modulos: [] });
      expect(navegacionDe(rol, { permisos: plantilla }).todas.map((e) => e.ruta), rol).toEqual(navegacionDe(rol).todas.map((e) => e.ruta));
    }
  });
});

describe("la matriz solo ofrece lo que tiene pantalla (R26)", () => {
  it("al colaborador: sin nómina ni migración, solo ver y cargar, y cargar solo donde hay qué cargar", () => {
    expect(modulosDeLaMatriz("colaborador")).not.toContain("nomina");
    expect(modulosDeLaMatriz("colaborador")).not.toContain("migracion");
    for (const m of modulosDeLaMatriz("colaborador")) {
      for (const a of accionesDeLaMatriz("colaborador", m)) expect(["ver", "cargar"], `${m} ${a}`).toContain(a);
    }
    expect(accionesDeLaMatriz("colaborador", "egresos")).toEqual(["ver", "cargar"]);
    // Planeación e impuestos no tienen archivo que cargar: solo ver.
    expect(accionesDeLaMatriz("colaborador", "planeacion")).toEqual(["ver"]);
    expect(accionesDeLaMatriz("colaborador", "impuestos")).toEqual(["ver"]);
  });

  it("al contador: Migración solo «ver»; nunca cargar", () => {
    expect(modulosDeLaMatriz("contador")).toContain("migracion");
    expect(accionesDeLaMatriz("contador", "migracion")).toEqual(["ver"]);
    expect(accionesDeLaMatriz("contador", "compras")).toEqual(["ver", "aprobar", "cerrar"]);
    expect(accionesDeLaMatriz("contador", "planeacion")).toEqual(["ver", "aprobar", "cerrar"]);
  });

  it("toda acción que ofrece la matriz la reconoce la función de acceso", () => {
    for (const rol of ["contador", "auxiliar", "colaborador"] as const) {
      for (const m of modulosDeLaMatriz(rol)) {
        for (const accion of accionesDeLaMatriz(rol, m)) {
          const a = accesoDe(rol, [{ modulo: m as ClaveModulo, sede_id: CABLE, accion }, { modulo: m as ClaveModulo, sede_id: CABLE, accion: "ver" }]);
          expect(a.puede(accion, m, CABLE), `${rol} ${m} ${accion}`).toBe(true);
        }
      }
    }
  });

  it("dice en una línea qué ve hoy la persona con lo guardado", () => {
    expect(loQueVeConLoMarcado("colaborador", sinInventarios)).toBe(
      // R36: la plantilla del colaborador trae «ver» de Planeación.
      "Hoy ve Compras, Egresos, Planeación de compras y Conciliación bancaria, y puede cargar en Compras, Egresos y Conciliación bancaria.",
    );
    expect(loQueVeConLoMarcado("colaborador", [])).toBe("Hoy no ve ningún módulo: solo Mi sede, Lo que cargaste y Ayuda.");
    expect(loQueVeConLoMarcado("contador", [{ modulo: "compras", sede_id: null, accion: "ver" }])).toBe("Hoy ve Compras.");
    // La nómina cuenta si la tiene; Migración se dice dónde está.
    expect(loQueVeConLoMarcado("contador", [{ modulo: "nomina", sede_id: null, accion: "ver" }, { modulo: "migracion", sede_id: null, accion: "ver" }])).toBe("Hoy ve Nómina y Migración (en Ajustes).");
  });
});
