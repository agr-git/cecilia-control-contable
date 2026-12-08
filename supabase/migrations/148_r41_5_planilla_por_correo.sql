-- R41.5 · La planilla de seguridad social que llega al correo, y el buzón listo para leerse solo
-- (tasks/r41.5-planilla-por-correo.md; revisión de Martina, handoffs/revisados/2026-11-29-planilla-por-correo.md).
--   1. Clase nueva de correo, «planilla_pila»: el del operador de PILA. No es un soporte: no guarda el contenido de
--      ningún adjunto (soportes vacío), ni el cuerpo, ni crea fuentes de compras. No se reclasifica.
--   2. buzon_planillas: lo único que se guarda de ese correo (si es confirmación o pago, el número que trae el cuerpo
--      y la fecha en Bogotá). Lo leen la dueña y el contador, como la planilla PILA (migración 144); la auxiliar no.
--   3. buzon_registro: cada lectura del buzón, con su hora, su origen («a_mano» o «sola»), quién la hizo, cuántos
--      correos nuevos trajo de cada clase y, si falló, por qué. Nunca la clave ni el usuario del buzón. El origen lo
--      decide la base, no quien llama: «sola» es la llave de servicio (el trabajo programado, docs/tecnico.md), y
--      una persona con su sesión solo puede anotar «a_mano».
--   4. buzon_guardar y buzon_aplicar_cruce aceptan la llave de servicio con la empresa explícita (p_empresa); con una
--      sesión siguen pidiendo «aprobar» en compras de todas las sedes.

-- ---------------------------------------------------------------------------------------------
-- 1. La clase nueva
-- ---------------------------------------------------------------------------------------------

alter table buzon_mensajes drop constraint buzon_mensajes_clase_check;
alter table buzon_mensajes add constraint buzon_mensajes_clase_check check (clase in ('factura_electronica', 'soporte', 'otro', 'planilla_pila'));
-- El correo del operador trae la planilla con cédulas e IBC: de él no se guarda ningún adjunto, ni el cuerpo, ni fuentes.
alter table buzon_mensajes add constraint buzon_mensajes_planilla_sin_contenido
  check (clase <> 'planilla_pila' or (soportes = '[]'::jsonb and fuentes = '{}' and texto = ''));

-- ---------------------------------------------------------------------------------------------
-- 2. Lo que se guarda de la planilla
-- ---------------------------------------------------------------------------------------------

create table buzon_planillas (
  mensaje_id uuid primary key references buzon_mensajes (id) on delete cascade,
  empresa_id uuid not null references empresas (id) on delete cascade,
  operador text not null default '' check (char_length(operador) <= 120),
  tipo text not null check (tipo in ('confirmacion', 'pago')),
  numero text check (numero ~ '^[0-9A-Za-z-]{1,30}$'),
  fecha date, -- la del correo, en hora de Bogotá
  recibido_en timestamptz not null
);
create index buzon_planillas_por_empresa on buzon_planillas (empresa_id, recibido_en desc);
alter table buzon_planillas enable row level security;
revoke all on table buzon_planillas from anon, authenticated;
grant select on table buzon_planillas to authenticated;
grant all on table buzon_planillas to service_role;
create policy buzon_planillas_leer on buzon_planillas for select to authenticated
  using (empresa_id = (select mi_empresa()) and (select mi_rol()) in ('dueno', 'contador') and tiene_permiso('nomina', null, 'ver'));

-- ---------------------------------------------------------------------------------------------
-- 3. Cada lectura, anotada
-- ---------------------------------------------------------------------------------------------

create table buzon_registro (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  buzon text not null default 'recepcion',
  origen text not null check (origen in ('a_mano', 'sola')),
  leido_en timestamptz not null default now(),
  leido_por uuid references perfiles (id) on delete set null,
  ok boolean not null,
  nuevos integer not null default 0 check (nuevos >= 0),
  por_clase jsonb not null default '{}'::jsonb check (jsonb_typeof(por_clase) = 'object'),
  error text not null default '' check (char_length(error) <= 300),
  constraint buzon_registro_a_mano_con_persona check (origen = 'sola' or leido_por is not null),
  constraint buzon_registro_error_si_falla check (ok or error <> '')
);
create index buzon_registro_ultimas on buzon_registro (empresa_id, buzon, leido_en desc);
alter table buzon_registro enable row level security;
revoke all on table buzon_registro from anon, authenticated;
grant select on table buzon_registro to authenticated;
grant all on table buzon_registro to service_role;
create policy buzon_registro_leer on buzon_registro for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso('compras', null, 'ver'));

-- ---------------------------------------------------------------------------------------------
-- Quién lee: una persona con su sesión, o el trabajo programado con la llave de servicio
-- ---------------------------------------------------------------------------------------------

create function buzon_es_servicio() returns boolean
  language sql stable
  set search_path = ''
  as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role' $$;
revoke all on function buzon_es_servicio() from public, anon, authenticated;

create function buzon_empresa_que_lee(p_empresa uuid) returns uuid
  language plpgsql stable security definer
  set search_path = ''
  as $$
begin
  if public.buzon_es_servicio() then
    if p_empresa is null or not exists (select 1 from public.empresas e where e.id = p_empresa) then
      raise exception 'La lectura sola del buzón necesita la empresa.' using errcode = '22023';
    end if;
    return p_empresa;
  end if;
  return public.buzon_exigir_permiso();
end $$;
revoke all on function buzon_empresa_que_lee(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. Guardar una lectura (la de la migración 98, con la planilla y la llave de servicio)
-- ---------------------------------------------------------------------------------------------

drop function buzon_guardar(text, bigint, bigint, jsonb);
create function buzon_guardar(p_buzon text, p_uidvalidity bigint, p_ultimo_uid bigint, p_mensajes jsonb, p_empresa uuid default null) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.buzon_empresa_que_lee(p_empresa);
  v_quien uuid := (select auth.uid());
  v_item jsonb;
  v_soporte jsonb;
  v_planilla jsonb;
  v_fila public.buzon_mensajes;
  v_recibido timestamptz;
  v_fuentes uuid[];
  v_nuevos integer := 0;
  v_repetidos integer := 0;
  v_soportes integer := 0;
  v_facturas integer := 0;
  v_otros integer := 0;
  v_de_soporte integer := 0;
  v_planillas integer := 0;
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
            left(coalesce(v_item ->> 'texto', ''), 4000), v_quien)
    on conflict (empresa_id, huella) do nothing
    returning * into v_fila;
    if not found then
      v_repetidos := v_repetidos + 1;
      continue;
    end if;
    v_nuevos := v_nuevos + 1;
    if v_fila.clase = 'factura_electronica' then v_facturas := v_facturas + 1;
    elsif v_fila.clase = 'soporte' then v_de_soporte := v_de_soporte + 1;
    elsif v_fila.clase = 'planilla_pila' then v_planillas := v_planillas + 1;
    else v_otros := v_otros + 1;
    end if;
    if v_fila.clase = 'soporte' then
      v_fuentes := '{}';
      for v_soporte in select * from jsonb_array_elements(v_fila.soportes) loop
        v_fuentes := v_fuentes || public.buzon_crear_fuente(v_empresa, v_fila, v_soporte);
        v_soportes := v_soportes + 1;
      end loop;
      update public.buzon_mensajes set fuentes = v_fuentes where id = v_fila.id;
    elsif v_fila.clase = 'planilla_pila' then
      v_planilla := coalesce(v_item -> 'planilla', '{}'::jsonb);
      insert into public.buzon_planillas (mensaje_id, empresa_id, operador, tipo, numero, fecha, recibido_en)
      values (v_fila.id, v_empresa, left(coalesce(v_planilla ->> 'operador', ''), 120), coalesce(v_planilla ->> 'tipo', ''),
              nullif(v_planilla ->> 'numero', ''), nullif(v_planilla ->> 'fecha', '')::date, v_fila.recibido_en);
    end if;
  end loop;

  insert into public.buzon_lecturas (empresa_id, buzon, uidvalidity, ultimo_uid, leido_en, leido_por)
  values (v_empresa, coalesce(p_buzon, 'recepcion'), p_uidvalidity, p_ultimo_uid, now(), v_quien)
  on conflict (empresa_id, buzon) do update
    set ultimo_uid = case when buzon_lecturas.uidvalidity = excluded.uidvalidity then greatest(buzon_lecturas.ultimo_uid, excluded.ultimo_uid) else excluded.ultimo_uid end,
        uidvalidity = excluded.uidvalidity, leido_en = now(), leido_por = v_quien;

  insert into public.bitacora (empresa_id, quien, accion, entidad, detalle)
  values (v_empresa, v_quien, 'buzon.leer', 'buzon_mensajes', jsonb_build_object(
    'modulo', 'compras', 'origen', case when public.buzon_es_servicio() then 'sola' else 'a_mano' end,
    'nuevos', v_nuevos, 'repetidos', v_repetidos, 'facturas_electronicas', v_facturas, 'soportes', v_de_soporte, 'otros', v_otros, 'planillas', v_planillas));
  return jsonb_build_object('nuevos', v_nuevos, 'repetidos', v_repetidos, 'fuentes', v_soportes,
    'por_clase', jsonb_build_object('factura_electronica', v_facturas, 'soporte', v_de_soporte, 'otro', v_otros, 'planilla_pila', v_planillas));
end $$;
revoke all on function buzon_guardar(text, bigint, bigint, jsonb, uuid) from public, anon;
grant execute on function buzon_guardar(text, bigint, bigint, jsonb, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Anotar una lectura, también la que falló
-- ---------------------------------------------------------------------------------------------

create function buzon_anotar_lectura(p_buzon text, p_ok boolean, p_nuevos integer, p_por_clase jsonb, p_error text, p_empresa uuid default null) returns uuid
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.buzon_empresa_que_lee(p_empresa);
  v_servicio boolean := public.buzon_es_servicio();
  v_id uuid;
begin
  insert into public.buzon_registro (empresa_id, buzon, origen, leido_por, ok, nuevos, por_clase, error)
  values (v_empresa, coalesce(p_buzon, 'recepcion'), case when v_servicio then 'sola' else 'a_mano' end,
          case when v_servicio then null else (select auth.uid()) end, coalesce(p_ok, false), greatest(coalesce(p_nuevos, 0), 0),
          case when jsonb_typeof(p_por_clase) = 'object' then p_por_clase else '{}'::jsonb end,
          case when coalesce(p_ok, false) then '' else left(coalesce(nullif(p_error, ''), 'La lectura falló.'), 300) end)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function buzon_anotar_lectura(text, boolean, integer, jsonb, text, uuid) from public, anon;
grant execute on function buzon_anotar_lectura(text, boolean, integer, jsonb, text, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Reclasificar: la planilla no pasa a soporte (la de la migración 98, con ese rechazo)
-- ---------------------------------------------------------------------------------------------

create or replace function buzon_reclasificar(p_mensaje uuid, p_clase text) returns jsonb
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
  if v_fila.clase = 'planilla_pila' then
    raise exception 'El correo del operador de seguridad social no se reclasifica: no es un soporte de compra, y su planilla se carga en Nómina.' using errcode = 'CC014';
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

-- ---------------------------------------------------------------------------------------------
-- El cruce con World Office (el de la migración 104, con la llave de servicio)
-- ---------------------------------------------------------------------------------------------

drop function buzon_aplicar_cruce(jsonb, jsonb);
create function buzon_aplicar_cruce(p_faltan jsonb, p_llegaron jsonb, p_empresa uuid default null) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.buzon_empresa_que_lee(p_empresa);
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
revoke all on function buzon_aplicar_cruce(jsonb, jsonb, uuid) from public, anon;
grant execute on function buzon_aplicar_cruce(jsonb, jsonb, uuid) to authenticated, service_role;
