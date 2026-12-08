// R5 · Lectura de la foto de un soporte en papel con el modelo de lenguaje (lib/soportes/lectura.ts).
// Sin red ni base: el modelo es el grabado o uno falso. Lo que responde el modelo es texto sin confianza.
import { describe, expect, it } from "vitest";
import { armarMensajeDeClaude, modeloGrabado, type Modelo, type PeticionAlModelo } from "../lib/modelo";
import { huellaDeImagen, LECTURAS_GRABADAS } from "../lib/soportes/lectura-grabada";
import { ESQUEMA_JSON_DE_LECTURA, leerFoto, pesosACentavos, type LecturaDeFoto } from "../lib/soportes/lectura";
import { FOTOS_DEL_DEMO } from "../simulador/fotos-de-soportes";

const foto = (clave: string): { mime: "image/png"; base64: string } => {
  const f = FOTOS_DEL_DEMO.find((x) => x.clave === clave);
  if (!f) throw new Error(`No hay foto ${clave}`);
  return { mime: f.mime, base64: f.base64 };
};

const leida = (l: LecturaDeFoto): Extract<LecturaDeFoto, { ok: true }> => {
  if (!l.ok) throw new Error(`La lectura falló: ${l.motivo}`);
  return l;
};

// Un modelo falso que responde siempre lo mismo, y guarda lo que se le pidió.
const modeloQueResponde = (respuesta: unknown): Modelo & { pedidos: PeticionAlModelo[] } => {
  const pedidos: PeticionAlModelo[] = [];
  return { nombre: "falso", pedidos, pedir: (p) => (pedidos.push(p), Promise.resolve(respuesta)) };
};

const LECTURA_BUENA = {
  proveedor: "Ferretería La Tuerca",
  nit_o_cedula: "900555123-4",
  numero: "R-12",
  fecha: "2026-10-09",
  renglones: [{ descripcion: "Tornillos", cantidad: 10, valor: "5.000" }],
  subtotal: "5.000",
  iva: 0,
  total: "5.000",
  forma_pago: "Efectivo",
  trae_cufe_o_qr: false,
  cufe: null,
};

describe("fotos del demo", () => {
  it("son tres PNG distintos y deterministas", async () => {
    expect(FOTOS_DEL_DEMO.map((f) => f.clave)).toEqual(["recibo-caja-menor-centro", "cuenta-de-cobro-cable", "factura-con-cufe"]);
    for (const f of FOTOS_DEL_DEMO) {
      const bytes = Buffer.from(f.base64, "base64");
      expect(bytes.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      expect(f.mime).toBe("image/png");
    }
    expect(new Set(FOTOS_DEL_DEMO.map((f) => f.base64)).size).toBe(3);
    const otraVez = await import("../simulador/fotos-de-soportes");
    expect(otraVez.generarFotosDelDemo().map((f) => f.base64)).toEqual(FOTOS_DEL_DEMO.map((f) => f.base64));
  });

  it("sus huellas son las de la tabla grabada", () => {
    const huellas = FOTOS_DEL_DEMO.map((f) => huellaDeImagen(f.base64)).sort();
    expect(huellas).toEqual(Object.keys(LECTURAS_GRABADAS).sort());
  });
});

describe("leerFoto con el modelo grabado", () => {
  const grabado = modeloGrabado();

  it("el recibo de caja menor de Centro: lo que no pudo leer (el número) queda vacío", async () => {
    const l = leida(await leerFoto(grabado, [foto("recibo-caja-menor-centro")]));
    expect(l.modelo).toBe(grabado.nombre);
    expect(l.datos).toEqual({
      proveedor_nombre: "Papelería El Lápiz",
      proveedor_identificacion: "900555123-4",
      fecha: "2026-10-06",
      renglones: [
        { descripcion: "Resma de papel carta", cantidad: "1", valor: "1580000" },
        { descripcion: "Esferos negros", cantidad: "2", valor: "800000" },
      ],
      concepto: "Resma de papel carta, Esferos negros",
      subtotal: "2380000",
      iva: "0",
      valor: "2380000",
      forma_pago: "efectivo",
      trae_cufe: false,
    });
    expect(l.datos.numero).toBeUndefined();
    expect(l.leidos).not.toContain("numero");
    expect([...l.leidos].sort()).toEqual(["concepto", "fecha", "forma_pago", "iva", "proveedor_identificacion", "proveedor_nombre", "subtotal", "valor"]);
  });

  it("la cuenta de cobro de Cable", async () => {
    const l = leida(await leerFoto(grabado, [foto("cuenta-de-cobro-cable")]));
    expect(l.datos.proveedor_identificacion).toBe("79456123");
    expect(l.datos.fecha).toBe("2026-10-07");
    expect(l.datos.valor).toBe("18000000");
    expect(l.datos.concepto).toBe("Mantenimiento de la campana extractora");
    expect(l.datos.forma_pago).toBe("transferencia");
    expect(l.datos.trae_cufe).toBe(false);
    expect([...l.leidos].sort()).toEqual(["concepto", "fecha", "forma_pago", "iva", "numero", "proveedor_identificacion", "proveedor_nombre", "subtotal", "valor"]);
  });

  it("la factura con CUFE", async () => {
    const l = leida(await leerFoto(grabado, [foto("factura-con-cufe")]));
    expect(l.datos.trae_cufe).toBe(true);
    expect(l.datos.cufe).toMatch(/^[0-9a-f]{96}$/);
    expect(l.datos.proveedor_nombre).toBe("Distribuidora La Cosecha S.A.S.");
    expect(l.datos.proveedor_identificacion).toBe("901887412-6");
    expect(l.datos.valor).toBe("11662000");
    expect(l.datos.iva).toBe("1862000");
  });

  it("una foto que no conoce: rechaza, como un modelo caído", async () => {
    const otra = { mime: "image/png" as const, base64: Buffer.from("no es una foto del demo").toString("base64") };
    expect(await leerFoto(grabado, [otra])).toEqual({ ok: false, motivo: "sin_respuesta" });
  });

  it("sin imágenes sigue respondiendo lo de antes: botiquín → 519530", async () => {
    const respuesta = await grabado.pedir({ sistema: "", usuario: "Renglón de la factura: Botiquín de primeros auxilios tipo A\n\nCentros de costo posibles:\n- CC01: Centro" }, {});
    expect(JSON.parse(String(respuesta))).toEqual({ cuenta: "519530", centro_costo: "CC01" });
  });
});

describe("leerFoto sin modelo o con un modelo que falla", () => {
  it("sin modelo: sin_modelo, sin llamar a nadie", async () => {
    expect(await leerFoto(null, [foto("recibo-caja-menor-centro")])).toEqual({ ok: false, motivo: "sin_modelo" });
  });

  it("sin imágenes: sin_modelo, sin llamar al modelo", async () => {
    const m = modeloQueResponde(JSON.stringify(LECTURA_BUENA));
    expect(await leerFoto(m, [])).toEqual({ ok: false, motivo: "sin_modelo" });
    expect(m.pedidos).toHaveLength(0);
  });

  it("un modelo que rechaza: sin_respuesta", async () => {
    const m: Modelo = { nombre: "caído", pedir: () => Promise.reject(new Error("caído")) };
    expect(await leerFoto(m, [foto("recibo-caja-menor-centro")])).toEqual({ ok: false, motivo: "sin_respuesta" });
  });

  it("un modelo que tarda: sin_respuesta", async () => {
    const m: Modelo = { nombre: "lento", pedir: () => new Promise(() => {}) };
    expect(await leerFoto(m, [foto("recibo-caja-menor-centro")], { tiempoMs: 20 })).toEqual({ ok: false, motivo: "sin_respuesta" });
  });

  it("basura: respuesta_invalida", async () => {
    for (const basura of ["no es json", "[1,2,3]", "null", 42, JSON.stringify({ ...LECTURA_BUENA, cuenta: "519530" })]) {
      expect(await leerFoto(modeloQueResponde(basura), [foto("recibo-caja-menor-centro")])).toEqual({ ok: false, motivo: "respuesta_invalida" });
    }
  });
});

describe("validación campo por campo", () => {
  const leer = async (cambio: Record<string, unknown>) =>
    leida(await leerFoto(modeloQueResponde(JSON.stringify({ ...LECTURA_BUENA, ...cambio })), [foto("recibo-caja-menor-centro")]));

  it("la petición lleva la imagen, el esquema y pide no inventar", async () => {
    const m = modeloQueResponde(JSON.stringify(LECTURA_BUENA));
    await leerFoto(m, [foto("recibo-caja-menor-centro")]);
    expect(m.pedidos[0]?.imagenes).toHaveLength(1);
    expect(m.pedidos[0]?.sistema).toMatch(/no inventes/i);
  });

  it("un total negativo se descarta y el resto queda", async () => {
    const l = await leer({ total: "-5.000" });
    expect(l.datos.valor).toBeUndefined();
    expect(l.leidos).not.toContain("valor");
    expect(l.datos.proveedor_nombre).toBe("Ferretería La Tuerca");
    expect(l.datos.subtotal).toBe("500000");
  });

  it("decimales raros o números con coma flotante de más se descartan", async () => {
    expect((await leer({ total: "5.000,123" })).datos.valor).toBeUndefined();
    expect((await leer({ total: 5000.125 })).datos.valor).toBeUndefined();
    expect((await leer({ total: "cinco mil" })).datos.valor).toBeUndefined();
    expect((await leer({ total: "5.00.0" })).datos.valor).toBeUndefined();
    expect((await leer({ total: true })).datos.valor).toBeUndefined();
  });

  it("una fecha imposible o un NIT con letras se descartan", async () => {
    const l = await leer({ fecha: "2026-02-30", nit_o_cedula: "ABC123" });
    expect(l.datos.fecha).toBeUndefined();
    expect(l.datos.proveedor_identificacion).toBeUndefined();
    expect(l.datos.valor).toBe("500000");
  });

  it("normaliza la fecha y recorta textos largos", async () => {
    const l = await leer({ fecha: "9/10/2026", proveedor: `  ${"x".repeat(500)}  ` });
    expect(l.datos.fecha).toBe("2026-10-09");
    expect(l.datos.proveedor_nombre?.length).toBeLessThanOrEqual(120);
  });

  it("un renglón malo se descarta; los demás quedan", async () => {
    const l = await leer({ renglones: [{ descripcion: "Tornillos", cantidad: 10, valor: "5.000" }, { descripcion: "", cantidad: 1, valor: "-3" }, "basura"] });
    expect(l.datos.renglones).toEqual([{ descripcion: "Tornillos", cantidad: "10", valor: "500000" }]);
  });

  it("un CUFE leído marca la foto como factura electrónica", async () => {
    const l = await leer({ trae_cufe_o_qr: false, cufe: "A".repeat(96) });
    expect(l.datos.trae_cufe).toBe(true);
    expect(l.datos.cufe).toBe("a".repeat(96));
  });

  it("todo nulo: lectura válida y nada leído", async () => {
    const vacia = Object.fromEntries(Object.keys(LECTURA_BUENA).map((k) => [k, null]));
    const l = await leer({ ...vacia, renglones: [] });
    expect(l.leidos).toEqual([]);
    expect(l.datos).toEqual({});
  });
});

describe("pesosACentavos", () => {
  it("acepta las formas de escribir pesos colombianos", () => {
    expect(pesosACentavos("23.800")).toBe("2380000");
    expect(pesosACentavos("23800")).toBe("2380000");
    expect(pesosACentavos(23800)).toBe("2380000");
    expect(pesosACentavos("$ 23.800,00")).toBe("2380000");
    expect(pesosACentavos("$23,800.50")).toBe("2380050");
    expect(pesosACentavos("1.234.567")).toBe("123456700");
    expect(pesosACentavos("23800,5")).toBe("2380050");
    expect(pesosACentavos(0)).toBe("0");
  });
  it("rechaza lo demás", () => {
    for (const malo of ["-1", -1, "", "abc", "1.2.3", "23.800,123", 1.005, Number.NaN, Infinity, null, "1e5", "1.000.000.000.000.000"]) {
      expect(pesosACentavos(malo)).toBeNull();
    }
  });
});

describe("armarMensajeDeClaude", () => {
  it("sin imágenes, el mensaje es el texto de siempre", () => {
    const m = armarMensajeDeClaude("claude-haiku-5-5", { sistema: "s", usuario: "u" }, { type: "object" });
    expect(m.messages).toEqual([{ role: "user", content: "u" }]);
    expect(m.max_tokens).toBe(1024);
    expect(m.output_config).toEqual({ format: { type: "json_schema", schema: { type: "object" } } });
  });

  it("con imágenes, bloques image y luego text, con el esquema de la lectura", () => {
    const f = foto("recibo-caja-menor-centro");
    const m = armarMensajeDeClaude("claude-haiku-5-5", { sistema: "s", usuario: "u", imagenes: [f], maxTokens: 2048 }, ESQUEMA_JSON_DE_LECTURA);
    expect(m.messages).toEqual([
      { role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/png", data: f.base64 } }, { type: "text", text: "u" }] },
    ]);
    expect(m.max_tokens).toBe(2048);
    expect(m.system).toBe("s");
    expect(m.output_config).toEqual({ format: { type: "json_schema", schema: ESQUEMA_JSON_DE_LECTURA } });
  });
});
