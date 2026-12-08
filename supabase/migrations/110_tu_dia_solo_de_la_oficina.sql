-- R11 · «Tu día» es la lectura de la auxiliar contable (arquitectura-de-datos.md, sección 2). Con la 108, un colaborador
-- recibía los conteos de los documentos de su sede que la seguridad por fila le deja ver (tests/lecturas-rediseno.test.ts,
-- «la auxiliar no recibe nada de nómina…»): ahora, para quien no es auxiliar, contador ni dueña, devuelve null.
-- El contador y la dueña la conservan porque la vista «ver como» de la dueña pasa por la auxiliar [S].

create or replace function tu_dia(p_hoy date default null) returns jsonb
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
    where public.mi_rol() in ('auxiliar', 'contador', 'dueno')
  $$;
