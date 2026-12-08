// R19 (DR-20, DR-21): el inicio del contador, la nómina por sede y el cierre en la sede. Casos dorados sin base.
import { describe, expect, it } from "vitest";
import {
  cabeceraDeAtencion, costoEnDocumentos, esperandoAlContador, hiloDelCaso, estadoDeLaNomina, FUERA_DE_LA_PLATAFORMA, juntarReaperturas, novedadEnPalabras, teTocaAlContador,
  type CosaDelContador, type FilaEspera,
} from "./contador";
import type { FilaTeToca } from "./inicio";

const SEDES = new Map([["s-cable", "Cable"], ["s-circ", "Circunvalar"], ["s-centro", "Centro"]]);
const COSAS = new Map<string, CosaDelContador>([
  ["documento:d-frutas", { titulo: "Frutas del Quindío", sede: "Cable", total: "$ 412.000", href: "/documentos/d-frutas" }],
  ["documento:d-nom-circ", { titulo: "Nómina de octubre", sede: "Circunvalar", total: "$ 9.100.000", href: "/documentos/d-nom-circ" }],
]);
const fila = (tipo: string, extra: Partial<FilaTeToca>): FilaTeToca => ({ tipo, objeto: "documento", objeto_id: "", sede_id: null, periodo: null, creado_en: "2026-11-10T14:00:00.000Z", detalle: {}, ...extra });

describe("Te toca a ti, del contador", () => {
  const filas: FilaTeToca[] = [
    fila("ica_por_revisar", { objeto_id: "i1", sede_id: "s-circ", periodo: "2026-10" }),
    fila("novedad", { objeto: "novedad", objeto_id: "n1", sede_id: "s-cable", periodo: "2026-11", detalle: { tipo: "horas_extra", respondida: false } }),
    fila("traspaso", { objeto_id: "d-nom-circ", sede_id: "s-circ", detalle: { tipo: "devolver_nomina", de_nombre: "Cecilia Marulanda", nota: "Las horas extra de Circunvalar no coinciden" } }),
    fila("novedad", { objeto: "novedad", objeto_id: "n2", sede_id: "s-cable", periodo: "2026-11", detalle: { tipo: "recargo_nocturno", respondida: false } }),
    fila("ica_por_revisar", { objeto_id: "i2", sede_id: "s-cable", periodo: "2026-10" }),
    fila("traspaso", { objeto_id: "d-frutas", sede_id: "s-cable", detalle: { tipo: "pasar_al_contador", de_nombre: "Natalia Restrepo", nota: "La factura dice 80 kg y Brayan recibió 74" } }),
    fila("novedad", { objeto: "novedad", objeto_id: "n3", sede_id: "s-centro", periodo: "2026-11", detalle: { tipo: "incapacidad", respondida: true } }),
  ];
  const items = teTocaAlContador(filas, { sedes: SEDES, cosas: COSAS });

  it("en orden: lo que le pasó la auxiliar, la nómina devuelta, las novedades y el ICA", () => {
    expect(items.map((i) => i.clave)).toEqual(["traspaso:d-frutas", "traspaso:d-nom-circ", "novedades", "ica"]);
  });

  it("lo que le pasó la auxiliar, con quién, la sede, el total, su nota y «Resolverlo»", () => {
    const i = items[0];
    expect(i?.titulo).toBe("Te lo pasó Natalia Restrepo: Frutas del Quindío");
    expect(i?.porque).toBe("Cable · $ 412.000 · «La factura dice 80 kg y Brayan recibió 74»");
    expect(i?.boton).toEqual({ texto: "Resolverlo", href: "/documentos/d-frutas" });
    expect(i?.primario).toBe(true);
  });

  it("la nómina devuelta por la dueña, con su motivo, lleva a Nómina", () => {
    const i = items[1];
    expect(i?.titulo).toBe("Cecilia Marulanda te devolvió la nómina de Circunvalar");
    expect(i?.porque).toBe("«Las horas extra de Circunvalar no coinciden»");
    expect(i?.boton).toEqual({ texto: "Revisarla", href: "/modulos/nomina#devuelta" });
    expect(i?.calculoSinValidar).toBe(true);
  });

  it("las novedades, juntas, con sus sedes y las que ya respondió la sede", () => {
    const i = items[2];
    expect(i?.titulo).toBe("3 novedades de nómina (Cable y Centro)");
    expect(i?.porque).toBe("Inclúyelas, pregúntale a la sede o descártalas antes de validar. 1 trae la respuesta de la sede.");
    expect(i?.boton).toEqual({ texto: "Verlas", href: "/modulos/nomina#novedades" });
  });

  it("el ICA, junto, con el aviso de cálculo sin validar", () => {
    const i = items[3];
    expect(i?.titulo).toBe("Revisar el ICA de octubre (Cable y Circunvalar)");
    expect(i?.calculoSinValidar).toBe(true);
    expect(i?.boton).toEqual({ texto: "Revisarlo", href: "/modulos/impuestos" });
  });

  it("un solo botón primario: el del primero", () => {
    expect(items.filter((i) => i.primario)).toHaveLength(1);
  });

  it("una pregunta para él, con quién la hizo", () => {
    const [p] = teTocaAlContador([fila("pregunta", { objeto_id: "d-frutas", detalle: { de_nombre: "Natalia Restrepo", texto: "¿Le pido la nota crédito?" } })], { sedes: SEDES, cosas: COSAS });
    expect(p?.titulo).toBe("Natalia Restrepo te preguntó en Frutas del Quindío");
    expect(p?.porque).toBe("«¿Le pido la nota crédito?»");
    expect(p?.boton).toEqual({ texto: "Responder", href: "/documentos/d-frutas#comentarios" });
  });

  it("nada, nada", () => {
    expect(teTocaAlContador([], { sedes: SEDES, cosas: COSAS })).toEqual([]);
  });

  // R19: en el demo, Natalia le pasa las frutas como recibo del bien (objeto «recibo»), no como documento. La cosa se
  // busca por su objeto: el recibo lleva a su compra.
  it("lo que le pasaron como recibo del bien lleva a su compra, con su nombre", () => {
    const cosas = new Map(COSAS).set("recibo:r-frutas", { titulo: "Frutas del Quindío", sede: "Cable", total: "$ 412.000", href: "/documentos/d-frutas" });
    const [t] = teTocaAlContador([fila("traspaso", { objeto: "recibo", objeto_id: "r-frutas", sede_id: "s-cable", detalle: { tipo: "pasar_al_contador", de_nombre: "Natalia Restrepo", nota: "Llegaron seis aguacates menos" } })], { sedes: SEDES, cosas });
    expect(t?.titulo).toBe("Te lo pasó Natalia Restrepo: Frutas del Quindío");
    expect(t?.boton).toEqual({ texto: "Resolverlo", href: "/documentos/d-frutas" });
  });

  it("si no encuentra el recibo, no inventa una ruta de documento", () => {
    const [t] = teTocaAlContador([fila("traspaso", { objeto: "recibo", objeto_id: "r-x", sede_id: "s-cable", detalle: { tipo: "pasar_al_contador", de_nombre: "Natalia Restrepo", nota: "" } })], { sedes: SEDES, cosas: COSAS });
    expect(t?.boton.href).not.toContain("/documentos/r-x");
  });
});

describe("Esperando a otros, del contador", () => {
  const filas: FilaEspera[] = [
    { tipo: "nomina_espera_a_la_duena", objeto: "documento", objeto_id: "n-cable", sede_id: "s-cable", creado_en: "2026-11-08T15:00:00.000Z", detalle: { periodo: "2026-10" } },
    { tipo: "nomina_espera_a_la_duena", objeto: "documento", objeto_id: "n-centro", sede_id: "s-centro", creado_en: "2026-11-08T16:00:00.000Z", detalle: { periodo: "2026-10" } },
    { tipo: "pregunta_sin_respuesta", objeto: "documento", objeto_id: "d-frutas", sede_id: null, creado_en: "2026-11-09T15:00:00.000Z", detalle: { texto: "¿Tienes la foto de la remisión firmada?" } },
    { tipo: "traspaso", objeto: "documento", objeto_id: "d-frutas", sede_id: "s-cable", creado_en: "2026-11-09T16:00:00.000Z", detalle: { tipo: "devolver_a_la_auxiliar", para_nombre: "Natalia Restrepo" } },
  ];
  const items = esperandoAlContador(filas, { sedes: SEDES, cosas: COSAS, cajas: [{ sede: "Circunvalar", dias: 4 }] });

  it("las nóminas que validó, juntas, esperan a la dueña", () => {
    expect(items[0]).toEqual({ clave: "nominas", titulo: "Nóminas de octubre (Cable y Centro)", porque: "Las validaste el 8 de noviembre; esperan a la dueña para autorizarlas.", estado: "Espera a la dueña", href: "/modulos/nomina" });
  });

  it("la caja que espera a la sede, con los días", () => {
    expect(items.find((i) => i.clave === "caja:Circunvalar")).toMatchObject({ titulo: "Caja de Circunvalar, 4 días", estado: "Espera a la sede" });
  });

  // R19, revisión: la caja lleva a la pantalla de su sede, no a la grilla.
  it("la caja que espera lleva a la sede en el cierre", () => {
    const [caja] = esperandoAlContador([], { sedes: SEDES, cosas: COSAS, cajas: [{ id: "s-circ", sede: "Circunvalar", dias: 4 }] });
    expect(caja?.href).toBe("/cierre/s-circ");
  });

  it("lo que le devolvió a la auxiliar dice quién lo tiene; la pregunta, que espera respuesta", () => {
    expect(items.find((i) => i.clave === "traspaso:d-frutas")).toMatchObject({ titulo: "Frutas del Quindío", estado: "Lo tiene Natalia Restrepo" });
    expect(items.find((i) => i.clave === "pregunta:d-frutas")).toMatchObject({ titulo: "Tu pregunta en Frutas del Quindío", porque: "«¿Tienes la foto de la remisión firmada?»", estado: "Espera respuesta" });
  });
});

describe("la nómina de una sede, para el contador", () => {
  it("sin liquidar", () => {
    expect(estadoDeLaNomina({ documento: null, devuelta: null, novedadesSinDecidir: 0, mesCerrado: false })).toMatchObject({ tipo: "transito", texto: "Sin liquidar", accion: null });
  });

  it("por validar: «Validar y pasar a la dueña»; con novedades sin decidir, lo dice", () => {
    const doc = { id: "d", estado: "en_revision", validadoEn: null };
    expect(estadoDeLaNomina({ documento: doc, devuelta: null, novedadesSinDecidir: 0, mesCerrado: false })).toMatchObject({ tipo: "revisar", texto: "Por validar", accion: "validar" });
    const conNovedades = estadoDeLaNomina({ documento: doc, devuelta: null, novedadesSinDecidir: 2, mesCerrado: false });
    expect(conNovedades).toMatchObject({ tipo: "atencion", texto: "Por validar", accion: "validar" });
    expect(conNovedades.detalle).toBe("Tiene 2 novedades sin decidir: decídelas antes de validar.");
  });

  it("devuelta por la dueña, con su motivo; al validarla otra vez vuelve a ella", () => {
    const e = estadoDeLaNomina({ documento: { id: "d", estado: "en_revision", validadoEn: null }, devuelta: { de: "Cecilia Marulanda", cuando: "2026-11-10T15:05:00.000Z", motivo: "Las horas extra no coinciden" }, novedadesSinDecidir: 0, mesCerrado: false });
    expect(e).toMatchObject({ tipo: "atencion", texto: "Te la devolvió la dueña", accion: "validar" });
    expect(e.detalle).toBe("Cecilia Marulanda, 10 de noviembre, 10:05 a. m.: «Las horas extra no coinciden». Al validarla otra vez, vuelve a ella.");
  });

  it("validada espera a la dueña; aprobada va a World Office; confirmada, en World Office; devuelta por World Office", () => {
    expect(estadoDeLaNomina({ documento: { id: "d", estado: "en_revision", validadoEn: "2026-11-08T15:00:00.000Z" }, devuelta: null, novedadesSinDecidir: 0, mesCerrado: false })).toMatchObject({ tipo: "transito", texto: "Espera a la dueña", detalle: "La validaste el 8 de noviembre.", accion: null });
    expect(estadoDeLaNomina({ documento: { id: "d", estado: "aprobado", validadoEn: "x" }, devuelta: null, novedadesSinDecidir: 0, mesCerrado: false })).toMatchObject({ texto: "Por enviar a World Office", accion: null });
    expect(estadoDeLaNomina({ documento: { id: "d", estado: "confirmado", validadoEn: "x" }, devuelta: null, novedadesSinDecidir: 0, mesCerrado: false })).toMatchObject({ tipo: "bien", texto: "En World Office" });
    expect(estadoDeLaNomina({ documento: { id: "d", estado: "rechazado", validadoEn: "x" }, devuelta: null, novedadesSinDecidir: 0, mesCerrado: false })).toMatchObject({ tipo: "problema", texto: "Devuelto por World Office" });
  });

  it("con el mes cerrado no hay acción", () => {
    expect(estadoDeLaNomina({ documento: { id: "d", estado: "en_revision", validadoEn: null }, devuelta: null, novedadesSinDecidir: 0, mesCerrado: true })).toMatchObject({ texto: "Cerrado", accion: null });
  });
});

describe("una novedad en palabras, sin montos", () => {
  it("horas en horas y minutos; días en días", () => {
    expect(novedadEnPalabras({ tipo: "horas_extra", minutos: 180, dias: null })).toBe("Horas extra · 3 h");
    expect(novedadEnPalabras({ tipo: "recargo_nocturno", minutos: 90, dias: null })).toBe("Recargo nocturno · 1 h 30 min");
    expect(novedadEnPalabras({ tipo: "incapacidad", minutos: null, dias: "2.0" })).toBe("Incapacidad · 2 días");
    expect(novedadEnPalabras({ tipo: "ausencia", minutos: null, dias: "0.5" })).toBe("Ausencia o permiso · 0,5 días");
  });
});

describe("lo que cuesta una decisión", () => {
  it("dice cuántos documentos quedan del cupo del mes", () => {
    expect(costoEnDocumentos({ usados: 54, limite: 100 })).toBe("Usa 1 de los 46 documentos que quedan este mes.");
    expect(costoEnDocumentos({ usados: 99, limite: 100 })).toBe("Usa el último documento que queda este mes.");
    expect(costoEnDocumentos({ usados: 100, limite: 100 })).toBe("No quedan documentos este mes: queda en «Por enviar a World Office» hasta el mes siguiente.");
    // R19, revisión: si no se pudo leer el tope, no se afirma que haya cupo (antes: «Usa 1 documento del cupo del mes.»).
    expect(costoEnDocumentos(null)).toBe("Usa 1 documento del cupo del mes; no se pudo leer cuántos quedan.");
  });
});

describe("Fuera de la plataforma", () => {
  it("las cuatro de la maqueta, sin decir que la plataforma las comprueba", () => {
    expect(FUERA_DE_LA_PLATAFORMA).toEqual(["La PILA, en el operador de PILA", "Provisiones, depreciación y diferidos, en World Office", "El balance de prueba, en World Office", "Bloquear el periodo en World Office"]);
  });
});

describe("reabrir una sede le avisa a la dueña una vez", () => {
  it("los avisos de las partes del mismo mes, sede y motivo se juntan en uno", () => {
    const avisos = ["compras", "conciliacion", "inventarios", "nomina", "impuestos"].map((m, k) => ({
      id: `a${k}`, texto: `Hernán Ospina reabrió octubre de 2026 de ${m} en la sede Centro. Motivo: Llegó una nota crédito`, creado_en: `2026-11-10T15:00:0${k}.000Z`, reabierto: true,
    }));
    const otro = { id: "b", texto: "Hernán Ospina reabrió octubre de 2026 de compras en la sede Cable. Motivo: Otra cosa", creado_en: "2026-11-09T15:00:00.000Z", reabierto: true };
    const juntos = juntarReaperturas([...avisos, otro]);
    expect(juntos).toHaveLength(2);
    expect(juntos[0]?.texto).toBe("Hernán Ospina reabrió octubre de 2026 en la sede Centro (5 partes del cierre). Motivo: Llegó una nota crédito");
    expect(juntos[1]?.texto).toBe(otro.texto);
  });
});

describe("cómo llegó un caso hasta el contador", () => {
  it("la sede, la auxiliar con su nota y tú, que decides", () => {
    const pasos = hiloDelCaso({
      sede: { quien: "Brayan Giraldo", cuando: "2026-11-08T14:00:00.000Z", dijo: "Faltaron 6 kg de aguacate" },
      traspasos: [{ tipo: "pasar_al_contador", de: "Natalia Restrepo", cuando: "2026-11-09T15:30:00.000Z", nota: "La factura dice 80 kg", estado: "abierto", paraMi: true }],
    });
    expect(pasos).toEqual([
      { quien: "Sede", texto: "Brayan Giraldo, 8 de noviembre, 9:00 a. m.: «Faltaron 6 kg de aguacate»" },
      { quien: "Auxiliar", texto: "Natalia Restrepo, 9 de noviembre, 10:30 a. m., te lo pasó: «La factura dice 80 kg»" },
      { quien: "Tú", texto: "Decides." },
    ]);
  });

  it("si ya lo resolvió o se lo devolvió, lo dice", () => {
    const devuelto = hiloDelCaso({ sede: null, traspasos: [
      { tipo: "pasar_al_contador", de: "Natalia Restrepo", cuando: "2026-11-09T15:30:00.000Z", nota: "Revísala", estado: "resuelto", paraMi: true },
      { tipo: "devolver_a_la_auxiliar", de: "Hernán Ospina", cuando: "2026-11-10T15:30:00.000Z", nota: "Pídele la remisión", estado: "abierto", paraMi: false, para: "Natalia Restrepo" },
    ] });
    expect(devuelto.at(-1)).toEqual({ quien: "Tú", texto: "Se lo devolviste a Natalia Restrepo, 10 de noviembre, 10:30 a. m.: «Pídele la remisión». Lo tiene Natalia Restrepo." });
  });

  it("sin traspasos, sin hilo", () => {
    expect(hiloDelCaso({ sede: null, traspasos: [] })).toEqual([]);
  });
});

// R20 (DR-20, DR-21): lo que le pasó la auxiliar se le devuelve desde «Te toca a ti» (también un soporte en papel,
// que no tiene página de documento), con el traspaso y el nombre de quien se lo pasó.
describe("R20 · devolvérselo a la auxiliar desde Te toca a ti", () => {
  it("lo pasado trae con qué devolverlo; la nómina devuelta por la dueña, no", () => {
    const items = teTocaAlContador([
      fila("traspaso", { objeto: "soporte", objeto_id: "s-1", sede_id: "s-circ", detalle: { traspaso: "t-9", tipo: "pasar_al_contador", de_nombre: "Natalia Restrepo", nota: "¿Caja menor?" } }),
      fila("traspaso", { objeto_id: "d-nom-circ", sede_id: "s-circ", detalle: { traspaso: "t-8", tipo: "devolver_nomina", de_nombre: "Cecilia Marulanda", nota: "Revisa" } }),
    ], { sedes: SEDES, cosas: COSAS });
    expect(items.find((i) => i.clave === "traspaso:s-1")?.devolver).toEqual({ traspaso: "t-9", aQuien: "Natalia Restrepo" });
    expect(items.find((i) => i.clave === "traspaso:d-nom-circ")?.devolver).toBeUndefined();
  });
});

// R59 · La limpieza del inicio del contador (tasks/r59-limpieza-contador-y-auxiliar-inicios.md; maqueta 84-contador.js):
// «Necesita atención» plegado, con «9 tuyos · 6 de la sede · 10 de la auxiliar» en la cabecera. Escritas antes que
// cabeceraDeAtencion.
describe("R59 · la cabecera de «Necesita atención» del contador", () => {
  const grupo = (n: number, teToca: boolean, espera: boolean) => ({ n, quien: { texto: "", teToca, espera } });

  it("cuenta los casos de cada quien, como la maqueta", () => {
    const c = cabeceraDeAtencion([grupo(4, true, false), grupo(3, true, false), grupo(1, true, false), grupo(1, true, false), grupo(4, false, true), grupo(2, false, true), grupo(3, false, false), grupo(3, false, false), grupo(4, false, false)]);
    expect(c).toMatchObject({ tuyos: 9, deLaSede: 6, deLaAuxiliar: 10, total: 25 });
    expect(c.texto).toBe("9 tuyos · 6 de la sede · 10 de la auxiliar");
  });

  it("uno: en singular («1 tuyo»), y lo que está en cero no se dice", () => {
    expect(cabeceraDeAtencion([grupo(1, true, false)]).texto).toBe("1 tuyo");
    expect(cabeceraDeAtencion([grupo(1, false, true), grupo(2, false, false)]).texto).toBe("1 de la sede · 2 de la auxiliar");
  });

  it("cero: «Nada»", () => {
    expect(cabeceraDeAtencion([])).toEqual({ tuyos: 0, deLaSede: 0, deLaAuxiliar: 0, total: 0, texto: "Nada" });
  });
});
