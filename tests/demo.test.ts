// Criterio de hecho de B10, punto 1: `ENTORNO=pruebas pnpm demo` corre dos veces y deja el mismo estado, y ese
// estado es la historia de octubre a medio camino (tasks/b10-pulido-y-recorrido.md, «Comando del demo»):
//   - dos sedes con casi todo revisado y una corrección de compra ya en World Office (R2);
//   - una sede atrasada, con su lote «Causada por World Office» por revisar, listo para aprobar en cámara;
//   - la nómina validada por el contador y sin autorizar.
// Desde R2 ya no queda el rechazo sin corregir: era una compra que la plataforma creaba, y ya no las crea.
// R10: la historia nueva sede por sede (Centro cerrada; Cable con un recibido distinto, una corrección y su caja al día;
// Circunvalar con otro punto de venta, su lote, un crédito sin recibo, un recibo de caja menor por completar y lo que
// no llegó a World Office) y el modelo apagado al final (D64).
// Corre el comando de verdad, dos veces, y al final siembra otra vez: las demás pruebas con base parten del
// mes recién sembrado.
//   ENTORNO=pruebas pnpm vitest run tests/demo.test.ts
import { spawnSync } from "node:child_process";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { entrar, estadoDelDemo, type EstadoDelDemo } from "../scripts/_demo";
import { HOY_DEL_DEMO } from "../scripts/_demo-rediseno";
import { leerCierre } from "../lib/cierre";
import { MODULOS_DEL_CIERRE } from "../nucleo/cierre";
import { hoy } from "../nucleo/tiempo";
import { generarMes } from "../simulador/index";
import { lectorLocalDisponible, NOMBRE_DEL_LECTOR_LOCAL } from "../lib/soportes/lector-local";

const conBase = process.env.ENTORNO === "pruebas";

const correr = (...argumentos: string[]): { codigo: number | null; salida: string } => {
  const corrida = spawnSync("pnpm", argumentos, { encoding: "utf8", env: { ...process.env, ENTORNO: "pruebas" }, timeout: 600_000 });
  return { codigo: corrida.status, salida: `${corrida.stdout}\n${corrida.stderr}` };
};

const MES_DEL_DEMO = HOY_DEL_DEMO.slice(0, 7);

describe.skipIf(!conBase)("el comando del demo (hecho cuando 1)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  let sql: Base;
  let primera: EstadoDelDemo;
  let segunda: EstadoDelDemo;
  // R11: el demo trae trece meses de historia y lo que va de noviembre. Lo de R10 se mira en octubre.
  let oct: EstadoDelDemo;
  let salidaPrimera = "";
  let salidaTercera = "";

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const una = correr("demo");
    salidaPrimera = una.salida;
    expect(una.codigo, una.salida).toBe(0);
    primera = await estadoDelDemo(sql, empresa);
    oct = { ...primera, documentos: primera.documentos.filter((d) => d.periodo === "2026-10"), excepciones: primera.excepciones.filter((x) => x.periodo === "2026-10"), fuentes: primera.fuentes.filter((f) => f.periodo === "2026-10" || f.sede === "Toda la empresa") };
    // D93: sin cambios, `pnpm demo` ya no vuelve a escribir; para comprobar que dos corridas completas dejan el mismo
    // estado, la segunda va con --desde-cero. La tercera, sin la opción, no escribe nada.
    const otra = correr("demo", "--desde-cero");
    expect(otra.codigo, otra.salida).toBe(0);
    segunda = await estadoDelDemo(sql, empresa);
    salidaTercera = correr("demo").salida;
  }, 1_800_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      const siembra = correr("sembrar");
      expect(siembra.codigo, siembra.salida).toBe(0);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 600_000);

  it("dos corridas dejan el mismo estado", () => {
    expect(segunda).toEqual(primera);
  });

  it("D93: una corrida sin cambios no escribe nada", () => {
    expect(salidaTercera).toContain("no se escribió nada");
  });

  it("no imprime ningún secreto", () => {
    for (const nombre of ["DEMO_PASSWORD", "SUPABASE_SERVICE_ROLE_KEY", "WO_API_TOKEN", "ANTHROPIC_API_KEY", "DATABASE_URL"]) {
      const valor = process.env[nombre];
      if (valor && valor.length >= 6) expect(salidaPrimera.includes(valor), nombre).toBe(false);
    }
  });

  // R1: con el tope de 100 documentos al mes, el demo manda a World Office lo que cabe dejando una reserva para
  // cámara. R2: las compras que World Office ya causó y que no cambiaron quedan revisadas sin salir ni gastar cupo;
  // solo sale la corrección del cuarto frío. R6: los datáfonos salen por sede y semana, y ya cabe todo lo aprobable.
  it("R22: no queda el correo de antes de la dueña en la base del demo; la dueña es cecilia@cecilia.test", async () => {
    const viejo = ["duena", "cecilia.test"].join("@");
    expect(await sql`select id from perfiles where correo = ${viejo}`).toEqual([]);
    expect(await sql`select id from auth.users where email = ${viejo}`).toEqual([]);
    expect(await sql`select id from perfiles where empresa_id = ${empresa} and rol = 'dueno' and correo = 'cecilia@cecilia.test'`).toHaveLength(1);
  });

  it("Centro y Cable tienen casi todo revisado: sus compras en World Office sin salir, una corrección enviada y lo demás que cupo", async () => {
    for (const sede of ["Centro", "Cable"]) {
      const enWo = oct.documentos.filter((d) => d.sede === sede && d.estado === "confirmado").reduce((s, d) => s + d.cuantos, 0);
      expect(enWo, sede).toBeGreaterThan(10);
      const comprasPorRevisar = oct.documentos.filter((d) => d.sede === sede && d.modulo === "compras" && d.estado === "en_revision").reduce((s, d) => s + d.cuantos, 0);
      // Solo el extintor «Sugerido» de Cable espera en la bandeja.
      expect(comprasPorRevisar, sede).toBe(sede === "Cable" ? 1 : 0);
    }
    const [cola] = await sql<{ confirmadas: number; correcciones: number; revisadas: number }[]>`
      select (select count(*)::int from cola_salida where empresa_id = ${empresa} and estado = 'confirmado' and cupo_periodo = '2026-11') as confirmadas,
             (select count(*)::int from cola_salida where empresa_id = ${empresa} and estado = 'confirmado' and cuerpo ->> 'operacion' = 'editarCompra') as correcciones,
             (select count(*)::int from documentos d where d.empresa_id = ${empresa} and d.modulo = 'compras' and d.estado = 'confirmado' and d.periodo = '2026-10'
                and not exists (select 1 from cola_salida c where c.documento_id = d.id)) as revisadas`;
    // R8: 54, con la nómina de Centro, que la dueña ya autorizó para que Centro cierre. R11: la cola trae también los
    // trece meses de historia; lo de octubre salió en noviembre, el mes del cupo con la fecha del demo.
    expect(cola).toMatchObject({ confirmadas: 38, correcciones: 1 });
    expect(cola?.revisadas).toBeGreaterThan(20);
  });

  it("Circunvalar va atrasada: nada suyo salió, y su lote de facturas espera en «Por revisar»", () => {
    const deCircunvalar = oct.documentos.filter((d) => d.sede === "Circunvalar");
    expect(deCircunvalar.filter((d) => d.estado === "confirmado")).toEqual([]);
    const lote = deCircunvalar.find((d) => d.modulo === "compras" && d.estado === "en_revision")?.cuantos ?? 0;
    expect(lote).toBeGreaterThanOrEqual(5);
    // No tiene extracto, y desde R6 eso no la atrasa: la atrasa la caja sin cuadrar del 28 al 31 (lo lee el recorrido).
    expect(oct.fuentes.some((f) => f.sede === "Circunvalar" && f.tipo === "extracto")).toBe(false);
    expect(oct.excepciones.filter((x) => x.sede === "Circunvalar" && x.motivo === "caja_sin_cuadrar").reduce((s, x) => s + x.cuantos, 0)).toBe(4);
  });

  it("nada queda devuelto ni a medio enviar: la plataforma ya no crea compras (R2)", async () => {
    expect(oct.documentos.filter((d) => d.estado === "rechazado")).toEqual([]);
    // #50: desde R35 el sobrante de inventario aprobado queda «Por digitar en World Office»: no sale por la API ni está
    // a medio enviar. Lo demás aprobado, en la cola o sin confirmar sí lo estaría.
    const aMedias = await sql<{ sede: string; modulo: string; tipo: string }[]>`
      select s.nombre as sede, d.modulo, d.tipo_documento as tipo from documentos d join sedes s on s.id = d.sede_id
      where d.empresa_id = ${empresa} and d.periodo = '2026-10' and d.estado in ('aprobado', 'en_cola', 'incierto')
        and not (d.tipo_documento = 'AI' and d.explicacion -> 'datos' ->> 'ajuste' = 'sobrantes')`;
    expect(aMedias).toEqual([]);
    const porDigitar = await sql<{ sede: string }[]>`
      select s.nombre as sede from documentos d join sedes s on s.id = d.sede_id
      where d.empresa_id = ${empresa} and d.periodo = '2026-10' and d.estado = 'aprobado' and d.tipo_documento = 'AI' and d.explicacion -> 'datos' ->> 'ajuste' = 'sobrantes'`;
    expect(porDigitar.map((d) => d.sede)).toEqual(["Centro"]);
  });

  // #77: el cupo se cuenta en el mes del demo (cupoEnElMesDelDemo), no en el del reloj: desde el 01/12 son distintos.
  it("el cupo del mes queda en 38 de 100: con los datáfonos por semana (R6) cabe todo, y no hay gastos bancarios", async () => {
    const [tope] = await sql<{ usados: number; limite: number }[]>`select usados, limite from tope_wo where empresa_id = ${empresa} and periodo = ${MES_DEL_DEMO}`;
    expect(tope).toEqual({ usados: 38, limite: 100 }); // R35: el inventario de Centro, un SA (antes 8 de aseo y uno por producto; Cable queda por revisar, B115); R30: el egreso de Cable que World Office ya tenía no gasta cupo; R31: la nota de la tarjeta sí; R32: la cuota del crédito también
    // Lo que el doble recibió por la API: los 38 menos la corrección, que edita una compra que ya estaba allá.
    expect(primera.enElDoble).toBe(37);
    // El gasto bancario lo causa la conciliación de World Office: no se aprueba ni sale.
    const [bancarios] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and tipo_documento = 'NB'`;
    expect(bancarios?.n).toBe(0);
  });

  it("la nómina de las tres sedes está validada por el contador; la de Centro ya la autorizó la dueña y está en World Office", () => {
    const nomina = oct.documentos.filter((d) => d.modulo === "nomina");
    // R11: la dueña devolvió la de Circunvalar al contador con su motivo: queda sin validar (D88).
    expect(nomina.map((d) => [d.sede, d.estado, d.validado, d.cuantos])).toEqual([
      ["Cable", "en_revision", true, 1],
      ["Centro", "confirmado", true, 1],
      ["Circunvalar", "en_revision", false, 1],
    ]);
  });

  // R8 (hecho cuando 6): Centro cerrado, Cable con pendientes y Circunvalar atrasada, cada una por una parte de la lista.
  it("Centro cerró octubre con sus siete partes; Cable espera la nómina, entre otras; Circunvalar va atrasada por la caja", async () => {
    const periodos = await sql<{ modulo: string; estado: string }[]>`
      select p.modulo, p.estado from periodos p join sedes s on s.id = p.sede_id where p.empresa_id = ${empresa} and s.nombre = 'Centro' and p.mes = '2026-10' order by 1`;
    expect(periodos.filter((p) => p.estado === "cerrado").map((p) => p.modulo).sort()).toEqual([...MODULOS_DEL_CIERRE].sort());
    // Planeación y egresos siguen abiertos: no son parte del cierre.
    expect(periodos.filter((p) => p.estado !== "cerrado").map((p) => p.modulo).sort()).toEqual(["egresos", "planeacion"]);
    const contador = await entrar("contador@cecilia.test");
    const cierre = await leerCierre(contador, "2026-10", hoy());
    const fila = (nombre: string) => cierre.filas.find((f) => f.sede.nombre === nombre);
    expect(fila("Centro")?.resumen).toBe("Cerró el mes");
    expect(fila("Cable")?.cerrada).toBe(false);
    expect(fila("Cable")?.celdas.nomina.detalle).toContain("Falta que la dueña la autorice: el contador ya la validó");
    expect(fila("Circunvalar")?.celdas.caja.estado).toBe("atrasado");
    expect(fila("Circunvalar")?.celdas.caja.detalle).toContain("Falta: cuadrar la caja del 28 de octubre de 2026 y 3 días más");
    // Lo que el contador explicó en Centro antes de cerrar queda descartado con su motivo, no borrado.
    const explicadas = await sql<{ motivo: string }[]>`
      select x.motivo from excepciones x join sedes s on s.id = x.sede_id where x.empresa_id = ${empresa} and s.nombre = 'Centro' and x.estado = 'descartada' and x.periodo = '2026-10' order by 1`;
    expect(explicadas.map((x) => x.motivo)).toEqual(expect.arrayContaining(["diferencia_de_efectivo", "proveedor_nuevo"]));
  }, 60_000); // #77: lee el cierre de las tres sedes (lib/cierre); con la historia de 13 meses pasa de 5 s.

  // R9: lo sugiere el historial de lo aprobado (la recarga de extintor de la caja menor de Centro), sin modelo.
  it("el extintor de Cable espera en la bandeja «Sugerido» por el historial, con su porqué y su confianza (R9)", async () => {
    const filas = await sql<{ estado: string; sugerido: boolean; confianza: string | null; modelo: string; porque: string }[]>`
      select d.estado::text as estado, d.sugerido, s.confianza, s.modelo, s.confianza_porque as porque from documentos d join sugerencias s on s.documento_id = d.id
      where d.empresa_id = ${empresa} and s.item = 'Extintor multipropósito ABC de 10 libras' and s.valida`;
    expect(filas).toEqual([{
      estado: "en_revision", sugerido: true, confianza: "media", modelo: "historial de lo aprobado",
      porque: "Así se aprobó 1 vez para un renglón parecido: «Recarga del extintor multipropósito ABC de la cocina».",
    }]);
    // R10 (D64): el demo deja el modelo apagado y la llave de demostración sin marcar: la enciende la dueña en el recorrido.
    const [modelo] = await sql<{ activo: boolean; usar_llave_demo: boolean; llave_id: string | null; lectura_fotos: string }[]>`select activo, usar_llave_demo, llave_id, lectura_fotos from modelo_empresa where empresa_id = ${empresa}`;
    expect(modelo).toEqual({ activo: false, usar_llave_demo: false, llave_id: null, lectura_fotos: "local" });
  });

  // R10: la historia nueva a medio camino, sede por sede (tasks/r10-recorrido-y-demo.md, «Demo»).
  it("R10: Centro cerrada; Cable con un recibido distinto, una corrección en World Office y su caja al día; Circunvalar con lo suyo; la empresa con la nómina, el cupo y el modelo", async () => {
    const contador = await entrar("contador@cecilia.test");
    const cierre = await leerCierre(contador, "2026-10", hoy());
    const fila = (nombre: string) => cierre.filas.find((f) => f.sede.nombre === nombre);
    expect(fila("Centro")?.cerrada).toBe(true);
    // Cable: la caja al día (cuadrada todos los días; lo que le queda es la forma de pago sin configurar, que no la atrasa).
    expect(fila("Cable")?.celdas.caja.estado).not.toBe("atrasado");
    expect(oct.excepciones.filter((x) => x.sede === "Cable" && x.motivo === "caja_sin_cuadrar")).toEqual([]);
    expect(oct.excepciones.some((x) => x.sede === "Cable" && x.motivo === "recibido_distinto" && x.estado === "abierta")).toBe(true);
    const [correccion] = await sql<{ sede: string }[]>`
      select s.nombre as sede from cola_salida c join documentos d on d.id = c.documento_id join sedes s on s.id = d.sede_id
      where c.empresa_id = ${empresa} and c.estado = 'confirmado' and c.cuerpo ->> 'operacion' = 'editarCompra'`;
    expect(correccion?.sede).toBe("Cable");
    // Circunvalar: otro punto de venta con su archivo, el lote por revisar, el aseo a crédito sin recibo, un recibo de caja
    // menor por completar y las dos del buzón que no llegaron a World Office.
    const [pos] = await sql<{ origen_ventas: string }[]>`select origen_ventas from sedes where empresa_id = ${empresa} and nombre = 'Circunvalar'`;
    expect(pos?.origen_ventas).toBe("otro_pos");
    expect(oct.fuentes.some((f) => f.sede === "Circunvalar" && f.tipo === "ventas")).toBe(true);
    expect(oct.documentos.some((d) => d.sede === "Circunvalar" && d.modulo === "compras" && d.estado === "en_revision")).toBe(true);
    expect(oct.excepciones.some((x) => x.sede === "Circunvalar" && x.motivo === "sin_recibo_del_bien" && x.estado === "abierta")).toBe(true);
    const cajaMenor = await sql<{ estado: string; caja_menor: boolean }[]>`
      select s.estado, coalesce((s.datos ->> 'caja_menor')::boolean, false) as caja_menor from soportes s join sedes se on se.id = s.sede_id
      where s.empresa_id = ${empresa} and se.nombre = 'Circunvalar'`;
    expect(cajaMenor).toEqual([{ estado: "por_completar", caja_menor: true }]);
    expect(oct.excepciones.filter((x) => x.motivo === "no_llego_a_world_office" && x.estado === "abierta").reduce((s, x) => s + x.cuantos, 0)).toBe(2);
    // La empresa: la nómina validada (la de Centro autorizada porque Centro cerró), el cupo con algo gastado y el modelo apagado.
    // R11: menos la de Circunvalar, que la dueña devolvió al contador.
    expect(oct.documentos.filter((d) => d.modulo === "nomina" && d.sede !== "Circunvalar").every((d) => d.validado)).toBe(true);
    const [tope] = await sql<{ usados: number }[]>`select usados from tope_wo where empresa_id = ${empresa} and periodo = ${MES_DEL_DEMO}`;
    expect(tope?.usados).toBeGreaterThan(0);
    expect(tope?.usados).toBeLessThan(80);
    const [modelo] = await sql<{ activo: boolean }[]>`select activo from modelo_empresa where empresa_id = ${empresa}`;
    expect(modelo?.activo).toBe(false);
  });

  // R3 (hecho cuando 6): una compra de Circunvalar por confirmar y una de Cable recibida distinta.
  it("deja el aseo de Circunvalar por confirmar en Mi sede y las frutas de Cable «recibido distinto»", async () => {
    const porConfirmar = await sql<{ sede: string; tercero: string }[]>`
      select s.nombre as sede, d.tercero from documentos d join sedes s on s.id = d.sede_id
      where d.empresa_id = ${empresa} and d.modulo = 'compras' and d.tipo_documento = 'FC' and d.llave_origen like 'wo:%' and d.estado not in ('descartado', 'reversado') and d.periodo = '2026-10'
        and not exists (select 1 from recibos_bien r where r.empresa_id = d.empresa_id and r.id_wo = substring(d.llave_origen from 4)::bigint and r.deshecho_en is null and r.reemplazado_por is null)`;
    expect(porConfirmar.map((p) => p.sede)).toEqual(["Circunvalar"]);
    const abiertas = await sql<{ motivo: string; sede: string }[]>`
      select x.motivo, s.nombre as sede from excepciones x join sedes s on s.id = x.sede_id
      where x.empresa_id = ${empresa} and x.estado = 'abierta' and x.motivo in ('sin_recibo_del_bien', 'recibido_distinto') and x.periodo = '2026-10' order by x.motivo`;
    expect(abiertas).toEqual([{ motivo: "recibido_distinto", sede: "Cable" }, { motivo: "sin_recibo_del_bien", sede: "Circunvalar" }]);
  });

  // #49: planeación lee el proveedor de las compras con sede, y la sede de una compra de World Office la fija quien la
  // revisa. El demo procesaba Planeación antes de revisar las compras de octubre de Centro y Cable, y la sugerencia
  // decía «No hay compras de este producto en la sede» de lo que Cable compró en octubre (las arepas, el 19).
  it("#49: la sugerencia de compra de Cable toma el proveedor de las compras de octubre que el demo revisó", async () => {
    const filas = await sql<{ producto: string; de: string }[]>`
      select f ->> 'ingrediente' as producto, f ->> 'de_donde_sale_el_proveedor' as de
      from reportes r join sedes s on s.id = r.sede_id, jsonb_array_elements(r.filas) f
      where r.empresa_id = ${empresa} and r.modulo = 'planeacion' and r.periodo = '2026-10' and s.nombre = 'Cable'
        and f ->> 'ingrediente' in ('Arepa de maíz (P013)', 'Pechuga de pollo (P002)') order by 1`;
    expect(filas).toEqual([
      { producto: "Arepa de maíz (P013)", de: "La última compra de este producto en la sede, del 2026-10-19" },
      // D152 (B, 29/11/2026): una compra sin revisar también cuenta, por la bodega o el centro de costo de su renglón. La
      // última pechuga de Cable ya no es la del 5 de octubre, que el demo revisó, sino la del 27, que nadie revisó.
      { producto: "Pechuga de pollo (P002)", de: "La última compra de este producto en la sede, del 2026-10-27" },
    ]);
  });

  // R34 (tercera sesión): el demo procesaba octubre antes de sembrar los conteos de la historia, y el aseo salía
  // «Sin meses anteriores» en las tres sedes. Ahora cada ajuste de aseo trae el consumo de los meses anteriores.
  it("R34: el aseo de octubre de las tres sedes se compara con el consumo de los meses anteriores", async () => {
    // R35: el aseo va en el SA de la sede y el conteo, un campo por producto con su cuenta en el detalle.
    const aseo = await sql<{ sede: string; anteriores: string }[]>`
      select s.nombre as sede, (select string_agg(x ->> 'detalle', ' | ') from jsonb_array_elements(d.explicacion -> 'campos') x where x ->> 'detalle' like '%Consumo de los meses anteriores%') as anteriores
      from documentos d join sedes s on s.id = d.sede_id
      where d.empresa_id = ${empresa} and d.modulo = 'inventarios' and d.periodo = '2026-10' and d.explicacion -> 'datos' ->> 'renglones' like '%"clase":"aseo"%' and d.estado <> 'descartado'`;
    expect([...new Set(aseo.map((a) => a.sede))].sort()).toEqual(["Cable", "Centro", "Circunvalar"]);
    for (const a of aseo) {
      expect(a.anteriores, a.sede).toContain("Consumo de los meses anteriores");
      expect(a.anteriores, a.sede).not.toContain("Consumo de los meses anteriores: Sin meses anteriores");
    }
  });

  // R4 (hecho cuando 3 y 4): el buzón de octubre leído una vez; las dos facturas de Circunvalar que World Office dejó
  // en «Error al crear» quedan «No llegó a World Office», de toda la empresa, y los dos soportes quedan para R5.
  it("lee el buzón de octubre: «No llegó a World Office» para las dos de «Error al crear», y los soportes como fuentes", async () => {
    const [correos] = await sql<{ n: number }[]>`select count(*)::int as n from buzon_mensajes where empresa_id = ${empresa}`;
    expect(correos?.n).toBe(mes.buzon.length);
    const enError = mes.doble.comprasDian.filter((c) => c.estado === "error_al_crear").map((c) => `${c.prefijoExterno}-${c.numeroExterno}`).sort();
    const noLlegaron = await sql<{ factura: string; sede_id: string | null }[]>`
      select detalle ->> 'factura' as factura, sede_id from excepciones where empresa_id = ${empresa} and motivo = 'no_llego_a_world_office' and estado = 'abierta' order by 1`;
    expect(noLlegaron).toEqual(enError.map((factura) => ({ factura, sede_id: null })));
    // R5: al procesar compras, los dos soportes del buzón pasaron a la lista de soportes: su fuente queda procesada.
    expect(oct.fuentes.filter((f) => f.tipo === "soporte_buzon")).toEqual([{ periodo: "2026-10", modulo: "compras", sede: "Toda la empresa", tipo: "soporte_buzon", estado: "procesada", cuantos: 2 }]);
  });

  // R5 (hecho cuando 6 y 11): una semana de caja menor de Centro, el no obligado de Cable, los dos del buzón por
  // completar, la foto «Sugerido» por decidir y uno de cada tratamiento.
  it("deja los soportes en papel: la NC de caja menor de Centro y el documento soporte de Cable en World Office, y uno de cada tratamiento", async () => {
    const soportes = await sql<{ sede: string; estado: string; tratamiento: string | null; origen: string; cuantos: number }[]>`
      select coalesce(se.nombre, 'Sin sede') as sede, s.estado, s.tratamiento, s.origen, count(*)::int as cuantos
      from soportes s left join sedes se on se.id = s.sede_id where s.empresa_id = ${empresa} group by 1, 2, 3, 4 order by 1, 2, 3, 4`;
    expect(soportes).toEqual([
      { sede: "Cable", estado: "a_mano", tratamiento: "a_mano", origen: "sede", cuantos: 1 },
      { sede: "Cable", estado: "en_documento", tratamiento: "documento_soporte", origen: "sede", cuantos: 2 },
      { sede: "Cable", estado: "esperando_factura", tratamiento: "pedir_factura", origen: "sede", cuantos: 1 },
      { sede: "Cable", estado: "por_decidir", tratamiento: null, origen: "sede", cuantos: 3 }, // R8: la foto la sube Cable; R9: y la legible; R11: el recibo de la plaza del 9 de noviembre
      { sede: "Centro", estado: "en_documento", tratamiento: "nota_contabilidad", origen: "sede", cuantos: 3 },
      { sede: "Circunvalar", estado: "por_completar", tratamiento: null, origen: "sede", cuantos: 1 }, // R10: su recibo de caja menor
      { sede: "Sin sede", estado: "por_completar", tratamiento: null, origen: "buzon", cuantos: 2 },
    ]);
    const docs = await sql<{ tipo: string; estado: string; lineas: number }[]>`
      select d.tipo_documento as tipo, d.estado, (select count(*)::int from lineas l where l.documento_id = d.id) as lineas
      from documentos d where d.empresa_id = ${empresa} and d.llave_origen like 'soportes:%' order by 1`;
    expect(docs).toEqual([{ tipo: "CC", estado: "confirmado", lineas: 6 }, { tipo: "DS", estado: "confirmado", lineas: 3 }]);
    // La foto leída por el modelo grabado espera a una persona: sus datos van «Sugerido».
    const fotos = await sql<{ origenes: Record<string, string>; leido_por: string | null; datos: Record<string, unknown> }[]>`
      select origenes, lectura ->> 'modelo' as leido_por, datos from soportes where empresa_id = ${empresa} and estado = 'por_decidir' order by cargado_en`;
    expect(Object.values(fotos[0]?.origenes ?? {})).toContain("foto");
    expect(fotos[0]?.leido_por).toBe("respuestas-grabadas-de-prueba");
    // R9: la foto legible de la ferretería la leyó el lector local, sin llave (si el servidor tiene Tesseract).
    if (lectorLocalDisponible()) {
      expect(fotos[1]?.leido_por).toBe(NOMBRE_DEL_LECTOR_LOCAL);
      expect(fotos[1]?.datos).toMatchObject({ proveedor_identificacion: "900555124-1", numero: "000731", fecha: "2026-10-16", valor: "2490000", forma_pago: "efectivo" });
    }
  });

  it("cada anomalía sembrada que vive en un archivo queda a la vista en «Necesita atención»", () => {
    const motivos = new Set(oct.excepciones.filter((x) => x.estado === "abierta").map((x) => x.motivo));
    // R8: el proveedor nuevo es de Centro, que cerró: queda explicado (descartado con su motivo), no abierto.
    expect(oct.excepciones.some((x) => x.motivo === "proveedor_nuevo" && x.estado === "descartada")).toBe(true);
    for (const motivo of ["factura_duplicada", "total_distinto_a_renglones", "sin_sede", "cuenta_distinta_a_la_regla", "compra_fuera_de_tolerancia", "pago_sin_factura", "novedad_incompleta", "sin_recibo_del_bien", "recibido_distinto", "no_llego_a_world_office"]) {
      expect(motivos.has(motivo), motivo).toBe(true);
    }
  });

  // R11 (hecho cuando 3 y 5): catorce meses, las sedes con sus ritmos, el cupo coherente, las personas con su trabajo y
  // las dos invitaciones; `pnpm demo --resumen` lo cuenta sin secretos.
  it("R11: catorce meses, de septiembre de 2025 a octubre de 2026, con el cupo de cada mes igual a lo que salió por la cola", async () => {
    const meses = await sql<{ mes: string }[]>`select distinct mes from periodos where empresa_id = ${empresa} order by 1`;
    expect(meses.map((m) => m.mes)).toHaveLength(14);
    expect(meses[0]?.mes).toBe("2025-09");
    expect(meses.at(-1)?.mes).toBe("2026-10");
    for (const t of primera.tope) {
      const [cola] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where empresa_id = ${empresa} and cupo_periodo = ${t.periodo} and not cupo_devuelto`;
      expect(t.usados, t.periodo).toBe(cola?.n);
      expect(t.usados, t.periodo).toBeLessThanOrEqual(100);
    }
    expect(primera.tope.find((t) => t.periodo === "2026-11")?.usados).toBe(38); // R32: la cuota del crédito (#46); R35: el SA de Centro, uno por sede y conteo
    // Los ritmos: Centro cierra entre el 3 y el 6; Circunvalar, después del 15.
    const cierres = await sql<{ sede: string; dia: number }[]>`
      select s.nombre as sede, max(extract(day from (p.cerrado_en at time zone 'America/Bogota')))::int as dia from periodos p join sedes s on s.id = p.sede_id
      where p.empresa_id = ${empresa} and p.estado = 'cerrado' and p.mes < '2026-10' group by 1, p.mes`;
    expect(cierres.filter((c) => c.sede === "Centro").every((c) => c.dia >= 3 && c.dia <= 6)).toBe(true);
    expect(cierres.filter((c) => c.sede === "Circunvalar").every((c) => c.dia >= 15)).toBe(true);
  });

  it("R11: los traspasos, las novedades y las dos invitaciones del 10 de noviembre", () => {
    expect(primera.traspasos.filter((t) => t.estado === "abierto").map((t) => [t.tipo, t.objeto, t.cuantos])).toEqual([
      ["devolver_a_la_auxiliar", "documento", 1], ["devolver_a_la_sede", "soporte", 1], ["devolver_nomina", "documento", 1], ["pasar_al_contador", "recibo", 1],
    ]);
    expect(primera.novedades.filter((n) => n.periodo === "2026-11").reduce((s, n) => s + n.cuantos, 0)).toBe(4);
    expect(primera.enlaces).toEqual([{ tipo: "invitacion", usado: false, cuantos: 2 }]);
  });

  it("R11: pnpm demo --resumen cuenta los meses y lo de cada persona, sin secretos", () => {
    const r = correr("demo", "--resumen");
    expect(r.codigo, r.salida).toBe(0);
    for (const texto of ["2025-09", "2026-10", "Quedan 62 de 100 documentos este mes", "Cecilia (dueña)", "Hernán (contador)", "Natalia (auxiliar)", "Brayan (Cable)", "Luz Dary (Circunvalar)", "Yuliana (Centro)", "invitación pendiente", "invitación vencida"]) {
      expect(r.salida, texto).toContain(texto);
    }
    for (const linea of r.salida.split("\n").filter((l) => /^ {4}\S.* le toca: /.test(l))) expect(linea, linea).not.toMatch(/le toca: nada/);
    for (const nombre of ["DEMO_PASSWORD", "SUPABASE_SERVICE_ROLE_KEY", "WO_API_TOKEN", "ANTHROPIC_API_KEY", "DATABASE_URL", "SUPABASE_DB_URL"]) {
      const valor = process.env[nombre];
      if (valor && valor.length >= 6) expect(r.salida.includes(valor), nombre).toBe(false);
    }
  }, 120_000);
});
