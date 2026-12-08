-- R9 · El modelo de lenguaje, apagado por omisión, con la llave propia de cada empresa (decisión 0005, j).
-- Una fila por empresa: si está activo, el proveedor (Anthropic o compatible con la API de OpenAI), la dirección y el
-- nombre del modelo, la llave cifrada en Supabase Vault (aquí solo su identificador y sus últimos cuatro caracteres),
-- quién la puso y cuándo, la marca «usar la llave de demostración de la plataforma» (nunca por omisión) y cómo se leen
-- las fotos de los soportes (apagado, lector local sin llave o con el modelo).
-- La tabla no se lee ni se escribe por la API: todo pasa por funciones. La dueña pone, activa, apaga y quita la llave;
-- cualquiera de la empresa ve la configuración sin la llave. Solo `modelo_para_llamar`, con la llave de servicio (el
-- servidor), la descifra. La bitácora dice qué pasó, nunca la llave ni su final.
-- Errores: 42501 (no le toca) y CC009 (dato que falta), con un mensaje para la pantalla.

create table modelo_empresa (
  empresa_id uuid primary key references empresas (id) on delete cascade,
  activo boolean not null default false,
  proveedor text not null default 'anthropic' check (proveedor in ('anthropic', 'compatible_openai')),
  direccion_base text check (direccion_base is null or direccion_base ~ '^https?://'),
  nombre_modelo text check (nombre_modelo is null or length(nombre_modelo) between 1 and 120),
  llave_id uuid, -- vault.secrets
  llave_final text check (llave_final is null or length(llave_final) <= 4),
  llave_puesta_por uuid references perfiles (id) on delete set null,
  llave_puesta_en timestamptz,
  usar_llave_demo boolean not null default false,
  lectura_fotos text not null default 'apagado' check (lectura_fotos in ('apagado', 'local', 'modelo')),
  cambiado_por uuid references perfiles (id) on delete set null,
  cambiado_en timestamptz not null default now()
);
alter table modelo_empresa enable row level security;
revoke all on table modelo_empresa from anon, authenticated;
grant all on table modelo_empresa to service_role;

-- Solo la dueña activa de la empresa. Devuelve su empresa.
create function modelo_exigir_duena(p_que text) returns uuid
  language plpgsql stable security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid;
begin
  select p.empresa_id into v_empresa from public.perfiles p where p.id = (select auth.uid()) and p.activo and p.rol = 'dueno';
  if v_empresa is null then
    raise exception '%', p_que using errcode = '42501';
  end if;
  return v_empresa;
end $$;
revoke all on function modelo_exigir_duena(text) from public, anon, authenticated;

create function modelo_anotar(p_empresa uuid, p_accion text, p_detalle jsonb) returns void
  language sql security definer
  set search_path = ''
  as $$
    insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
    values (p_empresa, (select auth.uid()), p_accion, 'modelo_empresa', p_empresa::text, coalesce(p_detalle, '{}'::jsonb));
  $$;
revoke all on function modelo_anotar(uuid, text, jsonb) from public, anon, authenticated;

-- Lo que ve cualquiera de la empresa: sin la llave. `tiene_llave` y `llave_final` bastan para reconocerla.
create function modelo_configuracion() returns table (
  activo boolean, proveedor text, direccion_base text, nombre_modelo text, tiene_llave boolean, llave_final text,
  llave_puesta_por text, llave_puesta_en timestamptz, usar_llave_demo boolean, lectura_fotos text
)
  language sql stable security definer
  set search_path = ''
  as $$
    select coalesce(m.activo, false), coalesce(m.proveedor, 'anthropic'), m.direccion_base, m.nombre_modelo, m.llave_id is not null, m.llave_final,
           (select p.nombre from public.perfiles p where p.id = m.llave_puesta_por), m.llave_puesta_en,
           coalesce(m.usar_llave_demo, false), coalesce(m.lectura_fotos, 'apagado')
    from (select (select public.mi_empresa()) as empresa_id) e
    left join public.modelo_empresa m on m.empresa_id = e.empresa_id
    where e.empresa_id is not null
  $$;
revoke all on function modelo_configuracion() from public, anon;
grant execute on function modelo_configuracion() to authenticated, service_role;

-- Poner (o cambiar) la llave. El servidor ya la probó con una llamada mínima: aquí se cifra y se guarda. No la activa.
create function modelo_guardar_llave(p_proveedor text, p_direccion text, p_nombre text, p_llave text) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.modelo_exigir_duena('Solo la dueña pone o quita la llave del modelo de lenguaje.');
  v_llave text := btrim(coalesce(p_llave, ''));
  v_fila public.modelo_empresa;
  v_id uuid;
begin
  if length(v_llave) < 16 or v_llave ~ '\s' then
    raise exception 'La llave parece incompleta: pégala entera.' using errcode = 'CC009';
  end if;
  if p_proveedor not in ('anthropic', 'compatible_openai') then
    raise exception 'Elige el proveedor del modelo.' using errcode = 'CC009';
  end if;
  if p_proveedor = 'compatible_openai' and (coalesce(btrim(p_direccion), '') !~ '^https?://' or coalesce(btrim(p_nombre), '') = '') then
    raise exception 'Un proveedor compatible con la API de OpenAI necesita su dirección y el nombre del modelo.' using errcode = 'CC009';
  end if;
  insert into public.modelo_empresa (empresa_id) values (v_empresa) on conflict (empresa_id) do nothing;
  select * into v_fila from public.modelo_empresa where empresa_id = v_empresa for update;
  if v_fila.llave_id is not null and exists (select 1 from vault.secrets s where s.id = v_fila.llave_id) then
    perform vault.update_secret(v_fila.llave_id, v_llave);
    v_id := v_fila.llave_id;
  else
    v_id := vault.create_secret(v_llave, 'modelo_empresa_' || v_empresa::text || '_' || gen_random_uuid()::text, 'Llave del modelo de lenguaje de una empresa (R9)');
  end if;
  update public.modelo_empresa set
    proveedor = p_proveedor, direccion_base = nullif(btrim(coalesce(p_direccion, '')), ''), nombre_modelo = nullif(btrim(coalesce(p_nombre, '')), ''),
    llave_id = v_id, llave_final = right(v_llave, 4), llave_puesta_por = (select auth.uid()), llave_puesta_en = now(),
    usar_llave_demo = false, cambiado_por = (select auth.uid()), cambiado_en = now()
  where empresa_id = v_empresa;
  perform public.modelo_anotar(v_empresa, 'modelo.llave_puesta', jsonb_build_object('proveedor', p_proveedor, 'modelo', nullif(btrim(coalesce(p_nombre, '')), '')));
end $$;
revoke all on function modelo_guardar_llave(text, text, text, text) from public, anon;
grant execute on function modelo_guardar_llave(text, text, text, text) to authenticated;

create function modelo_activar(p_activo boolean) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.modelo_exigir_duena('Solo la dueña activa o apaga el modelo de lenguaje.');
  v_fila public.modelo_empresa;
begin
  insert into public.modelo_empresa (empresa_id) values (v_empresa) on conflict (empresa_id) do nothing;
  select * into v_fila from public.modelo_empresa where empresa_id = v_empresa for update;
  if p_activo and v_fila.llave_id is null and not v_fila.usar_llave_demo then
    raise exception 'Primero pon una llave o elige la llave de demostración de la plataforma.' using errcode = 'CC009';
  end if;
  update public.modelo_empresa set activo = p_activo, cambiado_por = (select auth.uid()), cambiado_en = now() where empresa_id = v_empresa;
  perform public.modelo_anotar(v_empresa, case when p_activo then 'modelo.activado' else 'modelo.apagado' end,
    jsonb_build_object('llave', case when v_fila.usar_llave_demo then 'de demostración de la plataforma' else 'propia' end));
end $$;
revoke all on function modelo_activar(boolean) from public, anon;
grant execute on function modelo_activar(boolean) to authenticated;

-- «Usar la llave de demostración de la plataforma»: nunca viene marcado; la llave es de Anthropic y no se guarda aquí.
create function modelo_usar_llave_demo(p_usar boolean) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.modelo_exigir_duena('Solo la dueña elige la llave del modelo de lenguaje.');
begin
  insert into public.modelo_empresa (empresa_id) values (v_empresa) on conflict (empresa_id) do nothing;
  update public.modelo_empresa set usar_llave_demo = p_usar,
    activo = case when not p_usar and llave_id is null then false else activo end,
    cambiado_por = (select auth.uid()), cambiado_en = now()
  where empresa_id = v_empresa;
  perform public.modelo_anotar(v_empresa, case when p_usar then 'modelo.llave_demo_elegida' else 'modelo.llave_demo_dejada' end, '{}'::jsonb);
end $$;
revoke all on function modelo_usar_llave_demo(boolean) from public, anon;
grant execute on function modelo_usar_llave_demo(boolean) to authenticated;

create function modelo_lectura_fotos(p_modo text) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.modelo_exigir_duena('Solo la dueña elige cómo se leen las fotos de los soportes.');
begin
  if p_modo not in ('apagado', 'local', 'modelo') then
    raise exception 'Elige cómo se leen las fotos: apagado, lector local o con el modelo.' using errcode = 'CC009';
  end if;
  insert into public.modelo_empresa (empresa_id) values (v_empresa) on conflict (empresa_id) do nothing;
  update public.modelo_empresa set lectura_fotos = p_modo, cambiado_por = (select auth.uid()), cambiado_en = now() where empresa_id = v_empresa;
  perform public.modelo_anotar(v_empresa, 'modelo.lectura_de_fotos', jsonb_build_object('modo', p_modo));
end $$;
revoke all on function modelo_lectura_fotos(text) from public, anon;
grant execute on function modelo_lectura_fotos(text) to authenticated;

-- Quitar la llave: se borra de Vault. Sin llave propia ni la de demostración, el modelo queda apagado.
create function modelo_quitar_llave() returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.modelo_exigir_duena('Solo la dueña pone o quita la llave del modelo de lenguaje.');
  v_fila public.modelo_empresa;
begin
  select * into v_fila from public.modelo_empresa where empresa_id = v_empresa for update;
  if not found or v_fila.llave_id is null then return; end if;
  delete from vault.secrets where id = v_fila.llave_id;
  update public.modelo_empresa set llave_id = null, llave_final = null, llave_puesta_por = null, llave_puesta_en = null,
    activo = activo and usar_llave_demo, cambiado_por = (select auth.uid()), cambiado_en = now()
  where empresa_id = v_empresa;
  perform public.modelo_anotar(v_empresa, 'modelo.llave_quitada', '{}'::jsonb);
end $$;
revoke all on function modelo_quitar_llave() from public, anon;
grant execute on function modelo_quitar_llave() to authenticated;

-- La única que descifra: para el servidor, con la llave de servicio. Ni anon ni authenticated la pueden llamar.
create function modelo_para_llamar(p_empresa uuid) returns table (
  activo boolean, proveedor text, direccion_base text, nombre_modelo text, llave text, usar_llave_demo boolean, lectura_fotos text
)
  language sql stable security definer
  set search_path = ''
  as $$
    select m.activo, m.proveedor, m.direccion_base, m.nombre_modelo,
           (select s.decrypted_secret from vault.decrypted_secrets s where s.id = m.llave_id), m.usar_llave_demo, m.lectura_fotos
    from public.modelo_empresa m where m.empresa_id = p_empresa
  $$;
revoke all on function modelo_para_llamar(uuid) from public, anon, authenticated;
grant execute on function modelo_para_llamar(uuid) to service_role;
