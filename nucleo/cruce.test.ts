// Motor de cruce (tasks/b4-egresos-y-conciliacion.md): una partida contra sus candidatas, en este orden:
// referencia igual; valor igual dentro de la ventana; y la suma exacta de hasta tres candidatas del mismo grupo.
import { describe, expect, it } from "vitest";
import { cruzar, cruzarTodas, diasEntre, numerarOcurrencias, type OpcionesDeCruce, type Partida } from "./cruce";
import { dePesos } from "./dinero";

const OPCIONES: OpcionesDeCruce = { ventanaDias: 3, tolerancia: dePesos(0n) };
const partida = (id: string, fecha: string, pesos: bigint, referencia = "", grupo?: string): Partida => ({ id, fecha, valor: dePesos(pesos), referencia, ...(grupo ? { grupo } : {}) });

describe("cruzar: una partida contra sus candidatas", () => {
  it("referencia igual: cruza aunque la fecha esté lejos, y dice la diferencia de valor", () => {
    const pago = partida("pago", "2026-10-28", 1_950_000n, "lp-1042 ");
    const candidatas = [partida("otra", "2026-10-28", 1_950_000n, "LP-1043"), partida("factura", "2026-10-02", 1_950_000n, "LP-1042")];
    const cruce = cruzar(pago, candidatas, OPCIONES);
    expect(cruce?.tipo).toBe("referencia");
    expect(cruce?.candidatas.map((c) => c.id)).toEqual(["factura"]);
    expect(cruce?.diferencia).toBe(0n);

    // Con la misma referencia y otro valor también cruza: quien llama decide si la diferencia cabe en la tolerancia.
    const corto = cruzar(partida("pago", "2026-10-28", 1_900_000n, "LP-1042"), candidatas, OPCIONES);
    expect(corto?.tipo).toBe("referencia");
    expect(corto?.diferencia).toBe(dePesos(-50_000n));
  });

  it("una referencia vacía no cruza con otra referencia vacía", () => {
    expect(cruzar(partida("a", "2026-10-05", 100n), [partida("b", "2026-10-20", 999n)], OPCIONES)).toBeNull();
  });

  it("valor igual a dos días: cruza", () => {
    const cruce = cruzar(partida("linea", "2026-10-14", 480_000n), [partida("egreso", "2026-10-12", 480_000n, "TRF-1")], OPCIONES);
    expect(cruce?.tipo).toBe("valor");
    expect(cruce?.candidatas.map((c) => c.id)).toEqual(["egreso"]);
  });

  it("valor igual a cinco días: no cruza", () => {
    expect(cruzar(partida("linea", "2026-10-17", 480_000n), [partida("egreso", "2026-10-12", 480_000n, "TRF-1")], OPCIONES)).toBeNull();
    // La ventana es un parámetro: con cinco días sí cruza, y sin ventana también.
    expect(cruzar(partida("linea", "2026-10-17", 480_000n), [partida("egreso", "2026-10-12", 480_000n, "TRF-1")], { ...OPCIONES, ventanaDias: 5 })?.tipo).toBe("valor");
    expect(cruzar(partida("linea", "2026-10-17", 480_000n), [partida("egreso", "2026-10-12", 480_000n, "TRF-1")], { ...OPCIONES, ventanaDias: null })?.tipo).toBe("valor");
  });

  it("la tolerancia es un parámetro: una diferencia que cabe en ella cruza por valor y queda dicha", () => {
    const candidatas = [partida("factura", "2026-10-12", 480_000n)];
    expect(cruzar(partida("pago", "2026-10-13", 479_500n), candidatas, OPCIONES)).toBeNull();
    const cruce = cruzar(partida("pago", "2026-10-13", 479_500n), candidatas, { ...OPCIONES, tolerancia: dePesos(1_000n) });
    expect(cruce?.tipo).toBe("valor");
    expect(cruce?.diferencia).toBe(dePesos(-500n));
  });

  it("entre varias candidatas del mismo valor gana la de fecha más cercana", () => {
    const cruce = cruzar(partida("linea", "2026-10-14", 4_200n), [partida("lejos", "2026-10-11", 4_200n), partida("cerca", "2026-10-13", 4_200n)], OPCIONES);
    expect(cruce?.candidatas.map((c) => c.id)).toEqual(["cerca"]);
  });

  it("un pago que cubre dos facturas del mismo proveedor: cruza por la suma exacta", () => {
    // 310.000 + 185.500 = 495.500
    const pago = partida("pago", "2026-10-20", 495_500n, "TRF-2001", "900100004");
    const candidatas = [
      partida("dt-1", "2026-10-05", 310_000n, "DT-1", "900100004"),
      partida("ajena", "2026-10-06", 185_500n, "LP-9", "900100001"), // de otro proveedor: no entra en la suma
      partida("dt-2", "2026-10-11", 185_500n, "DT-2", "900100004"),
      partida("dt-3", "2026-10-12", 90_000n, "DT-3", "900100004"),
    ];
    const cruce = cruzar(pago, candidatas, { ...OPCIONES, ventanaDias: null });
    expect(cruce?.tipo).toBe("suma");
    expect(cruce?.candidatas.map((c) => c.id)).toEqual(["dt-1", "dt-2"]);
    expect(cruce?.diferencia).toBe(0n);
  });

  it("la suma admite hasta tres candidatas, y no cuatro; y tiene que ser exacta", () => {
    const facturas = [100_000n, 200_000n, 300_000n, 400_000n].map((v, k) => partida(`f${k + 1}`, "2026-10-05", v, `F-${k + 1}`, "p"));
    const sin = { ventanaDias: null, tolerancia: dePesos(1_000n) };
    expect(cruzar(partida("pago", "2026-10-20", 900_000n, "", "p"), facturas, sin)?.candidatas.map((c) => c.id)).toEqual(["f2", "f3", "f4"]);
    // Un millón es la suma de las cuatro: no cruza. Y la tolerancia no aplica a la suma: 901.000 no es 900.000.
    expect(cruzar(partida("pago", "2026-10-20", 1_000_000n, "", "p"), facturas, sin)).toBeNull();
    expect(cruzar(partida("pago", "2026-10-20", 901_000n, "", "p"), facturas.slice(1), sin)).toBeNull();
  });
});

describe("cruzarTodas: cada candidata se usa una sola vez", () => {
  it("dos partidas idénticas cruzan con dos candidatas distintas; la tercera se queda sin cruce", () => {
    const lineas = [1, 2, 3].map((k) => partida(`linea-${k}`, "2026-10-12", 4_200n));
    const cobros = [partida("cobro-1", "2026-10-12", 4_200n), partida("cobro-2", "2026-10-12", 4_200n)];
    const cruces = cruzarTodas(lineas, cobros, OPCIONES);
    expect(cruces.get("linea-1")?.candidatas[0]?.id).toBe("cobro-1");
    expect(cruces.get("linea-2")?.candidatas[0]?.id).toBe("cobro-2");
    expect(cruces.has("linea-3")).toBe(false);
  });

  it("la referencia manda sobre el valor: una partida anterior no se lleva por valor la candidata que otra nombra", () => {
    const partidas = [partida("sin-ref", "2026-10-12", 500_000n), partida("con-ref", "2026-10-12", 500_000n, "LP-7")];
    const candidatas = [partida("f-lp7", "2026-10-11", 500_000n, "LP-7"), partida("f-otra", "2026-10-13", 500_000n, "LP-8")];
    const cruces = cruzarTodas(partidas, candidatas, OPCIONES);
    expect(cruces.get("con-ref")).toMatchObject({ tipo: "referencia", candidatas: [{ id: "f-lp7" }] });
    expect(cruces.get("sin-ref")).toMatchObject({ tipo: "valor", candidatas: [{ id: "f-otra" }] });
  });
});

describe("ocurrencias y días", () => {
  it("dos filas idénticas se distinguen por su contador de ocurrencia: no se descartan como duplicado", () => {
    const filas = ["2026-10-12|COMISION|-4200", "2026-10-05|CUOTA|-35900", "2026-10-12|COMISION|-4200", "2026-10-12|COMISION|-4200"];
    expect(numerarOcurrencias(filas, (f) => f)).toEqual([1, 1, 2, 3]);
  });

  it("los días entre dos fechas no dependen de la hora ni de la zona", () => {
    expect(diasEntre("2026-10-12", "2026-10-14")).toBe(2);
    expect(diasEntre("2026-10-31", "2026-11-02")).toBe(2);
    expect(diasEntre("2026-10-14", "2026-10-12")).toBe(-2);
  });
});
