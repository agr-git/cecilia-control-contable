// R35 · El sobrante de inventario «Por digitar en World Office» (D131 [S]; corrección de Martina a D126). Funciones puras.
// La API de World Office no tiene entrada de almacén (verificado en la especificación: solo SalidaAlmacen), así que el
// sobrante de un conteo no sale por la cola ni gasta cupo: se descarga un archivo con el formato de una entrada de
// almacén y se digita allá. Queda «Digitado» cuando la existencia que se lee de World Office ya muestra lo contado de
// cada producto. SUPUESTOS: el orden de las columnas del archivo (World Office no publica un formato de importación de
// entradas de almacén) y que la existencia leída sirva para saberlo (una venta entre el conteo y la lectura la baja).
// Solo se lee la existencia de la materia prima de las sedes con World Office POS (lib/existencias.ts): el aseo, los
// empaques y la sede sin World Office POS siguen «Por digitar» (D150).
import { renglonesDe, type RenglonDeAjuste } from "../motores/inventarios/agrupado";

export { renglonesDe };

const numero = (milesimas: bigint): string => {
  const signo = milesimas < 0n ? "-" : "";
  const m = milesimas < 0n ? -milesimas : milesimas;
  const resto = (m % 1000n).toString().padStart(3, "0").replace(/0+$/, "");
  return `${signo}${(m / 1000n).toString()}${resto ? `.${resto}` : ""}`;
};
const pesos = (centavos: bigint): string => {
  const resto = (centavos % 100n).toString().padStart(2, "0").replace(/0+$/, "");
  return `${(centavos / 100n).toString()}${resto ? `.${resto}` : ""}`;
};
const campo = (valor: string): string => (/[",\n]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor);
const enArchivo = (texto: string): string => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function archivoPorDigitar(x: {
  fecha: string; numero: string; sede: { nombre: string; bodega_wo: string; centro_costo_wo: string }; renglones: readonly RenglonDeAjuste[];
  productos: ReadonlyMap<string, { nombre: string; unidad: string }>;
}): { nombre: string; contenido: string } {
  const filas = x.renglones.map((r) => {
    const cantidad = BigInt(r.cantidad_milesimas);
    const total = BigInt(r.valor_centavos);
    // costo unitario = total ÷ cantidad, en centavos redondeados (la cantidad va en milésimas).
    const unitario = cantidad === 0n ? 0n : (total * 1000n + cantidad / 2n) / cantidad;
    const p = x.productos.get(r.producto);
    return ["Entrada de almacén", x.fecha, r.producto, p?.nombre ?? "", x.sede.bodega_wo, numero(cantidad), p?.unidad ?? "", pesos(unitario), pesos(total), x.sede.centro_costo_wo, x.numero].map(campo).join(",");
  });
  return {
    nombre: `entrada-de-almacen-${enArchivo(x.sede.nombre)}-${x.fecha}-${x.numero}.csv`,
    contenido: ["tipo,fecha,producto,nombre,bodega,cantidad,unidad,costo_unitario,costo_total,centro_costo,referencia", ...filas, ""].join("\n"),
  };
}

export type EstadoDelSobrante = "por_digitar" | "digitado";

// Digitado: World Office ya muestra, de cada producto, por lo menos lo que se contó. Sin lectura de alguno, por digitar.
export function estadoDelSobrante(renglones: readonly RenglonDeAjuste[], existencias: ReadonlyMap<string, bigint>): EstadoDelSobrante {
  if (renglones.length === 0) return "por_digitar";
  const todos = renglones.every((r) => {
    const leida = existencias.get(r.producto);
    return leida !== undefined && /^\d+$/.test(r.conteo_milesimas) && leida >= BigInt(r.conteo_milesimas);
  });
  return todos ? "digitado" : "por_digitar";
}
