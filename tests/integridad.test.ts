// Criterio de hecho de B1: las restricciones de la base rechazan lo que deben.
// Estas pruebas escriben en la base de pruebas, siempre dentro de una transacción que se deshace:
// no dejan ninguna fila. Como todo lo que escribe en la base, solo corren con ENTORNO=pruebas:
//   ENTORNO=pruebas pnpm vitest run tests/integridad.test.ts
// Sin ENTORNO quedan saltadas, y `pnpm verificar` lo muestra como «skipped».
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base, type Transaccion } from "../scripts/_base";

const conBase = process.env.ENTORNO === "pruebas";

class Deshacer extends Error {}

// Códigos propios de las puertas (supabase/migrations/10_nucleo.sql).
const DESCUADRE = "CC001";
const COLA_SIN_APROBACION = "CC002";
const PERIODO_CERRADO = "CC003";
const PARAMETRO_NO_SE_EDITA = "CC004";
const APROBACION_SIN_POLITICA = "CC009"; // supabase/migrations/80_confianza.sql
const LLAVE_DUPLICADA = "23505";
const CHECK = "23514";
const SIN_PERMISO = "42501";

describe.skipIf(!conBase)("restricciones de la base (hecho cuando 3)", () => {
  let sql: Base;

  beforeAll(() => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
  });

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
  });

  // Corre `cuerpo` en una transacción que siempre se deshace y devuelve el código del error, o null si no hubo.
  type Tx = Transaccion;
  async function codigoDe(cuerpo: (tx: Tx, ids: { empresa: string; sede: string }) => Promise<void>): Promise<string | null> {
    try {
      await sql.begin(async (tx) => {
        const empresa = randomUUID();
        const sede = randomUUID();
        await tx`insert into empresas (id, nombre, nit) values (${empresa}, 'Empresa de prueba', '000000000-0')`;
        await tx`insert into sedes (id, empresa_id, nombre, municipio, codigo_municipio, centro_costo_wo, bodega_wo)
                 values (${sede}, ${empresa}, 'Sede de prueba', 'Ninguno', '00000', 'CC-PRUEBA', 'BOD-PRUEBA')`;
        await cuerpo(tx, { empresa, sede });
        // Los disparadores diferidos corren al confirmar; aquí se fuerzan antes de deshacer.
        await tx`set constraints all immediate`;
        throw new Deshacer();
      });
    } catch (error) {
      if (error instanceof Deshacer) return null;
      const codigo = (error as { code?: unknown }).code;
      if (typeof codigo === "string") return codigo;
      throw new Error("La base falló sin código de error");
    }
    return null;
  }

  async function documento(
    tx: Tx,
    ids: { empresa: string; sede: string },
    campos: { llave?: string; estado?: string; automatica?: boolean; fecha?: string; clase?: string } = {},
  ): Promise<string> {
    const id = randomUUID();
    const fecha = campos.fecha ?? "2026-10-15";
    const aprobado = campos.automatica === true;
    await tx`
      insert into documentos (id, empresa_id, sede_id, modulo, periodo, fecha, clase, tipo_documento, estado, llave_origen,
                              total_centavos, aprobacion_automatica, aprobado_en)
      values (${id}, ${ids.empresa}, ${ids.sede}, 'compras', ${fecha.slice(0, 7)}, ${fecha}, ${campos.clase ?? "contable"}, 'FC',
              ${campos.estado ?? "en_revision"}, ${campos.llave ?? `prueba:${id}`}, 10000000, ${aprobado},
              ${aprobado ? "2026-10-16T15:00:00Z" : null})`;
    return id;
  }

  async function lineas(tx: Tx, empresa: string, doc: string, debito: number, credito: number): Promise<void> {
    await tx`insert into lineas (empresa_id, documento_id, orden, cuenta, debito_centavos, credito_centavos)
             values (${empresa}, ${doc}, 1, '143505', ${debito}, 0), (${empresa}, ${doc}, 2, '220505', 0, ${credito})`;
  }

  it("insertar un documento contable con líneas descuadradas falla", async () => {
    const codigo = await codigoDe(async (tx, ids) => {
      const doc = await documento(tx, ids);
      await lineas(tx, ids.empresa, doc, 10000000, 9999999);
    });
    expect(codigo).toBe(DESCUADRE);
  });

  it("un documento contable cuadrado sí se guarda", async () => {
    const codigo = await codigoDe(async (tx, ids) => {
      const doc = await documento(tx, ids);
      await lineas(tx, ids.empresa, doc, 10000000, 10000000);
    });
    expect(codigo).toBeNull();
  });

  it("descuadrar un documento ya guardado, cambiando o borrando una línea, falla", async () => {
    const cambiando = await codigoDe(async (tx, ids) => {
      const doc = await documento(tx, ids);
      await lineas(tx, ids.empresa, doc, 10000000, 10000000);
      await tx`set constraints all immediate`;
      await tx`set constraints all deferred`;
      await tx`update lineas set debito_centavos = 500 where documento_id = ${doc} and orden = 1`;
    });
    expect(cambiando).toBe(DESCUADRE);

    const borrando = await codigoDe(async (tx, ids) => {
      const doc = await documento(tx, ids);
      await lineas(tx, ids.empresa, doc, 10000000, 10000000);
      await tx`delete from lineas where documento_id = ${doc} and orden = 2`;
    });
    expect(borrando).toBe(DESCUADRE);
  });

  it("un documento operativo no lleva cuadre", async () => {
    const codigo = await codigoDe(async (tx, ids) => {
      await documento(tx, ids, { clase: "operativo" });
    });
    expect(codigo).toBeNull();
  });

  it("el dinero no admite decimales ni negativos en una línea", async () => {
    const negativo = await codigoDe(async (tx, ids) => {
      const doc = await documento(tx, ids);
      await lineas(tx, ids.empresa, doc, -100, -100);
    });
    expect(negativo).toBe(CHECK);

    const tipos = await sql<{ column_name: string; data_type: string }[]>`
      select column_name, data_type from information_schema.columns
      where table_schema = 'public' and column_name like '%centavos'`;
    expect(tipos.length).toBeGreaterThanOrEqual(4);
    for (const columna of tipos) expect(columna.data_type, columna.column_name).toBe("bigint");
  });

  it("insertar dos documentos con la misma llave de origen falla", async () => {
    const codigo = await codigoDe(async (tx, ids) => {
      await documento(tx, ids, { llave: "cufe:repetido" });
      await documento(tx, ids, { llave: "cufe:repetido" });
    });
    expect(codigo).toBe(LLAVE_DUPLICADA);
  });

  it("la llave de origen queda libre si el documento anterior se descartó", async () => {
    const codigo = await codigoDe(async (tx, ids) => {
      await documento(tx, ids, { llave: "cufe:repetido", estado: "descartado" });
      await documento(tx, ids, { llave: "cufe:repetido" });
    });
    expect(codigo).toBeNull();
  });

  it("el estado de un documento solo admite los ocho del ciclo", async () => {
    const codigo = await codigoDe(async (tx, ids) => {
      await documento(tx, ids, { estado: "enviado" });
    });
    expect(codigo).toBe(CHECK);
  });

  it("insertar en la cola un documento sin aprobar falla", async () => {
    const codigo = await codigoDe(async (tx, ids) => {
      const doc = await documento(tx, ids);
      await lineas(tx, ids.empresa, doc, 10000000, 10000000);
      await tx`insert into cola_salida (empresa_id, documento_id, version, intento, cuerpo)
               values (${ids.empresa}, ${doc}, 1, 1, '{}')`;
    });
    expect(codigo).toBe(COLA_SIN_APROBACION);
  });

  it("un documento en estado aprobado pero sin aprobación registrada tampoco entra a la cola", async () => {
    const codigo = await codigoDe(async (tx, ids) => {
      // Desde B3 las líneas solo cambian con el documento por revisar: primero las líneas, después el estado.
      const doc = await documento(tx, ids);
      await lineas(tx, ids.empresa, doc, 10000000, 10000000);
      await tx`update documentos set estado = 'aprobado' where id = ${doc}`;
      await tx`insert into cola_salida (empresa_id, documento_id, version, intento, cuerpo)
               values (${ids.empresa}, ${doc}, 1, 1, '{}')`;
    });
    expect(codigo).toBe(COLA_SIN_APROBACION);
  });

  it("un documento aprobado, con su aprobación registrada, sí entra a la cola", async () => {
    const codigo = await codigoDe(async (tx, ids) => {
      const doc = await documento(tx, ids);
      await lineas(tx, ids.empresa, doc, 10000000, 10000000);
      // Desde B8 una aprobación automática exige una política activa (CC009): aquí la aprobación queda a nombre
      // de una persona, que es un usuario sembrado. La transacción se deshace.
      const [persona] = await tx<{ id: string }[]>`select id from perfiles order by id limit 1`;
      if (!persona) throw new Error("Falta un usuario sembrado: ENTORNO=pruebas pnpm sembrar");
      await tx`update documentos set estado = 'aprobado', aprobado_por = ${persona.id}, aprobado_en = '2026-10-16T15:00:00Z' where id = ${doc}`;
      await tx`insert into cola_salida (empresa_id, documento_id, version, intento, cuerpo)
               values (${ids.empresa}, ${doc}, 1, 1, '{}')`;
    });
    expect(codigo).toBeNull();
  });

  it("marcar un documento como aprobado solo, sin una política activa que lo cumpla, falla (B8)", async () => {
    const codigo = await codigoDe(async (tx, ids) => {
      const doc = await documento(tx, ids);
      await lineas(tx, ids.empresa, doc, 10000000, 10000000);
      await tx`update documentos set estado = 'aprobado', aprobacion_automatica = true, aprobado_en = '2026-10-16T15:00:00Z' where id = ${doc}`;
    });
    expect(codigo).toBe(APROBACION_SIN_POLITICA);
  });

  it("insertar un documento en un periodo cerrado falla", async () => {
    const codigo = await codigoDe(async (tx, ids) => {
      await tx`insert into periodos (empresa_id, sede_id, modulo, mes, estado, cerrado_en)
               values (${ids.empresa}, ${ids.sede}, 'compras', '2026-09', 'cerrado', '2026-10-08T15:00:00Z')`;
      await documento(tx, ids, { fecha: "2026-09-30" });
    });
    expect(codigo).toBe(PERIODO_CERRADO);
  });

  it("cambiar un documento cuyo periodo se cerró falla, y otro módulo de la misma sede sigue abierto", async () => {
    const cambio = await codigoDe(async (tx, ids) => {
      const doc = await documento(tx, ids, { fecha: "2026-09-30" });
      await tx`insert into periodos (empresa_id, sede_id, modulo, mes, estado, cerrado_en)
               values (${ids.empresa}, ${ids.sede}, 'compras', '2026-09', 'cerrado', '2026-10-08T15:00:00Z')`;
      await tx`update documentos set total_centavos = 1 where id = ${doc}`;
    });
    expect(cambio).toBe(PERIODO_CERRADO);

    const otroModulo = await codigoDe(async (tx, ids) => {
      await tx`insert into periodos (empresa_id, sede_id, modulo, mes, estado, cerrado_en)
               values (${ids.empresa}, ${ids.sede}, 'egresos', '2026-09', 'cerrado', '2026-10-08T15:00:00Z')`;
      await documento(tx, ids, { fecha: "2026-09-30" });
    });
    expect(otroModulo).toBeNull();
  });

  it("el periodo de un documento es el de su fecha", async () => {
    const codigo = await codigoDe(async (tx, ids) => {
      const id = randomUUID();
      await tx`insert into documentos (id, empresa_id, sede_id, modulo, periodo, fecha, tipo_documento, llave_origen, total_centavos)
               values (${id}, ${ids.empresa}, ${ids.sede}, 'compras', '2026-11', '2026-10-31', 'FC', ${id}, 0)`;
    });
    expect(codigo).toBe(CHECK);
  });

  it("la base calcula el periodo en hora de Bogotá", async () => {
    const [fila] = await sql<{ antes: string; despues: string }[]>`
      select periodo_de('2026-11-01T03:59:59Z') as antes, periodo_de('2026-11-01T05:00:00Z') as despues`;
    expect(fila).toEqual({ antes: "2026-10", despues: "2026-11" });
  });

  it("la bitácora no se actualiza ni se borra, ni siquiera con la llave de servicio", async () => {
    for (const accion of ["actualizar", "borrar"] as const) {
      const codigo = await codigoDe(async (tx, ids) => {
        await tx`insert into bitacora (empresa_id, accion, entidad, detalle) values (${ids.empresa}, 'prueba', 'ninguna', '{}')`;
        await tx`set local role service_role`;
        if (accion === "actualizar") await tx`update bitacora set accion = 'otra' where empresa_id = ${ids.empresa}`;
        else await tx`delete from bitacora where empresa_id = ${ids.empresa}`;
      });
      expect(codigo, accion).toBe(SIN_PERMISO);
    }
  });

  it("un parámetro no se edita: se agrega una vigencia", async () => {
    const codigo = await codigoDe(async (tx, ids) => {
      await tx`insert into parametros (empresa_id, clave, valor, unidad, vigente_desde, fuente, estado)
               values (${ids.empresa}, 'prueba.tarifa', '0.01', 'tasa', '2026-01-01', 'Prueba', 'supuesto')`;
      await tx`update parametros set valor = '0.02' where empresa_id = ${ids.empresa}`;
    });
    expect(codigo).toBe(PARAMETRO_NO_SE_EDITA);
  });

  it("la seguridad por fila está activada en todas las tablas y quien no ha ingresado no entra", async () => {
    const sinRls = await sql<{ relname: string }[]>`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`;
    expect(sinRls.map((t) => t.relname)).toEqual([]);

    const tablas = await sql<{ n: number }[]>`
      select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'`;
    expect(tablas[0]?.n).toBeGreaterThanOrEqual(18);

    // Quien no ha ingresado no tiene permiso sobre ninguna tabla. Las políticas de los usuarios llegan en B2.
    const abiertas = await sql<{ table_name: string; grantee: string }[]>`
      select table_name, grantee from information_schema.role_table_grants
      where table_schema = 'public' and grantee = 'anon'`;
    expect(abiertas).toEqual([]);
  });
});
