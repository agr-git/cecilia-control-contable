// R9: el adaptador compatible con la API de OpenAI (chat completions), contra un servidor falso en 127.0.0.1. Arma el
// cuerpo con la imagen y el esquema, y lo que responde pasa por Zod como lo de Anthropic. No sale a internet.
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { armarCuerpoCompatible, modeloCompatible, probarLlave } from "../lib/modelo";
import { candidatosDe, ESQUEMA_JSON_DE_SUGERENCIA, validarSugerencia } from "../nucleo/sugerencias";

const LLAVE = "sk-prueba-compatible-0000wxyz";
const CATALOGO = [
  { tipo: "cuenta", codigo: "514525", nombre: "Mantenimiento de maquinaria y equipo" },
  { tipo: "centro_costo", codigo: "CC-02", nombre: "Sede Cable" },
];

interface Recibido { ruta: string; autorizacion: string; cuerpo: Record<string, unknown> }
const recibidos: Recibido[] = [];
let modo: "bien" | "sin_esquema" | "llave_mala" = "bien";
let servidor: Server;
let direccion = "";

const leer = (req: IncomingMessage): Promise<string> => new Promise((ok) => {
  let texto = "";
  req.on("data", (d: Buffer) => (texto += d.toString()));
  req.on("end", () => ok(texto));
});

beforeAll(async () => {
  servidor = createServer(async (req, res) => {
    const cuerpo = JSON.parse((await leer(req)) || "{}") as Record<string, unknown>;
    recibidos.push({ ruta: req.url ?? "", autorizacion: String(req.headers.authorization ?? ""), cuerpo });
    const responder = (codigo: number, datos: unknown): void => {
      res.writeHead(codigo, { "content-type": "application/json" });
      res.end(JSON.stringify(datos));
    };
    if (modo === "llave_mala") return responder(401, { error: { message: "Incorrect API key provided" } });
    const formato = (cuerpo.response_format ?? {}) as { type?: string };
    if (modo === "sin_esquema" && formato.type === "json_schema") return responder(400, { error: { message: "response_format json_schema is not supported" } });
    return responder(200, { choices: [{ message: { role: "assistant", content: JSON.stringify({ cuenta: "514525", centro_costo: "CC-02" }) } }] });
  });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
  direccion = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/v1`;
});
afterAll(() => new Promise<void>((ok) => servidor.close(() => ok())));

describe("adaptador compatible con OpenAI (R9)", () => {
  it("arma el cuerpo: sistema, la imagen como image_url en base64 antes del texto y el esquema JSON", () => {
    const cuerpo = armarCuerpoCompatible("deepseek-chat", { sistema: "Sistema", usuario: "Usuario", imagenes: [{ mime: "image/png", base64: "AAAA" }], maxTokens: 300 }, ESQUEMA_JSON_DE_SUGERENCIA, true);
    expect(cuerpo).toEqual({
      model: "deepseek-chat",
      max_tokens: 300,
      messages: [
        { role: "system", content: "Sistema" },
        { role: "user", content: [{ type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } }, { type: "text", text: "Usuario" }] },
      ],
      response_format: { type: "json_schema", json_schema: { name: "respuesta", schema: ESQUEMA_JSON_DE_SUGERENCIA, strict: true } },
    });
    // Sin imágenes, el texto va tal cual; sin esquema, se pide JSON y el esquema va en el sistema.
    const sinEsquema = armarCuerpoCompatible("m", { sistema: "S", usuario: "U" }, ESQUEMA_JSON_DE_SUGERENCIA, false);
    expect(sinEsquema.messages[1]).toEqual({ role: "user", content: "U" });
    expect(sinEsquema.response_format).toEqual({ type: "json_object" });
    expect(String(sinEsquema.messages[0]?.content)).toContain('"cuenta"');
  });

  it("llama a <dirección>/chat/completions con la llave en el encabezado, y la respuesta pasa por Zod", async () => {
    modo = "bien";
    recibidos.length = 0;
    const modelo = modeloCompatible({ llave: LLAVE, direccion, nombre: "deepseek-chat" });
    const respuesta = await modelo.pedir({ sistema: "S", usuario: "U" }, ESQUEMA_JSON_DE_SUGERENCIA);
    expect(recibidos[0]?.ruta).toBe("/v1/chat/completions");
    expect(recibidos[0]?.autorizacion).toBe(`Bearer ${LLAVE}`);
    expect(validarSugerencia(respuesta, candidatosDe(CATALOGO, "CC-02"), CATALOGO)).toEqual({ ok: true, sugerencia: { cuenta: "514525", centro_costo: "CC-02" } });
    expect(modelo.nombre).toBe("deepseek-chat");
  });

  it("si el proveedor no acepta el esquema, pide JSON y valida igual", async () => {
    modo = "sin_esquema";
    recibidos.length = 0;
    const respuesta = await modeloCompatible({ llave: LLAVE, direccion, nombre: "llama3.2" }).pedir({ sistema: "S", usuario: "U" }, ESQUEMA_JSON_DE_SUGERENCIA);
    expect(recibidos.map((r) => (r.cuerpo.response_format as { type: string }).type)).toEqual(["json_schema", "json_object"]);
    expect(validarSugerencia(respuesta, candidatosDe(CATALOGO, "CC-02"), CATALOGO).ok).toBe(true);
  });

  it("probar la llave: una llamada mínima; si falla, lo dice sin repetir la llave", async () => {
    modo = "bien";
    recibidos.length = 0;
    expect(await probarLlave({ tipo: "compatible", llave: LLAVE, direccion, nombre: "deepseek-chat", demo: false })).toEqual({ ok: true });
    expect(recibidos[0]?.cuerpo.max_tokens).toBe(1);
    modo = "llave_mala";
    const mala = await probarLlave({ tipo: "compatible", llave: LLAVE, direccion, nombre: "deepseek-chat", demo: false });
    expect(mala.ok).toBe(false);
    expect(JSON.stringify(mala)).not.toContain(LLAVE);
    expect(!mala.ok && mala.mensaje).toBe("El proveedor no aceptó la llave (401). Revisa que esté completa y vigente.");
  });
});
