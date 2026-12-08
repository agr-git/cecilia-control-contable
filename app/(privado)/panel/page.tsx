import { SinPermiso } from "@/components/sin-permiso";
import { SelectorDeMeses } from "@/components/selector-de-meses";
import { conMesAdelantado, mesesDeLaPantalla } from "@/lib/meses";
import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { BellRing, CalendarDays, ChevronDown, ChevronRight, CircleCheck, Gauge, Hand, LockOpen, Store, TriangleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Estado, EstadoQuieto, ICONO } from "@/components/estado";
import { Avisos, textoDe } from "@/components/avisos";
import { Deshacer } from "@/components/deshacer";
import { Marcas } from "@/components/marcas-de-sede";
import { BotonDePanel, Panel } from "@/components/panel";
import { Plegable } from "@/components/plegable";
import { PorDondeEmpiezo } from "@/components/por-donde-empiezo";
import { Esqueleto } from "@/components/esqueleto";
import { modeloDeLaEmpresa } from "@/lib/modelo-empresa";
import { primerUsoPendiente } from "@/lib/primer-uso";
import { cifrasDelResumen, resumenSemanal } from "@/lib/resumen";
import { leerCierre } from "@/lib/cierre";
import { equipoDeLaEmpresa, leerCifrasDelMes, leerTeTocaDeLaPeticion, loQueDebesSaber } from "@/lib/inicio";
import { sesionDePantalla, type Sesion } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { AYUDA } from "@/nucleo/ayuda";
import { fechaLarga, mesDeTrabajo, mesLargo } from "@/nucleo/calendario";
import { msHasta } from "@/nucleo/deshacer";
import { decisionesDeLaDuena, estadoDeSede, sinRol, type Decision, type EstadoDeSede, type PersonaDelEquipo } from "@/nucleo/inicio";
import { pesos } from "@/nucleo/palabras";
import { avisosQueSuben, cabeceraDeLoQueDebesSaber, cifrasPorSede, fechaCorta, marcasDeSede, mesDelTitulo, veredictoDeTeToca, veredictoDeTusSedes, type CifrasDelMes } from "@/nucleo/panel";
import { conParametro, type ClaveModulo } from "@/nucleo/permisos";
import { fechaEnBogota, hoy } from "@/nucleo/tiempo";
import { terminarPrimerUso } from "../_ciclo/acciones";
import { autorizarNominas, deshacerAutorizacion } from "./acciones";

// R16 · El inicio de la dueña (DR-01, DR-02, DR-05, DR-16). R49 · Limpio, como la maqueta de la limpieza visual
// (maquetas/limpieza/_partes/30-inicio.js; docs/limpieza.md): arriba lo que le toca, una tarjeta por sede con las
// ventas a la vista, «Por dónde empiezo» en tres pasos y lo demás plegado. No cambia qué se lee de la base ni ninguna
// cifra: solo dónde se ve. «Te toca a ti» y «Lo que debes saber» son de hoy: no cambian con el mes que se mira; por
// eso, en el teléfono, el selector de meses baja junto a «Tus sedes», que es lo único que cambia con él.
export const metadata: Metadata = { title: "Inicio" };

type Parametros = Promise<Record<string, string | string[] | undefined>>;

const MAX_COMPLETAS = 4; // con más de 4 sedes, la tarjeta se compacta (DR-02)
const SIN_VALIDAR = "Cálculo sin validar por un contador";

function EstadoDeLaSede({ estado }: { estado: EstadoDeSede }) {
  const icono = estado.icono === "atrasado" ? ICONO.atrasado : estado.icono === "cerrado" ? ICONO.cerrado : estado.icono === "lista" ? ICONO.bien : ICONO.transito;
  return estado.tipo === "problema" ? (
    <Estado tipo="problema" icono={icono}>
      {estado.texto}
    </Estado>
  ) : (
    <EstadoQuieto tipo={estado.tipo} icono={icono}>
      {estado.texto}
    </EstadoQuieto>
  );
}

// El «?» del aviso de honestidad (regla 12): el aviso queda a la vista; la explicación, al tocar.
function AyudaSinValidar() {
  return (
    <AyudaAlTocar titulo={SIN_VALIDAR}>
      <p>La plataforma calcula la nómina y el ICA, pero ese cálculo no lo ha validado un contador.</p>
      <p>Revisa las cifras con el contador antes de autorizar. Este aviso no se quita.</p>
      <p>
        <Link href="/limites" className="text-primary underline underline-offset-4">
          Ver lo que la plataforma no hace
        </Link>
      </p>
    </AyudaAlTocar>
  );
}

// Una decisión: qué se decide y cuánto, de dónde y por qué, el aviso de nómina con su «?» y el botón. En el teléfono,
// desde la segunda, el porqué se queda en el escritorio: la primera sede sigue cabiendo en el primer pantallazo (B80).
function FilaDeDecision({ d, compacta }: { d: Decision; compacta: boolean }) {
  return (
    <li className={cn("flex gap-3 py-3 first:pt-0 last:pb-0 md:flex-row md:items-center md:justify-between", compacta ? "flex-row items-center justify-between" : "flex-col")}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm">
          <strong className="font-semibold">{d.titulo}</strong>
          {d.valor ? (
            <>
              {" · "}
              <span data-cifra-autoriza="" className="cifra cifra-grande font-semibold whitespace-nowrap">
                {pesos(d.valor)}
              </span>
            </>
          ) : null}
        </p>
        <p className={cn("text-[0.8125rem] text-muted-foreground", compacta && "hidden md:block")}>
          {d.cuales ? `${d.cuales} · ` : ""}
          {d.porque}
        </p>
        {d.calculoSinValidar ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Estado tipo="atencion" icono={TriangleAlert}>
              {SIN_VALIDAR}
            </Estado>
            <AyudaSinValidar />
          </div>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {"autorizar" in d.boton ? (
          <form action={autorizarNominas} className={compacta ? undefined : "flex-1 sm:flex-none"}>
            {d.ids.map((id) => (
              <input key={id} type="hidden" name="nomina" value={id} />
            ))}
            <BotonDeEnvio size="lg" className={compacta ? undefined : "w-full sm:w-auto"} enEspera="Autorizando…">
              {d.boton.texto}
            </BotonDeEnvio>
          </form>
        ) : (
          <Link href={d.boton.href} className={cn(buttonVariants({ variant: "outline" }), "min-h-11 md:min-h-9")}>
            {d.boton.texto}
          </Link>
        )}
        {d.ver ? (
          <Link href={d.ver.href} className={cn(buttonVariants({ variant: "ghost" }), "min-h-11 text-primary md:min-h-9")}>
            {d.ver.texto}
          </Link>
        ) : null}
      </div>
    </li>
  );
}

function TeToca({ decisiones, error }: { decisiones: Decision[]; error: boolean }) {
  if (error) {
    return (
      <section aria-labelledby="te-toca" className="flex flex-col gap-2 rounded-xl border border-destructive-border bg-destructive-surface p-4 text-sm">
        <h2 id="te-toca" tabIndex={-1} className="text-base font-semibold text-destructive">
          No se pudo leer lo que te toca
        </h2>
        <p>Vuelve a cargar la página en un momento. Lo de abajo sí se leyó.</p>
      </section>
    );
  }
  const veredicto = veredictoDeTeToca(decisiones.length);
  if (decisiones.length === 0) {
    return (
      <section aria-labelledby="te-toca" className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3">
        <h2 id="te-toca" tabIndex={-1} className="flex flex-1 items-center gap-2 text-base font-semibold">
          <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
          {veredicto.frase.replace(/\.$/, "")}
        </h2>
        <AyudaAlTocar titulo="No te toca nada hoy">
          <p>Cuando el contador valide una nómina o proponga algo para aprobar solo, aparece aquí.</p>
        </AyudaAlTocar>
      </section>
    );
  }
  return (
    <section aria-labelledby="te-toca" className="flex flex-col gap-3 rounded-xl border border-toca-border fondo-toca px-4 py-3.5">
      <h2 id="te-toca" tabIndex={-1} className="flex flex-wrap items-center gap-2 text-base font-semibold text-toca-foreground">
        <Hand aria-hidden="true" className="size-5 shrink-0" />
        Te toca a ti
        <span className="cifra rounded-full bg-toca-foreground px-2 py-0.5 text-xs font-semibold text-toca">{veredicto.frase.replace(/\.$/, "")}</span>
      </h2>
      <ul className="flex flex-col divide-y divide-toca-border">
        {decisiones.map((d, i) => (
          <FilaDeDecision key={d.clave} d={d} compacta={i > 0} />
        ))}
      </ul>
    </section>
  );
}

// R28 · Una cifra del mes con el enlace a su módulo, filtrado por la sede. Lo enviado solo enlaza desde «Toda la
// empresa»: «Por enviar a World Office» no se filtra por sede [S] (D140).
type Cifra = { etiqueta: string; valor: string; href: string | null };
function UnaCifra({ x, de, className, grande }: { x: Cifra; de: string; className?: string; grande?: boolean }) {
  const contenido = (
    <>
      <span className="text-xs text-muted-foreground group-hover:underline">{x.etiqueta}</span>
      <span className={cn("cifra text-sm font-semibold whitespace-nowrap text-foreground", grande && "cifra-grande")}>{x.valor}</span>
      <span className="sr-only"> ({de})</span>
    </>
  );
  const forma = cn("group flex min-h-11 min-w-0 flex-col justify-center rounded-md py-1", className);
  return x.href ? (
    <Link href={x.href} data-cifra={x.etiqueta} className={cn(forma, "hover:bg-muted/60 focus-visible:bg-muted/60")}>
      {contenido}
    </Link>
  ) : (
    <div data-cifra={x.etiqueta} className={forma}>
      {contenido}
    </div>
  );
}

// R49 · Las ventas a la vista y las otras cuatro cifras plegadas en la flecha, con «Nómina e ICA: cálculo sin validar
// por un contador» junto a esas dos. La fila de arriba (quién y las ventas) va encima de la cabecera del plegable, que
// solo es la flecha: así las ventas siguen siendo un enlace y no quedan dentro del botón que pliega.
function CifrasDelMesPlegadas({ c, de, quien, nombre, mes, enlace }: { c: CifrasDelMes; de: string; quien?: ReactNode; nombre: string; mes: string; enlace: (modulo: ClaveModulo | null) => string | null }) {
  const enviados = c.enviados.documentos;
  if ([c.ventas, c.compras, c.nomina, c.ica, c.enviados.centavos].every((v) => v === "0") && enviados === 0) {
    return (
      <div className="flex min-h-11 items-center gap-3 px-4 py-2">
        {quien}
        <p className="text-xs text-muted-foreground">Sin cifras de {mes} todavía.</p>
      </div>
    );
  }
  const otras: Cifra[] = [
    { etiqueta: "Compras", valor: pesos(c.compras), href: enlace("compras") },
    { etiqueta: "Nómina", valor: pesos(c.nomina), href: enlace("nomina") },
    { etiqueta: "ICA", valor: pesos(c.ica), href: enlace("impuestos") },
    { etiqueta: "En World Office", valor: `${enviados} ${enviados === 1 ? "documento" : "documentos"}`, href: enlace(null) },
  ];
  return (
    <div className="relative">
      <div className="absolute top-0 right-14 left-4 z-10 flex h-12 items-center justify-between gap-3">
        {quien}
        <UnaCifra x={{ etiqueta: "Ventas", valor: pesos(c.ventas), href: enlace("conciliacion") }} de={de} grande className={quien ? "items-end text-right" : undefined} />
      </div>
      <details data-mas-cifras="" className="group/cifras">
        <summary
          aria-label={`Más cifras de ${nombre}`}
          className="ml-auto flex min-h-12 w-12 cursor-pointer list-none items-center justify-center rounded-lg text-muted-foreground hover:bg-accent [&::-webkit-details-marker]:hidden"
        >
          <ChevronDown aria-hidden="true" className="size-4 motion-safe:transition-transform group-open/cifras:rotate-180" />
        </summary>
        <div className="flex flex-wrap border-t border-border px-4 pt-1 pb-2">
          {otras.map((x) => (
            <UnaCifra key={x.etiqueta} x={x} de={de} className="w-1/2 pr-4 md:w-1/4" />
          ))}
          <div className="flex w-full flex-wrap items-center gap-1.5 pt-1">
            <Estado tipo="atencion" icono={TriangleAlert}>
              Nómina e ICA: cálculo sin validar por un contador
            </Estado>
            <AyudaSinValidar />
          </div>
        </div>
      </details>
    </div>
  );
}

// Resumen semanal: cinco líneas. Las cifras salen de consultas; el modelo, si responde, solo las redacta.
async function ResumenDeLaSemana({ cliente, fecha }: { cliente: Sesion["cliente"]; fecha: string }) {
  const resumen = await resumenSemanal(cliente, fecha, await modeloDeLaEmpresa(cliente, "resumir"), cifrasDelResumen(cliente, fecha));
  return (
    <div className="flex flex-col gap-3">
      <ol className="flex list-decimal flex-col gap-1.5 pl-5">
        {resumen.lineas.map((linea) => (
          <li key={linea}>{linea}</li>
        ))}
      </ol>
      <details className="group/nota">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary underline underline-offset-4 md:min-h-6">De dónde salen estas líneas</summary>
        <p className="pt-1 text-xs text-muted-foreground">
          {resumen.redactado
            ? "Redactado por un modelo de lenguaje a partir de cifras ya calculadas. No calculó nada: si cambiara un solo número, su texto se descartaría."
            : "Versión sin redactar: las cifras tal como salen de las consultas. No hace falta un modelo de lenguaje: viene apagado y, si la empresa lo activa en «Modelo de lenguaje», solo redacta estas líneas."}
        </p>
      </details>
    </div>
  );
}

const quienDe = (equipo: readonly PersonaDelEquipo[], rol: PersonaDelEquipo["rol"]): string | null => {
  const p = equipo.filter((x) => x.rol === rol).sort((a, b) => Number(b.entro) - Number(a.entro) || a.nombre.localeCompare(b.nombre, "es"));
  return p[0] ? sinRol(p[0].nombre) : null;
};

const FILA_DE_SABER = "-mx-2 flex min-h-12 items-center gap-3 rounded-md px-2 py-2 text-sm";
const FILA_QUE_ABRE = `${FILA_DE_SABER} hover:bg-accent focus-visible:bg-accent`;

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/panel");
  if (!pantalla.permitida) return <SinPermiso titulo="Inicio" duena={pantalla.duena} />;
  const { cliente, perfil, vista } = pantalla;
  const parametros = await searchParams;
  const fecha = hoy();
  // R46: lo que no depende del mes sale junto con los meses del selector, y el cierre y las cifras del mes no esperan a
  // saber qué meses tienen datos (conMesAdelantado, lib/meses.ts). Lo que le toca ya lo leyó el marco en esta petición.
  const trabajo = mesDeTrabajo(fecha);
  const [[delSelector, [cierre, delMes]], teToca, { equipo }, saber, pendienteDeGuia, { data: todas }] = await Promise.all([
    conMesAdelantado(mesesDeLaPantalla(cliente, parametros.mes, fecha), parametros.mes, fecha, (m) =>
      Promise.all([
        leerCierre(cliente, m, fecha).then((c) => ({ c, error: false }), () => ({ c: null, error: true })),
        leerCifrasDelMes(cliente, m).then((filas) => ({ filas, error: false }), () => ({ filas: [] as Awaited<ReturnType<typeof leerCifrasDelMes>>, error: true })),
      ]),
    ),
    leerTeTocaDeLaPeticion(cliente).then((filas) => ({ filas, error: false }), () => ({ filas: [], error: true })),
    equipoDeLaEmpresa(cliente, "dueno"),
    loQueDebesSaber(cliente, fecha, trabajo),
    primerUsoPendiente(cliente, perfil.id),
    cliente.from("sedes").select("id, nombre, cerrada_desde"),
  ]);
  const mes = delSelector.elegido;
  const enCurso = mes > delSelector.trabajo;
  const sedes = new Map((cierre.c?.entrada.sedes ?? []).map((s) => [s.id, s.nombre]));
  // Las sedes del mes elegido pueden no ser todas las de hoy: los nombres de te_toca salen de la lectura de sedes.
  for (const s of todas ?? []) if (!sedes.has(String(s.id))) sedes.set(String(s.id), String(s.nombre));
  const decisiones = decisionesDeLaDuena(teToca.filas, { sedes, nombres: new Map(equipo.map((p) => [p.id, p.nombre])) });

  const filas = (cierre.c?.filas ?? []).map((f) => ({ f, e: estadoDeSede(f, { enCurso }) })).sort((a, b) => a.e.orden - b.e.orden || a.f.sede.nombre.localeCompare(b.f.sede.nombre, "es"));
  const compacta = filas.length > MAX_COMPLETAS;
  const partes = cierre.c?.partes ?? [];
  const total = partes.length || 7;
  // R28: las cifras del mes, con la fecha en que cada sede dejó de operar.
  const cerradaDesde = new Map((todas ?? []).map((s) => [String(s.id), s.cerrada_desde ? String(s.cerrada_desde) : null]));
  const cifras = cifrasPorSede({ sedes: filas.map(({ f }) => ({ id: f.sede.id, nombre: f.sede.nombre, cerrada_desde: cerradaDesde.get(f.sede.id) ?? null })), filas: delMes.filas });
  const cifrasDe = new Map(cifras.sedes.map((c) => [c.id, c]));
  const conElMes = (destino: string): string => (mes !== delSelector.trabajo ? conParametro(destino, "mes", mes) : destino);
  const enlaceDe = (sede: string | null) => (modulo: ClaveModulo | null): string | null =>
    modulo === null ? (sede ? null : "/salida") : conElMes(sede ? conParametro(`/modulos/${modulo}`, "sede", sede) : `/modulos/${modulo}`);
  const detalleDe = (sede: string): string => `/cierre/${sede}${mes !== delSelector.trabajo ? `?mes=${mes}` : ""}`;
  const veredictoDeSedes = veredictoDeTusSedes(filas.map(({ f }) => f), { enCurso });

  const nombre = (sinRol(perfil.nombre).split(/\s+/)[0] ?? "").trim();
  const guia = parametros.guia;
  const guiaPendiente = !vista && (pendienteDeGuia || typeof guia === "string");
  const lote = textoDe(parametros.deshacer);
  const restanteMs = msHasta(textoDe(parametros.hasta));
  const deshacer = /^[0-9a-f-]{36}$/i.test(lote) && restanteMs > 0 ? { lote, restanteMs } : null;
  const auxiliar = quienDe(equipo, "auxiliar");
  const contador = quienDe(equipo, "contador");
  const queda = saber.cupo ? Math.max(0, saber.cupo.limite - saber.cupo.usados) : null;
  const sube = avisosQueSuben({ cupo: saber.cupo, reabiertos: saber.reabiertos });
  // «Por dónde empiezo» (D169, supuesto A): el primer paso se marca con los datos (no queda nada por autorizar); los
  // otros dos, al visitarlos, en el navegador de la persona.
  const pasos = (AYUDA.dueno.porDondeEmpiezo ?? []).map((p, i) =>
    i === 0 ? { titulo: p.titulo, href: p.ruta, hecho: !teToca.error && !decisiones.some((d) => d.clave === "nominas"), soloConDatos: true } : { titulo: p.titulo, href: p.ruta, hecho: false },
  );
  const selector = <SelectorDeMeses {...delSelector} base="/panel" />;

  return (
    <>
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{nombre ? `Hola, ${nombre}` : "Inicio"}</h1>
          <p data-fecha="" className="text-sm text-muted-foreground">
            {fechaCorta(fecha)}
          </p>
        </div>
        <div data-meses="arriba" className="hidden min-w-0 md:block">
          {selector}
        </div>
      </div>

      {deshacer ? (
        <>
          <Deshacer
            texto={textoDe(parametros.aviso)}
            accion={deshacerAutorizacion}
            campos={{ lote: deshacer.lote }}
            etiqueta="Deshacer la autorización"
            restanteMs={deshacer.restanteMs}
            vencido="Ya no se puede deshacer: pasaron los 5 segundos. La nómina va a World Office desde «Por enviar a World Office»."
            focoAlVencer="te-toca"
          />
          <Avisos aviso="" error={textoDe(parametros.error)} />
        </>
      ) : (
        <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />
      )}

      {/* Regla 13: lo plegado sube solo cuando pide atención (el cupo que se acaba, un mes reabierto). */}
      {sube.map((a) => {
        const Icono = a.tipo === "cupo" ? Gauge : a.tipo === "reabierto" ? LockOpen : BellRing;
        return (
          <div key={a.clave} data-sube={a.tipo} className="flex gap-3 rounded-xl border border-warning-border bg-warning px-4 py-3 text-sm">
            <Icono aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
            <p>
              <span className="font-semibold text-warning-foreground">{a.texto}</span>{" "}
              {a.creado_en ? (
                <span className="text-muted-foreground">
                  · {fechaLarga(fechaEnBogota(a.creado_en))}
                  {a.tipo === "reabierto" ? ". Te avisa aquí mientras siga abierto." : "."}
                </span>
              ) : (
                <Link href="/salida" className="inline-flex min-h-11 items-center text-primary underline underline-offset-4 md:min-h-6">
                  Ver lo que queda por enviar
                </Link>
              )}
            </p>
          </div>
        );
      })}

      {guiaPendiente && pasos.length > 0 ? <PorDondeEmpiezo pasos={pasos} cerrar={terminarPrimerUso} guia="inicio-dueno" seMarcaAlVisitar /> : null}

      <TeToca decisiones={decisiones} error={teToca.error} />

      <section aria-labelledby="sedes" className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <h2 id="sedes" className="flex items-center gap-2 text-base font-semibold">
            <Store aria-hidden="true" className="size-4 shrink-0 self-center" />
            Tus sedes en {mesDelTitulo(mes, fecha)}
          </h2>
          {cierre.error ? null : (
            <p data-veredicto="sedes" className="text-sm text-muted-foreground">
              {veredictoDeSedes.frase.replace(/\.$/, "")}
            </p>
          )}
        </div>
        <div data-meses="sedes" className="min-w-0 md:hidden">
          {selector}
        </div>
        {cierre.error ? (
          <p className="text-sm text-destructive">No se pudo leer cómo va cada sede. Vuelve a cargar la página en un momento.</p>
        ) : filas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay sedes. Ábrela en «Ajustes», «Abrir una sede».</p>
        ) : (
          <>
            {delMes.error ? (
              <p className="text-sm text-destructive">No se pudieron leer las cifras del mes. Vuelve a cargar la página en un momento.</p>
            ) : (
              <section aria-labelledby="toda-la-empresa" className="rounded-xl border border-border bg-card">
                <CifrasDelMesPlegadas
                  c={cifras.empresa}
                  de={`toda la empresa, ${mesLargo(mes)}`}
                  nombre="toda la empresa"
                  mes={mesLargo(mes)}
                  enlace={enlaceDe(null)}
                  quien={
                    <h3 id="toda-la-empresa" className="text-sm font-semibold">
                      Toda la empresa
                    </h3>
                  }
                />
              </section>
            )}
            <ul data-sedes="" className="grid gap-3 md:grid-cols-[repeat(auto-fit,minmax(250px,1fr))] md:items-start">
              {filas.map(({ f, e }) => {
                const c = cifrasDe.get(f.sede.id);
                return (
                  <li key={f.sede.id} className="overflow-hidden rounded-xl border border-border bg-card">
                    <Link
                      href={detalleDe(f.sede.id)}
                      className="relative flex min-h-12 flex-wrap items-center gap-x-2 gap-y-1.5 py-3 pr-10 pl-4 hover:bg-accent focus-visible:bg-accent"
                    >
                      <span className="mr-auto min-w-0 text-base font-semibold break-words">{f.sede.nombre}</span>
                      <EstadoDeLaSede estado={e} />
                      <ChevronRight aria-hidden="true" className="absolute top-4 right-3.5 size-4 text-muted-foreground" />
                      {compacta ? null : (
                        <>
                          <Marcas tonos={marcasDeSede(partes.map((p) => f.celdas[p.clave]))} />
                          {/* R50: «lo más urgente: …» ya no va aquí: lo que falta está escrito en la tarjeta de la sede en Cierre. */}
                          <span className="basis-full text-[0.8125rem] text-muted-foreground">
                            {e.listas} de {total} partes
                          </span>
                        </>
                      )}
                    </Link>
                    {/* Con más de 4 sedes la tarjeta se compacta (DR-02): las cifras quedan solo en «Toda la empresa». */}
                    {compacta || delMes.error || !c ? null : (
                      <div className="border-t border-border">
                        <CifrasDelMesPlegadas c={c} de={`${f.sede.nombre}, ${mesLargo(mes)}`} nombre={f.sede.nombre} mes={mesLargo(mes)} enlace={enlaceDe(f.sede.id)} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby="saber">
        <Plegable idTitulo="saber" titulo="Lo que debes saber" resumen={
            // Los dos números en negrilla (regla 4); el texto es el de cabeceraDeLoQueDebesSaber (nucleo/panel.ts).
            <span aria-label={cabeceraDeLoQueDebesSaber(saber)}>
              <b className="cifra font-semibold text-foreground">{saber.porRevisar ?? "—"}</b> por revisar · <b className="cifra font-semibold text-foreground">{saber.necesitanAtencion ?? "—"}</b>{" "}
              {saber.necesitanAtencion === 1 ? "necesita" : "necesitan"} atención
            </span>
          } data-saber="">
          <ul className="-my-1 flex flex-col divide-y divide-border">
            <li>
              <Link href="/bandeja" className={FILA_QUE_ABRE}>
                <span className="flex flex-1 flex-col">
                  Por revisar
                  <span className="text-xs text-muted-foreground">{auxiliar ? `Las revisa ${auxiliar}, la auxiliar contable` : "Las revisa la auxiliar contable"}</span>
                </span>
                <span className="cifra text-base font-semibold">{saber.porRevisar ?? "—"}</span>
                <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
              </Link>
            </li>
            <li>
              <Link href="/bandeja?vista=atencion" className={FILA_QUE_ABRE}>
                <span className="flex flex-1 flex-col">
                  Necesitan atención
                  <span className="text-xs text-muted-foreground">{contador ? `Las resuelve ${contador}, el contador` : "Las resuelve el contador"}</span>
                </span>
                <span className="cifra text-base font-semibold">{saber.necesitanAtencion ?? "—"}</span>
                <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
              </Link>
            </li>
            <li>
              <Link href="/salida" aria-label={`Ver el cupo de World Office: ${queda === null ? "no se pudo leer" : `quedan ${queda} de ${saber.cupo?.limite ?? 100} documentos este mes`}`} className={FILA_QUE_ABRE}>
                <span className="flex flex-1 flex-col gap-1.5">
                  {queda === null ? "No se pudo leer el cupo de World Office" : `Quedan ${queda} de ${saber.cupo?.limite ?? 100} documentos este mes`}
                  {saber.cupo ? (
                    <span aria-hidden="true" className="block h-1.5 max-w-40 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full rounded-full bg-muted-foreground" style={{ width: `${Math.min(100, Math.round(((queda ?? 0) / Math.max(1, saber.cupo.limite)) * 100))}%` }} />
                    </span>
                  ) : null}
                </span>
                <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
              </Link>
            </li>
            <li className={FILA_DE_SABER}>
              <span className="flex-1">Se aprobó solo en {mesLargo(delSelector.trabajo).split(" ")[0]}</span>
              <span className="text-right font-semibold">{!saber.solo.leido ? "No se pudo leer" : saber.solo.documentos === 0 ? "Nada" : `${saber.solo.documentos} por ${pesos(saber.solo.centavos)}`}</span>
            </li>
            <li>
              <BotonDePanel panel="resumen-semana" className={cn(FILA_QUE_ABRE, "w-[calc(100%+1rem)] text-left")}>
                <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <span className="flex-1">Resumen de la semana</span>
                <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
              </BotonDePanel>
            </li>
            {guiaPendiente || pasos.length === 0 ? null : (
              <li>
                <Link href="/panel?guia=1" className={FILA_QUE_ABRE}>
                  <span className="flex-1">Por dónde empiezo</span>
                  <span className="text-primary">Ver otra vez</span>
                  <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                </Link>
              </li>
            )}
          </ul>
        </Plegable>
      </section>

      <Panel id="resumen-semana" titulo="Resumen de la semana">
        <Suspense fallback={<p className="text-muted-foreground">Preparando el resumen de la semana…</p>}>
          <ResumenDeLaSemana cliente={cliente} fecha={fecha} />
        </Suspense>
      </Panel>
    </>
  );
}

// La página en sí no espera datos: el contenido llega dentro de su propio límite de espera.
export default function Inicio({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Inicio" />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
