// R20 (DR-19 a DR-21): los formularios de los traspasos entre personas. Sirven igual en el documento, en De las
// sedes y en la nómina; sin JavaScript se envían igual. Lo que va plegado se abre con su ancla (#devolver, #pasar),
// que es a donde llevan las teclas D y P de la bandeja.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ChevronDown } from "lucide-react";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { Deshacer } from "@/components/deshacer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { buttonVariants } from "@/components/ui/button";
import { atenderTraspaso, devolverALaAuxiliar, devolverALaSede, devolverNomina, deshacerTraspaso, pasarAlContador, preguntarALaSede } from "@/app/(privado)/_ciclo/acciones-traspasos";
import { LARGO_DE_NOTA, MOTIVOS_DE_DEVOLUCION } from "@/nucleo/traspasos";
import { msHasta, VENTANA_EN_LA_BASE_S } from "@/nucleo/deshacer";

type Objeto = "documento" | "soporte" | "recibo";
const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const primerNombre = (nombre: string): string => nombre.replace(/\s*\([^)]*\)\s*$/, "").trim();

// En pantalla, un motivo que no esté en la lista cae a «Otro motivo» (no tumba la página).
const motivoLegible = (clave: string): string => MOTIVOS_DE_DEVOLUCION.find((m) => m.clave === clave)?.texto ?? "Otro motivo";

// `de`: el nombre del caso, para que en una lista cada «Devolver…» se distinga con lector de pantalla.
function Plegado({ ancla, titulo, de, children }: { ancla: string; titulo: string; de?: string; children: React.ReactNode }) {
  return (
    <details id={ancla} className="group scroll-mt-20">
      <summary className={buttonVariants({ variant: "outline", className: "min-h-11 w-fit cursor-pointer list-none md:min-h-9 [&::-webkit-details-marker]:hidden" })}>
        <ChevronDown aria-hidden="true" className="motion-safe:transition-transform group-open:rotate-180" />
        {titulo}
        {de ? <span className="sr-only">: {de}</span> : null}
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

// «Devolver a la sede»: motivo de la lista, qué tiene que hacer (lo dice el motivo) y una nota opcional.
export function DevolverALaSede({ objeto, id, volver, aQuien, sufijo = "", de }: { objeto: Objeto; id: string; volver: string; aQuien: string; sufijo?: string; de?: string }) {
  const motivo = `motivo-devolver${sufijo}`;
  const nota = `nota-devolver${sufijo}`;
  return (
    <Plegado ancla={`devolver${sufijo}`} titulo="Devolver a la sede…" de={de}>
      <form action={devolverALaSede} className="flex max-w-prose flex-col gap-3">
        <input type="hidden" name="objeto" value={objeto} />
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="volver" value={volver} />
        <p className="text-sm text-muted-foreground">Vuelve a {primerNombre(aQuien) || "quien lo subió"}, arriba en su Mi sede, con el motivo y qué tiene que hacer. Tienes 5 segundos para deshacerlo.</p>
        <div className="flex flex-col gap-1">
          <Label htmlFor={motivo}>Motivo</Label>
          <NativeSelect id={motivo} name="motivo" required defaultValue="">
            <NativeSelectOption value="" disabled>
              Elige el motivo
            </NativeSelectOption>
            {MOTIVOS_DE_DEVOLUCION.map((m) => (
              <NativeSelectOption key={m.clave} value={m.clave}>
                {m.texto}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={nota}>Nota para la sede (opcional; obligatoria con «Otro motivo»)</Label>
          <Input id={nota} name="nota" maxLength={LARGO_DE_NOTA} autoComplete="off" placeholder="Por ejemplo: la foto quedó cortada abajo…" />
        </div>
        <BotonDeEnvio variant="outline" className="min-h-11 w-fit md:min-h-9" enEspera="Devolviendo…">
          Devolvérselo
        </BotonDeEnvio>
      </form>
    </Plegado>
  );
}

// «Pasar al contador»: con una nota obligatoria.
export function PasarAlContador({ objeto, id, volver, sufijo = "", de }: { objeto: Objeto; id: string; volver: string; sufijo?: string; de?: string }) {
  const nota = `nota-pasar${sufijo}`;
  return (
    <Plegado ancla={`pasar${sufijo}`} titulo="Pasar al contador…" de={de}>
      <form action={pasarAlContador} className="flex max-w-prose flex-col gap-3">
        <input type="hidden" name="objeto" value={objeto} />
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="volver" value={volver} />
        <div className="flex flex-col gap-1">
          <Label htmlFor={nota}>Nota para el contador</Label>
          <Input id={nota} name="nota" required minLength={3} maxLength={LARGO_DE_NOTA} autoComplete="off" placeholder="Por ejemplo: no sé si la nota crédito se pide o se deja así…" />
        </div>
        <BotonDeEnvio variant="outline" className="min-h-11 w-fit md:min-h-9" enEspera="Pasándolo…">
          Pasárselo al contador
        </BotonDeEnvio>
      </form>
    </Plegado>
  );
}

// El contador le devuelve a la auxiliar lo que ella le pasó, con una nota.
export function DevolverALaAuxiliar({ traspaso, volver, aQuien, sufijo = "" }: { traspaso: string; volver: string; aQuien: string; sufijo?: string }) {
  const nombre = primerNombre(aQuien).split(" ")[0] || "la auxiliar";
  const nota = `nota-devolver-auxiliar${sufijo}`;
  return (
    <Plegado ancla={`devolver-auxiliar${sufijo}`} titulo={`Devolvérselo a ${nombre}…`}>
      <form action={devolverALaAuxiliar} className="flex max-w-prose flex-col gap-3">
        <input type="hidden" name="traspaso" value={traspaso} />
        <input type="hidden" name="volver" value={volver} />
        <div className="flex flex-col gap-1">
          <Label htmlFor={nota}>Nota para {nombre}</Label>
          <Input id={nota} name="nota" required minLength={3} maxLength={LARGO_DE_NOTA} autoComplete="off" placeholder="Por ejemplo: apruébala así; la diferencia es del flete…" />
        </div>
        <BotonDeEnvio variant="outline" className="min-h-11 w-fit md:min-h-9" enEspera="Devolviendo…">
          Devolvérselo a {nombre}
        </BotonDeEnvio>
      </form>
    </Plegado>
  );
}

// La dueña le devuelve al contador la nómina validada, con su motivo (N8, D88).
export function DevolverNomina({ documento, volver, sufijo = "", de }: { documento: string; volver: string; sufijo?: string; de?: string }) {
  const motivo = `motivo-nomina${sufijo}`;
  return (
    <Plegado ancla={`devolver-nomina${sufijo}`} titulo="Devolverla al contador…" de={de}>
      <form action={devolverNomina} className="flex max-w-prose flex-col gap-3">
        <input type="hidden" name="documento" value={documento} />
        <input type="hidden" name="volver" value={volver} />
        <p className="text-sm text-muted-foreground">Queda sin validar y vuelve al contador con tu motivo. Cuando la valide otra vez, vuelve a ti.</p>
        <div className="flex flex-col gap-1">
          <Label htmlFor={motivo}>Motivo para el contador</Label>
          <Input id={motivo} name="motivo" required minLength={5} maxLength={LARGO_DE_NOTA} autoComplete="off" placeholder="Por ejemplo: falta la incapacidad de Andrés…" />
        </div>
        <BotonDeEnvio variant="outline" className="min-h-11 w-fit md:min-h-9" enEspera="Devolviendo…">
          Devolvérsela al contador
        </BotonDeEnvio>
      </form>
    </Plegado>
  );
}

// Una pregunta para quien lo subió en la sede, en el mismo documento (N6).
export function PreguntarALaSede({ documento, para, aQuien, volver }: { documento: string; para: string; aQuien: string; volver: string }) {
  return (
    <Plegado ancla="preguntar" titulo={`Preguntarle a ${primerNombre(aQuien) || "la sede"}…`}>
      <form action={preguntarALaSede} className="flex max-w-prose flex-col gap-3">
        <input type="hidden" name="documento" value={documento} />
        <input type="hidden" name="para" value={para} />
        <input type="hidden" name="volver" value={volver} />
        <div className="flex flex-col gap-1">
          <Label htmlFor="texto-pregunta">Tu pregunta</Label>
          <Input id="texto-pregunta" name="texto" required minLength={3} maxLength={2000} autoComplete="off" placeholder="Por ejemplo: ¿la factura incluía el domicilio?…" />
        </div>
        <BotonDeEnvio variant="outline" className="min-h-11 w-fit md:min-h-9" enEspera="Mandando…">
          Mandar la pregunta
        </BotonDeEnvio>
      </form>
    </Plegado>
  );
}

// Después de devolver o pasar: «Listo» con a quién y «Deshacer» de 5 s (traspaso_retirar). Lee el traspaso de
// `?devuelto=` o `?pasado=`: si ya no está abierto o no es de quien mira, no ofrece deshacer.
export async function AvisoDeTraspaso({ cliente, yo, id, volver }: { cliente: SupabaseClient; yo: string; id: string; volver: string }) {
  if (!ES_UUID.test(id)) return null;
  const { data: t } = await cliente.from("traspasos").select("id, tipo, de_perfil, para_perfil, para_rol, motivo, estado, creado_en").eq("id", id).maybeSingle();
  if (!t || String(t.de_perfil) !== yo) return null;
  // Lo pasado al contador va para el rol: se nombra a quien lo atiende (quien_atiende, 115).
  const { data: nombre } = t.para_perfil
    ? await cliente.rpc("nombre_en_la_empresa", { p_perfil: t.para_perfil })
    : await cliente.rpc("quien_atiende", { p_rol: String(t.para_rol) });
  const quien = typeof nombre === "string" && nombre ? primerNombre(nombre) : t.para_rol === "contador" ? "el contador" : t.para_rol === "auxiliar" ? "la auxiliar contable" : "la sede";
  const tipo = String(t.tipo);
  const texto =
    tipo === "devolver_a_la_sede"
      ? `Se lo devolviste a ${quien}: «${motivoLegible(String(t.motivo))}». Lo ve arriba en su Mi sede.`
      : tipo === "pasar_al_contador"
        ? `Se lo pasaste a ${quien}. Lo ve en «Te toca a ti»; tú lo ves en «Esperando a otros».`
        : `Se lo devolviste a ${quien} con tu nota. Lo tiene ${quien}.`;
  const creado = Date.parse(String(t.creado_en));
  const restanteMs = Number.isNaN(creado) ? -1 : msHasta(new Date(creado + VENTANA_EN_LA_BASE_S * 1000).toISOString());
  // Al volver atrás o recargar: si ya no está abierto, se dice qué pasó, no «Listo».
  if (String(t.estado) === "retirado") return <p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-sm">Lo deshiciste: no le llegó a {quien}.</p>;
  if (String(t.estado) === "resuelto") return <p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-sm">{quien.replace(/^./, (l) => l.toUpperCase())} ya lo atendió.</p>;
  if (restanteMs <= 0) {
    return (
      <div role="status" className="rounded-xl border border-success-border bg-success px-4 py-3 text-sm">
        <span className="font-medium text-success-foreground">Listo. </span>
        {texto}
      </div>
    );
  }
  return (
    <Deshacer
      texto={texto}
      accion={deshacerTraspaso}
      campos={{ traspaso: id, volver }}
      etiqueta={`Deshacer: ${tipo === "pasar_al_contador" ? "pasarlo" : "devolverlo"} a ${quien}`}
      restanteMs={restanteMs}
      vencido={`Ya no se puede deshacer: lo tiene ${quien}.`}
    />
  );
}

// La auxiliar da por atendido lo que el contador le devolvió (sirve también para un recibo en papel, que no tiene
// página de documento): sin esto, el traspaso quedaría abierto para siempre.
export function YaLoAtendi({ traspaso, volver, titulo }: { traspaso: string; volver: string; titulo: string }) {
  return (
    <form action={atenderTraspaso}>
      <input type="hidden" name="traspaso" value={traspaso} />
      <input type="hidden" name="volver" value={volver} />
      <BotonDeEnvio variant="outline" className="min-h-11 md:min-h-9" enEspera="Guardando…">
        Ya lo atendí<span className="sr-only">: {titulo}</span>
      </BotonDeEnvio>
    </form>
  );
}
