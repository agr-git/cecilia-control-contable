// R38 · Las prestaciones sociales liquidadas: prima de servicios, cesantías e intereses sobre las cesantías.
// Función pura: sin red, sin reloj y sin base. AVISO: cálculo sin validar por un contador (D78).
//
// Cada mes la nómina provisiona; en el mes que toca, esto liquida por persona y lo compara con lo provisionado:
//   · prima: en los meses de `nomina.prima.meses_de_pago` (junio y diciembre), por el semestre que termina;
//   · intereses sobre las cesantías: en el mes de `nomina.intereses_cesantias.pagar_hasta` (enero), por el año anterior;
//   · cesantías: en el mes de `nomina.cesantias.consignar_hasta` (febrero), por el año anterior.
// La base es el promedio del periodo: sueldo, extras y recargos, y el auxilio de transporte para quien lo recibe
// [S, corrección de Martina del 26/11/2026]. Los días son los trabajados en el periodo (de 30 por mes, comerciales):
//   prima      = base × días × días por semestre ÷ (30 × divisor ÷ 2)  → con 15 y 360, base × días ÷ 360
//   cesantías  = base × días × días por año ÷ (30 × divisor)           → con 30 y 360, base × días ÷ 360
//   intereses  = cesantías del año × tasa × días ÷ divisor             → 12 % anual, proporcional
// D153, punto 3: la base de las cesantías (y de sus intereses) sigue el art. 253 del Código Sustantivo del Trabajo:
// el último salario mensual (más el último auxilio de transporte) si el sueldo no cambió en los
// `nomina.cesantias.meses_sin_variacion` últimos meses del año y nadie le pagó extras ni recargos en el año; si cambió o es
// variable, el promedio del año. [S]: «variable» es tener extras o recargos en algún mes del año; un mes de esos tres sin
// nómina en la plataforma, o sin la persona, cuenta como cambio; el sueldo se compara llevado a 30 días, al peso.
// Lo provisionado por persona es lo que el comprobante mensual le provisionó (datos.personas de cada comprobante).
// Un mes del periodo sin comprobante en la plataforma (la historia empieza en septiembre de 2025) cuenta como
// trabajado desde el ingreso, sin provisión, y se dice [S].
// D120 [S]: un documento por sede y prestación: débito a la provisión por lo provisionado, el ajuste al gasto (débito si
// falta, crédito si sobra) y crédito a la cuenta por pagar, una línea por persona. El pago lo hace tesorería.
// Fuera: vacaciones disfrutadas y liquidación por retiro (nucleo/limites.ts).
import { CERO, centavos, formatoPesos, redondear, restar, sumar, tasa, type Centavos, type ReglaRedondeo } from "../../nucleo/dinero";
import { decimalDe, porCiento } from "../../nucleo/parametros";
import { finDeMes, lectorDeParametros, leerEntero, leerRedondeo, leerTarifa, ParametroFaltante, parametroVigente } from "../lectura";
import type { CampoExplicado, DocumentoExistente, DocumentoPropuesto, LineaPropuesta, ParametroEntrada, SedeEntrada } from "../tipos";

export type Prestacion = "prima" | "cesantias" | "intereses";
export const PRESTACIONES: readonly Prestacion[] = ["prima", "intereses", "cesantias"];
export const AVISO_DE_PRESTACIONES = "Cálculo sin validar por un contador";

export interface PersonaDelMes {
  identificacion: string;
  nombre: string;
  ingreso: string;
  dias: bigint; // centésimas de día
  sueldo: Centavos;
  extras: Centavos;
  auxilio: Centavos;
  provision: Record<Prestacion, Centavos>;
}
export interface MesLiquidado { periodo: string; personas: PersonaDelMes[] }

export interface LiquidacionDePersona {
  identificacion: string;
  nombre: string;
  dias: bigint; // centésimas
  base: Centavos; // el promedio mensual, al peso, para mostrar
  valor: Centavos;
  provisionado: Centavos;
  diferencia: Centavos; // valor − provisionado: positiva si falta provisión, negativa si sobra
  cuenta: string;
  /** D153: de dónde salió la base de las cesantías y los intereses (la prima no la lleva). */
  regla?: "ultimo_salario" | "promedio";
}
export interface Liquidacion {
  prestacion: Prestacion;
  periodo: string; // el mes en que se liquida
  meses: string[]; // los del periodo que liquida
  sinDatos: string[]; // los del periodo sin comprobante mensual en la plataforma
  personas: LiquidacionDePersona[];
  total: Centavos;
  provisionado: Centavos;
  diferencia: Centavos;
  norma: string;
  parametros: CampoExplicado[];
}

export const NOMBRE_DE_PRESTACION: Record<Prestacion, string> = { prima: "Prima de servicios", cesantias: "Cesantías", intereses: "Intereses sobre las cesantías" };
const CUENTAS: Record<Prestacion, { gasto: string; provision: string; porPagar: string }> = {
  prima: { gasto: "prima", provision: "provision_prima", porPagar: "prima_por_pagar" },
  cesantias: { gasto: "cesantias", provision: "provision_cesantias", porPagar: "cesantias_por_pagar" },
  intereses: { gasto: "intereses_cesantias", provision: "provision_intereses", porPagar: "intereses_por_pagar" },
};

const mesDe = (periodo: string): number => Number(periodo.slice(5, 7));
const anioDe = (periodo: string): number => Number(periodo.slice(0, 4));
const periodoDe = (anio: number, mes: number): string => `${anio}-${String(mes).padStart(2, "0")}`;

/** Las prestaciones que se liquidan en el mes, según los parámetros que rigen al fin del mes. */
export function prestacionesQueTocan(periodo: string, parametros: readonly ParametroEntrada[]): Prestacion[] {
  const fecha = finDeMes(periodo);
  const valor = (clave: string): string => parametroVigente(parametros, fecha, clave)?.valor ?? "";
  const mes = mesDe(periodo);
  const tocan: Prestacion[] = [];
  if (valor("nomina.prima.meses_de_pago").split(",").map((m) => Number(m.trim())).includes(mes)) tocan.push("prima");
  if (Number(valor("nomina.intereses_cesantias.pagar_hasta").slice(0, 2)) === mes) tocan.push("intereses");
  if (Number(valor("nomina.cesantias.consignar_hasta").slice(0, 2)) === mes) tocan.push("cesantias");
  return tocan;
}

/** Los meses que liquida: la prima, el semestre que termina en el mes; las cesantías y los intereses, el año anterior. */
export function mesesDeLaPrestacion(prestacion: Prestacion, periodo: string): string[] {
  const anio = anioDe(periodo);
  if (prestacion === "prima") {
    const desde = mesDe(periodo) <= 6 ? 1 : 7;
    return Array.from({ length: 6 }, (_, k) => periodoDe(anio, desde + k));
  }
  return Array.from({ length: 12 }, (_, k) => periodoDe(anio - 1, k + 1));
}

// Días comerciales de un mes sin comprobante, desde el ingreso (en centésimas).
function diasSinDatos(periodo: string, ingreso: string): bigint {
  if (ingreso === "" || ingreso.slice(0, 7) < periodo) return 3000n;
  if (ingreso.slice(0, 7) > periodo) return 0n;
  return BigInt(31 - Math.min(Number(ingreso.slice(8, 10)), 30)) * 100n;
}

const dias = (centesimas: bigint): string => decimalDe(centesimas, 100n);

export function liquidarPrestacion(prestacion: Prestacion, periodo: string, meses: readonly MesLiquidado[], parametros: readonly ParametroEntrada[]): Liquidacion {
  const fecha = finDeMes(periodo);
  const leer = lectorDeParametros(parametros, fecha);
  const usados: CampoExplicado[] = [];
  const usar = (clave: string, nombre: string): string => {
    const valor = leer(clave);
    const fila = parametroVigente(parametros, fecha, clave);
    usados.push({ campo: nombre, valor: fila?.unidad === "tasa" ? porCiento(valor) : valor, origen: "parametro", detalle: `Parámetro ${clave}, vigente desde el ${fila?.vigente_desde.slice(0, 10) ?? ""}. ${fila?.fuente ?? ""}`.trim() });
    return valor;
  };
  const normaDe = (clave: string): string => (parametroVigente(parametros, fecha, clave)?.fuente ?? clave).replace(/\.\s*$/, "");
  const redondeo = leerRedondeo(leer);
  const divisor = BigInt(usar("nomina.prestaciones.divisor_dias", "Días del año comercial"));
  if (divisor <= 0n) throw new ParametroFaltante("nomina.prestaciones.divisor_dias", "el divisor debe ser mayor que cero");
  // La prima y las cesantías (las de los intereses también salen de aquí).
  const claveDeDias = prestacion === "prima" ? "nomina.prima.dias_por_semestre" : "nomina.cesantias.dias_por_anio";
  const diasDeDerecho = leerEntero(leer, claveDeDias);
  usar(claveDeDias, prestacion === "prima" ? "Días de prima por semestre" : "Días de cesantías por año");
  const diasDelPeriodo = prestacion === "prima" ? divisor / 2n : divisor;
  const tasaDeIntereses = prestacion === "intereses" ? tasa(leerTarifa(leer, "nomina.intereses_cesantias")) : null;
  if (prestacion === "intereses") usar("nomina.intereses_cesantias", "Intereses sobre las cesantías");
  const norma = prestacion === "intereses" ? normaDe("nomina.intereses_cesantias") : normaDe(claveDeDias);
  const mesesSinVariacion = prestacion === "prima" ? 0 : Number(leerEntero(leer, "nomina.cesantias.meses_sin_variacion"));
  if (prestacion !== "prima") usar("nomina.cesantias.meses_sin_variacion", "Meses sin cambio del salario para tomar el último");
  const normaDeLaBase = prestacion === "prima" ? "" : normaDe("nomina.cesantias.meses_sin_variacion");

  const delPeriodo = mesesDeLaPrestacion(prestacion, periodo);
  const porMes = new Map(meses.filter((m) => delPeriodo.includes(m.periodo)).map((m) => [m.periodo, m] as const));
  const sinDatos = delPeriodo.filter((m) => !porMes.has(m));

  // Las personas, en el orden en que aparecen; el nombre y el ingreso, del mes más reciente.
  const quienes = new Map<string, PersonaDelMes>();
  for (const m of delPeriodo) for (const x of porMes.get(m)?.personas ?? []) quienes.set(x.identificacion, x);

  const personas: LiquidacionDePersona[] = [];
  for (const [identificacion, ultima] of quienes) {
    let totalBase = 0n;
    let diasConDatos = 0n;
    let diasTrabajados = 0n;
    let provisionado = CERO;
    let conAuxilio = false;
    let conExtras = false;
    for (const m of delPeriodo) {
      const mes = porMes.get(m);
      if (!mes) {
        diasTrabajados += diasSinDatos(m, ultima.ingreso);
        continue;
      }
      const suya = mes.personas.find((x) => x.identificacion === identificacion);
      if (!suya) continue;
      totalBase += suya.sueldo + suya.extras + suya.auxilio;
      if (suya.auxilio > 0n) conAuxilio = true;
      if (suya.extras > 0n) conExtras = true;
      diasConDatos += suya.dias;
      diasTrabajados += suya.dias;
      provisionado = sumar(provisionado, suya.provision[prestacion]);
    }
    if (diasConDatos === 0n) continue;
    // D153: el último salario, si el sueldo no cambió en los últimos meses del año y no hubo extras ni recargos.
    const ultimo = prestacion === "prima" ? null : ultimoSalario(delPeriodo.slice(-mesesSinVariacion).map((m) => porMes.get(m)?.personas.find((x) => x.identificacion === identificacion)), redondeo);
    const regla = prestacion === "prima" ? undefined : ultimo && !conExtras ? "ultimo_salario" as const : "promedio" as const;
    const base = regla === "ultimo_salario" && ultimo ? ultimo : redondear(totalBase * 3000n, diasConDatos, redondeo);
    // Cesantías (y la base de los intereses): base × días × días de derecho ÷ (30 × días del periodo), una sola vez.
    const valorBase = regla === "ultimo_salario"
      ? redondear(base * diasTrabajados * diasDeDerecho, 3000n * diasDelPeriodo, redondeo)
      : redondear(totalBase * diasTrabajados * diasDeDerecho, diasConDatos * diasDelPeriodo, redondeo);
    const valor = tasaDeIntereses ? redondear(valorBase * tasaDeIntereses.numerador * diasTrabajados, tasaDeIntereses.denominador * 100n * divisor, redondeo) : valorBase;
    const porQue = regla !== "promedio" ? "" : conExtras ? `; el promedio porque tuvo extras o recargos en el año, ${normaDeLaBase}` : `; el promedio porque el sueldo cambió en los tres últimos meses, ${normaDeLaBase}`;
    const promedio = regla === "ultimo_salario"
      ? `base ${formatoPesos(base)} (el último salario mensual${conAuxilio ? " con el auxilio de transporte" : ", sin auxilio de transporte"}: no cambió en los ${String(mesesSinVariacion)} últimos meses ni tuvo extras o recargos en el año, ${normaDeLaBase})`
      : `base ${formatoPesos(base)} (${conAuxilio ? "sueldo, extras y auxilio de transporte" : "sueldo y extras, sin auxilio de transporte"}, en promedio, de ${dias(diasConDatos)} días con nómina en la plataforma${porQue})`;
    const cuenta = prestacion === "prima"
      ? `Prima: ${promedio} × ${dias(diasTrabajados)} días × ${diasDeDerecho.toString()} días por semestre ÷ (30 × ${diasDelPeriodo.toString()}) = ${formatoPesos(valor)} (${norma}).`
      : prestacion === "cesantias"
        ? `Cesantías: ${promedio} × ${dias(diasTrabajados)} días × ${diasDeDerecho.toString()} días por año ÷ (30 × ${diasDelPeriodo.toString()}) = ${formatoPesos(valor)} (${norma}).`
        : `Intereses: cesantías del año ${formatoPesos(valorBase)} (${promedio}) × ${porCiento(leer("nomina.intereses_cesantias"))} × ${dias(diasTrabajados)} días ÷ ${divisor.toString()} = ${formatoPesos(valor)} (${norma}).`;
    const diferencia = restar(valor, provisionado);
    personas.push({
      identificacion, nombre: ultima.nombre, dias: diasTrabajados, base, valor, provisionado, diferencia,
      ...(regla ? { regla } : {}),
      cuenta: `${cuenta} Provisionado: ${formatoPesos(provisionado)}; ${diferencia === CERO ? "sin diferencia" : diferencia > 0n ? `faltan ${formatoPesos(diferencia)}` : `sobran ${formatoPesos(centavos(-diferencia))}`}.`,
    });
  }
  const total = sumar(...personas.map((x) => x.valor));
  const provisionado = sumar(...personas.map((x) => x.provisionado));
  return { prestacion, periodo, meses: delPeriodo, sinDatos, personas, total, provisionado, diferencia: restar(total, provisionado), norma, parametros: usados };
}

// D153: el salario de 30 días del último mes (más su auxilio de transporte), si el sueldo llevado a 30 días es el mismo
// en todos los meses dados; null si alguno falta, no tiene días o el sueldo cambió.
function ultimoSalario(personas: readonly (PersonaDelMes | undefined)[], redondeo: ReglaRedondeo): Centavos | null {
  if (personas.length === 0) return null;
  const tasas: Centavos[] = [];
  for (const x of personas) {
    if (!x || x.dias <= 0n) return null;
    tasas.push(redondear(x.sueldo * 3000n, x.dias, redondeo));
  }
  if (tasas.some((t) => t !== tasas[0])) return null;
  const ultima = personas.at(-1) as PersonaDelMes;
  return sumar(tasas.at(-1) as Centavos, redondear(ultima.auxilio * 3000n, ultima.dias, redondeo));
}

export function alertasDe(liquidacion: Liquidacion): string[] {
  if (liquidacion.sinDatos.length === 0) return [];
  const lista = liquidacion.sinDatos.length === 1 ? liquidacion.sinDatos[0] : `${liquidacion.sinDatos.slice(0, -1).join(", ")} y ${liquidacion.sinDatos.at(-1) ?? ""}`;
  return [`La plataforma no tiene la nómina de ${lista}: ${liquidacion.sinDatos.length === 1 ? "ese mes cuenta" : "esos meses cuentan"} como trabajados desde el ingreso, con la base de los demás, y sin lo que se provisionó entonces.`];
}

/** El documento de la sede: débito a la provisión, el ajuste al gasto y una línea por persona en la cuenta por pagar. */
export function propuestaDePrestacion(liquidacion: Liquidacion, sede: SedeEntrada, parametros: readonly ParametroEntrada[]): DocumentoPropuesto | null {
  if (liquidacion.total <= 0n) return null;
  const fecha = finDeMes(liquidacion.periodo);
  const leer = lectorDeParametros(parametros, fecha);
  const claves = CUENTAS[liquidacion.prestacion];
  const cuenta = (clave: string): string => leer(`cuenta.nomina.${clave}`);
  const tercero = leer("tercero.empresa");
  const nombre = NOMBRE_DE_PRESTACION[liquidacion.prestacion];
  const titulo = `${nombre} liquidada en ${liquidacion.periodo}`;
  const linea = (clave: string, descripcion: string, debito: Centavos, credito: Centavos): LineaPropuesta => ({
    cuenta: cuenta(clave), tercero, centro_costo: sede.centro_costo_wo, descripcion: `${titulo}: ${descripcion}`, debito, credito,
    explicacion: { origen: "parametro", detalle: `Cuenta del parámetro cuenta.nomina.${clave}. Supuesto sin validar por un contador` }, // D120
  });
  const dif = liquidacion.diferencia;
  const lineas = [
    linea(claves.provision, "lo provisionado en el periodo", liquidacion.provisionado, CERO),
    linea(claves.gasto, dif > 0n ? "lo que faltó provisionar" : "lo que sobró de la provisión", dif > 0n ? dif : CERO, dif < 0n ? centavos(-dif) : CERO),
    ...liquidacion.personas.filter((x) => x.valor > 0n).map((x) => linea(claves.porPagar, `${x.nombre}`, CERO, x.valor)),
  ].filter((l) => l.debito !== CERO || l.credito !== CERO);
  const debitos = sumar(...lineas.map((l) => l.debito));
  return {
    sede_id: sede.id, modulo: "nomina", periodo: liquidacion.periodo, fecha, clase: "contable", tipo_documento: "CC", tercero,
    llave_origen: `prestaciones:${liquidacion.prestacion}:${sede.centro_costo_wo}:${liquidacion.periodo}`, fuente_id: null, regla_id: null, total: debitos, lineas,
    explicacion: {
      campos: [
        { campo: "Aviso", valor: AVISO_DE_PRESTACIONES, origen: "calculo", detalle: "Liquidación por persona contra lo provisionado. No cubre vacaciones disfrutadas ni liquidación por retiro" },
        { campo: "Sede", valor: sede.nombre, origen: "sede", detalle: "Un documento por sede y prestación" }, // D120
        { campo: "Liquidación", valor: titulo, origen: "calculo", detalle: `Periodo: ${liquidacion.meses[0] ?? ""} a ${liquidacion.meses.at(-1) ?? ""}. ${liquidacion.norma}` },
        { campo: "Personas", valor: String(liquidacion.personas.length), origen: "calculo", detalle: "La cuenta de cada una está en «Prestaciones», en Nómina" },
        { campo: "Total liquidado", valor: formatoPesos(liquidacion.total), origen: "calculo", detalle: "Lo que se le debe a las personas (o se consigna al fondo, las cesantías): al crédito de la cuenta por pagar" },
        { campo: "Provisionado", valor: formatoPesos(liquidacion.provisionado), origen: "calculo", detalle: "Lo que provisionaron los comprobantes mensuales del periodo: al débito de la provisión" },
        { campo: "Ajuste", valor: formatoPesos(dif), origen: "calculo", detalle: dif === CERO ? "Sin diferencia" : dif > 0n ? "Faltó provisión: va al gasto" : "Sobró provisión: se reversa del gasto" },
        { campo: "Quién aprueba", valor: "Dos pasos", origen: "calculo", detalle: "El contador la valida y la dueña la autoriza, como la nómina. El pago lo hace tesorería" },
        ...liquidacion.parametros,
      ],
      alertas: alertasDe(liquidacion),
      datos: { liquidacion: liquidacion.prestacion, periodo: liquidacion.periodo, personas: String(liquidacion.personas.length) },
    },
  };
}

// --- Lo que guarda cada comprobante mensual (datos.personas) y cómo se lee --------------------------------------

export interface PersonaGuardada {
  identificacion: string; nombre: string; ingreso: string; dias: string; sueldo: string; extras: string; auxilio: string; prov_prima: string; prov_cesantias: string; prov_intereses: string;
}
export const guardarPersona = (x: PersonaDelMes): PersonaGuardada => ({
  identificacion: x.identificacion, nombre: x.nombre, ingreso: x.ingreso, dias: x.dias.toString(), sueldo: x.sueldo.toString(), extras: x.extras.toString(), auxilio: x.auxilio.toString(),
  prov_prima: x.provision.prima.toString(), prov_cesantias: x.provision.cesantias.toString(), prov_intereses: x.provision.intereses.toString(),
});

const entero = (v: unknown): bigint => (typeof v === "string" && /^-?\d+$/.test(v) ? BigInt(v) : typeof v === "number" && Number.isInteger(v) ? BigInt(v) : 0n);
const texto = (v: unknown): string => (typeof v === "string" ? v : "");

/** Los meses liquidados de una sede, de los comprobantes mensuales de nómina (no descartados). */
export function mesesDeLosDocumentos(documentos: readonly Pick<DocumentoExistente, "estado" | "explicacion" | "sede_id">[], sedeId: string): MesLiquidado[] {
  const porPeriodo = new Map<string, MesLiquidado>();
  for (const d of documentos) {
    if (d.sede_id !== sedeId || d.estado === "descartado") continue;
    const datos = d.explicacion.datos as Record<string, unknown> | undefined;
    if (!datos || datos.liquidacion !== "mensual" || typeof datos.personas !== "string") continue;
    let lista: unknown;
    try {
      lista = JSON.parse(datos.personas);
    } catch {
      continue;
    }
    if (!Array.isArray(lista)) continue;
    const periodo = texto(datos.periodo);
    porPeriodo.set(periodo, {
      periodo,
      personas: lista.map((x: Record<string, unknown>) => ({
        identificacion: texto(x.identificacion), nombre: texto(x.nombre), ingreso: texto(x.ingreso), dias: entero(x.dias),
        sueldo: centavos(entero(x.sueldo)), extras: centavos(entero(x.extras)), auxilio: centavos(entero(x.auxilio)),
        provision: { prima: centavos(entero(x.prov_prima)), cesantias: centavos(entero(x.prov_cesantias)), intereses: centavos(entero(x.prov_intereses)) },
      })),
    });
  }
  return [...porPeriodo.values()].sort((a, b) => a.periodo.localeCompare(b.periodo));
}
