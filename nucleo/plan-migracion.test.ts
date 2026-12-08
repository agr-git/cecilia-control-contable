// R23: el plan de migración de la pantalla dice lo mismo que docs/migracion/plan.md. Reemplaza las tres pruebas de
// «plan de migración» que estaban en nucleo/ayuda.test.ts desde B9 (los seis pasos, su «cómo va» y las dos listas):
// el orden cambió (el corte va antes de cargar el archivo) y cada paso ganó quién lo hace (sus semanas salieron el 05/12/2026, por pedido de Alejo).
import { describe, expect, it } from "vitest";
import { PLAN_DE_MIGRACION } from "./plan-migracion";

const { pasos } = PLAN_DE_MIGRACION;

describe("plan de migración (R23)", () => {
  it("tiene los seis pasos en su orden: el corte va antes de cargar el archivo y de cuadrar", () => {
    expect(pasos.map((p) => p.titulo)).toEqual([
      "Inventario de lo que pasa y lo que no", "Exportaciones del escritorio", "Corte", "Archivo histórico", "Control de saldos", "Partidas abiertas",
    ]);
    for (const paso of pasos) {
      expect(paso.que.length, paso.titulo).toBeGreaterThan(40);
      expect(paso.nota.length, paso.titulo).toBeGreaterThan(20);
    }
  });

  // Antes: «cada paso dice en qué semanas va». Alejo, 05/12/2026: los plazos no se muestran ni se prometen por ahora.
  it("cada paso dice quién lo hace y ninguno lleva plazo (Alejo, 05/12/2026)", () => {
    for (const paso of pasos) {
      expect(paso.quien.length, paso.titulo).toBeGreaterThan(5);
      expect(Object.keys(paso), paso.titulo).not.toContain("semanas");
      expect(`${paso.que} ${paso.nota} ${paso.quien}`, paso.titulo).not.toMatch(/semana/i);
    }
  });

  it("el archivo y el control de saldos están construidos con datos de prueba (R42, R43); las partidas abiertas siguen de prototipo; lo demás es plan", () => {
    const comoVa = Object.fromEntries(pasos.map((p) => [p.titulo, p.comoVa]));
    expect(comoVa).toEqual({
      "Inventario de lo que pasa y lo que no": "Plan",
      "Exportaciones del escritorio": "Plan",
      Corte: "Plan",
      "Archivo histórico": "Construido con datos de prueba",
      "Control de saldos": "Construido con datos de prueba",
      "Partidas abiertas": "Prototipo con datos de prueba",
    });
  });

  it("las exportaciones nombran los informes del escritorio y lo que migra World Office queda dicho", () => {
    const exportaciones = pasos.find((p) => p.titulo === "Exportaciones del escritorio");
    expect(exportaciones?.que).toMatch(/auxiliar/i);
    expect(PLAN_DE_MIGRACION.problema).toMatch(/productos, (los )?terceros y (los )?saldos/);
    expect(PLAN_DE_MIGRACION.problema).toMatch(/historia de documentos|histórico de documentos/);
  });

  it("el control de saldos usa los tres cuadres del plan", () => {
    const control = pasos.find((p) => p.titulo === "Control de saldos");
    const texto = `${control?.que} ${control?.nota}`.toLowerCase();
    for (const cuadre of ["débitos y créditos", "cuenta y tercero", "por tipo y mes"]) expect(texto, cuadre).toContain(cuadre);
    // R43: la nota dice qué se probó con la exportación de prueba y que la real no se ha visto.
    expect(control?.nota).toMatch(/saldos iniciales de la nube/);
    expect(control?.nota).toMatch(/tres diferencias/);
    expect(control?.nota).toMatch(/exportación real/);
  });

  it("dice quién da el visto bueno, qué queda a cargo de quien implemente y qué no está resuelto", () => {
    expect(PLAN_DE_MIGRACION.vistoBueno.join(" ")).toMatch(/contador de Cecilia/);
    expect(PLAN_DE_MIGRACION.vistoBueno.join(" ")).toMatch(/Aztec/);
    expect(PLAN_DE_MIGRACION.aCargoDeQuienImplemente.length).toBeGreaterThanOrEqual(3);
    expect(PLAN_DE_MIGRACION.sinResolver.length).toBeGreaterThanOrEqual(3);
  });

  it("dice que la conexión va sobre la versión 1 y que el paso a la versión 2 se hace con la cuenta real (encargo del 29/11/2026)", () => {
    const api = PLAN_DE_MIGRACION.sinResolver.find((t) => /versión 1/.test(t)) ?? "";
    expect(api).toMatch(/planteada sobre la versión 1/);
    expect(api).toMatch(/con la cuenta real, antes de salir a producción/);
  });
});
