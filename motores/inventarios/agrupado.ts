// R35 · El ajuste de inventario agrupado. Función pura: sin red, sin reloj y sin base.
// Recibe los ajustes por producto de motor.ts (uno por producto, de las tres clases) y deja, por sede y conteo:
//   · un SA con un renglón por producto que falta (el faltante de materia prima o de empaque, y el consumo del mes del
//     aseo), con la llave del conteo `inventario:<centro>:<día>`; gasta un documento del cupo de World Office;
//   · un documento «Por digitar en World Office» con los sobrantes, llave `inventario:<centro>:<día>:por-digitar`. La
//     API no tiene entrada de almacén (verificado en la especificación: solo SalidaAlmacen); el sobrante se descarga y
//     se digita allá como entrada de almacén, y no gasta cupo (D131 [S]). Una NC no sirve: mueve la cuenta pero no la
//     existencia de la bodega (corrección de Martina a D126).
// Las líneas contables y la cuenta de cada producto no cambian: el documento junta las de sus productos.
// Lo ya propuesto no se repite (prohibición 6): ni el documento agrupado ni el producto que se propuso solo antes de R35
// (motor.ts ya salta las llaves por producto que existen).
import { formatoPesos, type Centavos } from "../../nucleo/dinero";
import type { CampoExplicado, DocumentoExistente, DocumentoPropuesto } from "../tipos";

export const SUFIJO_POR_DIGITAR = ":por-digitar";
export type SentidoDelAjuste = "faltantes" | "sobrantes";

export interface RenglonDeAjuste {
  producto: string;
  clase: string;
  cantidad_milesimas: string; // siempre positiva, en la unidad de compra
  valor_centavos: string;
  conteo_milesimas: string; // lo que se contó: con esto se sabe si World Office ya muestra el sobrante digitado
}

// La llave del conteo: la del ajuste por producto sin el código del producto.
const llaveDelConteo = (llave: string): string => llave.slice(0, llave.lastIndexOf(":"));
const CABECERA = new Set(["Sede", "Centro de costo", "Tercero", "Fecha"]);

export function agruparAjustes(propuestas: readonly DocumentoPropuesto[], existentes: readonly DocumentoExistente[]): DocumentoPropuesto[] {
  const yaPropuestas = new Set(existentes.filter((d) => d.estado !== "descartado").map((d) => d.llave_origen));
  const otros: DocumentoPropuesto[] = [];
  const grupos = new Map<string, { llave: string; sentido: SentidoDelAjuste; partes: DocumentoPropuesto[] }>();
  for (const p of propuestas) {
    const diferencia = p.explicacion.datos?.diferencia_milesimas;
    if (p.tipo_documento !== "AI" || diferencia === undefined || diferencia === null) {
      otros.push(p);
      continue;
    }
    const sentido: SentidoDelAjuste = BigInt(diferencia) > 0n ? "faltantes" : "sobrantes";
    const llave = llaveDelConteo(p.llave_origen) + (sentido === "sobrantes" ? SUFIJO_POR_DIGITAR : "");
    const clave = `${p.sede_id}|${p.fuente_id ?? ""}|${llave}`;
    const grupo = grupos.get(clave) ?? { llave, sentido, partes: [] };
    grupo.partes.push(p);
    grupos.set(clave, grupo);
  }

  const agrupados: DocumentoPropuesto[] = [];
  for (const { llave, sentido, partes } of grupos.values()) {
    const primera = partes[0];
    if (!primera || yaPropuestas.has(llave)) continue;
    const total = partes.reduce((n, p) => n + p.total, 0n) as Centavos;
    const renglones: RenglonDeAjuste[] = partes.map((p) => {
      const d = BigInt(p.explicacion.datos?.diferencia_milesimas ?? "0");
      return { producto: p.explicacion.datos?.producto ?? "", clase: p.explicacion.datos?.clase ?? "materia_prima", cantidad_milesimas: (d < 0n ? -d : d).toString(), valor_centavos: p.total.toString(), conteo_milesimas: p.explicacion.datos?.conteo_milesimas ?? "" };
    });
    const dia = primera.fecha;
    const campo = (p: DocumentoPropuesto, nombre: string): CampoExplicado | undefined => p.explicacion.campos.find((c) => c.campo === nombre);
    const n = partes.length;
    const comoLlega: CampoExplicado = sentido === "faltantes"
      ? { campo: "Cómo llega a World Office", valor: `Salida de almacén (SA) con ${n} ${n === 1 ? "renglón" : "renglones"}`, origen: "regla", detalle: "Un solo documento por sede y conteo, con un renglón por producto que falta, por crearSalidaAlmacen: gasta un documento del cupo de World Office, no uno por producto. Que un faltante se registre como salida de almacén es supuesto" }
      : { campo: "Cómo llega a World Office", valor: "Por digitar en World Office", origen: "regla", detalle: "La API de World Office no tiene entrada de almacén. Se descarga el archivo y se digita allá como entrada de almacén (producto, bodega, cantidad, costo y centro de costo): no gasta cupo. Queda «Digitado» cuando la existencia que se lee de World Office lo muestra. Supuesto" }; // D131
    const porProducto: CampoExplicado[] = partes.map((p) => {
      const enPalabras = campo(p, "Diferencia")?.valor ?? `Consumo del mes ${campo(p, "Consumo del mes")?.valor ?? ""}`.trim();
      const detalle = ["Clase", "Diferencia", "Consumo del mes", "Consumo de los meses anteriores", "Tolerancia", "Valor del ajuste"]
        .map((nombre) => campo(p, nombre)).filter((c): c is CampoExplicado => c !== undefined)
        .map((c) => `${c.campo}: ${c.valor}${c.detalle ? ` (${c.detalle})` : ""}`).join(". ");
      const etiqueta = campo(p, "Conteo")?.valor.replace(new RegExp(` del ${dia}$`), "") ?? p.explicacion.datos?.producto ?? "";
      return { campo: etiqueta, valor: `${enPalabras} · ${formatoPesos(p.total)}`, origen: "calculo", detalle };
    });
    const archivo = campo(primera, "Conteo")?.detalle ?? "";
    agrupados.push({
      ...primera,
      llave_origen: llave,
      total,
      lineas: partes.flatMap((p) => p.lineas),
      explicacion: {
        campos: [
          ...primera.explicacion.campos.filter((c) => CABECERA.has(c.campo)),
          { campo: "Conteo", valor: `${sentido === "faltantes" ? "Faltantes" : "Sobrantes"} del ${dia}`, origen: "fuente", detalle: archivo },
          comoLlega,
          ...porProducto,
          { campo: "Valor del ajuste", valor: formatoPesos(total), origen: "calculo", detalle: `Suma de los ${n} ${n === 1 ? "producto" : "productos"}: ${partes.map((p) => formatoPesos(p.total)).join(" + ")}. Cada uno al costo promedio del catálogo` },
          { campo: "Cuenta", valor: [...new Set(partes.flatMap((p) => p.lineas.map((l) => l.cuenta)))].join(", "), origen: "parametro", detalle: sentido === "faltantes" ? "Por producto: débito a la merma (o al gasto de aseo) y crédito a su inventario. Supuesto sin validar por un contador" : "Por producto: débito al inventario y crédito a la merma. Supuesto sin validar por un contador" },
        ],
        alertas: [...new Set(partes.flatMap((p) => p.explicacion.alertas))],
        datos: { conteo: dia, ajuste: sentido, renglones: JSON.stringify(renglones), productos: String(n) },
      },
    });
  }
  return [...otros, ...agrupados];
}

// Los renglones guardados en explicacion.datos.renglones de un ajuste agrupado. Vacío si no los trae (un ajuste por
// producto de antes de R35).
export function renglonesDe(datos: Record<string, string | null | undefined> | null | undefined): RenglonDeAjuste[] {
  try {
    const leidos = JSON.parse(datos?.renglones ?? "[]") as unknown;
    return Array.isArray(leidos) ? (leidos as RenglonDeAjuste[]).filter((r) => typeof r?.producto === "string" && /^\d+$/.test(String(r.cantidad_milesimas))) : [];
  } catch {
    return [];
  }
}
