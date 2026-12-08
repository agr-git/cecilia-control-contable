// Lee el buzón de recepción una vez (R4) y revisa «No llegó a World Office».
//   ENTORNO=pruebas pnpm buzon                    el buzón de BUZON_IMAP_HOST, BUZON_IMAP_USUARIO y BUZON_IMAP_CLAVE (.env.local)
//   ENTORNO=pruebas pnpm buzon --doble            el buzón simulado, en este proceso, con los correos ficticios de octubre
//   ENTORNO=pruebas pnpm buzon --diaria           R41.5: la lectura sola, la del trabajo programado (con la llave de
//                                                 servicio; queda anotada «sola»). Sin las variables del buzón anota
//                                                 «sin buzón configurado» y sale sin error. Se puede repetir.
//   ENTORNO=pruebas pnpm buzon --doble --diaria   la lectura sola contra el buzón simulado (B131)
// Sin --diaria lee con la sesión del contador (quien revisa compras de todas las sedes). Cada correo queda una sola
// vez, aunque se corra muchas veces. La lectura diaria la activa Alejo (D157; docs/tecnico.md, «Buzón de recepción»).
// Nunca imprime una credencial: si falta una variable, dice cuál, sin su valor.
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { buzonDelEntorno } from "../lib/buzon/imap";
import { leerElBuzon, leerElBuzonSolo, resumenDelBuzon } from "../lib/buzon/leer";
import { BUZON_DE_RECEPCION, UIDVALIDITY_DEL_BUZON } from "../simulador/buzon";
import { levantarBuzonSimulado } from "../simulador/buzon-imap";
import { generarMes } from "../simulador/index";
import { ErrorDeConfiguracion, exigirVariable, principal } from "./_arranque";
import { entrar, leerBuzonSimulado } from "./_demo";

principal(async (entorno) => {
  const registrar = (linea: string) => console.log(`  ${linea}`);
  const doble = process.argv.includes("--doble");
  if (process.argv.includes("--diaria")) {
    const servicio = createClient(exigirVariable("NEXT_PUBLIC_SUPABASE_URL"), exigirVariable("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
    // La clave del simulado es de un solo uso y no se imprime.
    const clave = `buzon-${randomUUID()}`;
    const simulado = doble ? await levantarBuzonSimulado({ usuario: BUZON_DE_RECEPCION, clave, uidvalidity: UIDVALIDITY_DEL_BUZON, mensajes: generarMes().buzon.map((c) => ({ uid: c.uid, eml: c.eml })) }) : null;
    try {
      const datos = simulado ? { host: "127.0.0.1", puerto: simulado.puerto, usuario: BUZON_DE_RECEPCION, clave, tls: false, carpeta: "INBOX" } : undefined;
      const r = await leerElBuzonSolo(servicio, { registrar, ...(datos ? { datos } : {}) });
      if (!r.ok) throw new ErrorDeConfiguracion(`buzon: ${r.mensaje}`);
      console.log(`buzon (${entorno}, lectura sola${doble ? ", buzón simulado" : ""}): ${r.sinBuzon ? `${r.mensaje} Quedó anotado; no se leyó nada.` : resumenDelBuzon(r)}`);
    } finally {
      await simulado?.cerrar();
    }
    return;
  }
  const contador = await entrar("contador@cecilia.test");
  if (doble) {
    const r = await leerBuzonSimulado(contador, registrar);
    console.log(`buzon (${entorno}, buzón simulado): ${resumenDelBuzon(r)}`);
    return;
  }
  const datos = buzonDelEntorno();
  if (!datos) throw new ErrorDeConfiguracion("buzon: faltan BUZON_IMAP_HOST, BUZON_IMAP_USUARIO o BUZON_IMAP_CLAVE en .env.local (o usa --doble para el buzón simulado).");
  const r = await leerElBuzon(contador, datos, { registrar });
  if (!r.ok) throw new ErrorDeConfiguracion(`buzon: ${r.mensaje}`);
  console.log(`buzon (${entorno}): ${resumenDelBuzon(r)}`);
});
