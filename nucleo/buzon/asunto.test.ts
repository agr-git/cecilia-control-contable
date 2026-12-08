// #67 (revisión de Martina de R41.5, hallazgo 9): el asunto de una factura de la DIAN («NIT;emisor;número;código;…»)
// se muestra como «emisor · número», con el asunto tal cual en letra pequeña; los demás asuntos no cambian.
import { describe, expect, it } from "vitest";
import { asuntoEnPantalla } from "./asunto";

describe("el asunto del correo en pantalla", () => {
  it("la factura de la DIAN: el emisor y el número", () => {
    expect(asuntoEnPantalla("900100008;Café Alto de Letras S.A.S.;AL-1297;01;Café Alto de Letras S.A.S.")).toEqual({ titulo: "Café Alto de Letras S.A.S. · AL-1297", crudo: "900100008;Café Alto de Letras S.A.S.;AL-1297;01;Café Alto de Letras S.A.S." });
    expect(asuntoEnPantalla("900100008;Café Alto;NC-12;91;Café Alto").titulo).toBe("Café Alto · nota crédito NC-12");
  });
  it("lo demás queda igual y sin asunto crudo", () => {
    expect(asuntoEnPantalla("Cuenta de cobro fumigación sede Cable octubre")).toEqual({ titulo: "Cuenta de cobro fumigación sede Cable octubre", crudo: null });
    expect(asuntoEnPantalla("")).toEqual({ titulo: "Sin asunto", crudo: null });
    expect(asuntoEnPantalla("a;b;c")).toEqual({ titulo: "a;b;c", crudo: null });
  });
});
