-- R11 · Traspasos y preguntas con destinatario (docs/diseno/rebuild/arquitectura-de-datos.md, sección 3):
--   N5 devolver y pasar entre personas, con motivo (S20, S21); N6 las preguntas con destinatario (S7, DR-18).
-- Un traspaso es una marca aparte: no cambia documentos.estado, así que no toca la puerta 5 ni el tope.
-- Códigos nuevos: CC019 (al traspaso le falta su motivo o su nota), CC020 (ya hay un traspaso abierto sobre eso).

create table traspasos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  sede_id uuid references sedes (id) on delete cascade,
  objeto text not null check (objeto in ('documento', 'soporte', 'recibo', 'novedad')),
  objeto_id uuid not null,
  tipo text not null check (tipo in ('devolver_a_la_sede', 'pasar_al_contador', 'devolver_a_la_auxiliar', 'devolver_nomina')),
  de_perfil uuid references perfiles (id) on delete set null,
  para_perfil uuid references perfiles (id) on delete set null, -- nula: va para el rol
  para_rol text not null check (para_rol in ('dueno', 'contador', 'auxiliar', 'colaborador')),
  -- La lista cerrada de nucleo/traspasos.ts (MOTIVOS_DE_DEVOLUCION).
  motivo text check (motivo in ('valor_ilegible', 'falta_proveedor', 'foto_ilegible', 'no_es_de_la_sede', 'cantidad_distinta', 'otro')),
  nota text not null default '' check (char_length(nota) <= 500),
  estado text not null default 'abierto' check (estado in ('abierto', 'resuelto', 'retirado')),
  creado_en timestamptz not null default now(),
  resuelto_por uuid references perfiles (id) on delete set null,
  resuelto_en timestamptz,
  resuelto_como text,
  constraint traspasos_devolver_con_motivo check (tipo <> 'devolver_a_la_sede' or motivo is not null),
  -- DR-19 [S]: pasar al contador, devolvérselo a la auxiliar y devolver una nómina piden una nota.
  constraint traspasos_con_nota check (tipo = 'devolver_a_la_sede' or char_length(trim(nota)) >= 3),
  constraint traspasos_resuelto_con_fecha check (estado = 'abierto' or resuelto_en is not null)
);
-- Un solo traspaso abierto por objeto.
create unique index traspasos_uno_abierto on traspasos (objeto, objeto_id) where estado = 'abierto';
create index traspasos_para on traspasos (empresa_id, para_rol, para_perfil, creado_en desc) where estado = 'abierto';
create index traspasos_de on traspasos (empresa_id, de_perfil, creado_en desc) where estado = 'abierto';
create index traspasos_por_objeto on traspasos (objeto_id, creado_en desc);

-- Quien puede ver el objeto, con su propia seguridad por fila (invoker): un documento de nómina solo lo ven quienes
-- tienen el permiso de nómina, un soporte de Circunvalar solo quien ve compras de Circunvalar.
create function puede_ver_objeto(p_objeto text, p_id uuid) returns boolean
  language plpgsql stable
  set search_path = ''
  as $$
begin
  case p_objeto
    when 'documento' then return public.puede_en_documento(p_id, 'ver');
    when 'soporte' then return exists (select 1 from public.soportes s where s.id = p_id);
    when 'recibo' then return exists (select 1 from public.recibos_bien r where r.id = p_id);
    else return false; -- las novedades (107) se agregan con su tabla
  end case;
end $$;
revoke all on function puede_ver_objeto(text, uuid) from public, anon;
grant execute on function puede_ver_objeto(text, uuid) to authenticated, service_role;

alter table traspasos enable row level security;
revoke all on table traspasos from anon, authenticated;
grant select on table traspasos to authenticated;
grant all on table traspasos to service_role;
create policy traspasos_leer on traspasos for select to authenticated
  using (empresa_id = (select mi_empresa()) and (
    de_perfil = (select quien_mira()) or para_perfil = (select quien_mira())
    or (para_perfil is null and para_rol = (select mi_rol()))
    or puede_ver_objeto(objeto, objeto_id)));
create policy sin_insertar_en_vista on traspasos as restrictive for insert to authenticated with check (not (select en_vista()));
create policy sin_cambiar_en_vista on traspasos as restrictive for update to authenticated using (not (select en_vista()));
create policy sin_borrar_en_vista on traspasos as restrictive for delete to authenticated using (not (select en_vista()));

-- ---------------------------------------------------------------------------------------------
-- Las funciones: cada una niega en vista y comprueba el rol. La bitácora dice de quién a quién y el motivo (no la
-- nota, que puede traer datos de la sede).
-- ---------------------------------------------------------------------------------------------

-- El objeto de un traspaso: su sede, su módulo y quién lo subió o lo confirmó.
create function traspaso_objeto(p_objeto text, p_id uuid, p_empresa uuid, out sede_id uuid, out modulo text, out autor uuid)
  language plpgsql stable security definer
  set search_path = ''
  as $$
begin
  case p_objeto
    when 'soporte' then
      select s.sede_id, 'compras', s.cargado_por into sede_id, modulo, autor from public.soportes s where s.id = p_id and s.empresa_id = p_empresa;
    when 'recibo' then
      select r.sede_id, 'compras', r.registrado_por into sede_id, modulo, autor from public.recibos_bien r where r.id = p_id and r.empresa_id = p_empresa;
    when 'documento' then
      select d.sede_id, d.modulo::text, coalesce(f.cargada_por, d.creado_por) into sede_id, modulo, autor
      from public.documentos d left join public.fuentes f on f.id = d.fuente_id where d.id = p_id and d.empresa_id = p_empresa;
    else
      null;
  end case;
  if modulo is null then
    raise exception 'No se encontró eso en tu empresa.' using errcode = '42501';
  end if;
end $$;
revoke all on function traspaso_objeto(text, uuid, uuid) from public, anon, authenticated;

create function traspaso_anotar(p_accion text, p_t public.traspasos) returns void
  language sql security definer
  set search_path = ''
  as $$
    insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
    select p_t.empresa_id, coalesce((select auth.uid()), p_t.de_perfil), p_accion, 'traspasos', p_t.id::text,
      jsonb_strip_nulls(jsonb_build_object(
        'de', (select p.nombre from public.perfiles p where p.id = p_t.de_perfil),
        'para', coalesce((select p.nombre from public.perfiles p where p.id = p_t.para_perfil), p_t.para_rol),
        'motivo', p_t.motivo, 'objeto', p_t.objeto, 'objeto_id', p_t.objeto_id::text,
        'sede', (select s.nombre from public.sedes s where s.id = p_t.sede_id),
        'como', case when p_accion = 'traspaso.resolver' then p_t.resuelto_como end))
  $$;
revoke all on function traspaso_anotar(text, public.traspasos) from public, anon, authenticated;

create function traspaso_exigir_sesion() returns uuid
  language plpgsql stable security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
begin
  if v_empresa is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  return v_empresa;
end $$;
revoke all on function traspaso_exigir_sesion() from public, anon, authenticated;

create function traspaso_insertar(p_t public.traspasos) returns public.traspasos
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v public.traspasos;
begin
  insert into public.traspasos (empresa_id, sede_id, objeto, objeto_id, tipo, de_perfil, para_perfil, para_rol, motivo, nota)
  values (p_t.empresa_id, p_t.sede_id, p_t.objeto, p_t.objeto_id, p_t.tipo, p_t.de_perfil, p_t.para_perfil, p_t.para_rol, p_t.motivo, coalesce(trim(p_t.nota), ''))
  returning * into v;
  return v;
exception
  when unique_violation then
    raise exception 'Eso ya está en manos de otra persona: espera a que lo resuelva o retíralo.' using errcode = 'CC020';
  when check_violation then
    raise exception '%', case when p_t.tipo = 'devolver_a_la_sede' then 'Devolver a la sede pide un motivo de la lista.' else 'Escribe una nota para quien lo recibe.' end using errcode = 'CC019';
end $$;
revoke all on function traspaso_insertar(public.traspasos) from public, anon, authenticated;

-- La auxiliar o el contador devuelven a la sede, a quien lo subió o lo confirmó (fase 3, P1 #3), con un motivo.
create function traspaso_devolver_a_la_sede(p_objeto text, p_id uuid, p_motivo text, p_nota text default '') returns uuid
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.traspaso_exigir_sesion();
  v_obj record;
  v_rol text;
  v_t public.traspasos;
begin
  if public.mi_rol() not in ('auxiliar', 'contador') then
    raise exception 'Devuelve a la sede la auxiliar contable o el contador.' using errcode = '42501';
  end if;
  if p_objeto not in ('documento', 'soporte', 'recibo') then
    raise exception 'Eso no se devuelve a la sede.' using errcode = '22023';
  end if;
  select * into v_obj from public.traspaso_objeto(p_objeto, p_id, v_empresa);
  if not public.tiene_permiso(v_obj.modulo, v_obj.sede_id, 'aprobar') then
    raise exception 'No revisas eso en esa sede.' using errcode = '42501';
  end if;
  select p.rol into v_rol from public.perfiles p where p.id = v_obj.autor and p.activo;
  if v_obj.autor is null or v_rol is null or v_rol <> 'colaborador' then
    raise exception 'No lo subió nadie de la sede: no hay a quién devolverlo.' using errcode = 'CC019';
  end if;
  v_t := public.traspaso_insertar(row(null, v_empresa, v_obj.sede_id, p_objeto, p_id, 'devolver_a_la_sede', (select auth.uid()), v_obj.autor, 'colaborador',
    p_motivo, coalesce(p_nota, ''), 'abierto', null, null, null, null)::public.traspasos);
  perform public.traspaso_anotar('traspaso.devolver_a_la_sede', v_t);
  return v_t.id;
end $$;

-- La auxiliar pasa al contador lo que no puede decidir, con una nota.
create function traspaso_pasar_al_contador(p_objeto text, p_id uuid, p_nota text) returns uuid
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.traspaso_exigir_sesion();
  v_obj record;
  v_t public.traspasos;
begin
  if public.mi_rol() <> 'auxiliar' then
    raise exception 'Pasa un caso al contador la auxiliar contable.' using errcode = '42501';
  end if;
  if p_objeto not in ('documento', 'soporte', 'recibo') then
    raise exception 'Eso no se pasa al contador.' using errcode = '22023';
  end if;
  select * into v_obj from public.traspaso_objeto(p_objeto, p_id, v_empresa);
  if not public.tiene_permiso(v_obj.modulo, v_obj.sede_id, 'ver') then
    raise exception 'No ves eso en esa sede.' using errcode = '42501';
  end if;
  v_t := public.traspaso_insertar(row(null, v_empresa, v_obj.sede_id, p_objeto, p_id, 'pasar_al_contador', (select auth.uid()), null, 'contador',
    null, coalesce(p_nota, ''), 'abierto', null, null, null, null)::public.traspasos);
  perform public.traspaso_anotar('traspaso.pasar_al_contador', v_t);
  return v_t.id;
end $$;

-- El contador marca resuelto lo que le pasaron o le devolvieron (cuando su decisión no cambia el objeto).
create function traspaso_resolver(p_traspaso uuid, p_como text default 'resuelto') returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.traspaso_exigir_sesion();
  v_t public.traspasos;
begin
  select t.* into v_t from public.traspasos t where t.id = p_traspaso and t.empresa_id = v_empresa and t.estado = 'abierto' for update;
  if not found then
    raise exception 'Ese caso ya no está abierto.' using errcode = 'CC020';
  end if;
  if not (v_t.para_perfil = (select auth.uid()) or (v_t.para_perfil is null and v_t.para_rol = public.mi_rol())) then
    raise exception 'Lo resuelve quien lo recibió.' using errcode = '42501';
  end if;
  update public.traspasos set estado = 'resuelto', resuelto_por = (select auth.uid()), resuelto_en = now(), resuelto_como = coalesce(nullif(trim(p_como), ''), 'resuelto')
    where id = v_t.id returning * into v_t;
  perform public.traspaso_anotar('traspaso.resolver', v_t);
end $$;

-- El contador le devuelve a la auxiliar lo que ella le pasó, con una nota.
create function traspaso_devolver_a_la_auxiliar(p_traspaso uuid, p_nota text) returns uuid
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.traspaso_exigir_sesion();
  v_t public.traspasos;
  v_nuevo public.traspasos;
begin
  if public.mi_rol() <> 'contador' then
    raise exception 'Devuelve un caso a la auxiliar contable el contador.' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_nota, ''))) < 3 then
    raise exception 'Escribe una nota para quien lo recibe.' using errcode = 'CC019';
  end if;
  select t.* into v_t from public.traspasos t
    where t.id = p_traspaso and t.empresa_id = v_empresa and t.estado = 'abierto' and t.tipo = 'pasar_al_contador' for update;
  if not found then
    raise exception 'Ese caso ya no está abierto.' using errcode = 'CC020';
  end if;
  update public.traspasos set estado = 'resuelto', resuelto_por = (select auth.uid()), resuelto_en = now(), resuelto_como = 'devuelto_a_la_auxiliar'
    where id = v_t.id;
  v_nuevo := public.traspaso_insertar(row(null, v_empresa, v_t.sede_id, v_t.objeto, v_t.objeto_id, 'devolver_a_la_auxiliar', (select auth.uid()), v_t.de_perfil, 'auxiliar',
    null, p_nota, 'abierto', null, null, null, null)::public.traspasos);
  perform public.traspaso_anotar('traspaso.devolver_a_la_auxiliar', v_nuevo);
  return v_nuevo.id;
end $$;

-- Quien lo hizo lo retira mientras siga abierto.
create function traspaso_retirar(p_traspaso uuid) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.traspaso_exigir_sesion();
  v_t public.traspasos;
begin
  update public.traspasos t set estado = 'retirado', resuelto_por = (select auth.uid()), resuelto_en = now(), resuelto_como = 'retirado'
    where t.id = p_traspaso and t.empresa_id = v_empresa and t.estado = 'abierto' and t.de_perfil = (select auth.uid())
    returning * into v_t;
  if not found then
    raise exception 'Solo quien lo hizo lo retira, mientras siga abierto.' using errcode = 'CC020';
  end if;
  perform public.traspaso_anotar('traspaso.retirar', v_t);
end $$;

revoke all on function traspaso_devolver_a_la_sede(text, uuid, text, text), traspaso_pasar_al_contador(text, uuid, text), traspaso_resolver(uuid, text),
  traspaso_devolver_a_la_auxiliar(uuid, text), traspaso_retirar(uuid) from public, anon;
grant execute on function traspaso_devolver_a_la_sede(text, uuid, text, text), traspaso_pasar_al_contador(text, uuid, text), traspaso_resolver(uuid, text),
  traspaso_devolver_a_la_auxiliar(uuid, text), traspaso_retirar(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Se resuelven solos cuando quien lo recibió actúa
-- ---------------------------------------------------------------------------------------------

create function traspasos_resolver_objeto(p_objeto text, p_id uuid, p_como text) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_t public.traspasos;
begin
  for v_t in
    update public.traspasos t set estado = 'resuelto', resuelto_por = (select auth.uid()), resuelto_en = now(), resuelto_como = p_como
    where t.objeto = p_objeto and t.objeto_id = p_id and t.estado = 'abierto'
    returning t.*
  loop
    perform public.traspaso_anotar('traspaso.resolver', v_t);
  end loop;
end $$;
revoke all on function traspasos_resolver_objeto(text, uuid, text) from public, anon, authenticated;

create function traspasos_al_cambiar() returns trigger
  language plpgsql security definer
  set search_path = ''
  as $$
begin
  if tg_table_name = 'soportes' then
    if new.estado is distinct from old.estado then
      perform public.traspasos_resolver_objeto('soporte', new.id, case when old.estado = 'por_completar' then 'completado' else 'decidido' end);
    end if;
  elsif tg_table_name = 'recibos_bien' then
    if new.reemplazado_por is not null and old.reemplazado_por is null then
      perform public.traspasos_resolver_objeto('recibo', new.id, 'confirmado_otra_vez');
    elsif new.deshecho_en is not null and old.deshecho_en is null then
      perform public.traspasos_resolver_objeto('recibo', new.id, 'deshecho');
    end if;
  elsif tg_table_name = 'documentos' then
    if old.estado = 'en_revision' and new.estado <> 'en_revision' then
      perform public.traspasos_resolver_objeto('documento', new.id, new.estado);
    elsif new.validado_en is not null and old.validado_en is null then
      perform public.traspasos_resolver_objeto('documento', new.id, 'validado');
    end if;
  end if;
  return new;
end $$;
revoke all on function traspasos_al_cambiar() from public, anon, authenticated;

create trigger soportes_resuelven_traspasos after update of estado on soportes
  for each row execute function traspasos_al_cambiar();
create trigger recibos_resuelven_traspasos after update of reemplazado_por, deshecho_en on recibos_bien
  for each row execute function traspasos_al_cambiar();
create trigger documentos_resuelven_traspasos after update of estado, validado_en on documentos
  for each row execute function traspasos_al_cambiar();

-- ---------------------------------------------------------------------------------------------
-- Completar lo devuelto: quien recibió la devolución completa su soporte (la colaboradora no aprueba compras)
-- ---------------------------------------------------------------------------------------------

create or replace function soporte_completar(p_soporte uuid, p_sede uuid, p_datos jsonb, p_origenes jsonb, p_validacion jsonb) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.soporte_exigir_sesion();
  v_fila public.soportes;
  v_col record;
  v_sede uuid;
  v_devuelto boolean;
begin
  select s.* into v_fila from public.soportes s where s.id = p_soporte and s.empresa_id = v_empresa for update;
  if not found then
    raise exception 'No se encontró ese soporte.' using errcode = '42501';
  end if;
  v_sede := coalesce(p_sede, v_fila.sede_id);
  -- R11 (N5): a quien se lo devolvieron lo completa, en su sede.
  v_devuelto := v_sede is not distinct from v_fila.sede_id and exists (
    select 1 from public.traspasos t where t.objeto = 'soporte' and t.objeto_id = v_fila.id and t.estado = 'abierto'
      and t.tipo = 'devolver_a_la_sede' and t.para_perfil = (select auth.uid()));
  if v_sede is null or not (v_devuelto or public.tiene_permiso('compras', v_sede, 'aprobar')) then
    raise exception 'Completa los soportes quien revisa las compras de esa sede.' using errcode = '42501';
  end if;
  if v_fila.estado not in ('por_completar', 'por_decidir', 'es_factura') then
    raise exception 'Ese soporte ya tiene tratamiento: sus datos no cambian.' using errcode = 'CC014';
  end if;
  select * into v_col from public.soporte_columnas(coalesce(p_datos, '{}'::jsonb));
  update public.soportes set
    sede_id = v_sede, datos = coalesce(p_datos, '{}'::jsonb), origenes = coalesce(p_origenes, '{}'::jsonb), validacion = coalesce(p_validacion, '{}'::jsonb),
    proveedor = v_col.proveedor, fecha = v_col.fecha, valor_centavos = v_col.valor, periodo = v_col.periodo,
    estado = public.soporte_estado_por_datos(coalesce(p_datos, '{}'::jsonb), coalesce(p_validacion, '{}'::jsonb), v_sede), actualizado_en = now()
  where id = v_fila.id returning * into v_fila;
  -- Completado y todavía «por completar» (le falta algo): el traspaso no se resuelve solo; se resuelve aquí.
  if v_devuelto then
    perform public.traspasos_resolver_objeto('soporte', v_fila.id, 'completado');
  end if;
  perform public.soporte_anotar('soporte.completar', v_fila);
  return jsonb_build_object('id', v_fila.id, 'estado', v_fila.estado);
end $$;

-- ---------------------------------------------------------------------------------------------
-- N6 · Preguntas con destinatario
-- ---------------------------------------------------------------------------------------------

alter table comentarios add column para uuid references perfiles (id) on delete set null;
create index comentarios_para on comentarios (empresa_id, para, creado_en desc) where para is not null;
-- comentarios_por_documento (documento_id, creado_en) ya existe desde la migración 70.

-- ¿Puede esa persona ver ese documento? Con sus permisos, no con los de quien pregunta.
create function perfil_puede_ver_documento(p_perfil uuid, p_documento uuid) returns boolean
  language sql stable security definer
  set search_path = ''
  as $$
    select exists (
      select 1 from public.documentos d
      join public.perfiles pf on pf.id = p_perfil and pf.empresa_id = d.empresa_id and pf.activo
      join public.permisos pe on pe.perfil_id = pf.id and pe.modulo = d.modulo and pe.accion = 'ver' and (pe.sede_id is null or pe.sede_id = d.sede_id)
      where d.id = p_documento and d.empresa_id = public.mi_empresa())
  $$;
revoke all on function perfil_puede_ver_documento(uuid, uuid) from public, anon;
grant execute on function perfil_puede_ver_documento(uuid, uuid) to authenticated, service_role;

drop policy comentarios_escribir on comentarios;
create policy comentarios_escribir on comentarios for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and puede_en_documento(documento_id, 'ver') and autor = (select auth.uid())
    and (para is null or perfil_puede_ver_documento(para, documento_id)));
