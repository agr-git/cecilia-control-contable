// R18 · «Tu día» de la auxiliar contable (tasks/r18-tu-dia-de-la-auxiliar.md; DR-19; la maqueta aprobada,
// maquetas/rebuild/rediseno-cuatro-roles.html, «Tu día»): el estado de cada uno de los cinco pasos a partir de los
// hechos de `tu_dia()` y de la bitácora de hoy, y «Por qué tiene estos valores» de un documento. Casos dorados con los
// datos del demo (hoy, 10 de noviembre de 2026). Escritas antes que nucleo/tu-dia.ts.
import { describe, expect, it } from "vitest";
import { cuantosVanPorEnviar, datosDeArriba, horaCorta, pasoAbierto, pasosDelDia, porQueTieneEstosValores, veredictoDeLasSedes, type HechosDelDia, type RenglonDeArriba } from "./tu-dia";

const VACIO: HechosDelDia = {
  leer: { worldOffice: null, buzon: null, buzonTrajoNuevos: false, buzonSola: null },
  coinciden: 0,
  distintas: 0,
  deLasSedes: { soportes: 0, recibosDistintos: 0, paraMi: 0 },
  enviar: { porEnviar: 0, devueltos: 0, usados: 0, limite: 100 },
  hoy: { aprobo: null, envio: null },
};

// 7:02 a. m. y 8:40 a. m. en Bogotá (UTC−5).
const LEYO = "2026-11-10T12:02:00Z";
const APROBO = "2026-11-10T13:40:00Z";

describe("la hora corta, en Bogotá", () => {
  it("«7:02 a. m.» y «3:15 p. m.»", () => {
    expect(horaCorta(LEYO)).toBe("7:02 a. m.");
    expect(horaCorta("2026-11-10T20:15:00Z")).toBe("3:15 p. m.");
  });
});

describe("los cinco pasos de «Tu día»", () => {
  it("siempre son cinco, en orden, cada uno con su enlace", () => {
    const { pasos } = pasosDelDia(VACIO);
    expect(pasos.map((p) => p.titulo)).toEqual(["Leer lo nuevo", "Aprobar lo que coincide", "Revisar lo distinto", "Lo que mandan las sedes", "Enviar a World Office"]);
    // Revisión de R18 (impeccable critique): el paso 2 lleva directo a «Coinciden con su regla», como su botón.
    expect(pasos.map((p) => p.href)).toEqual(["/modulos/compras", "/bandeja#coinciden", "/bandeja", "/de-las-sedes", "/salida"]);
    expect(pasos.map((p) => p.n)).toEqual([1, 2, 3, 4, 5]);
  });

  it("vacío (nadie ha leído hoy): el paso actual es el 1 y el 5 dice cuántos quedan", () => {
    const { pasos, actual } = pasosDelDia(VACIO);
    expect(actual).toBe(1);
    expect(pasos[0]).toMatchObject({ estado: "ahora", detalle: "De World Office y del buzón" });
    expect(pasos[1]).toMatchObject({ estado: "nada", detalle: "Nada que coincida" });
    expect(pasos[2]).toMatchObject({ estado: "nada", detalle: "Nada distinto" });
    expect(pasos[3]).toMatchObject({ estado: "nada", detalle: "Nada de las sedes" });
    expect(pasos[4]).toMatchObject({ estado: "nada", detalle: "Nada por enviar · quedan 100 de 100" });
  });

  it("a medias (la maqueta): leyó a las 7:02, aprobó a las 8:40, quedan 6 distintas, 2 soportes y nada por enviar", () => {
    const { pasos, actual } = pasosDelDia({
      ...VACIO,
      leer: { worldOffice: LEYO, buzon: LEYO, buzonTrajoNuevos: true, buzonSola: null },
      distintas: 6,
      deLasSedes: { soportes: 2, recibosDistintos: 0, paraMi: 0 },
      enviar: { porEnviar: 0, devueltos: 0, usados: 54, limite: 100 },
      hoy: { aprobo: APROBO, envio: null },
    });
    expect(actual).toBe(3);
    expect(pasos[0]).toMatchObject({ estado: "hecho", detalle: "Hecho a las 7:02 a. m." });
    expect(pasos[1]).toMatchObject({ estado: "hecho", detalle: "Aprobaste a las 8:40 a. m." });
    expect(pasos[2]).toMatchObject({ estado: "ahora", detalle: "6 en la bandeja" });
    expect(pasos[3]).toMatchObject({ estado: "pendiente", detalle: "2 soportes" });
    expect(pasos[4]).toMatchObject({ estado: "nada", detalle: "Nada por enviar · quedan 46 de 100" });
  });

  it("lo que coincide y no se ha aprobado es el paso 2, aunque ya haya aprobado algo hoy", () => {
    const { pasos, actual } = pasosDelDia({ ...VACIO, leer: { ...VACIO.leer, worldOffice: LEYO }, coinciden: 7, distintas: 1, hoy: { aprobo: APROBO, envio: null } });
    expect(actual).toBe(2);
    expect(pasos[1]).toMatchObject({ estado: "ahora", detalle: "7 coinciden con su regla" });
    expect(pasos[2]).toMatchObject({ estado: "pendiente", detalle: "1 en la bandeja" });
  });

  it("de las sedes cuenta los soportes, lo que llegó distinto y lo que le devolvió el contador", () => {
    const { pasos } = pasosDelDia({ ...VACIO, deLasSedes: { soportes: 1, recibosDistintos: 1, paraMi: 1 } });
    expect(pasos[3]?.detalle).toBe("1 soporte, 1 recibido distinto y 1 que te devolvió el contador");
  });

  it("aprobado y sin enviar: el paso 5 dice cuántos esperan y el cupo", () => {
    const { pasos, actual } = pasosDelDia({ ...VACIO, leer: { ...VACIO.leer, worldOffice: LEYO }, enviar: { porEnviar: 7, devueltos: 0, usados: 54, limite: 100 }, hoy: { aprobo: APROBO, envio: null } });
    expect(actual).toBe(5);
    expect(pasos[4]).toMatchObject({ estado: "ahora", detalle: "7 por enviar · quedan 46 de 100" });
  });

  it("lo devuelto por World Office también es del paso 5", () => {
    const { pasos } = pasosDelDia({ ...VACIO, leer: { ...VACIO.leer, worldOffice: LEYO }, enviar: { porEnviar: 0, devueltos: 1, usados: 54, limite: 100 } });
    expect(pasos[4]).toMatchObject({ estado: "ahora", detalle: "1 devuelto por World Office · quedan 46 de 100" });
  });

  it("el cupo nunca dice un número negativo", () => {
    const { pasos } = pasosDelDia({ ...VACIO, enviar: { porEnviar: 2, devueltos: 0, usados: 103, limite: 100 } });
    expect(pasos[4]?.detalle).toBe("2 por enviar · quedan 0 de 100");
  });

  it("todo hecho: no hay paso actual y cada hecho lleva su hora", () => {
    const { pasos, actual } = pasosDelDia({
      ...VACIO,
      leer: { worldOffice: LEYO, buzon: LEYO, buzonTrajoNuevos: false, buzonSola: null },
      enviar: { porEnviar: 0, devueltos: 0, usados: 61, limite: 100 },
      hoy: { aprobo: APROBO, envio: "2026-11-10T15:05:00Z" },
    });
    expect(actual).toBeNull();
    expect(pasos.map((p) => p.estado)).toEqual(["hecho", "hecho", "hecho", "nada", "hecho"]);
    expect(pasos[2]?.detalle).toBe("Aprobaste a las 8:40 a. m.");
    expect(pasos[4]?.detalle).toBe("Enviaste a las 10:05 a. m. · quedan 39 de 100");
  });

  it("algo nuevo después [S]: si el buzón trajo correos después de leer World Office, el paso 1 se desmarca", () => {
    const { pasos, actual } = pasosDelDia({ ...VACIO, leer: { worldOffice: LEYO, buzon: "2026-11-10T16:30:00Z", buzonTrajoNuevos: true, buzonSola: null }, hoy: { aprobo: APROBO, envio: null } });
    expect(actual).toBe(1);
    expect(pasos[0]).toMatchObject({ estado: "ahora", detalle: "Llegó algo nuevo al buzón a las 11:30 a. m." });
  });

  it("un buzón leído después que no trajo nada no desmarca el paso 1", () => {
    const { pasos } = pasosDelDia({ ...VACIO, leer: { worldOffice: LEYO, buzon: "2026-11-10T16:30:00Z", buzonTrajoNuevos: false, buzonSola: null } });
    expect(pasos[0]?.estado).toBe("hecho");
  });

  it("solo hay un paso «ahora»: el primero que no está hecho", () => {
    const { pasos } = pasosDelDia({ ...VACIO, coinciden: 3, distintas: 2, deLasSedes: { soportes: 1, recibosDistintos: 0, paraMi: 0 }, enviar: { porEnviar: 1, devueltos: 0, usados: 0, limite: 100 } });
    expect(pasos.filter((p) => p.estado === "ahora")).toHaveLength(1);
    expect(pasos.map((p) => p.estado)).toEqual(["ahora", "pendiente", "pendiente", "pendiente", "pendiente"]);
  });
});

describe("Por qué tiene estos valores", () => {
  const compra = [
    { campo: "Sede", valor: "Cable", origen: "regla", detalle: "Regla de la sede: bodega 02" },
    { campo: "Centro de costo", valor: "CC-02", origen: "regla", detalle: "El de la sede Cable" },
    { campo: "Proveedor", valor: "Frutas del Quindío", origen: "world_office", detalle: "" },
    { campo: "Causada por World Office", valor: "Compra 5502", origen: "world_office", detalle: "" },
    { campo: "Cuenta", valor: "613520", origen: "regla", detalle: "Regla de compras: proveedor 800200300" },
    { campo: "Total", valor: "$ 486.300", origen: "calculo", detalle: "Suma de los renglones más IVA, igual al total que declara World Office" },
  ];

  it("cuenta, sede y centro de costo, y total, cada uno con su origen", () => {
    expect(porQueTieneEstosValores(compra)).toEqual([
      { que: "Cuenta", valor: "613520", origen: "De una regla", detalle: "Regla de compras: proveedor 800200300", sugerido: false },
      { que: "Sede y centro de costo", valor: "Cable · CC-02", origen: "De una regla", detalle: "Regla de la sede: bodega 02", sugerido: false },
      { que: "Total", valor: "$ 486.300", origen: "Calculado", detalle: "Suma de los renglones más IVA, igual al total que declara World Office", sugerido: false },
    ]);
  });

  it("la cuenta sugerida va marcada como sugerida, con su origen", () => {
    const sugerida = [...compra.filter((c) => c.campo !== "Cuenta"), { campo: "Cuenta sugerida", valor: "513595 y centro de costo CC-02 para «Candado»", origen: "historial", detalle: "Del historial de lo aprobado, confianza media" }];
    expect(porQueTieneEstosValores(sugerida)[0]).toEqual({ que: "Cuenta", valor: "513595 y centro de costo CC-02 para «Candado»", origen: "Sugerido: del historial aprobado", detalle: "Del historial de lo aprobado, confianza media", sugerido: true });
  });

  it("lo que sugirió el modelo no se dice dos veces: «Sugerido por el modelo de lenguaje»", () => {
    const delModelo = [{ campo: "Cuenta sugerida", valor: "513595", origen: "sugerencia", detalle: "" }];
    expect(porQueTieneEstosValores(delModelo)[0]).toMatchObject({ origen: "Sugerido por el modelo de lenguaje", sugerido: true });
  });

  it("una compra causada por World Office sin regla de cuenta toma la cuenta del producto en World Office [S]", () => {
    const sinRegla = compra.filter((c) => c.campo !== "Cuenta");
    expect(porQueTieneEstosValores(sinRegla)[0]).toMatchObject({ que: "Cuenta", valor: "La del producto en World Office", origen: "De World Office" });
  });

  // #43 (QA de T3): las notas de egresos y conciliación no guardan un campo «Total»; el documento sí tiene su total.
  it("sin «Total» en la explicación, el total del documento, que cuadra", () => {
    const cruce = [{ campo: "Sede", valor: "Cable", origen: "sede", detalle: "" }];
    expect(porQueTieneEstosValores(cruce, "$ 619.160")[2]).toEqual({
      que: "Total", valor: "$ 619.160", origen: "Calculado", detalle: "La suma de sus débitos, igual a la de sus créditos: la base no guarda un documento descuadrado", sugerido: false,
    });
    expect(porQueTieneEstosValores(compra, "$ 1")[2]).toMatchObject({ valor: "$ 486.300" });
  });

  it("lo que falta se dice, no se inventa", () => {
    expect(porQueTieneEstosValores([])).toEqual([
      { que: "Cuenta", valor: "Sin dato", origen: "No lo dice el documento", detalle: "", sugerido: false },
      { que: "Sede y centro de costo", valor: "Sin dato", origen: "No lo dice el documento", detalle: "", sugerido: false },
      { que: "Total", valor: "Sin dato", origen: "No lo dice el documento", detalle: "", sugerido: false },
    ]);
  });

  it("sin «Total», un datáfono usa el neto y un ICA el del mes", () => {
    expect(porQueTieneEstosValores([{ campo: "Neto", valor: "$ 1.000", origen: "calculo", detalle: "" }])[2]).toMatchObject({ valor: "$ 1.000", origen: "Calculado" });
    expect(porQueTieneEstosValores([{ campo: "ICA del mes", valor: "$ 2.000", origen: "calculo", detalle: "" }])[2]).toMatchObject({ valor: "$ 2.000" });
  });
});

// R21: el paso 5 cuenta lo que va a salir hacia World Office. Una compra que World Office ya causó y se aprobó sin
// corrección queda revisada y no sale (la acción de aprobar lo dice así); mientras corren los 5 s de «Deshacer»
// sigue aprobada, y antes el paso 5 la contaba como «por enviar».
describe("cuántos van por enviar (R21)", () => {
  it("no cuenta las compras de World Office sin corrección; sí su corrección y todo lo demás", () => {
    expect(cuantosVanPorEnviar([
      { llave_origen: "wo:101", explicacion: { datos: { correccion: "no" } } },
      { llave_origen: "wo:102", explicacion: null },
      { llave_origen: "wo:103", explicacion: { datos: { correccion: "si" } } },
      { llave_origen: "soporte:abc", explicacion: null },
      { llave_origen: "nomina:2026-10:cable", explicacion: { datos: {} } },
    ])).toBe(3);
    expect(cuantosVanPorEnviar([])).toBe(0);
  });
});

// R41.5: si el buzón se leyó solo hoy, el paso no le pide a la auxiliar leerlo otra vez.
describe("el buzón leído solo (R41.5)", () => {
  const SOLA = "2026-11-10T11:00:00Z"; // 6:00 a. m. en Bogotá
  it("sin World Office leído hoy: el paso dice que el buzón ya se leyó solo y que falta World Office", () => {
    const { pasos, actual } = pasosDelDia({ ...VACIO, leer: { worldOffice: null, buzon: SOLA, buzonTrajoNuevos: false, buzonSola: SOLA } });
    expect(actual).toBe(1);
    expect(pasos[0]?.detalle).toBe("Buzón: hecho a las 6:00 a. m. (sola). Falta World Office");
  });
  it("con World Office leído: hecho, y el buzón dice «(sola)»", () => {
    const { pasos } = pasosDelDia({ ...VACIO, leer: { worldOffice: LEYO, buzon: SOLA, buzonTrajoNuevos: false, buzonSola: SOLA } });
    expect(pasos[0]).toMatchObject({ estado: "hecho", detalle: "Hecho a las 7:02 a. m. · buzón a las 6:00 a. m. (sola)" });
  });
});

// R53 · Documento limpio (tasks/r53-limpieza-documento.md): la tarjeta de cuatro datos (cuenta, centro de costo, sede y
// total), cada uno con su origen, a partir de «Por qué tiene estos valores» y de los renglones. «Cambiar» corrige los
// renglones de la cuenta: los que no toman su cuenta de un parámetro (IVA, proveedor, retención). D171 [S], opción A:
// con más de una cuenta, la tarjeta dice «n cuentas» y «Cambiar» abre cada renglón.
describe("Los cuatro datos de arriba del documento", () => {
  const nombres: Record<string, string> = { "613520": "Frutas y verduras", "513595": "Otros", "514525": "Elementos de aseo" };
  const nombreDeCuenta = (c: string): string => nombres[c] ?? "";
  const compra = [
    { campo: "Sede", valor: "Cable", origen: "regla", detalle: "Regla de la sede: bodega 02" },
    { campo: "Centro de costo", valor: "CC-02", origen: "regla", detalle: "El de la sede Cable" },
    { campo: "Causada por World Office", valor: "Compra 5502", origen: "world_office", detalle: "" },
    { campo: "Cuenta", valor: "613520", origen: "regla", detalle: "Regla de compras: proveedor 800200300" },
    { campo: "Total", valor: "$ 486.300", origen: "calculo", detalle: "Suma de los renglones más IVA" },
  ];
  const renglon = (id: string, cuenta: string, origen: string, centro = "CC-02", origenAntes = ""): RenglonDeArriba => ({ id, orden: Number(id.slice(1)), cuenta, centro, descripcion: `Renglón ${id}`, origen, origenAntes });
  const lineasDeCompra = [renglon("l1", "613520", "regla"), renglon("l2", "240810", "parametro"), renglon("l3", "220505", "parametro")];

  it("una compra con regla: la cuenta del renglón con su nombre, el centro, la sede y el total, cada uno con su origen", () => {
    const d = datosDeArriba({ campos: compra, correcciones: [], sede: "Cable", lineas: lineasDeCompra, nombreDeCuenta });
    expect(d.datos.map((x) => [x.que, x.valor, x.origen])).toEqual([
      ["Cuenta", "613520 · Frutas y verduras", "De una regla"],
      ["Centro de costo", "CC-02", "De una regla"],
      ["Sede", "Cable", "De una regla"],
      ["Total", "$ 486.300", "Calculado"],
    ]);
    expect(d.datos.every((x) => !x.sugerido)).toBe(true);
    // «Cambiar» toca solo el renglón de la cuenta: el IVA y el proveedor salen de los parámetros.
    expect(d.renglones.map((r) => r.id)).toEqual(["l1"]);
    expect(d.cuentas).toBe(1);
  });

  it("con sugerencia: la cuenta va marcada como sugerida, con el origen de hoy", () => {
    const sugerida = [...compra.filter((c) => c.campo !== "Cuenta"), { campo: "Cuenta sugerida", valor: "513595 y centro de costo CC-02 para «Candado»", origen: "historial", detalle: "Del historial de lo aprobado, confianza media" }];
    const d = datosDeArriba({ campos: sugerida, correcciones: [], sede: "Cable", lineas: [renglon("l1", "513595", "historial"), ...lineasDeCompra.slice(1)], nombreDeCuenta });
    expect(d.datos[0]).toMatchObject({ que: "Cuenta", valor: "513595 · Otros", origen: "Sugerido: del historial aprobado", sugerido: true });
    const delModelo = datosDeArriba({ campos: [{ campo: "Cuenta sugerida", valor: "514525", origen: "sugerencia", detalle: "" }], correcciones: [], sede: "Cable", lineas: [renglon("l1", "514525", "sugerencia")], nombreDeCuenta });
    expect(delModelo.datos[0]).toMatchObject({ valor: "514525 · Elementos de aseo", origen: "Sugerido por el modelo de lenguaje", sugerido: true });
  });

  it("causada por World Office sin regla de cuenta: la del producto, de World Office; sin nombre en el catálogo, el código solo", () => {
    const sinRegla = compra.filter((c) => c.campo !== "Cuenta");
    const d = datosDeArriba({ campos: sinRegla, correcciones: [], sede: "Cable", lineas: [renglon("l1", "143505", "world_office"), ...lineasDeCompra.slice(1)], nombreDeCuenta });
    expect(d.datos[0]).toMatchObject({ valor: "143505", origen: "De World Office", sugerido: false });
  });

  it("corregida a mano: manda la corrección, en la cuenta o en el centro de costo", () => {
    const correcciones = [{ campo: "Cuenta", antes: "613520", despues: "514525", quien: "Hernán Ospina" }];
    const d = datosDeArriba({ campos: compra, correcciones, sede: "Cable", lineas: [renglon("l1", "514525", "correccion", "CC-02", "regla"), ...lineasDeCompra.slice(1)], nombreDeCuenta });
    expect(d.datos[0]).toMatchObject({ valor: "514525 · Elementos de aseo", origen: "Corregido a mano", sugerido: false });
    expect(d.renglones.map((r) => r.id)).toEqual(["l1"]);
    const centro = datosDeArriba({ campos: compra, correcciones: [{ campo: "Centro de costo", antes: "CC-02", despues: "CC-03", quien: "" }], sede: "Cable", lineas: [renglon("l1", "613520", "correccion", "CC-03", "regla"), ...lineasDeCompra.slice(1)], nombreDeCuenta });
    expect(centro.datos[1]).toMatchObject({ que: "Centro de costo", valor: "CC-03", origen: "Corregido a mano" });
    expect(centro.datos[0]).toMatchObject({ origen: "De una regla" });
  });

  it("sin dato: lo que falta se dice, no se inventa; la sede es la del documento y el total el que cuadra", () => {
    const d = datosDeArriba({ campos: [], correcciones: [], sede: "Centro", lineas: [], total: "$ 1.000" });
    expect(d.datos.map((x) => [x.que, x.valor, x.origen])).toEqual([
      ["Cuenta", "Sin dato", "No lo dice el documento"],
      ["Centro de costo", "Sin dato", "No lo dice el documento"],
      ["Sede", "Centro", "La sede del documento"],
      ["Total", "$ 1.000", "Calculado"],
    ]);
    expect(d.renglones).toEqual([]);
  });

  it("D171 [S]: con renglones de cuentas distintas, «n cuentas» y «Cambiar» abre cada renglón", () => {
    const varias = [renglon("l1", "613520", "regla"), renglon("l2", "514525", "sugerencia", "CC-03"), renglon("l3", "240810", "parametro"), renglon("l4", "220505", "parametro")];
    const d = datosDeArriba({ campos: compra, correcciones: [], sede: "Cable", lineas: varias, nombreDeCuenta });
    // Cada renglón trae su origen (una regla y una sugerencia): no se dice uno solo; sí que alguno es sugerido.
    expect(d.datos[0]).toMatchObject({ que: "Cuenta", valor: "2 cuentas", origen: "Cada renglón con el suyo, en «Líneas»", sugerido: true });
    expect(d.datos[1]).toMatchObject({ que: "Centro de costo", valor: "2 centros de costo" });
    expect(d.cuentas).toBe(2);
    expect(d.renglones.map((r) => r.id)).toEqual(["l1", "l2"]);
    // Dos renglones con la misma cuenta: una cuenta, y «Cambiar» abre los dos.
    const igual = datosDeArriba({ campos: compra, correcciones: [], sede: "Cable", lineas: [renglon("l1", "613520", "regla"), renglon("l2", "613520", "regla")], nombreDeCuenta });
    expect(igual.datos[0]?.valor).toBe("613520 · Frutas y verduras");
    expect(igual.renglones).toHaveLength(2);
  });

  it("todos los renglones salen de parámetros (una nómina): «Cambiar» abre todos, y sus cuentas se cuentan", () => {
    const nomina = [renglon("l1", "510506", "parametro"), renglon("l2", "237005", "parametro"), renglon("l3", "250505", "parametro")];
    const d = datosDeArriba({ campos: [{ campo: "Sede", valor: "Cable", origen: "sede", detalle: "" }, { campo: "Centro de costo", valor: "CC-02", origen: "sede", detalle: "" }, { campo: "Neto", valor: "$ 5.000", origen: "calculo", detalle: "" }], correcciones: [], sede: "Cable", lineas: nomina, nombreDeCuenta });
    expect(d.datos.map((x) => [x.que, x.valor, x.origen])).toEqual([
      ["Cuenta", "3 cuentas", "De un parámetro"],
      ["Centro de costo", "CC-02", "De la sede que cargó"],
      ["Sede", "Cable", "De la sede que cargó"],
      ["Total", "$ 5.000", "Calculado"],
    ]);
    expect(d.renglones).toHaveLength(3);
  });
});

// R59 · La limpieza de «Tu día» y «De las sedes» (tasks/r59-limpieza-contador-y-auxiliar-inicios.md; maqueta
// 88-auxiliar.js): una sola lista de cinco pasos con el que sigue abierto, y la frase de veredicto de «De las sedes».
// Escritas antes que pasoAbierto y veredictoDeLasSedes.
describe("R59 · el paso que viene abierto en «Tu día»", () => {
  it("el que sigue viene abierto", () => {
    expect(pasoAbierto(3, undefined)).toBe(3);
  });
  it("tocar otro paso lo abre (?paso=n, sin JavaScript)", () => {
    expect(pasoAbierto(3, "5")).toBe(5);
    expect(pasoAbierto(null, "1")).toBe(1);
  });
  it("lo que no es un paso no abre nada distinto", () => {
    expect(pasoAbierto(2, "9")).toBe(2);
    expect(pasoAbierto(2, "x")).toBe(2);
    expect(pasoAbierto(2, ["4", "1"])).toBe(4);
  });
  it("terminado el día, ninguno viene abierto", () => {
    expect(pasoAbierto(null, undefined)).toBeNull();
  });
});

describe("R59 · el veredicto de «De las sedes»", () => {
  it("cero: nada por revisar", () => {
    expect(veredictoDeLasSedes({ nuevos: 0, dijeron: 0, delContador: 0, devueltos: 0 })).toEqual({ tono: "bien", frase: "Nada de las sedes por revisar." });
  });
  it("uno, y lo devuelto que espera a la sede", () => {
    expect(veredictoDeLasSedes({ nuevos: 1, dijeron: 0, delContador: 0, devueltos: 1 })).toEqual({ tono: "revisar", frase: "1 por revisar.", complemento: "1 espera a la sede." });
  });
  it("varios: lo nuevo, lo que dijeron y lo que devolvió el contador", () => {
    expect(veredictoDeLasSedes({ nuevos: 2, dijeron: 1, delContador: 1, devueltos: 3 })).toEqual({ tono: "revisar", frase: "4 por revisar.", complemento: "3 esperan a la sede." });
  });
  it("solo lo devuelto: espera a la sede", () => {
    expect(veredictoDeLasSedes({ nuevos: 0, dijeron: 0, delContador: 0, devueltos: 2 })).toEqual({ tono: "transito", frase: "Nada por revisar.", complemento: "2 esperan a la sede." });
  });
});
