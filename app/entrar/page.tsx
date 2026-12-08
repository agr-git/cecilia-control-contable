// R14 · Aceptar la invitación y crear la contraseña nueva (DR-10, DR-13; maqueta «Ingresar»: invitación y enlace
// vencido). El enlace va en el fragmento (/entrar#…): el navegador no lo manda al servidor al pedir la página, y no
// queda en ningún registro. La pantalla lo lee y lo envía en el cuerpo de la acción.
import { AceptarEnlace } from "@/components/ingreso/aceptar-enlace";
import { Identidad } from "@/components/ingreso/identidad";

export const metadata = { title: "Entrar", referrer: "no-referrer" as const };

export default function Entrar() {
  return (
    <div className="grid min-h-dvh flex-1 grid-rows-[auto_1fr] md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:grid-rows-1">
      <Identidad conLema={false} />
      <main id="contenido" className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-4 py-8">
        <AceptarEnlace />
      </main>
    </div>
  );
}
