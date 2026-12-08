-- R11 · Nómina del rediseño (docs/diseno/rebuild/arquitectura-de-datos.md, sección 3):
--   N7 las novedades de nómina que reporta la sede (S22, D87); N8 devolver una nómina al contador (S23, D88).
-- Las novedades no llevan montos, salarios ni diagnóstico. La bitácora solo dice la sede: la lee la auxiliar, que no
-- ve nómina, y una incapacidad es un dato de salud (Ley 1581).
-- Código nuevo: CC021 (esa persona no está en la lista de empleados de la sede).

create table novedades_nomina (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  sede_id uuid not null references sedes (id) on delete cascade,
  periodo mes_contable not null,
  empleado text not null check (empleado ~ '^[0-9]{5,12}$'), -- la identificación en la lista de la sede
  tipo text not null check (tipo in ('horas_extra', 'recargo_nocturno', 'recargo_dominical', 'incapacidad', 'ausencia', 'vacaciones')),
  fecha date not null,
  minutos integer check (minutos is null or minutos > 0),
  dias numeric(5, 1) check (dias is null or dias > 0),
  nota text not null default '' check (char_length(nota) <= 280),
  estado text not null default 'reportada' check (estado in ('reportada', 'con_pregunta', 'incluida', 'descartada')),
  pregunta text,
  respuesta text,
  reportada_por uuid references perfiles (id) on delete set null,
  reportada_en timestamptz not null default now(),
  revisada_por uuid references perfiles (id) on delete set null,
  revisada_en timestamptz,
  documento_id uuid references documentos (id) on delete set null,
  constraint novedades_periodo_de_la_fecha check (periodo = to_char(fecha, 'YYYY-MM')),
  -- Las horas van en minutos; lo demás, en días. Uno de los dos, nunca los dos.
  constraint novedades_horas_o_dias check (
    (tipo in ('horas_extra', 'recargo_nocturno', 'recargo_dominical') and minutos is not null and dias is null)
    or (tipo in ('incapacidad', 'ausencia', 'vacaciones') and dias is not null and minutos is null)),
  constraint novedades_pregunta_con_texto check (estado <> 'con_pregunta' or pregunta is not null)
);
create index novedades_por_estado on novedades_nomina (empresa_id, estado, sede_id, periodo);
create index novedades_por_autor on novedades_nomina (empresa_id, reportada_por, reportada_en desc);

alter table novedades_nomina enable row level security;
revoke all on table novedades_nomina from anon, authenticated;
grant select on table novedades_nomina to authenticated;
grant all on table novedades_nomina to service_role;
-- La sede ve las suyas; la dueña y el contador, con el permiso de nómina; la auxiliar, ninguna.
create policy novedades_leer on novedades_nomina for select to authenticated
  using (empresa_id = (select mi_empresa()) and (
    ((select mi_rol()) = 'colaborador' and trabaja_en(sede_id))
    or ((select mi_rol()) in ('dueno', 'contador') and tiene_permiso('nomina', sede_id, 'ver'))));
create policy sin_insertar_en_vista on novedades_nomina as restrictive for insert to authenticated with check (not (select en_vista()));
create policy sin_cambiar_en_vista on novedades_nomina as restrictive for update to authenticated using (not (select en_vista()));
create policy sin_borrar_en_vista on novedades_nomina as restrictive for delete to authenticated using (not (select en_vista()));

-- La última lista de empleados de una sede (la fuente «empleados» de nómina más reciente), sin salario.
create function empleados_de_la_sede(p_sede uuid) returns table (identificacion text, nombre text, cargo text)
  language sql stable security definer
  set search_path = ''
  as $$
    with lista as (
      select f.contenido from public.fuentes f
      where f.sede_id = p_sede and f.modulo = 'nomina' and f.tipo = 'empleados'
      order by f.periodo desc, f.cargada_en desc limit 1
    )
    select split_part(l.linea, ',', 1), split_part(l.linea, ',', 2), split_part(l.linea, ',', 3)
    from lista, regexp_split_to_table(lista.contenido, E'\r?\n') with ordinality as l(linea, n)
    where l.n > 1 and btrim(l.linea) <> ''
  $$;
revoke all on function empleados_de_la_sede(uuid) from public, anon, authenticated;

-- A quién se le puede reportar: al colaborador, los de su sede; a quien tiene el permiso de nómina, los de la sede
-- que pida. Sin salarios.
create function empleados_de_mi_sede(p_sede uuid default null) returns table (sede_id uuid, identificacion text, nombre text, cargo text)
  language plpgsql stable security definer
  set search_path = ''
  as $$
declare
  v_yo public.perfiles := public.mi_perfil();
  v_sede uuid;
begin
  if v_yo.id is null then return; end if;
  if v_yo.rol = 'colaborador' then
    v_sede := v_yo.sede_id;
    if p_sede is not null and p_sede is distinct from v_sede then return; end if;
  elsif v_yo.rol in ('dueno', 'contador') and p_sede is not null and public.tiene_permiso('nomina', p_sede, 'ver') then
    v_sede := p_sede;
  else
    return;
  end if;
  return query select v_sede, e.identificacion, e.nombre, e.cargo from public.empleados_de_la_sede(v_sede) e
    where exists (select 1 from public.sedes s where s.id = v_sede and s.empresa_id = v_yo.empresa_id);
end $$;
revoke all on function empleados_de_mi_sede(uuid) from public, anon;
grant execute on function empleados_de_mi_sede(uuid) to authenticated, service_role;

create function novedad_anotar(p_accion text, p_n public.novedades_nomina) returns void
  language sql security definer
  set search_path = ''
  as $$
    insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
    values (p_n.empresa_id, (select auth.uid()), p_accion, 'novedades_nomina', p_n.id::text,
      jsonb_build_object('sede', (select s.nombre from public.sedes s where s.id = p_n.sede_id), 'periodo', p_n.periodo))
  $$;
revoke all on function novedad_anotar(text, public.novedades_nomina) from public, anon, authenticated;

-- El colaborador reporta qué pasó, a quién, qué día y cuántas horas (en minutos) o días.
create function novedad_reportar(p_empleado text, p_tipo text, p_fecha date, p_minutos integer default null, p_dias numeric default null, p_nota text default '')
  returns uuid
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_yo public.perfiles := public.mi_perfil();
  v_n public.novedades_nomina;
begin
  if v_yo.id is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  if v_yo.rol <> 'colaborador' or v_yo.sede_id is null then
    raise exception 'Las novedades de nómina las reporta la sede.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.empleados_de_la_sede(v_yo.sede_id) e where e.identificacion = trim(p_empleado)) then
    raise exception 'Esa persona no está en la lista de empleados de tu sede.' using errcode = 'CC021';
  end if;
  if exists (select 1 from public.periodos p where p.sede_id = v_yo.sede_id and p.modulo = 'nomina' and p.mes = to_char(p_fecha, 'YYYY-MM') and p.estado = 'cerrado') then
    raise exception 'La nómina de % está cerrada para esta sede: no acepta novedades.', to_char(p_fecha, 'YYYY-MM') using errcode = 'CC003';
  end if;
  insert into public.novedades_nomina (empresa_id, sede_id, periodo, empleado, tipo, fecha, minutos, dias, nota, reportada_por)
  values (v_yo.empresa_id, v_yo.sede_id, to_char(p_fecha, 'YYYY-MM'), trim(p_empleado), p_tipo, p_fecha, p_minutos, p_dias, coalesce(trim(p_nota), ''), (select auth.uid()))
  returning * into v_n;
  perform public.novedad_anotar('novedad.reportar', v_n);
  return v_n.id;
end $$;

create function novedad_revisor(p_id uuid) returns public.novedades_nomina
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_n public.novedades_nomina;
begin
  if (select auth.uid()) is null or public.mi_empresa() is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  select n.* into v_n from public.novedades_nomina n where n.id = p_id and n.empresa_id = public.mi_empresa() for update;
  if not found or public.mi_rol() not in ('dueno', 'contador') or not public.tiene_permiso('nomina', v_n.sede_id, 'aprobar') then
    raise exception 'Revisa las novedades quien liquida la nómina de esa sede.' using errcode = '42501';
  end if;
  return v_n;
end $$;
revoke all on function novedad_revisor(uuid) from public, anon, authenticated;

create function novedad_preguntar(p_id uuid, p_texto text) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_n public.novedades_nomina := public.novedad_revisor(p_id);
begin
  if char_length(trim(coalesce(p_texto, ''))) < 3 then
    raise exception 'Escribe la pregunta.' using errcode = 'CC019';
  end if;
  if v_n.estado not in ('reportada', 'con_pregunta') then
    raise exception 'Esa novedad ya se revisó.' using errcode = 'CC005';
  end if;
  update public.novedades_nomina set estado = 'con_pregunta', pregunta = trim(p_texto), respuesta = null, revisada_por = (select auth.uid()), revisada_en = now()
    where id = v_n.id returning * into v_n;
  perform public.novedad_anotar('novedad.revisar', v_n);
end $$;

create function novedad_revisar(p_id uuid, p_estado text) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_n public.novedades_nomina := public.novedad_revisor(p_id);
begin
  if p_estado not in ('incluida', 'descartada') then
    raise exception 'Una novedad se incluye o se descarta.' using errcode = '22023';
  end if;
  if v_n.estado not in ('reportada', 'con_pregunta') then
    raise exception 'Esa novedad ya se revisó.' using errcode = 'CC005';
  end if;
  update public.novedades_nomina set estado = p_estado, revisada_por = (select auth.uid()), revisada_en = now()
    where id = v_n.id returning * into v_n;
  perform public.novedad_anotar('novedad.revisar', v_n);
end $$;

-- La sede responde la pregunta del contador: la novedad vuelve a él, con la respuesta.
create function novedad_responder(p_id uuid, p_texto text) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_yo public.perfiles := public.mi_perfil();
  v_n public.novedades_nomina;
begin
  if v_yo.id is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  select n.* into v_n from public.novedades_nomina n where n.id = p_id and n.empresa_id = v_yo.empresa_id for update;
  if not found or v_yo.rol <> 'colaborador' or v_n.sede_id is distinct from v_yo.sede_id then
    raise exception 'Responde la sede que reportó la novedad.' using errcode = '42501';
  end if;
  if v_n.estado <> 'con_pregunta' then
    raise exception 'Esa novedad no tiene una pregunta por responder.' using errcode = 'CC005';
  end if;
  if char_length(trim(coalesce(p_texto, ''))) < 2 then
    raise exception 'Escribe la respuesta.' using errcode = 'CC019';
  end if;
  update public.novedades_nomina set estado = 'reportada', respuesta = trim(p_texto) where id = v_n.id returning * into v_n;
  perform public.novedad_anotar('novedad.responder', v_n);
end $$;

revoke all on function novedad_reportar(text, text, date, integer, numeric, text), novedad_preguntar(uuid, text), novedad_revisar(uuid, text), novedad_responder(uuid, text) from public, anon;
grant execute on function novedad_reportar(text, text, date, integer, numeric, text), novedad_preguntar(uuid, text), novedad_revisar(uuid, text), novedad_responder(uuid, text) to authenticated, service_role;

-- Los traspasos ahora también ven las novedades (106 dejó el caso para esta migración).
create or replace function puede_ver_objeto(p_objeto text, p_id uuid) returns boolean
  language plpgsql stable
  set search_path = ''
  as $$
begin
  case p_objeto
    when 'documento' then return public.puede_en_documento(p_id, 'ver');
    when 'soporte' then return exists (select 1 from public.soportes s where s.id = p_id);
    when 'recibo' then return exists (select 1 from public.recibos_bien r where r.id = p_id);
    when 'novedad' then return exists (select 1 from public.novedades_nomina n where n.id = p_id);
    else return false;
  end case;
end $$;

-- ---------------------------------------------------------------------------------------------
-- N8 · La dueña devuelve una nómina validada al contador, con su motivo
-- ---------------------------------------------------------------------------------------------

-- La regla de dos pasos no cambia: la nómina queda sin validar (el disparador de 92 lo permite mientras está por
-- revisar) y el contador la valida otra vez; entonces el traspaso se resuelve solo (106).
create function nomina_devolver(p_documento uuid, p_motivo text) returns uuid
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_doc public.documentos;
  v_t public.traspasos;
begin
  if v_empresa is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  if public.mi_rol() <> 'dueno' then
    raise exception 'Devuelve una nómina al contador la dueña.' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Devolver una nómina pide un motivo.' using errcode = 'CC019';
  end if;
  select d.* into v_doc from public.documentos d where d.id = p_documento and d.empresa_id = v_empresa for update;
  if not found or v_doc.modulo <> 'nomina' then
    raise exception 'Eso no es una nómina de tu empresa.' using errcode = '42501';
  end if;
  if v_doc.estado <> 'en_revision' then
    raise exception 'Esa nómina ya se autorizó: no se devuelve.' using errcode = 'CC005';
  end if;
  if v_doc.validado_en is null then
    raise exception 'Esa nómina todavía no está validada: ya la tiene el contador.' using errcode = 'CC008';
  end if;
  if exists (select 1 from public.periodos p where p.sede_id = v_doc.sede_id and p.modulo = 'nomina' and p.mes = v_doc.periodo and p.estado = 'cerrado') then
    raise exception 'El periodo % está cerrado para esta sede.', v_doc.periodo using errcode = 'CC003';
  end if;
  v_t := public.traspaso_insertar(row(null, v_empresa, v_doc.sede_id, 'documento', v_doc.id, 'devolver_nomina', (select auth.uid()), v_doc.validado_por, 'contador',
    null, trim(p_motivo), 'abierto', null, null, null, null)::public.traspasos);
  update public.documentos set validado_por = null, validado_en = null where id = v_doc.id;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_empresa, (select auth.uid()), 'nomina.devolver', 'documentos', v_doc.id::text,
    jsonb_build_object('sede', (select s.nombre from public.sedes s where s.id = v_doc.sede_id), 'periodo', v_doc.periodo, 'para', (select p.nombre from public.perfiles p where p.id = v_doc.validado_por)));
  return v_t.id;
end $$;
revoke all on function nomina_devolver(uuid, text) from public, anon;
grant execute on function nomina_devolver(uuid, text) to authenticated, service_role;
