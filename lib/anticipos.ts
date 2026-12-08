// R30 · Lo que Egresos muestra de cada anticipo: lee los anticipos, sus cruces, las facturas de sus proveedores y las
// que Compras tiene en «Necesita atención», y calcula con las mismas reglas del motor (motores/egresos/anticipo.ts) qué
// le pasa a cada uno. Con la sesión de quien mira: la base filtra lo que no puede ver.
import type { SupabaseClient } from "@supabase/supabase-js";
import { estadoDeAnticipos, type VistaDeAnticipo } from "../motores/egresos/anticipo";
import type { DocumentoExistente, LineaExistente, ParametroEntrada } from "../motores/tipos";
import { centavos, type Centavos } from "../nucleo/dinero";

const texto = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
const objeto = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const monto = (v: unknown): Centavos => centavos(BigInt(typeof v === "number" ? Math.round(v) : texto(v) || "0"));

export interface AnticipoEnPantalla extends VistaDeAnticipo {
  proveedor: string;
  documento: string; // id del CE del anticipo
  cruce: string | null; // id de la nota del cruce por revisar o por enviar
}

const COLUMNAS = "id, modulo, sede_id, fecha, tercero, total_centavos, llave_origen, estado, tipo_documento, explicacion, prefijo, numero, id_wo";

function existenteDe(d: Record<string, unknown>, lineas: LineaExistente[] = []): DocumentoExistente {
  const numeroFc = texto(objeto(objeto(d.explicacion).datos).numero);
  const propio = d.numero === null || d.numero === undefined || texto(d.prefijo) === "" ? null : `${texto(d.tipo_documento)} ${texto(d.prefijo)}-${texto(d.numero)}`;
  return {
    llave_origen: texto(d.llave_origen), estado: texto(d.estado), tipo_documento: texto(d.tipo_documento), explicacion: objeto(d.explicacion), modulo: texto(d.modulo),
    sede_id: texto(d.sede_id), fecha: texto(d.fecha), tercero: d.tercero === null ? null : texto(d.tercero), total: monto(d.total_centavos), lineas,
    numero_wo: texto(d.tipo_documento) === "FC" && numeroFc !== "" ? numeroFc : propio && texto(d.id_wo) !== "" ? `${propio} (id ${texto(d.id_wo)} en World Office)` : propio,
  };
}

export async function leerAnticipos(cliente: SupabaseClient): Promise<AnticipoEnPantalla[]> {
  const [{ data: anticipos }, { data: cruces }, { data: parametros }] = await Promise.all([
    cliente.from("documentos").select(COLUMNAS).eq("modulo", "egresos").eq("tipo_documento", "CE").neq("estado", "descartado")
      .or("explicacion->>anticipo_pendiente.not.is.null,explicacion->datos->>anticipo_pendiente.not.is.null").order("fecha").limit(200),
    cliente.from("documentos").select(COLUMNAS).eq("modulo", "egresos").eq("tipo_documento", "CC").neq("estado", "descartado").eq("explicacion->datos->>tipo", "cruce_anticipo").limit(500),
    cliente.from("parametros").select("clave, valor, unidad, vigente_desde, estado").in("clave", ["cuenta.proveedores", "cuenta.anticipos_proveedores", "cruce.tolerancia"]).limit(100),
  ]);
  const filas = anticipos ?? [];
  if (filas.length === 0) return [];
  const nits = [...new Set(filas.map((a) => texto(a.tercero)).filter((n) => n !== ""))];
  const [{ data: facturas }, { data: enAtencion }, { data: terceros }, { data: cerrados }] = await Promise.all([
    // Las facturas, sus notas crédito y los egresos de esos proveedores: lo que ya se pagó le baja el saldo a la factura.
    cliente.from("documentos").select(COLUMNAS).in("modulo", ["compras", "egresos"]).in("tipo_documento", ["FC", "NC", "CE"]).neq("estado", "descartado").in("tercero", nits).limit(3000),
    cliente.from("excepciones").select("sede_id, detalle").eq("modulo", "compras").eq("estado", "abierta").not("detalle->>factura", "is", null).limit(500),
    cliente.from("catalogo_wo").select("codigo, nombre").eq("tipo", "tercero").in("codigo", nits).limit(500),
    cliente.from("periodos").select("sede_id, mes").eq("modulo", "egresos").eq("estado", "cerrado").limit(1000),
  ]);
  // El mes del cruce cerrado para la sede: la nota no se puede guardar ahí (prohibición 7).
  const cerrado = new Set((cerrados ?? []).map((p) => `${texto(p.sede_id)}:${texto(p.mes)}`));
  const ids = (facturas ?? []).filter((f) => texto(f.modulo) === "compras").map((f) => texto(f.id));
  const lineasDe = new Map<string, LineaExistente[]>();
  for (let k = 0; k < ids.length; k += 100) {
    const { data: lineas } = await cliente.from("lineas").select("documento_id, cuenta, tercero, debito_centavos, credito_centavos").in("documento_id", ids.slice(k, k + 100)).order("orden").limit(5000);
    for (const l of lineas ?? []) {
      const lista = lineasDe.get(texto(l.documento_id)) ?? [];
      lista.push({ cuenta: texto(l.cuenta), tercero: l.tercero === null ? null : texto(l.tercero), debito: monto(l.debito_centavos), credito: monto(l.credito_centavos) });
      lineasDe.set(texto(l.documento_id), lista);
    }
  }
  const yaEstan = new Set([...filas, ...(cruces ?? [])].map((d) => texto(d.id)));
  const existentes = [...filas.map((d) => existenteDe(d)), ...(cruces ?? []).map((d) => existenteDe(d)), ...(facturas ?? []).filter((d) => !yaEstan.has(texto(d.id))).map((d) => existenteDe(d, lineasDe.get(texto(d.id))))];
  const vistas = estadoDeAnticipos(
    existentes,
    (parametros ?? []).map((p): ParametroEntrada => ({ clave: texto(p.clave), valor: texto(p.valor), unidad: texto(p.unidad), vigente_desde: texto(p.vigente_desde), estado: p.estado === "verificado" ? "verificado" : "supuesto" })),
    (enAtencion ?? []).map((x) => {
      const detalle = objeto(x.detalle);
      return { numero: texto(detalle.factura), nit: /NIT (\d+)/.exec(texto(detalle.proveedor))?.[1] ?? "", sede_id: x.sede_id === null ? null : texto(x.sede_id) };
    }),
  );
  const nombreDe = new Map((terceros ?? []).map((t) => [texto(t.codigo), texto(t.nombre)]));
  return filas.flatMap((d) => {
    const vista = vistas.get(texto(d.llave_origen));
    if (!vista) return [];
    if (vista.estado === "factura_llego" && vista.periodo && cerrado.has(`${vista.sede_id}:${vista.periodo}`)) vista.estado = "mes_cerrado";
    const cruce = (cruces ?? []).find((c) => objeto(objeto(c.explicacion).datos).anticipo === vista.llave && texto(c.estado) !== "confirmado");
    return [{ ...vista, proveedor: nombreDe.get(vista.nit) ?? `NIT ${vista.nit}`, documento: texto(d.id), cruce: cruce ? texto(cruce.id) : null }];
  });
}
