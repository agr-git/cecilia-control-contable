"use client";

import { useRef, useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

// R36 · «Copiar el pedido»: deja en el portapapeles el texto del pedido a un proveedor, listo para pegar en WhatsApp.
// La plataforma no envía nada. Sin portapapeles (sin HTTPS, por ejemplo), muestra el texto seleccionado y lo dice.
export function CopiarPedido({ texto, proveedor, principal = false }: { texto: string; proveedor: string; principal?: boolean }) {
  const campo = useRef<HTMLTextAreaElement>(null);
  const [dicho, setDicho] = useState("");
  const [visible, setVisible] = useState(false);
  // El aviso se vacía antes de cada intento: copiar dos veces lo vuelve a anunciar.
  const decir = (mensaje: string): void => {
    setDicho("");
    requestAnimationFrame(() => setDicho(mensaje));
  };
  const copiar = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(texto);
      decir("Pedido copiado. Pégalo en WhatsApp.");
    } catch {
      setVisible(true);
      decir("Selecciona el texto y cópialo.");
      requestAnimationFrame(() => {
        const t = campo.current;
        t?.focus();
        t?.setSelectionRange(0, t.value.length);
      });
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant={principal ? "default" : "outline"} onClick={() => void copiar()} className="min-h-11 gap-2 md:min-h-9">
          <Copy aria-hidden="true" />
          Copiar el pedido<span className="sr-only"> para {proveedor}</span>
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {dicho}
        </p>
      </div>
      {visible ? (
        <textarea ref={campo} readOnly value={texto} aria-label={`Pedido para ${proveedor}`} rows={Math.min(8, texto.split("\n").length)} className="w-full rounded-md border border-input bg-background p-2 font-mono text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm" onFocus={(e) => e.currentTarget.select()} />
      ) : null}
    </div>
  );
}
