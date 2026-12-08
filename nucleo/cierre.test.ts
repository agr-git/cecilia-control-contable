// R8 (decisión 0005, i; tasks/r8-cierre-ajustado.md): el cierre de cada sede pide siete partes, cada una con su regla
// de «lista» en una función pura. Planeación de compras ya no cuenta. Pruebas escritas antes que nucleo/cierre.ts.
import { describe, expect, it } from "vitest";
import { armarCierre, MODULOS_DEL_CIERRE, PARTES_DEL_CIERRE, type EntradaCierre } from "./cierre";

const CENTRO = { id: "s-centro", nombre: "Centro", municipio: "17001", ventasDeWorldOffice: true };
const CIRCUNVALAR = { id: "s-circ", nombre: "Circunvalar", municipio: "66001", ventasDeWorldOffice: false };

// Una sede de World Office POS con todo listo en octubre: archivos cargados y procesados, documentos en World Office,
// la nómina validada y autorizada, el ICA causado con la tarifa vigente y nada que necesite atención.
function lista(sede = CENTRO): EntradaCierre {
  const fuente = (modulo: string, tipo: string) => ({ sede_id: sede.id, modulo, tipo, estado: "procesada" });
  return {
    sedes: [sede],
    periodo: "2026-10",
    hoy: "2026-11-03",
    periodos: [],
    fuentes: [fuente("nomina", "novedades"), fuente("inventarios", "entradas"), fuente("inventarios", "conteo"), fuente("conciliacion", "datafono"), ...(sede.ventasDeWorldOffice ? [] : [fuente("inventarios", "ventas")])],
    documentos: [
      { sede_id: sede.id, modulo: "compras", estado: "confirmado", llave_origen: "wo:1", validado: false },
      { sede_id: sede.id, modulo: "compras", estado: "confirmado", llave_origen: "soportes:nc:x", validado: false },
      { sede_id: sede.id, modulo: "conciliacion", estado: "confirmado", llave_origen: "datafono:x", validado: false },
      { sede_id: sede.id, modulo: "nomina", estado: "confirmado", llave_origen: "nomina:x", validado: true },
      { sede_id: sede.id, modulo: "inventarios", estado: "confirmado", llave_origen: "inventario:x", validado: false },
      { sede_id: sede.id, modulo: "impuestos", estado: "confirmado", llave_origen: `ica:x:2026-10`, validado: false, tarifa: sede.municipio === "17001" ? "0.007" : "0.008" },
    ],
    excepciones: [],
    soportes: [{ sede_id: sede.id, estado: "en_documento", documento: "confirmado" }],
    creditoSinRecibo: [],
    sinCuadrar: [],
    tarifasIca: { "17001": "0.007", "66001": "0.008" },
    cupoLibre: true,
  };
}

describe("cierre por sede: siete partes", () => {
  it("son las siete de la práctica, en su orden, y planeación de compras no es una de ellas", () => {
    expect(PARTES_DEL_CIERRE.map((p) => p.nombre)).toEqual([
      "Compras causadas y recibidas", "Soportes no electrónicos", "Ventas y caja", "Datáfonos", "Nómina", "Inventario", "ICA de la sede",
    ]);
    expect(MODULOS_DEL_CIERRE).not.toContain("planeacion");
    expect(MODULOS_DEL_CIERRE).not.toContain("egresos");
  });

  it("una sede con todo listo queda lista para cerrar, con las siete partes en «Lista»", () => {
    const fila = armarCierre(lista()).filas[0];
    expect(fila?.lista).toBe(true);
    expect(fila?.cerrada).toBe(false);
    for (const parte of PARTES_DEL_CIERRE) expect(fila?.celdas[parte.clave]?.texto, parte.clave).toBe("Lista");
    expect(fila?.resumen).toBe("Lista para cerrar: las 7 partes están listas");
  });

  it("todo listo menos una compra a crédito sin recibo: no cierra, y la grilla dice por qué con palabras", () => {
    const entrada = { ...lista(), creditoSinRecibo: [{ sede_id: CENTRO.id, proveedor: "Aseo Total S.A.S.", factura: "AT-77" }] };
    const fila = armarCierre(entrada).filas[0];
    expect(fila?.lista).toBe(false);
    const compras = fila?.celdas.compras;
    expect(compras?.estado).toBe("con_pendientes");
    expect(compras?.texto).toBe("Con pendientes");
    expect(compras?.detalle).toContain("1 compra a crédito sin recibo del bien: Aseo Total S.A.S., AT-77");
    // Las demás siguen listas, y el resumen dice cuántas faltan.
    expect(fila?.celdas.nomina?.texto).toBe("Lista");
    expect(fila?.resumen).toBe("No ha cerrado el mes: 6 de 7 partes listas");
  });

  it("planeación sin calcular no impide cerrar", () => {
    const entrada = lista();
    entrada.excepciones = [{ sede_id: CENTRO.id, modulo: "planeacion", motivo: "receta_sin_ingrediente" }];
    entrada.documentos = [
      ...entrada.documentos,
      { sede_id: CENTRO.id, modulo: "planeacion", estado: "en_revision", llave_origen: "planeacion:x", validado: false },
      { sede_id: CENTRO.id, modulo: "egresos", estado: "en_revision", llave_origen: "egreso:x", validado: false },
    ];
    const fila = armarCierre(entrada).filas[0];
    expect(fila?.lista).toBe(true);
    expect(Object.keys(fila?.celdas ?? {})).toHaveLength(7);
  });

  it("una sede con la caja de un día sin cuadrar dice «Con pendientes» y sus días", () => {
    const entrada = { ...lista(), sinCuadrar: [{ sede_id: CENTRO.id, fecha: "2026-10-31" }], hoy: "2026-11-01" };
    const caja = armarCierre(entrada).filas[0]?.celdas.caja;
    expect(caja?.estado).toBe("con_pendientes");
    expect(caja?.detalle).toContain("Falta: cuadrar la caja del 31 de octubre de 2026");
    // Pasado su día, atrasada, con los días de atraso y cuántos días faltan.
    const tarde = armarCierre({ ...lista(CIRCUNVALAR), sinCuadrar: ["2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31"].map((fecha) => ({ sede_id: CIRCUNVALAR.id, fecha })), hoy: "2026-11-03" }).filas[0];
    expect(tarde?.celdas.caja?.texto).toBe("Atrasado 5 días");
    expect(tarde?.celdas.caja?.detalle).toContain("Falta: cuadrar la caja del 28 de octubre de 2026 y 3 días más");
    expect(tarde?.resumen).toBe("No ha cerrado el mes: 6 de 7 partes listas. Atrasada 5 días");
  });

  it("la diferencia de efectivo abierta frena «Ventas y caja»; explicada (descartada con motivo) ya no", () => {
    const abierta = { ...lista(), excepciones: [{ sede_id: CENTRO.id, modulo: "conciliacion", motivo: "diferencia_de_efectivo" }] };
    const caja = armarCierre(abierta).filas[0]?.celdas.caja;
    expect(caja?.estado).toBe("con_pendientes");
    expect(caja?.detalle).toContain("Necesita atención: Diferencia de efectivo");
    expect(armarCierre(abierta).filas[0]?.celdas.datafonos?.texto).toBe("Lista");
  });

  it("datáfonos: el depósito con diferencia frena su parte, no la de caja", () => {
    const entrada = { ...lista(), excepciones: [{ sede_id: CENTRO.id, modulo: "conciliacion", motivo: "deposito_datafono_con_diferencia" }] };
    const fila = armarCierre(entrada).filas[0];
    expect(fila?.celdas.datafonos?.estado).toBe("con_pendientes");
    expect(fila?.celdas.caja?.texto).toBe("Lista");
  });

  it("nómina: validada sin autorizar dice que falta la dueña; sin validar, que falta el contador", () => {
    const entrada = lista();
    entrada.documentos = entrada.documentos.map((d) => (d.modulo === "nomina" ? { ...d, estado: "en_revision", validado: true } : d));
    expect(armarCierre(entrada).filas[0]?.celdas.nomina?.detalle).toContain("Falta que la dueña la autorice: el contador ya la validó");
    entrada.documentos = entrada.documentos.map((d) => (d.modulo === "nomina" ? { ...d, validado: false } : d));
    expect(armarCierre(entrada).filas[0]?.celdas.nomina?.detalle).toContain("Falta que el contador la valide");
  });

  it("inventario: dice contra qué se compara el conteo", () => {
    expect(armarCierre(lista()).filas[0]?.celdas.inventario?.detalle).toContain("El conteo se compara contra la existencia de World Office");
    expect(armarCierre(lista(CIRCUNVALAR)).filas[0]?.celdas.inventario?.detalle).toContain("El conteo se compara contra el consumo teórico");
    const sinConteo = lista();
    sinConteo.fuentes = sinConteo.fuentes.filter((f) => f.tipo !== "conteo");
    expect(armarCierre(sinConteo).filas[0]?.celdas.inventario?.detalle.join(" ")).toMatch(/Falta: conteo de inventario/);
  });

  it("ICA: causado con otra tarifa que la vigente no está listo; sin causar, tampoco", () => {
    const otra = lista();
    otra.tarifasIca = { "17001": "0.0075" };
    expect(armarCierre(otra).filas[0]?.celdas.ica?.detalle).toContain("Se causó con la tarifa 0.007 y la vigente de su municipio es 0.0075: calcule otra vez Impuestos");
    const sin = lista();
    sin.documentos = sin.documentos.filter((d) => d.modulo !== "impuestos");
    expect(armarCierre(sin).filas[0]?.celdas.ica?.detalle).toContain("Falta causar el ICA del mes");
    const sinTarifa = lista();
    sinTarifa.tarifasIca = {};
    sinTarifa.documentos = sinTarifa.documentos.filter((d) => d.modulo !== "impuestos");
    expect(armarCierre(sinTarifa).filas[0]?.celdas.ica?.detalle).toContain("Falta la tarifa de ICA de su municipio (17001)");
  });

  it("soportes: uno sin completar frena; por enviar con cupo no frena, sin cupo sí", () => {
    const sinCompletar = { ...lista(), soportes: [{ sede_id: CENTRO.id, estado: "por_completar", documento: null }] };
    expect(armarCierre(sinCompletar).filas[0]?.celdas.soportes?.detalle).toContain("1 soporte sin completar");
    const porEnviar = lista();
    porEnviar.documentos = porEnviar.documentos.map((d) => (d.llave_origen.startsWith("soportes:") ? { ...d, estado: "aprobado" } : d));
    porEnviar.soportes = [{ sede_id: CENTRO.id, estado: "en_documento", documento: "aprobado" }];
    expect(armarCierre(porEnviar).filas[0]?.celdas.soportes?.texto).toBe("Lista");
    expect(armarCierre({ ...porEnviar, cupoLibre: false }).filas[0]?.celdas.soportes?.estado).toBe("con_pendientes");
  });

  it("R35: el sobrante por digitar en World Office no es «por enviar»: no frena sin cupo y se dice aparte", () => {
    const conSobrante = lista();
    conSobrante.documentos = [...conSobrante.documentos, { sede_id: CENTRO.id, modulo: "inventarios", estado: "aprobado", llave_origen: "inventario:CC-01:2026-10-31:por-digitar", validado: false }];
    const sinCupo = armarCierre({ ...conSobrante, cupoLibre: false }).filas[0]?.celdas.inventario;
    expect(sinCupo?.estado).not.toBe("con_pendientes");
    expect(sinCupo?.detalle.join(" ")).toContain("1 por digitar en World Office: no gasta cupo");
    expect(sinCupo?.detalle.join(" ")).not.toMatch(/por enviar/);
  });

  it("cerrada cuando sus cinco módulos están cerrados, aunque planeación y egresos sigan abiertos", () => {
    const entrada = lista();
    entrada.periodos = MODULOS_DEL_CIERRE.map((modulo) => ({ sede_id: CENTRO.id, modulo, estado: "cerrado" }));
    const fila = armarCierre(entrada).filas[0];
    expect(fila?.cerrada).toBe(true);
    expect(fila?.resumen).toBe("Cerró el mes");
    for (const parte of PARTES_DEL_CIERRE) expect(fila?.celdas[parte.clave]?.estado).toBe("cerrado");
  });
});

// ---------------------------------------------------------------------------------------------------------------
// R50 · Cierre por sede limpio (tasks/r50-limpieza-cierre-por-sede.md; maqueta 40-cierre.js): la frase de veredicto,
// el orden de las partes de una sede (lo pendiente primero, lo listo al final), «Falta: … y n más», la píldora de
// cada parte y las nóminas que esperan a la dueña. Escritas antes que el código.
// ---------------------------------------------------------------------------------------------------------------
import { faltaDeSede, lineasDeParte, NOMBRE_CORTO_DE_PARTE, nominasPorAutorizar, partesEnOrden, pildoraDeParte, veredictoDeCierre, type FilaDelCierre } from "./cierre";
import type { Celda } from "./panel";

const LISTA: Celda = { estado: "al_dia", texto: "Lista", diasDeAtraso: 0, detalle: [] };
const CERRADO: Celda = { estado: "cerrado", texto: "Cerrado", diasDeAtraso: 0, detalle: [] };
const pendiente = (...detalle: string[]): Celda => ({ estado: "con_pendientes", texto: "Con pendientes", diasDeAtraso: 0, detalle });
const atrasado = (dias: number, ...detalle: string[]): Celda => ({ estado: "atrasado", texto: `Atrasado ${dias} ${dias === 1 ? "día" : "días"}`, diasDeAtraso: dias, detalle });

function fila(nombre: string, celdas: Partial<FilaDelCierre["celdas"]>, o: { cerrada?: boolean } = {}): FilaDelCierre {
  const todas = Object.fromEntries(PARTES_DEL_CIERRE.map((p) => [p.clave, celdas[p.clave] ?? (o.cerrada ? CERRADO : LISTA)])) as FilaDelCierre["celdas"];
  const valores = Object.values(todas);
  const listas = valores.filter((c) => c.estado === "al_dia" || c.estado === "cerrado").length;
  const diasDeAtraso = Math.max(0, ...valores.map((c) => c.diasDeAtraso));
  const cerrada = o.cerrada ?? false;
  return { sede: { id: `s-${nombre.toLowerCase()}`, nombre }, celdas: todas, cerrada, lista: !cerrada && listas === 7, listas, diasDeAtraso, resumen: "" };
}

// Octubre en el demo, como la maqueta: Circunvalar atrasada 12 días, Cable con pendientes, Centro con casi todo.
const CIRC = fila("Circunvalar", {
  compras: pendiente("8 compras sin revisar", "Necesita atención: total distinto a la suma de renglones"),
  soportes: pendiente("1 soporte sin completar"),
  caja: atrasado(12, "Falta: cuadrar la caja del 28 de octubre de 2026 y 3 días más"),
  datafonos: pendiente("5 por revisar"),
  nomina: pendiente("Falta que la dueña la autorice: el contador ya la validó"),
  inventario: pendiente("20 por revisar", "Necesita atención: receta sin ingrediente", "El conteo se compara contra el consumo teórico"),
  ica: pendiente("El ICA del mes espera revisión"),
});
const CABLE = fila("Cable", {
  compras: pendiente("Necesita atención: factura duplicada"),
  nomina: pendiente("Falta que la dueña la autorice: el contador ya la validó"),
  inventario: pendiente("11 por revisar"),
});
const CENTRO_OCT = fila("Centro", { soportes: pendiente("1 soporte sin completar") });

describe("R50 · la frase de veredicto del cierre", () => {
  it("faltan n de 21, con la sede atrasada y sus días", () => {
    expect(veredictoDeCierre([CIRC, CABLE, CENTRO_OCT], { mes: "octubre", enCurso: false })).toEqual({ tono: "problema", frase: "Faltan 11 de 21 partes.", complemento: "Circunvalar va atrasada 12 días." });
  });
  it("faltan n de 21, sin sede atrasada: «Nada atrasado.»", () => {
    expect(veredictoDeCierre([CABLE, CENTRO_OCT], { mes: "octubre", enCurso: false })).toEqual({ tono: "transito", frase: "Faltan 4 de 14 partes.", complemento: "Nada atrasado." });
  });
  it("todas cerradas: «Las 3 sedes cerraron octubre.»", () => {
    const cerradas = ["Centro", "Cable", "Circunvalar"].map((n) => fila(n, {}, { cerrada: true }));
    expect(veredictoDeCierre(cerradas, { mes: "octubre", enCurso: false })).toEqual({ tono: "bien", frase: "Las 3 sedes cerraron octubre." });
  });
  it("el mes en curso: «Noviembre va en curso.»", () => {
    expect(veredictoDeCierre([CIRC, CABLE], { mes: "noviembre", enCurso: true })).toEqual({ tono: "transito", frase: "Noviembre va en curso.", complemento: "Nada atrasado." });
  });
  it("dos sedes atrasadas se cuentan", () => {
    const otra = fila("Otra", { caja: atrasado(2, "Falta: cuadrar la caja del 1 de octubre de 2026") });
    expect(veredictoDeCierre([CIRC, otra], { mes: "octubre", enCurso: false }).complemento).toBe("2 sedes van atrasadas.");
  });
});

describe("R50 · el orden de las partes de una sede", () => {
  it("lo atrasado, lo que te toca, lo que necesita atención, lo demás y lo listo al final", () => {
    expect(partesEnOrden(CIRC, { teToca: new Set(["nomina"]) })).toEqual(["caja", "nomina", "compras", "inventario", "soportes", "datafonos", "ica"]);
    expect(partesEnOrden(CENTRO_OCT)).toEqual(["soportes", "compras", "caja", "datafonos", "nomina", "inventario", "ica"]);
  });
  it("sin quien mira, la nómina que espera a la dueña va con lo demás pendiente, en su orden", () => {
    expect(partesEnOrden(CABLE)).toEqual(["compras", "nomina", "inventario", "soportes", "caja", "datafonos", "ica"]);
  });
});

describe("R50 · lo que falta, escrito en la cabecera de la sede", () => {
  it("«Falta: Caja, Nómina y 5 más», en el orden de urgencia y con el nombre corto", () => {
    expect(faltaDeSede(CIRC, { teToca: new Set(["nomina"]) })).toBe("Falta: Caja, Nómina y 5 más");
    expect(faltaDeSede(CABLE)).toBe("Falta: Compras, Nómina y 1 más");
  });
  it("una o dos partes, sin «y n más»", () => {
    expect(faltaDeSede(CENTRO_OCT)).toBe("Falta: Soportes");
    expect(faltaDeSede(fila("X", { caja: pendiente("a"), ica: pendiente("b") }))).toBe("Falta: Caja y ICA");
  });
  it("lista y cerrada", () => {
    expect(faltaDeSede(fila("X", {}))).toBe("Lista para que el contador la cierre");
    expect(faltaDeSede(fila("X", {}, { cerrada: true }))).toBe("Cerrada por el contador");
  });
  it("los siete nombres cortos de la maqueta", () => {
    expect(PARTES_DEL_CIERRE.map((p) => NOMBRE_CORTO_DE_PARTE[p.clave])).toEqual(["Compras", "Soportes", "Caja", "Datáfonos", "Nómina", "Inventario", "ICA"]);
  });
});

describe("R50 · la píldora de cada parte y sus líneas", () => {
  it("cerrado, atrasado, te toca, espera a la dueña, necesita atención, lista y con pendientes", () => {
    expect(pildoraDeParte(CERRADO)).toEqual({ tipo: "transito", texto: "Cerrado", quieta: true, icono: "cerrado" });
    expect(pildoraDeParte(CIRC.celdas.caja)).toEqual({ tipo: "problema", texto: "Atrasado 12 días", quieta: false, icono: "atrasado" });
    expect(pildoraDeParte(CIRC.celdas.nomina, { teToca: true })).toEqual({ tipo: "revisar", texto: "Te toca a ti", quieta: false });
    expect(pildoraDeParte(CIRC.celdas.nomina, { esperaALaDuena: true })).toEqual({ tipo: "transito", texto: "Espera a la dueña", quieta: true });
    expect(pildoraDeParte(CIRC.celdas.compras)).toEqual({ tipo: "atencion", texto: "Necesita atención", quieta: false });
    expect(pildoraDeParte(LISTA)).toEqual({ tipo: "bien", texto: "Lista", quieta: true });
    expect(pildoraDeParte(CIRC.celdas.ica)).toEqual({ tipo: "transito", texto: "Con pendientes", quieta: true });
  });
  it("las líneas se separan de lo que necesita atención", () => {
    expect(lineasDeParte(CIRC.celdas.inventario)).toEqual({ lineas: ["20 por revisar", "El conteo se compara contra el consumo teórico"], atencion: ["Necesita atención: receta sin ingrediente"] });
  });
  it("las nóminas que esperan a la dueña, una por sede", () => {
    expect(nominasPorAutorizar([CIRC, CABLE, CENTRO_OCT])).toBe(2);
    expect(nominasPorAutorizar([CENTRO_OCT])).toBe(0);
  });
});
