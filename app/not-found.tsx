// #39: lo que no existe para quien no ha entrado (el proxy manda al ingreso todo lo demás: esto se ve bajo /ingreso
// o /entrar). El mismo texto que dentro de la plataforma, sin el nombre de la dueña, con «Entrar».
import { NoEncontrada } from "@/components/no-encontrada";

export default function NoEncontradaSinSesion() {
  return (
    <main id="contenido" className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4 px-4 py-12">
      <NoEncontrada destino={{ entrar: "/ingreso" }} />
    </main>
  );
}
