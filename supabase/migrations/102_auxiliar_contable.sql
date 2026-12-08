-- R7 · Auxiliar contable (decisión 0005, h). Rol nuevo `auxiliar`: dueño de la bandeja diaria. Asigna, corrige y
-- aprueba compras, soportes, ventas y caja, egresos, conciliación, inventarios e impuestos, en todas las sedes. No
-- cierra el mes ni reabre, no valida la nómina y no propone ni activa qué se aprueba solo. Sin nómina por omisión.
--
-- Revisión de cada `mi_rol() in (…)` de las migraciones anteriores, y lo que se decidió para el auxiliar:
--   20 sedes_abrir, sedes_cambiar, perfiles_crear/cambiar, permisos_*: solo la dueña. Sin cambio: el auxiliar no.
--   20/80 perfiles_leer: la dueña y el contador leen todos; cada quien el suyo. Sin cambio: el auxiliar, solo el suyo.
--      Para que la bitácora diga quién hizo qué, `nombres_de_la_empresa()` da solo id y nombre (ni correo ni rol).
--   20/80 permisos_leer: cada quien los suyos; la dueña todos. Sin cambio.
--   20 catalogo_crear/cambiar: la dueña y el contador. Sin cambio: el auxiliar asigna del catálogo, no lo cambia.
--   20 parametros_agregar: la dueña y el contador. Sin cambio: el auxiliar los ve (parametros_leer), no los agrega.
--   20 politicas_proponer: pedía «aprobar en todas las sedes», que el auxiliar tiene. Ahora pide además ser la dueña
--      o el contador, y un disparador lo dice en palabras. politicas_leer sigue igual: las ve.
--   20 politicas_activar: solo la dueña. Sin cambio.
--   20 bitacora_leer: la dueña y el contador. Ahora también el auxiliar. Nadie la edita (B1, sin cambio).
--   20/30 periodos y ciclo_cerrar_periodo, 90 ciclo_reabrir_periodo: piden «cerrar», que la plantilla del auxiliar
--      no trae. Además un disparador lo niega por rol, aunque alguien le diera ese permiso.
--   60 ciclo_validar: pedía «aprobar» en nómina. Además un disparador niega por rol que el auxiliar valide.
--   70/100 sede nueva y origen de ventas: solo la dueña. Sin cambio.
--   80 quien_mira: la dueña puede ver como un contador o un colaborador. Ahora también como un auxiliar.
--   90 avisos: para la dueña o el contador. Sin cambio: el auxiliar no recibe avisos de reapertura.
--   60/80/92/96 la autorización de la nómina pide a la dueña. Sin cambio.
-- Los errores llevan el código 42501 y un mensaje para la pantalla (nucleo/ciclo.ts, mensajeDe).

-- 1. El rol
alter table perfiles drop constraint perfiles_rol_check;
alter table perfiles add constraint perfiles_rol_check check (rol in ('dueno', 'contador', 'auxiliar', 'colaborador'));

-- 2. Ver como un auxiliar
create or replace function quien_mira() returns uuid
  language plpgsql stable security definer
  set search_path = ''
  as $$
declare
  v_real uuid := (select auth.uid());
  v_pedido text;
  v_otro uuid;
begin
  if v_real is null then return null; end if;
  begin
    v_pedido := nullif(current_setting('request.headers', true), '')::json ->> 'x-ver-como';
  exception when others then
    v_pedido := null;
  end;
  if v_pedido is null or v_pedido !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then return v_real; end if;
  v_otro := v_pedido::uuid;
  if v_otro = v_real then return v_real; end if;
  if not exists (select 1 from public.perfiles yo where yo.id = v_real and yo.rol = 'dueno' and yo.activo) then return v_real; end if;
  if exists (
    select 1 from public.perfiles yo join public.perfiles otro on otro.empresa_id = yo.empresa_id
    where yo.id = v_real and otro.id = v_otro and otro.activo and otro.rol in ('contador', 'auxiliar', 'colaborador')
  ) then
    return v_otro;
  end if;
  return null;
end $$;

-- 3. La lista del ingreso del demo, en el orden de los roles: dueña, contador, auxiliar y sedes.
create or replace function usuarios_del_demo() returns table (id uuid, nombre text, correo text, rol text, sede text)
  language sql stable security definer
  set search_path = ''
  as $$
    select p.id, p.nombre, p.correo, p.rol, s.nombre
    from public.perfiles p
    left join public.sedes s on s.id = p.sede_id
    where p.activo and p.correo like '%.test'
    order by case p.rol when 'dueno' then 1 when 'contador' then 2 when 'auxiliar' then 3 else 4 end, p.creado_en, p.nombre
  $$;

-- 4. La bitácora la lee también el auxiliar. Los nombres de quien hizo cada cosa salen de una función que solo da
-- id y nombre, a quien lee la bitácora: los perfiles completos siguen siendo de la dueña y el contador.
drop policy bitacora_leer on bitacora;
create policy bitacora_leer on bitacora for select to authenticated
  using (empresa_id = (select mi_empresa()) and (select mi_rol()) in ('dueno', 'contador', 'auxiliar'));

create function nombres_de_la_empresa() returns table (id uuid, nombre text)
  language sql stable security definer
  set search_path = ''
  as $$
    select p.id, p.nombre from public.perfiles p
    where p.empresa_id = public.mi_empresa() and public.mi_rol() in ('dueno', 'contador', 'auxiliar')
    order by p.nombre
  $$;
revoke all on function nombres_de_la_empresa() from public, anon;
grant execute on function nombres_de_la_empresa() to authenticated, service_role;

-- 5. Qué se aprueba solo: lo propone el contador (o la dueña), no el auxiliar, aunque apruebe en todas las sedes.
drop policy politicas_proponer on politicas_aprobacion;
create policy politicas_proponer on politicas_aprobacion for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and (select mi_rol()) in ('dueno', 'contador')
    and tiene_permiso(modulo, null, 'aprobar') and not activa and propuesta_por = (select auth.uid()));

-- Lo que el auxiliar no hace, dicho en palabras. Los disparadores corren antes de la política: el mensaje llega a
-- la pantalla en lugar del «permiso denegado» de Postgres.
create function auxiliar_no_puede() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  if (select public.mi_rol()) is distinct from 'auxiliar' then return new; end if;

  if tg_table_name = 'politicas_aprobacion' then
    raise exception 'Qué se aprueba solo lo propone el contador y lo activa la dueña; el auxiliar contable no lo propone.' using errcode = '42501';
  end if;

  if tg_table_name = 'periodos' then
    if new.estado = 'cerrado' and (tg_op = 'INSERT' or old.estado is distinct from 'cerrado') then
      raise exception 'El auxiliar contable no cierra el mes: lo cierra el contador cuando no queda nada pendiente.' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and old.estado = 'cerrado' and new.estado is distinct from 'cerrado' then
      raise exception 'El auxiliar contable no reabre un mes cerrado: lo reabre el contador, con su motivo.' using errcode = '42501';
    end if;
    return new;
  end if;

  if tg_table_name = 'documentos' then
    if new.validado_en is not null and old.validado_en is null then
      raise exception 'El auxiliar contable no valida la nómina: la valida el contador y la autoriza la dueña.' using errcode = '42501';
    end if;
    return new;
  end if;

  return new;
end $$;
revoke all on function auxiliar_no_puede() from public, anon, authenticated;

create trigger politicas_auxiliar_no_propone before insert on politicas_aprobacion
  for each row execute function auxiliar_no_puede();
create trigger periodos_auxiliar_no_cierra before insert or update on periodos
  for each row execute function auxiliar_no_puede();
create trigger documentos_auxiliar_no_valida before update of validado_en on documentos
  for each row execute function auxiliar_no_puede();
