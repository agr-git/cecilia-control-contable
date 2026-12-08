// Parámetros con vigencia y fuente, y reglas sembradas.
// Ningún valor fue validado por un contador: todos entran como «supuesto».
// Los de nómina son los de tasks/b6-nomina-e-ica.md; el simulador no los cambia.
import { OPERADOR_PILA_FICTICIO } from "./buzon";
import { ADQUIRENTE_TERCERO, BANCO_TERCERO, EMPRESA_TERCERO, PROVEEDORES } from "./catalogo";

export interface ParametroSembrado {
  clave: string;
  valor: string;
  unidad: "pesos" | "tasa" | "texto" | "dias" | "horas" | "hora" | "cuenta" | "centavos" | "salarios_minimos" | "documentos" | "meses";
  desde: string;
  fuente: string;
}

const SIN_VIGENCIA = "2026-01-01"; // la tarea no precisa la fecha de inicio: se siembra desde el 1 de enero de 2026
const USO = "Valor de uso corriente; nadie lo comparó contra la norma para este proyecto";
const EJEMPLO = "Valor de ejemplo, no el real";
const PUC = "Plan de cuentas de ejemplo, sin validar por un contador";
// R37: los porcentajes de las horas, comparados el 29/11/2026 con la documentación pública (actualicese.com, gerencie.com,
// buk.co, litigiosac.com), no con el texto de la ley en el Diario Oficial; sin validar por un contador (D78).
const R37 = "Verificado en la documentación pública el 29/11/2026, sin validar por un contador";

// Valores que el propio simulador usa para armar pagos y liquidaciones coherentes.
export const RETENCION = {
  compras: { tarifa: "0.025", baseMinima: 1_300_000n },
  servicios: { tarifa: "0.04", baseMinima: 200_000n },
} as const;
export const DATAFONO = { comision: "0.02", retefuente: "0.015", reteica: "0.00414" } as const;
export const IMPOCONSUMO = "0.08";

// R24 · Calendario de festivos de Colombia, un parámetro por año con su vigencia. Copiado de la lista publicada (no de un
// cálculo propio): festivos.com.co (2025 y 2026) y Wikipedia, «Anexo:Días festivos en Colombia» (2026), consultados el
// 26/11/2026. La Ley 51 de 1983 corre casi todos al lunes; la Ley 2578 sumó en 2026 el 13 de julio (Virgen de
// Chiquinquirá). En 2025, el Sagrado Corazón y San Pedro caen el mismo 30 de junio: 17 días distintos.
export const FESTIVOS_2025 = [
  "2025-01-01", "2025-01-06", "2025-03-24", "2025-04-17", "2025-04-18", "2025-05-01", "2025-06-02", "2025-06-23", "2025-06-30",
  "2025-07-20", "2025-08-07", "2025-08-18", "2025-10-13", "2025-11-03", "2025-11-17", "2025-12-08", "2025-12-25",
] as const;
export const FESTIVOS_2026 = [
  "2026-01-01", "2026-01-12", "2026-03-23", "2026-04-02", "2026-04-03", "2026-05-01", "2026-05-18", "2026-06-08", "2026-06-15",
  "2026-06-29", "2026-07-13", "2026-07-20", "2026-08-07", "2026-08-17", "2026-10-12", "2026-11-02", "2026-11-16", "2026-12-08", "2026-12-25",
] as const;
export const FESTIVOS: ReadonlySet<string> = new Set([...FESTIVOS_2025, ...FESTIVOS_2026]);
const FUENTE_FESTIVOS = "Ley 51 de 1983 y Ley 2578 de 2026; lista publicada en festivos.com.co y Wikipedia (Anexo: Días festivos en Colombia), consultada el 26/11/2026";

const t = (clave: string, valor: string, unidad: ParametroSembrado["unidad"], desde: string, fuente: string): ParametroSembrado => ({ clave, valor, unidad, desde, fuente });

export const PARAMETROS: readonly ParametroSembrado[] = [
  // El tope de World Office por la API (R1, prohibición 11). Lo lee tope_limite() en la base.
  t("wo.tope_documentos_mes", "100", "documentos", SIN_VIGENCIA, "Plan Enterprise de World Office: 100 documentos procesados al mes por la API (documentación pública, docs/contrato-wo.md)"),
  // Nómina (tasks/b6-nomina-e-ica.md)
  t("nomina.salario_minimo", "1750905", "pesos", "2026-01-01", "Decreto 1469 de 2025. Por confirmar contra el decreto"),
  t("nomina.auxilio_transporte", "249095", "pesos", "2026-01-01", "Decreto 1470 de 2025. Por confirmar contra el decreto"),
  t("nomina.auxilio_transporte.tope", "2", "salarios_minimos", "2026-01-01", "Decreto 1470 de 2025: para quien gana hasta dos salarios mínimos. Por confirmar"),
  // R37: la jornada máxima baja por etapas cada 15 de julio (Ley 2101 de 2021) y con ella el valor de la hora ordinaria,
  // sobre el que se calcula toda extra y todo recargo: horas del mes = horas de la semana × 30 ÷ 6.
  t("nomina.divisor_horas_mes", "230", "horas", "2025-01-01", `Ley 2101 de 2021: jornada de 46 horas semanales desde el 15/07/2024. ${R37}`),
  t("nomina.divisor_horas_mes", "220", "horas", "2025-07-15", `Ley 2101 de 2021: jornada de 44 horas semanales desde el 15/07/2025. ${R37}`),
  t("nomina.divisor_horas_mes", "210", "horas", "2026-07-15", `Ley 2101 de 2021: jornada de 42 horas semanales desde el 15/07/2026. ${R37}`),
  t("nomina.inicio_jornada_nocturna", "21:00", "hora", "2025-01-01", `Código Sustantivo del Trabajo, art. 160, modificado por la Ley 1846 de 2017: el trabajo nocturno va de las 21:00 a las 6:00. ${R37}`),
  t("nomina.inicio_jornada_nocturna", "19:00", "hora", "2025-12-25", `Ley 2466 de 2025, art. 10: el trabajo nocturno va de las 19:00 a las 6:00, seis meses después de la promulgación (25/06/2025). ${R37}`),
  t("nomina.recargo_nocturno", "0.35", "tasa", SIN_VIGENCIA, `Código Sustantivo del Trabajo, art. 168: 35 % sobre la hora ordinaria diurna; la Ley 2466 de 2025 no lo cambió. ${R37}`),
  t("nomina.hora_extra_diurna", "0.25", "tasa", SIN_VIGENCIA, `Código Sustantivo del Trabajo, art. 168: 25 % sobre la hora ordinaria diurna. ${R37}`),
  t("nomina.hora_extra_nocturna", "0.75", "tasa", SIN_VIGENCIA, `Código Sustantivo del Trabajo, art. 168: 75 % sobre la hora ordinaria diurna. ${R37}`),
  // R37: el recargo dominical y festivo sube por etapas cada 1 de julio (Ley 2466 de 2025, art. 14, que modifica el art.
  // 179 del Código); la extra en domingo o festivo suma la extra y el dominical, y se fija con la misma vigencia.
  ...([
    ["2025-01-01", "0.75", "1.00", "1.50", "Código Sustantivo del Trabajo, art. 179, modificado por la Ley 789 de 2002: 75 %"],
    ["2025-07-01", "0.80", "1.05", "1.55", "Ley 2466 de 2025, art. 14: 80 % desde el 1 de julio de 2025"],
    ["2026-07-01", "0.90", "1.15", "1.65", "Ley 2466 de 2025, art. 14: 90 % desde el 1 de julio de 2026"],
    ["2027-07-01", "1.00", "1.25", "1.75", "Ley 2466 de 2025, art. 14: 100 % desde el 1 de julio de 2027"],
  ] as const).flatMap(([desde, dominical, diurna, nocturna, norma]) => [
    t("nomina.recargo_dominical_festivo", dominical, "tasa", desde, `${norma}. ${R37}`),
    t("nomina.hora_extra_diurna_dominical_festiva", diurna, "tasa", desde, `${norma}, más el 25 % de la extra diurna (Código Sustantivo del Trabajo, art. 168). ${R37}`),
    t("nomina.hora_extra_nocturna_dominical_festiva", nocturna, "tasa", desde, `${norma}, más el 75 % de la extra nocturna (Código Sustantivo del Trabajo, art. 168). ${R37}`),
  ]),
  t("nomina.salud_empleado", "0.04", "tasa", SIN_VIGENCIA, `Ley 100 de 1993 y sus reformas. ${USO}`),
  t("nomina.pension_empleado", "0.04", "tasa", SIN_VIGENCIA, `Ley 100 de 1993 y sus reformas. ${USO}`),
  t("nomina.pension_empleador", "0.12", "tasa", SIN_VIGENCIA, `Ley 100 de 1993 y sus reformas. ${USO}`),
  t("nomina.exoneracion_salud_sena_icbf", "si", "texto", SIN_VIGENCIA, "Estatuto Tributario, artículo 114-1. Supuesto: depende de la empresa"),
  // R39: el tope de la exoneración y las tarifas de quien no la tiene (desde el tope), con su norma [S] (D78).
  t("nomina.exoneracion.tope_salarios_minimos", "10", "salarios_minimos", "2025-01-01", "Estatuto Tributario, artículo 114-1: exonera a quienes devengan, individualmente considerados, menos de diez salarios mínimos. R39 [S]"),
  t("nomina.salud_empleador", "0.085", "tasa", "2025-01-01", "Ley 100 de 1993, art. 204, modificado por la Ley 1122 de 2007: 12,5 % de salud, 8,5 % a cargo del empleador. R39 [S]"),
  t("nomina.sena", "0.02", "tasa", "2025-01-01", "Ley 21 de 1982, art. 12: 2 % al SENA. R39 [S]"),
  t("nomina.icbf", "0.03", "tasa", "2025-01-01", "Ley 89 de 1988, art. 1: 3 % al ICBF. R39 [S]"),
  t("nomina.riesgos_laborales", "0.01044", "tasa", SIN_VIGENCIA, "Tabla de riesgos laborales, clase II. Supuesto: depende de la clase de riesgo"),
  t("nomina.caja_compensacion", "0.04", "tasa", SIN_VIGENCIA, `Ley 21 de 1982. ${USO}`),
  t("nomina.cesantias", "0.0833", "tasa", SIN_VIGENCIA, `Código Sustantivo del Trabajo. ${USO}`),
  t("nomina.intereses_cesantias", "0.12", "tasa", SIN_VIGENCIA, `Ley 52 de 1975: 12 % anual. ${USO}`),
  t("nomina.prima_servicios", "0.0833", "tasa", SIN_VIGENCIA, `Código Sustantivo del Trabajo. ${USO}`),
  t("nomina.vacaciones", "0.0417", "tasa", SIN_VIGENCIA, `Código Sustantivo del Trabajo. ${USO}`),
  // R24: el calendario de festivos (R37 lo lee) y la liquidación de las prestaciones (R38) [S], sin contador (D78).
  t("nomina.festivos", FESTIVOS_2025.join(","), "texto", "2025-01-01", `Festivos de 2025, separados por comas. ${FUENTE_FESTIVOS}`),
  t("nomina.festivos", FESTIVOS_2026.join(","), "texto", "2026-01-01", `Festivos de 2026, separados por comas. ${FUENTE_FESTIVOS}`),
  t("nomina.prima.dias_por_semestre", "15", "dias", "2025-01-01", `Código Sustantivo del Trabajo, art. 306: 30 días de salario por año, la mitad por semestre. ${USO}`),
  t("nomina.prima.meses_de_pago", "06,12", "texto", "2025-01-01", `Código Sustantivo del Trabajo, art. 306: a más tardar el 30 de junio y el 20 de diciembre. ${USO}`),
  t("nomina.cesantias.dias_por_anio", "30", "dias", "2025-01-01", `Código Sustantivo del Trabajo, art. 249: un mes de salario por año. ${USO}`),
  // D153, punto 3: la base de las cesantías, art. 253 (texto leído el 29/11/2026 en el Código publicado por la Secretaría del Senado) [S].
  t("nomina.cesantias.meses_sin_variacion", "3", "meses", "2025-01-01", "Código Sustantivo del Trabajo, art. 253 (modificado por el Decreto 2351 de 1965, art. 17): la base es el último salario mensual si no varió en los tres últimos meses; si varió o es variable, el promedio del último año. Verificado en la documentación pública el 29/11/2026, sin validar por un contador. D153 [S]"),
  t("nomina.cesantias.consignar_hasta", "02-14", "texto", "2025-01-01", `Ley 50 de 1990, art. 99: se consignan al fondo antes del 15 de febrero (mes y día). ${USO}`),
  t("nomina.intereses_cesantias.pagar_hasta", "01-31", "texto", "2025-01-01", `Ley 52 de 1975: los intereses (12 % anual) se pagan al trabajador en enero (mes y día). ${USO}`),
  t("nomina.prestaciones.divisor_dias", "360", "dias", "2025-01-01", `Año comercial de 360 días para la prima y las cesantías. ${USO}`),

  // Compras
  t("tratamiento_iva_compras", "mayor_valor", "texto", SIN_VIGENCIA, "Supuesto: no se sabe si Cecilia responde por impuesto al consumo o por IVA"),
  t("retefuente.compras.tarifa", RETENCION.compras.tarifa, "tasa", SIN_VIGENCIA, `Estatuto Tributario, retención por compras. ${USO}`),
  t("retefuente.compras.base_minima", RETENCION.compras.baseMinima.toString(), "pesos", SIN_VIGENCIA, `${EJEMPLO}: la base en UVT de 2026 no se consultó`),
  t("retefuente.servicios.tarifa", RETENCION.servicios.tarifa, "tasa", SIN_VIGENCIA, `Estatuto Tributario, retención por servicios. ${USO}`),
  t("retefuente.servicios.base_minima", RETENCION.servicios.baseMinima.toString(), "pesos", SIN_VIGENCIA, `${EJEMPLO}: la base en UVT de 2026 no se consultó`),
  // R2: cuánto se puede alejar una compra de lo aprobado antes al mismo proveedor y producto.
  t("compras.tolerancia_precio", "0.15", "tasa", SIN_VIGENCIA, "Supuesto: decisión del proyecto, sin validar por un contador (tasks/r2-compras-leidas-de-wo.md)"),
  t("compras.tolerancia_cantidad", "1", "tasa", SIN_VIGENCIA, "Supuesto: decisión del proyecto; 1 es el doble o la mitad de la cantidad de siempre"),
  // R3: el recibo del bien. Una compra a crédito sin recibo de la sede a los N días necesita atención.
  t("compras.recibo_dias", "3", "dias", SIN_VIGENCIA, "Supuesto: decisión del proyecto (tasks/r3-recibo-del-bien.md), sin validar por un contador"),
  t("compras.formas_pago_contado", "CONTADO", "texto", SIN_VIGENCIA, "Supuesto: códigos de forma de pago de World Office que son de contado, separados por comas; las demás son a crédito y piden recibo del bien"),
  // R4: una factura del buzón que World Office no causó a los N días desde que llegó necesita atención (D28).
  t("compras.no_llego_dias", "3", "dias", SIN_VIGENCIA, "Supuesto: Alejo fijó 3 días el 21/11/2026 (docs/preguntas.md, D28), sin validar por un contador"),
  // R41.5: el operador de PILA cuyo correo se reconoce en el buzón (remitente, los dos asuntos y la expresión del
  // número de planilla, en JSON). Es el ficticio del demo; el de Cecilia lo agrega Alejo (D158).
  t("buzon.operador_pila.aportes", OPERADOR_PILA_FICTICIO, "texto", SIN_VIGENCIA, "Ficticio, del demo: el operador de PILA de la empresa no se conoce (docs/preguntas.md, D154 y D158). Se reconoce por remitente y asunto"),
  // R5: los soportes que no son factura electrónica (decisión 0006).
  t("soportes.codigo_documento_soporte", "DS", "texto", SIN_VIGENCIA, "Supuesto: el código del documento soporte en World Office no está entre los tipos de compra de la especificación (docs/contrato-wo.md)"),
  t("soportes.cuenta_caja_menor", "110510", "cuenta", SIN_VIGENCIA, `Contrapartida de la caja menor en la nota de contabilidad. ${PUC}`),
  t("soportes.cuenta_por_pagar", "233595", "cuenta", SIN_VIGENCIA, `Contrapartida de un gasto con recibo que no es de caja menor. ${PUC}`),
  t("soportes.cuenta_proveedores", "220505", "cuenta", SIN_VIGENCIA, `Contrapartida del documento soporte. ${PUC}`),
  t("soportes.tarifas_iva", "0,0.05,0.19", "texto", SIN_VIGENCIA, `Tarifas de IVA vigentes para validar un soporte, separadas por comas. ${USO}`),
  t("soportes.tolerancia", "100", "centavos", SIN_VIGENCIA, "Supuesto: un peso de redondeo al validar las sumas de un soporte"),
  t("compras.soporte_recordar_dias", "5", "dias", SIN_VIGENCIA, "Supuesto: días después de pedir la factura electrónica al proveedor para recordarlo, sin validar por un contador"),

  // Impuestos. Las tarifas municipales son de ejemplo. Armenia (63001) no tiene tarifa: es una anomalía sembrada.
  t("ica.tarifa.17001", "0.007", "tasa", SIN_VIGENCIA, `Manizales. ${EJEMPLO}`),
  t("ica.tarifa.66001", "0.008", "tasa", SIN_VIGENCIA, `Pereira. ${EJEMPLO}`),
  // R40 [S]: avisos y tableros, el 15 % del ICA a cargo de la sede que tiene aviso. La norma nacional es pública; que
  // Manizales y Pereira lo cobren así, sin más, es un supuesto (lo fija cada concejo), y ningún contador lo validó (D78).
  t("ica.avisos_tableros.tarifa", "0.15", "tasa", SIN_VIGENCIA, "Ley 14 de 1983, art. 37, y Decreto 1333 de 1986, art. 200: el 15 % del impuesto de industria y comercio, para la sede con aviso. Leído en la documentación pública el 29/11/2026 (Función Pública, Actualícese); sin comparar con el acuerdo de cada municipio ni validar por un contador"),
  // R25 [S] (D121): la retención de ICA que la empresa practica en sus compras, por municipio de la sede que compra, a
  // los proveedores que ya llevan retención en la fuente. Ningún contador lo validó (D78); las tarifas no son las reales.
  t("reteica.tarifa.17001", "0.005", "tasa", SIN_VIGENCIA, `Retención de ICA en compras, Manizales. ${EJEMPLO}`),
  t("reteica.tarifa.66001", "0.006", "tasa", SIN_VIGENCIA, `Retención de ICA en compras, Pereira. ${EJEMPLO}`),
  t("reteica.base_minima", "30000000", "centavos", SIN_VIGENCIA, `Base mínima de la retención de ICA en compras (300.000 pesos). ${EJEMPLO}`),
  t("impoconsumo.tarifa", IMPOCONSUMO, "tasa", SIN_VIGENCIA, "Supuesto: impuesto al consumo de restaurantes; el régimen de Cecilia no se conoce"),
  // R8: con qué impuesto vende la empresa (impoconsumo o iva), para «Impuestos de la empresa».
  t("impuestos.regimen_ventas", "impoconsumo", "texto", SIN_VIGENCIA, "Supuesto (D59): impuesto al consumo de restaurantes, bimestral; si Cecilia responde por IVA, cambia a iva"),

  // Egresos y conciliación
  t("cruce.ventana_dias", "3", "dias", SIN_VIGENCIA, "Decisión del proyecto (tasks/b4-egresos-y-conciliacion.md)"),
  t("cruce.tolerancia", "100000", "centavos", SIN_VIGENCIA, "Decisión del proyecto: mil pesos de tolerancia en un cruce"),
  t("datafono.comision", DATAFONO.comision, "tasa", SIN_VIGENCIA, `Comisión del adquirente. ${EJEMPLO}`),
  t("datafono.retefuente", DATAFONO.retefuente, "tasa", SIN_VIGENCIA, `Retención en la fuente por pagos con tarjeta. ${USO}`),
  t("datafono.reteica", DATAFONO.reteica, "tasa", SIN_VIGENCIA, `Retención de industria y comercio por pagos con tarjeta. ${EJEMPLO}`),
  t("tercero.banco", BANCO_TERCERO.nit, "texto", SIN_VIGENCIA, "Tercero de las notas bancarias: el banco del extracto. Ficticio"),
  t("tercero.datafono", ADQUIRENTE_TERCERO.nit, "texto", SIN_VIGENCIA, "Tercero de las liquidaciones de datáfono: el adquirente. Ficticio"),
  // R31 [S] (D117): la nota de la tarjeta de la empresa va en la sede que la lleva; Centro paga la tarjeta desde su cuenta.
  t("tarjeta.centro_costo", "CC-01", "texto", SIN_VIGENCIA, "Supuesto (D117): centro de costo de la sede que lleva la tarjeta de crédito de la empresa; ahí van sus intereses y su cuota de manejo"),
  // R6: ventas del punto de venta y cierre de caja (decisión 0005, e).
  t("ventas.codigo_documento_pos", "FV", "texto", SIN_VIGENCIA, "Supuesto (D53): el código con que World Office POS lista sus ventas en listarDocumentoVenta; la especificación da FV, NDV, NCV, CZ, REM y PD de ejemplo"),
  t("ventas.medios_de_pago", "EFECTIVO:efectivo,TDEBITO:tarjeta_debito,TCREDITO:tarjeta_credito,TRANSFERENCIA:transferencia", "texto", SIN_VIGENCIA, "Supuesto (D54): código de cada forma de pago del punto de venta y su medio (efectivo, tarjeta_debito, tarjeta_credito o transferencia), separados por comas"),
  t("caja.tolerancia_efectivo", "500000", "centavos", SIN_VIGENCIA, "Supuesto: cinco mil pesos de diferencia admitida al cuadrar la caja del día, sin validar por un contador"),

  // Inventarios y planeación
  t("tercero.empresa", EMPRESA_TERCERO.nit, "texto", SIN_VIGENCIA, "Tercero de los ajustes de inventario: la propia empresa. Ficticio"),
  t("inventarios.tolerancia", "0.02", "tasa", SIN_VIGENCIA, "Decisión del proyecto: diferencia admitida sobre el consumo teórico; se puede fijar por producto"),
  // R34 [S] (D118, D78): la tolerancia de los empaques (se rompen, se regalan) y el rango del consumo de aseo contra el
  // promedio de los tres meses anteriores. Sin contador.
  t("inventarios.tolerancia.empaque", "0.05", "tasa", SIN_VIGENCIA, "Decisión del proyecto (R34): diferencia admitida en los empaques sobre lo que gastan los platos para llevar"),
  t("inventarios.aseo.rango", "0.25", "tasa", SIN_VIGENCIA, "Decisión del proyecto (R34): cuánto puede apartarse el consumo de aseo del mes del promedio de los tres meses anteriores"),
  t("planeacion.dias_cobertura", "7", "dias", SIN_VIGENCIA, "Decisión del proyecto: la sugerencia de compra cubre una semana"),
  t("planeacion.dias_minimo", "2", "dias", SIN_VIGENCIA, "Decisión del proyecto: existencia mínima en días de consumo"),

  // Redondeo
  t("redondeo.modo", "mitad_arriba", "texto", SIN_VIGENCIA, "Supuesto, hasta conocer la regla de World Office"),
  t("redondeo.multiplo", "100", "centavos", SIN_VIGENCIA, "Supuesto: al peso, hasta conocer la regla de World Office"),

  // Cuentas que usan los motores cuando no hay una regla más específica
  ...([
    ["bancos", "111005"], ["proveedores", "220505"], ["anticipos_proveedores", "133005"],
    ["retefuente_compras", "236540"], ["retefuente_servicios", "236525"],
    ["datafono_por_cobrar", "138095"], ["comision_datafono", "530515"], ["gasto_bancario", "530505"],
    ["anticipo_retefuente", "135515"], ["anticipo_ica", "135518"],
    ["inventario", "143505"], ["costo_ventas", "614005"], ["merma", "529595"],
    ["ica_gasto", "511505"], ["ica_por_pagar", "241205"], ["impoconsumo_por_pagar", "246005"],
    ["nomina.sueldos", "510506"], ["nomina.extras_y_recargos", "510515"], ["nomina.auxilio_transporte", "510527"],
    ["nomina.cesantias", "510530"], ["nomina.intereses_cesantias", "510533"], ["nomina.prima", "510536"],
    ["nomina.vacaciones", "510539"], ["nomina.riesgos_laborales", "510568"], ["nomina.pension", "510570"],
    ["nomina.caja", "510572"], ["nomina.salarios_por_pagar", "250505"], ["nomina.salud_por_pagar", "237005"],
    ["nomina.riesgos_por_pagar", "237006"], ["nomina.caja_por_pagar", "237010"], ["nomina.pension_por_pagar", "238030"],
    ["nomina.provision_cesantias", "261005"], ["nomina.provision_intereses", "261010"],
    ["nomina.provision_vacaciones", "261015"], ["nomina.provision_prima", "261020"],
    // R24 [S]: a quién se le debe la prestación liquidada (el fondo o la persona) y el inventario de aseo y empaques.
    ["nomina.cesantias_por_pagar", "251010"], ["nomina.intereses_por_pagar", "251505"], ["nomina.prima_por_pagar", "252005"],
    ["inventario_aseo", "145530"], ["inventario_empaques", "145535"],
    // R34 [S]: el gasto del aseo que se consume en el mes (la misma cuenta del gasto directo de antes).
    ["consumo_aseo", "519525"],
    // R25 [S] (D117, D121): la obligación del crédito y de la tarjeta, sus intereses y la retención de ICA por pagar.
    ["credito_bancario", "210505"], ["tarjeta_credito", "210520"], ["intereses_financieros", "530520"], ["reteica_por_pagar", "236801"],
  ] as const).map(([clave, cuenta]) => t(`cuenta.${clave}`, cuenta, "cuenta", SIN_VIGENCIA, PUC)),
  // R38 [S]: los mismos valores desde 2025, para liquidar la prima de diciembre de 2025 de la historia (el motor lee los
  // parámetros vigentes al fin del mes que liquida). Desde 2026 rigen las filas de arriba, con el mismo valor.
  t("redondeo.modo", "mitad_arriba", "texto", "2025-01-01", "Supuesto, hasta conocer la regla de World Office"),
  t("redondeo.multiplo", "100", "centavos", "2025-01-01", "Supuesto: al peso, hasta conocer la regla de World Office"),
  t("tercero.empresa", EMPRESA_TERCERO.nit, "texto", "2025-01-01", "Tercero de los ajustes de inventario: la propia empresa. Ficticio"),
  ...([["nomina.prima", "510536"], ["nomina.provision_prima", "261020"], ["nomina.prima_por_pagar", "252005"]] as const).map(([clave, cuenta]) => t(`cuenta.${clave}`, cuenta, "cuenta", "2025-01-01", PUC)),
];

export interface ReglaSembrada {
  clave: string;
  modulo: "compras" | "egresos" | "conciliacion";
  condicion: Record<string, string | boolean>;
  resultado: Record<string, string | boolean | null>;
}

// Proveedor al que se le gira un anticipo en octubre, sin factura.
export const PROVEEDOR_DEL_ANTICIPO = "empaques";

export const REGLAS: readonly ReglaSembrada[] = [
  // Compras: una regla por proveedor. El mayorista no tiene regla general, solo por ítem.
  ...PROVEEDORES.filter((x) => x.cuenta !== null).map((x): ReglaSembrada => ({
    clave: `compras:${x.clave}`,
    modulo: "compras",
    condicion: { proveedor: x.nit },
    resultado: { cuenta: x.cuenta, retencion: x.retencion },
  })),
  ...(["Arroz", "Aceite vegetal", "Azúcar"] as const).map((item): ReglaSembrada => ({
    clave: `compras:mayorista:${item}`,
    modulo: "compras",
    condicion: { proveedor: "900100014", item },
    resultado: { cuenta: "143505", retencion: "compras" },
  })),
  // Compras, R2: una regla de sede. El mantenimiento del cuarto frío es siempre de Cable (la sede va por su clave;
  // simulador/index.ts la cambia por el id).
  { clave: "compras:sede:frio", modulo: "compras", condicion: { proveedor: "900100013" }, resultado: { sede: "cable" } },
  // Egresos: un pago sin factura a este proveedor es un anticipo.
  { clave: "egresos:anticipo", modulo: "egresos", condicion: { proveedor: "900100012", anticipo: true }, resultado: { cuenta: "133005" } },
  // Conciliación: cobros del banco reconocidos por su texto. Desde R6 el motor ya no las usa (los gastos bancarios
  // los causa World Office); se conservan sembradas como historia.
  { clave: "conciliacion:cuota", modulo: "conciliacion", condicion: { texto: "CUOTA DE MANEJO" }, resultado: { cuenta: "530505" } },
  { clave: "conciliacion:comision", modulo: "conciliacion", condicion: { texto: "COMISION TRANSFERENCIA" }, resultado: { cuenta: "530505" } },
  { clave: "conciliacion:gmf", modulo: "conciliacion", condicion: { texto: "GMF 4X1000" }, resultado: { cuenta: "530505" } },
];
