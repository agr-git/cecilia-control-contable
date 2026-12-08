-- R15 · «Eliminar la invitación» con deshacer (DR-08; maqueta «Personas y accesos», estado deshacer).
-- enlace_eliminar (105) marca el enlace como eliminado y deja a la persona sin acceso. Deshacer, dentro de la ventana de
-- «Deshacer» (5 s en pantalla y 3 de margen en la base: nucleo/deshacer.ts, decisión 0004), lo deja como estaba: el
-- mismo enlace vuelve a servir (la persona no necesita uno nuevo) y la persona vuelve a estar activa. Después, no:
-- para volver a invitarla, «Devolver el acceso» y «Copiar un enlace nuevo».
-- No vuelve a servir un enlace vencido, usado o reemplazado mientras tanto: esas reglas siguen en enlace_usar.

create function enlace_restaurar(p_enlace uuid) returns void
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
  update public.enlaces_de_acceso set eliminado_en = null where id = v_enlace.id;
  update public.perfiles set activo = true where id = v_enlace.perfil_id returning nombre into v_nombre;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_empresa, (select auth.uid()), 'enlace.restaurar', 'enlaces_de_acceso', v_enlace.id::text, jsonb_build_object('persona', v_nombre));
end $$;

revoke all on function enlace_restaurar(uuid) from public, anon;
grant execute on function enlace_restaurar(uuid) to authenticated, service_role;
