// Motor de impuestos. Función pura: sin red, sin reloj y sin base.
// AVISO: cálculo sin validar por un contador. Las tarifas de ICA sembradas son de ejemplo, no las reales, y el
// régimen de Cecilia frente al impuesto al consumo es un supuesto.
// No recibe archivos propios: usa las ventas por plato que cada sede carga en Inventarios, y lee los documentos que
// ya registraron Compras (retenciones practicadas a proveedores) y Conciliación (retenciones que practicó el datáfono).
//   · ICA: ingresos del mes de la sede (la suma de sus ventas, sin impuesto al consumo) por la tarifa de su
//     municipio (`ica.tarifa.<código del municipio>`), que rige al último día del mes. Propone la causación por sede:
//     gasto de ICA contra ICA por pagar. Sin tarifa para el municipio: excepción «municipio sin tarifa».
//   · Diferencias: un reporte por sede con lo esperado según los parámetros contra lo registrado, para la retención
//     en la fuente y la de ICA del datáfono, la retención practicada en compras y el impuesto al consumo de las
//     ventas. Cada diferencia sale además como excepción, con su valor.
// Alcance (docs/prd.md, «Límites declarados»): causación mensual y reporte. No hace declaraciones, calendario de
// vencimientos ni medios magnéticos.
import { CERO, centavos, formatoPesos, redondear, restar, sumar, tasa, type Centavos, type ReglaRedondeo } from "../../nucleo/dinero";
import { CONCEPTO_IMPOCONSUMO_WO, CONCEPTO_RETEFUENTE_WO } from "../../nucleo/impuestos-empresa";
import { municipioEn } from "../../nucleo/sedes";
import { esFecha, finDeMes, lectorDeParametros, leerCsv, leerRedondeo, leerTarifa, ParametroFaltante, parametroVigente, pesosDe } from "../lectura";
import type { DocumentoExistente, EntradaMotor, ExcepcionPropuesta, FilaReporte, FuenteEntrada, ResultadoMotor, SedeEntrada } from "../tipos";

export const AVISO_DE_IMPUESTOS = "Cálculo sin validar por un contador";
const COLUMNAS_DE_VENTAS = ["fecha", "total", "impoconsumo"] as const;

interface Venta {
  fecha: string;
  total: Centavos;
  impoconsumo: Centavos;
}

const texto = (valor: unknown): string => (typeof valor === "string" ? valor : "");
const objeto = (valor: unknown): Record<string, unknown> => (typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {});

// «$ 1.234.567» → centavos. Es el inverso de formatoPesos, para leer un valor que otro motor dejó escrito.
export function pesosEscritos(escrito: string): Centavos | null {
  const partes = /^(-?)\$ (\d{1,3}(?:\.\d{3})*)(?:,(\d{2}))?$/.exec(escrito.trim());
  if (!partes) return null;
  const valor = BigInt((partes[2] ?? "0").replace(/\./g, "")) * 100n + BigInt(partes[3] ?? "0");
  return centavos(partes[1] === "-" ? -valor : valor);
}

const campoDe = (doc: DocumentoExistente, campo: string): string => {
  const campos = doc.explicacion["campos"];
  if (!Array.isArray(campos)) return "";
  const hallado = campos.find((c) => objeto(c)["campo"] === campo);
  return texto(objeto(hallado)["valor"]);
};

// R40 · El auxiliar por cuenta que exporta World Office (formato de R23 y R25, separado por punto y coma, con los
// valores en pesos con coma decimal). Nulo si no se puede leer.
// R41: la fecha (AAAA-MM-DD) dice el mes del renglón; sin la columna, el mes es el de la carga.
export interface RenglonDelAuxiliar { fecha: string; numero: string; cuenta: string; centro_costo: string; debito: Centavos; credito: Centavos }
const COLUMNAS_DEL_AUXILIAR = ["prefijo", "numero", "cuenta", "centro_costo", "debito", "credito"] as const;
function valorDelAuxiliar(escrito: string): Centavos | null {
  const partes = /^(-?)(\d+)(?:,(\d{1,2}))?$/.exec(escrito.trim().replace(/\./g, ""));
  if (!partes) return null;
  const valor = BigInt(partes[2] ?? "0") * 100n + BigInt((partes[3] ?? "").padEnd(2, "0") || "0");
  return centavos(partes[1] === "-" ? -valor : valor);
}
export function leerAuxiliar(contenido: string): RenglonDelAuxiliar[] | null {
  const lineas = contenido.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  const encabezado = (lineas[0] ?? "").split(";").map((c) => c.trim().toLowerCase());
  if (COLUMNAS_DEL_AUXILIAR.some((c) => !encabezado.includes(c))) return null;
  const renglones: RenglonDelAuxiliar[] = [];
  for (const linea of lineas.slice(1)) {
    const celdas = linea.split(";");
    if (celdas.length !== encabezado.length) return null;
    const de = (columna: string): string => (celdas[encabezado.indexOf(columna)] ?? "").trim();
    const debito = valorDelAuxiliar(de("debito"));
    const credito = valorDelAuxiliar(de("credito"));
    if (debito === null || credito === null) return null;
    let fecha = "";
    if (encabezado.includes("fecha")) {
      const partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(de("fecha"));
      if (!partes || !esFecha(`${partes[3]}-${partes[2]}-${partes[1]}`)) return null;
      fecha = `${partes[3]}-${partes[2]}-${partes[1]}`;
    }
    renglones.push({ fecha, numero: de("prefijo") === "" ? de("numero") : `${de("prefijo")}-${de("numero")}`, cuenta: de("cuenta"), centro_costo: de("centro_costo"), debito, credito });
  }
  return renglones;
}

// R41 · Los cruces contra lo contabilizado en World Office (D121 [S]): sus conceptos en el reporte y en las excepciones
// están en nucleo/impuestos-empresa.ts, que los suma para toda la empresa.
export { CONCEPTO_IMPOCONSUMO_WO, CONCEPTO_RETEFUENTE_WO };
const AUXILIAR_ILEGIBLE = "El auxiliar por cuenta de World Office que se cargó no se puede leer: se esperan las columnas fecha (dd/mm/aaaa), prefijo, numero, cuenta, centro_costo, debito y credito, separadas por punto y coma. Cárguelo otra vez en Impuestos.";
const FALTA_EL_AUXILIAR = "Falta cargar en Impuestos el auxiliar por cuenta de World Office del mes para saber cuánto contabilizó.";

export function procesarImpuestos(entrada: EntradaMotor): ResultadoMotor {
  const resultado: ResultadoMotor = { propuestas: [], excepciones: [], reportes: [] };
  const reportes = resultado.reportes ?? [];
  const vivos = entrada.existentes.filter((d) => d.estado !== "descartado");
  const yaPropuestas = new Set(vivos.map((d) => d.llave_origen));
  const todas = [...(entrada.contexto ?? []), ...entrada.fuentes];
  const mesGeneral = todas.map((f) => f.periodo).sort().at(-1);
  if (mesGeneral === undefined) return resultado;

  // R40: el auxiliar por cuenta de World Office (de toda la empresa), por mes. Si se cargó más de una vez, manda el último.
  // R41: el mes sale de la fecha de cada renglón (quien lo carga en Impuestos lo carga el mes en que está, no el que
  // exportó); sin la columna fecha, es el de la carga.
  const auxiliarDelMes = new Map<string, RenglonDelAuxiliar[]>();
  const auxiliarIlegible = new Set<string>();
  for (const f of todas.filter((x) => x.tipo === "auxiliar_cuenta")) {
    const renglones = leerAuxiliar(f.contenido);
    if (!renglones) {
      auxiliarIlegible.add(f.periodo);
      continue;
    }
    const porMes = new Map<string, RenglonDelAuxiliar[]>();
    for (const r of renglones) {
      const delMes = r.fecha === "" ? f.periodo : r.fecha.slice(0, 7);
      porMes.set(delMes, [...(porMes.get(delMes) ?? []), r]);
    }
    for (const [delMes, deEse] of porMes) auxiliarDelMes.set(delMes, deEse);
  }

  // Las excepciones de impuestos no llevan archivo: los archivos son de Inventarios y su estado no se toca.
  const excepcion = (motivo: string, sede: SedeEntrada, sufijo: string, periodo: string, detalle: Record<string, string>, siguiente_accion: string): void => {
    const nueva: ExcepcionPropuesta = { motivo, sede_id: sede.id, modulo: "impuestos", periodo, fuente_id: "", detalle, siguiente_accion, llave: `${motivo}:impuestos:${sede.id}${sufijo}` };
    if (!resultado.excepciones.some((x) => x.llave === nueva.llave)) resultado.excepciones.push(nueva);
  };

  for (const sede of entrada.sedes) {
    // --- Ventas de la sede, por mes --------------------------------------------------------------------
    const ventas: Venta[] = [];
    let ilegible: { fuente: FuenteEntrada; motivo: string } | null = null;
    for (const fuente of todas.filter((f) => f.sede_id === sede.id && f.tipo === "ventas")) {
      const csv = leerCsv(fuente.contenido, COLUMNAS_DE_VENTAS);
      if (!csv.legible) {
        ilegible = { fuente, motivo: csv.motivo };
        continue;
      }
      for (const [k, fila] of csv.filas.entries()) {
        const total = pesosDe(fila["total"] ?? "");
        const impoconsumo = pesosDe(fila["impoconsumo"] ?? "");
        const fecha = fila["fecha"] ?? "";
        if (!esFecha(fecha) || total === null || impoconsumo === null) {
          ilegible = { fuente, motivo: `La fila ${k + 2} no trae una fecha AAAA-MM-DD o sus valores no son pesos enteros` };
          break;
        }
        ventas.push({ fecha, total, impoconsumo });
      }
    }
    if (ilegible) {
      excepcion("fuente_ilegible", sede, `:${ilegible.fuente.nombre}`, ilegible.fuente.periodo, { archivo: ilegible.fuente.nombre, sede: sede.nombre, razon: ilegible.motivo, efecto: "No se causa el ICA de la sede mientras sus ventas no se puedan leer" },
        "Cargue de nuevo en Inventarios las ventas por plato de la sede, con las columnas fecha, plato, cantidad, precio_unitario, total e impoconsumo, y calcule otra vez.");
      continue;
    }
    const meses = [...new Set(ventas.map((v) => v.fecha.slice(0, 7)))].sort();

    // Una sede sin ventas todavía (recién abierta) también avisa si a su municipio le falta la tarifa.
    if (meses.length === 0) {
      const fecha = finDeMes(mesGeneral);
      if (!parametroVigente(entrada.parametros, fecha, `ica.tarifa.${municipioEn(sede, fecha)}`)) sinTarifa(sede, mesGeneral, fecha, null);
      continue;
    }

    for (const mes of meses) {
      const fecha = finDeMes(mes);
      const leer = lectorDeParametros(entrada.parametros, fecha);
      const delMes = ventas.filter((v) => v.fecha.startsWith(mes));
      const ingresos = sumar(...delMes.map((v) => v.total));
      const filas: FilaReporte[] = [];
      // #58: en los cruces contra World Office, `sin` es lo que World Office registró y la plataforma no pudo recalcular
      // (se suma a lo esperado y a lo registrado, no a la base): va aparte, para que esperado = base × tarifa + sin
      // recalcular se pueda rehacer a mano. La pantalla de la sede no lo muestra como columna (ya lo dice «cómo se calcula»).
      const fila = (concepto: string, base: Centavos | null, esperado: Centavos | null, registrado: Centavos | null, como: string, sin?: { valor: Centavos; cuantas: number }): void => {
        filas.push({
          concepto, base: base === null ? "" : formatoPesos(base), esperado: esperado === null ? "" : formatoPesos(esperado), registrado: registrado === null ? "" : formatoPesos(registrado),
          diferencia: esperado === null || registrado === null ? "" : formatoPesos(restar(registrado, esperado)), como_se_calcula: como,
          ...(sin ? { sin_recalcular: formatoPesos(sin.valor), sin_recalcular_cuantas: String(sin.cuantas) } : {}),
        });
      };
      const diferencia = (sufijo: string, concepto: string, documento: string, base: Centavos, esperado: Centavos, registrado: Centavos, como: string, siguiente: string): void =>
        excepcion("diferencia_de_retenciones", sede, sufijo, mes, { concepto, documento, sede: sede.nombre, base: formatoPesos(base), esperado: formatoPesos(esperado), registrado: formatoPesos(registrado), diferencia: formatoPesos(restar(registrado, esperado)), como_se_calcula: como }, siguiente);

      let redondeo: ReglaRedondeo;
      try {
        redondeo = leerRedondeo(leer);
      } catch (error) {
        if (!(error instanceof ParametroFaltante)) throw error;
        sinParametro(sede, mes, fecha, error);
        continue;
      }
      const porTarifa = (base: Centavos, decimal: string): Centavos => redondear(base * tasa(decimal).numerador, tasa(decimal).denominador, redondeo);

      // --- ICA del mes -----------------------------------------------------------------------------------
      const municipio = municipioEn(sede, fecha); // R27: el que rige al último día del mes
      const claveDeIca = `ica.tarifa.${municipio}`;
      const filaDeIca = parametroVigente(entrada.parametros, fecha, claveDeIca);
      if (!filaDeIca) {
        sinTarifa(sede, mes, fecha, ingresos);
        fila("ICA del mes", ingresos, null, null, `No hay tarifa de ICA para el municipio ${municipio} (parámetro ${claveDeIca}): está en «necesita atención».`);
      } else {
        try {
          const tarifa = leerTarifa(leer, claveDeIca);
          const ica = porTarifa(ingresos, tarifa);
          // R40: avisos y tableros, el complemento del ICA de la sede que tiene aviso: la tarifa del parámetro (15 %, Ley 14
          // de 1983, art. 37) sobre el ICA ya redondeado, redondeado una vez. Sin la tarifa, el ICA no se causa a medias.
          const conAviso = sede.tiene_aviso === true;
          const claveDeAvisos = "ica.avisos_tableros.tarifa";
          const tarifaDeAvisos = conAviso ? leerTarifa(leer, claveDeAvisos) : "";
          const avisos = conAviso ? porTarifa(ica, tarifaDeAvisos) : CERO;
          const total = sumar(ica, avisos);
          const normaDeAvisos = conAviso ? (parametroVigente(entrada.parametros, fecha, claveDeAvisos)?.fuente ?? "") : "";
          const cuentaDeAvisos = `${formatoPesos(ica)} × ${tarifaDeAvisos} = ${formatoPesos(avisos)}`;
          const llave = `ica:${sede.centro_costo_wo}:${mes}`;
          const norma = filaDeIca.fuente ?? "";
          const cuenta = `${formatoPesos(ingresos)} × ${tarifa} = ${formatoPesos(ica)}`;
          fila("ICA del mes", ingresos, ica, null, `Ingresos del mes por la tarifa del municipio ${municipio}: ${cuenta}.${conAviso ? ` Más avisos y tableros: ${cuentaDeAvisos}.` : ""} ${yaPropuestas.has(llave) ? "Su causación ya estaba propuesta" : "Su causación queda por revisar"}.`);
          if (!yaPropuestas.has(llave) && total !== CERO) {
            const gasto = leer("cuenta.ica_gasto");
            const porPagar = leer("cuenta.ica_por_pagar");
            const tercero = leer("tercero.empresa");
            const titulo = `ICA de ${mes} en el municipio ${municipio}`;
            yaPropuestas.add(llave);
            resultado.propuestas.push({
              sede_id: sede.id, modulo: "impuestos", periodo: mes, fecha, clase: "contable", tipo_documento: "CC", tercero, llave_origen: llave, fuente_id: null, regla_id: null, total,
              lineas: [
                { cuenta: gasto, tercero, centro_costo: sede.centro_costo_wo, descripcion: `${titulo}: gasto del mes`, debito: ica, credito: CERO, explicacion: { origen: "parametro", detalle: "Cuenta del parámetro cuenta.ica_gasto. Supuesto sin validar por un contador" } },
                ...(conAviso ? [{ cuenta: gasto, tercero, centro_costo: sede.centro_costo_wo, descripcion: `Avisos y tableros de ${mes} en el municipio ${municipio}: ${tarifaDeAvisos} del ICA`, debito: avisos, credito: CERO, explicacion: { origen: "parametro" as const, detalle: `${cuentaDeAvisos} (parámetro ${claveDeAvisos}). La sede tiene aviso. Cuenta del parámetro cuenta.ica_gasto. Supuesto sin validar por un contador` } }] : []),
                { cuenta: porPagar, tercero, centro_costo: sede.centro_costo_wo, descripcion: `${titulo}: por pagar al municipio`, debito: CERO, credito: total, explicacion: { origen: "parametro", detalle: "Cuenta del parámetro cuenta.ica_por_pagar. Supuesto sin validar por un contador" } },
              ],
              explicacion: {
                campos: [
                  { campo: "Aviso", valor: AVISO_DE_IMPUESTOS, origen: "calculo", detalle: `Es la causación mensual del impuesto de industria y comercio. No es la declaración. ${conAviso ? "Incluye avisos y tableros, porque la sede tiene aviso" : "No lleva avisos y tableros: la sede no tiene aviso"}; no incluye sobretasas ni descuentos.` },
                  { campo: "Sede", valor: sede.nombre, origen: "sede", detalle: "La sede de las ventas" },
                  { campo: "Centro de costo", valor: sede.centro_costo_wo, origen: "sede", detalle: `Centro de costo de la sede ${sede.nombre}` },
                  { campo: "Liquidación", valor: titulo, origen: "sede", detalle: `El municipio de la sede ${sede.nombre}, por su código` },
                  { campo: "Tercero", valor: tercero, origen: "parametro", detalle: "La propia empresa (parámetro tercero.empresa). Supuesto: el municipio no está creado como tercero" },
                  { campo: "Fecha", valor: fecha, origen: "calculo", detalle: "El último día del mes que se causa" },
                  { campo: "Ingresos del mes", valor: formatoPesos(ingresos), origen: "fuente", detalle: `La suma de las ventas de ${mes} cargadas en Inventarios (${delMes.length} renglones), sin el impuesto al consumo` },
                  { campo: "Tarifa de ICA", valor: tarifa, origen: "parametro", detalle: `Parámetro ${claveDeIca}, vigente desde el ${filaDeIca.vigente_desde.slice(0, 10)}. ${norma}` },
                  { campo: "ICA del mes", valor: formatoPesos(ica), origen: "calculo", detalle: `${cuenta}, redondeado una vez` },
                  conAviso
                    ? { campo: "Avisos y tableros", valor: formatoPesos(avisos), origen: "parametro", detalle: `La sede tiene aviso (se cambia en Sedes): ${cuentaDeAvisos}, redondeado una vez. Parámetro ${claveDeAvisos}, vigente al ${fecha}. ${normaDeAvisos}` }
                    : { campo: "Avisos y tableros", valor: "No aplica", origen: "sede", detalle: `La sede ${sede.nombre} no tiene aviso (se cambia en Sedes): no paga avisos y tableros` },
                  { campo: "Total a pagar", valor: formatoPesos(total), origen: "calculo", detalle: conAviso ? "El ICA del mes más avisos y tableros" : "El ICA del mes" },
                  { campo: "Cuenta", valor: `${gasto}, ${porPagar}`, origen: "parametro", detalle: `Gasto de ICA${conAviso ? " (también el de avisos y tableros)" : ""} contra ICA por pagar (parámetros cuenta.ica_gasto y cuenta.ica_por_pagar). Supuesto sin validar por un contador` },
                ],
                alertas: [],
                datos: { municipio, tarifa, ingresos: ingresos.toString(), ica: ica.toString(), avisos_tableros: avisos.toString(), tiene_aviso: conAviso ? "si" : "no" },
              },
            });
          }
        } catch (error) {
          if (!(error instanceof ParametroFaltante)) throw error;
          sinParametro(sede, mes, fecha, error);
        }
      }

      // --- Diferencias: lo esperado según los parámetros contra lo registrado -----------------------------
      try {
        const deLaSede = vivos.filter((d) => d.sede_id === sede.id && (d.fecha ?? "").startsWith(mes));
        const debitoEn = (doc: DocumentoExistente, cuenta: string): Centavos => sumar(...(doc.lineas ?? []).filter((l) => l.cuenta === cuenta).map((l) => restar(l.debito, l.credito)));

        // Datáfono: cada liquidación registrada por conciliación trae su venta bruta y lo que el datáfono retuvo. Desde R6
        // conciliación agrupa los lotes de una semana en una sola nota y guarda cada lote en `datos.liquidaciones`: la
        // comparación sigue siendo lote por lote. Una nota de antes de R6 es un solo lote (`datos.lote`).
        interface LoteRegistrado { llave: string; lote: string; fecha: string; bruta: Centavos; retenido: Record<"retefuente" | "reteica", Centavos | null>; doc?: DocumentoExistente }
        const liquidaciones: LoteRegistrado[] = [];
        for (const d of deLaSede.filter((x) => x.modulo === "conciliacion")) {
          const datos = objeto(d.explicacion["datos"]);
          let lotes: unknown = null;
          try {
            lotes = JSON.parse(texto(datos["liquidaciones"]) || "null");
          } catch {
            lotes = null;
          }
          if (Array.isArray(lotes)) {
            for (const l of lotes as Record<string, unknown>[]) {
              liquidaciones.push({ llave: `${d.llave_origen}:${texto(l["lote"])}`, lote: texto(l["lote"]), fecha: texto(l["fecha"]) || (d.fecha ?? fecha), bruta: centavos(BigInt(texto(l["bruta"]) || "0")), retenido: { retefuente: centavos(BigInt(texto(l["retefuente"]) || "0")), reteica: centavos(BigInt(texto(l["reteica"]) || "0")) } });
            }
          } else if (texto(datos["lote"]) !== "") {
            liquidaciones.push({ llave: d.llave_origen, lote: texto(datos["lote"]), fecha: d.fecha ?? fecha, bruta: d.total ?? CERO, retenido: { retefuente: null, reteica: null }, doc: d });
          }
        }
        for (const [nombre, sufijo, claveDeTarifa, claveDeCuenta] of [
          ["Retención en la fuente que practicó el datáfono", "retefuente", "datafono.retefuente", "cuenta.anticipo_retefuente"],
          ["Retención de ICA que practicó el datáfono", "reteica", "datafono.reteica", "cuenta.anticipo_ica"],
        ] as const) {
          let base = CERO;
          let esperado = CERO;
          let registrado = CERO;
          let distintas = 0;
          for (const doc of liquidaciones) {
            const enLaFecha = lectorDeParametros(entrada.parametros, doc.fecha);
            const tarifa = leerTarifa(enLaFecha, claveDeTarifa);
            const bruta = doc.bruta;
            const debia = porTarifa(bruta, tarifa);
            const retuvo = doc.retenido[sufijo] ?? (doc.doc ? debitoEn(doc.doc, enLaFecha(claveDeCuenta)) : CERO);
            base = sumar(base, bruta);
            esperado = sumar(esperado, debia);
            registrado = sumar(registrado, retuvo);
            if (debia !== retuvo) {
              distintas += 1;
              diferencia(`:${doc.llave}:${sufijo}`, nombre, `Liquidación ${doc.lote} del ${doc.fecha}`, bruta, debia, retuvo, `Venta bruta ${formatoPesos(bruta)} × ${tarifa} (parámetro ${claveDeTarifa}) = ${formatoPesos(debia)}; la liquidación registrada trae ${formatoPesos(retuvo)}`,
                "Compare la liquidación con el contrato del datáfono. Si el adquirente retuvo de más, reclame el certificado o la devolución; si la tarifa cambió, agregue en Parámetros el valor nuevo con su fecha de inicio. Después descarte esto con su motivo o calcule otra vez.");
            }
          }
          fila(nombre, base, esperado, registrado, liquidaciones.length === 0
            ? "No hay liquidaciones de datáfono registradas por Conciliación para esta sede en el mes."
            : `${liquidaciones.length} liquidaciones registradas por Conciliación: la venta bruta de cada una por la tarifa del parámetro ${claveDeTarifa}, contra lo que la liquidación llevó a la cuenta de anticipos.${distintas > 0 ? ` ${distintas === 1 ? "1 liquidación se aparta" : `${distintas} liquidaciones se apartan`}: en «necesita atención».` : ""}`);
        }

        // Compras: la retención que cada factura causó, contra la que dan la tarifa y la base mínima de los parámetros.
        {
          let base = CERO;
          let esperado = CERO;
          let registrado = CERO;
          let sinRecalcular = 0;
          let sinRecalcularValor = CERO;
          const facturas = deLaSede.filter((d) => d.modulo === "compras" && d.tipo_documento === "FC");
          for (const doc of facturas) {
            const enLaFecha = lectorDeParametros(entrada.parametros, doc.fecha ?? fecha);
            const retuvo = centavos(-sumar(debitoEn(doc, enLaFecha("cuenta.retefuente_compras")), debitoEn(doc, enLaFecha("cuenta.retefuente_servicios"))));
            const concepto = texto(objeto(doc.explicacion["datos"])["retencion_concepto"]);
            const iva = pesosEscritos(campoDe(doc, "IVA de la compra"));
            if (concepto === "") {
              // La factura no causó retención: su regla no la pide, o no llegó a la base mínima. No hay con qué recalcular.
              registrado = sumar(registrado, retuvo);
              continue;
            }
            if ((concepto !== "compras" && concepto !== "servicios") || iva === null || doc.total === undefined) {
              sinRecalcular += 1;
              sinRecalcularValor = sumar(sinRecalcularValor, retuvo);
              registrado = sumar(registrado, retuvo);
              esperado = sumar(esperado, retuvo);
              continue;
            }
            const baseDeLaFactura = restar(doc.total, iva);
            const tarifa = leerTarifa(enLaFecha, `retefuente.${concepto}.tarifa`);
            const minima = pesosDe(enLaFecha(`retefuente.${concepto}.base_minima`)) ?? CERO;
            const debia = baseDeLaFactura >= minima ? porTarifa(baseDeLaFactura, tarifa) : CERO;
            base = sumar(base, baseDeLaFactura);
            esperado = sumar(esperado, debia);
            registrado = sumar(registrado, retuvo);
            if (debia !== retuvo) {
              const numero = campoDe(doc, "Factura") || texto(objeto(doc.explicacion["datos"])["numero"]);
              diferencia(`:${doc.llave_origen}:compras`, "Retención en la fuente practicada en compras", `Factura ${numero} del ${doc.fecha ?? ""}`, baseDeLaFactura, debia, retuvo, `Base sin IVA ${formatoPesos(baseDeLaFactura)} × ${tarifa} (parámetro retefuente.${concepto}.tarifa, base mínima ${formatoPesos(minima)}) = ${formatoPesos(debia)}; la causación trae ${formatoPesos(retuvo)}`,
                "Abra la factura en Compras y revise su retención. Si la tarifa o la base mínima cambiaron, agregue en Parámetros el valor nuevo con su fecha de inicio. Después descarte esto con su motivo o calcule otra vez.");
            }
          }
          fila("Retención en la fuente practicada en compras", base, esperado, registrado, facturas.length === 0
            ? "No hay facturas de compra registradas para esta sede en el mes."
            : `${facturas.length} facturas causadas por Compras: la base sin IVA de las que retienen, por la tarifa de su concepto si pasa la base mínima, contra la retención que quedó en la causación. Las notas crédito no se recalculan.${sinRecalcular > 0 ? ` ${sinRecalcular} no se pudieron recalcular y se tomaron como registradas.` : ""}`, { valor: sinRecalcularValor, cuantas: sinRecalcular });
        }

        // R40 · Retención de ICA practicada a proveedores: lo que World Office llevó a la cuenta de retención de ICA por
        // pagar (el auxiliar por cuenta, fuente de toda la empresa; la sede sale del centro de costo), factura por factura,
        // contra la tarifa del municipio de la sede que compra. Regla [S] (R25, D121): solo a los proveedores que ya llevan
        // retención en la fuente (la causación trae el campo «Retención en la fuente»), sobre la base sin IVA, si llega a
        // la base mínima. Sin auxiliar y sin los parámetros, no hay fila.
        if (auxiliarDelMes.has(mes) || parametroVigente(entrada.parametros, fecha, "reteica.base_minima")) {
          const nombre = "Retención de ICA practicada a proveedores";
          const claveDeTarifa = `reteica.tarifa.${municipio}`;
          const tarifa = leerTarifa(leer, claveDeTarifa);
          const minimaEscrita = leer("reteica.base_minima");
          if (!/^\d+$/.test(minimaEscrita)) throw new ParametroFaltante("reteica.base_minima", `«${minimaEscrita}» no es un valor en centavos`);
          const minima = centavos(BigInt(minimaEscrita));
          const auxiliar = auxiliarDelMes.get(mes);
          const cuentaDeReteica = auxiliar ? leer("cuenta.reteica_por_pagar") : "";
          const deWo = new Map<string, Centavos>();
          for (const r of auxiliar ?? []) {
            if (r.cuenta !== cuentaDeReteica || r.centro_costo !== sede.centro_costo_wo) continue;
            deWo.set(r.numero, sumar(deWo.get(r.numero) ?? CERO, restar(r.credito, r.debito)));
          }
          let base = CERO;
          let esperado = CERO;
          let registrado = CERO;
          let distintas = 0;
          const vistas = new Set<string>();
          const como = (b: Centavos, debia: Centavos, aplica: string): string =>
            `${aplica} Base sin IVA ${formatoPesos(b)} × ${tarifa} (parámetro ${claveDeTarifa}, municipio ${municipio}, base mínima ${formatoPesos(minima)}) = ${formatoPesos(debia)}`;
          const siguiente = "Abra la factura en World Office y corrija su retención de ICA (la causó World Office: allá se corrige). Si la tarifa o la base mínima del municipio cambiaron, agregue en Parámetros el valor nuevo con su fecha de inicio. Después descarte esto con su motivo o calcule otra vez.";
          for (const doc of deLaSede.filter((d) => d.modulo === "compras" && d.tipo_documento === "FC")) {
            const numero = campoDe(doc, "Factura") || texto(objeto(doc.explicacion["datos"])["numero"]);
            if (vistas.has(numero)) continue;
            vistas.add(numero);
            const iva = pesosEscritos(campoDe(doc, "IVA de la compra"));
            const lleva = Array.isArray(doc.explicacion["campos"]) && (doc.explicacion["campos"] as unknown[]).some((c) => objeto(c)["campo"] === "Retención en la fuente");
            const baseDeLaFactura = iva === null || doc.total === undefined ? null : restar(doc.total, iva);
            const aplica = lleva && baseDeLaFactura !== null && baseDeLaFactura >= minima;
            const debia = aplica && baseDeLaFactura !== null ? porTarifa(baseDeLaFactura, tarifa) : CERO;
            if (aplica && baseDeLaFactura !== null) base = sumar(base, baseDeLaFactura);
            esperado = sumar(esperado, debia);
            if (!auxiliar) continue;
            const retuvo = deWo.get(numero) ?? CERO;
            deWo.delete(numero);
            registrado = sumar(registrado, retuvo);
            if (debia !== retuvo) {
              distintas += 1;
              const porque = !lleva ? "El proveedor no lleva retención en la fuente: no se le practica." : baseDeLaFactura === null ? "La causación no trae su IVA: no se pudo recalcular." : !aplica ? "No llega a la base mínima: no se le practica." : "Se le practica.";
              diferencia(`:${doc.llave_origen}:reteica`, nombre, `Factura ${numero} del ${doc.fecha ?? ""}`, baseDeLaFactura ?? CERO, debia, retuvo, `${como(baseDeLaFactura ?? CERO, debia, porque)}; World Office registró ${formatoPesos(retuvo)} en la cuenta ${cuentaDeReteica}`, siguiente);
            }
          }
          // Lo que World Office registró en la cuenta y la plataforma no tiene como documento de la sede (su compra está en
          // «necesita atención» de Compras, o no se leyó): no hay con qué recalcularla y se toma como registrada, igual que
          // en la retención en la fuente.
          let sinRecalcular = 0;
          let sinRecalcularValor = CERO;
          for (const retuvo of deWo.values()) {
            if (retuvo === CERO) continue;
            sinRecalcular += 1;
            sinRecalcularValor = sumar(sinRecalcularValor, retuvo);
            registrado = sumar(registrado, retuvo);
            esperado = sumar(esperado, retuvo);
          }
          fila(nombre, base, esperado, auxiliar ? registrado : null, !auxiliar
            ? `Lo esperado según la tarifa del municipio ${municipio} (${tarifa}, parámetro ${claveDeTarifa}). ${auxiliarIlegible.has(mes) ? "El auxiliar por cuenta de World Office que se cargó no se puede leer: se esperan las columnas prefijo, numero, cuenta, centro_costo, debito y credito, separadas por punto y coma. Cárguelo otra vez en Impuestos para saber cuánto practicó." : "Falta cargar en Impuestos el auxiliar por cuenta de World Office del mes para saber cuánto practicó."}`
            : `Las compras de la sede (municipio ${municipio}) a proveedores que llevan retención en la fuente, sobre la base sin IVA si pasa la base mínima de ${formatoPesos(minima)}, por la tarifa ${tarifa} (parámetro ${claveDeTarifa}), contra lo que World Office llevó a la cuenta ${cuentaDeReteica} según su auxiliar por cuenta. Lo registrado es lo que se declara.${distintas > 0 ? ` ${distintas === 1 ? "1 factura se aparta" : `${distintas} facturas se apartan`}: en «necesita atención».` : ""}${sinRecalcular > 0 ? ` ${sinRecalcular === 1 ? "1 retención del auxiliar no se pudo recalcular" : `${sinRecalcular} retenciones del auxiliar no se pudieron recalcular`} porque su compra no tiene documento en la plataforma (está en «necesita atención» de Compras o no se ha leído): se tomaron como registradas.` : ""}`, auxiliar ? { valor: sinRecalcularValor, cuantas: sinRecalcular } : undefined);
        }

        // Impuesto al consumo: el de cada venta, contra el que da la tarifa del parámetro.
        {
          const tarifa = leerTarifa(leer, "impoconsumo.tarifa");
          const esperado = sumar(...delMes.map((v) => porTarifa(v.total, tarifa)));
          const registrado = sumar(...delMes.map((v) => v.impoconsumo));
          const como = `${delMes.length} renglones de venta: el total de cada uno × ${tarifa} (parámetro impoconsumo.tarifa), redondeado renglón por renglón, contra la columna impoconsumo del archivo de ventas. El régimen de Cecilia es un supuesto.`;
          fila("Impuesto al consumo de las ventas", ingresos, esperado, registrado, como);
          if (esperado !== registrado) {
            diferencia(":impoconsumo", "Impuesto al consumo de las ventas", `Ventas de ${mes}`, ingresos, esperado, registrado, como,
              "Revise en el punto de venta la tarifa con que se cobró el impuesto al consumo. Si la tarifa cambió, agregue en Parámetros el valor nuevo con su fecha de inicio. Después descarte esto con su motivo o calcule otra vez.");
          }
        }
      } catch (error) {
        if (!(error instanceof ParametroFaltante)) throw error;
        sinParametro(sede, mes, fecha, error);
      }

      // R41 · Los cruces contra lo contabilizado en World Office, aparte: un parámetro que falte arriba no los detiene.
      try {
        const deLaSede = vivos.filter((d) => d.sede_id === sede.id && (d.fecha ?? "").startsWith(mes));
        // R41 · Retención en la fuente practicada en compras, por concepto, contra lo que World Office llevó a las cuentas
        // de retención por pagar según su auxiliar por cuenta (la API no trae las retenciones de una compra causada:
        // docs/contrato-wo.md), factura por factura. Lo calculado es la regla de Compras: la base sin IVA por la tarifa
        // del concepto si pasa la base mínima. Lo que World Office tiene sin documento en la plataforma no se recalcula.
        const auxiliar = auxiliarDelMes.get(mes);
        const sinAuxiliar = auxiliarIlegible.has(mes) ? AUXILIAR_ILEGIBLE : FALTA_EL_AUXILIAR;
        {
          const vistas = new Set<string>();
          const facturas = deLaSede.filter((d) => d.modulo === "compras" && d.tipo_documento === "FC").filter((d) => {
            const numero = campoDe(d, "Factura") || texto(objeto(d.explicacion["datos"])["numero"]);
            if (vistas.has(numero)) return false;
            vistas.add(numero);
            return true;
          });
          for (const concepto of ["compras", "servicios"] as const) {
            const nombre = CONCEPTO_RETEFUENTE_WO[concepto];
            const claveDeTarifa = `retefuente.${concepto}.tarifa`;
            const cuenta = auxiliar ? leer(`cuenta.retefuente_${concepto}`) : "";
            const deWo = new Map<string, { valor: Centavos; veces: number }>();
            for (const r of auxiliar ?? []) {
              if (r.cuenta !== cuenta || r.centro_costo !== sede.centro_costo_wo) continue;
              const antes = deWo.get(r.numero);
              deWo.set(r.numero, { valor: sumar(antes?.valor ?? CERO, restar(r.credito, r.debito)), veces: (antes?.veces ?? 0) + 1 });
            }
            let base = CERO;
            let esperado = CERO;
            let registrado = CERO;
            let distintas = 0;
            let sinRecalcular = 0;
            let sinRecalcularValor = CERO;
            for (const doc of facturas) {
              const numero = campoDe(doc, "Factura") || texto(objeto(doc.explicacion["datos"])["numero"]);
              const suyo = texto(objeto(doc.explicacion["datos"])["retencion_concepto"]) === concepto;
              const enWo = deWo.get(numero);
              deWo.delete(numero);
              const retuvo = enWo?.valor ?? CERO;
              const iva = pesosEscritos(campoDe(doc, "IVA de la compra"));
              if (suyo && (iva === null || doc.total === undefined)) {
                // Sin su IVA no hay con qué recalcularla: se toma como registrada.
                sinRecalcular += enWo ? 1 : 0;
                sinRecalcularValor = sumar(sinRecalcularValor, retuvo);
                esperado = sumar(esperado, retuvo);
                registrado = sumar(registrado, retuvo);
                continue;
              }
              const enLaFecha = lectorDeParametros(entrada.parametros, doc.fecha ?? fecha);
              const baseDeLaFactura = suyo && iva !== null && doc.total !== undefined ? restar(doc.total, iva) : CERO;
              const tarifa = suyo ? leerTarifa(enLaFecha, claveDeTarifa) : "";
              const minima = suyo ? (pesosDe(enLaFecha(`retefuente.${concepto}.base_minima`)) ?? CERO) : CERO;
              const debia = suyo && baseDeLaFactura >= minima ? porTarifa(baseDeLaFactura, tarifa) : CERO;
              if (suyo) base = sumar(base, baseDeLaFactura);
              esperado = sumar(esperado, debia);
              if (!auxiliar) continue;
              registrado = sumar(registrado, retuvo);
              if (debia === retuvo) continue;
              distintas += 1;
              const calculo = suyo
                ? `Base sin IVA ${formatoPesos(baseDeLaFactura)} × ${tarifa} (parámetro ${claveDeTarifa}, base mínima ${formatoPesos(minima)}) = ${formatoPesos(debia)}`
                : `Compras no le da retención por ${concepto}: se esperan ${formatoPesos(CERO)}`;
              const veces = (enWo?.veces ?? 0) > 1 ? `, en ${enWo?.veces ?? 0} renglones: la registró ${enWo?.veces ?? 0} veces` : "";
              diferencia(`:${doc.llave_origen}:retefuente_wo:${concepto}`, nombre, `Factura ${numero} del ${doc.fecha ?? ""}`, baseDeLaFactura, debia, retuvo,
                `${calculo}; World Office registró ${formatoPesos(retuvo)} en la cuenta ${cuenta}${veces}, según su auxiliar por cuenta`,
                "Abra la factura en World Office y corrija su retención en la fuente (la causó World Office: allá se corrige). Si la tarifa o la base mínima cambiaron, agregue en Parámetros el valor nuevo con su fecha de inicio. Después descarte esto con su motivo o calcule otra vez.");
            }
            for (const { valor } of deWo.values()) {
              if (valor === CERO) continue;
              sinRecalcular += 1;
              sinRecalcularValor = sumar(sinRecalcularValor, valor);
              esperado = sumar(esperado, valor);
              registrado = sumar(registrado, valor);
            }
            fila(nombre, base, esperado, auxiliar ? registrado : null, !auxiliar
              ? `Lo calculado con las facturas de la sede que retienen por ${concepto}: la base sin IVA por la tarifa (parámetro ${claveDeTarifa}) si pasa la base mínima. ${sinAuxiliar}`
              : `Las facturas de la sede que retienen por ${concepto}: la base sin IVA por la tarifa (parámetro ${claveDeTarifa}) si pasa la base mínima, contra lo que World Office llevó a la cuenta ${cuenta} según su auxiliar por cuenta (la API no trae las retenciones de una compra). Lo contabilizado es lo que se declara.${distintas > 0 ? ` ${distintas === 1 ? "1 factura se aparta" : `${distintas} facturas se apartan`}: en «necesita atención».` : ""}${sinRecalcular > 0 ? ` ${sinRecalcular === 1 ? "1 retención del auxiliar no se pudo recalcular" : `${sinRecalcular} retenciones del auxiliar no se pudieron recalcular`} porque su compra no tiene documento en la plataforma (está en «necesita atención» de Compras o no se ha leído): se tomaron como registradas.` : ""}`, auxiliar ? { valor: sinRecalcularValor, cuantas: sinRecalcular } : undefined);
          }
        }

        // R41 · Impuesto al consumo: lo que dicen las ventas del punto de venta, día por día, contra lo que World Office
        // llevó a la cuenta del impuesto en el centro de costo de la sede, según su auxiliar por cuenta. Ya no se controla
        // solo contra su propia tarifa. Si el auxiliar no trae fechas, se cruza el mes entero.
        {
          const cuenta = auxiliar ? leer("cuenta.impoconsumo_por_pagar") : "";
          const pos = new Map<string, { impuesto: Centavos; total: Centavos }>();
          for (const v of delMes) {
            const antes = pos.get(v.fecha);
            pos.set(v.fecha, { impuesto: sumar(antes?.impuesto ?? CERO, v.impoconsumo), total: sumar(antes?.total ?? CERO, v.total) });
          }
          const deWo = (auxiliar ?? []).filter((r) => r.cuenta === cuenta && r.centro_costo === sede.centro_costo_wo);
          const porDia = deWo.every((r) => r.fecha !== "");
          const wo = new Map<string, Centavos>();
          for (const r of deWo) {
            const dia = porDia ? r.fecha : mes;
            wo.set(dia, sumar(wo.get(dia) ?? CERO, restar(r.credito, r.debito)));
          }
          const esperado = sumar(...delMes.map((v) => v.impoconsumo));
          const registrado = sumar(...wo.values());
          const como = (dicen: Centavos, registro: Centavos): string =>
            `Las ventas del punto de venta cargadas en Inventarios dicen ${formatoPesos(dicen)} de impuesto al consumo; World Office llevó ${formatoPesos(registro)} a la cuenta ${cuenta} (parámetro cuenta.impoconsumo_por_pagar) en el centro de costo ${sede.centro_costo_wo}, según su auxiliar por cuenta`;
          let distintos = 0;
          if (auxiliar) {
            const dias = porDia ? [...new Set([...pos.keys(), ...wo.keys()])].sort() : [mes];
            for (const dia of dias) {
              const dicen = porDia ? (pos.get(dia)?.impuesto ?? CERO) : esperado;
              const registro = wo.get(dia) ?? CERO;
              if (dicen === registro) continue;
              distintos += 1;
              diferencia(`:impoconsumo_wo:${dia}`, CONCEPTO_IMPOCONSUMO_WO, porDia ? `Ventas del ${dia}` : `Ventas de ${mes}`, porDia ? (pos.get(dia)?.total ?? CERO) : ingresos, dicen, registro,
                `${como(dicen, registro)}${porDia && !pos.has(dia) ? ". El punto de venta no tiene ventas ese día" : ""}`,
                "Compare en World Office la cuenta del impuesto al consumo de ese día con el cierre del punto de venta de la sede. Si una factura de venta no se contabilizó o quedó con otro valor, corríjala allá (World Office la causó: allá se corrige). Después descarte esto con su motivo o calcule otra vez.");
            }
          }
          // #58: aquí nada se toma como registrado sin recalcular (el día que World Office tiene y el punto de venta no sale
          // como diferencia): lo sin recalcular es cero, y se guarda igual que en los otros dos cruces.
          fila(CONCEPTO_IMPOCONSUMO_WO, ingresos, esperado, auxiliar ? registrado : null, !auxiliar
            ? `Lo que dicen las ventas del punto de venta cargadas en Inventarios (${delMes.length} renglones). ${sinAuxiliar}`
            : `${porDia ? "Día por día: " : "El mes entero (el auxiliar no trae fechas): "}lo que dicen las ventas del punto de venta cargadas en Inventarios contra lo que World Office llevó a la cuenta ${cuenta} en el centro de costo ${sede.centro_costo_wo}, según su auxiliar por cuenta. Lo contabilizado es lo que se declara.${distintos > 0 ? ` ${distintos === 1 ? "1 día se aparta" : `${distintos} días se apartan`}: en «necesita atención».` : ""}`, auxiliar ? { valor: CERO, cuantas: 0 } : undefined);
        }
      } catch (error) {
        if (!(error instanceof ParametroFaltante)) throw error;
        sinParametro(sede, mes, fecha, error);
      }

      reportes.push({
        sede_id: sede.id, periodo: mes, titulo: "Diferencias de retenciones e impuesto al consumo",
        nota: `${AVISO_DE_IMPUESTOS}. Lo esperado según los parámetros vigentes contra lo registrado en ${mes}: las ventas cargadas en Inventarios, las facturas causadas por Compras y las liquidaciones de datáfono registradas por Conciliación. Diferencia = registrado − esperado. Las tarifas de ICA son de ejemplo, no las reales.`,
        filas,
      });
    }
  }

  return resultado;

  function sinTarifa(sede: SedeEntrada, mes: string, fecha: string, ingresos: Centavos | null): void {
    const municipio = municipioEn(sede, fecha);
    const clave = `ica.tarifa.${municipio}`;
    excepcion("municipio_sin_tarifa", sede, `:${mes}`, mes,
      { sede: sede.nombre, municipio, parametro: clave, fecha, ingresos_del_mes: ingresos === null ? "Sin ventas cargadas" : formatoPesos(ingresos), razon: `No hay una tarifa de ICA vigente al ${fecha} para el municipio de la sede`, efecto: "El ICA de la sede no se causa mientras falte la tarifa" },
      `Agregue en Parámetros la tarifa ${clave}, con su fecha de inicio (el ${mes}-01 o antes) y el acuerdo municipal que la respalda, y calcule otra vez Impuestos.`);
  }

  function sinParametro(sede: SedeEntrada, mes: string, fecha: string, error: ParametroFaltante): void {
    excepcion("parametro_sin_vigencia", sede, `:${mes}:${error.clave}`, mes, { parametro: error.clave, razon: error.razon, fecha, sede: sede.nombre },
      `Agregue en Parámetros el valor de ${error.clave} con fecha de inicio en esa fecha o antes, y calcule otra vez Impuestos.`);
  }
}
