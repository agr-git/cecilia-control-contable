-- R20 (DR-21): «Lo que mandaste hace poco» dice quién le devolvió algo a la sede por su nombre («Te lo devolvió
-- Hernán»), no siempre «la auxiliar»: lo_que_mande() suma al traspaso abierto quién lo hizo (de, de_nombre).
-- Misma firma y mismos permisos que en la 108; solo cambia el objeto del traspaso.

create or replace function lo_que_mande(p_desde date)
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
      (select jsonb_build_object('tipo', t.tipo, 'de', t.de_perfil, 'de_nombre', public.nombre_en_la_empresa(t.de_perfil), 'para', t.para_perfil, 'para_nombre', public.nombre_en_la_empresa(t.para_perfil), 'para_rol', t.para_rol, 'motivo', t.motivo)
       from public.traspasos t where t.objeto = m.objeto and t.objeto_id = m.id and t.estado = 'abierto')
    from mio m
    order by m.cuando desc
  $$;
