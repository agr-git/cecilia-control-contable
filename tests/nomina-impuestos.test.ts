// Criterio de hecho de B6, contra la base de pruebas:
//   2. la nómina de octubre de una sede se liquida, el contador la valida, la dueña la autoriza y queda confirmada;
//   3. la novedad sin fecha aparece en «necesita atención»;
//   4. el contador agrega una tarifa de ICA con fecha de inicio, y los documentos de octubre no cambian;
//   y quien no tiene permiso de nómina no lee empleados, novedades, desprendibles ni comprobantes.
// Cada usuario inicia sesión con la llave pública, como el navegador: todo pasa por la seguridad por fila.
// Necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/nomina-impuestos.test.ts
// Sin ENTORNO queda saltada, y `pnpm verificar` lo muestra como «skipped».
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { almacenDeSupabase } from "../app/api/doble-wo/_doble/almacen-supabase";
import { atender } from "../app/api/doble-wo/_doble/servidor";
import { crearConector, type Conector } from "../conector-wo/cliente";
import { agregarVigencia } from "../lib/parametros";
import { procesarModulo } from "../lib/procesar";
import { procesarNomina } from "../motores/nomina/motor";
import type { EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../motores/tipos";
import { aprobar, enviarPendientes, guardarResultado, validar } from "../nucleo/ciclo";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { leerYProcesarCompras } from "./_compras";
import { leerVentas } from "../lib/ventas";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";
const TOKEN = `token-de-prueba-${randomUUID()}`;

describe.skipIf(!conBase)("nómina, ICA y diferencias sobre el mes sembrado (hecho cuando 2 a 4)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const idDeSede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  const idDeUsuario = (correo: string): string => String(mes.usuarios.find((u) => u.correo === correo)?.id ?? "");
  const CENTRO = idDeSede("Centro");
  const CABLE = idDeSede("Cable");
  const CIRCUNVALAR = idDeSede("Circunvalar");

  // Lo que el motor de nómina, que es una función pura, da sobre el mismo mes: la base debe guardar eso mismo.
  const sedes = mes.tablas.sedes.map((s): SedeEntrada => ({ id: String(s.id), nombre: String(s.nombre), centro_costo_wo: String(s.centro_costo_wo), bodega_wo: String(s.bodega_wo), codigo_municipio: String(s.codigo_municipio) }));
  const parametros = mes.tablas.parametros.map((p): ParametroEntrada => ({ clave: String(p.clave), valor: String(p.valor), unidad: String(p.unidad), vigente_desde: String(p.vigente_desde), estado: "supuesto", fuente: String(p.fuente) }));
  const sembrada: EntradaMotor = {
    fuentes: mes.tablas.fuentes.filter((f) => f.modulo === "nomina").map((f): FuenteEntrada => ({
      id: String(f.id), sede_id: String(f.sede_id), modulo: "nomina", periodo: String(f.periodo), tipo: String(f.tipo), nombre: String(f.nombre), formato: "csv", contenido: String(f.contenido), ocurrencia: 1, cargada_en: String(f.cargada_en),
    })),
    sedes, catalogo: [], reglas: [], parametros, existentes: [],
  };
  const delMotor = procesarNomina(sembrada);

  // Ingresos de octubre de una sede: la suma de la columna «total» de sus ventas por plato, en pesos. Desde R6 salen
  // del punto de venta (World Office POS o el archivo del otro POS) y dan lo mismo que lo que cargaba la sede.
  const ingresosDe = (sede: string): bigint => {
    const clave = String(mes.tablas.sedes.find((s) => s.id === sede)?.nombre ?? "").toLowerCase();
    return String(mes.ventasPorPlato[clave] ?? "").trim().split("\n").slice(1).reduce((s, linea) => s + BigInt(linea.split(",")[4] ?? "0"), 0n);
  };
  // ICA al peso, mitad arriba: ingresos × tarifa por mil.
  const icaDe = (sede: string, porMil: bigint): bigint => (ingresosDe(sede) * porMil + 500n) / 1000n;
  // R40: la sede con aviso (Centro y Cable, sembrado) suma avisos y tableros, el 15 % del ICA, al peso, mitad hacia arriba.
  const conAvisos = (ica: bigint): bigint => ica + (ica * 15n + 50n) / 100n;

  let sql: Base;
  let contador: SupabaseClient;
  let duena: SupabaseClient;
  let centro: SupabaseClient;
  let conector: Conector;
  let inicio = "";
  let antes: Record<string, number> = {};

  const exigir = (nombre: string): string => {
    const valor = process.env[nombre];
    if (!valor) throw new Error(`Falta ${nombre} en .env.local`);
    return valor;
  };
  async function entrar(correo: string): Promise<SupabaseClient> {
    const cliente = createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("NEXT_PUBLIC_SUPABASE_ANON_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await cliente.auth.signInWithPassword({ email: correo, password: exigir("DEMO_PASSWORD") });
    if (error) throw new Error(`No se pudo iniciar sesión como ${correo} (${error.code ?? String(error.status)})`);
    return cliente;
  }
  const perfilDe = (correo: string) => ({ id: idDeUsuario(correo), empresa_id: empresa });
  const excepcionesDe = (modulo: string) => sql<{ id: string; motivo: string; sede_id: string; detalle: Record<string, string>; siguiente_accion: string; nombre: string | null }[]>`
    select x.id, x.motivo, x.sede_id, x.detalle, x.siguiente_accion, f.nombre from excepciones x left join fuentes f on f.id = x.fuente_id
    where x.empresa_id = ${empresa} and x.modulo = ${modulo} and x.estado = 'abierta' order by x.motivo, x.sede_id`;
  const documentosDe = (modulo: string) => sql<{ id: string; sede_id: string; estado: string; total: string; llave_origen: string; validado_por: string | null; aprobado_por: string | null }[]>`
    select d.id, d.sede_id, d.estado, d.total_centavos::text as total, d.llave_origen, d.validado_por, d.aprobado_por from documentos d join sedes s on s.id = d.sede_id
    where d.empresa_id = ${empresa} and d.modulo = ${modulo} order by s.nombre`;

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Esta prueba parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteosDeLaEmpresa(sql, empresa);
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    contador = await entrar("contador@cecilia.test");
    duena = await entrar("cecilia@cecilia.test");
    centro = await entrar("centro@cecilia.test");
    const almacen = almacenDeSupabase();
    conector = crearConector({
      variables: { WO_API_BASE_URL: "http://doble.test/api/doble-wo", WO_API_TOKEN: TOKEN },
      tiempoMs: 20_000,
      fetch: async (entrada, init) => atender(new Request(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.toString() : entrada.url, init), almacen, TOKEN),
    });
    // R6: las ventas de Centro y Cable se leen de World Office POS (el doble): impuestos las usa.
    const ventas = await leerVentas(contador, conector, "2026-10");
    if (!ventas.ok) throw new Error(ventas.mensaje);
  }, 120_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      await limpiarDesde(sql, empresa, inicio);
      if (inicio) expect(await conteosDeLaEmpresa(sql, empresa)).toEqual(antes);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  it("nómina: octubre se liquida por sede, con sus desprendibles, y la novedad sin fecha queda en «necesita atención»", async () => {
    expect(delMotor.propuestas).toHaveLength(3);
    const resultado = await procesarModulo(contador, "nomina");
    // Seis archivos: empleados y novedades de cada sede.
    expect(resultado).toMatchObject({ ok: true, fuentes: 6, propuestas: 3, excepciones: 1 });
    if (resultado.ok) expect(resultado.avisos).toEqual([]);

    const excepciones = await excepcionesDe("nomina");
    expect(excepciones.map((x) => [x.motivo, x.sede_id, x.nombre])).toEqual([["novedad_incompleta", CIRCUNVALAR, "novedades-circunvalar.csv"]]);
    expect(excepciones[0]?.detalle.razon).toContain("no trae fecha");
    expect(excepciones[0]?.detalle.novedad).toBe("Hora extra diurna");
    expect(excepciones[0]?.siguiente_accion.length).toBeGreaterThan(40);

    // Un comprobante contable por sede, igual al del motor, y ninguno descuadra.
    const docs = await documentosDe("nomina");
    const esperado = (sede: string) => delMotor.propuestas.find((p) => p.sede_id === sede);
    expect(docs.map((d) => [d.sede_id, d.estado, d.total, d.llave_origen])).toEqual([CABLE, CENTRO, CIRCUNVALAR].map((sede) => [sede, "en_revision", esperado(sede)?.total.toString(), esperado(sede)?.llave_origen]));
    const descuadrados = await sql<{ id: string }[]>`
      select d.id from documentos d join lineas l on l.documento_id = d.id where d.empresa_id = ${empresa} and d.modulo = 'nomina'
      group by d.id, d.total_centavos having sum(l.debito_centavos) <> sum(l.credito_centavos) or sum(l.debito_centavos) <> d.total_centavos`;
    expect(descuadrados).toEqual([]);

    // Los desprendibles: un reporte por sede, con sus cinco empleados y la cuenta a la vista.
    const reportes = await sql<{ sede_id: string; titulo: string; filas: Record<string, string>[] }[]>`
      select r.sede_id, r.titulo, r.filas from reportes r join sedes s on s.id = r.sede_id where r.empresa_id = ${empresa} and r.modulo = 'nomina' order by s.nombre`;
    expect(reportes.map((r) => [r.sede_id, r.titulo, r.filas.length])).toEqual([[CABLE, "Desprendibles de nómina", 5], [CENTRO, "Desprendibles de nómina", 5], [CIRCUNVALAR, "Desprendibles de nómina", 5]]);
    expect(reportes[1]?.filas).toEqual(delMotor.reportes?.find((r) => r.sede_id === CENTRO)?.filas);
    // El administrador gana más de dos salarios mínimos: sin auxilio. Quien gana el mínimo sí lo recibe.
    expect(reportes[1]?.filas[0]).toMatchObject({ sueldo: "$ 4.200.000", auxilio_de_transporte: "$ 0" });
    expect(reportes[1]?.filas.filter((f) => f.auxilio_de_transporte !== "$ 0")).toHaveLength(4);

    // Archivos: el de novedades de Circunvalar queda con error; los demás, procesados.
    const estados = Object.fromEntries((await sql<{ nombre: string; estado: string }[]>`select nombre, estado from fuentes where empresa_id = ${empresa} and modulo = 'nomina'`).map((f) => [f.nombre, f.estado]));
    expect(estados["novedades-circunvalar.csv"]).toBe("con_error");
    expect(Object.values(estados).filter((e) => e === "procesada")).toHaveLength(5);
    expect(await procesarModulo(contador, "nomina")).toMatchObject({ ok: true, fuentes: 0, propuestas: 0, excepciones: 0 });
  }, 240_000);

  it("R37: la nómina de octubre de Cable paga las extras sembradas en domingo y en festivo con su porcentaje", async () => {
    // Corre después de la prueba anterior, que ya procesó la nómina de octubre.
    const [cable] = await sql<{ filas: Record<string, string>[] }[]>`select filas from reportes where empresa_id = ${empresa} and modulo = 'nomina' and sede_id = ${CABLE}`;
    const de = (nombre: string): Record<string, string> | undefined => cable?.filas.find((f) => f.empleado?.startsWith(nombre));
    // Gloria Patiño, cocinera, 2.300.000. 2 horas extra diurnas el martes 20: 2 × 2.300.000 × 1,25 ÷ 210 = 27.380,95 → 27.381.
    //   3 horas extra nocturnas el festivo del 12 de octubre, 75 % + 90 %: 3 × 2.300.000 × 2,65 ÷ 210 = 87.071,43 → 87.071.
    //   Extras y recargos: 114.452.
    expect(de("Gloria Patiño")?.extras_y_recargos).toBe("$ 114.452");
    expect(de("Gloria Patiño")?.la_cuenta).toContain("3 horas extra nocturnas en festivo, con el 165 % (75 % de la extra nocturna más 90 % del recargo dominical o festivo;");
    expect(de("Gloria Patiño")?.la_cuenta).toContain("= $ 87.071");
    // Óscar Villegas, auxiliar, 1.750.905. 4 extra nocturnas el jueves 22: 4 × 1.750.905 × 1,75 ÷ 210 = 58.363,5 → 58.364.
    //   1 extra diurna el lunes 5: 1.750.905 × 1,25 ÷ 210 = 10.422,05 → 10.422.
    //   2 extra diurnas el domingo 4, 25 % + 90 %: 2 × 1.750.905 × 2,15 ÷ 210 = 35.851,86 → 35.852.   Total: 104.638.
    expect(de("Óscar Villegas")?.extras_y_recargos).toBe("$ 104.638");
    expect(de("Óscar Villegas")?.la_cuenta).toContain("2 horas extra diurnas en domingo, con el 115 %");
    // El comprobante de Cable lleva la suma en centavos, en la cuenta de extras y recargos, igual que el motor.
    const [linea] = await sql<{ debito: string }[]>`select l.debito_centavos::text as debito from lineas l join documentos d on d.id = l.documento_id where d.empresa_id = ${empresa} and d.modulo = 'nomina' and d.sede_id = ${CABLE} and l.cuenta = '510515'`;
    const delMotorCable = delMotor.propuestas.find((x) => x.sede_id === CABLE)?.lineas.find((l) => l.cuenta === "510515")?.debito;
    expect(linea?.debito).toBe(delMotorCable?.toString());
  }, 60_000);

  it("un usuario sin permiso de nómina no lee empleados, novedades, desprendibles, comprobantes ni lo que necesita atención", async () => {
    const [fuentes, reportes, documentos, excepciones, lineas] = await Promise.all([
      centro.from("fuentes").select("id").or("modulo.eq.nomina,tipo.in.(empleados,novedades)"),
      centro.from("reportes").select("id").eq("modulo", "nomina"),
      centro.from("documentos").select("id").eq("modulo", "nomina"),
      centro.from("excepciones").select("id").eq("modulo", "nomina"),
      centro.from("lineas").select("id, documentos!inner(modulo)").eq("documentos.modulo", "nomina"),
    ]);
    for (const consulta of [fuentes, reportes, documentos, excepciones]) {
      expect(consulta.error).toBeNull();
      expect(consulta.data).toEqual([]);
    }
    expect(lineas.data ?? []).toEqual([]);
    // Tampoco puede procesarla ni validarla.
    expect(await procesarModulo(centro, "nomina")).toMatchObject({ ok: true, fuentes: 0 });
    const delCentro = (await documentosDe("nomina")).find((d) => d.sede_id === CENTRO);
    const intento = await validar(centro, [delCentro?.id ?? ""]);
    expect(intento.validados).toEqual([]);
    expect(intento.fallidos).toHaveLength(1);

    // El contador, que sí tiene el permiso, los lee.
    const delContador = await contador.from("reportes").select("sede_id").eq("modulo", "nomina");
    expect(delContador.data).toHaveLength(3);
  }, 60_000);

  it("la nómina pide dos pasos: el contador la valida, la dueña la autoriza, y solo entonces sale y queda confirmada", async () => {
    const docs = await documentosDe("nomina");
    const delCentro = docs.find((d) => d.sede_id === CENTRO);
    const delCable = docs.find((d) => d.sede_id === CABLE);
    if (!delCentro || !delCable) throw new Error("Faltan los comprobantes de nómina");

    // Sin validar, nadie la aprueba: ni el contador ni la dueña.
    const sinValidar = await aprobar(contador, [delCentro.id]);
    expect(sinValidar.aprobados).toEqual([]);
    expect(sinValidar.fallidos[0]?.motivo).toContain("dos pasos");
    expect((await aprobar(duena, [delCentro.id])).aprobados).toEqual([]);
    // Ni por la API, saltándose las funciones del ciclo.
    const directo = await contador.from("documentos").update({ estado: "aprobado", aprobado_por: idDeUsuario("contador@cecilia.test"), aprobado_en: new Date().toISOString() }).eq("id", delCable.id).select("id");
    expect(directo.error).not.toBeNull();
    const [cola0] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida c join documentos d on d.id = c.documento_id where d.modulo = 'nomina'`;
    expect(cola0?.n).toBe(0);

    // Paso 1: el contador valida.
    const validado = await validar(contador, [delCentro.id]);
    expect(validado).toEqual({ validados: [delCentro.id], fallidos: [] });
    expect((await documentosDe("nomina")).find((d) => d.id === delCentro.id)).toMatchObject({ estado: "en_revision", validado_por: idDeUsuario("contador@cecilia.test") });
    // Quien validó no autoriza: el contador no puede dar el segundo paso.
    const elMismo = await aprobar(contador, [delCentro.id]);
    expect(elMismo.aprobados).toEqual([]);
    expect(elMismo.fallidos[0]?.motivo).toContain("dueña");

    // Paso 2: la dueña autoriza. Queda por enviar, con su cuerpo.
    const autorizado = await aprobar(duena, [delCentro.id]);
    expect(autorizado.fallidos).toEqual([]);
    expect(autorizado.aprobados).toEqual([delCentro.id]);
    // R1: la nómina sale por crearDocContable con el tipo NO, el tercero por id y la marca al inicio del concepto.
    const cola = await sql<{ cuerpo: { operacion: string; codigoDocumento: string; cuerpo: { documentoTipo: string; terceroId: number; concepto: string; asientos: { valorDebito: number; valorCredito: number }[] } } }[]>`select cuerpo from cola_salida where documento_id = ${delCentro.id}`;
    expect(cola).toHaveLength(1);
    const [empresaEnWo] = await sql<{ id_wo: string }[]>`select id_wo::text from catalogo_wo where empresa_id = ${empresa} and tipo = 'tercero' and codigo = '900000001'`;
    expect(cola[0]?.cuerpo).toMatchObject({ operacion: "crearDocContable", codigoDocumento: "NO", cuerpo: { documentoTipo: "NO", terceroId: Number(empresaEnWo?.id_wo) } });
    expect(cola[0]?.cuerpo.cuerpo.concepto).toMatch(/^\[PLT-CC-\d+\] Liquidación Nómina mensual de 2026-10$/);
    expect(cola[0]?.cuerpo.cuerpo.asientos.reduce((s, r) => s + Math.round(r.valorDebito * 100), 0)).toBe(Number(delCentro.total));

    expect(await enviarPendientes(duena, conector, { documentos: [delCentro.id] })).toMatchObject({ confirmados: 1, devueltos: 0, inciertos: 0 });
    const [final] = await sql<{ estado: string; id_wo: string | null; validado_por: string; aprobado_por: string }[]>`select estado, id_wo, validado_por, aprobado_por from documentos where id = ${delCentro.id}`;
    expect(final).toMatchObject({ estado: "confirmado", validado_por: idDeUsuario("contador@cecilia.test"), aprobado_por: idDeUsuario("cecilia@cecilia.test") });
    expect(final?.id_wo).toMatch(/^\d+$/);

    // La bitácora dice quién dio cada paso.
    const rastro = await sql<{ accion: string; quien: string }[]>`select accion, quien from bitacora where empresa_id = ${empresa} and entidad_id = ${delCentro.id} and accion in ('documento.validar', 'documento.aprobar') order by creado_en`;
    expect(rastro).toEqual([{ accion: "documento.validar", quien: idDeUsuario("contador@cecilia.test") }, { accion: "documento.aprobar", quien: idDeUsuario("cecilia@cecilia.test") }]);

    // Si la dueña valida, ella misma no autoriza: hacen falta dos personas.
    expect((await validar(duena, [delCable.id])).validados).toEqual([delCable.id]);
    const sola = await aprobar(duena, [delCable.id]);
    expect(sola.aprobados).toEqual([]);
    expect(sola.fallidos[0]?.motivo).toContain("no puede ser quien la validó");
  }, 240_000);


  // R38, hecho cuando 2: el documento de las prestaciones de una sede sale con su llave de origen y pasa por los dos
  // pasos, como la nómina. Diciembre de 2026 todavía no existe en la siembra: se liquida con el motor (función pura) el
  // archivo de empleados de octubre como si fuera el de diciembre, contra el comprobante de octubre que ya está en la
  // base (con datos.personas), y se guarda solo la prima, por la función del ciclo y con la sesión del contador.
  it("R38: la prima de diciembre sale por sede con su llave de origen, el contador la valida y la dueña la autoriza; sale como NC", async () => {
    const empleadosDeCentro = sembrada.fuentes.find((f) => f.sede_id === CENTRO && f.tipo === "empleados");
    if (!empleadosDeCentro) throw new Error("Falta el archivo de empleados de Centro");
    const existentes = (await sql<{ llave_origen: string; estado: string; tipo_documento: string; modulo: string; sede_id: string; explicacion: Record<string, unknown> }[]>`
      select llave_origen, estado, tipo_documento, modulo, sede_id::text, explicacion from documentos where empresa_id = ${empresa} and modulo = 'nomina'`);
    const diciembre = procesarNomina({ ...sembrada, fuentes: [{ ...empleadosDeCentro, id: randomUUID(), periodo: "2026-12" }], existentes });
    const prima = diciembre.propuestas.filter((x) => x.llave_origen.startsWith("prestaciones:prima:"));
    expect(prima.map((x) => x.llave_origen)).toEqual([expect.stringMatching(/^prestaciones:prima:CC-\d+:2026-12$/)]);
    const guardado = await guardarResultado(contador, "nomina", { propuestas: prima.map((x) => ({ ...x, fuente_id: null })), excepciones: [] });
    expect(guardado.ok).toBe(true);
    const [doc] = await sql<{ id: string; estado: string }[]>`select id, estado from documentos where empresa_id = ${empresa} and llave_origen = ${prima[0]?.llave_origen ?? ""}`;
    if (!doc) throw new Error("No se guardó la prima");

    // La misma llave no entra dos veces (puerta 6): ni guardando otra vez ni procesando con lo que ya está.
    await guardarResultado(contador, "nomina", { propuestas: prima.map((x) => ({ ...x, fuente_id: null })), excepciones: [] });
    const [veces] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and llave_origen = ${prima[0]?.llave_origen ?? ""}`;
    expect(veces?.n).toBe(1);
    const otraVez = procesarNomina({ ...sembrada, fuentes: [{ ...empleadosDeCentro, id: randomUUID(), periodo: "2026-12" }], existentes: [...existentes, { llave_origen: prima[0]?.llave_origen ?? "", estado: doc.estado, tipo_documento: "CC", modulo: "nomina", sede_id: CENTRO, explicacion: {} }] });
    expect(otraVez.propuestas.some((x) => x.llave_origen.startsWith("prestaciones:"))).toBe(false);

    // Dos pasos: sin validar nadie la aprueba; quien valida no autoriza; la dueña autoriza.
    expect((await aprobar(contador, [doc.id])).fallidos[0]?.motivo).toContain("dos pasos");
    expect(await validar(contador, [doc.id])).toEqual({ validados: [doc.id], fallidos: [] });
    expect((await aprobar(contador, [doc.id])).fallidos[0]?.motivo).toContain("dueña");
    expect((await aprobar(duena, [doc.id])).aprobados).toEqual([doc.id]);
    // D120 [S]: sale como nota contable (NC), no como la nómina del mes (NO).
    const [cola] = await sql<{ cuerpo: { codigoDocumento: string } }[]>`select cuerpo from cola_salida where documento_id = ${doc.id}`;
    expect(cola?.cuerpo.codigoDocumento).toBe("NC");
  }, 120_000);

  it("impuestos: el ICA de octubre queda propuesto por sede con la tarifa de su municipio, y la retención distinta del datáfono, en «necesita atención»", async () => {
    // Impuestos cruza contra lo que ya registraron compras y conciliación: primero se procesan.
    expect((await procesarModulo(contador, "impuestos")).ok).toBe(false);
    // R2: las compras se leen de World Office antes de procesarlas.
    expect((await leerYProcesarCompras(contador)).ok).toBe(true);
    for (const modulo of ["egresos", "conciliacion"]) expect((await procesarModulo(contador, modulo)).ok).toBe(true);

    const resultado = await procesarModulo(contador, "impuestos");
    // R40: además de la retención del datáfono de Centro, la retención de ICA practicada que se aparta: AT-1373 de
    // Circunvalar (Pereira) con la tarifa de Manizales, y BE-1261 de Cable, que World Office causó dos veces. R41: los cruces
    // contra World Office suman tres (tests/impuestos-cruces.test.ts los mira de cerca).
    expect(resultado).toMatchObject({ ok: true, propuestas: 3, excepciones: 6 });
    if (resultado.ok) {
      expect(resultado.avisos).toEqual([]);
      expect(resultado.notas.join(" ")).toContain("Diferencias de retenciones e impuesto al consumo: quedó para 3 sedes");
    }

    // Manizales (17001), 7 por mil; Pereira (66001), 8 por mil. Tarifas de ejemplo.
    const docs = await documentosDe("impuestos");
    expect(docs.map((d) => [d.sede_id, d.estado, d.total])).toEqual([
      [CABLE, "en_revision", (conAvisos(icaDe(CABLE, 7n)) * 100n).toString()], [CENTRO, "en_revision", (conAvisos(icaDe(CENTRO, 7n)) * 100n).toString()], [CIRCUNVALAR, "en_revision", (icaDe(CIRCUNVALAR, 8n) * 100n).toString()],
    ]);

    const todas = await excepcionesDe("impuestos");
    const deReteica = todas.filter((x) => x.detalle.concepto === "Retención de ICA practicada a proveedores");
    expect(deReteica.map((x) => [x.sede_id, x.detalle.documento?.split(" ")[1]]).sort()).toEqual([[CABLE, "BE-1261"], [CIRCUNVALAR, "AT-1373"]].sort());
    expect(deReteica.find((x) => x.sede_id === CIRCUNVALAR)?.detalle).toMatchObject({ esperado: "$ 3.851", registrado: "$ 3.209", diferencia: "-$ 642" });
    expect(deReteica.find((x) => x.sede_id === CABLE)?.detalle).toMatchObject({ esperado: "$ 15.822", registrado: "$ 31.644" });
    const contraWo = todas.filter((x) => (x.detalle.concepto ?? "").endsWith(", contra World Office"));
    expect(contraWo.map((x) => [x.sede_id, x.detalle.documento?.split(" ").slice(0, 2).join(" ")]).sort()).toEqual([[CABLE, "Factura BE-1261"], [CABLE, "Ventas del"], [CENTRO, "Factura BE-1260"]].sort());
    const excepciones = todas.filter((x) => !deReteica.includes(x) && !contraWo.includes(x));
    expect(excepciones.map((x) => [x.motivo, x.sede_id])).toEqual([["diferencia_de_retenciones", CENTRO]]);
    expect(excepciones[0]?.detalle).toMatchObject({ concepto: "Retención en la fuente que practicó el datáfono", documento: "Liquidación DAT-CEN-1023 del 2026-10-23" });
    expect(excepciones[0]?.detalle.diferencia).toMatch(/^\$ \d/);

    const reportes = await sql<{ sede_id: string; filas: Record<string, string>[] }[]>`
      select r.sede_id, r.filas from reportes r join sedes s on s.id = r.sede_id where r.empresa_id = ${empresa} and r.modulo = 'impuestos' order by s.nombre`;
    expect(reportes.map((r) => r.sede_id)).toEqual([CABLE, CENTRO, CIRCUNVALAR]);
    const fila = (sede: number, concepto: string) => reportes[sede]?.filas.find((f) => f.concepto === concepto);
    // En Cable todo coincide; en Centro, solo la retención en la fuente del datáfono se aparta.
    for (const concepto of ["Retención en la fuente que practicó el datáfono", "Retención de ICA que practicó el datáfono", "Retención en la fuente practicada en compras", "Impuesto al consumo de las ventas"]) {
      expect(fila(0, concepto)?.diferencia).toBe("$ 0");
      if (concepto !== "Retención en la fuente que practicó el datáfono") expect(fila(1, concepto)?.diferencia).toBe("$ 0");
    }
    expect(fila(1, "Retención en la fuente que practicó el datáfono")?.diferencia).toBe(excepciones[0]?.detalle.diferencia);

    // El ICA lo aprueba el contador, en un solo paso, y queda confirmado.
    const delCentro = docs.find((d) => d.sede_id === CENTRO);
    const aprobados = await aprobar(contador, [delCentro?.id ?? ""]);
    expect(aprobados.fallidos).toEqual([]);
    expect(await enviarPendientes(contador, conector, { documentos: [delCentro?.id ?? ""] })).toMatchObject({ confirmados: 1 });
  }, 600_000);

  it("el contador agrega una tarifa de ICA con fecha de inicio; no edita la anterior, y los documentos de octubre no cambian", async () => {
    const antesDelCambio = await documentosDe("impuestos");
    const nueva = { clave: "ica.tarifa.17001", valor: "0,009", vigente_desde: "2026-11-01", fuente: "Acuerdo municipal de ejemplo, no el real", estado: "supuesto" };

    // Un colaborador no puede.
    expect((await agregarVigencia(centro, perfilDe("centro@cecilia.test"), nueva)).ok).toBe(false);
    const agregado = await agregarVigencia(contador, perfilDe("contador@cecilia.test"), nueva);
    expect(agregado).toMatchObject({ ok: true });
    const filas = await sql<{ valor: string; vigente_desde: string; fuente: string; creado_por: string | null }[]>`
      select valor, vigente_desde::text, fuente, creado_por from parametros where empresa_id = ${empresa} and clave = 'ica.tarifa.17001' order by vigente_desde`;
    expect(filas).toEqual([
      { valor: "0.007", vigente_desde: "2026-01-01", fuente: "Manizales. Valor de ejemplo, no el real", creado_por: null },
      { valor: "0.009", vigente_desde: "2026-11-01", fuente: "Acuerdo municipal de ejemplo, no el real", creado_por: idDeUsuario("contador@cecilia.test") },
    ]);
    const rastro = await sql<{ n: number }[]>`select count(*)::int as n from bitacora where empresa_id = ${empresa} and accion = 'parametro.agregar' and creado_en >= ${inicio}::timestamptz`;
    expect(rastro[0]?.n).toBe(1);

    // La misma fecha otra vez no entra, y la fila anterior no se edita ni se borra.
    const repetido = await agregarVigencia(contador, perfilDe("contador@cecilia.test"), { ...nueva, valor: "0.010" });
    expect(repetido.ok).toBe(false);
    const editado = await contador.from("parametros").update({ valor: "0.001" }).eq("clave", "ica.tarifa.17001").eq("vigente_desde", "2026-01-01").select("id");
    expect(editado.data ?? []).toEqual([]); // sin política de edición, la base no toca ninguna fila
    const borrado = await contador.from("parametros").delete().eq("clave", "ica.tarifa.17001").select("id");
    expect(borrado.error).not.toBeNull();
    const siguen = await sql<{ valor: string }[]>`select valor from parametros where empresa_id = ${empresa} and clave = 'ica.tarifa.17001' order by vigente_desde`;
    expect(siguen.map((f) => f.valor)).toEqual(["0.007", "0.009"]);

    // Octubre no cambia: calcular otra vez no propone nada nuevo y los documentos siguen con su total al 7 por mil.
    expect(await procesarModulo(contador, "impuestos")).toMatchObject({ ok: true, propuestas: 0 });
    expect(await documentosDe("impuestos")).toEqual(antesDelCambio);
    const [cable] = await sql<{ tarifa: string }[]>`
      select (select c ->> 'valor' from jsonb_array_elements(d.explicacion -> 'campos') c where c ->> 'campo' = 'Tarifa de ICA') as tarifa
      from documentos d where d.empresa_id = ${empresa} and d.modulo = 'impuestos' and d.sede_id = ${CABLE}`;
    expect(cable?.tarifa).toBe("0.007");

    // Una tarifa para un municipio nuevo (Armenia) también entra por el mismo camino.
    expect(await agregarVigencia(contador, perfilDe("contador@cecilia.test"), { clave: "ica.tarifa.63001", valor: "0.006", vigente_desde: "2026-11-01", fuente: "Acuerdo de ejemplo, no el real", estado: "supuesto" })).toMatchObject({ ok: true });
  }, 240_000);
});
