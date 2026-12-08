// Encargo del 25/11/2026 (respuestas de Alejo del 24/11 y los huecos de R17), migración 118:
//   D92 · el aviso del enlace de la dueña: quien puso una contraseña nueva con un enlace que copió la dueña lo ve en
//         su próximo ingreso, una vez, y queda en la bitácora;
//   D95 · el segundo conteo de la caja del mismo día queda marcado (vino después de ver la diferencia) y la auxiliar
//         lo ve con su motivo («caja_contada_otra_vez»);
//   R17 · «Completar N soportes» en «Te falta hoy» (te_falta_hoy trae los soportes de la sede por completar) y el
//         archivo con error dice cuál fue el error (te_falta_hoy y lo_que_mande traen la razón).
// Escribe en la base de pruebas solo dentro de transacciones que siempre se deshacen: no deja nada.
//   ENTORNO=pruebas pnpm vitest run tests/respuestas-alejo.test.ts
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generarMes } from "../simulador/index";
import { abrirBase, type Base, type Transaccion } from "../scripts/_base";

const conBase = process.env.ENTORNO === "pruebas";

class Deshacer extends Error {}

describe.skipIf(!conBase)("respuestas de Alejo del 24/11 y huecos de R17 (migración 118)", { timeout: 90_000 }, () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const idDe = (correo: string): string => {
    const u = mes.usuarios.find((x) => x.correo === correo);
    if (!u) throw new Error(`No está sembrado ${correo}`);
    return u.id;
  };
  const sede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  const DUENA = "cecilia@cecilia.test";
  const CONTADOR = "contador@cecilia.test";
  const CABLE = "cable@cecilia.test";
  let sql: Base;
  beforeAll(() => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
  });
  afterAll(async () => {
    await sql?.end({ timeout: 5 });
  });

  const como = async (tx: Transaccion, correo: string): Promise<void> => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: idDe(correo), role: "authenticated" })}, true)`;
    await tx`set local role authenticated`;
  };
  const comoBase = async (tx: Transaccion): Promise<void> => {
    await tx`reset role`;
  };
  // Corre `hacer` en una transacción que siempre se deshace.
  async function deshecho(hacer: (tx: Transaccion) => Promise<void>): Promise<void> {
    try {
      await sql.begin(async (tx) => {
        await hacer(tx);
        throw new Deshacer();
      });
    } catch (error) {
      if (!(error instanceof Deshacer)) throw error;
    }
  }
  const huella = (n: number): string => n.toString(16).padStart(64, "0");

  // --- D92 ------------------------------------------------------------------------------------------------------

  const enlaceUsado = async (tx: Transaccion, para: string, tipo: "contrasena" | "invitacion", creadoPor: string | null, horasAtras: number, n: number): Promise<string> => {
    const [e] = await tx<{ id: string }[]>`insert into enlaces_de_acceso (empresa_id, perfil_id, tipo, huella, creado_por, creado_en, vence_en, usado_en)
      values (${empresa}, ${idDe(para)}, ${tipo}, ${huella(n)}, ${creadoPor}, now() - make_interval(hours => ${horasAtras + 1}), now() + interval '20 hours' - make_interval(hours => ${horasAtras + 1}), now() - make_interval(hours => ${horasAtras}))
      returning id`;
    return String(e?.id);
  };

  it("D92: el contador ve en su próximo ingreso que su contraseña se cambió con un enlace de la dueña, una sola vez", async () => {
    let visto: readonly { enlace_id: string; quien: string; usado_en: Date }[] = [];
    let despues: readonly unknown[] = [];
    let otraVez = -1;
    let anotado = -1;
    let alVer = -1;
    await deshecho(async (tx) => {
      const id = await enlaceUsado(tx, CONTADOR, "contrasena", idDe(DUENA), 2, 9_201);
      await como(tx, CONTADOR);
      await tx`select aviso_de_enlace_al_entrar(false)`;
      visto = await tx`select enlace_id, quien, usado_en from mi_aviso_de_enlace()`;
      await tx`select aviso_de_enlace_visto(${id})`;
      despues = await tx`select * from mi_aviso_de_enlace()`;
      const [r] = await tx<{ n: number }[]>`select aviso_de_enlace_al_entrar(false) as n`;
      otraVez = r?.n ?? -1;
      await comoBase(tx);
      const [b] = await tx<{ n: number }[]>`select count(*)::int as n from bitacora where entidad_id = ${id} and accion = 'enlace.avisar' and quien = ${idDe(CONTADOR)}`;
      anotado = b?.n ?? -1;
      const [v] = await tx<{ n: number }[]>`select count(*)::int as n from bitacora where entidad_id = ${id} and accion = 'enlace.aviso_visto'`;
      alVer = v?.n ?? -1;
    });
    expect(visto).toHaveLength(1);
    expect(visto[0]?.quien).toMatch(/\(dueña\)$/);
    expect(despues).toEqual([]);
    expect(otraVez).toBe(0);
    expect(anotado).toBe(1);
    expect(alVer).toBe(1);
  });

  it("D92: el ingreso que hace el mismo enlace no lo avisa; el siguiente sí", async () => {
    let conElEnlace: readonly unknown[] = [];
    let enElSiguiente: readonly unknown[] = [];
    await deshecho(async (tx) => {
      await enlaceUsado(tx, CONTADOR, "contrasena", idDe(DUENA), 0, 9_202);
      await como(tx, CONTADOR);
      await tx`select aviso_de_enlace_al_entrar(true)`;
      conElEnlace = await tx`select * from mi_aviso_de_enlace()`;
      await tx`select aviso_de_enlace_al_entrar(false)`;
      enElSiguiente = await tx`select * from mi_aviso_de_enlace()`;
    });
    expect(conElEnlace).toEqual([]);
    expect(enElSiguiente).toHaveLength(1);
  });

  it("D92: si entra con otro enlace, ve el aviso del anterior; el aviso sale en un solo ingreso", async () => {
    let conOtroEnlace = 0;
    let alTercero: readonly unknown[] = [];
    await deshecho(async (tx) => {
      await enlaceUsado(tx, CONTADOR, "contrasena", idDe(DUENA), 5, 9_203);
      await enlaceUsado(tx, CONTADOR, "contrasena", idDe(DUENA), 0, 9_204);
      await como(tx, CONTADOR);
      await tx`select aviso_de_enlace_al_entrar(true)`;
      conOtroEnlace = (await tx`select * from mi_aviso_de_enlace()`).length;
      // Tercer ingreso sin haber dicho «Entendido»: el aviso de antes ya salió; sale el del segundo enlace.
      await tx`select aviso_de_enlace_al_entrar(false)`;
      alTercero = await tx`select * from mi_aviso_de_enlace()`;
    });
    expect(conOtroEnlace).toBe(1);
    expect(alTercero).toHaveLength(1);
  });

  it("D92: una invitación o un enlace de soporte (sin dueña) no dan aviso", async () => {
    let filas: readonly unknown[] = ["sin correr"];
    await deshecho(async (tx) => {
      await enlaceUsado(tx, CONTADOR, "invitacion", idDe(DUENA), 3, 9_205);
      await enlaceUsado(tx, CONTADOR, "contrasena", null, 2, 9_206);
      await como(tx, CONTADOR);
      await tx`select aviso_de_enlace_al_entrar(false)`;
      filas = await tx`select * from mi_aviso_de_enlace()`;
    });
    expect(filas).toEqual([]);
  });

  it("D92: nadie marca como visto el aviso de otra persona", async () => {
    let filas: readonly unknown[] = [];
    await deshecho(async (tx) => {
      const id = await enlaceUsado(tx, CONTADOR, "contrasena", idDe(DUENA), 2, 9_207);
      await como(tx, CONTADOR);
      await tx`select aviso_de_enlace_al_entrar(false)`;
      await comoBase(tx);
      await como(tx, DUENA);
      await tx`select aviso_de_enlace_visto(${id})`;
      await comoBase(tx);
      await como(tx, CONTADOR);
      filas = await tx`select * from mi_aviso_de_enlace()`;
    });
    expect(filas).toHaveLength(1);
  });

  // --- D95 ------------------------------------------------------------------------------------------------------

  it("D95: el segundo conteo del mismo día queda marcado; el primero no", async () => {
    let conteos: readonly { contado_centavos: string; despues_de_ver_la_diferencia: boolean }[] = [];
    let respuesta: Record<string, unknown> = {};
    let enLaBitacora: unknown = null;
    await deshecho(async (tx) => {
      const [h] = await tx<{ ayer: string }[]>`select ((now() at time zone 'America/Bogota')::date - 1)::text as ayer`;
      const ayer = String(h?.ayer);
      await tx`delete from arqueos_caja where sede_id = ${sede("Cable")} and fecha = ${ayer}`;
      await como(tx, CABLE);
      await tx`select caja_cuadrar(${sede("Cable")}, ${ayer}, 100000000, '')`;
      const [r] = await tx<{ r: Record<string, unknown> }[]>`select caja_cuadrar(${sede("Cable")}, ${ayer}, 98800000, '') as r`;
      respuesta = r?.r ?? {};
      conteos = await tx`select contado_centavos::text, despues_de_ver_la_diferencia from arqueos_caja where sede_id = ${sede("Cable")} and fecha = ${ayer} order by reemplaza nulls first`;
      await comoBase(tx);
      const [b] = await tx<{ d: unknown }[]>`select detalle -> 'despues_de_ver_la_diferencia' as d from bitacora where entidad_id = ${String(respuesta.id)}`;
      enLaBitacora = b?.d;
    });
    expect(conteos.map((c) => c.despues_de_ver_la_diferencia)).toEqual([false, true]);
    expect(respuesta.despues_de_ver_la_diferencia).toBe(true);
    expect(enLaBitacora).toBe(true);
  });

  it("D95: «Caja contada otra vez» es un motivo de la lista cerrada y se cierra solo como los demás de la caja", async () => {
    let codigo = "";
    await deshecho(async (tx) => {
      try {
        await tx`insert into excepciones (empresa_id, sede_id, modulo, periodo, motivo, detalle, siguiente_accion, llave)
                 values (${empresa}, ${sede("Cable")}, 'conciliacion', '2026-11', 'caja_contada_otra_vez', '{}', 'Revisar', 'prueba:caja_contada_otra_vez')`;
        codigo = "ok";
      } catch (error) {
        codigo = String((error as { code?: string }).code);
      }
    });
    expect(codigo).toBe("ok");
    const [f] = await sql<{ def: string }[]>`select pg_get_functiondef('caja_cerrar_resueltas(text, uuid[], text[])'::regprocedure) as def`;
    expect(f?.def).toContain("caja_contada_otra_vez");
  });

  // --- R17 ------------------------------------------------------------------------------------------------------

  const soporte = async (tx: Transaccion, cargadoPor: string, estado = "por_completar"): Promise<string> => {
    const [s] = await tx<{ id: string }[]>`insert into soportes (empresa_id, sede_id, origen, estado, datos, cargado_por, cargado_en)
      values (${empresa}, ${sede("Cable")}, 'sede', ${estado}, '{"concepto":"Prueba R17"}', ${idDe(cargadoPor)}, now() - interval '1 day') returning id`;
    return String(s?.id);
  };

  it("R17: «Te falta hoy» de Brayan trae los soportes que subió y le faltan datos, no los de otros ni los listos", async () => {
    let mios: string[] = [];
    let ids: string[] = [];
    let fuera: string[] = ["sin correr"];
    let todos: string[] = ["sin correr"];
    await deshecho(async (tx) => {
      const uno = await soporte(tx, CABLE);
      const dos = await soporte(tx, CABLE);
      const decidido = await soporte(tx, CABLE, "por_decidir");
      const deOtra = await soporte(tx, "auxiliar@cecilia.test");
      ids = [uno, dos].sort();
      fuera = [decidido, deOtra];
      await como(tx, CABLE);
      const filas = await tx<{ objeto_id: string }[]>`select objeto_id from te_falta_hoy() where tipo = 'soporte_por_completar' and objeto_id = any (${ids})`;
      const todas = await tx<{ objeto_id: string }[]>`select objeto_id from te_falta_hoy() where tipo = 'soporte_por_completar'`;
      mios = filas.map((f) => String(f.objeto_id)).sort();
      todos = todas.map((f) => String(f.objeto_id));
    });
    expect(mios).toEqual(ids);
    expect(fuera.filter((id) => todos.includes(id))).toEqual([]);
  });

  it("R17: Brayan completa el soporte que subió; el de otra persona, no", async () => {
    let propio = "";
    let ajeno = "";
    await deshecho(async (tx) => {
      const mio = await soporte(tx, CABLE);
      const otro = await soporte(tx, "auxiliar@cecilia.test");
      await como(tx, CABLE);
      await tx`savepoint antes`;
      try {
        await tx`select soporte_completar(${mio}, null, '{"concepto":"Prueba R17","proveedor_nombre":"Ferretería","valor":"4500000"}', '{}', '{}')`;
        propio = "ok";
      } catch (error) {
        propio = String((error as { code?: string }).code);
        await tx`rollback to savepoint antes`;
      }
      await tx`savepoint antes2`;
      try {
        await tx`select soporte_completar(${otro}, null, '{"concepto":"Prueba R17"}', '{}', '{}')`;
        ajeno = "ok";
      } catch (error) {
        ajeno = String((error as { code?: string }).code);
        await tx`rollback to savepoint antes2`;
      }
    });
    expect(propio).toBe("ok");
    expect(ajeno).toBe("42501");
  });

  it("R17: el archivo con error dice la razón en «Te falta hoy» y en lo que mandó", async () => {
    let enTeFalta: Record<string, unknown> | undefined;
    let enLoQueMande: Record<string, unknown> | undefined;
    await deshecho(async (tx) => {
      const [f] = await tx<{ id: string }[]>`insert into fuentes (empresa_id, sede_id, modulo, periodo, tipo, nombre, formato, contenido, huella, estado, cargada_por)
        values (${empresa}, ${sede("Cable")}, 'inventarios', '2026-11', 'ventas', 'ventas-prueba-r17.csv', 'csv', 'x', ${huella(9_301)}, 'con_error', ${idDe(CABLE)}) returning id`;
      await tx`insert into excepciones (empresa_id, sede_id, modulo, periodo, fuente_id, motivo, detalle, siguiente_accion, llave)
        values (${empresa}, ${sede("Cable")}, 'inventarios', '2026-11', ${f?.id ?? null}, 'fuente_ilegible', '{"archivo":"ventas-prueba-r17.csv","razon":"Le falta la columna forma_pago"}', 'Cárguelo otra vez', 'prueba:r17:fuente')`;
      await como(tx, CABLE);
      const [t] = await tx<{ detalle: Record<string, unknown> }[]>`select detalle from te_falta_hoy() where tipo = 'archivo_con_error' and objeto_id = ${f?.id ?? null}`;
      enTeFalta = t?.detalle;
      const [m] = await tx<{ detalle: Record<string, unknown> }[]>`select detalle from lo_que_mande(((now() at time zone 'America/Bogota')::date - 3)) where objeto = 'fuente' and objeto_id = ${f?.id ?? null}`;
      enLoQueMande = m?.detalle;
    });
    expect(enTeFalta?.razon).toBe("Le falta la columna forma_pago");
    expect(enTeFalta?.motivo).toBe("fuente_ilegible");
    expect(enLoQueMande?.razon).toBe("Le falta la columna forma_pago");
  });
});
