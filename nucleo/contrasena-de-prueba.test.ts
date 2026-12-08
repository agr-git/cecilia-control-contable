// R22 (D129): la contraseña de usuarios-prueba.md (fuera del repositorio) y DEMO_PASSWORD dicen lo mismo, sin que
// ninguna de las dos salga en pantalla. Casos dorados, sin archivos ni variables reales.
import { describe, expect, it } from "vitest";
import { compararContrasenas, contrasenaDeLaLista } from "./contrasena-de-prueba";

const lista = (linea: string) => `# Usuarios de prueba\n\nOtra línea.\n\n${linea}\n\n| Correo | Rol |\n`;

describe("R22 · la contraseña de la lista contra DEMO_PASSWORD", () => {
  it("lee la contraseña de «Contraseña de todos: `…`»", () => {
    expect(contrasenaDeLaLista(lista("Contraseña de todos: `Ficticia-123`"))).toBe("Ficticia-123");
    expect(contrasenaDeLaLista(lista("**Contraseña de todos:** `Ficticia-123`"))).toBe("Ficticia-123");
  });

  it("sin esa línea, no hay contraseña", () => {
    expect(contrasenaDeLaLista(lista("Contraseña: ninguna"))).toBeNull();
    expect(contrasenaDeLaLista("")).toBeNull();
  });

  it("dice «coinciden» o «no coinciden» y nunca devuelve ninguna de las dos", () => {
    expect(compararContrasenas("Ficticia-123", "Ficticia-123")).toBe("coinciden");
    expect(compararContrasenas("Ficticia-123", "Ficticia-124")).toBe("no coinciden");
    expect(compararContrasenas(null, "Ficticia-123")).toBe("falta en la lista");
    expect(compararContrasenas("Ficticia-123", undefined)).toBe("falta DEMO_PASSWORD");
    expect(compararContrasenas("Ficticia-123", "")).toBe("falta DEMO_PASSWORD");
  });
});
