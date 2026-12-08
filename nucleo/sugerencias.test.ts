// La sugerencia del modelo de lenguaje, vista desde el servidor: lo que responde pasa por un esquema y por el
// catálogo antes de tocar un documento. El modelo solo elige identificadores; nunca fija ni escribe un monto.
// Aquí no se llama a ningún modelo: las respuestas están escritas a mano.
import { describe, expect, it } from "vitest";
import { candidatosDe, confianzaDe, ESQUEMA_JSON_DE_SUGERENCIA, peticionDeSugerencia, validarSugerencia, VERSION_PROMPT } from "./sugerencias";

const CATALOGO = [
  { tipo: "tercero", codigo: "900100014", nombre: "Surtimax Mayorista S.A.S." },
  { tipo: "cuenta", codigo: "111005", nombre: "Bancos en moneda nacional" },
  { tipo: "cuenta", codigo: "143505", nombre: "Inventario de materias primas" },
  { tipo: "cuenta", codigo: "220505", nombre: "Proveedores nacionales" },
  { tipo: "cuenta", codigo: "510506", nombre: "Sueldos" },
  { tipo: "cuenta", codigo: "514525", nombre: "Mantenimiento de maquinaria y equipo" },
  { tipo: "cuenta", codigo: "519525", nombre: "Elementos de aseo" },
  { tipo: "centro_costo", codigo: "CC-01", nombre: "Sede Centro" },
  { tipo: "centro_costo", codigo: "CC-02", nombre: "Sede Cable" },
];
const candidatos = candidatosDe(CATALOGO, "CC-02");
const peticion = peticionDeSugerencia({ proveedor: "Surtimax Mayorista S.A.S.", item: "Extintor multipropósito ABC de 10 libras" }, candidatos);

describe("candidatos de una sugerencia", () => {
  it("es una lista corta del catálogo: cuentas de inventario y de gasto, sin bancos, proveedores ni nómina; y el centro de la sede va primero", () => {
    expect(candidatos.cuentas.map((c) => c.codigo)).toEqual(["143505", "514525", "519525"]);
    expect(candidatos.centros.map((c) => c.codigo)).toEqual(["CC-02", "CC-01"]);
  });

  it("al modelo le llegan el renglón, el nombre del proveedor y los candidatos; ni identificaciones ni montos", () => {
    const todo = `${peticion.sistema}\n${peticion.usuario}`;
    expect(todo).toContain("Extintor multipropósito ABC de 10 libras");
    expect(todo).toContain("Surtimax Mayorista S.A.S.");
    expect(todo).toContain("514525");
    expect(todo).toContain("CC-02");
    expect(todo).not.toContain("900100014");
    expect(todo).not.toMatch(/\$\s?\d/);
    expect(VERSION_PROMPT).toMatch(/^sugerencia-/);
  });

  it("el esquema que se le pide al modelo no tiene dónde escribir un monto", () => {
    expect(Object.keys(ESQUEMA_JSON_DE_SUGERENCIA.properties)).toEqual(["cuenta", "centro_costo"]);
    expect(ESQUEMA_JSON_DE_SUGERENCIA.additionalProperties).toBe(false);
  });
});

describe("validación de la respuesta del modelo", () => {
  it("una respuesta con cuenta y centro de costo de los candidatos pasa", () => {
    expect(validarSugerencia({ cuenta: "514525", centro_costo: "CC-02" }, candidatos, CATALOGO)).toEqual({ ok: true, sugerencia: { cuenta: "514525", centro_costo: "CC-02" } });
    // También si llega como texto JSON, que es como responde la API.
    expect(validarSugerencia('{"cuenta":"519525","centro_costo":"CC-01"}', candidatos, CATALOGO)).toMatchObject({ ok: true });
  });

  it("una respuesta con una cuenta que no está en el catálogo se rechaza", () => {
    const resultado = validarSugerencia({ cuenta: "999999", centro_costo: "CC-02" }, candidatos, CATALOGO);
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.razon).toContain("999999");
  });

  it("una cuenta que sí existe en el catálogo pero no estaba entre los candidatos también se rechaza", () => {
    expect(validarSugerencia({ cuenta: "111005", centro_costo: "CC-02" }, candidatos, CATALOGO).ok).toBe(false);
    expect(validarSugerencia({ cuenta: "514525", centro_costo: "CC-99" }, candidatos, CATALOGO).ok).toBe(false);
    // Un candidato que ya no está en el catálogo (lo borraron entre la petición y la respuesta) tampoco entra.
    expect(validarSugerencia({ cuenta: "514525", centro_costo: "CC-02" }, candidatos, CATALOGO.filter((c) => c.codigo !== "514525")).ok).toBe(false);
  });

  it("una respuesta con un monto o un campo extra no pasa el esquema", () => {
    for (const mala of [
      { cuenta: "514525", centro_costo: "CC-02", monto: 370000 },
      { cuenta: "514525", centro_costo: "CC-02", valor: "370.000" },
      { cuenta: "514525", centro_costo: "CC-02", comentario: "es un extintor" },
      { cuenta: 514525, centro_costo: "CC-02" },
      { cuenta: "514525" },
      ["514525", "CC-02"],
      "no es JSON",
      null,
    ]) {
      const resultado = validarSugerencia(mala, candidatos, CATALOGO);
      expect(resultado.ok, JSON.stringify(mala)).toBe(false);
    }
  });
});

// Fase 3 del rediseño: la confianza no la dice el modelo. Sale de lo que personas ya aprobaron, y se puede comprobar
// contra la base: los renglones aprobados a mano del mismo proveedor y los renglones parecidos en la misma cuenta.
describe("confianza de una sugerencia", () => {
  const sugerencia = { proveedor: "900100014", item: "Extintor multipropósito ABC de 10 libras", cuenta: "514525" };
  const aprobados = [
    { proveedor: "900100013", descripcion: "Mantenimiento preventivo de cuarto frío", cuenta: "514525" },
    { proveedor: "900100014", descripcion: "Aceite de girasol por galón", cuenta: "143505" },
    { proveedor: "900100010", descripcion: "Detergente industrial por galón", cuenta: "519525" },
  ];

  it("alta: el mismo proveedor ya tiene renglones aprobados por una persona en esa cuenta", () => {
    const c = confianzaDe(sugerencia, [...aprobados, { proveedor: "900100014", descripcion: "Recarga de extintores", cuenta: "514525" }]);
    expect(c.nivel).toBe("alta");
    expect(c.porque).toBe("Este proveedor ya tiene 1 renglón aprobado en la cuenta 514525.");
  });

  it("media: el proveedor no la ha usado, pero un renglón parecido ya se aprobó en esa cuenta", () => {
    const c = confianzaDe(sugerencia, [...aprobados, { proveedor: "900100013", descripcion: "Recarga de EXTINTOR de cocina", cuenta: "514525" }]);
    expect(c.nivel).toBe("media");
    expect(c.porque).toBe("La cuenta 514525 ya se aprobó para un renglón parecido: «Recarga de EXTINTOR de cocina».");
  });

  it("baja: nada aprobado la respalda; las palabras comunes o cortas no cuentan como parecido", () => {
    const c = confianzaDe(sugerencia, [...aprobados, { proveedor: "900100013", descripcion: "Repuesto de 10 libras para el compresor", cuenta: "514525" }]);
    expect(c.nivel).toBe("baja");
    expect(c.porque).toBe("Nada aprobado antes respalda esta cuenta: este proveedor no la ha usado y no hay renglones parecidos en ella.");
    expect(confianzaDe(sugerencia, []).nivel).toBe("baja");
  });

  it("un renglón del mismo proveedor en otra cuenta no sube la confianza, y la decisión no depende del orden", () => {
    expect(confianzaDe(sugerencia, aprobados).nivel).toBe("baja");
    const historial = [...aprobados, { proveedor: "900100014", descripcion: "Extintor", cuenta: "514525" }, { proveedor: "900100014", descripcion: "Extintor", cuenta: "514525" }];
    expect(confianzaDe(sugerencia, historial)).toEqual(confianzaDe(sugerencia, [...historial].reverse()));
    expect(confianzaDe(sugerencia, historial).porque).toBe("Este proveedor ya tiene 2 renglones aprobados en la cuenta 514525.");
  });
});
