// #39: sin esta ruta, /ingreso/<algo que no existe> lo tomaría app/(privado)/[...ruta], que pide sesión. Aquí se ve
// app/not-found.tsx, la de quien no ha entrado, con «Entrar».
import { notFound } from "next/navigation";

export default function NoExiste(): never {
  notFound();
}
