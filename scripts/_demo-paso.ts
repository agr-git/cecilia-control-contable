// R29 (issue #3): los pasos del recorrido (docs/recorrido.md) que pasan en World Office, fuera de cámara, y que hasta
// R28 solo hacía tests/recorrido-demo.test.ts. Lo usan el comando (`pnpm demo:paso 3b` y `14b`, scripts/demo-paso.ts) y
// la prueba del recorrido, con el mismo código. Ninguno imprime el token del doble ni otra llave: el 14b le habla al
// manejador del doble en este mismo proceso, con un token propio de la corrida, como las pruebas con base.
import { randomUUID } from "node:crypto";
import { almacenDeSupabase } from "../app/api/doble-wo/_doble/almacen-supabase";
import { atender } from "../app/api/doble-wo/_doble/servidor";
import { cuerpoDeCompraDian, type CompraDianSembrada, type MesSembrado } from "../simulador/index";
import type { Base } from "./_base";

export const PASOS_DEL_DEMO = ["3b", "14b", "extintor"] as const;
export type PasoDelDemo = (typeof PASOS_DEL_DEMO)[number];

export const EXTINTOR = "Extintor multipropósito ABC de 10 libras";
export const BOTIQUIN = "Botiquín de primeros auxilios tipo A"; // el único renglón que el modelo grabado conoce
export const ID_DEL_BOTIQUIN = 79301;
// D199, opción A (Alejo, 04/12/2026: «Sí, siémbrala»): la segunda compra del extintor, para la escena 3a del video corto.
export const ID_DE_LA_SEGUNDA_DEL_EXTINTOR = 79302;
// [S] La cuenta a la que el contador corrige el extintor en 3a (D200; la dice un contador): un extintor nuevo de
// menor cuantía como gasto diverso, no la de mantenimiento que el historial copia de la recarga de la cocina.
export const CUENTA_DEL_EXTINTOR = { codigo: "519595", nombre: "Otros gastos diversos" } as const;

type Mes = MesSembrado;

export function pasoPedido(argv: readonly string[]): PasoDelDemo | null {
  const pedido = (argv[2] ?? "").toLowerCase();
  return (PASOS_DEL_DEMO as readonly string[]).includes(pedido) ? (pedido as PasoDelDemo) : null;
}

type Renglon = CompraDianSembrada["reglones"][number];

// Copia de una compra sembrada con otro id, otro número y otro CUFE. `cambiar` ajusta sus renglones (otro ítem, otro
// precio); `numeroExterno` y `fecha`, si se dan, reemplazan el número del proveedor (si no, el de la original con
// `sufijo`) y la fecha.
export function copiaDeCompra(
  original: CompraDianSembrada, id: number, sufijo: string, cambiar: (r: Renglon) => Renglon = (r) => r,
  otros: { numeroExterno?: string; fecha?: string; numero?: number } = {},
): CompraDianSembrada {
  const reglones = original.reglones.map((r, k) => ({ ...cambiar(r), id: id * 100 + k }));
  const base = reglones.reduce((s, r) => s + r.valorTotal, 0);
  const proporcion = original.reglones.reduce((s, r) => s + r.valorTotal, 0);
  // El IVA se escala con la base: la copia conserva la misma tarifa que la original.
  const valorTotal = Math.round((original.valorTotal * base) / proporcion);
  return {
    ...original, id, estado: "causada", numero: otros.numero ?? original.numero + 5000, numeroExterno: otros.numeroExterno ?? `${original.numeroExterno}${sufijo}`,
    fecha: otros.fecha ?? original.fecha, cufe: `${original.cufe.slice(0, 80)}${String(id).padStart(16, "0")}`, reglones, valorTotal, historia: null,
  };
}

async function insertarEnElDoble(sql: Base, nueva: CompraDianSembrada): Promise<void> {
  await sql`
    insert into doble_wo.compras_dian (id, estado, fecha, numero, prefijo, id_tercero, valor_total, concepto, cufe, cuerpo)
    values (${nueva.id}, 'causada', ${nueva.fecha}, ${nueva.numero}, ${nueva.prefijo}, ${nueva.idTerceroExterno}, ${nueva.valorTotal}, ${nueva.concepto}, ${nueva.cufe},
            ${sql.json(cuerpoDeCompraDian(nueva) as Parameters<typeof sql.json>[0])})`;
}

// Una compra más en el doble, causada «ahora» desde la DIAN (copiaDeCompra). La limpieza de las pruebas la borra por su fecha.
export async function causarEnElDoble(
  sql: Base, original: CompraDianSembrada, id: number, sufijo: string, cambiar: (r: Renglon) => Renglon = (r) => r,
): Promise<CompraDianSembrada> {
  const nueva = copiaDeCompra(original, id, sufijo, cambiar);
  await insertarEnElDoble(sql, nueva);
  return nueva;
}

const compraDelExtintor = (mes: Mes): CompraDianSembrada => {
  const delExtintor = mes.doble.comprasDian.find((c) => c.reglones.some((r) => r.concepto === EXTINTOR));
  if (!delExtintor) throw new Error("Falta la compra sembrada del extintor");
  return delExtintor;
};

// Paso «extintor» (D199, opción A): Surtimax vuelve a venderle a Cable lo mismo que en SM-1519, extintor incluido, y
// World Office la causa desde la DIAN con el extintor en el producto genérico (sin contabilización), como la primera.
// Es la compra «siguiente» de la escena 3a del video corto: cuando el contador corrige el extintor de SM-1519 y lo
// guarda como regla, esta sale con la cuenta de la regla y dice por qué. Número y fecha propios [S]: SM-1588, el 27.
export function segundaDelExtintor(mes: Mes): CompraDianSembrada {
  const primera = compraDelExtintor(mes);
  return copiaDeCompra(primera, ID_DE_LA_SEGUNDA_DEL_EXTINTOR, "", (r) => r, { numeroExterno: "1588", fecha: "2026-10-27", numero: primera.numero + 6000 });
}

export async function causarSegundaDelExtintor(sql: Base, mes: Mes): Promise<{ factura: CompraDianSembrada; yaEstaba: boolean }> {
  const factura = segundaDelExtintor(mes);
  const [ya] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.compras_dian where id = ${factura.id}`;
  if ((ya?.n ?? 0) > 0) return { factura, yaEstaba: true };
  await insertarEnElDoble(sql, factura);
  return { factura, yaEstaba: false };
}

// Paso 3b: World Office causa otra compra del mayorista de Cable, la del extintor con un botiquín en su lugar: un
// renglón que ni una regla ni el historial cubren. Si ya estaba (otra corrida o el recorrido), no la repite.
export async function causarBotiquin(sql: Base, mes: Mes): Promise<{ factura: CompraDianSembrada; yaEstaba: boolean }> {
  const delExtintor = compraDelExtintor(mes);
  const cambiar = (r: Renglon) => (r.concepto === EXTINTOR ? { ...r, concepto: BOTIQUIN } : r);
  const [ya] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.compras_dian where id = ${ID_DEL_BOTIQUIN}`;
  if ((ya?.n ?? 0) > 0) {
    const reglones = delExtintor.reglones.map((r, k) => ({ ...cambiar(r), id: ID_DEL_BOTIQUIN * 100 + k }));
    return { factura: { ...delExtintor, id: ID_DEL_BOTIQUIN, numeroExterno: `${delExtintor.numeroExterno}md`, reglones }, yaEstaba: true };
  }
  return { factura: await causarEnElDoble(sql, delExtintor, ID_DEL_BOTIQUIN, "md", cambiar), yaEstaba: false };
}

// Paso 14b: en World Office se reprocesan los documentos DIAN pendientes. En el doble, por su ruta solo del demo
// (`POST /demo/reprocesarDian`), una por factura en «Error al crear». Devuelve las que pasaron a causadas.
export async function reprocesarPendientes(mes: Mes): Promise<CompraDianSembrada[]> {
  const token = `demo-paso-${randomUUID()}`;
  const almacen = almacenDeSupabase();
  const hechas: CompraDianSembrada[] = [];
  for (const c of mes.doble.comprasDian.filter((x) => x.estado === "error_al_crear")) {
    const respuesta = await atender(
      new Request("http://doble.test/api/doble-wo/demo/reprocesarDian", { method: "POST", headers: { "content-type": "application/json", authorization: `WO ${token}` }, body: JSON.stringify({ id: c.id }) }),
      almacen, token,
    );
    if (respuesta.status === 200) hechas.push(c);
    else if (respuesta.status !== 404) throw Object.assign(new Error("reprocesar"), { code: `DOBLE_HTTP_${respuesta.status}` });
  }
  return hechas;
}
