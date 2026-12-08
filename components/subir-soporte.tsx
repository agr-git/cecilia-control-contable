"use client";
// R5 · «Subir un recibo o una cuenta de cobro» desde Mi sede, pensado para el teléfono. «Tomar foto» abre la cámara
// trasera (input con capture="environment": sirve en iPhone y Android sin permisos aparte) y «Elegir archivo», la
// galería o un PDF. Un recibo largo admite hasta tres fotos. Cada foto se reduce aquí, en el navegador (canvas, lado
// mayor 2000 px, JPEG), antes de subir. Si el navegador no puede reducirla, sale como la tomó la cámara.
// Los cinco datos son opcionales: lo que la persona no sepa lo completa el contador (o lo prellena la foto, si el
// modelo está encendido, siempre como «Sugerido»).
import { useId, useRef, useState } from "react";
import { Camera, FileUp, Send } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

const LADO_MAYOR = 2000;
const CALIDAD = 0.82;
const MAXIMO_DE_FOTOS = 3;

export async function reducir(archivo: File): Promise<File> {
  if (!archivo.type.startsWith("image/")) return archivo;
  try {
    const imagen = await createImageBitmap(archivo);
    const escala = Math.min(1, LADO_MAYOR / Math.max(imagen.width, imagen.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(imagen.width * escala);
    lienzo.height = Math.round(imagen.height * escala);
    const contexto = lienzo.getContext("2d");
    if (!contexto) return archivo;
    contexto.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
    const blob = await new Promise<Blob | null>((resolver) => lienzo.toBlob(resolver, "image/jpeg", CALIDAD));
    if (!blob) return archivo;
    return new File([blob], archivo.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return archivo;
  }
}

export function SubirSoporte({ sede, hoy, proveedores, accion }: { sede: string; hoy: string; proveedores: { codigo: string; nombre: string }[]; accion: (formulario: FormData) => Promise<void> }) {
  const id = useId();
  const destino = useRef<HTMLInputElement>(null);
  const [fotos, setFotos] = useState<File[]>([]);
  const [reduciendo, setReduciendo] = useState(false);
  const [aviso, setAviso] = useState("");
  const [otro, setOtro] = useState(false);

  async function agregar(lista: FileList | null) {
    if (!lista || lista.length === 0) return;
    setReduciendo(true);
    const nuevas = await Promise.all([...lista].map(reducir));
    const todas = [...fotos, ...nuevas].slice(0, MAXIMO_DE_FOTOS);
    setFotos(todas);
    setReduciendo(false);
    setAviso(fotos.length + nuevas.length > MAXIMO_DE_FOTOS ? "Un soporte lleva hasta tres fotos: se quedaron las tres primeras." : "");
    try {
      const transferencia = new DataTransfer();
      for (const f of todas) transferencia.items.add(f);
      if (destino.current) destino.current.files = transferencia.files;
    } catch {
      setAviso("Este navegador no deja juntar varias fotos: se envía la última que tomaste.");
      if (destino.current && lista) destino.current.files = lista;
    }
  }

  const listas = fotos.length;
  return (
    <form action={accion} className="flex flex-col gap-4">
      <input type="hidden" name="sede" value={sede} />
      <input type="hidden" name="volver" value="/mi-sede" />
      <input ref={destino} type="file" name="foto" multiple accept="image/*,application/pdf" className="sr-only" tabIndex={-1} aria-hidden="true" />

      <div className="flex gap-2">
        <label className={cn(buttonVariants({ variant: listas === 0 ? "default" : "outline", size: "lg" }), "h-14 min-w-0 flex-1 cursor-pointer gap-2 text-base md:h-11")}>
          <Camera aria-hidden="true" className="size-5" />
          Tomar foto
          <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => void agregar(e.currentTarget.files)} />
        </label>
        <label className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-14 min-w-0 flex-1 cursor-pointer gap-2 text-base md:h-11")}>
          <FileUp aria-hidden="true" className="size-5" />
          Elegir archivo
          <input type="file" accept="image/*,application/pdf" multiple className="sr-only" onChange={(e) => void agregar(e.currentTarget.files)} />
        </label>
      </div>
      <p className="text-sm" aria-live="polite">
        {reduciendo ? "Preparando la foto…" : listas === 0 ? "Hasta tres fotos si el recibo es largo, o un PDF." : `${listas === 1 ? "1 foto lista" : `${listas} fotos listas`}${listas < MAXIMO_DE_FOTOS ? ". Si el recibo es largo, toma otra." : "."}`}
        {aviso ? <span className="block text-muted-foreground">{aviso}</span> : null}
      </p>

      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-proveedor`}>Proveedor</Label>
        <NativeSelect id={`${id}-proveedor`} name="proveedor" defaultValue="" onChange={(e) => setOtro(e.currentTarget.value === "nuevo")} className="h-12 md:h-9">
          <NativeSelectOption value="">No sé / lo completa el contador</NativeSelectOption>
          {proveedores.map((p) => (
            <NativeSelectOption key={p.codigo} value={`${p.codigo}|${p.nombre}`}>
              {p.nombre}
            </NativeSelectOption>
          ))}
          <NativeSelectOption value="nuevo">Otro: escribir nombre e identificación</NativeSelectOption>
        </NativeSelect>
      </div>
      {otro ? (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-nombre`}>Nombre del proveedor</Label>
            <Input id={`${id}-nombre`} name="proveedor_nombre" maxLength={120} autoComplete="off" className="h-12 md:h-9" />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-nit`}>NIT o cédula</Label>
            <Input id={`${id}-nit`} name="proveedor_identificacion" inputMode="numeric" maxLength={20} autoComplete="off" className="h-12 md:h-9" />
          </div>
        </div>
      ) : null}
      <div className="flex gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Label htmlFor={`${id}-fecha`}>Fecha</Label>
          <Input id={`${id}-fecha`} name="fecha" type="date" max={hoy} defaultValue={hoy} className="h-12 md:h-9" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Label htmlFor={`${id}-valor`}>Valor en pesos</Label>
          <Input id={`${id}-valor`} name="valor" inputMode="numeric" placeholder="23.800" pattern="[0-9.$ ]*(,[0-9]{1,2})?" autoComplete="off" className="h-12 md:h-9" />
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-concepto`}>Qué se compró</Label>
        <Input id={`${id}-concepto`} name="concepto" maxLength={200} autoComplete="off" placeholder="Por ejemplo: hielo para el bar" className="h-12 md:h-9" />
      </div>
      <label className="flex min-h-12 items-center gap-3 text-sm md:min-h-6">
        <input type="checkbox" name="caja_menor" value="si" className="size-5 accent-primary" />
        Se pagó con la caja menor de la sede
      </label>
      <button type="submit" disabled={listas === 0 || reduciendo} className={cn(buttonVariants({ variant: "default", size: "lg" }), "h-14 w-full gap-2 text-base md:h-12")}>
        <Send aria-hidden="true" className="size-5" />
        Enviar el soporte
      </button>
      <p className="text-center text-xs text-muted-foreground">Si no sabes un dato, déjalo vacío: lo completa el contador.</p>
    </form>
  );
}
