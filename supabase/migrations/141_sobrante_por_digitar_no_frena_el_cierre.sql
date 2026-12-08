-- R35 · El sobrante de inventario aprobado queda «Por digitar en World Office» (D131 [S]): no tiene ruta en la API
-- (World Office no tiene entrada de almacén), así que no está «por enviar» y no frena el cierre del mes de la sede.
-- Se reconoce por su llave de origen, `inventario:<centro>:<día>:por-digitar` (motores/inventarios/agrupado.ts).
-- La misma función de 30_columna.sql, con esa sola excepción en lo que cuenta como en camino.
create or replace function ciclo_cerrar_periodo(p_sede uuid, p_modulo text, p_mes text) returns void
  language plpgsql
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_por_revisar integer;
  v_en_camino integer;
  v_atencion integer;
  v_fuentes integer;
  v_id uuid;
begin
  if v_empresa is null or not public.tiene_permiso(p_modulo, p_sede, 'cerrar')
     or not exists (select 1 from public.sedes s where s.id = p_sede and s.empresa_id = v_empresa) then
    raise exception 'No tienes permiso de cerrar el mes de esta sede.' using errcode = '42501';
  end if;
  if exists (select 1 from public.periodos p where p.sede_id = p_sede and p.modulo = p_modulo and p.mes = p_mes and p.estado = 'cerrado') then
    raise exception 'Ese mes ya está cerrado.' using errcode = 'CC006';
  end if;

  select count(*) filter (where d.estado = 'en_revision'),
         count(*) filter (where d.estado in ('aprobado', 'en_cola', 'incierto', 'rechazado')
                            and not (d.estado = 'aprobado' and d.modulo = 'inventarios' and d.llave_origen like '%:por-digitar'))
    into v_por_revisar, v_en_camino
    from public.documentos d where d.sede_id = p_sede and d.modulo = p_modulo and d.periodo = p_mes;
  select count(*) into v_atencion from public.excepciones x where x.sede_id = p_sede and x.modulo = p_modulo and x.periodo = p_mes and x.estado = 'abierta';
  select count(*) into v_fuentes from public.fuentes f where f.sede_id = p_sede and f.modulo = p_modulo and f.periodo = p_mes and f.estado = 'pendiente';
  if v_por_revisar + v_en_camino + v_atencion + v_fuentes > 0 then
    raise exception 'Todavía no se puede cerrar: % por revisar, % por enviar o devueltos por World Office, % que necesitan atención y % fuentes sin procesar.',
      v_por_revisar, v_en_camino, v_atencion, v_fuentes using errcode = 'CC006';
  end if;

  insert into public.periodos (empresa_id, sede_id, modulo, mes, estado, cerrado_por, cerrado_en)
  values (v_empresa, p_sede, p_modulo, p_mes, 'cerrado', (select auth.uid()), now())
  on conflict (sede_id, modulo, mes) do update set estado = 'cerrado', cerrado_por = excluded.cerrado_por, cerrado_en = excluded.cerrado_en
  returning id into v_id;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_empresa, (select auth.uid()), 'periodo.cerrar', 'periodos', v_id::text,
          jsonb_build_object('sede', (select s.nombre from public.sedes s where s.id = p_sede), 'modulo', p_modulo, 'mes', p_mes));
end $$;
