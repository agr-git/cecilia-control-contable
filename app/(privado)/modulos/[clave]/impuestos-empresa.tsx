// R8 · Pestaña «Impuestos de la empresa» de Impuestos (decisión 0005, i): los impuestos nacionales son de la empresa,
// aparte del cierre por sede. Para el contador y la dueña. Muestra cifras del mes; no declara ni calcula vencimientos.
// Es la presentación propia de Impuestos dentro de la única pantalla de módulo (decisión 0003).
// R58 · Limpia (maqueta 86-modulos.js, lado «después»): el veredicto («3 diferencias contra World Office») y cuatro
// bloques plegados con su cifra y su diferencia en la cabecera (nucleo/impuestos-empresa.ts, cabecerasDeImpuestos); las
// tablas, dentro, como estaban; cada nota, en su «?». El aviso «Cálculo sin validar por un contador» es la franja de la
// pantalla del módulo, arriba, a la vista. Lo de dentro de un bloque cerrado llega en el HTML (los recorridos lo leen).
import type { ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ChevronDown } from "lucide-react";
import { AbrirPorAncla } from "@/components/abrir-por-ancla";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Veredicto } from "@/components/veredicto";
import { cn } from "@/lib/utils";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { leerImpuestosDeLaEmpresa } from "@/lib/impuestos-empresa";
import { cabecerasDeImpuestos, lineaSinRecalcular, veredictoDeImpuestos, type CabeceraDeBloque, type SinRecalcular } from "@/nucleo/impuestos-empresa";
import { mesLargo } from "@/nucleo/calendario";
import type { Centavos } from "@/nucleo/dinero";
import { pesos } from "@/nucleo/palabras";
import type { DiferenciaContraWo } from "@/lib/impuestos-empresa";

const FALTA = "Falta el auxiliar";
const oFalta = (v: Centavos | null): string => (v === null ? FALTA : pesos(v));

// #58 · Debajo del municipio o del concepto: cuánto de lo esperado es lo que World Office registró y no se recalculó.
function SinRecalcularLinea({ fila }: { fila: SinRecalcular }) {
  const linea = lineaSinRecalcular(fila);
  return linea === null ? null : <span className="block max-w-prose text-xs text-muted-foreground">{linea}</span>;
}

// R41 · Lo que explica cada diferencia contra World Office: la compra o el día de ventas, de «Necesita atención».
function QueLaExplica({ titulo, filas, dice }: { titulo: string; filas: readonly DiferenciaContraWo[]; dice: string }) {
  if (filas.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm">{titulo} ({filas.length}):</p>
      <ul className="flex flex-col gap-1 text-sm">
        {filas.map((c) => (
          <li key={`${c.concepto}-${c.sede}-${c.documento}`}>
            {c.sede} · {c.documento}{c.explicada ? " (ya explicada)" : ""}: {dice} <span className="cifra">{c.esperado}</span>, en World Office <span className="cifra">{c.registrado}</span>, diferencia <span className="cifra">{c.diferencia}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const COLOR_DE_LA_DIFERENCIA: Record<CabeceraDeBloque["tono"], string> = { atencion: "font-semibold text-warning-foreground", bien: "text-success-foreground", transito: "text-muted-foreground" };

// Un bloque plegado: el título, la cifra y la diferencia en la cabecera; el «?» al lado (fuera del <summary>: un botón
// dentro de otro no es válido); dentro, las tablas.
// El título lleva, para el lector de pantalla, el resto del nombre de antes («… de octubre de 2026»).
function Bloque({ id, titulo, oculto, cabecera, ayuda, ayudaTitulo, children }: { id: string; titulo: string; oculto?: string; cabecera: CabeceraDeBloque; ayuda: ReactNode; ayudaTitulo?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} data-bloque={id} className="flex items-start rounded-xl border border-border bg-card has-[summary:hover]:bg-accent">
      <details id={`bloque-${id}`} className="group/bloque min-w-0 flex-1">
        <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-2.5 gap-y-0.5 rounded-xl py-2 pr-2 pl-4 [&::-webkit-details-marker]:hidden">
          <h2 id={id} className="flex-[1_1_9rem] text-base font-semibold">
            {titulo}
            {oculto ? <span className="sr-only">{oculto}</span> : null}
          </h2>
          <span className="text-sm whitespace-nowrap tabular-nums" data-cabecera="">
            <b className="cifra font-semibold">{cabecera.cifra}</b>
            {cabecera.diferencia ? <> · <span className={COLOR_DE_LA_DIFERENCIA[cabecera.tono]}>{cabecera.diferencia}</span></> : null}
          </span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-open/bloque:rotate-180" />
        </summary>
        <div className="flex flex-col gap-2.5 border-t border-border py-3 pr-2 pl-4">{children}</div>
      </details>
      <div className="flex min-h-12 shrink-0 items-center pr-2">
        <AyudaAlTocar titulo={ayudaTitulo ?? titulo}>{ayuda}</AyudaAlTocar>
      </div>
    </section>
  );
}

export async function ImpuestosDeLaEmpresa({ cliente, mes }: { cliente: SupabaseClient; mes: string }) {
  const r = await leerImpuestosDeLaEmpresa(cliente, mes);
  const k = cabecerasDeImpuestos(r);
  return (
    <div className="flex flex-col gap-4">
      {/* #bloque-<id> en la dirección abre ese bloque (lo usan las capturas). */}
      <AbrirPorAncla />
      <div data-veredicto="">
        <Veredicto veredicto={veredictoDeImpuestos(r)}>
          <span className="text-muted-foreground">{mesLargo(mes).replace(/^./, (l) => l.toUpperCase())}, toda la empresa.</span>{" "}
          <AyudaAlTocar titulo="Impuestos de la empresa">
            <p>
              Cifras de {mesLargo(mes)} para toda la empresa, con lo que ya registraron Compras, Conciliación bancaria y las ventas del punto de venta. No es una declaración ni calcula vencimientos. El ICA es de cada sede: va en el cierre por sede.
            </p>
          </AyudaAlTocar>
        </Veredicto>
      </div>

      <Bloque
        id="retencion"
        titulo="Retención en la fuente"
        oculto={` de ${mesLargo(mes)}`}
        cabecera={k.retencion}
        ayuda={
          <>
            <p>Practicada a proveedores: lo que las compras del mes (las que causó World Office y los documentos soporte) llevaron a las cuentas de retención por compras y por servicios. Le retuvieron los datáfonos: lo que las liquidaciones de datáfono llevaron a los anticipos.</p>
            <p>Calculado: la regla de Compras, la base sin IVA por la tarifa del concepto si pasa la base mínima. En World Office: lo que llevó a las cuentas de retención por pagar, según su auxiliar por cuenta (la API no trae las retenciones de una compra). Lo contabilizado es lo que se declara; cada diferencia está en «Necesita atención» y se corrige en World Office.</p>
          </>
        }
      >
        <Table etiqueta="Retención en la fuente por sede">
          <TableCaption className="sr-only">Retención en la fuente de {mesLargo(mes)} por sede</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Sede</TableHead>
              <TableHead className="text-right">Practicada a proveedores</TableHead>
              <TableHead className="text-right">Le retuvieron los datáfonos</TableHead>
              <TableHead className="text-right">ICA que le retuvieron los datáfonos</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {r.retencion.porSede.map((s) => (
              <TableRow key={s.sede}>
                <TableCell>{s.sede}</TableCell>
                <TableCell className="cifra text-right">{pesos(s.practicada)}</TableCell>
                <TableCell className="cifra text-right">{pesos(s.datafonoRetefuente)}</TableCell>
                <TableCell className="cifra text-right">{pesos(s.datafonoReteica)}</TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableHead scope="row">Toda la empresa</TableHead>
              <TableCell className="cifra text-right font-semibold">{pesos(r.retencion.total.practicada)}</TableCell>
              <TableCell className="cifra text-right font-semibold">{pesos(r.retencion.total.datafonoRetefuente)}</TableCell>
              <TableCell className="cifra text-right font-semibold">{pesos(r.retencion.total.datafonoReteica)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <h3 className="text-sm font-semibold">Contra lo contabilizado en World Office</h3>
        {r.contraWo.retefuente.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no está cruzada: se cruza al procesar Impuestos, con el auxiliar por cuenta de World Office del mes.</p>
        ) : (
          <Table etiqueta="Retención en la fuente practicada, calculada y contabilizada en World Office, por concepto">
            <TableCaption className="sr-only">Retención en la fuente practicada a proveedores en {mesLargo(mes)}: lo calculado, lo contabilizado en World Office y la diferencia, por concepto</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Concepto</TableHead>
                <TableHead className="text-right">Calculado</TableHead>
                <TableHead className="text-right">En World Office</TableHead>
                <TableHead className="text-right">Diferencia</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.contraWo.retefuente.map((f) => (
                <TableRow key={f.concepto}>
                  <TableCell className="min-w-40 whitespace-normal">Por {f.concepto}<SinRecalcularLinea fila={f} /></TableCell>
                  <TableCell className="cifra text-right">{pesos(f.esperado)}</TableCell>
                  <TableCell className="cifra text-right">{oFalta(f.registrado)}</TableCell>
                  <TableCell className="cifra text-right">{f.diferencia === null ? "" : pesos(f.diferencia)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <QueLaExplica titulo="Compras que explican la diferencia" filas={r.retefuenteConDiferencia} dice="calculado" />
      </Bloque>

      <Bloque
        id="reteica"
        titulo="Retención de ICA"
        oculto={` de ${mesLargo(mes)}`}
        cabecera={k.reteica}
        ayuda={
          <>
            <p>Practicada a proveedores: la que World Office llevó a la cuenta de retención de ICA por pagar, según su auxiliar por cuenta, contra la tarifa del municipio de la sede que compró. A declarar es lo que registró World Office; cada diferencia está en «Necesita atención» y se corrige en World Office. Las tarifas son de ejemplo.</p>
            <p>Que le practicaron los datáfonos: es un anticipo del ICA de cada sede, lo que las liquidaciones de datáfono llevaron al anticipo de ICA. No se suma a la practicada.</p>
          </>
        }
      >
        <h3 className="text-sm font-semibold">Practicada a proveedores</h3>
        {r.reteica.practicada.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no está calculada: se calcula al procesar Impuestos, con el auxiliar por cuenta de World Office del mes.</p>
        ) : (
          <Table etiqueta="Retención de ICA practicada a proveedores por municipio">
            <TableCaption className="sr-only">Retención de ICA practicada a proveedores en {mesLargo(mes)}, por municipio</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Municipio</TableHead>
                <TableHead className="text-right">Base</TableHead>
                <TableHead className="text-right">Según la tarifa</TableHead>
                <TableHead className="text-right">En World Office</TableHead>
                <TableHead className="text-right">Diferencia</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.reteica.practicada.map((m) => (
                <TableRow key={m.municipio}>
                  <TableCell className="min-w-40 whitespace-normal">{m.municipio}<span className="block text-xs text-muted-foreground">{m.sedes.join(", ")}</span><SinRecalcularLinea fila={m} /></TableCell>
                  <TableCell className="cifra text-right">{pesos(m.base)}</TableCell>
                  <TableCell className="cifra text-right">{pesos(m.esperado)}</TableCell>
                  <TableCell className="cifra text-right">{m.registrado === null ? "Falta el auxiliar" : pesos(m.registrado)}</TableCell>
                  <TableCell className="cifra text-right">{m.diferencia === null ? "" : pesos(m.diferencia)}</TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableHead scope="row">A declarar, toda la empresa</TableHead>
                <TableCell colSpan={3} />
                <TableCell className="cifra text-right font-semibold">{r.reteica.aDeclarar === null ? "Falta el auxiliar" : pesos(r.reteica.aDeclarar)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        )}
        {r.comprasConDiferencia.length > 0 ? (
          <div className="flex flex-col gap-1">
            <p className="text-sm">Compras con diferencia ({r.comprasConDiferencia.length}):</p>
            <ul className="flex flex-col gap-1 text-sm">
              {r.comprasConDiferencia.map((c) => (
                <li key={`${c.sede}-${c.documento}`}>
                  {c.sede} · {c.documento}{c.explicada ? " (ya explicada)" : ""}: según la tarifa <span className="cifra">{c.esperado}</span>, en World Office <span className="cifra">{c.registrado}</span>, diferencia <span className="cifra">{c.diferencia}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <h3 className="text-sm font-semibold">Que le practicaron los datáfonos</h3>
        <ul className="flex flex-col gap-1 text-sm">
          {r.reteica.datafonos.map((m) => (
            <li key={m.municipio}>
              {m.municipio} ({m.sedes.join(", ")}): <span className="cifra">{pesos(m.retenido)}</span>
            </li>
          ))}
        </ul>
      </Bloque>

      <Bloque
        id="ventas"
        titulo={r.ventas.nombre}
        oculto={r.ventas.nombre === "Impuesto al consumo" ? " de las ventas" : undefined}
        cabecera={k.consumo}
        ayuda={
          <>
            <p>Día por día: lo que dicen las ventas del punto de venta contra lo que World Office llevó a la cuenta del impuesto al consumo de la sede, según su auxiliar por cuenta. No se controla solo con la tarifa: la tarifa va en el reporte de cada sede.</p>
            {r.regimenSupuesto ? <p>El régimen de Cecilia (impuesto al consumo o IVA) es un supuesto: lo dice el parámetro impuestos.regimen_ventas.</p> : null}
          </>
        }
      >
        <p className="text-sm">
          {mesLargo(mes)}: <span className="cifra font-semibold">{pesos(r.ventas.delMes)}</span>. En el bimestre de {r.ventas.bimestre.nombre}, hasta hoy: <span className="cifra font-semibold">{pesos(r.ventas.delBimestre)}</span>.
        </p>
        <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
          {r.ventas.porSede.map((s) => (
            <li key={s.sede}>
              {s.sede}: <span className="cifra">{pesos(s.delMes)}</span> en el mes
            </li>
          ))}
        </ul>
        <h3 className="text-sm font-semibold">Contra lo contabilizado en World Office</h3>
        {r.contraWo.impoconsumo.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no está cruzado: se cruza al procesar Impuestos, con el auxiliar por cuenta de World Office del mes.</p>
        ) : (
          <Table etiqueta="Impuesto al consumo: lo que dicen las ventas y lo contabilizado en World Office, por sede">
            <TableCaption className="sr-only">Impuesto al consumo de {mesLargo(mes)}: lo que dicen las ventas del punto de venta, lo contabilizado en World Office y la diferencia, por sede</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Sede</TableHead>
                <TableHead className="text-right">Dicen las ventas</TableHead>
                <TableHead className="text-right">En World Office</TableHead>
                <TableHead className="text-right">Diferencia</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.contraWo.impoconsumo.map((f) => (
                <TableRow key={f.sede}>
                  <TableCell className="min-w-40 whitespace-normal">{f.sede}<SinRecalcularLinea fila={f} /></TableCell>
                  <TableCell className="cifra text-right">{pesos(f.esperado)}</TableCell>
                  <TableCell className="cifra text-right">{oFalta(f.registrado)}</TableCell>
                  <TableCell className="cifra text-right">{f.diferencia === null ? "" : pesos(f.diferencia)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <QueLaExplica titulo="Días de venta que explican la diferencia" filas={r.consumoConDiferencia} dice="las ventas dicen" />
      </Bloque>

      <Bloque
        id="diferencias"
        titulo="Diferencias de toda la empresa"
        cabecera={k.diferencias}
        ayudaTitulo="Cómo se calcula la diferencia"
        ayuda={<p>Diferencia = registrado − esperado según los parámetros vigentes. Cada diferencia de una sede está también en «Necesita atención» y se explica allí.</p>}
      >
        {r.diferencias.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay diferencias calculadas: se calculan al procesar Impuestos.</p>
        ) : (
          <Table etiqueta="Diferencias de retenciones e impuesto al consumo de toda la empresa">
            <TableHeader>
              <TableRow>
                <TableHead>Concepto</TableHead>
                <TableHead className="text-right">Base</TableHead>
                <TableHead className="text-right">Esperado</TableHead>
                <TableHead className="text-right">Registrado</TableHead>
                <TableHead className="text-right">Diferencia</TableHead>
                <TableHead>Sedes con diferencia</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.diferencias.map((d) => (
                <TableRow key={d.concepto}>
                  <TableCell className="min-w-48 whitespace-normal">{d.concepto}<SinRecalcularLinea fila={d} /></TableCell>
                  <TableCell className="cifra text-right">{pesos(d.base)}</TableCell>
                  <TableCell className="cifra text-right">{pesos(d.esperado)}</TableCell>
                  <TableCell className="cifra text-right">{pesos(d.registrado)}</TableCell>
                  <TableCell className={cn("cifra text-right", d.diferencia !== 0n && "font-semibold")}>{pesos(d.diferencia)}</TableCell>
                  <TableCell className="whitespace-normal">{d.sedesConDiferencia.length === 0 ? "Ninguna" : d.sedesConDiferencia.join(", ")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Bloque>
    </div>
  );
}
