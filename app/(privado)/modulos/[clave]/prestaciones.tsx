// R38 · «Prestaciones» en la Nómina del contador: en el mes que toca (prima en junio y diciembre, intereses en enero y
// cesantías en febrero), por sede, lo que se le liquida a cada persona, lo provisionado y la diferencia, y el documento
// que se propone (débito a la provisión, el ajuste al gasto y la cuenta por pagar de cada persona). Lo calcula el
// motor puro al leer (lib/prestaciones.ts): la historia sembrada no se reescribe. El documento que se guarda lo propone
// el motor al procesar la nómina del mes y pasa por los dos pasos, como la nómina. Sin cédulas en pantalla.
// R58 · Limpia (maqueta 86-modulos.js, lado «después»): una fila por concepto (prima, intereses o cesantías) con lo
// liquidado en todas las sedes y lo que falta o sobra (nucleo/nomina-limpia.ts); en su panel, lo de siempre, por sede.
import type { SupabaseClient } from "@supabase/supabase-js";
import { HandCoins } from "lucide-react";
import { FilaQueAbreYParte } from "@/components/fila-de-lista";
import { Panel } from "@/components/panel";
import { resumenDePrestacion } from "@/nucleo/nomina-limpia";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { leerPrestaciones, type PrestacionDeLaSede } from "@/lib/prestaciones";
import { NOMBRE_DE_PRESTACION } from "@/motores/nomina/prestaciones";
import { mesLargo } from "@/nucleo/calendario";
import { estadoDeLaNomina } from "@/nucleo/contador";
import { formatoPesos, type Centavos } from "@/nucleo/dinero";
import { decimalDe } from "@/nucleo/parametros";
import { validarNomina } from "../../_ciclo/acciones";
import { EstadoDeNomina } from "./estado-de-nomina";

const VOLVER = "/modulos/nomina";
const dias = (centesimas: bigint): string => decimalDe(centesimas, 100n);
// La diferencia: la cifra sola, a la derecha, y en una línea aparte si falta (va al gasto) o sobra (se reversa).
function Diferencia({ d, fuerte = false }: { d: Centavos; fuerte?: boolean }) {
  return (
    <>
      <span className={fuerte ? "font-semibold" : undefined}>{formatoPesos((d < 0n ? -d : d) as Centavos)}</span>
      <span className="block text-xs font-normal text-muted-foreground">{d === 0n ? "sin diferencia" : d > 0n ? "falta" : "sobra"}</span>
    </>
  );
}
// «de julio a diciembre de 2026»; con años distintos, los dos.
function periodoEnPalabras(meses: readonly string[]): string {
  const desde = meses[0] ?? "";
  const hasta = meses.at(-1) ?? "";
  if (desde === "") return "";
  return desde.slice(0, 4) === hasta.slice(0, 4) ? `de ${mesLargo(desde).replace(/ de \d{4}$/, "")} a ${mesLargo(hasta)}` : `de ${mesLargo(desde)} a ${mesLargo(hasta)}`;
}
// «En febrero de 2027 se liquidan las cesantías»: con su artículo y su verbo.
const CON_ARTICULO: Record<string, { nombre: string; plural: boolean }> = {
  prima: { nombre: "la prima de servicios", plural: false }, cesantias: { nombre: "las cesantías", plural: true }, intereses: { nombre: "los intereses sobre las cesantías", plural: true },
};

function Documento({ p, sede, cerrado, devuelta }: { p: PrestacionDeLaSede; sede: string; cerrado: boolean; devuelta: { de: string; cuando: string; motivo: string } | null }) {
  if (p.guardado) {
    const e = estadoDeLaNomina({ documento: { id: p.guardado.id, estado: p.guardado.estado, validadoEn: p.guardado.validadoEn }, devuelta, novedadesSinDecidir: 0, mesCerrado: false });
    return (
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <EstadoDeNomina e={e} />
            <a href={`/documentos/${p.guardado.id}`} className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-4 md:min-h-6">
              Ver el documento de {sede}
            </a>
          </div>
          <p className={devuelta ? "text-sm" : "text-sm text-muted-foreground"}>{e.detalle}</p>
        </div>
        {e.accion === "validar" ? (
          <form action={validarNomina} className="shrink-0">
            <input type="hidden" name="documento" value={p.guardado.id} />
            <input type="hidden" name="volver" value={VOLVER} />
            <BotonDeEnvio variant="outline" className="min-h-11 w-full md:min-h-9 md:w-auto" enEspera="Validando…">
              Validar y pasar a la dueña
            </BotonDeEnvio>
          </form>
        ) : null}
      </div>
    );
  }
  if (!p.propuesta) return <p className="text-sm text-muted-foreground">No hay nada que liquidar: no se propone documento.</p>;
  return (
    <details className="rounded-lg border border-border">
      <summary className="inline-flex min-h-11 w-full cursor-pointer items-center px-3 text-sm text-primary underline underline-offset-4 md:min-h-9">
        {cerrado ? "El documento que correspondía" : "El documento que se propone"}
        <span className="sr-only"> para {sede}</span>
      </summary>
      <div className="flex flex-col gap-2 px-3 pb-3">
        <p className="text-sm text-muted-foreground">
          {cerrado
            ? `El mes ya está cerrado en ${sede}: este documento no se puede proponer. Así habría quedado.`
            : `Sale al procesar la nómina de ${mesLargo(p.liquidacion.periodo)}: tú validas el documento y la dueña lo autoriza. El pago lo hace tesorería.`}
        </p>
        <Table etiqueta={`Documento de ${NOMBRE_DE_PRESTACION[p.liquidacion.prestacion].toLowerCase()} de ${sede}`}>
          <TableCaption className="sr-only">Las líneas del documento de {NOMBRE_DE_PRESTACION[p.liquidacion.prestacion].toLowerCase()} de {sede}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Cuenta</TableHead>
              <TableHead scope="col">Qué es</TableHead>
              <TableHead scope="col" className="text-right">Débito</TableHead>
              <TableHead scope="col" className="text-right">Crédito</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {p.propuesta.lineas.map((l, k) => (
              <TableRow key={`${l.cuenta}-${k}`}>
                <TableCell className="cifra">{l.cuenta}</TableCell>
                <TableCell className="whitespace-normal">{l.descripcion.replace(/^[^:]*: /, "")}</TableCell>
                <TableCell className="cifra text-right">{l.debito > 0n ? formatoPesos(l.debito) : ""}</TableCell>
                <TableCell className="cifra text-right">{l.credito > 0n ? formatoPesos(l.credito) : ""}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={2} className="font-semibold">Sumas iguales</TableCell>
              <TableCell className="cifra text-right font-semibold">{formatoPesos(p.propuesta.lineas.reduce((n, l) => n + l.debito, 0n) as Centavos)}</TableCell>
              <TableCell className="cifra text-right font-semibold">{formatoPesos(p.propuesta.lineas.reduce((n, l) => n + l.credito, 0n) as Centavos)}</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </details>
  );
}

const COLOR_DEL_RESUMEN = { atencion: "font-semibold text-warning-foreground", bien: "text-success-foreground", transito: "text-muted-foreground" } as const;

export async function PrestacionesDelMes({ cliente, mes, sedes, cerradas, devueltas, pedido, cerrar }: {
  cliente: SupabaseClient; mes: string; sedes: { id: string; nombre: string }[]; cerradas: ReadonlySet<string>; pedido: string | null; cerrar: string;
  devueltas: ReadonlyMap<string, { de: string; cuando: string; motivo: string }>; // por documento, el traspaso devolver_nomina abierto
}) {
  const r = await leerPrestaciones(cliente, mes, sedes);
  if (!r.ok) {
    return <p className="rounded-xl border border-destructive-border bg-destructive-surface p-4 text-sm text-destructive">No se pudieron leer las prestaciones de las sedes. Vuelve a cargar la página en un momento.</p>;
  }
  if (r.tocan.length === 0) return null;
  const conArticulo = r.tocan.map((p) => CON_ARTICULO[p] ?? { nombre: NOMBRE_DE_PRESTACION[p].toLowerCase(), plural: false });
  const nombres = conArticulo.map((x) => x.nombre).join(" y ");
  const verbo = conArticulo.length > 1 || conArticulo[0]?.plural ? "se liquidan" : "se liquida";
  const base = r.tocan.length === 1 && r.tocan[0] === "intereses"
    ? "Los intereses son el 12 % anual de las cesantías del año, por los días trabajados."
    : "La base es el promedio del periodo: sueldo, extras y auxilio de transporte para quien lo recibe.";
  const intro = `En ${mesLargo(mes)} ${verbo} ${nombres}, por persona y contra lo que provisionó la nómina de cada mes. ${base} Lo que falta va al gasto; lo que sobra se reversa.`;
  return (
    <section aria-labelledby="prestaciones" id="prestaciones-del-mes" className="flex flex-col gap-2">
      <h2 id="prestaciones" className="flex items-center gap-2 text-base font-semibold">
        <HandCoins aria-hidden="true" className="size-4 shrink-0" />
        Prestaciones<span className="sr-only"> · {mesLargo(mes)}</span>
      </h2>
      <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
        {r.tocan.map((prestacion) => {
          const de = r.sedes.flatMap((x) => x.prestaciones.filter((p) => p.liquidacion.prestacion === prestacion));
          const resumen = resumenDePrestacion(de.map((p) => ({ total: p.liquidacion.total, diferencia: p.liquidacion.diferencia })));
          const meses = de[0]?.liquidacion.meses ?? [];
          return (
            <FilaQueAbreYParte
              key={prestacion}
              panel={`prestaciones-${prestacion}`}
              nombre={NOMBRE_DE_PRESTACION[prestacion]}
              detalle={[meses.length > 0 ? periodoEnPalabras(meses) : "", de.length === 1 ? "1 sede" : `${de.length} sedes`].filter((t) => t !== "").join(" · ")}
              valor={<><b className="cifra font-semibold text-foreground">{resumen.cifra}</b> · <span className={COLOR_DEL_RESUMEN[resumen.tono]}>{resumen.diferencia}</span></>}
            />
          );
        })}
      </ul>
      {r.tocan.map((prestacion) => {
        const id = `prestaciones-${prestacion}`;
        const ver = pedido === id;
        return (
          <Panel key={ver ? `${id}-abierto` : id} id={id} abierto={ver} cerrar={cerrar} titulo={`${NOMBRE_DE_PRESTACION[prestacion]} · ${mesLargo(mes)}`} cuerpoEnfocable className="md:w-[720px]">
            <p className="text-muted-foreground">{intro}</p>
            {r.sedes.map(({ sede, prestaciones: todas, falta }) => {
              const prestaciones = todas.filter((p) => p.liquidacion.prestacion === prestacion);
              return prestaciones.length === 0 && !falta ? null : (
        <div key={sede.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
          <h3 className="font-semibold">{sede.nombre}</h3>
          {falta ? <p className="text-sm text-muted-foreground">{falta}</p> : null}
          {prestaciones.map((p) => {
            const nombre = NOMBRE_DE_PRESTACION[p.liquidacion.prestacion];
            return (
              <div key={p.liquidacion.prestacion} className="flex flex-col gap-2">
                <h4 className="text-sm font-semibold">
                  {nombre}
                  {p.liquidacion.meses.length > 0 ? <span className="font-normal text-muted-foreground"> · {periodoEnPalabras(p.liquidacion.meses)}</span> : null}
                </h4>
                {p.alertas.map((a) => (
                  <p key={a} className="rounded-lg border border-warning-border bg-warning px-3 py-2 text-sm text-warning-foreground">{a}</p>
                ))}
                <Table etiqueta={`${nombre} de ${sede.nombre}, por persona`}>
                  <TableCaption className="sr-only">{nombre} de {sede.nombre}, por persona: lo liquidado, lo provisionado y la diferencia</TableCaption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Persona</TableHead>
                      <TableHead scope="col" className="text-right">Días</TableHead>
                      <TableHead scope="col" className="text-right">Base</TableHead>
                      <TableHead scope="col" className="text-right">Liquidado</TableHead>
                      <TableHead scope="col" className="text-right">Provisionado</TableHead>
                      <TableHead scope="col" className="text-right">Diferencia</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {p.liquidacion.personas.map((x) => (
                      <TableRow key={x.identificacion}>
                        <TableCell className="whitespace-normal">
                          <span className="font-medium">{x.nombre}</span>
                          <details className="text-xs text-muted-foreground">
                            <summary className="inline-flex min-h-11 cursor-pointer items-center text-primary underline underline-offset-4 md:min-h-6">
                              La cuenta<span className="sr-only"> de {x.nombre}</span>
                            </summary>
                            <span className="block max-w-prose">{x.cuenta}</span>
                          </details>
                        </TableCell>
                        <TableCell className="cifra text-right">{dias(x.dias)}</TableCell>
                        <TableCell className="cifra text-right">{formatoPesos(x.base)}</TableCell>
                        <TableCell className="cifra text-right">{formatoPesos(x.valor)}</TableCell>
                        <TableCell className="cifra text-right">{formatoPesos(x.provisionado)}</TableCell>
                        <TableCell className="cifra text-right"><Diferencia d={x.diferencia} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell colSpan={3} className="font-semibold">Total</TableCell>
                      <TableCell className="cifra text-right font-semibold">{formatoPesos(p.liquidacion.total)}</TableCell>
                      <TableCell className="cifra text-right font-semibold">{formatoPesos(p.liquidacion.provisionado)}</TableCell>
                      <TableCell className="cifra text-right"><Diferencia d={p.liquidacion.diferencia} fuerte /></TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
                <Documento p={p} sede={sede.nombre} cerrado={cerradas.has(sede.id)} devuelta={p.guardado ? devueltas.get(p.guardado.id) ?? null : null} />
              </div>
            );
          })}
        </div>
              );
            })}
          </Panel>
        );
      })}
    </section>
  );
}
