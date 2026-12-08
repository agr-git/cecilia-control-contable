// R44 · «Tu manual»: el manual de uso del rol de quien entra, en cinco partes (qué haces, tu primer día, cada semana,
// cada mes y si algo no cuadra), para leer aquí, imprimir o guardar como PDF. El texto sale de nucleo/ayuda.ts (MANUAL),
// la misma fuente que lee `pnpm manual`, que además pone una captura real después del primer paso de cada pantalla
// (los elementos con `data-captura`).
// R62 · Limpio (maqueta 91-pestanas.js, manualP): las cinco partes y «Ten presente» en bloques plegados, con su cuenta
// (nucleo/ayuda-limpia.ts); «Imprimir o guardar como PDF» arriba. Al imprimir, la hoja de impresión abre todos los
// bloques (app/globals.css, `::details-content`), así que el papel y el PDF salen enteros, como antes.
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, TriangleAlert } from "lucide-react";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Esqueleto } from "@/components/esqueleto";
import { Plegable } from "@/components/plegable";
import { buttonVariants } from "@/components/ui/button";
import { sesion } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { MANUAL, type PasoDelManual, type TareaDelManual } from "@/nucleo/ayuda";
import { partesDelManual } from "@/nucleo/ayuda-limpia";
import { AbrirAlImprimir, Imprimir } from "./imprimir";

export const metadata: Metadata = { title: "Tu manual" };

function Paso({ paso }: { paso: PasoDelManual }) {
  return (
    <li data-captura={paso.ruta} className="pl-1">
      {paso.que}{" "}
      {paso.enWorldOffice ? (
        <span className="text-muted-foreground">(En World Office.)</span>
      ) : paso.ruta ? (
        <>
          <Link href={paso.ruta} className="font-medium text-primary underline underline-offset-4 print:hidden">
            Ir a {paso.pantalla}
          </Link>
          {/* En papel no hay enlace: dice en qué pantalla se hace. */}
          <span className="hidden text-muted-foreground print:inline">(En «{paso.pantalla}».)</span>
        </>
      ) : null}
    </li>
  );
}

function Pasos({ pasos }: { pasos: PasoDelManual[] }) {
  return (
    <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm leading-relaxed">
      {pasos.map((paso) => (
        <Paso key={paso.que} paso={paso} />
      ))}
    </ol>
  );
}

function Tareas({ tareas }: { tareas: TareaDelManual[] }) {
  return (
    <div className="flex flex-col gap-5">
      {tareas.map((tarea) => (
        <div key={tarea.titulo} className="tarea flex flex-col gap-2">
          <h3 className="text-base font-semibold text-balance">{tarea.titulo}</h3>
          <p className="text-sm text-muted-foreground">{tarea.cuando}</p>
          <Pasos pasos={tarea.pasos} />
        </div>
      ))}
    </div>
  );
}

// La primera frase del aviso, a la vista; el aviso entero, en su «?» y en el papel. Se corta solo en un punto, nunca en
// los dos puntos: un aviso de honestidad («…por un contador externo: revisa antes de confiar») no se recorta.
const primeraFrase = (aviso: string): string => {
  const corte = aviso.search(/\.(\s|$)/);
  return corte === -1 ? aviso : `${aviso.slice(0, corte)}.`;
};

async function Contenido() {
  const { perfil } = await sesion();
  const m = MANUAL[perfil.rol];
  const [queHace, primerDia, cadaSemana, cadaMes, siAlgo, tenPresente] = partesDelManual(m);
  return (
    <article className="manual flex flex-col gap-4">
      <header className="flex flex-col gap-2">
        <Link href="/ayuda" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11 self-start gap-1 px-2 md:min-h-9 print:hidden")}>
          <ChevronLeft aria-hidden="true" className="size-4" />
          Ayuda
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-balance">{m.titulo}</h1>
        <p className="text-sm text-muted-foreground">Restaurantes Cecilia · {m.paraQuien}.</p>
        {m.avisos.map((aviso) => (
          <div key={aviso} data-aviso-del-manual="" className="flex items-start gap-2 rounded-lg border border-warning-border bg-warning px-3 py-2 text-sm text-warning-foreground">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <p className="flex-1 text-foreground print:hidden">
              <span className="font-semibold">{primeraFrase(aviso)}</span>
            </p>
            <p className="hidden flex-1 text-foreground print:block">{aviso}</p>
            {primeraFrase(aviso) !== aviso ? (
              <AyudaAlTocar titulo="El aviso completo" className="print:hidden">
                <p>{aviso}</p>
              </AyudaAlTocar>
            ) : null}
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Imprimir />
          <AbrirAlImprimir />
          <AyudaAlTocar titulo="Cómo guardarlo como PDF">
            <p>En el computador, elige «Guardar como PDF» en el diálogo; en el teléfono, usa «Compartir» o «Imprimir».</p>
            <p>Al imprimir, el manual sale entero: cada parte se abre sola en el papel.</p>
          </AyudaAlTocar>
        </div>
      </header>

      <Plegable id={queHace!.id} titulo={queHace!.titulo} resumen={queHace!.resumen}>
        <p className="text-sm leading-relaxed">{m.queHace.resumen}</p>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed">
          {m.queHace.puntos.map((punto) => (
            <li key={punto}>{punto}</li>
          ))}
        </ul>
      </Plegable>

      <Plegable id={primerDia!.id} titulo={primerDia!.titulo} resumen={primerDia!.resumen}>
        <p className="text-sm text-muted-foreground">En orden, la primera vez que entras. Cada paso dice en qué pantalla se hace.</p>
        <Pasos pasos={m.primerDia} />
      </Plegable>

      {/* En papel, «Cada semana» y «Cada mes» empiezan en hoja nueva. */}
      <Plegable id={cadaSemana!.id} titulo={cadaSemana!.titulo} resumen={cadaSemana!.resumen} className="parte">
        <Tareas tareas={m.cadaSemana} />
      </Plegable>

      <Plegable id={cadaMes!.id} titulo={cadaMes!.titulo} resumen={cadaMes!.resumen} className="parte">
        <Tareas tareas={m.cadaMes} />
      </Plegable>

      <Plegable id={siAlgo!.id} titulo={siAlgo!.titulo} resumen={siAlgo!.resumen}>
        <dl className="flex flex-col gap-4 text-sm leading-relaxed">
          {m.siAlgoNoCuadra.map((caso) => (
            <div key={caso.si} className="caso flex flex-col gap-1 border-l-2 border-border pl-3">
              <dt className="font-semibold">{caso.si}</dt>
              <dd>{caso.haz}</dd>
              <dd className="text-muted-foreground">
                <span className="font-medium text-foreground">A quién preguntar:</span> {caso.pregunta}
              </dd>
            </div>
          ))}
        </dl>
      </Plegable>

      <Plegable id={tenPresente!.id} titulo={tenPresente!.titulo} resumen={tenPresente!.resumen}>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
          {m.tenPresente.map((linea) => (
            <li key={linea}>{linea}</li>
          ))}
        </ul>
      </Plegable>
    </article>
  );
}

export default function TuManual() {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Contenido />
    </Suspense>
  );
}
