// Motor de nómina. Función pura: sin red, sin reloj y sin base.
// AVISO: cálculo sin validar por un contador. Ningún valor legal está escrito aquí: todos salen de `parametros`,
// con la vigencia que rige en la fecha (el fin del mes para el sueldo, los aportes y las provisiones; la fecha de
// cada novedad para sus recargos y para el divisor de horas).
// Alcance (docs/prd.md, «Límites declarados»): salario, auxilio de transporte, horas extra, recargos, aportes y
// provisiones, para contratos a término indefinido y fijo con salario ordinario, en periodo mensual de treinta días.
// No cubre incapacidades, licencias, liquidación definitiva, salario integral, aprendices ni transmisión a la DIAN.
//
// Fuentes por sede y por mes: empleados (salario, cargo) y novedades (horas extra, recargos, dominicales y días no
// trabajados). De cada tipo rige el archivo cargado más recientemente: un archivo corregido reemplaza al anterior.
//   · Devengado: sueldo proporcional a los días, auxilio de transporte si aplica, y extras y recargos sobre el valor
//     de la hora (salario ÷ divisor de horas del mes).
//   · Deducciones del empleado: salud y pensión sobre la base de cotización, que no incluye el auxilio.
//   · Aportes del empleador y provisiones. Cesantías y prima incluyen el auxilio en su base.
//   · Propone un comprobante contable por sede: gastos de personal por concepto al débito; salarios por pagar,
//     aportes por pagar y provisiones al crédito. Llave de origen: sede, periodo y tipo de liquidación.
//   · Deja el desprendible de cada empleado como reporte, con la cuenta hecha a la vista.
// Cada valor se redondea una sola vez, al final de su cuenta, con la regla de `redondeo.*`.
import { CERO, centavos, dePesos, formatoPesos, redondear, restar, sumar, tasa, type Centavos, type ReglaRedondeo, type Tasa } from "../../nucleo/dinero";
import { humanizar } from "../../nucleo/palabras";
import { claseDeHora, comoDecimal, diaDe, NOMBRE_DE_TARIFA, PARTES_DE_LA_EXTRA_DOMINICAL, sumaDeTarifas, TIPOS_DE_HORA } from "./extras";
import { decimalDe, nombreDeParametro, porCiento } from "../../nucleo/parametros";
import { esFecha, finDeMes, lectorDeParametros, leerCsv, leerEntero, leerRedondeo, leerTarifa, ParametroFaltante, parametroVigente } from "../lectura";
import { COLUMNAS_DE_LA_PLANILLA, leerPlanilla, PLANILLA_PILA } from "./pila";
import { guardarPersona, liquidarPrestacion, mesesDeLosDocumentos, prestacionesQueTocan, propuestaDePrestacion, type PersonaDelMes } from "./prestaciones";
import type { CampoExplicado, EntradaMotor, ExcepcionPropuesta, FilaReporte, FuenteEntrada, LineaPropuesta, ResultadoMotor } from "../tipos";

export const AVISO_DE_NOMINA = "Cálculo sin validar por un contador";
const NO_CUBRE = "No cubre incapacidades, licencias, liquidación definitiva, salario integral, aprendices ni transmisión a la DIAN";
const DIAS_DEL_MES = 30n; // mes comercial de treinta días

const COLUMNAS_DE_EMPLEADOS = ["identificacion", "nombre", "cargo", "tipo_contrato", "salario", "fecha_ingreso"] as const;
const COLUMNAS_DE_NOVEDADES = ["identificacion", "fecha", "tipo", "cantidad"] as const;
const CONTRATOS = ["indefinido", "fijo"];

// Los tipos de hora (horas extra y recargos) y cómo se liquidan según el día: motores/nomina/extras.ts (R37).
const ES_DE_HORAS: ReadonlySet<string> = new Set(TIPOS_DE_HORA);
const DIA_NO_TRABAJADO = "dia_no_trabajado";

interface Empleado {
  identificacion: string;
  nombre: string;
  cargo: string;
  salario: Centavos;
  ingreso: string;
}

interface Novedad {
  identificacion: string;
  fecha: string;
  tipo: string;
  centesimas: bigint; // horas o días, en centésimas
}

const cantidadEscrita = (centesimas: bigint): string => decimalDe(centesimas, 100n);

function centesimasDe(texto: string): bigint | null {
  const partes = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(texto.trim());
  if (!partes) return null;
  return BigInt(partes[1] ?? "0") * 100n + BigInt((partes[2] ?? "").padEnd(2, "0") || "0");
}

export function procesarNomina(entrada: EntradaMotor): ResultadoMotor {
  const resultado: ResultadoMotor = { propuestas: [], excepciones: [], reportes: [] };
  const reportes = resultado.reportes ?? [];
  const yaPropuestas = new Set(entrada.existentes.filter((d) => d.estado !== "descartado").map((d) => d.llave_origen));
  const llaves = new Set<string>();

  const excepcion = (fuente: FuenteEntrada, motivo: string, sufijo: string, detalle: Record<string, string>, siguiente_accion: string): void => {
    const nueva: ExcepcionPropuesta = { motivo, sede_id: fuente.sede_id, modulo: "nomina", periodo: fuente.periodo, fuente_id: fuente.id, detalle, siguiente_accion, llave: `${motivo}:${fuente.id}${sufijo}` };
    if (llaves.has(nueva.llave)) return;
    llaves.add(nueva.llave);
    resultado.excepciones.push(nueva);
  };
  const ilegible = (fuente: FuenteEntrada, razon: string): void =>
    excepcion(fuente, "fuente_ilegible", "", { archivo: fuente.nombre, razon }, fuente.tipo === "novedades"
      ? "Cargue de nuevo el archivo de novedades con las columnas identificacion, fecha, tipo y cantidad; este no se pudo leer."
      : "Cargue de nuevo el archivo de empleados con las columnas identificacion, nombre, cargo, tipo_contrato, salario y fecha_ingreso; este no se pudo leer.");

  // Lo que ya se procesó antes y lo pendiente, en el orden en que se cargó: el más reciente de cada tipo es el que rige.
  const todas = [...(entrada.contexto ?? []), ...entrada.fuentes]
    .map((fuente, orden) => ({ fuente, orden }))
    .sort((a, b) => (a.fuente.cargada_en ?? "").localeCompare(b.fuente.cargada_en ?? "") || a.orden - b.orden)
    .map(({ fuente }) => fuente);

  const grupos = [...new Set(entrada.fuentes.map((f) => `${f.sede_id ?? ""}|${f.periodo}`))];
  for (const grupo of grupos) {
    const [sedeId = "", periodo = ""] = grupo.split("|");
    const pendientes = entrada.fuentes.filter((f) => (f.sede_id ?? "") === sedeId && f.periodo === periodo);
    const sede = entrada.sedes.find((s) => s.id === sedeId);
    if (!sede) {
      for (const fuente of pendientes) ilegible(fuente, "El archivo no está asociado a una sede conocida, y la nómina se liquida por sede");
      continue;
    }
    for (const fuente of pendientes) {
      // R39: la planilla PILA no propone nada; solo se revisa que se pueda leer. El cruce sale en «Seguridad social».
      if (fuente.tipo === PLANILLA_PILA) {
        const leida = leerPlanilla(fuente.contenido, fuente.periodo);
        if (!leida.ok) {
          excepcion(fuente, "fuente_ilegible", "", { archivo: fuente.nombre, razon: leida.renglon === null || leida.motivo.startsWith("La fila") ? leida.motivo : `Renglón ${String(leida.renglon)}: ${leida.motivo}` },
            `Corrija la planilla (CSV con las columnas ${COLUMNAS_DE_LA_PLANILLA.join(", ")}) o pídasela otra vez al operador de PILA, y cárguela de nuevo en Nómina, «Seguridad social».`);
        }
        continue;
      }
      if (fuente.tipo !== "empleados" && fuente.tipo !== "novedades") ilegible(fuente, `Nómina recibe el archivo de empleados, el de novedades y la planilla PILA; este es de tipo «${fuente.tipo}»`);
    }
    const delGrupo = todas.filter((f) => (f.sede_id ?? "") === sedeId && f.periodo === periodo);
    const archivoDeEmpleados = delGrupo.filter((f) => f.tipo === "empleados").at(-1);
    const archivoDeNovedades = delGrupo.filter((f) => f.tipo === "novedades").at(-1);
    if (!archivoDeEmpleados) {
      if (archivoDeNovedades) {
        excepcion(archivoDeNovedades, "empleado_sin_parametros", ":sin-empleados", { sede: sede.nombre, archivo: archivoDeNovedades.nombre, razon: "La sede cargó novedades y no ha cargado el archivo de empleados de ese mes: sin salarios no hay con qué liquidar" },
          "Cargue el archivo de empleados de la sede (identificación, nombre, cargo, tipo de contrato, salario y fecha de ingreso) y procese otra vez.");
      }
      continue;
    }
    const csvDeEmpleados = leerCsv(archivoDeEmpleados.contenido, COLUMNAS_DE_EMPLEADOS);
    if (!csvDeEmpleados.legible) {
      ilegible(archivoDeEmpleados, csvDeEmpleados.motivo);
      continue;
    }
    const csvDeNovedades = archivoDeNovedades ? leerCsv(archivoDeNovedades.contenido, COLUMNAS_DE_NOVEDADES) : { legible: true as const, filas: [] };
    if (!csvDeNovedades.legible) {
      if (archivoDeNovedades) ilegible(archivoDeNovedades, csvDeNovedades.motivo);
      continue;
    }

    const fecha = finDeMes(periodo);
    const llave = `nomina:${sede.centro_costo_wo}:${periodo}:mensual`;
    const yaPropuesta = yaPropuestas.has(llave);

    // --- Empleados: quién se puede liquidar ----------------------------------------------------------
    const empleados: Empleado[] = [];
    for (const [k, fila] of csvDeEmpleados.filas.entries()) {
      const identificacion = fila["identificacion"] ?? "";
      const nombre = fila["nombre"] ?? "";
      const quien = identificacion === "" ? `Fila ${k + 2}` : nombre === "" ? identificacion : `${nombre} (${identificacion})`;
      const contrato = (fila["tipo_contrato"] ?? "").toLowerCase();
      const salario = /^\d+$/.test(fila["salario"] ?? "") ? dePesos(BigInt(fila["salario"] ?? "0")) : null;
      const ingreso = fila["fecha_ingreso"] ?? "";
      const razon = identificacion === "" ? "La fila no trae la identificación del empleado"
        : empleados.some((e) => e.identificacion === identificacion) ? "El empleado aparece dos veces en el archivo"
        : salario === null || salario === CERO ? `El salario no es un valor en pesos enteros: «${fila["salario"] ?? ""}»`
        : !CONTRATOS.includes(contrato) ? `El tipo de contrato «${fila["tipo_contrato"] ?? ""}» está fuera del alcance: solo se liquidan contratos a término indefinido y fijo con salario ordinario`
        : ingreso !== "" && !esFecha(ingreso) ? `La fecha de ingreso no es AAAA-MM-DD: «${ingreso}»`
        : ingreso > fecha ? `Ingresa el ${ingreso}, después del mes que se liquida`
        : "";
      if (razon !== "" || salario === null) {
        excepcion(archivoDeEmpleados, "empleado_sin_parametros", `:${identificacion === "" ? `fila${k + 2}` : identificacion}`, { empleado: quien, sede: sede.nombre, archivo: archivoDeEmpleados.nombre, razon, efecto: "Ese empleado no entra en la liquidación de la sede" },
          "Corrija el dato del empleado en el archivo de empleados y cárguelo de nuevo; después descarte el comprobante de la sede, si ya está por revisar, y procese otra vez.");
        continue;
      }
      empleados.push({ identificacion, nombre, cargo: fila["cargo"] ?? "", salario, ingreso });
    }

    // --- Novedades: las completas entran; las incompletas quedan por fuera y se dicen ------------------
    const novedades: Novedad[] = [];
    const porFuera = new Map<string, number>(); // por empleado, cuántas novedades quedaron por fuera
    for (const [k, fila] of csvDeNovedades.filas.entries()) {
      if (!archivoDeNovedades) break;
      const identificacion = fila["identificacion"] ?? "";
      const empleado = empleados.find((e) => e.identificacion === identificacion);
      const tipo = fila["tipo"] ?? "";
      const centesimas = centesimasDe(fila["cantidad"] ?? "");
      const fechaDeNovedad = fila["fecha"] ?? "";
      if (!empleado) {
        if (csvDeEmpleados.filas.some((f) => (f["identificacion"] ?? "") === identificacion && identificacion !== "")) continue; // su empleado ya tiene su propia excepción
        excepcion(archivoDeNovedades, "empleado_sin_parametros", `:fila${k + 2}`, { empleado: identificacion === "" ? `Fila ${k + 2}, sin identificación` : identificacion, sede: sede.nombre, archivo: archivoDeNovedades.nombre, razon: "La novedad nombra a alguien que no está en el archivo de empleados de la sede: no hay salario con qué liquidarla" },
          "Agregue al empleado en el archivo de empleados de la sede, o corrija la identificación en el archivo de novedades, y cargue el archivo corregido; después procese otra vez.");
        continue;
      }
      const esDeHoras = ES_DE_HORAS.has(tipo);
      const razon = fechaDeNovedad === "" ? "La novedad no trae fecha: sin fecha no se sabe qué recargo regía ni a qué mes pertenece"
        : !esFecha(fechaDeNovedad) ? `La fecha no es AAAA-MM-DD: «${fechaDeNovedad}»`
        : !fechaDeNovedad.startsWith(periodo) ? `La fecha ${fechaDeNovedad} no es del mes que se liquida (${periodo})`
        : !esDeHoras && tipo !== DIA_NO_TRABAJADO ? `El tipo «${tipo}» no es uno de los que se liquidan: ${[...TIPOS_DE_HORA, DIA_NO_TRABAJADO].join(", ")}`
        : centesimas === null || centesimas === 0n ? `La cantidad no es un número mayor que cero: «${fila["cantidad"] ?? ""}»`
        : "";
      if (razon !== "" || centesimas === null) {
        porFuera.set(identificacion, (porFuera.get(identificacion) ?? 0) + 1);
        excepcion(archivoDeNovedades, "novedad_incompleta", `:fila${k + 2}`,
          { empleado: `${empleado.nombre} (${empleado.identificacion})`, novedad: esDeHoras || tipo === DIA_NO_TRABAJADO ? humanizar(tipo) : tipo === "" ? "Sin tipo" : tipo, cantidad: fila["cantidad"] ?? "", fecha: fechaDeNovedad === "" ? "Sin fecha" : fechaDeNovedad, sede: sede.nombre, archivo: archivoDeNovedades.nombre, fila: String(k + 2), razon, efecto: "La novedad quedó por fuera de la liquidación; el resto de la nómina de la sede sí se liquidó" },
          "Complete el dato y cargue de nuevo el archivo de novedades de la sede (el más reciente reemplaza al anterior). Si el comprobante de la sede ya está por revisar, descártelo para que se liquide con la novedad. Después oprima «procesar otra vez». Si la novedad no procede, descártela con su motivo.");
        continue;
      }
      novedades.push({ identificacion, fecha: fechaDeNovedad, tipo, centesimas });
    }

    if (yaPropuesta || empleados.length === 0) continue;

    // --- Liquidación -----------------------------------------------------------------------------------
    try {
      // Cada parámetro que se usa queda anotado, con su valor, su vigencia y su norma, para mostrarlo.
      const usados = new Map<string, { clave: string; valor: string; unidad: string; desde: string; norma: string }>();
      const lector = (en: string) => {
        const leer = lectorDeParametros(entrada.parametros, en);
        return (clave: string): string => {
          const valor = leer(clave);
          const fila = parametroVigente(entrada.parametros, en, clave);
          if (!clave.startsWith("cuenta.") && !clave.startsWith("redondeo.")) usados.set(clave, { clave, valor, unidad: fila?.unidad ?? "", desde: fila?.vigente_desde.slice(0, 10) ?? "", norma: fila?.fuente ?? "" });
          return valor;
        };
      };
      const leer = lector(fecha);
      const norma = (clave: string): string => {
        const texto = usados.get(clave)?.norma ?? "";
        return texto === "" ? clave : texto.replace(/\.\s*$/, "");
      };
      const tarifaDe = (clave: string): Tasa => tasa(leerTarifa(leer, clave));
      const redondeo: ReglaRedondeo = leerRedondeo(leer);
      const porTasa = (base: Centavos, t: Tasa): Centavos => redondear(base * t.numerador, t.denominador, redondeo);

      const minimo = dePesos(leerEntero(leer, "nomina.salario_minimo"));
      const auxilioDelMes = dePesos(leerEntero(leer, "nomina.auxilio_transporte"));
      const tope = leerEntero(leer, "nomina.auxilio_transporte.tope");
      const saludEmpleado = tarifaDe("nomina.salud_empleado");
      const pensionEmpleado = tarifaDe("nomina.pension_empleado");
      const pensionEmpleador = tarifaDe("nomina.pension_empleador");
      const exoneracion = leer("nomina.exoneracion_salud_sena_icbf");
      if (exoneracion !== "si" && exoneracion !== "no") throw new ParametroFaltante("nomina.exoneracion_salud_sena_icbf", `«${exoneracion}» no es «si» ni «no»`);
      const exonerado = exoneracion === "si";
      // R39: la exoneración es para quien devenga menos del tope (Estatuto Tributario, art. 114-1: diez salarios mínimos).
      const topeDeExoneracion = exonerado ? centavos(minimo * leerEntero(leer, "nomina.exoneracion.tope_salarios_minimos")) : CERO;
      // Sin la exoneración hacen falta las tarifas del empleador: salen de parámetros, o no se liquida. Se leen la primera
      // vez que alguien las paga.
      let sinExoneracion: { salud: Tasa; sena: Tasa; icbf: Tasa } | null = null;
      const tarifasSinExoneracion = () => (sinExoneracion ??= { salud: tarifaDe("nomina.salud_empleador"), sena: tarifaDe("nomina.sena"), icbf: tarifaDe("nomina.icbf") });
      const riesgos = tarifaDe("nomina.riesgos_laborales");
      const caja = tarifaDe("nomina.caja_compensacion");
      const cesantias = tarifaDe("nomina.cesantias");
      const intereses = tarifaDe("nomina.intereses_cesantias");
      const prima = tarifaDe("nomina.prima_servicios");
      const vacaciones = tarifaDe("nomina.vacaciones");
      const tercero = leer("tercero.empresa");
      const pc = (clave: string): string => porCiento(usados.get(clave)?.valor ?? "0");

      const cuenta = (clave: string): string => leer(`cuenta.nomina.${clave}`);
      const cuentas = {
        sueldos: cuenta("sueldos"), extras: cuenta("extras_y_recargos"), auxilio: cuenta("auxilio_transporte"), pension: cuenta("pension"), riesgos: cuenta("riesgos_laborales"), caja: cuenta("caja"),
        cesantias: cuenta("cesantias"), intereses: cuenta("intereses_cesantias"), prima: cuenta("prima"), vacaciones: cuenta("vacaciones"),
        porPagar: cuenta("salarios_por_pagar"), saludPorPagar: cuenta("salud_por_pagar"), pensionPorPagar: cuenta("pension_por_pagar"), riesgosPorPagar: cuenta("riesgos_por_pagar"), cajaPorPagar: cuenta("caja_por_pagar"),
        provCesantias: cuenta("provision_cesantias"), provIntereses: cuenta("provision_intereses"), provPrima: cuenta("provision_prima"), provVacaciones: cuenta("provision_vacaciones"),
      };

      // Totales de la sede, por concepto.
      const total = { sueldo: CERO, extras: CERO, auxilio: CERO, salud: CERO, pension: CERO, neto: CERO, pensionEmpleador: CERO, saludEmpleador: CERO, sena: CERO, icbf: CERO, riesgos: CERO, caja: CERO, cesantias: CERO, intereses: CERO, prima: CERO, vacaciones: CERO };
      const filas: FilaReporte[] = [];
      const personasDelMes: PersonaDelMes[] = []; // R38: lo de cada persona, para liquidar las prestaciones contra lo provisionado
      const sinLiquidar: string[] = [];
      const aniosSinCalendario = new Set<string>(); // R37: años de las novedades de horas sin calendario de festivos

      for (const empleado of empleados) {
        const quien = `${empleado.nombre} (${empleado.identificacion})`;
        if (empleado.salario < minimo) {
          sinLiquidar.push(quien);
          excepcion(archivoDeEmpleados, "empleado_sin_parametros", `:${empleado.identificacion}`, { empleado: quien, sede: sede.nombre, archivo: archivoDeEmpleados.nombre, razon: `El salario ${formatoPesos(empleado.salario)} es menor que el salario mínimo vigente (${formatoPesos(minimo)}): el tiempo parcial está fuera del alcance`, efecto: "Ese empleado no entra en la liquidación de la sede" },
            "Corrija el salario en el archivo de empleados y cárguelo de nuevo; después descarte el comprobante de la sede, si ya está por revisar, y procese otra vez.");
          continue;
        }
        const suyas = novedades.filter((n) => n.identificacion === empleado.identificacion);

        // Días: treinta, menos los no trabajados, y desde el día de ingreso si entró este mes.
        const noTrabajados = suyas.filter((n) => n.tipo === DIA_NO_TRABAJADO).reduce((s, n) => s + n.centesimas, 0n);
        const diaDeIngreso = empleado.ingreso.startsWith(periodo) ? BigInt(Math.min(Number(empleado.ingreso.slice(8, 10)), 30)) : 1n;
        const disponibles = (DIAS_DEL_MES - (diaDeIngreso - 1n)) * 100n;
        const dias = noTrabajados >= disponibles ? 0n : disponibles - noTrabajados; // en centésimas de día
        const sueldo = redondear(empleado.salario * dias, DIAS_DEL_MES * 100n, redondeo);
        const pasos: string[] = [
          `Sueldo: ${formatoPesos(empleado.salario)} × ${cantidadEscrita(dias)} ÷ 30 días = ${formatoPesos(sueldo)}${noTrabajados > 0n ? ` (${cantidadEscrita(noTrabajados)} ${noTrabajados === 100n ? "día no trabajado" : "días no trabajados"})` : ""}${diaDeIngreso > 1n ? ` (ingresó el ${empleado.ingreso})` : ""}.`,
        ];

        // Auxilio de transporte: para quien gana hasta el tope, en salarios mínimos.
        const conAuxilio = empleado.salario <= centavos(minimo * tope);
        const auxilio = conAuxilio ? redondear(auxilioDelMes * dias, DIAS_DEL_MES * 100n, redondeo) : CERO;
        pasos.push(conAuxilio
          ? `Auxilio de transporte: ${formatoPesos(auxilioDelMes)} × ${cantidadEscrita(dias)} ÷ 30 días = ${formatoPesos(auxilio)}; aplica porque gana hasta ${tope.toString()} salarios mínimos de ${formatoPesos(minimo)} (${norma("nomina.auxilio_transporte")}; ${norma("nomina.salario_minimo")}).`
          : `Auxilio de transporte: no aplica, porque gana más de ${tope.toString()} salarios mínimos (${formatoPesos(centavos(minimo * tope))}; ${norma("nomina.auxilio_transporte")}).`);

        // Extras y recargos: horas × salario × factor ÷ divisor, con la tarifa y el divisor que regían en la fecha. R37: el
        // tipo de hora sale del tipo de la novedad y del día (domingo o festivo, del calendario que regía en la fecha).
        const porConcepto = new Map<string, { orden: number; una: string; varias: string; soloRecargo: boolean; parametros: string[]; tarifas: string[]; divisor: bigint; centesimas: bigint; normaDelDivisor: string; fecha: string; inicioNocturna: string; normaNocturna: string }>();
        for (const novedad of suyas) {
          if (!ES_DE_HORAS.has(novedad.tipo)) continue;
          const leerEnLaFecha = lector(novedad.fecha);
          const dia = diaDe(novedad.fecha, parametroVigente(entrada.parametros, novedad.fecha, "nomina.festivos")?.valor);
          if (dia.sinCalendario) aniosSinCalendario.add(novedad.fecha.slice(0, 4));
          const clase = claseDeHora(novedad.tipo, dia);
          const tarifas = clase.parametros.map((clave) => leerTarifa(leerEnLaFecha, clave));
          const divisor = leerEntero(leerEnLaFecha, "nomina.divisor_horas_mes");
          if (divisor <= 0n) throw new ParametroFaltante("nomina.divisor_horas_mes", "el divisor debe ser mayor que cero");
          // La hora de inicio de la jornada nocturna se cita, no se calcula: la jornada la dice la sede.
          const nocturna = clase.nocturna ? parametroVigente(entrada.parametros, novedad.fecha, "nomina.inicio_jornada_nocturna") : undefined;
          if (nocturna) leerEnLaFecha("nomina.inicio_jornada_nocturna");
          const clave = `${novedad.tipo}|${clase.una}|${tarifas.join("+")}|${divisor.toString()}|${nocturna?.valor ?? ""}`;
          const previo = porConcepto.get(clave);
          porConcepto.set(clave, {
            orden: TIPOS_DE_HORA.indexOf(novedad.tipo as (typeof TIPOS_DE_HORA)[number]), una: clase.una, varias: clase.varias, soloRecargo: clase.soloRecargo, parametros: clase.parametros, tarifas, divisor,
            centesimas: (previo?.centesimas ?? 0n) + novedad.centesimas, normaDelDivisor: norma("nomina.divisor_horas_mes"), fecha: previo?.fecha ?? novedad.fecha,
            inicioNocturna: nocturna?.valor ?? "", normaNocturna: nocturna ? norma("nomina.inicio_jornada_nocturna") : "",
          });
        }
        // De qué está hecho el porcentaje: «75 % de la extra nocturna más 90 % del recargo dominical o festivo».
        const deQue = (parametros: readonly string[], fecha: string): string => {
          const partes = parametros.length > 1 ? parametros : PARTES_DE_LA_EXTRA_DOMINICAL[parametros[0] ?? ""] ?? [];
          const textos = partes.map((clave) => {
            const fila = parametroVigente(entrada.parametros, fecha, clave);
            const nombre = NOMBRE_DE_TARIFA[clave] ?? clave;
            return fila ? `${porCiento(fila.valor)} ${nombre.startsWith("el ") ? `del ${nombre.slice(3)}` : `de ${nombre}`}` : "";
          });
          return textos.every((t) => t !== "") && textos.length > 1 ? `${textos.join(" más ")}; ` : "";
        };
        let extras = CERO;
        const conceptos = [...porConcepto.values()].map((c, i) => ({ c, i })).sort((x, y) => x.c.orden - y.c.orden || x.i - y.i).map(({ c }) => c);
        for (const concepto of conceptos) {
          const suma = sumaDeTarifas(concepto.tarifas);
          const factor = concepto.soloRecargo ? suma : { numerador: suma.denominador + suma.numerador, denominador: suma.denominador };
          const valor = redondear(empleado.salario * concepto.centesimas * factor.numerador, concepto.divisor * 100n * factor.denominador, redondeo);
          extras = sumar(extras, valor);
          const porcentaje = `${decimalDe(suma.numerador * 100n, suma.denominador)} %`;
          const normas = [...new Set(concepto.parametros.map((clave) => norma(clave)))].join("; ");
          const deNoche = concepto.inicioNocturna === "" ? "" : `; de noche desde las ${concepto.inicioNocturna}, ${concepto.normaNocturna}`;
          const nombre = concepto.centesimas === 100n ? concepto.una : concepto.varias;
          pasos.push(`${cantidadEscrita(concepto.centesimas)} ${nombre}, ${concepto.soloRecargo ? `${porcentaje}, solo el recargo` : `con el ${porcentaje}`} (${deQue(concepto.parametros, concepto.fecha)}${normas}${deNoche}): ${cantidadEscrita(concepto.centesimas)} × ${formatoPesos(empleado.salario)} × ${comoDecimal(factor)} ÷ ${concepto.divisor.toString()} horas del mes (${concepto.normaDelDivisor}) = ${formatoPesos(valor)}.`);
        }

        const devengado = sumar(sueldo, extras, auxilio);
        const baseDeCotizacion = sumar(sueldo, extras); // sin el auxilio de transporte
        const salud = porTasa(baseDeCotizacion, saludEmpleado);
        const pension = porTasa(baseDeCotizacion, pensionEmpleado);
        const neto = restar(devengado, sumar(salud, pension));
        pasos.push(`Total devengado: ${formatoPesos(sueldo)} + ${formatoPesos(extras)} + ${formatoPesos(auxilio)} = ${formatoPesos(devengado)}.`);
        pasos.push(`Base de cotización (sueldo más extras y recargos, sin el auxilio): ${formatoPesos(baseDeCotizacion)}.`);
        pasos.push(`Salud del empleado: ${pc("nomina.salud_empleado")} de ${formatoPesos(baseDeCotizacion)} = ${formatoPesos(salud)} (${norma("nomina.salud_empleado")}).`);
        pasos.push(`Pensión del empleado: ${pc("nomina.pension_empleado")} de ${formatoPesos(baseDeCotizacion)} = ${formatoPesos(pension)} (${norma("nomina.pension_empleado")}).`);
        pasos.push(`Neto a pagar: ${formatoPesos(devengado)} − ${formatoPesos(salud)} − ${formatoPesos(pension)} = ${formatoPesos(neto)}.`);

        const aportePension = porTasa(baseDeCotizacion, pensionEmpleador);
        const exoneradoAqui = exonerado && baseDeCotizacion < topeDeExoneracion;
        const paga = exoneradoAqui ? null : tarifasSinExoneracion();
        const aporteSalud = paga ? porTasa(baseDeCotizacion, paga.salud) : CERO;
        const aporteSena = paga ? porTasa(baseDeCotizacion, paga.sena) : CERO;
        const aporteIcbf = paga ? porTasa(baseDeCotizacion, paga.icbf) : CERO;
        const aporteRiesgos = porTasa(baseDeCotizacion, riesgos);
        const aporteCaja = porTasa(baseDeCotizacion, caja);
        const aportes = sumar(aportePension, aporteSalud, aporteSena, aporteIcbf, aporteRiesgos, aporteCaja);
        pasos.push(`Aportes del empleador sobre ${formatoPesos(baseDeCotizacion)}: pensión ${pc("nomina.pension_empleador")} = ${formatoPesos(aportePension)} (${norma("nomina.pension_empleador")}); ${exoneradoAqui ? `salud, SENA e ICBF exonerados, porque devenga menos de ${formatoPesos(topeDeExoneracion)} (${norma("nomina.exoneracion_salud_sena_icbf")})` : `${exonerado ? `sin exoneración, porque devenga ${formatoPesos(topeDeExoneracion)} o más (${norma("nomina.exoneracion.tope_salarios_minimos")}): ` : ""}salud ${pc("nomina.salud_empleador")} = ${formatoPesos(aporteSalud)}, SENA ${pc("nomina.sena")} = ${formatoPesos(aporteSena)} e ICBF ${pc("nomina.icbf")} = ${formatoPesos(aporteIcbf)}`}; riesgos laborales ${pc("nomina.riesgos_laborales")} = ${formatoPesos(aporteRiesgos)} (${norma("nomina.riesgos_laborales")}); caja de compensación ${pc("nomina.caja_compensacion")} = ${formatoPesos(aporteCaja)} (${norma("nomina.caja_compensacion")}).`);

        // Provisiones. Cesantías y prima incluyen el auxilio en su base; vacaciones, solo el sueldo.
        const baseDePrestaciones = sumar(baseDeCotizacion, auxilio);
        const provCesantias = porTasa(baseDePrestaciones, cesantias);
        const provPrima = porTasa(baseDePrestaciones, prima);
        // Intereses: la tarifa anual sobre la cesantía del mes. Una sola cuenta, redondeada una vez.
        const provIntereses = redondear(baseDePrestaciones * cesantias.numerador * intereses.numerador, cesantias.denominador * intereses.denominador, redondeo);
        const provVacaciones = porTasa(sueldo, vacaciones);
        const provisiones = sumar(provCesantias, provIntereses, provPrima, provVacaciones);
        pasos.push(`Provisiones: cesantías ${pc("nomina.cesantias")} de ${formatoPesos(baseDePrestaciones)} (con el auxilio) = ${formatoPesos(provCesantias)} (${norma("nomina.cesantias")}); intereses sobre cesantías, ${pc("nomina.intereses_cesantias")} de la cesantía del mes = ${formatoPesos(provIntereses)} (${norma("nomina.intereses_cesantias")}); prima de servicios ${pc("nomina.prima_servicios")} de ${formatoPesos(baseDePrestaciones)} = ${formatoPesos(provPrima)} (${norma("nomina.prima_servicios")}); vacaciones ${pc("nomina.vacaciones")} del sueldo ${formatoPesos(sueldo)} = ${formatoPesos(provVacaciones)} (${norma("nomina.vacaciones")}).`);
        const fuera = porFuera.get(empleado.identificacion) ?? 0;
        if (fuera > 0) pasos.push(`Ojo: ${fuera === 1 ? "1 novedad suya quedó" : `${fuera} novedades suyas quedaron`} por fuera, por incompleta; está en «necesita atención».`);

        personasDelMes.push({ identificacion: empleado.identificacion, nombre: empleado.nombre, ingreso: empleado.ingreso, dias, sueldo, extras, auxilio, provision: { prima: provPrima, cesantias: provCesantias, intereses: provIntereses } });
        total.sueldo = sumar(total.sueldo, sueldo);
        total.extras = sumar(total.extras, extras);
        total.auxilio = sumar(total.auxilio, auxilio);
        total.salud = sumar(total.salud, salud);
        total.pension = sumar(total.pension, pension);
        total.neto = sumar(total.neto, neto);
        total.pensionEmpleador = sumar(total.pensionEmpleador, aportePension);
        total.saludEmpleador = sumar(total.saludEmpleador, aporteSalud);
        total.sena = sumar(total.sena, aporteSena);
        total.icbf = sumar(total.icbf, aporteIcbf);
        total.riesgos = sumar(total.riesgos, aporteRiesgos);
        total.caja = sumar(total.caja, aporteCaja);
        total.cesantias = sumar(total.cesantias, provCesantias);
        total.intereses = sumar(total.intereses, provIntereses);
        total.prima = sumar(total.prima, provPrima);
        total.vacaciones = sumar(total.vacaciones, provVacaciones);

        filas.push({
          empleado: `${quien}${empleado.cargo === "" ? "" : ` · ${empleado.cargo}`}`,
          dias_liquidados: cantidadEscrita(dias),
          sueldo: formatoPesos(sueldo),
          auxilio_de_transporte: formatoPesos(auxilio),
          extras_y_recargos: formatoPesos(extras),
          total_devengado: formatoPesos(devengado),
          salud: formatoPesos(salud),
          pension: formatoPesos(pension),
          neto_a_pagar: formatoPesos(neto),
          aportes_del_empleador: formatoPesos(aportes),
          provisiones: formatoPesos(provisiones),
          la_cuenta: pasos.join(" "),
        });
      }
      if (filas.length === 0) continue;

      // --- El comprobante de la sede ---------------------------------------------------------------------
      const centro = sede.centro_costo_wo;
      const titulo = `Nómina mensual de ${periodo}`;
      const linea = (cuentaDeLinea: string, descripcion: string, debito: Centavos, credito: Centavos, parametro: string): LineaPropuesta => ({
        cuenta: cuentaDeLinea, tercero, centro_costo: centro, descripcion: `${titulo}: ${descripcion}`, debito, credito, explicacion: { origen: "parametro", detalle: `Cuenta del parámetro cuenta.nomina.${parametro}. Supuesto sin validar por un contador` },
      });
      // Las cuentas de salud del empleador, SENA e ICBF, solo si alguien las paga (R39: sin exoneración o desde el tope).
      const pagan = total.saludEmpleador !== CERO || total.sena !== CERO || total.icbf !== CERO;
      const deParafiscales = pagan ? { saludEmpleador: cuenta("salud_empleador"), sena: cuenta("sena"), icbf: cuenta("icbf"), parafiscalesPorPagar: cuenta("parafiscales_por_pagar") } : null;
      const gastos = sumar(total.sueldo, total.extras, total.auxilio, total.pensionEmpleador, total.saludEmpleador, total.sena, total.icbf, total.riesgos, total.caja, total.cesantias, total.intereses, total.prima, total.vacaciones);
      const lineas = [
        linea(cuentas.sueldos, "sueldos", total.sueldo, CERO, "sueldos"),
        linea(cuentas.extras, "horas extra y recargos", total.extras, CERO, "extras_y_recargos"),
        linea(cuentas.auxilio, "auxilio de transporte", total.auxilio, CERO, "auxilio_transporte"),
        linea(cuentas.pension, "aporte del empleador a pensión", total.pensionEmpleador, CERO, "pension"),
        ...(deParafiscales ? [
          linea(deParafiscales.saludEmpleador, "aporte del empleador a salud", total.saludEmpleador, CERO, "salud_empleador"),
          linea(deParafiscales.sena, "aporte al SENA", total.sena, CERO, "sena"),
          linea(deParafiscales.icbf, "aporte al ICBF", total.icbf, CERO, "icbf"),
        ] : []),
        linea(cuentas.riesgos, "aporte a riesgos laborales", total.riesgos, CERO, "riesgos_laborales"),
        linea(cuentas.caja, "aporte a caja de compensación", total.caja, CERO, "caja"),
        linea(cuentas.cesantias, "provisión de cesantías", total.cesantias, CERO, "cesantias"),
        linea(cuentas.intereses, "provisión de intereses sobre cesantías", total.intereses, CERO, "intereses_cesantias"),
        linea(cuentas.prima, "provisión de prima de servicios", total.prima, CERO, "prima"),
        linea(cuentas.vacaciones, "provisión de vacaciones", total.vacaciones, CERO, "vacaciones"),
        linea(cuentas.porPagar, "neto a pagar a los empleados", CERO, total.neto, "salarios_por_pagar"),
        linea(cuentas.saludPorPagar, "salud por pagar, del empleado y del empleador", CERO, sumar(total.salud, total.saludEmpleador), "salud_por_pagar"),
        linea(cuentas.pensionPorPagar, "pensión por pagar, del empleado y del empleador", CERO, sumar(total.pension, total.pensionEmpleador), "pension_por_pagar"),
        linea(cuentas.riesgosPorPagar, "riesgos laborales por pagar", CERO, total.riesgos, "riesgos_por_pagar"),
        linea(cuentas.cajaPorPagar, "caja de compensación por pagar", CERO, total.caja, "caja_por_pagar"),
        ...(deParafiscales ? [linea(deParafiscales.parafiscalesPorPagar, "SENA e ICBF por pagar", CERO, sumar(total.sena, total.icbf), "parafiscales_por_pagar")] : []),
        linea(cuentas.provCesantias, "cesantías por pagar", CERO, total.cesantias, "provision_cesantias"),
        linea(cuentas.provIntereses, "intereses sobre cesantías por pagar", CERO, total.intereses, "provision_intereses"),
        linea(cuentas.provPrima, "prima de servicios por pagar", CERO, total.prima, "provision_prima"),
        linea(cuentas.provVacaciones, "vacaciones por pagar", CERO, total.vacaciones, "provision_vacaciones"),
      ].filter((l) => l.debito !== CERO || l.credito !== CERO);

      const fueraDeLaSede = [...porFuera.values()].reduce((s, n) => s + n, 0);
      const alertas = [
        ...(fueraDeLaSede > 0 ? [`${fueraDeLaSede === 1 ? "1 novedad quedó por fuera" : `${fueraDeLaSede} novedades quedaron por fuera`} de esta liquidación, por incompleta: está en «necesita atención». Si procede, hay que descartar este comprobante y liquidar otra vez con la novedad completa.`] : []),
        ...[...aniosSinCalendario].sort().map((anio) => `No está el calendario de festivos de ${anio} (parámetro nomina.festivos): las horas de ese año se liquidaron reconociendo solo los domingos. Agréguelo en Parámetros con fecha de inicio el 1 de enero de ${anio}, descarte este comprobante y procese otra vez.`),
        ...(sinLiquidar.length > 0 || empleados.length < csvDeEmpleados.filas.length ? ["Algún empleado del archivo no se liquidó: está en «necesita atención»."] : []),
      ];
      const deParametros: CampoExplicado[] = [...usados.values()].filter((u) => u.clave.startsWith("nomina.")).map((u) => ({
        campo: nombreDeParametro(u.clave), valor: u.unidad === "pesos" ? formatoPesos(dePesos(BigInt(u.valor))) : u.unidad === "tasa" ? porCiento(u.valor) : u.valor, origen: "parametro",
        detalle: `Parámetro ${u.clave}, vigente desde el ${u.desde}. ${u.norma}`,
      }));
      resultado.propuestas.push({
        sede_id: sede.id, modulo: "nomina", periodo, fecha, clase: "contable", tipo_documento: "CC", tercero, llave_origen: llave, fuente_id: archivoDeEmpleados.id, regla_id: null, total: gastos, lineas,
        explicacion: {
          campos: [
            { campo: "Aviso", valor: AVISO_DE_NOMINA, origen: "calculo", detalle: `Alcance: contratos a término indefinido y fijo con salario ordinario, en periodo mensual de treinta días. ${NO_CUBRE}.` },
            { campo: "Sede", valor: sede.nombre, origen: "sede", detalle: "La sede de los archivos de empleados y de novedades" },
            { campo: "Centro de costo", valor: centro, origen: "sede", detalle: `Centro de costo de la sede ${sede.nombre}` },
            { campo: "Liquidación", valor: titulo, origen: "fuente", detalle: `Archivos ${archivoDeEmpleados.nombre}${archivoDeNovedades ? ` y ${archivoDeNovedades.nombre}` : ", sin novedades"}` },
            { campo: "Tercero", valor: tercero, origen: "parametro", detalle: "La propia empresa (parámetro tercero.empresa): el comprobante es de toda la sede, no de un empleado" },
            { campo: "Fecha", valor: fecha, origen: "calculo", detalle: "El último día del mes que se liquida" },
            { campo: "Empleados liquidados", valor: String(filas.length), origen: "fuente", detalle: "El desprendible de cada uno, con su cuenta, está en la pestaña «Por revisar» de Nómina" },
            { campo: "Total devengado", valor: formatoPesos(sumar(total.sueldo, total.extras, total.auxilio)), origen: "calculo", detalle: `Sueldos ${formatoPesos(total.sueldo)}, extras y recargos ${formatoPesos(total.extras)} y auxilio de transporte ${formatoPesos(total.auxilio)}` },
            { campo: "Deducciones de los empleados", valor: formatoPesos(sumar(total.salud, total.pension)), origen: "calculo", detalle: `Salud ${formatoPesos(total.salud)} y pensión ${formatoPesos(total.pension)}, sobre la base de cotización, que no incluye el auxilio` },
            { campo: "Neto a pagar", valor: formatoPesos(total.neto), origen: "calculo", detalle: "Total devengado menos las deducciones: lo que sale del banco hacia los empleados" },
            { campo: "Aportes del empleador", valor: formatoPesos(sumar(total.pensionEmpleador, total.saludEmpleador, total.sena, total.icbf, total.riesgos, total.caja)), origen: "calculo", detalle: `Pensión ${formatoPesos(total.pensionEmpleador)}, riesgos laborales ${formatoPesos(total.riesgos)} y caja ${formatoPesos(total.caja)}${!pagan ? "; salud, SENA e ICBF exonerados" : `; ${exonerado ? "sin exoneración desde el tope de diez salarios mínimos: " : ""}salud ${formatoPesos(total.saludEmpleador)}, SENA ${formatoPesos(total.sena)} e ICBF ${formatoPesos(total.icbf)}`}` },
            { campo: "Provisiones", valor: formatoPesos(sumar(total.cesantias, total.intereses, total.prima, total.vacaciones)), origen: "calculo", detalle: `Cesantías ${formatoPesos(total.cesantias)}, intereses ${formatoPesos(total.intereses)}, prima ${formatoPesos(total.prima)} y vacaciones ${formatoPesos(total.vacaciones)}` },
            { campo: "Total", valor: formatoPesos(gastos), origen: "calculo", detalle: "Devengado más aportes del empleador más provisiones: el gasto de personal del mes" },
            { campo: "Quién aprueba", valor: "Dos pasos", origen: "calculo", detalle: "El contador la valida y la dueña la autoriza: es dinero que sale" },
            ...deParametros,
          ],
          alertas,
          datos: { liquidacion: "mensual", periodo, empleados: String(filas.length), neto: total.neto.toString(), personas: JSON.stringify(personasDelMes.map(guardarPersona)) },
        },
      });
      reportes.push({
        sede_id: sede.id, periodo, titulo: "Desprendibles de nómina",
        nota: `${AVISO_DE_NOMINA}. Liquidación mensual de ${periodo}, con los archivos ${archivoDeEmpleados.nombre}${archivoDeNovedades ? ` y ${archivoDeNovedades.nombre}` : ""} y los parámetros vigentes al ${fecha} (los recargos, a la fecha de cada novedad). Cada valor se redondea una vez, al peso. ${NO_CUBRE}.`,
        filas,
      });
    } catch (error) {
      if (!(error instanceof ParametroFaltante)) throw error;
      excepcion(archivoDeEmpleados, "parametro_sin_vigencia", `:${error.clave}`, { parametro: error.clave, razon: error.razon, fecha, sede: sede.nombre, archivo: archivoDeEmpleados.nombre },
        `Agregue en Parámetros el valor de ${error.clave} con fecha de inicio en esa fecha o antes, con su norma, y procese otra vez. Mientras falte, la nómina de la sede no se liquida.`);
    }
  }

  // --- R38: en el mes que toca, las prestaciones de cada sede, contra lo provisionado -------------------------
  for (const grupo of grupos) {
    const [sedeId = "", periodo = ""] = grupo.split("|");
    const sede = entrada.sedes.find((s) => s.id === sedeId);
    if (!sede) continue;
    const tocan = prestacionesQueTocan(periodo, entrada.parametros);
    if (tocan.length === 0) continue;
    const delMes = resultado.propuestas.filter((x) => x.sede_id === sedeId);
    const meses = mesesDeLosDocumentos([...entrada.existentes, ...delMes.map((x) => ({ estado: "por_revisar", explicacion: x.explicacion as unknown as Record<string, unknown>, sede_id: x.sede_id }))], sedeId);
    if (meses.length === 0) continue;
    const fuenteDelGrupo = entrada.fuentes.find((f) => (f.sede_id ?? "") === sedeId && f.periodo === periodo);
    for (const prestacion of tocan) {
      const llave = `prestaciones:${prestacion}:${sede.centro_costo_wo}:${periodo}`;
      if (yaPropuestas.has(llave)) continue;
      try {
        const propuesta = propuestaDePrestacion(liquidarPrestacion(prestacion, periodo, meses, entrada.parametros), sede, entrada.parametros);
        if (propuesta) resultado.propuestas.push({ ...propuesta, fuente_id: fuenteDelGrupo?.id ?? null });
      } catch (error) {
        if (!(error instanceof ParametroFaltante) || !fuenteDelGrupo) throw error;
        excepcion(fuenteDelGrupo, "parametro_sin_vigencia", `:${error.clave}`, { parametro: error.clave, razon: error.razon, fecha: finDeMes(periodo), sede: sede.nombre, archivo: fuenteDelGrupo.nombre },
          `Agregue en Parámetros el valor de ${error.clave} con fecha de inicio en esa fecha o antes, con su norma, y procese otra vez. Mientras falte, las prestaciones de la sede no se liquidan.`);
      }
    }
  }

  return resultado;
}
