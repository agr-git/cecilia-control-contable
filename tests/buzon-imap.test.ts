// R4 · Cliente IMAP del buzón contra el servidor IMAP simulado (tasks/r4-buzon-de-correo.md, «Pruebas que se
// escriben primero»). El servidor corre dentro de la prueba, en 127.0.0.1 y un puerto libre, con correos ficticios.
// No se lee .env.local ni se abre ninguna conexión fuera de 127.0.0.1. No necesita la base.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { leerBuzon, type DatosDelBuzon, type MensajeTraido } from "../lib/buzon/imap";
import { levantarBuzonSimulado, type BuzonSimulado } from "../simulador/buzon-imap";
import { generarMes } from "../simulador/index";

const USUARIO = "recepcion@cecilia.test";
const CLAVE = "claveFicticiaDelBuzon2026";
const mes = generarMes();
const correos = mes.buzon.slice(0, 6).map((c) => ({ uid: c.uid, eml: c.eml }));

let servidor: BuzonSimulado | null = null;
afterEach(async () => {
  await servidor?.cerrar();
  servidor = null;
});

const datos = (s: BuzonSimulado, clave = CLAVE): DatosDelBuzon => ({ host: "127.0.0.1", puerto: s.puerto, usuario: USUARIO, clave, tls: false, carpeta: "INBOX" });

// Un «guardar» de mentira: lo que guarda la base en la prueba con base (tests/buzon.test.ts).
function almacen() {
  const guardados = new Map<number, MensajeTraido>();
  let ultimo = 0;
  return {
    guardados,
    get ultimo() {
      return ultimo;
    },
    guardar: async (lote: MensajeTraido[]) => {
      for (const m of lote) guardados.set(m.uid, m);
      ultimo = Math.max(ultimo, ...lote.map((m) => m.uid));
      return true;
    },
  };
}

describe("cliente IMAP del buzón, contra el servidor simulado", { timeout: 30_000 }, () => {
  it("trae solo lo nuevo, desde el último UID leído, y marca como leído lo que se guardó", async () => {
    servidor = await levantarBuzonSimulado({ usuario: USUARIO, clave: CLAVE, uidvalidity: 77, mensajes: correos.slice(0, 4) });
    const a = almacen();
    const primera = await leerBuzon(datos(servidor), { ultimoUid: 0, uidvalidity: null }, a.guardar);
    expect(primera).toMatchObject({ ok: true, traidos: 4, uidvalidity: 77 });
    expect([...a.guardados.keys()]).toEqual([1, 2, 3, 4]);
    expect(servidor.vistos()).toEqual([1, 2, 3, 4]);
    expect(a.guardados.get(1)?.fuente.toString("utf8")).toContain("Message-ID:");

    // Llegan dos más: la segunda lectura trae solo esas.
    for (const c of correos.slice(4, 6)) servidor.agregar(c.eml);
    const segunda = await leerBuzon(datos(servidor), { ultimoUid: a.ultimo, uidvalidity: 77 }, a.guardar);
    expect(segunda).toMatchObject({ ok: true, traidos: 2 });
    expect(servidor.traidos().filter((uid) => uid <= 4)).toHaveLength(4); // los primeros cuatro, una sola vez
    expect(servidor.vistos()).toEqual([1, 2, 3, 4, 5, 6]);

    // Sin nada nuevo no trae nada (el «N:*» de IMAP devuelve el último aunque sea menor: no se cuenta).
    const tercera = await leerBuzon(datos(servidor), { ultimoUid: 6, uidvalidity: 77 }, a.guardar);
    expect(tercera).toMatchObject({ ok: true, traidos: 0 });
  });

  it("si cambia el UIDVALIDITY lee todo otra vez (la huella evita duplicar en la base)", async () => {
    servidor = await levantarBuzonSimulado({ usuario: USUARIO, clave: CLAVE, uidvalidity: 78, mensajes: correos.slice(0, 2) });
    const a = almacen();
    const r = await leerBuzon(datos(servidor), { ultimoUid: 50, uidvalidity: 12 }, a.guardar);
    expect(r).toMatchObject({ ok: true, traidos: 2, uidvalidity: 78 });
  });

  it("no duplica tras un corte a mitad de FETCH y no marca como leído lo que no guardó", async () => {
    servidor = await levantarBuzonSimulado({ usuario: USUARIO, clave: CLAVE, uidvalidity: 79, mensajes: correos.slice(0, 4), cortarEnUid: 3 });
    const a = almacen();
    const cortada = await leerBuzon(datos(servidor), { ultimoUid: 0, uidvalidity: null }, a.guardar);
    expect(cortada.ok).toBe(false);
    expect(a.guardados.size).toBe(0);
    expect(servidor.vistos()).toEqual([]);

    // Otra vez, ya sin corte: se guarda cada uno una sola vez.
    const otra = await leerBuzon(datos(servidor), { ultimoUid: a.ultimo, uidvalidity: null }, a.guardar);
    expect(otra).toMatchObject({ ok: true, traidos: 4 });
    expect([...a.guardados.keys()]).toEqual([1, 2, 3, 4]);
    expect(servidor.vistos()).toEqual([1, 2, 3, 4]);
  });

  it("si guardar falla, no marca nada como leído", async () => {
    servidor = await levantarBuzonSimulado({ usuario: USUARIO, clave: CLAVE, uidvalidity: 80, mensajes: correos.slice(0, 3) });
    const r = await leerBuzon(datos(servidor), { ultimoUid: 0, uidvalidity: null }, async () => false);
    expect(r.ok).toBe(false);
    expect(servidor.vistos()).toEqual([]);
  });

  it("nunca escribe la clave en un registro ni en el mensaje de error", async () => {
    servidor = await levantarBuzonSimulado({ usuario: USUARIO, clave: CLAVE, uidvalidity: 81, mensajes: correos.slice(0, 2) });
    const registro: string[] = [];
    const bien = await leerBuzon(datos(servidor), { ultimoUid: 0, uidvalidity: null }, almacen().guardar, { registrar: (l) => registro.push(l) });
    expect(bien.ok).toBe(true);
    const mala = "OtraClaveQueNoEs2026";
    const mal = await leerBuzon(datos(servidor, mala), { ultimoUid: 0, uidvalidity: null }, almacen().guardar, { registrar: (l) => registro.push(l) });
    expect(mal.ok).toBe(false);
    if (!mal.ok) {
      expect(mal.mensaje).toMatch(/usuario o la clave/i);
      expect(mal.mensaje).not.toContain(mala);
    }
    expect(registro.length).toBeGreaterThan(0);
    for (const linea of registro) {
      expect(linea).not.toContain(CLAVE);
      expect(linea).not.toContain(mala);
    }
  });

  it("sin TLS solo habla con 127.0.0.1, y con tiempo de espera", async () => {
    const r = await leerBuzon({ host: "imap.ejemplo.test", puerto: 143, usuario: USUARIO, clave: CLAVE, tls: false, carpeta: "INBOX" }, { ultimoUid: 0, uidvalidity: null }, almacen().guardar);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.mensaje).toMatch(/TLS/);
    // Un puerto donde nadie contesta: falla por tiempo, sin colgarse.
    servidor = await levantarBuzonSimulado({ usuario: USUARIO, clave: CLAVE, uidvalidity: 82, mensajes: [], mudo: true });
    const inicio = Date.now();
    const muda = await leerBuzon(datos(servidor), { ultimoUid: 0, uidvalidity: null }, almacen().guardar, { tiempoMs: 1500 });
    expect(muda.ok).toBe(false);
    expect(Date.now() - inicio).toBeLessThan(10_000);
  });

  // La prueba con base (tests/buzon.test.ts) sí carga .env.local, como toda prueba con base, para conectarse a
  // Supabase; las credenciales del buzón no las toma de ahí.
  it("ninguna prueba del buzón toma las credenciales del buzón del entorno ni se conecta fuera de 127.0.0.1", () => {
    // Sin comentarios y sin las líneas de esta misma revisión (que nombran lo que buscan).
    const codigo = (archivo: string) => readFileSync(archivo, "utf8").split("\n").filter((l) => !l.trim().startsWith("//") && !l.includes("toMatch(")).join("\n");
    for (const archivo of ["nucleo/buzon/buzon.test.ts", "motores/compras/no-llego.test.ts", "tests/buzon-imap.test.ts"]) expect(codigo(archivo), archivo).not.toMatch(/\.env\.local|process\.env|config\(/);
    for (const archivo of ["tests/buzon-imap.test.ts", "tests/buzon.test.ts"]) {
      expect(codigo(archivo), archivo).not.toMatch(/BUZON_IMAP_|buzonDelEntorno/);
      for (const [, host] of codigo(archivo).matchAll(/host:\s*"([^"]+)"/g)) expect(["127.0.0.1", "imap.ejemplo.test"], archivo).toContain(host);
    }
  });
});
