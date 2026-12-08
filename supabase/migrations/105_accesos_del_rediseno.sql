-- R11 · Accesos del rediseño (docs/diseno/rebuild/arquitectura-de-datos.md, sección 3):
--   N1 la última dueña protegida (S5); N2 la invitación y el enlace para entrar, con su estado (S1 a S3);
--   N3 el último ingreso (S4); N4 el bloqueo por intentos (S9).
-- Códigos nuevos: CC016 (la única dueña), CC017 (la invitación ya se usó), CC018 (el enlace no sirve).

-- ---------------------------------------------------------------------------------------------
-- N1 · La última dueña activa no se quita el acceso, ni se cambia el rol, ni se borra
-- ---------------------------------------------------------------------------------------------

-- Corre para todos, también la llave de servicio. Solo se salta dentro de un borrado en cascada (la siembra borra la
-- empresa sembrada, o una cuenta de Auth): ahí pg_trigger_depth() es mayor que 1.
create function perfiles_ultima_duena() returns trigger
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_otras integer;
begin
  if pg_trigger_depth() > 1 then return coalesce(new, old); end if;
  if old.rol <> 'dueno' or not old.activo then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and new.rol = 'dueno' and new.activo then return new; end if;
  -- Dos dueñas que se quitan el acceso a la vez: la segunda espera a la primera y ya no la cuenta.
  perform 1 from public.perfiles p where p.empresa_id = old.empresa_id and p.rol = 'dueno' and p.activo for update;
  select count(*) into v_otras from public.perfiles p
    where p.empresa_id = old.empresa_id and p.rol = 'dueno' and p.activo and p.id <> old.id;
  if v_otras = 0 then
    raise exception 'Eres la única dueña. Para quitarte el acceso, primero nombra a otra persona como dueña.' using errcode = 'CC016';
  end if;
  return coalesce(new, old);
end $$;
revoke all on function perfiles_ultima_duena() from public, anon, authenticated;

create trigger perfiles_ultima_duena before update of rol, activo or delete on perfiles
  for each row execute function perfiles_ultima_duena();

-- ---------------------------------------------------------------------------------------------
-- N2 · El enlace para entrar: lo genera la plataforma y la base guarda solo su huella
-- ---------------------------------------------------------------------------------------------

create table enlaces_de_acceso (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  perfil_id uuid not null references perfiles (id) on delete cascade,
  tipo text not null check (tipo in ('invitacion', 'contrasena')),
  huella text not null unique check (huella ~ '^[0-9a-f]{64}$'), -- SHA-256 del enlace; el enlace no se guarda
  creado_por uuid references perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  vence_en timestamptz not null,
  usado_en timestamptz,
  eliminado_en timestamptz,
  reemplazado_por uuid references enlaces_de_acceso (id) on delete set null,
  aviso_datos_version text,
  aviso_datos_aceptado_en timestamptz,
  -- DR-10: vence en 24 horas o menos.
  constraint enlaces_vigencia check (vence_en > creado_en and vence_en <= creado_en + interval '24 hours'),
  constraint enlaces_aviso_al_usar check (aviso_datos_aceptado_en is null or usado_en is not null)
);
create index enlaces_sin_usar on enlaces_de_acceso (empresa_id, vence_en) where usado_en is null and eliminado_en is null;
create index enlaces_por_perfil on enlaces_de_acceso (perfil_id, creado_en desc);

alter table enlaces_de_acceso enable row level security;
revoke all on table enlaces_de_acceso from anon, authenticated;
grant all on table enlaces_de_acceso to service_role;
-- La huella no sale por la API: se lee columna por columna, sin ella.
grant select (id, empresa_id, perfil_id, tipo, creado_por, creado_en, vence_en, usado_en, eliminado_en, reemplazado_por, aviso_datos_version, aviso_datos_aceptado_en)
  on table enlaces_de_acceso to authenticated;
create policy enlaces_leer on enlaces_de_acceso for select to authenticated
  using (empresa_id = (select mi_empresa()) and (select mi_rol()) = 'dueno');
create policy sin_insertar_en_vista on enlaces_de_acceso as restrictive for insert to authenticated with check (not (select en_vista()));
create policy sin_cambiar_en_vista on enlaces_de_acceso as restrictive for update to authenticated using (not (select en_vista()));
create policy sin_borrar_en_vista on enlaces_de_acceso as restrictive for delete to authenticated using (not (select en_vista()));

-- La dueña copia un enlace para una persona de su empresa. El enlace vivo anterior de la persona deja de servir.
create function enlace_crear(p_perfil uuid, p_tipo text, p_huella text) returns uuid
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_persona public.perfiles;
  v_id uuid;
begin
  if v_empresa is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  if public.mi_rol() <> 'dueno' then
    raise exception 'Solo la dueña invita y copia enlaces para entrar.' using errcode = '42501';
  end if;
  if p_tipo not in ('invitacion', 'contrasena') or coalesce(p_huella, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'El enlace no tiene la forma esperada.' using errcode = '22023';
  end if;
  select p.* into v_persona from public.perfiles p where p.id = p_perfil and p.empresa_id = v_empresa;
  if not found then
    raise exception 'Esa persona no es de tu empresa.' using errcode = '42501';
  end if;

  insert into public.enlaces_de_acceso (empresa_id, perfil_id, tipo, huella, creado_por, vence_en)
  values (v_empresa, p_perfil, p_tipo, p_huella, (select auth.uid()), now() + interval '24 hours')
  returning id into v_id;
  update public.enlaces_de_acceso e set reemplazado_por = v_id
    where e.perfil_id = p_perfil and e.id <> v_id and e.usado_en is null and e.eliminado_en is null and e.reemplazado_por is null;

  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_empresa, (select auth.uid()), 'enlace.crear', 'enlaces_de_acceso', v_id::text, jsonb_build_object('tipo', p_tipo, 'persona', v_persona.nombre));
  return v_id;
end $$;

-- «Eliminar la invitación»: solo si nadie la usó. La persona queda sin acceso.
create function enlace_eliminar(p_enlace uuid) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_enlace public.enlaces_de_acceso;
  v_nombre text;
begin
  if v_empresa is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  if public.mi_rol() <> 'dueno' then
    raise exception 'Solo la dueña elimina una invitación.' using errcode = '42501';
  end if;
  select e.* into v_enlace from public.enlaces_de_acceso e where e.id = p_enlace and e.empresa_id = v_empresa for update;
  if not found or v_enlace.tipo <> 'invitacion' then
    raise exception 'No se encontró esa invitación.' using errcode = '42501';
  end if;
  if v_enlace.usado_en is not null then
    raise exception 'Esta invitación ya se usó: para quitarle el acceso, usa «Quitar el acceso».' using errcode = 'CC017';
  end if;
  if v_enlace.eliminado_en is not null then
    raise exception 'Esta invitación ya se eliminó.' using errcode = 'CC017';
  end if;
  update public.enlaces_de_acceso set eliminado_en = now() where id = v_enlace.id;
  update public.perfiles set activo = false where id = v_enlace.perfil_id returning nombre into v_nombre;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_empresa, (select auth.uid()), 'enlace.eliminar', 'enlaces_de_acceso', v_enlace.id::text, jsonb_build_object('persona', v_nombre));
end $$;

-- Lo llama el servidor con la llave de servicio, con la huella del enlace que abrió la persona. Sirve una vez.
-- La invitación pide además aceptar «Cómo usamos tus datos» (DR-13): queda la versión aceptada.
create function enlace_usar(p_huella text, p_aviso_version text default null)
  returns table (perfil_id uuid, empresa_id uuid, tipo text)
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_enlace public.enlaces_de_acceso;
begin
  select e.* into v_enlace from public.enlaces_de_acceso e where e.huella = p_huella for update;
  if not found then
    raise exception 'Este enlace no sirve. Pide a la dueña uno nuevo.' using errcode = 'CC018';
  end if;
  if v_enlace.usado_en is not null then
    raise exception 'Este enlace ya se usó. Pide a la dueña uno nuevo.' using errcode = 'CC018';
  end if;
  if v_enlace.eliminado_en is not null or v_enlace.reemplazado_por is not null then
    raise exception 'Este enlace ya no sirve: la dueña copió uno nuevo o eliminó la invitación.' using errcode = 'CC018';
  end if;
  if v_enlace.vence_en <= now() then
    raise exception 'Este enlace venció. Pide a la dueña uno nuevo.' using errcode = 'CC018';
  end if;
  if v_enlace.tipo = 'invitacion' and length(trim(coalesce(p_aviso_version, ''))) = 0 then
    raise exception 'Para entrar, acepta «Cómo usamos tus datos».' using errcode = 'CC018';
  end if;
  update public.enlaces_de_acceso e set usado_en = now(),
    aviso_datos_version = case when v_enlace.tipo = 'invitacion' then trim(p_aviso_version) else e.aviso_datos_version end,
    aviso_datos_aceptado_en = case when v_enlace.tipo = 'invitacion' then now() else e.aviso_datos_aceptado_en end
  where e.id = v_enlace.id;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_enlace.empresa_id, v_enlace.perfil_id, 'enlace.usar', 'enlaces_de_acceso', v_enlace.id::text, jsonb_build_object('tipo', v_enlace.tipo));
  return query select v_enlace.perfil_id, v_enlace.empresa_id, v_enlace.tipo;
end $$;

-- La lista de «Personas y accesos», con el estado de cada persona (nucleo/enlaces.ts dice lo mismo en palabras).
-- Solo para la dueña, fuera de la vista: a cualquier otro, cero filas. p_ahora: el instante con que se mide el
-- vencimiento (el demo lo fija con FECHA_DEMO); sin él, ahora.
create function personas_de_la_empresa(p_ahora timestamptz default null)
  returns table (perfil_id uuid, nombre text, correo text, rol text, sede_id uuid, activo boolean, estado text, vence_en timestamptz)
  language sql stable security definer
  set search_path = ''
  as $$
    with ultima as (
      select distinct on (e.perfil_id) e.perfil_id, e.usado_en, e.vence_en
      from public.enlaces_de_acceso e
      where e.empresa_id = public.mi_empresa() and e.tipo = 'invitacion' and e.reemplazado_por is null and e.eliminado_en is null
      order by e.perfil_id, e.creado_en desc
    )
    select p.id, p.nombre, p.correo, p.rol, p.sede_id, p.activo,
      case
        when p.activo and u.perfil_id is not null and u.usado_en is null and u.vence_en > coalesce(p_ahora, now()) then 'Invitación pendiente'
        when p.activo and u.perfil_id is not null and u.usado_en is null then 'Invitación vencida'
        when p.activo then 'Activo'
        else 'Sin acceso'
      end,
      case when p.activo and u.usado_en is null then u.vence_en end
    from public.perfiles p left join ultima u on u.perfil_id = p.id
    where p.empresa_id = public.mi_empresa() and public.mi_rol() = 'dueno' and not public.en_vista()
    order by case p.rol when 'dueno' then 1 when 'contador' then 2 when 'auxiliar' then 3 else 4 end, p.nombre
  $$;

revoke all on function enlace_crear(uuid, text, text), enlace_eliminar(uuid), enlace_usar(text, text), personas_de_la_empresa(timestamptz) from public, anon;
grant execute on function enlace_crear(uuid, text, text), enlace_eliminar(uuid), personas_de_la_empresa(timestamptz) to authenticated, service_role;
grant execute on function enlace_usar(text, text) to service_role;

-- ---------------------------------------------------------------------------------------------
-- N3 · El último ingreso, como fecha sin hora (D85)
-- ---------------------------------------------------------------------------------------------

-- La «función documentada» sobre auth que permite CLAUDE.md: solo lee una columna. Solo la dueña, fuera de la vista.
create function ultimos_ingresos() returns table (perfil_id uuid, fecha date)
  language sql stable security definer
  set search_path = ''
  as $$
    select p.id, (u.last_sign_in_at at time zone 'America/Bogota')::date
    from public.perfiles p join auth.users u on u.id = p.id
    where p.empresa_id = public.mi_empresa() and public.mi_rol() = 'dueno' and not public.en_vista()
    order by p.nombre
  $$;
revoke all on function ultimos_ingresos() from public, anon;
grant execute on function ultimos_ingresos() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- N4 · El bloqueo por intentos: lo lee y lo escribe solo el servidor
-- ---------------------------------------------------------------------------------------------

create table intentos_de_ingreso (
  id uuid primary key default gen_random_uuid(),
  cuenta text not null check (cuenta ~ '^[0-9a-f]{64}$'), -- SHA-256 del correo en minúsculas y sin espacios
  exito boolean not null,
  creado_en timestamptz not null default now()
);
create index intentos_por_cuenta on intentos_de_ingreso (cuenta, creado_en desc);
alter table intentos_de_ingreso enable row level security;
revoke all on table intentos_de_ingreso from anon, authenticated;
grant all on table intentos_de_ingreso to service_role;
-- Sin políticas: anon y authenticated no la leen ni la escriben.

-- Anota un intento y borra los de más de 30 días. Devuelve los intentos de la cuenta en los últimos 30 minutos, que
-- el servidor pasa a nucleo/ingreso.ts (bloqueadoHasta).
create function ingreso_anotar(p_cuenta text, p_exito boolean) returns table (exito boolean, creado_en timestamptz)
  language plpgsql security definer
  set search_path = ''
  as $$
begin
  delete from public.intentos_de_ingreso i where i.creado_en < now() - interval '30 days';
  insert into public.intentos_de_ingreso (cuenta, exito) values (p_cuenta, p_exito);
  return query select i.exito, i.creado_en from public.intentos_de_ingreso i
    where i.cuenta = p_cuenta and i.creado_en >= now() - interval '30 minutes' order by i.creado_en;
end $$;
revoke all on function ingreso_anotar(text, boolean) from public, anon, authenticated;
grant execute on function ingreso_anotar(text, boolean) to service_role;
