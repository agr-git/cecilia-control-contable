// R25 · Lo que el doble de World Office agrega para conciliación bancaria (tasks/r25-…, punto 3 del «Hecho cuando»):
// los gastos bancarios que World Office causó con su conciliación se listan por la ruta real `listarDocContable` y se
// consultan por id; qué líneas del extracto concilió no tiene ruta en la especificación y va bajo /demo/. Sin base.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { almacenEnMemoria } from "../app/api/doble-wo/_doble/almacen-memoria";
import { atender, RUTAS_DEL_DOBLE } from "../app/api/doble-wo/_doble/servidor";
import { generarMes } from "../simulador/index";
import { BASE, CATALOGO_DE_PRUEBA, TOKEN } from "./_doble";

const mes = generarMes();
const especificacion = JSON.parse(readFileSync("docs/wo/openapi.json", "utf8")) as { paths: Record<string, Record<string, unknown>> };

const almacen = () => almacenEnMemoria({ ...CATALOGO_DE_PRUEBA, contablesCausados: mes.doble.contablesCausados });
const pedir = (a: ReturnType<typeof almacen>, ruta: string, cuerpo?: unknown, metodo = "POST") =>
  atender(new Request(`${BASE}${ruta}`, { method: metodo, headers: { authorization: `WO ${TOKEN}`, "content-type": "application/json" }, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }) }), a, TOKEN);
const listarNc = { columnaOrdenar: "id", pagina: 0, registrosPorPagina: 50, orden: "ASC", filtros: [{ atributo: "documentoTipo.codigoDocumento", valor: "NC", tipoFiltro: 0 }], canal: 0, registroInicial: 0 };

describe("R25: el doble y los gastos bancarios que causó World Office", () => {
  it("cada ruta nueva está en el OpenAPI con su método o empieza por /demo/", () => {
    for (const { metodo, ruta } of RUTAS_DEL_DOBLE) {
      if (ruta.startsWith("/demo/")) continue;
      expect(especificacion.paths[ruta]?.[metodo.toLowerCase()], `${metodo} ${ruta}`).toBeDefined();
    }
    expect(RUTAS_DEL_DOBLE.some((r) => r.ruta === "/demo/conciliacionBancaria")).toBe(true);
  });

  it("listarDocContable con NC trae lo que causó World Office, como generado por él y no por la API", async () => {
    const respuesta = await pedir(almacen(), "/api/v1/contabilidad/listarDocContable", listarNc);
    expect(respuesta.status).toBe(200);
    const filas = ((await respuesta.json()) as { data: { content: Record<string, unknown>[] } }).data.content;
    expect(filas).toHaveLength(2);
    for (const fila of filas) {
      expect(fila.modoGeneracionDocumento).toBe("AUTOMATICO");
      expect(String(fila.concepto)).toContain("Gastos bancarios de octubre de 2026");
    }
    expect(filas.map((f) => Number(f.valorTotal)).sort()).toEqual(mes.doble.contablesCausados.map((c) => c.valorTotal).sort());
  });

  // R33 cambió la última aserción: antes comprobaba que el doble no atendiera ninguna ruta de asientos; ahora atiende la
  // real de la especificación (contabilidad/asientos/{documentoId}) y ninguna otra. Su forma la prueba doble-asientos.
  it("consultar por id da el documento causado; sus asientos salen solo por la ruta real de la especificación", async () => {
    const causado = mes.doble.contablesCausados[0];
    const respuesta = await pedir(almacen(), `/api/v1/contabilidad/consultar/${causado?.id}`, undefined, "GET");
    expect(respuesta.status).toBe(200);
    expect(RUTAS_DEL_DOBLE.filter((r) => r.ruta.includes("asientos")).map((r) => `${r.metodo} ${r.ruta}`)).toEqual(["POST /api/v1/contabilidad/asientos/{documentoId}"]);
    const asientos = await pedir(almacen(), `/api/v1/contabilidad/asientos/${causado?.id}`, { pagina: 0, registrosPorPagina: 50, filtros: [] });
    expect(asientos.status).toBe(200);
    const filas = ((await asientos.json()) as { data: { content: { valorDebito: number; valorCredito: number }[] } }).data.content;
    expect(filas.reduce((s, f) => s + f.valorDebito, 0)).toBe(causado?.valorTotal);
    expect(filas.reduce((s, f) => s + f.valorCredito, 0)).toBe(causado?.valorTotal);
  });

  it("/demo/conciliacionBancaria dice qué líneas del extracto concilió World Office, y lo dice como del doble", async () => {
    const respuesta = await pedir(almacen(), "/demo/conciliacionBancaria", {});
    expect(respuesta.status).toBe(200);
    const cuerpo = (await respuesta.json()) as { data: { soloDelDoble: boolean; lineas: { documentoId: number; fecha: string; descripcion: string; valor: number }[] } };
    expect(cuerpo.data.soloDelDoble).toBe(true);
    expect(cuerpo.data.lineas).toHaveLength(mes.doble.contablesCausados.reduce((s, c) => s + c.conciliado.length, 0));
    expect(cuerpo.data.lineas.every((l) => l.valor < 0)).toBe(true);
  });

  it("listar CE no trae los gastos causados: solo los del tipo pedido", async () => {
    const respuesta = await pedir(almacen(), "/api/v1/contabilidad/listarDocContable", { ...listarNc, filtros: [{ ...listarNc.filtros[0], valor: "CE" }] });
    expect(((await respuesta.json()) as { data: { content: unknown[] } }).data.content).toHaveLength(0);
  });
});
