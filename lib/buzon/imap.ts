// Cliente IMAP del buzón de recepción (R4), con `imapflow` (aprobado por Alejo, D27). Corre en el servidor.
//   · Habla IMAP4rev1 sobre TLS. Sin TLS solo habla con 127.0.0.1 (el servidor simulado de las pruebas y del demo).
//   · Trae los mensajes nuevos por UID, desde el último UID leído (lo guarda la base). Si el buzón cambió de
//     UIDVALIDITY, lee todo otra vez: la huella de cada correo no deja guardarlo dos veces.
//   · Marca como leído (\Seen) solo lo que `guardar` confirmó que quedó guardado.
//   · Tiene tiempo de espera, y nunca escribe la clave: ni en un registro ni en un mensaje de error.
import { ImapFlow } from "imapflow";

export interface DatosDelBuzon {
  host: string;
  puerto: number;
  usuario: string;
  clave: string;
  tls: boolean;
  carpeta: string;
}

export interface MensajeTraido {
  uid: number;
  fuente: Buffer;
  recibidoEn: string | null; // INTERNALDATE: cuándo llegó al buzón
}

export interface EstadoDelBuzon {
  ultimoUid: number;
  uidvalidity: number | null;
}

export type ResultadoDeLeerBuzon =
  | { ok: true; uidvalidity: number; traidos: number; marcados: number; quedanMas: boolean }
  | { ok: false; mensaje: string };

export interface OpcionesDeLectura {
  tiempoMs?: number; // espera de conexión y de cada respuesta
  tope?: number; // cuántos correos por lectura, como máximo
  registrar?: (linea: string) => void;
}

const LOCALES = new Set(["127.0.0.1", "::1", "localhost"]);

// Las variables del entorno, si están: BUZON_IMAP_HOST, BUZON_IMAP_USUARIO y BUZON_IMAP_CLAVE (obligatorias), y
// BUZON_IMAP_PUERTO (993 por omisión) y BUZON_IMAP_TLS («no» solo para 127.0.0.1). Nunca se imprime ninguna.
export function buzonDelEntorno(variables: Record<string, string | undefined> = process.env): DatosDelBuzon | null {
  const host = variables.BUZON_IMAP_HOST?.trim();
  const usuario = variables.BUZON_IMAP_USUARIO?.trim();
  const clave = variables.BUZON_IMAP_CLAVE;
  if (!host || !usuario || !clave) return null;
  const puerto = Number(variables.BUZON_IMAP_PUERTO ?? "993");
  return { host, usuario, clave, puerto: Number.isInteger(puerto) && puerto > 0 ? puerto : 993, tls: (variables.BUZON_IMAP_TLS ?? "si").toLowerCase() !== "no", carpeta: "INBOX" };
}

// Lo que dice la pantalla, sin datos de la conexión.
function porQue(error: unknown): string {
  const e = error as { authenticationFailed?: boolean; code?: string; responseStatus?: string; message?: string } | null;
  if (e?.authenticationFailed || e?.responseStatus === "NO" && /AUTHENTICATIONFAILED|LOGIN/i.test(e.message ?? "")) return "El buzón no aceptó el usuario o la clave del correo de recepción: avísale a soporte.";
  if (e?.code === "ETIMEOUT" || e?.code === "CONNECT_TIMEOUT" || e?.code === "GREETING_TIMEOUT" || /timeout/i.test(e?.message ?? "")) return "El buzón no respondió a tiempo: inténtalo otra vez.";
  if (e?.code === "ECONNREFUSED" || e?.code === "ENOTFOUND") return "No se pudo conectar con el correo de recepción: avísale a soporte.";
  return "La lectura del buzón se cortó antes de terminar: no se guardó nada de esta vez; inténtalo otra vez.";
}

export async function leerBuzon(
  datos: DatosDelBuzon,
  estado: EstadoDelBuzon,
  guardar: (lote: MensajeTraido[], uidvalidity: number) => Promise<boolean>,
  opciones: OpcionesDeLectura = {},
): Promise<ResultadoDeLeerBuzon> {
  const registrar = opciones.registrar ?? (() => {});
  if (!datos.tls && !LOCALES.has(datos.host)) return { ok: false, mensaje: "El buzón se lee con TLS: sin TLS solo se habla con 127.0.0.1." };
  const tiempo = opciones.tiempoMs ?? 20_000;
  const tope = opciones.tope ?? 200;
  const cliente = new ImapFlow({
    host: datos.host, port: datos.puerto, secure: datos.tls, auth: { user: datos.usuario, pass: datos.clave },
    // Sin el registro de imapflow: escribe los comandos. El nuestro dice solo lo que pasó, sin datos de la conexión.
    logger: false, connectionTimeout: tiempo, greetingTimeout: tiempo, socketTimeout: tiempo * 3, disableAutoIdle: true,
    ...(datos.tls ? { tls: { rejectUnauthorized: true } } : {}),
  });
  cliente.on("error", () => {}); // un corte llega como error del comando en curso; aquí solo se evita que tumbe el proceso

  try {
    await cliente.connect();
    registrar("buzón: conectado");
    const carpeta = await cliente.mailboxOpen(datos.carpeta);
    const uidvalidity = Number(carpeta.uidValidity);
    const desde = estado.uidvalidity === uidvalidity ? estado.ultimoUid : 0;
    if (estado.uidvalidity !== null && estado.uidvalidity !== uidvalidity) registrar("buzón: cambió el UIDVALIDITY; se lee todo otra vez");

    const nuevos = ((await cliente.search({ uid: `${desde + 1}:*` }, { uid: true })) || []).filter((uid) => uid > desde).sort((a, b) => a - b);
    const lote = nuevos.slice(0, tope);
    const traidos: MensajeTraido[] = [];
    if (lote.length > 0) {
      for (const m of await cliente.fetchAll(lote.join(","), { uid: true, source: true, internalDate: true }, { uid: true })) {
        if (!m.source || m.uid <= desde) continue;
        const llegada = m.internalDate ? new Date(m.internalDate) : null;
        traidos.push({ uid: m.uid, fuente: m.source, recibidoEn: llegada && !Number.isNaN(llegada.getTime()) ? llegada.toISOString() : null });
      }
    }
    traidos.sort((a, b) => a.uid - b.uid);
    registrar(`buzón: ${traidos.length} correos nuevos desde el UID ${desde}`);
    if (traidos.length > 0 && traidos.length !== lote.length) throw new Error("El buzón no entregó todos los correos pedidos");

    let marcados = 0;
    if (traidos.length > 0) {
      const guardado = await guardar(traidos, uidvalidity);
      if (!guardado) {
        registrar("buzón: no se guardó el lote; no se marca nada como leído");
        await cliente.logout().catch(() => {});
        return { ok: false, mensaje: "No se pudieron guardar los correos del buzón: no se marcó ninguno como leído." };
      }
      await cliente.messageFlagsAdd(traidos.map((t) => t.uid).join(","), ["\\Seen"], { uid: true });
      marcados = traidos.length;
    }
    await cliente.logout().catch(() => {});
    registrar(`buzón: ${marcados} marcados como leídos`);
    return { ok: true, uidvalidity, traidos: traidos.length, marcados, quedanMas: nuevos.length > lote.length };
  } catch (error) {
    const mensaje = porQue(error);
    registrar(`buzón: ${mensaje}`);
    cliente.close();
    return { ok: false, mensaje };
  }
}
