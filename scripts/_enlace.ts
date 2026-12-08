// D90 (Alejo, 24/11/2026): el enlace para entrar que genera soporte, para cualquier persona (también la dueña, a la
// que nadie de su empresa le puede copiar uno: DR-10, migración 112). Es `pnpm demo --enlace` generalizado.
// Soporte lo corre después de comprobar quién es la persona. El enlace se imprime una vez; la base guarda su huella.
// Sin autor (creado_por nulo): no lo copió la dueña, así que no da el aviso de D92.
import { nuevoEnlace } from "../nucleo/ingreso";
import { ErrorDeConfiguracion } from "./_arranque";
import type { Base, Transaccion } from "./_base";

const USO = "Uso: ENTORNO=pruebas pnpm enlace <correo> [dirección]";
const POR_OMISION = "http://localhost:3001";

export function leerPedidoDeEnlace(argumentos: readonly string[]): { correo: string; base: string } | { error: string } {
  const correo = (argumentos[0] ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return { error: USO };
  const direccion = (argumentos[1] ?? "").trim();
  if (direccion !== "" && !/^https?:\/\/[^\s#]+$/.test(direccion)) return { error: USO };
  return { correo, base: (direccion || POR_OMISION).replace(/\/$/, "") };
}

// Crea el enlace en la transacción que se le pase (o en una propia). Si la persona todavía no aceptó su invitación,
// el enlace es una invitación nueva; si ya entró alguna vez, uno para poner una contraseña nueva. El enlace vivo
// anterior de la persona deja de servir.
export async function enlaceNuevoPara(sql: Base | Transaccion, correo: string): Promise<{ enlace: string; nombre: string; tipo: "invitacion" | "contrasena" }> {
  const personas = await sql<{ id: string; nombre: string; empresa_id: string }[]>`select id, nombre, empresa_id from perfiles where lower(correo) = ${correo} and activo`;
  if (personas.length === 0) throw new ErrorDeConfiguracion(`enlace: No hay una persona activa con el correo ${correo}.`);
  if (personas.length > 1) throw new ErrorDeConfiguracion(`enlace: el correo ${correo} está en ${personas.length} empresas; este script no elige por ti.`);
  const persona = personas[0] as { id: string; nombre: string; empresa_id: string };
  const [ultima] = await sql<{ usado_en: Date | null }[]>`select usado_en from enlaces_de_acceso
    where perfil_id = ${persona.id} and tipo = 'invitacion' and eliminado_en is null and reemplazado_por is null order by creado_en desc limit 1`;
  const tipo: "invitacion" | "contrasena" = ultima && ultima.usado_en === null ? "invitacion" : "contrasena";
  const { enlace, huella } = nuevoEnlace();
  const crear = async (tx: Transaccion): Promise<void> => {
    const [nuevo] = await tx<{ id: string }[]>`insert into enlaces_de_acceso (empresa_id, perfil_id, tipo, huella, creado_por, vence_en)
              values (${persona.empresa_id}, ${persona.id}, ${tipo}, ${huella}, null, now() + interval '24 hours') returning id`;
    await tx`update enlaces_de_acceso set reemplazado_por = ${nuevo?.id ?? null}
             where perfil_id = ${persona.id} and id <> ${nuevo?.id ?? null} and usado_en is null and eliminado_en is null and reemplazado_por is null`;
    await tx`insert into bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
             values (${persona.empresa_id}, null, 'enlace.crear', 'enlaces_de_acceso', ${nuevo?.id ?? null}, ${tx.json({ tipo, persona: persona.nombre, origen: "soporte, pnpm enlace" })})`;
  };
  if ("begin" in sql && typeof sql.begin === "function") await (sql as Base).begin(crear);
  else await crear(sql as Transaccion);
  return { enlace, nombre: persona.nombre, tipo };
}
