// #39: lo que llama notFound() dentro de la plataforma (un documento que la persona no ve o que no existe, una sede,
// una persona, un módulo) y las direcciones que no existen ([...ruta]) se ven aquí, dentro del marco del layout.
import { NoEncontrada } from "@/components/no-encontrada";
import { nombreDeLaDuena, sesion } from "@/lib/sesion";
import { inicioDe } from "@/nucleo/permisos";

export default async function NoEncontradaEnLaPlataforma() {
  const { cliente, perfil } = await sesion();
  const esLaDuena = perfil.rol === "dueno";
  const pedirA = esLaDuena ? null : await nombreDeLaDuena(cliente).catch(() => null);
  return <NoEncontrada destino={{ inicio: inicioDe(perfil.rol), pedirA, esLaDuena }} />;
}
