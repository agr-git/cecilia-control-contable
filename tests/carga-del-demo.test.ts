// Encargo del 24/11/2026 (D93): medir lo que escribe `pnpm demo` y frenarlo ante una base saturada.
// Funciones puras de scripts/_carga.ts: la diferencia entre dos medidas, el freno y la decisión de no resembrar.
import { describe, expect, it } from "vitest";
import type { Almacen } from "../app/api/doble-wo/_doble/servidor";
import { almacenConMemoria } from "../scripts/_almacen-en-memoria";
import { decidirCorrida, delataSaturacion, describirCarga, frenoDeLaApi, huellaDelCodigo, diferenciaDeCarga, esSaturacion, frenoDeLaBase, lsnABytes, type MedidaDeCarga } from "../scripts/_carga";

const medida = (m: Partial<MedidaDeCarga>): MedidaDeCarga => ({
  instante: 0, transacciones: 0, wal: "0/0", walGenerado: 0, archivosTemporales: 0, bytesTemporales: 0, filasEscritas: 0, llamadasCuadre: 0, llamadasCatalogo: 0, lecturasComprasWo: 0, temporalesComprasWo: 0, ...m,
});

describe("lsnABytes", () => {
  it("convierte la posición del WAL «alto/bajo» en bytes", () => {
    expect(lsnABytes("0/0")).toBe(0n);
    expect(lsnABytes("0/10")).toBe(16n);
    expect(lsnABytes("1/0")).toBe(4294967296n);
    expect(lsnABytes("2A/FF")).toBe(42n * 4294967296n + 255n);
  });
  it("rechaza lo que no es una posición", () => {
    expect(() => lsnABytes("nada")).toThrow();
  });
});

describe("diferenciaDeCarga", () => {
  // El WAL se cuenta con pg_stat_wal y no con la posición: con archive_timeout de 120 s la posición salta de segmento.
  it("resta las dos medidas y da el WAL en bytes y el tiempo en segundos", () => {
    const d = diferenciaDeCarga(
      medida({ instante: 1_000, transacciones: 100, wal: "0/1000", walGenerado: 500, archivosTemporales: 2, bytesTemporales: 50, filasEscritas: 10, llamadasCuadre: 5, llamadasCatalogo: 1, lecturasComprasWo: 3, temporalesComprasWo: 7 }),
      medida({ instante: 61_000, transacciones: 350, wal: "1/1000", walGenerado: 2_500, archivosTemporales: 2, bytesTemporales: 50, filasEscritas: 40, llamadasCuadre: 9, llamadasCatalogo: 4, lecturasComprasWo: 5, temporalesComprasWo: 7 }),
    );
    expect(d).toEqual({ segundos: 60, transacciones: 250, walBytes: 2_000, archivosTemporales: 0, bytesTemporales: 0, filasEscritas: 30, llamadasCuadre: 4, llamadasCatalogo: 3, lecturasComprasWo: 2, temporalesComprasWo: 0 });
  });
  it("un contador que se reinició en medio cuenta desde cero, no en negativo", () => {
    const d = diferenciaDeCarga(medida({ llamadasCuadre: 500 }), medida({ llamadasCuadre: 20 }));
    expect(d.llamadasCuadre).toBe(20);
  });
});

describe("esSaturacion", () => {
  it("reconoce el tiempo agotado de Postgres, el 504 y el 503", () => {
    expect(esSaturacion({ code: "57014" })).toBe(true);
    expect(esSaturacion({ status: 504 })).toBe(true);
    expect(esSaturacion({ status: 503 })).toBe(true);
    expect(esSaturacion({ code: "CONNECT_TIMEOUT" })).toBe(true);
  });
  it("no confunde un error de datos con saturación", () => {
    expect(esSaturacion({ code: "23505" })).toBe(false);
    expect(esSaturacion({ status: 400 })).toBe(false);
    expect(esSaturacion(null)).toBe(false);
  });
});

describe("frenoDeLaBase", () => {
  it("sigue si la consulta de humo responde rápido", () => {
    expect(frenoDeLaBase({ ms: 120 })).toEqual({ seguir: true });
  });
  it("se detiene si el humo tarda más que el tope", () => {
    const f = frenoDeLaBase({ ms: 9_000 }, 3_000);
    expect(f.seguir).toBe(false);
    if (!f.seguir) expect(f.motivo).toMatch(/9\.0 s/);
  });
  it("se detiene ante un 57014 o un 504 aunque haya sido rápido", () => {
    expect(frenoDeLaBase({ ms: 10, error: { code: "57014" } }).seguir).toBe(false);
    expect(frenoDeLaBase({ ms: 10, error: { status: 504 } }).seguir).toBe(false);
  });
});

describe("frenoDeLaApi", () => {
  it("se detiene si el ingreso responde 504 y lo dice", () => {
    const f = frenoDeLaApi({ ms: 300, error: { status: 504 } });
    expect(f.seguir).toBe(false);
    if (!f.seguir) expect(f.motivo).toMatch(/ingreso/);
  });
  it("sigue si el ingreso responde en menos de 6 s", () => {
    expect(frenoDeLaApi({ ms: 4_000 })).toEqual({ seguir: true });
  });
});

describe("decidirCorrida", () => {
  const marca = { entrada: "e1", estado: "s1" };
  it("con --desde-cero, siempre la corrida completa", () => {
    expect(decidirCorrida({ desdeCero: true, marca, entrada: "e1", estado: "s1" })).toBe("completa");
  });
  it("sin marca, la corrida completa", () => {
    expect(decidirCorrida({ desdeCero: false, marca: null, entrada: "e1", estado: "s1" })).toBe("completa");
  });
  it("si no cambió ni la entrada ni el estado que dejó la última corrida, no escribe nada", () => {
    expect(decidirCorrida({ desdeCero: false, marca, entrada: "e1", estado: "s1" })).toBe("nada");
  });
  it("si cambió el código o la siembra (la entrada), la corrida completa", () => {
    expect(decidirCorrida({ desdeCero: false, marca, entrada: "e2", estado: "s1" })).toBe("completa");
  });
  it("si alguien tocó la base después (un recorrido), la corrida completa", () => {
    expect(decidirCorrida({ desdeCero: false, marca, entrada: "e1", estado: "s2" })).toBe("completa");
  });
});

describe("almacenConMemoria (el doble dentro de una corrida del demo)", () => {
  const catalogoVacio = { empresas: [], terceros: [], cuentas: [], centrosCosto: [], bodegas: [], prefijos: [], formasPago: [], productos: [] };
  function falso() {
    const cuenta = { catalogo: 0, fallas: 0, registros: 0, ventas: 0 };
    const almacen = {
      catalogo: async () => (cuenta.catalogo++, catalogoVacio),
      tomarFalla: async () => (cuenta.fallas++, null),
      crearTercero: async () => 18001,
      ventas: async () => (cuenta.ventas++, [{ id: 7, tipo: "FV" }]), venta: async () => null, registros: async () => (cuenta.registros++, []), guardar: async () => null,
      editar: async () => true, borrar: async () => true, reprocesarDian: async () => true, escribir: async () => true,
    } as unknown as Almacen;
    return { cuenta, almacen };
  }
  it("lee el catálogo una sola vez mientras nadie crea un tercero", async () => {
    const { cuenta, almacen } = falso();
    const m = almacenConMemoria(almacen);
    await m.catalogo(); await m.catalogo(); await m.catalogo();
    expect(cuenta.catalogo).toBe(1);
  });
  it("crear un tercero obliga a leer el catálogo otra vez", async () => {
    const { cuenta, almacen } = falso();
    const m = almacenConMemoria(almacen);
    await m.catalogo();
    await m.crearTercero({ identificacion: "1", nombre: "x" });
    await m.catalogo();
    expect(cuenta.catalogo).toBe(2);
  });
  it("lee los registros de una familia una vez hasta que el doble escribe algo", async () => {
    const { cuenta, almacen } = falso();
    const m = almacenConMemoria(almacen);
    await m.registros("compra"); await m.registros("compra");
    expect(cuenta.registros).toBe(1);
    await m.registros("contable");
    expect(cuenta.registros).toBe(2);
    await m.guardar({} as Parameters<Almacen["guardar"]>[0]);
    await m.registros("compra");
    expect(cuenta.registros).toBe(3);
    await m.editar("compra", 1, {}); await m.registros("compra");
    await m.borrar("compra", 1); await m.registros("compra");
    await m.reprocesarDian(1); await m.registros("compra");
    expect(cuenta.registros).toBe(6);
  });
  it("lee las ventas del POS una vez y responde cada venta desde ahí", async () => {
    const { cuenta, almacen } = falso();
    const m = almacenConMemoria(almacen);
    await m.ventas();
    expect((await m.venta(7))?.id).toBe(7);
    expect(await m.venta(8)).toBeNull();
    expect(cuenta.ventas).toBe(1);
  });
  it("sin fallas armadas al empezar, no las vuelve a pedir en la corrida", async () => {
    const { cuenta, almacen } = falso();
    const m = almacenConMemoria(almacen);
    expect(await m.tomarFalla("consultar")).toBeNull();
    expect(await m.tomarFalla("consultar")).toBeNull();
    expect(await m.tomarFalla("crear")).toBeNull();
    expect(cuenta.fallas).toBe(2);
  });
});

describe("delataSaturacion", () => {
  it("reconoce el 57014 y el 504 dentro del mensaje de un paso del demo, y el tiempo agotado del doble", () => {
    expect(delataSaturacion(new Error("demo: no se pudo marcar la llave de demostración (57014)"))).toBe(true);
    expect(delataSaturacion(new Error("demo: no se pudo iniciar sesión como contador@cecilia.test (504)"))).toBe(true);
    expect(delataSaturacion(new Error("demo: no se pudieron leer las ventas: World Office no respondió a tiempo al leer las ventas del POS"))).toBe(true);
    // La API respondió 503 sin un error de Postgres (24/11, 08:00): el mensaje dice «sin código».
    expect(delataSaturacion(new Error("demo: no se pudieron leer las ventas: No se pudo guardar la lectura de ventas (sin código)."))).toBe(true);
  });
  it("no toma por saturación un error de datos", () => {
    expect(delataSaturacion(new Error("demo: la nómina no se pudo validar: falta el contador"))).toBe(false);
  });
});

describe("huellaDelCodigo", () => {
  const git = (cambios: string, diferencia = "") => (a: string[]) => (a[0] === "rev-parse" ? `arbol-${a[1]}` : a[0] === "status" ? cambios : a[0] === "diff" ? diferencia : "");
  it("con el árbol limpio, depende solo del árbol de cada carpeta", () => {
    expect(huellaDelCodigo(git(""))).toBe(huellaDelCodigo(git("")));
  });
  it("un cambio sin confirmar en el código cambia la huella", () => {
    expect(huellaDelCodigo(git(" M lib/x.ts", "+una línea"))).not.toBe(huellaDelCodigo(git("")));
    expect(huellaDelCodigo(git(" M lib/x.ts", "+una línea"))).not.toBe(huellaDelCodigo(git(" M lib/x.ts", "+otra línea")));
  });
});

describe("describirCarga", () => {
  const carga = diferenciaDeCarga(medida({}), medida({ instante: 2_000, walGenerado: 1_048_576, llamadasCuadre: 3 }));
  it("con las sentencias, dice las llamadas a comprobar_cuadre y al catálogo", () => {
    expect(describirCarga(carga).join("\n")).toMatch(/comprobar_cuadre: +3 llamadas/);
  });
  // 24/11/2026: `pnpm demo --medir` mide cada paso sin leer pg_stat_statements; un «0 llamadas» sería falso.
  it("sin las sentencias, no las nombra", () => {
    const lineas = describirCarga(carga, { sentencias: false }).join("\n");
    expect(lineas).toMatch(/WAL escrito: +1\.0 MB/);
    expect(lineas).not.toMatch(/comprobar_cuadre|doble_wo_catalogo|compras_wo/);
  });
});
