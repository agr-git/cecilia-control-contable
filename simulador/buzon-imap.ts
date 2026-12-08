// Servidor IMAP simulado del buzón de recepción (R4), escrito en node puro (net), para las pruebas, el demo y
// `pnpm dev:doble`. Escucha solo en 127.0.0.1. Habla lo mínimo de IMAP4rev1 que usa el cliente (lib/buzon/imap.ts):
// CAPABILITY, LOGIN, SELECT y EXAMINE, UID SEARCH, UID FETCH (UID, FLAGS, INTERNALDATE, RFC822.SIZE y BODY[] o
// BODY.PEEK[]), UID STORE de \Seen, NOOP, CLOSE y LOGOUT. Sin TLS: lo real va con TLS (lib/buzon/imap.ts lo exige
// fuera de 127.0.0.1). Nunca escribe la clave en ningún lado.
// Para las pruebas puede cortar la conexión a mitad del FETCH de un UID (una sola vez) o no contestar nunca.
import { createServer, type Socket } from "node:net";

export interface CorreoDelBuzonSimulado {
  uid: number;
  eml: string;
}

export interface OpcionesDelBuzonSimulado {
  usuario: string;
  clave: string;
  uidvalidity: number;
  mensajes: CorreoDelBuzonSimulado[];
  puerto?: number; // 0 o ausente: uno libre
  cortarEnUid?: number; // corta la conexión a mitad del FETCH de ese UID, la primera vez
  mudo?: boolean; // acepta la conexión y no contesta
}

export interface BuzonSimulado {
  puerto: number;
  cerrar(): Promise<void>;
  agregar(eml: string): number; // devuelve el UID nuevo
  vistos(): number[]; // UID marcados \Seen
  traidos(): number[]; // UID cuyo cuerpo se entregó completo, en orden, con repeticiones
}

interface Mensaje {
  uid: number;
  datos: Buffer;
  vistos: boolean;
  fecha: Date;
}

const MESES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function fechaInterna(d: Date): string {
  const b = new Date(d.getTime() - 5 * 3600_000); // hora de Bogotá
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${dos(b.getUTCDate())}-${MESES[b.getUTCMonth()]}-${b.getUTCFullYear()} ${dos(b.getUTCHours())}:${dos(b.getUTCMinutes())}:${dos(b.getUTCSeconds())} -0500`;
}
function fechaDelEncabezado(eml: string): Date {
  const linea = /^Date:\s*(.+)$/im.exec(eml)?.[1];
  const d = linea ? new Date(linea) : new Date(0);
  return Number.isNaN(d.getTime()) ? new Date(0) : d;
}

// «1:*», «5:7», «3,5,9:*» sobre los UID que existen. «*» es el mayor que hay.
function enConjunto(conjunto: string, uids: number[]): number[] {
  const mayor = uids.length > 0 ? Math.max(...uids) : 0;
  const valor = (s: string) => (s === "*" ? mayor : Number(s));
  const dentro = new Set<number>();
  for (const parte of conjunto.split(",")) {
    const [a = "", b] = parte.split(":");
    const desde = valor(a);
    const hasta = b === undefined ? desde : valor(b);
    const [min, max] = desde <= hasta ? [desde, hasta] : [hasta, desde];
    for (const uid of uids) if (uid >= min && uid <= max) dentro.add(uid);
  }
  return uids.filter((u) => dentro.has(u));
}

// Separa los argumentos de un comando: átomos, "cadenas" y (listas) como texto.
function argumentos(linea: string): string[] {
  const salida: string[] = [];
  let k = 0;
  while (k < linea.length) {
    if (linea[k] === " ") {
      k += 1;
      continue;
    }
    if (linea[k] === '"') {
      let s = "";
      k += 1;
      while (k < linea.length && linea[k] !== '"') {
        if (linea[k] === "\\") k += 1;
        s += linea[k] ?? "";
        k += 1;
      }
      salida.push(s);
      k += 1;
    } else if (linea[k] === "(") {
      let nivel = 0;
      const inicio = k;
      do {
        if (linea[k] === "(") nivel += 1;
        if (linea[k] === ")") nivel -= 1;
        k += 1;
      } while (k < linea.length && nivel > 0);
      salida.push(linea.slice(inicio, k));
    } else {
      const inicio = k;
      while (k < linea.length && linea[k] !== " ") k += 1;
      salida.push(linea.slice(inicio, k));
    }
  }
  return salida;
}

export async function levantarBuzonSimulado(opciones: OpcionesDelBuzonSimulado): Promise<BuzonSimulado> {
  const mensajes: Mensaje[] = opciones.mensajes
    .slice()
    .sort((a, b) => a.uid - b.uid)
    .map((m) => ({ uid: m.uid, datos: Buffer.from(m.eml, "utf8"), vistos: false, fecha: fechaDelEncabezado(m.eml) }));
  const traidos: number[] = [];
  let yaCorto = false;
  const conexiones = new Set<Socket>();

  const servidor = createServer((socket) => {
    conexiones.add(socket);
    socket.on("close", () => conexiones.delete(socket));
    socket.on("error", () => {});
    if (opciones.mudo) return;
    let autenticado = false;
    let seleccionado = false;
    let pendiente = Buffer.alloc(0);
    let literal: { tag: string; partes: string[]; faltan: number } | null = null;
    const escribir = (texto: string) => {
      if (!socket.destroyed) socket.write(texto);
    };
    escribir("* OK [CAPABILITY IMAP4rev1] Buzón simulado de recepción listo\r\n");

    const atender = (tag: string, linea: string) => {
      const [comandoCrudo = "", ...resto] = argumentos(linea);
      let comando = comandoCrudo.toUpperCase();
      let args = resto;
      let porUid = false;
      if (comando === "UID") {
        porUid = true;
        comando = (args[0] ?? "").toUpperCase();
        args = args.slice(1);
      }
      const uids = () => mensajes.map((m) => m.uid);
      const secuencia = (uid: number) => mensajes.findIndex((m) => m.uid === uid) + 1;
      const elegidos = (conjunto: string): Mensaje[] => {
        if (porUid) return enConjunto(conjunto, uids()).map((u) => mensajes.find((m) => m.uid === u) as Mensaje);
        const porSecuencia = enConjunto(conjunto, mensajes.map((_, k) => k + 1));
        return porSecuencia.map((s) => mensajes[s - 1] as Mensaje);
      };

      switch (comando) {
        case "CAPABILITY":
          escribir(`* CAPABILITY IMAP4rev1\r\n${tag} OK CAPABILITY completed\r\n`);
          return;
        case "NOOP":
          escribir(`${tag} OK NOOP completed\r\n`);
          return;
        case "LOGOUT":
          escribir(`* BYE Hasta luego\r\n${tag} OK LOGOUT completed\r\n`);
          socket.end();
          return;
        case "LOGIN": {
          const [usuario, clave] = args;
          if (usuario === opciones.usuario && clave === opciones.clave) {
            autenticado = true;
            escribir(`${tag} OK [CAPABILITY IMAP4rev1] LOGIN completed\r\n`);
          } else {
            escribir(`${tag} NO [AUTHENTICATIONFAILED] Usuario o clave no válidos\r\n`);
          }
          return;
        }
      }
      if (!autenticado) {
        escribir(`${tag} NO Primero LOGIN\r\n`);
        return;
      }
      switch (comando) {
        case "SELECT":
        case "EXAMINE": {
          if ((args[0] ?? "").toUpperCase() !== "INBOX") {
            escribir(`${tag} NO [NONEXISTENT] Solo hay INBOX\r\n`);
            return;
          }
          seleccionado = true;
          const siguiente = (mensajes.length > 0 ? Math.max(...uids()) : 0) + 1;
          escribir(
            `* FLAGS (\\Seen)\r\n* OK [PERMANENTFLAGS (\\Seen)] Banderas\r\n* ${mensajes.length} EXISTS\r\n* 0 RECENT\r\n` +
              `* OK [UIDVALIDITY ${opciones.uidvalidity}] UIDs válidos\r\n* OK [UIDNEXT ${siguiente}] Siguiente UID\r\n` +
              `${tag} OK [${comando === "SELECT" ? "READ-WRITE" : "READ-ONLY"}] ${comando} completed\r\n`,
          );
          return;
        }
        case "LIST":
        case "LSUB": {
          const patron = args[1] ?? "";
          if (patron === "") escribir(`* ${comando} (\\Noselect) "/" ""\r\n`);
          else if (patron === "*" || patron === "%" || patron.toUpperCase() === "INBOX") escribir(`* ${comando} (\\HasNoChildren) "/" INBOX\r\n`);
          escribir(`${tag} OK ${comando} completed\r\n`);
          return;
        }
        case "CLOSE":
          seleccionado = false;
          escribir(`${tag} OK CLOSE completed\r\n`);
          return;
      }
      if (!seleccionado) {
        escribir(`${tag} NO Primero SELECT\r\n`);
        return;
      }
      switch (comando) {
        case "SEARCH": {
          // Lo que pide el cliente: «UID <conjunto>» o «ALL», con criterios que se ignoran.
          const k = args.findIndex((a) => a.toUpperCase() === "UID");
          const conjunto = k >= 0 ? enConjunto(args[k + 1] ?? "", uids()) : uids();
          const salida = porUid ? conjunto : conjunto.map(secuencia);
          escribir(`* SEARCH${salida.length > 0 ? ` ${salida.join(" ")}` : ""}\r\n${tag} OK SEARCH completed\r\n`);
          return;
        }
        case "FETCH": {
          const pide = (args.slice(1).join(" ") || "").toUpperCase();
          for (const m of elegidos(args[0] ?? "")) {
            const partes: string[] = [`UID ${m.uid}`];
            if (pide.includes("FLAGS")) partes.push(`FLAGS (${m.vistos ? "\\Seen" : ""})`);
            if (pide.includes("INTERNALDATE")) partes.push(`INTERNALDATE "${fechaInterna(m.fecha)}"`);
            if (pide.includes("RFC822.SIZE")) partes.push(`RFC822.SIZE ${m.datos.length}`);
            const cuerpo = /BODY(\.PEEK)?\[\]|RFC822(?![.A-Z])/.test(pide);
            if (!cuerpo) {
              escribir(`* ${secuencia(m.uid)} FETCH (${partes.join(" ")})\r\n`);
              continue;
            }
            const cabeza = `* ${secuencia(m.uid)} FETCH (${partes.join(" ")} BODY[] {${m.datos.length}}\r\n`;
            if (opciones.cortarEnUid === m.uid && !yaCorto) {
              yaCorto = true;
              socket.write(cabeza);
              socket.write(m.datos.subarray(0, Math.floor(m.datos.length / 2)));
              socket.destroy();
              return;
            }
            socket.write(cabeza);
            socket.write(m.datos);
            escribir(")\r\n");
            traidos.push(m.uid);
            // BODY[] sin PEEK marca como leído, como un servidor de verdad.
            if (/BODY\[\]|RFC822(?![.A-Z])/.test(pide.replace(/BODY\.PEEK\[\]/g, ""))) m.vistos = true;
          }
          escribir(`${tag} OK FETCH completed\r\n`);
          return;
        }
        case "STORE": {
          const [conjunto = "", accion = "", ...banderas] = args;
          const a = accion.toUpperCase();
          const conSeen = banderas.join(" ").toUpperCase().includes("\\SEEN");
          for (const m of elegidos(conjunto)) {
            if (conSeen && a.startsWith("+FLAGS")) m.vistos = true;
            if (conSeen && a.startsWith("-FLAGS")) m.vistos = false;
            if (!a.endsWith(".SILENT")) escribir(`* ${secuencia(m.uid)} FETCH (UID ${m.uid} FLAGS (${m.vistos ? "\\Seen" : ""}))\r\n`);
          }
          escribir(`${tag} OK STORE completed\r\n`);
          return;
        }
        default:
          escribir(`${tag} BAD Comando no soportado por el buzón simulado\r\n`);
      }
    };

    // Las líneas pueden traer literales {n} (por ejemplo, una clave con caracteres raros): se juntan antes de atender.
    socket.on("data", (trozo: Buffer) => {
      pendiente = Buffer.concat([pendiente, trozo]);
      for (;;) {
        if (literal && literal.faltan > 0) {
          if (pendiente.length < literal.faltan) return;
          literal.partes.push(`"${pendiente.subarray(0, literal.faltan).toString("utf8").replace(/(["\\])/g, "\\$1")}"`);
          pendiente = pendiente.subarray(literal.faltan);
          literal.faltan = 0;
        }
        const fin = pendiente.indexOf("\r\n");
        if (fin < 0) return;
        const linea = pendiente.subarray(0, fin).toString("utf8");
        pendiente = pendiente.subarray(fin + 2);
        const conLiteral = /\{(\d+)\+?\}$/.exec(linea);
        const previo = literal;
        literal = null;
        const texto = conLiteral ? linea.slice(0, conLiteral.index) : linea;
        if (previo) previo.partes.push(texto);
        const tag = previo ? previo.tag : texto.split(" ")[0] ?? "*";
        const partes = previo ? previo.partes : [texto.slice(tag.length + 1)];
        if (conLiteral) {
          literal = { tag, partes, faltan: Number(conLiteral[1]) };
          if (!linea.endsWith("+}")) escribir("+ Listo para el literal\r\n");
          continue;
        }
        atender(tag, partes.join(""));
      }
    });
  });

  await new Promise<void>((resolver) => servidor.listen(opciones.puerto ?? 0, "127.0.0.1", resolver));
  const direccion = servidor.address();
  const puerto = typeof direccion === "object" && direccion ? direccion.port : 0;
  return {
    puerto,
    cerrar: () =>
      new Promise<void>((resolver) => {
        for (const s of conexiones) s.destroy();
        servidor.close(() => resolver());
      }),
    agregar: (eml: string) => {
      const uid = (mensajes.length > 0 ? Math.max(...mensajes.map((m) => m.uid)) : 0) + 1;
      mensajes.push({ uid, datos: Buffer.from(eml, "utf8"), vistos: false, fecha: fechaDelEncabezado(eml) });
      return uid;
    },
    vistos: () => mensajes.filter((m) => m.vistos).map((m) => m.uid),
    traidos: () => [...traidos],
  };
}
