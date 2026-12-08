-- R30 · El anticipo cruzado con la factura que llega después, y el CE que World Office ya tiene (D127 [S], D128 2e).
--   1. Motivo nuevo de la lista cerrada: «anticipo_con_dos_facturas» (el anticipo no nombra su factura y dos del mismo
--      proveedor pueden ser la suya). Sale sin archivo: fuente_id nula.
--   2. ciclo_revisar_en_wo deja «en World Office», sin cola ni cupo, también el egreso que World Office ya tenía
--      (explicacion.datos.ya_en_world_office): el id allá es el que se leyó (id_wo_existente), no el de la llave.
--   3. El doble: un documento contable causado guarda su modo de generación (MANUAL: lo registró una persona en World
--      Office). Hasta R30 todos eran AUTOMATICO (la conciliación de World Office).

-- 1. La lista entera de la 118, más uno.
alter table excepciones drop constraint excepciones_motivo_check;
alter table excepciones add constraint excepciones_motivo_check check (motivo in (
  'proveedor_nuevo', 'sin_regla', 'factura_duplicada', 'total_distinto_a_renglones',
  'pago_sin_factura', 'factura_ya_pagada', 'diferencia_fuera_de_tolerancia',
  'novedad_incompleta', 'empleado_sin_parametros', 'parametro_sin_vigencia',
  'receta_sin_ingrediente', 'sede_sin_historia_de_ventas', 'conteo_incompleto',
  'linea_sin_cruce', 'deposito_datafono_con_diferencia',
  'municipio_sin_tarifa', 'ingreso_distinto_al_libro', 'diferencia_de_retenciones',
  'world_office_no_responde', 'cambiado_en_world_office', 'saldo_migrado_no_cuadra',
  'fuente_ilegible',
  'sin_sede', 'cuenta_distinta_a_la_regla', 'compra_fuera_de_tolerancia',
  'sin_recibo_del_bien', 'recibido_distinto',
  'no_llego_a_world_office',
  'soporte_sin_datos', 'proveedor_sin_identificacion', 'valor_ilegible', 'soporte_repetido', 'soporte_periodo_cerrado',
  'caja_sin_cuadrar', 'diferencia_de_efectivo', 'dia_sin_ventas', 'forma_de_pago_desconocida', 'datafono_distinto_a_ventas',
  'caja_contada_otra_vez',
  -- R30
  'anticipo_con_dos_facturas'
));

-- 2. Igual que en la 96, con el egreso que World Office ya tenía.
create or replace function ciclo_revisar_en_wo(p_documentos uuid[]) returns jsonb
  language plpgsql
  set search_path = ''
  as $$
declare
  v_id uuid;
  v_doc public.documentos;
  v_ya text;
  v_revisados jsonb := '[]'::jsonb;
  v_fallidos jsonb := '[]'::jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  foreach v_id in array coalesce(p_documentos, '{}'::uuid[]) loop
    begin
      select d.* into v_doc from public.documentos d where d.id = v_id for update;
      if not found or not public.tiene_permiso(v_doc.modulo, v_doc.sede_id, 'aprobar') then
        raise exception 'No tienes permiso sobre este documento.' using errcode = '42501';
      end if;
      if v_doc.estado <> 'aprobado' then
        raise exception 'El documento no está aprobado.' using errcode = 'CC005';
      end if;
      v_ya := v_doc.explicacion -> 'datos' ->> 'ya_en_world_office';
      if v_ya is not null then
        update public.documentos set estado = 'confirmado', id_wo = nullif(v_doc.explicacion -> 'datos' ->> 'id_wo_existente', '')
          where id = v_id returning * into v_doc;
        perform public.ciclo_anotar('documento.revisar_en_wo', v_doc,
          jsonb_build_object('nota', format('World Office ya tenía este egreso (%s): no se envió nada.', v_ya)));
      else
        update public.documentos set estado = 'confirmado', id_wo = substring(v_doc.llave_origen from 4)
          where id = v_id returning * into v_doc;
        perform public.ciclo_anotar('documento.revisar_en_wo', v_doc, jsonb_build_object('nota', 'World Office ya la tenía causada: no se envió nada.'));
      end if;
      v_revisados := v_revisados || to_jsonb(v_id);
    exception when others then
      v_fallidos := v_fallidos || jsonb_build_object('id', v_id, 'motivo', sqlerrm, 'codigo', sqlstate);
    end;
  end loop;
  return jsonb_build_object('revisados', v_revisados, 'fallidos', v_fallidos);
end $$;

revoke all on function ciclo_revisar_en_wo(uuid[]) from public, anon;
grant execute on function ciclo_revisar_en_wo(uuid[]) to authenticated, service_role;

-- 3. El doble: el modo de generación de lo causado, en el cuerpo (cuerpo ->> 'modo'); sin él, AUTOMATICO, como antes.
create or replace function doble_wo_registros(p_familia text) returns jsonb
  language sql stable security definer
  set search_path = ''
  as $$
    select coalesce(jsonb_agg(r order by (r ->> 'id')::bigint), '[]'::jsonb) from (
      select jsonb_build_object(
        'id', d.id, 'familia', d.familia, 'tipo', d.tipo_documento, 'numero', d.numero, 'prefijo', d.prefijo, 'fecha', d.fecha, 'concepto', d.concepto,
        'idTercero', d.id_tercero, 'prefijoExterno', d.prefijo_externo, 'numeroExterno', d.numero_externo, 'valorTotal', d.valor_total, 'modo', 'API',
        'creado', d.recibido_en, 'modificado', d.modificado_en, 'cufe', null, 'cuerpo', d.cuerpo) as r
      from doble_wo.documentos d where d.familia = p_familia
      union all
      select jsonb_build_object(
        'id', c.id, 'familia', 'compra', 'tipo', coalesce(c.cuerpo ->> 'tipo', c.cuerpo ->> 'documentoTipo', 'FC'), 'numero', c.numero, 'prefijo', c.prefijo, 'fecha', c.fecha,
        'concepto', c.concepto, 'idTercero', c.id_tercero, 'prefijoExterno', c.cuerpo ->> 'prefijoExterno', 'numeroExterno', c.cuerpo ->> 'numeroExterno',
        'valorTotal', c.valor_total, 'modo', 'AUTOMATICO', 'creado', c.creado_en, 'modificado', c.modificado_en, 'cufe', c.cufe, 'cuerpo', c.cuerpo)
      from doble_wo.compras_dian c where p_familia = 'compra' and c.estado = 'causada'
      union all
      select jsonb_build_object(
        'id', k.id, 'familia', 'contable', 'tipo', k.tipo, 'numero', k.numero, 'prefijo', k.prefijo, 'fecha', k.fecha, 'concepto', k.concepto,
        'idTercero', k.id_tercero, 'prefijoExterno', null, 'numeroExterno', null, 'valorTotal', k.valor_total, 'modo', coalesce(k.cuerpo ->> 'modo', 'AUTOMATICO'),
        'creado', k.creado_en, 'modificado', k.creado_en, 'cufe', null, 'cuerpo', k.cuerpo)
      from doble_wo.contables_causados k where p_familia = 'contable'
    ) x
  $$;
