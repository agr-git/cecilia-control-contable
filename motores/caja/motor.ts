// R6 · Cierre de caja diario por sede (decisión 0005, e). Función pura: sin red, sin reloj y sin base. El día de hoy
// llega como dato, igual que las ventas y lo que contó la sede.
// Por sede y día: ventas brutas (los platos, sin impuesto), impuesto al consumo, propinas (pasivo para terceros: son
// de los meseros), lo cobrado por cada medio de pago y el efectivo esperado contra el efectivo que contó la sede.
// El cierre de caja no se envía a World Office: las ventas ya están allá (o en el POS de la sede). Es un reporte.
// Excepciones de lista cerrada: caja sin cuadrar, diferencia de efectivo fuera de tolerancia, día sin ventas en una
// sede abierta y venta con forma de pago desconocida. Sus llaves no dependen de hoy: recalcular no duplica.
import { CERO, centavos, formatoPesos, restar, sumar, type Centavos } from "../../nucleo/dinero";
import { mediosDePago, MEDIOS, type MedioDePago, type OrigenVentas, type VentaPos } from "../../nucleo/ventas";
import { finDeMes, parametroVigente } from "../lectura";
import type { ExcepcionPropuesta, ParametroEntrada, ReportePropuesto, SedeEntrada } from "../tipos";

export interface SedeDeCaja extends SedeEntrada {
  origen_ventas: OrigenVentas;
}

export interface ArqueoEntrada {
  id: string;
  sede_id: string;
  fecha: string;
  contado: Centavos;
  registrado_en: string; // con dos del mismo día, manda el más reciente
  // D95: lo contó otra vez después de ver la diferencia (arqueos_caja, migración 118). Sin el dato, no.
  despues_de_ver_la_diferencia?: boolean;
}

export interface EntradaCaja {
  sedes: SedeDeCaja[];
  ventas: VentaPos[];
  arqueos: ArqueoEntrada[];
  parametros: ParametroEntrada[];
  periodo: string;
  hoy: string; // AAAA-MM-DD en hora de Bogotá: un dato, no un reloj
}

export type EstadoDelDia = "cuadrada" | "con_diferencia" | "sin_cuadrar" | "por_cuadrar" | "sin_ventas";

export interface DiaDeCaja {
  sede_id: string;
  fecha: string;
  bruta: Centavos;
  impoconsumo: Centavos;
  propinas: Centavos;
  cobrado: Centavos;
  porMedio: Record<MedioDePago | "desconocido", Centavos>;
  tarjeta: Centavos; // débito + crédito: lo que debe liquidar el datáfono
  esperado: Centavos; // lo cobrado en efectivo
  contado: Centavos | null;
  diferencia: Centavos | null; // contado − esperado
  estado: EstadoDelDia;
}

export interface ResultadoCaja {
  dias: DiaDeCaja[];
  reportes: ReportePropuesto[];
  excepciones: ExcepcionPropuesta[];
  // Los días con ventas que ya pasaron y nadie cuadró: de aquí salen el atraso y el pendiente de Mi sede.
  sinCuadrar: { sede_id: string; fecha: string }[];
}

export const MOTIVOS_DE_CAJA = ["caja_sin_cuadrar", "diferencia_de_efectivo", "dia_sin_ventas", "forma_de_pago_desconocida", "caja_contada_otra_vez"] as const;

const ESTADO_EN_PANTALLA: Record<EstadoDelDia, string> = {
  cuadrada: "Cuadrada", con_diferencia: "Con diferencia", sin_cuadrar: "Sin cuadrar", por_cuadrar: "Por cuadrar", sin_ventas: "Sin ventas",
};

const DIA_MS = 86_400_000;
const sumarDias = (fecha: string, dias: number): string => new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);
const c = (texto: string): Centavos => centavos(BigInt(texto));
const valor = (parametros: readonly ParametroEntrada[], fecha: string, clave: string, porOmision: string): string => parametroVigente(parametros, fecha, clave)?.valor ?? porOmision;

// Los medios de pago supuestos si el parámetro no rige: los códigos del demo.
const MEDIOS_POR_OMISION = "EFECTIVO:efectivo,TDEBITO:tarjeta_debito,TCREDITO:tarjeta_credito,TRANSFERENCIA:transferencia";

export function cierreDeCaja(entrada: EntradaCaja): ResultadoCaja {
  const resultado: ResultadoCaja = { dias: [], reportes: [], excepciones: [], sinCuadrar: [] };
  const inicio = `${entrada.periodo}-01`;
  const fin = finDeMes(entrada.periodo);
  const ayer = sumarDias(entrada.hoy, -1);
  const ultimo = ayer < fin ? ayer : fin; // el último día que ya debió cuadrarse

  for (const sede of entrada.sedes) {
    const ventas = entrada.ventas.filter((v) => v.sede_id === sede.id && v.fecha.slice(0, 7) === entrada.periodo);
    if (ventas.length === 0) continue; // sin ventas en el mes: a la sede le falta el archivo, o no ha abierto
    const excepcion = (motivo: (typeof MOTIVOS_DE_CAJA)[number], clave: string, detalle: Record<string, string>, siguiente: string): void => {
      resultado.excepciones.push({ motivo, sede_id: sede.id, modulo: "conciliacion", periodo: entrada.periodo, fuente_id: "", detalle: { sede: sede.nombre, ...detalle }, siguiente_accion: siguiente, llave: `caja:${motivo}:${sede.id}:${clave}` });
    };
    const fechas = [...new Set(ventas.map((v) => v.fecha))].sort();
    const primera = fechas[0] ?? inicio;
    const hasta = fechas[fechas.length - 1] ?? inicio;
    const dias: DiaDeCaja[] = [];

    for (let fecha = primera; fecha <= (hasta > ultimo ? hasta : ultimo) && fecha <= fin; fecha = sumarDias(fecha, 1)) {
      const medios = mediosDePago(valor(entrada.parametros, fecha, "ventas.medios_de_pago", MEDIOS_POR_OMISION));
      const tolerancia = c(/^\d+$/.test(valor(entrada.parametros, fecha, "caja.tolerancia_efectivo", "0")) ? valor(entrada.parametros, fecha, "caja.tolerancia_efectivo", "0") : "0");
      const delDia = ventas.filter((v) => v.fecha === fecha);
      if (delDia.length === 0) {
        if (fecha <= ultimo) {
          dias.push({ sede_id: sede.id, fecha, bruta: CERO, impoconsumo: CERO, propinas: CERO, cobrado: CERO, porMedio: { efectivo: CERO, tarjeta_debito: CERO, tarjeta_credito: CERO, transferencia: CERO, desconocido: CERO }, tarjeta: CERO, esperado: CERO, contado: null, diferencia: null, estado: "sin_ventas" });
          excepcion("dia_sin_ventas", fecha, { fecha },
            sede.origen_ventas === "wo_pos"
              ? "Revise en World Office POS si ese día hubo ventas: si las hubo, quedaron sin subir a World Office o con otro centro de costo. Si la sede no abrió ese día, descarte esto."
              : "Si ese día hubo ventas, suba otra vez el archivo del punto de venta con ese día. Si la sede no abrió, descarte esto.");
        }
        continue;
      }
      const porMedio: DiaDeCaja["porMedio"] = { efectivo: CERO, tarjeta_debito: CERO, tarjeta_credito: CERO, transferencia: CERO, desconocido: CERO };
      for (const v of delDia) {
        const medio = medios.get(v.forma_pago.toUpperCase());
        if (medio) porMedio[medio] = sumar(porMedio[medio], c(v.total));
        else {
          porMedio.desconocido = sumar(porMedio.desconocido, c(v.total));
          excepcion("forma_de_pago_desconocida", v.llave, { fecha, venta: v.numero, forma_de_pago: v.forma_pago === "" ? "Sin forma de pago" : v.forma_pago, valor: formatoPesos(c(v.total)) },
            "Esa venta no cuenta como efectivo ni como tarjeta. Si la forma de pago es nueva, agréguela al parámetro ventas.medios_de_pago con su medio; si fue un error de la caja, corríjala en el punto de venta.");
        }
      }
      const bruta = sumar(...delDia.map((v) => c(v.base)));
      const impoconsumo = sumar(...delDia.map((v) => c(v.impoconsumo)));
      const propinas = sumar(...delDia.map((v) => c(v.propina)));
      const esperado = porMedio.efectivo;
      const delDiaContados = entrada.arqueos
        .filter((a) => a.sede_id === sede.id && a.fecha === fecha)
        .sort((a, b) => b.registrado_en.localeCompare(a.registrado_en));
      const arqueo = delDiaContados[0];
      const contado = arqueo?.contado ?? null;
      const diferencia = contado === null ? null : restar(contado, esperado);
      const fuera = diferencia !== null && (diferencia < 0n ? -diferencia : diferencia) > tolerancia;
      const estado: EstadoDelDia = contado === null ? (fecha <= ultimo ? "sin_cuadrar" : "por_cuadrar") : fuera ? "con_diferencia" : "cuadrada";
      dias.push({ sede_id: sede.id, fecha, bruta, impoconsumo, propinas, cobrado: sumar(...delDia.map((v) => c(v.total))), porMedio, tarjeta: sumar(porMedio.tarjeta_debito, porMedio.tarjeta_credito), esperado, contado, diferencia, estado });
      if (estado === "sin_cuadrar") {
        resultado.sinCuadrar.push({ sede_id: sede.id, fecha });
        excepcion("caja_sin_cuadrar", fecha, { fecha, efectivo_esperado: formatoPesos(esperado) },
          "La sede cuenta el efectivo de ese día y lo registra en Mi sede, en «Cuadrar la caja». Lo hace el colaborador de la sede; si ya no se puede contar, que lo registre el contador con una nota.");
      }
      // D95: la sede ve cuánto falta al guardar; si contó otra vez, la auxiliar ve los dos conteos, cuadre o no.
      const primero = delDiaContados.at(-1);
      if (arqueo?.despues_de_ver_la_diferencia === true && primero && primero.id !== arqueo.id) {
        excepcion("caja_contada_otra_vez", `${fecha}:${arqueo.id}`, { fecha, efectivo_esperado: formatoPesos(esperado), primer_conteo: formatoPesos(primero.contado), segundo_conteo: formatoPesos(arqueo.contado), conteos: String(delDiaContados.length) },
          "La sede contó otra vez después de ver la diferencia. Compare los dos conteos con lo vendido en efectivo; si el segundo da justo lo esperado sin una razón, pregúntele a la sede qué pasó.");
      }
      if (estado === "con_diferencia" && diferencia !== null && arqueo) {
        excepcion("diferencia_de_efectivo", `${fecha}:${arqueo.id}`, { fecha, efectivo_esperado: formatoPesos(esperado), efectivo_contado: formatoPesos(arqueo.contado), diferencia: formatoPesos(diferencia), tolerancia: formatoPesos(tolerancia) },
          diferencia < 0n
            ? "Falta efectivo. Que la sede cuente otra vez y revise vueltos, gastos pagados de la caja y ventas anuladas; si el conteo era otro, regístrelo de nuevo en «Cuadrar la caja» (el registro anterior queda). Si el faltante es real, el contador decide su tratamiento."
            : "Sobra efectivo. Que la sede cuente otra vez y revise ventas sin registrar en el punto de venta; si el conteo era otro, regístrelo de nuevo en «Cuadrar la caja» (el registro anterior queda).");
      }
    }
    resultado.dias.push(...dias);

    const p = (monto: Centavos | null): string => (monto === null ? "" : formatoPesos(monto));
    resultado.reportes.push({
      sede_id: sede.id,
      periodo: entrada.periodo,
      titulo: "Cierre de caja diario",
      nota: `${sede.origen_ventas === "wo_pos"
        ? "Ventas leídas de World Office POS por la API (listarDocumentoVenta y sus renglones): la plataforma no escribe ninguna venta."
        : "Ventas del archivo de su punto de venta, que sube la sede (otro POS, no World Office)."} Ventas brutas sin impuesto al consumo; las propinas son de los meseros (pasivo para terceros). El efectivo esperado es lo cobrado en efectivo; se compara con lo que la sede contó en «Cuadrar la caja». Tolerancia: parámetro caja.tolerancia_efectivo. El cierre de caja no se envía a World Office.`,
      filas: dias.map((d) => ({
        Fecha: d.fecha,
        "Ventas brutas": p(d.bruta),
        "Impuesto al consumo": p(d.impoconsumo),
        Propinas: p(d.propinas),
        ...Object.fromEntries(MEDIOS.map((m) => [({ efectivo: "Efectivo", tarjeta_debito: "Tarjeta débito", tarjeta_credito: "Tarjeta crédito", transferencia: "Transferencia" } as const)[m], p(d.porMedio[m])])),
        "Otra forma de pago": p(d.porMedio.desconocido),
        "Efectivo contado": p(d.contado),
        Diferencia: p(d.diferencia),
        Estado: ESTADO_EN_PANTALLA[d.estado],
      })),
    });
  }
  return resultado;
}

// El primer día sin cuadrar de cada sede: el atraso de la caja se cuenta desde el día siguiente (la caja de un día
// se cuadra al otro).
export function cajaAtrasadaDesde(sinCuadrar: readonly { sede_id: string; fecha: string }[], sede: string): string | null {
  const fechas = sinCuadrar.filter((x) => x.sede_id === sede).map((x) => x.fecha).sort();
  return fechas[0] ?? null;
}
