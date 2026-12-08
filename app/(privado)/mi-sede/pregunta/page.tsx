import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, CircleCheck } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { Esqueleto } from "@/components/esqueleto";
import { SinPermiso } from "@/components/sin-permiso";
import { comentariosDe, LARGO_MAXIMO_DE_COMENTARIO } from "@/lib/comentarios";
import { proveedorDe } from "@/lib/recibos";
import { sesionDePantalla } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { fechaHoraLarga } from "@/nucleo/calendario";
import { pesos } from "@/nucleo/palabras";
import { responderPregunta } from "../acciones";

export const metadata: Metadata = { title: "Pregunta" };

const ES_UUID = /^[0-9a-f-]{36}$/i;
const sinRol = (nombre: string): string => nombre.replace(/\s*\([^)]*\)\s*$/, "");
const primerNombre = (nombre: string): string => sinRol(nombre).split(/\s+/)[0] ?? nombre;

// R17 (DR-18, N6): una pregunta en un documento llega a Mi sede y se responde aquí, en el mismo documento.
async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/mi-sede/pregunta");
  if (!pantalla.permitida) return <SinPermiso titulo="Pregunta" duena={pantalla.duena} />;
  const { cliente, perfil } = pantalla;
  const parametros = await searchParams;
  const documento = textoDe(parametros.documento);
  const comentario = textoDe(parametros.comentario);
  const volver = (
    <Link href="/mi-sede" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11 self-start gap-1 px-2 md:min-h-9")}>
      <ChevronLeft aria-hidden="true" className="size-4" />
      Mi sede
    </Link>
  );
  const [hilo, { data: doc }] = ES_UUID.test(documento)
    ? await Promise.all([comentariosDe(cliente, documento), cliente.from("documentos").select("tercero, total_centavos, explicacion").eq("id", documento).maybeSingle()])
    : [[], { data: null }];
  const pregunta = hilo.find((c) => c.id === comentario);
  if (!doc || !pregunta) {
    return (
      <>
        {volver}
        <h1 className="text-2xl font-bold tracking-tight">No se encontró esa pregunta</h1>
        <p className="text-sm">Puede que sea de un documento que no ves. Lo que te preguntan está en Mi sede, en «Te falta hoy».</p>
      </>
    );
  }
  const de = primerNombre(pregunta.autor);
  const nombreDoc = `${proveedorDe(doc.explicacion, doc.tercero)} · ${pesos(String(doc.total_centavos ?? "0"))}`;
  const aviso = textoDe(parametros.aviso);
  const respondida = textoDe(parametros.respondida) === "1" && aviso !== "";
  // Lo que se dijo desde la pregunta en adelante: la pregunta y las respuestas.
  const desde = hilo.findIndex((c) => c.id === comentario);
  const conversacion = hilo.slice(Math.max(0, desde));

  return (
    <>
      {volver}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{de} te hizo una pregunta</h1>
        <p className="text-sm text-muted-foreground break-words">{nombreDoc} · {fechaHoraLarga(pregunta.creado_en)}</p>
      </div>
      <ul aria-label="La conversación" className="flex flex-col gap-2">
        {conversacion.map((c) => {
          const mio = c.autor_id === perfil.id;
          return (
            <li key={c.id} className={cn("flex flex-col gap-1 rounded-xl border p-3 text-sm", mio ? "ml-6 border-border bg-muted" : "mr-6 border-border bg-card")}>
              <span className="font-semibold">{mio ? "Tú" : sinRol(c.autor)}</span>
              <span className="break-words whitespace-pre-line">{c.texto}</span>
            </li>
          );
        })}
      </ul>
      {respondida ? (
        <div role="status" className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 text-sm">
          <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success-foreground" />
          <div className="flex flex-col gap-1">
            <p className="font-semibold">{aviso}</p>
            <p>Le aparece en el documento. Si necesita algo más, te vuelve a preguntar aquí.</p>
            <Link href="/mi-sede" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-2 h-12 self-start")}>
              Volver a Mi sede
            </Link>
          </div>
        </div>
      ) : (
        <>
          <Avisos aviso="" error={textoDe(parametros.error)} />
          <form action={responderPregunta} className="flex flex-col gap-3">
            <input type="hidden" name="documento" value={documento} />
            <input type="hidden" name="comentario" value={comentario} />
            <input type="hidden" name="de" value={de} />
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="respuesta">Tu respuesta</Label>
              <textarea id="respuesta" name="texto" rows={3} required autoComplete="off" maxLength={LARGO_MAXIMO_DE_COMENTARIO} className="min-h-24 w-full rounded-lg border border-input bg-background px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-ring" />
            </div>
            <BotonDeEnvio enEspera="Mandando…" size="lg" className="h-12 text-base" data-primario="">
              Responder
            </BotonDeEnvio>
          </form>
        </>
      )}
    </>
  );
}

export default function Pregunta({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Pregunta" />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
