// R17 · Mi sede del colaborador (tasks/r17-mi-sede-del-colaborador.md; DR-18, DR-21; la maqueta aprobada,
// maquetas/rebuild/fuente/vistas-5-colaborador.js): el orden y el número de «Te falta hoy», «Lo que mandaste hace
// poco» con quién lo tiene ahora, y la regla de una novedad de nómina (sin montos). Casos dorados con los datos del demo
// (hoy, 10 de noviembre de 2026). Escritas antes que nucleo/mi-sede.ts.
import { describe, expect, it } from "vitest";
import {
  leerNovedad,
  porQueTieneError,
  queDiceLaCaja,
  loQueMande,
  numeroDeTeFalta,
  tareasDeMiSede,
  TIPOS_DE_NOVEDAD,
  tituloDeTeFalta,
  type ContextoMiSede,
  type FilaMande,
  type FilaTeFalta,
} from "./mi-sede";

const HOY = "2026-11-10";

const devuelto: FilaTeFalta = {
  tipo: "traspaso", objeto: "soporte", objeto_id: "s-gaseosas", sede_id: "s-circ", fecha: null, creado_en: "2026-11-10T13:55:00Z",
  detalle: { traspaso: "t-1", tipo: "devolver_a_la_sede", de: "p-natalia", de_nombre: "Natalia Restrepo", motivo: "valor_ilegible", nota: "" },
};
const conError: FilaTeFalta = { tipo: "archivo_con_error", objeto: "fuente", objeto_id: "f-ventas", sede_id: "s-circ", fecha: null, creado_en: "2026-11-01T12:00:00Z", detalle: { nombre: "ventas-circunvalar-31oct.csv", modulo: "conciliacion", periodo: "2026-10" } };
const caja = (fecha: string): FilaTeFalta => ({ tipo: "caja_sin_cuadrar", objeto: "dia", objeto_id: null, sede_id: "s-circ", fecha, creado_en: null, detalle: {} });
const compra: FilaTeFalta = { tipo: "compra_por_confirmar", objeto: "documento", objeto_id: "d-aseo", sede_id: "s-circ", fecha: "2026-10-30", creado_en: "2026-10-30T15:00:00Z", detalle: { tercero: "900100200", id_wo: "5501" } };
const pregunta: FilaTeFalta = {
  tipo: "pregunta", objeto: "documento", objeto_id: "d-tornillo", sede_id: null, fecha: null, creado_en: "2026-11-09T21:10:00Z",
  detalle: { comentario: "c-1", de: "p-natalia", de_nombre: "Natalia Restrepo", texto: "¿Este recibo es del candado de la bodega o de la bombilla del baño?" },
};
const novedadConPregunta: FilaTeFalta = { tipo: "novedad_con_pregunta", objeto: "novedad", objeto_id: "n-1", sede_id: "s-circ", fecha: "2026-11-06", creado_en: "2026-11-09T15:00:00Z", detalle: { pregunta: "¿La incapacidad es de 2 o de 3 días?", tipo: "incapacidad" } };

const DIAS_DE_LUZ = ["2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-08", "2026-11-09"];

const CONTEXTO: ContextoMiSede = {
  hoy: HOY,
  sede: "Circunvalar",
  compras: [{ documento: "d-aseo", proveedor: "Aseo Total S.A.S.", fecha: "2026-10-30", totalCentavos: "128400000" }],
  archivos: [],
  documentos: new Map([["d-tornillo", "Ferretería El Tornillo · $ 45.000"]]),
  reportaNovedades: true,
  // #75: los nombres ya no traen el rol; quién atiende a la sede (quien_atiende) dice el rol de quien devuelve.
  auxiliar: "Natalia Restrepo",
  contador: "Hernán Ospina",
};

describe("«Te falta hoy»: el orden de urgencia (DR-18)", () => {
  it("Luz Dary: lo devuelto primero; después la caja atrasada y el archivo con error; después lo de hoy; al final lo que tiene plazo", () => {
    const tareas = tareasDeMiSede([compra, novedadConPregunta, conError, ...DIAS_DE_LUZ.map(caja), devuelto], CONTEXTO);
    expect(tareas.map((t) => t.clave)).toEqual(["traspaso:t-1", "caja", "archivo:f-ventas", "novedad:n-1", "compra:d-aseo", "novedades"]);
    expect(tareas.map((t) => t.urgencia)).toEqual(["devuelto", "atrasado", "atrasado", "hoy", "hoy", "plazo"]);
  });

  it("el número cuenta lo de hoy y lo atrasado, no lo que tiene plazo (revision.md, fase 3, riesgo 6)", () => {
    const tareas = tareasDeMiSede([compra, novedadConPregunta, conError, ...DIAS_DE_LUZ.map(caja), devuelto], CONTEXTO);
    expect(numeroDeTeFalta(tareas)).toBe(5);
    expect(tituloDeTeFalta(5)).toBe("Te falta hoy");
  });

  it("lo devuelto dice quién lo devolvió, el motivo y qué hacer, en ámbar, con «Completarlo»", () => {
    const [t] = tareasDeMiSede([devuelto], CONTEXTO);
    expect(t?.titulo).toBe("Te devolvieron un recibo");
    expect(t?.porque).toBe("Natalia Restrepo, la auxiliar contable: «No se ve el valor en la foto». Escribe cuánto fue y a quién le pagaste, o sube otra foto donde se lea.");
    expect(t?.estado).toEqual({ tipo: "atencion", texto: "Te lo devolvieron" });
    expect(t?.boton).toEqual({ texto: "Completarlo", href: "/mi-sede/subir?devuelto=s-gaseosas" });
  });

  it("la nota de quien devolvió va después del motivo", () => {
    const [t] = tareasDeMiSede([{ ...devuelto, detalle: { ...devuelto.detalle, motivo: "otro", nota: "Es la factura de octubre, no de noviembre." } }], CONTEXTO);
    expect(t?.porque).toBe("Natalia Restrepo, la auxiliar contable: «Otro motivo». Es la factura de octubre, no de noviembre.");
  });

  it("los días sin cuadrar van en una sola fila; con más de cuatro, del primero al último; atrasado desde el primero", () => {
    const [t] = tareasDeMiSede(DIAS_DE_LUZ.map(caja), CONTEXTO);
    expect(t?.titulo).toBe("Cuadrar la caja de 13 días");
    expect(t?.porque).toBe("Del 28 de octubre al 9 de noviembre. Por esto Circunvalar lleva 12 días de atraso.");
    expect(t?.estado).toEqual({ tipo: "problema", texto: "Atrasado 12 días" });
    expect(t?.boton).toEqual({ texto: "Cuadrar", href: "/mi-sede/caja" });
    expect(t?.rojo).toBe(true);
  });

  it("cuatro días o menos se nombran uno por uno (la maqueta: «28, 29, 30 y 31 de octubre»)", () => {
    const [t] = tareasDeMiSede(["2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31"].map(caja), { ...CONTEXTO, hoy: "2026-11-01" });
    expect(t?.titulo).toBe("Cuadrar la caja de 4 días");
    expect(t?.porque).toBe("28, 29, 30 y 31 de octubre. Por esto Circunvalar lleva 3 días de atraso.");
  });

  it("solo la caja de ayer es de hoy, no atrasada: «Cuadrar la caja de ayer», con el día de la semana y «Plazo: hoy»", () => {
    const [t] = tareasDeMiSede([caja("2026-11-09")], CONTEXTO);
    expect(t?.titulo).toBe("Cuadrar la caja de ayer");
    expect(t?.porque).toBe("Lunes 9 de noviembre. Plazo: hoy.");
    expect(t?.estado).toEqual({ tipo: "revisar", texto: "Hoy" });
    expect(t?.urgencia).toBe("hoy");
    expect(t?.rojo).toBe(false);
  });

  it("el archivo con error es una tarea en rojo con lo que hay que hacer (issue #1)", () => {
    const [t] = tareasDeMiSede([conError], CONTEXTO);
    expect(t?.titulo).toBe("El archivo «ventas-circunvalar-31oct.csv» tiene un error");
    expect(t?.porque).toBe("No se pudo leer. Sácalo otra vez y cárgalo en Conciliación bancaria; lo que ya estaba bien no se pierde.");
    expect(t?.estado).toEqual({ tipo: "problema", texto: "Con error" });
    expect(t?.boton).toEqual({ texto: "Cargarlo otra vez", href: "/modulos/conciliacion?pestana=fuentes" });
    expect(t?.rojo).toBe(true);
  });

  it("nunca «No te falta nada» mientras haya un archivo con error (issue #1)", () => {
    const tareas = tareasDeMiSede([conError], { ...CONTEXTO, reportaNovedades: false });
    expect(numeroDeTeFalta(tareas)).toBe(1);
    expect(tituloDeTeFalta(numeroDeTeFalta(tareas))).toBe("Te falta hoy");
  });

  it("la compra por confirmar lleva sus dos botones: «Llegó todo» (en un toque) y «Llegó distinto»", () => {
    const [t] = tareasDeMiSede([compra], CONTEXTO);
    expect(t?.titulo).toBe("Confirmar lo que llegó de Aseo Total S.A.S.");
    expect(t?.porque).toBe("Compra del 30 de octubre, $ 1.284.000. Sin tu confirmación, la auxiliar no puede aprobarla.");
    expect(t?.estado).toEqual({ tipo: "revisar", texto: "Por confirmar" });
    expect(t?.llegoTodo).toEqual({ documento: "d-aseo", proveedor: "Aseo Total S.A.S." });
    expect(t?.boton.texto).toBe("Llegó todo");
    expect(t?.segundo).toEqual({ texto: "Llegó distinto", href: "/mi-sede/llego?documento=d-aseo" });
  });

  it("la pregunta dice quién la hizo, en qué documento y qué preguntó, con «Responder»", () => {
    const [t] = tareasDeMiSede([pregunta], CONTEXTO);
    expect(t?.titulo).toBe("Natalia te hizo una pregunta");
    expect(t?.porque).toBe("Ferretería El Tornillo · $ 45.000: «¿Este recibo es del candado de la bodega o de la bombilla del baño?»");
    expect(t?.estado).toEqual({ tipo: "revisar", texto: "Por responder" });
    expect(t?.boton).toEqual({ texto: "Responder", href: "/mi-sede/pregunta?documento=d-tornillo&comentario=c-1" });
  });

  it("la pregunta del contador por una novedad se responde en Novedades, sin el tipo de ausencia en el título", () => {
    const [t] = tareasDeMiSede([novedadConPregunta], CONTEXTO);
    expect(t?.titulo).toBe("El contador te preguntó por una novedad de nómina");
    expect(t?.porque).toBe("«¿La incapacidad es de 2 o de 3 días?»");
    expect(t?.boton).toEqual({ texto: "Responder", href: "/mi-sede/novedades#novedad-n-1" });
  });

  it("las novedades de nómina del mes tienen plazo el 25 y no cuentan", () => {
    const [t] = tareasDeMiSede([], CONTEXTO);
    expect(t?.clave).toBe("novedades");
    expect(t?.titulo).toBe("Novedades de nómina de noviembre");
    expect(t?.porque).toBe("Horas extra, incapacidades o ausencias de tu sede. Plazo: 25 de noviembre.");
    expect(t?.estado).toEqual({ tipo: "transito", texto: "Plazo 25 nov." });
    expect(t?.boton).toEqual({ texto: "Reportar", href: "/mi-sede/novedades" });
    expect(t?.cuenta).toBe(false);
  });

  it("pasado el 25, el plazo es el del mes siguiente", () => {
    const [t] = tareasDeMiSede([], { ...CONTEXTO, hoy: "2026-12-27" });
    expect(t?.titulo).toBe("Novedades de nómina de enero");
    expect(t?.estado.texto).toBe("Plazo 25 ene.");
  });

  it("Yuliana: una sola tarea que cuenta (la compra de hoy) y el número es 1", () => {
    const tareas = tareasDeMiSede([{ ...compra, sede_id: "s-centro", fecha: HOY }], { ...CONTEXTO, sede: "Centro" });
    expect(tareas.filter((t) => t.cuenta)).toHaveLength(1);
    expect(numeroDeTeFalta(tareas)).toBe(1);
  });

  it("sin nada que cuente: «No te falta nada hoy»", () => {
    expect(numeroDeTeFalta(tareasDeMiSede([], CONTEXTO))).toBe(0);
    expect(tituloDeTeFalta(0)).toBe("No te falta nada hoy");
  });

  it("un archivo esperado atrasado cuenta; uno que aún tiene plazo va al final y no cuenta", () => {
    const tareas = tareasDeMiSede([], {
      ...CONTEXTO,
      reportaNovedades: false,
      archivos: [
        { modulo: "inventarios", tipo: "conteo", nombre: "Conteo de inventario", corte: "2026-11-30", estado: "falta", diasDeAtraso: 0 },
        { modulo: "conciliacion", tipo: "extracto", nombre: "Extracto bancario", corte: "2026-11-05", estado: "atrasado", diasDeAtraso: 5 },
      ],
    });
    expect(tareas.map((t) => [t.titulo, t.urgencia, t.cuenta])).toEqual([
      ["Extracto bancario", "atrasado", true],
      ["Conteo de inventario", "plazo", false],
    ]);
    expect(tareas[0]?.estado).toEqual({ tipo: "problema", texto: "Atrasado 5 días" });
    expect(tareas[0]?.porque).toBe("Conciliación bancaria · venció el 5 de noviembre. Mientras falte, el mes de la sede no puede cerrar.");
    expect(tareas[1]?.estado).toEqual({ tipo: "transito", texto: "Plazo 30 nov." });
    expect(tareas[0]?.boton).toEqual({ texto: "Cargarlo", href: "/modulos/conciliacion?pestana=fuentes" });
    // R34: el conteo de inventario se hace en Mi sede, con las tres clases, no subiendo un archivo.
    expect(tareas[1]?.boton).toEqual({ texto: "Contar", href: "/mi-sede/conteo" });
    expect(tareas[1]?.porque).toBe("Inventarios · se cuenta hasta el 30 de noviembre: materia prima, aseo y empaques.");
  });
});

describe("«Lo que mandaste hace poco»: con quién lo tiene ahora (DR-21)", () => {
  const ctx = { hoy: HOY, auxiliar: "Natalia Restrepo", contador: "Hernán Ospina", proveedores: new Map([["5502", "Frutas del Quindío"]]) };
  const soporte = (estado: string, traspaso: FilaMande["traspaso"] = null, cuando = "2026-11-09T14:00:00Z"): FilaMande => ({ objeto: "soporte", objeto_id: `s-${estado}`, sede_id: "s", cuando, estado, detalle: { concepto: "Gaseosas para el turno de la noche" }, traspaso });

  it("un recibo por completar: «Lo tiene Natalia»", () => {
    const [m] = loQueMande([soporte("por_completar")], ctx);
    expect(m?.titulo).toBe("Gaseosas para el turno de la noche");
    expect(m?.cuando).toBe("9 nov.");
    expect(m?.estado).toEqual({ tipo: "revisar", texto: "Por revisar" });
    expect(m?.detalle).toBe("Lo tiene Natalia, la auxiliar contable");
  });

  it("un recibo devuelto: «Te lo devolvió Natalia», con el motivo", () => {
    const [m] = loQueMande([soporte("por_completar", { tipo: "devolver_a_la_sede", para: "p-luz", para_nombre: "Luz Dary Henao", para_rol: "colaborador", motivo: "valor_ilegible", de_nombre: "Natalia Restrepo" })], ctx);
    expect(m?.estado).toEqual({ tipo: "atencion", texto: "Te lo devolvió Natalia" });
    expect(m?.detalle).toBe("«No se ve el valor en la foto»");
  });

  it("lo que llegó distinto y la auxiliar pasó al contador: «Lo tiene Hernán»", () => {
    const [m] = loQueMande([{ objeto: "recibo", objeto_id: "r-1", sede_id: "s", cuando: "2026-11-10T12:40:00Z", estado: "distinto", detalle: { id_wo: 5502 }, traspaso: { tipo: "pasar_al_contador", para: "p-hernan", para_nombre: "Hernán Ospina", para_rol: "contador", motivo: null } }], ctx);
    expect(m?.titulo).toBe("Lo que llegó de Frutas del Quindío");
    expect(m?.cuando).toBe("hoy");
    expect(m?.estado).toEqual({ tipo: "atencion", texto: "Llegó distinto" });
    expect(m?.detalle).toBe("Lo tiene Hernán");
  });

  it("un archivo con error lo dice en rojo; uno procesado, «Recibido»", () => {
    const filas: FilaMande[] = [
      { objeto: "fuente", objeto_id: "f-1", sede_id: "s", cuando: "2026-11-01T12:00:00Z", estado: "con_error", detalle: { nombre: "ventas.csv", modulo: "conciliacion" }, traspaso: null },
      { objeto: "fuente", objeto_id: "f-2", sede_id: "s", cuando: "2026-10-31T12:00:00Z", estado: "procesada", detalle: { nombre: "conteo.csv", modulo: "inventarios" }, traspaso: null },
    ];
    const [error, bien] = loQueMande(filas, ctx);
    expect(error?.estado).toEqual({ tipo: "problema", texto: "Con error" });
    expect(error?.detalle).toBe("Hay que cargarlo otra vez");
    expect(bien?.estado).toEqual({ tipo: "bien", texto: "Recibido" });
  });

  it("las cajas contadas van en una sola línea, del primer al último día", () => {
    const cajas: FilaMande[] = ["2026-11-01", "2026-11-02", "2026-11-03"].map((f, i) => ({ objeto: "caja", objeto_id: `a-${i}`, sede_id: "s", cuando: `${f}T23:00:00Z`, estado: "cuadrada", detalle: { fecha: f }, traspaso: null }));
    const lista = loQueMande(cajas, ctx);
    expect(lista).toHaveLength(1);
    expect(lista[0]?.titulo).toBe("Caja del 1 al 3 de noviembre");
    expect(lista[0]?.estado).toEqual({ tipo: "bien", texto: "Contada" });
    expect(lista[0]?.detalle).toBe("3 días");
  });

  // R17, revisión: sin el tipo (una incapacidad es un dato de salud y la portada se ve de lejos); el tipo, en Novedades.
  it("una novedad reportada: «Lo tiene Hernán»; sin el nombre del empleado ni el tipo", () => {
    const [m] = loQueMande([{ objeto: "novedad", objeto_id: "n-1", sede_id: "s", cuando: "2026-11-10T13:00:00Z", estado: "reportada", detalle: { tipo: "horas_extra", fecha: "2026-11-07" }, traspaso: null }], ctx);
    expect(m?.titulo).toBe("Novedad de nómina del 7 de noviembre");
    expect(m?.estado).toEqual({ tipo: "transito", texto: "Enviada" });
    expect(m?.detalle).toBe("Lo tiene Hernán, el contador");
  });

  it("lo más reciente primero", () => {
    const lista = loQueMande([soporte("por_completar", null, "2026-11-08T14:00:00Z"), soporte("por_decidir", null, "2026-11-09T14:00:00Z")], ctx);
    expect(lista.map((m) => m.clave)).toEqual(["soporte:s-por_decidir", "soporte:s-por_completar"]);
  });
});

describe("una novedad de nómina: qué pasó y cuánto, sin montos (D87)", () => {
  it("los tipos y su unidad: horas para extra y recargos; días para lo demás", () => {
    expect(TIPOS_DE_NOVEDAD.map((t) => [t.clave, t.unidad])).toEqual([
      ["horas_extra", "horas"],
      ["recargo_nocturno", "horas"],
      ["recargo_dominical", "horas"],
      ["incapacidad", "dias"],
      ["ausencia", "dias"],
      ["vacaciones", "dias"],
    ]);
  });

  it("las horas se guardan en minutos: «3» son 180; «2,5» son 150", () => {
    // R37: la novedad de horas lleva la jornada (antes no la tenía; por eso esta línea cambió).
    expect(leerNovedad({ empleado: "1053", tipo: "horas_extra", fecha: "2026-11-07", cuanto: "3", jornada: "diurna", hoy: HOY })).toEqual({ ok: true, empleado: "1053", tipo: "horas_extra", fecha: "2026-11-07", minutos: 180, dias: null, jornada: "diurna" });
    expect(leerNovedad({ empleado: "1053", tipo: "recargo_nocturno", fecha: "2026-11-07", cuanto: "2,5", hoy: HOY })).toMatchObject({ ok: true, minutos: 150 });
  });

  it("R37: «¿De día o de noche?» en las horas extra y el recargo dominical; el recargo nocturno es de noche; los días no la llevan", () => {
    expect(leerNovedad({ empleado: "1053", tipo: "horas_extra", fecha: "2026-11-02", cuanto: "3", jornada: "nocturna", hoy: HOY })).toMatchObject({ ok: true, jornada: "nocturna" });
    expect(leerNovedad({ empleado: "1053", tipo: "horas_extra", fecha: "2026-11-02", cuanto: "3", hoy: HOY })).toEqual({ ok: false, mensaje: "Di si las horas fueron de día o de noche." });
    expect(leerNovedad({ empleado: "1053", tipo: "recargo_dominical", fecha: "2026-11-08", cuanto: "8", jornada: "", hoy: HOY })).toEqual({ ok: false, mensaje: "Di si las horas fueron de día o de noche." });
    expect(leerNovedad({ empleado: "1053", tipo: "recargo_nocturno", fecha: "2026-11-07", cuanto: "2", jornada: "diurna", hoy: HOY })).toMatchObject({ ok: true, jornada: "nocturna" });
    expect(leerNovedad({ empleado: "1053", tipo: "ausencia", fecha: "2026-11-07", cuanto: "1", jornada: "nocturna", hoy: HOY })).toMatchObject({ ok: true, jornada: null });
    expect(leerNovedad({ empleado: "1053", tipo: "horas_extra", fecha: "2026-11-07", cuanto: "1", jornada: "madrugada", hoy: HOY })).toMatchObject({ ok: false });
  });

  it("los días van como días", () => {
    expect(leerNovedad({ empleado: "1053", tipo: "incapacidad", fecha: "2026-11-06", cuanto: "2", hoy: HOY })).toMatchObject({ ok: true, minutos: null, dias: 2 });
  });

  it("rechaza un monto en pesos, cero, un tipo que no existe, una fecha futura o sin empleado", () => {
    expect(leerNovedad({ empleado: "1053", tipo: "horas_extra", fecha: "2026-11-07", cuanto: "$ 45.000", hoy: HOY })).toEqual({ ok: false, mensaje: "Escribe cuántas horas, con un número; por ejemplo 3 o 2,5." });
    expect(leerNovedad({ empleado: "1053", tipo: "horas_extra", fecha: "2026-11-07", cuanto: "0", hoy: HOY })).toMatchObject({ ok: false });
    expect(leerNovedad({ empleado: "1053", tipo: "bonificacion", fecha: "2026-11-07", cuanto: "1", hoy: HOY })).toEqual({ ok: false, mensaje: "Elige qué pasó." });
    expect(leerNovedad({ empleado: "1053", tipo: "ausencia", fecha: "2026-11-12", cuanto: "1", hoy: HOY })).toEqual({ ok: false, mensaje: "La fecha no puede ser después de hoy." });
    expect(leerNovedad({ empleado: "", tipo: "ausencia", fecha: "2026-11-07", cuanto: "1", hoy: HOY })).toEqual({ ok: false, mensaje: "Elige a quién le pasó." });
    expect(leerNovedad({ empleado: "1053", tipo: "incapacidad", fecha: "2026-11-07", cuanto: "1000", hoy: HOY })).toEqual({ ok: false, mensaje: "Escribe cuántos días, con un número; por ejemplo 1 o 2." });
  });
});

// R20 (DR-21): lo que confirmó que llegó y se lo devolvieron se confirma otra vez desde Mi sede (recibo_registrar
// reemplaza el anterior y la 106 cierra el traspaso); lo que dijo el contador lleva su nombre, no «la auxiliar».
describe("R20 · lo devuelto a la sede", () => {
  it("un recibo del bien devuelto lleva a confirmarlo otra vez", () => {
    const [t] = tareasDeMiSede([{ ...devuelto, objeto: "recibo", objeto_id: "rec-1", detalle: { ...devuelto.detalle, motivo: "cantidad_distinta" } }], CONTEXTO);
    expect(t?.boton).toEqual({ texto: "Confirmarlo otra vez", href: "/mi-sede/llego?recibo=rec-1" });
  });
  it("devuelto por el contador: dice su nombre y su rol", () => {
    const [t] = tareasDeMiSede([{ ...devuelto, detalle: { ...devuelto.detalle, de_nombre: "Hernán Ospina" } }], CONTEXTO);
    expect(t?.porque).toMatch(/^Hernán Ospina, el contador:/);
  });
  // #75: el rol sale de quién atiende a la sede, no del nombre. Sin saber quién atiende, solo el nombre (no se inventa);
  // un nombre de una base sembrada antes de #75, con el rol entre paréntesis, sigue diciéndolo una sola vez.
  it("sin saber quién atiende, solo el nombre; con el rol entre paréntesis (base vieja), el rol una vez", () => {
    const sinQuien: ContextoMiSede = { hoy: CONTEXTO.hoy, sede: CONTEXTO.sede, compras: CONTEXTO.compras, archivos: CONTEXTO.archivos, documentos: CONTEXTO.documentos, reportaNovedades: true };
    const [solo] = tareasDeMiSede([devuelto], sinQuien);
    expect(solo?.porque).toMatch(/^Natalia Restrepo: «/);
    const [viejo] = tareasDeMiSede([{ ...devuelto, detalle: { ...devuelto.detalle, de_nombre: "Hernán Ospina (contador)" } }], sinQuien);
    expect(viejo?.porque).toMatch(/^Hernán Ospina, el contador: «/);
  });
});

describe("R20 · lo que mandaste, devuelto", () => {
  it("lo que llegó, devuelto por el contador, dice su proveedor y quién lo devolvió", () => {
    const ctxM = { hoy: "2026-11-10", auxiliar: "Natalia Restrepo", contador: "Hernán Ospina", proveedores: new Map([["5502", "Frutas del Quindío"]]) };
    const [m] = loQueMande([{ objeto: "recibo", objeto_id: "r-1", sede_id: "s", cuando: "2026-11-10T12:40:00Z", estado: "distinto", detalle: { id_wo: 5502 }, traspaso: { tipo: "devolver_a_la_sede", de: "p-h", de_nombre: "Hernán Ospina", para: "p-b", para_nombre: "Brayan", para_rol: "colaborador", motivo: "cantidad_distinta" } }], ctxM as never);
    expect(m?.titulo).toBe("Lo que llegó de Frutas del Quindío");
    expect(m?.estado.texto).toBe("Te lo devolvió Hernán");
  });
});

// Encargo del 25/11/2026, los dos huecos de R17 (estado, R17, puntos 2 y 8) y D95 (Alejo, 24/11, opción B).
describe("R17 · «Completar N soportes» (la maqueta de Brayan)", () => {
  const porCompletar = (id: string, fecha: string): FilaTeFalta => ({ tipo: "soporte_por_completar", objeto: "soporte", objeto_id: id, sede_id: "s-cable", fecha, creado_en: `${fecha}T15:00:00Z`, detalle: { concepto: "" } });

  it("los soportes que subió sin a quién ni cuánto van en una fila, con «Completar» al más viejo", () => {
    const tareas = tareasDeMiSede([porCompletar("s-2", "2026-11-08"), porCompletar("s-1", "2026-11-08"), pregunta], { ...CONTEXTO, sede: "Cable" });
    const t = tareas.find((x) => x.clave === "soportes");
    expect(t?.titulo).toBe("Completar 2 soportes");
    expect(t?.porque).toBe("Subiste las fotos el 8 de noviembre; falta a quién le pagaste y cuánto.");
    expect(t?.estado).toEqual({ tipo: "revisar", texto: "Por completar" });
    expect(t?.boton).toEqual({ texto: "Completar", href: "/mi-sede/subir?completar=s-2" });
    expect(t?.urgencia).toBe("hoy");
    expect(t?.cuenta).toBe(true);
    // La maqueta: la pregunta, después los soportes.
    expect(tareas.map((x) => x.clave).slice(0, 2)).toEqual(["pregunta:c-1", "soportes"]);
  });

  it("uno solo, en singular; de varios días, del primero al último", () => {
    expect(tareasDeMiSede([porCompletar("s-1", "2026-11-08")], CONTEXTO)[0]?.titulo).toBe("Completar 1 soporte");
    expect(tareasDeMiSede([porCompletar("s-1", "2026-11-08")], CONTEXTO)[0]?.porque).toBe("Subiste la foto el 8 de noviembre; falta a quién le pagaste y cuánto.");
    expect(tareasDeMiSede([porCompletar("s-1", "2026-11-06"), porCompletar("s-2", "2026-11-08")], CONTEXTO)[0]?.porque).toBe("Subiste las fotos del 6 al 8 de noviembre; falta a quién le pagaste y cuánto.");
  });
});

describe("R17 · el archivo con error dice cuál fue el error (issue #1)", () => {
  it("en «Te falta hoy», la razón va primero", () => {
    const [t] = tareasDeMiSede([{ ...conError, detalle: { ...conError.detalle, razon: "Le falta la columna «forma de pago»", motivo: "fuente_ilegible" } }], CONTEXTO);
    expect(t?.porque).toBe("Le falta la columna «forma de pago». Sácalo otra vez y cárgalo en Conciliación bancaria; lo que ya estaba bien no se pierde.");
  });

  it("sin razón, el nombre del motivo; sin motivo, «No se pudo leer»", () => {
    const [conMotivo] = tareasDeMiSede([{ ...conError, detalle: { ...conError.detalle, motivo: "proveedor_nuevo" } }], CONTEXTO);
    expect(conMotivo?.porque).toMatch(/^Proveedor nuevo\. Sácalo otra vez/);
    const [sinNada] = tareasDeMiSede([conError], CONTEXTO);
    expect(sinNada?.porque).toMatch(/^No se pudo leer\. Sácalo otra vez/);
  });

  it("en lo que mandó y en «Lo que cargaste», la razón en vez de «Hay que cargarlo otra vez»", () => {
    const [m] = loQueMande([{ objeto: "fuente", objeto_id: "f-1", sede_id: "s", cuando: "2026-11-01T12:00:00Z", estado: "con_error", detalle: { nombre: "ventas.csv", modulo: "conciliacion", razon: "Le falta la columna «forma de pago»" }, traspaso: null }], { hoy: HOY });
    expect(m?.detalle).toBe("Le falta la columna «forma de pago». Hay que cargarlo otra vez");
    expect(porQueTieneError({ razon: " ", motivo: "" })).toBe("No se pudo leer");
  });
});

describe("D95 · la caja dice cuánto falta o cuánto sobra", () => {
  const dia = (contado: string, diferencia: string, estado: "cuadrada" | "con_diferencia", otraVez = false) => ({ fecha: "2026-11-09", contadoCentavos: contado, diferenciaCentavos: diferencia, estado, despuesDeVerLaDiferencia: otraVez });

  it("falta: «Contaste $ 1.203.400: faltan $ 12.000.», lo revisa la auxiliar y se puede contar otra vez", () => {
    const r = queDiceLaCaja(dia("120340000", "-1200000", "con_diferencia"), { auxiliar: "Natalia Restrepo" });
    expect(r).toEqual({
      tipo: "atencion",
      titulo: "Contaste $ 1.203.400: faltan $ 12.000.",
      texto: "Queda anotado y lo revisa Natalia, la auxiliar. No tienes que hacer nada más, salvo que encuentres el dinero.",
      contarOtraVez: true,
    });
  });

  it("sobra: «sobran», con lo mismo para la auxiliar", () => {
    const r = queDiceLaCaja(dia("121740000", "200000", "con_diferencia"), {});
    expect(r.titulo).toBe("Contaste $ 1.217.400: sobran $ 2.000.");
    expect(r.texto).toBe("Queda anotado y lo revisa la auxiliar. No tienes que hacer nada más, salvo que encuentres una venta sin registrar.");
  });

  it("cuadra (o queda dentro de la tolerancia): «cuadra», sin contar otra vez", () => {
    expect(queDiceLaCaja(dia("121540000", "0", "cuadrada"), {})).toEqual({ tipo: "bien", titulo: "Contaste $ 1.215.400: cuadra.", texto: "", contarOtraVez: false });
  });

  it("el segundo conteo dice que la auxiliar ve los dos", () => {
    const r = queDiceLaCaja(dia("121540000", "0", "cuadrada", true), { auxiliar: "Natalia Restrepo" });
    expect(r.texto).toBe("Lo contaste otra vez después de ver la diferencia: Natalia ve los dos conteos.");
  });
});
