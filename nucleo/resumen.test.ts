// El resumen semanal de la dueña: cinco líneas. Las cifras salen de consultas; el modelo, si responde, solo
// las redacta, y lo que redacte se descarta si cambia, quita o agrega un número.
import { describe, expect, it } from "vitest";
import { lineasDelResumen, redaccionValida, type CifrasDelResumen } from "./resumen";

const CIFRAS: CifrasDelResumen = {
  sedes: [
    { nombre: "Cable", diasDeAtraso: 0 },
    { nombre: "Centro", diasDeAtraso: 0 },
    { nombre: "Circunvalar", diasDeAtraso: 5 },
  ],
  dias: 7,
  enviados: { documentos: 41, centavos: "12345600000" },
  aprobadosSolos: { documentos: 9, centavos: "3210000000", politicas: ["Compras: regla confirmada 3 veces, proveedor conocido y hasta $ 2.000.000"] },
  atencion: { abiertas: 6, masViejas: [{ motivo: "Proveedor nuevo", sede: "Centro", modulo: "Compras", dias: 4 }, { motivo: "Pago sin factura", sede: "Cable", modulo: "Egresos", dias: 2 }] },
  decision: { nominasPorAutorizar: 1, politicasPorActivar: 2 },
};

describe("resumen semanal", () => {
  it("son cinco líneas, en orden: sedes al día, enviado, aprobado solo, lo más viejo que necesita atención y lo que espera decisión", () => {
    const lineas = lineasDelResumen(CIFRAS);
    expect(lineas).toHaveLength(5);
    expect(lineas[0]).toBe("Sedes al día: 2 de 3 (Cable y Centro). Circunvalar lleva 5 días de atraso.");
    expect(lineas[1]).toBe("Enviado a World Office en los últimos 7 días: 41 documentos por $ 123.456.000.");
    expect(lineas[2]).toBe("Se aprobó solo: 9 documentos por $ 32.100.000 (Compras: regla confirmada 3 veces, proveedor conocido y hasta $ 2.000.000).");
    expect(lineas[3]).toBe("Necesita atención: 6 casos abiertos. Los más viejos: Proveedor nuevo en Centro (Compras), hace 4 días; Pago sin factura en Cable (Egresos), hace 2 días.");
    expect(lineas[4]).toBe("Espera tu decisión: 1 nómina por autorizar y 2 propuestas de «Se aprueba solo» por activar.");
    // En pantalla no se dice «política» (docs/prd.md, «Palabras en pantalla»).
    for (const linea of lineas) expect(linea).not.toMatch(/pol[ií]tica/i);
  });

  it("cuando no hay nada, lo dice con palabras y no deja la línea vacía", () => {
    const lineas = lineasDelResumen({
      sedes: [{ nombre: "Centro", diasDeAtraso: 0 }], dias: 7, enviados: { documentos: 0, centavos: "0" }, aprobadosSolos: { documentos: 0, centavos: "0", politicas: [] },
      atencion: { abiertas: 0, masViejas: [] }, decision: { nominasPorAutorizar: 0, politicasPorActivar: 0 },
    });
    expect(lineas).toEqual([
      "Sedes al día: 1 de 1 (Centro).",
      "Enviado a World Office en los últimos 7 días: nada todavía.",
      "Se aprobó solo: nada. Ningún módulo se aprueba solo todavía.",
      "Necesita atención: nada abierto.",
      "Espera tu decisión: nada por ahora.",
    ]);
  });

  it("una redacción del modelo se acepta solo si conserva las cinco líneas y los mismos números de cada una", () => {
    const original = lineasDelResumen(CIFRAS);
    const buena = [
      "De las 3 sedes, 2 están al día (Cable y Centro); Circunvalar lleva 5 días de atraso.",
      "En los últimos 7 días se enviaron 41 documentos a World Office, por $ 123.456.000.",
      "Sin intervención se aprobaron 9 documentos por $ 32.100.000, con la política de Compras (regla confirmada 3 veces, proveedor conocido, hasta $ 2.000.000).",
      "Hay 6 casos que necesitan atención; los más viejos son un proveedor nuevo en Centro (hace 4 días) y un pago sin factura en Cable (hace 2 días).",
      "Te esperan 1 nómina por autorizar y 2 políticas por activar.",
    ];
    expect(redaccionValida(original, { lineas: buena })).toEqual(buena);
    expect(redaccionValida(original, JSON.stringify({ lineas: buena }))).toEqual(buena);
  });

  it("si el modelo cambia un monto, inventa una cifra, quita una línea o agrega un campo, la redacción se descarta", () => {
    const original = lineasDelResumen(CIFRAS);
    const conOtroMonto = original.map((l, k) => (k === 1 ? l.replace("123.456.000", "123.456.999") : l));
    const conCifraNueva = original.map((l, k) => (k === 4 ? `${l} Faltan 3 semanas para el cierre.` : l));
    const sinUnNumero = original.map((l, k) => (k === 0 ? "Casi todas las sedes están al día." : l));
    for (const mala of [{ lineas: conOtroMonto }, { lineas: conCifraNueva }, { lineas: sinUnNumero }, { lineas: original.slice(0, 4) }, { lineas: original, total: 5 }, { lineas: [...original.slice(0, 4), ""] }, "sin respuesta", null, undefined]) {
      expect(redaccionValida(original, mala), JSON.stringify(mala)).toBeNull();
    }
  });
});
