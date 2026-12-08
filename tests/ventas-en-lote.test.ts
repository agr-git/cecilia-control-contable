// Encargo del 24/11/2026 (D93, migración 114): guardar la lectura de ventas (ventas_guardar_lectura) en lote. Con
// la instancia de pruebas lenta, el recorrido fila por fila (un permiso y un insert por venta, unas 200 por mes) se
// pasaba del tope de tiempo del rol de la aplicación (57014) y detenía `pnpm demo`. La regla no cambia: quien no
// procesa conciliación ni inventarios de la sede no guarda nada; lo ya guardado no se cuenta otra vez; una fuente
// solo nace con llaves que esta misma lectura guardó.
// Escribe en la base de pruebas dentro de una transacción que siempre se deshace:
//   ENTORNO=pruebas pnpm vitest run tests/ventas-en-lote.test.ts
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generarMes } from "../simulador/index";
import { abrirBase, type Base, type Transaccion } from "../scripts/_base";

const conBase = process.env.ENTORNO === "pruebas";

class Deshacer extends Error {}

describe.skipIf(!conBase)("guardar la lectura de ventas en lote (migración 114)", { timeout: 60_000 }, () => {
  const mes = generarMes();
  const idDe = (correo: string): string => {
    const u = mes.usuarios.find((x) => x.correo === correo);
    if (!u) throw new Error(`No está sembrado ${correo}`);
    return u.id;
  };
  const sede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  let sql: Base;
  beforeAll(() => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
  });
  afterAll(async () => {
    await sql?.end({ timeout: 5 });
  });

  const venta = (llave: string, nombreSede = "Centro", fecha = "2026-10-03") => ({
    llave, origen: "wo_pos", id_wo: "", sede_id: sede(nombreSede), fecha, numero: llave, terminal: "T1", forma_pago: "efectivo",
    base: 100000, impoconsumo: 8000, propina: 0, total: 108000, renglones: [],
  });

  // Corre la función como `correo`, dentro de una transacción que se deshace; devuelve lo que devolvió o el código.
  async function guardar(correo: string, ventas: unknown[], fuentes: unknown[] = [], antes?: (tx: Transaccion) => Promise<void>, despues?: (tx: Transaccion) => Promise<void>): Promise<{ r?: { nuevas: number; fuentes: number }; codigo?: string }> {
    let salida: { r?: { nuevas: number; fuentes: number }; codigo?: string } = {};
    try {
      await sql.begin(async (tx) => {
        await antes?.(tx);
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: idDe(correo), role: "authenticated" })}, true)`;
        await tx`set local role authenticated`;
        const [f] = await tx<{ r: { nuevas: number; fuentes: number } }[]>`select ventas_guardar_lectura(${JSON.stringify(ventas)}::text::jsonb, ${JSON.stringify(fuentes)}::text::jsonb) as r`;
        salida = { r: f?.r };
        await despues?.(tx);
        throw new Deshacer();
      });
    } catch (error) {
      if (error instanceof Deshacer) return salida;
      const codigo = (error as { code?: unknown }).code;
      if (typeof codigo === "string") return { codigo };
      throw error;
    }
    return salida;
  }

  it("guarda las nuevas de una vez y cuenta una sola vez la llave repetida", async () => {
    let filas = -1;
    const r = await guardar("contador@cecilia.test", [venta("lote:1"), venta("lote:2", "Cable"), venta("lote:1")], [], undefined, async (tx) => {
      await tx`reset role`;
      const [c] = await tx<{ n: number }[]>`select count(*)::int as n from ventas_pos where llave like 'lote:%'`;
      filas = c?.n ?? -1;
    });
    expect(r).toEqual({ r: { nuevas: 2, fuentes: 0 } });
    expect(filas).toBe(2);
  });

  it("lo que ya estaba guardado no cuenta como nuevo", async () => {
    const r = await guardar("contador@cecilia.test", [venta("lote:1"), venta("lote:3")], [], async (tx) => {
      await tx`insert into ventas_pos (empresa_id, llave, origen, sede_id, periodo, fecha, numero, terminal, forma_pago, base_centavos, impoconsumo_centavos, propina_centavos, total_centavos, renglones)
               values (${mes.empresaId}, 'lote:1', 'wo_pos', ${sede("Centro")}, '2026-10', '2026-10-03', 'lote:1', 'T1', 'efectivo', 100000, 8000, 0, 108000, '[]')`;
    });
    expect(r).toEqual({ r: { nuevas: 1, fuentes: 0 } });
  });

  it("quien no procesa conciliación ni inventarios de la sede no guarda nada", async () => {
    expect(await guardar("centro@cecilia.test", [venta("lote:4")])).toEqual({ codigo: "42501" });
  });

  it("una fuente con llaves que esta lectura no guardó se rechaza (otra lectura se adelantó)", async () => {
    const fuente = { sede_id: sede("Centro"), periodo: "2026-10", llaves: ["lote:5", "lote:9"], contenido: "a;b", nombre: "Ventas de prueba" };
    expect(await guardar("contador@cecilia.test", [venta("lote:5")], [fuente])).toEqual({ codigo: "CC015" });
  });

  it("una fuente con las llaves guardadas nace y las ventas quedan con ella", async () => {
    let conFuente = -1;
    const fuente = { sede_id: sede("Centro"), periodo: "2026-10", llaves: ["lote:6", "lote:7"], contenido: "a;b", nombre: "Ventas de prueba" };
    const r = await guardar("contador@cecilia.test", [venta("lote:6"), venta("lote:7")], [fuente], undefined, async (tx) => {
      await tx`reset role`;
      const [c] = await tx<{ n: number }[]>`select count(*)::int as n from ventas_pos where llave in ('lote:6', 'lote:7') and fuente_id is not null`;
      conFuente = c?.n ?? -1;
    });
    expect(r).toEqual({ r: { nuevas: 2, fuentes: 1 } });
    expect(conFuente).toBe(2);
  });

  it("no recorre las ventas una por una: un permiso por sede y una sola inserción", async () => {
    const [f] = await sql<{ def: string }[]>`select pg_get_functiondef('public.ventas_guardar_lectura(jsonb, jsonb)'::regprocedure) as def`;
    expect(f?.def).not.toMatch(/for\s+v_item\s+in\s+select\s+\*\s+from\s+jsonb_array_elements\(coalesce\(p_ventas/i);
  });
});
