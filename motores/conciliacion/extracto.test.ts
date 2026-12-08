// R33 · Casos dorados de la vista del extracto entero y de los gastos bancarios del mes (decisión 0005 §f; brief, 6a y
// 6e). World Office causa y concilia; la plataforma controla que esté bien: cada línea del extracto queda en un solo
// estado («Cruzó la plataforma», «La concilia World Office» o «Sin cruzar»), los totales por estado suman el movimiento
// del extracto, y los gastos bancarios del extracto se comparan con lo que World Office causó (leído por la API).
// La vista no propone nada: ningún documento sale a World Office por ella (prohibición 10).
import { describe, expect, it } from "vitest";
import { dePesos, formatoPesos, type Centavos } from "../../nucleo/dinero";
import { CREDITO, GASTO_QUE_WO_NO_CAUSO } from "../../simulador/bancos";
import { SEDES } from "../../simulador/catalogo";
import { generarMes } from "../../simulador/index";
import { fuentesDeComprasLeidas, historialDelMes, ventasConTarjetaDelMes } from "../../simulador/lectura";
import { procesarCompras } from "../compras/motor";
import { procesarEgresos } from "../egresos/motor";
import { comoExistente } from "../existentes";
import { moduloDe } from "../registro";
import type { CreditoEntrada, DocumentoExistente, DocumentoDeWorldOffice, EntradaMotor, FilaReporte, FuenteEntrada, GastoCausadoPorWo, ParametroEntrada, ReportePropuesto, SedeEntrada } from "../tipos";
import { ESTADOS_DE_LINEA, TITULO_DEL_EXTRACTO, TITULO_DE_GASTOS } from "./extracto";
import { procesarConciliacion } from "./motor";

const SEDE: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const ADQUIRENTE = "900200002";
const parametro = (clave: string, valor: string): ParametroEntrada => ({ clave, valor, unidad: "texto", vigente_desde: "2026-01-01", estado: "supuesto" });
const PARAMETROS: ParametroEntrada[] = [
  parametro("cuenta.bancos", "111005"), parametro("cuenta.datafono_por_cobrar", "138095"), parametro("cuenta.comision_datafono", "530515"),
  parametro("cuenta.anticipo_retefuente", "135515"), parametro("cuenta.anticipo_ica", "135518"), parametro("cuenta.gasto_bancario", "530505"),
  parametro("tercero.datafono", ADQUIRENTE), parametro("datafono.comision", "0.02"), parametro("datafono.retefuente", "0.015"), parametro("datafono.reteica", "0.00414"),
  parametro("cruce.ventana_dias", "3"), parametro("redondeo.modo", "mitad_arriba"), parametro("redondeo.multiplo", "100"),
];

type Linea = [fecha: string, descripcion: string, referencia: string, valor: bigint];
const fuente = (id: string, tipo: string, nombre: string, contenido: string, sede: string | null = SEDE.id): FuenteEntrada => ({ id, sede_id: sede, modulo: "conciliacion", periodo: "2026-10", tipo, nombre, formato: "csv", contenido, ocurrencia: 1 });
const extracto = (lineas: Linea[]): FuenteEntrada => fuente("fuente-extracto", "extracto", "extracto-centro.csv", ["fecha,descripcion,referencia,valor", ...lineas.map((l) => l.join(","))].join("\n") + "\n");
const datafono = fuente("fuente-datafono", "datafono", "datafono-centro.csv", "fecha,lote,venta_bruta,comision,retefuente,reteica,neto,fecha_deposito\n2026-10-09,DAT-CEN-1009,1000000,20000,15000,4140,960860,2026-10-09\n");
// El extracto de la tarjeta de la empresa, ya procesado (contexto): su pago es el débito del banco del 15.
const tarjeta = fuente("fuente-tarjeta", "extracto_tarjeta", "extracto-tarjeta.csv", "fecha,comercio,valor,cuotas,tipo\n2026-10-15,PAGO RECIBIDO GRACIAS,-1865200,0,pago\n2026-10-20,RESTAURANTE,214000,1,compra\n", null);

const egreso: DocumentoExistente = {
  llave_origen: "egreso:Banco:2026-10-08:FS-1001:50000000", estado: "en_revision", tipo_documento: "CE", modulo: "egresos", sede_id: SEDE.id,
  fecha: "2026-10-08", tercero: "900100001", total: dePesos(500_000n), lineas: [], explicacion: { campos: [], alertas: [], datos: { banco: "Banco", referencia: "FS-1001" } },
};
// La nota de la cuota del crédito, como la deja credito.ts: el campo «Extracto» nombra la línea que debitó.
const cuota: DocumentoExistente = {
  llave_origen: "credito:CR-0001:cuota:1", estado: "confirmado", tipo_documento: "CC", modulo: "conciliacion", sede_id: SEDE.id, fecha: "2026-10-13", total: dePesos(1_000_000n), lineas: [],
  explicacion: { campos: [{ campo: "Extracto", valor: "2026-10-13 · DEBITO CUOTA CREDITO · CR-0001 · -$ 1.000.000", origen: "fuente" }], alertas: [], datos: { tipo: "credito_bancario", credito: "CR-0001" } },
};
// Un egreso que el contador registró a mano en World Office (R30): lo concilia World Office, no la plataforma.
const ceEnWo: DocumentoDeWorldOffice = { tipo: "CE", numero: "CE-7101", id_wo: "91001", tercero: "900100009", valor: dePesos(320_000n), fecha: "2026-10-18" };

const LINEAS: Linea[] = [
  ["2026-10-05", "CUOTA DE MANEJO", "", -35_900n],
  ["2026-10-08", "PAGO PROVEEDOR", "FS-1001", -500_000n],
  ["2026-10-09", "ABONO DATAFONO", "DAT-CEN-1009", 960_860n],
  ["2026-10-12", "COMISION TRANSFERENCIA", "", -4_200n],
  ["2026-10-12", "COMISION TRANSFERENCIA", "", -4_200n],
  ["2026-10-13", "DEBITO CUOTA CREDITO", "CR-0001", -1_000_000n],
  ["2026-10-15", "PAGO TARJETA CREDITO EMPRESARIAL", "4410", -1_865_200n],
  ["2026-10-17", "TRANSFERENCIA", "", -320_000n],
  ["2026-10-22", "CONSIGNACION EFECTIVO", "", 2_400_000n],
  ["2026-10-30", "GMF 4X1000", "", -14_920n],
];
// Lo que causó la conciliación de World Office en Centro: cuota de manejo, una sola comisión y el 4×1000.
const gasto = (concepto: string, pesos: bigint, centro = "CC-01", documento = "NC-7001"): GastoCausadoPorWo => ({ documento, id_wo: "90001", fecha: "2026-10-31", centro_costo: centro, cuenta: "530505", concepto, valor: dePesos(pesos) });
const CAUSADOS: GastoCausadoPorWo[] = [gasto("CUOTA DE MANEJO 2026-10-05", 35_900n), gasto("COMISION TRANSFERENCIA 2026-10-12", 4_200n), gasto("GMF 4X1000 2026-10-30", 14_920n), gasto("COMISION TRANSFERENCIA 2026-10-12", 4_200n, "CC-02", "NC-7002")];

function entrada(opciones: { gastos?: GastoCausadoPorWo[] | null; mensaje?: string } = {}): EntradaMotor {
  return {
    fuentes: [extracto(LINEAS), datafono], sedes: [SEDE], catalogo: [], reglas: [], parametros: PARAMETROS, existentes: [egreso, cuota], contexto: [tarjeta],
    documentosDeWorldOffice: [ceEnWo],
    ...(opciones.gastos === null ? { lecturaDeGastosDeWo: opciones.mensaje ?? "World Office no respondió" } : { gastosDeWorldOffice: opciones.gastos ?? CAUSADOS }),
  };
}

const reporteDe = (reportes: ReportePropuesto[] | undefined, titulo: string, sede: string | null = SEDE.id): ReportePropuesto | undefined => (reportes ?? []).find((r) => r.titulo === titulo && r.sede_id === sede);
const pesos = (texto: string | undefined): bigint => {
  const limpio = (texto ?? "").replace(/[$\s.]/g, "").replace(",", ".");
  const [entero = "0", dec = ""] = limpio.split(".");
  return BigInt(entero) * 100n + BigInt((dec + "00").slice(0, 2)) * (entero.startsWith("-") ? -1n : 1n);
};
const filaDe = (r: ReportePropuesto | undefined, descripcion: string, k = 0): FilaReporte | undefined => (r?.filas ?? []).filter((f) => f["descripcion"] === descripcion)[k];

describe("R33 · el extracto entero, línea por línea", () => {
  const resultado = procesarConciliacion(entrada());
  const vista = reporteDe(resultado.reportes, TITULO_DEL_EXTRACTO);

  it("hay una vista del extracto de la sede y el mes, con una fila por línea", () => {
    expect(vista?.periodo).toBe("2026-10");
    expect(vista?.filas).toHaveLength(LINEAS.length);
  });

  it("cada línea queda en un solo estado, y con qué cruzó", () => {
    for (const f of vista?.filas ?? []) expect(ESTADOS_DE_LINEA).toContain(f["estado"]);
    const estado = (descripcion: string, k = 0): [string | undefined, string | undefined] => [filaDe(vista, descripcion, k)?.["estado"], filaDe(vista, descripcion, k)?.["con_que"]];
    expect(estado("ABONO DATAFONO")).toEqual(["Cruzó la plataforma", expect.stringMatching(/datáfono DAT-CEN-1009/i)]);
    expect(estado("PAGO PROVEEDOR")).toEqual(["Cruzó la plataforma", expect.stringMatching(/egreso FS-1001/i)]);
    expect(estado("DEBITO CUOTA CREDITO")).toEqual(["Cruzó la plataforma", expect.stringMatching(/crédito CR-0001, cuota 1/i)]);
    expect(estado("PAGO TARJETA CREDITO EMPRESARIAL")).toEqual(["Cruzó la plataforma", expect.stringMatching(/pago de la tarjeta/i)]);
    expect(estado("CUOTA DE MANEJO")).toEqual(["La concilia World Office", expect.stringMatching(/NC-7001/)]);
    expect(estado("COMISION TRANSFERENCIA", 0)).toEqual(["La concilia World Office", expect.stringMatching(/NC-7001/)]);
    expect(estado("GMF 4X1000")).toEqual(["La concilia World Office", expect.stringMatching(/NC-7001/)]);
    expect(estado("TRANSFERENCIA")).toEqual(["La concilia World Office", expect.stringMatching(/CE-7101/)]);
    // La segunda comisión no la causó World Office en Centro (la NC-7002 es de Cable, CC-02): sin cruzar.
    expect(estado("COMISION TRANSFERENCIA", 1)).toEqual(["Sin cruzar", expect.stringMatching(/World Office no causó/i)]);
    expect(estado("CONSIGNACION EFECTIVO")[0]).toBe("Sin cruzar");
  });

  it("los totales por estado suman el movimiento del extracto", () => {
    const total = LINEAS.reduce((s, l) => s + l[3] * 100n, 0n);
    const porEstado = new Map<string, bigint>();
    for (const f of vista?.filas ?? []) porEstado.set(String(f["estado"]), (porEstado.get(String(f["estado"])) ?? 0n) + pesos(f["valor"]));
    expect([...porEstado.values()].reduce((a, b) => a + b, 0n)).toBe(total);
    // Plataforma: 960.860 − 500.000 − 1.000.000 − 1.865.200 = −2.404.340 · World Office: −35.900 − 4.200 − 14.920 − 320.000 = −375.020
    // Sin cruzar: −4.200 + 2.400.000 = 2.395.800 · Total: −383.560
    expect(porEstado.get("Cruzó la plataforma")).toBe(-240_434_000n);
    expect(porEstado.get("La concilia World Office")).toBe(-37_502_000n);
    expect(porEstado.get("Sin cruzar")).toBe(239_580_000n);
    expect(vista?.nota).toContain(`Total del extracto: ${formatoPesos(-38_356_000n as Centavos)}`);
    expect(vista?.nota).toMatch(/Cruzó la plataforma: 4 líneas, -\$ 2\.404\.340/);
    expect(vista?.nota).toMatch(/La concilia World Office: 4 líneas, -\$ 375\.020/);
    expect(vista?.nota).toMatch(/Sin cruzar: 2 líneas, \$ 2\.395\.800/);
  });

  it("ningún documento sale por la vista: solo la NC del datáfono, como sin ella", () => {
    expect(resultado.propuestas.map((p) => p.llave_origen)).toEqual(["datafono:CC-01:2026-10:2026-10-05"]);
    expect(resultado.excepciones).toEqual([]);
  });
});

describe("R33 · un pago que el contador ya registró a mano en World Office", () => {
  it("su egreso en la plataforma dice «Ya está en World Office»: la línea la concilia World Office, con el CE de allá", () => {
    const yaEnWo: DocumentoExistente = { ...egreso, llave_origen: "egreso:Banco:2026-10-17:FS-2002:32000000", fecha: "2026-10-17", total: dePesos(320_000n), explicacion: { campos: [], alertas: [], datos: { banco: "Banco", referencia: "FS-2002", ya_en_world_office: "CE-7101" } } };
    const r = procesarConciliacion({ ...entrada(), existentes: [egreso, cuota, yaEnWo] });
    const fila = filaDe(reporteDe(r.reportes, TITULO_DEL_EXTRACTO), "TRANSFERENCIA");
    expect([fila?.["estado"], fila?.["con_que"]]).toEqual(["La concilia World Office", expect.stringMatching(/CE-7101/)]);
  });
});

describe("R33 · casos de la revisión", () => {
  it("dos copias del mismo extracto en una corrida no duplican la vista ni los gastos", () => {
    const copia = { ...extracto(LINEAS), id: "fuente-extracto-2", ocurrencia: 2 };
    const r = procesarConciliacion({ ...entrada(), fuentes: [extracto(LINEAS), copia, datafono] });
    expect(reporteDe(r.reportes, TITULO_DEL_EXTRACTO)?.filas).toHaveLength(LINEAS.length);
    expect(reporteDe(r.reportes, TITULO_DE_GASTOS)?.nota).toMatch(/el extracto trae \$ 59\.220 en gastos bancarios; World Office causó \$ 55\.020/i);
  });

  it("World Office causó las dos comisiones en un solo asiento: las dos líneas las concilia World Office y la clase cuadra", () => {
    const juntas = [...CAUSADOS.filter((g) => !/COMISION/.test(g.concepto) || g.centro_costo !== "CC-01"), gasto("COMISIONES TRANSFERENCIA OCTUBRE", 8_400n)];
    const r = procesarConciliacion(entrada({ gastos: juntas }));
    const vista = reporteDe(r.reportes, TITULO_DEL_EXTRACTO);
    expect([0, 1].map((k) => filaDe(vista, "COMISION TRANSFERENCIA", k)?.["estado"])).toEqual(["La concilia World Office", "La concilia World Office"]);
    expect(reporteDe(r.reportes, TITULO_DE_GASTOS)?.filas.find((f) => f["gasto"] === "Comisiones")?.["diferencia"]).toBe("$ 0");
  });

  it("el asiento que nombra la fecha de una línea es de esa línea, aunque otra del mismo valor llegue antes", () => {
    const lineas: Linea[] = [["2026-10-05", "COMISION TRANSFERENCIA", "", -4_200n], ["2026-10-12", "COMISION TRANSFERENCIA", "", -4_200n]];
    const r = procesarConciliacion({ ...entrada({ gastos: [gasto("COMISION TRANSFERENCIA 2026-10-12", 4_200n)] }), fuentes: [extracto(lineas)] });
    const vista = reporteDe(r.reportes, TITULO_DEL_EXTRACTO);
    expect(vista?.filas.map((f) => [f["fecha"], f["estado"]])).toEqual([["2026-10-05", "Sin cruzar"], ["2026-10-12", "La concilia World Office"]]);
    expect(reporteDe(r.reportes, TITULO_DE_GASTOS)?.filas.find((f) => f["gasto"] === "Comisiones")?.["que_hacer"]).toContain("COMISION TRANSFERENCIA del 2026-10-05");
  });

  it("la nota del crédito en la cola no se llama «por enviar»", () => {
    const enCola: DocumentoExistente = { ...cuota, estado: "en_cola" };
    const r = procesarConciliacion({ ...entrada(), existentes: [egreso, enCola] });
    expect(filaDe(reporteDe(r.reportes, TITULO_DEL_EXTRACTO), "DEBITO CUOTA CREDITO")?.["con_que"]).toMatch(/enviada a World Office/);
  });

  it("el texto no pide «procesar otra vez» lo que ya se procesó: pide cargar el extracto otra vez", () => {
    const gastos = reporteDe(procesarConciliacion(entrada()).reportes, TITULO_DE_GASTOS);
    for (const f of gastos?.filas ?? []) expect(f["que_hacer"]).not.toMatch(/procesa otra vez el extracto\.$/);
    expect(gastos?.filas.find((f) => f["gasto"] === "Comisiones")?.["que_hacer"]).toMatch(/carga otra vez el extracto/i);
  });

  it("sin los CE de World Office, la vista lo dice", () => {
    const r = procesarConciliacion({ ...entrada(), documentosDeWorldOffice: [], lecturaDeEgresosDeWo: "World Office no dejó leer sus comprobantes de egreso" });
    expect(reporteDe(r.reportes, TITULO_DEL_EXTRACTO)?.nota).toContain("World Office no dejó leer sus comprobantes de egreso");
  });
});

describe("R33 · gastos bancarios del extracto contra lo que causó World Office", () => {
  it("la comisión que World Office no causó aparece con su diferencia y qué hacer", () => {
    const gastos = reporteDe(procesarConciliacion(entrada()).reportes, TITULO_DE_GASTOS);
    const fila = (gasto: string): FilaReporte | undefined => gastos?.filas.find((f) => f["gasto"] === gasto);
    expect([fila("Cuota de manejo")?.["en_el_extracto"], fila("Cuota de manejo")?.["causado_por_world_office"], fila("Cuota de manejo")?.["diferencia"]]).toEqual(["$ 35.900", "$ 35.900", "$ 0"]);
    expect([fila("Comisiones")?.["en_el_extracto"], fila("Comisiones")?.["causado_por_world_office"], fila("Comisiones")?.["diferencia"]]).toEqual(["$ 8.400", "$ 4.200", "$ 4.200"]);
    expect(fila("Comisiones")?.["que_hacer"]).toMatch(/pídele a World Office/i);
    expect([fila("4×1000")?.["en_el_extracto"], fila("4×1000")?.["causado_por_world_office"], fila("4×1000")?.["diferencia"]]).toEqual(["$ 14.920", "$ 14.920", "$ 0"]);
    expect(fila("Total")?.["diferencia"]).toBe("$ 4.200");
    expect(gastos?.nota).toMatch(/el extracto trae \$ 59\.220 en gastos bancarios; World Office causó \$ 55\.020/i);
  });

  it("si World Office causó de más, dice que se corrija en World Office", () => {
    const gastos = reporteDe(procesarConciliacion(entrada({ gastos: [...CAUSADOS, gasto("CUOTA DE MANEJO 2026-10-05", 35_900n, "CC-01", "NC-7003")] })).reportes, TITULO_DE_GASTOS);
    const fila = gastos?.filas.find((f) => f["gasto"] === "Cuota de manejo");
    expect(fila?.["diferencia"]).toBe("-$ 35.900");
    expect(fila?.["que_hacer"]).toMatch(/corrígelo en World Office/i);
    expect(fila?.["que_hacer"]).toContain("NC-7003");
  });

  it("si World Office no dejó leer, no inventa lo causado: lo dice, y los gastos quedan sin cruzar", () => {
    const r = procesarConciliacion(entrada({ gastos: null, mensaje: "World Office no dejó leer lo que causó su conciliación del extracto." }));
    const gastos = reporteDe(r.reportes, TITULO_DE_GASTOS);
    expect(gastos?.nota).toContain("World Office no dejó leer");
    expect(gastos?.filas.find((f) => f["gasto"] === "Comisiones")?.["causado_por_world_office"]).toBe("Sin leer");
    expect(filaDe(reporteDe(r.reportes, TITULO_DEL_EXTRACTO), "CUOTA DE MANEJO")?.["estado"]).toBe("Sin cruzar");
  });
});

describe("R33 · el extracto de octubre sembrado", () => {
  const mes = generarMes();
  const texto = (valor: unknown): string => String(valor ?? "");
  const declarado = (modulo: string, tipo: string): boolean => (moduloDe(modulo)?.fuentes ?? []).some((f) => f.tipo === tipo);
  const fuentesDe = (modulo: string): FuenteEntrada[] => mes.tablas.fuentes.filter((f) => f.modulo === modulo && declarado(modulo, texto(f.tipo))).map((f) => ({
    id: texto(f.id), sede_id: f.sede_id === null ? null : texto(f.sede_id), modulo, periodo: texto(f.periodo), tipo: texto(f.tipo), nombre: texto(f.nombre),
    formato: f.formato === "csv" ? "csv" : "xml", contenido: texto(f.contenido), ocurrencia: Number(f.ocurrencia),
  }));
  const base: Omit<EntradaMotor, "fuentes" | "reglas" | "existentes"> = {
    sedes: mes.tablas.sedes.map((s) => ({ id: texto(s.id), nombre: texto(s.nombre), centro_costo_wo: texto(s.centro_costo_wo), bodega_wo: texto(s.bodega_wo), codigo_municipio: texto(s.codigo_municipio) })),
    catalogo: mes.tablas.catalogo_wo.map((c) => ({ tipo: texto(c.tipo), codigo: texto(c.codigo), nombre: texto(c.nombre) })),
    parametros: mes.tablas.parametros.map((p) => ({ clave: texto(p.clave), valor: texto(p.valor), unidad: texto(p.unidad), vigente_desde: texto(p.vigente_desde), estado: "supuesto" as const })),
  };
  const reglasDe = (modulo: string) => mes.tablas.reglas.filter((r) => r.modulo === modulo).map((r) => ({ id: texto(r.id), modulo, condicion: r.condicion as Record<string, unknown>, resultado: r.resultado as Record<string, unknown>, confirmaciones: 0 }));
  const sede = (nombre: string): string => texto(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id);
  const compras = procesarCompras({ ...base, fuentes: fuentesDeComprasLeidas(mes), reglas: reglasDe("compras"), existentes: [], historial: historialDelMes(mes) });
  const egresos = procesarEgresos({ ...base, fuentes: fuentesDe("egresos"), reglas: reglasDe("egresos"), existentes: compras.propuestas.map((p) => comoExistente(p)) });
  // Lo que World Office causó, como lo trae la API: los asientos del documento NC, con sus códigos (lib/gastos-wo.ts).
  const codigo = (lista: { id: number; codigo: string }[], id: number): string => lista.find((x) => x.id === id)?.codigo ?? "";
  const causados: GastoCausadoPorWo[] = mes.doble.contablesCausados.filter((c) => c.modo === undefined).flatMap((c) => c.asientos.filter((a) => a.valorDebito > 0).map((a) => ({
    documento: `NC-${c.numero}`, id_wo: String(c.id), fecha: c.fecha, centro_costo: codigo(mes.doble.centrosCosto, a.centroCostosId), cuenta: codigo(mes.doble.cuentas, a.cuentaContableId), concepto: a.concepto, valor: dePesos(BigInt(a.valorDebito)),
  })));
  const credito: CreditoEntrada = { numero: CREDITO.numero, banco: CREDITO.banco, sede_id: sede("Centro"), valor: dePesos(CREDITO.valor), tasa_mensual: CREDITO.tasaMensual, plazo: CREDITO.plazo, desembolso: CREDITO.desembolso };
  const resultado = procesarConciliacion({
    ...base, fuentes: fuentesDe("conciliacion"), reglas: reglasDe("conciliacion"), existentes: egresos.propuestas.map((p) => comoExistente(p)), contexto: [],
    ventasConTarjeta: ventasConTarjetaDelMes(mes), creditos: [credito], gastosDeWorldOffice: causados,
  });

  it("Centro y Cable tienen su vista y cada línea un estado; los totales cuadran con el extracto", () => {
    for (const nombre of ["Centro", "Cable"]) {
      const vista = reporteDe(resultado.reportes, TITULO_DEL_EXTRACTO, sede(nombre));
      const contenido = texto(mes.tablas.fuentes.find((f) => f.tipo === "extracto" && f.sede_id === sede(nombre))?.contenido);
      const lineas = contenido.trim().split("\n").slice(1);
      expect(vista?.filas).toHaveLength(lineas.length);
      for (const f of vista?.filas ?? []) expect(ESTADOS_DE_LINEA).toContain(f["estado"]);
      const total = lineas.reduce((s, l) => s + BigInt(l.split(",")[3] ?? "0") * 100n, 0n);
      expect((vista?.filas ?? []).reduce((s, f) => s + pesos(f["valor"]), 0n)).toBe(total);
      expect(vista?.nota).toContain(`Total del extracto: ${formatoPesos(total as Centavos)}`);
    }
    // Circunvalar no cargó su extracto: no hay vista.
    expect(reporteDe(resultado.reportes, TITULO_DEL_EXTRACTO, sede("Circunvalar"))).toBeUndefined();
  });

  it("en Centro, la cuota del crédito y el pago de la tarjeta los cruzó la plataforma", () => {
    const vista = reporteDe(resultado.reportes, TITULO_DEL_EXTRACTO, sede("Centro"));
    expect(filaDe(vista, "DEBITO CUOTA CREDITO")?.["estado"]).toBe("Cruzó la plataforma");
    expect(filaDe(vista, "PAGO TARJETA CREDITO EMPRESARIAL")?.["estado"]).toBe("Cruzó la plataforma");
  });

  it("la diferencia sembrada: en Cable World Office no causó una comisión de 4.200; en Centro cuadra", () => {
    expect(GASTO_QUE_WO_NO_CAUSO.sede).toBe("cable");
    const cable = reporteDe(resultado.reportes, TITULO_DE_GASTOS, sede("Cable"));
    expect(cable?.filas.find((f) => f["gasto"] === "Comisiones")?.["diferencia"]).toBe("$ 4.200");
    expect(cable?.filas.find((f) => f["gasto"] === "Total")?.["diferencia"]).toBe("$ 4.200");
    const centro = reporteDe(resultado.reportes, TITULO_DE_GASTOS, sede("Centro"));
    expect(centro?.filas.find((f) => f["gasto"] === "Total")?.["diferencia"]).toBe("$ 0");
    expect(SEDES.find((s) => s.clave === "cable")?.centroCosto).toBe("CC-02");
  });

  it("la vista no agrega documentos: lo propuesto es lo mismo que sin lo causado por World Office", () => {
    const sin = procesarConciliacion({
      ...base, fuentes: fuentesDe("conciliacion"), reglas: reglasDe("conciliacion"), existentes: egresos.propuestas.map((p) => comoExistente(p)), contexto: [],
      ventasConTarjeta: ventasConTarjetaDelMes(mes), creditos: [credito],
    });
    expect(resultado.propuestas.map((p) => p.llave_origen)).toEqual(sin.propuestas.map((p) => p.llave_origen));
    expect(resultado.excepciones.map((x) => x.llave)).toEqual(sin.excepciones.map((x) => x.llave));
  });
});
