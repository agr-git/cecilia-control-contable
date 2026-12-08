// R29 (issue #3): los pasos del recorrido que hasta R28 solo hacía una prueba, como comandos.
//   ENTORNO=pruebas pnpm demo:paso 3b    World Office (el doble) causa la compra del botiquín del mayorista de Cable
//   ENTORNO=pruebas pnpm demo:paso 14b   en World Office (el doble) se reprocesan los documentos DIAN pendientes
//   ENTORNO=pruebas pnpm demo:paso extintor   World Office (el doble) causa otra compra de Surtimax con el extintor
//     (D199, opción A; para la escena 3a del video corto: la regla del extintor corrige la compra siguiente)
// Lo puro corre siempre; lo que escribe en la base, solo con ENTORNO=pruebas. Corre el comando de verdad y deja el doble
// como estaba: borra la compra del botiquín si la causó la prueba y devuelve a «Error al crear» las que reprocesó.
//   ENTORNO=pruebas pnpm vitest run tests/demo-paso.test.ts
import { spawnSync } from "node:child_process";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { BOTIQUIN, CUENTA_DEL_EXTINTOR, EXTINTOR, ID_DE_LA_SEGUNDA_DEL_EXTINTOR, ID_DEL_BOTIQUIN, pasoPedido, PASOS_DEL_DEMO, segundaDelExtintor } from "../scripts/_demo-paso";
import { generarMes } from "../simulador/index";

const conBase = process.env.ENTORNO === "pruebas";

const correr = (...argumentos: string[]): { codigo: number | null; salida: string } => {
  const corrida = spawnSync("pnpm", ["--silent", "demo:paso", ...argumentos], { encoding: "utf8", env: { ...process.env, ENTORNO: "pruebas" }, timeout: 180_000 });
  return { codigo: corrida.status, salida: `${corrida.stdout}\n${corrida.stderr}` };
};

describe("los pasos del demo como comandos (R29, #3)", () => {
  it("entiende 3b, 14b y extintor, y rechaza cualquier otro paso", () => {
    expect(PASOS_DEL_DEMO).toEqual(["3b", "14b", "extintor"]);
    expect(pasoPedido(["node", "demo-paso.ts", "3b"])).toBe("3b");
    expect(pasoPedido(["node", "demo-paso.ts", "Extintor"])).toBe("extintor");
    expect(pasoPedido(["node", "demo-paso.ts", "14B"])).toBe("14b");
    expect(pasoPedido(["node", "demo-paso.ts"])).toBeNull();
    expect(pasoPedido(["node", "demo-paso.ts", "7"])).toBeNull();
  });

  it("sin ENTORNO=pruebas no escribe nada y lo dice", () => {
    const sinEntorno = { ...process.env };
    delete sinEntorno.ENTORNO;
    const corrida = spawnSync("pnpm", ["--silent", "demo:paso", "3b"], { encoding: "utf8", env: sinEntorno, timeout: 60_000 });
    expect(corrida.status).not.toBe(0);
    expect(`${corrida.stdout}${corrida.stderr}`).toMatch(/ENTORNO/);
  });

  it("un paso que no existe sale con error y dice cuáles hay", () => {
    const { codigo, salida } = correr("7");
    expect(codigo).not.toBe(0);
    expect(salida).toContain("3b");
    expect(salida).toContain("14b");
    expect(salida).toContain("extintor");
  });

  // D199, opción A (Alejo, 04/12/2026: «Sí, siémbrala»): otra compra de Surtimax de Cable, con el extintor en el
  // producto genérico, después de SM-1519 y por revisar. No toca la del botiquín (paso 3b).
  it("extintor: la segunda compra del extintor es otra factura de Surtimax de Cable, posterior a SM-1519, con el extintor y sin el botiquín", () => {
    const mes = generarMes();
    const primera = mes.doble.comprasDian.find((c) => c.reglones.some((r) => r.concepto === EXTINTOR));
    expect(primera, "la compra sembrada del extintor").toBeDefined();
    const segunda = segundaDelExtintor(mes);
    expect(segunda.id).toBe(ID_DE_LA_SEGUNDA_DEL_EXTINTOR);
    expect(segunda.id).not.toBe(ID_DEL_BOTIQUIN);
    expect(mes.doble.comprasDian.some((c) => c.id === segunda.id), "un id que la siembra no usa").toBe(false);
    expect(segunda.estado).toBe("causada");
    expect(segunda.sede).toBe("cable");
    expect(segunda.idTerceroExterno).toBe(primera!.idTerceroExterno);
    expect(segunda.prefijoExterno).toBe("SM");
    expect(`${segunda.prefijoExterno}-${segunda.numeroExterno}`).toBe("SM-1588");
    const numeros = mes.doble.comprasDian.map((c) => `${c.prefijoExterno}-${c.numeroExterno}`);
    expect(numeros).not.toContain("SM-1588");
    expect(mes.doble.comprasDian.some((c) => c.numero === segunda.numero)).toBe(false);
    expect(mes.doble.comprasDian.some((c) => c.cufe === segunda.cufe)).toBe(false);
    expect(segunda.fecha > primera!.fecha, "va después de SM-1519").toBe(true);
    expect(segunda.fecha.startsWith("2026-10-")).toBe(true);
    expect(segunda.reglones.map((r) => r.concepto)).toContain(EXTINTOR);
    expect(segunda.reglones.map((r) => r.concepto)).not.toContain(BOTIQUIN);
    // El extintor, con el mismo producto (el genérico, sin contabilización) que en SM-1519; y los mismos montos.
    const delExtintor = (c: typeof segunda) => c.reglones.find((r) => r.concepto === EXTINTOR)!;
    expect(delExtintor(segunda).idInventario).toBe(delExtintor(primera!).idInventario);
    expect(segunda.valorTotal).toBe(primera!.valorTotal);
    expect(new Set(segunda.reglones.map((r) => r.id)).size).toBe(segunda.reglones.length);
    expect(segunda.historia).toBeNull();
  });

  // [S] La cuenta a la que el contador corrige el extintor (D199; la dice un contador): un gasto diverso, no la de
  // mantenimiento que copia el historial de la recarga. Tiene que estar en el catálogo para poder elegirla.
  it("extintor: la cuenta a la que se corrige el extintor está en el catálogo de World Office y no es la que sugiere el historial", () => {
    const mes = generarMes();
    expect(CUENTA_DEL_EXTINTOR.codigo).toBe("519595");
    expect(CUENTA_DEL_EXTINTOR.codigo).not.toBe("514525");
    expect(mes.doble.cuentas.find((c) => c.codigo === CUENTA_DEL_EXTINTOR.codigo)?.nombre).toBe(CUENTA_DEL_EXTINTOR.nombre);
  });
});

describe.skipIf(!conBase)("los pasos del demo contra la base (R29, #3)", { timeout: 240_000 }, () => {
  const mes = generarMes();
  const enError = mes.doble.comprasDian.filter((c) => c.estado === "error_al_crear");
  let sql: Base;
  const secretos: [string, string][] = [];
  let botiquinYaEstaba = false;
  let extintorYaEstaba = false;
  let reprocesadas: number[] = [];

  const sinSecretos = (salida: string): void => {
    for (const [nombre, valor] of secretos) expect(salida.includes(valor), `la salida trae ${nombre}`).toBe(false);
  };

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    for (const nombre of ["WO_API_TOKEN", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_DB_URL", "DEMO_PASSWORD", "ANTHROPIC_API_KEY"]) {
      const valor = process.env[nombre];
      if (valor && valor.length >= 6) secretos.push([nombre, valor]);
    }
    expect(secretos.map(([n]) => n)).toContain("WO_API_TOKEN");
    sql = abrirBase();
    const [ya] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.compras_dian where id = ${ID_DEL_BOTIQUIN}`;
    botiquinYaEstaba = (ya?.n ?? 0) > 0;
    const [yaDelExtintor] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.compras_dian where id = ${ID_DE_LA_SEGUNDA_DEL_EXTINTOR}`;
    extintorYaEstaba = (yaDelExtintor?.n ?? 0) > 0;
    const antes = await sql<{ id: number }[]>`select id::int from doble_wo.compras_dian where estado = 'error_al_crear'`;
    reprocesadas = antes.map((f) => f.id);
  }, 60_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      if (!botiquinYaEstaba) await sql`delete from doble_wo.compras_dian where id = ${ID_DEL_BOTIQUIN}`;
      if (!extintorYaEstaba) await sql`delete from doble_wo.compras_dian where id = ${ID_DE_LA_SEGUNDA_DEL_EXTINTOR}`;
      if (reprocesadas.length > 0) await sql`update doble_wo.compras_dian set estado = 'error_al_crear' where id in ${sql(reprocesadas)}`;
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  it("3b: el doble causa la compra del botiquín del mayorista de Cable, sin imprimir el token; otra vez, dice que ya estaba", async () => {
    const una = correr("3b");
    expect(una.codigo, una.salida).toBe(0);
    sinSecretos(una.salida);
    expect(una.salida).toContain(BOTIQUIN);
    expect(una.salida).toContain("Leer de World Office y procesar");
    const filas = await sql<{ estado: string; reglones: string }[]>`select estado, cuerpo::text as reglones from doble_wo.compras_dian where id = ${ID_DEL_BOTIQUIN}`;
    expect(filas).toHaveLength(1);
    expect(filas[0]?.estado).toBe("causada");
    expect(filas[0]?.reglones).toContain(BOTIQUIN);
    const otra = correr("3b");
    expect(otra.codigo, otra.salida).toBe(0);
    sinSecretos(otra.salida);
    expect(otra.salida).toContain("ya estaba");
    const [n] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.compras_dian where id = ${ID_DEL_BOTIQUIN}`;
    expect(n?.n).toBe(1);
  });

  it("extintor: el doble causa la segunda compra del extintor de Surtimax, sin imprimir el token; otra vez, dice que ya estaba", async () => {
    const una = correr("extintor");
    expect(una.codigo, una.salida).toBe(0);
    sinSecretos(una.salida);
    expect(una.salida).toContain("SM-1588");
    expect(una.salida).toContain(EXTINTOR);
    expect(una.salida).toContain("Leer de World Office y procesar");
    const filas = await sql<{ estado: string; fecha: string; cuerpo: string }[]>`select estado, fecha::text as fecha, cuerpo::text as cuerpo from doble_wo.compras_dian where id = ${ID_DE_LA_SEGUNDA_DEL_EXTINTOR}`;
    expect(filas).toHaveLength(1);
    expect(filas[0]?.estado).toBe("causada");
    expect(filas[0]?.fecha).toBe(segundaDelExtintor(generarMes()).fecha);
    expect(filas[0]?.cuerpo).toContain(EXTINTOR);
    expect(filas[0]?.cuerpo).not.toContain(BOTIQUIN);
    const otra = correr("extintor");
    expect(otra.codigo, otra.salida).toBe(0);
    sinSecretos(otra.salida);
    expect(otra.salida).toContain("ya estaba");
    const [n] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.compras_dian where id = ${ID_DE_LA_SEGUNDA_DEL_EXTINTOR}`;
    expect(n?.n).toBe(1);
  });

  it("14b: el doble reprocesa las dos de Circunvalar en «Error al crear», sin imprimir el token; otra vez, no queda ninguna", async () => {
    expect(enError.length).toBe(2);
    const una = correr("14b");
    expect(una.codigo, una.salida).toBe(0);
    sinSecretos(una.salida);
    for (const c of enError) expect(una.salida).toContain(`${c.prefijoExterno}-${c.numeroExterno}`);
    expect(una.salida).toContain("Revisar si World Office ya la causó");
    const quedan = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.compras_dian where estado = 'error_al_crear'`;
    expect(quedan[0]?.n).toBe(0);
    const otra = correr("14b");
    expect(otra.codigo, otra.salida).toBe(0);
    sinSecretos(otra.salida);
    expect(otra.salida).toContain("No queda ninguna");
  });
});
