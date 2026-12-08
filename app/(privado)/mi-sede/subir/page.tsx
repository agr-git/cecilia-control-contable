import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Camera, ChevronLeft, CircleCheck, CornerUpLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { Deshacer } from "@/components/deshacer";
import { Esqueleto } from "@/components/esqueleto";
import { Estado } from "@/components/estado";
import { SinPermiso } from "@/components/sin-permiso";
import { SubirEnTresPasos } from "@/components/subir-en-tres-pasos";
import { quienAtiende } from "@/lib/mi-sede";
import { sesionDePantalla } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { msHasta } from "@/nucleo/deshacer";
import { MOTIVOS_DE_DEVOLUCION } from "@/nucleo/traspasos";
import { hoy } from "@/nucleo/tiempo";
import { porQueYaNoSeRetiraElSoporte, retirarSoporteReciente, subirSoporte } from "../../_ciclo/soportes";
import { completarLoQueSubi, mandarOtraVez } from "../acciones";

export const metadata: Metadata = { title: "Subir un soporte" };

const ES_UUID = /^[0-9a-f-]{36}$/i;
// Centavos → «45.000» (o «45.000,50»), como lo escribiría la persona.
const pesosSinSigno = (centavos: string): string => {
  const c = BigInt(/^\d+$/.test(centavos) ? centavos : "0");
  const enteros = (c / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const resto = c % 100n;
  return resto === 0n ? enteros : `${enteros},${resto.toString().padStart(2, "0")}`;
};
const sinRol = (nombre: string): string => nombre.replace(/\s*\([^)]*\)\s*$/, "");
const primerNombre = (nombre: string): string => sinRol(nombre).split(/\s+/)[0] ?? nombre;

const AMi = () => (
  <Link href="/mi-sede" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11 self-start gap-1 px-2 md:min-h-9")}>
    <ChevronLeft aria-hidden="true" className="size-4" />
    Mi sede
  </Link>
);

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/mi-sede/subir");
  const sedeId = pantalla.perfil.sede_id;
  if (!pantalla.permitida || !sedeId) return <SinPermiso titulo="Subir un soporte" duena={pantalla.duena} />;
  const { cliente } = pantalla;
  const parametros = await searchParams;
  const aux = await quienAtiende(cliente, "auxiliar");
  const auxiliar = aux ? sinRol(aux) : "la auxiliar contable";
  const corto = aux ? primerNombre(aux) : "la auxiliar";
  const aviso = textoDe(parametros.aviso);
  const error = textoDe(parametros.error);

  // Recién enviado: «Listo. Lo recibió Natalia», con «Deshacer» mientras corre su ventana (decisión 0004).
  const soporte = textoDe(parametros.soporte);
  if (ES_UUID.test(soporte) && aviso !== "") {
    const restanteMs = msHasta(textoDe(parametros.hasta));
    return (
      <>
        <section aria-labelledby="listo" className="aparece flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-(--shadow-foco)">
          <h1 id="listo" tabIndex={-1} className="flex items-start gap-2 text-xl font-bold tracking-tight">
            <CircleCheck aria-hidden="true" className="mt-1 size-5 shrink-0 text-success-foreground" />
            Listo. Lo recibió {auxiliar}{aux ? ", la auxiliar contable" : ""}.
          </h1>
          <p className="text-sm">Ahora dice «Por revisar». Si le falta algo, te lo devuelve y te aparece arriba en Mi sede, con lo que tienes que hacer.</p>
          <Estado tipo="revisar" className="self-start">Por revisar</Estado>
          {restanteMs > 0 ? (
            <Deshacer sinMarco texto={`Listo. Lo recibió ${auxiliar}.`} accion={retirarSoporteReciente} campos={{ soporte, volver: "/mi-sede/subir" }} etiqueta="Deshacer el soporte que subiste" restanteMs={restanteMs} vencido="Ya no se puede deshacer: pasaron los 5 segundos. Si no era ese recibo, avísale a la auxiliar." focoAlVencer="listo" consultar={porQueYaNoSeRetiraElSoporte.bind(null, soporte)} />
          ) : null}
        </section>
        <div className="flex flex-wrap gap-2">
          <Link href="/mi-sede/subir" className={cn(buttonVariants({ variant: "default", size: "lg" }), "h-12 flex-auto basis-32")} data-primario="">
            Subir otro
          </Link>
          <Link href="/mi-sede" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 flex-auto basis-32")}>
            Volver a Mi sede
          </Link>
        </div>
      </>
    );
  }

  // Lo devuelto: el motivo, qué hacer, el dato que falta y «Mandárselo otra vez».
  const devuelto = textoDe(parametros.devuelto);
  if (ES_UUID.test(devuelto)) {
    const [{ data: s }, { data: t }] = await Promise.all([
      cliente.from("soportes").select("id, datos").eq("id", devuelto).maybeSingle(),
      cliente.from("traspasos").select("de_perfil, motivo, nota").eq("objeto", "soporte").eq("objeto_id", devuelto).eq("estado", "abierto").maybeSingle(),
    ]);
    if (!s || !t) {
      return (
        <>
          <AMi />
          <h1 className="text-2xl font-bold tracking-tight">Ese recibo ya no está devuelto</h1>
          <p className="text-sm">Puede que ya lo hayas mandado otra vez o que la auxiliar lo haya resuelto. Lo ves en «Lo que mandaste hace poco».</p>
        </>
      );
    }
    const { data: deNombre } = await cliente.rpc("nombre_en_la_empresa", { p_perfil: t.de_perfil });
    const quien = typeof deNombre === "string" ? sinRol(deNombre) : auxiliar;
    const motivo = MOTIVOS_DE_DEVOLUCION.find((m) => m.clave === t.motivo);
    const nota = String(t.nota ?? "").trim();
    const datos = (s.datos ?? {}) as { proveedor_nombre?: string; valor?: string; concepto?: string };
    return (
      <>
        <AMi />
        <h1 className="text-2xl font-bold tracking-tight">Completar el recibo{datos.concepto ? `: ${datos.concepto}` : ""}</h1>
        <div className="flex items-start gap-3 rounded-xl border border-warning-border bg-card p-4">
          <CornerUpLeft aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-warning-foreground" />
          <div className="flex min-w-0 flex-col gap-1 text-sm">
            <p className="font-semibold break-words">{quien} te lo devolvió: «{motivo?.texto ?? "Sin motivo"}».</p>
            <p className="break-words">{nota || motivo?.pide}</p>
          </div>
        </div>
        <Avisos aviso="" error={error} />
        <form action={mandarOtraVez} className="flex flex-col gap-4">
          <input type="hidden" name="soporte" value={devuelto} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="a-quien">A quién (opcional)</Label>
            <Input id="a-quien" name="proveedor_nombre" maxLength={120} autoComplete="off" defaultValue={datos.proveedor_nombre ?? ""} className="h-12 text-base md:h-10" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cuanto">Cuánto (opcional)</Label>
            <Input id="cuanto" name="valor" inputMode="decimal" autoComplete="off" aria-describedby="cuanto-ayuda" defaultValue={datos.valor ? pesosSinSigno(datos.valor) : ""} className="h-12 text-base md:h-10" />
            <p id="cuanto-ayuda" className="text-sm text-muted-foreground">Escríbelo como quieras: 45000, 45.000 o $ 45.000.</p>
          </div>
          <BotonDeEnvio enEspera="Mandando…" size="lg" className="h-auto min-h-12 whitespace-normal py-2 text-base" data-primario="">
            Mandárselo otra vez a {primerNombre(quien)}
          </BotonDeEnvio>
        </form>
        {/* [S] Completar no cambia la foto del recibo: una foto nueva va como un recibo nuevo, y la auxiliar descarta el anterior. */}
        <div className="flex flex-col gap-1 text-sm">
          <p className="text-muted-foreground">¿La foto no se lee? Súbela otra vez como un recibo nuevo; dile a {primerNombre(quien)} que descarte este.</p>
          <Link href="/mi-sede/subir" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 self-start gap-2")}>
            <Camera aria-hidden="true" className="size-5" />
            Tomar otra foto
          </Link>
        </div>
      </>
    );
  }

  // R17 (hueco 2; la maqueta de Brayan): completar a quién y cuánto de un soporte que subió sin esos datos.
  const completar = textoDe(parametros.completar);
  if (ES_UUID.test(completar)) {
    const { data: s } = await cliente.from("soportes").select("id, datos, estado, cargado_por, cargado_en").eq("id", completar).maybeSingle();
    if (!s || s.estado !== "por_completar" || s.cargado_por !== pantalla.perfil.id) {
      return (
        <>
          <AMi />
          <h1 className="text-2xl font-bold tracking-tight">Ese soporte ya no está por completar</h1>
          <p className="text-sm">Puede que ya lo hayas completado o que {corto} lo haya hecho. Lo ves en «Lo que mandaste hace poco».</p>
        </>
      );
    }
    const datos = (s.datos ?? {}) as { proveedor_nombre?: string; valor?: string; concepto?: string };
    return (
      <>
        <AMi />
        <h1 className="text-2xl font-bold tracking-tight">Completar el soporte{datos.concepto ? `: ${datos.concepto}` : ""}</h1>
        <p className="text-sm">Lo subiste sin a quién le pagaste ni cuánto. Si lo sabes, escríbelo: {corto} lo revisa más rápido. Si no, {corto} lo completa.</p>
        <Avisos aviso="" error={error} />
        <form action={completarLoQueSubi} className="flex flex-col gap-4">
          <input type="hidden" name="soporte" value={completar} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="a-quien">A quién le pagaste (opcional)</Label>
            <Input id="a-quien" name="proveedor_nombre" maxLength={120} autoComplete="off" defaultValue={datos.proveedor_nombre ?? ""} className="h-12 text-base md:h-10" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cuanto">Cuánto (opcional)</Label>
            <Input id="cuanto" name="valor" inputMode="decimal" autoComplete="off" aria-describedby="cuanto-ayuda" defaultValue={datos.valor ? pesosSinSigno(datos.valor) : ""} className="h-12 text-base md:h-10" />
            <p id="cuanto-ayuda" className="text-sm text-muted-foreground">Escríbelo como quieras: 45000, 45.000 o $ 45.000.</p>
          </div>
          <BotonDeEnvio enEspera="Guardando…" size="lg" className="h-auto min-h-12 whitespace-normal py-2 text-base" data-primario="">
            Guardar y mandárselo a {primerNombre(corto)}
          </BotonDeEnvio>
        </form>
      </>
    );
  }

  return (
    <>
      <AMi />
      <Avisos aviso={aviso} error={error} />
      <SubirEnTresPasos key={error || "subir"} sede={sedeId} hoy={hoy()} auxiliar={corto.charAt(0).toUpperCase() + corto.slice(1)} accion={subirSoporte} />
    </>
  );
}

export default function Subir({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Subir un soporte" />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
