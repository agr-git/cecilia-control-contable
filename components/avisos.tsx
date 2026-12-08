import { CircleCheck, CircleX } from "lucide-react";
import { Anuncio } from "@/components/anuncio";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export type Parametros = Promise<Record<string, string | string[] | undefined>>;

export const textoDe = (valor: string | string[] | undefined, tope = 600): string => (typeof valor === "string" ? valor.slice(0, tope) : "");

// El resultado de la última acción, que llega en la dirección: lo que se hizo y lo que no se pudo. Con color,
// icono y texto; el lector de pantalla lo oye por la región cortés, que se llena después de montar.
export function Avisos({ aviso, error }: { aviso: string; error: string }) {
  if (!aviso && !error) return null;
  return (
    <div className="flex flex-col gap-2">
      {aviso ? (
        <Alert variant="bien" className="aparece">
          <CircleCheck aria-hidden="true" />
          <AlertTitle>Listo</AlertTitle>
          <AlertDescription>{aviso}</AlertDescription>
        </Alert>
      ) : null}
      {error ? (
        <Alert variant="destructive" className="aparece">
          <CircleX aria-hidden="true" />
          <AlertTitle>Ojo</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <Anuncio texto={[aviso ? `Listo. ${aviso}` : "", error ? `Ojo. ${error}` : ""].filter(Boolean).join(" ")} />
    </div>
  );
}
