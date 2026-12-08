// R20 · «Quién hace qué» (nucleo/quien-hace-que.ts) contrastada con la base de pruebas: cada «Sí» y cada «No» de la
// tabla coincide con lo que la base deja hacer a ese rol, con las sesiones de la siembra (la dueña, el contador, la
// auxiliar y la sede Centro). La parte pura corre siempre: la tabla tiene las 16 acciones y cada una su sondeo, para
// que no se agregue una fila sin contrastarla.
//
// Cada sondeo distingue «la base lo niega por el rol o por permiso» (42501) de «lo deja pasar y falla después por
// otra razón» (un código esperado: un objeto que no existe, un argumento inválido, un mes que no está cerrado). Así
// ningún sondeo escribe: toda llamada termina en error y su transacción se deshace. Cuando la puerta de la base es
// una política o un disparador que solo se alcanza escribiendo, el sondeo pregunta a la base lo mismo que esa puerta
// (`tiene_permiso` y `mi_rol` con la sesión de cada rol) y el comentario dice qué puerta es.
//
// Lo único que puede escribir esta prueba: si la base no trae una novedad de nómina de Centro o una compra de Centro
// que no causó World Office, crea una con SQL directo y la borra en afterAll (con sus rastros en la bitácora).
//   ENTORNO=pruebas pnpm vitest run tests/quien-hace-que.test.ts
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Rol } from "../nucleo/permisos";
import { QUIEN_HACE_QUE } from "../nucleo/quien-hace-que";
import { abrirBase, type Base } from "../scripts/_base";
import { EMPRESA, entrar, idDe, rpc, sedeDe, type Clave } from "./_sesion";

const conBase = process.env.ENTORNO === "pruebas";
const NEGADO = "42501";
const ROLES: readonly Rol[] = ["dueno", "contador", "auxiliar", "colaborador"];
const PERSONA_DEL_ROL: Record<Rol, Clave> = { dueno: "duena", contador: "contador", auxiliar: "auxiliar", colaborador: "centro" };

interface Contexto {
  centro: string; // la sede de la persona colaboradora sembrada
  novedad: string; // una novedad de nómina de Centro
  compraSinWo: string; // una compra de Centro que no es una FC causada por World Office
}
type Sondeo = (cliente: SupabaseClient, ctx: Contexto) => Promise<boolean>;

// Llama la función como ese rol: «Sí» si falla con el código que viene después de la puerta, «No» si la puerta lo
// niega (42501). Cualquier otro resultado es un sondeo mal armado y rompe la prueba con lo que devolvió.
const pasaLaPuerta = (funcion: string, argumentos: (ctx: Contexto) => Record<string, unknown>, codigoDespues: string): Sondeo =>
  async (cliente, ctx) => {
    const { error } = await cliente.rpc(funcion, argumentos(ctx));
    if (error?.code === NEGADO) return false;
    if (error?.code === codigoDespues) return true;
    throw new Error(`${funcion}: se esperaba ${NEGADO} o ${codigoDespues} y llegó ${error ? `${error.code ?? "sin código"} ${error.message}` : "éxito"}`);
  };
const permiso = (cliente: SupabaseClient, modulo: string, sede: string | null, accion: string): Promise<boolean> =>
  rpc<boolean>(cliente, "tiene_permiso", { modulo, sede, accion });
const rolDe = (cliente: SupabaseClient): Promise<string> => rpc<string>(cliente, "mi_rol");

const SONDEOS: Record<string, Sondeo> = {
  // 99_soportes.sql, soporte_cargar: pide tiene_permiso('compras', sede, 'cargar'); sin imágenes da 22023.
  subir_soporte: pasaLaPuerta("soporte_cargar", (c) => ({ p_sede: c.centro, p_datos: {}, p_origenes: {}, p_lectura: {}, p_validacion: {}, p_imagenes: [] }), "22023"),
  // 97_recibo_del_bien.sql, recibo_registrar: pide tiene_permiso('compras', sede de la compra, 'cargar'); con una
  // compra que no causó World Office da CC013.
  confirmar_recibo: pasaLaPuerta("recibo_registrar", (c) => ({ p_documento: c.compraSinWo, p_como: "todo" }), "CC013"),
  // 100_ventas_y_caja.sql, caja_cuadrar: pide «cargar» o «aprobar» en conciliación de la sede; un día futuro da CC009.
  cuadrar_caja: pasaLaPuerta("caja_cuadrar", (c) => ({ p_sede: c.centro, p_fecha: "2099-01-01", p_contado: 0, p_nota: "" }), "CC009"),
  // 107, novedad_reportar: pide rol colaborador con sede; un empleado que no está en la lista da CC021.
  reportar_novedad: pasaLaPuerta("novedad_reportar", () => ({ p_empleado: "00000", p_tipo: "horas_extra", p_fecha: "2026-10-15", p_minutos: 60 }), "CC021"),
  // 92_deshacer.sql, ciclo_aprobar: la única puerta es tiene_permiso(modulo, sede, 'aprobar'). Aprobar escribe, así
  // que se pregunta ese permiso, en compras y en egresos de Centro.
  aprobar: async (cliente, c) => (await permiso(cliente, "compras", c.centro, "aprobar")) && (await permiso(cliente, "egresos", c.centro, "aprobar")),
  // 106_traspasos.sql: el rol va antes que el objeto; un objeto que no se devuelve da 22023.
  devolver_a_la_sede: pasaLaPuerta("traspaso_devolver_a_la_sede", () => ({ p_objeto: "sondeo", p_id: randomUUID(), p_motivo: "ilegible" }), "22023"),
  pasar_al_contador: pasaLaPuerta("traspaso_pasar_al_contador", () => ({ p_objeto: "sondeo", p_id: randomUUID(), p_nota: "sondeo" }), "22023"),
  // 106: el rol va antes que la nota; sin nota da CC019.
  devolver_a_la_auxiliar: pasaLaPuerta("traspaso_devolver_a_la_auxiliar", () => ({ p_traspaso: randomUUID(), p_nota: "" }), "CC019"),
  // 107, novedad_revisor (lo llama novedad_revisar): rol dueno o contador y tiene_permiso('nomina', sede, 'aprobar');
  // un estado que no existe da 22023.
  revisar_novedad: pasaLaPuerta("novedad_revisar", (c) => ({ p_id: c.novedad, p_estado: "sondeo" }), "22023"),
  // 60_nomina.sql, ciclo_validar: tiene_permiso('nomina', sede, 'aprobar'); y 102_auxiliar_contable.sql, disparador
  // documentos_auxiliar_no_valida: la auxiliar no valida aunque tenga el permiso. Validar escribe: se preguntan las dos.
  validar_nomina: async (cliente, c) => (await permiso(cliente, "nomina", c.centro, "aprobar")) && (await rolDe(cliente)) !== "auxiliar",
  // 92 ciclo_aprobar: tiene_permiso('nomina', sede, 'aprobar'); y 96_compras_leidas_de_wo.sql, disparador
  // documentos_transicion: la nómina aprobada pide aprobado_por con rol dueno (y distinto de quien la validó).
  autorizar_nomina: async (cliente, c) => (await permiso(cliente, "nomina", c.centro, "aprobar")) && (await rolDe(cliente)) === "dueno",
  // 107, nomina_devolver: el rol (dueno) va antes que el motivo; sin motivo da CC019.
  devolver_nomina: pasaLaPuerta("nomina_devolver", () => ({ p_documento: randomUUID(), p_motivo: "" }), "CC019"),
  // Cerrar: 30_columna.sql, ciclo_cerrar_periodo pide tiene_permiso(modulo, sede, 'cerrar') y el disparador
  // periodos_auxiliar_no_cierra (102) niega a la auxiliar; cerrar escribe, así que se preguntan los dos. Reabrir:
  // 90_robustez.sql, ciclo_reabrir_periodo, se llama de verdad con un mes que no está cerrado (CC006).
  cerrar_mes: async (cliente, c) => {
    const cierra = (await permiso(cliente, "compras", c.centro, "cerrar")) && (await rolDe(cliente)) !== "auxiliar";
    const reabre = await pasaLaPuerta("ciclo_reabrir_periodo", () => ({ p_sede: c.centro, p_modulo: "compras", p_mes: "1999-01", p_motivo: "sondeo de la prueba" }), "CC006")(cliente, c);
    return cierra && reabre;
  },
  // 102, política politicas_proponer (insert en politicas_aprobacion): rol dueno o contador y
  // tiene_permiso(modulo, null, 'aprobar'). Proponer escribe: se pregunta lo mismo que la política.
  proponer_aprobacion: async (cliente) => ["dueno", "contador"].includes(await rolDe(cliente)) && (await permiso(cliente, "compras", null, "aprobar")),
  // 20_accesos.sql, política politicas_activar (update): mi_rol() = 'dueno'.
  activar_aprobacion: async (cliente) => (await rolDe(cliente)) === "dueno",
  // 112, enlace_crear: el rol (dueno) va antes que la forma del enlace; un tipo que no existe da 22023.
  dar_accesos: pasaLaPuerta("enlace_crear", () => ({ p_perfil: randomUUID(), p_tipo: "sondeo", p_huella: "" }), "22023"),
};

const CLAVES_ESPERADAS = [
  "subir_soporte", "confirmar_recibo", "cuadrar_caja", "reportar_novedad", "aprobar", "devolver_a_la_sede", "pasar_al_contador",
  "devolver_a_la_auxiliar", "revisar_novedad", "validar_nomina", "autorizar_nomina", "devolver_nomina", "cerrar_mes",
  "proponer_aprobacion", "activar_aprobacion", "dar_accesos",
];

describe("«Quién hace qué»: la forma de la tabla", () => {
  it("tiene las 16 acciones, sin repetir, con los cuatro roles cada una", () => {
    const claves = QUIEN_HACE_QUE.map((a) => a.clave);
    expect(new Set(claves).size).toBe(claves.length);
    expect([...claves].sort()).toEqual([...CLAVES_ESPERADAS].sort());
    for (const a of QUIEN_HACE_QUE) expect(Object.keys(a.quien).sort(), a.clave).toEqual([...ROLES].sort());
  });

  it("cada acción tiene su sondeo contra la base, y no sobra ninguno", () => {
    expect(Object.keys(SONDEOS).sort()).toEqual(QUIEN_HACE_QUE.map((a) => a.clave).sort());
  });
});

describe.skipIf(!conBase)("«Quién hace qué» contrastada con la base (R20)", { timeout: 240_000 }, () => {
  let sql: Base;
  const ctx: Contexto = { centro: sedeDe("Centro"), novedad: "", compraSinWo: "" };
  const creados: { novedad?: string; documento?: string } = {};
  const clientes = {} as Record<Rol, SupabaseClient>;

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [novedad] = await sql<{ id: string }[]>`select id from novedades_nomina where empresa_id = ${EMPRESA} and sede_id = ${ctx.centro} limit 1`;
    if (novedad) ctx.novedad = novedad.id;
    else {
      const [n] = await sql<{ id: string }[]>`
        insert into novedades_nomina (empresa_id, sede_id, periodo, empleado, tipo, fecha, minutos, reportada_por)
        values (${EMPRESA}, ${ctx.centro}, '2026-10', '00000', 'horas_extra', '2026-10-15', 60, ${idDe("centro")})
        returning id`;
      ctx.novedad = creados.novedad = n?.id ?? "";
    }
    const [compra] = await sql<{ id: string }[]>`
      select id from documentos where empresa_id = ${EMPRESA} and sede_id = ${ctx.centro} and modulo = 'compras'
        and not (llave_origen like 'wo:%' and tipo_documento = 'FC' and estado not in ('descartado', 'reversado'))
      limit 1`;
    if (compra) ctx.compraSinWo = compra.id;
    else {
      const [d] = await sql<{ id: string }[]>`
        insert into documentos (empresa_id, sede_id, modulo, periodo, fecha, clase, tipo_documento, llave_origen, total_centavos)
        values (${EMPRESA}, ${ctx.centro}, 'compras', '2026-10', '2026-10-15', 'operativo', 'FC', ${`prueba-quien-hace-que:${randomUUID()}`}, 10000000)
        returning id`;
      ctx.compraSinWo = creados.documento = d?.id ?? "";
    }
    // En serie: la base de pruebas es lenta y Supabase limita los inicios de sesión por minuto.
    for (const rol of ROLES) clientes[rol] = await entrar(PERSONA_DEL_ROL[rol]);
  }, 120_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      const ids = [creados.novedad, creados.documento].filter((x): x is string => Boolean(x));
      if (creados.novedad) await sql`delete from novedades_nomina where id = ${creados.novedad}`;
      if (creados.documento) await sql`delete from documentos where id = ${creados.documento}`;
      if (ids.length > 0) await sql`delete from bitacora where empresa_id = ${EMPRESA} and entidad_id in ${sql(ids)}`;
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 60_000);

  for (const accion of QUIEN_HACE_QUE) {
    it(`${accion.clave}: «${accion.que}»`, async () => {
      const sondeo = SONDEOS[accion.clave];
      if (!sondeo) throw new Error(`Falta el sondeo de ${accion.clave}`);
      const enLaBase = {} as Record<Rol, boolean>;
      for (const rol of ROLES) enLaBase[rol] = await sondeo(clientes[rol], ctx);
      expect(enLaBase, "lo que la base deja hacer a cada rol").toEqual(accion.quien);
    });
  }
});
