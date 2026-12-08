// Estado de carga: bloques con la forma del contenido que viene (DESIGN.md, «Estados de una vista con datos»).
// No lleva texto de la pantalla: el contenido puede terminar en otra (una persona sin permiso va a su inicio), y
// el título de la que no le toca no debe aparecer. «Cargando…» queda para lectores de pantalla.
export function Esqueleto({ filas = 4 }: { titulo?: string; filas?: number }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <p role="status" className="sr-only">
        Cargando…
      </p>
      <div aria-hidden="true" className="flex flex-col gap-3">
        <div className="h-8 w-56 rounded-lg bg-muted motion-safe:animate-pulse" />
        <div className="h-20 rounded-xl bg-muted motion-safe:animate-pulse" />
        {Array.from({ length: filas }, (_, i) => (
          <div key={i} className="h-12 rounded-lg bg-muted/70 motion-safe:animate-pulse" />
        ))}
      </div>
    </div>
  );
}
