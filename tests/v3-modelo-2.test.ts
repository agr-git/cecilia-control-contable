// R25 · Modelo y siembra de la v3, parte 2 (tasks/r25-modelo-y-siembra-bancos-impuestos-historico.md): anticipos,
// tarjeta de crédito, crédito bancario, gastos bancarios que causó World Office, retenciones contabilizadas y las
// tablas del histórico. La primera parte corre sin base (el simulador es puro); la segunda, contra la base sembrada o
// la del demo. Todo lo que escribe va en una transacción que se deshace.
//   ENTORNO=pruebas pnpm vitest run tests/v3-modelo-2.test.ts
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base, type Transaccion } from "../scripts/_base";
import { CREDITO, DIFERENCIAS_DEL_AUXILIAR, GASTOS_BANCARIOS, TARJETA, cuotaFija } from "../simulador/bancos";
import { generarHistoria } from "../simulador/historia";
import { generarMes, type Fila } from "../simulador/index";

const mes = generarMes();
const fuente = (tipo: string): Fila => {
  const f = mes.tablas.fuentes.find((x) => x.tipo === tipo);
  if (!f) throw new Error(`No se sembró la fuente ${tipo}`);
  return f;
};
type FilaCsv = Record<string, string> & { fecha: string; descripcion: string; valor: string };
const filasCsv = (contenido: string, separador = ","): FilaCsv[] => {
  const [encabezado = "", ...resto] = contenido.trim().split("\n");
  const columnas = encabezado.split(separador);
  return resto.map((l) => Object.fromEntries(l.split(separador).map((v, k) => [columnas[k] ?? String(k), v])) as FilaCsv);
};
const sedeId = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id);
const compra = (numero: string) => mes.doble.comprasDian.find((c) => `${c.prefijoExterno}-${c.numeroExterno}` === numero);
const extractoDe = (sede: string): FilaCsv[] =>
  filasCsv(String(mes.tablas.fuentes.find((f) => f.tipo === "extracto" && f.sede_id === sedeId(sede))?.contenido ?? ""));
const pagosDe = (sede: string): string => String(mes.tablas.fuentes.find((f) => f.tipo === "pagos" && f.sede_id === sedeId(sede))?.contenido ?? "");

describe("R25: los anticipos de la historia", () => {
  const historia = generarHistoria(mes);
  const anticipos = historia.tablas.documentos.filter((d) => (d.explicacion as Record<string, unknown>)["tipo"] === "anticipo");

  it("son tres CE de septiembre de 2026 a la 133005, cada uno con su factura de octubre, semanas después", () => {
    expect(mes.anticipos.map((a) => a.caso).sort()).toEqual(["igual", "mayor", "menor"]);
    expect(anticipos).toHaveLength(3);
    for (const a of mes.anticipos) {
      const doc = anticipos.find((d) => (d.explicacion as Record<string, unknown>)["referencia"] === a.referencia);
      expect(doc, a.referencia).toBeDefined();
      expect(doc?.tipo_documento).toBe("CE");
      expect(doc?.modulo).toBe("egresos");
      expect(doc?.periodo).toBe("2026-09");
      expect(doc?.tercero).toBe(a.nit);
      const lineas = historia.tablas.lineas.filter((l) => l.documento_id === doc?.id);
      expect(lineas.find((l) => l.cuenta === "133005")?.debito_centavos).toBe(String(BigInt(a.valor) * 100n));
      expect(lineas.find((l) => l.cuenta === "111005")?.credito_centavos).toBe(String(BigInt(a.valor) * 100n));
      expect((doc?.explicacion as Record<string, unknown>)["anticipo_pendiente"]).toBe(String(BigInt(a.valor) * 100n));
      // La factura llega en octubre, causada por World Office, del mismo proveedor, dos semanas o más después.
      const factura = compra(a.factura.numero);
      expect(factura?.estado).toBe("causada");
      expect(factura?.valorTotal).toBe(a.factura.total);
      const dias = (Date.parse(a.factura.fecha) - Date.parse(a.fecha)) / 86_400_000;
      expect(dias).toBeGreaterThanOrEqual(14);
      // El extracto de octubre no paga esa factura: el anticipo queda abierto hasta que R30 lo cruce (D127, D128).
      expect(pagosDe(a.sede.charAt(0).toUpperCase() + a.sede.slice(1))).not.toContain(a.factura.numero);
    }
  });

  it("uno es igual a lo que se le debe al proveedor, uno mayor y uno menor", () => {
    const caso = (c: string) => mes.anticipos.find((a) => a.caso === c);
    expect(caso("igual")?.valor).toBe(caso("igual")?.factura.porPagar);
    expect(caso("mayor")?.valor ?? 0).toBeGreaterThan(caso("mayor")?.factura.porPagar ?? 0);
    expect(caso("menor")?.valor ?? 0).toBeLessThan(caso("menor")?.factura.porPagar ?? 0);
    expect(caso("menor")?.valor ?? 0).toBeGreaterThan(0);
  });
});

describe("R25: el extracto de la tarjeta de crédito de la empresa", () => {
  const f = fuente("extracto_tarjeta");
  const lineas = filasCsv(String(f.contenido));

  it("es una fuente de toda la empresa en conciliación, de octubre, con su formato propio", () => {
    expect(f).toMatchObject({ sede_id: null, modulo: "conciliacion", periodo: "2026-10", formato: "csv", estado: "pendiente" });
    expect(String(f.contenido).split("\n")[0]).toBe("fecha,comercio,valor,cuotas,tipo");
  });

  it("trae compras que World Office ya causó, dos sin factura, intereses, cuota de manejo y el pago", () => {
    const compras = lineas.filter((l) => l.tipo === "compra");
    const conFactura = compras.filter((l) => mes.doble.comprasDian.some((c) => c.estado === "causada" && c.valorTotal === Number(l.valor) && c.fecha === l.fecha));
    expect(conFactura).toHaveLength(TARJETA.compras.length);
    expect(compras.length - conFactura.length).toBe(2);
    expect(lineas.filter((l) => l.tipo === "interes").map((l) => l.valor)).toEqual([String(TARJETA.intereses)]);
    expect(lineas.filter((l) => l.tipo === "cuota_manejo")).toHaveLength(1);
    expect(lineas.filter((l) => l.tipo === "pago").map((l) => l.valor)).toEqual([String(-TARJETA.pago.valor)]);
    // Las compras de la tarjeta no las paga el banco: no están en el archivo de pagos de ninguna sede.
    for (const c of TARJETA.compras) for (const sede of ["Centro", "Cable", "Circunvalar"]) expect(pagosDe(sede)).not.toContain(c.factura);
  });

  it("el pago de la tarjeta sale una sola vez, del extracto bancario de Centro", () => {
    const pago = extractoDe("Centro").filter((l) => l.descripcion === "PAGO TARJETA CREDITO EMPRESARIAL");
    expect(pago.map((l) => l.valor)).toEqual([String(-TARJETA.pago.valor)]);
    expect(extractoDe("Cable").some((l) => l.descripcion.startsWith("PAGO TARJETA"))).toBe(false);
  });
});

describe("R25: el crédito bancario y su tabla de amortización", () => {
  const f = fuente("tabla_credito");
  const tabla = filasCsv(String(f.contenido));
  const n = (v: string | undefined): bigint => BigInt(v ?? "0");

  it("es una fuente de toda la empresa; la fila 0 es el desembolso de marzo de 2026", () => {
    expect(f).toMatchObject({ sede_id: null, modulo: "conciliacion", periodo: "2026-10", formato: "csv" });
    expect(String(f.contenido).split("\n")[0]).toBe("cuota,fecha,valor_cuota,capital,interes,saldo");
    expect(tabla[0]).toMatchObject({ cuota: "0", fecha: "2026-03-13", saldo: String(CREDITO.valor) });
    expect(tabla).toHaveLength(CREDITO.plazo + 1);
  });

  it("capital más interés da la cuota en cada mes, salvo en el que el banco cobró distinto; el saldo llega a cero", () => {
    const fija = cuotaFija(CREDITO.valor, CREDITO.tasaMensualCienMil, CREDITO.plazo);
    // Recalculada a mano: 1,0145^36 ≈ 1,6791; 60.000.000 · 0,0145 · 1,6791 / 0,6791 ≈ 2.151.180 pesos (con cuatro cifras).
    expect(fija).toBeGreaterThan(2_150_000n);
    expect(fija).toBeLessThan(2_152_000n);
    const distintas = tabla.slice(1).filter((c) => n(c.capital) + n(c.interes) !== n(c.valor_cuota));
    expect(distintas.map((c) => c.fecha.slice(0, 7))).toEqual([CREDITO.mesCobradoDistinto]);
    expect(n(distintas[0]?.capital) + n(distintas[0]?.interes) - n(distintas[0]?.valor_cuota)).toBe(CREDITO.interesDeMas);
    let saldo = CREDITO.valor;
    for (const c of tabla.slice(1)) {
      saldo -= n(c.capital);
      expect(n(c.saldo)).toBe(saldo);
    }
    expect(saldo).toBe(0n);
  });

  it("el extracto de Centro de octubre debita la cuota que cobró el banco", () => {
    const octubre = tabla.find((c) => c.fecha.startsWith("2026-10"));
    const debito = extractoDe("Centro").filter((l) => l.descripcion === "DEBITO CUOTA CREDITO");
    expect(debito.map((l) => l.valor)).toEqual([String(-(n(octubre?.capital) + n(octubre?.interes)))]);
    expect(debito[0]?.referencia).toBe(CREDITO.numero);
  });
});

describe("R25: los gastos bancarios del extracto y lo que World Office causó", () => {
  const gastos = (sede: string): bigint => extractoDe(sede).filter((l) => (GASTOS_BANCARIOS as readonly string[]).includes(l.descripcion)).reduce((s, l) => s - BigInt(l.valor), 0n);
  const causado = (clave: string) => mes.doble.contablesCausados.find((c) => c.sede === clave);

  it("World Office causó un documento por sede con extracto; en Centro cuadra y en Cable falta una comisión", () => {
    expect(mes.doble.contablesCausados.map((c) => c.sede).sort()).toEqual(["cable", "centro"]);
    expect(BigInt(causado("centro")?.valorTotal ?? 0)).toBe(gastos("Centro"));
    expect(gastos("Cable") - BigInt(causado("cable")?.valorTotal ?? 0)).toBe(4_200n);
    for (const c of mes.doble.contablesCausados) {
      const debitos = c.asientos.reduce((s, a) => s + a.valorDebito, 0);
      const creditos = c.asientos.reduce((s, a) => s + a.valorCredito, 0);
      expect(debitos).toBe(creditos);
      expect(debitos).toBe(c.valorTotal);
      expect(c.conciliado.length).toBe(c.asientos.length - 1);
    }
  });
});

describe("R25: las retenciones y el impuesto al consumo contabilizados (auxiliar por cuenta, D121)", () => {
  const f = fuente("auxiliar_cuenta");
  const renglones = filasCsv(String(f.contenido), ";");
  const centavos = (pesos: string | undefined): bigint => {
    const [entero = "0", decimales = ""] = (pesos ?? "0").split(",");
    expect(decimales.length).toBeLessThanOrEqual(2);
    return BigInt(entero) * 100n + BigInt(decimales.padEnd(2, "0"));
  };

  it("es una fuente de toda la empresa en impuestos, con el formato del archivo de movimiento de R23", () => {
    expect(f).toMatchObject({ sede_id: null, modulo: "impuestos", periodo: "2026-10", formato: "csv" });
    expect(String(f.contenido).split("\n")[0]).toBe("fecha;tipo_documento;prefijo;numero;tercero_nit;tercero_nombre;cuenta;centro_costo;detalle;debito;credito");
    expect(renglones.every((r) => /^\d\d\/10\/2026$/.test(r.fecha ?? ""))).toBe(true);
  });

  it("las compras con retención de ICA la traen en centavos, una por factura causada, con la tarifa de su municipio", () => {
    const ica = renglones.filter((r) => r.cuenta === "236801");
    expect(ica.length).toBeGreaterThanOrEqual(5);
    for (const r of ica) {
      expect(compra(`${r.prefijo}-${r.numero}`)?.estado, `${r.prefijo}-${r.numero}`).toBe("causada");
      expect(centavos(r.credito) % 100n).toBe(0n); // al peso
      expect(centavos(r.credito)).toBeGreaterThan(0n);
    }
    // Circunvalar es de Pereira: su retención de ICA va al 6 por mil, salvo la diferencia sembrada (al 5, el de Manizales).
    expect(ica.some((r) => `${r.prefijo}-${r.numero}` === DIFERENCIAS_DEL_AUXILIAR.reteica.factura)).toBe(true);
  });

  it("refleja lo que World Office causó: la duplicada dos veces y la de fuera de tolerancia con su propia base", () => {
    const rete = (numero: string) => renglones.filter((r) => `${r.prefijo}-${r.numero}` === numero && (r.cuenta === "236540" || r.cuenta === "236525"));
    expect(rete("BE-1261")).toHaveLength(mes.doble.comprasDian.filter((c) => c.estado === "causada" && `${c.prefijoExterno}-${c.numeroExterno}` === "BE-1261").length);
    expect(rete("BE-1261").length).toBe(2);
    const ac = mes.doble.comprasDian.find((c) => `${c.prefijoExterno}-${c.numeroExterno}` === "AC-1077");
    const baseEnWo = BigInt(ac?.reglones.reduce((s, r) => s + r.valorTotal, 0) ?? 0);
    expect(centavos(rete("AC-1077")[0]?.credito)).toBe(((baseEnWo * 2500n + 50_000n) / 100_000n) * 100n);
  });

  it("trae la retención en la fuente de las compras y el impuesto al consumo de cada día y sede", () => {
    expect(renglones.filter((r) => r.cuenta === "236540").length).toBeGreaterThan(5);
    const consumo = renglones.filter((r) => r.cuenta === "246005");
    expect(new Set(consumo.map((r) => r.centro_costo))).toEqual(new Set(["CC-01", "CC-02", "CC-03"]));
    expect(consumo).toHaveLength(31 * 3);
  });
});

describe("R25: los parámetros sembrados son los que usa el simulador", () => {
  it("las tarifas y la base mínima de la retención de ICA, y las cuentas nuevas", async () => {
    const { PARAMETROS } = await import("../simulador/parametros");
    const { RETEICA, CUENTA_RETEICA } = await import("../simulador/bancos");
    const valor = (clave: string) => PARAMETROS.find((p) => p.clave === clave)?.valor;
    expect(valor("reteica.tarifa.17001")).toBe(`0.00${RETEICA.tarifaPorMil["17001"]}`);
    expect(valor("reteica.tarifa.66001")).toBe(`0.00${RETEICA.tarifaPorMil["66001"]}`);
    expect(valor("reteica.base_minima")).toBe(String(RETEICA.baseMinima * 100n));
    expect(valor("cuenta.reteica_por_pagar")).toBe(CUENTA_RETEICA);
    for (const cuenta of ["210505", "210520", "530520", "236801"]) expect(mes.doble.cuentas.some((c) => c.codigo === cuenta), cuenta).toBe(true);
  });
});

describe("R25: lo que ningún motor lee todavía", () => {
  it("la lista de motores/registro.ts tiene solo tipos sembrados que ningún módulo declara (si un módulo los declara, salen de la lista)", async () => {
    const { FUENTES_QUE_NINGUN_MOTOR_LEE, modulos } = await import("../motores/registro");
    const declarados = new Set(modulos().flatMap((m) => m.fuentes.map((f) => f.tipo)));
    for (const tipo of FUENTES_QUE_NINGUN_MOTOR_LEE) {
      // R41: Impuestos declara el auxiliar por cuenta para que se cargue en su pantalla, pero lo lee como contexto y nunca
      // le cambia el estado: sigue en la lista para no contar como «sin procesar».
      if (tipo !== "auxiliar_cuenta") expect(declarados.has(tipo), tipo).toBe(false);
      expect(mes.tablas.fuentes.some((f) => f.tipo === tipo), tipo).toBe(true);
    }
  });
});

describe("R25: la siembra es determinista", () => {
  it("dos corridas dan los mismos archivos nuevos y el mismo doble", () => {
    const otra = generarMes();
    for (const tipo of ["extracto_tarjeta", "tabla_credito", "auxiliar_cuenta"]) {
      expect(otra.tablas.fuentes.find((x) => x.tipo === tipo)?.contenido).toBe(fuente(tipo).contenido);
    }
    expect(JSON.stringify(otra.doble.contablesCausados)).toBe(JSON.stringify(mes.doble.contablesCausados));
    expect(JSON.stringify(otra.anticipos)).toBe(JSON.stringify(mes.anticipos));
  });
});

const conBase = process.env.ENTORNO === "pruebas";

describe.skipIf(!conBase)("R25: el modelo de la v3, parte 2, contra la base", { timeout: 120_000 }, () => {
  const empresa = mes.empresaId;
  const usuario = (correo: string): string => {
    const u = mes.usuarios.find((x) => x.correo === correo);
    if (!u) throw new Error(`No está ${correo}`);
    return u.id;
  };
  const CONTADOR = usuario("contador@cecilia.test");
  const CENTRO_PERSONA = usuario("centro@cecilia.test");
  let sql: Base;

  async function yDeshacer(paso: (tx: Transaccion) => Promise<void>): Promise<void> {
    await sql
      .begin(async (tx) => {
        await paso(tx);
        throw new Error("deshacer");
      })
      .catch((e: Error) => {
        if (e.message !== "deshacer") throw e;
      });
  }
  async function codigoDe(tx: Transaccion, consulta: string): Promise<string | null> {
    await tx.unsafe("savepoint intento");
    try {
      await tx.unsafe(consulta);
      await tx.unsafe("set constraints all immediate");
      await tx.unsafe("release savepoint intento");
      return null;
    } catch (e) {
      await tx.unsafe("rollback to savepoint intento");
      return (e as { code?: string }).code ?? "sin_codigo";
    }
  }
  async function como(tx: Transaccion, quien: string): Promise<void> {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: quien, role: "authenticated" })}, true)`;
    await tx.unsafe("set local role authenticated");
  }

  beforeAll(() => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
  });
  afterAll(async () => {
    await sql?.end({ timeout: 5 });
  });

  it("las tres fuentes nuevas están en la base, de toda la empresa, y la tarjeta y el crédito no traban el cierre de una sede", async () => {
    const filas = await sql<{ tipo: string; modulo: string; sede_id: string | null }[]>`
      select tipo, modulo::text, sede_id from fuentes where empresa_id = ${empresa} and tipo in ('extracto_tarjeta', 'tabla_credito', 'auxiliar_cuenta') order by tipo`;
    expect(filas).toEqual([
      { tipo: "auxiliar_cuenta", modulo: "impuestos", sede_id: null },
      { tipo: "extracto_tarjeta", modulo: "conciliacion", sede_id: null },
      { tipo: "tabla_credito", modulo: "conciliacion", sede_id: null },
    ]);
  });

  it("el doble lista por la ruta real lo que World Office causó de los gastos bancarios, y lo que concilió va aparte", async () => {
    const [fila] = await sql<{ r: { tipo: string; modo: string; valorTotal: number; concepto: string }[] }[]>`select doble_wo_registros('contable') as r`;
    const causados = (fila?.r ?? []).filter((r) => r.modo === "AUTOMATICO");
    expect(causados.map((r) => r.tipo)).toEqual(["NC", "NC"]);
    expect(causados.map((r) => Number(r.valorTotal)).sort()).toEqual(mes.doble.contablesCausados.map((c) => c.valorTotal).sort());
    const [conciliado] = await sql<{ c: unknown[] }[]>`select doble_wo_conciliacion_bancaria() as c`;
    expect(conciliado?.c.length).toBe(mes.doble.contablesCausados.reduce((s, c) => s + c.conciliado.length, 0));
  });

  it("las tablas del histórico existen vacías, con seguridad por fila y sus índices por tercero, documento, fecha y sede", async () => {
    for (const tabla of ["historico_documentos", "historico_renglones", "saldos_iniciales_nube"]) {
      const [t] = await sql<{ rls: boolean }[]>`select relrowsecurity as rls from pg_class where relname = ${tabla} and relnamespace = 'public'::regnamespace`;
      expect(t?.rls, tabla).toBe(true);
    }
    const indices = (await sql<{ indexdef: string }[]>`select indexdef from pg_indexes where schemaname = 'public' and tablename in ('historico_documentos', 'historico_renglones', 'saldos_iniciales_nube')`).map((i) => i.indexdef);
    for (const columnas of [
      "historico_renglones USING btree (empresa_id, tercero_nit",
      "historico_documentos USING btree (empresa_id, tipo_documento, prefijo, numero)",
      "historico_documentos USING btree (empresa_id, fecha)",
      "historico_renglones USING btree (empresa_id, sede_id, fecha)",
      "saldos_iniciales_nube USING btree (empresa_id, fecha_corte, cuenta, tercero_nit, centro_costo)",
    ]) expect(indices.some((d) => d.includes(columnas)), columnas).toBe(true);
  });

  it("un documento del histórico descuadrado no se guarda; uno cuadrado sí, y lo lee el contador y no la sede", async () => {
    await yDeshacer(async (tx) => {
      const documento = (numero: string) => `insert into historico_documentos (id, empresa_id, tipo_documento, prefijo, numero, fecha, tercero_nit, tercero_nombre)
        values ('00000000-0000-4000-8000-0000000025${numero}', '${empresa}', 'CE', '', '${numero}', '2024-05-10', '900100001', 'Carnes La Pradera S.A.S.')`;
      const renglon = (numero: string, orden: number, cuenta: string, debito: number, credito: number) => `insert into historico_renglones
        (empresa_id, documento_id, orden, fecha, cuenta, tercero_nit, centro_costo, sede_id, detalle, debito_centavos, credito_centavos)
        values ('${empresa}', '00000000-0000-4000-8000-0000000025${numero}', ${orden}, '2024-05-10', '${cuenta}', '900100001', 'CC-01', '${sedeId("Centro")}', 'Pago', ${debito}, ${credito})`;
      expect(await codigoDe(tx, `${documento("01")}; ${renglon("01", 1, "220505", 100000, 0)}; ${renglon("01", 2, "111005", 0, 90000)}`)).toBe("CC023");
      expect(await codigoDe(tx, `${documento("02")}; ${renglon("02", 1, "220505", 100000, 0)}; ${renglon("02", 2, "111005", 0, 100000)}`)).toBeNull();
      expect(await codigoDe(tx, `insert into saldos_iniciales_nube (empresa_id, fecha_corte, cuenta, tercero_nit, centro_costo, saldo_debito_centavos, saldo_credito_centavos)
        values ('${empresa}', '2026-09-30', '220505', '900100001', '', 0, 5000000)`)).toBeNull();
      await como(tx, CONTADOR);
      expect((await tx`select id from historico_renglones where documento_id = '00000000-0000-4000-8000-000000002502'`).length).toBe(2);
      expect((await tx`select 1 from saldos_iniciales_nube`).length).toBe(1);
      expect(await codigoDe(tx, `delete from historico_documentos`)).toBe("42501");
      await tx.unsafe("reset role");
      await como(tx, CENTRO_PERSONA);
      expect((await tx`select id from historico_documentos`).length).toBe(0);
      expect((await tx`select 1 from saldos_iniciales_nube`).length).toBe(0);
    });
  });

  it("si la base trae la historia (pnpm demo), los tres anticipos están confirmados y su factura sigue sin pagar", async (contexto) => {
    const docs = await sql<{ tercero: string; total_centavos: string }[]>`
      select tercero, total_centavos::text from documentos
      where empresa_id = ${empresa} and modulo = 'egresos' and tipo_documento = 'CE' and estado = 'confirmado' and explicacion ->> 'tipo' = 'anticipo'`;
    if (docs.length === 0) {
      contexto.skip();
      return;
    }
    expect(docs.map((d) => `${d.tercero}:${d.total_centavos}`).sort()).toEqual(mes.anticipos.map((a) => `${a.nit}:${BigInt(a.valor) * 100n}`).sort());
  });
});
