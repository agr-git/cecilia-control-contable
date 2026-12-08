// R57 · Los reportes de «Por revisar» (maqueta 86-modulos.js y 87-modulos-todos.js, lado «después»): una fila por
// reporte con su resultado (Conciliación bancaria y los demás), una por clase de producto (Inventarios) o una por
// proveedor (Planeación de compras); la nota y la tabla, en el panel. Los paneles llegan cerrados en el HTML (los
// recorridos sin JavaScript los leen) y se abren también con ?panel=<clave>. Nada de lo que muestran cambia: los
// mismos textos del motor, la misma tabla y el mismo «Copiar el pedido».
import type { ReactNode } from "react";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { ChevronDown, ChevronRight } from "lucide-react";
import { BotonDePanel, Panel } from "@/components/panel";
import { Pedir, PedidoEnTabla } from "@/components/planeacion/pedidos";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { pedidosPorProveedor, type PedidoDeProveedor } from "@/motores/planeacion/proveedor";
import { fechaHoraLarga, mesLargo } from "@/nucleo/calendario";
import { CLASES_DE_INVENTARIO, columnasDelReporte, notaDeLaClase, type ClaseDeInventario } from "@/nucleo/clases-inventario";
import { humanizar } from "@/nucleo/palabras";
import { columnasALaVista, filaDelPedido, filasPorClase, resultadoDeLaClase, resultadoDeReporte, type TonoDeFila } from "@/nucleo/resultado-de-reporte";

export type ReporteEnPantalla = { id: string; sede: string; periodo: string; titulo: string; nota: string; generado_en: string; filas: Record<string, string>[] };

// R33: más filas que estas y la tabla va plegada («Ver las N filas»): el extracto entero (45 a 48 líneas por sede).
const FILAS_A_LA_VISTA = 40;

const COLOR: Record<TonoDeFila, string> = { atencion: "font-semibold text-warning-foreground", revisar: "text-foreground", bien: "text-success-foreground", transito: "text-muted-foreground" };
const Resultado = ({ tono, children }: { tono: TonoDeFila; children: ReactNode }) => <span className={COLOR[tono]}>{children}</span>;

// Una fecha (2026-10-14) o un valor en pesos no se parte en dos líneas.
const SIN_PARTIR = /^(-?\$ [\d.,]+|\d{4}-\d{2}-\d{2})$/;
const lugarDe = (r: ReporteEnPantalla): string => (r.sede ? `Sede ${r.sede}` : "Toda la empresa");
const claveDeLaClase = (nombre: string): ClaseDeInventario => CLASES_DE_INVENTARIO.find((c) => c.nombre === nombre)?.clave ?? "materia_prima";
const idDelPedido = (r: ReporteEnPantalla, p: PedidoDeProveedor, k: number): string => `pedido-${r.id}-${p.nit || `sin-${k}`}`;

function TablaPlegable({ plegada, filas, children }: { plegada: boolean; filas: number; children: ReactNode }) {
  if (!plegada) return <>{children}</>;
  return (
    <details className="group/filas">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-medium md:min-h-0 [&::-webkit-details-marker]:hidden">
        Ver las {filas} filas
        <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-open/filas:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

// La fila de un reporte, una clase o un proveedor: el nombre y su detalle a la izquierda y el resultado a la derecha;
// en el teléfono, si el resultado no cabe al lado, baja a su propia línea (no aprieta el nombre).
function FilaDeReporte({ panel, nombre, detalle, valor }: { panel: string; nombre: string; detalle: string; valor?: ReactNode }) {
  return (
    <li data-fila="">
      <BotonDePanel panel={panel} className="flex min-h-12 w-full cursor-pointer items-center gap-x-3 px-4 py-2 text-left hover:bg-accent focus-visible:-outline-offset-2">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className="flex min-w-0 flex-[1_1_10rem] flex-col">
            <span className="font-medium">{nombre}</span>
            <span className="text-xs text-muted-foreground"> {detalle}</span>
          </span>{" "}
          {valor !== undefined ? <span className="ml-auto min-w-0 text-right tabular-nums">{valor}</span> : null}
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </BotonDePanel>
    </li>
  );
}

function Nota({ r, nota }: { r: ReporteEnPantalla; nota: string }) {
  return (
    <p className="text-muted-foreground">
      {nota} Calculado el {fechaHoraLarga(r.generado_en)} Es un reporte: no es un asiento ni sale hacia World Office.
    </p>
  );
}

// La tabla de un reporte, tal cual (las columnas en el orden en que las dejó el motor).
function TablaDelReporte({ r, columnas }: { r: ReporteEnPantalla; columnas: string[] }) {
  return (
    <TablaPlegable plegada={r.filas.length > FILAS_A_LA_VISTA} filas={r.filas.length}>
      <Table etiqueta={r.titulo}>
        <TableHeader>
          <TableRow>
            {columnas.map((c) => (
              <TableHead key={c}>{humanizar(c)}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {r.filas.map((fila, k) => (
            <TableRow key={k}>
              {columnas.map((c) => (
                <TableCell key={c} className={cn("align-top", SIN_PARTIR.test(fila[c] ?? "") ? "text-right whitespace-nowrap tabular-nums" : "min-w-40 whitespace-normal")}>
                  {fila[c] ?? ""}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TablaPlegable>
  );
}

// Inventarios: una sola tabla con todas las columnas, en su orden; a la vista, las cinco que se usan (columnasALaVista)
// y las demás detrás de «Ver todas las columnas» [S]. Sin JavaScript: el «details» abierto las muestra (:has), y su
// texto llega en el HTML una sola vez.
function TablaDeLaClase({ titulo, filas }: { titulo: string; filas: Record<string, string>[] }) {
  const columnas = columnasDelReporte(filas).filter((c) => c !== "clase");
  const aLaVista = new Set(columnasALaVista(columnas));
  const otras = columnas.length - aLaVista.size;
  const celda = (c: string) => (aLaVista.has(c) ? "" : "hidden group-has-[[data-columnas][open]]/columnas:table-cell");
  return (
    <div className="group/columnas flex min-w-0 flex-col gap-2">
      {otras > 0 ? (
        <details data-columnas="" className="group/todas text-sm">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 font-medium md:min-h-0 [&::-webkit-details-marker]:hidden">
            Ver todas las columnas ({columnas.length})
            <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-open/todas:rotate-180 motion-reduce:transition-none" />
          </summary>
        </details>
      ) : null}
      <TablaPlegable plegada={filas.length > FILAS_A_LA_VISTA} filas={filas.length}>
        <Table etiqueta={titulo}>
          <TableHeader>
            <TableRow>
              {columnas.map((c) => (
                <TableHead key={c} className={celda(c)}>
                  {humanizar(c)}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filas.map((fila, k) => (
              <TableRow key={k}>
                {columnas.map((c) => (
                  <TableCell key={c} className={cn("whitespace-normal align-top", celda(c))}>
                    {fila[c] ?? ""}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TablaPlegable>
    </div>
  );
}

function Encabezado({ n, ayuda }: { n: number; ayuda: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <h2 id="reportes" className="text-base font-semibold">
        Reportes <span className="cifra font-semibold text-muted-foreground">{n}</span>
      </h2>
      {ayuda}
    </div>
  );
}

const QUE_ES_UN_REPORTE = (
  <AyudaAlTocar titulo="Qué es un reporte">
    <p>Lo que el motor calcula y no es un asiento: no pasa por la bandeja ni sale hacia World Office. Cada reporte dice con qué se calculó y cuándo.</p>
  </AyudaAlTocar>
);

export function ReportesDelModulo({ modulo, reportes, clase, pedido, cerrar }: { modulo: string; reportes: ReporteEnPantalla[]; clase: ClaseDeInventario | null; pedido: string | null; cerrar: string }) {
  if (reportes.length === 0) return null;
  const abierto = (id: string, alPedirElReporte: boolean): boolean => pedido === id || alPedirElReporte;

  // ---------- Planeación de compras: una fila por proveedor, por sede ----------
  if (modulo === "planeacion") {
    return (
      <section aria-labelledby="reportes" className="flex flex-col gap-4">
        <h2 id="reportes" className="sr-only">
          Sugerencia de compra de la semana
        </h2>
        {reportes.map((r) => {
          const pedidos = pedidosPorProveedor(r.filas, { conTodo: true });
          const sede = r.sede ? `Sede ${r.sede}` : "Toda la empresa";
          return (
            <section key={r.id} aria-labelledby={`sede-${r.id}`} className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <h3 id={`sede-${r.id}`} className="text-base font-semibold">
                  {r.sede || "Toda la empresa"} <span className="cifra font-semibold text-muted-foreground">{pedidos.length}</span>
                </h3>
                <AyudaAlTocar titulo={`Cómo se calculó la sugerencia de ${sede}`}>
                  <Nota r={r} nota={r.nota} />
                </AyudaAlTocar>
              </div>
              {pedidos.length === 0 ? (
                <p className="text-sm text-muted-foreground">El cálculo no dejó ninguna fila.</p>
              ) : (
                <ul aria-label={`Proveedores de ${sede}`} className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
                  {pedidos.map((p, k) => {
                    const fila = filaDelPedido(p);
                    return <FilaDeReporte key={idDelPedido(r, p, k)} panel={idDelPedido(r, p, k)} nombre={p.proveedor} detalle={fila.detalle} valor={fila.valor ? <b className="cifra font-semibold text-foreground">{fila.valor}</b> : undefined} />;
                  })}
                </ul>
              )}
              {pedidos.map((p, k) => {
                const id = idDelPedido(r, p, k);
                // ?panel=reporte-<id> (R56) abre el primer proveedor de esa sede.
                const ver = abierto(id, k === 0 && pedido === `reporte-${r.id}`);
                return (
                  <Panel key={ver ? `${id}-abierto` : id} id={id} abierto={ver} cerrar={cerrar} titulo={p.proveedor} subtitulo={`${r.titulo} · ${sede} · ${mesLargo(r.periodo)}`} pie={filaDelPedido(p).valor ? <Pedir pedido={p} sede={r.sede} principal /> : undefined} cuerpoEnfocable className="md:w-[840px]">
                    <PedidoEnTabla pedido={p} sede={r.sede} id={`${id}-titulo`} conPedir={false} />
                  </Panel>
                );
              })}
            </section>
          );
        })}
      </section>
    );
  }

  // ---------- Inventarios: una fila por clase de producto, por reporte (sede) ----------
  if (modulo === "inventarios") {
    // Con una clase elegida, el conteo que no trae nada de ella también se ve (con su frase), como antes.
    const nombreElegido = CLASES_DE_INVENTARIO.find((c) => c.clave === clase)?.nombre;
    const grupos = (r: ReporteEnPantalla) => (r.filas.length === 0 && nombreElegido ? [{ clase: nombreElegido, filas: [] as Record<string, string>[] }] : filasPorClase(r.filas));
    const filas = reportes.flatMap((r) => grupos(r).map((g) => ({ r, ...g, clave: claveDeLaClase(g.clase), resultado: resultadoDeLaClase(g.filas) })));
    return (
      <section aria-labelledby="reportes" className="flex flex-col gap-2">
        <Encabezado n={filas.length} ayuda={QUE_ES_UN_REPORTE} />
        <ul aria-label="Reportes" className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
          {filas.map((f) => (
            <FilaDeReporte key={`${f.r.id}-${f.clave}`} panel={`reporte-${f.r.id}-${f.clave}`} nombre={`${f.clase} (${f.filas.length})`} detalle={`${lugarDe(f.r)} · ${f.r.titulo}`} valor={<Resultado tono={f.resultado.tono}>{f.resultado.texto}</Resultado>} />
          ))}
        </ul>
        {filas.map((f, i) => {
          const id = `reporte-${f.r.id}-${f.clave}`;
          const ver = abierto(id, pedido === `reporte-${f.r.id}` && filas.findIndex((g) => g.r.id === f.r.id) === i);
          return (
            <Panel key={ver ? `${id}-abierto` : id} id={id} abierto={ver} cerrar={cerrar} titulo={`${f.r.titulo} · ${lugarDe(f.r)} · ${mesLargo(f.r.periodo)}`} subtitulo={`${f.clase} (${f.filas.length})`} cuerpoEnfocable className="md:w-[720px]">
              <Nota r={f.r} nota={notaDeLaClase(f.r.nota, clase ?? f.clave)} />
              {f.filas.length === 0 ? <p className="text-muted-foreground">Este conteo no trae productos de {f.clase.toLowerCase()}.</p> : <TablaDeLaClase titulo={`${f.r.titulo}: ${f.clase}`} filas={f.filas} />}
            </Panel>
          );
        })}
      </section>
    );
  }

  // ---------- Conciliación bancaria y los demás: una fila por reporte con su resultado ----------
  return (
    <section aria-labelledby="reportes" className="flex flex-col gap-2">
      <Encabezado n={reportes.length} ayuda={QUE_ES_UN_REPORTE} />
      <ul aria-label="Reportes" className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
        {reportes.map((r) => {
          const resultado = resultadoDeReporte(r);
          return <FilaDeReporte key={r.id} panel={`reporte-${r.id}`} nombre={r.titulo} detalle={`${lugarDe(r)} · ${mesLargo(r.periodo)}`} valor={<Resultado tono={resultado.tono}>{resultado.texto}</Resultado>} />;
        })}
      </ul>
      {reportes.map((r) => {
        const id = `reporte-${r.id}`;
        const ver = abierto(id, false);
        // #58: lo sin recalcular de Impuestos no es columna: ya lo dice «cómo se calcula».
        const columnas = Object.keys(r.filas[0] ?? {}).filter((c) => c !== "sin_recalcular" && c !== "sin_recalcular_cuantas");
        return (
          <Panel key={ver ? `${id}-abierto` : id} id={id} abierto={ver} cerrar={cerrar} titulo={`${r.titulo} · ${lugarDe(r)} · ${mesLargo(r.periodo)}`} cuerpoEnfocable className="md:w-[720px]">
            <Nota r={r} nota={r.nota} />
            {r.filas.length === 0 ? <p className="text-muted-foreground">El cálculo no dejó ninguna fila.</p> : <TablaDelReporte r={r} columnas={columnas} />}
          </Panel>
        );
      })}
    </section>
  );
}
