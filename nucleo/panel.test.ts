import { describe, expect, it } from "vitest";
import { diasEntre, fechaDeCorte, fechaLarga, FUENTES_ESPERADAS } from "./calendario";
import { armarGrilla, avisosQueSuben, cabeceraDeLoQueDebesSaber, cifrasPorSede, estadoDeCelda, fechaCorta, marcasDeSede, mesDelTitulo, pendientesDeSede, veredictoDeTeToca, veredictoDeTusSedes, type DatosCelda } from "./panel";

const VACIA: DatosCelda = { cerrado: false, tiposCargados: [], porRevisar: 0, necesitanAtencion: 0, sinProcesar: 0 };
const completa = (modulo: string): string[] => FUENTES_ESPERADAS.filter((f) => f.modulo === modulo).map((f) => f.tipo);

describe("calendario", () => {
  it("la fecha de corte cae en el mes siguiente al periodo, también en diciembre", () => {
    expect(fechaDeCorte("2026-10", 5)).toBe("2026-11-05");
    expect(fechaDeCorte("2026-12", 3)).toBe("2027-01-03");
  });

  it("cuenta días de calendario entre dos fechas", () => {
    expect(diasEntre("2026-11-05", "2026-11-10")).toBe(5);
    expect(diasEntre("2026-10-31", "2026-11-01")).toBe(1);
    expect(diasEntre("2026-11-10", "2026-11-05")).toBe(-5);
  });

  it("escribe la fecha con palabras", () => {
    expect(fechaLarga("2026-11-05")).toBe("5 de noviembre de 2026");
  });

  it("R6: el extracto bancario ya no es un pendiente de la sede (lo importa World Office); la liquidación del datáfono sí", () => {
    expect(FUENTES_ESPERADAS.some((f) => f.modulo === "conciliacion" && f.tipo === "extracto")).toBe(false);
    expect(FUENTES_ESPERADAS.some((f) => f.modulo === "conciliacion" && f.tipo === "datafono")).toBe(true);
  });
});

describe("estadoDeCelda", () => {
  it("un periodo cerrado dice Cerrado, aunque falten fuentes", () => {
    const celda = estadoDeCelda("conciliacion", "2026-09", { ...VACIA, cerrado: true }, "2026-11-10");
    expect(celda.estado).toBe("cerrado");
    expect(celda.texto).toBe("Cerrado");
  });

  it("sin la fuente esperada y pasado el corte, dice Atrasado con sus días", () => {
    const celda = estadoDeCelda("conciliacion", "2026-10", VACIA, "2026-11-10");
    expect(celda.estado).toBe("atrasado");
    expect(celda.diasDeAtraso).toBe(5);
    expect(celda.texto).toBe("Atrasado 5 días");
    expect(celda.detalle.join(" ")).toContain("datáfono");
  });

  it("un día de atraso se escribe en singular", () => {
    const celda = estadoDeCelda("conciliacion", "2026-10", VACIA, "2026-11-06");
    expect(celda.texto).toBe("Atrasado 1 día");
  });

  it("sin la fuente esperada pero en plazo, dice Con pendientes", () => {
    const celda = estadoDeCelda("conciliacion", "2026-10", VACIA, "2026-11-05");
    expect(celda.estado).toBe("con_pendientes");
    expect(celda.texto).toBe("Con pendientes");
    expect(celda.diasDeAtraso).toBe(0);
  });

  it("con documentos por revisar o algo que necesita atención, dice Con pendientes", () => {
    const base = { ...VACIA, tiposCargados: completa("conciliacion") };
    expect(estadoDeCelda("conciliacion", "2026-10", { ...base, porRevisar: 3 }, "2026-11-10").estado).toBe("con_pendientes");
    const celda = estadoDeCelda("conciliacion", "2026-10", { ...base, necesitanAtencion: 1 }, "2026-11-10");
    expect(celda.estado).toBe("con_pendientes");
    expect(celda.detalle).toContain("1 necesita atención");
  });

  it("con todo cargado y nada pendiente, dice Al día", () => {
    const celda = estadoDeCelda("conciliacion", "2026-10", { ...VACIA, tiposCargados: completa("conciliacion") }, "2026-11-10");
    expect(celda.estado).toBe("al_dia");
    expect(celda.texto).toBe("Al día");
  });

  it("un módulo sin fuentes esperadas y sin pendientes está Al día", () => {
    expect(estadoDeCelda("impuestos", "2026-10", VACIA, "2026-11-10").estado).toBe("al_dia");
  });
});

describe("armarGrilla", () => {
  const sedes = [{ id: "s1", nombre: "Centro" }, { id: "s2", nombre: "Circunvalar" }];
  const fuente = (sede_id: string, modulo: string, tipo: string, estado = "procesada") => ({ sede_id, modulo, tipo, estado });

  it("arma una fila por sede y una celda por módulo, y suma los totales", () => {
    const grilla = armarGrilla({
      sedes,
      periodo: "2026-10",
      hoy: "2026-11-10",
      periodos: [{ sede_id: "s1", modulo: "nomina", estado: "cerrado" }],
      fuentes: [fuente("s1", "conciliacion", "extracto"), fuente("s1", "conciliacion", "datafono"), fuente("s2", "conciliacion", "datafono")],
      documentos: [
        { sede_id: "s1", modulo: "compras", estado: "en_revision" },
        { sede_id: "s1", modulo: "compras", estado: "en_revision" },
        { sede_id: "s2", modulo: "compras", estado: "aprobado" },
        { sede_id: "s2", modulo: "compras", estado: "en_cola" },
        { sede_id: "s2", modulo: "compras", estado: "confirmado" },
      ],
      excepciones: [{ sede_id: "s2", modulo: "compras" }],
      // R6: Circunvalar no cuadró la caja del 30 ni del 31: se cuadran al día siguiente, así que atrasa desde el 31.
      sinCuadrar: [{ sede_id: "s2", fecha: "2026-10-31" }, { sede_id: "s2", fecha: "2026-10-30" }],
    });
    expect(grilla.filas.map((f) => f.sede.nombre)).toEqual(["Centro", "Circunvalar"]);
    expect(grilla.modulos).not.toContain("migracion");
    expect(grilla.filas[0]?.celdas.nomina?.estado).toBe("cerrado");
    expect(grilla.filas[0]?.celdas.conciliacion?.estado).toBe("al_dia");
    expect(grilla.filas[0]?.celdas.compras?.estado).toBe("con_pendientes");
    expect(grilla.filas[1]?.celdas.conciliacion?.texto).toBe("Atrasado 10 días");
    expect(grilla.filas[1]?.celdas.conciliacion?.detalle).toContain("Falta: cuadrar la caja del 30 de octubre de 2026 y 1 día más");
    expect(grilla.totales).toEqual({ porRevisar: 2, necesitanAtencion: 1, porEnviar: 2 });
  });

  it("una fuente cargada y sin procesar cuenta como pendiente", () => {
    const grilla = armarGrilla({
      sedes: [{ id: "s1", nombre: "Centro" }],
      periodo: "2026-10",
      hoy: "2026-11-10",
      periodos: [],
      fuentes: [fuente("s1", "egresos", "pagos", "pendiente")],
      documentos: [],
      excepciones: [],
    });
    expect(grilla.filas[0]?.celdas.egresos?.estado).toBe("con_pendientes");
    expect(grilla.filas[0]?.celdas.egresos?.detalle).toContain("1 fuente sin procesar");
  });
});

describe("pendientesDeSede", () => {
  it("lista lo que falta con su fecha de corte y lo que ya se cargó", () => {
    const lista = pendientesDeSede({
      modulos: ["conciliacion"],
      periodo: "2026-10",
      hoy: "2026-11-10",
      fuentes: [{ modulo: "inventarios", tipo: "ventas", estado: "pendiente" }],
    });
    expect(lista.find((p) => p.tipo === "extracto")).toBeUndefined();
    expect(lista.find((p) => p.tipo === "datafono")).toMatchObject({ estado: "atrasado", corte: "2026-11-05", diasDeAtraso: 5 });
    const conVentas = pendientesDeSede({ modulos: ["conciliacion", "inventarios"], periodo: "2026-10", hoy: "2026-11-10", fuentes: [{ modulo: "inventarios", tipo: "ventas", estado: "pendiente" }] });
    expect(conVentas.find((p) => p.tipo === "ventas")).toMatchObject({ estado: "cargado", diasDeAtraso: 0 });
    // Lo que falta va primero.
    expect(conVentas[0]?.estado).toBe("atrasado");
  });

  it("R6: una sede con World Office POS no tiene que cargar las ventas del mes", () => {
    const conPos = pendientesDeSede({ modulos: ["inventarios"], periodo: "2026-10", hoy: "2026-11-10", fuentes: [], ventasDeWorldOffice: true });
    expect(conPos.some((p) => p.tipo === "ventas")).toBe(false);
    const celda = estadoDeCelda("inventarios", "2026-10", { ...VACIA, tiposCargados: ["entradas", "conteo"], ventasDeWorldOffice: true }, "2026-11-10");
    expect(celda.estado).toBe("al_dia");
  });

  it("no lista módulos sobre los que el colaborador no carga", () => {
    const lista = pendientesDeSede({ modulos: ["compras"], periodo: "2026-10", hoy: "2026-11-10", fuentes: [] });
    expect(lista.some((p) => p.modulo === "nomina" || p.modulo === "conciliacion")).toBe(false);
  });
});

describe("una sede recién abierta (B7)", () => {
  it("no carga con el atraso de cortes anteriores a su apertura: queda Con pendientes y lo dice", () => {
    // El extracto de octubre vencía el 5 de noviembre; la sede abrió el 20.
    const vieja = estadoDeCelda("conciliacion", "2026-10", VACIA, "2026-11-20");
    expect(vieja.estado).toBe("atrasado");
    const nueva = estadoDeCelda("conciliacion", "2026-10", VACIA, "2026-11-20", "2026-11-20");
    expect(nueva.estado).toBe("con_pendientes");
    expect(nueva.texto).toBe("Con pendientes");
    expect(nueva.diasDeAtraso).toBe(0);
    expect(nueva.detalle.join(" ")).toContain("la sede abrió el 20 de noviembre de 2026");
  });

  it("el atraso empieza a contar desde el día en que abrió", () => {
    const celda = estadoDeCelda("conciliacion", "2026-10", VACIA, "2026-11-23", "2026-11-20");
    expect(celda.estado).toBe("atrasado");
    expect(celda.diasDeAtraso).toBe(3);
  });

  it("una sede abierta antes del corte se trata como cualquiera", () => {
    expect(estadoDeCelda("conciliacion", "2026-10", VACIA, "2026-11-20", "2026-10-01")).toEqual(estadoDeCelda("conciliacion", "2026-10", VACIA, "2026-11-20"));
  });

  it("la grilla y la lista del colaborador reciben la fecha de apertura de cada sede", () => {
    const grilla = armarGrilla({
      sedes: [{ id: "s1", nombre: "Centro", abierta_el: "2026-10-01" }, { id: "s4", nombre: "Norte", abierta_el: "2026-11-20" }],
      periodo: "2026-10", hoy: "2026-11-20", periodos: [], fuentes: [], documentos: [], excepciones: [],
    });
    expect(grilla.filas[0]?.celdas.conciliacion?.estado).toBe("atrasado");
    expect(grilla.filas[1]?.celdas.conciliacion?.estado).toBe("con_pendientes");
    const lista = pendientesDeSede({ modulos: ["conciliacion"], periodo: "2026-10", hoy: "2026-11-20", fuentes: [], abiertaEl: "2026-11-20" });
    expect(lista.length).toBeGreaterThan(0);
    expect(lista.every((p) => p.estado === "falta" && p.diasDeAtraso === 0)).toBe(true);
  });
});

// R28 · Las cifras del mes por sede en el inicio de la dueña: ventas, compras, nómina, ICA y lo que salió a World
// Office, en centavos. Las filas llegan ya sumadas por sede, rubro y día (cifras_por_sede, migración 133); la sede que
// dejó de operar (R27) no suma desde su fecha.
describe("cifrasPorSede (R28)", () => {
  const sedes = [
    { id: "s-cable", nombre: "Cable", cerrada_desde: null },
    { id: "s-centro", nombre: "Centro", cerrada_desde: null },
    { id: "s-norte", nombre: "Norte", cerrada_desde: "2026-10-20" },
  ];
  const filas = [
    { sede_id: "s-cable", rubro: "ventas", fecha: "2026-10-01", centavos: "500000000", documentos: 120 },
    { sede_id: "s-cable", rubro: "ventas", fecha: "2026-10-02", centavos: "450000050", documentos: 110 },
    { sede_id: "s-cable", rubro: "compras", fecha: "2026-10-03", centavos: "200000000", documentos: 2 },
    { sede_id: "s-cable", rubro: "compras", fecha: "2026-10-09", centavos: "-15000000", documentos: 1 }, // nota crédito
    { sede_id: "s-cable", rubro: "nomina", fecha: "2026-10-31", centavos: "1785689300", documentos: 1 },
    { sede_id: "s-cable", rubro: "ica", fecha: "2026-10-31", centavos: "112668500", documentos: 1 },
    { sede_id: "s-cable", rubro: "enviados", fecha: "2026-10-05", centavos: "300000000", documentos: 3 },
    { sede_id: "s-cable", rubro: "enviados", fecha: "2026-10-31", centavos: "1900000000", documentos: 2 },
    { sede_id: "s-centro", rubro: "ventas", fecha: "2026-10-01", centavos: "1", documentos: 1 },
    { sede_id: "s-norte", rubro: "ventas", fecha: "2026-10-19", centavos: "700000000", documentos: 80 },
    { sede_id: "s-norte", rubro: "ventas", fecha: "2026-10-20", centavos: "999", documentos: 1 }, // ya no opera
    { sede_id: "s-norte", rubro: "compras", fecha: "2026-10-25", centavos: "888", documentos: 1 }, // ya no opera
    { sede_id: "s-otra", rubro: "ventas", fecha: "2026-10-01", centavos: "5", documentos: 1 }, // una sede que no se mira
  ];

  it("suma por sede, en centavos enteros y sin redondear", () => {
    const c = cifrasPorSede({ sedes, filas });
    const cable = c.sedes.find((s) => s.id === "s-cable");
    expect(cable).toEqual({
      id: "s-cable",
      nombre: "Cable",
      ventas: "950000050",
      compras: "185000000",
      nomina: "1785689300",
      ica: "112668500",
      enviados: { documentos: 5, centavos: "2200000000" },
    });
    // Una sede sin cifras sale en cero, no desaparece.
    expect(c.sedes.find((s) => s.id === "s-centro")).toMatchObject({ ventas: "1", compras: "0", nomina: "0", ica: "0", enviados: { documentos: 0, centavos: "0" } });
  });

  it("la sede que dejó de operar no suma desde su fecha", () => {
    const norte = cifrasPorSede({ sedes, filas }).sedes.find((s) => s.id === "s-norte");
    expect(norte?.ventas).toBe("700000000");
    expect(norte?.compras).toBe("0");
  });

  it("«Toda la empresa» es la suma de las sedes que se miran, y una sede ajena no entra", () => {
    const c = cifrasPorSede({ sedes, filas });
    expect(c.empresa).toEqual({ ventas: "1650000051", compras: "185000000", nomina: "1785689300", ica: "112668500", enviados: { documentos: 5, centavos: "2200000000" } });
    expect(c.sedes.map((s) => s.nombre)).toEqual(["Cable", "Centro", "Norte"]);
  });

  it("no usa punto flotante: un valor más allá de 2^53 se suma exacto", () => {
    const grandes = [
      { sede_id: "s-cable", rubro: "ventas", fecha: "2026-10-01", centavos: "9007199254740993", documentos: 1 },
      { sede_id: "s-cable", rubro: "ventas", fecha: "2026-10-02", centavos: "2", documentos: 1 },
    ];
    expect(cifrasPorSede({ sedes, filas: grandes }).sedes[0]?.ventas).toBe("9007199254740995");
  });
});

// ---------------------------------------------------------------------------------------------------------------
// R49 · El Inicio de la dueña limpio: las frases y lo que sube solo. Funciones puras con lo que la página ya lee.
// ---------------------------------------------------------------------------------------------------------------
describe("R49 · el Inicio de la dueña", () => {
  const sede = (o: Partial<{ cerrada: boolean; diasDeAtraso: number; lista: boolean }> = {}) => ({ cerrada: false, diasDeAtraso: 0, lista: false, ...o });

  it("la fecha va sin «Hoy es» ni el año", () => {
    expect(fechaCorta("2026-11-10")).toBe("10 de noviembre");
    expect(fechaCorta("2027-01-01")).toBe("1 de enero");
  });

  it("el título de las sedes lleva el año solo si el mes no es del año de hoy", () => {
    expect(mesDelTitulo("2026-10", "2026-11-10")).toBe("octubre");
    expect(mesDelTitulo("2025-12", "2026-01-05")).toBe("diciembre de 2025");
  });

  it("«Te toca a ti» dice cuántas esperan su decisión", () => {
    expect(veredictoDeTeToca(0)).toEqual({ tono: "bien", frase: "No te toca nada hoy." });
    expect(veredictoDeTeToca(1)).toEqual({ tono: "revisar", frase: "1 espera tu decisión." });
    expect(veredictoDeTeToca(2)).toEqual({ tono: "revisar", frase: "2 esperan tu decisión." });
  });

  it("«Tus sedes»: sin sedes, una, varias, en curso y todas cerradas", () => {
    expect(veredictoDeTusSedes([], { enCurso: false })).toEqual({ tono: "transito", frase: "Todavía no hay sedes." });
    expect(veredictoDeTusSedes([sede({ cerrada: true })], { enCurso: false })).toEqual({ tono: "bien", frase: "La sede cerró." });
    expect(veredictoDeTusSedes([sede({ diasDeAtraso: 4 })], { enCurso: false })).toEqual({ tono: "problema", frase: "1 atrasada." });
    expect(veredictoDeTusSedes([sede({ cerrada: true }), sede({ diasDeAtraso: 4 }), sede()], { enCurso: false })).toEqual({ tono: "problema", frase: "1 cerró · 1 atrasada." });
    expect(veredictoDeTusSedes([sede({ cerrada: true }), sede({ cerrada: true }), sede({ diasDeAtraso: 1 }), sede({ diasDeAtraso: 2 })], { enCurso: false })).toEqual({
      tono: "problema",
      frase: "2 cerraron · 2 atrasadas.",
    });
    expect(veredictoDeTusSedes([sede({ cerrada: true }), sede({ cerrada: true }), sede({ cerrada: true })], { enCurso: false })).toEqual({ tono: "bien", frase: "Las 3 cerraron." });
    expect(veredictoDeTusSedes([sede({ lista: true }), sede()], { enCurso: false })).toEqual({ tono: "transito", frase: "1 lista para cerrar · nada atrasado." });
    expect(veredictoDeTusSedes([sede(), sede()], { enCurso: false })).toEqual({ tono: "transito", frase: "Nada atrasado." });
    expect(veredictoDeTusSedes([sede(), sede({ diasDeAtraso: 3 })], { enCurso: true })).toEqual({ tono: "transito", frase: "Va en curso." });
  });

  it("«Lo que debes saber» lleva dos números en la cabecera: por revisar y necesitan atención", () => {
    expect(cabeceraDeLoQueDebesSaber({ porRevisar: 3, necesitanAtencion: 9 })).toBe("3 por revisar · 9 necesitan atención");
    expect(cabeceraDeLoQueDebesSaber({ porRevisar: 0, necesitanAtencion: 1 })).toBe("0 por revisar · 1 necesita atención");
    expect(cabeceraDeLoQueDebesSaber({ porRevisar: null, necesitanAtencion: null })).toBe("— por revisar · — necesitan atención");
  });

  it("sube como aviso ámbar si el cupo se acaba o el contador reabrió un mes; si no, nada sube", () => {
    expect(avisosQueSuben({ cupo: { usados: 38, limite: 100 }, reabiertos: [] })).toEqual([]);
    expect(avisosQueSuben({ cupo: null, reabiertos: [] })).toEqual([]);
    const casi = avisosQueSuben({ cupo: { usados: 85, limite: 100 }, reabiertos: [] });
    expect(casi).toHaveLength(1);
    expect(casi[0]).toMatchObject({ clave: "cupo", tipo: "cupo" });
    expect(casi[0]?.texto).toContain("85 %");
    const sin = avisosQueSuben({ cupo: { usados: 100, limite: 100 }, reabiertos: [] });
    expect(sin[0]?.texto).toContain("Se acabó el cupo");
    const reabierto = { id: "a1", texto: "Hernán reabrió octubre de Centro", creado_en: "2026-11-09T15:00:00Z", reabierto: true };
    const otro = { id: "a2", texto: "Un aviso", creado_en: "2026-11-08T15:00:00Z", reabierto: false };
    const todos = avisosQueSuben({ cupo: { usados: 100, limite: 100 }, reabiertos: [reabierto, otro] });
    expect(todos.map((a) => a.clave)).toEqual(["cupo", "a1", "a2"]);
    expect(todos[1]).toMatchObject({ tipo: "reabierto", texto: "Hernán reabrió octubre de Centro", creado_en: "2026-11-09T15:00:00Z" });
    expect(todos[2]).toMatchObject({ tipo: "aviso" });
  });

  it("las marcas de una sede llevan el color de cada parte", () => {
    const c = (estado: "cerrado" | "al_dia" | "con_pendientes" | "atrasado", detalle: string[] = []) => ({ estado, texto: "", diasDeAtraso: 0, detalle });
    expect(
      marcasDeSede([c("cerrado"), c("al_dia"), c("atrasado"), c("con_pendientes", ["Necesita atención: algo"]), c("con_pendientes", ["Falta que la dueña la autorice"]), c("con_pendientes", ["2 por revisar"])]),
    ).toEqual(["bien", "bien", "problema", "atencion", "revisar", "transito"]);
  });
});
