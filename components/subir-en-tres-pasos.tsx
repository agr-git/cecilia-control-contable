"use client";
// R17 (DR-18; I-D5): subir un recibo o una factura en papel con una pregunta por pantalla. 1. la foto («Tomar la
// foto» abre la cámara trasera: capture="environment"); 2. «¿Qué es?», con «No sé»; 3. «¿A quién le pagaste y
// cuánto?», los dos opcionales: la auxiliar lo completa. Es un solo formulario: sin JavaScript se ven las tres partes
// juntas y se envía igual. La foto se reduce aquí, antes de subir (components/subir-soporte.tsx).
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, Check, ChevronLeft, ImageUp, Send } from "lucide-react";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { reducir } from "@/components/subir-soporte";
import { cn } from "@/lib/utils";

const OPCIONES = [
  { valor: "factura", titulo: "Factura en papel de un proveedor", ayuda: "Un proveedor que no da factura electrónica" },
  { valor: "si", titulo: "Recibo de caja menor", ayuda: "Un pago pequeño en efectivo: un domicilio, un repuesto" },
  { valor: "no_se", titulo: "No sé", ayuda: "" },
] as const;

const sinSuscripcion = (): (() => void) => () => undefined;

export function SubirEnTresPasos({ sede, hoy, auxiliar, accion }: { sede: string; hoy: string; auxiliar: string; accion: (formulario: FormData) => Promise<void> }) {
  // Falso en el servidor y al hidratar; verdadero después: sin JavaScript se ven las tres partes juntas.
  const montado = useSyncExternalStore(sinSuscripcion, () => true, () => false);
  const [paso, setPaso] = useState(1);
  const [preparando, setPreparando] = useState(false);
  const camara = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const titulo1 = useRef<HTMLHeadingElement>(null);
  const titulo2 = useRef<HTMLHeadingElement>(null);
  const movido = useRef(false);
  const titulo3 = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!montado) return;
    // Al volver al paso 1 con «Atrás», el foco va a su título; al abrir la pantalla, no se mueve.
    if (paso === 1 && !movido.current) return;
    movido.current = true;
    (paso === 1 ? titulo1 : paso === 2 ? titulo2 : titulo3).current?.focus();
  }, [paso, montado]);

  // La foto elegida se reduce y queda en su propio campo; el otro se vacía. Después, la pregunta siguiente.
  async function elegir(campo: HTMLInputElement | null, otro: HTMLInputElement | null) {
    const archivo = campo?.files?.[0];
    if (!campo || !archivo) return;
    setPreparando(true);
    try {
      const reducida = await reducir(archivo);
      const t = new DataTransfer();
      t.items.add(reducida);
      campo.files = t.files;
      if (otro) otro.value = "";
    } catch {
      // Si no se pudo reducir o no hay DataTransfer, se envía la foto como la tomó la cámara.
    } finally {
      setPreparando(false);
      setPaso(2);
    }
  }

  const ve = (n: number): boolean => !montado || paso === n;
  // Con JavaScript, la pregunta de cada pantalla es su título; sin él, las tres partes van juntas, como secciones.
  const encabezado = (n: number, texto: string, referencia?: React.Ref<HTMLHeadingElement>) =>
    montado ? (
      <h1 ref={referencia} tabIndex={-1} className="text-2xl font-bold tracking-tight">{texto}</h1>
    ) : (
      <h2 className="text-xl font-bold tracking-tight">{texto}<span className="sr-only"> (paso {n} de 3)</span></h2>
    );
  const primario = (n: number) => (montado && paso === n ? { "data-primario": "" } : {});
  // R61 · El avance, con los tres puntos de la maqueta; «Paso N de 3» lo lee el lector de pantalla.
  const avance = (n: number) => (
    <p className="flex items-center gap-1.5">
      {/* Sin JavaScript, el título ya dice «(paso N de 3)». */}
      {montado ? <span className="sr-only">Paso {n} de 3</span> : null}
      {[1, 2, 3].map((k) => (
        <span key={k} aria-hidden="true" className="contents">
          <span
            className={cn(
              "grid size-6 place-items-center rounded-full border text-xs font-bold tabular-nums",
              k === n ? "border-primary bg-primary text-primary-foreground" : k < n ? "border-success-border bg-success text-success-foreground" : "border-input text-muted-foreground",
            )}
          >
            {k < n ? <Check className="size-3.5" /> : k}
          </span>
          {k < 3 ? <span className="h-px w-5 bg-border" /> : null}
        </span>
      ))}
    </p>
  );

  return (
    <form action={accion} className="flex flex-col gap-6">
      <input type="hidden" name="sede" value={sede} />
      <input type="hidden" name="fecha" value={hoy} />
      <input type="hidden" name="proveedor" value="" />
      <input type="hidden" name="volver" value="/mi-sede/subir" />

      <section hidden={!ve(1)} className="flex flex-col gap-4">
        {avance(1)}
        {encabezado(1, "Tómale una foto al recibo", titulo1)}
        <p className="text-sm">Que se lean el nombre, la fecha y el valor.</p>
        <label className={cn(buttonVariants({ variant: "default", size: "lg" }), "h-auto min-h-14 w-full cursor-pointer gap-2 whitespace-normal py-3 text-center text-base has-focus-visible:ring-3 has-focus-visible:ring-ring/50 md:min-h-12")} {...primario(1)}>
          <Camera aria-hidden="true" className="size-5" />
          Tomar la foto
          <input ref={camara} name="foto" type="file" accept="image/*" capture="environment" className="sr-only" onChange={() => void elegir(camara.current, galeria.current)} />
        </label>
        <label className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-14 w-full cursor-pointer gap-2 whitespace-normal py-3 text-center text-base has-focus-visible:ring-3 has-focus-visible:ring-ring/50 md:min-h-12")}>
          <ImageUp aria-hidden="true" className="size-5" />
          Elegir una foto que ya tengo
          <input ref={galeria} name="foto" type="file" accept="image/*,application/pdf" className="sr-only" onChange={() => void elegir(galeria.current, camara.current)} />
        </label>
        <p className="text-sm" aria-live="polite">{preparando ? "Preparando la foto…" : ""}</p>
      </section>

      <section hidden={!ve(2)} className="flex flex-col gap-4">
        {avance(2)}
        <fieldset>
          {/* R61 · Qué es cada opción, en un «?» junto al título (la maqueta de la limpieza); a la vista, solo su nombre.
              El «?» no cabe dentro de <legend>: va flotando a su lado. */}
          <legend className="float-left mr-2 mb-3">{encabezado(2, "¿Qué es?", titulo2)}</legend>
          <AyudaAlTocar titulo="¿Qué es?" className="mt-1.5">
            <dl className="flex flex-col gap-2">
              {OPCIONES.map((o) => (
                <div key={o.valor}>
                  <dt className="font-medium">{o.titulo}</dt>
                  <dd className="text-muted-foreground">{o.valor === "no_se" ? `${auxiliar} lo decide` : o.ayuda}</dd>
                </div>
              ))}
            </dl>
          </AyudaAlTocar>
          <div className="clear-both flex flex-col gap-3">
            {OPCIONES.map((o, i) => (
              <label key={o.valor} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-border bg-card p-3 has-checked:border-primary has-focus-visible:outline-2 has-focus-visible:outline-ring">
                <input type="radio" name="caja_menor" value={o.valor} defaultChecked={i === OPCIONES.length - 1} className="size-5 accent-primary" />
                <span className="font-medium">{o.titulo}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {montado ? (
          <div className="flex gap-2">
            <button type="button" onClick={() => setPaso(1)} className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "h-12 gap-1")}>
              <ChevronLeft aria-hidden="true" className="size-4" />
              Atrás
            </button>
            <button type="button" onClick={() => setPaso(3)} className={cn(buttonVariants({ variant: "default", size: "lg" }), "h-12 flex-1 text-base")} {...primario(2)}>
              Seguir
            </button>
          </div>
        ) : null}
      </section>

      <section hidden={!ve(3)} className="flex flex-col gap-4">
        {avance(3)}
        <div className="flex items-center gap-2">
          {encabezado(3, "¿A quién le pagaste y cuánto?", titulo3)}
          <AyudaAlTocar titulo="A quién y cuánto">
            <p id="cuanto-ayuda">Escríbelo como quieras: 45000, 45.000 o $ 45.000. Si no lo sabes, déjalo vacío: {auxiliar} lo completa.</p>
          </AyudaAlTocar>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="a-quien">A quién (opcional)</Label>
          <Input id="a-quien" name="proveedor_nombre" maxLength={120} autoComplete="off" className="h-12 text-base md:h-10" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cuanto">Cuánto (opcional)</Label>
          <Input id="cuanto" name="valor" inputMode="decimal" autoComplete="off" aria-describedby="cuanto-ayuda" placeholder="$" className="h-12 text-base md:h-10" />
        </div>
        <div className="flex flex-wrap gap-2">
          {montado ? (
            <button type="button" onClick={() => setPaso(2)} className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "h-12 gap-1")}>
              <ChevronLeft aria-hidden="true" className="size-4" />
              Atrás
            </button>
          ) : null}
          <BotonDeEnvio enEspera="Enviando…" size="lg" className="h-12 flex-auto basis-44 gap-2 text-base" {...primario(3)}>
            <Send aria-hidden="true" className="size-5" />
            Enviar el soporte
          </BotonDeEnvio>
        </div>
      </section>
    </form>
  );
}
