// La historia de octubre a medio camino, para grabar (tasks/b10-pulido-y-recorrido.md, «Comando del demo»; desde
// R2, tasks/r2-compras-leidas-de-wo.md). Parte del mes recién sembrado y hace, con la sesión del contador y por las
// mismas funciones que usan las pantallas, lo que una persona habría hecho antes de prender la cámara:
//   1. lee de World Office (el doble) las compras que causó desde la DIAN en octubre;
//   2. procesa los siete módulos registrados, en su orden;
//   3. aprueba las compras por revisar de Centro y Cable: casi todas quedan revisadas sin salir (World Office ya
//      las tiene) y la del cuarto frío, que una regla manda a Cable, sale como corrección por editarCompra;
//   4. aprueba lo demás de Centro y Cable hasta dejar la reserva de cupo (la nómina no: esa pide dos pasos; lo
//      «Sugerido» tampoco: el extintor de Cable espera en la bandeja con su confianza, para verlo en cámara);
//   5. valida la nómina de las tres sedes, sin autorizarla: eso lo hace la dueña en cámara;
//   6. envía lo aprobado al servidor doble.
// Circunvalar queda atrasada (R6: no ha cuadrado la caja del 28 al 31 de octubre) y con su lote «Causada por World Office» por revisar, listo para
// aprobar en cámara: dos de sus compras traen la sede del historial y al aprobarlas sale su corrección.
// Todo es determinista: el modelo de lenguaje va en respuestas grabadas, y la foto legible la lee el lector local.
// Desde R9 el extintor de Cable llega «Sugerido» por el historial de lo aprobado (sin modelo), con confianza media,
// después de aprobar la recarga de extintor de la caja menor de Centro. R10 (D64): la dueña enciende el modelo con la
// llave de demostración solo mientras se prepara el demo (para leer la foto de la papelería) y lo apaga al final; el
// recorrido lo enciende en el paso 3b. Circunvalar sube además un recibo de caja menor sin todos sus datos.
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { conReintentos, dormir, ESPERAS_DEL_INGRESO_MS } from "./_reintentar";
import { almacenDeSupabase } from "../app/api/doble-wo/_doble/almacen-supabase";
import { almacenConMemoria } from "./_almacen-en-memoria";
import { atender } from "../app/api/doble-wo/_doble/servidor";
import { crearConector } from "../conector-wo/cliente";
import { leerMesesAbiertos } from "../lib/compras-wo";
import { leerVentasDeMesesAbiertos } from "../lib/ventas";
import { modeloGrabadoDelDemo, type Modelo } from "../lib/modelo";
import { lectorLocal, lectorLocalDisponible } from "../lib/soportes/lector-local";
import { readFileSync } from "node:fs";
import { procesarModulo } from "../lib/procesar";
import { modulos } from "../motores/registro";
import { aprobar, descartar, descartarExcepcion, enviarPendientes, resolverExcepcion, validar } from "../nucleo/ciclo";
import { MODULOS_DEL_CIERRE } from "../nucleo/cierre";
import { hoy } from "../nucleo/tiempo";
import { cerrarSede } from "../lib/cierre";
import { leerElBuzon, type ResultadoDelBuzon } from "../lib/buzon/leer";
import { BUZON_DE_RECEPCION, UIDVALIDITY_DEL_BUZON } from "../simulador/buzon";
import { levantarBuzonSimulado } from "../simulador/buzon-imap";
import { generarMes } from "../simulador/index";
import { FOTOS_DEL_DEMO, hojaFicticia } from "../simulador/fotos-de-soportes";
import { cargarSoporteDeSede, decidirSoporte } from "../lib/soportes/servicio";
import type { Tratamiento } from "../nucleo/soportes/tipos";
import type { Base } from "./_base";
import { ErrorDeConfiguracion, exigirVariable } from "./_arranque";

export const SEDES_AL_DIA = ["Centro", "Cable"] as const;
// Cupo de World Office que el demo deja libre para lo que se hace en cámara (R1). Desde R2 las compras revisadas sin
// cambios no gastan cupo; la corrección sí. Desde R6 los datáfonos salen por semana y todo cabe: quedan 53 usados.
export const RESERVA_PARA_CAMARA = 20;
// R9: la foto legible del recibo de la ferretería (scripts/ocr/generar.py --demo), que lee el lector local.
export const FOTO_LEGIBLE = "simulador/fotos/recibo-ferreteria-cable.png";

// R4: el buzón de recepción del demo es el servidor IMAP simulado, en 127.0.0.1 y un puerto libre, con los correos
// ficticios de octubre. Se levanta en este proceso solo mientras se lee, con una clave de un solo uso.
export async function leerBuzonSimulado(cliente: SupabaseClient, registrar?: (linea: string) => void): Promise<Extract<ResultadoDelBuzon, { ok: true }>> {
  const usuario = BUZON_DE_RECEPCION;
  const clave = `buzon-${randomUUID()}`;
  const servidor = await levantarBuzonSimulado({ usuario, clave, uidvalidity: UIDVALIDITY_DEL_BUZON, mensajes: generarMes().buzon.map((c) => ({ uid: c.uid, eml: c.eml })) });
  try {
    const r = await leerElBuzon(cliente, { host: "127.0.0.1", puerto: servidor.puerto, usuario, clave, tls: false, carpeta: "INBOX" }, { registrar });
    if (!r.ok) throw new ErrorDeConfiguracion(`buzón: ${r.mensaje}`);
    return r;
  } finally {
    await servidor.cerrar();
  }
}

export async function entrar(correo: string): Promise<SupabaseClient> {
  const cliente = createClient(exigirVariable("NEXT_PUBLIC_SUPABASE_URL"), exigirVariable("NEXT_PUBLIC_SUPABASE_ANON_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  // R16: tras la siembra, el ingreso puede responder 504 un rato; se espera y se vuelve a pedir.
  const { error } = await conReintentos(() => cliente.auth.signInWithPassword({ email: correo, password: exigirVariable("DEMO_PASSWORD") }), { esperasMs: ESPERAS_DEL_INGRESO_MS, dormir });
  // Solo el código: el mensaje podría repetir lo que se envió.
  if (error) throw new ErrorDeConfiguracion(`demo: no se pudo iniciar sesión como ${correo} (${error.code ?? String(error.status)})`);
  return cliente;
}

// R5: los soportes en papel de octubre, subidos desde Mi sede y decididos por el contador, como en la plataforma:
//   · Centro, semana del 5 al 11: tres recibos de caja menor (nota de contabilidad), escritos a mano;
//   · Cable: dos cuentas de cobro del técnico no obligado a facturar (documento soporte); la segunda toma el
//     tratamiento de la regla que dejó la primera al procesar;
//   · Cable: una compra sin factura a la que se le pide la factura electrónica, y otra que el contador registra a mano;
//   · Centro: la foto de un recibo que leyó el modelo grabado, con sus datos «Sugerido», por decidir en cámara.
// Los del buzón (R4) quedan por completar al procesar compras.
async function subirSoportesDelDemo(contador: SupabaseClient, sql: Base, empresa: string): Promise<number> {
  const [centro, cable] = await Promise.all([entrar("centro@cecilia.test"), entrar("cable@cecilia.test")]);
  const [sedeCentro] = await sql<{ id: string }[]>`select id from sedes where empresa_id = ${empresa} and nombre = 'Centro'`;
  const [sedeCable] = await sql<{ id: string }[]>`select id from sedes where empresa_id = ${empresa} and nombre = 'Cable'`;
  const [sedeCircunvalar] = await sql<{ id: string }[]>`select id from sedes where empresa_id = ${empresa} and nombre = 'Circunvalar'`;
  if (!sedeCentro || !sedeCable || !sedeCircunvalar) throw new ErrorDeConfiguracion("demo: faltan las sedes Centro, Cable y Circunvalar.");
  let semilla = 61000;
  const subir = async (cliente: SupabaseClient, sede: string, datos: Record<string, unknown>, foto?: { mime: "image/png"; base64: string }, lector: Modelo | null = null): Promise<string> => {
    const hoja = foto ?? hojaFicticia((semilla += 1), String(datos.concepto ?? "Soporte"));
    const r = await cargarSoporteDeSede(cliente, { sede, datos, imagenes: [{ mime: hoja.mime, base64: hoja.base64 }], modelo: lector });
    if (!r.ok) throw new ErrorDeConfiguracion(`demo: no se pudo subir un soporte: ${r.mensaje}`);
    return r.id;
  };
  const decidir = async (id: string, tratamiento: Tratamiento, cuenta = ""): Promise<void> => {
    const r = await decidirSoporte(contador, { id, tratamiento, cuenta, noDeducible: false });
    if (!r.ok) throw new ErrorDeConfiguracion(`demo: no se pudo decidir un soporte: ${r.mensaje}`);
  };
  const fotoDe = (clave: string) => {
    const f = FOTOS_DEL_DEMO.find((x) => x.clave === clave);
    if (!f) throw new ErrorDeConfiguracion(`demo: falta la foto ${clave}`);
    return f;
  };

  const caja = [
    { cuenta: "519530", datos: { proveedor_identificacion: "900555123-4", proveedor_nombre: "Papelería El Lápiz", fecha: "2026-10-05", valor: "1860000", concepto: "Resma de papel para comandas", caja_menor: true } },
    // R9: la recarga del extintor de la cocina. Al aprobarla, el historial de lo aprobado ya tiene un renglón parecido al
    // extintor de Cable, y el script lo sugiere sin modelo.
    { cuenta: "514525", datos: { proveedor_identificacion: "900555124-1", proveedor_nombre: "Ferretería La Tuerca", fecha: "2026-10-07", valor: "1250000", concepto: "Recarga del extintor multipropósito ABC de la cocina", caja_menor: true } },
    { cuenta: "519530", datos: { proveedor_nombre: "Domicilios del Centro", fecha: "2026-10-09", valor: "450000", concepto: "Mensajería al banco", caja_menor: true } },
  ];
  for (const { cuenta, datos } of caja) await decidir(await subir(centro, sedeCentro.id, datos), "nota_contabilidad", cuenta);

  const tecnico = { proveedor_identificacion: "79456123", proveedor_nombre: "Jorge Enrique Quintero Ruiz" };
  await decidir(await subir(cable, sedeCable.id, { ...tecnico, fecha: "2026-10-07", valor: "18000000", concepto: "Mantenimiento de la campana extractora", numero: "CC-014" }, fotoDe("cuenta-de-cobro-cable")), "documento_soporte", "514525");
  await subir(cable, sedeCable.id, { ...tecnico, fecha: "2026-10-09", valor: "6000000", concepto: "Cambio del filtro de la campana", numero: "CC-015" });

  await decidir(await subir(cable, sedeCable.id, { proveedor_identificacion: "900100012", proveedor_nombre: "Empaques Andinos S.A.S.", fecha: "2026-10-14", valor: "5000000", concepto: "Cajas para llevar, sin factura" }), "pedir_factura");
  await decidir(await subir(cable, sedeCable.id, { proveedor_nombre: "Plaza de mercado de Cable", fecha: "2026-10-16", valor: "3200000", concepto: "Hierbas y limones" }), "a_mano", "519525");

  // La foto que lee el modelo grabado: sus datos quedan «Sugerido» hasta que el contador los confirme. Desde R8 la sube
  // Cable: Centro cierra octubre en el demo y un soporte por completar no lo dejaría cerrar.
  await subir(cable, sedeCable.id, { caja_menor: true }, fotoDe("recibo-caja-menor-centro"), modeloGrabadoDelDemo());
  // R9: otra foto ficticia, legible, que lee el lector local de la plataforma, sin llave ni modelo: «Leído en la
  // plataforma, sin llave». Si el servidor no tiene Python o Tesseract, se sube sin leer.
  const legible = { mime: "image/png" as const, base64: readFileSync(FOTO_LEGIBLE).toString("base64") };
  await subir(cable, sedeCable.id, { caja_menor: true }, legible, lectorLocalDisponible() ? lectorLocal() : null);
  // R10: Circunvalar sube desde Mi sede un recibo de caja menor sin proveedor ni valor: queda «Por completar», para el
  // auxiliar o el contador. Sin lector: es una hoja ficticia.
  await subir(await entrar("circunvalar@cecilia.test"), sedeCircunvalar.id, { fecha: "2026-10-21", concepto: "Gaseosas para el turno de la noche", caja_menor: true });
  const [cuantos] = await sql<{ n: number }[]>`select count(*)::int as n from soportes where empresa_id = ${empresa}`;
  return cuantos?.n ?? 0;
}

// R8: lo que el contador explicó en Centro antes de cerrar, por motivo. Cada explicación queda en la bitácora.
const EXPLICACIONES_DE_CENTRO: Record<string, string> = {
  proveedor_nuevo: "Proveedor verificado con la sede y con su RUT: la compra es de Centro y queda bien causada.",
  diferencia_de_efectivo: "Faltante de caja del 14 explicado: se descontó al cajero de turno con su firma.",
  diferencia_de_retenciones: "La diferencia es de redondeo de la liquidación del datáfono; se reclamó el certificado al adquirente.",
  receta_sin_ingrediente: "El plato se vendió como especial del día; su receta se carga antes del conteo de noviembre.",
};
// R41: la diferencia contra lo contabilizado en World Office (BE-1260) no es la del datáfono: se corrigió allá.
const EXPLICACION_CONTRA_WO = "World Office contabilizó una retención distinta en la factura; el contador la corrigió allá antes del cierre.";
const explicacionDe = (x: { motivo: string; concepto: string | null }): string =>
  x.motivo === "diferencia_de_retenciones" && (x.concepto ?? "").endsWith(", contra World Office") ? EXPLICACION_CONTRA_WO : (EXPLICACIONES_DE_CENTRO[x.motivo] ?? "Revisado con la sede antes del cierre.");

// R32: lo que volvió a abrir en Centro (ya cerrada) una corrida posterior de un módulo del cierre, explicado otra vez
// con lo mismo que explicó el contador antes de cerrar (scripts/_demo-rediseno.ts, procesarElCreditoConSuHistoria).
export async function explicarOtraVezEnCentro(contador: SupabaseClient, sql: Base, empresa: string, desde: string): Promise<number> {
  const abiertas = await sql<{ id: string; motivo: string; concepto: string | null }[]>`
    select x.id, x.motivo, x.detalle ->> 'concepto' as concepto from excepciones x join sedes s on s.id = x.sede_id
    where x.empresa_id = ${empresa} and s.nombre = 'Centro' and x.estado = 'abierta' and x.periodo = '2026-10'
      and x.modulo in ${sql([...MODULOS_DEL_CIERRE])} and x.creada_en >= ${desde} order by x.creada_en, x.id`;
  for (const x of abiertas) {
    const r = await descartarExcepcion(contador, x.id, explicacionDe(x));
    if (!r.ok) throw new ErrorDeConfiguracion(`demo: no se pudo explicar otra vez ${x.motivo} de Centro: ${r.mensaje}`);
  }
  return abiertas.length;
}

export async function cerrarCentro(contador: SupabaseClient, sql: Base, empresa: string): Promise<{ explicadas: number; descartados: number; cerrados: number }> {
  const [centro] = await sql<{ id: string }[]>`select id from sedes where empresa_id = ${empresa} and nombre = 'Centro'`;
  if (!centro) throw new ErrorDeConfiguracion("demo: falta la sede Centro.");
  const abiertas = await sql<{ id: string; motivo: string; concepto: string | null }[]>`
    select id, motivo, detalle ->> 'concepto' as concepto from excepciones where empresa_id = ${empresa} and sede_id = ${centro.id} and estado = 'abierta'
      and periodo = '2026-10' and modulo in ${sql([...MODULOS_DEL_CIERRE])} order by creada_en, id`;
  for (const x of abiertas) {
    const r = await descartarExcepcion(contador, x.id, explicacionDe(x));
    if (!r.ok) throw new ErrorDeConfiguracion(`demo: no se pudo explicar ${x.motivo} de Centro: ${r.mensaje}`);
  }
  // R35: el sobrante no tiene ruta de entrada en la API: el contador lo aprueba y queda «Por digitar en World Office»,
  // con su archivo, sin gastar cupo (D131 [S]). Lo demás de inventarios que siga en revisión se descarta, como antes.
  const porDigitar = await sql<{ id: string }[]>`
    select id from documentos where empresa_id = ${empresa} and sede_id = ${centro.id} and modulo = 'inventarios' and estado = 'en_revision'
      and explicacion -> 'datos' ->> 'ajuste' = 'sobrantes' order by id`;
  if (porDigitar.length > 0) {
    const aprobados = await aprobar(contador, porDigitar.map((d) => d.id));
    // Queda aprobado y retenido con SIN_RUTA_EN_WO (no sale por la API): eso es lo esperado, no una falla.
    const fallidos = aprobados.fallidos.filter((f) => f.codigo !== "SIN_RUTA_EN_WO");
    if (fallidos.length > 0) throw new ErrorDeConfiguracion(`demo: no se pudo aprobar el sobrante de Centro: ${fallidos[0]?.motivo ?? ""}`);
  }
  const sobrantes = await sql<{ id: string }[]>`
    select id from documentos where empresa_id = ${empresa} and sede_id = ${centro.id} and modulo = 'inventarios' and estado = 'en_revision' order by id`;
  for (const d of sobrantes) {
    const r = await descartar(contador, d.id, "Sobrante del conteo: se registra a mano en World Office, que no recibe entradas de inventario por la API.");
    if (!r.ok) throw new ErrorDeConfiguracion(`demo: no se pudo descartar un sobrante de Centro: ${r.mensaje}`);
  }
  const cierre = await cerrarSede(contador, centro.id, "2026-10", hoy());
  if (!cierre.ok) throw new ErrorDeConfiguracion(`demo: Centro no se pudo cerrar: ${cierre.mensaje}`);
  return { explicadas: abiertas.length, descartados: sobrantes.length + porDigitar.length, cerrados: cierre.cerrados };
}

export interface ResumenDelDemo {
  cerradaCentro: { explicadas: number; descartados: number; cerrados: number }; // R8
  comprasLeidas: number;
  ventasLeidas: number; // R6
  correosDelBuzon: number; // R4
  noLlegaron: number; // facturas del buzón que World Office no causó
  soportesDelBuzon: number; // fuentes de soporte que dejó el buzón; al procesar compras pasan a la lista de soportes (R5)
  soportesEnPapel: number; // R5: los que subieron las sedes
  documentosDeSoportes: number; // R5: la nota de caja menor y el documento soporte, aprobados y enviados
  procesados: { modulo: string; propuestas: number; excepciones: number }[];
  comprasRevisadas: number; // aprobadas sin cambios: quedaron en World Office sin salir
  correcciones: number; // compras aprobadas con su sede corregida: salen por editarCompra
  aprobados: number;
  noAprobados: number;
  validadas: number;
  confirmados: number;
  devueltos: number;
}

export async function prepararDemo(sql: Base, empresa: string): Promise<ResumenDelDemo> {
  const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
  if ((previos?.n ?? 0) > 0) throw new ErrorDeConfiguracion("demo: la base ya tiene documentos; el demo parte del mes recién sembrado.");
  const contador = await entrar("contador@cecilia.test");

  // R9: el demo muestra el modelo con la llave de demostración de la plataforma, marcada a propósito: nunca viene así.
  // La marca la pone la dueña, como en Accesos, y queda en la bitácora. Lo que se procesa abajo no depende de ella.
  const duenaDelDemo = await entrar("cecilia@cecilia.test");
  for (const [funcion, argumentos] of [["modelo_usar_llave_demo", { p_usar: true }], ["modelo_lectura_fotos", { p_modo: "modelo" }], ["modelo_activar", { p_activo: true }]] as const) {
    const { error } = await duenaDelDemo.rpc(funcion, argumentos);
    if (error) throw new ErrorDeConfiguracion(`demo: no se pudo marcar la llave de demostración (${error.code ?? "sin código"})`);
  }

  // El doble atiende en este mismo proceso, sobre su esquema en la base: lo que recibe queda para la aplicación.
  const token = `demo-${randomUUID()}`;
  // D93: el catálogo del doble, una vez por corrida (scripts/_almacen-en-memoria.ts).
  const almacen = almacenConMemoria(almacenDeSupabase());
  const conector = crearConector({
    variables: { WO_API_BASE_URL: "http://doble.test/api/doble-wo", WO_API_TOKEN: token },
    tiempoMs: 20_000,
    fetch: async (entrada, init) => atender(new Request(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.toString() : entrada.url, init), almacen, token),
  });

  // R2: lo que World Office causó desde la DIAN se lee antes de procesar compras.
  const lectura = await leerMesesAbiertos(contador, conector);
  if (!lectura.ok) throw new ErrorDeConfiguracion(`demo: no se pudieron leer las compras de World Office: ${lectura.mensaje}`);

  // R6: las ventas de octubre: las de World Office POS (Centro y Cable) se leen del doble; las de Circunvalar salen
  // del archivo de su punto de venta. Antes de procesar conciliación e inventarios, que las usan.
  const ventas = await leerVentasDeMesesAbiertos(contador, conector);
  if (!ventas.ok) throw new ErrorDeConfiguracion(`demo: no se pudieron leer las ventas: ${ventas.mensaje}`);

  // R4: el buzón de recepción de octubre. Sus facturas se cruzan con lo leído: las dos de Circunvalar que World
  // Office dejó en «Error al crear» quedan «No llegó a World Office»; los dos soportes quedan para R5.
  const buzon = await leerBuzonSimulado(contador);

  // R5: los soportes en papel. Procesar compras los agrupa por semana y pasa los del buzón a la lista.
  const soportes = await subirSoportesDelDemo(contador, sql, empresa);

  const procesados: ResumenDelDemo["procesados"] = [];
  for (const modulo of modulos()) {
    // R8: inventarios compara el conteo de Centro y Cable contra la existencia que da el doble de World Office.
    const resultado = await procesarModulo(contador, modulo.clave, {}, { modelo: modeloGrabadoDelDemo(), conector });
    if (!resultado.ok) throw new ErrorDeConfiguracion(`demo: ${modulo.nombre} no se pudo procesar: ${resultado.mensaje}`);
    procesados.push({ modulo: modulo.clave, propuestas: resultado.propuestas, excepciones: resultado.excepciones });
  }

  // R2: las compras de Centro y Cable. Las que World Office trajo bien quedan revisadas, sin cola ni cupo; la que
  // cambia de sede sale como corrección. Lo «Sugerido» (el extintor) espera en la bandeja.
  const compras = await sql<{ id: string }[]>`
    select d.id from documentos d join sedes s on s.id = d.sede_id
    where d.empresa_id = ${empresa} and d.modulo = 'compras' and d.estado = 'en_revision' and not d.sugerido and s.nombre in ${sql([...SEDES_AL_DIA])}
    order by d.fecha, d.id`;
  const deCompras = await aprobar(contador, compras.map((d) => d.id));

  // R9: el extintor de Cable quedó «sin regla» al procesar: nada aprobado se le parecía. Aprobada la recarga de extintor
  // de la caja menor de Centro, se procesa otra vez, sin modelo, y llega «Sugerido» por el historial de lo aprobado.
  const sinRegla = await sql<{ id: string }[]>`
    select id from excepciones where empresa_id = ${empresa} and modulo = 'compras' and motivo = 'sin_regla' and estado = 'abierta' order by creada_en, id`;
  for (const x of sinRegla) {
    const r = await resolverExcepcion(contador, x.id);
    if (!r.ok) throw new ErrorDeConfiguracion(`demo: no se pudo procesar otra vez un renglón sin regla: ${r.mensaje}`);
  }
  if (sinRegla.length > 0) {
    const otraVez = await procesarModulo(contador, "compras", {}, { modelo: null, conector });
    if (!otraVez.ok) throw new ErrorDeConfiguracion(`demo: Compras no se pudo procesar otra vez: ${otraVez.mensaje}`);
  }

  // #49: el proveedor de la sugerencia de compra es el de la última compra del producto en la sede (R36), y la sede de
  // una compra de World Office la fija quien la revisa. Revisadas las de octubre de Centro y Cable, Planeación se
  // procesa otra vez: la sugerencia reemplaza la de antes (una por sede y título) y no deja documentos.
  const planeacion = await procesarModulo(contador, "planeacion", {}, { modelo: null, conector });
  if (!planeacion.ok) throw new ErrorDeConfiguracion(`demo: Planeación no se pudo procesar otra vez: ${planeacion.mensaje}`);

  // R1: World Office procesa 100 documentos al mes por la API (prohibición 11). Lo demás se aprueba en orden hasta
  // dejar una reserva para lo que se hace en cámara (el lote de Circunvalar, la nómina, la corrección); lo demás de
  // Centro y Cable queda por revisar. Lo que no tiene ruta en la API (el gasto bancario, el sobrante de inventario)
  // no se aprueba: se registra allá a mano. Desde R6 los datáfonos salen por semana y los gastos bancarios no existen.
  // R35: el ajuste de inventario va uno por sede y conteo, con un renglón por producto de las tres clases. Centro, que
  // cierra octubre, aprueba su SA (gasta uno del cupo); el de Cable queda por revisar (B114 y B115), y los sobrantes no
  // entran al lote: no salen por la API (el de Centro lo aprueba el cierre y queda «Por digitar en World Office»).
  const [cupo] = await sql<{ quedan: number }[]>`
    select tope_limite(${empresa}, now()) - coalesce((select usados from tope_wo where empresa_id = ${empresa} and periodo = periodo_de(now())), 0) as quedan`;
  const paraAprobar = Math.max(0, (cupo?.quedan ?? 0) - RESERVA_PARA_CAMARA);
  const porRevisar = await sql<{ id: string }[]>`
    select d.id from documentos d join sedes s on s.id = d.sede_id
    where d.empresa_id = ${empresa} and d.estado = 'en_revision' and d.modulo not in ('nomina', 'compras') and not d.sugerido and s.nombre in ${sql([...SEDES_AL_DIA])}
      and d.tipo_documento <> 'NB' and coalesce((d.explicacion -> 'datos' ->> 'diferencia_milesimas')::bigint, 1) > 0
      and coalesce(d.explicacion -> 'datos' ->> 'ajuste', 'faltantes') <> 'sobrantes'
      and (s.nombre = 'Centro' or d.modulo <> 'inventarios')
    order by d.fecha, d.id limit ${paraAprobar}`;
  const lote = await aprobar(contador, porRevisar.map((d) => d.id));
  // R31: la nota de la tarjeta de la empresa va en Centro (tarjeta.centro_costo [S]), que cierra octubre: se aprueba y sale
  // con lo demás aunque el corte la deje de última. Gasta un documento del cupo.
  // R32: también la cuota de octubre del crédito, que va en Centro (la sede del crédito). Gasta otro.
  const deTarjeta = await sql<{ id: string }[]>`
    select id from documentos where empresa_id = ${empresa} and modulo = 'conciliacion' and estado = 'en_revision' and explicacion -> 'datos' ->> 'tipo' in ('tarjeta_credito', 'credito_bancario') order by fecha, id`;
  const tarjeta = deTarjeta.length > 0 ? await aprobar(contador, deTarjeta.map((d) => d.id)) : { aprobados: [], fallidos: [] };
  if (tarjeta.fallidos.length > 0) throw new ErrorDeConfiguracion(`demo: la nota de la tarjeta o del crédito no se pudo aprobar: ${tarjeta.fallidos[0]?.motivo ?? ""}`);

  const nomina = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and modulo = 'nomina' and estado = 'en_revision' order by id`;
  const validacion = await validar(contador, nomina.map((d) => d.id));
  if (validacion.fallidos.length > 0) throw new ErrorDeConfiguracion(`demo: la nómina no se pudo validar: ${validacion.fallidos[0]?.motivo ?? ""}`);

  // R8: la dueña ya autorizó la nómina de Centro (la de Cable y Circunvalar esperan: la de Cable se autoriza en cámara).
  const duena = await entrar("cecilia@cecilia.test");
  const [nominaDeCentro] = await sql<{ id: string }[]>`
    select d.id from documentos d join sedes s on s.id = d.sede_id
    where d.empresa_id = ${empresa} and d.modulo = 'nomina' and d.estado = 'en_revision' and s.nombre = 'Centro'`;
  if (nominaDeCentro) {
    const autorizada = await aprobar(duena, [nominaDeCentro.id]);
    if (autorizada.fallidos.length > 0) throw new ErrorDeConfiguracion(`demo: la dueña no pudo autorizar la nómina de Centro: ${autorizada.fallidos[0]?.motivo ?? ""}`);
  }

  const envio = await enviarPendientes(contador, conector);
  if (envio.inciertos > 0 || envio.sinEnviar > 0) throw new ErrorDeConfiguracion(`demo: quedaron ${envio.inciertos} sin confirmar y ${envio.sinEnviar} sin enviar.`);

  // R8: Centro cierra octubre con la lista nueva. El contador ya explicó lo que le quedaba (cada caso, con su motivo)
  // y descartó los sobrantes de inventario, que World Office no recibe por la API y se registran allá a mano.
  const cerradaCentro = await cerrarCentro(contador, sql, empresa);

  // R10 (D64): la dueña apaga el modelo y deja la llave de demostración; las fotos las sigue leyendo el lector local.
  // Queda en la bitácora. El recorrido lo enciende en el paso 3b y lo vuelve a apagar.
  for (const [funcion, argumentos] of [["modelo_activar", { p_activo: false }], ["modelo_usar_llave_demo", { p_usar: false }], ["modelo_lectura_fotos", { p_modo: "local" }]] as const) {
    const { error } = await duenaDelDemo.rpc(funcion, argumentos);
    if (error) throw new ErrorDeConfiguracion(`demo: no se pudo apagar el modelo (${error.code ?? "sin código"})`);
  }

  const revisadas = deCompras.revisados?.length ?? 0;
  // R5: entre lo aprobado de compras van la nota de caja menor de Centro y el documento soporte de Cable.
  const [deSoportes] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and llave_origen like 'soportes:%' and estado <> 'en_revision'`;
  const documentosDeSoportes = deSoportes?.n ?? 0;
  return {
    cerradaCentro,
    comprasLeidas: lectura.nuevas, ventasLeidas: ventas.nuevas, correosDelBuzon: buzon.nuevos, noLlegaron: buzon.noLlegaron, soportesDelBuzon: buzon.fuentes, soportesEnPapel: soportes, documentosDeSoportes, procesados, comprasRevisadas: revisadas, correcciones: deCompras.aprobados.length - revisadas - documentosDeSoportes,
    aprobados: deCompras.aprobados.length + lote.aprobados.length + tarjeta.aprobados.length, noAprobados: deCompras.fallidos.length + lote.fallidos.length,
    validadas: validacion.validados.length, confirmados: envio.confirmados, devueltos: envio.devueltos,
  };
}

export interface EstadoDelDemo {
  documentos: { periodo: string; modulo: string; sede: string; estado: string; validado: boolean; cuantos: number }[];
  excepciones: { periodo: string; modulo: string; sede: string; motivo: string; estado: string; cuantos: number }[];
  fuentes: { periodo: string; modulo: string; sede: string; tipo: string; estado: string; cuantos: number }[];
  enElDoble: number;
  // R11: lo del rediseño, sin horas ni identificadores.
  traspasos: { tipo: string; objeto: string; estado: string; cuantos: number }[];
  novedades: { periodo: string; tipo: string; estado: string; cuantos: number }[];
  enlaces: { tipo: string; usado: boolean; cuantos: number }[];
  tope: { periodo: string; usados: number }[];
}

// Lo que se compara entre dos corridas: cuántos documentos, excepciones y archivos hay en cada estado, por
// módulo y sede, y cuántos documentos recibió el doble. No entran horas ni identificadores.
export async function estadoDelDemo(sql: Base, empresa: string): Promise<EstadoDelDemo> {
  const documentos = await sql<EstadoDelDemo["documentos"]>`
    select d.periodo::text as periodo, d.modulo, coalesce(s.nombre, 'Toda la empresa') as sede, d.estado::text as estado, (d.validado_por is not null) as validado, count(*)::int as cuantos
    from documentos d left join sedes s on s.id = d.sede_id where d.empresa_id = ${empresa}
    group by 1, 2, 3, 4, 5 order by 1, 2, 3, 4, 5`;
  const excepciones = await sql<EstadoDelDemo["excepciones"]>`
    select x.periodo::text as periodo, x.modulo, coalesce(s.nombre, 'Toda la empresa') as sede, x.motivo::text as motivo, x.estado::text as estado, count(*)::int as cuantos
    from excepciones x left join sedes s on s.id = x.sede_id where x.empresa_id = ${empresa}
    group by 1, 2, 3, 4, 5 order by 1, 2, 3, 4, 5`;
  const fuentes = await sql<EstadoDelDemo["fuentes"]>`
    select f.periodo::text as periodo, f.modulo, coalesce(s.nombre, 'Toda la empresa') as sede, f.tipo, f.estado::text as estado, count(*)::int as cuantos
    from fuentes f left join sedes s on s.id = f.sede_id where f.empresa_id = ${empresa}
    group by 1, 2, 3, 4, 5 order by 1, 2, 3, 4, 5`;
  const [doble] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.documentos`;
  const traspasos = await sql<EstadoDelDemo["traspasos"]>`select tipo, objeto, estado, count(*)::int as cuantos from traspasos where empresa_id = ${empresa} group by 1, 2, 3 order by 1, 2, 3`;
  const novedades = await sql<EstadoDelDemo["novedades"]>`select periodo::text as periodo, tipo, estado, count(*)::int as cuantos from novedades_nomina where empresa_id = ${empresa} group by 1, 2, 3 order by 1, 2, 3`;
  const enlaces = await sql<EstadoDelDemo["enlaces"]>`select tipo, usado_en is not null as usado, count(*)::int as cuantos from enlaces_de_acceso where empresa_id = ${empresa} group by 1, 2 order by 1, 2`;
  const tope = await sql<EstadoDelDemo["tope"]>`select periodo::text as periodo, usados from tope_wo where empresa_id = ${empresa} order by 1`;
  return { documentos: [...documentos], excepciones: [...excepciones], fuentes: [...fuentes], enElDoble: doble?.n ?? 0, traspasos: [...traspasos], novedades: [...novedades], enlaces: [...enlaces], tope: [...tope] };
}
