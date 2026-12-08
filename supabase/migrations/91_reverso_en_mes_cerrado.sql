-- B9 · El reverso de un documento cuyo mes está cerrado.
-- La 90 marcaba siempre el original como «reversado», y eso es cambiar un documento de un mes cerrado: la puerta 7
-- (un periodo cerrado no acepta documentos) lo rechaza, con razón. Desde aquí:
--   · si el mes del original está abierto, el original pasa a «reversado», como antes;
--   · si está cerrado, el original no se toca (sigue «confirmado») y el enlace vive en el reverso (reversa_a).
-- En los dos casos, un documento con un reverso vivo no se reversa otra vez.

create or replace function ciclo_reversar(p_documento uuid, p_motivo text) returns uuid
  language plpgsql
  set search_path = ''
  as $$
declare
  v_doc public.documentos;
  v_fecha date;
  v_mes text;
  v_cerrado boolean;
  v_id uuid;
  v_numero text;
  v_proveedor jsonb;
begin
  if length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Reversar pide un motivo.' using errcode = 'CC007';
  end if;
  select d.* into v_doc from public.documentos d where d.id = p_documento for update;
  if not found or not public.tiene_permiso(v_doc.modulo, v_doc.sede_id, 'aprobar') then
    raise exception 'No tienes permiso de reversar este documento.' using errcode = '42501';
  end if;
  if v_doc.estado <> 'confirmado' then
    raise exception 'Solo se reversa un documento que ya está en World Office.' using errcode = 'CC005';
  end if;
  if v_doc.clase <> 'contable' then
    raise exception 'Solo se reversa un documento contable.' using errcode = 'CC005';
  end if;
  if exists (select 1 from public.documentos r where r.reversa_a = v_doc.id and r.estado <> 'descartado') then
    raise exception 'Este documento ya tiene un reverso.' using errcode = 'CC005';
  end if;

  v_cerrado := exists (select 1 from public.periodos p where p.sede_id = v_doc.sede_id and p.modulo = v_doc.modulo and p.mes = v_doc.periodo and p.estado = 'cerrado');
  if not v_cerrado then
    v_fecha := v_doc.fecha;
  else
    select min(p.mes) into v_mes from public.periodos p
      where p.sede_id = v_doc.sede_id and p.modulo = v_doc.modulo and p.mes > v_doc.periodo and p.estado = 'abierto';
    if v_mes is null then
      raise exception 'El mes del documento está cerrado y no hay un mes abierto después. Reabre el mes del documento, con su motivo, o abre el siguiente.' using errcode = 'CC006';
    end if;
    v_fecha := (v_mes || '-01')::date;
  end if;

  v_numero := v_doc.tipo_documento || ' ' || coalesce(v_doc.prefijo || '-' || v_doc.numero::text, 'sin número');
  select c into v_proveedor from jsonb_array_elements(case when jsonb_typeof(v_doc.explicacion -> 'campos') = 'array' then v_doc.explicacion -> 'campos' else '[]'::jsonb end) c
    where c ->> 'campo' = 'Proveedor' limit 1;

  insert into public.documentos (empresa_id, sede_id, modulo, periodo, fecha, clase, tipo_documento, tercero, estado, llave_origen, explicacion, total_centavos, reversa_a, creado_por)
  values (
    v_doc.empresa_id, v_doc.sede_id, v_doc.modulo, to_char(v_fecha, 'YYYY-MM'), v_fecha, 'contable', 'CC', v_doc.tercero, 'en_revision',
    'reverso:' || v_doc.llave_origen,
    jsonb_build_object(
      'campos', jsonb_build_array(
        jsonb_build_object('campo', 'Reversa', 'valor', v_numero, 'origen', 'correccion', 'detalle', 'Las mismas líneas del original, con el débito y el crédito cambiados'),
        jsonb_build_object('campo', 'Motivo del reverso', 'valor', trim(p_motivo), 'origen', 'correccion', 'detalle', 'Lo escribió quien pidió el reverso')
      ) || case when v_proveedor is null then '[]'::jsonb else jsonb_build_array(v_proveedor) end || jsonb_build_array(
        jsonb_build_object('campo', 'Fecha', 'valor', v_fecha::text, 'origen', 'calculo',
          'detalle', case when v_cerrado then format('El mes del original (%s) está cerrado: el reverso va el primer día del siguiente mes abierto, y el original no se toca', v_doc.periodo)
                          else 'El mes del original está abierto: el reverso va el mismo día' end)
      ),
      'alertas', jsonb_build_array(format('Es un reverso de %s: anula en World Office lo que ese documento registró.', v_numero)),
      'datos', jsonb_build_object('reversa', v_doc.id::text, 'motivo', trim(p_motivo))
    ),
    v_doc.total_centavos, v_doc.id, (select auth.uid())
  )
  returning id into v_id;

  insert into public.lineas (empresa_id, documento_id, orden, cuenta, tercero, centro_costo, descripcion, debito_centavos, credito_centavos, explicacion)
  select l.empresa_id, v_id, l.orden, l.cuenta, l.tercero, l.centro_costo, 'Reverso: ' || coalesce(l.descripcion, ''), l.credito_centavos, l.debito_centavos,
         jsonb_build_object('origen', 'calculo', 'detalle', format('Línea %s de %s con el débito y el crédito cambiados', l.orden, v_numero))
  from public.lineas l where l.documento_id = v_doc.id order by l.orden;

  -- Un mes cerrado no acepta cambios en sus documentos (puerta 7): ahí el original sigue «confirmado».
  if not v_cerrado then
    update public.documentos set estado = 'reversado' where id = v_doc.id returning * into v_doc;
  end if;
  perform public.ciclo_anotar('documento.reversar', v_doc, jsonb_build_object(
    'motivo', trim(p_motivo), 'reverso', v_id::text, 'fecha_del_reverso', v_fecha::text,
    'original', case when v_cerrado then 'sigue confirmado: su mes está cerrado' else 'quedó reversado' end));
  return v_id;
end $$;
