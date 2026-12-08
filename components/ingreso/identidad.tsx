// La identidad de «Ingresar» y de la invitación: superficie de marca (decisión 0008), petróleo con texto y foco
// blancos. A la izquierda en el escritorio y arriba en el teléfono (maqueta «Ingresar»).
export function Identidad({ conLema = true }: { conLema?: boolean }) {
  return (
    <section data-superficie="marca" aria-label="Restaurantes Cecilia" className="flex flex-col gap-3 bg-marca px-4 py-6 text-marca-texto md:justify-center md:px-12">
      <div className="flex items-center gap-2.5 text-marca-foreground">
        <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-marca-foreground text-sm font-extrabold text-marca">
          C
        </span>
        <span className="leading-tight">
          <span className="block text-sm font-semibold">Restaurantes Cecilia</span>
          <span className="block text-xs text-marca-texto">Control contable de las sedes</span>
        </span>
      </div>
      {conLema ? (
        <p className="hidden max-w-md text-xl leading-snug font-semibold text-pretty text-marca-foreground md:block">Cómo va cada sede, qué te toca y qué ya está en World Office.</p>
      ) : null}
    </section>
  );
}
