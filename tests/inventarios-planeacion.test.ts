// Criterio de hecho de B5, contra la base de pruebas: inventarios procesa el mes sembrado, el faltante de carne de
// Cable sale como excepción en su sede y su ingrediente, la sugerencia de compra queda guardada por sede, y un
// ajuste de inventario recorre la bandeja y la cola hasta quedar confirmado en el servidor doble.
// Cada usuario inicia sesión con la llave pública, como el navegador: todo pasa por la seguridad por fila.
// Necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/inventarios-planeacion.test.ts
// Sin ENTORNO queda saltada, y `pnpm verificar` lo muestra como «skipped».
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { almacenDeSupabase } from "../app/api/doble-wo/_doble/almacen-supabase";
import { atender } from "../app/api/doble-wo/_doble/servidor";
import { crearConector, type Conector } from "../conector-wo/cliente";
import { procesarModulo } from "../lib/procesar";
import { ajustesPorProducto, procesarInventarios } from "../motores/inventarios/motor";
import { procesarPlaneacion } from "../motores/planeacion/motor";
import type { CatalogoEntrada, EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../motores/tipos";
import { aprobar, enviarPendientes, resolverExcepcion } from "../nucleo/ciclo";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { fuentesDeVentasLeidas } from "../simulador/lectura";
import { leerComprasDeWo } from "../lib/compras-wo";
import { comprasParaElProveedor, ultimaCompraPorProducto } from "../motores/planeacion/proveedor";
import { estadosDe, marcarDigitado, pendientesParaElMotor, sobrantesAprobados } from "../lib/por-digitar";
import { leerVentas } from "../lib/ventas";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";
const TOKEN = `token-de-prueba-${randomUUID()}`;

describe.skipIf(!conBase)("inventarios y planeación sobre el mes sembrado (hecho cuando 2 a 4)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const idDeSede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  const CENTRO = idDeSede("Centro");
  const CABLE = idDeSede("Cable");
  const CIRCUNVALAR = idDeSede("Circunvalar");

  // Lo que los motores, que son funciones puras, dan sobre el mismo mes: la base debe guardar eso mismo.
  const sembrada: EntradaMotor = {
    fuentes: mes.tablas.fuentes.filter((f) => f.modulo === "inventarios").map((f): FuenteEntrada => ({
      id: String(f.id), sede_id: f.sede_id === null ? null : String(f.sede_id), modulo: "inventarios", periodo: String(f.periodo), tipo: String(f.tipo), nombre: String(f.nombre), formato: "csv", contenido: String(f.contenido), ocurrencia: Number(f.ocurrencia),
    })).concat(fuentesDeVentasLeidas(mes)), // R6: las de Centro y Cable salen de World Office POS
    sedes: mes.tablas.sedes.map((s): SedeEntrada => ({ id: String(s.id), nombre: String(s.nombre), centro_costo_wo: String(s.centro_costo_wo), bodega_wo: String(s.bodega_wo), codigo_municipio: String(s.codigo_municipio) })),
    catalogo: mes.tablas.catalogo_wo.map((c): CatalogoEntrada => ({ tipo: String(c.tipo), codigo: String(c.codigo), nombre: String(c.nombre), datos: c.datos as Record<string, unknown> })),
    reglas: [],
    parametros: mes.tablas.parametros.map((p): ParametroEntrada => ({ clave: String(p.clave), valor: String(p.valor), unidad: String(p.unidad), vigente_desde: String(p.vigente_desde), estado: "supuesto" })),
    existentes: [],
  };
  const delMotor = procesarInventarios(sembrada);
  // R36: planeación lee además la última compra de cada producto por sede (compras_wo). D152 (B): también las de octubre
  // que nadie ha revisado, con la sede de su bodega o su centro de costo. Antes solo contaban las que tenían sede.
  const compras = mes.tablas.compras_wo.map((c) => ({
    sede_id: c.sede_id === null ? null : String(c.sede_id), fecha: String(c.fecha), proveedor: String(c.proveedor),
    renglones: ((c.datos as { renglones?: { producto: string; bodega?: string; centro_costo?: string }[] }).renglones ?? []),
  }));
  const sugerencia = procesarPlaneacion({ ...sembrada, ultimasCompras: [...ultimaCompraPorProducto(comprasParaElProveedor(compras, sembrada.sedes)).values()] });
  // R35: el motor agrupa por sede y conteo (un documento de faltantes y uno de sobrantes): las propuestas son pocas; el
  // cálculo por producto de antes sigue en ajustesPorProducto.
  const ajustes = delMotor.propuestas.length;
  const porProducto = ajustesPorProducto(sembrada).propuestas.length;

  let sql: Base;
  let contador: SupabaseClient;
  let cable: SupabaseClient;
  let conector: Conector;
  let inicio = "";
  let antes: Record<string, number> = {};

  const exigir = (nombre: string): string => {
    const valor = process.env[nombre];
    if (!valor) throw new Error(`Falta ${nombre} en .env.local`);
    return valor;
  };
  async function entrar(correo: string): Promise<SupabaseClient> {
    const cliente = createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("NEXT_PUBLIC_SUPABASE_ANON_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await cliente.auth.signInWithPassword({ email: correo, password: exigir("DEMO_PASSWORD") });
    if (error) throw new Error(`No se pudo iniciar sesión como ${correo} (${error.code ?? String(error.status)})`);
    return cliente;
  }
  const excepcionesDe = (modulo: string) => sql<{ id: string; motivo: string; sede_id: string; detalle: Record<string, string>; siguiente_accion: string; nombre: string | null }[]>`
    select x.id, x.motivo, x.sede_id, x.detalle, x.siguiente_accion, f.nombre from excepciones x left join fuentes f on f.id = x.fuente_id
    where x.empresa_id = ${empresa} and x.modulo = ${modulo} and x.estado = 'abierta' order by x.motivo, f.nombre, x.sede_id`;
  const estadosDeFuentes = async (): Promise<Record<string, string>> =>
    Object.fromEntries((await sql<{ nombre: string; estado: string }[]>`select nombre, estado from fuentes where empresa_id = ${empresa} and modulo = 'inventarios'`).map((f) => [f.nombre, f.estado]));
  const reportesDe = (modulo: string) => sql<{ sede_id: string; periodo: string; titulo: string; nota: string; filas: Record<string, string>[] }[]>`
    select r.sede_id, r.periodo, r.titulo, r.nota, r.filas from reportes r join sedes s on s.id = r.sede_id where r.empresa_id = ${empresa} and r.modulo = ${modulo} order by s.nombre`;

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Esta prueba parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteosDeLaEmpresa(sql, empresa);
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    contador = await entrar("contador@cecilia.test");
    cable = await entrar("cable@cecilia.test");
    const almacen = almacenDeSupabase();
    conector = crearConector({
      variables: { WO_API_BASE_URL: "http://doble.test/api/doble-wo", WO_API_TOKEN: TOKEN },
      tiempoMs: 20_000,
      fetch: async (entrada, init) => atender(new Request(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.toString() : entrada.url, init), almacen, TOKEN),
    });
    // R6: las ventas de Centro y Cable se leen de World Office POS (el doble); dejan su fuente de inventarios.
    const ventas = await leerVentas(contador, conector, "2026-10");
    if (!ventas.ok) throw new Error(ventas.mensaje);
  }, 120_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      await limpiarDesde(sql, empresa, inicio);
      if (inicio) expect(await conteosDeLaEmpresa(sql, empresa)).toEqual(antes);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  it("inventarios: el faltante de carne de Cable queda en «necesita atención», en su sede y su ingrediente, y lo demás queda propuesto", async () => {
    // R35: más de 30 productos con ajuste, pero a lo sumo dos documentos por sede y conteo (tres sedes, un conteo cada una).
    expect(porProducto).toBeGreaterThan(30);
    expect(ajustes).toBeGreaterThanOrEqual(3);
    expect(ajustes).toBeLessThanOrEqual(6);
    const resultado = await procesarModulo(contador, "inventarios");
    // Trece archivos: cuatro por sede y las recetas de toda la empresa.
    expect(resultado).toMatchObject({ ok: true, fuentes: 13, propuestas: ajustes, excepciones: 4 });
    if (resultado.ok) expect(resultado.avisos).toEqual([]);

    const excepciones = await excepcionesDe("inventarios");
    // R6: el plato sin receta sale en el archivo de ventas que dejó la lectura de World Office POS (Centro y Cable) o en
    // la exportación del punto de venta de Circunvalar.
    expect(excepciones.map((x) => [x.motivo, x.sede_id, x.nombre]).sort((a, b) => `${a[0]}${a[1]}`.localeCompare(`${b[0]}${b[1]}`))).toEqual([
      ["diferencia_fuera_de_tolerancia", CABLE, "conteo-cable.csv"],
      ["receta_sin_ingrediente", CABLE, "Ventas de World Office POS · Cable · 2026-10-01 a 2026-10-31"],
      ["receta_sin_ingrediente", CENTRO, "Ventas de World Office POS · Centro · 2026-10-01 a 2026-10-31"],
      ["receta_sin_ingrediente", CIRCUNVALAR, "ventas-pos-circunvalar.csv"],
    ].sort((a, b) => `${a[0]}${a[1]}`.localeCompare(`${b[0]}${b[1]}`)));
    const faltante = excepciones.find((x) => x.motivo === "diferencia_fuera_de_tolerancia");
    expect(faltante?.detalle).toMatchObject({ producto: "Carne de res (P001)", sede: "Cable" });
    expect(faltante?.detalle.cantidad).toMatch(/^Faltan 1[78](,\d+)? kg$/);
    expect(faltante?.detalle.valor).toMatch(/^\$ 5\d\d\.\d{3}$/);
    expect(excepciones.filter((x) => x.motivo === "receta_sin_ingrediente").every((x) => x.detalle.plato === "Postre de la casa")).toBe(true);
    for (const x of excepciones) expect(x.siguiente_accion.length).toBeGreaterThan(20);

    // Los ajustes quedan por revisar, como «AI», y ninguno descuadra.
    const [docs] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and modulo = 'inventarios' and tipo_documento = 'AI' and estado = 'en_revision'`;
    expect(docs?.n).toBe(ajustes);
    const descuadrados = await sql<{ id: string }[]>`
      select d.id from documentos d join lineas l on l.documento_id = d.id where d.empresa_id = ${empresa} and d.modulo = 'inventarios'
      group by d.id, d.total_centavos having sum(l.debito_centavos) <> sum(l.credito_centavos) or sum(l.debito_centavos) <> d.total_centavos`;
    expect(descuadrados).toEqual([]);
    // R35: a lo sumo un documento de faltantes y uno de sobrantes por sede.
    const porSede = await sql<{ sede_id: string; n: number }[]>`select sede_id, count(*)::int as n from documentos where empresa_id = ${empresa} and modulo = 'inventarios' and tipo_documento = 'AI' group by sede_id`;
    expect(porSede.every((x) => x.n <= 2)).toBe(true);
    // R35: la carne ya no tiene llave propia: se busca entre los renglones de los documentos agrupados de Cable (y, por si
    // acaso, la llave por producto de antes).
    const deCarneEnCable = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and sede_id = ${CABLE}
      and (llave_origen like 'inventario:%:P001' or coalesce(explicacion -> 'datos' ->> 'renglones', '[]')::jsonb @> '[{"producto":"P001"}]'::jsonb)`;
    expect(deCarneEnCable).toEqual([]); // el faltante no se propone: espera a una persona

    // Los archivos con algo que atender quedan «con error»; los demás, procesados. Ninguno queda pendiente.
    const estados = await estadosDeFuentes();
    expect(estados["conteo-cable.csv"]).toBe("con_error");
    expect(estados["conteo-centro.csv"]).toBe("procesada");
    expect(estados["recetas.csv"]).toBe("procesada");
    expect(Object.values(estados).includes("pendiente")).toBe(false);

    // La comparación completa queda guardada por sede, con sus veinte productos de materia prima y, desde R34, los 8 de
    // aseo y los 6 de empaques: 34 filas.
    const reportes = await reportesDe("inventarios");
    expect(reportes.map((r) => [r.sede_id, r.periodo, r.filas.length])).toEqual([[CABLE, "2026-10", 34], [CENTRO, "2026-10", 34], [CIRCUNVALAR, "2026-10", 34]]);
    expect(reportes.map((r) => r.filas.filter((f) => f.clase === "Materia prima").length)).toEqual([20, 20, 20]);
    expect(reportes[0]?.filas.find((f) => f.producto === "Carne de res (P001)")?.resultado).toBe("Fuera de tolerancia: necesita atención");

    expect(await procesarModulo(contador, "inventarios")).toMatchObject({ ok: true, fuentes: 0, propuestas: 0, excepciones: 0 });
  }, 240_000);

  it("inventarios: procesar otra vez el faltante no duplica los ajustes ya propuestos", async () => {
    const faltante = (await excepcionesDe("inventarios")).find((x) => x.motivo === "diferencia_fuera_de_tolerancia");
    if (!faltante) throw new Error("Falta la excepción del faltante");
    expect(await resolverExcepcion(contador, faltante.id)).toEqual({ ok: true });
    const resultado = await procesarModulo(contador, "inventarios");
    // El conteo sigue igual: el faltante vuelve a salir, y ningún ajuste se propone dos veces.
    expect(resultado).toMatchObject({ ok: true, fuentes: 1, propuestas: 0, excepciones: 1 });
    if (resultado.ok) expect(resultado.avisos).toEqual([]);
    const [docs] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and modulo = 'inventarios'`;
    expect(docs?.n).toBe(ajustes);
    expect((await excepcionesDe("inventarios")).map((x) => x.motivo)).toEqual(["diferencia_fuera_de_tolerancia", "receta_sin_ingrediente", "receta_sin_ingrediente", "receta_sin_ingrediente"]);
  }, 180_000);

  it("planeación: la sugerencia de compra queda guardada por sede, igual a la del motor, y no toca los archivos de inventarios", async () => {
    const estadosAntes = await estadosDeFuentes();
    const resultado = await procesarModulo(contador, "planeacion");
    expect(resultado).toMatchObject({ ok: true, fuentes: 13, propuestas: 0, excepciones: 3 });
    if (resultado.ok) expect(resultado.notas.join(" ")).toMatch(/Sugerencia de compra de la semana/);

    const reportes = await reportesDe("planeacion");
    const esperados = [CABLE, CENTRO, CIRCUNVALAR].map((sede) => sugerencia.reportes?.find((r) => r.sede_id === sede));
    expect(reportes).toEqual(esperados.map((r) => ({ sede_id: r?.sede_id, periodo: "2026-10", titulo: "Sugerencia de compra de la semana", nota: r?.nota, filas: r?.filas })));
    // R36: 26 renglones, los veinte ingredientes más los seis empaques, cada uno con su proveedor.
    expect(reportes.every((r) => r.filas.length === 26)).toBe(true);
    expect(reportes.every((r) => r.filas.every((f) => (f.proveedor ?? "") !== ""))).toBe(true);
    const carne = reportes[1]?.filas.find((f) => f.ingrediente === "Carne de res (P001)");
    expect(carne?.comprar).toMatch(/^\d+ kg$/);
    expect(carne?.cuenta).toContain("días de cobertura");

    // No es un asiento: ningún documento, nada en la cola, y los archivos de inventarios quedan como estaban.
    const [docs] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and modulo = 'planeacion'`;
    expect(docs?.n).toBe(0);
    expect(await estadosDeFuentes()).toEqual(estadosAntes);

    const excepciones = await excepcionesDe("planeacion");
    expect(excepciones.map((x) => [x.motivo, x.sede_id, x.detalle.plato])).toEqual([
      ["receta_sin_ingrediente", CABLE, "Postre de la casa"], ["receta_sin_ingrediente", CENTRO, "Postre de la casa"], ["receta_sin_ingrediente", CIRCUNVALAR, "Postre de la casa"],
    ].sort((a, b) => String(a[1]).localeCompare(String(b[1]))));

    // Calcular otra vez reemplaza la sugerencia: siguen siendo tres reportes y tres excepciones.
    expect(await procesarModulo(contador, "planeacion")).toMatchObject({ ok: true, propuestas: 0, excepciones: 0 });
    expect(await reportesDe("planeacion")).toHaveLength(3);
    expect(await excepcionesDe("planeacion")).toHaveLength(3);
  }, 240_000);

  // D152 (B): para el proveedor, la sede de una compra de World Office sale de su bodega o su centro de costo aunque nadie
  // la haya revisado. Se leen las compras de octubre del doble sin revisar ninguna (como Circunvalar en el demo) y se
  // procesa Planeación otra vez: Circunvalar pide a quien de verdad le vendió en octubre. Lo contable no cambia.
  it("D152: Circunvalar, cuyas compras de octubre nadie revisó, toma el proveedor de esas compras por su bodega", async () => {
    const lectura = await leerComprasDeWo(contador, conector, "2026-10");
    expect(lectura).toMatchObject({ ok: true });
    const [sinRevisar] = await sql<{ n: number }[]>`select count(*)::int as n from compras_wo where empresa_id = ${empresa} and sede_id is null and revisada_por is null and fecha >= '2026-10-01'`;
    expect(sinRevisar?.n).toBeGreaterThan(0);
    expect(await procesarModulo(contador, "planeacion")).toMatchObject({ ok: true, propuestas: 0 });
    const filaDe = async (sede: string, ingrediente: string) => (await reportesDe("planeacion")).find((r) => r.sede_id === sede)?.filas.find((f) => f.ingrediente === ingrediente);
    expect((await filaDe(CIRCUNVALAR, "Arepa de maíz (P013)"))?.de_donde_sale_el_proveedor).toBe("La última compra de este producto en la sede, del 2026-10-18");
    expect((await filaDe(CIRCUNVALAR, "Papa (P004)"))?.de_donde_sale_el_proveedor).toBe("La última compra de este producto en la sede, del 2026-10-14");
    // Lo contable sigue contando solo lo revisado: leer y procesar Planeación no le fija sede a ninguna compra.
    const [conSede] = await sql<{ n: number }[]>`select count(*)::int as n from compras_wo where empresa_id = ${empresa} and sede_id is not null and fecha >= '2026-10-01'`;
    expect(conSede?.n).toBe(0);
  }, 240_000);

  // R36: desde que la sede ve su planeación (permiso «ver», plantilla del colaborador), Brayan lee la sugerencia de Cable y
  // ninguna otra. Antes decía «y ninguna sugerencia de compra».
  it("el colaborador de Cable ve la comparación de inventario y la sugerencia de compra de su sede, y de ninguna otra", async () => {
    const { data, error } = await cable.from("reportes").select("modulo, sede_id").order("modulo");
    expect(error).toBeNull();
    expect(data).toEqual([{ modulo: "inventarios", sede_id: CABLE }, { modulo: "planeacion", sede_id: CABLE }]);
    // Y no puede escribir un reporte de planeación, ni de otra sede.
    const ajeno = await cable.from("reportes").insert({ empresa_id: empresa, sede_id: CENTRO, modulo: "inventarios", periodo: "2026-11", titulo: "x", filas: [] });
    expect(ajeno.error).not.toBeNull();
    const resultado = await procesarModulo(cable, "planeacion");
    expect(resultado.ok).toBe(false);
    expect(await reportesDe("planeacion")).toHaveLength(3);
  }, 60_000);

  it("un ajuste de inventario recorre la bandeja y la cola hasta quedar confirmado en World Office (el doble)", async () => {
    // R1: un faltante sale como salida de almacén (SA) por crearSalidaAlmacen, con el producto, la cantidad y la
    // bodega por id. Un sobrante no tiene ruta de entrada en la API: no sale.
    // R35: el ajuste va agrupado por sede y conteo: el de faltantes es un SA con un renglón por producto
    // (datos.renglones) y el de sobrantes queda «Por digitar en World Office».
    const [doc] = await sql<{ id: string; total: string; renglones: string }[]>`
      select id, total_centavos::text as total, explicacion -> 'datos' ->> 'renglones' as renglones
      from documentos where empresa_id = ${empresa} and sede_id = ${CENTRO} and modulo = 'inventarios' and estado = 'en_revision'
        and explicacion -> 'datos' ->> 'ajuste' = 'faltantes' order by llave_origen limit 1`;
    if (!doc) throw new Error("No hay faltantes por revisar en Centro");
    const renglones = JSON.parse(doc.renglones) as { producto: string; cantidad_milesimas: string; valor_centavos: string }[];
    expect(renglones.length).toBeGreaterThan(1);
    expect(renglones.reduce((n, r) => n + BigInt(r.valor_centavos), 0n)).toBe(BigInt(doc.total));
    const [sobrante] = await sql<{ id: string }[]>`
      select id from documentos where empresa_id = ${empresa} and modulo = 'inventarios' and estado = 'en_revision' and explicacion -> 'datos' ->> 'ajuste' = 'sobrantes' order by llave_origen limit 1`;

    const aprobados = await aprobar(contador, [doc.id]);
    expect(aprobados.fallidos).toEqual([]);
    expect(aprobados.aprobados).toEqual([doc.id]);
    const cola = await sql<{ estado: string; cuerpo: { operacion: string; codigoDocumento: string; cuerpo: { idTerceroExterno: number; concepto: string; reglones: { idInventario: number; idBodega: number; cantidad: number; valorTotal: number }[] } } }[]>`
      select estado, cuerpo from cola_salida where documento_id = ${doc.id}`;
    expect(cola).toHaveLength(1);
    const salida = cola[0]?.cuerpo;
    const [ids] = await sql<{ tercero: string; bodega: string }[]>`
      select (select id_wo::text from catalogo_wo where empresa_id = ${empresa} and tipo = 'tercero' and codigo = '900000001') as tercero,
             (select id_wo::text from catalogo_wo where empresa_id = ${empresa} and tipo = 'bodega' and codigo = 'BOD-01') as bodega`;
    const productos = await sql<{ codigo: string; id_wo: string }[]>`
      select codigo, id_wo::text as id_wo from catalogo_wo where empresa_id = ${empresa} and tipo = 'producto' and codigo in ${sql(renglones.map((r) => r.producto))}`;
    const idDe = new Map(productos.map((p) => [p.codigo, Number(p.id_wo)]));
    expect(salida).toMatchObject({ operacion: "crearSalidaAlmacen", codigoDocumento: "SA" });
    expect(salida?.cuerpo.idTerceroExterno).toBe(Number(ids?.tercero));
    // R35: el concepto es el del conteo agrupado, no el de un producto; los productos de aseo y empaques (R34) van
    // como renglones del mismo SA.
    expect(salida?.cuerpo.concepto).toMatch(/^\[PLT-AI-\d+\] Conteo Faltantes del 2026-10-31/);
    expect(salida?.cuerpo.reglones).toEqual(renglones.map((r) => expect.objectContaining({ idInventario: idDe.get(r.producto), idBodega: Number(ids?.bodega), cantidad: Number(r.cantidad_milesimas) / 1000, valorTotal: Number(r.valor_centavos) / 100 })));
    if (sobrante) {
      const otro = await aprobar(contador, [sobrante.id]);
      // R35: el sobrante queda aprobado, sin ruta, con el motivo de «Por digitar en World Office» (MENSAJE_POR_DIGITAR).
      expect(otro.fallidos[0]).toMatchObject({ codigo: "SIN_RUTA_EN_WO" });
      expect(otro.fallidos[0]?.motivo).toMatch(/^Por digitar en World Office: la API no tiene entrada de almacén/);
    }

    expect(await enviarPendientes(contador, conector, { documentos: [doc.id] })).toMatchObject({ confirmados: 1, devueltos: 0, inciertos: 0 });
    const [final] = await sql<{ estado: string; id_wo: string | null; prefijo: string; numero: string }[]>`select estado, id_wo, prefijo, numero::text from documentos where id = ${doc.id}`;
    expect(final?.estado).toBe("confirmado");
    expect(final?.id_wo).toMatch(/^\d+$/);
    const [doble] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.documentos where tipo_documento = 'SA'`;
    expect(doble?.n).toBe(1);

    const rastro = await contador.from("bitacora").select("entidad_id").eq("accion", "documento.aprobar").gte("creado_en", inicio);
    expect(new Set(rastro.data?.map((b) => b.entidad_id))).toEqual(new Set(sobrante ? [doc.id, sobrante.id] : [doc.id]));
  }, 240_000);

  // D150 (A): «Ya lo digité en World Office», de quien aprueba inventarios. Deja el sobrante «Digitado» sin escribir en
  // World Office (como la compra revisada de R2), con quién y cuándo en la bitácora. El documento no cambia (su mes
  // puede estar cerrado: el sobrante no frena el cierre), así que también sirve con el mes cerrado.
  it("D150: el sobrante se marca «Digitado» a mano, por quien aprueba inventarios, con bitácora y sin escribir en World Office", async () => {
    const [previo] = await sql<{ id: string }[]>`
      select id from documentos where empresa_id = ${empresa} and modulo = 'inventarios' and estado = 'aprobado' and explicacion -> 'datos' ->> 'ajuste' = 'sobrantes' order by llave_origen limit 1`;
    let id = previo?.id ?? "";
    if (!id) {
      const [porRevisar] = await sql<{ id: string }[]>`
        select id from documentos where empresa_id = ${empresa} and modulo = 'inventarios' and estado = 'en_revision' and explicacion -> 'datos' ->> 'ajuste' = 'sobrantes' order by llave_origen limit 1`;
      if (!porRevisar) throw new Error("No hay un sobrante en el mes sembrado");
      await aprobar(contador, [porRevisar.id]);
      id = porRevisar.id;
    }
    const [doc] = await sql<{ sede_id: string; periodo: string; actualizado_en: string }[]>`select sede_id, periodo, actualizado_en::text from documentos where id = ${id}`;
    if (!doc) throw new Error("falta el sobrante");
    const [doblePrevio] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.documentos`;
    expect((await sobrantesAprobados(contador)).find((x) => x.id === id)?.digitadoPor ?? null).toBeNull();

    // Quien no aprueba inventarios de esa sede no puede: lo dice la base.
    const sinPermiso = await marcarDigitado(cable, id);
    expect(sinPermiso).toMatchObject({ ok: false });

    // Con el mes del sobrante cerrado, igual se marca: el documento no cambia.
    const [periodoAntes] = await sql<{ id: string; estado: string; cerrado_en: string | null; cerrado_por: string | null }[]>`
      select id, estado, cerrado_en::text, cerrado_por::text from periodos where sede_id = ${doc.sede_id} and modulo = 'inventarios' and mes = ${doc.periodo}`;
    if (periodoAntes) await sql`update periodos set estado = 'cerrado', cerrado_en = now() where id = ${periodoAntes.id}`;
    else await sql`insert into periodos (empresa_id, sede_id, modulo, mes, estado, cerrado_en) values (${empresa}, ${doc.sede_id}, 'inventarios', ${doc.periodo}, 'cerrado', now())`;
    try {
      expect(await marcarDigitado(contador, id)).toEqual({ ok: true });
      // Dos veces no: ya estaba.
      expect(await marcarDigitado(contador, id)).toMatchObject({ ok: false, mensaje: expect.stringMatching(/ya/i) });
    } finally {
      if (periodoAntes) await sql`update periodos set estado = ${periodoAntes.estado}, cerrado_en = ${periodoAntes.cerrado_en}, cerrado_por = ${periodoAntes.cerrado_por} where id = ${periodoAntes.id}`;
      else await sql`delete from periodos where sede_id = ${doc.sede_id} and modulo = 'inventarios' and mes = ${doc.periodo}`;
    }

    // Queda «Digitado», con quién y cuándo; el motor ya no lo suma como pendiente; el documento y World Office, iguales.
    const marcado = (await sobrantesAprobados(contador)).find((x) => x.id === id);
    const { data: yo } = await contador.auth.getUser();
    expect(marcado?.digitadoPor).toBe(yo.user?.id);
    expect(marcado?.digitadoEn).toMatch(/^\d{4}-\d{2}-\d{2}/);
    expect(estadosDe(marcado ? [marcado] : [], []).get(id)).toBe("digitado");
    expect(pendientesParaElMotor(marcado ? [marcado] : [], [])).toEqual([]);
    const [despues] = await sql<{ estado: string; actualizado_en: string }[]>`select estado, actualizado_en::text from documentos where id = ${id}`;
    expect(despues).toEqual({ estado: "aprobado", actualizado_en: doc.actualizado_en });
    const [doblePosterior] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.documentos`;
    expect(doblePosterior?.n).toBe(doblePrevio?.n);
    const rastro = await sql<{ quien: string; detalle: Record<string, string> }[]>`
      select quien::text, detalle from bitacora where empresa_id = ${empresa} and accion = 'documento.digitado_en_wo' and entidad_id = ${id}`;
    expect(rastro).toHaveLength(1);
    expect(rastro[0]?.quien).toBe(yo.user?.id);
    expect(rastro[0]?.detalle.nota).toMatch(/no escribió nada en World Office/);
    // Brayan, que ve inventarios de Cable, no ve la marca de un sobrante de otra sede.
    if (doc.sede_id !== CABLE) expect((await sobrantesAprobados(cable)).some((x) => x.id === id)).toBe(false);
  }, 240_000);
});
