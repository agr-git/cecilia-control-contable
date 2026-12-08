"use client";

// El selector de meses por trimestre (DR-16, S18): los meses del trimestre de trabajo como botones; los trimestres
// anteriores del año y los años anteriores, agrupados; cualquier mes con datos a dos toques, sin desplazarse de lado
// en 320 px. Los datos los arma nucleo/calendario.ts en el servidor; aquí solo se pinta y se abre un grupo.
import Link, { useLinkStatus } from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { SelectorDeMeses as Datos, TrimestreAgrupado } from "@/nucleo/calendario";
import { cn } from "@/lib/utils";

const NOMBRES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const CORTOS = ["Ene.", "Feb.", "Mar.", "Abr.", "May.", "Jun.", "Jul.", "Ago.", "Sept.", "Oct.", "Nov.", "Dic."];
const ORDINAL = ["", "Primer", "Segundo", "Tercer", "Cuarto"];

const partes = (p: string): { anio: number; mes: number } => ({ anio: Number(p.slice(0, 4)), mes: Number(p.slice(5, 7)) });
const mayuscula = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
const largo = (p: string): string => mayuscula(NOMBRES[partes(p).mes - 1] ?? p);
const nombreCompleto = (p: string): string => `${NOMBRES[partes(p).mes - 1] ?? p} de ${partes(p).anio}`;

const BOTON = "relative inline-flex min-h-11 min-w-11 flex-col items-center justify-center rounded-lg border px-2.5 py-0.5 text-sm leading-tight";
const ELEGIDO = "border-input bg-secondary font-semibold text-foreground shadow-[inset_0_-3px_0_var(--primary)]";

export interface DatosDelSelector extends Datos {
  // Los años de «Antes», con sus trimestres (nucleo/calendario.ts, trimestresDelAnio).
  antesDetalle: { anio: number; trimestres: TrimestreAgrupado[] }[];
}

function hrefDe(base: string, periodo: string, trabajo: string): string {
  const [ruta, consulta = ""] = base.split("?");
  const q = new URLSearchParams(consulta);
  q.delete("mes");
  if (periodo !== trabajo) q.set("mes", periodo);
  const texto = q.toString();
  return texto ? `${ruta}?${texto}` : (ruta ?? base);
}

function Mes({ periodo, activo, nota, elegido, href, conLargo }: { periodo: string; activo: boolean; nota?: string; elegido: boolean; href: string; conLargo?: boolean }) {
  const { mes } = partes(periodo);
  if (!activo) {
    return (
      <span aria-disabled="true" className={cn(BOTON, "cursor-not-allowed border-transparent text-muted-foreground")}>
        <span>{conLargo ? largo(periodo) : CORTOS[mes - 1]}</span>
        <span className="sr-only"> de {partes(periodo).anio} ({nota === "todavía no empieza" ? "todavía no empieza" : "sin datos"})</span>
      </span>
    );
  }
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={elegido ? "true" : undefined}
      className={cn(BOTON, elegido ? ELEGIDO : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground")}
    >
      {conLargo ? (
        <span>{largo(periodo)}</span>
      ) : (
        <>
          <span className="md:hidden">{CORTOS[mes - 1]}</span>
          <span className="hidden md:inline">{largo(periodo)}</span>
        </>
      )}
      {nota ? <small className="text-xs font-medium">{nota}</small> : <span className="sr-only"> (cerrado)</span>}
      <span className="sr-only"> de {partes(periodo).anio}</span>
      <MarcaDeEspera />
    </Link>
  );
}

// R46: mientras llega el otro mes, una raya bajo el mes oprimido (siempre puesta, cambia de opacidad: no mueve nada).
// Antes no se veía nada de 0,5 a 1 s después del clic (docs/velocidad.md).
function MarcaDeEspera() {
  const { pending } = useLinkStatus();
  return <span aria-hidden="true" data-pendiente={pending ? "" : undefined} className="pointer-events-none absolute inset-x-2 bottom-0.5 h-0.5 rounded-full bg-primary opacity-0 transition-opacity data-[pendiente]:animate-pulse data-[pendiente]:opacity-100 motion-reduce:transition-none" />;
}

export function SelectorDeMeses({ datos, elegido, trabajo, base, grupoElegido }: { datos: DatosDelSelector; elegido: string; trabajo: string; base: string; grupoElegido: string | null }) {
  const id = useId();
  const [abierto, setAbierto] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const botones = useRef(new Map<string, HTMLButtonElement>());
  const anio = partes(trabajo).anio;

  // Al abrir un grupo, el foco va a su primer mes; Escape lo cierra y el foco vuelve a su botón.
  useEffect(() => {
    if (!abierto) return;
    panel.current?.querySelector<HTMLElement>("a")?.focus();
    const alTeclear = (evento: KeyboardEvent): void => {
      if (evento.key !== "Escape") return;
      const b = botones.current.get(abierto);
      setAbierto(null);
      b?.focus();
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [abierto]);

  const fila = (t: TrimestreAgrupado) => (
    <div className="flex flex-wrap gap-1">
      {t.meses.map((m) => (
        <Mes key={m.periodo} periodo={m.periodo} activo={m.activo} elegido={m.periodo === elegido} href={hrefDe(base, m.periodo, trabajo)} conLargo />
      ))}
    </div>
  );

  const grupos: { clave: string; texto: string; corto: string; meses?: string; nombre: string }[] = [
    ...[...datos.trimestres].reverse().map((t) => ({
      clave: `${anio}-T${t.numero}`,
      texto: `T${t.numero} ${anio}`,
      corto: `T${t.numero}`,
      meses: `${CORTOS[t.numero * 3 - 3]?.toLowerCase()}–${CORTOS[t.numero * 3 - 1]?.toLowerCase()}`,
      nombre: `${ORDINAL[t.numero]} trimestre de ${anio}`,
    })),
    ...[...datos.anios].reverse().map((a) => ({ clave: String(a.anio), texto: String(a.anio), corto: String(a.anio), nombre: `Año ${a.anio}` })),
    ...(datos.antes.length > 0 ? [{ clave: "antes", texto: "Antes", corto: "Antes", nombre: `Antes de ${Math.min(...datos.anios.map((a) => a.anio))}` }] : []),
  ];

  const anioElegido = partes(elegido).anio;
  const corto = `${CORTOS[partes(elegido).mes - 1]}${anioElegido === anio ? "" : ` ${anioElegido}`}`;

  let contenido = null;
  if (abierto) {
    const t = /^\d{4}-T\d$/.test(abierto) ? datos.trimestres.find((x) => `${anio}-T${x.numero}` === abierto) : undefined;
    const a = datos.anios.find((x) => String(x.anio) === abierto);
    const titulo = t ? `${ORDINAL[t.numero]} trimestre de ${anio}` : a ? `Meses de ${a.anio}, por trimestre` : "Meses de los años anteriores, por trimestre";
    const anios = a ? [a] : abierto === "antes" ? [...datos.antesDetalle].reverse() : [];
    contenido = (
      <div ref={panel} id={`${id}-panel`} role="group" aria-label={titulo} className="flex basis-full flex-col gap-2 rounded-xl border border-input bg-background p-3">
        <p className="text-sm font-semibold">{titulo}</p>
        {t ? fila(t) : null}
        {anios.map((x) => (
          <div key={x.anio} className="flex flex-col gap-1">
            {abierto === "antes" ? <p className="text-xs font-semibold text-muted-foreground">{x.anio}</p> : null}
            {[...x.trimestres].reverse().map((tri) => (
              <div key={tri.numero} className="flex flex-wrap items-center gap-2">
                <span className="w-6 text-xs text-muted-foreground" aria-hidden="true">
                  T{tri.numero}
                </span>
                {fila(tri)}
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div role="group" aria-labelledby={`${id}-rotulo`} className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
      <span id={`${id}-rotulo`} className="self-center text-xs font-semibold text-muted-foreground">
        Mes
      </span>
      <div className="flex flex-wrap gap-1">
        {datos.botones.map((b) => (
          <Mes key={b.periodo} periodo={b.periodo} activo={b.activo} nota={b.nota} elegido={b.periodo === elegido} href={hrefDe(base, b.periodo, trabajo)} />
        ))}
      </div>
      {grupos.length > 0 ? (
        <div className="flex flex-wrap gap-1 md:border-l md:border-border md:pl-3">
          {grupos.map((g) => {
            const tiene = grupoElegido === g.clave;
            const esta = abierto === g.clave;
            return (
              <button
                key={g.clave}
                ref={(el) => {
                  if (el) botones.current.set(g.clave, el);
                  else botones.current.delete(g.clave);
                }}
                type="button"
                aria-expanded={esta}
                aria-controls={`${id}-panel`}
                onClick={() => setAbierto(esta ? null : g.clave)}
                className={cn(BOTON, "flex-row gap-1", tiene ? ELEGIDO : esta ? "border-primary text-primary" : "border-border bg-background text-muted-foreground hover:text-foreground")}
              >
                <span className="flex flex-col items-center">
                  {tiene ? (
                    <span>{corto}</span>
                  ) : (
                    <>
                      <span className="md:hidden">{g.corto}</span>
                      <span className="hidden md:inline">{g.texto}</span>
                    </>
                  )}
                  {g.meses && !tiene ? (
                    <small aria-hidden="true" className="text-xs font-medium">
                      {g.meses}
                    </small>
                  ) : null}
                </span>
                <span className="sr-only">
                  {" "}
                  ({g.nombre}
                  {tiene ? `: ${nombreCompleto(elegido)} elegido` : ""})
                </span>
                <ChevronDown aria-hidden="true" className={cn("hidden size-4 motion-safe:transition-transform md:block", esta && "rotate-180")} />
              </button>
            );
          })}
        </div>
      ) : null}
      {contenido}
    </div>
  );
}
