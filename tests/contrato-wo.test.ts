// R1: el conector y el doble hablan el contrato real de World Office (docs/wo/openapi.json), sin base y sin red.
// Las rutas y los obligatorios se leen del OpenAPI en la prueba misma: si alguien inventa una ruta o deja de
// mandar un campo obligatorio, esto falla. El conector es el cliente HTTP real; su `fetch` entrega la petición
// al manejador del doble con un almacén en memoria.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { atender, RUTAS_DEL_DOBLE } from "../app/api/doble-wo/_doble/servidor";
import { filtro, paginacion } from "../conector-wo/cliente";
import { armarSalida, SinCambiosEnWo, SinRutaEnWo, type DocumentoParaCuerpo } from "../conector-wo/cuerpos";
import { esquemaSalida } from "../conector-wo/esquemas";
import { RUTAS, traducir } from "../conector-wo/rutas";
import { dePesos } from "../nucleo/dinero";
import { BASE, egreso, IDS, montar, SEDE, TOKEN } from "./_doble";

interface Especificacion {
  paths: Record<string, Record<string, unknown>>;
  components: { schemas: Record<string, { required?: string[] }> };
}
const OPENAPI = JSON.parse(readFileSync("docs/wo/openapi.json", "utf8")) as Especificacion;
const existe = (metodo: string, ruta: string): boolean => Boolean(OPENAPI.paths[ruta]?.[metodo.toLowerCase()]);
const obligatorios = (esquema: string): string[] => OPENAPI.components.schemas[esquema]?.required ?? [];

describe("rutas: solo las del OpenAPI, más las de /demo/", () => {
  it("ninguna ruta de conector-wo/rutas.ts falta en docs/wo/openapi.json con su método", () => {
    expect(Object.keys(RUTAS).length).toBeGreaterThanOrEqual(19);
    for (const [operacion, { metodo, ruta }] of Object.entries(RUTAS)) {
      expect(ruta.startsWith("/demo/") || existe(metodo, ruta), `${operacion}: ${metodo} ${ruta}`).toBe(true);
    }
  });

  it("toda ruta que responde el doble, fuera de /demo/, existe en el OpenAPI con su método", () => {
    expect(RUTAS_DEL_DOBLE.some((r) => r.ruta.startsWith("/demo/"))).toBe(true);
    for (const { metodo, ruta } of RUTAS_DEL_DOBLE) {
      if (ruta.startsWith("/demo/")) continue;
      expect(existe(metodo, ruta), `${metodo} ${ruta}`).toBe(true);
    }
  });

  it("una ruta inventada o con otro método no la atiende el doble", async () => {
    const { pedir } = montar();
    expect((await pedir("POST", "/compras/crearDocumentoCompra", {})).status).toBe(404);
    expect((await pedir("POST", "/api/v1/contabilidad/crearComprobanteContable", {})).status).toBe(404);
    expect((await pedir("GET", "/api/v1/contabilidad/crearDocContable")).status).toBe(405);
  });

  it("la traducción de los tipos internos: CC sale como NC o NO, NB y el sobrante no salen, AI es SA", () => {
    expect(traducir("CE")).toEqual({ operacion: "crearDocContable", codigoDocumento: "CE" });
    expect(traducir("CC", { modulo: "conciliacion" })).toEqual({ operacion: "crearDocContable", codigoDocumento: "NC" });
    expect(traducir("CC", { modulo: "nomina" })).toEqual({ operacion: "crearDocContable", codigoDocumento: "NO" });
    // R38 (D120 [S]): la liquidación de las prestaciones es una nota contable, no la nómina del mes.
    expect(traducir("CC", { modulo: "nomina", prestacion: true })).toEqual({ operacion: "crearDocContable", codigoDocumento: "NC" });
    expect(traducir("NB")).toBeNull();
    expect(traducir("AI", { faltante: true })).toEqual({ operacion: "crearSalidaAlmacen", codigoDocumento: "SA" });
    expect(traducir("AI", { faltante: false })).toBeNull();
    // Desde R2 una compra causada por World Office solo sale como corrección.
    expect(traducir("FC")).toEqual({ operacion: "editarCompra", codigoDocumento: "FC" });
    expect(traducir("NC")).toEqual({ operacion: "editarCompra", codigoDocumento: "NCC" });
  });
});

describe("prohibición 10: un solo escritor por tipo de documento (R2; R5 suma el documento soporte)", () => {
  it("ninguna operación del conector crea una factura de compra ni una venta", () => {
    expect(Object.keys(RUTAS).filter((o) => /crear.*(compra|venta)/i.test(o))).toEqual([]);
    expect(Object.values(RUTAS).filter((r) => /crearDocumentoVenta|facturaElectronica/.test(r.ruta))).toEqual([]);
    // R5: la única operación que usa crearCompra es la del documento soporte.
    expect(Object.entries(RUTAS).filter(([, r]) => /crearCompra/.test(r.ruta)).map(([o]) => o)).toEqual(["crearDocumentoSoporte"]);
    for (const tipo of ["FC", "NC", "NCC", "NDC", "CE", "CC", "AI", "NB", "FV", "SA"]) {
      for (const contexto of [{}, { modulo: "compras" }, { modulo: "nomina" }, { faltante: true }, { codigoSoporte: "FC" }]) {
        expect(traducir(tipo, contexto)?.operacion, tipo).not.toBe("crearDocumentoSoporte");
      }
    }
  });

  it("la cola no acepta una salida que cree una compra con factura electrónica", () => {
    const cuerpo = { documentoTipo: "FC", fecha: "2026-10-05", idEmpresa: 1, idFormaPago: 1, idMoneda: 1, idTerceroExterno: 101, idTerceroInterno: 100, prefijo: 601, reglones: [{ idInventario: 501, unidadMedida: "UND", cantidad: 1, valorUnitario: 1, idBodega: 401, idCentroCosto: 301 }] };
    expect(esquemaSalida.safeParse({ operacion: "crearCompra", codigoDocumento: "FC", prefijoExterno: "PLT-FC", numeroExterno: "7", cuerpo }).success).toBe(false);
    // Ni disfrazada de documento soporte: con un tipo de compra (FC, NCC, NDC, REMC, DREMC, OC) la cola la rechaza.
    for (const tipo of ["FC", "NCC", "NDC", "REMC", "DREMC", "OC"]) {
      expect(esquemaSalida.safeParse({ operacion: "crearDocumentoSoporte", codigoDocumento: tipo, prefijoExterno: "PLT-DS", numeroExterno: "7", cuerpo: { ...cuerpo, documentoTipo: tipo } }).success, tipo).toBe(false);
    }
    expect(esquemaSalida.safeParse({ operacion: "crearDocumentoSoporte", codigoDocumento: "DS", prefijoExterno: "PLT-DS", numeroExterno: "7", cuerpo: { ...cuerpo, documentoTipo: "FC" } }).success).toBe(false);
  });

  it("una factura de compra sin id de World Office no tiene cuerpo: la plataforma no la crea", () => {
    expect(() => armarSalida({
      modulo: "compras", prefijo: "PLT", numero: 7, tipo_documento: "FC", fecha: "2026-10-05", tercero: "900100004", concepto: "Compra",
      lineas: [{ cuenta: "143505", tercero: "900100004", centro_costo: "CC-01", descripcion: "Papa", debito: dePesos(100n), credito: 0n }, { cuenta: "220505", tercero: "900100004", centro_costo: "CC-01", descripcion: "Proveedor", debito: 0n, credito: dePesos(100n) }],
    }, SEDE, IDS)).toThrow(SinRutaEnWo);
  });
});

describe("cuerpos: los obligatorios de la especificación", () => {
  const contable = obligatorios("CrearDocumentoRecaudosAPI");
  const asiento = obligatorios("CrearMovimientoContableAPI");
  const encabezado = obligatorios("CrearDocumentoEncabezadoPojo");
  const renglon = obligatorios("CrearDocumentoMovimientoInventarioPojo");

  it("la especificación sí declara esos obligatorios", () => {
    expect(contable).toEqual(expect.arrayContaining(["documentoTipo", "fecha", "empresaId", "terceroId"]));
    expect(asiento).toEqual(expect.arrayContaining(["cuentaContableId", "valorDebito", "valorCredito", "fechaVencimiento", "formaPago"]));
    expect(encabezado).toEqual(expect.arrayContaining(["reglones", "idTerceroExterno", "prefijo"]));
    expect(renglon).toEqual(expect.arrayContaining(["idInventario", "idBodega", "idCentroCosto"]));
  });

  it.each([
    ["comprobante de egreso", egreso(), "CE"],
    ["nota de contabilidad de un datáfono", egreso({ tipo_documento: "CC", modulo: "conciliacion" }), "NC"],
    ["nómina", egreso({ tipo_documento: "CC", modulo: "nomina" }), "NO"],
    ["prestaciones de nómina (R38, D120)", egreso({ tipo_documento: "CC", modulo: "nomina", datos: { liquidacion: "prima" } }), "NC"],
  ] as const)("%s: CrearDocumentoRecaudosAPI con asientos CrearMovimientoContableAPI", (_, documento, tipo) => {
    const salida = armarSalida(documento, SEDE, IDS);
    expect(salida.operacion).toBe("crearDocContable");
    const cuerpo = salida.cuerpo as unknown as Record<string, unknown>;
    for (const campo of contable) expect(cuerpo, campo).toHaveProperty(campo);
    expect(cuerpo).not.toHaveProperty("numero"); // crearDocContable no acepta número
    expect(cuerpo.documentoTipo).toBe(tipo);
    const asientos = cuerpo.asientos as Record<string, unknown>[];
    expect(asientos).toHaveLength(2);
    for (const a of asientos) for (const campo of asiento) expect(a, campo).toHaveProperty(campo);
    // Todo va por id, y los montos en decimales solo aquí.
    expect(asientos[0]).toMatchObject({ cuentaContableId: 202, terceroId: 101, centroCostosId: 301, valorDebito: 396620, valorCredito: 0 });
    // La marca de la llave va al inicio del concepto.
    expect(String(cuerpo.concepto)).toMatch(/^\[PLT-(CE|CC)-1\] /);
  });

  it("faltante de inventario: CrearDocumentoEncabezadoPojo con SA y un renglón por id", () => {
    const salida = armarSalida({
      modulo: "inventarios", prefijo: "PLT", numero: 4, tipo_documento: "AI", fecha: "2026-10-31", tercero: "900999999", concepto: "Ajuste de papa",
      lineas: [{ cuenta: "510506", tercero: null, centro_costo: "CC-01", descripcion: "Merma", debito: dePesos(12_500n), credito: 0n }, { cuenta: "143505", tercero: null, centro_costo: "CC-01", descripcion: "Inventario", debito: 0n, credito: dePesos(12_500n) }],
      datos: { producto: "P-PAPA", diferencia_milesimas: "2500" },
    }, SEDE, IDS);
    expect(salida).toMatchObject({ operacion: "crearSalidaAlmacen", codigoDocumento: "SA", prefijoExterno: "PLT-AI", numeroExterno: "4" });
    const cuerpo = salida.cuerpo as unknown as Record<string, unknown>;
    for (const campo of encabezado) expect(cuerpo, campo).toHaveProperty(campo);
    const reglones = cuerpo.reglones as Record<string, unknown>[];
    for (const r of reglones) for (const campo of renglon) expect(r, campo).toHaveProperty(campo);
    expect(reglones[0]).toMatchObject({ idInventario: 502, unidadMedida: "KG", cantidad: 2.5, valorUnitario: 5000, idBodega: 401, idCentroCosto: 301 });
  });

  // R2: la compra causada por World Office sale solo como corrección, con su id y el id de cada renglón.
  const compraCausada = (centroDelRenglon: string | null) => ({
    modulo: "compras", prefijo: "PLT", numero: 7, tipo_documento: "FC", fecha: "2026-10-05", tercero: "900100004", concepto: "Compra",
    lineas: [{ cuenta: "143505", tercero: "900100004", centro_costo: "CC-01", descripcion: "Papa", debito: dePesos(280_000n), credito: 0n }, { cuenta: "220505", tercero: "900100004", centro_costo: "CC-01", descripcion: "Proveedor", debito: 0n, credito: dePesos(280_000n) }],
    datos: {
      id_wo: "7002", tipo_wo: "FC", proveedor_id_wo: "101", id_prefijo: "601", concepto_wo: "Papa y cebolla", correccion: centroDelRenglon === "CC-01" ? "no" : "si",
      renglones_wo: JSON.stringify([{ id: 9001, producto: "P-PAPA", producto_id_wo: 502, unidad: "KG", cantidad: "100", valor_unitario: "280000", valor: "28000000", centro_costo: centroDelRenglon, bodega: "BOD-01", descripcion: "Papa" }]),
    },
  });

  it("corrección de una compra causada: editarCompra con el id, el mismo concepto y el centro de costo nuevo en cada renglón", () => {
    const salida = armarSalida(compraCausada("CC-00"), SEDE, IDS);
    expect(salida).toMatchObject({ operacion: "editarCompra", codigoDocumento: "FC", idCompra: 7002 });
    const cuerpo = salida.cuerpo as unknown as Record<string, unknown>;
    for (const campo of encabezado) expect(cuerpo, campo).toHaveProperty(campo);
    expect(cuerpo).toMatchObject({ id: 7002, documentoTipo: "FC", idTerceroExterno: 101, prefijo: 601, concepto: "Papa y cebolla" });
    expect(cuerpo.reglones).toEqual([{ id: 9001, idInventario: 502, unidadMedida: "KG", cantidad: 100, valorUnitario: 2800, valorTotal: 280000, idBodega: 401, idCentroCosto: 301, concepto: "Papa" }]);
    for (const r of cuerpo.reglones as Record<string, unknown>[]) for (const campo of renglon) expect(r, campo).toHaveProperty(campo);
  });

  it("una compra causada sin cambios no tiene nada que enviar: ya está en World Office", () => {
    expect(() => armarSalida(compraCausada("CC-01"), SEDE, IDS)).toThrow(SinCambiosEnWo);
  });

  it("el gasto bancario (NB) y el sobrante de inventario no tienen ruta: no se arma su cuerpo", () => {
    expect(() => armarSalida(egreso({ tipo_documento: "NB", modulo: "conciliacion" }), SEDE, IDS)).toThrow(SinRutaEnWo);
    expect(() => armarSalida({ ...egreso({ tipo_documento: "AI", modulo: "inventarios" }), datos: { producto: "P-PAPA", diferencia_milesimas: "-1000" } }, SEDE, IDS)).toThrow(SinRutaEnWo);
  });

  it("un cuerpo descuadrado no se arma", () => {
    expect(() => armarSalida(egreso({ debito: 100n }), SEDE, IDS)).toThrow(/descuadrado/i);
  });
});

// R5: el documento soporte de un no obligado a facturar sale por crearCompra con el tipo del parámetro (SUPUESTO),
// un renglón por soporte con el producto de concepto de su cuenta, y prefijo y número externos para no salir dos veces.
// La nota de contabilidad de caja menor sale por crearDocContable con la marca en el concepto.
describe("R5: documento soporte y nota de contabilidad de soportes", () => {
  const documentoSoporte = (cambios: Partial<DocumentoParaCuerpo> = {}): DocumentoParaCuerpo => ({
    modulo: "compras", prefijo: "PLT", numero: 31, tipo_documento: "DS", fecha: "2026-10-11", tercero: "900100004", concepto: "Soportes de la semana",
    lineas: [
      { cuenta: "143505", tercero: "900100004", centro_costo: "CC-01", descripcion: "Mantenimiento de la campana", debito: dePesos(180_000n), credito: 0n },
      { cuenta: "143505", tercero: "900100004", centro_costo: "CC-01", descripcion: "Cambio de filtro", debito: dePesos(60_000n), credito: 0n },
      { cuenta: "220505", tercero: "900100004", centro_costo: "CC-01", descripcion: "Por pagar", debito: 0n, credito: dePesos(240_000n) },
    ],
    datos: { codigo_wo: "DS" },
    ...cambios,
  });

  it("el tipo DS se traduce a crearDocumentoSoporte con el código del parámetro; sin código válido no sale", () => {
    expect(traducir("DS", { codigoSoporte: "DS" })).toEqual({ operacion: "crearDocumentoSoporte", codigoDocumento: "DS" });
    expect(traducir("DS", { codigoSoporte: "FC" })).toBeNull();
    expect(traducir("DS")).toBeNull();
    expect(traducir("CC", { modulo: "compras" })).toEqual({ operacion: "crearDocContable", codigoDocumento: "NC" });
  });

  it("CrearDocumentoEncabezadoPojo con un renglón por soporte, el producto de su cuenta y prefijo y número externos", () => {
    const salida = armarSalida(documentoSoporte(), SEDE, IDS);
    expect(salida).toMatchObject({ operacion: "crearDocumentoSoporte", codigoDocumento: "DS", prefijoExterno: "PLT-DS", numeroExterno: "31" });
    const cuerpo = salida.cuerpo as unknown as Record<string, unknown>;
    for (const campo of obligatorios("CrearDocumentoEncabezadoPojo")) expect(cuerpo, campo).toHaveProperty(campo);
    expect(cuerpo).toMatchObject({ documentoTipo: "DS", idTerceroExterno: 101, prefijo: 601, prefijoExterno: "PLT-DS", numeroExterno: "31" });
    expect(String(cuerpo.concepto)).toMatch(/^\[PLT-DS-31\]/);
    expect(cuerpo.reglones).toEqual([
      { idInventario: 501, unidadMedida: "UND", cantidad: 1, valorUnitario: 180000, valorTotal: 180000, idBodega: 401, idCentroCosto: 301, concepto: "Mantenimiento de la campana" },
      { idInventario: 501, unidadMedida: "UND", cantidad: 1, valorUnitario: 60000, valorTotal: 60000, idBodega: 401, idCentroCosto: 301, concepto: "Cambio de filtro" },
    ]);
    for (const r of cuerpo.reglones as Record<string, unknown>[]) for (const campo of obligatorios("CrearDocumentoMovimientoInventarioPojo")) expect(r, campo).toHaveProperty(campo);
  });

  it("el doble acepta el documento soporte y el mismo número no sale dos veces (DUPLICATE_KEY)", async () => {
    const { conector, almacen } = montar();
    const salida = armarSalida(documentoSoporte(), SEDE, IDS);
    expect(await conector.buscarEnviado(salida)).toEqual({ tipo: "no_existe" });
    expect((await conector.enviar(salida)).tipo).toBe("confirmado");
    expect(await conector.enviar(salida)).toMatchObject({ tipo: "rechazado", codigo: "DUPLICATE_KEY" });
    expect((await conector.enviar(salida, { reenvio: true })).tipo).toBe("ya_recibido");
    expect((await conector.buscarEnviado(salida)).tipo).toBe("existe");
    expect(almacen.documentos()).toHaveLength(1);
  });

  it("la NC de caja menor lleva la marca en el concepto y no sale dos veces: la búsqueda por la marca la encuentra", async () => {
    const { conector, almacen } = montar();
    const nc = armarSalida(egreso({ modulo: "compras", tipo_documento: "CC", numero: 12, tercero: "900999999" }), SEDE, IDS);
    expect(nc).toMatchObject({ operacion: "crearDocContable", codigoDocumento: "NC", marca: "[PLT-CC-12]" });
    expect((await conector.enviar(nc)).tipo).toBe("confirmado");
    expect((await conector.buscarEnviado(nc)).tipo).toBe("existe");
    expect(almacen.documentos()).toHaveLength(1);
  });
});

describe("respuestas y comportamiento del doble con el contrato real", () => {
  it("crearDocContable cuadrado devuelve 201 con data.id y data.numero, que asigna el doble", async () => {
    const { pedir, almacen } = montar();
    const salida = armarSalida(egreso(), SEDE, IDS);
    const respuesta = await pedir("POST", "/api/v1/contabilidad/crearDocContable", salida.cuerpo);
    expect(respuesta.status).toBe(201);
    const json = (await respuesta.json()) as { status: string; data: { id: number; numero: number } };
    expect(json.status).toBe("CREATED");
    expect(json.data.id).toBeGreaterThan(0);
    expect(json.data.numero).toBe(1);
    const otra = (await (await pedir("POST", "/api/v1/contabilidad/crearDocContable", armarSalida(egreso({ numero: 2 }), SEDE, IDS).cuerpo)).json()) as { data: { numero: number } };
    expect(otra.data.numero).toBe(2);
    expect(almacen.documentos()).toHaveLength(2);
  });

  it("crearDocContable descuadrado se rechaza y no se guarda", async () => {
    const { pedir, almacen } = montar();
    const cuerpo = structuredClone(armarSalida(egreso(), SEDE, IDS).cuerpo) as { asientos: { valorDebito: number }[] };
    cuerpo.asientos[0]!.valorDebito = 1;
    const respuesta = await pedir("POST", "/api/v1/contabilidad/crearDocContable", cuerpo);
    expect(respuesta.status).toBe(400);
    expect(almacen.documentos()).toHaveLength(0);
  });

  it("sin un obligatorio, el doble responde ProblemDetail y el conector lo entrega como rechazo", async () => {
    const { pedir } = montar();
    const respuesta = await pedir("POST", "/api/v1/contabilidad/crearDocContable", { fecha: "2026-10-05" });
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ status: 400, title: expect.any(String), detail: expect.stringMatching(/documentoTipo|empresaId|terceroId/) });
  });

  it("listarDocumentoCompra sin el filtro de tipo responde error; con FC trae las causadas desde la DIAN en data.content, paginadas", async () => {
    const { pedir, conector } = montar();
    const sin = await pedir("POST", "/api/v1/compra/listarDocumentoCompra", paginacion([]));
    expect(sin.status).toBe(400);
    const pagina = await conector.listar("listarDocumentoCompra", paginacion([filtro("documentoTipo.codigoDocumento", "FC")], 0, 2));
    expect(pagina).toMatchObject({ tipo: "pagina", total: 3, paginas: 2 });
    if (pagina.tipo !== "pagina") return;
    expect(pagina.filas).toHaveLength(2);
    expect(pagina.filas[0]).toMatchObject({ id: 7001, modoGeneracionDocumento: "AUTOMATICO", senContabilizado: true, prefijo: "LP", numero: 1042 });
    const segunda = await conector.listar("listarDocumentoCompra", paginacion([filtro("documentoTipo.codigoDocumento", "FC")], 1, 2));
    expect(segunda.tipo === "pagina" && segunda.filas.map((f) => f.id)).toEqual([7003]);
    // getComprasId responde 202 con el encabezado.
    const una = await pedir("GET", "/api/v1/compra/getComprasId/7002");
    expect(una.status).toBe(202);
    expect(await una.json()).toMatchObject({ data: { id: 7002, numero: 88, senContabilizado: true } });
  });

  it("una compra en «Error al crear» no aparece en ningún listado real y sí después de /demo/reprocesarDian", async () => {
    const { pedir, conector } = montar();
    const ids = async (): Promise<unknown[]> => {
      const pagina = await conector.listar("listarDocumentoCompra", paginacion([filtro("documentoTipo.codigoDocumento", "FC")], 0, 50));
      return pagina.tipo === "pagina" ? pagina.filas.map((f) => f.id) : [];
    };
    expect(await ids()).not.toContain(7004);
    expect((await pedir("GET", "/api/v1/compra/getComprasId/7004")).status).toBe(404);
    for (const operacion of ["listarDocContable", "listarDocumentoSalidaAlmacen", "listarDocumentoVenta"] as const) {
      const otra = await conector.listar(operacion, paginacion([filtro("documentoTipo.codigoDocumento", "FC")]));
      expect(otra.tipo === "pagina" ? otra.filas.map((f) => f.id) : []).not.toContain(7004);
    }
    const reprocesada = await pedir("POST", "/demo/reprocesarDian", { id: 7004 });
    expect(reprocesada.status).toBe(200);
    expect(await ids()).toContain(7004);
    expect(await ids()).not.toContain(7005);
  });

  it("editarCompra corrige una compra causada y cambia su fecha de modificación", async () => {
    const { conector, pedir } = montar();
    const antes = (await (await pedir("GET", "/api/v1/compra/getComprasId/7001")).json()) as { data: { fechaModificacion: string } };
    const resultado = await conector.editarCompra({
      id: 7001, documentoTipo: "FC", fecha: "2026-10-03", idEmpresa: 1, idFormaPago: 1, idMoneda: 1, idTerceroExterno: 102, idTerceroInterno: 100, prefijo: 601, concepto: "Carne de res · sede Centro",
      reglones: [{ idInventario: 501, unidadMedida: "UND", cantidad: 1, valorUnitario: 1200000, idBodega: 401, idCentroCosto: 301 }],
    });
    expect(resultado.tipo).toBe("confirmado");
    const despues = (await (await pedir("GET", "/api/v1/compra/getComprasId/7001")).json()) as { data: { fechaModificacion: string; concepto: string } };
    expect(despues.data.concepto).toBe("Carne de res · sede Centro");
    // La fila del listado trae fechaModificacion; la consulta por id no (así está en la especificación).
    const fila = await conector.listar("listarDocumentoCompra", paginacion([filtro("documentoTipo.codigoDocumento", "FC"), filtro("id", "7001")]));
    expect(fila.tipo === "pagina" && fila.filas[0]?.fechaModificacion).not.toBe(antes.data.fechaModificacion);
    expect(antes.data.fechaModificacion).toBeUndefined();
  });

  it("crearSalidaAlmacen rechaza con DUPLICATE_KEY el mismo tercero, prefijoExterno y numeroExterno", async () => {
    const { conector, almacen } = montar();
    const salida = armarSalida({
      modulo: "inventarios", prefijo: "PLT", numero: 4, tipo_documento: "AI", fecha: "2026-10-31", tercero: "900999999", concepto: "Ajuste de papa",
      lineas: [{ cuenta: "510506", tercero: null, centro_costo: "CC-01", descripcion: "Merma", debito: dePesos(12_500n), credito: 0n }, { cuenta: "143505", tercero: null, centro_costo: "CC-01", descripcion: "Inventario", debito: 0n, credito: dePesos(12_500n) }],
      datos: { producto: "P-PAPA", diferencia_milesimas: "2500" },
    }, SEDE, IDS);
    expect((await conector.enviar(salida)).tipo).toBe("confirmado");
    expect(await conector.enviar(salida)).toMatchObject({ tipo: "rechazado", codigo: "DUPLICATE_KEY" });
    expect((await conector.enviar(salida, { reenvio: true })).tipo).toBe("ya_recibido");
    expect(almacen.documentos()).toHaveLength(1);
  });

  it("getRenglonesByDocumentoEncabezado devuelve los renglones de una compra causada, con producto, bodega y centro de costo", async () => {
    const { conector } = montar();
    const renglones = await conector.renglones(7001);
    expect(renglones.tipo).toBe("pagina");
    if (renglones.tipo !== "pagina") return;
    expect(renglones.filas[0]).toMatchObject({ id: 8001, inventario: { id: 501 }, inventarioBodega: { id: 400 }, centroCosto: { id: 300 }, cantidad: 1, valorUnitario: 1200000, valorTotalRenglon: 1200000 });
  });

  it("la corrección enviada se reconoce en World Office por sus renglones: no se manda dos veces", async () => {
    const { conector } = montar();
    const salida = armarSalida({
      modulo: "compras", prefijo: "PLT", numero: 9, tipo_documento: "FC", fecha: "2026-10-03", tercero: "900100001", concepto: "Carne",
      lineas: [{ cuenta: "143505", tercero: "900100001", centro_costo: "CC-01", descripcion: "Carne de res", debito: dePesos(1_200_000n), credito: 0n }, { cuenta: "220505", tercero: "900100001", centro_costo: "CC-01", descripcion: "Proveedor", debito: 0n, credito: dePesos(1_200_000n) }],
      datos: { id_wo: "7001", tipo_wo: "FC", proveedor_id_wo: "102", id_prefijo: "601", concepto_wo: "Carne de res", correccion: "si", renglones_wo: JSON.stringify([{ id: 8001, producto: "CTA-143505", producto_id_wo: 501, unidad: "UND", cantidad: "1", valor_unitario: "120000000", valor: "120000000", centro_costo: "CC-00", bodega: "BOD-00", descripcion: "Carne de res" }]) },
    }, SEDE, IDS);
    expect(await conector.buscarEnviado(salida)).toEqual({ tipo: "no_existe" });
    expect((await conector.enviar(salida)).tipo).toBe("confirmado");
    expect((await conector.buscarEnviado(salida)).tipo).toBe("existe");
  });

  it("tiempo agotado con el documento contable guardado: la búsqueda por la marca lo encuentra y no se reenvía", async () => {
    const { conector, almacen } = montar({ tiempoMs: 80 });
    const salida = armarSalida(egreso(), SEDE, IDS);
    almacen.armarFalla({ tipo: "tiempo_agotado", guardar: true, demora_ms: 400 });
    expect(await conector.enviar(salida)).toMatchObject({ tipo: "incierto", causa: "tiempo_agotado" });
    const busqueda = await conector.buscarEnviado(salida);
    expect(busqueda.tipo).toBe("existe");
    expect(busqueda.tipo === "existe" && busqueda.documento.concepto).toContain("[PLT-CE-1]");
    // Otro número tiene otra marca: no existe.
    expect(await conector.buscarEnviado(armarSalida(egreso({ numero: 2 }), SEDE, IDS))).toEqual({ tipo: "no_existe" });
    expect(almacen.documentos()).toHaveLength(1);
    // La consulta por id de su familia trae el mismo documento.
    const porId = busqueda.tipo === "existe" ? await conector.consultarPorId("contable", busqueda.documento.id) : null;
    expect(porId).toMatchObject({ tipo: "existe", documento: { concepto: salida.cuerpo.concepto } });
  });

  it("el tope del doble: con 99 escrituras del mes, la 100 sale y la 101 responde MAXIMO_ALCANZADO", async () => {
    const { conector, almacen } = montar();
    almacen.fijarEscrituras(99);
    expect((await conector.enviar(armarSalida(egreso({ numero: 100 }), SEDE, IDS))).tipo).toBe("confirmado");
    const otra = await conector.enviar(armarSalida(egreso({ numero: 101 }), SEDE, IDS));
    expect(otra).toMatchObject({ tipo: "sin_cupo", http: 409 });
    expect(almacen.documentos()).toHaveLength(1);
    // Las lecturas no cuentan.
    expect((await conector.listar("listarDocContable", paginacion([filtro("documentoTipo.codigoDocumento", "CE")]))).tipo).toBe("pagina");
  });

  it("sin token, 401 con errorCode NO_AUTORIZADO; el prefijo es «WO», no «Bearer»", async () => {
    const { almacen } = montar();
    const sin = await atender(new Request(`${BASE}/api/v1/contabilidad/crearDocContable`, { method: "POST", body: "{}" }), almacen, TOKEN);
    expect(sin.status).toBe(401);
    expect(await sin.json()).toMatchObject({ errorCode: "NO_AUTORIZADO" });
    const bearer = await atender(new Request(`${BASE}/api/v1/contabilidad/crearDocContable`, { method: "POST", body: "{}", headers: { authorization: `Bearer ${TOKEN}` } }), almacen, TOKEN);
    expect(bearer.status).toBe(401);
  });
});
