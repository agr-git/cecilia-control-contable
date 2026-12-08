// R16 · El inicio de la dueña (tasks/r16-inicio-de-la-duena.md; DR-01, DR-02, DR-05; la maqueta aprobada):
// el orden de «Te toca a ti», el estado de cada sede en palabras y «quién actúa» en el detalle de una sede.
// Casos dorados con los datos del demo (10 de noviembre de 2026). Escritas antes que nucleo/inicio.ts.
import { describe, expect, it } from "vitest";
import type { FilaDelCierre } from "./cierre";
import type { Celda } from "./panel";
import {
  decisionesDeLaDuena,
  detalleDeSede,
  estadoDeSede,
  resumenDeSedes,
  sinRol,
  textoDeDecisiones,
  type FilaTeToca,
  type PersonaDelEquipo,
} from "./inicio";

const SEDES = new Map([
  ["s-cable", "Cable"],
  ["s-circ", "Circunvalar"],
  ["s-centro", "Centro"],
]);

const EQUIPO: PersonaDelEquipo[] = [
  { id: "p-cecilia", nombre: "Cecilia Marulanda", rol: "dueno", sedes: [], entro: true },
  { id: "p-hernan", nombre: "Hernán Ospina", rol: "contador", sedes: [], entro: true },
  { id: "p-paula", nombre: "Paula Rodríguez", rol: "auxiliar", sedes: [], entro: false },
  { id: "p-natalia", nombre: "Natalia Restrepo", rol: "auxiliar", sedes: [], entro: true },
  { id: "p-camilo", nombre: "Camilo Jaramillo", rol: "colaborador", sedes: ["s-cable"], entro: false },
  { id: "p-brayan", nombre: "Brayan Giraldo", rol: "colaborador", sedes: ["s-cable"], entro: true },
  { id: "p-luz", nombre: "Luz Dary Henao", rol: "colaborador", sedes: ["s-circ"], entro: true },
];
const NOMBRES = new Map(EQUIPO.map((p) => [p.id, p.nombre]));
const CONTEXTO = { sedes: SEDES, nombres: NOMBRES };

const nomina = (sede: string, periodo = "2026-10", creado = "2026-11-09T22:51:00Z"): FilaTeToca => ({
  tipo: "nomina_por_autorizar", objeto: "documento", objeto_id: `n-${sede}-${periodo}`, sede_id: sede, periodo, creado_en: creado, detalle: { validado_por: "p-hernan" },
});
const propuesta: FilaTeToca = { tipo: "propuesta_sin_activar", objeto: "politica", objeto_id: "pol-1", sede_id: null, periodo: null, creado_en: "2026-11-08T15:00:00Z", detalle: { modulo: "compras", propuesta_por: "p-hernan" } };
const vencida: FilaTeToca = { tipo: "invitacion_vencida", objeto: "perfil", objeto_id: "p-paula", sede_id: null, periodo: null, creado_en: "2026-11-06T15:00:00Z", detalle: { enlace: "e-1" } };
const pregunta: FilaTeToca = { tipo: "pregunta", objeto: "documento", objeto_id: "d-9", sede_id: null, periodo: null, creado_en: "2026-11-10T14:00:00Z", detalle: { comentario: "c-1", de: "p-hernan", de_nombre: "Hernán Ospina", texto: "¿Le pagamos el anticipo a Empaques Andinos este mes o en diciembre?" } };

describe("«Te toca a ti» de la dueña: el orden y las palabras", () => {
  it("sin nada: ninguna decisión, y el título dice «No te toca nada hoy»", () => {
    expect(decisionesDeLaDuena([], CONTEXTO)).toEqual([]);
    expect(textoDeDecisiones(0)).toBe("No te toca nada hoy");
  });

  it("el número va en palabras: «1 decisión», «3 decisiones»", () => {
    expect(textoDeDecisiones(1)).toBe("1 decisión");
    expect(textoDeDecisiones(3)).toBe("3 decisiones");
  });

  it("las nóminas validadas van juntas en una sola decisión, primero, con cuáles, el porqué y el aviso de nómina", () => {
    const [primera, ...resto] = decisionesDeLaDuena([pregunta, vencida, nomina("s-circ"), propuesta, nomina("s-cable")], CONTEXTO);
    expect(primera?.clave).toBe("nominas");
    expect(primera?.titulo).toBe("Autorizar 2 nóminas de octubre");
    expect(primera?.cuales).toBe("Cable y Circunvalar");
    expect(primera?.porque).toBe("El contador ya las validó.");
    expect(primera?.calculoSinValidar).toBe(true);
    expect(primera?.ids).toEqual(["n-s-cable-2026-10", "n-s-circ-2026-10"]);
    expect(primera?.boton).toEqual({ texto: "Autorizar las nóminas", autorizar: true });
    expect(primera?.ver).toEqual({ texto: "Verlas", href: "/modulos/nomina?pestana=revisar" });
    expect(resto.map((d) => d.clave)).toEqual(["propuesta:pol-1", "invitacion:p-paula", "pregunta:c-1"]);
  });

  it("una sola nómina: en singular («Autorizar la nómina», «Verla», «ya la validó»)", () => {
    const [una] = decisionesDeLaDuena([nomina("s-cable")], CONTEXTO);
    expect(una?.titulo).toBe("Autorizar 1 nómina de octubre");
    expect(una?.cuales).toBe("Cable");
    expect(una?.porque).toBe("El contador ya la validó.");
    expect(una?.boton).toEqual({ texto: "Autorizar la nómina", autorizar: true });
    expect(una?.ver?.texto).toBe("Verla");
  });

  it("R49 · la decisión de nóminas lleva la cifra que se autoriza: la suma exacta, en centavos, de lo que ya trae te_toca_a_ti()", () => {
    const con = (sede: string, total: string): FilaTeToca => ({ ...nomina(sede), detalle: { validado_por: "p-hernan", total_centavos: total } });
    const [d] = decisionesDeLaDuena([con("s-cable", "2500000050"), con("s-circ", "1999999999")], CONTEXTO);
    expect(d?.valor).toBe("4500000049");
    // Sin el total en una fila, no se inventa una cifra.
    const [sin] = decisionesDeLaDuena([con("s-cable", "100"), nomina("s-circ")], CONTEXTO);
    expect(sin?.valor).toBeUndefined();
    // Las demás decisiones no llevan cifra.
    expect(decisionesDeLaDuena([propuesta], CONTEXTO)[0]?.valor).toBeUndefined();
  });

  it("nóminas de dos meses: dice los dos meses", () => {
    const [d] = decisionesDeLaDuena([nomina("s-cable", "2026-10"), nomina("s-circ", "2026-09")], CONTEXTO);
    expect(d?.titulo).toBe("Autorizar 2 nóminas de septiembre y octubre");
  });

  it("la propuesta dice quién la propuso, en qué módulo, y lleva a «Se aprueba solo»", () => {
    const [d] = decisionesDeLaDuena([propuesta], CONTEXTO);
    expect(d?.titulo).toBe("Decidir si las compras se aprueban solas");
    expect(d?.porque).toBe("Lo propuso Hernán Ospina, el contador.");
    expect(d?.boton).toEqual({ texto: "Verla", href: "/aprobacion" });
    expect(d?.calculoSinValidar).toBe(false);
  });

  it("la propuesta concuerda en género con su módulo (revisión de R16)", () => {
    const de = (modulo: string) => decisionesDeLaDuena([{ ...propuesta, detalle: { ...propuesta.detalle, modulo } }], CONTEXTO)[0]?.titulo;
    expect(de("inventarios")).toBe("Decidir si los ajustes de inventario se aprueban solos");
    expect(de("egresos")).toBe("Decidir si los egresos se aprueban solos");
    expect(de("otro")).toBe("Decidir si los documentos se aprueban solos");
  });

  it("la invitación vencida dice de quién y lleva a su ficha", () => {
    const [d] = decisionesDeLaDuena([vencida], CONTEXTO);
    expect(d?.titulo).toBe("La invitación de Paula Rodríguez venció");
    expect(d?.porque).toBe("No entró a tiempo. Copia un enlace nuevo o elimina la invitación.");
    expect(d?.boton).toEqual({ texto: "Ver", href: "/accesos/p-paula" });
  });

  it("la pregunta dice quién la hizo y cuál es, recortada, y lleva al documento para responder", () => {
    const larga = { ...pregunta, detalle: { ...pregunta.detalle, texto: "x".repeat(200) } };
    const [d] = decisionesDeLaDuena([larga], CONTEXTO);
    expect(d?.titulo).toBe("Hernán Ospina te hizo una pregunta");
    expect(d?.porque.length).toBeLessThanOrEqual(121);
    expect(d?.porque.endsWith("…")).toBe(true);
    expect(d?.boton).toEqual({ texto: "Responder", href: "/documentos/d-9" });
  });

  it("dentro de cada grupo, lo más viejo primero", () => {
    const otra: FilaTeToca = { ...vencida, objeto_id: "p-otra", creado_en: "2026-11-01T15:00:00Z" };
    const claves = decisionesDeLaDuena([vencida, otra], { ...CONTEXTO, nombres: new Map([...NOMBRES, ["p-otra", "Otra Persona"]]) }).map((d) => d.clave);
    expect(claves).toEqual(["invitacion:p-otra", "invitacion:p-paula"]);
  });

  it("un tipo que la dueña no conoce no rompe el inicio: se omite", () => {
    const rara = { ...pregunta, tipo: "ica_por_revisar" };
    expect(decisionesDeLaDuena([rara], CONTEXTO)).toEqual([]);
  });
});

// Una fila del cierre como la arma nucleo/cierre.ts.
const celda = (estado: Celda["estado"], detalle: string[] = [], dias = 0): Celda => ({
  estado,
  texto: estado === "atrasado" ? `Atrasado ${dias} días` : estado === "cerrado" ? "Cerrado" : estado === "al_dia" ? "Lista" : "Con pendientes",
  diasDeAtraso: dias,
  detalle,
});

const CIRCUNVALAR: FilaDelCierre = {
  sede: { id: "s-circ", nombre: "Circunvalar" },
  celdas: {
    compras: celda("con_pendientes", ["8 compras sin revisar", "1 compra a crédito sin recibo del bien: Aseo Total S.A.S., FE-1"]),
    soportes: celda("con_pendientes", ["1 soporte sin completar"]),
    caja: celda("atrasado", ["Falta: cuadrar la caja del 28 de octubre de 2026 y 12 días más"], 12),
    datafonos: celda("con_pendientes", ["5 por revisar"]),
    nomina: celda("con_pendientes", ["Falta que el contador la valide"]),
    inventario: celda("con_pendientes", ["20 por revisar", "El conteo se compara contra el consumo teórico"]),
    ica: celda("con_pendientes", ["El ICA del mes espera revisión"]),
  },
  cerrada: false, lista: false, listas: 0, diasDeAtraso: 12, resumen: "No ha cerrado el mes: 0 de 7 partes listas. Atrasada 12 días",
};

const CABLE: FilaDelCierre = {
  sede: { id: "s-cable", nombre: "Cable" },
  celdas: {
    compras: celda("con_pendientes", ["Necesita atención: Recibido distinto a lo facturado"]),
    soportes: celda("con_pendientes", ["2 soportes sin completar", "1 soporte por registrar a mano en World Office"]),
    caja: celda("con_pendientes", ["Necesita atención: Venta con forma de pago desconocida"]),
    datafonos: celda("al_dia"),
    nomina: celda("con_pendientes", ["Falta que la dueña la autorice: el contador ya la validó"]),
    inventario: celda("con_pendientes", ["11 por revisar"]),
    ica: celda("al_dia"),
  },
  cerrada: false, lista: false, listas: 2, diasDeAtraso: 0, resumen: "No ha cerrado el mes: 2 de 7 partes listas",
};

const CENTRO: FilaDelCierre = {
  sede: { id: "s-centro", nombre: "Centro" },
  celdas: Object.fromEntries((["compras", "soportes", "caja", "datafonos", "nomina", "inventario", "ica"] as const).map((k) => [k, celda("cerrado")])) as FilaDelCierre["celdas"],
  cerrada: true, lista: false, listas: 7, diasDeAtraso: 0, resumen: "Cerró el mes",
};

const LISTA: FilaDelCierre = {
  ...CABLE,
  sede: { id: "s-lista", nombre: "Lista" },
  celdas: Object.fromEntries((["compras", "soportes", "caja", "datafonos", "nomina", "inventario", "ica"] as const).map((k) => [k, celda("al_dia")])) as FilaDelCierre["celdas"],
  lista: true, listas: 7,
};

describe("el estado de cada sede, en palabras", () => {
  it("atrasada: rojo, los días, y lo más urgente en el detalle", () => {
    expect(estadoDeSede(CIRCUNVALAR)).toMatchObject({ tipo: "problema", icono: "atrasado", texto: "Atrasada 12 días", listas: 0, detalle: "0 de 7 partes listas · lo más urgente: la caja" });
  });

  it("con pendientes y sin atraso: sin color, «Con pendientes, sin atraso»", () => {
    expect(estadoDeSede(CABLE)).toMatchObject({ tipo: "transito", icono: "pendiente", texto: "Con pendientes, sin atraso", listas: 2, detalle: "2 de 7 partes listas · nada atrasado" });
  });

  it("cerrada: «Cerró el mes» con el candado", () => {
    expect(estadoDeSede(CENTRO)).toMatchObject({ tipo: "transito", icono: "cerrado", texto: "Cerró el mes", listas: 7, detalle: "7 de 7 partes listas" });
  });

  it("lista para cerrar: en verde, le toca al contador", () => {
    expect(estadoDeSede(LISTA)).toMatchObject({ tipo: "bien", texto: "Lista para cerrar", detalle: "7 de 7 partes listas · la cierra el contador" });
  });

  it("un día de atraso va en singular", () => {
    const uno = { ...CIRCUNVALAR, diasDeAtraso: 1, celdas: { ...CIRCUNVALAR.celdas, caja: celda("atrasado", ["Falta: cuadrar la caja"], 1) } };
    expect(estadoDeSede(uno).texto).toBe("Atrasada 1 día");
  });

  it("el mes en curso, sin atraso, dice «En curso, sin atraso»", () => {
    expect(estadoDeSede(CABLE, { enCurso: true }).texto).toBe("En curso, sin atraso");
    expect(estadoDeSede(CIRCUNVALAR, { enCurso: true }).texto).toBe("Atrasada 12 días");
  });

  it("el resumen de arriba cuenta las sedes por estado", () => {
    expect(resumenDeSedes([CIRCUNVALAR, CABLE, CENTRO])).toBe("1 sede atrasada, 1 con pendientes y 1 cerrada.");
    expect(resumenDeSedes([CENTRO, CENTRO])).toBe("2 sedes cerradas.");
    expect(resumenDeSedes([CIRCUNVALAR, CIRCUNVALAR, LISTA])).toBe("2 sedes atrasadas y 1 lista para cerrar.");
    expect(resumenDeSedes([])).toBe("Todavía no hay sedes.");
  });

  it("las sedes se ordenan por urgencia: la más atrasada primero y las cerradas al final", () => {
    const orden = [CENTRO, CABLE, CIRCUNVALAR].map((f) => ({ f, e: estadoDeSede(f) }));
    // El orden lo da la función de la pantalla; aquí se comprueba la clave de orden.
    expect(orden.sort((a, b) => a.e.orden - b.e.orden).map((x) => x.f.sede.nombre)).toEqual(["Circunvalar", "Cable", "Centro"]);
  });
});

describe("el detalle de una sede: qué falta, en orden, y quién actúa", () => {
  it("Circunvalar, vista por la dueña: la caja primero (atrasada, de la sede), y cada parte con su persona", () => {
    const d = detalleDeSede(CIRCUNVALAR, { rol: "dueno", yo: "p-cecilia", equipo: EQUIPO });
    expect(d.pendientes.map((p) => p.clave)).toEqual(["caja", "compras", "soportes", "datafonos", "nomina", "inventario", "ica"]);
    const quien = Object.fromEntries(d.pendientes.map((p) => [p.clave, p.quien.texto]));
    expect(quien).toEqual({
      caja: "Le toca a Luz Dary Henao (sede)",
      compras: "Le toca a Natalia Restrepo (auxiliar contable)",
      soportes: "Le toca a Luz Dary Henao (sede)",
      datafonos: "Le toca a Natalia Restrepo (auxiliar contable)",
      nomina: "Le toca a Hernán Ospina (contador)",
      inventario: "Le toca a Hernán Ospina (contador)",
      ica: "Le toca a Hernán Ospina (contador)",
    });
    expect(d.listas).toEqual([]);
    expect(d.pendientes[0]?.nombre).toBe("Ventas y caja");
    expect(d.pendientes[0]?.modulo).toBe("conciliacion");
  });

  it("Cable, vista por la dueña: la nómina dice «Te toca a ti» y va primero; las listas, aparte", () => {
    const d = detalleDeSede(CABLE, { rol: "dueno", yo: "p-cecilia", equipo: EQUIPO });
    expect(d.pendientes[0]?.clave).toBe("nomina");
    expect(d.pendientes[0]?.quien).toEqual({ texto: "Te toca a ti", teToca: true });
    // Lo que necesita atención va antes que lo que solo está pendiente.
    expect(d.pendientes.map((p) => p.clave)).toEqual(["nomina", "compras", "caja", "soportes", "inventario"]);
    expect(d.listas.map((p) => p.nombre)).toEqual(["Datáfonos", "ICA de la sede"]);
    // Camilo no ha entrado: le toca a Brayan, que sí.
    expect(d.pendientes.find((p) => p.clave === "soportes")?.quien.texto).toBe("Le toca a Brayan Giraldo (sede)");
    // Con la caja sin atraso y algo que necesita atención, la caja es de la auxiliar.
    expect(d.pendientes.find((p) => p.clave === "caja")?.quien.texto).toBe("Le toca a Natalia Restrepo (auxiliar contable)");
  });

  it("el mismo detalle visto por el contador: lo suyo es «Te toca a ti» y la nómina «Le toca a Cecilia Marulanda (dueña)»", () => {
    const d = detalleDeSede(CABLE, { rol: "contador", yo: "p-hernan", equipo: EQUIPO });
    expect(d.pendientes.find((p) => p.clave === "nomina")?.quien.texto).toBe("Le toca a Cecilia Marulanda (dueña)");
    expect(d.pendientes.find((p) => p.clave === "inventario")?.quien).toEqual({ texto: "Te toca a ti", teToca: true });
  });

  it("una sede sin nadie que la atienda lo dice, en lugar de inventar un nombre", () => {
    const sola = { ...CIRCUNVALAR, sede: { id: "s-norte", nombre: "Norte" } };
    const d = detalleDeSede(sola, { rol: "dueno", yo: "p-cecilia", equipo: EQUIPO });
    expect(d.pendientes.find((p) => p.clave === "caja")?.quien.texto).toBe("Le toca a la sede: todavía no tiene a nadie que la atienda");
  });

  it("quien no puede leer las sedes de cada persona (el contador) lee «Le toca a la sede», sin nombre", () => {
    const d = detalleDeSede(CIRCUNVALAR, { rol: "contador", yo: "p-hernan", equipo: EQUIPO.map((p) => ({ ...p, sedes: [] })), conoceLasSedes: false });
    expect(d.pendientes.find((p) => p.clave === "caja")?.quien.texto).toBe("Le toca a la sede");
  });

  it("sin auxiliar en la empresa, lo de la auxiliar lo nombra por su rol", () => {
    const d = detalleDeSede(CIRCUNVALAR, { rol: "dueno", yo: "p-cecilia", equipo: EQUIPO.filter((p) => p.rol !== "auxiliar") });
    expect(d.pendientes.find((p) => p.clave === "compras")?.quien.texto).toBe("Le toca a la auxiliar contable");
  });

  it("una sede cerrada no tiene pendientes: sus siete partes van en «listas»", () => {
    const d = detalleDeSede(CENTRO, { rol: "dueno", yo: "p-cecilia", equipo: EQUIPO });
    expect(d.pendientes).toEqual([]);
    expect(d.listas).toHaveLength(7);
  });

  it("soportes solo por registrar a mano: le toca al contador", () => {
    const fila = { ...CABLE, celdas: { ...CABLE.celdas, soportes: celda("con_pendientes", ["1 soporte por registrar a mano en World Office"]) } };
    expect(detalleDeSede(fila, { rol: "dueno", yo: "p-cecilia", equipo: EQUIPO }).pendientes.find((p) => p.clave === "soportes")?.quien.texto).toBe("Le toca a Hernán Ospina (contador)");
  });
});

// #75: los nombres sembrados ya no traen el rol entre paréntesis; las pruebas de arriba usan los nombres nuevos. Un nombre
// que todavía lo traiga (una base sembrada antes de #75) sigue saliendo sin él en las frases, y «Le toca a» no lo repite.
describe("sinRol", () => {
  it("quita el rol entre paréntesis del final y deja igual el nombre que no lo trae", () => {
    expect(sinRol("Hernán Ospina (contador)")).toBe("Hernán Ospina");
    expect(sinRol("Brayan Giraldo (sede Cable)")).toBe("Brayan Giraldo");
    expect(sinRol("Hernán Ospina")).toBe("Hernán Ospina");
  });
});
