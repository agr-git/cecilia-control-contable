// Lo que comparten las pruebas de B3 que escriben en la base de pruebas: contar lo que hay y dejarla como estaba.
// Usan la conexión de migraciones, la misma de la siembra: es la única que puede borrar documentos y bitácora.
import type { Base } from "../scripts/_base";
import { cuerpoDeCompraDian, generarMes } from "../simulador/index";

export async function conteosDeLaEmpresa(sql: Base, empresa: string): Promise<Record<string, number>> {
  const [fila] = await sql<Record<string, number>[]>`
    select (select count(*)::int from documentos where empresa_id = ${empresa}) as documentos,
           (select count(*)::int from lineas where empresa_id = ${empresa}) as lineas,
           (select count(*)::int from cola_salida where empresa_id = ${empresa}) as cola,
           (select count(*)::int from excepciones where empresa_id = ${empresa}) as excepciones,
           (select count(*)::int from reportes where empresa_id = ${empresa}) as reportes,
           (select count(*)::int from fuentes where empresa_id = ${empresa}) as fuentes,
           (select count(*)::int from fuentes where empresa_id = ${empresa} and estado = 'pendiente') as fuentes_pendientes,
           (select count(*)::int from reglas where empresa_id = ${empresa}) as reglas,
           (select count(*)::int from parametros where empresa_id = ${empresa}) as parametros,
           (select count(*)::int from catalogo_wo where empresa_id = ${empresa}) as catalogo,
           (select count(*)::int from bitacora where empresa_id = ${empresa}) as bitacora,
           (select count(*)::int from periodos where empresa_id = ${empresa} and estado = 'cerrado') as periodos_cerrados,
           (select count(*)::int from periodos where empresa_id = ${empresa}) as periodos,
           (select count(*)::int from sedes where empresa_id = ${empresa}) as sedes,
           (select count(*)::int from comentarios where empresa_id = ${empresa}) as comentarios,
           (select count(*)::int from sugerencias where empresa_id = ${empresa}) as sugerencias,
           (select count(*)::int from politicas_aprobacion where empresa_id = ${empresa}) as politicas,
           (select count(*)::int from primeros_usos u join perfiles p on p.id = u.perfil_id where p.empresa_id = ${empresa}) as primeros_usos,
           (select coalesce(sum(confirmaciones), 0)::int from reglas where empresa_id = ${empresa}) as confirmaciones,
           (select count(*)::int from reglas where empresa_id = ${empresa} and activa) as reglas_activas,
           (select count(*)::int from verificaciones_wo where empresa_id = ${empresa}) as verificaciones,
           (select count(*)::int from avisos where empresa_id = ${empresa}) as avisos,
           (select count(*)::int from periodos where empresa_id = ${empresa} and reabierto_en is not null) as periodos_reabiertos,
           (select coalesce(sum(usados), 0)::int from tope_wo where empresa_id = ${empresa}) as tope_usados,
           (select count(*)::int from doble_wo.escrituras) as doble_escrituras,
           (select count(*)::int from doble_wo.compras_dian where estado = 'causada') as doble_compras_causadas,
           (select count(*)::int from doble_wo.fallas) as doble_fallas,
           (select count(*)::int from doble_wo.documentos) as doble_documentos,
           (select count(*)::int from doble_wo.catalogo) as doble_catalogo,
           (select count(*)::int from compras_wo where empresa_id = ${empresa}) as compras_wo,
           (select count(*)::int from compras_wo where empresa_id = ${empresa} and revisada_por is not null) as compras_wo_revisadas,
           (select count(*)::int from recibos_bien where empresa_id = ${empresa}) as recibos,
           (select count(*)::int from recibos_bien where empresa_id = ${empresa} and deshecho_en is null and reemplazado_por is null) as recibos_vigentes,
           (select md5(coalesce(string_agg(cuerpo::text, '' order by id), '')) from doble_wo.compras_dian) as doble_compras_huella,
           (select count(*)::int from buzon_mensajes where empresa_id = ${empresa}) as buzon_mensajes,
           (select count(*)::int from buzon_lecturas where empresa_id = ${empresa}) as buzon_lecturas,
           (select count(*)::int from buzon_registro where empresa_id = ${empresa}) as buzon_registro,
           (select count(*)::int from buzon_planillas where empresa_id = ${empresa}) as buzon_planillas,
           (select count(*)::int from soportes where empresa_id = ${empresa}) as soportes,
           (select count(*)::int from soportes_imagenes where empresa_id = ${empresa}) as soportes_imagenes,
           (select count(*)::int from ventas_pos where empresa_id = ${empresa}) as ventas_pos,
           (select count(*)::int from arqueos_caja where empresa_id = ${empresa}) as arqueos_caja,
           (select count(*)::int from historico_documentos where empresa_id = ${empresa}) as historico_documentos,
           (select count(*)::int from historico_terceros where empresa_id = ${empresa}) as historico_terceros,
           (select count(*)::int from saldos_iniciales_nube where empresa_id = ${empresa}) as saldos_iniciales_nube`;
  return { ...fila };
}

// Borra lo que se creó desde `inicio` y devuelve las fuentes sembradas a «pendiente».
export async function limpiarDesde(sql: Base, empresa: string, inicio: string): Promise<void> {
  if (!inicio) return;
  const desde = sql`${inicio}::timestamptz`;
  // Primero se reabren los periodos que cerró la prueba: un periodo cerrado no deja borrar sus documentos.
  await sql`update periodos set estado = 'abierto', cerrado_por = null, cerrado_en = null where empresa_id = ${empresa} and cerrado_en >= ${desde}`;
  await sql`delete from excepciones where empresa_id = ${empresa} and creada_en >= ${desde}`;
  // R11: los traspasos, las novedades de nómina y los enlaces para entrar que dejó la prueba.
  await sql`delete from traspasos where empresa_id = ${empresa} and creado_en >= ${desde}`;
  await sql`delete from novedades_nomina where empresa_id = ${empresa} and reportada_en >= ${desde}`;
  await sql`delete from enlaces_de_acceso where empresa_id = ${empresa} and creado_en >= ${desde}`;
  // Lo de B9: las verificaciones caen con sus documentos; los avisos, las reaperturas y las fallas sin usar no.
  await sql`delete from avisos where empresa_id = ${empresa} and creado_en >= ${desde}`;
  await sql`update periodos set reabierto_por = null, reabierto_en = null, motivo_reapertura = null where empresa_id = ${empresa} and reabierto_en >= ${desde}`;
  await sql`delete from doble_wo.fallas where creada_en >= ${desde}`;
  // Lo de B8: las sugerencias del modelo (las rechazadas no cuelgan de ningún documento), las políticas de
  // aprobación y quién vio su primer uso guiado.
  await sql`delete from sugerencias where empresa_id = ${empresa} and creada_en >= ${desde}`;
  await sql`delete from primeros_usos where visto_en >= ${desde} and perfil_id in (select id from perfiles where empresa_id = ${empresa})`;
  await sql`delete from reportes where empresa_id = ${empresa} and generado_en >= ${desde}`;
  await sql`delete from documentos where empresa_id = ${empresa} and creado_en >= ${desde}`;
  // R4: lo que la prueba leyó del buzón simulado (sus fuentes de soporte caen abajo, con las demás de la prueba).
  await sql`delete from buzon_mensajes where empresa_id = ${empresa} and guardado_en >= ${desde}`;
  await sql`delete from buzon_lecturas where empresa_id = ${empresa} and leido_en >= ${desde}`;
  // R41.5: cada lectura anotada (las planillas del correo caen con su correo).
  await sql`delete from buzon_registro where empresa_id = ${empresa} and leido_en >= ${desde}`;
  // R5: los soportes que subió o completó la prueba (sus fotos caen con ellos), y los del buzón que pasaron a la lista.
  await sql`delete from soportes where empresa_id = ${empresa} and (cargado_en >= ${desde} or fuente_id in (select id from fuentes where empresa_id = ${empresa} and cargada_en >= ${desde}))`;
  // R6: las ventas que leyó la prueba y lo que contó al cuadrar la caja.
  await sql`delete from ventas_pos where empresa_id = ${empresa} and leida_en >= ${desde}`;
  await sql`delete from arqueos_caja where empresa_id = ${empresa} and registrado_en >= ${desde}`;
  // R42: lo que la prueba cargó al histórico (sus renglones caen con cada documento) y los terceros que solo traía eso.
  await sql`delete from historico_documentos where empresa_id = ${empresa} and cargado_en >= ${desde}`;
  await sql`delete from historico_terceros t where t.empresa_id = ${empresa} and not exists (select 1 from historico_renglones r where r.empresa_id = t.empresa_id and r.tercero_nit = t.tercero_nit)`;
  // R43: los saldos iniciales de la nube que cargó la prueba.
  await sql`delete from saldos_iniciales_nube where empresa_id = ${empresa} and cargado_en >= ${desde}`;
  await sql`delete from fuentes where empresa_id = ${empresa} and cargada_en >= ${desde}`;
  await sql`update fuentes set estado = 'pendiente', procesada_en = null where empresa_id = ${empresa} and estado <> 'pendiente'`;
  await sql`delete from politicas_aprobacion where empresa_id = ${empresa} and propuesta_en >= ${desde}`;
  await sql`delete from reglas where empresa_id = ${empresa} and creada_en >= ${desde}`;
  // Una regla que la prueba reemplazó vuelve a regir, y las confirmaciones vuelven a ser las de los documentos
  // que quedan aprobados a mano (en el mes recién sembrado, ninguno).
  await sql`update reglas set activa = true where empresa_id = ${empresa} and not activa and origen = 'sembrada'`;
  await sql`update reglas r set confirmaciones = (
      select count(*)::int from documentos d
      where d.empresa_id = r.empresa_id and d.aprobado_por is not null and not d.aprobacion_automatica and d.version = 1 and d.estado not in ('en_revision', 'descartado')
        and (d.regla_id = r.id or d.explicacion -> 'reglas' ? r.id::text))
    where r.empresa_id = ${empresa}`;
  // Los parámetros no se borran por la API; la conexión de migraciones sí puede quitar las vigencias de la prueba.
  await sql`delete from parametros where empresa_id = ${empresa} and creado_en >= ${desde}`;
  await sql`delete from catalogo_wo where empresa_id = ${empresa} and sincronizado_en >= ${desde}`;
  // Las sedes que abrió la prueba (B7), ya sin documentos ni archivos: sus periodos caen con ellas. Los comentarios
  // caen con sus documentos.
  await sql`delete from sedes where empresa_id = ${empresa} and creada_en >= ${desde}`;
  await sql`delete from bitacora where empresa_id = ${empresa} and creado_en >= ${desde}`;
  await sql`delete from doble_wo.documentos where recibido_en >= ${desde}`;
  await sql`delete from doble_wo.catalogo where creado_en >= ${desde}`;
  // R1: el tope. El de la plataforma vuelve a contar lo que queda en la cola sin devolver; el del doble olvida las
  // escrituras de la prueba.
  await sql`delete from doble_wo.escrituras where creada_en >= ${desde}`;
  await sql`update tope_wo t set usados = (select count(*)::int from cola_salida c where c.empresa_id = t.empresa_id and c.cupo_periodo = t.periodo and not c.cupo_devuelto) where t.empresa_id = ${empresa}`;
  await sql`delete from tope_wo where empresa_id = ${empresa} and usados = 0`;
  // R2: las compras que la prueba leyó de World Office, y las que corrigió allá vuelven a como las causó la siembra.
  await sql`delete from compras_wo where empresa_id = ${empresa} and leida_en >= ${desde}`;
  // R3: los recibos que registró la prueba se van; los sembrados vuelven a regir.
  await sql`delete from recibos_bien where empresa_id = ${empresa} and registrado_en >= ${desde}`;
  await sql`update recibos_bien set deshecho_en = null, reemplazado_por = null where empresa_id = ${empresa} and (deshecho_en is not null or reemplazado_por is not null)`;
  await sql`update compras_wo set sede_id = null, revisada_por = null, revisada_en = null where empresa_id = ${empresa} and revisada_en >= ${desde}`;
  const delMes = generarMes().doble.comprasDian;
  // Las que una prueba causó en el doble (tests/_compras.ts) se van; las sembradas vuelven a como estaban.
  await sql`delete from doble_wo.compras_dian where id not in ${sql(delMes.map((c) => c.id))}`;
  const sembradas = delMes.map((c) => ({ id: c.id, estado: c.estado, fecha: c.fecha, concepto: c.concepto, cuerpo: cuerpoDeCompraDian(c) }));
  await sql.unsafe(
    `update doble_wo.compras_dian d set estado = x.estado, fecha = x.fecha, concepto = x.concepto, cuerpo = x.cuerpo,
            creado_en = (x.fecha + time '08:00') at time zone 'America/Bogota', modificado_en = (x.fecha + time '08:00') at time zone 'America/Bogota'
     from jsonb_to_recordset($1::text::jsonb) as x(id bigint, estado text, fecha date, concepto text, cuerpo jsonb)
     where d.id = x.id and (d.modificado_en >= $2::timestamptz or d.creado_en >= $2::timestamptz)`,
    [JSON.stringify(sembradas), inicio],
  );
}

// Cuántas veces está en el doble el envío de un documento de la plataforma: por la marca al inicio del concepto
// ([PLT-<tipo>-<número>]), que llevan todos los cuerpos desde R1.
export async function enElDobleDe(sql: Base, doc: { prefijo: string | null; tipo_documento: string; numero: string | number | null }): Promise<number> {
  if (!doc.prefijo || doc.numero === null) return 0;
  const marca = `[${doc.prefijo}-${doc.tipo_documento}-${String(doc.numero)}]`;
  const [fila] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.documentos where starts_with(concepto, ${marca})`;
  return fila?.n ?? -1;
}
