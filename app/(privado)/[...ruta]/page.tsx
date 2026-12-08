// #39: una dirección que no existe, con sesión, cae aquí y no en app/not-found.tsx: así se ve dentro del marco, con
// el menú (app/(privado)/not-found.tsx). Las rutas que sí existen mandan sobre esta, que solo llama notFound().
import { notFound } from "next/navigation";

export default function NoExiste(): never {
  notFound();
}
