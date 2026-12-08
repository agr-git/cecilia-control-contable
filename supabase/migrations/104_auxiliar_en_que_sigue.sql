-- R10: el rol de auxiliar contable existe desde R7 (migración 102). El «Qué sigue» de dos excepciones todavía decía
-- «Lo hace el auxiliar contable (mientras ese rol no exista, el contador)». Las dos funciones van igual que en las
-- migraciones 97 y 98, salvo esa frase. Las excepciones abiertas que ya la traen se corrigen también.

create or replace function recibos_conciliar(p_empresa uuid, p_hoy date, p_id_wo bigint default null) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_doc public.documentos;
  v_rec public.recibos_bien;
  v_hay boolean;
  v_id_wo bigint;
  v_forma text;
  v_contado text[];
  v_dias integer;
  v_llave text;
  v_sede text;
  v_proveedor text;
  v_factura text;
  v_quien text;
  v_abiertas integer := 0;
  v_resueltas integer := 0;
  v_n integer;
begin
  for v_doc in
    select d.* from public.documentos d
    where d.empresa_id = p_empresa and d.modulo = 'compras' and d.llave_origen like 'wo:%' and d.tipo_documento = 'FC'
      and d.estado not in ('descartado', 'reversado')
      and (p_id_wo is null or d.llave_origen = 'wo:' || p_id_wo::text)
  loop
    v_id_wo := substring(v_doc.llave_origen from 4)::bigint;
    select r.* into v_rec from public.recibos_bien r
      where r.empresa_id = p_empresa and r.id_wo = v_id_wo and r.deshecho_en is null and r.reemplazado_por is null;
    v_hay := found;
    select s.nombre into v_sede from public.sedes s where s.id = v_doc.sede_id;
    select c ->> 'valor' into v_proveedor from jsonb_array_elements(coalesce(v_doc.explicacion -> 'campos', '[]'::jsonb)) c where c ->> 'campo' = 'Proveedor' limit 1;
    v_proveedor := coalesce(v_proveedor, v_doc.tercero, '');
    v_factura := coalesce(v_doc.explicacion -> 'datos' ->> 'numero', '');
    v_forma := upper(btrim(coalesce(v_doc.explicacion -> 'datos' ->> 'forma_pago', '')));
    v_contado := string_to_array(upper(replace(coalesce(public.recibo_parametro(p_empresa, 'compras.formas_pago_contado', v_doc.fecha), ''), ' ', '')), ',');
    v_dias := coalesce(nullif(regexp_replace(coalesce(public.recibo_parametro(p_empresa, 'compras.recibo_dias', v_doc.fecha), ''), '\D', '', 'g'), '')::integer, 3);

    -- Sin recibo del bien.
    v_llave := 'sin_recibo:' || v_id_wo::text;
    if not v_hay and not (v_forma <> '' and v_forma = any(coalesce(v_contado, '{}'::text[]))) and v_doc.fecha + v_dias <= p_hoy then
      if not exists (select 1 from public.excepciones x where x.empresa_id = p_empresa and x.llave = v_llave and x.estado in ('abierta', 'descartada')) then
        insert into public.excepciones (empresa_id, sede_id, modulo, periodo, documento_id, motivo, detalle, siguiente_accion, llave)
        values (p_empresa, v_doc.sede_id, 'compras', v_doc.periodo, v_doc.id, 'sin_recibo_del_bien',
          jsonb_build_object('factura', v_factura, 'proveedor', v_proveedor, 'sede', coalesce(v_sede, ''),
            'forma_de_pago', initcap(lower(coalesce(nullif(v_forma, ''), 'sin dato'))), 'dias_sin_recibo', (p_hoy - v_doc.fecha)::text, 'id_wo', v_id_wo),
          format('Pídale a la sede %s que confirme en «Mi sede» lo que llegó de esta compra a crédito. Lo pide el auxiliar contable. Sin el recibo de la sede, su mes de compras no cierra.', coalesce(v_sede, '')),
          v_llave);
        v_abiertas := v_abiertas + 1;
      end if;
    else
      update public.excepciones x set estado = 'resuelta', resuelta_en = now(), resuelta_por = (select auth.uid())
        where x.empresa_id = p_empresa and x.llave = v_llave and x.estado = 'abierta';
      get diagnostics v_n = row_count;
      v_resueltas := v_resueltas + v_n;
    end if;

    -- Recibido distinto a lo facturado: una por recibo; las de recibos anteriores de la misma compra se resuelven.
    if v_hay and jsonb_array_length(v_rec.diferencias) > 0 then
      v_llave := 'recibido_distinto:' || v_rec.id::text;
      if not exists (select 1 from public.excepciones x where x.empresa_id = p_empresa and x.llave = v_llave) then
        select p.nombre into v_quien from public.perfiles p where p.id = v_rec.registrado_por;
        insert into public.excepciones (empresa_id, sede_id, modulo, periodo, documento_id, motivo, detalle, siguiente_accion, llave)
        values (p_empresa, v_doc.sede_id, 'compras', v_doc.periodo, v_doc.id, 'recibido_distinto',
          jsonb_build_object('factura', v_factura, 'proveedor', v_proveedor, 'sede', coalesce(v_sede, ''),
            'diferencia', (select string_agg(format('%s: facturado %s, recibido %s (%s %s)', d ->> 'descripcion', d ->> 'facturada', d ->> 'recibida',
                              case when (d ->> 'diferencia')::numeric < 0 then case when abs((d ->> 'diferencia')::numeric) = 1 then 'falta' else 'faltan' end
                                   else case when abs((d ->> 'diferencia')::numeric) = 1 then 'sobra' else 'sobran' end end,
                              public.recibo_numero(abs((d ->> 'diferencia')::numeric))), '; ' order by o)
                           from jsonb_array_elements(v_rec.diferencias) with ordinality as e(d, o)),
            'nota', v_rec.nota, 'confirmo', coalesce(v_quien, ''),
            'cuando', to_char(v_rec.registrado_en at time zone 'America/Bogota', 'DD/MM/YYYY HH24:MI'), 'id_wo', v_id_wo),
          'Pida al proveedor una nota crédito por la diferencia, o corrija si el error fue al contar: la sede registra en «Mi sede» otro recibo que reemplaza a este. La nota crédito la causa World Office cuando llegue de la DIAN; la plataforma no la crea.',
          v_llave);
        v_abiertas := v_abiertas + 1;
      end if;
      update public.excepciones x set estado = 'resuelta', resuelta_en = now(), resuelta_por = (select auth.uid())
        where x.empresa_id = p_empresa and x.motivo = 'recibido_distinto' and x.estado = 'abierta' and x.detalle -> 'id_wo' = to_jsonb(v_id_wo) and x.llave <> v_llave;
    else
      update public.excepciones x set estado = 'resuelta', resuelta_en = now(), resuelta_por = (select auth.uid())
        where x.empresa_id = p_empresa and x.motivo = 'recibido_distinto' and x.estado = 'abierta' and x.detalle -> 'id_wo' = to_jsonb(v_id_wo);
    end if;
    get diagnostics v_n = row_count;
    v_resueltas := v_resueltas + v_n;
  end loop;
  return jsonb_build_object('abiertas', v_abiertas, 'resueltas', v_resueltas);
end $$;

create or replace function buzon_aplicar_cruce(p_faltan jsonb, p_llegaron jsonb) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.buzon_exigir_permiso();
  v_item jsonb;
  v_factura jsonb;
  v_llave text;
  v_id_wo bigint;
  v_x public.excepciones;
  v_abiertas integer := 0;
  v_resueltas integer := 0;
begin
  for v_item in select * from jsonb_array_elements(coalesce(p_faltan, '[]'::jsonb)) loop
    v_llave := v_item ->> 'llave';
    v_factura := null;
    select f.valor into v_factura from public.buzon_mensajes m, jsonb_array_elements(m.facturas) as f(valor)
      where m.empresa_id = v_empresa and m.clase = 'factura_electronica' and f.valor ->> 'llave' = v_llave limit 1;
    if v_factura is null then continue; end if; -- no está en el buzón: no se abre nada
    if public.buzon_en_world_office(v_empresa, v_factura) is not null then continue; end if; -- ya llegó
    if exists (select 1 from public.excepciones x where x.empresa_id = v_empresa and x.llave = v_llave and x.estado in ('abierta', 'descartada')) then continue; end if;
    insert into public.excepciones (empresa_id, sede_id, modulo, periodo, motivo, detalle, siguiente_accion, llave)
    values (v_empresa, null, 'compras', left(coalesce(v_factura ->> 'fecha', ''), 7), 'no_llego_a_world_office',
      coalesce(v_item -> 'detalle', '{}'::jsonb) || jsonb_build_object('factura', v_factura ->> 'numero'),
      'En World Office, reprocesar los documentos DIAN pendientes, o corregir el proveedor o el producto que falló. Lo hace el auxiliar contable. Cuando World Office la cause, esto se cierra solo al leer las compras.',
      v_llave);
    v_abiertas := v_abiertas + 1;
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(p_llegaron, '[]'::jsonb)) loop
    v_llave := v_item ->> 'llave';
    for v_x in select x.* from public.excepciones x where x.empresa_id = v_empresa and x.llave = v_llave and x.motivo = 'no_llego_a_world_office' and x.estado = 'abierta' for update loop
      v_factura := null;
      select f.valor into v_factura from public.buzon_mensajes m, jsonb_array_elements(m.facturas) as f(valor)
        where m.empresa_id = v_empresa and f.valor ->> 'llave' = v_llave limit 1;
      v_id_wo := case when v_factura is null then null else public.buzon_en_world_office(v_empresa, v_factura) end;
      if v_id_wo is null then continue; end if; -- todavía no está: sigue abierta
      update public.excepciones set estado = 'resuelta', resuelta_en = now(), resuelta_por = null where id = v_x.id;
      insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
      values (v_empresa, (select auth.uid()), 'buzon.llego_a_world_office', 'excepciones', v_x.id::text, jsonb_build_object(
        'modulo', 'compras', 'factura', v_x.detalle ->> 'factura', 'proveedor', v_x.detalle ->> 'proveedor', 'id_wo', v_id_wo::text,
        'como', 'Se cerró sola: World Office ya la causó y apareció al leer las compras'));
      v_resueltas := v_resueltas + 1;
    end loop;
  end loop;
  return jsonb_build_object('abiertas', v_abiertas, 'resueltas', v_resueltas);
end $$;

update public.excepciones set siguiente_accion = replace(siguiente_accion, ' (mientras ese rol no exista, el contador)', '') where siguiente_accion like '%mientras ese rol no exista%';
