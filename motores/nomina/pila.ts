// R39 · La revisión de seguridad social: la planilla PILA que liquida el operador, cruzada persona por persona y
// subsistema por subsistema (pensión, salud, riesgos laborales, caja, SENA e ICBF) contra lo que calculó la nómina.
// Función pura: sin red, sin reloj y sin base. AVISO: cálculo sin validar por un contador (D78).
//
// El formato (D119 [S]) es una versión reducida del archivo plano de la PILA, a los campos del cruce, en CSV con «,».
// Cada columna dice de qué campo del registro tipo 2 (liquidación detallada de aportes) del Anexo Técnico 2 de la
// Resolución 2388 de 2016 del Ministerio de Salud sale (consultada el 29/11/2026 en el normograma de la
// Superservicios). El periodo sale del registro tipo 1, campo 15 (AAAA-MM), y aquí va en cada fila [S]. El operador
// real entrega posiciones fijas, no CSV: leer ese archivo es otro lector, que falta (docs/v3.md, «Supuestos de datos»).
//
// Lo que se espera en la planilla sale de lo que la nómina guardó de cada persona (datos.personas del comprobante
// mensual): IBC = sueldo más extras y recargos, sin el auxilio de transporte, como la base de cotización de la nómina.
//   · Redondeo de la PILA (Decreto 780 de 2016, art. 3.2.1.5, modificado por el Decreto 1990 de 2016): el IBC al peso
//     superior y cada aporte al múltiplo de 100 superior. No es una diferencia que la nómina redondee al peso.
//   · Pensión, la tarifa total (la del empleado más la del empleador); salud, la del empleado y, sin exoneración, la del
//     empleador; riesgos y caja, las de Parámetros; SENA e ICBF, solo sin exoneración.
//   · Exoneración (Estatuto Tributario, art. 114-1): con `nomina.exoneracion_salud_sena_icbf` en «si», para quien
//     devenga menos de `nomina.exoneracion.tope_salarios_minimos` (10) salarios mínimos; desde el tope, paga.
//   · SENA e ICBF toman el IBC de la caja [S]: el archivo real tiene un campo propio (95, IBC de otros parafiscales).
// La razón de cada diferencia es probable, no cierta: la dice en ese orden (días, IBC, exoneración, tarifa, aporte).
import { CERO, dePesos, formatoPesos, redondear, restar, sumar, tasa, type Centavos, type ReglaRedondeo, type Tasa } from "../../nucleo/dinero";
import { porCiento } from "../../nucleo/parametros";
import { finDeMes, leerCsv, lectorDeParametros, leerEntero, leerTarifa, ParametroFaltante, parametroVigente } from "../lectura";
import type { CampoExplicado, ParametroEntrada } from "../tipos";
import type { PersonaDelMes } from "./prestaciones";

export const PLANILLA_PILA = "planilla_pila"; // el tipo de la fuente
export const SUBSISTEMAS = ["pension", "salud", "riesgos", "caja", "sena", "icbf"] as const;
export type Subsistema = (typeof SUBSISTEMAS)[number];
export const NOMBRE_DE_SUBSISTEMA: Record<Subsistema, string> = { pension: "Pensión", salud: "Salud", riesgos: "Riesgos laborales", caja: "Caja de compensación", sena: "SENA", icbf: "ICBF" };

// Las columnas, en orden, con el campo de la Resolución 2388 de 2016 de donde salen.
export const CAMPOS_DE_LA_PLANILLA = [
  ["periodo", "Registro tipo 1, campo 15: periodo de pago de los sistemas diferentes al de salud (AAAA-MM); aquí en cada fila [S]"],
  ["tipo_documento", "Campo 3: tipo de documento del cotizante (CC, CE…)"],
  ["numero_documento", "Campo 4: número de identificación del cotizante"],
  ["primer_apellido", "Campo 11: primer apellido"],
  ["primer_nombre", "Campo 13: primer nombre"],
  ["dias_pension", "Campo 36: días cotizados a pensión"],
  ["dias_salud", "Campo 37: días cotizados a salud"],
  ["dias_riesgos", "Campo 38: días cotizados a riesgos laborales"],
  ["dias_caja", "Campo 39: días cotizados a la caja de compensación"],
  ["salario_basico", "Campo 40: salario básico, en pesos"],
  ["ibc_pension", "Campo 42: IBC de pensión, en pesos"],
  ["ibc_salud", "Campo 43: IBC de salud, en pesos"],
  ["ibc_riesgos", "Campo 44: IBC de riesgos laborales, en pesos"],
  ["ibc_caja", "Campo 45: IBC de la caja de compensación, en pesos; aquí también el de SENA e ICBF [S]"],
  ["tarifa_pension", "Campo 46: tarifa de aportes a pensiones (decimal, como 0.16000)"],
  ["cotizacion_pension", "Campo 47: cotización obligatoria a pensiones, en pesos"],
  ["tarifa_salud", "Campo 54: tarifa de aportes a salud"],
  ["cotizacion_salud", "Campo 55: cotización obligatoria a salud, en pesos"],
  ["tarifa_riesgos", "Campo 61: tarifa de aportes a riesgos laborales"],
  ["cotizacion_riesgos", "Campo 63: cotización obligatoria a riesgos laborales, en pesos"],
  ["tarifa_caja", "Campo 64: tarifa de aportes a la caja de compensación"],
  ["valor_caja", "Campo 65: valor del aporte a la caja, en pesos"],
  ["tarifa_sena", "Campo 66: tarifa de aportes al SENA"],
  ["valor_sena", "Campo 67: valor del aporte al SENA, en pesos"],
  ["tarifa_icbf", "Campo 68: tarifa de aportes al ICBF"],
  ["valor_icbf", "Campo 69: valor del aporte al ICBF, en pesos"],
  ["exonerado", "Cotizante exonerado de salud del empleador, SENA e ICBF (S o N) [S: el número de campo no se verificó]"],
] as const;
export const COLUMNAS_DE_LA_PLANILLA: readonly string[] = CAMPOS_DE_LA_PLANILLA.map(([c]) => c);
export const NORMA_DEL_FORMATO = "Resolución 2388 de 2016 del Ministerio de Salud, Anexo Técnico 2, registro tipo 2, reducida a los campos del cruce [S, D119]";
export const NORMA_DEL_REDONDEO = "Decreto 780 de 2016, art. 3.2.1.5, modificado por el Decreto 1990 de 2016: el IBC al peso superior y cada aporte al múltiplo de 100 superior";

// Columnas de cada subsistema: días, IBC, tarifa y aporte.
const COLUMNAS: Record<Subsistema, readonly [string, string, string, string]> = {
  pension: ["dias_pension", "ibc_pension", "tarifa_pension", "cotizacion_pension"],
  salud: ["dias_salud", "ibc_salud", "tarifa_salud", "cotizacion_salud"],
  riesgos: ["dias_riesgos", "ibc_riesgos", "tarifa_riesgos", "cotizacion_riesgos"],
  caja: ["dias_caja", "ibc_caja", "tarifa_caja", "valor_caja"],
  sena: ["dias_caja", "ibc_caja", "tarifa_sena", "valor_sena"],
  icbf: ["dias_caja", "ibc_caja", "tarifa_icbf", "valor_icbf"],
};

export interface AporteDeSubsistema { dias: number; ibc: Centavos; tarifa: string; aporte: Centavos }
export interface FilaDePlanilla { identificacion: string; nombre: string; exonerado: boolean; subsistemas: Record<Subsistema, AporteDeSubsistema> }
export type PlanillaLeida = { ok: true; filas: FilaDePlanilla[] } | { ok: false; renglon: number | null; motivo: string };

const TARIFA = /^\d(?:\.\d{1,5})?$/;

/** Lee la planilla reducida. Un error dice el renglón del archivo (el encabezado es el 1) y por qué. */
export function leerPlanilla(contenido: string, periodo: string): PlanillaLeida {
  const csv = leerCsv(contenido, COLUMNAS_DE_LA_PLANILLA);
  if (!csv.legible) {
    const renglon = /La fila (\d+)/.exec(csv.motivo)?.[1];
    return { ok: false, renglon: renglon ? Number(renglon) : null, motivo: csv.motivo };
  }
  if (csv.filas.length === 0) return { ok: false, renglon: null, motivo: "La planilla no trae ninguna persona: solo el encabezado" };
  const filas: FilaDePlanilla[] = [];
  for (const [k, f] of csv.filas.entries()) {
    const renglon = k + 2;
    const mal = (motivo: string): PlanillaLeida => ({ ok: false, renglon, motivo });
    const valor = (c: string): string => (f[c] ?? "").trim();
    if (valor("periodo") !== periodo) return mal(`La planilla es del periodo «${valor("periodo")}» y se está revisando ${periodo}`);
    const identificacion = valor("numero_documento");
    if (!/^[0-9A-Za-z]{3,16}$/.test(identificacion)) return mal("numero_documento no es una identificación válida: revisa esa columna");
    // Sin la cédula en el mensaje: se muestra en pantalla.
    const repetida = filas.findIndex((x) => x.identificacion === identificacion);
    if (repetida >= 0) return mal(`La persona ${[valor("primer_nombre"), valor("primer_apellido")].filter((x) => x !== "").join(" ") || "de este renglón"} aparece dos veces en la planilla (también en el renglón ${String(repetida + 2)})`);
    if (valor("tipo_documento") === "") return mal("tipo_documento está vacío");
    const exonerado = valor("exonerado").toUpperCase();
    if (exonerado !== "S" && exonerado !== "N") return mal(`exonerado debe ser S o N: «${valor("exonerado")}»`);
    const subsistemas = {} as Record<Subsistema, AporteDeSubsistema>;
    for (const s of SUBSISTEMAS) {
      const [cDias, cIbc, cTarifa, cAporte] = COLUMNAS[s];
      const dias = valor(cDias);
      if (!/^\d{1,2}$/.test(dias) || Number(dias) > 30) return mal(`${cDias} debe ser un número de días entre 0 y 30: «${dias}»`);
      for (const c of [cIbc, cAporte]) if (!/^\d+$/.test(valor(c))) return mal(`${c} no es un valor en pesos enteros: «${valor(c)}»`);
      const t = valor(cTarifa);
      if (!TARIFA.test(t) || Number(t) > 1) return mal(`${cTarifa} no es una tarifa decimal entre 0 y 1, como 0.16000: «${t}»`);
      subsistemas[s] = { dias: Number(dias), ibc: dePesos(BigInt(valor(cIbc))), tarifa: t, aporte: dePesos(BigInt(valor(cAporte))) };
    }
    if (!/^\d+$/.test(valor("salario_basico"))) return mal(`salario_basico no es un valor en pesos enteros: «${valor("salario_basico")}»`);
    filas.push({ identificacion, nombre: [valor("primer_nombre"), valor("primer_apellido")].filter((x) => x !== "").join(" "), exonerado: exonerado === "S", subsistemas });
  }
  return { ok: true, filas };
}

const AL_PESO_SUPERIOR: ReglaRedondeo = { modo: "hacia_arriba", multiplo: 100n }; // 100 centavos
const A_100_PESOS_SUPERIOR: ReglaRedondeo = { modo: "hacia_arriba", multiplo: 10_000n }; // 100 pesos

const sumaDeTasas = (...tasas: Tasa[]): Tasa => {
  const denominador = tasas.reduce((d, t) => (d > t.denominador ? d : t.denominador), 1n);
  return { numerador: tasas.reduce((n, t) => n + (t.numerador * denominador) / t.denominador, 0n), denominador };
};
const decimal = (t: Tasa): string => {
  const entero = t.numerador / t.denominador;
  const resto = (t.numerador % t.denominador).toString().padStart(t.denominador.toString().length - 1, "0").replace(/0+$/, "");
  return resto === "" ? entero.toString() : `${entero.toString()}.${resto}`;
};
const igualTarifa = (a: string, b: string): boolean => {
  const x = tasa(a);
  const y = tasa(b);
  return x.numerador * y.denominador === y.numerador * x.denominador;
};

export interface AportesCalculados { identificacion: string; nombre: string; exonerado: boolean; tope: bigint; extras: Centavos; subsistemas: Record<Subsistema, AporteDeSubsistema> }

/** Lo que la planilla debería decir de una persona, con los parámetros que rigen en la fecha y el redondeo de la PILA. */
export function calcularAportes(persona: PersonaDelMes, parametros: readonly ParametroEntrada[], fecha: string): AportesCalculados {
  const leer = lectorDeParametros(parametros, fecha);
  const t = (clave: string): Tasa => tasa(leerTarifa(leer, clave));
  const minimo = dePesos(leerEntero(leer, "nomina.salario_minimo"));
  const exoneracion = leer("nomina.exoneracion_salud_sena_icbf");
  if (exoneracion !== "si" && exoneracion !== "no") throw new ParametroFaltante("nomina.exoneracion_salud_sena_icbf", `«${exoneracion}» no es «si» ni «no»`);
  const ibc = redondear(sumar(persona.sueldo, persona.extras), 1n, AL_PESO_SUPERIOR);
  const tope = exoneracion === "si" ? leerEntero(leer, "nomina.exoneracion.tope_salarios_minimos") : 0n;
  const exonerado = exoneracion === "si" && ibc < minimo * tope;
  const cero = tasa("0");
  const tarifas: Record<Subsistema, Tasa> = {
    pension: sumaDeTasas(t("nomina.pension_empleado"), t("nomina.pension_empleador")),
    salud: exonerado ? t("nomina.salud_empleado") : sumaDeTasas(t("nomina.salud_empleado"), t("nomina.salud_empleador")),
    riesgos: t("nomina.riesgos_laborales"),
    caja: t("nomina.caja_compensacion"),
    sena: exonerado ? cero : t("nomina.sena"),
    icbf: exonerado ? cero : t("nomina.icbf"),
  };
  // Días enteros: la PILA cotiza por días; una fracción cuenta como día [S].
  const dias = Number((persona.dias + 99n) / 100n);
  const subsistemas = Object.fromEntries(SUBSISTEMAS.map((s) => [s, {
    dias, ibc, tarifa: decimal(tarifas[s]), aporte: redondear(ibc * tarifas[s].numerador, tarifas[s].denominador, A_100_PESOS_SUPERIOR),
  }])) as Record<Subsistema, AporteDeSubsistema>;
  return { identificacion: persona.identificacion, nombre: persona.nombre, exonerado, tope, extras: persona.extras, subsistemas };
}

export type MotivoDeDiferencia = "falta" | "sobra" | "dias" | "ibc" | "exoneracion" | "tarifa" | "aporte";
export interface DiferenciaDePila {
  identificacion: string;
  nombre: string;
  subsistema: Subsistema | null; // nula: la persona entera (falta o sobra)
  motivo: MotivoDeDiferencia;
  diasPlanilla: number | null;
  diasCalculado: number | null;
  ibcPlanilla: Centavos | null;
  ibcCalculado: Centavos | null;
  tarifaPlanilla: string | null;
  tarifaCalculada: string | null;
  aportePlanilla: Centavos | null;
  aporteCalculado: Centavos | null;
  razon: string; // la razón probable
  queHacer: string;
}
export interface FilaDelCruce { identificacion: string; nombre: string; subsistema: Subsistema; planilla: AporteDeSubsistema; calculado: AporteDeSubsistema; cuadra: boolean }
export interface CruceDePila {
  periodo: string;
  cuadra: boolean;
  filas: FilaDelCruce[]; // quienes están en las dos, por subsistema
  diferencias: DiferenciaDePila[];
  personasQueNoCuadran: number;
  totalPlanilla: Centavos;
  totalCalculado: Centavos;
  parametros: CampoExplicado[];
}

const pct = (t: string): string => porCiento(t);
const QUE_HACER_PLANILLA = "Pídele al operador de PILA una planilla de corrección con el valor de la nómina; si la nómina es la que está mal, reporta la novedad en la plataforma y procesa la nómina otra vez.";

function razonDe(s: Subsistema, planilla: AporteDeSubsistema, calculado: AporteDeSubsistema, persona: AportesCalculados): Pick<DiferenciaDePila, "motivo" | "razon" | "queHacer"> {
  if (planilla.dias !== calculado.dias) {
    return { motivo: "dias", razon: `Días distintos: la planilla cotiza ${planilla.dias} días y la nómina liquidó ${calculado.dias}.`,
      queHacer: "Si faltó una novedad (ingreso, retiro o días no trabajados), repórtala en la plataforma y procesa la nómina otra vez; si no, pídele al operador de PILA la planilla de corrección." };
  }
  if (planilla.ibc !== calculado.ibc) {
    const sinExtras = persona.extras > CERO && restar(calculado.ibc, planilla.ibc) === redondear(persona.extras, 1n, AL_PESO_SUPERIOR);
    const menor = planilla.ibc < calculado.ibc;
    return { motivo: "ibc", razon: sinExtras
      ? `IBC menor: la planilla no suma las horas extra y recargos del mes (${formatoPesos(persona.extras)}); dice ${formatoPesos(planilla.ibc)} y la nómina, ${formatoPesos(calculado.ibc)}.`
      : `IBC ${menor ? "menor" : "mayor"}: la planilla dice ${formatoPesos(planilla.ibc)} y la nómina, ${formatoPesos(calculado.ibc)} (${formatoPesos(restar(calculado.ibc, planilla.ibc))} de ${menor ? "menos" : "más"}).`,
      queHacer: QUE_HACER_PLANILLA };
  }
  if (!igualTarifa(planilla.tarifa, calculado.tarifa)) {
    if (s === "salud" || s === "sena" || s === "icbf") {
      if (persona.exonerado && tasa(planilla.tarifa).numerador * tasa(calculado.tarifa).denominador > tasa(calculado.tarifa).numerador * tasa(planilla.tarifa).denominador) {
        return { motivo: "exoneracion", razon: `La planilla no aplica la exoneración del art. 114-1 del Estatuto Tributario: gana menos de ${persona.tope.toString()} salarios mínimos y la planilla cotiza salud del empleador, SENA e ICBF.`,
          queHacer: "Pídele al operador de PILA que la marque como exonerada y te dé la planilla de corrección; si la empresa no tiene la exoneración, cámbiala en Parámetros." };
      }
      if (!persona.exonerado) {
        return { motivo: "exoneracion", razon: `Gana ${persona.tope.toString()} salarios mínimos o más: no tiene la exoneración del art. 114-1 y la planilla no cotiza salud del empleador, SENA e ICBF.`,
          queHacer: "Pídele al operador de PILA que la marque sin exoneración y la planilla de corrección con la salud del empleador, el SENA y el ICBF." };
      }
    }
    if (s === "riesgos") {
      return { motivo: "tarifa", razon: `Tarifa de riesgo distinta: la planilla cotiza ${pct(planilla.tarifa)} y Parámetros dice ${pct(calculado.tarifa)} (otra clase de riesgo).`,
        queHacer: "Revisa con la ARL la clase de riesgo del cargo; si la planilla tiene razón, cambia la tarifa de riesgos laborales en Parámetros y procesa la nómina otra vez." };
    }
    return { motivo: "tarifa", razon: `Tarifa distinta: la planilla cotiza ${pct(planilla.tarifa)} y Parámetros dice ${pct(calculado.tarifa)}.`, queHacer: QUE_HACER_PLANILLA };
  }
  return { motivo: "aporte", razon: `El aporte no es el IBC por la tarifa con el redondeo de la PILA: la planilla dice ${formatoPesos(planilla.aporte)} y la cuenta da ${formatoPesos(calculado.aporte)}.`, queHacer: QUE_HACER_PLANILLA };
}

/** Cruza la planilla con lo que calculó la nómina de la sede en el periodo. */
export function cruzarPlanilla(planilla: readonly FilaDePlanilla[], personas: readonly PersonaDelMes[], parametros: readonly ParametroEntrada[], periodo: string): CruceDePila {
  const fecha = finDeMes(periodo);
  const calculados = personas.map((p) => calcularAportes(p, parametros, fecha));
  const filas: FilaDelCruce[] = [];
  const diferencias: DiferenciaDePila[] = [];
  const vacio = { diasPlanilla: null, diasCalculado: null, ibcPlanilla: null, ibcCalculado: null, tarifaPlanilla: null, tarifaCalculada: null, aportePlanilla: null, aporteCalculado: null };
  let totalPlanilla = CERO;
  let totalCalculado = CERO;
  for (const c of calculados) {
    const enLaPlanilla = planilla.find((f) => f.identificacion === c.identificacion);
    for (const s of SUBSISTEMAS) totalCalculado = sumar(totalCalculado, c.subsistemas[s].aporte);
    if (!enLaPlanilla) {
      diferencias.push({ ...vacio, identificacion: c.identificacion, nombre: c.nombre, subsistema: null, motivo: "falta",
        diasCalculado: c.subsistemas.pension.dias, ibcCalculado: c.subsistemas.pension.ibc, aporteCalculado: SUBSISTEMAS.reduce((n, s) => sumar(n, c.subsistemas[s].aporte), CERO),
        razon: `Falta: la nómina la liquidó con ${c.subsistemas.pension.dias} días e IBC de ${formatoPesos(c.subsistemas.pension.ibc)}, y no está en la planilla: no tiene aportes este mes.`,
        queHacer: "Pídele al operador de PILA una planilla de corrección que la incluya, con sus días y su IBC, antes de la fecha de pago." });
      continue;
    }
    for (const s of SUBSISTEMAS) {
      const deLaPlanilla = enLaPlanilla.subsistemas[s];
      const calculado = c.subsistemas[s];
      // SENA e ICBF exonerados en las dos (tarifa y aporte en cero): su IBC no paga nada y no es una diferencia.
      const sinAporte = (s === "sena" || s === "icbf") && deLaPlanilla.aporte === CERO && calculado.aporte === CERO && igualTarifa(deLaPlanilla.tarifa, "0") && igualTarifa(calculado.tarifa, "0");
      const cuadra = sinAporte || (deLaPlanilla.dias === calculado.dias && deLaPlanilla.ibc === calculado.ibc && igualTarifa(deLaPlanilla.tarifa, calculado.tarifa) && deLaPlanilla.aporte === calculado.aporte);
      filas.push({ identificacion: c.identificacion, nombre: c.nombre, subsistema: s, planilla: deLaPlanilla, calculado, cuadra });
      if (cuadra) continue;
      diferencias.push({
        identificacion: c.identificacion, nombre: c.nombre, subsistema: s,
        diasPlanilla: deLaPlanilla.dias, diasCalculado: calculado.dias, ibcPlanilla: deLaPlanilla.ibc, ibcCalculado: calculado.ibc,
        tarifaPlanilla: deLaPlanilla.tarifa, tarifaCalculada: calculado.tarifa, aportePlanilla: deLaPlanilla.aporte, aporteCalculado: calculado.aporte,
        ...razonDe(s, deLaPlanilla, calculado, c),
      });
    }
  }
  for (const f of planilla) {
    for (const s of SUBSISTEMAS) totalPlanilla = sumar(totalPlanilla, f.subsistemas[s].aporte);
    if (calculados.some((c) => c.identificacion === f.identificacion)) continue;
    diferencias.push({ ...vacio, identificacion: f.identificacion, nombre: f.nombre, subsistema: null, motivo: "sobra",
      diasPlanilla: f.subsistemas.pension.dias, ibcPlanilla: f.subsistemas.pension.ibc, aportePlanilla: SUBSISTEMAS.reduce((n, s) => sumar(n, f.subsistemas[s].aporte), CERO),
      razon: "Sobra: está en la planilla y no en la nómina de la sede del mes.",
      queHacer: "Si trabajó en la sede, agrégala al archivo de empleados (o reporta su novedad de ingreso) y procesa la nómina otra vez; si no, pídele al operador de PILA que la retire con una planilla de corrección." });
  }
  const usados = ["nomina.salario_minimo", "nomina.pension_empleado", "nomina.pension_empleador", "nomina.salud_empleado", "nomina.exoneracion_salud_sena_icbf", "nomina.exoneracion.tope_salarios_minimos", "nomina.riesgos_laborales", "nomina.caja_compensacion",
    ...(calculados.some((c) => !c.exonerado) ? ["nomina.salud_empleador", "nomina.sena", "nomina.icbf"] : [])];
  const parametrosUsados: CampoExplicado[] = usados.flatMap((clave) => {
    const fila = parametroVigente(parametros, fecha, clave);
    return fila ? [{ campo: clave, valor: fila.unidad === "tasa" ? porCiento(fila.valor) : fila.valor, origen: "parametro" as const, detalle: `Vigente desde el ${fila.vigente_desde.slice(0, 10)}. ${fila.fuente ?? ""}`.trim() }] : [];
  });
  return {
    periodo, cuadra: diferencias.length === 0, filas, diferencias,
    personasQueNoCuadran: new Set(diferencias.map((d) => d.identificacion)).size,
    totalPlanilla, totalCalculado, parametros: parametrosUsados,
  };
}
