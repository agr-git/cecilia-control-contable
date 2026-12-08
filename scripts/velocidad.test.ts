// R45 · `pnpm velocidad`: cuánto tarda en verse algo y en verse el contenido de cada pantalla y de cada clic
// principal, por rol y por tamaño. La parte pura (mediana, peor, el plan y la tabla) corre siempre; la corrida de humo,
// con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run scripts/velocidad.test.ts
// Sin URL_APP (o sin ENTORNO=pruebas) queda saltada. No escribe en la base: abre una sola pantalla.
import { config } from "dotenv";
import { describe, expect, it } from "vitest";
import { navegacionDe } from "../components/marco/navegacion";
import { modulos } from "../motores/registro";
import { inicioDe, ROLES } from "../nucleo/permisos";
import { CLICS, ETIQUETAS, META, mediana, peor, planDeVelocidad, resumir, tablaDeVelocidad, type Medida } from "./velocidad-plan";

const URL_APP = process.env.URL_APP ?? "";
const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

describe("pnpm velocidad, el cálculo", () => {
  it("la mediana de cinco corridas es la del medio, y con un número par, el promedio de las dos del medio", () => {
    expect(mediana([900, 120, 300, 5000, 250])).toBe(300);
    expect(mediana([4, 1, 3, 2])).toBe(2.5);
    expect(mediana([])).toBeNull();
  });

  it("la peor es la más lenta", () => {
    expect(peor([900, 120, 300, 5000, 250])).toBe(5000);
    expect(peor([])).toBeNull();
  });

  it("una corrida que falló no entra en la mediana, pero se cuenta", () => {
    const r = resumir([{ algoVisible: 100, contenido: 400 }, { algoVisible: 200, contenido: 600 }, { algoVisible: null, contenido: null, error: "tiempo" }]);
    expect(r.algoVisible).toEqual({ mediana: 150, peor: 200 });
    expect(r.contenido).toEqual({ mediana: 500, peor: 600 });
    expect(r.fallas).toBe(1);
  });

  it("la meta es algo visible en menos de 300 ms y el contenido en menos de 1 s", () => {
    expect(META).toEqual({ algoVisibleMs: 300, contenidoMs: 1000 });
  });
});

describe("pnpm velocidad, el plan: ninguna pantalla se queda sin medir", () => {
  const plan = planDeVelocidad();

  it("mide a los cuatro roles en teléfono y en escritorio", () => {
    for (const rol of ROLES) for (const vista of ["telefono", "escritorio"] as const) expect(plan.some((c) => c.rol === rol && c.vista === vista), `${rol} ${vista}`).toBe(true);
  });

  it("cada pantalla del menú de cada rol (con Ajustes, los módulos que ve y su inicio) está en su plan", () => {
    for (const rol of ROLES) {
      const rutas = new Set(plan.filter((c) => c.rol === rol).flatMap((c) => c.pantallas.map((p) => p.ruta)));
      for (const e of navegacionDe(rol).todas) expect(rutas.has(e.ruta), `${rol}: ${e.ruta}`).toBe(true);
      expect(rutas.has(inicioDe(rol)), `${rol}: inicio`).toBe(true);
    }
  });

  it("cada módulo del registro lo mide al menos un rol", () => {
    const rutas = new Set(plan.flatMap((c) => c.pantallas.map((p) => p.ruta)));
    for (const m of modulos()) expect(rutas.has(`/modulos/${m.clave}`), m.clave).toBe(true);
  });

  // R50: «cambiar de sede» (las pestañas de la pantalla de una sede) → «abrir una parte» (su panel en Cierre por sede).
  it("los clics principales están todos: aprobar, abrir un documento, cambiar de mes, abrir una parte de una sede, cargar un archivo y ver como", () => {
    expect(CLICS.map((c) => c.clave).sort()).toEqual(["abrir-documento", "abrir-parte", "aprobar", "cambiar-mes", "cargar-archivo", "ver-como"]);
    for (const clic of CLICS) expect(plan.some((c) => c.rol === clic.rol && c.clics.some((x) => x.clave === clic.clave)), clic.clave).toBe(true);
  });

  it("--solo deja una sola pantalla de un rol, en una vista, sin clics", () => {
    const solo = planDeVelocidad({ roles: ["dueno"], vistas: ["telefono"], solo: "/ayuda" });
    expect(solo).toHaveLength(1);
    expect(solo[0]!.pantallas.map((p) => p.ruta)).toEqual(["/ayuda"]);
    expect(solo[0]!.clics).toEqual([]);
  });
});

describe("pnpm velocidad, la tabla", () => {
  const plan = planDeVelocidad({ roles: ["dueno"], vistas: ["telefono"] });
  const rapida: Medida = { rol: "dueno", vista: "telefono", tipo: "pantalla", clave: "/panel", nombre: "Inicio", corridas: Array(5).fill({ algoVisible: 120, contenido: 600 }) };
  const lenta: Medida = { rol: "dueno", vista: "telefono", tipo: "pantalla", clave: "/cierre", nombre: "Cierre por sede", corridas: Array(5).fill({ algoVisible: 450, contenido: 2400 }) };
  const tabla = tablaDeVelocidad(plan, { compilada: [rapida, lenta], desarrollo: [lenta] });

  it("trae una fila por cada pantalla y cada clic del plan, también las que no se midieron", () => {
    for (const c of plan) {
      for (const p of c.pantallas) expect(tabla, p.ruta).toContain(`\`${p.ruta}\``);
      for (const k of c.clics) expect(tabla, k.clave).toContain(k.nombre);
    }
    expect(tabla).toContain("sin medir");
  });

  it("pone en verde lo que llega a la meta en la compilada y en rojo lo que no", () => {
    const fila = (ruta: string) => tabla.split("\n").find((l) => l.includes(`\`${ruta}\``)) ?? "";
    expect(fila("/panel")).toContain("🟢");
    expect(fila("/panel")).toContain("120 / 120");
    expect(fila("/cierre")).toContain("🔴");
    expect(fila("/cierre")).toContain("2400 / 2400");
  });
});

// R46: el «después» de desarrollo va en su propio archivo (docs/velocidad/despues.json, --etiqueta despues) y la tabla lo
// pone junto al «antes» de R45, sin pisarlo. Sin compilada, la marca es la del después.
describe("pnpm velocidad, el antes y el después (R46)", () => {
  const plan = planDeVelocidad({ roles: ["dueno"], vistas: ["telefono"] });
  const antes: Medida = { rol: "dueno", vista: "telefono", tipo: "pantalla", clave: "/panel", nombre: "Inicio", corridas: Array(5).fill({ algoVisible: 250, contenido: 1400 }) };
  const despues: Medida = { ...antes, corridas: Array(5).fill({ algoVisible: 180, contenido: 700 }) };
  const soloAntes: Medida = { ...antes, clave: "/cierre", nombre: "Cierre por sede" };
  const tabla = tablaDeVelocidad(plan, { desarrollo: [antes, soloAntes], despues: [despues] });
  const fila = (ruta: string) => tabla.split("\n").find((l) => l.includes(`\`${ruta}\``)) ?? "";

  it("--etiqueta acepta despues, además de compilada y desarrollo", () => {
    expect([...ETIQUETAS].sort()).toEqual(["compilada", "desarrollo", "despues"]);
  });

  it("la tabla trae el antes (R45) y el después (R46) de desarrollo, cada uno con su columna", () => {
    expect(tabla).toContain("Antes (R45, desarrollo): contenido");
    expect(tabla).toContain("Después (R46, desarrollo): contenido");
    expect(fila("/panel")).toContain("250 / 250 | 1400 / 1400 | 180 / 180 | 700 / 700");
  });

  it("sin compilada, la marca es la del después; sin después, la del antes", () => {
    expect(fila("/panel")).toMatch(/^\| \(🟢 después\) /);
    expect(fila("/cierre")).toMatch(/^\| \(🔴 antes\) /);
  });
});

describe.skipIf(!activa)("pnpm velocidad contra la aplicación (R45, humo)", () => {
  it(
    "mide una sola pantalla de la dueña en el teléfono, cinco veces, con algo visible y contenido",
    async () => {
      config({ path: ".env.local", quiet: true });
      const { medir } = await import("./velocidad");
      const medidas = await medir({ base: URL_APP, plan: planDeVelocidad({ roles: ["dueno"], vistas: ["telefono"], solo: "/ayuda" }), corridas: 5 });
      expect(medidas).toHaveLength(1);
      const m = medidas[0]!;
      expect(m.clave).toBe("/ayuda");
      expect(m.corridas).toHaveLength(5);
      const r = resumir(m.corridas);
      expect(r.fallas).toBe(0);
      expect(r.algoVisible.mediana).toBeGreaterThan(0);
      expect(r.contenido.mediana!).toBeGreaterThanOrEqual(r.algoVisible.mediana!);
    },
    300_000,
  );
});
