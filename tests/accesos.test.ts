// Reglas del formulario de alta y textos de la bitácora. Puras: no tocan la base.
import { describe, expect, it } from "vitest";
import { esquemaDeAlta } from "../lib/accesos";
import { detalleLegible, nombreDeAccion } from "../nucleo/bitacora";
import { fechaHoraLarga, mesLargo } from "../nucleo/calendario";

const SEDE = "11111111-1111-4111-8111-111111111111";
const base = { nombre: "Persona de prueba", correo: "persona@cecilia.test", rol: "colaborador" as const, sedes: [SEDE], modulos: ["compras" as const] };

describe("esquemaDeAlta", () => {
  it("acepta un colaborador con una sede y un módulo", () => {
    expect(esquemaDeAlta.safeParse(base).success).toBe(true);
  });

  it("solo admite correos ficticios, que terminan en .test", () => {
    const resultado = esquemaDeAlta.safeParse({ ...base, correo: "persona@example.com" });
    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues[0]?.message).toContain(".test");
  });

  it("un colaborador necesita al menos una sede; la dueña y el contador no", () => {
    expect(esquemaDeAlta.safeParse({ ...base, sedes: [] }).success).toBe(false);
    expect(esquemaDeAlta.safeParse({ ...base, rol: "contador", sedes: [] }).success).toBe(true);
    expect(esquemaDeAlta.safeParse({ ...base, rol: "dueno", sedes: [], modulos: [] }).success).toBe(true);
  });

  it("rechaza un rol o un módulo que no existe", () => {
    expect(esquemaDeAlta.safeParse({ ...base, rol: "administrador" }).success).toBe(false);
    expect(esquemaDeAlta.safeParse({ ...base, modulos: ["tesoreria"] }).success).toBe(false);
  });

  it("guarda el correo en minúsculas y sin espacios", () => {
    const resultado = esquemaDeAlta.safeParse({ ...base, correo: "  Persona@Cecilia.TEST " });
    expect(resultado.success && resultado.data.correo).toBe("persona@cecilia.test");
  });
});

describe("textos de la bitácora", () => {
  // R16 (DR-11): una acción desconocida ya no muestra su clave técnica: dice que no se sabe nombrar.
  it("cada acción conocida se lee con palabras, y una desconocida no muestra su clave", () => {
    expect(nombreDeAccion("permiso.quitar")).toBe("Quitó un permiso");
    expect(nombreDeAccion("periodo.cerrar")).toBe("Cerró un mes");
    expect(nombreDeAccion("algo.nuevo")).toBe("Hizo un cambio que esta pantalla todavía no sabe nombrar");
  });

  it("el detalle se lee en una línea y no muestra identificadores internos", () => {
    const linea = detalleLegible({ usuario: "Yuliana Cardona", perfil_id: "abc-123", modulo: "compras", sede: "Centro", permiso: "ver" });
    expect(linea).toBe("usuario: Yuliana Cardona · módulo: compras · sede: Centro · permiso: ver");
    expect(detalleLegible(null)).toBe("");
    expect(detalleLegible(["x"])).toBe("");
  });

  it("la hora se muestra en Bogotá", () => {
    expect(fechaHoraLarga("2026-10-08T15:00:00Z")).toBe("8 de octubre de 2026, 10:00 a. m.");
    expect(fechaHoraLarga("2026-11-01T04:30:00Z")).toBe("31 de octubre de 2026, 11:30 p. m.");
    expect(fechaHoraLarga("2026-10-08T17:05:00Z")).toBe("8 de octubre de 2026, 12:05 p. m.");
    expect(mesLargo("2026-09")).toBe("septiembre de 2026");
  });
});
