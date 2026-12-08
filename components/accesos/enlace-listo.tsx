"use client";

import { useRef, useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// R15 · El enlace para entrar, una sola vez (DR-10): de solo lectura, con «Copiar el enlace». Si el portapapeles no está
// (sin HTTPS, por ejemplo), lo selecciona y lo dice. No se guarda en ningún lado: al recargar, ya no está.
export function EnlaceListo({ enlace, id = "enlace-para-entrar", enfocar = false }: { enlace: string; id?: string; enfocar?: boolean }) {
  const campo = useRef<HTMLInputElement>(null);
  const [dicho, setDicho] = useState("");
  const copiar = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(enlace);
      setDicho("Enlace copiado. Pégalo en WhatsApp.");
    } catch {
      campo.current?.select();
      setDicho("Selecciona el enlace y cópialo.");
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Label htmlFor={id}>Enlace para entrar</Label>
        <Input ref={campo} id={id} readOnly autoFocus={enfocar} value={enlace} spellCheck={false} className="font-mono text-sm" onFocus={(e) => e.currentTarget.select()} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => void copiar()} className="gap-2">
          <Copy aria-hidden="true" />
          Copiar el enlace
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {dicho}
        </p>
      </div>
    </div>
  );
}
