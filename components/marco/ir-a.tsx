"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Search } from "lucide-react";
import { Tecla } from "@/components/tecla";
import { cn } from "@/lib/utils";
import { ICONOS } from "./iconos";
import type { Entrada } from "./navegacion";

const EVENTO = "abrir-ir-a";
const nadaQueEscuchar = (): (() => void) => () => undefined;

// Sin tildes y en minúsculas, para que «parametros» encuentre «Parámetros».
const plano = (texto: string): string => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

// El botón que abre «Ir a…». Puede haber más de uno en la página (escritorio y teléfono); todos abren el mismo diálogo.
export function BotonIrA({ compacto = false, className }: { compacto?: boolean; className?: string }) {
  // En el servidor no se sabe: dice «Ctrl»; en el navegador, «⌘» si es un Mac.
  const mac = useSyncExternalStore(
    nadaQueEscuchar,
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => false,
  );
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-keyshortcuts={mac ? "Meta+K" : "Control+K"}
      onClick={() => window.dispatchEvent(new Event(EVENTO))}
      className={cn(
        "flex shrink-0 items-center gap-2 rounded-lg border border-input bg-background px-3 text-muted-foreground whitespace-nowrap hover:bg-muted hover:text-foreground",
        compacto ? "h-11 text-base" : "h-10 w-72 text-sm",
        className,
      )}
    >
      <Search aria-hidden="true" className={compacto ? "size-5" : "size-4"} />
      {compacto ? "Ir a…" : "Ir a una pantalla…"}
      {compacto ? null : (
        <span className="ml-auto flex gap-1" aria-hidden="true">
          <Tecla>{mac ? "⌘" : "Ctrl"}</Tecla>
          <Tecla>K</Tecla>
        </span>
      )}
    </button>
  );
}

// La lista filtrable de las pantallas que el rol puede abrir. Ctrl K o Cmd K la abre desde cualquier pantalla;
// las flechas mueven, Enter abre y Escape cierra. Es un <dialog> modal: el foco queda adentro mientras está abierto.
export function DialogoIrA({ entradas }: { entradas: Entrada[] }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const antes = useRef<HTMLElement | null>(null);
  const router = useRouter();
  const [busqueda, setBusqueda] = useState("");
  const [actual, setActual] = useState(0);
  const id = useId();

  const visibles = useMemo(() => {
    const q = plano(busqueda.trim());
    return q ? entradas.filter((e) => plano(e.nombre).includes(q)) : entradas;
  }, [busqueda, entradas]);

  const abrir = useCallback(() => {
    const d = dialogo.current;
    if (!d || d.open) return;
    antes.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setBusqueda("");
    setActual(0);
    d.showModal();
    campo.current?.focus();
  }, []);

  const cerrar = useCallback(() => {
    dialogo.current?.close();
  }, []);

  useEffect(() => {
    const alTeclear = (evento: KeyboardEvent): void => {
      if ((evento.ctrlKey || evento.metaKey) && !evento.altKey && evento.key.toLowerCase() === "k") {
        evento.preventDefault();
        abrir();
      }
    };
    window.addEventListener(EVENTO, abrir);
    document.addEventListener("keydown", alTeclear);
    return () => {
      window.removeEventListener(EVENTO, abrir);
      document.removeEventListener("keydown", alTeclear);
    };
  }, [abrir]);

  const ir = (e: Entrada | undefined): void => {
    if (!e) return;
    cerrar();
    router.push(e.ruta);
  };

  const alTeclearEnCampo = (evento: React.KeyboardEvent<HTMLInputElement>): void => {
    if (evento.key === "ArrowDown") {
      evento.preventDefault();
      setActual((a) => (visibles.length === 0 ? 0 : (a + 1) % visibles.length));
    } else if (evento.key === "ArrowUp") {
      evento.preventDefault();
      setActual((a) => (visibles.length === 0 ? 0 : (a - 1 + visibles.length) % visibles.length));
    } else if (evento.key === "Home") {
      evento.preventDefault();
      setActual(0);
    } else if (evento.key === "End") {
      evento.preventDefault();
      setActual(Math.max(0, visibles.length - 1));
    } else if (evento.key === "Enter") {
      evento.preventDefault();
      ir(visibles[actual]);
    }
  };

  useEffect(() => {
    document.getElementById(`${id}-${actual}`)?.scrollIntoView({ block: "nearest" });
  }, [actual, id]);

  const lista = `${id}-lista`;
  return (
    <dialog
      ref={dialogo}
      aria-label="Ir a una pantalla"
      onClose={() => antes.current?.focus()}
      onClick={(evento) => {
        // Un toque fuera de la caja (sobre el fondo del diálogo) lo cierra.
        if (evento.target === dialogo.current) cerrar();
      }}
      className="m-0 mx-auto mt-[12vh] w-[min(36rem,calc(100vw-2rem))] max-w-none rounded-xl border border-border bg-popover p-0 text-popover-foreground shadow-(--shadow-foco) backdrop:bg-foreground/20"
    >
      <div className="flex items-center gap-2 border-b border-border px-3">
        <Search aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        <label htmlFor={`${id}-campo`} className="sr-only">
          Buscar una pantalla
        </label>
        <input
          ref={campo}
          id={`${id}-campo`}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={lista}
          aria-activedescendant={visibles[actual] ? `${id}-${actual}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          placeholder="Escribe el nombre de una pantalla…"
          value={busqueda}
          onChange={(evento) => {
            setBusqueda(evento.target.value);
            setActual(0);
          }}
          onKeyDown={alTeclearEnCampo}
          className="h-12 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground focus-visible:outline-none"
        />
      </div>
      <ul id={lista} role="listbox" aria-label="Pantallas" className="max-h-[50vh] overflow-y-auto overscroll-contain p-1.5">
        {visibles.map((e, i) => {
          const Icono = ICONOS[e.icono];
          return (
            <li key={`${e.ruta}|${e.nombre}`} id={`${id}-${i}`} role="option" aria-selected={i === actual} onMouseMove={() => setActual(i)}>
              {/* Un enlace de verdad: abre en otra pestaña con Ctrl o Cmd, o con el botón del medio. El teclado va por el campo. */}
              <Link
                href={e.ruta}
                tabIndex={-1}
                onClick={cerrar}
                className={cn("flex min-h-11 items-center gap-3 rounded-lg px-3 text-base md:text-sm", i === actual ? "bg-toca text-toca-foreground" : "text-foreground")}
              >
                <Icono aria-hidden="true" className="size-4 shrink-0" />
                {e.nombre}
                {i === actual ? <CornerDownLeft aria-hidden="true" className="ml-auto size-4" /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
      {visibles.length === 0 ? <p className="px-4 pb-3 text-sm text-muted-foreground">Ninguna pantalla se llama así. Prueba con otra palabra, por ejemplo «bandeja».</p> : null}
      <p aria-live="polite" className="sr-only">
        {busqueda.trim() === "" ? "" : visibles.length === 0 ? "Ninguna pantalla coincide." : visibles.length === 1 ? "1 pantalla coincide." : `${visibles.length} pantallas coinciden.`}
      </p>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-3 py-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <Tecla>↑</Tecla>
          <Tecla>↓</Tecla> para moverte
        </span>
        <span className="flex items-center gap-1">
          <Tecla>Enter</Tecla> para abrir
        </span>
        <span className="flex items-center gap-1">
          <Tecla>Esc</Tecla> para cerrar
        </span>
      </p>
    </dialog>
  );
}
