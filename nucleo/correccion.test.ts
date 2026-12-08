// Corrección que enseña: de una línea corregida a mano sale la regla que se ofrece guardar, y la cuenta de
// a cuántos documentos por revisar aplicaría. Funciones puras.
import { describe, expect, it } from "vitest";
import { avisoDeReglaGuardada, pendientesDeLaRegla, razonDeLaExcepcion, reglaDeLaCorreccion, type DocumentoPendiente } from "./correccion";

const doc = (id: string, extra: Partial<DocumentoPendiente> = {}): DocumentoPendiente => ({
  id, tercero: "900100010", sede_id: "sede-centro", estado: "en_revision", numero: null, fuente_id: `fuente-${id}`,
  lineas: [{ descripcion: "Detergente industrial por galón", cuenta: "519525", centro_costo: "CC-01" }, { descripcion: "Factura AT-1 de Aseo Total S.A.S.", cuenta: "220505", centro_costo: "CC-01" }],
  ...extra,
});

describe("la regla que sale de una corrección", () => {
  it("toma el proveedor del documento, el ítem de la línea y la cuenta y el centro de costo corregidos; hereda la retención de la regla anterior", () => {
    const regla = reglaDeLaCorreccion({
      documento: { tercero: "900100010", sede_id: "sede-centro" },
      linea: { descripcion: "Detergente industrial por galón", cuenta: "514525", centro_costo: "CC-02", antes: { origen: "regla", cuenta: "519525", centro_costo: "CC-01" } },
      centroDeLaSede: "CC-01", retencionAnterior: "compras", soloEstaSede: false,
    });
    expect(regla).toEqual({ condicion: { proveedor: "900100010", item: "Detergente industrial por galón" }, resultado: { cuenta: "514525", centro_costo: "CC-02", retencion: "compras" } });
  });

  it("si el centro de costo sigue siendo el de la sede, la regla no lo fija; y «solo para esta sede» escribe la sede en la condición", () => {
    const regla = reglaDeLaCorreccion({
      documento: { tercero: "900100010", sede_id: "sede-centro" },
      linea: { descripcion: "Detergente industrial por galón", cuenta: "514525", centro_costo: "CC-01", antes: { origen: "sugerencia", cuenta: "519525", centro_costo: "CC-01" } },
      centroDeLaSede: "CC-01", retencionAnterior: null, soloEstaSede: true,
    });
    expect(regla).toEqual({ condicion: { proveedor: "900100010", item: "Detergente industrial por galón", sede: "sede-centro" }, resultado: { cuenta: "514525", retencion: null } });
  });

  it("una línea que no salió de una regla ni de una sugerencia (la del proveedor, la de la retención) no ofrece regla", () => {
    expect(reglaDeLaCorreccion({
      documento: { tercero: "900100010", sede_id: "sede-centro" },
      linea: { descripcion: "Factura AT-1 de Aseo Total S.A.S.", cuenta: "220505", centro_costo: "CC-01", antes: { origen: "parametro", cuenta: "220505", centro_costo: "CC-01" } },
      centroDeLaSede: "CC-01", retencionAnterior: null, soloEstaSede: false,
    })).toBeNull();
    // Y un documento sin proveedor tampoco.
    expect(reglaDeLaCorreccion({
      documento: { tercero: null, sede_id: "sede-centro" },
      linea: { descripcion: "Detergente", cuenta: "514525", centro_costo: "CC-01", antes: { origen: "regla", cuenta: "519525", centro_costo: "CC-01" } },
      centroDeLaSede: "CC-01", retencionAnterior: null, soloEstaSede: false,
    })).toBeNull();
  });
});

describe("a cuántos pendientes aplica", () => {
  const regla = { condicion: { proveedor: "900100010", item: "Detergente industrial por galón" }, resultado: { cuenta: "514525", retencion: "compras" } };

  it("cuenta los documentos por revisar del mismo proveedor que traen ese ítem, sin el que se corrigió y sin mirar tildes ni mayúsculas", () => {
    const pendientes = pendientesDeLaRegla(regla, [
      doc("corregido"),
      doc("otro-1"),
      doc("otro-2", { sede_id: "sede-cable", lineas: [{ descripcion: "DETERGENTE  industrial por galon", cuenta: "519525", centro_costo: "CC-02" }] }),
      doc("otro-item", { lineas: [{ descripcion: "Desinfectante por galón", cuenta: "519525", centro_costo: "CC-01" }] }),
      doc("otro-proveedor", { tercero: "900100001" }),
    ], "corregido");
    expect(pendientes.map((d) => d.id)).toEqual(["otro-1", "otro-2"]);
  });

  it("no cuenta lo que ya no está por revisar, lo que ya tiene número para World Office, lo que no viene de un archivo ni lo que ya tiene esa cuenta", () => {
    const pendientes = pendientesDeLaRegla(regla, [
      doc("aprobado", { estado: "aprobado" }),
      doc("devuelto-y-reabierto", { numero: 12 }),
      doc("sin-archivo", { fuente_id: null }),
      doc("ya-igual", { lineas: [{ descripcion: "Detergente industrial por galón", cuenta: "514525", centro_costo: "CC-01" }] }),
      doc("si"),
    ], "corregido");
    expect(pendientes.map((d) => d.id)).toEqual(["si"]);
  });

  it("una regla solo para una sede no cuenta los pendientes de las otras", () => {
    const deCentro = { condicion: { ...regla.condicion, sede: "sede-centro" }, resultado: regla.resultado };
    const pendientes = pendientesDeLaRegla(deCentro, [doc("centro"), doc("cable", { sede_id: "sede-cable" })], "corregido");
    expect(pendientes.map((d) => d.id)).toEqual(["centro"]);
  });
});

// #78: guardar la corrección como regla procesa otra vez los pendientes; el aviso dice lo que de verdad pasó con
// cada uno: si salió por revisar con la regla, o si quedó en «Necesita atención» y por qué.
describe("el aviso al guardar una corrección como regla (#78)", () => {
  const base = { soloEstaSede: false, pendientes: 1, porRevisar: 0, enAtencion: [] as { numero: string; razon: string }[] };

  it("si el pendiente salió otra vez por revisar, dice que ya trae la cuenta de la regla", () => {
    expect(avisoDeReglaGuardada({ ...base, porRevisar: 1 })).toBe(
      "Regla guardada, para todas las sedes. Aplicaba a 1 documento por revisar: 1 se procesó otra vez y ya trae la cuenta de la regla. Quedó en la bitácora.",
    );
  });

  it("si el pendiente quedó en «Necesita atención», no dice que trae la cuenta de la regla: dice cuál y por qué", () => {
    const aviso = avisoDeReglaGuardada({ ...base, enAtencion: [{ numero: "BE-1262", razon: "World Office la causó con un producto que va a 143510, y la regla dice 614010" }] });
    expect(aviso).not.toContain("ya trae la cuenta de la regla");
    expect(aviso).toBe(
      "Regla guardada, para todas las sedes. Aplicaba a 1 documento por revisar. Se procesó otra vez y no salió con la regla: BE-1262 quedó en «Necesita atención»: World Office la causó con un producto que va a 143510, y la regla dice 614010. Quedó en la bitácora.",
    );
  });

  it("con unos que salieron y otros que no, cuenta cada grupo; y los que no se pudieron leer otra vez también se dicen", () => {
    const aviso = avisoDeReglaGuardada({
      soloEstaSede: true, pendientes: 4, porRevisar: 2,
      enAtencion: [{ numero: "BE-1262", razon: "una razón" }],
    });
    expect(aviso).toBe(
      "Regla guardada, solo para esta sede. Aplicaba a 4 documentos por revisar. 2 se procesaron otra vez y ya traen la cuenta de la regla. 1 no salió con la regla: BE-1262 quedó en «Necesita atención»: una razón. 1 no se pudo leer otra vez: está en Fuentes, «Archivos cargados». Quedó en la bitácora.",
    );
  });

  it("sin pendientes, la regla rige para lo que llegue", () => {
    expect(avisoDeReglaGuardada({ ...base, pendientes: 0 })).toBe(
      "Regla guardada, para todas las sedes. No había otros documentos por revisar a los que aplicara: rige para los que lleguen. Quedó en la bitácora.",
    );
  });

  it("la razón de una cuenta distinta a la regla sale del detalle de la excepción", () => {
    expect(razonDeLaExcepcion("cuenta_distinta_a_la_regla", { cuenta_del_producto: "143510", cuenta_de_la_regla: "614010" })).toBe(
      "World Office la causó con un producto que va a 143510, y la regla dice 614010",
    );
    expect(razonDeLaExcepcion("total_distinto_a_renglones", {})).toBe("Total distinto a la suma de renglones");
  });
});
