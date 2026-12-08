// El buzón de recepción simulado para `pnpm dev:doble` (R4): un servidor IMAP en 127.0.0.1 con los correos ficticios
// de octubre, para que «Leer el buzón» funcione en la aplicación sin un buzón real. Lo arranca scripts/dev-doble.mjs,
// que le pasa el puerto y las credenciales de un solo uso por el entorno (BUZON_IMAP_PUERTO, BUZON_IMAP_USUARIO,
// BUZON_IMAP_CLAVE). No imprime la clave.
import { levantarBuzonSimulado } from "../simulador/buzon-imap";
import { UIDVALIDITY_DEL_BUZON } from "../simulador/buzon";
import { generarMes } from "../simulador/index";

async function main(): Promise<void> {
  const puerto = Number(process.env.BUZON_IMAP_PUERTO);
  const usuario = process.env.BUZON_IMAP_USUARIO ?? "";
  const clave = process.env.BUZON_IMAP_CLAVE ?? "";
  if (!Number.isInteger(puerto) || puerto <= 0 || !usuario || !clave) {
    console.error("buzon-doble: faltan el puerto o las credenciales de un solo uso; lo arranca pnpm dev:doble.");
    process.exit(1);
  }
  const mensajes = generarMes().buzon.map((c) => ({ uid: c.uid, eml: c.eml }));
  const servidor = await levantarBuzonSimulado({ usuario, clave, uidvalidity: UIDVALIDITY_DEL_BUZON, mensajes, puerto });
  console.log(`buzon-doble: buzón de recepción simulado en 127.0.0.1:${servidor.puerto}, con ${mensajes.length} correos de octubre`);
  for (const senal of ["SIGINT", "SIGTERM"] as const) process.on(senal, () => void servidor.cerrar().then(() => process.exit(0)));
}

void main();
