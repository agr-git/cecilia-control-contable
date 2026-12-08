import { Suspense } from "react";
import type { Metadata } from "next";
import { after } from "next/server";
import Link from "next/link";
import { ChevronRight, UserPlus } from "lucide-react";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { SinPermiso } from "@/components/sin-permiso";
import { Esqueleto } from "@/components/esqueleto";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { Deshacer } from "@/components/deshacer";
import { EstadoDePersona, hoyReal as hoyDeBogota } from "@/components/accesos/persona";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { completarEliminaciones, leerPersonas } from "@/lib/personas";
import { clienteDeServicio } from "@/lib/supabase/servidor";
import { msHasta } from "@/nucleo/deshacer";
import { sesionDePantalla } from "@/lib/sesion";
import { anuncioDeLaFila } from "@/nucleo/personas";
import { NOMBRE_ROL } from "@/nucleo/permisos";
import { deshacerEliminarInvitacion, deshacerEliminarLaPersona } from "./acciones";

export const metadata: Metadata = { title: "Personas y accesos" };

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/accesos");
  if (!pantalla.permitida) return <SinPermiso titulo="Personas y accesos" duena={pantalla.duena} />;
  const parametros = await searchParams;
  // R27: si quedó una eliminación pasada la ventana (el servidor se reinició antes de completarla), se completa ahora,
  // después de responder. Nunca en «Ver como».
  if (pantalla.perfil.rol === "dueno" && !pantalla.vista) after(() => completarEliminaciones(clienteDeServicio(), pantalla.perfil.empresa_id).then(() => undefined));
  const personas = await leerPersonas(pantalla.cliente);
  const hoyReal = hoyDeBogota();

  // «Eliminar la invitación» con deshacer: la dirección trae el enlace eliminado y hasta cuándo se puede deshacer.
  const eliminada = textoDe(parametros.eliminada);
  const deQuien = textoDe(parametros.persona);
  const restante = Math.max(0, Math.min(8_000, msHasta(textoDe(parametros.hasta))));
  const nombreEliminada = personas.find((p) => p.id === deQuien)?.nombre ?? "la persona";
  // «Eliminar» a una persona con deshacer: ya no está en la lista; su nombre se lee de su fila.
  const eliminadaPersona = textoDe(parametros.eliminada_persona);
  const { data: laEliminada } = ES_UUID.test(eliminadaPersona) ? await pantalla.cliente.from("perfiles").select("nombre").eq("id", eliminadaPersona).maybeSingle() : { data: null };
  const nombreDeLaEliminada = laEliminada ? String(laEliminada.nombre) : "la persona";

  const pendientes = personas.filter((p) => p.estado.estado === "Invitación pendiente" || p.estado.estado === "Invitación vencida").length;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">Personas y accesos</h1>
          <AyudaAlTocar titulo="Personas y accesos">
            <p>Solo tú das y quitas accesos. Cada cambio queda en la bitácora.</p>
            <p className="text-muted-foreground">«Último ingreso» lo ves solo tú, como fecha y sin hora.</p>
          </AyudaAlTocar>
        </div>
        <Link href="/accesos/invitar" data-slot="button" className={buttonVariants({ variant: "default", className: "min-h-11 gap-2 md:min-h-9" })}>
          <UserPlus aria-hidden="true" />
          Invitar a una persona
        </Link>
      </div>

      {ES_UUID.test(eliminada) && ES_UUID.test(deQuien) ? (
        <Deshacer
          texto={`Eliminaste la invitación de ${nombreEliminada}.`}
          accion={deshacerEliminarInvitacion}
          campos={{ enlace: eliminada, persona: deQuien }}
          etiqueta={`Deshacer: eliminar la invitación de ${nombreEliminada}`}
          restanteMs={restante}
          vencido="Ya no se puede deshacer. Para invitarla otra vez, devuélvele el acceso en su ficha y copia un enlace nuevo."
        />
      ) : null}
      {ES_UUID.test(eliminadaPersona) ? (
        <Deshacer
          texto={`Eliminaste a ${nombreDeLaEliminada}. Ya no puede entrar; lo que hizo sigue en la bitácora.`}
          accion={deshacerEliminarLaPersona}
          campos={{ persona: eliminadaPersona }}
          etiqueta={`Deshacer: eliminar a ${nombreDeLaEliminada}`}
          restanteMs={restante}
          vencido="Ya no se puede deshacer. Si vuelve, invítala otra vez con el mismo correo."
        />
      ) : null}
      <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />

      {personas.length <= 1 ? (
        <Card franja={false}>
          <CardContent className="flex flex-col gap-2 py-4 text-sm">
            <p className="font-medium">Por ahora solo estás tú.</p>
            <p>Invita al contador, a la auxiliar contable o a quien atiende cada sede. Cada persona ve solo lo que le des.</p>
          </CardContent>
        </Card>
      ) : null}

      {/* R55 · Una fila por persona (maqueta, 70-ajustes.js): nombre, rol y sedes, y cuándo entró. «Activo» no se anuncia;
          la invitación y «Sin acceso», sí. El correo, dentro de la persona. */}
      <p className="text-sm text-muted-foreground">
        <b className="font-semibold text-foreground">{personas.length === 1 ? "1 persona" : `${personas.length} personas`}</b>
        {pendientes > 0 ? ` · ${pendientes === 1 ? "1 invitación pendiente" : `${pendientes} invitaciones pendientes`}` : null}
      </p>
      <ul aria-label="Personas" className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {personas.map((p) => {
          const anuncio = anuncioDeLaFila(p, hoyReal);
          return (
            <li key={p.id} data-persona={p.nombre} data-fila="">
              <Link href={`/accesos/${p.id}`} className="flex min-h-12 items-center gap-3 px-4 py-2.5 hover:bg-accent focus-visible:-outline-offset-2">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:flex-wrap md:items-center md:gap-x-4">
                  <span data-columna="persona" className="font-semibold md:w-80 md:shrink-0">
                    {p.nombre}
                    {p.esTu ? " (tú)" : ""}
                  </span>
                  <span data-columna="rol" className="text-sm text-muted-foreground md:min-w-0 md:flex-1">
                    {NOMBRE_ROL[p.rol]} · {p.sedes}
                  </span>
                  {anuncio.estado ? (
                    <span data-columna="estado">
                      <EstadoDePersona persona={p} />
                    </span>
                  ) : null}
                  <span data-columna="ingreso" className="text-sm text-muted-foreground md:w-48 md:shrink-0">
                    {anuncio.linea}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}

// La página en sí no espera datos: el contenido llega dentro de su propio límite de espera.
export default function Accesos({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto filas={6} />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
