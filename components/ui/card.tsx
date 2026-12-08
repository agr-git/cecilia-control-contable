import * as React from "react"
import { cn } from "cn"

// Un bloque (decisión 0008, DR-12): blanco sobre el tinte de la aplicación, con borde de marca decorativo y, si su
// cabeza va primero, el título en petróleo sobre su franja. `franja={false}` la quita: un bloque que es un estado
// (Necesita atención, Devuelto) o una decisión («Te toca a ti») no lleva color de marca.
// `render-as="section"`: el bloque es una sección con nombre (aria-labelledby a su título), para saltar entre secciones.
function Card({
  className,
  size = "default",
  franja = true,
  "render-as": Etiqueta = "div",
  ...props
}: React.ComponentProps<"div"> & { size?: "default" | "sm"; franja?: boolean; "render-as"?: "div" | "section" }) {
  return (
    <Etiqueta
      data-slot="card"
      data-size={size}
      data-franja={franja ? "" : undefined}
      className={cn(
        "group/card flex flex-col gap-(--card-spacing) overflow-hidden rounded-xl border bg-card data-franja:border-marca-borde not-data-franja:border-border data-franja:has-[>[data-slot=card-header]:first-child]:pt-0 py-(--card-spacing) text-sm text-card-foreground [--card-spacing:--spacing(4)] has-data-[slot=card-footer]:pb-0 has-[>img:first-child]:pt-0 data-[size=sm]:[--card-spacing:--spacing(3)] data-[size=sm]:has-data-[slot=card-footer]:pb-0 *:[img:first-child]:rounded-t-xl *:[img:last-child]:rounded-b-xl",
        className
      )}
      {...props}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-xl px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing) group-data-franja/card:first:border-b group-data-franja/card:first:border-marca-borde group-data-franja/card:first:bg-marca-tinte-2 group-data-franja/card:first:py-3",
        className
      )}
      {...props}
    />
  )
}

// Título de sección: un h2 por defecto, para que un lector de pantalla pueda saltar entre secciones (auditoría M2).
function CardTitle({ className, as: Etiqueta = "h2", ...props }: React.ComponentProps<"h2"> & { as?: "h2" | "h3" | "div" }) {
  return (
    <Etiqueta
      data-slot="card-title"
      className={cn(
        "font-heading text-base leading-snug font-semibold group-data-[size=sm]/card:text-sm group-data-franja/card:text-marca",
        className
      )}
      {...props}
    />
  )
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        "col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        className
      )}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("px-(--card-spacing)", className)}
      {...props}
    />
  )
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        "flex items-center rounded-b-xl border-t bg-muted/50 p-(--card-spacing)",
        className
      )}
      {...props}
    />
  )
}

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
}
