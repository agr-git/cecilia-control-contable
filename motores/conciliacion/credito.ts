// R32 · El crédito bancario: el ingreso del desembolso y la cuota del mes. Función pura: sin red, sin reloj y sin base.
// D117 [S] (docs/v3.md, «Supuestos de datos»): la tabla del banco es un CSV de toda la empresa,
//   cuota,fecha,valor_cuota,capital,interes,saldo
// en pesos, con la fila 0 como el desembolso (saldo = valor del crédito). El crédito se da de alta aparte (tabla
// creditos: banco, sede, valor, tasa, plazo y fecha); la tabla se asocia a su crédito por el número en el nombre del
// archivo o, si hay uno solo, a ese.
//   · La plataforma recalcula la tabla con cuota fija (sistema francés) y la tasa del alta, con el redondeo de
//     Parámetros (al peso [S], como liquida el banco). Cada fila se compara con lo que daría sobre el saldo anterior
//     del banco; si el valor, el capital o el interés difieren en más de $ 1, avisa con el cálculo.
//   · Una nota de contabilidad (tipo interno CC, sale como NC) por el desembolso, una sola vez: bancos contra la
//     obligación financiera. Y una por cada cuota: capital a la obligación, intereses al gasto financiero y el total
//     contra bancos. Cada una se cruza con la línea del extracto de la sede del crédito que la abona o la debita; sin
//     esa línea no se propone. Llave de origen: credito:<número>:desembolso y credito:<número>:cuota:<n>.
//   · La cuota va con lo que cobró el banco (es lo que salió de la cuenta); la diferencia va en su alerta y en
//     «Por revisar», para reclamarla.
//   · Todo queda en un reporte de toda la empresa, «Créditos»: el desembolso y cada cuota hasta el corte, con el
//     saldo, lo que cobró el banco, la cuota recalculada y la diferencia.
// Cuentas de ejemplo en Parámetros (D78, sin contador): cuenta.bancos, cuenta.credito_bancario y cuenta.intereses_financieros.
import { diasEntre } from "../../nucleo/cruce";
import { CERO, centavos, formatoPesos, redondear, restar, sumar, tasa, type Centavos, type ReglaRedondeo } from "../../nucleo/dinero";
import { esFecha, finDeMes, lectorDeParametros, leerCsv, leerEntero, leerRedondeo, normalizar, ParametroFaltante, pesosDe } from "../lectura";
import type { CreditoEntrada, EntradaMotor, ExcepcionPropuesta, FilaReporte, FuenteEntrada, LineaPropuesta, ResultadoMotor } from "../tipos";

export const TIPO_TABLA_CREDITO = "tabla_credito";
const COLUMNAS = ["cuota", "fecha", "valor_cuota", "capital", "interes", "saldo"] as const;
const TOLERANCIA = centavos(100n); // $ 1 (D117)
const MOTIVO = "credito_por_revisar";

interface FilaDelBanco { cuota: number; fecha: string; valorCuota: Centavos; capital: Centavos; interes: Centavos; saldo: Centavos }
export interface CuotaRecalculada { cuota: number; fecha: string; valor: Centavos; capital: Centavos; interes: Centavos; saldo: Centavos }
interface Movimiento { fuente: FuenteEntrada; pendiente: boolean; fecha: string; descripcion: string; referencia: string; valor: Centavos }

const magnitud = (valor: Centavos): Centavos => centavos(valor < 0n ? -valor : valor);

// Cuota fija: P·i·(1+i)^n / ((1+i)^n − 1), con i = a/b, en enteros: P·a·(b+a)^n / (b·((b+a)^n − b^n)).
export function cuotaFija(valor: Centavos, tasaMensual: string, plazo: number, regla: ReglaRedondeo): Centavos {
  const { numerador: a, denominador: b } = tasa(tasaMensual);
  const arriba = (b + a) ** BigInt(plazo);
  const abajo = b ** BigInt(plazo);
  return redondear(valor * a * arriba, b * (arriba - abajo), regla);
}

// La fecha de la cuota k: el mismo día del desembolso, k meses después (o el último día de un mes más corto).
function fechaDeLaCuota(desembolso: string, k: number): string {
  const anio = Number(desembolso.slice(0, 4));
  const mes = Number(desembolso.slice(5, 7)) - 1 + k;
  const periodo = `${anio + Math.floor(mes / 12)}-${String((mes % 12) + 1).padStart(2, "0")}`;
  const ultimo = finDeMes(periodo);
  const dia = desembolso.slice(8, 10);
  return dia > ultimo.slice(8, 10) ? ultimo : `${periodo}-${dia}`;
}

function interesSobre(saldo: Centavos, tasaMensual: string, regla: ReglaRedondeo): Centavos {
  const { numerador, denominador } = tasa(tasaMensual);
  return redondear(saldo * numerador, denominador, regla);
}

// La tabla entera, recalculada desde el alta: la última cuota cierra el saldo.
export function recalcular(credito: CreditoEntrada, regla: ReglaRedondeo): CuotaRecalculada[] {
  const fija = cuotaFija(credito.valor, credito.tasa_mensual, credito.plazo, regla);
  const filas: CuotaRecalculada[] = [];
  let saldo = credito.valor;
  for (let k = 1; k <= credito.plazo; k += 1) {
    const interes = interesSobre(saldo, credito.tasa_mensual, regla);
    const capital = k === credito.plazo ? saldo : restar(fija, interes);
    saldo = restar(saldo, capital);
    filas.push({ cuota: k, fecha: fechaDeLaCuota(credito.desembolso, k), valor: sumar(capital, interes), capital, interes, saldo });
  }
  return filas;
}

// «0.0145» → «1,45 %».
export function porcentaje(tasaMensual: string): string {
  const { numerador, denominador } = tasa(tasaMensual);
  const decimales = denominador.toString().length - 1 - 2;
  if (decimales <= 0) return `${(numerador * 100n) / denominador} %`;
  const escala = 10n ** BigInt(decimales);
  const fraccion = (numerador % escala).toString().padStart(decimales, "0").replace(/0+$/, "");
  return `${numerador / escala}${fraccion === "" ? "" : `,${fraccion}`} %`;
}

function leerTabla(fuente: FuenteEntrada): { filas: FilaDelBanco[] } | { motivo: string } {
  const csv = leerCsv(fuente.contenido, COLUMNAS);
  if (!csv.legible) return { motivo: csv.motivo };
  const filas: FilaDelBanco[] = [];
  for (const [k, fila] of csv.filas.entries()) {
    const cuota = Number(fila["cuota"] ?? "");
    const fecha = fila["fecha"] ?? "";
    const valores = (["valor_cuota", "capital", "interes", "saldo"] as const).map((c) => pesosDe(fila[c] ?? ""));
    if (!Number.isInteger(cuota) || cuota !== k) return { motivo: `La fila ${k + 2} trae la cuota «${fila["cuota"] ?? ""}»: las cuotas van en orden desde 0, el desembolso` };
    if (!esFecha(fecha)) return { motivo: `La fila ${k + 2} trae una fecha que no es AAAA-MM-DD: «${fecha}»` };
    if (valores.some((v) => v === null || v < 0n)) return { motivo: `La fila ${k + 2} trae un valor que no es un número de pesos` };
    const [valorCuota, capital, interes, saldo] = valores as Centavos[];
    filas.push({ cuota, fecha, valorCuota: valorCuota!, capital: capital!, interes: interes!, saldo: saldo! });
  }
  if (filas.length < 2) return { motivo: "La tabla no trae el desembolso (fila 0) y al menos una cuota" };
  return { filas };
}

function leerMovimientos(fuente: FuenteEntrada, pendiente: boolean): Movimiento[] {
  const csv = leerCsv(fuente.contenido, ["fecha", "descripcion", "referencia", "valor"]);
  if (!csv.legible) return []; // el motor del extracto ya dice que no se pudo leer
  return csv.filas.flatMap((f) => {
    const valor = pesosDe(f["valor"] ?? "");
    const fecha = f["fecha"] ?? "";
    return valor === null || valor === CERO || !esFecha(fecha) ? [] : [{ fuente, pendiente, fecha, descripcion: f["descripcion"] ?? "", referencia: f["referencia"] ?? "", valor }];
  });
}

const NOMBRE_DEL_MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const mesEnPalabras = (periodo: string): string => `${NOMBRE_DEL_MES[Number(periodo.slice(5, 7)) - 1] ?? periodo} de ${periodo.slice(0, 4)}`;
const ESTADOS_MUERTOS = ["descartado", "rechazado", "reversado"];

export function procesarCreditos(entrada: EntradaMotor, yaPropuestas: Set<string>): Required<Pick<ResultadoMotor, "propuestas" | "excepciones" | "reportes">> {
  const resultado: Required<Pick<ResultadoMotor, "propuestas" | "excepciones" | "reportes">> = { propuestas: [], excepciones: [], reportes: [] };
  const conPendiente = [...entrada.fuentes.map((f) => ({ f, pendiente: true })), ...(entrada.contexto ?? []).map((f) => ({ f, pendiente: false }))];
  const tablas = conPendiente.filter((x) => x.f.tipo === TIPO_TABLA_CREDITO);
  if (tablas.length === 0) return resultado;
  const creditos = entrada.creditos ?? [];
  const nombreDe = new Map(entrada.catalogo.filter((c) => c.tipo === "tercero").map((c) => [c.codigo, c.nombre]));
  const cerrado = new Set((entrada.periodosCerrados ?? []).map((p) => `${p.sede_id}:${p.mes}`));

  const excepcion = (fuente: FuenteEntrada, motivo: string, llave: string, periodo: string, detalle: Record<string, string>, siguiente_accion: string): void => {
    if (resultado.excepciones.some((x) => x.llave === llave)) return;
    const nueva: ExcepcionPropuesta = { motivo, sede_id: null, modulo: "conciliacion", periodo, fuente_id: fuente.id, detalle, siguiente_accion, llave };
    resultado.excepciones.push(nueva);
  };

  // Cada tabla con su crédito: el número en el nombre del archivo o, si hay un solo crédito, ese. La más reciente
  // de cada crédito manda (una pendiente gana sobre una ya procesada).
  const porCredito = new Map<string, { credito: CreditoEntrada; fuente: FuenteEntrada; pendiente: boolean }>();
  // El número entero (sin una letra o un dígito pegado antes o después); si dos caben, el más largo.
  const nombraA = (nombre: string, numero: string): boolean => new RegExp(`(^|[^A-Z0-9])${normalizar(numero).replace(/[-]/g, "\\-")}($|[^A-Z0-9])`).test(nombre);
  for (const { f, pendiente } of tablas) {
    const nombre = normalizar(f.nombre);
    const nombrados = creditos.filter((c) => nombraA(nombre, c.numero)).sort((a, b) => b.numero.length - a.numero.length);
    const credito = nombrados[0] ?? (creditos.length === 1 ? creditos[0] : undefined);
    if (!credito) {
      if (pendiente) {
        excepcion(f, MOTIVO, `${MOTIVO}:${f.id}:sin_alta`, f.periodo, { archivo: f.nombre, razon: creditos.length === 0 ? "No hay ningún crédito dado de alta" : `El nombre del archivo no trae el número de ninguno de los créditos dados de alta (${creditos.map((c) => c.numero).join(", ")})` },
          "Dé de alta el crédito en Conciliación bancaria › Por revisar, «Créditos bancarios» (banco, valor, tasa, cuotas y fecha del desembolso), o cargue la tabla con el número del crédito en el nombre del archivo, y procese otra vez.");
      }
      continue;
    }
    const previa = porCredito.get(credito.numero);
    if (!previa || pendiente || !previa.pendiente) porCredito.set(credito.numero, { credito, fuente: f, pendiente });
  }

  // Una línea del extracto sirve a un solo movimiento, de cualquier crédito.
  const usadas = new Set<string>();
  const numeros = creditos.map((c) => normalizar(c.numero));
  for (const { credito, fuente, pendiente } of porCredito.values()) {
    const sede = entrada.sedes.find((s) => s.id === credito.sede_id);
    const extractos = conPendiente.filter((x) => x.f.tipo === "extracto" && x.f.sede_id === credito.sede_id);
    // Solo se trabaja si llegó algo nuevo: la tabla o un extracto de la sede del crédito.
    if (!pendiente && !extractos.some((x) => x.pendiente)) continue;
    if (!sede) {
      excepcion(fuente, MOTIVO, `${MOTIVO}:${credito.numero}:sin_sede`, fuente.periodo, { credito: credito.numero, razon: "La sede del crédito no existe" }, "El alta del crédito no se corrige desde la pantalla: pida a soporte que corrija la sede cuya cuenta lo recibió, y procese otra vez.");
      continue;
    }
    const lectura = leerTabla(fuente);
    if ("motivo" in lectura) {
      if (pendiente) excepcion(fuente, "fuente_ilegible", `fuente_ilegible:${fuente.id}`, fuente.periodo, { archivo: fuente.nombre, razon: lectura.motivo },
        "Cargue de nuevo la tabla de amortización con las columnas cuota, fecha, valor_cuota, capital, interes y saldo, en pesos, y la fila 0 como el desembolso; esta no se pudo leer.");
      continue;
    }
    const [desembolso, ...cuotas] = lectura.filas;
    if (!desembolso) continue;
    if (desembolso.saldo !== credito.valor || desembolso.fecha !== credito.desembolso || cuotas.length !== credito.plazo) {
      if (pendiente) excepcion(fuente, MOTIVO, `${MOTIVO}:${fuente.id}:otra_tabla`, fuente.periodo,
        { credito: credito.numero, archivo: fuente.nombre, razon: `La tabla no es la del alta: trae ${formatoPesos(desembolso.saldo)} el ${desembolso.fecha} a ${cuotas.length} cuotas, y el alta dice ${formatoPesos(credito.valor)} el ${credito.desembolso} a ${credito.plazo}` },
        "Revise con el banco cuál es la tabla del crédito y cárguela otra vez en «Fuentes». Si el error está en el alta, no se corrige desde la pantalla: pida el cambio a soporte. Después procese otra vez.");
      continue;
    }

    const movimientos = extractos.flatMap((x) => leerMovimientos(x.f, x.pendiente));
    const mesesConExtracto = new Set(extractos.map((x) => x.f.periodo));
    const ultimoMovimiento = movimientos.map((m) => m.fecha).reduce((a, b) => (b > a ? b : a), "");
    const finDeLaTabla = finDeMes(fuente.periodo);
    const corte = ultimoMovimiento > finDeLaTabla ? finDeMes(ultimoMovimiento.slice(0, 7)) : finDeLaTabla;
    const periodoDelCorte = corte.slice(0, 7);

    let leer: (clave: string) => string;
    let regla: ReglaRedondeo;
    let ventana: number;
    let cuentas: { bancos: string; obligacion: string; intereses: string };
    try {
      leer = lectorDeParametros(entrada.parametros, corte);
      regla = leerRedondeo(leer);
      ventana = Number(leerEntero(leer, "cruce.ventana_dias"));
      cuentas = { bancos: leer("cuenta.bancos"), obligacion: leer("cuenta.credito_bancario"), intereses: leer("cuenta.intereses_financieros") };
    } catch (error) {
      if (!(error instanceof ParametroFaltante)) throw error;
      excepcion(fuente, "parametro_sin_vigencia", `parametro_sin_vigencia:${fuente.id}:${error.clave}`, periodoDelCorte, { parametro: error.clave, razon: error.razon, fecha: corte, archivo: fuente.nombre }, `Registre el parámetro ${error.clave} con vigencia desde esa fecha o antes, y vuelva a procesar.`);
      continue;
    }
    const fija = cuotaFija(credito.valor, credito.tasa_mensual, credito.plazo, regla);
    const tasaEnTexto = porcentaje(credito.tasa_mensual);
    const banco = nombreDe.get(credito.banco) ?? `NIT ${credito.banco}`;
    const filas: FilaReporte[] = [];

    // La línea del extracto de un movimiento: primero por la referencia (el número del crédito), después por valor,
    // a cruce.ventana_dias días o menos de su fecha, en el sentido que toca (abono o débito).
    // Por valor, nunca la línea que nombra a otro crédito.
    const idDe = (m: Movimiento): string => `${m.fuente.id}:${m.fecha}:${m.descripcion}:${m.referencia}:${m.valor.toString()}:${movimientos.indexOf(m)}`;
    const lineaDe = (fecha: string, valor: Centavos): Movimiento | undefined => {
      const posibles = movimientos.filter((m) => !usadas.has(idDe(m)) && Math.abs(diasEntre(fecha, m.fecha)) <= ventana && (m.valor > 0n) === (valor > 0n) && m.valor === valor);
      const propia = (m: Movimiento): boolean => normalizar(m.referencia) === normalizar(credito.numero);
      return posibles.find(propia) ?? posibles.find((m) => !numeros.includes(normalizar(m.referencia)));
    };
    // ¿Ya llegó el extracto que trae ese movimiento (hasta cruce.ventana_dias después)? Y ¿algo nuevo lo toca?
    const cubierto = (fecha: string): boolean => ultimoMovimiento !== "" && diasEntre(fecha, ultimoMovimiento) >= ventana;
    const nuevoCerca = (fecha: string): boolean => pendiente || movimientos.some((m) => m.pendiente && Math.abs(diasEntre(fecha, m.fecha)) <= 31);
    const existente = (llave: string) => entrada.existentes.find((d) => d.llave_origen === llave && !ESTADOS_MUERTOS.includes(d.estado));
    const yaEsta = (llave: string): string | null => {
      const d = existente(llave);
      if (!d) {
        if (!yaPropuestas.has(llave)) return null;
        return resultado.propuestas.some((p) => p.llave_origen === llave) ? "En una nota ya propuesta" : "Su nota se rechazó o se reversó: no se propone otra vez";
      }
      return d.estado === "confirmado" ? `En World Office${d.numero_wo ? ` (${d.numero_wo})` : ""}` : "En una nota ya propuesta";
    };
    const extractoEnTexto = (m: Movimiento): string => `${m.fecha} · ${m.descripcion}${m.referencia === "" ? "" : ` · ${m.referencia}`} · ${formatoPesos(m.valor)}`;
    const linea = (cuenta: string, descripcion: string, debito: Centavos, credito_: Centavos, detalle: string): LineaPropuesta => ({
      cuenta, tercero: credito.banco, centro_costo: sede.centro_costo_wo, descripcion, debito, credito: credito_, explicacion: { origen: "parametro", detalle },
    });
    const proponer = (llave: string, fecha: string, m: Movimiento, lineas: LineaPropuesta[], liquidacion: string, campos: { campo: string; valor: string; origen: "fuente" | "calculo" | "parametro"; detalle?: string }[], alertas: string[], datos: Record<string, string>): void => {
      yaPropuestas.add(llave);
      usadas.add(idDe(m));
      resultado.propuestas.push({
        sede_id: sede.id, modulo: "conciliacion", periodo: fecha.slice(0, 7), fecha, clase: "contable", tipo_documento: "CC", tercero: credito.banco,
        llave_origen: llave, fuente_id: m.pendiente ? m.fuente.id : fuente.id, regla_id: null, total: sumar(CERO, ...lineas.map((l) => l.debito)), lineas: lineas.filter((l) => l.debito !== CERO || l.credito !== CERO),
        explicacion: {
          campos: [
            { campo: "Sede", valor: sede.nombre, origen: "sede", detalle: "La sede cuya cuenta recibió el crédito y paga sus cuotas (alta del crédito)" },
            { campo: "Centro de costo", valor: sede.centro_costo_wo, origen: "sede", detalle: `Centro de costo de la sede ${sede.nombre}` },
            // «Liquidación» es un campo de soporte (nucleo/palabras.ts): de ahí sale el concepto del documento en World Office.
            { campo: "Liquidación", valor: liquidacion, origen: "fuente", detalle: `Tabla de amortización ${fuente.nombre}` },
            { campo: "Tercero", valor: banco, origen: "parametro", detalle: "El banco del crédito (alta del crédito)" },
            { campo: "Fecha", valor: fecha, origen: "fuente", detalle: "La de la tabla del banco" },
            { campo: "Extracto", valor: extractoEnTexto(m), origen: "fuente", detalle: `Línea del extracto ${m.fuente.nombre} que ${m.valor > 0n ? "abona" : "debita"} este movimiento` },
            ...campos,
          ],
          alertas,
          datos: { tipo: "credito_bancario", credito: credito.numero, ...datos },
        },
      });
    };
    // Lo que no se puede proponer, en el orden en que se revisa.
    const bloqueo = (fecha: string): string | null => (cerrado.has(`${sede.id}:${fecha.slice(0, 7)}`) ? "En un mes cerrado para la sede: no se propone (reabra el mes o regístrelo en World Office)" : null);
    const sinExtracto = (fecha: string): string => `Sin extracto de ${mesEnPalabras(fecha.slice(0, 7))} de ${sede.nombre}: se propone cuando se cargue`;

    // --- El desembolso, una sola vez ------------------------------------------------------------
    if (desembolso.fecha <= corte) {
      const llave = `credito:${credito.numero}:desembolso`;
      let que = yaEsta(llave) ?? bloqueo(desembolso.fecha);
      if (que === null) {
        const m = lineaDe(desembolso.fecha, credito.valor);
        if (m) {
          proponer(llave, desembolso.fecha, m, [
            linea(cuentas.bancos, `Desembolso del crédito ${credito.numero}`, credito.valor, CERO, "Cuenta del parámetro cuenta.bancos: el dinero que llegó a la cuenta"),
            linea(cuentas.obligacion, `Desembolso del crédito ${credito.numero}`, CERO, credito.valor, "Cuenta del parámetro cuenta.credito_bancario: lo que ahora se le debe al banco"),
          ], `Crédito ${credito.numero}, desembolso`, [
            { campo: "Valor", valor: formatoPesos(credito.valor), origen: "fuente", detalle: "Fila 0 de la tabla del banco, igual al alta" },
            { campo: "Cuenta", valor: [cuentas.bancos, cuentas.obligacion].join(", "), origen: "parametro", detalle: "Bancos contra la obligación financiera. Supuesto sin validar por un contador" },
          ], [], { evento: "desembolso" });
          que = `Cruzado con el abono del ${m.fecha}: nota propuesta`;
        } else if (mesesConExtracto.has(desembolso.fecha.slice(0, 7)) && !cubierto(desembolso.fecha)) {
          que = `Esperando el abono: el extracto cargado llega hasta el ${ultimoMovimiento}`;
        } else if (mesesConExtracto.has(desembolso.fecha.slice(0, 7)) && nuevoCerca(desembolso.fecha)) {
          excepcion(fuente, MOTIVO, `${MOTIVO}:${credito.numero}:desembolso:sin_abono`, desembolso.fecha.slice(0, 7),
            { credito: credito.numero, fecha: desembolso.fecha, valor: formatoPesos(credito.valor), razon: `El extracto de ${sede.nombre} de ${mesEnPalabras(desembolso.fecha.slice(0, 7))} no trae el abono del desembolso (${formatoPesos(credito.valor)}, a ${ventana} días o menos del ${desembolso.fecha})` },
            "Revise si el desembolso llegó a otra cuenta o en otra fecha. Si llegó a otra sede, corrija la sede en el alta del crédito; después procese otra vez.");
          que = "Por revisar: el extracto no trae el abono";
        } else if (mesesConExtracto.has(desembolso.fecha.slice(0, 7))) {
          que = "El extracto no trae el abono";
        } else que = sinExtracto(desembolso.fecha);
      }
      filas.push({ Cuota: "Desembolso", Fecha: desembolso.fecha, Capital: "", "Interés": "", "Cobró el banco": "", "Cuota recalculada": "", Diferencia: "", Saldo: formatoPesos(desembolso.saldo), "Qué pasó": que });
    }

    // --- Cada cuota hasta el corte -------------------------------------------------------------
    let anterior = desembolso.saldo;
    let delMes: { fila: FilaDelBanco; esperado: Centavos; diferencia: Centavos } | null = null;
    for (const fila of cuotas) {
      if (fila.fecha > corte) break;
      // Lo que daría la cuota sobre el saldo anterior del banco (sin arrastrar el redondeo de las anteriores).
      const interesEsperado = interesSobre(anterior, credito.tasa_mensual, regla);
      const capitalEsperado = fila.cuota === credito.plazo ? anterior : restar(fija, interesEsperado);
      const esperado = sumar(capitalEsperado, interesEsperado);
      const cobrado = sumar(fila.capital, fila.interes);
      const [dValor, dInteres, dCapital] = [restar(cobrado, esperado), restar(fila.interes, interesEsperado), restar(fila.capital, capitalEsperado)];
      const distinta = [dValor, dInteres, dCapital].some((d) => magnitud(d) > TOLERANCIA);
      const comoSeCalcula = `Cuota fija con el ${tasaEnTexto} mes vencido a ${credito.plazo} cuotas sobre ${formatoPesos(credito.valor)}: P·i·(1+i)^n / ((1+i)^n − 1) = ${formatoPesos(fija)}. Cuota ${fila.cuota}: interés = saldo anterior ${formatoPesos(anterior)} × ${tasaEnTexto} = ${formatoPesos(interesEsperado)}; capital = ${fila.cuota === credito.plazo ? "el saldo anterior (la última cierra el saldo)" : "cuota − interés"} = ${formatoPesos(capitalEsperado)}. El banco cobró capital ${formatoPesos(fila.capital)} e interés ${formatoPesos(fila.interes)} = ${formatoPesos(cobrado)}. Redondeo de Parámetros; tolerancia de $ 1.`;
      const diferenciaEnTexto = `El banco cobró ${formatoPesos(cobrado)} y la cuota recalculada es ${formatoPesos(esperado)}: ${formatoPesos(magnitud(dValor))} ${dValor >= 0n ? "de más" : "de menos"} (interés ${formatoPesos(dInteres)}, capital ${formatoPesos(dCapital)}).`;
      const llave = `credito:${credito.numero}:cuota:${fila.cuota}`;
      const avisarCobro = (): void => {
        if (!distinta) return;
        excepcion(fuente, MOTIVO, `${MOTIVO}:${credito.numero}:cuota:${fila.cuota}:cobro`, fila.fecha.slice(0, 7),
          { credito: credito.numero, cuota: String(fila.cuota), fecha: fila.fecha, cobrado: formatoPesos(cobrado), recalculada: formatoPesos(esperado), diferencia: formatoPesos(dValor), diferencia_interes: formatoPesos(dInteres), diferencia_capital: formatoPesos(dCapital), como_se_calcula: comoSeCalcula, razon: `El banco cobró distinto en la cuota ${fila.cuota}. ${diferenciaEnTexto}` },
          "Reclame la diferencia al banco con la tabla y el extracto a la mano. La nota de la cuota va con lo que cobró el banco, que es lo que salió de la cuenta; si el banco la devuelve, llega en el extracto.");
      };
      // La diferencia se avisa al cargar la tabla o al proponer la cuota; no cada vez que se procesa otro extracto.
      if (pendiente) avisarCobro();
      let que = yaEsta(llave) ?? bloqueo(fila.fecha);
      if (que === null) {
        const m = lineaDe(fila.fecha, centavos(-cobrado));
        if (m) {
          proponer(llave, fila.fecha, m, [
            linea(cuentas.obligacion, `Crédito ${credito.numero}, cuota ${fila.cuota}: capital`, fila.capital, CERO, "Cuenta del parámetro cuenta.credito_bancario: baja lo que se le debe al banco"),
            linea(cuentas.intereses, `Crédito ${credito.numero}, cuota ${fila.cuota}: intereses`, fila.interes, CERO, "Cuenta del parámetro cuenta.intereses_financieros: gasto financiero"),
            linea(cuentas.bancos, `Crédito ${credito.numero}, cuota ${fila.cuota}`, CERO, cobrado, "Cuenta del parámetro cuenta.bancos: lo que debitó el banco"),
          ], `Crédito ${credito.numero}, cuota ${fila.cuota} de ${credito.plazo}`, [
            { campo: "Capital", valor: formatoPesos(fila.capital), origen: "fuente", detalle: "De la tabla del banco" },
            { campo: "Intereses", valor: formatoPesos(fila.interes), origen: "fuente", detalle: "De la tabla del banco: lo que cobró" },
            { campo: "Cuota recalculada", valor: formatoPesos(esperado), origen: "calculo", detalle: comoSeCalcula },
            { campo: "Saldo", valor: formatoPesos(fila.saldo), origen: "fuente", detalle: "Lo que queda debiendo después de esta cuota, según el banco" },
            { campo: "Cuenta", valor: [cuentas.obligacion, cuentas.intereses, cuentas.bancos].join(", "), origen: "parametro", detalle: "Capital a la obligación financiera e intereses al gasto financiero, contra bancos. Supuesto sin validar por un contador" },
          ], distinta ? [`${diferenciaEnTexto} La nota va con lo que cobró el banco; la diferencia queda en «Necesita atención» para reclamarla.`] : [], { evento: "cuota", cuota: String(fila.cuota) });
          avisarCobro();
          que = `Cruzada con el débito del ${m.fecha}: nota propuesta`;
        } else if (mesesConExtracto.has(fila.fecha.slice(0, 7)) && !cubierto(fila.fecha)) {
          que = `Esperando el débito: el extracto cargado llega hasta el ${ultimoMovimiento}`;
        } else if (mesesConExtracto.has(fila.fecha.slice(0, 7)) && nuevoCerca(fila.fecha)) {
          excepcion(fuente, MOTIVO, `${MOTIVO}:${credito.numero}:cuota:${fila.cuota}:sin_debito`, fila.fecha.slice(0, 7),
            { credito: credito.numero, cuota: String(fila.cuota), fecha: fila.fecha, cobrado: formatoPesos(cobrado), razon: `El extracto de ${sede.nombre} de ${mesEnPalabras(fila.fecha.slice(0, 7))} no trae el débito de la cuota ${fila.cuota} (${formatoPesos(cobrado)}, a ${ventana} días o menos del ${fila.fecha})` },
            "Revise si el banco debitó la cuota de otra cuenta, en otra fecha o por otro valor. Si la debitó distinto a su tabla, pida la tabla corregida; después procese otra vez.");
          que = "Por revisar: el extracto no trae el débito";
        } else if (mesesConExtracto.has(fila.fecha.slice(0, 7))) {
          que = "El extracto no trae el débito";
        } else que = sinExtracto(fila.fecha);
      }
      if (distinta && !que.startsWith("Por revisar")) que = `${que}. El banco cobró distinto: por revisar`;
      filas.push({
        Cuota: String(fila.cuota), Fecha: fila.fecha, Capital: formatoPesos(fila.capital), "Interés": formatoPesos(fila.interes), "Cobró el banco": formatoPesos(cobrado),
        "Cuota recalculada": formatoPesos(esperado), Diferencia: formatoPesos(dValor), Saldo: formatoPesos(fila.saldo), "Qué pasó": que,
      });
      if (fila.fecha.slice(0, 7) <= periodoDelCorte) delMes = { fila, esperado, diferencia: dValor };
      anterior = fila.saldo;
    }

    const delMesEnTexto = delMes
      ? ` Saldo después de la cuota ${delMes.fila.cuota} (${delMes.fila.fecha}): ${formatoPesos(delMes.fila.saldo)}. Cuota de ${mesEnPalabras(delMes.fila.fecha.slice(0, 7))}: capital ${formatoPesos(delMes.fila.capital)} e intereses ${formatoPesos(delMes.fila.interes)}; el banco cobró ${formatoPesos(sumar(delMes.fila.capital, delMes.fila.interes))} y la cuota recalculada es ${formatoPesos(delMes.esperado)}: diferencia de ${formatoPesos(delMes.diferencia)}.`
      : ` Saldo: ${formatoPesos(credito.valor)}, sin cuotas todavía.`;
    resultado.reportes.push({
      sede_id: null, periodo: periodoDelCorte, titulo: "Créditos",
      nota: `Crédito ${credito.numero} con ${banco}: ${formatoPesos(credito.valor)} desembolsados el ${credito.desembolso} en la cuenta de ${sede.nombre}, ${credito.plazo} cuotas al ${tasaEnTexto} mes vencido; cuota fija recalculada (sistema francés) de ${formatoPesos(fija)}.${delMesEnTexto} Cuentas de ejemplo, en Parámetros.`,
      filas,
    });
  }
  return resultado;
}
