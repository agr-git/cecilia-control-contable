// R11 · Lo que el demo agrega para el rediseño (tasks/r11-arquitectura-de-datos-y-datos-simulados.md, «Datos
// simulados»; docs/diseno/rebuild/arquitectura-de-datos.md, sección 6):
//   1. los trece meses anteriores a octubre, como historia ya trabajada (simulador/historia.ts);
//   2. lo que va de noviembre hasta el 10 («hoy», FECHA_DEMO): lo nuevo de World Office del 9 y 10, las cajas que
//      Centro y Cable ya cuadraron, el archivo de ventas con error de Circunvalar;
//   3. el trabajo pendiente de cada una de las seis personas y las dos invitaciones, hecho con la sesión de cada
//      quien y por las mismas funciones que usarán las pantallas (traspasos, novedades, preguntas, nómina devuelta).
// Determinista: dos corridas dejan el mismo estado. Noviembre no tiene periodos: así «Cierre por sede» sigue en
// octubre, el mes de trabajo (DR-16). Nunca imprime un valor de .env.local.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { almacenDeSupabase } from "../app/api/doble-wo/_doble/almacen-supabase";
import { almacenConMemoria } from "./_almacen-en-memoria";
import { atender } from "../app/api/doble-wo/_doble/servidor";
import { crearConector, type Conector } from "../conector-wo/cliente";
import { leerComprasDeWo } from "../lib/compras-wo";
import { procesarModulo } from "../lib/procesar";
import { cargarSoporteDeSede } from "../lib/soportes/servicio";
import { quienLoTiene, type EstadoDelObjeto, type RolQueRecibe, type TipoDeTraspaso } from "../nucleo/traspasos";
import { idDe } from "../simulador/azar";
import { generarHistoria, type Historia } from "../simulador/historia";
import type { Fila, MesSembrado } from "../simulador/index";
import type { Base, Transaccion } from "./_base";
import { nuevoEnlace } from "../nucleo/ingreso";
import { ErrorDeConfiguracion, exigirVariable } from "./_arranque";
import { entrar, explicarOtraVezEnCentro } from "./_demo";

export const HOY_DEL_DEMO = "2026-11-10";
// «Ahora» en el demo: el 10 de noviembre a las 10 de la mañana en Bogotá.
export const AHORA_DEL_DEMO = "2026-11-10T15:00:00Z";

// Las dos invitaciones del demo (ficticias). No tienen contraseña: todavía no han entrado.
export const INVITACIONES_DEL_DEMO = [
  { clave: "invitado-cable", nombre: "Camilo Jaramillo", correo: "camilo.cable@cecilia.test", rol: "colaborador", sede: "Cable", creada: "2026-11-10T14:00:00Z", vence: "2026-11-11T14:00:00Z" },
  { clave: "invitada-auxiliar", nombre: "Paula Rodríguez", correo: "paula.auxiliar@cecilia.test", rol: "auxiliar", sede: null, creada: "2026-11-05T14:00:00Z", vence: "2026-11-06T14:00:00Z" },
] as const;

const LOTE = 400;

// El doble atiende en este mismo proceso, como en prepararDemo.
export function conectorDelDemo(): Conector {
  const token = `demo-${randomUUID()}`;
  const almacen = almacenConMemoria(almacenDeSupabase());
  return crearConector({
    variables: { WO_API_BASE_URL: "http://doble.test/api/doble-wo", WO_API_TOKEN: token },
    tiempoMs: 20_000,
    fetch: async (entrada, init) => atender(new Request(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.toString() : entrada.url, init), almacen, token),
  });
}

async function insertar(tx: Transaccion, tabla: string, filas: Fila[]): Promise<void> {
  const primera = filas[0];
  if (!primera) return;
  const columnas = Object.keys(primera).map((c) => `"${c}"`).join(", ");
  for (let desde = 0; desde < filas.length; desde += LOTE) {
    await tx.unsafe(
      `insert into public."${tabla}" (${columnas}) select ${columnas} from jsonb_populate_recordset(null::public."${tabla}", $1::text::jsonb)`,
      [JSON.stringify(filas.slice(desde, desde + LOTE))],
    );
  }
}

// 1. La historia. Va con los disparadores apagados dentro de su transacción (session_replication_role = replica):
// es trabajo que ya pasó por las puertas, y simulador/generador.test.ts comprueba que cumple cada una (cuadra,
// salió por la cola con su aprobación, el cupo de cada mes no pasa de 100, los periodos están cerrados).
// R32: conciliación procesó el crédito en octubre, antes de que llegara la historia con su desembolso y sus cuotas 1 a
// 6 (ya en World Office, con las llaves del motor). Con la historia puesta, la tabla del crédito se procesa otra vez:
// «Créditos» los ve en World Office y no repite ninguno (la cuota 7 ya está; la diferencia sigue abierta, una vez).
export async function procesarElCreditoConSuHistoria(sql: Base, empresa: string, conector: Conector): Promise<void> {
  const [marca] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
  await sql`update fuentes set estado = 'pendiente' where empresa_id = ${empresa} and modulo = 'conciliacion' and tipo = 'tabla_credito'`;
  const contador = await entrar("contador@cecilia.test");
  const r = await procesarModulo(contador, "conciliacion", {}, { modelo: null, conector });
  if (!r.ok) throw new ErrorDeConfiguracion(`demo: el crédito no se pudo procesar otra vez: ${r.mensaje}`);
  if (r.propuestas > 0) throw new ErrorDeConfiguracion(`demo: procesar el crédito con su historia propuso ${r.propuestas} documentos; no debía proponer ninguno.`);
  // Procesar conciliación vuelve a mirar la caja: la diferencia de efectivo de Centro, que el contador explicó antes
  // de cerrar, se abre otra vez. Se explica con lo mismo.
  await explicarOtraVezEnCentro(contador, sql, empresa, marca?.ahora ?? "1970-01-01");
}

// R34: los conteos de aseo y empaques de los trece meses anteriores (R24) van antes de procesar octubre: el aseo se
// compara con el consumo de los tres meses anteriores, y si llegan después de «octubre a medio camino», el demo lo
// propone «Sin meses anteriores». Es la misma tabla que generaba sembrarHistoria; solo cambia el momento.
export async function sembrarConteosDeLaHistoria(sql: Base, mes: MesSembrado): Promise<number> {
  const filas = generarHistoria(mes).tablas.conteos_inventario;
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await insertar(tx, "conteos_inventario", filas);
  });
  return filas.length;
}

export async function sembrarHistoria(sql: Base, mes: MesSembrado): Promise<Historia> {
  const historia = generarHistoria(mes);
  const t = historia.tablas;
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    for (const [tabla, filas] of [
      ["catalogo_wo", t.catalogo_wo], ["documentos", t.documentos], ["lineas", t.lineas], ["cola_salida", t.cola_salida], ["ventas_pos", t.ventas_pos],
      ["compras_wo", t.compras_wo], ["arqueos_caja", t.arqueos_caja], ["novedades_nomina", t.novedades_nomina], ["periodos", t.periodos], ["bitacora", t.bitacora],
      // R24: conteos_inventario ya no va aquí; lo siembra sembrarConteosDeLaHistoria, antes de procesar octubre (R34).
    ] as const) await insertar(tx, tabla, filas);
    for (const tope of t.tope_wo) {
      await tx`insert into tope_wo (empresa_id, periodo, usados, limite, actualizado_en) values (${String(tope.empresa_id)}, ${String(tope.periodo)}, ${Number(tope.usados)}, 100, ${String(tope.actualizado_en)})
               on conflict (empresa_id, periodo) do update set usados = tope_wo.usados + excluded.usados`;
    }
    for (const c of historia.cierresDeSeptiembre) {
      await tx`update periodos set cerrado_en = ${c.cerrado_en} where sede_id = ${c.sede_id} and mes = '2026-09' and estado = 'cerrado'`;
      await tx`update bitacora set creado_en = ${c.cerrado_en} where empresa_id = ${mes.empresaId} and accion = 'periodo.cerrar'
               and entidad_id in (select id::text from periodos where sede_id = ${c.sede_id} and mes = '2026-09')`;
    }
    // D93 (migración 113): con los disparadores apagados, el cuadre de toda la empresa se comprueba una vez al final.
    await tx`select comprobar_cuadre_de_empresa(${mes.empresaId})`;
  });
  return historia;
}

const huellaDe = (texto: string): string => createHash("sha256").update(texto).digest("hex");

async function exigir<T>(promesa: PromiseLike<{ data: T; error: { code?: string; message: string } | null }>, que: string): Promise<T> {
  const { data, error } = await promesa;
  if (error) throw new ErrorDeConfiguracion(`demo: ${que} (${error.code ?? "sin código"}: ${error.message})`);
  return data;
}

export interface PendientesDelDemo {
  comprasDeNoviembre: number;
  novedades: number;
  traspasos: number;
  invitaciones: number;
}

// 2 y 3. Noviembre hasta el 10 y el trabajo de cada persona.
export async function prepararPersonas(sql: Base, mes: MesSembrado, conector: Conector): Promise<PendientesDelDemo> {
  const empresa = mes.empresaId;
  const sede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  const persona = (correo: string): string => mes.usuarios.find((u) => u.correo === correo)?.id ?? "";
  const [duena, contador, auxiliar, centro, cable, circunvalar] = await Promise.all(
    ["cecilia@cecilia.test", "contador@cecilia.test", "auxiliar@cecilia.test", "centro@cecilia.test", "cable@cecilia.test", "circunvalar@cecilia.test"].map((c) => entrar(c)),
  ) as [SupabaseClient, SupabaseClient, SupabaseClient, SupabaseClient, SupabaseClient, SupabaseClient];

  // --- Noviembre: lo que World Office causó el 9 y el 10 ----------------------------------------------------
  // Tres compras nuevas, copiadas de compras de octubre del mismo proveedor (otro número y otro CUFE): una de Centro,
  // la que Yuliana confirma hoy, y dos de Cable.
  const modelos = await sql<{ id: string; prefijo: string; id_tercero: string; valor_total: string; concepto: string; cuerpo: Record<string, unknown> }[]>`
    select id::text, prefijo, id_tercero::text, valor_total::text, concepto, cuerpo from doble_wo.compras_dian
    where estado = 'causada' and cuerpo ->> 'tipo' = 'FC' and prefijo in ('AC', 'LM', 'BE') order by id`;
  const elegir = (prefijo: string, centroCosto: string) => modelos.find((m) => m.prefijo === prefijo && JSON.stringify(m.cuerpo).includes(`"idCentroCosto":${centroCostoId(mes, centroCosto)}`));
  const nuevas = [
    { prefijo: "AC", cc: "CC-01", fecha: "2026-11-10", id: 79001 },
    { prefijo: "LM", cc: "CC-02", fecha: "2026-11-09", id: 79002 },
    { prefijo: "BE", cc: "CC-02", fecha: "2026-11-10", id: 79003 },
  ];
  for (const n of nuevas) {
    const m = elegir(n.prefijo, n.cc) ?? modelos.find((x) => x.prefijo === n.prefijo);
    if (!m) throw new ErrorDeConfiguracion(`demo: falta una compra de ${n.prefijo} para copiar en noviembre`);
    const numero = 7000 + (n.id % 100);
    const cuerpo = { ...m.cuerpo, numeroExterno: String(numero) };
    await sql`
      insert into doble_wo.compras_dian (id, estado, fecha, numero, prefijo, id_tercero, valor_total, concepto, cufe, cuerpo, creado_en, modificado_en)
      values (${n.id}, 'causada', ${n.fecha}, ${numero}, ${n.prefijo}, ${m.id_tercero}, ${m.valor_total}, ${`Factura ${n.prefijo}-${numero} ${m.concepto.replace(/^Factura \S+ /, "")}`},
              ${huellaDe(`cufe-ficticio|${n.id}`) + huellaDe(`cufe-ficticio|${n.id}|b`).slice(0, 32)}, ${sql.json(cuerpo as Parameters<typeof sql.json>[0])},
              (${n.fecha}::date + time '08:00') at time zone 'America/Bogota', (${n.fecha}::date + time '08:00') at time zone 'America/Bogota')
      on conflict (id) do nothing`;
  }
  const lectura = await leerComprasDeWo(auxiliar, conector, "2026-11");
  if (!lectura.ok) throw new ErrorDeConfiguracion(`demo: no se pudo leer noviembre de World Office: ${lectura.mensaje}`);
  const procesadas = await procesarModulo(auxiliar, "compras", {}, { modelo: null, conector, hoy: HOY_DEL_DEMO });
  if (!procesadas.ok) throw new ErrorDeConfiguracion(`demo: no se pudieron procesar las compras de noviembre: ${procesadas.mensaje}`);

  // Centro y Cable cuadraron la caja del 1 al 9 de noviembre; Circunvalar no (le faltan desde el 28 de octubre).
  // En una sola sentencia (D93: inserción en lote).
  const arqueos = (["Centro", "Cable"] as const).flatMap((nombre) => Array.from({ length: 9 }, (_, i) => {
    const fecha = `2026-11-0${i + 1}`;
    return { id: idDe("arqueo", nombre.toLowerCase(), fecha), sede_id: sede(nombre), fecha, contado_centavos: (1_850_000 + (i + 1) * 37_000) * 100, registrado_por: persona(`${nombre.toLowerCase()}@cecilia.test`) };
  }));
  await sql`insert into arqueos_caja (id, empresa_id, sede_id, fecha, contado_centavos, nota, registrado_por, registrado_en)
            select x.id, ${empresa}, x.sede_id, x.fecha, x.contado_centavos, '', x.registrado_por, (x.fecha + time '23:00') at time zone 'America/Bogota'
            from jsonb_to_recordset(${JSON.stringify(arqueos)}::text::jsonb) as x(id uuid, sede_id uuid, fecha date, contado_centavos bigint, registrado_por uuid)
            on conflict do nothing`;

  // Circunvalar subió el archivo de ventas de su punto de venta del 1 al 9 de noviembre y no se pudo leer (issue #1).
  // SUPUESTO [S]: lo marca «con error» la lectura de ventas; noviembre no tiene periodos en el demo y aquí se marca igual.
  const roto = "fecha;total\n2026-11-01;sin dato\n";
  const { data: fuente } = await circunvalar.from("fuentes").insert({
    empresa_id: empresa, sede_id: sede("Circunvalar"), modulo: "inventarios", periodo: "2026-11", tipo: "ventas", nombre: "ventas-pos-circunvalar-noviembre.csv",
    formato: "csv", contenido: roto, huella: huellaDe(roto), ocurrencia: 1, cargada_por: persona("circunvalar@cecilia.test"),
  }).select("id").single();
  if (!fuente) throw new ErrorDeConfiguracion("demo: Circunvalar no pudo subir su archivo de ventas");
  await sql`update fuentes set estado = 'con_error', procesada_en = ${AHORA_DEL_DEMO}, cargada_en = '2026-11-10T13:10:00Z' where id = ${(fuente as { id: string }).id}`;

  // --- Natalia (auxiliar) -------------------------------------------------------------------------------------
  // Devuelve a Luz Dary el recibo de caja menor que subió sin valor (R10).
  const [reciboDeLuz] = await sql<{ id: string }[]>`select id from soportes where empresa_id = ${empresa} and sede_id = ${sede("Circunvalar")} and estado = 'por_completar' and cargado_por = ${persona("circunvalar@cecilia.test")} order by cargado_en limit 1`;
  if (!reciboDeLuz) throw new ErrorDeConfiguracion("demo: falta el recibo de caja menor de Circunvalar");
  await exigir(auxiliar.rpc("traspaso_devolver_a_la_sede", { p_objeto: "soporte", p_id: reciboDeLuz.id, p_motivo: "valor_ilegible", p_nota: "" }), "Natalia no pudo devolver el recibo de Luz Dary");
  // Pasa al contador las frutas de Cable que llegaron distintas.
  const frutas = String(mes.tablas.recibos_bien.find((r) => r.como === "distinto")?.id ?? "");
  await exigir(auxiliar.rpc("traspaso_pasar_al_contador", { p_objeto: "recibo", p_id: frutas, p_nota: "Llegaron seis aguacates menos. ¿Pedimos nota crédito o lo dejamos así?" }), "Natalia no pudo pasar las frutas");
  // Y otro caso que Hernán le devuelve: el gas de Circunvalar con la cuenta de aseo.
  const [gas] = await sql<{ id: string }[]>`
    select d.id from documentos d where d.empresa_id = ${empresa} and d.sede_id = ${sede("Circunvalar")} and d.modulo = 'compras' and d.estado = 'en_revision'
    order by (d.tercero = '900100011') desc, d.fecha, d.id limit 1`;
  if (!gas) throw new ErrorDeConfiguracion("demo: falta una compra de Circunvalar por revisar");
  const pasado = await exigir(auxiliar.rpc("traspaso_pasar_al_contador", { p_objeto: "documento", p_id: gas.id, p_nota: "World Office puso el gas con la cuenta de aseo. ¿Lo corrijo?" }), "Natalia no pudo pasar el gas");
  await exigir(contador.rpc("traspaso_devolver_a_la_auxiliar", { p_traspaso: pasado, p_nota: "Sí: corrígelo a la cuenta del gas, 513550, y apruébalo." }), "Hernán no pudo devolver el gas");

  // --- Brayan (Cable) -----------------------------------------------------------------------------------------
  // Sube un recibo nuevo con todos sus datos: queda para Natalia.
  const subido = await cargarSoporteDeSede(cable, {
    sede: sede("Cable"), modelo: null,
    datos: { proveedor_nombre: "Plaza de mercado de Cable", fecha: "2026-11-09", valor: "2850000", concepto: "Cilantro, limones y tomate de árbol", caja_menor: true },
    imagenes: [{ mime: "image/jpeg", base64: Buffer.from("recibo ficticio de la plaza de Cable, 9 de noviembre de 2026").toString("base64") }],
  });
  if (!subido.ok) throw new ErrorDeConfiguracion(`demo: Brayan no pudo subir su recibo: ${subido.mensaje}`);
  const empleados = async (nombre: string): Promise<string[]> =>
    (await sql<{ identificacion: string }[]>`select identificacion from empleados_de_la_sede(${sede(nombre)})`).map((e) => e.identificacion);
  const [, cocineroCable, auxiliarCable] = await empleados("Cable");
  await exigir(cable.rpc("novedad_reportar", { p_empleado: cocineroCable, p_tipo: "horas_extra", p_fecha: "2026-11-07", p_minutos: 180, p_nota: "Se quedó cerrando después del evento", p_jornada: "nocturna" }), "Brayan no pudo reportar");
  await exigir(cable.rpc("novedad_reportar", { p_empleado: auxiliarCable, p_tipo: "recargo_nocturno", p_fecha: "2026-11-08", p_minutos: 120, p_nota: "" }), "Brayan no pudo reportar");
  // Yuliana reporta una incapacidad (sin diagnóstico).
  const [, cocineroCentro] = await empleados("Centro");
  await exigir(centro.rpc("novedad_reportar", { p_empleado: cocineroCentro, p_tipo: "incapacidad", p_fecha: "2026-11-06", p_dias: 2, p_nota: "Trajo la incapacidad de la EPS" }), "Yuliana no pudo reportar");
  // Luz Dary reporta unas horas extra, y Hernán le pregunta.
  const [, , , meseroCircunvalar] = await empleados("Circunvalar");
  const deLuz = await exigir(circunvalar.rpc("novedad_reportar", { p_empleado: meseroCircunvalar, p_tipo: "horas_extra", p_fecha: "2026-11-08", p_minutos: 240, p_nota: "", p_jornada: "diurna" }), "Luz Dary no pudo reportar");
  await exigir(contador.rpc("novedad_preguntar", { p_id: deLuz, p_texto: "¿Fueron cuatro horas diurnas o parte fue después de las 9 de la noche?" }), "Hernán no pudo preguntar");

  // --- Hernán (contador) le pregunta a Brayan por el candado de la bodega ---------------------------------------
  const [conteo] = await sql<{ id: string }[]>`
    select id from documentos where empresa_id = ${empresa} and sede_id = ${sede("Cable")} and modulo = 'inventarios'
      and coalesce(explicacion -> 'datos' ->> 'ajuste', 'faltantes') = 'faltantes' order by fecha desc, id limit 1`;
  if (!conteo) throw new ErrorDeConfiguracion("demo: falta un documento de inventarios de Cable");
  await exigir(contador.from("comentarios").insert({ empresa_id: empresa, documento_id: conteo.id, autor: persona("contador@cecilia.test"), para: persona("cable@cecilia.test"), texto: "Brayan, ¿la bodega tenía el candado puesto el 30 de octubre? Falta carne en el conteo." }), "Hernán no pudo preguntar a Brayan");

  // Hernán propone que las compras de proveedores con historia se aprueben solas; la dueña no la ha activado.
  await exigir(contador.from("politicas_aprobacion").insert({ empresa_id: empresa, modulo: "compras", confirmaciones_minimas: 3, tope_centavos: 150_000_000, propuesta_por: persona("contador@cecilia.test"), activa: false }), "Hernán no pudo proponer qué se aprueba solo");

  // --- Cecilia (dueña) devuelve la nómina de Circunvalar a Hernán ----------------------------------------------
  const [nomina] = await sql<{ id: string }[]>`
    select id from documentos where empresa_id = ${empresa} and sede_id = ${sede("Circunvalar")} and modulo = 'nomina' and estado = 'en_revision' and validado_en is not null`;
  if (!nomina) throw new ErrorDeConfiguracion("demo: falta la nómina validada de Circunvalar");
  await exigir(duena.rpc("nomina_devolver", { p_documento: nomina.id, p_motivo: "Las horas extra de Circunvalar no coinciden con los turnos que me mandó Luz Dary. Revísalas, por favor." }), "Cecilia no pudo devolver la nómina");

  // --- Las dos invitaciones: una pendiente (vence mañana) y otra vencida ----------------------------------------
  const admin = createClient(exigirVariable("NEXT_PUBLIC_SUPABASE_URL"), exigirVariable("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } }).auth.admin;
  for (const inv of INVITACIONES_DEL_DEMO) {
    const id = idDe("usuario", inv.clave);
    const existente = await admin.getUserById(id);
    if (!existente.data.user) {
      const { error } = await admin.createUser({ id, email: inv.correo, email_confirm: true, user_metadata: { nombre: inv.nombre } });
      if (error) throw new ErrorDeConfiguracion(`demo: no se pudo crear la cuenta de ${inv.correo} (${error.code ?? String(error.status)})`);
    }
    const plantilla = inv.rol === "auxiliar" ? ["compras", "egresos", "conciliacion", "inventarios", "impuestos"] : ["compras", "inventarios", "conciliacion"];
    const acciones = inv.rol === "auxiliar" ? ["ver", "cargar", "aprobar"] : ["ver", "cargar"];
    const permisos = plantilla.flatMap((modulo) => acciones.map((accion) => ({ id: idDe("permiso", inv.clave, modulo, inv.sede ?? "todas", accion), modulo, accion })));
    const enlace = idDe("enlace", inv.clave);
    // La persona, sus permisos (en lote), su enlace y la bitácora, en una sola transacción (D93).
    await sql.begin(async (tx) => {
      await tx`insert into perfiles (id, empresa_id, nombre, correo, rol, sede_id, activo, creado_en)
               values (${id}, ${empresa}, ${inv.nombre}, ${inv.correo}, ${inv.rol}, ${inv.sede ? sede(inv.sede) : null}, true, ${inv.creada})
               on conflict (id) do update set activo = true`;
      await tx`insert into permisos (id, empresa_id, perfil_id, modulo, sede_id, accion, creado_en)
               select x.id, ${empresa}, ${id}, x.modulo, ${inv.sede ? sede(inv.sede) : null}, x.accion, ${inv.creada}
               from jsonb_to_recordset(${JSON.stringify(permisos)}::text::jsonb) as x(id uuid, modulo text, accion text)
               on conflict do nothing`;
      await tx`insert into enlaces_de_acceso (id, empresa_id, perfil_id, tipo, huella, creado_por, creado_en, vence_en)
               values (${enlace}, ${empresa}, ${id}, 'invitacion', ${huellaDe(`enlace ficticio del demo ${inv.clave}`)}, ${persona("cecilia@cecilia.test")}, ${inv.creada}, ${inv.vence})
               on conflict (id) do nothing`;
      await tx`insert into bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle, creado_en)
               values (${empresa}, ${persona("cecilia@cecilia.test")}, 'enlace.crear', 'enlaces_de_acceso', ${enlace}, ${tx.json({ tipo: "invitacion", persona: inv.nombre })}, ${inv.creada})`;
    });
  }

  const [cuenta] = await sql<{ traspasos: number; novedades: number }[]>`
    select (select count(*)::int from traspasos where empresa_id = ${empresa} and estado = 'abierto') as traspasos,
           (select count(*)::int from novedades_nomina where empresa_id = ${empresa} and periodo = '2026-11') as novedades`;
  return { comprasDeNoviembre: lectura.nuevas, novedades: cuenta?.novedades ?? 0, traspasos: cuenta?.traspasos ?? 0, invitaciones: INVITACIONES_DEL_DEMO.length };
}

function centroCostoId(mes: MesSembrado, codigo: string): number {
  return Number(mes.tablas.catalogo_wo.find((c) => c.tipo === "centro_costo" && c.codigo === codigo)?.id_wo ?? 0);
}

// El cupo de lo que el demo mandó hoy: si el reloj de la máquina está en otro mes que FECHA_DEMO, lo que salió se
// cuenta en el mes del demo, para que «Quedan N de 100» de noviembre diga lo que pasó el 10 de noviembre.
export async function cupoEnElMesDelDemo(sql: Base, empresa: string, mesDelDemo: string): Promise<void> {
  const [reloj] = await sql<{ mes: string }[]>`select periodo_de(now()) as mes`;
  if (!reloj || reloj.mes === mesDelDemo) return;
  await sql.begin(async (tx) => {
    const [movidos] = await tx<{ n: number }[]>`
      with m as (update cola_salida set cupo_periodo = ${mesDelDemo} where empresa_id = ${empresa} and cupo_periodo = ${reloj.mes} returning 1) select count(*)::int as n from m`;
    const n = movidos?.n ?? 0;
    if (n === 0) return;
    await tx`delete from tope_wo where empresa_id = ${empresa} and periodo = ${reloj.mes}`;
    await tx`insert into tope_wo (empresa_id, periodo, usados, limite) values (${empresa}, ${mesDelDemo}, ${n}, 100)
             on conflict (empresa_id, periodo) do update set usados = tope_wo.usados + ${n}`;
  });
}

// --- pnpm demo --resumen ---------------------------------------------------------------------------------------

export interface FilaDelResumen { mes: string; sede: string; ventas: string; compras: number; comprasPesos: string; documentos: number; cupo: number | null }

const millones = (centavos: string | bigint): string => `${(Number(BigInt(centavos) / 100n) / 1e6).toFixed(1)} M`;

export async function resumenPorMes(sql: Base, empresa: string): Promise<FilaDelResumen[]> {
  const filas = await sql<{ mes: string; sede: string; ventas: string; compras: number; compras_pesos: string; documentos: number; cupo: number | null }[]>`
    with meses as (select distinct periodo as mes from ventas_pos where empresa_id = ${empresa} union select distinct periodo from compras_wo where empresa_id = ${empresa})
    select m.mes, s.nombre as sede,
      coalesce((select sum(v.base_centavos) from ventas_pos v where v.empresa_id = ${empresa} and v.sede_id = s.id and v.periodo = m.mes), 0)::text as ventas,
      (select count(*)::int from compras_wo c where c.empresa_id = ${empresa} and c.sede_id = s.id and c.periodo = m.mes) as compras,
      coalesce((select sum(case when c.tipo = 'NCC' then -c.valor_total_centavos else c.valor_total_centavos end) from compras_wo c where c.empresa_id = ${empresa} and c.sede_id = s.id and c.periodo = m.mes), 0)::text as compras_pesos,
      (select count(*)::int from documentos d join cola_salida q on q.documento_id = d.id and q.estado = 'confirmado'
        where d.empresa_id = ${empresa} and d.sede_id = s.id and d.periodo = m.mes) as documentos,
      (select t.usados from tope_wo t where t.empresa_id = ${empresa} and t.periodo = m.mes) as cupo
    from meses m cross join sedes s where s.empresa_id = ${empresa}
    order by m.mes, s.nombre`;
  return filas.map((f) => ({ mes: f.mes, sede: f.sede, ventas: f.ventas, compras: f.compras, comprasPesos: f.compras_pesos, documentos: f.documentos, cupo: f.cupo }));
}

interface FilaMandada { objeto: string; estado: string; traspaso: { tipo: TipoDeTraspaso; para: string | null; para_nombre: string | null; para_rol: RolQueRecibe } | null }
const estadoDe = (f: FilaMandada): EstadoDelObjeto =>
  f.objeto === "soporte" ? { objeto: "soporte", estado: f.estado }
    : f.objeto === "recibo" ? { objeto: "recibo", estado: f.estado === "distinto" ? "distinto" : "todo" }
      : f.objeto === "novedad" ? { objeto: "novedad", estado: f.estado as "reportada" }
        : { objeto: "soporte", estado: "listo" }; // fuentes y cajas: ya están en la plataforma

// Lo que le toca a cada persona y lo que espera a otros, leído con su propia sesión y por las lecturas del rediseño.
export async function resumenPorPersona(): Promise<{ persona: string; leToca: Record<string, number>; espera: Record<string, number> }[]> {
  const contar = (filas: { tipo: string }[] | null): Record<string, number> => {
    const r: Record<string, number> = {};
    for (const f of filas ?? []) r[f.tipo] = (r[f.tipo] ?? 0) + 1;
    return r;
  };
  const salida: { persona: string; leToca: Record<string, number>; espera: Record<string, number> }[] = [];
  for (const [correo, nombre, rol] of [
    ["cecilia@cecilia.test", "Cecilia (dueña)", "dueno"], ["contador@cecilia.test", "Hernán (contador)", "contador"], ["auxiliar@cecilia.test", "Natalia (auxiliar)", "auxiliar"],
    ["cable@cecilia.test", "Brayan (Cable)", "colaborador"], ["circunvalar@cecilia.test", "Luz Dary (Circunvalar)", "colaborador"], ["centro@cecilia.test", "Yuliana (Centro)", "colaborador"],
  ] as const) {
    const cliente = await entrar(correo);
    const toca = rol === "colaborador"
      ? (await cliente.rpc("te_falta_hoy", { p_hoy: HOY_DEL_DEMO })).data as { tipo: string }[] | null
      : (await cliente.rpc("te_toca_a_ti", { p_ahora: AHORA_DEL_DEMO })).data as { tipo: string }[] | null;
    const leToca = contar(toca);
    if (rol === "auxiliar") {
      const dia = (await cliente.rpc("tu_dia", { p_hoy: HOY_DEL_DEMO })).data as { coinciden?: number; distintas?: number; de_las_sedes?: { soportes?: number }; enviar?: { devueltos_por_world_office?: number } } | null;
      leToca["por_revisar_que_coinciden"] = Number(dia?.coinciden ?? 0);
      leToca["por_revisar_distintas"] = Number(dia?.distintas ?? 0);
      leToca["soportes_de_las_sedes"] = Number(dia?.de_las_sedes?.soportes ?? 0);
      leToca["devueltos_por_world_office"] = Number(dia?.enviar?.devueltos_por_world_office ?? 0);
    }
    // Del colaborador: lo que mandó desde el 1 de octubre y todavía tiene otra persona («Lo tiene Natalia»).
    const espera = rol === "colaborador"
      ? contar(((await cliente.rpc("lo_que_mande", { p_desde: "2026-10-01" })).data as FilaMandada[] | null ?? [])
          .map((f) => quienLoTiene(estadoDe(f), f.traspaso ? { tipo: f.traspaso.tipo, de: { id: "", nombre: "" }, para: f.traspaso.para_nombre ? { id: f.traspaso.para ?? "", nombre: f.traspaso.para_nombre } : null, paraRol: f.traspaso.para_rol } : null))
          .filter((q) => (q.quien === "persona" && !nombre.startsWith(q.nombre.split(" ")[0] ?? "")) || (q.quien === "rol" && q.rol !== "colaborador"))
          .map((q) => ({ tipo: q.texto })))
      : contar((await cliente.rpc("esperando_a_otros")).data as { tipo: string }[] | null);
    salida.push({ persona: nombre, leToca, espera });
  }
  return salida;
}

export async function imprimirResumen(sql: Base, empresa: string, entorno: string): Promise<void> {
  console.log(`demo --resumen (${entorno}): lo que dejó el demo, con «hoy» el ${HOY_DEL_DEMO}`);
  console.log("  mes      sede          ventas    compras        documentos  cupo del mes");
  let ultimo = "";
  for (const f of await resumenPorMes(sql, empresa)) {
    const cupo = f.mes === ultimo ? "" : f.cupo === null ? "sin envíos" : `${f.cupo} de 100`;
    ultimo = f.mes;
    console.log(`  ${f.mes}  ${f.sede.padEnd(12)} ${millones(f.ventas).padStart(9)} ${String(f.compras).padStart(4)} por ${millones(f.comprasPesos).padStart(8)} ${String(f.documentos).padStart(5)}       ${cupo}`);
  }
  const [nov] = await sql<{ usados: number | null }[]>`select usados from tope_wo where empresa_id = ${empresa} and periodo = '2026-11'`;
  console.log(`  2026-11  (hasta el 10)  cupo: ${nov?.usados ?? 0} de 100 — «Quedan ${100 - (nov?.usados ?? 0)} de 100 documentos este mes»`);
  console.log("  personas: lo que le toca al entrar · lo que espera a otros");
  for (const p of await resumenPorPersona()) {
    const toca = Object.entries(p.leToca).filter(([, n]) => n > 0).map(([k, n]) => `${k} ${n}`).join(", ") || "nada";
    const espera = Object.entries(p.espera).map(([k, n]) => `${k} ${n}`).join(", ") || "—";
    console.log(`    ${p.persona.padEnd(24)} le toca: ${toca} · espera: ${espera}`);
  }
  const invitaciones = await sql<{ nombre: string; estado: string }[]>`
    select p.nombre, case when e.vence_en > ${AHORA_DEL_DEMO}::timestamptz then 'pendiente' else 'vencida' end as estado
    from enlaces_de_acceso e join perfiles p on p.id = e.perfil_id where e.empresa_id = ${empresa} and e.usado_en is null and e.eliminado_en is null order by e.creado_en`;
  for (const i of invitaciones) console.log(`    invitación ${i.estado}: ${i.nombre}`);
}

// R14 · `pnpm demo --enlace`: un enlace nuevo para la invitación pendiente del demo (Camilo, de Cable), para probar la
// aceptación sin la pantalla de invitar (R15). Reemplaza los enlaces vivos anteriores, como enlace_crear. Devuelve el
// enlace para imprimirlo una vez; la base guarda solo su huella.
export async function enlaceNuevoDelDemo(sql: Base, empresa: string, correo: string = INVITACIONES_DEL_DEMO[0].correo): Promise<{ enlace: string; nombre: string }> {
  const [persona] = await sql<{ id: string; nombre: string }[]>`select id, nombre from perfiles where empresa_id = ${empresa} and correo = ${correo} and activo`;
  if (!persona) throw new ErrorDeConfiguracion(`demo --enlace: no está la persona invitada (${correo}). Corre antes ENTORNO=pruebas pnpm demo.`);
  const [duena] = await sql<{ id: string }[]>`select id from perfiles where empresa_id = ${empresa} and rol = 'dueno' and activo order by creado_en limit 1`;
  const { enlace, huella } = nuevoEnlace();
  await sql.begin(async (tx) => {
    const [nuevo] = await tx<{ id: string }[]>`insert into enlaces_de_acceso (empresa_id, perfil_id, tipo, huella, creado_por, vence_en)
              values (${empresa}, ${persona.id}, 'invitacion', ${huella}, ${duena?.id ?? null}, now() + interval '24 hours') returning id`;
    await tx`update enlaces_de_acceso set reemplazado_por = ${nuevo?.id ?? null}
             where perfil_id = ${persona.id} and id <> ${nuevo?.id ?? null} and usado_en is null and eliminado_en is null and reemplazado_por is null`;
    await tx`insert into bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
             values (${empresa}, ${duena?.id ?? null}, 'enlace.crear', 'enlaces_de_acceso', ${nuevo?.id ?? null}, ${tx.json({ tipo: "invitacion", persona: persona.nombre, origen: "pnpm demo --enlace" })})`;
  });
  return { enlace, nombre: persona.nombre };
}
