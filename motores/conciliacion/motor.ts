// Motor de conciliación. Función pura: sin red, sin reloj y sin base.
// R6 (decisión 0005, f): World Office concilia el extracto y causa sus gastos bancarios (4x1000, comisiones). Este
// motor ya no los propone ni repite ese cruce: solo hace lo que World Office no cubre, los datáfonos.
//   · Cada liquidación del adquirente trae venta bruta, comisión, retenciones y neto. Se revisa que su resta dé el
//     neto; que su venta bruta sea lo vendido con tarjeta ese día en el punto de venta (World Office POS o el archivo
//     del otro POS); y, si la sede cargó el extracto, que su depósito sea el neto. Si algo no da, excepción con su
//     «Qué sigue»: depósito de datáfono con diferencia, datáfono distinto a las ventas o liquidación sin depósito.
//   · Lo que pasa se propone en una nota de contabilidad (NC en World Office) por sede y semana, para cuidar el
//     tope de 100 documentos al mes (decisión 0005, g): neto a bancos, comisión al gasto y retenciones a anticipos
//     de impuestos, contra la cuenta por cobrar del datáfono. Un lote que llega tarde a una semana ya propuesta va en
//     otra NC de la misma semana; ningún lote sale dos veces.
//   · El extracto, si se carga, sirve para ubicar el depósito del datáfono. Las líneas que cruzan con un depósito o con
//     un egreso van al reporte. R33: el extracto entero, con el estado de cada línea, y los gastos bancarios contra lo
//     que causó World Office, van en dos reportes (./extracto.ts); no piden documento: World Office causa y concilia.
// El cruce es el de nucleo/cruce.ts: referencia igual y, si no, valor igual dentro de la ventana (cruce.ventana_dias).
// Aquí «valor igual» es exacto: un depósito del banco no admite tolerancia.
import { semanaDe } from "../soportes/motor";
import { cruzarTodas, numerarOcurrencias, type Cruce, type Partida } from "../../nucleo/cruce";
import { CERO, centavos, formatoPesos, redondear, restar, sumar, tasa, type Centavos } from "../../nucleo/dinero";
import { esFecha, lectorDeParametros, leerCsv, leerEntero, leerRedondeo, leerTarifa, ParametroFaltante, pesosDe } from "../lectura";
import type { EntradaMotor, ExcepcionPropuesta, FilaReporte, FuenteEntrada, LineaPropuesta, ResultadoMotor, SedeEntrada } from "../tipos";
import { procesarCreditos, TIPO_TABLA_CREDITO } from "./credito";
import { pagosDeLaTarjeta, vistaDelExtracto, type LineaDelExtracto } from "./extracto";
import { procesarTarjeta, TIPO_EXTRACTO_TARJETA } from "./tarjeta";

const COLUMNAS_DEL_EXTRACTO = ["fecha", "descripcion", "referencia", "valor"] as const;
const COLUMNAS_DEL_DATAFONO = ["fecha", "lote", "venta_bruta", "comision", "retefuente", "reteica", "neto", "fecha_deposito"] as const;

interface Movimiento {
  id: string;
  fuente: FuenteEntrada;
  pendiente: boolean; // falso: viene de una fuente ya procesada y solo sirve de contexto
  fecha: string;
  descripcion: string;
  referencia: string;
  valor: Centavos; // con signo: negativo es una salida
  llave: string;
}

interface Liquidacion {
  id: string;
  fuente: FuenteEntrada;
  pendiente: boolean;
  fecha: string;
  lote: string;
  bruta: Centavos;
  comision: Centavos;
  retefuente: Centavos;
  reteica: Centavos;
  neto: Centavos;
  fechaDeposito: string;
  llave: string;
}

const texto = (valor: unknown): string => (typeof valor === "string" ? valor : "");
const objeto = (valor: unknown): Record<string, unknown> => (typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {});
const magnitud = (valor: Centavos): Centavos => centavos(valor < 0n ? -valor : valor);

type Lectura<T> = { filas: T[] } | { motivo: string };

function leerExtracto(fuente: FuenteEntrada, sede: SedeEntrada, pendiente: boolean): Lectura<Movimiento> {
  const csv = leerCsv(fuente.contenido, COLUMNAS_DEL_EXTRACTO);
  if (!csv.legible) return { motivo: csv.motivo };
  const crudas: Omit<Movimiento, "id" | "llave">[] = [];
  for (const [k, fila] of csv.filas.entries()) {
    const valor = pesosDe(fila["valor"] ?? "");
    const fecha = fila["fecha"] ?? "";
    if (!esFecha(fecha)) return { motivo: `La fila ${k + 2} trae una fecha que no es AAAA-MM-DD: «${fecha}»` };
    if (valor === null || valor === CERO) return { motivo: `La fila ${k + 2} trae un valor que no es un número de pesos distinto de cero: «${fila["valor"] ?? ""}»` };
    crudas.push({ fuente, pendiente, fecha, descripcion: fila["descripcion"] ?? "", referencia: fila["referencia"] ?? "", valor });
  }
  // Llave de origen de la línea: sede, fecha, descripción, referencia y valor, con su ocurrencia si se repite.
  const base = (m: Omit<Movimiento, "id" | "llave">): string => `extracto:${sede.centro_costo_wo}:${m.fecha}:${m.descripcion}:${m.referencia}:${m.valor.toString()}`;
  const ocurrencias = numerarOcurrencias(crudas, base);
  return { filas: crudas.map((m, k) => ({ ...m, id: `${fuente.id}#${k}`, llave: (ocurrencias[k] ?? 1) > 1 ? `${base(m)}:${ocurrencias[k]}` : base(m) })) };
}

function leerDatafono(fuente: FuenteEntrada, pendiente: boolean): Lectura<Liquidacion> {
  const csv = leerCsv(fuente.contenido, COLUMNAS_DEL_DATAFONO);
  if (!csv.legible) return { motivo: csv.motivo };
  const filas: Liquidacion[] = [];
  for (const [k, fila] of csv.filas.entries()) {
    const monto = (columna: string): Centavos | null => {
      const valor = pesosDe(fila[columna] ?? "");
      return valor === null || valor < 0n ? null : valor;
    };
    const [bruta, comision, retefuente, reteica, neto] = [monto("venta_bruta"), monto("comision"), monto("retefuente"), monto("reteica"), monto("neto")];
    const fecha = fila["fecha"] ?? "";
    const fechaDeposito = fila["fecha_deposito"] === "" || fila["fecha_deposito"] === undefined ? fecha : fila["fecha_deposito"];
    const lote = fila["lote"] ?? "";
    if (!esFecha(fecha) || !esFecha(fechaDeposito)) return { motivo: `La fila ${k + 2} trae una fecha que no es AAAA-MM-DD` };
    if (lote === "") return { motivo: `La fila ${k + 2} no trae el número de lote` };
    if (bruta === null || comision === null || retefuente === null || reteica === null || neto === null || bruta === CERO) return { motivo: `La fila ${k + 2} trae un valor que no es un número de pesos` };
    filas.push({ id: `${fuente.id}#${k}`, fuente, pendiente, fecha, lote, bruta, comision, retefuente, reteica, neto, fechaDeposito, llave: `datafono:${lote}:${fecha}` });
  }
  return { filas };
}

interface Grupo {
  llave: string;
  semana: string;
  liquidaciones: Liquidacion[];
  depositos: string[]; // cómo cruzó cada una con el extracto, o «sin extracto»
  ventas: Centavos | null; // las ventas con tarjeta de los días de la semana, si las hay
}

export function procesarConciliacion(entrada: EntradaMotor): ResultadoMotor {
  const resultado: ResultadoMotor = { propuestas: [], excepciones: [], reporte: [] };
  const reporte: FilaReporte[] = resultado.reporte ?? [];
  const vivos = entrada.existentes.filter((d) => d.estado !== "descartado");
  const yaPropuestas = new Set(vivos.map((d) => d.llave_origen));
  // Los lotes que ya están en una NC de datáfono (R6): no se proponen otra vez.
  const lotesPropuestos = new Set(vivos.filter((d) => d.tipo_documento === "CC").flatMap((d) => texto(objeto(d.explicacion["datos"])["lotes"]).split(",").filter((x) => x !== "")));
  const llavesDeExcepcion = new Set<string>();

  const excepcion = (fuente: FuenteEntrada, motivo: string, sufijo: string, periodo: string, detalle: Record<string, string>, siguiente_accion: string): void => {
    const nueva: ExcepcionPropuesta = { motivo, sede_id: fuente.sede_id, modulo: "conciliacion", periodo, fuente_id: fuente.id, detalle, siguiente_accion, llave: `${motivo}:${fuente.id}${sufijo}` };
    if (llavesDeExcepcion.has(nueva.llave)) return;
    llavesDeExcepcion.add(nueva.llave);
    resultado.excepciones.push(nueva);
  };
  const ilegible = (fuente: FuenteEntrada, razon: string): void =>
    excepcion(fuente, "fuente_ilegible", "", fuente.periodo, { archivo: fuente.nombre, razon }, fuente.tipo === "datafono"
      ? "Cargue de nuevo el archivo de liquidaciones con las columnas fecha, lote, venta_bruta, comision, retefuente, reteica, neto y fecha_deposito; este no se pudo leer."
      : "Cargue de nuevo el extracto con las columnas fecha, descripcion, referencia y valor; este no se pudo leer.");
  // Un parámetro que falta sale una sola vez por archivo y por parámetro.
  const sinParametro = (fuente: FuenteEntrada, error: ParametroFaltante, fecha: string): void =>
    excepcion(fuente, "parametro_sin_vigencia", `:${error.clave}`, fecha.slice(0, 7), { parametro: error.clave, razon: error.razon, fecha, archivo: fuente.nombre }, `Registre el parámetro ${error.clave} con vigencia desde esa fecha o antes, y vuelva a procesar.`);

  // R31: el extracto de la tarjeta es de toda la empresa (sin sede) y tiene su propio motor (./tarjeta.ts).
  const deTarjeta = entrada.fuentes.filter((f) => f.tipo === TIPO_EXTRACTO_TARJETA);
  const tarjeta = procesarTarjeta(entrada, deTarjeta, yaPropuestas);
  resultado.propuestas.push(...tarjeta.propuestas);
  resultado.excepciones.push(...tarjeta.excepciones);
  if (tarjeta.reportes.length > 0) resultado.reportes = [...(resultado.reportes ?? []), ...tarjeta.reportes];
  // R32: la tabla del crédito también es de toda la empresa, con su motor (./credito.ts); lee los extractos de la sede
  // del crédito, que siguen aquí abajo para el datáfono.
  const credito = procesarCreditos(entrada, yaPropuestas);
  resultado.propuestas.push(...credito.propuestas);
  resultado.excepciones.push(...credito.excepciones);
  if (credito.reportes.length > 0) resultado.reportes = [...(resultado.reportes ?? []), ...credito.reportes];
  const deLaEmpresa = (f: FuenteEntrada): boolean => f.tipo === TIPO_EXTRACTO_TARJETA || f.tipo === TIPO_TABLA_CREDITO;
  const fuentesDeSede = entrada.fuentes.filter((f) => !deLaEmpresa(f));

  // R33: para la vista del extracto, los pagos de la tarjeta de la empresa (los trae su extracto) y lo ya usado.
  const pagosDeTarjeta = pagosDeLaTarjeta([...deTarjeta, ...(entrada.contexto ?? []).filter((f) => f.tipo === TIPO_EXTRACTO_TARJETA)]);
  const usadosEnLaVista = new Set<string>();

  const sedesConPendientes = [...new Set(fuentesDeSede.map((f) => f.sede_id))];
  for (const sedeId of sedesConPendientes) {
    const sede = entrada.sedes.find((s) => s.id === sedeId);
    const deLaSede = (fuentes: readonly FuenteEntrada[]): FuenteEntrada[] => fuentes.filter((f) => f.sede_id === sedeId && !deLaEmpresa(f));
    if (!sede) {
      for (const fuente of deLaSede(entrada.fuentes)) ilegible(fuente, "El archivo no está asociado a una sede conocida, y la conciliación toma de la sede su centro de costo");
      continue;
    }

    // --- Leer lo pendiente y lo que ya se procesó antes (contexto) --------------------------------
    const movimientos: Movimiento[] = [];
    const liquidaciones: Liquidacion[] = [];
    let hayExtracto = false;
    for (const [fuentes, pendiente] of [[deLaSede(entrada.fuentes), true], [deLaSede(entrada.contexto ?? []), false]] as const) {
      for (const fuente of fuentes) {
        if (fuente.tipo !== "extracto" && fuente.tipo !== "datafono") {
          if (pendiente) ilegible(fuente, `Conciliación recibe el extracto y las liquidaciones de datáfono; este archivo es de tipo «${fuente.tipo}»`);
          continue;
        }
        const lectura = fuente.tipo === "extracto" ? leerExtracto(fuente, sede, pendiente) : leerDatafono(fuente, pendiente);
        if ("motivo" in lectura) {
          if (pendiente) ilegible(fuente, lectura.motivo);
          continue;
        }
        if (fuente.tipo === "extracto") {
          hayExtracto = true;
          movimientos.push(...(lectura.filas as Movimiento[]));
        } else liquidaciones.push(...(lectura.filas as Liquidacion[]));
      }
    }

    let ventanaDias = 3;
    try {
      const fecha = movimientos[0]?.fecha ?? liquidaciones[0]?.fecha ?? `${fuentesDeSede[0]?.periodo ?? "2000-01"}-01`;
      ventanaDias = Number(leerEntero(lectorDeParametros(entrada.parametros, fecha), "cruce.ventana_dias"));
    } catch (error) {
      if (!(error instanceof ParametroFaltante)) throw error;
      for (const fuente of deLaSede(fuentesDeSede)) sinParametro(fuente, error, `${fuente.periodo}-01`);
      continue;
    }
    const opciones = { ventanaDias, tolerancia: CERO, pasos: ["referencia", "valor"] as const };

    // --- Cruces del extracto: cada liquidación con su depósito, y cada salida con su egreso (solo para el reporte) ---
    const abonos = movimientos.filter((m) => m.valor > 0n);
    const salidas = movimientos.filter((m) => m.valor < 0n);
    const depositoDe = cruzarTodas(
      liquidaciones.map((l): Partida => ({ id: l.id, fecha: l.fechaDeposito, valor: l.neto, referencia: l.lote })),
      abonos.map((m): Partida => ({ id: m.id, fecha: m.fecha, valor: m.valor, referencia: m.referencia })),
      opciones,
    );
    const liquidacionDe = new Map<string, Liquidacion>(); // por id del movimiento
    for (const liquidacion of liquidaciones) {
      const deposito = depositoDe.get(liquidacion.id)?.candidatas[0];
      if (deposito) liquidacionDe.set(deposito.id, liquidacion);
    }
    const egresos = vivos.filter((d) => d.tipo_documento === "CE" && d.sede_id === sede.id && d.fecha !== undefined && d.total !== undefined);
    const egresoDe = cruzarTodas(
      salidas.map((m): Partida => ({ id: m.id, fecha: m.fecha, valor: magnitud(m.valor), referencia: m.referencia })),
      egresos.map((d): Partida => ({ id: d.llave_origen, fecha: d.fecha ?? "", valor: d.total ?? CERO, referencia: texto(objeto(d.explicacion["datos"])["referencia"]) })),
      opciones,
    );

    // Las ventas con tarjeta de la sede, por día (R6). Sin ninguna, no hay con qué cruzar y no se exige.
    const ventasDeLaSede = (entrada.ventasConTarjeta ?? []).filter((v) => v.sede_id === sede.id);
    const ventasDelDia = (fecha: string): Centavos => sumar(CERO, ...ventasDeLaSede.filter((v) => v.fecha === fecha).map((v) => v.valor));

    // --- Liquidaciones de datáfono: cada una se revisa; las que pasan van a la NC de su semana -------------
    const grupos = new Map<string, Grupo>();
    for (const l of liquidaciones) {
      if (!l.pendiente || lotesPropuestos.has(l.lote) || yaPropuestas.has(l.llave)) continue;
      const periodo = l.fecha.slice(0, 7);
      const cuentaDelNeto = `Venta bruta ${formatoPesos(l.bruta)} menos comisión ${formatoPesos(l.comision)}, retención en la fuente ${formatoPesos(l.retefuente)} y retención de ICA ${formatoPesos(l.reteica)} = ${formatoPesos(restar(l.bruta, sumar(l.comision, l.retefuente, l.reteica)))}`;
      const base = { lote: l.lote, fecha: l.fecha, neto_de_la_liquidacion: formatoPesos(l.neto) };

      if (restar(l.bruta, sumar(l.comision, l.retefuente, l.reteica)) !== l.neto) {
        excepcion(l.fuente, "deposito_datafono_con_diferencia", `:${l.llave}`, periodo, { ...base, razon: "La liquidación no cuadra consigo misma: la venta bruta menos comisión y retenciones no da el neto que declara", como_se_calcula: cuentaDelNeto },
          "Pida al adquirente la liquidación corregida de ese lote y cargue de nuevo el archivo; esta no se propone mientras su resta no dé el neto.");
        continue;
      }
      // Las ventas con tarjeta de ese día, del punto de venta, contra la venta bruta que liquidó el adquirente.
      if (ventasDeLaSede.length > 0) {
        const vendido = ventasDelDia(l.fecha);
        if (vendido !== l.bruta) {
          excepcion(l.fuente, "datafono_distinto_a_ventas", `:${l.llave}`, periodo,
            { lote: l.lote, fecha: l.fecha, ventas_con_tarjeta: formatoPesos(vendido), venta_bruta_de_la_liquidacion: formatoPesos(l.bruta), diferencia: formatoPesos(restar(l.bruta, vendido)) },
            "Compare el cierre de caja de ese día con la liquidación del adquirente: una venta con tarjeta registrada como otra forma de pago, una anulada o un lote de otro día. Corríjalo en el punto de venta o pida la liquidación corregida, y procese otra vez.");
          continue;
        }
      }
      let deposito = "Sin extracto: el cruce se hace contra la liquidación del adquirente";
      if (hayExtracto) {
        const cruce: Cruce | undefined = depositoDe.get(l.id);
        const abono = movimientos.find((m) => m.id === cruce?.candidatas[0]?.id);
        if (!cruce || !abono) {
          excepcion(l.fuente, "linea_sin_cruce", `:${l.llave}`, periodo, { ...base, fecha_esperada_del_deposito: l.fechaDeposito, razon: `El extracto no trae un abono con ese lote ni con ese valor a ${ventanaDias} días de la fecha esperada` },
            "Revise si el depósito llegó en otra fecha o a otra cuenta; si llega en un extracto posterior, cárguelo y procese otra vez este archivo.");
          continue;
        }
        // El depósito se compara con el neto: lo que llegó menos lo que debía llegar.
        const diferencia = restar(abono.valor, l.neto);
        if (diferencia !== CERO) {
          excepcion(l.fuente, "deposito_datafono_con_diferencia", `:${l.llave}`, periodo, { ...base, deposito_en_el_extracto: formatoPesos(abono.valor), diferencia: formatoPesos(diferencia), fecha_del_deposito: abono.fecha, como_se_calcula: cuentaDelNeto },
            "Reclame la diferencia al adquirente con la liquidación y el extracto a la mano. Cuando llegue el ajuste, o la liquidación corregida, cargue el archivo y procese otra vez.");
          continue;
        }
        deposito = `${l.lote}: abono del ${abono.fecha} por ${formatoPesos(abono.valor)}, igual al neto (cruzó por ${cruce.tipo === "referencia" ? "el número de lote" : "valor y fecha"})`;
      }
      const mes = l.fecha.slice(0, 7);
      const semana = semanaDe(l.fecha);
      const clave = `${mes}:${semana}`;
      const grupo = grupos.get(clave) ?? { llave: "", semana, liquidaciones: [], depositos: [], ventas: ventasDeLaSede.length > 0 ? CERO : null };
      grupo.liquidaciones.push(l);
      grupo.depositos.push(deposito);
      if (grupo.ventas !== null) grupo.ventas = sumar(grupo.ventas, ventasDelDia(l.fecha));
      grupos.set(clave, grupo);
    }

    // --- Una NC por sede y semana (decisión 0005, g: para cuidar el tope) --------------------------
    const centro = sede.centro_costo_wo;
    const linea = (cuenta: string, tercero: string, descripcion: string, debito: Centavos, credito: Centavos, detalle: string): LineaPropuesta => ({
      cuenta, tercero, centro_costo: centro, descripcion, debito, credito, explicacion: { origen: "parametro", detalle },
    });
    for (const [clave, grupo] of grupos) {
      const lista = [...grupo.liquidaciones].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.lote.localeCompare(b.lote));
      const primera = lista[0];
      const ultima = lista[lista.length - 1];
      if (!primera || !ultima) continue;
      // La llave de la semana; si ya tiene documento (lotes que llegaron tarde), la siguiente libre.
      const base = `datafono:${centro}:${clave}`;
      let llave = base;
      for (let n = 2; yaPropuestas.has(llave); n += 1) llave = `${base}:${n}`;
      const total = (f: (l: Liquidacion) => Centavos): Centavos => sumar(CERO, ...lista.map(f));
      const [bruta, comision, retefuente, reteica, neto] = [total((l) => l.bruta), total((l) => l.comision), total((l) => l.retefuente), total((l) => l.reteica), total((l) => l.neto)];
      try {
        const leer = lectorDeParametros(entrada.parametros, ultima.fecha);
        const cuentas = { bancos: leer("cuenta.bancos"), comision: leer("cuenta.comision_datafono"), retefuente: leer("cuenta.anticipo_retefuente"), reteica: leer("cuenta.anticipo_ica"), porCobrar: leer("cuenta.datafono_por_cobrar") };
        const tercero = leer("tercero.datafono");
        const redondeo = leerRedondeo(leer);
        // Lo que darían las tarifas de los parámetros. Si una liquidación trae otra cosa, se concilia igual y se avisa.
        const alertas: string[] = [];
        for (const l of lista) {
          for (const [nombre, claveTarifa, practicado] of [["comisión", "datafono.comision", l.comision], ["retención en la fuente", "datafono.retefuente", l.retefuente], ["retención de ICA", "datafono.reteica", l.reteica]] as const) {
            const tarifa = tasa(leerTarifa(lectorDeParametros(entrada.parametros, l.fecha), claveTarifa));
            const esperado = redondear(l.bruta * tarifa.numerador, tarifa.denominador, redondeo);
            if (practicado !== esperado) alertas.push(`Lote ${l.lote} del ${l.fecha}: la ${nombre} de la liquidación (${formatoPesos(practicado)}) no es la que da la tarifa del parámetro ${claveTarifa} (${formatoPesos(esperado)}). La conciliación sigue con lo que trae la liquidación; la diferencia la revisa Impuestos.`);
          }
        }
        const semana = `semana del ${grupo.semana}`;
        const cuentaDelNeto = `Venta bruta ${formatoPesos(bruta)} menos comisión ${formatoPesos(comision)}, retención en la fuente ${formatoPesos(retefuente)} y retención de ICA ${formatoPesos(reteica)} = ${formatoPesos(restar(bruta, sumar(comision, retefuente, reteica)))}`;
        yaPropuestas.add(llave);
        resultado.propuestas.push({
          sede_id: sede.id, modulo: "conciliacion", periodo: ultima.fecha.slice(0, 7), clase: "contable",
          fecha: ultima.fecha, tipo_documento: "CC", tercero, llave_origen: llave, fuente_id: primera.fuente.id, regla_id: null, total: bruta,
          lineas: [
            linea(cuentas.bancos, tercero, `Datáfono, ${semana}: neto depositado`, neto, CERO, "Cuenta del parámetro cuenta.bancos; el neto que llegó al banco"),
            linea(cuentas.comision, tercero, `Datáfono, ${semana}: comisión`, comision, CERO, "Cuenta del parámetro cuenta.comision_datafono"),
            linea(cuentas.retefuente, tercero, `Datáfono, ${semana}: retención en la fuente practicada`, retefuente, CERO, "Cuenta del parámetro cuenta.anticipo_retefuente: anticipo de impuestos"),
            linea(cuentas.reteica, tercero, `Datáfono, ${semana}: retención de ICA practicada`, reteica, CERO, "Cuenta del parámetro cuenta.anticipo_ica: anticipo de impuestos"),
            linea(cuentas.porCobrar, tercero, `Datáfono, ${semana}: ventas con tarjeta`, CERO, bruta, "Cuenta del parámetro cuenta.datafono_por_cobrar: lo que el datáfono debía por las ventas"),
          ].filter((l) => l.debito !== CERO || l.credito !== CERO),
          explicacion: {
            campos: [
              { campo: "Sede", valor: sede.nombre, origen: "sede", detalle: "La sede del datáfono" },
              { campo: "Centro de costo", valor: centro, origen: "sede", detalle: `Centro de costo de la sede ${sede.nombre}` },
              { campo: "Liquidación", valor: `Datáfono, semana del ${grupo.semana} al ${ultima.fecha}`, origen: "fuente", detalle: `${lista.length} ${lista.length === 1 ? "lote" : "lotes"}: ${lista.map((l) => l.lote).join(", ")}. Una nota de contabilidad por sede y semana, para cuidar el tope de 100 documentos al mes (decisión 0005, g)` },
              { campo: "Tercero", valor: tercero, origen: "parametro", detalle: "El adquirente del datáfono (parámetro tercero.datafono)" },
              { campo: "Fecha", valor: ultima.fecha, origen: "fuente", detalle: "La de la última liquidación de la semana" },
              { campo: "Venta bruta", valor: formatoPesos(bruta), origen: "fuente" },
              ...(grupo.ventas !== null ? [{ campo: "Ventas con tarjeta", valor: formatoPesos(grupo.ventas), origen: "calculo" as const, detalle: "Débito y crédito del cierre de caja de esos días; coinciden con la venta bruta de cada liquidación" }] : []),
              { campo: "Comisión", valor: formatoPesos(comision), origen: "fuente" },
              { campo: "Retención en la fuente", valor: formatoPesos(retefuente), origen: "fuente" },
              { campo: "Retención de ICA", valor: formatoPesos(reteica), origen: "fuente" },
              { campo: "Neto", valor: formatoPesos(neto), origen: "calculo", detalle: cuentaDelNeto },
              { campo: "Depósito", valor: hayExtracto ? `Cada lote cruzó con su abono del extracto` : "Sin extracto: el cruce se hace contra la liquidación del adquirente", origen: "fuente", detalle: grupo.depositos.join(" · ") },
              { campo: "Cuenta", valor: [cuentas.bancos, cuentas.comision, cuentas.retefuente, cuentas.reteica, cuentas.porCobrar].join(", "), origen: "parametro", detalle: "Neto a bancos, comisión al gasto y retenciones a anticipos de impuestos, contra la cuenta por cobrar del datáfono. Supuesto sin validar por un contador" },
            ],
            alertas,
            // Impuestos (B6) compara lo que retuvo el datáfono lote por lote: aquí va cada lote con su venta bruta y sus retenciones.
            datos: { lotes: lista.map((l) => l.lote).join(","), semana: grupo.semana, liquidaciones: JSON.stringify(lista.map((l) => ({ lote: l.lote, fecha: l.fecha, bruta: l.bruta.toString(), retefuente: l.retefuente.toString(), reteica: l.reteica.toString() }))) },
          },
        });
      } catch (error) {
        if (!(error instanceof ParametroFaltante)) throw error;
        sinParametro(primera.fuente, error, ultima.fecha);
      }
    }

    // --- Líneas del extracto que cruzó este motor: con un depósito de datáfono o con un egreso ---------------
    const plataforma = new Map<string, string>();
    const deWorldOffice = new Map<string, string>();
    for (const m of movimientos) {
      if (!m.pendiente) continue;
      const fila = (cruzaCon: string): FilaReporte => ({ sede: sede.nombre, fecha: m.fecha, descripcion: m.descripcion, referencia: m.referencia, valor: formatoPesos(m.valor), cruza_con: cruzaCon });
      const liquidacion = liquidacionDe.get(m.id);
      if (liquidacion) {
        const conQue = `Liquidación de datáfono ${liquidacion.lote} del ${liquidacion.fecha}`;
        plataforma.set(m.id, conQue);
        reporte.push(fila(conQue));
        continue;
      }
      const cruce = egresoDe.get(m.id);
      const egreso = egresos.find((d) => d.llave_origen === cruce?.candidatas[0]?.id);
      if (cruce && egreso && cruce.diferencia === CERO) {
        const referencia = texto(objeto(egreso.explicacion["datos"])["referencia"]);
        const conQue = `Egreso ${referencia === "" ? "sin referencia" : referencia} del ${egreso.fecha ?? ""}, por ${cruce.tipo === "referencia" ? "referencia" : "valor y fecha"}`;
        // R33: un egreso que el contador ya había registrado a mano en World Office (R30) no lo cruzó la plataforma.
        const enWo = objeto(egreso.explicacion["datos"])["ya_en_world_office"];
        if (typeof enWo === "string" && enWo !== "") deWorldOffice.set(m.id, `${enWo}, registrado en World Office (el pago ${referencia === "" ? "sin referencia" : referencia})`);
        else plataforma.set(m.id, conQue);
        reporte.push(fila(conQue));
      }
    }

    // --- R33: el extracto entero y sus gastos bancarios, por mes del extracto que llegó (./extracto.ts) ----------
    // Solo reportes: ningún documento sale a World Office por esta vista (prohibición 10).
    const porMes = new Map<string, LineaDelExtracto[]>();
    const vistas = new Set<string>(); // dos copias del mismo extracto son una sola: cada línea por su llave de origen
    for (const m of movimientos) {
      if (!m.pendiente || vistas.has(m.llave)) continue;
      vistas.add(m.llave);
      porMes.set(m.fuente.periodo, [...(porMes.get(m.fuente.periodo) ?? []), { id: m.id, fecha: m.fecha, descripcion: m.descripcion, referencia: m.referencia, valor: m.valor }]);
    }
    for (const [periodo, lineas] of porMes) {
      const vista = vistaDelExtracto({
        sede, periodo, lineas, plataforma, deWorldOffice, documentos: [...vivos, ...resultado.propuestas], pagosDeTarjeta,
        gastosDeWo: entrada.lecturaDeGastosDeWo !== undefined || entrada.gastosDeWorldOffice === undefined ? null : entrada.gastosDeWorldOffice,
        mensajeDeWo: entrada.lecturaDeGastosDeWo ?? "", ...(entrada.lecturaDeEgresosDeWo ? { mensajeDeEgresos: entrada.lecturaDeEgresosDeWo } : {}), egresosDeWo: entrada.documentosDeWorldOffice ?? [], ventanaDias, usados: usadosEnLaVista,
      });
      resultado.reportes = [...(resultado.reportes ?? []), ...vista];
    }
  }

  return resultado;
}

export function resumenDeConciliacion(reporte: readonly FilaReporte[]): string {
  if (reporte.length === 0) return "";
  return `${reporte.length} ${reporte.length === 1 ? "línea del extracto quedó conciliada" : "líneas del extracto quedaron conciliadas"} con un egreso o con un depósito de datáfono: no necesitan documento. Los gastos bancarios del extracto los causa World Office con su conciliación.`;
}
