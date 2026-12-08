import { describe, expect, it } from "vitest";
import { estadoDeOperacion, filasDePendientes, hojaPedida, municipioDeHoy, municipioEn, operaEl, validarSede, valoresActuales, type SedeParaEditar } from "./sedes";

const NORTE = {
  nombre: "  Norte ", municipio: "Armenia", codigo_municipio: "63001", centro_costo_wo: "CC-04", bodega_wo: "BOD-04",
  cuentas_bancarias: "Banco de ejemplo · ahorros 000-000004\n\n  Banco de ejemplo · corriente 000-000014 ", datafonos: "DAT-NOR-01\nDAT-NOR-02",
  hereda_de: "11111111-1111-4111-8111-111111111111",
};

describe("validarSede", () => {
  it("limpia los textos y parte las cuentas y los datáfonos, uno por renglón", () => {
    const revisada = validarSede(NORTE);
    expect(revisada).toEqual({
      ok: true,
      datos: {
        nombre: "Norte", municipio: "Armenia", codigo_municipio: "63001", centro_costo_wo: "CC-04", bodega_wo: "BOD-04",
        cuentas_bancarias: ["Banco de ejemplo · ahorros 000-000004", "Banco de ejemplo · corriente 000-000014"], datafonos: ["DAT-NOR-01", "DAT-NOR-02"],
        hereda_de: NORTE.hereda_de, origen_ventas: "otro_pos", tiene_aviso: false,
      },
    });
    // R40: la sede nueva dice si tiene aviso (avisos y tableros, con el ICA); sin decirlo, no.
    expect(validarSede({ ...NORTE, tiene_aviso: "si" })).toMatchObject({ ok: true, datos: { tiene_aviso: true } });
    expect(validarSede({ ...NORTE, tiene_aviso: "no" })).toMatchObject({ ok: true, datos: { tiene_aviso: false } });
    expect(validarSede({ ...NORTE, tiene_aviso: "quizás" }).ok).toBe(false);
    // R6: el origen de las ventas se elige entre dos; sin elegir, otro punto de venta.
    expect(validarSede({ ...NORTE, origen_ventas: "wo_pos" })).toMatchObject({ ok: true, datos: { origen_ventas: "wo_pos" } });
    expect(validarSede({ ...NORTE, origen_ventas: "otro" }).ok).toBe(false);
  });

  it("pide cada dato con una frase que dice cuál falta", () => {
    const sin = (campo: keyof typeof NORTE) => validarSede({ ...NORTE, [campo]: "" });
    for (const [campo, palabra] of [["nombre", "nombre"], ["municipio", "municipio"], ["centro_costo_wo", "centro de costo"], ["bodega_wo", "bodega"], ["hereda_de", "hereda"]] as const) {
      const resultado = sin(campo);
      expect(resultado.ok, campo).toBe(false);
      if (!resultado.ok) expect(resultado.mensaje.toLowerCase(), campo).toContain(palabra);
    }
  });

  it("el código del municipio son cinco dígitos", () => {
    for (const malo of ["6300", "630011", "63 01", "Armenia"]) expect(validarSede({ ...NORTE, codigo_municipio: malo }).ok, malo).toBe(false);
  });

  it("una sede puede abrir sin cuentas ni datáfonos todavía", () => {
    const revisada = validarSede({ ...NORTE, cuentas_bancarias: "", datafonos: " \n " });
    expect(revisada.ok && revisada.datos.cuentas_bancarias).toEqual([]);
    expect(revisada.ok && revisada.datos.datafonos).toEqual([]);
  });

  it("no acepta textos desmedidos ni más de veinte renglones", () => {
    expect(validarSede({ ...NORTE, nombre: "x".repeat(61) }).ok).toBe(false);
    expect(validarSede({ ...NORTE, datafonos: Array.from({ length: 21 }, (_, i) => `D${i}`).join("\n") }).ok).toBe(false);
  });
});

describe("el paso 1 de «Abrir una sede» (R15)", () => {
  it("valida la sede sin pedir todavía de quién hereda", async () => {
    const { validarPasoUno } = await import("./sedes");
    const norte = { nombre: "Norte", municipio: "Armenia", codigo_municipio: "63001", centro_costo_wo: "CC-04", bodega_wo: "BOD-04" };
    expect(validarPasoUno(norte)).toBeNull();
    expect(validarPasoUno({ ...norte, codigo_municipio: "6300" })).toMatch(/cinco dígitos/);
    expect(validarPasoUno({ ...norte, nombre: " " })).toBe("Escribe el nombre de la sede.");
  });
});

// R27: el municipio de una sede cambia desde el día 1 de un mes (sedes_municipios); cada cambio rige hasta el siguiente.
describe("municipioEn", () => {
  const sede = {
    codigo_municipio: "17001",
    // Desordenados a propósito: se elige el de mayor `desde` que ya rige.
    municipios: [{ desde: "2027-01-01", codigo_municipio: "63001" }, { desde: "2026-11-01", codigo_municipio: "66001" }],
  };
  it("sin cambios, rige el municipio de cuando se abrió", () => {
    expect(municipioEn({ codigo_municipio: "17001" }, "2026-10-15")).toBe("17001");
    expect(municipioEn({ codigo_municipio: "17001", municipios: [] }, "2026-10-15")).toBe("17001");
  });
  it("antes del primer cambio, rige el de cuando se abrió", () => {
    expect(municipioEn(sede, "2026-10-31")).toBe("17001");
  });
  it("desde el día del cambio (incluido) rige el nuevo, hasta el siguiente", () => {
    expect(municipioEn(sede, "2026-11-01")).toBe("66001");
    expect(municipioEn(sede, "2026-12-31")).toBe("66001");
    expect(municipioEn(sede, "2027-01-01")).toBe("63001");
    expect(municipioEn(sede, "2027-06-30")).toBe("63001");
  });
});

describe("operaEl", () => {
  it("una sede sin fecha de dejar de operar opera siempre", () => {
    expect(operaEl(null, "2026-10-15")).toBe(true);
  });
  it("opera hasta el día anterior y deja de operar desde la fecha, incluida", () => {
    expect(operaEl("2026-11-01", "2026-10-31")).toBe(true);
    expect(operaEl("2026-11-01", "2026-11-01")).toBe(false);
    expect(operaEl("2026-11-01", "2026-12-15")).toBe(false);
  });
});

// R51 · La limpieza de Sedes: lo que arma la pantalla, puro.

const PEREIRA: SedeParaEditar = { nombre: "Circunvalar", municipio: "Pereira", codigoMunicipio: "66001", tieneAviso: false, cambiosDeMunicipio: [] };
const CON_CAMBIO: SedeParaEditar = {
  ...PEREIRA,
  cambiosDeMunicipio: [
    { desde: "2026-09-01", municipio: "Dosquebradas", codigo_municipio: "66170" },
    { desde: "2027-01-01", municipio: "Santa Rosa de Cabal", codigo_municipio: "66682" },
  ],
};

describe("valoresActuales (R51): lo que viaja oculto en cada hoja", () => {
  it("sin cambios programados: el municipio de cuando se abrió y el mes siguiente", () => {
    expect(valoresActuales(PEREIRA, "2026-11-10")).toEqual({ nombre: "Circunvalar", municipio: "Pereira", codigo_municipio: "66001", desde: "2026-12", tiene_aviso: "no" });
  });
  it("en diciembre, el mes siguiente es enero del año que viene", () => {
    expect(valoresActuales({ ...PEREIRA, tieneAviso: true }, "2026-12-31")).toMatchObject({ desde: "2027-01", tiene_aviso: "si" });
  });
  it("con un cambio programado, el último y su mes: guardar sin tocarlo no programa otro", () => {
    expect(valoresActuales(CON_CAMBIO, "2026-11-10")).toMatchObject({ municipio: "Santa Rosa de Cabal", codigo_municipio: "66682", desde: "2027-01" });
  });
  it("si el último cambio ya rige, el mes siguiente", () => {
    expect(valoresActuales(CON_CAMBIO, "2027-02-03")).toMatchObject({ municipio: "Santa Rosa de Cabal", desde: "2027-03" });
  });
});

describe("municipioDeHoy (R51)", () => {
  it("el que rige hoy y el próximo, si hay", () => {
    expect(municipioDeHoy(CON_CAMBIO, "2026-11-10")).toEqual({ nombre: "Dosquebradas", codigo: "66170", proximo: { desde: "2027-01-01", municipio: "Santa Rosa de Cabal" } });
    expect(municipioDeHoy(PEREIRA, "2026-11-10")).toEqual({ nombre: "Pereira", codigo: "66001", proximo: null });
  });
});

describe("hojaPedida (R51): qué hoja abre la dirección", () => {
  const actuales = valoresActuales(PEREIRA, "2026-11-10");
  it("?panel= abre su hoja; una clave desconocida no abre ninguna", () => {
    for (const h of ["nombre", "municipio", "aviso", "operar"] as const) expect(hojaPedida({ panel: h }, actuales)).toBe(h);
    expect(hojaPedida({ panel: "otra" }, actuales)).toBeNull();
    expect(hojaPedida({}, actuales)).toBeNull();
  });
  it("las direcciones de antes siguen abriendo lo mismo", () => {
    expect(hojaPedida({ cambiar: "operar" }, actuales)).toBe("operar");
    expect(hojaPedida({ cambiar: "datos" }, actuales)).toBe("nombre");
  });
  it("al volver de un error de «Guardar», abre la hoja del dato que se cambió", () => {
    const vuelta = (o: Record<string, string>) => hojaPedida({ cambiar: "datos", nombre: "Circunvalar", municipio: "Pereira", codigo_municipio: "66001", desde: "2026-12", aviso_calle: "no", ...o }, actuales);
    expect(vuelta({ nombre: "C" })).toBe("nombre");
    expect(vuelta({ codigo_municipio: "6600" })).toBe("municipio");
    expect(vuelta({ desde: "2026-01" })).toBe("municipio");
    expect(vuelta({ aviso_calle: "si" })).toBe("aviso");
    expect(vuelta({})).toBe("nombre");
  });
});

describe("estadoDeOperacion (R51)", () => {
  it("opera, deja de operar (fecha futura) o no opera (desde una fecha pasada o de hoy)", () => {
    expect(estadoDeOperacion(null, "2026-11-10")).toEqual({ opera: true, conFecha: false, texto: "Opera" });
    expect(estadoDeOperacion("2026-11-30", "2026-11-10")).toEqual({ opera: true, conFecha: true, texto: "Deja de operar el 30 de noviembre de 2026" });
    expect(estadoDeOperacion("2026-11-10", "2026-11-10")).toEqual({ opera: false, conFecha: true, texto: "No opera desde el 10 de noviembre de 2026" });
  });
});

describe("filasDePendientes (R51): los cuatro pendientes en cuatro filas", () => {
  it("sin nada pendiente", () => {
    expect(filasDePendientes({ porEnviar: 0, mesesSinCerrar: [], soloDeEstaSede: [], ultimoEnviado: null }, "Norte")).toEqual([
      { nombre: "Documentos por enviar", valor: "Ninguno", detalle: null },
      { nombre: "Meses abiertos", valor: "Ninguno", detalle: null },
      { nombre: "Pierde el acceso", valor: "Nadie", detalle: "Nadie tiene acceso solo a esta sede." },
      { nombre: "Su historia", valor: "Se sigue viendo", detalle: "No sale en Inicio ni en la planeación desde ese día." },
    ]);
  });
  it("con documentos, meses abiertos y gente que solo trabaja ahí", () => {
    const f = filasDePendientes({ porEnviar: 3, mesesSinCerrar: ["2026-10", "2026-11"], soloDeEstaSede: ["Luz Dary Henao", "Ana"], ultimoEnviado: "2026-11-09" }, "Circunvalar");
    expect(f[0]).toEqual({ nombre: "Documentos por enviar", valor: "3 sin enviar", detalle: "Desde ese día la sede no acepta documentos: envíalos antes o cambia su fecha." });
    expect(f[1]).toEqual({ nombre: "Meses abiertos", valor: "octubre de 2026, noviembre de 2026", detalle: "Siguen igual que siempre." });
    expect(f[2]).toEqual({ nombre: "Pierde el acceso", valor: "Luz Dary Henao, Ana", detalle: "Desde ese día, porque solo trabajan en Circunvalar." });
  });
  it("un solo documento, en singular", () => {
    const f = filasDePendientes({ porEnviar: 1, mesesSinCerrar: [], soloDeEstaSede: [], ultimoEnviado: null }, "Norte");
    expect(f[0]).toEqual({ nombre: "Documentos por enviar", valor: "1 sin enviar", detalle: "Desde ese día la sede no acepta documentos: envíalo antes o cambia su fecha." });
  });
});
