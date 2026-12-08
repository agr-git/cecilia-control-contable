// R29 (issue #5): `pnpm humo --doble [dirección]` acepta la dirección de la aplicación, como `pnpm recorrido`, y esa
// dirección manda sobre WO_API_BASE_URL de .env.local (que en el servidor de desarrollo apunta a otro puerto). Puro: no toca la red.
//   pnpm vitest run tests/humo.test.ts
import { describe, expect, it } from "vitest";
import { direccionDelDoble } from "../scripts/_humo";

const ENV = { WO_API_BASE_URL: "http://localhost:3000/api/doble-wo" };

describe("la dirección del doble para el humo (R29, #5)", () => {
  it("la dirección del argumento manda sobre WO_API_BASE_URL y se le suma /api/doble-wo", () => {
    expect(direccionDelDoble(["--doble", "http://localhost:3001"], ENV)).toBe("http://localhost:3001/api/doble-wo");
    expect(direccionDelDoble(["http://localhost:3001/", "--doble"], ENV)).toBe("http://localhost:3001/api/doble-wo");
  });

  it("si la dirección ya trae /api/doble-wo, no se repite", () => {
    expect(direccionDelDoble(["--doble", "http://localhost:3005/api/doble-wo/"], ENV)).toBe("http://localhost:3005/api/doble-wo");
  });

  it("sin dirección, usa WO_API_BASE_URL como antes", () => {
    expect(direccionDelDoble(["--doble"], ENV)).toBe("http://localhost:3000/api/doble-wo");
    expect(direccionDelDoble(["--doble"], {})).toBeUndefined();
  });

  it("lo que no es una dirección http no se toma como dirección", () => {
    expect(direccionDelDoble(["--doble", "3001"], ENV)).toBe("http://localhost:3000/api/doble-wo");
  });
});
