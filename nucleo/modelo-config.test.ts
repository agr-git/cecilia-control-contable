// R9: qué modelo se usa, si alguno. Por omisión ninguno: la empresa lo activa con su llave (de cualquier proveedor) o,
// solo con su marca, con la llave de demostración de la plataforma. Función pura: sin red, sin base y sin reloj.
import { describe, expect, it } from "vitest";
import { CONFIGURACION_POR_OMISION, elegirModelo, finalDeLaLlave, hojaDelModelo, llaveEnUnaFila, MODELOS_SUGERIDOS, validarConfiguracion, type ConfiguracionDelModelo } from "./modelo-config";

const LLAVE = "sk-prueba-0000000000000000abcd";
const DEMO = "llave-de-demostracion-de-la-plataforma";
const activa = (cambios: Partial<ConfiguracionDelModelo> = {}): ConfiguracionDelModelo => ({ ...CONFIGURACION_POR_OMISION, activo: true, llave: LLAVE, ...cambios });

describe("elegir el modelo de una empresa (R9)", () => {
  it("con la configuración por omisión no hay modelo, aunque la plataforma tenga su llave", () => {
    expect(CONFIGURACION_POR_OMISION).toMatchObject({ activo: false, usar_llave_demo: false, llave: null, lectura_fotos: "apagado" });
    for (const uso of ["sugerir", "resumir", "leer_foto"] as const) {
      expect(elegirModelo(CONFIGURACION_POR_OMISION, { ANTHROPIC_API_KEY: DEMO }, uso).tipo).toBe("ninguno");
      expect(elegirModelo(null, { ANTHROPIC_API_KEY: DEMO }, uso).tipo).toBe("ninguno");
      expect(elegirModelo(CONFIGURACION_POR_OMISION, { ANTHROPIC_API_KEY: DEMO, MODELO_DE_LENGUAJE: "grabado" }, uso).tipo).toBe("ninguno");
    }
  });

  it("con su llave y activo: Anthropic con el modelo que escribió la dueña o el sugerido", () => {
    expect(elegirModelo(activa(), {}, "sugerir")).toEqual({ tipo: "anthropic", llave: LLAVE, nombre: MODELOS_SUGERIDOS.anthropic, demo: false });
    expect(elegirModelo(activa({ nombre_modelo: "claude-sonnet-5-5" }), {}, "resumir")).toMatchObject({ tipo: "anthropic", nombre: "claude-sonnet-5-5" });
  });

  it("compatible con OpenAI: pide la dirección y el nombre del modelo", () => {
    const compatible = activa({ proveedor: "compatible_openai", direccion_base: "https://api.deepseek.com/v1/", nombre_modelo: "deepseek-chat" });
    expect(elegirModelo(compatible, {}, "sugerir")).toEqual({ tipo: "compatible", llave: LLAVE, direccion: "https://api.deepseek.com/v1", nombre: "deepseek-chat", demo: false });
    expect(elegirModelo({ ...compatible, direccion_base: null }, {}, "sugerir").tipo).toBe("ninguno");
    expect(elegirModelo({ ...compatible, nombre_modelo: "" }, {}, "sugerir").tipo).toBe("ninguno");
  });

  it("activo sin llave no llama a nadie; apagado con llave tampoco", () => {
    expect(elegirModelo(activa({ llave: null }), { ANTHROPIC_API_KEY: DEMO }, "sugerir").tipo).toBe("ninguno");
    expect(elegirModelo(activa({ activo: false }), {}, "sugerir").tipo).toBe("ninguno");
  });

  it("la llave de demostración solo con su marca, y siempre es de Anthropic", () => {
    const conMarca = activa({ llave: null, usar_llave_demo: true, proveedor: "compatible_openai" });
    expect(elegirModelo(conMarca, { ANTHROPIC_API_KEY: DEMO }, "sugerir")).toEqual({ tipo: "anthropic", llave: DEMO, nombre: MODELOS_SUGERIDOS.anthropic, demo: true });
    expect(elegirModelo(conMarca, {}, "sugerir").tipo).toBe("ninguno"); // la plataforma no tiene llave
  });

  it("leer la foto solo si la empresa eligió «modelo» para las fotos", () => {
    expect(elegirModelo(activa(), {}, "leer_foto").tipo).toBe("ninguno");
    expect(elegirModelo(activa({ lectura_fotos: "local" }), {}, "leer_foto").tipo).toBe("ninguno");
    expect(elegirModelo(activa({ lectura_fotos: "modelo" }), {}, "leer_foto").tipo).toBe("anthropic");
  });

  it("MODELO_DE_LENGUAJE=grabado cambia la llamada por respuestas grabadas (los recorridos no gastan); «apagado» lo apaga todo", () => {
    expect(elegirModelo(activa(), { MODELO_DE_LENGUAJE: "grabado" }, "sugerir").tipo).toBe("grabado");
    expect(elegirModelo(activa({ llave: null, usar_llave_demo: true }), { MODELO_DE_LENGUAJE: "grabado" }, "sugerir").tipo).toBe("grabado");
    expect(elegirModelo(activa(), { MODELO_DE_LENGUAJE: "apagado" }, "sugerir").tipo).toBe("ninguno");
  });
});

describe("la configuración que guarda la dueña", () => {
  it("de la llave solo se muestran los últimos cuatro caracteres", () => {
    expect(finalDeLaLlave(LLAVE)).toBe("abcd");
    expect(finalDeLaLlave("  abc ")).toBe("abc".slice(-4));
  });

  it("valida proveedor, dirección, modelo y llave antes de probarla", () => {
    expect(validarConfiguracion({ proveedor: "anthropic", direccion_base: "", nombre_modelo: "", llave: LLAVE })).toEqual({ ok: true });
    expect(validarConfiguracion({ proveedor: "otro", direccion_base: "", nombre_modelo: "", llave: LLAVE }).ok).toBe(false);
    expect(validarConfiguracion({ proveedor: "anthropic", direccion_base: "", nombre_modelo: "", llave: "corta" })).toEqual({ ok: false, mensaje: "La llave parece incompleta: pégala entera." });
    expect(validarConfiguracion({ proveedor: "compatible_openai", direccion_base: "", nombre_modelo: "x", llave: LLAVE })).toEqual({ ok: false, mensaje: "Escribe la dirección de la API del proveedor (por ejemplo https://api.openai.com/v1)." });
    expect(validarConfiguracion({ proveedor: "compatible_openai", direccion_base: "ftp://x", nombre_modelo: "x", llave: LLAVE }).ok).toBe(false);
    expect(validarConfiguracion({ proveedor: "compatible_openai", direccion_base: "https://api.openai.com/v1", nombre_modelo: "", llave: LLAVE })).toEqual({ ok: false, mensaje: "Escribe el nombre del modelo." });
    expect(validarConfiguracion({ proveedor: "compatible_openai", direccion_base: "http://127.0.0.1:11434/v1", nombre_modelo: "llama3.2", llave: LLAVE })).toEqual({ ok: true });
  });
});

// R55 · «Modelo de lenguaje» en filas: el valor de la fila de la llave (nunca la llave) y la hoja pedida.
describe("R55 · el modelo en filas", () => {
  it("la fila de la llave dice cuál usa, nunca la llave", () => {
    expect(llaveEnUnaFila({ usar_llave_demo: false, tiene_llave: false, llave_final: null })).toBe("Sin llave");
    expect(llaveEnUnaFila({ usar_llave_demo: true, tiene_llave: true, llave_final: "abcd" })).toBe("Llave de demostración");
    expect(llaveEnUnaFila({ usar_llave_demo: false, tiene_llave: true, llave_final: "abcd" })).toBe("Terminada en …abcd");
    expect(llaveEnUnaFila({ usar_llave_demo: false, tiene_llave: true, llave_final: null })).toBe("Llave propia");
  });
  it("la hoja pedida: ?panel=llave o fotos; ?abrir=llave, como antes", () => {
    expect(hojaDelModelo({})).toBeNull();
    expect(hojaDelModelo({ panel: "llave" })).toBe("llave");
    expect(hojaDelModelo({ panel: "fotos" })).toBe("fotos");
    expect(hojaDelModelo({ abrir: "llave" })).toBe("llave");
    expect(hojaDelModelo({ panel: "otra" })).toBeNull();
  });
});
