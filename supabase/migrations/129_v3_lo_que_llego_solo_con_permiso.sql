-- R26 (issue #6) · «Confirmar lo que llegó» solo a quien puede confirmarlo. recibo_registrar (97) exige
-- tiene_permiso('compras', sede de la compra, 'cargar'); te_falta_hoy le ofrecía la compra a todo colaborador de la
-- sede, y Mi sede mostraba «Llegó todo» para que la base lo rechazara. Igual que en la 118, más esa condición: la
-- pantalla no promete más que la base. Nada de esto escribe.

create or replace function te_falta_hoy(p_hoy date default null)
  returns table (tipo text, objeto text, objeto_id uuid, sede_id uuid, fecha date, creado_en timestamptz, detalle jsonb)
  language sql stable
  set search_path = ''
  as $$
    with yo as (
      select p.id, p.sede_id, p.empresa_id, coalesce(p_hoy, (now() at time zone 'America/Bogota')::date) as hoy
      from public.mi_perfil() p where p.rol = 'colaborador'
    ),
    desde as (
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
    select 'archivo_con_error', 'fuente', f.id, f.sede_id, null, f.cargada_en,
      jsonb_build_object('nombre', f.nombre, 'modulo', f.modulo, 'periodo', f.periodo) || coalesce(public.error_de_la_fuente(f.id), '{}'::jsonb)
    from public.fuentes f, yo
    where f.empresa_id = yo.empresa_id and f.sede_id = yo.sede_id and f.estado = 'con_error'
    union all
    select 'compra_por_confirmar', 'documento', d.id, d.sede_id, d.fecha, d.creado_en, jsonb_build_object('tercero', d.tercero, 'id_wo', substring(d.llave_origen from 4))
    from public.documentos d, yo
    where d.empresa_id = yo.empresa_id and d.sede_id = yo.sede_id and d.modulo = 'compras' and d.tipo_documento = 'FC' and d.llave_origen like 'wo:%'
      and d.estado not in ('descartado', 'reversado')
      and public.tiene_permiso('compras', d.sede_id, 'cargar')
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
    union all
    select 'soporte_por_completar', 'soporte', s.id, s.sede_id, (s.cargado_en at time zone 'America/Bogota')::date, s.cargado_en,
      jsonb_build_object('concepto', coalesce(s.datos ->> 'concepto', ''))
    from public.soportes s, yo
    where s.empresa_id = yo.empresa_id and s.sede_id = yo.sede_id and s.origen = 'sede' and s.cargado_por = yo.id and s.estado = 'por_completar'
      and not exists (select 1 from public.traspasos t where t.objeto = 'soporte' and t.objeto_id = s.id and t.estado = 'abierto')
  $$;
