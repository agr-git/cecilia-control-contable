-- R27 · Editar una sede y dejar de operarla (D116 [S]; tasks/r27-…md). En pantalla nunca dice «cerrar» (Martina,
-- 26/11): «Dejar de operar la sede», «No opera desde el …» y «Volver a operar». Por dentro sigue `cerrada_desde`.
--   1. Se editan el nombre, «tiene aviso» y el municipio. El centro de costo y la bodega no: vienen de World Office.
--   2. El municipio cambia desde una fecha, que es el primer día de un mes [S] (el ICA se liquida por mes): queda en
--      `sedes_municipios`, y el motor de impuestos usa el que rige en cada fecha (nucleo/sedes.ts, municipioEn).
--      `sedes.municipio` y `sedes.codigo_municipio` siguen siendo los de cuando se abrió. No se cambia el municipio de
--      un mes ya cerrado.
--   3. Dejar de operar: desde la fecha no acepta documentos (CC022, migración 122) y nadie trabaja en ella con un
--      permiso atado a esa sede (tiene_permiso y trabaja_en no lo cuentan desde ese día, en hora de Bogotá). Quien ve
--      toda la empresa sigue viendo su historia. La fecha no puede ser anterior ni igual a la de un documento ya
--      enviado a World Office (en cola, incierto o confirmado). «Volver a operar» lo deshace todo: los permisos nunca
--      se borraron.
-- Código nuevo: CC025 (editar o dejar de operar una sede: lo que la base no deja).

create table sedes_municipios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  sede_id uuid not null references sedes (id) on delete cascade,
  desde date not null check (extract(day from desde) = 1),
  municipio text not null,
  codigo_municipio text not null check (codigo_municipio ~ '^\d{5}$'),
  creado_por uuid references perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  unique (sede_id, desde)
);
alter table sedes_municipios enable row level security;
create policy sedes_municipios_leer on sedes_municipios for select to authenticated
  using (empresa_id = (select mi_empresa()));
grant select on sedes_municipios to authenticated;
revoke insert, update, delete on sedes_municipios from authenticated, anon;

create function sede_de_la_duena(p_sede uuid) returns public.sedes
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_sede public.sedes;
begin
  if v_empresa is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  if public.mi_rol() <> 'dueno' then
    raise exception 'Solo la dueña cambia una sede.' using errcode = '42501';
  end if;
  select s.* into v_sede from public.sedes s where s.id = p_sede and s.empresa_id = v_empresa for update;
  if not found then
    raise exception 'No se encontró esa sede.' using errcode = '42501';
  end if;
  return v_sede;
end $$;
revoke all on function sede_de_la_duena(uuid) from public, anon, authenticated;

-- Editar. `p_desde` solo hace falta si el municipio cambia.
create function sede_editar(p_sede uuid, p_nombre text, p_tiene_aviso boolean, p_municipio text, p_codigo_municipio text, p_desde date)
  returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_sede public.sedes := public.sede_de_la_duena(p_sede);
  v_nombre text := btrim(coalesce(p_nombre, ''));
  v_municipio text := btrim(coalesce(p_municipio, ''));
  v_codigo text := btrim(coalesce(p_codigo_municipio, ''));
  v_vigente_codigo text;
  v_cambios jsonb := '{}'::jsonb;
begin
  if length(v_nombre) < 2 or length(v_nombre) > 40 then
    raise exception 'Escribe el nombre de la sede (de 2 a 40 letras).' using errcode = 'CC025';
  end if;
  if exists (select 1 from public.sedes s where s.empresa_id = v_sede.empresa_id and lower(s.nombre) = lower(v_nombre) and s.id <> v_sede.id) then
    raise exception 'Ya hay una sede con el nombre %. Elige otro nombre.', v_nombre using errcode = 'CC010';
  end if;
  if v_nombre <> v_sede.nombre then v_cambios := v_cambios || jsonb_build_object('nombre_antes', v_sede.nombre); end if;
  if coalesce(p_tiene_aviso, false) <> v_sede.tiene_aviso then v_cambios := v_cambios || jsonb_build_object('tiene_aviso', coalesce(p_tiene_aviso, false)); end if;

  -- El municipio que rige hoy (o el último que se programó).
  select m.codigo_municipio into v_vigente_codigo from public.sedes_municipios m where m.sede_id = v_sede.id order by m.desde desc limit 1;
  v_vigente_codigo := coalesce(v_vigente_codigo, v_sede.codigo_municipio);
  if v_codigo <> '' and v_codigo <> v_vigente_codigo then
    if v_codigo !~ '^\d{5}$' then
      raise exception 'El código del municipio son cinco dígitos (el del DANE).' using errcode = 'CC025';
    end if;
    if v_municipio = '' then
      raise exception 'Escribe el nombre del municipio.' using errcode = 'CC025';
    end if;
    if p_desde is null or extract(day from p_desde) <> 1 then
      raise exception 'El municipio cambia desde el primer día de un mes: el ICA se liquida por mes.' using errcode = 'CC025';
    end if;
    if exists (select 1 from public.periodos pe where pe.sede_id = v_sede.id and pe.estado = 'cerrado' and pe.mes >= to_char(p_desde, 'YYYY-MM')) then
      raise exception 'El mes de % ya se cerró en esta sede: el municipio cambia desde un mes abierto.', to_char(p_desde, 'MM/YYYY') using errcode = 'CC025';
    end if;
    insert into public.sedes_municipios (empresa_id, sede_id, desde, municipio, codigo_municipio, creado_por)
    values (v_sede.empresa_id, v_sede.id, p_desde, v_municipio, v_codigo, public.quien_mira())
    on conflict (sede_id, desde) do update set municipio = excluded.municipio, codigo_municipio = excluded.codigo_municipio, creado_por = excluded.creado_por, creado_en = now();
    v_cambios := v_cambios || jsonb_build_object('municipio', v_municipio, 'codigo_municipio', v_codigo, 'desde', to_char(p_desde, 'DD/MM/YYYY'));
  end if;

  if v_cambios = '{}'::jsonb then return; end if;
  update public.sedes set nombre = v_nombre, tiene_aviso = coalesce(p_tiene_aviso, false) where id = v_sede.id;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_sede.empresa_id, (select auth.uid()), 'sede.editar', 'sedes', v_sede.id::text, jsonb_build_object('sede', v_nombre) || v_cambios);
end $$;
revoke all on function sede_editar(uuid, text, boolean, text, text, date) from public, anon;
grant execute on function sede_editar(uuid, text, boolean, text, text, date) to authenticated;

-- El último día con un documento ya enviado a World Office (nulo si no hay). Lo lee la pantalla antes de confirmar.
create function sede_ultimo_enviado(p_sede uuid) returns date
  language sql stable security definer
  set search_path = ''
  as $$
    select max(d.fecha) from public.documentos d
    where d.sede_id = p_sede and d.empresa_id = public.mi_empresa() and public.mi_rol() = 'dueno'
      and d.estado in ('en_cola', 'incierto', 'confirmado')
  $$;
revoke all on function sede_ultimo_enviado(uuid) from public, anon;
grant execute on function sede_ultimo_enviado(uuid) to authenticated;

create function sede_dejar_de_operar(p_sede uuid, p_desde date) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_sede public.sedes := public.sede_de_la_duena(p_sede);
  v_ultimo date;
begin
  if p_desde is null then
    raise exception 'Elige desde qué día deja de operar.' using errcode = 'CC025';
  end if;
  if v_sede.cerrada_desde is not null then
    raise exception 'Esta sede ya no opera desde el %.', to_char(v_sede.cerrada_desde, 'DD/MM/YYYY') using errcode = 'CC025';
  end if;
  select max(d.fecha) into v_ultimo from public.documentos d
    where d.sede_id = v_sede.id and d.estado in ('en_cola', 'incierto', 'confirmado');
  if v_ultimo is not null and p_desde <= v_ultimo then
    raise exception 'Tiene que ser después del %: ese día hay un documento ya enviado a World Office.', to_char(v_ultimo, 'DD/MM/YYYY') using errcode = 'CC025';
  end if;
  update public.sedes set cerrada_desde = p_desde where id = v_sede.id;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_sede.empresa_id, (select auth.uid()), 'sede.dejar_de_operar', 'sedes', v_sede.id::text,
    jsonb_build_object('sede', v_sede.nombre, 'desde', to_char(p_desde, 'DD/MM/YYYY')));
end $$;
revoke all on function sede_dejar_de_operar(uuid, date) from public, anon;
grant execute on function sede_dejar_de_operar(uuid, date) to authenticated;

create function sede_volver_a_operar(p_sede uuid) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_sede public.sedes := public.sede_de_la_duena(p_sede);
begin
  if v_sede.cerrada_desde is null then
    raise exception 'Esta sede ya opera.' using errcode = 'CC025';
  end if;
  update public.sedes set cerrada_desde = null where id = v_sede.id;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_sede.empresa_id, (select auth.uid()), 'sede.volver_a_operar', 'sedes', v_sede.id::text,
    jsonb_build_object('sede', v_sede.nombre, 'desde_antes', to_char(v_sede.cerrada_desde, 'DD/MM/YYYY')));
end $$;
revoke all on function sede_volver_a_operar(uuid) from public, anon;
grant execute on function sede_volver_a_operar(uuid) to authenticated;

-- Un permiso atado a una sede que no opera desde hoy (hora de Bogotá) no cuenta. Los de toda la empresa sí.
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
        and (pe.sede_id is null or not exists (
          select 1 from public.sedes s
          where s.id = pe.sede_id and s.cerrada_desde <= (now() at time zone 'America/Bogota')::date))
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
        and (pe.sede_id is null or not exists (
          select 1 from public.sedes s
          where s.id = pe.sede_id and s.cerrada_desde <= (now() at time zone 'America/Bogota')::date))
    )
  $$;
