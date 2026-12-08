-- Diseño, fase 3 · La ventana para retirar una carga, de 6 a 8 s (decisión 0004, «Ajuste tras la crítica»).
-- En el teléfono, la redirección y la carga de la página se comían uno o dos de los 6 s: la persona veía menos
-- de 5. La pantalla sigue contando 5 desde que aparece el botón; la base da 3 de margen.

create or replace function ciclo_retirar_fuente(p_fuente uuid) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_fuente public.fuentes;
begin
  if (select auth.uid()) is null or public.mi_empresa() is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  select f.* into v_fuente from public.fuentes f where f.id = p_fuente and f.empresa_id = public.mi_empresa() for update;
  if not found or v_fuente.cargada_por is distinct from (select auth.uid()) then
    raise exception 'Solo quien cargó el archivo puede retirarlo.' using errcode = '42501';
  end if;
  if v_fuente.estado <> 'pendiente' then
    raise exception 'Ya se procesó: el archivo no se retira. Si tenía un error, avísale al contador.' using errcode = 'CC011';
  end if;
  if v_fuente.cargada_en > now() or v_fuente.cargada_en < now() - interval '8 seconds' then
    raise exception 'Pasaron los 5 segundos: el archivo ya no se retira. Si era otro, avísale al contador.' using errcode = 'CC011';
  end if;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_fuente.empresa_id, (select auth.uid()), 'fuente.retirar', 'fuentes', v_fuente.id::text,
          jsonb_build_object('modulo', v_fuente.modulo, 'archivo', v_fuente.nombre,
                             'sede', (select s.nombre from public.sedes s where s.id = v_fuente.sede_id)));
  delete from public.fuentes where id = v_fuente.id;
end $$;
