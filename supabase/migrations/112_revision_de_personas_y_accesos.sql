-- R15 · Revisión de Personas y accesos:
--   1. A una dueña no se le crea un enlace de contraseña: con él, otra dueña entraría como ella. La dueña que olvida su
--      contraseña la recupera por soporte (DR-10). La invitación de una dueña nueva sí sigue.
--   2. Deshacer «Eliminar la invitación» no revive el enlace si después se creó otro para la misma persona: quedarían
--      dos enlaces vivos.

create or replace function enlace_crear(p_perfil uuid, p_tipo text, p_huella text) returns uuid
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
  if p_tipo = 'contrasena' and v_persona.rol = 'dueno' then
    raise exception 'La contraseña de una dueña se recupera por soporte, no con un enlace de otra dueña.' using errcode = '42501';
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

create or replace function enlace_restaurar(p_enlace uuid) returns void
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
    raise exception 'Solo la dueña elimina o devuelve una invitación.' using errcode = '42501';
  end if;
  select e.* into v_enlace from public.enlaces_de_acceso e where e.id = p_enlace and e.empresa_id = v_empresa for update;
  if not found or v_enlace.tipo <> 'invitacion' or v_enlace.eliminado_en is null then
    raise exception 'No se encontró esa invitación eliminada.' using errcode = '42501';
  end if;
  if v_enlace.eliminado_en < now() - interval '8 seconds' then
    raise exception 'Ya pasaron los segundos para deshacer. Para invitarla otra vez, devuélvele el acceso y copia un enlace nuevo.' using errcode = 'CC017';
  end if;
  if exists (select 1 from public.enlaces_de_acceso e where e.perfil_id = v_enlace.perfil_id and e.creado_en > v_enlace.creado_en and e.id <> v_enlace.id) then
    raise exception 'Ya copiaste un enlace nuevo para esta persona: usa ese.' using errcode = 'CC017';
  end if;
  update public.enlaces_de_acceso set eliminado_en = null where id = v_enlace.id;
  update public.perfiles set activo = true where id = v_enlace.perfil_id returning nombre into v_nombre;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_empresa, (select auth.uid()), 'enlace.restaurar', 'enlaces_de_acceso', v_enlace.id::text, jsonb_build_object('persona', v_nombre));
end $$;

