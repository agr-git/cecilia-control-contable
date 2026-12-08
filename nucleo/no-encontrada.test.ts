// #39: la página de lo que no se encontró o no se puede ver. La seguridad por fila no deja distinguir «no existe» de
// «no tienes acceso»: el texto cubre los dos y no dice cuál es. Las palabras están en docs/prd.md, «Palabras en pantalla».
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NO_ENCONTRADA, pideselaA } from "./no-encontrada";
import { terminosInternosEn } from "./palabras";

const prd = readFileSync(new URL("../docs/prd.md", import.meta.url), "utf8");
const tabla = prd.slice(prd.indexOf("### Palabras en pantalla"));

describe("la página «no encontrada» (#39)", () => {
  it("dice lo mismo para lo que no existe y lo que no se puede ver, sin decir cuál es", () => {
    expect(NO_ENCONTRADA.titulo).toBe("No encontramos esta página");
    expect(NO_ENCONTRADA.texto).toBe("No encontramos esta página, o no tienes acceso a ella.");
    expect(NO_ENCONTRADA.inicio).toBe("Volver a Inicio");
    expect(NO_ENCONTRADA.entrar).toBe("Entrar");
  });

  it("dice a quién pedirla, con el nombre de la dueña o, si no se pudo leer, «la dueña»", () => {
    expect(pideselaA("Cecilia Marulanda")).toBe("Si la necesitas, pídesela a Cecilia Marulanda.");
    expect(pideselaA(null)).toBe("Si la necesitas, pídesela a la dueña.");
  });

  it("sus palabras están en «Palabras en pantalla» de docs/prd.md y no traen términos internos", () => {
    const fila = tabla.split("\n").find((l) => l.includes("#39"));
    expect(fila, "la fila de #39").toBeDefined();
    for (const p of [NO_ENCONTRADA.texto, "Si la necesitas, pídesela a …", NO_ENCONTRADA.inicio, NO_ENCONTRADA.entrar]) expect(fila, p).toContain(p);
    const todo = [...Object.values(NO_ENCONTRADA), pideselaA("Cecilia Marulanda")].join(" ");
    expect(terminosInternosEn(todo)).toEqual([]);
    expect(todo).not.toMatch(/404|not found|error/i);
  });
});
