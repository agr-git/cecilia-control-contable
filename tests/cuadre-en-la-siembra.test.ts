// Encargo del 24/11/2026 (D93, migración 113): durante la siembra el cuadre se comprueba una vez por documento al
// final, no por cada línea. Fuera de la siembra la puerta 3 sigue igual: un documento descuadrado no se guarda.
// Escriben en la base de pruebas dentro de una transacción que siempre se deshace:
//   ENTORNO=pruebas pnpm vitest run tests/cuadre-en-la-siembra.test.ts
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base, type Transaccion } from "../scripts/_base";

const conBase = process.env.ENTORNO === "pruebas";
const DESCUADRE = "CC001";

class Deshacer extends Error {}

describe.skipIf(!conBase)("el cuadre durante la siembra (migración 113)", { timeout: 60_000 }, () => {
  let sql: Base;
  beforeAll(() => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
  });
  afterAll(async () => {
    await sql?.end({ timeout: 5 });
  });

  // Inserta un documento contable de una empresa nueva con sus dos líneas; `antes` corre al empezar y `despues` antes
  // de forzar los disparadores diferidos. Devuelve el código del error, o null.
  async function correr(debito: number, credito: number, p: { antes?: (tx: Transaccion) => Promise<void>; despues?: (tx: Transaccion, empresa: string) => Promise<void> } = {}): Promise<string | null> {
    try {
      await sql.begin(async (tx) => {
        await p.antes?.(tx);
        const empresa = randomUUID();
        const sede = randomUUID();
        const doc = randomUUID();
        await tx`insert into empresas (id, nombre, nit) values (${empresa}, 'Empresa de prueba', '000000000-0')`;
        await tx`insert into sedes (id, empresa_id, nombre, municipio, codigo_municipio, centro_costo_wo, bodega_wo)
                 values (${sede}, ${empresa}, 'Sede de prueba', 'Ninguno', '00000', 'CC-PRUEBA', 'BOD-PRUEBA')`;
        await tx`insert into documentos (id, empresa_id, sede_id, modulo, periodo, fecha, clase, tipo_documento, estado, llave_origen, total_centavos)
                 values (${doc}, ${empresa}, ${sede}, 'compras', '2026-10', '2026-10-15', 'contable', 'FC', 'en_revision', ${`prueba:${doc}`}, 10000000)`;
        await tx`insert into lineas (empresa_id, documento_id, orden, cuenta, debito_centavos, credito_centavos)
                 values (${empresa}, ${doc}, 1, '143505', ${debito}, 0), (${empresa}, ${doc}, 2, '220505', 0, ${credito})`;
        await p.despues?.(tx, empresa);
        await tx`set constraints all immediate`;
        throw new Deshacer();
      });
    } catch (error) {
      if (error instanceof Deshacer) return null;
      const codigo = (error as { code?: unknown }).code;
      if (typeof codigo === "string") return codigo;
      throw error;
    }
    return null;
  }

  const marcarSiembra = async (tx: Transaccion) => void (await tx`select set_config('cecilia.siembra', 'on', true)`);

  it("fuera de la siembra, un documento descuadrado sigue rechazado", async () => {
    expect(await correr(10000000, 9999999)).toBe(DESCUADRE);
  });

  it("con la marca de siembra pero con otro rol (la llave de servicio), sigue rechazado", async () => {
    expect(await correr(10000000, 9999999, { antes: marcarSiembra, despues: async (tx) => void (await tx`set local role service_role`) })).toBe(DESCUADRE);
  });

  it("en la siembra, la comprobación de toda la empresa al final rechaza el descuadre", async () => {
    expect(await correr(10000000, 9999999, { antes: marcarSiembra, despues: async (tx, empresa) => void (await tx`select comprobar_cuadre_de_empresa(${empresa})`) })).toBe(DESCUADRE);
  });

  it("en la siembra, una empresa cuadrada pasa la comprobación final", async () => {
    expect(await correr(10000000, 10000000, { antes: marcarSiembra, despues: async (tx, empresa) => void (await tx`select comprobar_cuadre_de_empresa(${empresa})`) })).toBeNull();
  });

  it("la comprobación de la empresa no la puede llamar una sesión de la aplicación", async () => {
    const [fila] = await sql<{ puede: boolean }[]>`select has_function_privilege('authenticated', 'comprobar_cuadre_de_empresa(uuid)', 'execute') as puede`;
    expect(fila?.puede).toBe(false);
  });
});
