"use client";

// La contraseña con «Mostrar» (DR-10). El botón no envía el formulario y dice qué hace al lector de pantalla.
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function CampoContrasena({
  nombre,
  etiqueta,
  autocompletar,
  ayuda,
  invalido = false,
  minimo,
  describe,
}: {
  nombre: string;
  etiqueta: string;
  autocompletar: "current-password" | "new-password";
  ayuda?: string;
  invalido?: boolean;
  minimo?: number;
  // El id del aviso de error, para que el lector de pantalla lo lea con el campo.
  describe?: string;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{etiqueta}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          name={nombre}
          type={visible ? "text" : "password"}
          autoComplete={autocompletar}
          autoCapitalize="none"
          spellCheck={false}
          required
          minLength={minimo}
          maxLength={autocompletar === "new-password" ? 72 : undefined}
          aria-invalid={invalido || undefined}
          aria-describedby={[describe, ayuda ? `${id}-ayuda` : null].filter(Boolean).join(" ") || undefined}
          className="h-11 flex-1"
        />
        <Button type="button" variant="outline" className="h-11 min-w-24" aria-controls={id} aria-pressed={visible} onClick={() => setVisible((v) => !v)}>
          Mostrar<span className="sr-only"> la contraseña</span>
        </Button>
      </div>
      {ayuda ? (
        <p id={`${id}-ayuda`} className="text-sm text-muted-foreground">
          {ayuda}
        </p>
      ) : null}
    </div>
  );
}
