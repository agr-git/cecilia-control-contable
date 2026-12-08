// #39: lo que no se encontró o no se puede ver, hermana de components/sin-permiso.tsx. La seguridad por fila no deja
// distinguir «no existe» de «no tienes acceso»: el texto cubre los dos y no dice cuál es, ni muestra nada de lo pedido.
// Dentro del marco lleva a Inicio y dice a quién pedirla; sin sesión (app/not-found.tsx), lleva a «Entrar».
import Link from "next/link";
import { SearchX } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { NO_ENCONTRADA, pideselaA } from "@/nucleo/no-encontrada";

type Destino = { inicio: string; pedirA: string | null; esLaDuena: boolean } | { entrar: string };

export function NoEncontrada({ destino }: { destino: Destino }) {
  const dentro = "inicio" in destino;
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">{NO_ENCONTRADA.titulo}</h1>
      <Alert>
        <SearchX aria-hidden="true" />
        <AlertTitle>{NO_ENCONTRADA.texto}</AlertTitle>
        {dentro ? <AlertDescription>{destino.esLaDuena ? NO_ENCONTRADA.menu : `${pideselaA(destino.pedirA)} ${NO_ENCONTRADA.menu}`}</AlertDescription> : null}
      </Alert>
      <div>
        <Link href={dentro ? destino.inicio : destino.entrar} className={buttonVariants({ variant: "outline" })}>
          {dentro ? NO_ENCONTRADA.inicio : NO_ENCONTRADA.entrar}
        </Link>
      </div>
    </>
  );
}
