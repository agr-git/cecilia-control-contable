// «No llegó a World Office» (R4; decisión 0005, c). La API de World Office no expone lo que quedó en «Error al
// crear» (supuesto, por ausencia), así que se detecta por cruce: toda factura electrónica del buzón de recepción que a
// los N días no aparece entre las compras que World Office causó (leídas en R2) necesita atención.
// Cruza por proveedor (identificación), tipo, prefijo y consecutivo, o por CUFE si World Office lo trae.
// Función pura: sin red, sin reloj y sin base. El día llega como argumento.
import type { ParametroEntrada } from "../tipos";
import { partirNumero } from "../../nucleo/buzon/clasificar";

export { partirNumero };

export interface FacturaEnBuzon {
  mensaje_id: string;
  tipo: "FC" | "NCC";
  proveedor: { identificacion: string; nombre: string };
  numero: string;
  prefijo: string;
  consecutivo: string;
  cufe: string;
  fecha: string; // de emisión
  total_centavos: string;
  recibida_dia: string; // AAAA-MM-DD en Bogotá: el día en que llegó al buzón
}

export interface CompraEnWo {
  id_wo: number;
  tipo: string;
  proveedor: string; // identificación
  prefijo_externo: string;
  numero_externo: string;
  cufe: string;
}

export interface ResultadoDelCruce {
  faltan: { factura: FacturaEnBuzon; llave: string; dias: number }[];
  esperando: { factura: FacturaEnBuzon; llave: string; dias: number }[];
  llegaron: { factura: FacturaEnBuzon; llave: string; id_wo: number }[];
}

export const PARAMETRO_DIAS = "compras.no_llego_dias";
const DIAS_POR_OMISION = 3; // D28: empieza en 3 días, como supuesto

const normalPrefijo = (p: string): string => p.toUpperCase().replace(/[^A-Z0-9]/g, "");
const normalNumero = (n: string): string => n.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
const normalNit = (n: string): string => n.replace(/\D/g, "");

// La llave de la excepción: una por factura (proveedor, tipo, prefijo y consecutivo), venga en uno o en dos correos.
export function llaveDeFactura(f: Pick<FacturaEnBuzon, "proveedor" | "tipo" | "prefijo" | "consecutivo">): string {
  return `no_llego:${normalNit(f.proveedor.identificacion)}:${f.tipo}:${normalPrefijo(f.prefijo)}-${normalNumero(f.consecutivo)}`;
}

const diasEntre = (desde: string, hasta: string): number => Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000);

// N: el parámetro que rige en la fecha (con vigencia); sin parámetro, 3.
export function diasDeEspera(parametros: readonly ParametroEntrada[], fecha: string): number {
  const vigente = parametros
    .filter((p) => p.clave === PARAMETRO_DIAS && p.vigente_desde <= fecha)
    .sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))[0];
  const n = vigente ? Number.parseInt(vigente.valor.replace(/\D/g, ""), 10) : Number.NaN;
  return Number.isFinite(n) && n >= 0 ? n : DIAS_POR_OMISION;
}

export function cruzarBuzonConWo(entrada: { facturas: readonly FacturaEnBuzon[]; compras: readonly CompraEnWo[]; hoy: string; dias: number }): ResultadoDelCruce {
  const porNumero = new Map<string, number>();
  const porCufe = new Map<string, number>();
  for (const c of entrada.compras) {
    porNumero.set(`${normalNit(c.proveedor)}:${c.tipo}:${normalPrefijo(c.prefijo_externo)}-${normalNumero(c.numero_externo)}`, c.id_wo);
    if (c.cufe.trim() !== "") porCufe.set(c.cufe.trim().toLowerCase(), c.id_wo);
  }
  // Una factura que llegó en dos correos cuenta una vez, desde la primera llegada.
  const primeras = new Map<string, FacturaEnBuzon>();
  for (const f of [...entrada.facturas].sort((a, b) => a.recibida_dia.localeCompare(b.recibida_dia) || a.mensaje_id.localeCompare(b.mensaje_id))) {
    const llave = llaveDeFactura(f);
    if (!primeras.has(llave)) primeras.set(llave, f);
  }

  const resultado: ResultadoDelCruce = { faltan: [], esperando: [], llegaron: [] };
  for (const [llave, factura] of [...primeras.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const id = porCufe.get(factura.cufe.trim().toLowerCase()) ?? porNumero.get(llave.slice("no_llego:".length));
    if (id !== undefined) {
      resultado.llegaron.push({ factura, llave, id_wo: id });
      continue;
    }
    const dias = diasEntre(factura.recibida_dia, entrada.hoy);
    if (dias >= entrada.dias) resultado.faltan.push({ factura, llave, dias });
    else resultado.esperando.push({ factura, llave, dias });
  }
  return resultado;
}
