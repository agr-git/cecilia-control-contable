import { describe, expect, it } from "vitest";
import { ahora, fechaEnBogota, hoy, periodoDe, ventanaDelMes } from "./tiempo";

describe("periodoDe", () => {
  it("el 31 de octubre de 2026 a las 11:00 p. m. de Bogotá cae en 2026-10, aunque en UTC ya sea 1 de noviembre", () => {
    const instante = new Date("2026-11-01T04:00:00.000Z"); // 23:00 del 31 de octubre en Bogotá (UTC-5)
    expect(instante.getUTCMonth()).toBe(10); // noviembre en UTC
    expect(periodoDe(instante)).toBe("2026-10");
  });

  it("el último milisegundo del mes en Bogotá sigue en el mes, y el siguiente ya no", () => {
    expect(periodoDe(new Date("2026-11-01T04:59:59.999Z"))).toBe("2026-10");
    expect(periodoDe(new Date("2026-11-01T05:00:00.000Z"))).toBe("2026-11");
  });

  it("el cambio de año se calcula en Bogotá", () => {
    expect(periodoDe(new Date("2027-01-01T03:00:00.000Z"))).toBe("2026-12");
    expect(periodoDe(new Date("2027-01-01T05:00:00.000Z"))).toBe("2027-01");
  });

  it("acepta una marca ISO con desfase y da el mismo resultado", () => {
    expect(periodoDe("2026-10-31T23:00:00-05:00")).toBe("2026-10");
  });

  it("rechaza un instante inválido", () => {
    expect(() => periodoDe(new Date("no es fecha"))).toThrow();
    expect(() => periodoDe("2026-13-45")).toThrow();
  });
});

describe("fechaEnBogota", () => {
  it("da el día calendario de Bogotá", () => {
    expect(fechaEnBogota(new Date("2026-11-01T04:00:00.000Z"))).toBe("2026-10-31");
    expect(fechaEnBogota(new Date("2026-11-01T05:00:00.000Z"))).toBe("2026-11-01");
  });
});

describe("hoy", () => {
  const reloj = new Date("2026-11-19T03:30:00.000Z"); // 18 de noviembre, 10:30 p. m. en Bogotá

  it("sin FECHA_DEMO da la fecha del reloj en hora de Bogotá", () => {
    expect(hoy({}, reloj)).toBe("2026-11-18");
  });

  it("respeta FECHA_DEMO si está definida", () => {
    expect(hoy({ FECHA_DEMO: "2026-11-10" }, reloj)).toBe("2026-11-10");
  });

  it("trata FECHA_DEMO vacía como no definida", () => {
    expect(hoy({ FECHA_DEMO: "" }, reloj)).toBe("2026-11-18");
  });

  it("falla con una FECHA_DEMO mal escrita en vez de ignorarla", () => {
    expect(() => hoy({ FECHA_DEMO: "10/11/2026" }, reloj)).toThrow(/FECHA_DEMO/);
    expect(() => hoy({ FECHA_DEMO: "2026-02-30" }, reloj)).toThrow(/FECHA_DEMO/);
  });
});

// R21: el instante de «ahora» con el reloj del demo, para las lecturas que comparan contra una hora (te_toca_a_ti: la
// invitación que vence mañana no sale como vencida). Sin FECHA_DEMO es el reloj; con ella, ese día a la misma hora de Bogotá.
describe("ahora", () => {
  const reloj = new Date("2026-11-25T13:03:00.000Z"); // 8:03 a. m. en Bogotá
  it("sin FECHA_DEMO es el reloj", () => {
    expect(ahora({}, reloj)).toBe("2026-11-25T13:03:00.000Z");
  });
  it("con FECHA_DEMO es ese día, a la misma hora de Bogotá", () => {
    expect(ahora({ FECHA_DEMO: "2026-11-10" }, reloj)).toBe("2026-11-10T13:03:00.000Z");
  });
  it("de noche en Bogotá (ya otro día en UTC) sigue siendo el día del demo", () => {
    const noche = new Date("2026-11-26T03:30:00.000Z"); // 10:30 p. m. del 25 en Bogotá
    expect(ahora({ FECHA_DEMO: "2026-11-10" }, noche)).toBe("2026-11-11T03:30:00.000Z");
    expect(fechaEnBogota(new Date(ahora({ FECHA_DEMO: "2026-11-10" }, noche)))).toBe("2026-11-10");
  });
});

// #73 (D97, salida a): en el demo, lo subido se lee con el «ahora» del demo. Lo que se sube después del día del demo
// (la base guarda la hora real) cae en el mes del demo; sin FECHA_DEMO, cada mes es su mes, como siempre.
describe("ventanaDelMes", () => {
  const diciembre = new Date("2026-12-02T15:00:00.000Z"); // 2 de diciembre, 10:00 a. m. en Bogotá
  it("sin FECHA_DEMO, el mes de Bogotá de principio a fin", () => {
    expect(ventanaDelMes("2026-11", {}, diciembre)).toEqual({ desde: "2026-11-01T05:00:00.000Z", hasta: "2026-12-01T05:00:00.000Z" });
    expect(ventanaDelMes("2026-12", {}, diciembre)).toEqual({ desde: "2026-12-01T05:00:00.000Z", hasta: "2027-01-01T05:00:00.000Z" });
  });
  it("en el demo, el mes del demo no tiene fin: lo subido hoy, con la hora real, cae ahí", () => {
    const v = ventanaDelMes("2026-11", { FECHA_DEMO: "2026-11-10" }, diciembre);
    expect(v).toEqual({ desde: "2026-11-01T05:00:00.000Z", hasta: null });
  });
  it("en el demo, los meses de antes no cambian", () => {
    expect(ventanaDelMes("2026-10", { FECHA_DEMO: "2026-11-10" }, diciembre)).toEqual({ desde: "2026-10-01T05:00:00.000Z", hasta: "2026-11-01T05:00:00.000Z" });
  });
  it("con FECHA_DEMO vacía es como sin ella", () => {
    expect(ventanaDelMes("2026-11", { FECHA_DEMO: "" }, diciembre).hasta).toBe("2026-12-01T05:00:00.000Z");
  });
});
