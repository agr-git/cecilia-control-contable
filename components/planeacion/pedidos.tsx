// R36 · La sugerencia de compra agrupada por proveedor, con su total estimado y «Copiar el pedido». Dos presentaciones:
// la tabla completa de Planeación (con lo que alcanza y la cuenta a la vista) y la lista corta de Mi sede (solo lo que
// hay que pedir), pensada para el teléfono. No es un asiento ni sale hacia World Office.
import { ChevronDown } from "lucide-react";
import { FilaQueAbre } from "@/components/fila-de-lista";
import { Panel } from "@/components/panel";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centavos, formatoPesos } from "@/nucleo/dinero";
import { hayQueComprar, pedidosPorProveedor, sinCodigo, textoDelPedido, type PedidoDeProveedor } from "@/motores/planeacion/proveedor";
import { CopiarPedido } from "./copiar-pedido";

const idDe = (prefijo: string, p: PedidoDeProveedor, k: number): string => `${prefijo}-${p.nit || `sin-${k}`}`;

// Sin proveedor no hay a quién mandarle el texto: se dice qué hacer en lugar de ofrecer copiarlo.
export function Pedir({ pedido, sede, principal = false }: { pedido: PedidoDeProveedor; sede: string; principal?: boolean }) {
  if (pedido.nit === "") return <p className="text-sm text-muted-foreground">Elige a quién pedirlo: la sede nunca lo compró y el catálogo no dice un proveedor habitual.</p>;
  return <CopiarPedido texto={textoDelPedido(sede || "sin sede", pedido)} proveedor={pedido.proveedor} principal={principal} />;
}

// Planeación: la tabla de un proveedor, con todo lo que se calculó, y «Copiar el pedido» (R57: va en su hoja).
export function PedidoEnTabla({ pedido, sede, id, conPedir = true }: { pedido: PedidoDeProveedor; sede: string; id: string; conPedir?: boolean }) {
  const porPedir = pedido.renglones.filter(hayQueComprar).length;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p id={id} className="text-sm tabular-nums">
        {porPedir === 0 ? "Alcanza: no hace falta pedirle nada" : <>{porPedir} por pedir · total estimado <span className="whitespace-nowrap">{formatoPesos(pedido.total)}</span></>}
      </p>
      <Table etiqueta={`Sugerencia de compra para ${pedido.proveedor}`}>
        <TableHeader>
          <TableRow>
            {/* R57: lo que se pide y cuánto cuesta, primero (en el teléfono lo demás desliza a la derecha). */}
            <TableHead>Producto</TableHead>
            <TableHead className="text-right">Comprar</TableHead>
            <TableHead className="text-right">Costo estimado</TableHead>
            <TableHead className="text-right">Existencia</TableHead>
            <TableHead className="text-right">Consumo diario</TableHead>
            <TableHead>Clase</TableHead>
            <TableHead>Cómo se calculó</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {pedido.renglones.map((f, j) => (
            <TableRow key={j}>
              <TableCell className="whitespace-normal align-top">{f.ingrediente}</TableCell>
              <TableCell className="text-right align-top font-semibold whitespace-nowrap tabular-nums">{f.comprar}</TableCell>
              <TableCell className="text-right align-top whitespace-nowrap tabular-nums">{f.costo_estimado}</TableCell>
              <TableCell className="text-right align-top whitespace-nowrap tabular-nums">{f.existencia}</TableCell>
              <TableCell className="text-right align-top whitespace-nowrap tabular-nums">{f.consumo_diario}</TableCell>
              <TableCell className="align-top">{f.clase}</TableCell>
              <TableCell className="min-w-56 whitespace-normal align-top text-xs text-muted-foreground">
                {f.cuenta}. Existencia: {f.de_donde_sale_la_existencia}. Proveedor: {f.de_donde_sale_el_proveedor}.
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {conPedir && porPedir > 0 ? <Pedir pedido={pedido} sede={sede} /> : null}
    </div>
  );
}

// Una tabla por proveedor, todas seguidas (la vista de antes de R57; la pantalla ya no la usa).
export function PedidosEnTabla({ filas, sede, prefijo }: { filas: readonly Record<string, string>[]; sede: string; prefijo: string }) {
  const pedidos = pedidosPorProveedor(filas, { conTodo: true });
  return (
    <div className="flex flex-col gap-6">
      {pedidos.map((pedido, k) => {
        const id = idDe(`proveedor-${prefijo}`, pedido, k);
        return (
          <section key={id} aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
            <h3 id={id} className="min-w-0 text-sm font-semibold break-words">
              {pedido.proveedor}
            </h3>
            <PedidoEnTabla pedido={pedido} sede={sede} id={`${id}-cuanto`} />
          </section>
        );
      })}
    </div>
  );
}

// Mi sede: solo lo que hay que pedir, por proveedor, en renglones cortos. #65: cada proveedor plegado (el patrón de
// /limites, la Bandeja y /salida), con su nombre, cuántos productos y el total a la vista; se abre uno a la vez para
// copiar el pedido. Todos cerrados: el orden de los proveedores no dice cuál es urgente [S].
export function PedidosEnLista({ filas, sede }: { filas: readonly Record<string, string>[]; sede: string }) {
  const pedidos = pedidosPorProveedor(filas);
  if (pedidos.length === 0) return <p className="text-sm text-muted-foreground">Con lo que hay en la sede alcanza para la semana: no hace falta pedir nada.</p>;
  const total = centavos(pedidos.reduce((n, p) => n + p.total, 0n));
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm tabular-nums">
        {pedidos.length} {pedidos.length === 1 ? "proveedor" : "proveedores"} · total estimado <span className="whitespace-nowrap">{formatoPesos(total)}</span>
      </p>
      <ul className="flex flex-col gap-2">
        {pedidos.map((pedido, k) => {
          const id = idDe("pedir-a", pedido, k);
          const n = pedido.renglones.length;
          return (
            <li key={id}>
              <details className="group rounded-xl border border-border bg-card">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span id={id} className="text-base font-semibold break-words">{pedido.proveedor}</span>
                    <span className="text-sm tabular-nums text-muted-foreground">
                      {n} {n === 1 ? "producto" : "productos"} · total estimado <span className="whitespace-nowrap">{formatoPesos(pedido.total)}</span>
                    </span>
                  </span>
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                </summary>
                <div className="flex flex-col gap-3 border-t border-border px-3 pt-1 pb-3">
                  <ul aria-labelledby={id} className="flex flex-col divide-y divide-border">
                    {pedido.renglones.map((f, j) => (
                      <li key={j} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                        <span className="min-w-0 break-words">
                          <span className="font-semibold tabular-nums">{f.comprar}</span> de {sinCodigo(f.ingrediente ?? "")}
                        </span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">{f.costo_estimado}</span>
                      </li>
                    ))}
                  </ul>
                  <Pedir pedido={pedido} sede={sede} />
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// R61 · Mi sede limpia (la maqueta, 89-colaboradora.js): una fila por proveedor, con cuántos productos y el total; toda
// la fila abre su hoja con los renglones y «Copiar el pedido» abajo, como acción principal de la hoja. Las filas van
// dentro del plegable y las hojas fuera (un <dialog> dentro de un <details> cerrado no se pinta). Las hojas llegan en el
// HTML del servidor (docs/limpieza.md, «La forma de abrir los paneles») y se abren también por dirección
// (?panel=pedido-<n>). Sin nada por pedir, la frase de siempre.
export function FilasDePedidos({ filas }: { filas: readonly Record<string, string>[] }) {
  const pedidos = pedidosPorProveedor(filas);
  if (pedidos.length === 0) return <p className="text-sm text-muted-foreground">Con lo que hay en la sede alcanza para la semana: no hace falta pedir nada.</p>;
  return (
    <ul aria-label="Por proveedor" className="-mx-4 -mb-3 flex flex-col divide-y divide-border border-t border-border">
      {pedidos.map((pedido, k) => {
        const n = pedido.renglones.length;
        return <FilaQueAbre key={k} panel={`pedido-${k}`} nombre={pedido.proveedor} detalle={`${n} ${n === 1 ? "producto" : "productos"}`} valor={<b className="font-semibold text-foreground">{formatoPesos(pedido.total)}</b>} />;
      })}
    </ul>
  );
}

export function HojasDePedidos({ filas, sede, abierto, cerrar }: { filas: readonly Record<string, string>[]; sede: string; abierto: string | null; cerrar: string }) {
  return pedidosPorProveedor(filas).map((pedido, k) => {
    const id = `pedido-${k}`;
    const n = pedido.renglones.length;
    const porDireccion = abierto === id;
    return (
      <Panel
        key={porDireccion ? `${id}-abierto` : id}
        id={id}
        abierto={porDireccion}
        {...(porDireccion ? { cerrar } : {})}
        titulo={pedido.proveedor}
        subtitulo={`${n} ${n === 1 ? "producto" : "productos"} · total estimado ${formatoPesos(pedido.total)}`}
        pie={<Pedir pedido={pedido} sede={sede} principal />}
      >
        <ul aria-label={`Lo que se le pide a ${pedido.proveedor}`} className="flex flex-col divide-y divide-border">
          {pedido.renglones.map((f, j) => (
            <li key={j} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 break-words">
                <span className="font-semibold tabular-nums">{f.comprar}</span> de {sinCodigo(f.ingrediente ?? "")}
              </span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{f.costo_estimado}</span>
            </li>
          ))}
        </ul>
      </Panel>
    );
  });
}

/** La cabecera del plegable de Mi sede: «3 proveedores · total estimado $ 1.842.000», o que alcanza. */
export function resumenDePedidos(filas: readonly Record<string, string>[]): string {
  const pedidos = pedidosPorProveedor(filas);
  if (pedidos.length === 0) return "Alcanza";
  const total = centavos(pedidos.reduce((n, p) => n + p.total, 0n));
  return `${pedidos.length} ${pedidos.length === 1 ? "proveedor" : "proveedores"} · total estimado ${formatoPesos(total)}`;
}
