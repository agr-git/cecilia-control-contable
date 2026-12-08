-- R11 · N9: las lecturas del rediseño, sus índices y el tope con la fecha del demo
-- (docs/diseno/rebuild/arquitectura-de-datos.md, secciones 3 y 5).
-- Devuelven hechos: ordenar, agrupar y poner palabras es código puro en nucleo/ (calendario.ts, traspasos.ts,
-- enlaces.ts). Todas son «security invoker» y respetan la seguridad por fila de quien pregunta, salvo tope_del_mes,
-- que ya lo era y filtra por mi_empresa(). Ninguna escribe.

-- ---------------------------------------------------------------------------------------------
-- Índices (los que esperaba la sección 5; el EXPLAIN de R11 está en docs/estado.md)
-- ---------------------------------------------------------------------------------------------

create index documentos_nomina_validada on documentos (empresa_id, periodo) where modulo = 'nomina' and estado = 'en_revision' and validado_en is not null;
create index documentos_validados_por on documentos (validado_por) where estado = 'en_revision' and validado_en is not null;
create index fuentes_con_error on fuentes (empresa_id, sede_id) where estado = 'con_error';
create index fuentes_por_autor on fuentes (empresa_id, cargada_por, cargada_en desc);
create index bitacora_por_accion on bitacora (empresa_id, accion, creado_en desc);
create index soportes_por_autor on soportes (empresa_id, cargado_por, cargado_en desc);
create index recibos_por_autor on recibos_bien (empresa_id, registrado_por, registrado_en desc);
create index arqueos_por_autor on arqueos_caja (empresa_id, registrado_por, registrado_en desc);
create index periodos_por_mes on periodos (empresa_id, mes, estado);
create index comentarios_por_autor on comentarios (empresa_id, autor, creado_en desc) where para is not null;

-- ---------------------------------------------------------------------------------------------
-- El tope con la fecha del demo
-- ---------------------------------------------------------------------------------------------

-- Con p_hoy, el mes del cupo es el de esa fecha (FECHA_DEMO); sin ella, el de hoy en Bogotá, como antes.
drop function tope_del_mes();
create function tope_del_mes(p_hoy date default null) returns jsonb
  language sql stable security definer
  set search_path = ''
  as $$
    with mes as (select coalesce(to_char(p_hoy, 'YYYY-MM'), public.periodo_de(now())) as periodo)
    select jsonb_build_object(
      'periodo', mes.periodo,
      'usados', coalesce((select t.usados from public.tope_wo t where t.empresa_id = public.mi_empresa() and t.periodo = mes.periodo), 0),
      'limite', public.tope_limite(public.mi_empresa(), coalesce((p_hoy + time '12:00') at time zone 'America/Bogota', now())))
    from mes
  $$;
revoke all on function tope_del_mes(date) from public, anon;
grant execute on function tope_del_mes(date) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- El selector de meses (S18): cada mes con periodos, cuántas sedes lo cerraron y si tiene documentos
-- ---------------------------------------------------------------------------------------------

create function meses_de_la_empresa() returns table (mes text, sedes integer, sedes_cerradas integer, con_datos boolean)
  language sql stable
  set search_path = ''
  as $$
    select p.mes, count(distinct p.sede_id)::int,
      count(distinct p.sede_id) filter (where not exists (
        select 1 from public.periodos q where q.empresa_id = p.empresa_id and q.sede_id = p.sede_id and q.mes = p.mes and q.estado = 'abierto'))::int,
      exists (select 1 from public.documentos d where d.empresa_id = p.empresa_id and d.periodo = p.mes)
    from public.periodos p
    where p.empresa_id = public.mi_empresa()
    group by p.empresa_id, p.mes
    order by p.mes
  $$;

-- ---------------------------------------------------------------------------------------------
-- El nombre de quien manda o recibe un traspaso: la colaboradora no lee perfiles ajenos, pero su pantalla dice
-- «Te lo devolvió Natalia». Solo el nombre, y solo de alguien de la misma empresa.
-- ---------------------------------------------------------------------------------------------

create function nombre_en_la_empresa(p_perfil uuid) returns text
  language sql stable security definer
  set search_path = ''
  as $$ select p.nombre from public.perfiles p where p.id = p_perfil and p.empresa_id = public.mi_empresa() $$;
revoke all on function nombre_en_la_empresa(uuid) from public, anon;
grant execute on function nombre_en_la_empresa(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Las preguntas sin responder: para quien iban y nadie de ellas contestó después en el mismo documento
-- ---------------------------------------------------------------------------------------------

create function preguntas_sin_responder() returns table (id uuid, documento_id uuid, autor uuid, para uuid, texto text, creado_en timestamptz)
  language sql stable
  set search_path = ''
  as $$
    select c.id, c.documento_id, c.autor, c.para, c.texto, c.creado_en
    from public.comentarios c
    where c.empresa_id = public.mi_empresa() and c.para is not null
      and not exists (select 1 from public.comentarios r where r.documento_id = c.documento_id and r.autor = c.para and r.creado_en > c.creado_en)
  $$;

-- ---------------------------------------------------------------------------------------------
-- «Te toca a ti» (la dueña y el contador; a cualquiera, lo que le pasaron o le preguntaron)
-- ---------------------------------------------------------------------------------------------

create function te_toca_a_ti(p_ahora timestamptz default null)
  returns table (tipo text, objeto text, objeto_id uuid, sede_id uuid, periodo text, creado_en timestamptz, detalle jsonb)
  language sql stable
  set search_path = ''
  as $$
    with yo as (select public.quien_mira() as id, public.mi_rol() as rol, public.mi_empresa() as empresa)
    -- Lo que una persona le pasó o le devolvió.
    select 'traspaso', t.objeto, t.objeto_id, t.sede_id, null::text, t.creado_en,
      jsonb_build_object('traspaso', t.id, 'tipo', t.tipo, 'de', t.de_perfil, 'de_nombre', public.nombre_en_la_empresa(t.de_perfil), 'motivo', t.motivo, 'nota', t.nota)
    from public.traspasos t, yo
    where t.empresa_id = yo.empresa and t.estado = 'abierto' and (t.para_perfil = yo.id or (t.para_perfil is null and t.para_rol = yo.rol))
    union all
    -- La dueña: las nóminas validadas por autorizar.
    select 'nomina_por_autorizar', 'documento', d.id, d.sede_id, d.periodo, d.validado_en, jsonb_build_object('validado_por', d.validado_por, 'total_centavos', d.total_centavos::text)
    from public.documentos d, yo
    where yo.rol = 'dueno' and d.empresa_id = yo.empresa and d.modulo = 'nomina' and d.estado = 'en_revision' and d.validado_en is not null
    union all
    -- La dueña: lo que el contador propuso que se apruebe solo y nadie ha activado.
    select 'propuesta_sin_activar', 'politica', pa.id, null, null, pa.propuesta_en, jsonb_build_object('modulo', pa.modulo, 'propuesta_por', pa.propuesta_por)
    from public.politicas_aprobacion pa, yo
    where yo.rol = 'dueno' and pa.empresa_id = yo.empresa and not pa.activa and pa.activada_por is null
    union all
    -- La dueña: las invitaciones que vencieron sin usarse.
    select 'invitacion_vencida', 'perfil', e.perfil_id, null, null, e.vence_en, jsonb_build_object('enlace', e.id)
    from public.enlaces_de_acceso e, yo
    where yo.rol = 'dueno' and e.empresa_id = yo.empresa and e.tipo = 'invitacion' and e.usado_en is null and e.eliminado_en is null and e.reemplazado_por is null
      and e.vence_en <= coalesce(p_ahora, now())
    union all
    -- El contador: el ICA por revisar.
    select 'ica_por_revisar', 'documento', d.id, d.sede_id, d.periodo, d.creado_en, '{}'::jsonb
    from public.documentos d, yo
    where yo.rol = 'contador' and d.empresa_id = yo.empresa and d.modulo = 'impuestos' and d.estado = 'en_revision'
    union all
    -- El contador: las novedades reportadas o respondidas por la sede.
    select 'novedad', 'novedad', n.id, n.sede_id, n.periodo, n.reportada_en, jsonb_build_object('tipo', n.tipo, 'respondida', n.respuesta is not null)
    from public.novedades_nomina n, yo
    where yo.rol = 'contador' and n.empresa_id = yo.empresa and n.estado = 'reportada'
    union all
    -- A cualquiera: las preguntas para ella sin responder.
    select 'pregunta', 'documento', q.documento_id, null, null, q.creado_en, jsonb_build_object('comentario', q.id, 'de', q.autor, 'de_nombre', public.nombre_en_la_empresa(q.autor), 'texto', q.texto)
    from public.preguntas_sin_responder() q, yo
    where q.para = yo.id
  $$;

-- ---------------------------------------------------------------------------------------------
-- «Te falta hoy» (el colaborador de una sede)
-- ---------------------------------------------------------------------------------------------

create function te_falta_hoy(p_hoy date default null)
  returns table (tipo text, objeto text, objeto_id uuid, sede_id uuid, fecha date, creado_en timestamptz, detalle jsonb)
  language sql stable
  set search_path = ''
  as $$
    with yo as (
      select p.id, p.sede_id, p.empresa_id, coalesce(p_hoy, (now() at time zone 'America/Bogota')::date) as hoy
      from public.mi_perfil() p where p.rol = 'colaborador'
    ),
    desde as (
      -- Los días por cuadrar empiezan en el mes de conciliación abierto más viejo de la sede, o en el mes de hoy.
      select yo.*, coalesce(
        (select to_date(min(pe.mes), 'YYYY-MM') from public.periodos pe where pe.sede_id = yo.sede_id and pe.modulo = 'conciliacion' and pe.estado = 'abierto'),
        date_trunc('month', yo.hoy)::date) as inicio
      from yo
    )
    select 'traspaso', t.objeto, t.objeto_id, t.sede_id, null::date, t.creado_en,
      jsonb_build_object('traspaso', t.id, 'tipo', t.tipo, 'de', t.de_perfil, 'de_nombre', public.nombre_en_la_empresa(t.de_perfil), 'motivo', t.motivo, 'nota', t.nota)
    from public.traspasos t, yo
    where t.empresa_id = yo.empresa_id and t.estado = 'abierto' and t.para_perfil = yo.id
    union all
    select 'archivo_con_error', 'fuente', f.id, f.sede_id, null, f.cargada_en, jsonb_build_object('nombre', f.nombre, 'modulo', f.modulo, 'periodo', f.periodo)
    from public.fuentes f, yo
    where f.empresa_id = yo.empresa_id and f.sede_id = yo.sede_id and f.estado = 'con_error'
    union all
    select 'compra_por_confirmar', 'documento', d.id, d.sede_id, d.fecha, d.creado_en, jsonb_build_object('tercero', d.tercero, 'id_wo', substring(d.llave_origen from 4))
    from public.documentos d, yo
    where d.empresa_id = yo.empresa_id and d.sede_id = yo.sede_id and d.modulo = 'compras' and d.tipo_documento = 'FC' and d.llave_origen like 'wo:%'
      and d.estado not in ('descartado', 'reversado')
      and not exists (select 1 from public.recibos_bien r where r.empresa_id = d.empresa_id and r.id_wo = substring(d.llave_origen from 4)::bigint
                        and r.deshecho_en is null and r.reemplazado_por is null)
    union all
    select 'caja_sin_cuadrar', 'dia', null, desde.sede_id, dia::date, null, '{}'::jsonb
    from desde, generate_series(desde.inicio, desde.hoy - 1, interval '1 day') as dia
    where not exists (select 1 from public.arqueos_caja a where a.sede_id = desde.sede_id and a.fecha = dia::date)
    union all
    select 'pregunta', 'documento', q.documento_id, null, null, q.creado_en, jsonb_build_object('comentario', q.id, 'de', q.autor, 'de_nombre', public.nombre_en_la_empresa(q.autor), 'texto', q.texto)
    from public.preguntas_sin_responder() q, yo
    where q.para = yo.id
    union all
    select 'novedad_con_pregunta', 'novedad', n.id, n.sede_id, n.fecha, n.revisada_en, jsonb_build_object('pregunta', n.pregunta, 'tipo', n.tipo)
    from public.novedades_nomina n, yo
    where n.empresa_id = yo.empresa_id and n.sede_id = yo.sede_id and n.estado = 'con_pregunta'
  $$;

-- ---------------------------------------------------------------------------------------------
-- «Esperando a otros» (el contador y la auxiliar)
-- ---------------------------------------------------------------------------------------------

create function esperando_a_otros()
  returns table (tipo text, objeto text, objeto_id uuid, sede_id uuid, creado_en timestamptz, detalle jsonb)
  language sql stable
  set search_path = ''
  as $$
    with yo as (select public.quien_mira() as id, public.mi_empresa() as empresa)
    select 'traspaso', t.objeto, t.objeto_id, t.sede_id, t.creado_en,
      jsonb_build_object('traspaso', t.id, 'tipo', t.tipo, 'para', t.para_perfil, 'para_nombre', public.nombre_en_la_empresa(t.para_perfil), 'para_rol', t.para_rol, 'motivo', t.motivo)
    from public.traspasos t, yo
    where t.empresa_id = yo.empresa and t.estado = 'abierto' and t.de_perfil = yo.id
    union all
    select 'nomina_espera_a_la_duena', 'documento', d.id, d.sede_id, d.validado_en, jsonb_build_object('periodo', d.periodo)
    from public.documentos d, yo
    where d.validado_por = yo.id and d.estado = 'en_revision' and d.validado_en is not null
    union all
    select 'pregunta_sin_respuesta', 'documento', q.documento_id, null, q.creado_en, jsonb_build_object('comentario', q.id, 'para', q.para, 'texto', q.texto)
    from public.preguntas_sin_responder() q, yo
    where q.autor = yo.id
  $$;

-- ---------------------------------------------------------------------------------------------
-- «Lo que mandaste hace poco» (el colaborador): con el traspaso abierto, si lo hay, para «quién lo tiene ahora»
-- ---------------------------------------------------------------------------------------------

create function lo_que_mande(p_desde date)
  returns table (objeto text, objeto_id uuid, sede_id uuid, cuando timestamptz, estado text, detalle jsonb, traspaso jsonb)
  language sql stable
  set search_path = ''
  as $$
    with yo as (select public.quien_mira() as id, public.mi_empresa() as empresa, (p_desde::timestamp at time zone 'America/Bogota') as desde),
    mio as (
      select 'soporte' as objeto, s.id, s.sede_id, s.cargado_en as cuando, s.estado, jsonb_build_object('concepto', s.datos ->> 'concepto') as detalle
      from public.soportes s, yo where s.empresa_id = yo.empresa and s.cargado_por = yo.id and s.cargado_en >= yo.desde
      union all
      select 'fuente', f.id, f.sede_id, f.cargada_en, f.estado, jsonb_build_object('nombre', f.nombre, 'modulo', f.modulo)
      from public.fuentes f, yo where f.empresa_id = yo.empresa and f.cargada_por = yo.id and f.cargada_en >= yo.desde
      union all
      select 'recibo', r.id, r.sede_id, r.registrado_en, r.como, jsonb_build_object('id_wo', r.id_wo)
      from public.recibos_bien r, yo where r.empresa_id = yo.empresa and r.registrado_por = yo.id and r.registrado_en >= yo.desde
        and r.como = 'distinto' and r.deshecho_en is null and r.reemplazado_por is null
      union all
      select 'caja', a.id, a.sede_id, a.registrado_en, 'cuadrada', jsonb_build_object('fecha', a.fecha)
      from public.arqueos_caja a, yo where a.empresa_id = yo.empresa and a.registrado_por = yo.id and a.registrado_en >= yo.desde
      union all
      select 'novedad', n.id, n.sede_id, n.reportada_en, n.estado, jsonb_build_object('tipo', n.tipo, 'fecha', n.fecha)
      from public.novedades_nomina n, yo where n.empresa_id = yo.empresa and n.reportada_por = yo.id and n.reportada_en >= yo.desde
    )
    select m.objeto, m.id, m.sede_id, m.cuando, m.estado, m.detalle,
      (select jsonb_build_object('tipo', t.tipo, 'para', t.para_perfil, 'para_nombre', public.nombre_en_la_empresa(t.para_perfil), 'para_rol', t.para_rol, 'motivo', t.motivo)
       from public.traspasos t where t.objeto = m.objeto and t.objeto_id = m.id and t.estado = 'abierto')
    from mio m
    order by m.cuando desc
  $$;

-- ---------------------------------------------------------------------------------------------
-- «Tu día» (la auxiliar contable): los cinco pasos en una llamada
-- ---------------------------------------------------------------------------------------------

create function tu_dia(p_hoy date default null) returns jsonb
  language sql stable
  set search_path = ''
  as $$
    with yo as (
      select public.quien_mira() as id, public.mi_empresa() as empresa, coalesce(p_hoy, (now() at time zone 'America/Bogota')::date) as hoy
    ),
    dia as (select yo.*, (yo.hoy::timestamp at time zone 'America/Bogota') as desde, ((yo.hoy + 1)::timestamp at time zone 'America/Bogota') as hasta from yo),
    por_revisar as (
      select d.id, d.regla_id, d.sugerido,
        exists (select 1 from public.excepciones x where x.documento_id = d.id and x.estado = 'abierta') as con_excepcion
      from public.documentos d, yo
      where d.empresa_id = yo.empresa and d.estado = 'en_revision' and d.modulo in ('compras', 'egresos', 'conciliacion', 'inventarios', 'impuestos')
    )
    select jsonb_build_object(
      'hoy', dia.hoy,
      'leer', jsonb_build_object(
        'world_office', (select max(b.creado_en) from public.bitacora b where b.empresa_id = dia.empresa and b.accion = 'compras_wo.leer' and b.creado_en >= dia.desde and b.creado_en < dia.hasta),
        'buzon', (select max(b.creado_en) from public.bitacora b where b.empresa_id = dia.empresa and b.accion = 'buzon.leer' and b.creado_en >= dia.desde and b.creado_en < dia.hasta)),
      'coinciden', (select count(*) from por_revisar where regla_id is not null and not sugerido and not con_excepcion),
      'distintas', (select count(*) from por_revisar where regla_id is null or sugerido or con_excepcion),
      'excepciones', (select count(*) from public.excepciones x where x.empresa_id = dia.empresa and x.estado = 'abierta'
                        and x.modulo in ('compras', 'egresos', 'conciliacion', 'inventarios', 'impuestos')),
      'de_las_sedes', jsonb_build_object(
        'soportes', (select count(*) from public.soportes s where s.empresa_id = dia.empresa and s.estado in ('por_completar', 'por_decidir')),
        'recibos_distintos', (select count(*) from public.recibos_bien r where r.empresa_id = dia.empresa and r.como = 'distinto' and r.deshecho_en is null and r.reemplazado_por is null),
        'para_mi', (select count(*) from public.traspasos t where t.empresa_id = dia.empresa and t.estado = 'abierto' and t.para_perfil = dia.id),
        'esperan_a_la_sede', (select count(*) from public.traspasos t where t.empresa_id = dia.empresa and t.estado = 'abierto' and t.de_perfil = dia.id and t.tipo = 'devolver_a_la_sede')),
      'enviar', jsonb_build_object(
        'aprobados_sin_encolar', (select count(*) from public.documentos d where d.empresa_id = dia.empresa and d.estado = 'aprobado'),
        'devueltos_por_world_office', (select count(*) from public.documentos d where d.empresa_id = dia.empresa and d.estado = 'rechazado'),
        'tope', public.tope_del_mes(dia.hoy)))
    from dia
  $$;

revoke all on function meses_de_la_empresa(), preguntas_sin_responder(), te_toca_a_ti(timestamptz), te_falta_hoy(date), esperando_a_otros(), lo_que_mande(date), tu_dia(date) from public, anon;
grant execute on function meses_de_la_empresa(), preguntas_sin_responder(), te_toca_a_ti(timestamptz), te_falta_hoy(date), esperando_a_otros(), lo_que_mande(date), tu_dia(date) to authenticated, service_role;
