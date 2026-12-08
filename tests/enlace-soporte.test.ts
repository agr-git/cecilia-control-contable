// D90 (Alejo, 24/11/2026): el script de soporte, `pnpm demo --enlace` generalizado a cualquier persona.
//   ENTORNO=pruebas pnpm enlace <correo> [dirección]
// Lo puro (leer el pedido) corre siempre; lo de la base, solo con ENTORNO=pruebas y dentro de una transacción que se
// deshace: no deja nada.
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { huellaDeEnlace } from "../nucleo/ingreso";
import { generarMes } from "../simulador/index";
import { abrirBase, type Base } from "../scripts/_base";
import { enlaceNuevoPara, leerPedidoDeEnlace } from "../scripts/_enlace";

describe("pnpm enlace: el pedido", () => {
  it("pide un correo; la dirección es opcional y sin barra final", () => {
    expect(leerPedidoDeEnlace(["cecilia@cecilia.test"])).toEqual({ correo: "cecilia@cecilia.test", base: "http://localhost:3001" });
    expect(leerPedidoDeEnlace([" Contador@Cecilia.test ", "https://demo.test/"])).toEqual({ correo: "contador@cecilia.test", base: "https://demo.test" });
  });
  it("sin correo, o con una dirección que no es http, dice cómo se usa", () => {
    expect(leerPedidoDeEnlace([])).toEqual({ error: "Uso: ENTORNO=pruebas pnpm enlace <correo> [dirección]" });
    expect(leerPedidoDeEnlace(["no-es-correo"])).toMatchObject({ error: expect.stringMatching(/^Uso:/) });
    expect(leerPedidoDeEnlace(["a@b.test", "ftp://x"])).toMatchObject({ error: expect.stringMatching(/^Uso:/) });
  });
});

class Deshacer extends Error {}
const conBase = process.env.ENTORNO === "pruebas";

describe.skipIf(!conBase)("pnpm enlace: en la base (se deshace)", { timeout: 60_000 }, () => {
  const mes = generarMes();
  let sql: Base;
  beforeAll(() => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
  });
  afterAll(async () => {
    await sql?.end({ timeout: 5 });
  });

  it("a la dueña le crea un enlace de contraseña sin autor (soporte), que vence en 24 horas y queda en la bitácora", async () => {
    let fila: Record<string, unknown> | undefined;
    let bitacora: Record<string, unknown> | undefined;
    let salida: Awaited<ReturnType<typeof enlaceNuevoPara>> | undefined;
    try {
      await sql.begin(async (tx) => {
        salida = await enlaceNuevoPara(tx, "cecilia@cecilia.test");
        [fila] = await tx`select tipo, creado_por, vence_en - creado_en <= interval '24 hours' as vigencia, perfil_id from enlaces_de_acceso where huella = ${huellaDeEnlace(salida.enlace)}`;
        [bitacora] = await tx`select quien, accion, detalle from bitacora where entidad = 'enlaces_de_acceso' and accion = 'enlace.crear' order by creado_en desc limit 1`;
        throw new Deshacer();
      });
    } catch (error) {
      if (!(error instanceof Deshacer)) throw error;
    }
    const duena = mes.usuarios.find((u) => u.correo === "cecilia@cecilia.test");
    expect(salida?.tipo).toBe("contrasena");
    expect(fila).toMatchObject({ tipo: "contrasena", creado_por: null, vigencia: true, perfil_id: duena?.id });
    expect(bitacora).toMatchObject({ quien: null, accion: "enlace.crear", detalle: { tipo: "contrasena", origen: "soporte, pnpm enlace" } });
  });

  it("de un correo que no está, lo dice sin crear nada", async () => {
    await expect(enlaceNuevoPara(sql, "nadie@cecilia.test")).rejects.toThrow(/No hay una persona activa con el correo nadie@cecilia\.test/);
  });
});
