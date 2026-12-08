-- R27 · Eliminar a una persona (D106 A; D114 [S]; tasks/r27-…md).
--   1. La fila de la persona sobrevive a su usuario de Auth: la llave `perfiles.id → auth.users` borraba el perfil en
--      cascada, y la bitácora perdía el nombre. Se quita la llave. El perfil sigue naciendo con el id de la cuenta que
--      crea la aplicación (lib/personas.ts, invitarPersona) [S].
--   2. Eliminar va en dos tiempos, porque después de borrar el usuario de Auth no hay vuelta (Martina, D114):
--      a) `persona_eliminar` (la dueña): le quita el acceso ya y anota el pedido. La persona sale de la lista.
--      b) Durante la ventana de deshacer (5 s a la vista, 8 en la base, nucleo/deshacer.ts), `persona_eliminar_deshacer`
--         la deja como estaba.
--      c) Pasada la ventana, la aplicación borra el usuario de Auth y `persona_eliminar_completar` (llave de servicio)
--         fija `eliminada_en`: sus permisos se borran (migración 122) y no se vuelve atrás.
--   3. La última dueña no se elimina: quitarle el acceso ya lo niega la base (CC016, migración 105).
--   4. El correo de una eliminada se puede invitar otra vez: no hay llave única sobre el correo, y la aplicación ya no
--      cuenta a las eliminadas como «correo repetido».
-- Código nuevo: CC024 (eliminar: la persona ya se eliminó, la ventana pasó o es quien elimina).

do $$
declare
  v_nombre text;
begin
  select c.conname into v_nombre
  from pg_constraint c
  where c.conrelid = 'public.perfiles'::regclass and c.contype = 'f' and c.confrelid = 'auth.users'::regclass;
  if v_nombre is not null then
    execute format('alter table public.perfiles drop constraint %I', v_nombre);
  end if;
end $$;

alter table perfiles
  add column eliminar_pedido_en timestamptz,
  add column eliminar_pedido_por uuid references perfiles (id) on delete set null,
  add column activo_antes_de_eliminar boolean,
  add constraint perfiles_pedido_sin_acceso check (eliminar_pedido_en is null or not activo);

create index perfiles_eliminar_pendiente on perfiles (empresa_id, eliminar_pedido_en)
  where eliminar_pedido_en is not null and eliminada_en is null;

-- a) Pedir la eliminación. Devuelve hasta cuándo se puede deshacer (hora de la base).
create function persona_eliminar(p_perfil uuid) returns timestamptz
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_quien uuid := public.quien_mira();
  v_persona public.perfiles;
begin
  if v_empresa is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  if public.mi_rol() <> 'dueno' then
    raise exception 'Solo la dueña elimina a una persona.' using errcode = '42501';
  end if;
  select p.* into v_persona from public.perfiles p where p.id = p_perfil and p.empresa_id = v_empresa for update;
  if not found then
    raise exception 'No se encontró a esa persona.' using errcode = '42501';
  end if;
  if v_persona.id = v_quien then
    raise exception 'No puedes eliminarte a ti misma: pídeselo a otra dueña.' using errcode = 'CC024';
  end if;
  if v_persona.eliminada_en is not null or v_persona.eliminar_pedido_en is not null then
    raise exception 'Esta persona ya se eliminó.' using errcode = 'CC024';
  end if;
  -- Quitarle el acceso primero: si es la última dueña, aquí lo niega CC016.
  update public.perfiles
    set activo = false, activo_antes_de_eliminar = v_persona.activo, eliminar_pedido_en = now(), eliminar_pedido_por = v_quien
    where id = v_persona.id;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_empresa, (select auth.uid()), 'persona.eliminar', 'perfiles', v_persona.id::text,
    jsonb_build_object('usuario', v_persona.nombre, 'rol', v_persona.rol));
  return now() + interval '8 seconds';
end $$;
revoke all on function persona_eliminar(uuid) from public, anon;
grant execute on function persona_eliminar(uuid) to authenticated;

-- b) Deshacer, dentro de la ventana: vuelve el acceso que tenía.
create function persona_eliminar_deshacer(p_perfil uuid) returns text
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_persona public.perfiles;
begin
  if v_empresa is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  if public.mi_rol() <> 'dueno' then
    raise exception 'Solo la dueña elimina a una persona.' using errcode = '42501';
  end if;
  select p.* into v_persona from public.perfiles p where p.id = p_perfil and p.empresa_id = v_empresa for update;
  if not found or v_persona.eliminar_pedido_en is null then
    raise exception 'No se encontró a esa persona eliminada.' using errcode = '42501';
  end if;
  if v_persona.eliminada_en is not null or v_persona.eliminar_pedido_en < now() - interval '8 seconds' then
    raise exception 'Ya pasaron los segundos para deshacer. Si vuelve, invítala otra vez con el mismo correo.' using errcode = 'CC024';
  end if;
  update public.perfiles
    set activo = coalesce(v_persona.activo_antes_de_eliminar, false), activo_antes_de_eliminar = null,
        eliminar_pedido_en = null, eliminar_pedido_por = null
    where id = v_persona.id;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_empresa, (select auth.uid()), 'persona.eliminar_deshacer', 'perfiles', v_persona.id::text,
    jsonb_build_object('usuario', v_persona.nombre));
  return v_persona.nombre;
end $$;
revoke all on function persona_eliminar_deshacer(uuid) from public, anon;
grant execute on function persona_eliminar_deshacer(uuid) to authenticated;

-- c) Completar, pasada la ventana. Solo la llave de servicio: va junto con borrar el usuario de Auth.
create function persona_eliminar_completar(p_perfil uuid) returns boolean
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_persona public.perfiles;
begin
  select p.* into v_persona from public.perfiles p where p.id = p_perfil for update;
  if not found or v_persona.eliminar_pedido_en is null or v_persona.eliminada_en is not null then
    return false;
  end if;
  if v_persona.eliminar_pedido_en > now() - interval '8 seconds' then
    return false; -- todavía se puede deshacer
  end if;
  update public.perfiles set eliminada_en = now(), eliminada_por = v_persona.eliminar_pedido_por where id = v_persona.id;
  return true;
end $$;
revoke all on function persona_eliminar_completar(uuid) from public, anon, authenticated;
grant execute on function persona_eliminar_completar(uuid) to service_role;

-- La lista de la dueña, sin las eliminadas ni las que están por eliminarse (la de la migración 122, con ese filtro).
create or replace function personas_de_la_empresa(p_ahora timestamptz default null)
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
    where p.empresa_id = public.mi_empresa() and p.eliminada_en is null and p.eliminar_pedido_en is null
      and public.mi_rol() = 'dueno' and not public.en_vista()
    order by case p.rol when 'dueno' then 1 when 'contador' then 2 when 'auxiliar' then 3 else 4 end, p.nombre
  $$;
