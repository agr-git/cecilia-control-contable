// #65 (revisión de Martina de Mi sede de Brayan, hallazgo 10): en Mi sede, cada proveedor de «Lo que te toca pedir
// esta semana» va plegado, con el proveedor, «N productos» y el total estimado a la vista, y una línea arriba con
// cuántos proveedores son y el total. La tabla de Planeación no cambia. Sin base: se pinta el componente.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PedidosEnLista, PedidosEnTabla } from "@/components/planeacion/pedidos";
import { visible } from "./_navegador";

const fila = (proveedor: string, nit: string, producto: string, comprar: string, costo: string, centavos: string): Record<string, string> => ({
  ingrediente: producto, clase: "Materia prima", proveedor, proveedor_nit: nit, consumo_de_cuatro_semanas: "70 kg", consumo_diario: "2,5 kg", existencia: "8,2 kg",
  comprar, costo_estimado: costo, costo_estimado_centavos: centavos, cuenta: "prueba", de_donde_sale_la_existencia: "prueba", de_donde_sale_el_proveedor: "prueba",
});
const FILAS = [
  fila("Carnes de prueba", "900999361", "Carne de res (P001)", "15 kg", "$ 480.000", "48000000"),
  fila("Carnes de prueba", "900999361", "Pollo (P002)", "4 kg", "$ 60.000", "6000000"),
  fila("Carnes de prueba", "900999361", "Arroz (P003)", "0 kg", "$ 0", "0"),
  fila("Empaques de prueba", "900999362", "Caja para llevar (E001)", "8 und", "$ 4.000", "400000"),
];

describe("#65: los proveedores de Mi sede, plegados", () => {
  it("cada proveedor en un <details> cerrado, con su nombre, «N productos» y el total en el resumen; arriba, cuántos y el total", () => {
    const html = renderToStaticMarkup(createElement(PedidosEnLista, { filas: FILAS, sede: "Cable" }));
    expect(html.match(/<details/g)?.length).toBe(2);
    expect(html).not.toMatch(/<details[^>]* open/);
    const resumenes = [...html.matchAll(/<summary[^>]*>([\s\S]*?)<\/summary>/g)].map((m) => visible(m[1] ?? "").trim());
    expect(resumenes[0]).toMatch(/Carnes de prueba\s*2 productos · total estimado \$ 540\.000/);
    expect(resumenes[1]).toMatch(/Empaques de prueba\s*1 producto · total estimado \$ 4\.000/);
    const texto = visible(html);
    expect(texto).toContain("2 proveedores · total estimado $ 544.000");
    // Dentro, los renglones y «Copiar el pedido», como antes.
    expect(texto).toMatch(/15 kg\s*de Carne de res/);
    expect(texto).toContain("Copiar el pedido para Carnes de prueba");
    expect(texto).not.toContain("Arroz");
    // El toque del resumen, de 44 px.
    expect(html).toMatch(/<summary[^>]*min-h-11/);
  });

  it("un solo proveedor: «1 proveedor»; la tabla de Planeación no se pliega", () => {
    const uno = visible(renderToStaticMarkup(createElement(PedidosEnLista, { filas: FILAS.slice(3), sede: "Cable" })));
    expect(uno).toContain("1 proveedor · total estimado $ 4.000");
    const tabla = renderToStaticMarkup(createElement(PedidosEnTabla, { filas: FILAS, sede: "Cable", prefijo: "x" }));
    expect(tabla).not.toContain("<details");
  });
});
