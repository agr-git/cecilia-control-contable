// Motor de egresos: de cada pago del archivo sale un comprobante de egreso propuesto (débito a proveedores,
// crédito a bancos) o una excepción con su motivo y su siguiente acción. Función pura: sin red, sin reloj y sin base.
// El pago se compara con el neto de la factura: su total menos la retención en la fuente que se le practicó
// (lo que quedó en la cuenta de proveedores), menos sus notas crédito y lo ya pagado.
// Orden del cruce (nucleo/cruce.ts): el pago nombra la factura; valor igual al saldo de una factura abierta del
// mismo proveedor; y la suma exacta de dos o tres facturas del mismo proveedor.
// La ventana de días del cruce no aplica aquí: una factura se paga semanas después. Solo se exige que la factura
// no sea posterior al pago. La tolerancia sí aplica (parámetro cruce.tolerancia).
import { cruzar, diasEntre, numerarOcurrencias, type Cruce, type Partida } from "../../nucleo/cruce";
import { CERO, centavos, formatoPesos, restar, type Centavos } from "../../nucleo/dinero";
import { cruzarAnticipos } from "./anticipo";
import { facturasAbiertas, magnitud, objeto, type Factura } from "./facturas";
import { esFecha, lectorDeParametros, leerCsv, leerEntero, ParametroFaltante, pesosDe, reglasDeSede } from "../lectura";
import type {
  CampoExplicado, DocumentoPropuesto, EntradaMotor, ExcepcionPropuesta, FuenteEntrada, LineaPropuesta, ReglaEntrada, ResultadoMotor, SedeEntrada,
} from "../tipos";

const COLUMNAS = ["banco", "fecha", "referencia", "identificacion", "nombre", "valor"] as const;

interface Pago {
  fuente: FuenteEntrada;
  sede: SedeEntrada;
  orden: number; // posición en la salida
  banco: string;
  fecha: string;
  referencia: string;
  nit: string;
  nombre: string;
  valor: Centavos;
  llave: string; // llave de origen: banco, fecha, referencia y valor, con su ocurrencia si se repite
}

type Salida = { propuesta: DocumentoPropuesto } | { excepcion: ExcepcionPropuesta };

function reglaDeAnticipo(reglas: readonly ReglaEntrada[], nit: string): ReglaEntrada | undefined {
  return reglas.find((r) => r.modulo === "egresos" && r.condicion["proveedor"] === nit && r.condicion["anticipo"] === true && typeof r.resultado["cuenta"] === "string" && r.resultado["cuenta"] !== "");
}

export function procesarEgresos(entrada: EntradaMotor): ResultadoMotor {
  const facturas = facturasAbiertas(entrada);
  const yaPropuestas = new Set(entrada.existentes.filter((d) => d.estado !== "descartado").map((d) => d.llave_origen));
  const nombreDe = new Map(entrada.catalogo.filter((c) => c.tipo === "tercero").map((c) => [c.codigo, c.nombre]));
  // R30: primero los anticipos abiertos con la factura que llegó después; el cruce le baja el saldo a la factura antes
  // de que un pago la busque.
  const deAnticipos = cruzarAnticipos({ entrada, facturas, yaPropuestas, nombreDe });
  // R30 (D128, 2e): los CE que World Office ya tiene y que la plataforma no envió. Cada uno tapa un solo pago.
  // Un CE que ya tapó un pago de una corrida anterior no tapa otro.
  const reclamados = new Set(entrada.existentes.filter((d) => d.estado !== "descartado").map((d) => objeto(d.explicacion["datos"])["ya_en_world_office"]).filter((n): n is string => typeof n === "string"));
  const enWorldOffice = (entrada.documentosDeWorldOffice ?? []).filter((d) => d.tipo === "CE" && !reclamados.has(d.numero));

  const salidas: (Salida | undefined)[] = [];
  const pagos: Pago[] = [];
  const excepcion = (fuente: FuenteEntrada, motivo: string, sufijo: string, periodo: string, detalle: Record<string, string>, siguiente_accion: string): Salida => ({
    excepcion: { motivo, sede_id: fuente.sede_id, modulo: "egresos", periodo, fuente_id: fuente.id, detalle, siguiente_accion, llave: `${motivo}:${fuente.id}${sufijo}` },
  });

  // --- Leer los archivos ------------------------------------------------------------------------
  for (const fuente of entrada.fuentes) {
    const ilegible = (razon: string): void => {
      salidas.push(excepcion(fuente, "fuente_ilegible", "", fuente.periodo, { archivo: fuente.nombre, razon }, "Cargue de nuevo el archivo de pagos con las columnas banco, fecha, referencia, identificacion, nombre y valor; este no se pudo leer."));
    };
    const sede = entrada.sedes.find((s) => s.id === fuente.sede_id);
    if (!sede) {
      ilegible("El archivo no está asociado a una sede conocida, y el egreso toma de la sede su centro de costo");
      continue;
    }
    const csv = leerCsv(fuente.contenido, COLUMNAS);
    if (!csv.legible) {
      ilegible(csv.motivo);
      continue;
    }
    const filas: Omit<Pago, "llave" | "orden">[] = [];
    let mala = "";
    for (const [k, fila] of csv.filas.entries()) {
      const valor = pesosDe(fila["valor"] ?? "");
      const fecha = fila["fecha"] ?? "";
      if (!esFecha(fecha)) mala = `La fila ${k + 2} trae una fecha que no es AAAA-MM-DD: «${fecha}»`;
      else if (valor === null || valor <= 0n) mala = `La fila ${k + 2} trae un valor que no es un número de pesos mayor que cero: «${fila["valor"] ?? ""}»`;
      else if ((fila["identificacion"] ?? "") === "") mala = `La fila ${k + 2} no trae la identificación del proveedor`;
      if (mala !== "" || valor === null) break;
      filas.push({ fuente, sede, banco: fila["banco"] ?? "", fecha, referencia: fila["referencia"] ?? "", nit: fila["identificacion"] ?? "", nombre: fila["nombre"] ?? "", valor });
    }
    if (mala !== "") {
      ilegible(mala);
      continue;
    }
    // Llave de origen: banco, fecha, referencia y valor. Dos pagos idénticos se distinguen por su ocurrencia.
    const base = (p: Omit<Pago, "llave" | "orden">): string => `egreso:${p.banco}:${p.fecha}:${p.referencia}:${p.valor.toString()}`;
    const ocurrencias = numerarOcurrencias(filas, base);
    for (const [k, fila] of filas.entries()) {
      const llave = (ocurrencias[k] ?? 1) > 1 ? `${base(fila)}:${ocurrencias[k]}` : base(fila);
      // Lo que ya tiene documento (o ya salió en esta misma carga) no se propone otra vez.
      if (yaPropuestas.has(llave)) continue;
      yaPropuestas.add(llave);
      salidas.push(undefined);
      pagos.push({ ...fila, llave, orden: salidas.length - 1 });
    }
  }

  // --- Parámetros de cada pago, a su fecha --------------------------------------------------------
  interface Vigentes { bancos: string; proveedores: string; tolerancia: Centavos; ventana: number }
  const vigentes = new Map<Pago, Vigentes>();
  for (const pago of pagos) {
    try {
      const leer = lectorDeParametros(entrada.parametros, pago.fecha);
      vigentes.set(pago, { bancos: leer("cuenta.bancos"), proveedores: leer("cuenta.proveedores"), tolerancia: centavos(leerEntero(leer, "cruce.tolerancia")), ventana: Number(leerEntero(leer, "cruce.ventana_dias")) });
    } catch (error) {
      if (!(error instanceof ParametroFaltante)) throw error;
      salidas[pago.orden] = excepcion(
        pago.fuente, "parametro_sin_vigencia", `:${pago.llave}`, pago.fecha.slice(0, 7),
        { parametro: error.clave, razon: error.razon, fecha: pago.fecha, referencia: pago.referencia },
        `Registre el parámetro ${error.clave} con vigencia desde la fecha del pago o antes, y vuelva a procesar.`,
      );
    }
  }
  const pendientes = (): Pago[] => pagos.filter((p) => salidas[p.orden] === undefined);
  const proveedorDe = (pago: Pago): string => `${nombreDe.get(pago.nit) ?? pago.nombre} (NIT ${pago.nit})`;
  const detalleDe = (pago: Pago): Record<string, string> => ({ proveedor: proveedorDe(pago), referencia: pago.referencia === "" ? "Sin referencia" : pago.referencia, valor: formatoPesos(pago.valor), fecha: pago.fecha, banco: pago.banco });

  // --- Armar el comprobante -----------------------------------------------------------------------
  const cuentaDeFactura = (f: Factura): string => {
    if (f.partida) return `${f.numero}: partida abierta al corte, tomada del archivo histórico, por ${formatoPesos(f.total)}`;
    const retencion = restar(f.total, f.neto);
    const partes = [retencion === CERO ? `total ${formatoPesos(f.total)}, sin retención en la fuente = neto ${formatoPesos(f.neto)}` : `total ${formatoPesos(f.total)} menos retención en la fuente ${formatoPesos(retencion)} = neto ${formatoPesos(f.neto)}`];
    if (f.notas !== CERO) partes.push(`menos notas crédito ${formatoPesos(f.notas)}`);
    return `${f.numero}: ${partes.join(", ")}`;
  };
  const proponer = (pago: Pago, v: Vigentes, aplicaciones: { factura: Factura; valor: Centavos; saldoAntes: Centavos }[], como: string, regla: ReglaEntrada | null): void => {
    const centro = pago.sede.centro_costo_wo;
    const linea = (cuenta: string, descripcion: string, debito: Centavos, credito: Centavos, origen: "regla" | "parametro", detalle: string): LineaPropuesta => ({
      cuenta, tercero: pago.nit, centro_costo: centro, descripcion, debito, credito, explicacion: { origen, detalle },
    });
    const alertas: string[] = [];
    const lineas: LineaPropuesta[] = [];
    const referencia = pago.referencia === "" ? "sin referencia" : pago.referencia;
    // R30 (D128, 2e): si World Office ya tiene un CE del mismo proveedor, por el mismo valor y de fecha cercana (la
    // ventana del cruce), no se envía otra vez: queda «Ya está en World Office» y la factura, pagada.
    const k = enWorldOffice.findIndex((d) => d.tercero === pago.nit && d.valor === pago.valor && Math.abs(diasEntre(d.fecha, pago.fecha)) <= v.ventana);
    const yaEsta = k >= 0 ? enWorldOffice.splice(k, 1)[0] : undefined;
    if (yaEsta) alertas.push(`Ya está en World Office (${yaEsta.numero}), del ${yaEsta.fecha}: no se envía otra vez. Al aprobarlo, la factura queda pagada sin gastar cupo.`);
    let cuentaDebito = v.proveedores;
    if (regla) {
      cuentaDebito = String(regla.resultado["cuenta"]);
      lineas.push(linea(cuentaDebito, `Anticipo a ${nombreDe.get(pago.nit) ?? pago.nombre}, pago ${referencia}`, pago.valor, CERO, "regla", `Regla de egresos: un pago sin factura al proveedor ${pago.nit} es un anticipo`));
      alertas.push("Es un anticipo: no hay factura que lo respalde todavía. Queda pendiente de cruzar con la factura que llegue.");
    } else {
      const partidas = aplicaciones.filter((a) => a.factura.partida).map((a) => a.factura.numero);
      if (partidas.length > 0) alertas.push(`Paga ${partidas.length === 1 ? "una partida abierta" : "partidas abiertas"} de antes del corte de la migración (${partidas.join(", ")}), tomada${partidas.length === 1 ? "" : "s"} del archivo histórico.`);
      for (const a of aplicaciones) {
        lineas.push(linea(v.proveedores, `Pago de la factura ${a.factura.numero}`, a.valor, CERO, "parametro", `Cuenta del parámetro cuenta.proveedores; ${cuentaDeFactura(a.factura)}`));
        if (a.valor !== a.saldoAntes) {
          const diferencia = restar(a.valor, a.saldoAntes);
          alertas.push(`El pago y lo que se debía de la factura ${a.factura.numero} difieren en ${formatoPesos(centavos(magnitud(diferencia)))} (${diferencia > 0n ? "se pagó de más" : "se pagó de menos"}), dentro de la tolerancia de ${formatoPesos(v.tolerancia)}. El egreso va por lo pagado.`);
        }
      }
    }
    lineas.push(linea(v.bancos, `Pago ${referencia} desde ${pago.banco}`, CERO, pago.valor, "parametro", "Cuenta del parámetro cuenta.bancos; lo que salió del banco"));

    const campos: CampoExplicado[] = [
      { campo: "Sede", valor: pago.sede.nombre, origen: "sede", detalle: "La sede que cargó el archivo de pagos" },
      { campo: "Centro de costo", valor: centro, origen: "sede", detalle: `Centro de costo de la sede ${pago.sede.nombre}` },
      { campo: "Proveedor", valor: proveedorDe(pago), origen: "fuente" },
      { campo: "Pago", valor: pago.referencia === "" ? "Sin referencia" : pago.referencia, origen: "fuente", detalle: "La referencia del pago en el archivo" },
      { campo: "Banco", valor: pago.banco, origen: "fuente" },
      { campo: "Fecha", valor: pago.fecha, origen: "fuente" },
      { campo: "Valor pagado", valor: formatoPesos(pago.valor), origen: "fuente" },
      ...(regla
        ? [{ campo: "Facturas que paga", valor: "Ninguna: es un anticipo", origen: "regla" as const, detalle: "Ninguna factura abierta de este proveedor cruza con el pago, y la regla lo marca como anticipo" }]
        : [{ campo: "Facturas que paga", valor: aplicaciones.map((a) => a.factura.numero).join(", "), origen: "calculo" as const, detalle: `El pago se compara con el neto de la factura: ${aplicaciones.map((a) => cuentaDeFactura(a.factura)).join("; ")}` }]),
      { campo: "Cómo cruzó", valor: como, origen: "calculo" },
      {
        campo: "Cuenta", valor: `${cuentaDebito} y ${v.bancos}`, origen: regla ? "regla" : "parametro",
        detalle: regla ? "Débito a la cuenta de anticipos de la regla; crédito a bancos (parámetro cuenta.bancos). Supuesto sin validar por un contador" : "Débito a proveedores (parámetro cuenta.proveedores) y crédito a bancos (parámetro cuenta.bancos). Supuesto sin validar por un contador",
      },
    ];

    salidas[pago.orden] = {
      propuesta: {
        sede_id: pago.sede.id, modulo: "egresos", periodo: pago.fecha.slice(0, 7), fecha: pago.fecha, clase: "contable", tipo_documento: "CE", tercero: pago.nit,
        llave_origen: pago.llave, fuente_id: pago.fuente.id, regla_id: regla?.id ?? null, total: pago.valor, lineas,
        explicacion: {
          campos, alertas,
          // Con esto un egreso posterior sabe qué facturas ya están pagadas, y conciliación encuentra el pago en el extracto.
          datos: {
            ...(regla
              ? { banco: pago.banco, referencia: pago.referencia, anticipo_pendiente: pago.valor.toString() }
              : { banco: pago.banco, referencia: pago.referencia, facturas: aplicaciones.map((a) => a.factura.llave).join(","), aplicado: aplicaciones.map((a) => a.valor.toString()).join(",") }),
            ...(yaEsta ? { ya_en_world_office: yaEsta.numero, ...(yaEsta.id_wo ? { id_wo_existente: yaEsta.id_wo } : {}) } : {}),
          },
        },
      },
    };
    for (const a of aplicaciones) a.factura.saldo = restar(a.factura.saldo, a.valor);
  };

  const delProveedor = (pago: Pago): Factura[] => facturas.filter((f) => f.sede_id === pago.sede.id && f.nit === pago.nit && f.fecha <= pago.fecha);
  const comoPartida = (f: Factura): Partida => ({ id: f.llave, fecha: f.fecha, valor: f.saldo, referencia: f.numero, grupo: f.nit });
  const partidaDe = (pago: Pago): Partida => ({ id: pago.llave, fecha: pago.fecha, valor: pago.valor, referencia: pago.referencia, grupo: pago.nit });

  // --- Paso 1: el pago nombra la factura -----------------------------------------------------------
  for (const pago of pendientes()) {
    const v = vigentes.get(pago);
    if (!v) continue;
    const cruce = cruzar(partidaDe(pago), delProveedor(pago).map(comoPartida), { ventanaDias: null, tolerancia: v.tolerancia, pasos: ["referencia"], preferir: "antigua" });
    const factura = facturas.find((f) => f.llave === cruce?.candidatas[0]?.id);
    if (!cruce || !factura) continue;
    const base = { ...detalleDe(pago), factura: factura.numero };
    if (factura.saldo <= v.tolerancia) {
      salidas[pago.orden] = excepcion(
        pago.fuente, "factura_ya_pagada", `:${pago.llave}`, pago.fecha.slice(0, 7),
        { ...base, neto_de_la_factura: formatoPesos(factura.neto), saldo_por_pagar: formatoPesos(factura.saldo), ...(factura.tarjeta ? { pagada_con: "Pagada con la tarjeta" } : {}) },
        factura.tarjeta
          // R31: la pagó la tarjeta de crédito de la empresa: su deuda ya pasó del proveedor a la tarjeta.
          ? `La factura ${factura.numero} está «Pagada con la tarjeta» de la empresa (extracto con corte del ${factura.tarjeta}): no se le paga otra vez al proveedor. Si este pago es de otra factura, corrija la referencia en el archivo; si se giró de más, pida la devolución al proveedor.`
          : `La factura ${factura.numero} ya tiene un egreso que la paga. Revise si este pago es de otra factura y corrija la referencia en el archivo, o descártelo si se giró dos veces y pida la devolución al proveedor.`,
      );
    } else if (magnitud(cruce.diferencia) <= v.tolerancia) {
      proponer(pago, v, [{ factura, valor: pago.valor, saldoAntes: factura.saldo }], `Por referencia: el pago nombra la factura ${factura.numero}`, null);
    } else {
      salidas[pago.orden] = excepcion(
        pago.fuente, "diferencia_fuera_de_tolerancia", `:${pago.llave}`, pago.fecha.slice(0, 7),
        { ...base, valor_pagado: formatoPesos(pago.valor), neto_por_pagar: formatoPesos(factura.saldo), diferencia: formatoPesos(cruce.diferencia), tolerancia: formatoPesos(v.tolerancia), como_se_calcula: cuentaDeFactura(factura) },
        `El pago nombra la factura ${factura.numero} y no coincide con lo que se le debe (el total menos la retención en la fuente). Revise si es un abono, si faltó practicar la retención o si el valor quedó mal en el archivo; corrija y vuelva a procesar.`,
      );
    }
  }

  // --- Pasos 2 y 3: valor igual al saldo de una factura, y suma exacta de dos o tres -----------------
  const describir = (cruce: Cruce, numeros: string): string =>
    cruce.tipo === "valor" ? `Por valor: el pago no nombra la factura y su valor es lo que se debe de ${numeros}` : `Por suma: el pago cubre exactamente lo que se debe de ${numeros}`;
  for (const paso of ["valor", "suma"] as const) {
    for (const pago of pendientes()) {
      const v = vigentes.get(pago);
      if (!v) continue;
      const abiertas = delProveedor(pago).filter((f) => f.saldo > v.tolerancia);
      const cruce = cruzar(partidaDe(pago), abiertas.map(comoPartida), { ventanaDias: null, tolerancia: v.tolerancia, pasos: [paso], preferir: "antigua" });
      if (!cruce) continue;
      const halladas = cruce.candidatas.map((c) => facturas.find((f) => f.llave === c.id)).filter((f): f is Factura => f !== undefined);
      const aplicaciones = halladas.map((factura) => ({ factura, valor: halladas.length === 1 ? pago.valor : factura.saldo, saldoAntes: factura.saldo }));
      proponer(pago, v, aplicaciones, describir(cruce, halladas.map((f) => f.numero).join(", ")), null);
    }
  }

  // --- Lo que no cruzó: anticipo si hay regla; si no, pago sin factura -------------------------------
  for (const pago of pendientes()) {
    const v = vigentes.get(pago);
    if (!v) continue;
    const regla = nombreDe.has(pago.nit) ? reglaDeAnticipo(reglasDeSede(entrada.reglas, pago.sede.id), pago.nit) : undefined;
    if (regla) {
      proponer(pago, v, [], "No cruzó con ninguna factura: la regla lo marca como anticipo", regla);
      continue;
    }
    const abiertas = delProveedor(pago).filter((f) => f.saldo > v.tolerancia);
    salidas[pago.orden] = excepcion(
      pago.fuente, "pago_sin_factura", `:${pago.llave}`, pago.fecha.slice(0, 7),
      {
        ...detalleDe(pago),
        razon: !nombreDe.has(pago.nit)
          ? "El proveedor no está en el catálogo de terceros"
          : abiertas.length === 0
            ? "El proveedor no tiene facturas por pagar en esta sede a la fecha del pago"
            : `Ninguna factura por pagar de este proveedor coincide con el pago, ni sola ni sumando hasta tres (por pagar: ${abiertas.map((f) => `${f.numero} ${formatoPesos(f.saldo)}`).join(", ")})`,
      },
      "Pida la factura al proveedor y cárguela en Compras, o indique que es un anticipo creando la regla del proveedor; después vuelva a procesar este archivo.",
    );
  }

  const resultado: ResultadoMotor = { propuestas: [...deAnticipos.propuestas], excepciones: [...deAnticipos.excepciones] };
  for (const salida of salidas) {
    if (!salida) continue;
    if ("propuesta" in salida) resultado.propuestas.push(salida.propuesta);
    else resultado.excepciones.push(salida.excepcion);
  }
  return resultado;
}
