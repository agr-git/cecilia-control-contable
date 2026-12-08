// R8: lo que necesita «Impuestos de la empresa» (nucleo/impuestos-empresa.ts), leído con la sesión de quien mira.
// Las retenciones salen de las líneas de los documentos de compras y de conciliación del mes; el impuesto de las
// ventas, de las ventas leídas del punto de venta; las diferencias, de los reportes de Impuestos de cada sede.
import type { SupabaseClient } from "@supabase/supabase-js";
import { finDeMes, parametroVigente } from "../motores/lectura";
import { pesosEscritos } from "../motores/impuestos/motor";
import { centavos, type Centavos } from "../nucleo/dinero";
import { bimestreDe, CONCEPTO_IMPOCONSUMO_WO, CONCEPTO_RETEFUENTE_WO, impuestosDeLaEmpresa, RETEICA_PRACTICADA, type EntradaImpuestosEmpresa, type ImpuestosDeLaEmpresa } from "../nucleo/impuestos-empresa";
import { municipioEn } from "../nucleo/sedes";
import { parametrosDe } from "./ventas";

const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
const monto = (v: unknown): Centavos => centavos(BigInt(texto(v) || "0"));

async function todas<T>(consulta: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; desde < 50_000; desde += 1000) {
    const { data } = await consulta(desde, desde + 999);
    filas.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return filas;
}

// R40: cada compra cuya retención de ICA se aparta, de las excepciones abiertas de Impuestos del mes.
// #60: `explicada` cuando la diferencia ya se descartó con su motivo (p. ej. al cerrar el mes): sigue en el total.
export interface CompraConDiferenciaDeReteica { sede: string; documento: string; esperado: string; registrado: string; diferencia: string; explicada: boolean }
// R41: lo mismo para los cruces contra World Office: las compras cuya retención en la fuente se aparta (con su concepto)
// y los días cuyo impuesto al consumo se aparta.
export interface DiferenciaContraWo extends CompraConDiferenciaDeReteica { concepto: string }

export async function leerImpuestosDeLaEmpresa(cliente: SupabaseClient, mes: string): Promise<ImpuestosDeLaEmpresa & { regimenSupuesto: boolean; comprasConDiferencia: CompraConDiferenciaDeReteica[]; retefuenteConDiferencia: DiferenciaContraWo[]; consumoConDiferencia: DiferenciaContraWo[] }> {
  const bimestre = bimestreDe(mes);
  const [{ data: sedes }, documentos, ventas, { data: reportes }, parametros, { data: cambios }, { data: abiertas }] = await Promise.all([
    cliente.from("sedes").select("id, nombre, municipio, codigo_municipio").eq("activa", true).order("nombre"),
    todas<Record<string, unknown>>((d, h) => cliente.from("documentos").select("id, sede_id, modulo, fecha, estado").eq("periodo", mes).in("modulo", ["compras", "conciliacion"]).order("id").range(d, h)),
    todas<Record<string, unknown>>((d, h) => cliente.from("ventas_pos").select("sede_id, fecha, impoconsumo_centavos").gte("periodo", bimestre.desde).lte("periodo", mes).order("llave").range(d, h)),
    cliente.from("reportes").select("sede_id, filas").eq("modulo", "impuestos").eq("periodo", mes).eq("titulo", "Diferencias de retenciones e impuesto al consumo"),
    parametrosDe(cliente, ["cuenta.retefuente_compras", "cuenta.retefuente_servicios", "cuenta.anticipo_retefuente", "cuenta.anticipo_ica", "impuestos.regimen_ventas"]),
    cliente.from("sedes_municipios").select("sede_id, desde, municipio, codigo_municipio").order("desde"),
    cliente.from("excepciones").select("sede_id, detalle, estado").eq("modulo", "impuestos").eq("periodo", mes).in("estado", ["abierta", "descartada"]).eq("motivo", "diferencia_de_retenciones").in("detalle->>concepto", [RETEICA_PRACTICADA, CONCEPTO_RETEFUENTE_WO.compras, CONCEPTO_RETEFUENTE_WO.servicios, CONCEPTO_IMPOCONSUMO_WO]).order("creada_en").limit(400),
  ]);
  const ids = documentos.map((d) => texto(d.id));
  const lineas: Record<string, unknown>[] = [];
  for (let k = 0; k < ids.length; k += 100) {
    const grupo = ids.slice(k, k + 100);
    lineas.push(...(await todas<Record<string, unknown>>((d, h) => cliente.from("lineas").select("documento_id, cuenta, debito_centavos, credito_centavos").in("documento_id", grupo).order("documento_id").order("orden").range(d, h))));
  }
  const fin = finDeMes(mes);
  const valor = (clave: string): string => parametroVigente(parametros, fin, clave)?.valor ?? "";
  const regimen = valor("impuestos.regimen_ventas");
  const lineasDe = new Map<string, EntradaImpuestosEmpresa["documentos"][number]["lineas"][number][]>();
  for (const l of lineas) {
    const lista = lineasDe.get(texto(l.documento_id)) ?? [];
    lista.push({ cuenta: texto(l.cuenta), debito: monto(l.debito_centavos), credito: monto(l.credito_centavos) });
    lineasDe.set(texto(l.documento_id), lista);
  }
  const nulo = (escrito: unknown): Centavos | null => (texto(escrito) === "" ? null : pesosEscritos(texto(escrito)));
  // El municipio que rige al último día del mes (R27), con su nombre.
  const municipioDelMes = (s: Record<string, unknown>): string => {
    const propios = (cambios ?? []).filter((c) => texto(c.sede_id) === texto(s.id)).map((c) => ({ desde: texto(c.desde).slice(0, 10), codigo_municipio: texto(c.codigo_municipio), municipio: texto(c.municipio) }));
    const codigo = municipioEn({ codigo_municipio: texto(s.codigo_municipio), municipios: propios }, fin);
    const nombre = [...propios].reverse().find((c) => c.codigo_municipio === codigo)?.municipio ?? (codigo === texto(s.codigo_municipio) ? texto(s.municipio) : "");
    return nombre === "" ? codigo : `${nombre} (${codigo})`;
  };
  const nombreDeSede = new Map((sedes ?? []).map((s) => [texto(s.id), texto(s.nombre)]));
  const resultado = impuestosDeLaEmpresa({
    periodo: mes,
    sedes: (sedes ?? []).map((s) => ({ id: texto(s.id), nombre: texto(s.nombre), municipio: municipioDelMes(s) })),
    regimen: regimen === "iva" ? "iva" : "impoconsumo",
    cuentas: { retefuente: [valor("cuenta.retefuente_compras"), valor("cuenta.retefuente_servicios")].filter((c) => c !== ""), anticipoRetefuente: valor("cuenta.anticipo_retefuente"), anticipoIca: valor("cuenta.anticipo_ica") },
    documentos: documentos.map((d) => ({ sede_id: texto(d.sede_id), modulo: texto(d.modulo), fecha: texto(d.fecha), estado: texto(d.estado), lineas: lineasDe.get(texto(d.id)) ?? [] })),
    ventas: ventas.map((v) => ({ sede_id: texto(v.sede_id), fecha: texto(v.fecha).slice(0, 10), impuesto: monto(v.impoconsumo_centavos) })),
    diferencias: (reportes ?? []).flatMap((r) => (Array.isArray(r.filas) ? (r.filas as Record<string, unknown>[]) : [])
      .filter((f) => texto(f.concepto) !== "ICA del mes")
      // #58: lo que World Office registró y la plataforma no pudo recalcular, si la fila lo trae (un cálculo de antes no).
      .map((f) => ({ sede_id: texto(r.sede_id), concepto: texto(f.concepto), base: nulo(f.base), esperado: nulo(f.esperado), registrado: nulo(f.registrado), sinRecalcular: nulo(f.sin_recalcular) ?? undefined, sinRecalcularCuantas: Number(texto(f.sin_recalcular_cuantas) || "0") || 0 }))),
  });
  const conDiferencia = (abiertas ?? []).map((x): DiferenciaContraWo => {
    const d = (x.detalle ?? {}) as Record<string, unknown>;
    return { concepto: texto(d.concepto), sede: nombreDeSede.get(texto(x.sede_id)) ?? "", documento: texto(d.documento), esperado: texto(d.esperado), registrado: texto(d.registrado), diferencia: texto(d.diferencia), explicada: texto(x.estado) === "descartada" };
  });
  const comprasConDiferencia = conDiferencia.filter((x) => x.concepto === RETEICA_PRACTICADA).map((x) => ({ sede: x.sede, documento: x.documento, esperado: x.esperado, registrado: x.registrado, diferencia: x.diferencia, explicada: x.explicada }));
  const retefuenteConDiferencia = conDiferencia.filter((x) => x.concepto === CONCEPTO_RETEFUENTE_WO.compras || x.concepto === CONCEPTO_RETEFUENTE_WO.servicios);
  const consumoConDiferencia = conDiferencia.filter((x) => x.concepto === CONCEPTO_IMPOCONSUMO_WO);
  return { ...resultado, comprasConDiferencia, retefuenteConDiferencia, consumoConDiferencia, regimenSupuesto: regimen === "" || (parametros.find((p) => p.clave === "impuestos.regimen_ventas")?.estado ?? "supuesto") === "supuesto" };
}
