-- R42 · La 150 usó CC024 para «la carga no es una exportación de movimiento», y ese código ya era de eliminar una
-- persona (130). Queda CC027, nuevo. El resto de historico_guardar_lote no cambia.
create or replace function historico_guardar_lote(p_carga uuid, p_documentos jsonb) returns jsonb
  language plpgsql
  security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid;
  v_doc jsonb;
  v_ren jsonb;
  v_id uuid;
  v_nuevos integer := 0;
  v_ya integer := 0;
begin
  select f.empresa_id into v_empresa from public.fuentes f
    where f.id = p_carga and f.modulo = 'migracion' and f.tipo = 'historico_movimiento';
  if v_empresa is null then
    raise exception 'La carga no es una exportación de movimiento del histórico.' using errcode = 'CC027';
  end if;
  if (select auth.uid()) is not null and not (
       v_empresa = (select public.mi_empresa()) and (select public.mi_rol()) in ('dueno', 'contador')
       and public.ve_toda_la_empresa('migracion')
       and (public.tiene_permiso('migracion', null, 'cargar') or public.tiene_permiso('migracion', null, 'aprobar'))) then
    raise exception 'Solo la dueña o el contador cargan el histórico.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_documentos) <> 'array' or jsonb_array_length(p_documentos) > 1000 then
    raise exception 'Un lote es una lista de hasta 1000 documentos.' using errcode = '22023';
  end if;

  for v_doc in select * from jsonb_array_elements(p_documentos) loop
    insert into public.historico_documentos
      (empresa_id, carga_id, tipo_documento, prefijo, numero, fecha, tercero_nit, tercero_nombre, centro_costo, sede_id, documento_externo, anulado)
    values (
      v_empresa, p_carga, v_doc->>'tipo_documento', coalesce(v_doc->>'prefijo', ''), v_doc->>'numero', (v_doc->>'fecha')::date,
      v_doc->>'tercero_nit', v_doc->>'tercero_nombre', v_doc->>'centro_costo',
      (select s.id from public.sedes s where s.id = (v_doc->>'sede_id')::uuid and s.empresa_id = v_empresa),
      v_doc->>'documento_externo', coalesce((v_doc->>'anulado')::boolean, false))
    on conflict (empresa_id, tipo_documento, prefijo, numero) do nothing
    returning id into v_id;
    if v_id is null then
      v_ya := v_ya + 1;
      continue;
    end if;
    v_nuevos := v_nuevos + 1;
    for v_ren in select * from jsonb_array_elements(v_doc->'renglones') loop
      insert into public.historico_renglones
        (empresa_id, documento_id, orden, fecha, cuenta, tercero_nit, tercero_nombre, centro_costo, sede_id, detalle,
         debito_centavos, credito_centavos, documento_cruce, vencimiento)
      values (
        v_empresa, v_id, (v_ren->>'orden')::integer, (v_ren->>'fecha')::date, v_ren->>'cuenta', v_ren->>'tercero_nit', v_ren->>'tercero_nombre',
        v_ren->>'centro_costo', (select s.id from public.sedes s where s.id = (v_ren->>'sede_id')::uuid and s.empresa_id = v_empresa),
        coalesce(v_ren->>'detalle', ''), (v_ren->>'debito_centavos')::bigint, (v_ren->>'credito_centavos')::bigint,
        v_ren->>'documento_cruce', (v_ren->>'vencimiento')::date);
      if v_ren->>'tercero_nit' is not null then
        insert into public.historico_terceros (empresa_id, tercero_nit, tercero_nombre)
          values (v_empresa, v_ren->>'tercero_nit', coalesce(v_ren->>'tercero_nombre', ''))
          on conflict (empresa_id, tercero_nit) do nothing;
      end if;
    end loop;
  end loop;
  return jsonb_build_object('nuevos', v_nuevos, 'ya_estaban', v_ya);
end $$;
