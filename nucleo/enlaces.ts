// R11 · N2 y N3: el estado de una persona en «Personas y accesos» y su último ingreso en palabras (DR-10, DR-13,
// D85; arquitectura-de-datos.md, sección 3). Reglas puras: el reloj llega como argumento.
import { diasEntre, fechaLarga } from "./calendario";

// El enlace para entrar vence en 24 horas y sirve una vez (DR-10). La base lo hace cumplir con una restricción.
export const HORAS_DE_VIGENCIA = 24;

export interface EnlaceDePersona {
  tipo: "invitacion" | "contrasena";
  creadoEn: string;
  venceEn: string;
  usadoEn: string | null;
  eliminadoEn: string | null;
  reemplazadoPor: string | null;
}

export type EstadoDePersona =
  | { estado: "Activo" }
  | { estado: "Invitación pendiente"; venceEn: string }
  | { estado: "Invitación vencida"; vencioEn: string }
  | { estado: "Sin acceso" };

export function enlaceVivo(e: EnlaceDePersona, ahora: string): boolean {
  return e.usadoEn === null && e.eliminadoEn === null && e.reemplazadoPor === null && Date.parse(e.venceEn) > Date.parse(ahora);
}

// La invitación sin usar manda sobre «Activo»: la persona todavía no ha entrado nunca. Una invitación eliminada deja
// a la persona sin acceso (la base desactiva su perfil).
export function estadoDePersona(p: { activo: boolean; enlaces: readonly EnlaceDePersona[] }, ahora: string): EstadoDePersona {
  const invitaciones = p.enlaces
    .filter((e) => e.tipo === "invitacion" && e.reemplazadoPor === null && e.eliminadoEn === null)
    .sort((a, b) => Date.parse(b.creadoEn) - Date.parse(a.creadoEn));
  const ultima = invitaciones[0];
  if (p.activo && ultima && ultima.usadoEn === null) {
    return Date.parse(ultima.venceEn) > Date.parse(ahora) ? { estado: "Invitación pendiente", venceEn: ultima.venceEn } : { estado: "Invitación vencida", vencioEn: ultima.venceEn };
  }
  return p.activo ? { estado: "Activo" } : { estado: "Sin acceso" };
}

// La fecha del último ingreso, sin hora (D85): «Hoy», «Ayer», «9 de noviembre» o, de otro año, «31 de diciembre de 2025».
export function ultimoIngresoEnPalabras(fecha: string | null, hoy: string): string {
  if (fecha === null) return "Nunca ha ingresado";
  const dias = diasEntre(fecha, hoy);
  if (dias === 0) return "Hoy";
  if (dias === 1) return "Ayer";
  const larga = fechaLarga(fecha);
  return fecha.slice(0, 4) === hoy.slice(0, 4) ? larga.replace(/ de \d{4}$/, "") : larga;
}

// R15: el estado que da la base (personas_de_la_empresa) en la misma forma que estadoDePersona. Lo desconocido, «Sin acceso».
export function estadoDePersonaDeLaBase(estado: string, venceEn: string | null): EstadoDePersona {
  if (estado === "Activo") return { estado: "Activo" };
  if (estado === "Invitación pendiente" && venceEn) return { estado: "Invitación pendiente", venceEn };
  if (estado === "Invitación vencida" && venceEn) return { estado: "Invitación vencida", vencioEn: venceEn };
  return { estado: "Sin acceso" };
}
