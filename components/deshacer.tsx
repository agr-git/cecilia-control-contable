"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { CircleCheck, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MARGEN_S, VENTANA_DESHACER_S } from "@/nucleo/deshacer";

// «Deshacer» de 5 s, sin «¿estás seguro?» (método de Alejo; decisión 0004). Va en lugar del aviso «Listo» de una
// acción que se puede revertir: dice lo que se hizo, cuenta los segundos a la vista y ofrece un solo botón. El
// lector de pantalla oye el aviso una vez, por una región cortés que se llena después de montar; el conteo no se
// anuncia. Si nadie tiene el foco, va al botón; al vencer, a `focoAlVencer`. La base tiene la última palabra: si el
// toque llega tarde, la pantalla lo dice.
//   `restanteMs`: lo que quedaba en la base cuando el servidor armó la página.
//   `consultar`: si existe, se pregunta cada segundo si todavía se puede (una carga que alguien ya procesó).
//   `sinMarco`: solo el botón y lo que dice al vencer, para ir dentro de una tarjeta que ya cuenta lo que pasó.

// Los segundos que ve la persona: la base da uno más (nucleo/deshacer.ts). Igual en el servidor y al hidratar.
const visibles = (ms: number): number => Math.max(0, Math.min(VENTANA_DESHACER_S, Math.ceil(ms / 1000) - MARGEN_S));

export function Deshacer({
  texto, accion, campos, etiqueta, restanteMs, vencido, focoAlVencer, consultar, sinMarco = false,
}: {
  texto: string;
  accion: (formulario: FormData) => Promise<void>;
  campos: Record<string, string>;
  etiqueta: string;
  restanteMs: number;
  vencido: string;
  focoAlVencer?: string;
  consultar?: () => Promise<string | null>;
  sinMarco?: boolean;
}) {
  const dicho = texto.trim() || "Listo.";
  const [segundos, setSegundos] = useState(() => visibles(restanteMs));
  const [porQue, setPorQue] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const boton = useRef<HTMLButtonElement>(null);
  const abierta = segundos > 0 && porQue === null;

  // Después de montar: el reloj arranca con la hora de este equipo, el aviso entra a la región cortés y, si nadie
  // tiene el foco (acaba de volver de la acción), el foco va al botón.
  useEffect(() => {
    const vence = Date.now() + restanteMs;
    let vivo = true;
    const espera = window.setTimeout(() => setAnuncio(`${dicho} Puedes deshacerlo durante ${visibles(vence - Date.now())} segundos.`), 150);
    const activo = document.activeElement;
    if (activo === null || activo === document.body) boton.current?.focus({ preventScroll: true });
    const reloj = window.setInterval(() => {
      const quedan = visibles(vence - Date.now());
      setSegundos(quedan);
      if (quedan === 0) window.clearInterval(reloj);
      else if (consultar) {
        void consultar().then(
          (razon) => {
            if (vivo && razon) {
              setPorQue(razon);
              window.clearInterval(reloj);
            }
          },
          () => undefined,
        );
      }
    }, 1000);
    return () => {
      vivo = false;
      window.clearTimeout(espera);
      window.clearInterval(reloj);
    };
  }, [restanteMs, dicho, consultar]);

  // Al vencer, el botón se va: el foco no se queda en el aire.
  useEffect(() => {
    if (abierta) return;
    const activo = document.activeElement;
    if (activo === null || activo === document.body || activo === boton.current) {
      const destino = focoAlVencer ? document.getElementById(focoAlVencer) : null;
      destino?.focus({ preventScroll: true });
    }
  }, [abierta, focoAlVencer]);

  const formulario = abierta ? (
    <form action={accion} className="shrink-0">
      {Object.entries(campos).map(([nombre, valor]) => (
        <input key={nombre} type="hidden" name={nombre} value={valor} />
      ))}
      <BotonDeshacer referencia={boton} etiqueta={etiqueta} segundos={segundos} />
    </form>
  ) : null;
  const region = (
    <div aria-live="polite" role="status" className="sr-only">
      {abierta ? anuncio : (porQue ?? vencido)}
    </div>
  );
  if (sinMarco) {
    return (
      <div className="flex flex-col gap-2">
        {formulario ?? <p className="text-sm text-muted-foreground">{porQue ?? vencido}</p>}
        {region}
      </div>
    );
  }
  return (
    <div className="aparece flex flex-col gap-3 rounded-xl border border-success-border bg-success px-4 py-3 text-sm md:flex-row md:items-center md:justify-between">
      <p className="flex min-w-0 items-start gap-2 text-foreground">
        <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success-foreground" />
        <span className="min-w-0 break-words">
          <span className="font-medium text-success-foreground">Listo. </span>
          {texto}
          {abierta ? null : <span className="block text-muted-foreground">{porQue ?? vencido}</span>}
        </span>
      </p>
      {formulario}
      {region}
    </div>
  );
}

function BotonDeshacer({ referencia, etiqueta, segundos }: { referencia: React.RefObject<HTMLButtonElement | null>; etiqueta: string; segundos: number }) {
  const { pending } = useFormStatus();
  return (
    <Button ref={referencia} type="submit" variant="outline" aria-disabled={pending || undefined} aria-busy={pending || undefined} className="w-full gap-2 bg-background md:w-auto">
      <Undo2 aria-hidden="true" />
      {pending ? "Deshaciendo…" : "Deshacer"}
      <span className="sr-only"> {etiqueta.replace(/^Deshacer\s*/, "")}</span>
      <span aria-hidden="true" className="cifra min-w-8 rounded-md bg-muted px-1.5 text-xs whitespace-nowrap text-muted-foreground">
        {segundos}&nbsp;s
      </span>
    </Button>
  );
}

// Lleva el foco a un elemento al cargar la página (después de deshacer, por ejemplo). El elemento lleva tabIndex={-1}.
export function FocoAlCargar({ id }: { id: string }) {
  useEffect(() => {
    document.getElementById(id)?.focus({ preventScroll: false });
  }, [id]);
  return null;
}
