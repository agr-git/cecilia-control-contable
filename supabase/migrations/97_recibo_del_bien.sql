-- R3 · Recibo del bien en Mi sede (decisión 0005, b) punto 4; tasks/r3-recibo-del-bien.md).
--   1. recibos_bien: la sede confirma lo que llegó de una compra que causó World Office (quién, cuándo y, si llegó
--      distinto, cuánto de cada renglón y una nota). Es un dato de la plataforma: la API de World Office no expone los
--      eventos RADIAN (supuesto, por ausencia), así que nada aquí dice que un evento ante la DIAN salió.
--      Un recibo no se edita ni se borra por la API: se registra otro que lo reemplaza, y los dos quedan.
--      «Deshacer» de 5 s (más 3 de margen, como en 92 y 94), solo para quien lo registró.
--   2. Dos motivos nuevos de excepción: sin_recibo_del_bien (compra a crédito sin recibo a los N días) y
--      recibido_distinto (la sede recibió otra cantidad que la facturada).
--   3. recibos_conciliar: abre y resuelve esas dos excepciones. Corre al registrar o deshacer un recibo y al
--      procesar compras (recibos_revisar). El día llega como argumento: la plataforma usa el día de Bogotá (o el
--      fijo del demo), no el reloj de la base.

-- ---------------------------------------------------------------------------------------------
-- 1. Los recibos
-- ---------------------------------------------------------------------------------------------

create table recibos_bien (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  id_wo bigint not null, -- la compra que causó World Office (compras_wo.id_wo); puede leerse después del recibo
  sede_id uuid not null references sedes (id) on delete cascade, -- la sede que la recibió
  como text not null check (como in ('todo', 'distinto')),
  -- Cada renglón facturado con lo que llegó: [{id, descripcion, producto, unidad, facturada, recibida}].
  renglones jsonb not null default '[]'::jsonb check (jsonb_typeof(renglones) = 'array'),
  -- Solo los que no coinciden: [{descripcion, facturada, recibida, diferencia}] (diferencia = recibida - facturada).
  diferencias jsonb not null default '[]'::jsonb check (jsonb_typeof(diferencias) = 'array'),
  nota text not null default '' check (char_length(nota) <= 280),
  registrado_por uuid references perfiles (id) on delete set null,
  registrado_en timestamptz not null default now(),
  deshacer_hasta timestamptz,
  deshecho_en timestamptz,
  reemplaza uuid references recibos_bien (id) on delete set null deferrable initially deferred,
  reemplazado_por uuid references recibos_bien (id) on delete set null deferrable initially deferred
);
create index recibos_bien_por_compra on recibos_bien (empresa_id, id_wo);
-- Una compra tiene a lo sumo un recibo vigente: el último que no se deshizo ni se reemplazó.
create unique index recibos_bien_vigente on recibos_bien (empresa_id, id_wo) where deshecho_en is null and reemplazado_por is null;

alter table recibos_bien enable row level security;
revoke all on table recibos_bien from anon, authenticated;
grant select on table recibos_bien to authenticated;
grant all on table recibos_bien to service_role;
-- Lo lee quien ve compras de esa sede: la colaboradora de Circunvalar, solo los de Circunvalar.
-- Nadie lo escribe por la API: solo recibo_registrar y recibo_deshacer.
create policy recibos_bien_leer on recibos_bien for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso('compras', sede_id, 'ver'));

-- Lo que se registró no cambia. Solo se marca deshecho (dentro de la ventana) o reemplazado por otro.
create function recibos_bien_no_se_editan() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  if (new.id, new.empresa_id, new.id_wo, new.sede_id, new.como, new.renglones, new.diferencias, new.nota, new.registrado_por, new.registrado_en, new.reemplaza)
     is distinct from
     (old.id, old.empresa_id, old.id_wo, old.sede_id, old.como, old.renglones, old.diferencias, old.nota, old.registrado_por, old.registrado_en, old.reemplaza) then
    raise exception 'Un recibo no se edita: se registra otro que lo reemplaza.' using errcode = 'CC013';
  end if;
  return new;
end $$;
create trigger recibos_bien_no_se_editan before update on recibos_bien
  for each row execute function recibos_bien_no_se_editan();

-- ---------------------------------------------------------------------------------------------
-- 2. Motivos de excepción
-- ---------------------------------------------------------------------------------------------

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
  -- R3: recibo del bien
  'sin_recibo_del_bien', 'recibido_distinto'
));

-- ---------------------------------------------------------------------------------------------
-- 3. Abrir y resolver las excepciones del recibo
-- ---------------------------------------------------------------------------------------------

-- El valor de un parámetro que rige en una fecha (texto), o null si no hay.
create function recibo_parametro(p_empresa uuid, p_clave text, p_fecha date) returns text
  language sql stable security definer
  set search_path = ''
  as $$
    select p.valor from public.parametros p
    where p.empresa_id = p_empresa and p.clave = p_clave and p.vigente_desde <= p_fecha
    order by p.vigente_desde desc limit 1
  $$;
revoke all on function recibo_parametro(uuid, text, date) from public, anon, authenticated;

-- Un número sin ceros de sobra: 48, 2.5.
create function recibo_numero(p numeric) returns text
  language sql immutable
  set search_path = ''
  as $$ select trim_scale(p)::text $$;

-- Recorre las facturas de compra que causó World Office y ya tienen sede (todas, o la de p_id_wo):
--   · a crédito, sin recibo vigente y con N días o más desde su fecha: «Sin recibo del bien», para la sede;
--   · con recibo vigente que trae diferencias: «Recibido distinto a lo facturado», con la diferencia por renglón.
-- Lo que ya no aplica se resuelve. Una excepción que una persona descartó no se vuelve a abrir.
-- Crédito: la forma de pago de World Office no está en compras.formas_pago_contado (supuesto). N: compras.recibo_dias
-- (supuesto, empieza en 3). Una compra sin forma de pago conocida se trata como a crédito.
create function recibos_conciliar(p_empresa uuid, p_hoy date, p_id_wo bigint default null) returns jsonb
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
          format('Pídale a la sede %s que confirme en «Mi sede» lo que llegó de esta compra a crédito. Lo pide el auxiliar contable (mientras ese rol no exista, el contador). Sin el recibo de la sede, su mes de compras no cierra.', coalesce(v_sede, '')),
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
revoke all on function recibos_conciliar(uuid, date, bigint) from public, anon, authenticated;
grant execute on function recibos_conciliar(uuid, date, bigint) to service_role;

-- Lo corre «Procesar» de compras: revisa todas las compras de la empresa. Lo hace quien revisa compras de todas las sedes.
create function recibos_revisar(p_hoy date) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
begin
  if (select auth.uid()) is null or public.mi_empresa() is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  if not public.tiene_permiso('compras', null, 'aprobar') then
    raise exception 'Revisar los recibos de todas las sedes lo hace quien revisa las compras de todas las sedes.' using errcode = '42501';
  end if;
  if p_hoy is null then
    raise exception 'Falta el día de hoy.' using errcode = '22023';
  end if;
  return public.recibos_conciliar(public.mi_empresa(), p_hoy, null);
end $$;
revoke all on function recibos_revisar(date) from public, anon;
grant execute on function recibos_revisar(date) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 4. Registrar y deshacer
-- ---------------------------------------------------------------------------------------------

-- La sede confirma lo que llegó. p_como: 'todo' o 'distinto'. Con 'distinto', p_cantidades trae la cantidad recibida
-- de cada renglón por su id de World Office ({"800123": "42"}); falta una, o no es un número, y no se guarda nada.
-- Lo registra quien carga lo de la sede de la compra (la colaboradora de esa sede, o la dueña).
create function recibo_registrar(p_documento uuid, p_como text, p_cantidades jsonb default '{}'::jsonb, p_nota text default '', p_hoy date default null) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_doc public.documentos;
  v_id_wo bigint;
  v_renglones jsonb;
  v_r jsonb;
  v_texto text;
  v_facturada numeric;
  v_recibida numeric;
  v_lista jsonb := '[]'::jsonb;
  v_dif jsonb := '[]'::jsonb;
  v_previo uuid;
  v_id uuid := gen_random_uuid();
  v_hasta timestamptz := now() + interval '8 seconds';
  v_nota text := btrim(coalesce(p_nota, ''));
begin
  if (select auth.uid()) is null or public.mi_empresa() is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  if p_como is null or p_como not in ('todo', 'distinto') then
    raise exception 'El recibo dice «Llegó todo» o «Llegó distinto».' using errcode = '22023';
  end if;
  if char_length(v_nota) > 280 then
    raise exception 'La nota es corta: hasta 280 caracteres.' using errcode = '22023';
  end if;

  select d.* into v_doc from public.documentos d where d.id = p_documento and d.empresa_id = public.mi_empresa();
  if not found or not public.tiene_permiso('compras', v_doc.sede_id, 'cargar') then
    raise exception 'Lo que llegó lo confirma la sede de la compra.' using errcode = '42501';
  end if;
  if v_doc.modulo <> 'compras' or v_doc.llave_origen not like 'wo:%' or v_doc.tipo_documento <> 'FC' or v_doc.estado in ('descartado', 'reversado') then
    raise exception 'Solo se confirma lo que llegó de una factura de compra que causó World Office.' using errcode = 'CC013';
  end if;
  v_id_wo := substring(v_doc.llave_origen from 4)::bigint;

  begin
    v_renglones := (v_doc.explicacion -> 'datos' ->> 'renglones_wo')::jsonb;
  exception when others then
    v_renglones := null;
  end;
  if v_renglones is null or jsonb_typeof(v_renglones) <> 'array' or jsonb_array_length(v_renglones) = 0 then
    raise exception 'La compra no trae sus renglones: no se puede confirmar lo que llegó.' using errcode = 'CC013';
  end if;

  for v_r in select * from jsonb_array_elements(v_renglones) loop
    v_texto := btrim(coalesce(v_r ->> 'cantidad', ''));
    v_facturada := case when v_texto ~ '^\d+(\.\d+)?$' then v_texto::numeric else 0 end;
    if p_como = 'todo' then
      v_recibida := v_facturada;
    else
      v_texto := replace(btrim(coalesce(p_cantidades ->> (v_r ->> 'id'), '')), ',', '.');
      if v_texto !~ '^\d{1,9}(\.\d{1,4})?$' then
        raise exception 'Escribe cuánto llegó de «%»: un número, sin letras.', coalesce(v_r ->> 'descripcion', 'un renglón') using errcode = '22023';
      end if;
      v_recibida := v_texto::numeric;
    end if;
    v_lista := v_lista || jsonb_build_object('id', v_r -> 'id', 'descripcion', coalesce(v_r ->> 'descripcion', ''), 'producto', coalesce(v_r ->> 'producto', ''),
      'unidad', coalesce(v_r ->> 'unidad', ''), 'facturada', public.recibo_numero(v_facturada), 'recibida', public.recibo_numero(v_recibida));
    if v_recibida <> v_facturada then
      v_dif := v_dif || jsonb_build_object('descripcion', coalesce(v_r ->> 'descripcion', ''), 'facturada', public.recibo_numero(v_facturada),
        'recibida', public.recibo_numero(v_recibida), 'diferencia', public.recibo_numero(v_recibida - v_facturada));
    end if;
  end loop;

  -- El anterior queda guardado, reemplazado por este.
  select r.id into v_previo from public.recibos_bien r
    where r.empresa_id = v_doc.empresa_id and r.id_wo = v_id_wo and r.deshecho_en is null and r.reemplazado_por is null for update;
  if v_previo is not null then
    update public.recibos_bien set reemplazado_por = v_id where id = v_previo;
  end if;
  insert into public.recibos_bien (id, empresa_id, id_wo, sede_id, como, renglones, diferencias, nota, registrado_por, deshacer_hasta, reemplaza)
  values (v_id, v_doc.empresa_id, v_id_wo, v_doc.sede_id, p_como, v_lista, v_dif, v_nota, (select auth.uid()), v_hasta, v_previo);

  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_doc.empresa_id, (select auth.uid()), 'recibo.registrar', 'recibos_bien', v_id::text, jsonb_build_object(
    'modulo', 'compras', 'sede', (select s.nombre from public.sedes s where s.id = v_doc.sede_id),
    'documento', 'Factura ' || coalesce(v_doc.explicacion -> 'datos' ->> 'numero', ''), 'tercero', v_doc.tercero, 'id_wo', v_id_wo::text,
    'como', case p_como when 'todo' then 'Llegó todo' else 'Llegó distinto' end, 'renglones_distintos', jsonb_array_length(v_dif),
    'reemplaza', v_previo));

  perform public.recibos_conciliar(v_doc.empresa_id, coalesce(p_hoy, (now() at time zone 'America/Bogota')::date), v_id_wo);
  return jsonb_build_object('id', v_id, 'deshacer_hasta', v_hasta, 'diferencias', jsonb_array_length(v_dif));
end $$;
revoke all on function recibo_registrar(uuid, text, jsonb, text, date) from public, anon;
grant execute on function recibo_registrar(uuid, text, jsonb, text, date) to authenticated, service_role;

-- «Deshacer» de 5 s: solo quien lo registró y solo el vigente. El anterior, si lo había, vuelve a regir.
-- El recibo deshecho no se borra: queda marcado, y la bitácora guarda los dos pasos.
create function recibo_deshacer(p_recibo uuid, p_hoy date default null) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_rec public.recibos_bien;
begin
  if (select auth.uid()) is null or public.mi_empresa() is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  select r.* into v_rec from public.recibos_bien r where r.id = p_recibo and r.empresa_id = public.mi_empresa() for update;
  if not found then
    raise exception 'No se encontró ese recibo.' using errcode = '42501';
  end if;
  if v_rec.registrado_por is distinct from (select auth.uid()) then
    raise exception 'Solo quien confirmó lo que llegó puede deshacerlo.' using errcode = '42501';
  end if;
  if v_rec.deshecho_en is not null or v_rec.reemplazado_por is not null then
    raise exception 'Ese recibo ya no es el vigente.' using errcode = 'CC011';
  end if;
  if v_rec.deshacer_hasta is null or v_rec.deshacer_hasta < now() then
    raise exception 'Pasaron los 5 segundos: el recibo ya no se deshace. Si no era así, registra otro que lo reemplace.' using errcode = 'CC011';
  end if;

  update public.recibos_bien set deshecho_en = now() where id = p_recibo;
  if v_rec.reemplaza is not null then
    update public.recibos_bien set reemplazado_por = null where id = v_rec.reemplaza;
  end if;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_rec.empresa_id, (select auth.uid()), 'recibo.deshacer', 'recibos_bien', v_rec.id::text, jsonb_build_object(
    'modulo', 'compras', 'sede', (select s.nombre from public.sedes s where s.id = v_rec.sede_id), 'id_wo', v_rec.id_wo::text,
    'como', case v_rec.como when 'todo' then 'Llegó todo' else 'Llegó distinto' end));

  perform public.recibos_conciliar(v_rec.empresa_id, coalesce(p_hoy, (now() at time zone 'America/Bogota')::date), v_rec.id_wo);
  return jsonb_build_object('id', v_rec.id);
end $$;
revoke all on function recibo_deshacer(uuid, date) from public, anon;
grant execute on function recibo_deshacer(uuid, date) to authenticated, service_role;
