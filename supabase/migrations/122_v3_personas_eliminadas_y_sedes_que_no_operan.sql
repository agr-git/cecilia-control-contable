-- R24 · Modelo de la v3, parte 1: personas y sedes (tasks/r24-…md; D114 y D116 [S]).
--   1. Eliminar a una persona (D114): la fila se queda, con eliminada_en y eliminada_por, para que la bitácora conserve
--      el nombre; sale de toda lista y no tiene permisos. Eliminar exige quitar el acceso (activo = false), y no se
--      vuelve atrás. La última dueña no se elimina: la protege el disparador de la migración 105 (CC016), que corre al
--      quitarle el acceso. Borrar el usuario de Auth (que hoy borra el perfil en cascada) lo resuelve R27.
--   2. Dejar de operar una sede (D116; en pantalla «No opera desde el …»): cerrada_desde, una fecha en hora de Bogotá.
--      Desde ese día la sede no acepta documentos (CC022), como el periodo cerrado. Su historia se sigue viendo.
-- Código nuevo: CC022 (la sede no opera desde esa fecha).

alter table perfiles
  add column eliminada_en timestamptz,
  add column eliminada_por uuid references perfiles (id) on delete set null,
  add constraint perfiles_eliminada_sin_acceso check (eliminada_en is null or not activo);

-- Al eliminarla, sus permisos se borran: ni la base ni la pantalla los vuelven a ofrecer.
create function perfiles_al_eliminar() returns trigger
  language plpgsql security definer
  set search_path = ''
  as $$
begin
  if new.eliminada_en is not null and old.eliminada_en is null then
    delete from public.permisos where perfil_id = new.id;
  end if;
  if old.eliminada_en is not null and new.eliminada_en is distinct from old.eliminada_en then
    raise exception 'Una persona eliminada no se vuelve atrás: invítala otra vez.' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function perfiles_al_eliminar() from public, anon, authenticated;
create trigger perfiles_al_eliminar after update of eliminada_en on perfiles
  for each row execute function perfiles_al_eliminar();

-- La persona eliminada no tiene permisos aunque alguien le escribiera uno.
create or replace function tiene_permiso(modulo text, sede uuid, accion text) returns boolean
  language sql stable security definer
  set search_path = ''
  as $$
    select exists (
      select 1
      from public.permisos pe
      join public.perfiles pf on pf.id = pe.perfil_id
      where pe.perfil_id = (select public.quien_mira())
        and pf.activo and pf.eliminada_en is null
        and pe.empresa_id = pf.empresa_id
        and pe.modulo = tiene_permiso.modulo
        and pe.accion = tiene_permiso.accion
        and (pe.sede_id is null
          or pe.sede_id = tiene_permiso.sede
          or (tiene_permiso.sede is null and tiene_permiso.accion = 'ver'))
    )
  $$;

create or replace function trabaja_en(sede uuid) returns boolean
  language sql stable security definer
  set search_path = ''
  as $$
    select exists (
      select 1
      from public.permisos pe
      join public.perfiles pf on pf.id = pe.perfil_id
      where pe.perfil_id = (select public.quien_mira()) and pf.activo and pf.eliminada_en is null
        and (pe.sede_id is null or pe.sede_id = trabaja_en.sede)
    )
  $$;

-- La lista de la dueña, sin las eliminadas (la de la migración 105, con ese filtro).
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
    where p.empresa_id = public.mi_empresa() and p.eliminada_en is null and public.mi_rol() = 'dueno' and not public.en_vista()
    order by case p.rol when 'dueno' then 1 when 'contador' then 2 when 'auxiliar' then 3 else 4 end, p.nombre
  $$;

alter table sedes add column cerrada_desde date;

-- Puerta como la del periodo cerrado: una sede que no opera desde un día no acepta documentos con fecha desde ese día.
create function documentos_sede_que_opera() returns trigger
  language plpgsql
  set search_path = ''
  as $$
declare
  v_desde date;
begin
  select s.cerrada_desde into v_desde from public.sedes s where s.id = new.sede_id;
  if v_desde is not null and new.fecha >= v_desde then
    raise exception 'La sede no opera desde el %: no acepta documentos con fecha desde ese día.', to_char(v_desde, 'DD/MM/YYYY')
      using errcode = 'CC022';
  end if;
  return new;
end $$;
revoke all on function documentos_sede_que_opera() from public, anon, authenticated;
create trigger documentos_sede_que_opera before insert or update of fecha, sede_id on documentos
  for each row execute function documentos_sede_que_opera();
