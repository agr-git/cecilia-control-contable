// R41 · Los cruces de Impuestos contra lo contabilizado en World Office, sobre el mes sembrado (D121 [S]):
//   · la retención en la fuente de las compras, por concepto, contra las cuentas 236540 y 236525 del auxiliar por cuenta;
//   · el impuesto al consumo de las ventas del punto de venta contra la cuenta 246005, por sede y día;
//   · y el auxiliar como fuente de respaldo que el contador carga en Impuestos (migración 147).
// Las diferencias sembradas en R25 (simulador/bancos.ts, DIFERENCIAS_DEL_AUXILIAR) tienen que aparecer.
// Necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/impuestos-cruces.test.ts
// Sin ENTORNO queda saltada, y `pnpm verificar` lo muestra como «skipped».
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargarFuente } from "../lib/fuentes";
import { procesarModulo } from "../lib/procesar";
import { leerVentas } from "../lib/ventas";
import { CONCEPTO_IMPOCONSUMO_WO, CONCEPTO_RETEFUENTE_WO } from "../motores/impuestos/motor";
import { abrirBase, type Base } from "../scripts/_base";
import { DIFERENCIAS_DEL_AUXILIAR } from "../simulador/bancos";
import { generarMes } from "../simulador/index";
import { conectorAlDoble, leerYProcesarCompras } from "./_compras";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";

describe.skipIf(!conBase)("R41: retención en la fuente e impuesto al consumo contra lo contabilizado en World Office", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const sedeDe = (nombre: string) => mes.tablas.sedes.find((s) => s.nombre === nombre);
  const CABLE = String(sedeDe("Cable")?.id ?? "");
  const CC_CABLE = String(sedeDe("Cable")?.centro_costo_wo ?? "");
  const idDeUsuario = (correo: string): string => String(mes.usuarios.find((u) => u.correo === correo)?.id ?? "");
  const AUXILIAR = String(mes.tablas.fuentes.find((f) => f.tipo === "auxiliar_cuenta")?.contenido ?? "");

  let sql: Base;
  let contador: SupabaseClient;
  let centro: SupabaseClient;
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
  const deImpuestos = () => sql<{ sede_id: string; detalle: Record<string, string> }[]>`
    select sede_id, detalle from excepciones where empresa_id = ${empresa} and modulo = 'impuestos' and estado = 'abierta' and motivo = 'diferencia_de_retenciones' order by sede_id, creada_en`;
  const filaDe = async (sede: string, concepto: string): Promise<Record<string, string> | undefined> => {
    const [r] = await sql<{ filas: Record<string, string>[] }[]>`select filas from reportes where empresa_id = ${empresa} and modulo = 'impuestos' and sede_id = ${sede} and periodo = '2026-10' order by generado_en desc limit 1`;
    return r?.filas.find((f) => f.concepto === concepto);
  };

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Esta prueba parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteosDeLaEmpresa(sql, empresa);
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    contador = await entrar("contador@cecilia.test");
    centro = await entrar("centro@cecilia.test");
    const ventas = await leerVentas(contador, conectorAlDoble(), "2026-10");
    if (!ventas.ok) throw new Error(ventas.mensaje);
    expect((await leerYProcesarCompras(contador)).ok).toBe(true);
    for (const modulo of ["egresos", "conciliacion", "impuestos"]) expect((await procesarModulo(contador, modulo)).ok, modulo).toBe(true);
  }, 600_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      await limpiarDesde(sql, empresa, inicio);
      if (inicio) expect(await conteosDeLaEmpresa(sql, empresa)).toEqual(antes);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  it("la retención en la fuente que World Office contabilizó de menos en BE-1260 aparece, con la compra que la explica", async () => {
    const retefuente = (await deImpuestos()).filter((x) => x.detalle.concepto === CONCEPTO_RETEFUENTE_WO.compras || x.detalle.concepto === CONCEPTO_RETEFUENTE_WO.servicios);
    const be1260 = retefuente.find((x) => x.detalle.documento?.includes(DIFERENCIAS_DEL_AUXILIAR.retefuente.factura));
    // La sede es la del centro de costo del renglón de BE-1260 en el auxiliar.
    const renglon = AUXILIAR.split("\n").map((l) => l.split(";")).find((c) => `${c[2]}-${c[3]}` === DIFERENCIAS_DEL_AUXILIAR.retefuente.factura && (c[6] ?? "").startsWith("2365"));
    const sede = String(mes.tablas.sedes.find((s) => s.centro_costo_wo === renglon?.[7])?.id ?? "");
    expect(sede).not.toBe("");
    expect(be1260?.sede_id).toBe(sede);
    expect(be1260?.detalle.diferencia).toBe("-$ 10.000");
    expect(be1260?.detalle.como_se_calcula).toContain("según su auxiliar por cuenta");
    // BE-1261 de Cable: World Office la causó dos veces (R25), y también su retención en la fuente.
    const be1261 = retefuente.find((x) => x.detalle.documento?.includes("BE-1261"));
    expect(be1261?.sede_id).toBe(CABLE);
    expect(be1261?.detalle.como_se_calcula).toContain("la registró 2 veces");
    expect(retefuente).toHaveLength(2);
    // La fila de la sede dice lo calculado, lo contabilizado en World Office y la diferencia, por concepto.
    const concepto = be1260?.detalle.concepto ?? "";
    const fila = await filaDe(sede, concepto);
    expect(fila?.registrado).not.toBe("");
    expect(fila?.diferencia).not.toBe("$ 0");
  });

  it("el impuesto al consumo de Cable del 17/10, que World Office contabilizó con 12.000 pesos menos, aparece; los demás días cuadran", async () => {
    const consumo = (await deImpuestos()).filter((x) => x.detalle.concepto === CONCEPTO_IMPOCONSUMO_WO);
    expect(consumo.map((x) => [x.sede_id, x.detalle.documento, x.detalle.diferencia])).toEqual([[CABLE, `Ventas del ${DIFERENCIAS_DEL_AUXILIAR.impoconsumo.fecha}`, "-$ 12.000"]]);
    expect(await filaDe(CABLE, CONCEPTO_IMPOCONSUMO_WO)).toMatchObject({ diferencia: "-$ 12.000" });
    for (const nombre of ["Centro", "Circunvalar"]) expect((await filaDe(String(sedeDe(nombre)?.id ?? ""), CONCEPTO_IMPOCONSUMO_WO))?.diferencia, nombre).toBe("$ 0");
    // La tarifa sigue controlándose aparte.
    expect((await filaDe(CABLE, "Impuesto al consumo de las ventas"))?.diferencia).toBe("$ 0");
  });

  it("el auxiliar se carga en Impuestos: el contador sí (con «aprobar»), un colaborador no; calcular otra vez toma el último", async () => {
    const corregido = AUXILIAR.split("\n").map((linea) => {
      const c = linea.split(";");
      if (c[6] !== "246005" || c[7] !== CC_CABLE || c[0] !== "17/10/2026") return linea;
      c[10] = `${BigInt((c[10] ?? "0").split(",")[0] ?? "0") + DIFERENCIAS_DEL_AUXILIAR.impoconsumo.menos},00`;
      return c.join(";");
    }).join("\n");
    expect(corregido).not.toBe(AUXILIAR);
    const datos = { sede_id: null, modulo: "impuestos", tipo: "auxiliar_cuenta", nombre: "auxiliar-corregido.csv", contenido: corregido, periodo: "2026-11" };
    const delColaborador = await cargarFuente(centro, { id: idDeUsuario("centro@cecilia.test"), empresa_id: empresa }, datos);
    expect(delColaborador.ok).toBe(false);
    const delContador = await cargarFuente(contador, { id: idDeUsuario("contador@cecilia.test"), empresa_id: empresa }, datos);
    expect(delContador.ok).toBe(true);
    expect((await procesarModulo(contador, "impuestos")).ok).toBe(true);
    expect(await filaDe(CABLE, CONCEPTO_IMPOCONSUMO_WO)).toMatchObject({ diferencia: "$ 0" });
    // El auxiliar no queda como «sin procesar»: Impuestos lo lee como contexto y no le cambia el estado.
    const [cargado] = await sql<{ estado: string }[]>`select estado from fuentes where id = ${delContador.ok ? delContador.id : ""}`;
    expect(cargado?.estado).toBe("pendiente");
  });
});
