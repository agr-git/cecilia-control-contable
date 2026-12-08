// R2, sin base: las compras de octubre que el doble de World Office causó desde la DIAN se leen con el conector real
// (su `fetch` entrega la petición al doble en memoria), se traducen y pasan por el motor de compras. Fija la historia
// nueva de la siembra: qué queda por revisar, qué sale como excepción y qué compras dejan una corrección.
import { describe, expect, it } from "vitest";
import type { CatalogoDelDoble } from "../app/api/doble-wo/_doble/almacen-memoria";
import { comprasDeWo } from "../lib/compras-wo";
import { procesarCompras } from "../motores/compras/motor";
import type { EntradaMotor } from "../motores/tipos";
import { espejoDe } from "../nucleo/compras-wo";
import { generarMes } from "../simulador/index";
import { comprasLeidasDelMes, fuentesDeComprasLeidas, historialDelMes } from "../simulador/lectura";
import { montar } from "./_doble";

const mes = generarMes();
const texto = (v: unknown): string => String(v ?? "");

function catalogoDelDoble(): CatalogoDelDoble {
  const d = mes.doble;
  return {
    empresas: d.empresas.map((e) => e.id),
    terceros: d.terceros.map((t) => ({ id: t.id, identificacion: t.codigo, nombre: t.nombre })),
    cuentas: d.cuentas.map((c) => ({ id: c.id, codigo: c.codigo })),
    centrosCosto: d.centrosCosto.map((c) => ({ id: c.id, codigo: c.codigo })),
    bodegas: d.bodegas.map((b) => ({ id: b.id, codigo: b.codigo })),
    productos: d.productos.map((p) => ({ id: p.id, codigo: p.codigo, unidad: p.unidad })),
    prefijos: d.prefijos.map((p) => ({ id: p.id, codigo: p.codigo })),
    formasPago: d.formasPago.map((f) => ({ id: f.id, codigo: f.codigo })),
    comprasDian: d.comprasDian,
  };
}
const espejo = espejoDe(mes.tablas.catalogo_wo.map((c) => ({ tipo: c.tipo, codigo: c.codigo, id_wo: c.id_wo, datos: c.datos })));

function entradaDelMes(): EntradaMotor {
  return {
    fuentes: fuentesDeComprasLeidas(mes),
    sedes: mes.tablas.sedes.map((s) => ({ id: texto(s.id), nombre: texto(s.nombre), centro_costo_wo: texto(s.centro_costo_wo), bodega_wo: texto(s.bodega_wo), codigo_municipio: texto(s.codigo_municipio) })),
    catalogo: mes.tablas.catalogo_wo.map((c) => ({ tipo: texto(c.tipo), codigo: texto(c.codigo), nombre: texto(c.nombre) })),
    reglas: mes.tablas.reglas.filter((r) => r.modulo === "compras").map((r) => ({ id: texto(r.id), modulo: "compras", condicion: r.condicion as Record<string, unknown>, resultado: r.resultado as Record<string, unknown>, confirmaciones: 0 })),
    parametros: mes.tablas.parametros.map((p) => ({ clave: texto(p.clave), valor: texto(p.valor), unidad: texto(p.unidad), vigente_desde: texto(p.vigente_desde), estado: "supuesto" as const })),
    existentes: [],
    historial: historialDelMes(mes),
  };
}

describe("lectura de las compras causadas desde el doble", () => {
  it("leer del doble con el conector da lo mismo que el ayudante del simulador, y sin «Error al crear»", async () => {
    const { conector, llamadas } = montar({ catalogo: catalogoDelDoble() });
    const leidas = await comprasDeWo(conector, espejo, "2026-10");
    expect(leidas.ok).toBe(true);
    if (!leidas.ok) return;
    const serie = (x: unknown): string => JSON.stringify(x);
    expect(serie(leidas.compras.slice().sort((a, b) => a.id_wo - b.id_wo))).toBe(serie(comprasLeidasDelMes(mes)));
    const enError = mes.doble.comprasDian.filter((c) => c.estado === "error_al_crear").map((c) => c.id);
    expect(enError).toHaveLength(2);
    for (const id of enError) expect(leidas.compras.map((c) => c.id_wo)).not.toContain(id);
    // Solo lecturas: nada de crear ni editar, así que el tope no se toca.
    expect(llamadas.filter((l) => l.metodo !== "GET" && !/listar|getRenglones/.test(l.operacion))).toEqual([]);
  });

  it("leer dos veces el mismo mes trae las mismas compras, con el mismo id de World Office", async () => {
    const { conector } = montar({ catalogo: catalogoDelDoble() });
    const una = await comprasDeWo(conector, espejo, "2026-10");
    const otra = await comprasDeWo(conector, espejo, "2026-10");
    expect(una.ok && otra.ok && una.compras.map((c) => c.id_wo)).toEqual(otra.ok && otra.compras.map((c) => c.id_wo));
  });
});

describe("la historia de la siembra, por el motor de compras", () => {
  const { propuestas, excepciones, porSugerir } = procesarCompras(entradaDelMes());
  const compraDe = (fuente: string): number => Number(fuente.replace("fuente-wo-", ""));
  const historiaDe = (id: number) => mes.doble.comprasDian.find((c) => c.id === id)?.historia ?? null;
  const marcaDe = (id: number): string | undefined => {
    const c = mes.doble.comprasDian.find((x) => x.id === id);
    return c ? `${c.prefijoExterno}-${c.numeroExterno}` : undefined;
  };

  it("cada anomalía de compras sale como excepción, con su motivo de lista cerrada y su siguiente acción", () => {
    const porMotivo = new Map<string, number[]>();
    for (const x of excepciones) porMotivo.set(x.motivo, [...(porMotivo.get(x.motivo) ?? []), compraDe(x.fuente_id ?? "")]);
    expect([...porMotivo.keys()].sort()).toEqual([
      "compra_fuera_de_tolerancia", "cuenta_distinta_a_la_regla", "factura_duplicada", "proveedor_nuevo", "sin_regla", "sin_sede", "total_distinto_a_renglones",
    ]);
    expect((porMotivo.get("sin_sede") ?? []).map(historiaDe)).toEqual(["sin_sede"]);
    expect((porMotivo.get("cuenta_distinta_a_la_regla") ?? []).map(historiaDe)).toEqual(["cuenta_distinta"]);
    expect((porMotivo.get("compra_fuera_de_tolerancia") ?? []).map(historiaDe)).toEqual(["fuera_de_tolerancia"]);
    expect((porMotivo.get("factura_duplicada") ?? []).map(historiaDe)).toEqual(["duplicada_otro_id"]);
    expect(porMotivo.get("proveedor_nuevo")?.map(marcaDe)?.[0]).toMatch(/^HP-/);
    expect(porMotivo.get("sin_regla")?.map(marcaDe)?.[0]).toMatch(/^SM-/);
    expect(excepciones).toHaveLength(7);
    for (const x of excepciones) expect(x.siguiente_accion.length, x.motivo).toBeGreaterThan(30);
    // El extintor del mayorista se puede sugerir (B8): el motor dice qué renglón.
    expect(porSugerir?.map((r) => r.item)).toEqual(["Extintor multipropósito ABC de 10 libras"]);
  });

  it("lo demás queda por revisar con sede, centro de costo y bodega; cuadra; y solo tres compras dejan una corrección", () => {
    const causadas = mes.doble.comprasDian.filter((c) => c.estado === "causada").length;
    expect(propuestas).toHaveLength(causadas - 7);
    expect(propuestas.filter((p) => p.tipo_documento === "NC")).toHaveLength(2);
    for (const p of propuestas) {
      const debitos = p.lineas.reduce((s, l) => s + l.debito, 0n);
      expect(debitos, p.llave_origen).toBe(p.lineas.reduce((s, l) => s + l.credito, 0n));
      expect(debitos).toBe(p.total);
      expect(p.llave_origen).toMatch(/^wo:\d+$/);
      const sede = mes.tablas.sedes.find((s) => s.id === p.sede_id);
      expect(sede, p.llave_origen).toBeDefined();
      expect(p.lineas[0]?.centro_costo).toBe(sede?.centro_costo_wo);
    }
    const conCorreccion = propuestas.filter((p) => p.explicacion.datos?.correccion === "si").map((p) => historiaDe(Number(p.llave_origen.slice(3))));
    expect(conCorreccion.sort()).toEqual(["sede_por_historial", "sede_por_historial", "sede_por_regla"]);
    const origenDeSede = (historia: string) => propuestas.filter((p) => historiaDe(Number(p.llave_origen.slice(3))) === historia).map((p) => p.explicacion.campos.find((c) => c.campo === "Sede")?.origen);
    expect(origenDeSede("sede_por_regla")).toEqual(["regla"]);
    expect(origenDeSede("sede_por_historial")).toEqual(["historial", "historial"]);
    // Las que World Office trajo con la sede bien: origen World Office, sin corrección.
    const deWo = propuestas.filter((p) => p.explicacion.campos.find((c) => c.campo === "Sede")?.origen === "world_office");
    expect(deWo.length).toBe(propuestas.length - 3);
    // Las dos notas crédito encontraron su factura.
    for (const nota of propuestas.filter((p) => p.tipo_documento === "NC")) expect(nota.explicacion.alertas).toEqual([]);
  });
});
