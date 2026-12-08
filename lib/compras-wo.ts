// Lee de World Office las compras de un mes que World Office causó solo desde la DIAN, y las deja en la tabla de
// lectura compras_wo: cada una nueva, con su fuente «compra_wo» por procesar (R2, decisión 0005). Leer otra vez el
// mismo mes no duplica: la base actualiza la fila por el id de World Office. Leer no gasta cupo.
// Corre en el servidor, con la sesión de quien procesa compras. La traducción de las respuestas es pura y vive en
// nucleo/compras-wo.ts; aquí solo están las llamadas.
import type { SupabaseClient } from "@supabase/supabase-js";
import { filtro, paginacion, type Conector } from "../conector-wo/cliente";
import { compraLeidaDe, esCausadaDesdeLaDian, espejoDe, prefijosDe, rangoDelMes, type Espejo } from "../nucleo/compras-wo";
import type { CompraLeida } from "../motores/tipos";

export type ResultadoDeLeer = { ok: true; leidas: number; nuevas: number; actualizadas: number; notasCredito: number } | { ok: false; mensaje: string };

// El parámetro con el prefijo de la causación automática de World Office (docs/contrato-wo.md). Opcional: sin él, la
// lectura reconoce lo causado desde la DIAN por el modo AUTOMATICO.
export const PARAMETRO_PREFIJO_DIAN = "wo.prefijo.causacion_dian";

const POR_PAGINA = 50;
const TOPE_DE_PAGINAS = 40; // dos mil compras de un mes: más que eso es un error del filtro

// Qué dice la pantalla cuando World Office no respondió una lectura.
function porQue(tipo: string): string {
  switch (tipo) {
    case "sin_autorizacion":
      return "World Office no aceptó la llave de conexión (WO_API_TOKEN): no se pudieron leer las compras.";
    case "incierto":
      return "World Office no respondió a tiempo al leer las compras: inténtalo otra vez.";
    default:
      return "World Office no dejó leer las compras de este mes.";
  }
}

// Las llamadas de la lectura, sin la base: lista FC y NCC del mes, y trae el encabezado y los renglones de cada una.
// Las NCC se siguen leyendo, pero World Office no las causa desde la DIAN: llegan digitadas (AVISO_NOTAS_CREDITO).
export async function comprasDeWo(conector: Conector, espejo: Espejo, periodo: string, opciones: { prefijosDian?: readonly string[] } = {}): Promise<{ ok: true; compras: CompraLeida[] } | { ok: false; mensaje: string }> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) return { ok: false, mensaje: "El mes a leer no tiene la forma AAAA-MM." };
  const [desde, hasta] = rangoDelMes(periodo);

  const compras: CompraLeida[] = [];
  for (const tipo of ["FC", "NCC"] as const) {
    // SUPUESTO: que World Office filtre por fecha con ENTRE. El conector igual descarta lo que no es del mes.
    const filtros = [filtro("documentoTipo.codigoDocumento", tipo), { ...filtro("fecha", desde, "ENTRE", "FECHA"), valor2: hasta }];
    for (let numero = 0; numero < TOPE_DE_PAGINAS; numero += 1) {
      const pagina = await conector.listar("listarDocumentoCompra", paginacion(filtros, numero, POR_PAGINA));
      if (pagina.tipo !== "pagina") return { ok: false, mensaje: porQue(pagina.tipo) };
      for (const fila of pagina.filas) {
        // Solo lo que World Office causó solo desde la DIAN (por su prefijo; sin él, SUPUESTO: modo AUTOMATICO), del mes.
        if (!esCausadaDesdeLaDian(fila, opciones.prefijosDian ?? []) || String(fila.fecha ?? "").slice(0, 7) !== periodo) continue;
        const id = Number(fila.id);
        const [encabezado, renglones] = await Promise.all([conector.consultarPorId("compra", String(id)), conector.renglones(id)]);
        if (encabezado.tipo !== "existe" && encabezado.tipo !== "no_existe") return { ok: false, mensaje: porQue(encabezado.tipo) };
        if (renglones.tipo !== "pagina") return { ok: false, mensaje: porQue(renglones.tipo) };
        compras.push(compraLeidaDe(tipo, fila, encabezado.tipo === "existe" ? encabezado.documento.datos : null, renglones.filas, espejo));
      }
      if (numero + 1 >= pagina.paginas) break;
    }
  }
  return { ok: true, compras };
}

// Los meses de compras que siguen abiertos en alguna sede: los que «Procesar» lee de World Office.
export async function mesesAbiertosDeCompras(cliente: SupabaseClient): Promise<string[]> {
  const { data } = await cliente.from("periodos").select("mes").eq("modulo", "compras").eq("estado", "abierto").limit(500);
  return [...new Set((data ?? []).map((p) => String(p.mes)))].sort();
}

// Lee de World Office cada mes abierto. Se detiene en el primero que falle y dice por qué.
export async function leerMesesAbiertos(cliente: SupabaseClient, conector: Conector): Promise<ResultadoDeLeer> {
  const total = { leidas: 0, nuevas: 0, actualizadas: 0, notasCredito: 0 };
  for (const mes of await mesesAbiertosDeCompras(cliente)) {
    const r = await leerComprasDeWo(cliente, conector, mes);
    if (!r.ok) return r;
    total.leidas += r.leidas;
    total.nuevas += r.nuevas;
    total.actualizadas += r.actualizadas;
    total.notasCredito += r.notasCredito;
  }
  return { ok: true, ...total };
}

export async function leerComprasDeWo(cliente: SupabaseClient, conector: Conector, periodo: string): Promise<ResultadoDeLeer> {
  const { data: filasDelEspejo, error } = await cliente.from("catalogo_wo").select("tipo, codigo, id_wo, datos").not("id_wo", "is", null).limit(10000);
  if (error) return { ok: false, mensaje: `No se pudo leer el catálogo de World Office (${error.code ?? "sin código"}).` };
  const prefijosDian = await prefijosConfigurados(cliente, PARAMETRO_PREFIJO_DIAN);
  const leidas = await comprasDeWo(conector, espejoDe(filasDelEspejo ?? []), periodo, { prefijosDian });
  if (!leidas.ok) return leidas;
  const { compras } = leidas;

  const { data, error: alGuardar } = await cliente.rpc("compras_wo_guardar_lectura", { p_compras: compras });
  if (alGuardar) return { ok: false, mensaje: alGuardar.message && /^CC\d{3}$|42501|P0001/.test(alGuardar.code ?? "") ? alGuardar.message : `No se pudo guardar la lectura (${alGuardar.code ?? "sin código"}).` };
  const d = (data ?? {}) as { nuevas?: number; actualizadas?: number };
  return { ok: true, leidas: compras.length, nuevas: d.nuevas ?? 0, actualizadas: d.actualizadas ?? 0, notasCredito: compras.filter((c) => c.tipo === "NCC").length };
}

// Los prefijos de un parámetro de la empresa (la vigencia más reciente). Sin el parámetro, ninguno.
export async function prefijosConfigurados(cliente: SupabaseClient, clave: string): Promise<string[]> {
  const { data } = await cliente.from("parametros").select("valor, vigente_desde").eq("clave", clave).order("vigente_desde", { ascending: false }).limit(1);
  return prefijosDe(data?.[0]?.valor);
}
