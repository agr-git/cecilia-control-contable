import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, Clock, Hand, MessageCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { AbrirPorAncla } from "@/components/abrir-por-ancla";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { Esqueleto } from "@/components/esqueleto";
import { Estado, EstadoQuieto } from "@/components/estado";
import { BotonDePanel, Panel } from "@/components/panel";
import { Plegable } from "@/components/plegable";
import { SinPermiso } from "@/components/sin-permiso";
import { sedeDelColaborador } from "@/lib/mi-sede";
import { sesionDePantalla } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { etiquetaDeCuanto, plazoCorto, preguntasDelContador } from "@/nucleo/ayuda-limpia";
import { fechaLarga } from "@/nucleo/calendario";
import { plazoDeNovedades, TIPOS_DE_NOVEDAD } from "@/nucleo/mi-sede";
import { comoSePaga, horaEnPantalla } from "@/motores/nomina/extras";
import { hoy } from "@/nucleo/tiempo";
import { reportarNovedad, responderNovedad } from "../acciones";

export const metadata: Metadata = { title: "Novedades de nómina" };

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIA_MS = 86_400_000;
// R37: la noche termina a las 6:00 (Código Sustantivo del Trabajo, art. 160; la Ley 2466 de 2025 solo movió el inicio).
const FIN_DE_LA_NOCHE = "6:00 a. m.";

type Novedad = { id: string; empleado: string; tipo: string; fecha: string; minutos: number | null; dias: number | string | null; estado: string; pregunta: string | null; respuesta: string | null; jornada: string | null; dominical_o_festivo: boolean };

const cuanto = (n: Novedad): string => {
  if (n.minutos !== null) {
    const horas = n.minutos / 60;
    const texto = Number.isInteger(horas) ? String(horas) : horas.toFixed(1).replace(".", ",");
    return `${texto} ${horas === 1 ? "hora" : "horas"}`;
  }
  const d = Number(n.dias ?? 0);
  return `${String(d).replace(".", ",")} ${d === 1 ? "día" : "días"}`;
};

const ESTADO: Record<string, { tipo: "transito" | "revisar" | "bien"; texto: string }> = {
  reportada: { tipo: "transito", texto: "Enviada" },
  con_pregunta: { tipo: "revisar", texto: "El contador te preguntó" },
  incluida: { tipo: "bien", texto: "Incluida en la nómina" },
  descartada: { tipo: "transito", texto: "No se incluyó" },
};

const OPCION = "flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-border bg-card px-3 has-checked:border-primary has-focus-visible:outline-2 has-focus-visible:outline-ring";

// R17 (DR-18, D87): la sede cuenta qué pasó, a quién, qué día y cuánto. Sin salarios, sin montos y sin diagnóstico.
// R62 · Limpia (maqueta 91-pestanas.js, novedadesP): «Aquí no ves salarios» en el «?» del título y el plazo junto a
// él; la pregunta del contador sube como «El contador te preguntó» (regla 13), con su respuesta en un panel; las
// cinco preguntas, iguales, con sus ayudas en «?» o donde hacen falta; «Lo que reportaste», plegado. El formulario
// recibe los mismos campos.
async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/mi-sede/novedades");
  const sedeId = pantalla.perfil.sede_id;
  if (!pantalla.permitida || !sedeId) return <SinPermiso titulo="Novedades de nómina" duena={pantalla.duena} />;
  const { cliente } = pantalla;
  const parametros = await searchParams;
  const fecha = hoy();
  const plazo = plazoDeNovedades(fecha);
  const desde = new Date(Date.parse(`${fecha}T00:00:00Z`) - 60 * DIA_MS).toISOString().slice(0, 10);
  const [sede, { data: empleados, error: sinLista }, { data: novedades }, { data: noche }] = await Promise.all([
    sedeDelColaborador(cliente, sedeId),
    cliente.rpc("empleados_de_mi_sede"),
    cliente.from("novedades_nomina").select("id, empleado, tipo, fecha, minutos, dias, estado, pregunta, respuesta, jornada, dominical_o_festivo").eq("sede_id", sedeId).gte("fecha", desde).order("reportada_en", { ascending: false }).limit(100),
    // R37: desde qué hora es de noche hoy (parámetro con vigencia). Si no se puede leer, no se dice la hora.
    cliente.from("parametros").select("valor").eq("clave", "nomina.inicio_jornada_nocturna").lte("vigente_desde", fecha).order("vigente_desde", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const desdeLaNoche = horaEnPantalla(String(noche?.valor ?? ""));
  const lista = ((empleados ?? []) as { identificacion: string; nombre: string; cargo: string }[]).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const nombreDe = new Map(lista.map((e) => [e.identificacion, e.nombre]));
  const reportadas = (novedades ?? []) as Novedad[];
  const preguntas = preguntasDelContador(reportadas);
  const nombreDeTipo = (clave: string): string => TIPOS_DE_NOVEDAD.find((t) => t.clave === clave)?.nombre ?? clave;
  const quien = (n: Novedad): string => nombreDe.get(n.empleado) ?? "Alguien que ya no está en la lista";
  const pedido = textoDe(parametros.panel);

  return (
    <>
      <AbrirPorAncla />
      <Link href="/mi-sede" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11 self-start gap-1 px-2 md:min-h-9")}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        Mi sede
      </Link>
      {/* El «?» junto al título, fuera del h1 (como Aprobación y Mi sede); el plazo, en la misma fila (la maqueta). */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Novedades de nómina</h1>
          <AyudaAlTocar titulo="Aquí no ves salarios">
            <p>Solo cuentas qué pasó: el contador hace la cuenta.</p>
            <p className="text-muted-foreground">
              Las de {MESES[Number(plazo.slice(5, 7)) - 1]}, solo lo que cambió en la sede {sede?.nombre ?? ""}. Plazo: {fechaLarga(plazo)}. Si fue domingo o festivo, la plataforma lo sabe por la fecha.
            </p>
          </AyudaAlTocar>
        <EstadoQuieto tipo="transito" icono={Clock} className="ml-1">
          {plazoCorto(plazo)}
        </EstadoQuieto>
      </div>
      <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />

      {preguntas.length > 0 ? (
        // Sube arriba (regla 13), como «Te toca a ti» de las demás pantallas.
        <section aria-labelledby="te-pregunto" data-toca="" className="fondo-toca flex flex-col gap-3 rounded-xl border border-toca-border px-4 py-3.5">
          <h2 id="te-pregunto" className="flex items-center gap-2 text-base font-semibold text-toca-foreground">
            <Hand aria-hidden="true" className="size-5" />
            El contador te preguntó
            <span className="rounded-full bg-toca-foreground px-2 text-xs leading-5 font-bold text-card tabular-nums">{preguntas.length}</span>
            <span className="sr-only">{preguntas.length === 1 ? ": una novedad por responder" : `: ${preguntas.length} novedades por responder`}</span>
          </h2>
          <ul className="flex flex-col gap-3">
            {preguntas.map((n, i) => (
              <li key={n.id} className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="min-w-0 flex-[1_1_14rem] text-sm">
                  <p className="font-semibold break-words">{quien(n)}</p>
                  <p className="break-words text-muted-foreground">«{n.pregunta}»</p>
                </div>
                <BotonDePanel panel={`novedad-${n.id}`} primario={i === 0} className={cn(buttonVariants({ variant: i === 0 ? "default" : "outline", size: "lg" }), "h-12 w-full md:w-auto")}>
                  Responder<span className="sr-only">: {quien(n)}</span>
                </BotonDePanel>
                <Panel
                  // El panel lleva el id del ancla de Mi sede (`#novedad-<id>`, nucleo/mi-sede.ts): AbrirPorAncla lo abre al llegar.
                  key={pedido === `novedad-${n.id}` ? `novedad-${n.id}-pedido` : `novedad-${n.id}`}
                  id={`novedad-${n.id}`}
                  variante="corto"
                  abierto={pedido === `novedad-${n.id}`}
                  cerrar={pedido === `novedad-${n.id}` ? "/mi-sede/novedades" : undefined}
                  titulo="El contador te preguntó"
                  subtitulo={`${quien(n)} · ${nombreDeTipo(n.tipo)} · ${fechaLarga(n.fecha)} · ${cuanto(n)}`}
                >
                  <p className="flex items-start gap-2">
                    <MessageCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span className="break-words">«{n.pregunta}»</span>
                  </p>
                  <form action={responderNovedad} className="flex flex-col gap-2">
                    <input type="hidden" name="novedad" value={n.id} />
                    <Label htmlFor={`respuesta-${n.id}`}>Tu respuesta</Label>
                    <Input id={`respuesta-${n.id}`} name="respuesta" autoFocus required minLength={2} maxLength={280} autoComplete="off" aria-describedby={`sin-diagnostico-${n.id}`} className="h-12 text-base md:h-10" />
                    <p id={`sin-diagnostico-${n.id}`} className="text-sm text-muted-foreground">
                      Responde solo lo que pregunta: horas, días o fechas. No escribas el diagnóstico.
                    </p>
                    <BotonDeEnvio enEspera="Mandando…" size="lg" className="h-12">
                      Responder<span className="sr-only"> al contador</span>
                    </BotonDeEnvio>
                  </form>
                </Panel>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {sinLista ? (
        <p role="alert" className="text-sm text-destructive">No se pudo leer la lista de empleados de tu sede. Nada se perdió: vuelve a cargar la página en un momento.</p>
      ) : lista.length === 0 ? (
        <p className="text-sm">Todavía no está la lista de empleados de tu sede: la carga el contador con la nómina. Cuando esté, reportas aquí.</p>
      ) : (
        <form action={reportarNovedad} className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="empleado">¿Quién?</Label>
            <NativeSelect id="empleado" name="empleado" required defaultValue="" className="h-12 text-base md:h-10">
              <NativeSelectOption value="" disabled>
                Elige a la persona
              </NativeSelectOption>
              {lista.map((e) => (
                <NativeSelectOption key={e.identificacion} value={e.identificacion}>
                  {e.nombre}
                  {e.cargo ? `, ${e.cargo.toLowerCase()}` : ""}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">¿Qué pasó?</legend>
            <div className="flex flex-wrap gap-2">
              {TIPOS_DE_NOVEDAD.map((t, i) => (
                <label key={t.clave} className={cn(OPCION, "flex-[1_1_9rem]")}>
                  <input type="radio" name="tipo" value={t.clave} defaultChecked={i === 0} className="size-5 accent-primary" />
                  <span>{t.nombre}</span>
                </label>
              ))}
            </div>
            {/* Solo con «Incapacidad» marcada (app/globals.css, `.solo-con-incapacidad`). */}
            <p id="sin-diagnostico" className="solo-con-incapacidad text-sm text-muted-foreground">No escribas el diagnóstico: solo los días.</p>
          </fieldset>
          {/* R37: la sede dice la jornada; el domingo o festivo lo deduce la plataforma de la fecha. Se oculta con el
              recargo nocturno y los días (app/globals.css). */}
          {/* El «?» junto a la pregunta, fuera del legend (como Abrir una sede): el grupo se llama solo «¿De día o de noche?». */}
          <fieldset className="solo-con-horas flex flex-col gap-2" aria-labelledby="pregunta-jornada">
            <div className="mb-2 flex items-center gap-2 text-sm font-medium">
              <span id="pregunta-jornada">¿De día o de noche?</span>
              <AyudaAlTocar titulo="Cuándo es de día y cuándo de noche">
                <p>Solo se pregunta en horas extra y recargo dominical o festivo. Si fue domingo o festivo, la plataforma lo sabe por la fecha.</p>
                {desdeLaNoche ? (
                  // Las horas ya terminan en «a. m.» o «p. m.»: sin otro punto al final.
                  <p>
                    De día va de {FIN_DE_LA_NOCHE} a {desdeLaNoche}, y de noche, de {desdeLaNoche} a {FIN_DE_LA_NOCHE}
                  </p>
                ) : null}
              </AyudaAlTocar>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                { valor: "diurna", texto: "De día" },
                { valor: "nocturna", texto: "De noche" },
              ].map((j) => (
                <label key={j.valor} className={cn(OPCION, "flex-[1_1_8rem]")}>
                  <input type="radio" name="jornada" value={j.valor} className="size-5 accent-primary" />
                  <span>{j.texto}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="fecha">¿Qué día?</Label>
              <Input id="fecha" name="fecha" type="date" required max={fecha} defaultValue={fecha} className="h-12 text-base md:h-10" />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              {/* La etiqueta dice horas o días según lo que pasó (app/globals.css, `.cuanto-*`), también sin JavaScript. */}
              <Label htmlFor="cuanto">
                <span className="cuanto-horas">{etiquetaDeCuanto("horas_extra")}</span>
                <span className="cuanto-dias">{etiquetaDeCuanto("incapacidad")}</span>
                <span className="cuanto-sin-tipo">{etiquetaDeCuanto(null)}</span>
              </Label>
              <Input id="cuanto" name="cuanto" inputMode="decimal" required autoComplete="off" aria-describedby="sin-diagnostico" className="h-12 text-base md:h-10" />
            </div>
          </div>
          <BotonDeEnvio enEspera="Mandando…" variant={preguntas.length > 0 ? "outline" : "default"} size="lg" className="h-14 text-base md:h-12" data-primario={preguntas.length > 0 ? undefined : ""}>
            Mandársela al contador
          </BotonDeEnvio>
        </form>
      )}

      <Plegable id="reportadas" titulo="Lo que reportaste" resumen={<b className="font-semibold text-foreground">{reportadas.length}<span className="sr-only"> en los últimos dos meses</span></b>}>
        {reportadas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nada en los últimos dos meses. Lo que mandes aparece aquí, con lo que dijo el contador.</p>
        ) : (
          <ul className="-mx-4 -my-3 flex flex-col divide-y divide-border">
            {reportadas.map((n) => {
              const estado = ESTADO[n.estado] ?? { tipo: "transito" as const, texto: n.estado };
              const pago = comoSePaga(n);
              return (
                <li key={n.id} id={`reportada-${n.id}`} className="flex flex-col gap-1 px-4 py-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                    <div className="min-w-0 flex-[1_1_12rem] text-sm">
                      <p className="font-medium break-words">{quien(n)}</p>
                      <p className="text-muted-foreground">
                        {nombreDeTipo(n.tipo)} · {fechaLarga(n.fecha)} · {cuanto(n)}
                      </p>
                      {pago ? <p className="text-muted-foreground">{pago}.</p> : null}
                    </div>
                    {n.estado === "con_pregunta" ? (
                      <Estado tipo="revisar" className="shrink-0">
                        {estado.texto}
                      </Estado>
                    ) : (
                      <EstadoQuieto tipo={estado.tipo} className="shrink-0">
                        {estado.texto}
                      </EstadoQuieto>
                    )}
                  </div>
                  {n.pregunta ? (
                    <p className="flex items-start gap-2 text-sm">
                      <MessageCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      <span className="break-words">
                        El contador: «{n.pregunta}»{n.respuesta ? ` · Tú: «${n.respuesta}»` : ""}
                      </span>
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Plegable>
    </>
  );
}

export default function Novedades({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Novedades de nómina" />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
