// R32 · Casos dorados del crédito bancario (motores/conciliacion/credito.ts), resueltos a mano.
// D117 [S]: la tabla del banco es un CSV (cuota,fecha,valor_cuota,capital,interes,saldo, en pesos; la fila 0 es el
// desembolso) y la plataforma la recalcula con cuota fija (sistema francés) y la tasa del alta; si difieren en más de
// $ 1, avisa. Cuentas de ejemplo (D78, sin contador): bancos 111005, la obligación 210505 (cuenta.credito_bancario) y
// los intereses 530520 (cuenta.intereses_financieros). El tercero es el banco del crédito.
import { describe, expect, it } from "vitest";
import { dePesos, type Centavos, type ReglaRedondeo } from "../../nucleo/dinero";
import { CREDITO, tablaDelCredito } from "../../simulador/bancos";
import { generarMes } from "../../simulador/index";
import { moduloDe, FUENTES_QUE_NINGUN_MOTOR_LEE } from "../registro";
import type { CreditoEntrada, DocumentoExistente, EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../tipos";
import { comoExistente } from "../existentes";
import { cuotaFija, recalcular } from "./credito";
import { procesarConciliacion } from "./motor";

const CENTRO: SedeEntrada = { id: "sede-centro", nombre: "Centro", centro_costo_wo: "CC-01", bodega_wo: "BOD-01", codigo_municipio: "17001" };
const BANCO = "900200001";
const parametro = (clave: string, valor: string): ParametroEntrada => ({ clave, valor, unidad: "texto", vigente_desde: "2026-01-01", estado: "supuesto" });
const PARAMETROS: ParametroEntrada[] = [
  parametro("cuenta.bancos", "111005"), parametro("cuenta.credito_bancario", "210505"), parametro("cuenta.intereses_financieros", "530520"),
  parametro("cruce.ventana_dias", "3"), parametro("cruce.tolerancia", "100000"), parametro("redondeo.modo", "mitad_arriba"), parametro("redondeo.multiplo", "100"),
];
const AL_CENTAVO: ReglaRedondeo = { modo: "mitad_arriba", multiplo: 1n };
const AL_PESO: ReglaRedondeo = { modo: "mitad_arriba", multiplo: 100n };
const CATALOGO = [{ tipo: "tercero", codigo: BANCO, nombre: "Banco Cafetero del Eje S.A." }];

// Un crédito chico, para hacerlo a mano: 3.000.000 al 2 % mes vencido, 3 cuotas, desembolsado el 5 de octubre.
const CHICO: CreditoEntrada = { numero: "CR-0001", banco: BANCO, sede_id: CENTRO.id, valor: dePesos(3_000_000n), tasa_mensual: "0.02", plazo: 3, desembolso: "2026-10-05" };
const SEMBRADO: CreditoEntrada = { numero: CREDITO.numero, banco: BANCO, sede_id: CENTRO.id, valor: dePesos(CREDITO.valor), tasa_mensual: "0.0145", plazo: CREDITO.plazo, desembolso: CREDITO.desembolso };

const c = (pesos: number, cent: number): Centavos => (BigInt(pesos) * 100n + BigInt(cent)) as Centavos;
type FilaTabla = [cuota: number, fecha: string, valorCuota: number, capital: number, interes: number, saldo: number];
const tabla = (filas: FilaTabla[], nombre = "tabla-credito-CR-0001.csv", id = "fuente-tabla", periodo = "2026-10"): FuenteEntrada => ({
  id, sede_id: null, modulo: "conciliacion", periodo, tipo: "tabla_credito", nombre, formato: "csv",
  contenido: ["cuota,fecha,valor_cuota,capital,interes,saldo", ...filas.map((f) => f.join(","))].join("\n") + "\n", ocurrencia: 1,
});
// La tabla del banco del crédito chico, en pesos (el banco redondea al peso).
const TABLA_CHICA: FilaTabla[] = [
  [0, "2026-10-05", 0, 0, 0, 3_000_000],
  [1, "2026-11-05", 1_040_264, 980_264, 60_000, 2_019_736],
  [2, "2026-12-05", 1_040_264, 999_869, 40_395, 1_019_867],
  [3, "2027-01-05", 1_040_264, 1_019_867, 20_397, 0],
];
type LineaExtracto = [fecha: string, descripcion: string, referencia: string, valor: number];
const extracto = (lineas: LineaExtracto[], periodo = "2026-10", id = `extracto-${periodo}`): FuenteEntrada => ({
  id, sede_id: CENTRO.id, modulo: "conciliacion", periodo, tipo: "extracto", nombre: `extracto-centro-${periodo}.csv`, formato: "csv",
  contenido: ["fecha,descripcion,referencia,valor", ...lineas.map((l) => l.join(","))].join("\n") + "\n", ocurrencia: 1,
});

function entrada(fuentes: FuenteEntrada[], opciones: { existentes?: DocumentoExistente[]; contexto?: FuenteEntrada[]; creditos?: CreditoEntrada[]; cerrados?: { sede_id: string; mes: string }[] } = {}): EntradaMotor {
  return {
    fuentes, sedes: [CENTRO], catalogo: CATALOGO, reglas: [], parametros: PARAMETROS, existentes: opciones.existentes ?? [], contexto: opciones.contexto ?? [],
    creditos: opciones.creditos ?? [CHICO], periodosCerrados: opciones.cerrados ?? [],
  };
}
const delCredito = (r: ReturnType<typeof procesarConciliacion>) => r.propuestas.filter((p) => p.explicacion.datos?.["tipo"] === "credito_bancario");
const lineas = (doc: { lineas: { cuenta: string; tercero: string | null; centro_costo: string | null; debito: bigint; credito: bigint }[] }) =>
  doc.lineas.map((l) => [l.cuenta, l.tercero, l.centro_costo, l.debito, l.credito]);

describe("la tabla recalculada (R32, D117: cuota fija y la tasa del alta)", () => {
  it("la cuota fija de 3.000.000 al 2 % en 3 meses es 1.040.264,02: P·i·(1+i)^n / ((1+i)^n − 1), en centavos", () => {
    // 1,02³ = 1,061208; 3.000.000 × 0,02 × 1,061208 = 63.672,48; ÷ 0,061208 = 1.040.264,02.
    expect(cuotaFija(CHICO.valor, CHICO.tasa_mensual, CHICO.plazo, AL_CENTAVO)).toBe(c(1_040_264, 2));
    // Con el redondeo de Parámetros (al peso, mitad arriba [S]), como liquida el banco: 1.040.264.
    expect(cuotaFija(CHICO.valor, CHICO.tasa_mensual, CHICO.plazo, AL_PESO)).toBe(c(1_040_264, 0));
  });

  it("las tres cuotas a mano: interés sobre el saldo, capital = cuota − interés, la última cierra el saldo", () => {
    // 1: interés 3.000.000 × 0,02 = 60.000,00; capital 980.264,02; saldo 2.019.735,98.
    // 2: interés 2.019.735,98 × 0,02 = 40.394,7196 → 40.394,72; capital 999.869,30; saldo 1.019.866,68.
    // 3: interés 1.019.866,68 × 0,02 = 20.397,3336 → 20.397,33; capital 1.019.866,68 (el saldo); cuota 1.040.264,01.
    expect(recalcular(CHICO, AL_CENTAVO).map((x) => [x.cuota, x.fecha, x.valor, x.capital, x.interes, x.saldo])).toEqual([
      [1, "2026-11-05", c(1_040_264, 2), c(980_264, 2), c(60_000, 0), c(2_019_735, 98)],
      [2, "2026-12-05", c(1_040_264, 2), c(999_869, 30), c(40_394, 72), c(1_019_866, 68)],
      [3, "2027-01-05", c(1_040_264, 1), c(1_019_866, 68), c(20_397, 33), c(0, 0)],
    ]);
  });

  it("el redondeo en centavos: al peso, 40.394,72 sube a 40.395 y 20.397,34 baja a 20.397; da la tabla del banco", () => {
    expect(recalcular(CHICO, AL_PESO).map((x) => [x.cuota, x.valor / 100n, x.capital / 100n, x.interes / 100n, x.saldo / 100n])).toEqual(
      TABLA_CHICA.slice(1).map((f) => [f[0], BigInt(f[2]), BigInt(f[3]), BigInt(f[4]), BigInt(f[5])]),
    );
    expect(recalcular(CHICO, AL_PESO).every((x) => x.valor % 100n === 0n && x.interes % 100n === 0n)).toBe(true);
  });

  it("el crédito sembrado: 36 cuotas de 2.151.127 pesos (la del banco, al peso) y el saldo llega a cero", () => {
    const filas = recalcular(SEMBRADO, AL_PESO);
    expect(filas).toHaveLength(36);
    expect(filas[0]!.valor).toBe(dePesos(2_151_127n));
    expect(filas.at(-1)!.saldo).toBe(0n);
  });
});

describe("el desembolso (R32)", () => {
  const conDesembolso = extracto([["2026-10-05", "DESEMBOLSO CREDITO", "CR-0001", 3_000_000], ["2026-10-08", "PAGO PROVEEDOR", "", -120_000]]);

  it("la NC del desembolso: bancos contra la obligación financiera, con el banco, en la sede del crédito, cruzada con el abono del extracto", () => {
    const r = procesarConciliacion(entrada([tabla(TABLA_CHICA), conDesembolso]));
    const [nc, ...otras] = delCredito(r);
    expect(otras).toEqual([]);
    expect(nc).toMatchObject({ sede_id: CENTRO.id, modulo: "conciliacion", periodo: "2026-10", fecha: "2026-10-05", tipo_documento: "CC", tercero: BANCO, llave_origen: "credito:CR-0001:desembolso", total: dePesos(3_000_000n) });
    expect(lineas(nc!)).toEqual([
      ["111005", BANCO, "CC-01", dePesos(3_000_000n), 0n],
      ["210505", BANCO, "CC-01", 0n, dePesos(3_000_000n)],
    ]);
    expect(nc!.explicacion.campos.find((x) => x.campo === "Extracto")?.valor).toContain("2026-10-05");
    expect(r.excepciones.filter((x) => x.motivo === "credito_por_revisar")).toEqual([]);
  });

  it("no se propone dos veces: con la NC ya propuesta, otra carga del extracto no la repite (llave de origen)", () => {
    const primera = procesarConciliacion(entrada([tabla(TABLA_CHICA), conDesembolso]));
    const r = procesarConciliacion(entrada([extracto([["2026-10-05", "DESEMBOLSO CREDITO", "CR-0001", 3_000_000]], "2026-10", "otra-copia")], {
      existentes: delCredito(primera).map((p) => comoExistente(p)), contexto: [tabla(TABLA_CHICA)],
    }));
    expect(delCredito(r)).toEqual([]);
  });

  it("sin el abono en el extracto no se propone: queda por revisar con lo que se buscó", () => {
    const r = procesarConciliacion(entrada([tabla(TABLA_CHICA), extracto([["2026-10-08", "PAGO PROVEEDOR", "", -120_000]])]));
    expect(delCredito(r)).toEqual([]);
    const x = r.excepciones.filter((e) => e.motivo === "credito_por_revisar");
    expect(x).toHaveLength(1);
    expect(x[0]).toMatchObject({ sede_id: null, modulo: "conciliacion", periodo: "2026-10" });
    expect(x[0]!.detalle["razon"]).toContain("no trae el abono del desembolso");
  });

  it("en un mes cerrado no se propone (prohibición 7): lo dice el reporte", () => {
    const r = procesarConciliacion(entrada([tabla(TABLA_CHICA), conDesembolso], { cerrados: [{ sede_id: CENTRO.id, mes: "2026-10" }] }));
    expect(delCredito(r)).toEqual([]);
    const reporte = (r.reportes ?? []).find((x) => x.titulo === "Créditos");
    expect(reporte?.filas[0]?.["Qué pasó"]).toContain("mes cerrado");
  });
});

describe("la cuota del mes (R32)", () => {
  const noviembre = extracto([["2026-11-05", "DEBITO CUOTA CREDITO", "CR-0001", -1_040_264]], "2026-11");
  it("la NC de la cuota: capital a la obligación, intereses al gasto financiero y el total contra el banco, cruzada con el débito", () => {
    const r = procesarConciliacion(entrada([noviembre], { contexto: [tabla(TABLA_CHICA)] }));
    const [nc, ...otras] = delCredito(r);
    expect(otras).toEqual([]);
    expect(nc).toMatchObject({ periodo: "2026-11", fecha: "2026-11-05", llave_origen: "credito:CR-0001:cuota:1", total: dePesos(1_040_264n), tercero: BANCO });
    expect(lineas(nc!)).toEqual([
      ["210505", BANCO, "CC-01", dePesos(980_264n), 0n],
      ["530520", BANCO, "CC-01", dePesos(60_000n), 0n],
      ["111005", BANCO, "CC-01", 0n, dePesos(1_040_264n)],
    ]);
    // La tabla del banco va al peso: la diferencia con la recalculada (2 centavos) no pasa de $ 1 y no avisa.
    expect(nc!.explicacion.alertas).toEqual([]);
    expect(r.excepciones.filter((x) => x.motivo === "credito_por_revisar")).toEqual([]);
  });

  it("la tolerancia de $ 1: un peso de más en el interés no avisa; dos, sí", () => {
    const conInteres = (pesos: number): FilaTabla[] => TABLA_CHICA.map((f) => (f[0] === 1 ? [1, "2026-11-05", 1_040_264, 980_264, 60_000 + pesos, 2_019_736] : f));
    const debito = (pesos: number) => extracto([["2026-11-05", "DEBITO CUOTA CREDITO", "CR-0001", -(1_040_264 + pesos)]], "2026-11");
    const uno = procesarConciliacion(entrada([debito(1)], { contexto: [tabla(conInteres(1))] }));
    expect(uno.excepciones.filter((e) => e.motivo === "credito_por_revisar")).toEqual([]);
    expect(delCredito(uno)[0]?.total).toBe(dePesos(1_040_265n));
    const dos = procesarConciliacion(entrada([debito(2)], { contexto: [tabla(conInteres(2))] }));
    const x = dos.excepciones.filter((e) => e.motivo === "credito_por_revisar");
    expect(x).toHaveLength(1);
    expect(x[0]!.detalle).toMatchObject({ cuota: "1", cobrado: "$ 1.040.266", recalculada: "$ 1.040.264", diferencia: "$ 2", diferencia_interes: "$ 2", diferencia_capital: "$ 0" });
  });

  it("sin el débito de la cuota en el extracto del mes, no se propone y queda por revisar", () => {
    const r = procesarConciliacion(entrada([extracto([["2026-11-20", "PAGO PROVEEDOR", "", -50_000]], "2026-11")], { contexto: [tabla(TABLA_CHICA)] }));
    expect(delCredito(r)).toEqual([]);
    expect(r.excepciones.find((e) => e.motivo === "credito_por_revisar")?.detalle["razon"]).toContain("no trae el débito de la cuota 1");
  });

  it("una tabla sin alta del crédito no se adivina: pide darlo de alta", () => {
    const r = procesarConciliacion(entrada([tabla(TABLA_CHICA)], { creditos: [] }));
    expect(delCredito(r)).toEqual([]);
    expect(r.excepciones.find((e) => e.motivo === "credito_por_revisar")?.siguiente_accion).toContain("alta");
  });
});

describe("lo que encontró la revisión (R32)", () => {
  const OTRO: CreditoEntrada = { ...CHICO, numero: "CR-0002" };
  const TABLA_OTRA = tabla(TABLA_CHICA.map((f) => [...f] as FilaTabla), "tabla-credito-CR-0002.csv", "fuente-tabla-2");

  it("dos créditos con la misma cuota el mismo día: cada débito cruza con uno solo", () => {
    const dosDebitos = extracto([
      ["2026-11-05", "DEBITO CUOTA CREDITO", "CR-0001", -1_040_264],
      ["2026-11-05", "DEBITO CUOTA CREDITO", "", -1_040_264],
    ], "2026-11");
    const r = procesarConciliacion(entrada([dosDebitos], { contexto: [tabla(TABLA_CHICA), TABLA_OTRA], creditos: [CHICO, OTRO] }));
    const nc = delCredito(r);
    expect(nc.map((p) => p.llave_origen).sort()).toEqual(["credito:CR-0001:cuota:1", "credito:CR-0002:cuota:1"]);
    const extractoDe = (n: string) => nc.find((p) => p.llave_origen === `credito:${n}:cuota:1`)?.explicacion.campos.find((x) => x.campo === "Extracto")?.valor;
    expect(extractoDe("CR-0001")).toContain("CR-0001");
    expect(extractoDe("CR-0002")).not.toContain("CR-0001");
  });

  it("un solo débito para dos créditos: el que lleva la referencia de uno no se lo lleva el otro", () => {
    const r = procesarConciliacion(entrada([extracto([["2026-11-05", "DEBITO CUOTA CREDITO", "CR-0001", -1_040_264]], "2026-11")], { contexto: [tabla(TABLA_CHICA), TABLA_OTRA], creditos: [CHICO, OTRO] }));
    expect(delCredito(r).map((p) => p.llave_origen)).toEqual(["credito:CR-0001:cuota:1"]);
  });

  it("la tabla va al crédito cuyo número está entero en el nombre del archivo, el más largo", () => {
    const corto: CreditoEntrada = { ...CHICO, numero: "CR-000" };
    const r = procesarConciliacion(entrada([tabla(TABLA_CHICA), extracto([["2026-10-05", "DESEMBOLSO CREDITO", "CR-0001", 3_000_000]])], { creditos: [corto, CHICO] }));
    expect(delCredito(r).map((p) => p.llave_origen)).toEqual(["credito:CR-0001:desembolso"]);
  });

  it("la diferencia del banco no se abre otra vez con la cuota ya propuesta y la tabla ya procesada", () => {
    const corrida: FilaTabla[] = TABLA_CHICA.map((f) => (f[0] === 1 ? [1, "2026-11-05", 1_040_264, 980_264, 60_005, 2_019_736] : f));
    const debito = extracto([["2026-11-05", "DEBITO CUOTA CREDITO", "CR-0001", -1_040_269]], "2026-11");
    const primera = procesarConciliacion(entrada([debito], { contexto: [tabla(corrida)] }));
    expect(primera.excepciones.filter((e) => e.motivo === "credito_por_revisar")).toHaveLength(1);
    // Diciembre: otro extracto de la sede, con la cuota de noviembre ya propuesta.
    const despues = procesarConciliacion(entrada([extracto([["2026-12-05", "DEBITO CUOTA CREDITO", "CR-0001", -1_040_264]], "2026-12")], {
      contexto: [tabla(corrida), debito], existentes: delCredito(primera).map((p) => comoExistente(p)),
    }));
    expect(despues.excepciones.filter((e) => e.motivo === "credito_por_revisar")).toEqual([]);
    expect(delCredito(despues).map((p) => p.llave_origen)).toEqual(["credito:CR-0001:cuota:2"]);
  });

  it("una cuota del fin de mes que el banco debita el mes siguiente: sin ese extracto todavía, no es «sin débito»", () => {
    const fin: CreditoEntrada = { ...CHICO, desembolso: "2026-10-30" };
    const filas: FilaTabla[] = TABLA_CHICA.map((f, k) => [f[0], ["2026-10-30", "2026-11-30", "2026-12-30", "2027-01-30"][k]!, f[2], f[3], f[4], f[5]]);
    const r = procesarConciliacion(entrada([extracto([["2026-11-20", "PAGO PROVEEDOR", "", -50_000]], "2026-11")], { contexto: [tabla(filas)], creditos: [fin] }));
    expect(r.excepciones.filter((e) => e.motivo === "credito_por_revisar")).toEqual([]);
  });
});

describe("el crédito sembrado de octubre (R25, R32)", () => {
  const mes = generarMes();
  const texto = (valor: unknown): string => String(valor ?? "");
  const declarado = (tipo: string): boolean => (moduloDe("conciliacion")?.fuentes ?? []).some((f) => f.tipo === tipo);
  const fuentes: FuenteEntrada[] = mes.tablas.fuentes.filter((f) => f.modulo === "conciliacion" && declarado(texto(f.tipo))).map((f) => ({
    id: texto(f.id), sede_id: f.sede_id === null ? null : texto(f.sede_id), modulo: "conciliacion", periodo: texto(f.periodo), tipo: texto(f.tipo), nombre: texto(f.nombre),
    formato: f.formato === "csv" ? "csv" : "xml", contenido: texto(f.contenido), ocurrencia: Number(f.ocurrencia),
  }));
  const sedes = mes.tablas.sedes.map((s) => ({ id: texto(s.id), nombre: texto(s.nombre), centro_costo_wo: texto(s.centro_costo_wo), bodega_wo: texto(s.bodega_wo), codigo_municipio: texto(s.codigo_municipio) }));
  const creditos: CreditoEntrada[] = mes.tablas.creditos.map((x) => ({
    numero: texto(x.numero), banco: texto(x.banco), sede_id: texto(x.sede_id), valor: BigInt(texto(x.valor_centavos)) as Centavos, tasa_mensual: texto(x.tasa_mensual), plazo: Number(x.plazo), desembolso: texto(x.desembolso),
  }));
  const r = procesarConciliacion({
    fuentes, sedes, reglas: [], existentes: [], contexto: [], creditos, periodosCerrados: [],
    catalogo: mes.tablas.catalogo_wo.map((x) => ({ tipo: texto(x.tipo), codigo: texto(x.codigo), nombre: texto(x.nombre) })),
    parametros: mes.tablas.parametros.map((p) => ({ clave: texto(p.clave), valor: texto(p.valor), unidad: texto(p.unidad), vigente_desde: texto(p.vigente_desde), estado: "supuesto" as const })),
  });
  const octubre = tablaDelCredito().cuotas.find((x) => x.fecha.startsWith("2026-10"))!;

  it("la tabla ya la lee un motor: sale de las fuentes que ninguno lee", () => {
    expect(FUENTES_QUE_NINGUN_MOTOR_LEE).not.toContain("tabla_credito");
    expect(declarado("tabla_credito")).toBe(true);
    expect(creditos).toEqual([SEMBRADO].map((x) => ({ ...x, banco: creditos[0]?.banco, sede_id: sedes.find((s) => s.nombre === "Centro")?.id })));
  });

  it("la cuota 7 de octubre se propone con lo que cobró el banco, cruzada con el débito del extracto de Centro", () => {
    const nc = delCredito(r);
    expect(nc.map((p) => p.llave_origen)).toEqual([`credito:${CREDITO.numero}:cuota:7`]);
    expect(nc[0]).toMatchObject({ fecha: "2026-10-13", periodo: "2026-10", sede_id: sedes.find((s) => s.nombre === "Centro")?.id, total: dePesos(octubre.capital + octubre.interes) });
    expect(nc[0]!.total).toBe(dePesos(2_166_427n));
    // La diferencia, con su cálculo, va en la alerta de la nota.
    expect(nc[0]!.explicacion.alertas.join(" ")).toContain("$ 15.300");
  });

  it("el banco cobró distinto en octubre: por revisar, con la diferencia y cómo se calculó", () => {
    const x = r.excepciones.filter((e) => e.motivo === "credito_por_revisar");
    expect(x).toHaveLength(1);
    expect(x[0]!.detalle).toMatchObject({ credito: CREDITO.numero, cuota: "7", cobrado: "$ 2.166.427", recalculada: "$ 2.151.127", diferencia: "$ 15.300" });
    expect(x[0]!.detalle["como_se_calcula"]).toContain("1,45 %");
  });

  it("la sección «Créditos»: el desembolso de marzo y las cuotas hasta octubre, con el saldo, la cuota del mes y la diferencia", () => {
    const reporte = (r.reportes ?? []).find((x) => x.titulo === "Créditos");
    expect(reporte).toMatchObject({ sede_id: null, periodo: "2026-10" });
    expect(reporte!.filas.map((f) => f["Cuota"])).toEqual(["Desembolso", "1", "2", "3", "4", "5", "6", "7"]);
    const siete = reporte!.filas.at(-1)!;
    expect(siete).toMatchObject({ Fecha: "2026-10-13", "Cobró el banco": "$ 2.166.427", "Cuota recalculada": "$ 2.151.127", Diferencia: "$ 15.300" });
    expect(reporte!.nota).toContain("60.000.000");
    expect(reporte!.nota).toContain("Saldo");
    // Lo anterior a octubre no tiene extracto (la historia no guarda archivos): no se propone, lo dice.
    expect(reporte!.filas[0]?.["Qué pasó"]).toContain("Sin extracto");
  });
});
