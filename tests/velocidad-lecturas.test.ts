// R46 · Las lecturas que más pesan en el reporte de velocidad (docs/velocidad.md) salen juntas, no una detrás de otra,
// y traen lo mismo que antes. Con un cliente de mentira (tests/_cliente-falso.ts) que cuenta la cadena en serie más
// larga: sin red, sin base y sin reloj de pared. Corre con `pnpm verificar`.
import { describe, expect, it } from "vitest";
import { clienteFalso } from "./_cliente-falso";
import { leerMarco } from "../lib/marco";
import { conMesAdelantado, mesesDeLaPantalla } from "../lib/meses";
import { leerMiSede, leerPantallaMiSede } from "../lib/mi-sede";
import { listarPoliticas } from "../lib/politicas";
import { leerTuDia } from "../lib/tu-dia";
import { pendientesDeSede } from "../nucleo/panel";
import type { Perfil } from "../lib/sesion";

const EMPRESA = "00000000-0000-4000-8000-000000000001";
const SEDE = "00000000-0000-4000-8000-0000000000a1";
const YO = "00000000-0000-4000-8000-0000000000b1";
const perfil = (rol: Perfil["rol"]): Perfil => ({ id: YO, empresa_id: EMPRESA, nombre: "Cecilia Marulanda", correo: "c@empresa.test", rol, sede_id: rol === "colaborador" ? SEDE : null });

describe("R46 · el marco lee todo en una sola vuelta", () => {
  it("la dueña: lo que le toca, el aviso del enlace y sus permisos salen juntos", async () => {
    const f = clienteFalso({ rpc: { te_toca_a_ti: [{ tipo: "autorizar_nomina" }], mi_aviso_de_enlace: [] }, tablas: { permisos: [], sedes: [] } });
    const permisos = async () => {
      await Promise.all([f.cliente.from("permisos").select("modulo"), f.cliente.from("sedes").select("id")]);
      return [];
    };
    const m = await leerMarco(f.cliente, perfil("dueno"), false, permisos);
    expect(f.profundidad()).toBe(1);
    expect(f.llamadas.map((l) => l.nombre).sort()).toEqual(["mi_aviso_de_enlace", "permisos", "sedes", "te_toca_a_ti"]);
    expect(m.aviso).toBeNull();
    expect(m.nombreSede).toBeUndefined();
  });

  it("la sede: el nombre de su sede sale junto con lo demás, y no lee lo que le toca a la dueña", async () => {
    const f = clienteFalso({ rpc: { mi_aviso_de_enlace: [{ enlace_id: "e", usado_en: "2026-10-01", quien: "Cecilia" }] }, tablas: { sedes: [{ id: SEDE, nombre: "Cable" }] } });
    const m = await leerMarco(f.cliente, perfil("colaborador"), false, async () => []);
    expect(f.profundidad()).toBe(1);
    expect(m.nombreSede).toBe("Cable");
    expect(m.numero).toBe(0);
    expect(m.aviso?.enlace_id).toBe("e");
    expect(f.llamadas.some((l) => l.nombre === "te_toca_a_ti")).toBe(false);
  });

  it("en la vista como otra persona no lee el aviso ni lo que le toca", async () => {
    const f = clienteFalso({ tablas: { sedes: [{ id: SEDE, nombre: "Cable" }] } });
    const m = await leerMarco(f.cliente, perfil("colaborador"), true, async () => []);
    expect(m.aviso).toBeNull();
    expect(f.llamadas.map((l) => l.nombre)).toEqual(["sedes"]);
  });
});

describe("R46 · el mes del selector no frena las lecturas del mes", () => {
  const meses = (f: ReturnType<typeof clienteFalso>, pedido: unknown) => mesesDeLaPantalla(f.cliente, pedido, "2026-11-10");
  const conDatos = { rpc: { meses_de_la_empresa: [{ mes: "2026-09" }, { mes: "2026-10" }, { mes: "2026-11" }] } };

  it("sin ?mes= la lectura del mes sale junto con la de los meses, y una sola vez", async () => {
    const f = clienteFalso(conDatos);
    const pedidos: string[] = [];
    const [m, r] = await conMesAdelantado(meses(f, undefined), undefined, "2026-11-10", async (mes) => {
      pedidos.push(mes);
      await f.cliente.rpc("cifras_por_sede", { p_mes: mes });
      return `leido ${mes}`;
    });
    expect(pedidos).toEqual([m.elegido]);
    expect(r).toBe(`leido ${m.elegido}`);
    expect(f.profundidad()).toBe(1);
  });

  it("con un ?mes= que tiene datos, igual: una sola lectura, en la misma vuelta", async () => {
    const f = clienteFalso(conDatos);
    const pedidos: string[] = [];
    const [m, r] = await conMesAdelantado(meses(f, "2026-09"), "2026-09", "2026-11-10", async (mes) => {
      pedidos.push(mes);
      await f.cliente.rpc("cifras_por_sede", { p_mes: mes });
      return mes;
    });
    expect(m.elegido).toBe("2026-09");
    expect(pedidos).toEqual(["2026-09"]);
    expect(r).toBe("2026-09");
    expect(f.profundidad()).toBe(1);
  });

  it("con un ?mes= que no vale, vuelve a leer con el mes que eligió el selector (lo mismo que antes)", async () => {
    const f = clienteFalso(conDatos);
    const pedidos: string[] = [];
    const [m, r] = await conMesAdelantado(meses(f, "1999-01"), "1999-01", "2026-11-10", async (mes) => {
      pedidos.push(mes);
      return mes;
    });
    expect(m.elegido).not.toBe("1999-01");
    expect(pedidos).toEqual(["1999-01", m.elegido]);
    expect(r).toBe(m.elegido);
  });
});

describe("R46 · Mi sede", () => {
  const datos = () => ({
    rpc: {
      te_falta_hoy: [{ tipo: "pregunta", objeto: "documento", objeto_id: "d1", sede_id: SEDE, fecha: null, creado_en: null, detalle: {} }],
      lo_que_mande: [{ objeto: "recibo", detalle: { id_wo: 77 } }],
      quien_atiende: (a: Record<string, unknown>) => (a.p_rol === "auxiliar" ? "Natalia Restrepo" : "Hernán Ospina"),
    },
    tablas: {
      sedes: [{ id: SEDE, nombre: "Cable", creada_en: "2024-01-01T00:00:00Z", origen_ventas: "wo_pos" }],
      permisos: [{ perfil_id: YO, modulo: "inventarios", sede_id: SEDE, accion: "cargar" }, { perfil_id: YO, modulo: "conciliacion", sede_id: SEDE, accion: "cargar" }],
      periodos: [
        { sede_id: SEDE, mes: "2026-10", estado: "abierto", modulo: "inventarios" },
        { sede_id: SEDE, mes: "2026-09", estado: "cerrado", modulo: "inventarios" },
      ],
      // Una del mes en cierre y otras de meses anteriores: solo cuenta la del mes.
      fuentes: [
        { sede_id: SEDE, periodo: "2026-09", modulo: "inventarios", tipo: "conteo", estado: "procesada" },
        { sede_id: SEDE, periodo: "2026-09", modulo: "conciliacion", tipo: "extracto", estado: "procesada" },
        { sede_id: SEDE, periodo: "2026-10", modulo: "conciliacion", tipo: "extracto", estado: "cargada" },
      ],
      documentos: [
        { id: "d1", tercero: "Ferretería El Tornillo", total_centavos: "4500000", explicacion: {} },
        { id: "d2", llave_origen: "wo:77", tercero: "Frutas del Quindío", explicacion: {} },
      ],
      primeros_usos: [{ perfil_id: YO }],
      reportes: [],
    },
  });
  const sede = { id: SEDE, nombre: "Cable", creada_en: "2024-01-01T00:00:00Z", origen_ventas: "wo_pos" };

  it("leerMiSede: dos vueltas a lo sumo, y lo que falta es lo mismo que con las fuentes del mes", async () => {
    const f = clienteFalso(datos());
    const modulos = ["inventarios", "conciliacion"];
    const r = await leerMiSede(f.cliente, { sede, modulos, hoy: "2026-11-10" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(f.profundidad()).toBeLessThanOrEqual(2);
    expect(r.datos.mes).toBe("2026-10");
    const delMes = datos().tablas.fuentes.filter((x) => x.periodo === "2026-10");
    const esperado = pendientesDeSede({ modulos, periodo: "2026-10", hoy: "2026-11-10", fuentes: delMes, ventasDeWorldOffice: true, abiertaEl: "2023-12-31" })
      .filter((p) => p.estado !== "cargado")
      .map((p) => ({ modulo: p.modulo, tipo: p.tipo, nombre: p.nombre, corte: p.corte, estado: p.estado, diasDeAtraso: p.diasDeAtraso }));
    expect(r.datos.archivos).toEqual(esperado);
    expect(r.datos.documentos.get("d1")).toMatch(/^Ferretería El Tornillo · /);
    expect(r.datos.proveedores.get("77")).toBe("Frutas del Quindío");
    expect(r.datos.auxiliar).toBe("Natalia Restrepo");
  });

  it("si el mes en cierre de la sede es de hace más de un año, lee otra vez las fuentes de ese mes (lo mismo que antes)", async () => {
    const d = datos();
    d.tablas.periodos = [{ sede_id: SEDE, mes: "2025-06", estado: "abierto", modulo: "inventarios" }];
    d.tablas.fuentes.push({ sede_id: SEDE, periodo: "2025-06", modulo: "conciliacion", tipo: "extracto", estado: "procesada" });
    const f = clienteFalso(d);
    const modulos = ["inventarios", "conciliacion"];
    const r = await leerMiSede(f.cliente, { sede, modulos, hoy: "2026-11-10" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.datos.mes).toBe("2025-06");
    const delMes = d.tablas.fuentes.filter((x) => x.periodo === "2025-06");
    const esperado = pendientesDeSede({ modulos, periodo: "2025-06", hoy: "2026-11-10", fuentes: delMes, ventasDeWorldOffice: true, abiertaEl: "2023-12-31" })
      .filter((p) => p.estado !== "cargado")
      .map((p) => ({ modulo: p.modulo, tipo: p.tipo, nombre: p.nombre, corte: p.corte, estado: p.estado, diasDeAtraso: p.diasDeAtraso }));
    expect(r.datos.archivos).toEqual(esperado);
    expect(f.llamadas.filter((l) => l.nombre === "fuentes").length).toBe(2);
  });

  it("la pantalla entera (la guía, la sede, los módulos, el pedido y lo que falta) en dos vueltas a lo sumo", async () => {
    const f = clienteFalso(datos());
    const p = await leerPantallaMiSede(f.cliente, { perfilId: YO, sedeId: SEDE, hoy: "2026-11-10", vePlaneacion: true });
    expect(f.profundidad()).toBeLessThanOrEqual(2);
    expect(p.guiaPendiente).toBe(false);
    expect(p.sede?.nombre).toBe("Cable");
    expect([...p.modulos].sort()).toEqual(["conciliacion", "inventarios"]);
    expect(p.leido.ok).toBe(true);
  });
});

describe("R46 · Se aprueba solo: cuántos cumplen cada política, todas juntas", () => {
  it("tres políticas en dos vueltas (antes, una más por política), en el mismo orden", async () => {
    const politicas = ["p1", "p2", "p3"].map((id, k) => ({ id, modulo: "compras", confirmaciones_minimas: 2, tope_centavos: "100000", activa: k === 0, propuesta_por: YO, propuesta_en: `2026-10-0${k + 1}`, activada_por: null, activada_en: null }));
    const f = clienteFalso({ tablas: { politicas_aprobacion: politicas, perfiles: [{ id: YO, nombre: "Cecilia" }] }, rpc: { politica_cuantos_cumplen: (a: Record<string, unknown>) => ({ p1: 4, p2: 0, p3: 9 })[String(a.p_politica)] } });
    const lista = await listarPoliticas(f.cliente);
    expect(f.profundidad()).toBe(2);
    expect(lista.map((p) => [p.id, p.cumplen])).toEqual([["p1", 4], ["p2", 0], ["p3", 9]]);
  });
});

describe("R46 · Tu día de la auxiliar", () => {
  it("después de la primera vuelta, los nombres, el contador y lo devuelto salen juntos", async () => {
    const f = clienteFalso({
      rpc: {
        tu_dia: { leer: {}, de_las_sedes: {}, enviar: { tope: { usados: 3, limite: 100 } }, coinciden: 2, distintas: 0 },
        esperando_a_otros: [{ tipo: "traspaso", objeto: "documento", objeto_id: "d1", sede_id: SEDE, creado_en: "2026-11-10", detalle: { tipo: "pasar_al_contador" } }],
        quien_atiende: "Hernán Ospina",
      },
      tablas: {
        sedes: [{ id: SEDE, nombre: "Cable" }],
        documentos: [{ id: "d9", sede_id: SEDE, estado: "rechazado", modulo: "compras", tipo_documento: "CE", tercero: "Papelería", explicacion: {} }],
        cola_salida: [{ documento_id: "d9", estado: "rechazado", codigo_error: "DUPLICATE_KEY", creado_en: "2026-11-10" }],
      },
    });
    const r = await leerTuDia(f.cliente, { hoy: "2026-11-10", yo: YO });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // La primera vuelta (11 juntas) y la de los nombres, el contador y la cola (cosas() puede pedir una más).
    expect(f.profundidad()).toBeLessThanOrEqual(3);
    const segunda = f.llamadas.filter((l) => l.profundidad === 2).map((l) => l.nombre).sort();
    expect(segunda).toEqual(expect.arrayContaining(["cola_salida", "quien_atiende"]));
    expect(r.datos.esperando?.[0]?.estado).toBe("Lo tiene Hernán");
    expect(r.datos.devueltas?.[0]?.codigo).toBe("DUPLICATE_KEY");
  });
});

describe("#66 · Tu día no cuenta lo que pasó después del día que muestra", () => {
  it("con el reloj del demo en el 10 de noviembre, una lectura sola del buzón del 29 no sale como de hoy", async () => {
    const f = clienteFalso({
      rpc: { tu_dia: { leer: {}, de_las_sedes: {}, enviar: { tope: { usados: 0, limite: 100 } } }, esperando_a_otros: [] },
      tablas: {
        sedes: [{ id: SEDE, nombre: "Cable" }],
        buzon_registro: [{ leido_en: "2026-11-29T21:17:00.000Z", origen: "sola", ok: true }],
        bitacora: [
          { accion: "buzon.leer", creado_en: "2026-11-29T21:17:00.000Z", detalle: {} },
          { accion: "documento.aprobar", quien: YO, creado_en: "2026-11-29T21:00:00.000Z" },
          { accion: "documento.confirmar", creado_en: "2026-11-29T21:05:00.000Z" },
        ],
      },
    });
    const r = await leerTuDia(f.cliente, { hoy: "2026-11-10", yo: YO });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.datos.hechos.leer.buzonSola).toBeNull();
    // Las de ese mismo día sí cuentan.
    const g = clienteFalso({
      rpc: { tu_dia: { leer: {}, de_las_sedes: {}, enviar: { tope: { usados: 0, limite: 100 } } }, esperando_a_otros: [] },
      tablas: { sedes: [{ id: SEDE, nombre: "Cable" }], buzon_registro: [{ leido_en: "2026-11-10T21:17:00.000Z", origen: "sola", ok: true }] },
    });
    const hoy = await leerTuDia(g.cliente, { hoy: "2026-11-10", yo: YO });
    expect(hoy.ok && hoy.datos.hechos.leer.buzonSola).toBe("2026-11-10T21:17:00.000Z");
  });
});

describe("R46 · el cierre por sede (leerCierre, en cinco pantallas)", () => {
  const ventas = Array.from({ length: 2500 }, (_, k) => ({
    llave: `v${String(k).padStart(5, "0")}`, origen: "wo_pos", id_wo: k, sede_id: SEDE, periodo: "2026-10", fecha: `2026-10-${String((k % 28) + 1).padStart(2, "0")}`, numero: String(k), terminal: "1", forma_pago: "EFECTIVO",
    base_centavos: "1000", impoconsumo_centavos: "80", propina_centavos: "0", total_centavos: "1080", renglones: [],
  }));

  it("las ventas del mes, de mil en mil, salen todas juntas y en el mismo orden", async () => {
    const { todasLasFilas } = await import("../lib/ventas");
    const f = clienteFalso({ tablas: { ventas_pos: ventas } });
    const filas = await todasLasFilas<Record<string, unknown>>((a, b) => f.cliente.from("ventas_pos").select("llave").eq("periodo", "2026-10").order("llave").range(a, b));
    expect(filas.map((x) => x.llave)).toEqual(ventas.map((x) => x.llave));
    expect(f.profundidad()).toBe(1);
  });

  it("si hay más de las que caben en una vuelta, sigue hasta la última página", async () => {
    const { todasLasFilas } = await import("../lib/ventas");
    const muchas = Array.from({ length: 12_345 }, (_, k) => ({ llave: `v${String(k).padStart(6, "0")}` }));
    const f = clienteFalso({ tablas: { ventas_pos: muchas } });
    const filas = await todasLasFilas<Record<string, unknown>>((a, b) => f.cliente.from("ventas_pos").select("llave").range(a, b));
    expect(filas.length).toBe(12_345);
    expect(filas.at(-1)?.llave).toBe(muchas.at(-1)?.llave);
  });

  it("entradaDelCierre: dos vueltas a lo sumo (los municipios y las tarifas ya no esperan a las ventas)", async () => {
    const { entradaDelCierre } = await import("../lib/cierre");
    const OTRA = "00000000-0000-4000-8000-0000000000a2";
    const f = clienteFalso({
      tablas: {
        sedes: [
          { id: SEDE, nombre: "Cable", activa: true, creada_en: "2024-01-01T00:00:00Z", codigo_municipio: "17001", origen_ventas: "wo_pos", cerrada_desde: null, centro_costo_wo: "1", bodega_wo: "1" },
          { id: OTRA, nombre: "Circunvalar", activa: true, creada_en: "2024-01-01T00:00:00Z", codigo_municipio: "17001", origen_ventas: "otro_pos", cerrada_desde: null, centro_costo_wo: "2", bodega_wo: "2" },
        ],
        sedes_municipios: [{ sede_id: SEDE, desde: "2026-10-15", codigo_municipio: "66001" }],
        parametros: [
          { clave: "ica.tarifa.17001", valor: "7", unidad: "por_mil", vigente_desde: "2020-01-01", estado: "supuesto" },
          { clave: "ica.tarifa.66001", valor: "9", unidad: "por_mil", vigente_desde: "2020-01-01", estado: "supuesto" },
        ],
        ventas_pos: ventas,
      },
      rpc: { tope_del_mes: { usados: 3, limite: 100 } },
    });
    const e = await entradaDelCierre(f.cliente, "2026-10", "2026-11-10");
    expect(f.profundidad()).toBeLessThanOrEqual(2);
    // El municipio que rige el primero del mes: Cable cambia el 15, así que en octubre sigue en 17001.
    expect(e.sedes.map((s) => [s.nombre, s.municipio])).toEqual([["Cable", "17001"], ["Circunvalar", "17001"]]);
    expect(e.tarifasIca).toEqual({ "17001": "7" });
    expect(e.sedes.find((s) => s.nombre === "Cable")?.ventasDeWorldOffice).toBe(true);
  });
});

describe("R46 · el resumen de la semana de la dueña (Inicio)", () => {
  it("las cifras en tres vueltas a lo sumo: lo enviado no va de cien en cien una detrás de otra, y suma lo mismo", async () => {
    const { cifrasDelResumen } = await import("../lib/resumen");
    const ahora = new Date("2026-11-10T15:00:00Z");
    const enviados = Array.from({ length: 250 }, (_, k) => ({ id: `e${k}`, total_centavos: String(100 * (k + 1)) }));
    const f = clienteFalso({
      tablas: {
        sedes: [{ id: SEDE, nombre: "Cable", activa: true, creada_en: "2024-01-01T00:00:00Z", cerrada_desde: null, codigo_municipio: "17001", origen_ventas: "wo_pos", centro_costo_wo: "1", bodega_wo: "1" }],
        periodos: [{ sede_id: SEDE, modulo: "compras", mes: "2026-11", estado: "abierto" }],
        cola_salida: enviados.map((d) => ({ documento_id: d.id, estado: "confirmado", respondido_en: "2026-11-09T12:00:00Z" })),
        documentos: enviados,
      },
    });
    const c = await cifrasDelResumen(f.cliente, "2026-11-10", ahora);
    expect(c.enviados.documentos).toBe(250);
    expect(c.enviados.centavos).toBe(String((100 * 250 * 251) / 2));
    expect(f.profundidad()).toBeLessThanOrEqual(3);
  });
});
