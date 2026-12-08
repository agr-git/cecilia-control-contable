// R33 · Los asientos de un documento contable (POST /api/v1/contabilidad/asientos/{documentoId}, verificado en la
// especificación: solo RC, CE y NC). El doble la atiende para que la plataforma lea lo que causó la conciliación de
// World Office (cuenta, centro de costo, concepto y valor de cada gasto bancario). Sin base: el doble en memoria.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CatalogoDelDoble } from "../app/api/doble-wo/_doble/almacen-memoria";
import { RUTAS_DEL_DOBLE } from "../app/api/doble-wo/_doble/servidor";
import { CATALOGO_DE_PRUEBA, egreso, IDS, montar, SEDE } from "./_doble";
import { armarSalida } from "../conector-wo/cuerpos";

const especificacion = JSON.parse(readFileSync("docs/wo/openapi.json", "utf8")) as { paths: Record<string, Record<string, unknown>> };
const RUTA = "/api/v1/contabilidad/asientos/{documentoId}";
const paginacionWo = { columnaOrdenar: "id", pagina: 0, registrosPorPagina: 10, orden: "DESC", filtros: [], canal: 0, registroInicial: 0 };

// Un gasto bancario causado por World Office en la sede CC-01: dos débitos a 530505 contra 111005.
const CATALOGO: CatalogoDelDoble = {
  ...CATALOGO_DE_PRUEBA,
  terceros: [...CATALOGO_DE_PRUEBA.terceros, { id: 110, identificacion: "860000001", nombre: "Banco de Prueba S.A." }],
  cuentas: [...CATALOGO_DE_PRUEBA.cuentas, { id: 230, codigo: "530505" }, { id: 231, codigo: "111005" }],
  contablesCausados: [{
    id: 90001, tipo: "NC", fecha: "2026-10-31", numero: 7001, prefijo: "", idTercero: 110, valorTotal: 23_200, concepto: "Gastos bancarios de octubre de 2026, Centro (conciliación bancaria de World Office)",
    asientos: [
      { cuentaContableId: 230, terceroId: 110, centroCostosId: 301, concepto: "CUOTA DE MANEJO 2026-10-31", valorDebito: 19_000, valorCredito: 0 },
      { cuentaContableId: 230, terceroId: 110, centroCostosId: 301, concepto: "COMISION TRANSFERENCIA 2026-10-12", valorDebito: 4_200, valorCredito: 0 },
      { cuentaContableId: 231, terceroId: 110, centroCostosId: 301, concepto: "Bancos", valorDebito: 0, valorCredito: 23_200 },
    ],
    conciliado: [],
  }],
};

describe("R33: el doble da los asientos de un documento contable", () => {
  it("la ruta está en el OpenAPI con su método y el doble la atiende", () => {
    expect(especificacion.paths[RUTA]?.post).toBeDefined();
    expect(RUTAS_DEL_DOBLE.some((r) => r.metodo === "POST" && r.ruta === RUTA)).toBe(true);
  });

  it("los asientos de un gasto causado llegan con la forma de la especificación, con cuenta, centro de costo y tercero", async () => {
    const { pedir } = montar({ catalogo: CATALOGO });
    const respuesta = await pedir("POST", "/api/v1/contabilidad/asientos/90001", paginacionWo);
    expect(respuesta.status).toBe(200);
    const cuerpo = (await respuesta.json()) as { data: { content: Record<string, unknown>[]; totalElements: number } };
    expect(cuerpo.data.totalElements).toBe(3);
    expect(cuerpo.data.content[0]).toMatchObject({
      valorDebito: 19_000, valorCredito: 0, concepto: "CUOTA DE MANEJO 2026-10-31",
      centroCosto: { id: 301, codigo: "CC-01" }, cuentaContable: { id: 230, codigo: "530505" }, terceroExterno: { id: 110, nombreCompleto: "Banco de Prueba S.A." },
    });
    expect(cuerpo.data.content[2]).toMatchObject({ valorDebito: 0, valorCredito: 23_200, cuentaContable: { codigo: "111005" } });
    expect(typeof cuerpo.data.content[0]?.id).toBe("number");
  });

  it("pagina como las demás rutas con PaginacionWo", async () => {
    const { pedir } = montar({ catalogo: CATALOGO });
    const respuesta = await pedir("POST", "/api/v1/contabilidad/asientos/90001", { ...paginacionWo, pagina: 1, registrosPorPagina: 2 });
    const cuerpo = (await respuesta.json()) as { data: { content: unknown[]; totalPages: number; last: boolean } };
    expect(cuerpo.data.content).toHaveLength(1);
    expect(cuerpo.data.totalPages).toBe(2);
    expect(cuerpo.data.last).toBe(true);
  });

  it("también da los de un documento que llegó por la API (crearDocContable)", async () => {
    const { conector } = montar({ catalogo: CATALOGO });
    const enviado = await conector.enviar(armarSalida(egreso(), SEDE, IDS));
    expect(enviado.tipo).toBe("confirmado");
    if (enviado.tipo !== "confirmado") return;
    const asientos = await conector.asientos(Number(enviado.id));
    expect(asientos.tipo).toBe("pagina");
    if (asientos.tipo !== "pagina") return;
    expect(asientos.filas.map((f) => (f.cuentaContable as { codigo: string }).codigo)).toEqual(["220505", "143505"]);
    expect(asientos.filas[0]).toMatchObject({ valorDebito: 396_620, centroCosto: { codigo: "CC-01" } });
  });

  it("sin documento contable con ese id responde DOCUMENTO_NO_EXISTE, también si el id es de una compra", async () => {
    const { pedir } = montar({ catalogo: CATALOGO });
    for (const id of [123456, 7001]) {
      const respuesta = await pedir("POST", `/api/v1/contabilidad/asientos/${id}`, paginacionWo);
      expect(respuesta.status).toBe(404);
      expect(((await respuesta.json()) as { errorCode: string }).errorCode).toBe("DOCUMENTO_NO_EXISTE");
    }
  });

  it("sin PaginacionWo es una petición inválida", async () => {
    const { pedir } = montar({ catalogo: CATALOGO });
    expect((await pedir("POST", "/api/v1/contabilidad/asientos/90001", { pagina: -1 })).status).toBe(400);
  });

  it("el conector lee los asientos sin gastar cupo y una falla de lectura no es una página", async () => {
    const { conector, almacen, llamadas } = montar({ catalogo: CATALOGO });
    const leida = await conector.asientos(90001);
    expect(leida.tipo).toBe("pagina");
    expect(llamadas.at(-1)).toMatchObject({ operacion: "consultarAsientos", metodo: "POST", ruta: RUTA, resultado: "pagina" });
    almacen.armarFalla({ tipo: "ilegible", guardar: false, demora_ms: 0, en: "consultar" });
    expect((await conector.asientos(90001)).tipo).toBe("incierto");
    // Leer no cuenta contra el tope: el cupo sigue entero para una escritura.
    almacen.fijarEscrituras(99);
    expect((await conector.enviar(armarSalida(egreso(), SEDE, IDS))).tipo).toBe("confirmado");
  });
});
