-- R4 · Buzón de recepción y «No llegó a World Office» (decisión 0005, c y d; tasks/r4-buzon-de-correo.md).
--   1. buzon_lecturas: hasta qué UID se leyó el buzón (y con qué UIDVALIDITY). Se guarda junto con los correos, en la
--      misma transacción: si la lectura se corta, ni los correos ni el último UID quedan a medias.
--   2. buzon_mensajes: cada correo una sola vez (la huella es el Message-ID más sus adjuntos), clasificado por script
--      como factura electrónica, soporte no electrónico u otro. Nada de esto es la clave ni el usuario del buzón.
--   3. Los soportes no electrónicos del buzón quedan como fuentes de compras (tipo «soporte_buzon», de toda la
--      empresa), pendientes para R5. Procesar compras no las toca: el módulo solo procesa los tipos que declara.
--   4. «No llegó a World Office»: el cruce lo hace un motor puro (motores/compras/no-llego.ts); esta base lo aplica
--      después de comprobar los hechos (que la factura está en el buzón y que no está entre las compras leídas, o que
--      ya está). Se cierra sola cuando la compra aparece, y la bitácora lo dice.

-- ---------------------------------------------------------------------------------------------
-- 1 y 2. Las tablas
-- ---------------------------------------------------------------------------------------------

create table buzon_lecturas (
  empresa_id uuid not null references empresas (id) on delete cascade,
  buzon text not null default 'recepcion',
  uidvalidity bigint not null,
  ultimo_uid bigint not null default 0 check (ultimo_uid >= 0),
  leido_en timestamptz not null default now(),
  leido_por uuid references perfiles (id) on delete set null,
  primary key (empresa_id, buzon)
);

create table buzon_mensajes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  buzon text not null default 'recepcion',
  huella text not null check (huella ~ '^[0-9a-f]{64}$'),
  uid bigint,
  uidvalidity bigint,
  message_id text not null default '',
  remitente text not null default '',
  asunto text not null default '',
  recibido_en timestamptz not null,
  recibido_dia date not null, -- en hora de Bogotá: de ahí cuentan los N días
  clase text not null check (clase in ('factura_electronica', 'soporte', 'otro')),
  motivo text not null default '',
  -- [{llave, tipo, numero, prefijo, consecutivo, cufe, fecha, total_centavos, proveedor: {identificacion, nombre}, archivo}]
  facturas jsonb not null default '[]'::jsonb check (jsonb_typeof(facturas) = 'array'),
  -- Lo que trae, sin el contenido: [{nombre, mime, clase, bytes, huella, de_zip}]
  adjuntos jsonb not null default '[]'::jsonb check (jsonb_typeof(adjuntos) = 'array'),
  -- Los PDF e imágenes de un soporte, con su contenido en base64, para rehacer sus fuentes si se reclasifica.
  soportes jsonb not null default '[]'::jsonb check (jsonb_typeof(soportes) = 'array'),
  texto text not null default '' check (char_length(texto) <= 4000),
  fuentes uuid[] not null default '{}',
  guardado_en timestamptz not null default now(),
  guardado_por uuid references perfiles (id) on delete set null,
  reclasificado_por uuid references perfiles (id) on delete set null,
  reclasificado_en timestamptz,
  constraint buzon_mensajes_una_vez unique (empresa_id, huella),
  constraint buzon_mensajes_factura_con_xml check ((clase = 'factura_electronica') = (jsonb_array_length(facturas) > 0))
);
create index buzon_mensajes_por_clase on buzon_mensajes (empresa_id, clase, recibido_dia);

alter table buzon_lecturas enable row level security;
alter table buzon_mensajes enable row level security;
revoke all on table buzon_lecturas, buzon_mensajes from anon, authenticated;
grant select on table buzon_lecturas, buzon_mensajes to authenticated;
grant all on table buzon_lecturas, buzon_mensajes to service_role;
-- El buzón es de la empresa: lo ve quien ve compras de todas las sedes. Nadie lo escribe por la API.
create policy buzon_lecturas_leer on buzon_lecturas for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso('compras', null, 'ver'));
create policy buzon_mensajes_leer on buzon_mensajes for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso('compras', null, 'ver'));

-- ---------------------------------------------------------------------------------------------
-- Motivo nuevo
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
  'sin_recibo_del_bien', 'recibido_distinto',
  -- R4: la factura del buzón que World Office no causó
  'no_llego_a_world_office'
));

-- ---------------------------------------------------------------------------------------------
-- Quién lee el buzón
-- ---------------------------------------------------------------------------------------------

create function buzon_exigir_permiso() returns uuid
  language plpgsql stable security definer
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
    raise exception 'El buzón de la empresa lo lee quien revisa las compras de todas las sedes.' using errcode = '42501';
  end if;
  return public.mi_empresa();
end $$;
revoke all on function buzon_exigir_permiso() from public, anon, authenticated;

-- Una fuente de soporte del buzón, pendiente para R5. De toda la empresa: el buzón no sabe de qué sede es.
create function buzon_crear_fuente(p_empresa uuid, p_mensaje public.buzon_mensajes, p_soporte jsonb) returns uuid
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_contenido text;
  v_huella text;
  v_ocurrencia integer;
  v_id uuid;
begin
  v_contenido := jsonb_build_object(
    'origen', 'buzon', 'mensaje', p_mensaje.id, 'remitente', p_mensaje.remitente, 'asunto', p_mensaje.asunto,
    'recibido_en', p_mensaje.recibido_en, 'archivo', coalesce(p_soporte ->> 'nombre', ''), 'mime', coalesce(p_soporte ->> 'mime', ''),
    'clase', coalesce(p_soporte ->> 'clase', ''), 'base64', coalesce(p_soporte ->> 'base64', ''), 'texto', coalesce(p_soporte ->> 'texto', ''))::text;
  v_huella := encode(sha256(convert_to(v_contenido, 'UTF8')), 'hex');
  select coalesce(max(f.ocurrencia), 0) + 1 into v_ocurrencia from public.fuentes f where f.empresa_id = p_empresa and f.huella = v_huella;
  insert into public.fuentes (empresa_id, sede_id, modulo, periodo, tipo, nombre, formato, contenido, huella, ocurrencia, estado, cargada_por)
  values (p_empresa, null, 'compras', to_char(p_mensaje.recibido_dia, 'YYYY-MM'), 'soporte_buzon',
          left(format('%s · %s', coalesce(nullif(p_soporte ->> 'nombre', ''), 'Cuerpo del correo'), coalesce(nullif(p_mensaje.remitente, ''), 'sin remitente')), 120),
          'json', v_contenido, v_huella, v_ocurrencia, 'pendiente', (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;
revoke all on function buzon_crear_fuente(uuid, public.buzon_mensajes, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Guardar una lectura
-- ---------------------------------------------------------------------------------------------

-- p_mensajes: lista de correos clasificados (nucleo/buzon/clasificar.ts, con su uid y la llave de cada factura).
-- Cada correo entra una sola vez por su huella; el repetido no cambia nada. El último UID avanza en la misma
-- transacción. Devuelve cuántos entraron, cuántos ya estaban, cuántos por clase y cuántas fuentes de soporte dejó.
create function buzon_guardar(p_buzon text, p_uidvalidity bigint, p_ultimo_uid bigint, p_mensajes jsonb) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.buzon_exigir_permiso();
  v_item jsonb;
  v_soporte jsonb;
  v_fila public.buzon_mensajes;
  v_recibido timestamptz;
  v_fuentes uuid[];
  v_nuevos integer := 0;
  v_repetidos integer := 0;
  v_soportes integer := 0;
  v_facturas integer := 0;
  v_otros integer := 0;
  v_de_soporte integer := 0;
begin
  if p_uidvalidity is null or p_ultimo_uid is null or p_ultimo_uid < 0 then
    raise exception 'Falta el UIDVALIDITY o el último UID del buzón.' using errcode = '22023';
  end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_mensajes, '[]'::jsonb)) loop
    v_recibido := coalesce(nullif(v_item ->> 'recibido_en', '')::timestamptz, now());
    insert into public.buzon_mensajes (empresa_id, buzon, huella, uid, uidvalidity, message_id, remitente, asunto, recibido_en, recibido_dia, clase, motivo, facturas, adjuntos, soportes, texto, guardado_por)
    values (v_empresa, coalesce(p_buzon, 'recepcion'), v_item ->> 'huella', nullif(v_item ->> 'uid', '')::bigint, p_uidvalidity,
            left(coalesce(v_item ->> 'message_id', ''), 300), left(coalesce(v_item ->> 'remitente', ''), 200), left(coalesce(v_item ->> 'asunto', ''), 300),
            v_recibido, (v_recibido at time zone 'America/Bogota')::date, v_item ->> 'clase', left(coalesce(v_item ->> 'motivo', ''), 500),
            coalesce(v_item -> 'facturas', '[]'::jsonb), coalesce(v_item -> 'adjuntos', '[]'::jsonb), coalesce(v_item -> 'soportes', '[]'::jsonb),
            left(coalesce(v_item ->> 'texto', ''), 4000), (select auth.uid()))
    on conflict (empresa_id, huella) do nothing
    returning * into v_fila;
    if not found then
      v_repetidos := v_repetidos + 1;
      continue;
    end if;
    v_nuevos := v_nuevos + 1;
    if v_fila.clase = 'factura_electronica' then v_facturas := v_facturas + 1;
    elsif v_fila.clase = 'soporte' then v_de_soporte := v_de_soporte + 1;
    else v_otros := v_otros + 1;
    end if;
    if v_fila.clase = 'soporte' then
      v_fuentes := '{}';
      for v_soporte in select * from jsonb_array_elements(v_fila.soportes) loop
        v_fuentes := v_fuentes || public.buzon_crear_fuente(v_empresa, v_fila, v_soporte);
        v_soportes := v_soportes + 1;
      end loop;
      update public.buzon_mensajes set fuentes = v_fuentes where id = v_fila.id;
    end if;
  end loop;

  insert into public.buzon_lecturas (empresa_id, buzon, uidvalidity, ultimo_uid, leido_en, leido_por)
  values (v_empresa, coalesce(p_buzon, 'recepcion'), p_uidvalidity, p_ultimo_uid, now(), (select auth.uid()))
  on conflict (empresa_id, buzon) do update
    set ultimo_uid = case when buzon_lecturas.uidvalidity = excluded.uidvalidity then greatest(buzon_lecturas.ultimo_uid, excluded.ultimo_uid) else excluded.ultimo_uid end,
        uidvalidity = excluded.uidvalidity, leido_en = now(), leido_por = (select auth.uid());

  insert into public.bitacora (empresa_id, quien, accion, entidad, detalle)
  values (v_empresa, (select auth.uid()), 'buzon.leer', 'buzon_mensajes', jsonb_build_object(
    'modulo', 'compras', 'nuevos', v_nuevos, 'repetidos', v_repetidos, 'facturas_electronicas', v_facturas, 'soportes', v_de_soporte, 'otros', v_otros));
  return jsonb_build_object('nuevos', v_nuevos, 'repetidos', v_repetidos, 'fuentes', v_soportes,
    'por_clase', jsonb_build_object('factura_electronica', v_facturas, 'soporte', v_de_soporte, 'otro', v_otros));
end $$;
revoke all on function buzon_guardar(text, bigint, bigint, jsonb) from public, anon;
grant execute on function buzon_guardar(text, bigint, bigint, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Reclasificar a mano
-- ---------------------------------------------------------------------------------------------

-- Entre soporte y otro. Una factura electrónica no se reclasifica: es la que se cruza con World Office.
--   soporte → otro: se retiran sus fuentes, si ninguna se procesó todavía.
--   otro → soporte: deja una fuente por cada PDF o imagen guardado, o una con el cuerpo del correo si no trae.
create function buzon_reclasificar(p_mensaje uuid, p_clase text) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.buzon_exigir_permiso();
  v_fila public.buzon_mensajes;
  v_soporte jsonb;
  v_fuentes uuid[] := '{}';
begin
  select m.* into v_fila from public.buzon_mensajes m where m.id = p_mensaje and m.empresa_id = v_empresa for update;
  if not found then
    raise exception 'No se encontró ese correo.' using errcode = '42501';
  end if;
  if p_clase is null or p_clase not in ('soporte', 'otro') then
    raise exception 'Un correo se reclasifica como soporte o como otro.' using errcode = '22023';
  end if;
  if v_fila.clase = 'factura_electronica' then
    raise exception 'Una factura electrónica no se reclasifica: se cruza con lo que causó World Office.' using errcode = 'CC014';
  end if;
  if v_fila.clase = p_clase then
    return jsonb_build_object('id', v_fila.id, 'clase', v_fila.clase, 'fuentes', coalesce(array_length(v_fila.fuentes, 1), 0));
  end if;

  if p_clase = 'otro' then
    if exists (select 1 from public.fuentes f where f.id = any(v_fila.fuentes) and f.estado <> 'pendiente') then
      raise exception 'Ese soporte ya se procesó: ya no se reclasifica.' using errcode = 'CC014';
    end if;
    delete from public.fuentes f where f.id = any(v_fila.fuentes) and f.empresa_id = v_empresa;
  else
    if jsonb_array_length(v_fila.soportes) > 0 then
      for v_soporte in select * from jsonb_array_elements(v_fila.soportes) loop
        v_fuentes := v_fuentes || public.buzon_crear_fuente(v_empresa, v_fila, v_soporte);
      end loop;
    else
      v_fuentes := array[public.buzon_crear_fuente(v_empresa, v_fila, jsonb_build_object('nombre', '', 'mime', 'text/plain', 'clase', 'texto', 'texto', v_fila.texto))];
    end if;
  end if;

  update public.buzon_mensajes set clase = p_clase, fuentes = v_fuentes, reclasificado_por = (select auth.uid()), reclasificado_en = now() where id = v_fila.id;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_empresa, (select auth.uid()), 'buzon.reclasificar', 'buzon_mensajes', v_fila.id::text, jsonb_build_object(
    'modulo', 'compras', 'correo', v_fila.asunto, 'remitente', v_fila.remitente, 'antes', v_fila.clase, 'ahora', p_clase));
  return jsonb_build_object('id', v_fila.id, 'clase', p_clase, 'fuentes', coalesce(array_length(v_fuentes, 1), 0));
end $$;
revoke all on function buzon_reclasificar(uuid, text) from public, anon;
grant execute on function buzon_reclasificar(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 4. Aplicar el cruce del buzón con World Office
-- ---------------------------------------------------------------------------------------------

-- ¿Está esa factura entre las compras que World Office causó y la plataforma leyó? Por proveedor, tipo, prefijo y
-- consecutivo (sin guiones ni ceros a la izquierda), o por CUFE.
create function buzon_en_world_office(p_empresa uuid, p_factura jsonb) returns bigint
  language sql stable security definer
  set search_path = ''
  as $$
    select c.id_wo from public.compras_wo c
    where c.empresa_id = p_empresa
      and ((coalesce(p_factura ->> 'cufe', '') <> '' and lower(c.datos ->> 'cufe') = lower(p_factura ->> 'cufe'))
        or (regexp_replace(c.proveedor, '\D', '', 'g') = regexp_replace(coalesce(p_factura -> 'proveedor' ->> 'identificacion', ''), '\D', '', 'g')
            and c.tipo = p_factura ->> 'tipo'
            and upper(regexp_replace(c.prefijo_externo, '[^A-Za-z0-9]', '', 'g')) = upper(coalesce(p_factura ->> 'prefijo', ''))
            and coalesce(nullif(ltrim(regexp_replace(c.numero_externo, '\D', '', 'g'), '0'), ''), '0') = coalesce(nullif(ltrim(coalesce(p_factura ->> 'consecutivo', ''), '0'), ''), '0')))
    order by c.id_wo limit 1
  $$;
revoke all on function buzon_en_world_office(uuid, jsonb) from public, anon, authenticated;

-- p_faltan: [{llave, factura, detalle, periodo}] — las que el motor dice que no llegaron a los N días.
-- p_llegaron: [{llave, id_wo}] — las que ya aparecen entre las compras leídas.
-- La base comprueba cada una antes de abrir o cerrar: la factura tiene que estar en el buzón, y estar o no estar
-- en compras_wo. Una excepción que una persona descartó no se vuelve a abrir. La que se cierra, se cierra sola: sin
-- persona que la resuelva, y con su entrada en la bitácora.
create function buzon_aplicar_cruce(p_faltan jsonb, p_llegaron jsonb) returns jsonb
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
      'En World Office, reprocesar los documentos DIAN pendientes, o corregir el proveedor o el producto que falló. Lo hace el auxiliar contable (mientras ese rol no exista, el contador). Cuando World Office la cause, esto se cierra solo al leer las compras.',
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
revoke all on function buzon_aplicar_cruce(jsonb, jsonb) from public, anon;
grant execute on function buzon_aplicar_cruce(jsonb, jsonb) to authenticated, service_role;
