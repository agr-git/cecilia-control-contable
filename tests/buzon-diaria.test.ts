// R41.5 · La ruta de la lectura sola (/api/buzon/diaria): sin el secreto, o con otro, responde «no autorizado» y no
// lee (ni siquiera crea el cliente con la llave de servicio). Sin base.
import { describe, expect, it } from "vitest";
import { atenderLecturaDiaria, autorizado } from "../lib/buzon/diaria";

const SECRETO = "un-secreto-de-prueba-largo-0001";
const nuncaLee = () => {
  throw new Error("No debía leer");
};

describe("la lectura sola del buzón, protegida (R41.5)", () => {
  it("sin secreto configurado, sin encabezado o con otro: no autorizado y no lee", async () => {
    for (const [encabezado, variables] of [
      [`Bearer ${SECRETO}`, {}],
      [null, { CRON_SECRET: SECRETO }],
      ["Bearer otro-secreto-cualquiera-0002", { CRON_SECRET: SECRETO }],
      [SECRETO, { CRON_SECRET: SECRETO }],
      ["Bearer corto", { CRON_SECRET: "corto" }],
    ] as const) {
      const peticion = new Request("http://localhost/api/buzon/diaria", { headers: encabezado ? { authorization: encabezado } : {} });
      const r = await atenderLecturaDiaria(peticion, nuncaLee, variables);
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ ok: false, mensaje: "No autorizado." });
    }
  });

  it("con el secreto, autoriza", () => {
    expect(autorizado(`Bearer ${SECRETO}`, SECRETO)).toBe(true);
    expect(autorizado(`bearer   ${SECRETO}`, SECRETO)).toBe(true);
  });
});
