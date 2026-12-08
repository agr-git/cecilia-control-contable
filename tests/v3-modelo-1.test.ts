// R24 · Modelo y siembra de la v3, parte 1 (tasks/r24-modelo-y-siembra-personas-inventario-nomina.md), contra la base
// recién sembrada. Todo lo que escribe lo hace dentro de una transacción que se deshace: la base queda como estaba.
//   ENTORNO=pruebas pnpm vitest run tests/v3-modelo-1.test.ts
// El calendario de festivos se compara con la lista publicada, no con un cálculo propio (la Ley 51 de 1983 corre
// casi todos al lunes, y la Ley 2578 sumó en 2026 el de la Virgen de Chiquinquirá). Fuentes consultadas el 26/11/2026:
//   · https://www.festivos.com.co/2025 y https://www.festivos.com.co/ (2026, «19 días»)
//   · https://es.wikipedia.org/wiki/Anexo:Días_festivos_en_Colombia («Festivos del año 2026»)
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base, type Transaccion } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { PARAMETROS } from "../simulador/parametros";

// Copiadas a mano de las fuentes de arriba.
const PUBLICADOS_2025 = [
  "2025-01-01", "2025-01-06", "2025-03-24", "2025-04-17", "2025-04-18", "2025-05-01", "2025-06-02", "2025-06-23", "2025-06-30",
  "2025-07-20", "2025-08-07", "2025-08-18", "2025-10-13", "2025-11-03", "2025-11-17", "2025-12-08", "2025-12-25",
];
const PUBLICADOS_2026 = [
  "2026-01-01", "2026-01-12", "2026-03-23", "2026-04-02", "2026-04-03", "2026-05-01", "2026-05-18", "2026-06-08", "2026-06-15",
  "2026-06-29", "2026-07-13", "2026-07-20", "2026-08-07", "2026-08-17", "2026-10-12", "2026-11-02", "2026-11-16", "2026-12-08", "2026-12-25",
];

describe("R24: el calendario de festivos sembrado es el publicado", () => {
  it("2025 y 2026, día por día, cada año con su vigencia", () => {
    const de = (desde: string): string[] => (PARAMETROS.find((p) => p.clave === "nomina.festivos" && p.desde === desde)?.valor ?? "").split(",");
    expect(de("2025-01-01")).toEqual(PUBLICADOS_2025);
    expect(de("2026-01-01")).toEqual(PUBLICADOS_2026);
  });
});

const conBase = process.env.ENTORNO === "pruebas";

describe.skipIf(!conBase)("R24: el modelo de la v3, parte 1, contra la base sembrada", { timeout: 120_000 }, () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const usuario = (correo: string): string => {
    const u = mes.usuarios.find((x) => x.correo === correo);
    if (!u) throw new Error(`No está ${correo}`);
    return u.id;
  };
  const sede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id);
  const DUENA = usuario("cecilia@cecilia.test");
  const CENTRO_PERSONA = usuario("centro@cecilia.test");
  const CENTRO = sede("Centro");
  const CABLE = sede("Cable");
  let sql: Base;

  // Corre `paso` y deshace todo. Devuelve el código del error, si lo hubo.
  async function yDeshacer(paso: (tx: Transaccion) => Promise<void>): Promise<void> {
    await sql
      .begin(async (tx) => {
        await paso(tx);
        throw new Error("deshacer");
      })
      .catch((e: Error) => {
        if (e.message !== "deshacer") throw e;
      });
  }
  async function codigoDe(tx: Transaccion, consulta: string): Promise<string | null> {
    await tx.unsafe("savepoint intento");
    try {
      await tx.unsafe(consulta);
      await tx.unsafe("release savepoint intento");
      return null;
    } catch (e) {
      await tx.unsafe("rollback to savepoint intento");
      return (e as { code?: string }).code ?? "sin_codigo";
    }
  }
  async function como(tx: Transaccion, quien: string): Promise<void> {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: quien, role: "authenticated" })}, true)`;
    await tx.unsafe("set local role authenticated");
  }

  beforeAll(() => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
  });
  afterAll(async () => {
    await sql?.end({ timeout: 5 });
  });

  it("la persona eliminada no tiene permisos ni sale en la lista; sus permisos se borran", async () => {
    await yDeshacer(async (tx) => {
      await tx`update perfiles set eliminada_en = now(), eliminada_por = ${DUENA}, activo = false where id = ${CENTRO_PERSONA}`;
      const [permisos] = await tx<{ n: number }[]>`select count(*)::int as n from permisos where perfil_id = ${CENTRO_PERSONA}`;
      expect(permisos?.n).toBe(0);
      await como(tx, CENTRO_PERSONA);
      const [puede] = await tx<{ ver: boolean; trabaja: boolean }[]>`select tiene_permiso('compras', ${CENTRO}::uuid, 'ver') as ver, trabaja_en(${CENTRO}::uuid) as trabaja`;
      expect(puede).toEqual({ ver: false, trabaja: false });
      expect(await tx`select id from fuentes limit 1`).toEqual([]);
      await tx.unsafe("reset role");
      await como(tx, DUENA);
      const lista = await tx<{ perfil_id: string }[]>`select perfil_id from personas_de_la_empresa()`;
      expect(lista.map((p) => p.perfil_id)).not.toContain(CENTRO_PERSONA);
      expect(lista.length).toBeGreaterThanOrEqual(5);
    });
  });

  it("eliminar exige quitar el acceso, y la última dueña no se elimina (la base lo hace cumplir)", async () => {
    await yDeshacer(async (tx) => {
      expect(await codigoDe(tx, `update perfiles set eliminada_en = now() where id = '${CENTRO_PERSONA}'`)).toBe("23514");
      expect(await codigoDe(tx, `update perfiles set eliminada_en = now(), activo = false where id = '${DUENA}'`)).toBe("CC016");
    });
  });

  it("una sede que no opera desde un día rechaza documentos con fecha desde ese día y acepta los anteriores", async () => {
    await yDeshacer(async (tx) => {
      await tx`update sedes set cerrada_desde = '2026-10-20' where id = ${CABLE}`;
      const documento = (fecha: string, llave: string): string =>
        `insert into documentos (empresa_id, sede_id, modulo, periodo, fecha, clase, tipo_documento, llave_origen, total_centavos)
         values ('${empresa}', '${CABLE}', 'compras', '2026-10', '${fecha}', 'operativo', 'FC', 'prueba-r24:${llave}', 10000000)`;
      expect(await codigoDe(tx, documento("2026-10-20", "el-dia"))).toBe("CC022");
      expect(await codigoDe(tx, documento("2026-10-25", "despues"))).toBe("CC022");
      expect(await codigoDe(tx, documento("2026-10-19", "antes"))).toBeNull();
      expect(await codigoDe(tx, `update documentos set fecha = '2026-10-21' where llave_origen = 'prueba-r24:antes'`)).toBe("CC022");
      // Las otras sedes siguen como siempre.
      expect(await codigoDe(tx, documento("2026-10-25", "centro").replace(CABLE, CENTRO))).toBeNull();
    });
  });

  it("hay productos de las tres clases y el conteo de octubre de Cable las trae", async () => {
    const clases = await sql<{ clase: string; n: number }[]>`
      select clase_producto as clase, count(*)::int as n from catalogo_wo where empresa_id = ${empresa} and clase_producto is not null group by 1 order by 1`;
    expect(clases).toEqual([{ clase: "aseo", n: 8 }, { clase: "empaque", n: 6 }, { clase: "materia_prima", n: 20 }]);
    const [conteo] = await sql<{ contenido: string }[]>`select contenido from fuentes where sede_id = ${CABLE} and modulo = 'inventarios' and tipo = 'conteo' and periodo = '2026-10'`;
    const codigos = new Set((conteo?.contenido ?? "").trim().split("\n").slice(1).map((l) => l.split(",")[1]));
    const delCatalogo = await sql<{ codigo: string }[]>`select codigo from catalogo_wo where empresa_id = ${empresa} and clase_producto is not null`;
    expect(delCatalogo.filter((c) => !codigos.has(c.codigo))).toEqual([]);
    expect(await sql`select 1 from catalogo_wo where empresa_id = ${empresa} and tipo <> 'producto' and clase_producto is not null`).toEqual([]);
  });

  it("los tiquetes para llevar traen su empaque: el plato dice cuál, y la venta leída se marca sola", async () => {
    const platos = await sql<{ nombre: string; empaques: { producto: string; cantidad: number }[] | null }[]>`
      select nombre, datos->'empaques' as empaques from catalogo_wo where empresa_id = ${empresa} and datos->>'clase' = 'plato' order by codigo`;
    expect(platos.filter((p) => (p.empaques ?? []).length > 0).length).toBeGreaterThanOrEqual(8);
    const [doble] = await sql<{ n: number }[]>`
      select count(*)::int as n from doble_wo.ventas_pos v where exists (select 1 from jsonb_array_elements(v.cuerpo->'reglones') r where (r->>'paraLlevar')::int > 0)`;
    expect(doble?.n ?? 0).toBeGreaterThan(50);
    await yDeshacer(async (tx) => {
      const venta = (llave: string, renglones: unknown[]): string =>
        `insert into ventas_pos (empresa_id, llave, origen, sede_id, periodo, fecha, base_centavos, impoconsumo_centavos, propina_centavos, total_centavos, renglones)
         values ('${empresa}', '${llave}', 'wo_pos', '${CENTRO}', '2026-10', '2026-10-05', 0, 0, 0, 0, '${JSON.stringify(renglones)}'::jsonb)`;
      await tx.unsafe(venta("prueba-r24:llevar", [{ plato: "Bandeja paisa", cantidad: 2, para_llevar: 1 }]));
      await tx.unsafe(venta("prueba-r24:mesa", [{ plato: "Bandeja paisa", cantidad: 2 }]));
      const filas = await tx<{ llave: string; para_llevar: boolean }[]>`select llave, para_llevar from ventas_pos where llave like 'prueba-r24:%' order by llave`;
      expect(filas).toEqual([{ llave: "prueba-r24:llevar", para_llevar: true }, { llave: "prueba-r24:mesa", para_llevar: false }]);
    });
  });

  it("la novedad de horas trae jornada, y si fue dominical o festiva lo deduce la base del calendario", async () => {
    await yDeshacer(async (tx) => {
      const novedad = (fecha: string, tipo: string, jornada: string | null, minutos: number | null, dias: number | null): string =>
        `insert into novedades_nomina (empresa_id, sede_id, periodo, empleado, tipo, fecha, minutos, dias, jornada)
         values ('${empresa}', '${CENTRO}', '${fecha.slice(0, 7)}', '1000000002', '${tipo}', '${fecha}', ${minutos ?? "null"}, ${dias ?? "null"}, ${jornada ? `'${jornada}'` : "null"})`;
      for (const [fecha, jornada] of [["2026-10-12", "nocturna"], ["2026-10-13", "diurna"], ["2026-10-18", "diurna"], ["2026-07-13", "diurna"]] as const) {
        expect(await codigoDe(tx, novedad(fecha, "horas_extra", jornada, 120, null)), fecha).toBeNull();
      }
      const filas = await tx<{ fecha: string; jornada: string; festivo: boolean }[]>`
        select fecha::text, jornada, dominical_o_festivo as festivo from novedades_nomina where empresa_id = ${empresa} and fecha in ('2026-10-12', '2026-10-13', '2026-10-18', '2026-07-13') order by fecha`;
      expect(filas).toEqual([
        { fecha: "2026-07-13", jornada: "diurna", festivo: true },
        { fecha: "2026-10-12", jornada: "nocturna", festivo: true },
        { fecha: "2026-10-13", jornada: "diurna", festivo: false },
        { fecha: "2026-10-18", jornada: "diurna", festivo: true },
      ]);
      // Un recargo nocturno no es de día, y una ausencia no tiene jornada.
      expect(await codigoDe(tx, novedad("2026-10-14", "recargo_nocturno", "diurna", 60, null))).toBe("23514");
      expect(await codigoDe(tx, novedad("2026-10-14", "ausencia", "diurna", null, 1))).toBe("23514");
    });
  });

  it("los festivos de la base son los publicados, y las prestaciones tienen sus parámetros", async () => {
    const filas = await sql<{ desde: string; valor: string; estado: string }[]>`
      select vigente_desde::text as desde, valor, estado from parametros where empresa_id = ${empresa} and clave = 'nomina.festivos' order by vigente_desde`;
    expect(filas.map((f) => [f.desde, f.valor.split(",")])).toEqual([["2025-01-01", PUBLICADOS_2025], ["2026-01-01", PUBLICADOS_2026]]);
    const [prestaciones] = await sql<{ n: number }[]>`
      select count(*)::int as n from parametros where empresa_id = ${empresa}
        and clave in ('nomina.prima.dias_por_semestre', 'nomina.prima.meses_de_pago', 'nomina.cesantias.dias_por_anio', 'nomina.cesantias.consignar_hasta',
                      'nomina.intereses_cesantias.pagar_hasta', 'nomina.prestaciones.divisor_dias', 'nomina.intereses_cesantias')`;
    expect(prestaciones?.n).toBe(7);
  });

  it("las sedes traen «tiene aviso», y el conteo de la historia solo lo lee quien ve inventarios de esa sede", async () => {
    const sedes = await sql<{ nombre: string; tiene_aviso: boolean; cerrada_desde: string | null }[]>`
      select nombre, tiene_aviso, cerrada_desde::text from sedes where empresa_id = ${empresa} order by nombre`;
    expect(sedes).toEqual([
      { nombre: "Cable", tiene_aviso: true, cerrada_desde: null },
      { nombre: "Centro", tiene_aviso: true, cerrada_desde: null },
      { nombre: "Circunvalar", tiene_aviso: false, cerrada_desde: null },
    ]);
    await yDeshacer(async (tx) => {
      for (const [s, producto] of [[CENTRO, "A001"], [CABLE, "A001"]] as const) {
        await tx`insert into conteos_inventario (empresa_id, sede_id, periodo, fecha, producto, clase, cantidad_milesimas, entradas_milesimas, unidad)
                 values (${empresa}, ${s}, '2026-09', '2026-09-30', ${producto}, 'aseo', 5000, 2000, 'und')`;
      }
      await como(tx, CENTRO_PERSONA);
      const vistos = await tx<{ sede_id: string }[]>`select sede_id from conteos_inventario where periodo = '2026-09'`;
      expect(vistos.map((v) => v.sede_id)).toEqual([CENTRO]);
      expect(await codigoDe(tx, `insert into conteos_inventario (empresa_id, sede_id, periodo, fecha, producto, clase, cantidad_milesimas, unidad) values ('${empresa}', '${CENTRO}', '2026-08', '2026-08-31', 'A002', 'aseo', 1000, 'und')`)).toBe("42501");
    });
  });
});
