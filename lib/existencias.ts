// R8: la existencia que World Office lleva de cada producto, por bodega, para las sedes con World Office POS
// (tasks/r8-cierre-ajustado.md, «Inventario»). Se lee al procesar Inventarios, con el conector, y llega al motor como
// `existenciasDeWorldOffice`: el conteo de esa sede se compara contra ella y no contra la existencia teórica.
// Leer no escribe nada en World Office: no cuenta contra el tope. La forma de la respuesta es un supuesto
// (docs/contrato-wo.md, «Lo que quedó implementado en R8»).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Conector } from "../conector-wo/cliente";
import type { EntradaMotor } from "../motores/tipos";

export type Existencias = NonNullable<EntradaMotor["existenciasDeWorldOffice"]>;

const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

export async function leerExistencias(cliente: SupabaseClient, conector: Conector, dia: string): Promise<{ ok: true; existencias: Existencias } | { ok: false; mensaje: string }> {
  const [{ data: sedes, error: errorDeSedes }, { data: productos, error: errorDeProductos }] = await Promise.all([
    cliente.from("sedes").select("id, bodega_wo").eq("activa", true).eq("origen_ventas", "wo_pos").limit(200),
    cliente.from("catalogo_wo").select("codigo, id_wo, datos").eq("tipo", "producto").not("id_wo", "is", null).limit(2000),
  ]);
  if (errorDeSedes || errorDeProductos) return { ok: false, mensaje: "No se pudo leer qué sedes venden con World Office POS." };
  if ((sedes ?? []).length === 0) return { ok: true, existencias: [] };
  // Solo los productos de inventario: los que se compran en una unidad (los platos y las cuentas no tienen existencia).
  // R34: sin aseo ni empaques. World Office POS descuenta lo vendido por receta, no el aseo; el empaque, si el plato lo
  // tuviera en su receta allá, es parametrización que la plataforma no cambia (D118 [S]): los dos se comparan contra el
  // teórico de la plataforma.
  const deInventario = (productos ?? []).filter((p) => {
    const datos = (p.datos as Record<string, unknown> | null) ?? {};
    return texto(datos.unidad_compra) !== "" && !["aseo", "empaque"].includes(texto(datos.clase_producto));
  });
  const bodegas = new Map((sedes ?? []).map((s) => [texto(s.bodega_wo), texto(s.id)]));
  const existencias: Existencias = [];
  for (let k = 0; k < deInventario.length; k += 8) {
    const grupo = deInventario.slice(k, k + 8);
    const leidas = await Promise.all(grupo.map((p) => conector.existencias(Number(p.id_wo))));
    for (const [i, r] of leidas.entries()) {
      const producto = grupo[i];
      if (!producto) continue;
      if (r.tipo === "no_existe") continue;
      if (r.tipo !== "existencias") return { ok: false, mensaje: "World Office no respondió a tiempo al leer las existencias de las bodegas. Procesa otra vez en un momento." };
      for (const b of r.bodegas) {
        const sede = bodegas.get(b.codigo);
        if (sede) existencias.push({ sede_id: sede, fecha: dia, producto: texto(producto.codigo), cantidad: b.cantidad });
      }
    }
  }
  return { ok: true, existencias };
}
