"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, LogOut, Menu, Settings, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ICONOS } from "./iconos";
import { BotonIrA, DialogoIrA } from "./ir-a";
import { entradaActiva, tituloDe, type Entrada, type Navegacion } from "./navegacion";

export interface Persona {
  nombre: string;
  corto: string;
  detalle: string; // el rol en palabras, y la sede del colaborador
  iniciales: string;
}

type Salir = (formulario: FormData) => Promise<void>;

// Sobre la barra de marca (decisión 0008): borde claro (5,99:1), sin relleno; la acción sigue en índigo fuera de ella.
const BOTON_BARRA =
  "inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-marca-seccion bg-transparent px-3 text-sm font-medium text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground";
// Ajustes abierto, o en una pantalla de Ajustes: el fondo activo con la raya blanca abajo.
const AJUSTES_ACTIVO = "bg-sidebar-accent text-sidebar-accent-foreground shadow-[inset_0_-3px_0_var(--sidebar-primary)]";

function BotonSalir({ salir }: { salir: Salir }) {
  return (
    <form action={salir} className="flex flex-1">
      <button type="submit" className={BOTON_BARRA}>
        <LogOut aria-hidden="true" className="size-4" />
        Salir
      </button>
    </form>
  );
}

function Enlace({ e, activa, alElegir }: { e: Entrada; activa: boolean; alElegir?: () => void }) {
  const Icono = ICONOS[e.icono];
  return (
    <li>
      <Link
        href={e.ruta}
        onClick={alElegir}
        aria-current={activa ? "page" : undefined}
        className={cn(
          "flex min-h-11 items-center gap-2.5 rounded-lg px-2.5 text-sm md:min-h-10",
          // La entrada activa: su fondo (1,36:1 contra la barra) no basta; lleva raya blanca y letra más gruesa (0008, punto 6).
          activa
            ? "bg-sidebar-accent font-bold text-sidebar-accent-foreground shadow-[inset_3px_0_0_var(--sidebar-primary)]"
            : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        )}
      >
        <Icono aria-hidden="true" className="size-4 shrink-0" />
        {e.nombre}
        {e.numero ? (
          <span className="cifra ml-auto rounded-full bg-sidebar-primary px-1.5 text-xs font-semibold text-sidebar-primary-foreground">
            {e.numero}
            <span className="sr-only"> {e.numero === 1 ? "decisión te espera" : "decisiones te esperan"}</span>
          </span>
        ) : null}
      </Link>
    </li>
  );
}

function Secciones({ secciones, activa, alElegir }: { secciones: Navegacion["secciones"]; activa: Entrada | undefined; alElegir?: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      {secciones.map((s, i) => (
        <div key={s.titulo ?? `sin-titulo-${i}`} className="flex flex-col gap-1">
          {s.titulo ? <h2 className="px-2.5 text-xs font-semibold text-marca-seccion">{s.titulo}</h2> : null}
          <ul className="flex flex-col gap-0.5">
            {s.entradas.map((e) => (
              <Enlace key={`${e.ruta}|${e.nombre}`} e={e} activa={activa === e} alElegir={alElegir} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

// El panel de Ajustes (DR-15): solo lo que el rol administra.
function PanelDeAjustes({ id, nav, activa, flotante, alElegir }: { id: string; nav: Navegacion; activa: Entrada | undefined; flotante: boolean; alElegir?: () => void }) {
  return (
    <div
      id={id}
      role="region"
      aria-label="Ajustes"
      data-superficie="clara"
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-border bg-popover p-3 text-popover-foreground",
        flotante && "absolute right-0 bottom-[calc(100%+0.5rem)] left-0 z-30 shadow-(--shadow-foco)",
      )}
    >
      <p className="text-sm font-semibold">Ajustes de Restaurantes Cecilia</p>
      {nav.ajustes.map((g) => (
        <div key={g.titulo} className="flex flex-col gap-0.5">
          <h3 className="px-2.5 text-xs font-semibold text-muted-foreground">{g.titulo}</h3>
          <ul className="flex flex-col gap-0.5">
            {g.entradas.map((e) => {
              const Icono = ICONOS[e.icono];
              const es = activa === e;
              return (
                <li key={e.ruta}>
                  <Link
                    href={e.ruta}
                    onClick={alElegir}
                    aria-current={es ? "page" : undefined}
                    className={cn("flex min-h-11 items-center gap-2.5 rounded-lg px-2.5 text-sm hover:bg-muted", es && "bg-toca font-semibold text-toca-foreground")}
                  >
                    <Icono aria-hidden="true" className="size-4 shrink-0" />
                    {e.nombre}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Marca({ inicio, alElegir }: { inicio: string; alElegir?: () => void }) {
  return (
    <Link href={inicio} onClick={alElegir} className="flex min-h-11 items-center gap-2.5 rounded-lg px-2 text-marca-foreground">
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-marca-foreground text-sm font-extrabold text-marca">
        C
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-semibold">Restaurantes Cecilia</span>
        <span className="block text-xs text-sidebar-foreground">Datos de prueba</span>
      </span>
    </Link>
  );
}

// Dirección C · Foco con la navegación de la decisión 0007. Escritorio: barra de 248 px con secciones y, abajo, la
// persona con «Ajustes» y «Salir»; arriba, el título y «Ir a una pantalla…». Teléfono: el botón de menú abre la misma
// barra en un cajón (un <dialog> modal); dentro del cajón, Ajustes reemplaza al menú, con «Volver al menú».
// El foco: al abrir un panel, a su primer elemento; al cerrarlo, al botón que lo abrió; al cambiar de pantalla, al
// título (revisión de la fase 3, hallazgo 1).
export function Marco({ nav, persona, inicio, salir, children }: { nav: Navegacion; persona: Persona; inicio: string; salir: Salir; children: ReactNode }) {
  const ruta = usePathname() ?? "";
  const parametros = useSearchParams();
  const busqueda = parametros ? `?${parametros.toString()}` : "";
  const activa = entradaActiva(nav, ruta, busqueda);
  const enAjustes = Boolean(activa?.ajuste);
  const titulo = tituloDe(nav, ruta, busqueda);
  const conAjustes = nav.ajustes.length > 0;
  const id = useId();

  // Escritorio: el panel de Ajustes sobre el bloque de la persona.
  const [ajustes, setAjustes] = useState(false);
  const botonAjustes = useRef<HTMLButtonElement>(null);
  const bloque = useRef<HTMLDivElement>(null);
  // Teléfono: el cajón, y Ajustes dentro de él.
  const cajon = useRef<HTMLDialogElement>(null);
  const botonMenu = useRef<HTMLButtonElement>(null);
  const [ajustesEnCajon, setAjustesEnCajon] = useState(false);
  const botonAjustesCajon = useRef<HTMLButtonElement>(null);

  const cerrarAjustes = useCallback((devolverFoco: boolean) => {
    setAjustes(false);
    if (devolverFoco) botonAjustes.current?.focus();
  }, []);

  const abrirCajon = (): void => {
    setAjustesEnCajon(false);
    cajon.current?.showModal();
    cajon.current?.querySelector<HTMLElement>("[data-primero]")?.focus();
  };
  const cerrarCajon = useCallback(() => {
    if (cajon.current?.open) cajon.current.close();
  }, []);

  // El título visible de la pantalla actual, para no volver a enfocarlo al llegar a otra.
  const titulo_ = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!titulo_.current) titulo_.current = [...document.querySelectorAll<HTMLElement>("main h1")].find((h) => h.checkVisibility?.() ?? true) ?? null;
  }, []);

  // Al cambiar de pantalla: se cierran los paneles y el foco va al título (no en la primera carga).
  const primera = useRef(true);
  const antes = useRef(`${ruta}${busqueda}`);
  useEffect(() => {
    const ahora = `${ruta}${busqueda}`;
    if (primera.current) {
      primera.current = false;
      return;
    }
    if (antes.current === ahora) return;
    const cambioDePantalla = antes.current.split("?")[0] !== ruta;
    antes.current = ahora;
    setAjustes(false);
    setAjustesEnCajon(false);
    if (cajon.current?.open) cajon.current.close();
    if (!cambioDePantalla) return;
    // Next deja montadas y ocultas las pantallas anteriores, y la nueva puede llegar después de este efecto: se
    // espera al primer título visible que no sea el de la pantalla de antes (con un tope de cinco segundos).
    const visibles = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>("main h1")].filter((h) => h.checkVisibility?.() ?? h.offsetParent !== null);
    const anterior = titulo_.current;
    const enfocar = (): boolean => {
      const h1 = visibles().find((h) => h !== anterior);
      if (!h1) return false;
      if (!h1.hasAttribute("tabindex")) h1.setAttribute("tabindex", "-1");
      h1.focus();
      titulo_.current = h1;
      return true;
    };
    if (enfocar()) return;
    const main = document.getElementById("contenido");
    if (!main) return;
    const observador = new MutationObserver(() => {
      if (enfocar()) observador.disconnect();
    });
    observador.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "style", "class"] });
    const tope = window.setTimeout(() => observador.disconnect(), 5000);
    return () => {
      observador.disconnect();
      window.clearTimeout(tope);
    };
  }, [ruta, busqueda]);


  // Escape y un toque fuera cierran el panel de Ajustes del escritorio.
  useEffect(() => {
    if (!ajustes) return;
    const alTeclear = (evento: KeyboardEvent): void => {
      if (evento.key === "Escape") cerrarAjustes(true);
    };
    const alTocar = (evento: PointerEvent): void => {
      if (evento.target instanceof Node && !bloque.current?.contains(evento.target)) cerrarAjustes(false);
    };
    document.addEventListener("keydown", alTeclear);
    document.addEventListener("pointerdown", alTocar);
    // Al abrirse, el foco va a su primer elemento.
    document.getElementById(`${id}-ajustes-b`)?.querySelector<HTMLElement>("a")?.focus();
    return () => {
      document.removeEventListener("keydown", alTeclear);
      document.removeEventListener("pointerdown", alTocar);
    };
  }, [ajustes, cerrarAjustes, id]);

  // Dentro del cajón, al abrir Ajustes el foco va a «Volver al menú»; al volver, al botón «Ajustes».
  const yaAbierto = useRef(false);
  useEffect(() => {
    if (!cajon.current?.open) return;
    if (ajustesEnCajon) {
      yaAbierto.current = true;
      cajon.current.querySelector<HTMLElement>("[data-volver]")?.focus();
    } else if (yaAbierto.current) {
      yaAbierto.current = false;
      botonAjustesCajon.current?.focus();
    }
  }, [ajustesEnCajon]);

  const persona_ = (
    <div className="flex items-center gap-2.5 px-1">
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-sidebar-accent text-xs font-bold text-sidebar-accent-foreground">
        {persona.iniciales}
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-sm font-semibold text-marca-foreground">{persona.nombre}</span>
        <span className="block truncate text-xs text-sidebar-foreground">{persona.detalle}</span>
      </span>
    </div>
  );

  const etiquetaAjustes = (
    <>
      <Settings aria-hidden="true" className="size-4" />
      Ajustes
      {enAjustes ? <span className="sr-only"> (estás en una pantalla de ajustes)</span> : null}
    </>
  );

  return (
    <>
      <DialogoIrA entradas={nav.todas} />
      <div className="flex min-h-dvh flex-1 md:flex-row">
        {/* Escritorio: la barra. */}
        <aside data-superficie="marca" className="sticky top-0 hidden print:hidden h-dvh w-62 shrink-0 flex-col gap-4 overflow-y-auto border-r border-sidebar-border bg-sidebar px-3 py-4 md:flex">
          <Marca inicio={inicio} />
          <nav aria-label="Menú" className="flex flex-col">
            <Secciones secciones={nav.secciones} activa={activa} />
          </nav>
          <div ref={bloque} className="relative mt-auto flex flex-col gap-2.5 border-t border-sidebar-border pt-3">
            {ajustes && conAjustes ? <PanelDeAjustes id={`${id}-ajustes-b`} nav={nav} activa={activa} flotante /> : null}
            {persona_}
            <div className="flex gap-2">
              {conAjustes ? (
                <button
                  ref={botonAjustes}
                  type="button"
                  aria-expanded={ajustes}
                  aria-controls={`${id}-ajustes-b`}
                  onClick={() => (ajustes ? cerrarAjustes(true) : setAjustes(true))}
                  className={cn(BOTON_BARRA, enAjustes && AJUSTES_ACTIVO)}
                >
                  {etiquetaAjustes}
                </button>
              ) : null}
              <BotonSalir salir={salir} />
            </div>
          </div>
        </aside>

        {/* Teléfono: el cajón. Escape lo cierra (el <dialog> lo hace solo) y el foco vuelve al botón de menú. */}
        <dialog
          ref={cajon}
          data-superficie="marca"
          aria-label="Menú"
          onClose={() => {
            setAjustesEnCajon(false);
            botonMenu.current?.focus();
          }}
          onClick={(evento) => {
            if (evento.target === cajon.current) cerrarCajon();
          }}
          className="m-0 h-dvh max-h-none w-[min(20rem,88vw)] max-w-none overflow-y-auto overscroll-contain border-r border-sidebar-border bg-sidebar p-0 text-sidebar-foreground backdrop:bg-foreground/40 md:hidden"
        >
          <div className="flex min-h-full flex-col gap-4 px-3 py-3">
            <button type="button" data-primero onClick={cerrarCajon} className={cn(BOTON_BARRA, "flex-none self-end")}>
              <X aria-hidden="true" className="size-4" />
              Cerrar el menú
            </button>
            <Marca inicio={inicio} alElegir={cerrarCajon} />
            {ajustesEnCajon && conAjustes ? (
              <>
                <button type="button" data-volver onClick={() => setAjustesEnCajon(false)} className={cn(BOTON_BARRA, "flex-none justify-start")}>
                  <ChevronLeft aria-hidden="true" className="size-4" />
                  Volver al menú
                </button>
                <PanelDeAjustes id={`${id}-ajustes-c`} nav={nav} activa={activa} flotante={false} alElegir={cerrarCajon} />
              </>
            ) : (
              <nav aria-label="Menú" className="flex flex-col">
                <Secciones secciones={nav.secciones} activa={activa} alElegir={cerrarCajon} />
              </nav>
            )}
            <div className="mt-auto flex flex-col gap-2.5 border-t border-sidebar-border pt-3">
              {persona_}
              <div className="flex gap-2">
                {conAjustes ? (
                  <button
                    ref={botonAjustesCajon}
                    type="button"
                    aria-expanded={ajustesEnCajon}
                    aria-controls={`${id}-ajustes-c`}
                    onClick={() => setAjustesEnCajon((a) => !a)}
                    className={cn(BOTON_BARRA, (enAjustes || ajustesEnCajon) && AJUSTES_ACTIVO)}
                  >
                    {etiquetaAjustes}
                  </button>
                ) : null}
                <BotonSalir salir={salir} />
              </div>
            </div>
          </div>
        </dialog>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* La cima: el menú (teléfono), el título y «Ir a una pantalla…». */}
          <header className="sticky top-0 z-20 flex h-14 print:hidden items-center gap-2 border-b border-border bg-background/95 px-3 backdrop-blur-sm md:gap-4 md:px-8">
            <button
              ref={botonMenu}
              type="button"
              aria-haspopup="dialog"
              aria-label="Abrir el menú"
              onClick={abrirCajon}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-input bg-background hover:bg-muted md:hidden"
            >
              <Menu aria-hidden="true" className="size-5" />
            </button>
            <p className="min-w-0 flex-1 truncate text-sm font-semibold">
              {enAjustes ? <span className="font-normal text-muted-foreground">Ajustes › </span> : null}
              {titulo}
            </p>
            <BotonIrA className="hidden md:flex" />
            <BotonIrA compacto className="md:hidden" />
          </header>

          <main id="contenido" tabIndex={-1} className="flex w-full flex-1 flex-col gap-4 px-4 pt-4 pb-8 outline-none md:px-8 md:pt-6 md:pb-12 print:p-0">
            <div className="mx-auto flex w-full max-w-[75rem] flex-col gap-4">{children}</div>
          </main>
        </div>
      </div>
    </>
  );
}
