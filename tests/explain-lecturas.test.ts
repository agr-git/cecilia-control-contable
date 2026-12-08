// R11 · Ninguna lectura nueva del rediseño recorre entera documentos, bitacora ni traspasos (tasks/r11-…md,
// «Hecho cuando» 6). Si el plan natural la recorre porque la tabla es pequeña, con enable_seqscan apagado tiene que
// haber un índice que la sirva. El detalle de cada plan lo imprime `pnpm tsx scripts/explicar.ts`.
//   ENTORNO=pruebas pnpm vitest run tests/explain-lecturas.test.ts
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { explicar, lecturasDelRediseno } from "../scripts/_explicar";
import { MES } from "./_sesion";

const conBase = process.env.ENTORNO === "pruebas";
const usuario = (correo: string): string => {
  const u = MES.usuarios.find((x) => x.correo === correo);
  if (!u) throw new Error(`No está ${correo}`);
  return u.id;
};

describe.skipIf(!conBase)("el EXPLAIN de las lecturas del rediseño (R11)", { timeout: 120_000 }, () => {
  let sql: Base;
  beforeAll(() => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
  });
  afterAll(async () => {
    await sql?.end({ timeout: 5 });
  });

  for (const lectura of lecturasDelRediseno(() => "")) {
    it(`${lectura.funcion} (${lectura.persona}) se sirve con índices en documentos, bitacora y traspasos`, async () => {
      const [l] = lecturasDelRediseno(usuario).filter((x) => x.funcion === lectura.funcion && x.persona === lectura.persona);
      const e = await explicar(sql, l!);
      expect(e.plan).toMatch(/cost=/);
      expect(e.recorridasSinSeq, e.conIndice ?? e.plan).toEqual([]);
    });
  }
});

// R24 · Las lecturas nuevas del modelo de la v3 (parte 1) usan índice: el conteo de aseo y empaques de una sede por
// clase y mes (R34), el calendario de festivos vigente (R37) y las ventas para llevar de una sede en un mes (R34).
// Con enable_seqscan apagado, el plan no puede recorrer la tabla entera.
describe.skipIf(!conBase)("el EXPLAIN de las lecturas nuevas de R24", { timeout: 120_000 }, () => {
  let sql: Base;
  const empresa = MES.empresaId;
  const sede = String(MES.tablas.sedes.find((s) => s.nombre === "Cable")?.id);
  beforeAll(() => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
  });
  afterAll(async () => {
    await sql?.end({ timeout: 5 });
  });
  const lecturas: [string, string, string][] = [
    ["conteos_inventario", "conteo de aseo de una sede, del mes y los anteriores", `select * from conteos_inventario where empresa_id = '${empresa}' and sede_id = '${sede}' and clase = 'aseo' and periodo <= '2026-10' order by periodo`],
    ["parametros", "festivos vigentes a una fecha", `select valor from parametros where empresa_id = '${empresa}' and clave = 'nomina.festivos' and vigente_desde <= '2026-10-12' order by vigente_desde desc limit 1`],
    ["ventas_pos", "ventas para llevar de una sede en un mes", `select llave, renglones from ventas_pos where empresa_id = '${empresa}' and sede_id = '${sede}' and fecha between '2026-10-01' and '2026-10-31' and para_llevar`],
    // R46: Mi sede lee las fuentes de la sede de todos los meses en su primera vuelta (lib/mi-sede.ts, leerMiSede).
    ["fuentes", "las fuentes de una sede, de todos los meses (R46)", `select modulo, tipo, estado, periodo from fuentes where empresa_id = '${empresa}' and sede_id = '${sede}'`],
  ];
  for (const [tabla, nombre, consulta] of lecturas) {
    it(`${nombre} (${tabla}) se sirve con un índice`, async () => {
      let plan = "";
      await sql
        .begin(async (tx) => {
          await tx.unsafe("set local enable_seqscan = off");
          plan = (await tx.unsafe<{ "QUERY PLAN": string }[]>(`explain ${consulta}`)).map((f) => f["QUERY PLAN"]).join("\n");
          throw new Error("deshacer");
        })
        .catch((e: Error) => {
          if (e.message !== "deshacer") throw e;
        });
      expect(plan, plan).not.toMatch(new RegExp(`Seq Scan on ${tabla}\\b`));
      expect(plan).toMatch(/Index/);
    });
  }
});

// R28 · Las cifras del mes por sede del inicio de la dueña (cifras_por_sede, migración 133): una sola lectura, y cada
// tabla que toca (ventas_pos, documentos, cola_salida) se sirve con un índice. Se explica el cuerpo real de la
// función, leído de la base, con la empresa y el mes puestos.
describe.skipIf(!conBase)("el EXPLAIN de las cifras por sede (R28)", { timeout: 120_000 }, () => {
  let sql: Base;
  beforeAll(() => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
  });
  afterAll(async () => {
    await sql?.end({ timeout: 5 });
  });

  it("cifras_por_sede('2026-10') no recorre entera ninguna de sus tablas", async () => {
    const [f] = await sql<{ prosrc: string }[]>`select prosrc from pg_proc where proname = 'cifras_por_sede'`;
    expect(f, "existe la función cifras_por_sede").toBeDefined();
    const cuerpo = f!.prosrc.replaceAll("public.mi_empresa()", `'${MES.empresaId}'::uuid`).replaceAll("p_mes", "'2026-10'::text");
    let plan = "";
    await sql
      .begin(async (tx) => {
        await tx.unsafe("set local enable_seqscan = off");
        plan = (await tx.unsafe<{ "QUERY PLAN": string }[]>(`explain ${cuerpo}`)).map((x) => x["QUERY PLAN"]).join("\n");
        throw new Error("deshacer");
      })
      .catch((e: Error) => {
        if (e.message !== "deshacer") throw e;
      });
    for (const tabla of ["ventas_pos", "documentos", "cola_salida"]) {
      expect(plan, plan).not.toMatch(new RegExp(`Seq Scan on ${tabla}\\b`));
      expect(plan, `${tabla} aparece en el plan`).toMatch(new RegExp(`on ${tabla}\\b`));
    }
    expect(plan).toMatch(/Index/);
  });
});
