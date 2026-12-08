// R39 · «Seguridad social» en la Nómina del contador: por sede, la planilla PILA del mes que liquidó el operador,
// cruzada persona por persona y subsistema por subsistema (pensión, salud, riesgos laborales, caja, SENA e ICBF)
// contra lo que calculó la nómina, con «Cuadra» o la lista de diferencias, su razón probable y qué hacer. Lo cruza el
// motor puro al leer (lib/pila.ts). La planilla la leen y la cargan solo la dueña y el contador (migración 144). Sin
// cédulas en pantalla.
// R58 · Limpia (maqueta 86-modulos.js, lado «después»): una fila con el resultado del cruce de todas las sedes
// (nucleo/nomina-limpia.ts) y, en su panel, lo de siempre: el aviso del pago, cada sede con su cruce y su carga.
import type { SupabaseClient } from "@supabase/supabase-js";
import { Mail, ShieldCheck } from "lucide-react";
import { FilaQueAbreYParte } from "@/components/fila-de-lista";
import { Panel } from "@/components/panel";
import { resumenDeSeguridadSocial } from "@/nucleo/nomina-limpia";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { Estado, EstadoQuieto } from "@/components/estado";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { leerSeguridadSocial, type SeguridadSocialDeLaSede } from "@/lib/pila";
import { NOMBRE_DE_SUBSISTEMA, type DiferenciaDePila } from "@/motores/nomina/pila";
import { avisoDePlanillas } from "@/nucleo/buzon/planilla";
import { fechaHoraLarga, mesLargo } from "@/nucleo/calendario";
import { formatoPesos, type Centavos } from "@/nucleo/dinero";
import { cargarPlanilla } from "./acciones-nomina";

const pesos = (v: Centavos | null): string => (v === null ? "—" : formatoPesos(v));
const unicos = (textos: readonly string[]): string[] => [...new Set(textos)];

function Carga({ s, mes, otra }: { s: SeguridadSocialDeLaSede; mes: string; otra: boolean }) {
  const id = `planilla-${s.sede.id}`;
  return (
    <form action={cargarPlanilla} className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
      <input type="hidden" name="sede" value={s.sede.id} />
      <input type="hidden" name="mes" value={mes} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Label htmlFor={id}>{otra ? "Otra planilla de" : "Planilla de"} {s.sede.nombre} (CSV)</Label>
        <Input id={id} name="archivo" type="file" required accept=".csv,text/csv" />
      </div>
      <BotonDeEnvio variant={otra ? "outline" : "default"} className="min-h-11 md:min-h-9" enEspera="Cargando…">
        Cargar la planilla<span className="sr-only"> de {s.sede.nombre}</span>
      </BotonDeEnvio>
    </form>
  );
}

function DeUnaPersona({ nombre, diferencias }: { nombre: string; diferencias: DiferenciaDePila[] }) {
  const porSubsistema = diferencias.filter((d) => d.subsistema !== null);
  return (
    <li className="flex flex-col gap-2 py-3">
      <h4 className="text-sm font-semibold">{nombre}</h4>
      {porSubsistema.length > 0 ? (
        <Table etiqueta={`Diferencias de ${nombre}, por subsistema`}>
          <TableCaption className="sr-only">Diferencias de {nombre}: lo que dice la planilla y lo que calculó la nómina, por subsistema</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Subsistema</TableHead>
              <TableHead scope="col" className="text-right">IBC en la planilla</TableHead>
              <TableHead scope="col" className="text-right">IBC calculado</TableHead>
              <TableHead scope="col" className="text-right">Aporte en la planilla</TableHead>
              <TableHead scope="col" className="text-right">Aporte calculado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {porSubsistema.map((d) => (
              <TableRow key={d.subsistema}>
                <TableCell>{d.subsistema ? NOMBRE_DE_SUBSISTEMA[d.subsistema] : ""}</TableCell>
                <TableCell className="cifra text-right">{pesos(d.ibcPlanilla)}</TableCell>
                <TableCell className="cifra text-right">{pesos(d.ibcCalculado)}</TableCell>
                <TableCell className="cifra text-right">{pesos(d.aportePlanilla)}</TableCell>
                <TableCell className="cifra text-right">{pesos(d.aporteCalculado)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
      {unicos(diferencias.map((d) => d.razon)).map((r) => (
        <p key={r} className="max-w-prose text-sm">
          <span className="font-medium">Razón probable: </span>
          {r}
        </p>
      ))}
      {unicos(diferencias.map((d) => d.queHacer)).map((q) => (
        <p key={q} className="max-w-prose text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Qué hacer: </span>
          {q}
        </p>
      ))}
    </li>
  );
}

function DeLaSede({ s, mes }: { s: SeguridadSocialDeLaSede; mes: string }) {
  const c = s.cruce;
  const cuantas = c ? new Set(c.filas.map((f) => f.identificacion)).size : 0;
  const personas = c ? [...new Map(c.diferencias.map((d) => [d.identificacion, d.nombre])).entries()] : [];
  const estado = !s.planilla ? <EstadoQuieto tipo="transito">Sin planilla</EstadoQuieto>
    : s.error ? <Estado tipo="atencion">La planilla tiene un error</Estado>
    : !c ? <EstadoQuieto tipo="transito">Sin cruzar</EstadoQuieto>
    : c.cuadra ? <EstadoQuieto tipo="bien">Cuadra</EstadoQuieto>
    : <Estado tipo="atencion">No cuadra en {c.personasQueNoCuadran === 1 ? "1 persona" : `${String(c.personasQueNoCuadran)} personas`}</Estado>;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{s.sede.nombre}</h3>
        {estado}
      </div>
      {s.planilla ? <p className="text-xs text-muted-foreground break-all">{s.planilla.nombre} · cargada el {fechaHoraLarga(s.planilla.cargadaEn)}</p> : (
        <p className="max-w-prose text-sm text-muted-foreground">
          No hay planilla de {mesLargo(mes)}. Es la planilla integrada de liquidación de aportes (PILA) del mes: descárgala del operador donde la empresa paga la seguridad social y cárgala aquí, en CSV con una fila por persona. La carga el contador.
        </p>
      )}
      {s.error ? (
        <p className="rounded-lg border border-destructive-border bg-destructive-surface px-3 py-2 text-sm text-destructive">
          No se pudo leer la planilla. {s.error}. Corrígela o pídesela otra vez al operador, y cárgala de nuevo.
        </p>
      ) : null}
      {s.falta ? <p className="text-sm text-muted-foreground">{s.falta}</p> : null}
      {c && c.cuadra ? (
        <p className="text-sm">
          {cuantas === 1 ? "La persona cuadra" : `Las ${String(cuantas)} personas cuadran`} en los seis subsistemas: la planilla suma {formatoPesos(c.totalPlanilla)} en aportes, lo mismo que calculó la nómina.
        </p>
      ) : null}
      {c && !c.cuadra ? (
        <>
          <p className="text-sm">
            La planilla suma {formatoPesos(c.totalPlanilla)} en aportes y la nómina calculó {formatoPesos(c.totalCalculado)}.
          </p>
          <ul className="flex flex-col divide-y divide-border" aria-label={`Diferencias de ${s.sede.nombre}, por persona`}>
            {personas.map(([id, nombre]) => (
              <DeUnaPersona key={id} nombre={nombre} diferencias={c.diferencias.filter((d) => d.identificacion === id)} />
            ))}
          </ul>
        </>
      ) : null}
      {s.planilla ? (
        <details>
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm text-primary underline underline-offset-4 md:min-h-6">
            Cargar otra planilla<span className="sr-only"> de {s.sede.nombre}</span>
          </summary>
          <div className="pt-2"><Carga s={s} mes={mes} otra /></div>
        </details>
      ) : <Carga s={s} mes={mes} otra={false} />}
    </div>
  );
}

// R41.5: lo que llegó del operador al buzón (buzon_planillas; la leen la dueña y el contador, migración 148). Uno por
// empresa, sin periodo ni total: el correo no los trae. No cambia el estado de ninguna sede.
async function avisoDelCorreo(cliente: SupabaseClient, mes: string) {
  const { data } = await cliente.from("buzon_planillas").select("tipo, numero, fecha, recibido_en").order("recibido_en", { ascending: false }).limit(20);
  return avisoDePlanillas((data ?? []).map((p) => ({
    tipo: p.tipo === "pago" ? "pago" as const : "confirmacion" as const, numero: p.numero ? String(p.numero) : null, fecha: p.fecha ? String(p.fecha).slice(0, 10) : null, recibido_en: String(p.recibido_en ?? ""),
  })), mes);
}

// La línea de la Nómina de la dueña (D156 queda en C: no ve el cruce, solo que llegó el pago). #62: atada al mes que mira.
export async function PlanillaDelCorreo({ cliente, mes }: { cliente: SupabaseClient; mes: string }) {
  const aviso = await avisoDelCorreo(cliente, mes);
  if (!aviso) return null;
  return (
    <p role="note" className="flex items-start gap-2 text-sm break-words" aria-label="Planilla de seguridad social">
      <Mail aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span>{aviso.titulo} El correo no dice de qué mes es.</span>
    </p>
  );
}

const COLOR_DEL_RESUMEN = { atencion: "font-semibold text-warning-foreground", bien: "text-success-foreground", transito: "text-muted-foreground" } as const;

export async function SeguridadSocialDelMes({ cliente, mes, sedes, pedido, cerrar }: { cliente: SupabaseClient; mes: string; sedes: { id: string; nombre: string }[]; pedido: string | null; cerrar: string }) {
  const [r, aviso] = await Promise.all([leerSeguridadSocial(cliente, mes, sedes), avisoDelCorreo(cliente, mes)]);
  if (!r.ok) {
    return <p className="rounded-xl border border-destructive-border bg-destructive-surface p-4 text-sm text-destructive">No se pudo leer la seguridad social de las sedes. Vuelve a cargar la página en un momento.</p>;
  }
  const resumen = resumenDeSeguridadSocial(r.sedes.map((s) => ({ planilla: Boolean(s.planilla), error: Boolean(s.error), cruce: s.cruce ? { cuadra: s.cruce.cuadra } : null })), Boolean(aviso));
  const abierto = pedido === "seguridad-social";
  return (
    <section aria-label="Seguridad social" className="flex flex-col">
      <ul className="flex flex-col rounded-xl border border-border bg-card">
        <FilaQueAbreYParte
          panel="seguridad-social"
          icono={<ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
          nombre="Seguridad social"
          detalle="Planilla PILA contra la nómina"
          valor={<span className={COLOR_DEL_RESUMEN[resumen.tono]}>{resumen.texto}</span>}
        />
      </ul>
      <Panel key={abierto ? "seguridad-social-abierto" : "seguridad-social"} id="seguridad-social" abierto={abierto} cerrar={cerrar} titulo={`Seguridad social · ${mesLargo(mes)}`} cuerpoEnfocable className="md:w-[720px]">
        <p className="text-muted-foreground">
          La planilla PILA que liquidó el operador, cruzada por persona con lo que calculó la nómina: pensión, salud, riesgos laborales, caja de compensación, SENA e ICBF. Con el redondeo de la PILA: el IBC al peso superior y cada aporte al múltiplo de 100 superior.
        </p>
        {aviso ? (
          <div role="note" aria-label="Planilla de seguridad social" className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
            <Mail aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-sm font-medium break-words">{aviso.titulo}</p>
              <p className="text-sm text-muted-foreground">{aviso.detalle}</p>
            </div>
          </div>
        ) : null}
        {r.sedes.length === 0 ? <p className="text-sm text-muted-foreground">No hay sedes con nómina este mes.</p> : null}
        {r.sedes.map((s) => <DeLaSede key={s.sede.id} s={s} mes={mes} />)}
      </Panel>
    </section>
  );
}
