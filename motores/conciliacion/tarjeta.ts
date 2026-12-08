// R31 · La tarjeta de crédito de la empresa. Función pura: sin red, sin reloj y sin base.
// El extracto (D117 [S], docs/v3.md, «Supuestos de datos») es de toda la empresa: fecha,comercio,valor,cuotas,tipo, con
// el valor en pesos (positivo es cargo, negativo pago) y el tipo compra, interes, cuota_manejo o pago.
//   · Cada compra se cruza con una factura de compra que World Office ya causó (prohibición 10: no se causa otra vez):
//     mismo valor (su total o lo que le queda por pagar), a cruce.ventana_dias días o menos de su fecha, y el comercio
//     del extracto con el nombre del proveedor. La que no cruza queda «Sin factura»; la que tiene dos candidatas, dos
//     cargos iguales el mismo día o un valor distinto a lo que se le debe al proveedor va a revisión.
//   · Una nota de contabilidad por corte (tipo interno CC, sale como NC por crearDocContable): por cada compra cruzada,
//     el traslado de la deuda (débito a proveedores con el proveedor, crédito a la tarjeta con el banco, en el centro de
//     costo de la sede de la factura), y los intereses y la cuota de manejo (débito a su gasto, crédito a la tarjeta, en
//     el centro de costo del parámetro tarjeta.centro_costo [S]). Cuentas de ejemplo en Parámetros (D78, sin contador).
//   · El pago de la tarjeta no va en la nota: lo trae el extracto del banco (R33). Una sola vez, en un solo lugar.
//   · La nota lleva en sus datos las facturas y lo aplicado a cada una (como el cruce de un anticipo, R30): con eso
//     Egresos (motores/egresos/facturas.ts) no propone pagar al proveedor lo que ya pagó la tarjeta.
//   · Todo queda en un reporte de toda la empresa, «Tarjeta de crédito»: cada línea, qué pasó y de dónde salió.
import { diasEntre, numerarOcurrencias } from "../../nucleo/cruce";
import { comoExistente } from "../existentes";
import { CERO, formatoPesos, sumar, type Centavos } from "../../nucleo/dinero";
import { facturasAbiertas, objeto, texto, type Factura } from "../egresos/facturas";
import { esFecha, lectorDeParametros, leerCsv, leerEntero, normalizar, ParametroFaltante, pesosDe } from "../lectura";
import type { EntradaMotor, ExcepcionPropuesta, FilaReporte, FuenteEntrada, LineaPropuesta, ResultadoMotor } from "../tipos";

export const TIPO_EXTRACTO_TARJETA = "extracto_tarjeta";
const COLUMNAS = ["fecha", "comercio", "valor", "cuotas", "tipo"] as const;
const TIPOS = ["compra", "interes", "cuota_manejo", "pago"] as const;
type TipoDeLinea = (typeof TIPOS)[number];

interface LineaDeTarjeta {
  k: number;
  fecha: string;
  comercio: string;
  valor: Centavos; // con signo, como viene
  cuotas: string;
  tipo: TipoDeLinea;
}

// Lo que no ayuda a reconocer a un comercio: puntuación, la forma de la sociedad y los artículos.
const SOBRAN = new Set(["SA", "SAS", "ESP", "LTDA", "S", "A", "E", "P", "DE", "DEL", "LA", "EL", "LOS", "LAS", "Y"]);
const palabras = (nombre: string): string[] => normalizar(nombre).replace(/[^A-Z0-9 ]/g, " ").split(" ").filter((p) => p !== "" && !SOBRAN.has(p));
// El comercio del extracto y el nombre del proveedor: todas las palabras del más corto están en el otro.
export function mismoComercio(comercio: string, proveedor: string): boolean {
  const [a, b] = [palabras(comercio), palabras(proveedor)];
  if (a.length === 0 || b.length === 0) return false;
  const [corto, largo] = a.length <= b.length ? [a, b] : [b, a];
  return corto.every((p) => largo.includes(p));
}

function leer(fuente: FuenteEntrada): { lineas: LineaDeTarjeta[] } | { motivo: string } {
  const csv = leerCsv(fuente.contenido, COLUMNAS);
  if (!csv.legible) return { motivo: csv.motivo };
  const lineas: LineaDeTarjeta[] = [];
  for (const [k, fila] of csv.filas.entries()) {
    const fecha = fila["fecha"] ?? "";
    const valor = pesosDe(fila["valor"] ?? "");
    const tipo = fila["tipo"] ?? "";
    if (!esFecha(fecha)) return { motivo: `La fila ${k + 2} trae una fecha que no es AAAA-MM-DD: «${fecha}»` };
    if (valor === null || valor === CERO) return { motivo: `La fila ${k + 2} trae un valor que no es un número de pesos distinto de cero: «${fila["valor"] ?? ""}»` };
    if (!(TIPOS as readonly string[]).includes(tipo)) return { motivo: `La fila ${k + 2} trae un tipo que no es compra, interes, cuota_manejo ni pago: «${tipo}»` };
    if ((tipo === "pago") !== valor < 0n) return { motivo: `La fila ${k + 2} trae un ${tipo === "pago" ? "pago con valor positivo" : "cargo con valor negativo"}: los pagos van negativos y los cargos positivos` };
    lineas.push({ k, fecha, comercio: fila["comercio"] ?? "", valor, cuotas: fila["cuotas"] ?? "", tipo: tipo as TipoDeLinea });
  }
  return { lineas };
}

const QUE_ES: Record<TipoDeLinea, string> = { compra: "Compra", interes: "Intereses", cuota_manejo: "Cuota de manejo", pago: "Pago" };

export function procesarTarjeta(entrada: EntradaMotor, fuentes: readonly FuenteEntrada[], yaPropuestas: Set<string>): Required<Pick<ResultadoMotor, "propuestas" | "excepciones" | "reportes">> {
  const resultado: Required<Pick<ResultadoMotor, "propuestas" | "excepciones" | "reportes">> = { propuestas: [], excepciones: [], reportes: [] };
  if (fuentes.length === 0) return resultado;
  const nombreDe = new Map(entrada.catalogo.filter((c) => c.tipo === "tercero").map((c) => [c.codigo, c.nombre]));
  const sedeDe = new Map(entrada.sedes.map((s) => [s.id, s]));
  // Las facturas con lo que les queda por pagar (las mismas cuentas que Egresos): las de un CE, una nota crédito, un
  // anticipo o una tarjeta anterior ya traen su saldo rebajado.
  const facturas = facturasAbiertas(entrada).filter((f) => !f.partida);

  // La llave de una línea no depende del archivo: el mismo extracto cargado otra vez no abre otra excepción.
  const excepcion = (fuente: FuenteEntrada, motivo: string, sufijo: string, periodo: string, detalle: Record<string, string>, siguiente_accion: string, porLinea = false): void => {
    const llave = porLinea ? `${motivo}:${sufijo}` : `${motivo}:${fuente.id}${sufijo}`;
    if (resultado.excepciones.some((x) => x.llave === llave)) return;
    const nueva: ExcepcionPropuesta = { motivo, sede_id: null, modulo: "conciliacion", periodo, fuente_id: fuente.id, detalle, siguiente_accion, llave };
    resultado.excepciones.push(nueva);
  };

  for (const fuente of fuentes) {
    const lectura = leer(fuente);
    if ("motivo" in lectura) {
      excepcion(fuente, "fuente_ilegible", "", fuente.periodo, { archivo: fuente.nombre, razon: lectura.motivo },
        "Cargue de nuevo el extracto de la tarjeta con las columnas fecha, comercio, valor, cuotas y tipo (compra, interes, cuota_manejo o pago); este no se pudo leer.");
      continue;
    }
    const lineas = lectura.lineas;
    const tomadas = new Set<string>(); // facturas que ya cruzó una compra de este extracto
    if (lineas.length === 0) continue;
    const corte = lineas.map((l) => l.fecha).reduce((a, b) => (b > a ? b : a));
    const periodo = corte.slice(0, 7);
    // Las notas que ya salieron de este corte (procesado antes, o el mismo extracto cargado otra vez): lo que tienen no
    // se propone dos veces (prohibición 6). Lo que cruzó después (una factura que estaba en «Necesita atención») va en
    // otra nota del mismo corte, como un lote tardío del datáfono.
    // También lo propuesto en esta misma corrida (dos copias del extracto pendientes a la vez), y por el mes del corte:
    // un extracto corregido con una línea posterior no vuelve a proponer los cargos.
    const delMes = (d: { estado: string; explicacion: Record<string, unknown> }): boolean => !["descartado", "rechazado", "reversado"].includes(d.estado) && texto(objeto(d.explicacion["datos"])["tipo"]) === "tarjeta_credito" && texto(objeto(d.explicacion["datos"])["corte"]).slice(0, 7) === periodo;
    const previas = [...entrada.existentes, ...resultado.propuestas.map((p) => comoExistente(p))].filter(delMes);
    const enPrevias = new Map<string, string>(); // llave de la factura → valor aplicado, en centavos
    for (const d of previas) {
      const datos = objeto(d.explicacion["datos"]);
      const aplicado = texto(datos["aplicado"]).split(",");
      texto(datos["facturas"]).split(",").filter((x) => x !== "").forEach((f, k) => enPrevias.set(f, aplicado[k] ?? ""));
    }
    const cargosPrevios = previas.some((d) => texto(objeto(d.explicacion["datos"])["cargos"]) === "si");
    const base = `tarjeta:${corte}`;
    let llave = base;
    for (let n = 2; yaPropuestas.has(llave); n += 1) llave = `${base}:${n}`;

    let leerParametro: (clave: string) => string;
    let ventana: number;
    try {
      leerParametro = lectorDeParametros(entrada.parametros, corte);
      ventana = Number(leerEntero(leerParametro, "cruce.ventana_dias"));
    } catch (error) {
      if (!(error instanceof ParametroFaltante)) throw error;
      excepcion(fuente, "parametro_sin_vigencia", `:${error.clave}`, periodo, { parametro: error.clave, razon: error.razon, fecha: corte, archivo: fuente.nombre }, `Registre el parámetro ${error.clave} con vigencia desde esa fecha o antes, y vuelva a procesar.`);
      continue;
    }

    // --- Cada compra con su factura ---------------------------------------------------------------
    const cruzadas: { linea: LineaDeTarjeta; factura: Factura }[] = [];
    const filas: FilaReporte[] = [];
    const queDe = new Map<number, { que: string; deDonde: string }>();
    const clave = (l: LineaDeTarjeta): string => `${l.fecha}|${normalizar(l.comercio)}|${l.valor.toString()}`;
    // La llave de la excepción de una línea: su contenido y su ocurrencia entre las iguales, no su posición en el archivo.
    const ocurrencias = numerarOcurrencias(lineas, (l) => clave(l));
    const deLinea = (l: LineaDeTarjeta): string => `${periodo}:${l.fecha}:${normalizar(l.comercio)}:${l.valor.toString()}:${ocurrencias[lineas.indexOf(l)] ?? 1}`;
    const repetidas = new Map<string, number>();
    for (const l of lineas) if (l.tipo === "compra") repetidas.set(clave(l), (repetidas.get(clave(l)) ?? 0) + 1);
    const revisar = (l: LineaDeTarjeta, razon: string, siguiente: string, extra: Record<string, string> = {}): void => {
      excepcion(fuente, "tarjeta_por_revisar", deLinea(l), periodo, { fecha: l.fecha, comercio: l.comercio, valor: formatoPesos(l.valor), razon, ...extra }, siguiente, true);
      queDe.set(l.k, { que: "Por revisar", deDonde: razon });
    };

    for (const l of lineas.filter((x) => x.tipo === "compra")) {
      if ((repetidas.get(clave(l)) ?? 0) > 1) {
        revisar(l, "El extracto trae dos cargos iguales el mismo día, del mismo comercio y por el mismo valor", "Confirme con el banco si son dos compras o un cargo repetido. Si son dos, cruce cada una con su factura; si es repetido, reclámelo al banco. Ninguna entra a la nota mientras tanto.");
        continue;
      }
      // La factura a cruce.ventana_dias días o menos de la compra, antes o después (una compra en línea se factura al otro día).
      const enFechas = (fecha: string): boolean => Math.abs(diasEntre(fecha, l.fecha)) <= ventana;
      const delProveedor = (nit: string): boolean => mismoComercio(l.comercio, nombreDe.get(nit) ?? "");
      // Ya va en una nota anterior de este corte.
      const previa = facturas.find((f) => !tomadas.has(f.llave) && enPrevias.get(f.llave) === l.valor.toString() && enFechas(f.fecha) && delProveedor(f.nit));
      if (previa) {
        tomadas.add(previa.llave);
        queDe.set(l.k, { que: `Cruzada con la factura ${previa.numero}${sedeDe.get(previa.sede_id) ? ` (${sedeDe.get(previa.sede_id)?.nombre ?? ""})` : ""}, en una nota ya propuesta`, deDonde: `Factura del ${previa.fecha} por ${formatoPesos(previa.total)}: ya pasó del proveedor a la tarjeta` });
        continue;
      }
      const candidatas = facturas.filter((f) => !tomadas.has(f.llave) && (f.total === l.valor || f.saldo === l.valor) && enFechas(f.fecha));
      const delComercio = candidatas.filter((f) => delProveedor(f.nit));
      if (delComercio.length === 0) {
        // La factura está en World Office pero todavía no es un documento: sigue en «Necesita atención» de Compras.
        const enAtencion = (entrada.comprasDeWorldOffice ?? []).filter((c) => c.total === l.valor && enFechas(c.fecha) && delProveedor(c.nit) && !facturas.some((f) => f.numero === c.numero && f.nit === c.nit));
        if (enAtencion.length > 0) {
          revisar(l, `La factura ${enAtencion.map((c) => c.numero).join(" o ")} está en World Office, pero sigue en «Necesita atención» de Compras`,
            "Resuelva esa factura en Compras, «Necesita atención», y procese otra vez la tarjeta: entra a la nota del mismo corte.", { factura: enAtencion.map((c) => c.numero).join(", ") });
          queDe.set(l.k, { que: `Llegó la factura ${enAtencion.map((c) => c.numero).join(" o ")}, en «Necesita atención» de Compras`, deDonde: "Se cruza cuando Compras la resuelva" });
          continue;
        }
        const razon = candidatas.length > 0
          ? `Hay una factura por ese valor y en esas fechas (${candidatas.map((f) => f.numero).join(", ")}), pero el comercio del extracto no es su proveedor`
          : `Ninguna factura de compra que World Office causó trae ese valor a ${ventana} días o menos de la compra`;
        excepcion(fuente, "tarjeta_sin_factura", deLinea(l), periodo, { fecha: l.fecha, comercio: l.comercio, valor: formatoPesos(l.valor), razon },
          "Pida la factura al comercio: cuando World Office la cause, procese otra vez. Si el comercio no factura (un restaurante sin factura electrónica, por ejemplo), haga un documento soporte en Compras.", true);
        queDe.set(l.k, { que: "Sin factura", deDonde: razon });
        continue;
      }
      if (delComercio.length > 1) {
        revisar(l, `Dos facturas pueden ser la de esta compra: ${delComercio.map((f) => `${f.numero} del ${f.fecha}`).join(" y ")}`, "Vea en el comprobante de la tarjeta cuál factura pagó y descarte el cruce que no es; después procese otra vez.");
        continue;
      }
      const factura = delComercio[0]!;
      if (factura.saldo !== l.valor) {
        revisar(l, `La tarjeta pagó ${formatoPesos(l.valor)} y a la factura ${factura.numero} le quedan ${formatoPesos(factura.saldo)} por pagar al proveedor`,
          factura.saldo === CERO
            ? `La factura ${factura.numero} ya tiene otro pago. Revise si se pagó dos veces y pida la devolución al proveedor.`
            : "Revise con el contador la retención o el pago parcial de esa factura: la nota solo pasa a la tarjeta lo que se le debe al proveedor.",
          { factura: factura.numero });
        continue;
      }
      tomadas.add(factura.llave);
      cruzadas.push({ linea: l, factura });
      const sede = sedeDe.get(factura.sede_id)?.nombre ?? "";
      queDe.set(l.k, { que: `Cruzada con la factura ${factura.numero}${sede === "" ? "" : ` (${sede})`}`, deDonde: `Factura del ${factura.fecha} por ${formatoPesos(factura.total)}, de ${nombreDe.get(factura.nit) ?? `NIT ${factura.nit}`}: pasa del proveedor a la tarjeta` });
    }

    const intereses = sumar(CERO, ...lineas.filter((l) => l.tipo === "interes").map((l) => l.valor));
    const cuota = sumar(CERO, ...lineas.filter((l) => l.tipo === "cuota_manejo").map((l) => l.valor));
    // Los cargos del banco van una sola vez por corte, en la primera nota.
    const [interesesNuevos, cuotaNueva] = cargosPrevios ? [CERO, CERO] : [intereses, cuota];
    for (const l of lineas) {
      if (l.tipo === "interes" || l.tipo === "cuota_manejo") queDe.set(l.k, { que: cargosPrevios ? "En la nota del mes, ya propuesta" : "En la nota del mes", deDonde: `${QUE_ES[l.tipo]} del extracto` });
      if (l.tipo === "pago") queDe.set(l.k, { que: "Pago a la tarjeta: lo trae el extracto del banco, no va en la nota", deDonde: "Una sola vez, en un solo lugar: Conciliación lo cruza en el extracto de la cuenta que pagó" });
    }

    // --- La nota del mes --------------------------------------------------------------------------
    let nota = "";
    try {
      const cuentas = { proveedores: leerParametro("cuenta.proveedores"), tarjeta: leerParametro("cuenta.tarjeta_credito"), intereses: leerParametro("cuenta.intereses_financieros"), manejo: leerParametro("cuenta.gasto_bancario") };
      const banco = leerParametro("tercero.banco");
      const centroDeLaTarjeta = leerParametro("tarjeta.centro_costo");
      const sedeDeLaTarjeta = entrada.sedes.find((s) => s.centro_costo_wo === centroDeLaTarjeta);
      if (!sedeDeLaTarjeta) throw new ParametroFaltante("tarjeta.centro_costo", `ninguna sede tiene el centro de costo ${centroDeLaTarjeta}`);
      const linea = (cuenta: string, tercero: string, centro: string, descripcion: string, debito: Centavos, credito: Centavos, detalle: string): LineaPropuesta => ({
        cuenta, tercero, centro_costo: centro, descripcion, debito, credito, explicacion: { origen: "parametro", detalle },
      });
      const lineasDeLaNota: LineaPropuesta[] = [];
      for (const { linea: l, factura } of cruzadas) {
        const centro = sedeDe.get(factura.sede_id)?.centro_costo_wo ?? centroDeLaTarjeta;
        lineasDeLaNota.push(
          linea(cuentas.proveedores, factura.nit, centro, `Factura ${factura.numero} pagada con la tarjeta el ${l.fecha}`, l.valor, CERO, "Cuenta del parámetro cuenta.proveedores: la factura ya no se le debe al proveedor"),
          linea(cuentas.tarjeta, banco, centro, `Factura ${factura.numero} pagada con la tarjeta el ${l.fecha}`, CERO, l.valor, "Cuenta del parámetro cuenta.tarjeta_credito: ahora se le debe a la tarjeta"),
        );
      }
      if (interesesNuevos !== CERO) lineasDeLaNota.push(linea(cuentas.intereses, banco, centroDeLaTarjeta, `Intereses de la tarjeta, corte del ${corte}`, interesesNuevos, CERO, "Cuenta del parámetro cuenta.intereses_financieros"));
      if (cuotaNueva !== CERO) lineasDeLaNota.push(linea(cuentas.manejo, banco, centroDeLaTarjeta, `Cuota de manejo de la tarjeta, corte del ${corte}`, cuotaNueva, CERO, "Cuenta del parámetro cuenta.gasto_bancario"));
      const cargos = sumar(interesesNuevos, cuotaNueva);
      if (cargos !== CERO) lineasDeLaNota.push(linea(cuentas.tarjeta, banco, centroDeLaTarjeta, `Intereses y cuota de manejo, corte del ${corte}`, CERO, cargos, "Cuenta del parámetro cuenta.tarjeta_credito"));
      const total = sumar(CERO, ...lineasDeLaNota.map((x) => x.debito));
      if (total !== CERO) {
        yaPropuestas.add(llave);
        const numeros = cruzadas.map((c) => c.factura.numero);
        resultado.propuestas.push({
          sede_id: sedeDeLaTarjeta.id, modulo: "conciliacion", periodo, fecha: corte, clase: "contable", tipo_documento: "CC", tercero: banco,
          llave_origen: llave, fuente_id: fuente.id, regla_id: null, total, lineas: lineasDeLaNota,
          explicacion: {
            campos: [
              { campo: "Sede", valor: sedeDeLaTarjeta.nombre, origen: "parametro", detalle: `La sede que lleva la tarjeta (parámetro tarjeta.centro_costo, ${centroDeLaTarjeta}). Supuesto` },
              { campo: "Centro de costo", valor: centroDeLaTarjeta, origen: "parametro", detalle: "El de los intereses y la cuota de manejo; cada compra va en el centro de costo de la sede de su factura" },
              // «Liquidación» es un campo de soporte (nucleo/palabras.ts): de ahí sale el concepto del documento en World Office.
              { campo: "Liquidación", valor: `Tarjeta de crédito, corte del ${corte}`, origen: "fuente", detalle: `Extracto ${fuente.nombre}` },
              { campo: "Tercero", valor: nombreDe.get(banco) ?? banco, origen: "parametro", detalle: "El banco de la tarjeta (parámetro tercero.banco)" },
              { campo: "Fecha", valor: corte, origen: "fuente", detalle: "La del corte: la última línea del extracto" },
              { campo: "Compras cruzadas", valor: formatoPesos(sumar(CERO, ...cruzadas.map((c) => c.linea.valor))), origen: "calculo",
                detalle: cruzadas.length === 0 ? "Ninguna compra del extracto cruzó con una factura" : cruzadas.map((c) => `${c.factura.numero} (${nombreDe.get(c.factura.nit) ?? c.factura.nit}) del ${c.linea.fecha}: ${formatoPesos(c.linea.valor)}`).join(" · ") },
              { campo: "Intereses", valor: formatoPesos(interesesNuevos), origen: "fuente", detalle: cargosPrevios ? "Ya van en la primera nota de este corte" : "Del extracto (tipo interes)" },
              { campo: "Cuota de manejo", valor: formatoPesos(cuotaNueva), origen: "fuente", detalle: cargosPrevios ? "Ya va en la primera nota de este corte" : "Del extracto (tipo cuota_manejo)" },
              { campo: "Cuenta", valor: [cuentas.proveedores, cuentas.tarjeta, cuentas.intereses, cuentas.manejo].join(", "), origen: "parametro", detalle: "Cada compra pasa de proveedores a la tarjeta; intereses y cuota de manejo al gasto, contra la tarjeta. El pago de la tarjeta no va aquí: sale del extracto del banco. Supuesto sin validar por un contador" },
            ],
            alertas: [],
            datos: { tipo: "tarjeta_credito", corte, cargos: cargos === CERO ? "no" : "si", facturas: cruzadas.map((c) => c.factura.llave).join(","), aplicado: cruzadas.map((c) => c.linea.valor.toString()).join(","), numeros: numeros.join(",") },
          },
        });
        nota = ` La nota del mes es por ${formatoPesos(total)}.`;
      }
    } catch (error) {
      if (!(error instanceof ParametroFaltante)) throw error;
      excepcion(fuente, "parametro_sin_vigencia", `:${error.clave}`, periodo, { parametro: error.clave, razon: error.razon, fecha: corte, archivo: fuente.nombre }, `Registre el parámetro ${error.clave} con vigencia desde esa fecha o antes, y vuelva a procesar.`);
    }

    for (const l of lineas) {
      const q = queDe.get(l.k) ?? { que: "Por revisar", deDonde: "" };
      filas.push({ Fecha: l.fecha, Comercio: l.comercio, Valor: formatoPesos(l.valor), "Qué es": QUE_ES[l.tipo], "Qué pasó": q.que, "De dónde sale": q.deDonde });
    }
    const sinFactura = lineas.filter((l) => queDe.get(l.k)?.que === "Sin factura");
    const enRevision = lineas.filter((l) => l.tipo === "compra" && !queDe.get(l.k)?.que.startsWith("Cruzada") && queDe.get(l.k)?.que !== "Sin factura");
    const todasCruzadas = lineas.filter((l) => queDe.get(l.k)?.que.startsWith("Cruzada"));
    const cuantas = (n: number, una: string, varias: string): string => `${n} ${n === 1 ? una : varias}`;
    resultado.reportes.push({
      sede_id: null, periodo, titulo: "Tarjeta de crédito",
      nota: `Extracto con corte del ${corte}: ${cuantas(todasCruzadas.length, "compra cruzada", "compras cruzadas")} por ${formatoPesos(sumar(CERO, ...todasCruzadas.map((l) => l.valor)))}, ${cuantas(sinFactura.length, "sin factura", "sin factura")} por ${formatoPesos(sumar(CERO, ...sinFactura.map((l) => l.valor)))}${enRevision.length > 0 ? `, ${cuantas(enRevision.length, "por revisar", "por revisar")}` : ""} e intereses y cuota de manejo por ${formatoPesos(sumar(intereses, cuota))}.${nota} Cuentas de ejemplo, en Parámetros.`,
      filas,
    });
  }
  return resultado;
}
