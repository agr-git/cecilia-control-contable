-- B7 · Sede nueva: la dueña abre una sede sin desarrollador.
-- La sede guarda además sus cuentas bancarias y sus datáfonos (texto libre, uno por renglón del formulario) y de
-- qué sede heredó las reglas. Abrirla es un solo paso en la base: crea la sede, copia las reglas propias de la
-- sede elegida, abre sus periodos y deja bitácora, todo o nada.
--
-- Reglas y sedes: una regla sin `condicion.sede` vale para toda la empresa, así que la sede nueva la tiene desde
-- que abre, sin copiarla. Una regla con `condicion.sede` es propia de esa sede: esas son las que se copian.

alter table sedes
  add column cuentas_bancarias text[] not null default '{}',
  add column datafonos text[] not null default '{}',
  add column hereda_de uuid references sedes (id) on delete set null;

-- Corre con permisos del dueño de la función porque abrir una sede toca tablas con reglas distintas (sedes,
-- reglas y periodos) y debe ser todo o nada; por eso comprueba aquí mismo que quien llama es la dueña.
create function sede_abrir(
  p_nombre text, p_municipio text, p_codigo_municipio text, p_centro_costo text, p_bodega text,
  p_cuentas text[], p_datafonos text[], p_hereda_de uuid
) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_quien uuid := (select auth.uid());
  v_empresa uuid := public.mi_empresa();
  v_nombre text := btrim(coalesce(p_nombre, ''));
  v_municipio text := btrim(coalesce(p_municipio, ''));
  v_centro text := btrim(coalesce(p_centro_costo, ''));
  v_bodega text := btrim(coalesce(p_bodega, ''));
  v_origen public.sedes;
  v_sede uuid;
  v_reglas integer;
  v_generales integer;
  v_meses text[];
begin
  if v_quien is null or v_empresa is null or public.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo la dueña abre una sede.' using errcode = '42501';
  end if;
  if v_nombre = '' or length(v_nombre) > 60 or v_municipio = '' or length(v_municipio) > 60
     or v_centro = '' or length(v_centro) > 30 or v_bodega = '' or length(v_bodega) > 30 then
    raise exception 'Faltan datos de la sede: nombre, municipio, centro de costo y bodega.' using errcode = 'CC009';
  end if;
  if coalesce(p_codigo_municipio, '') !~ '^\d{5}$' then
    raise exception 'El código del municipio son cinco dígitos.' using errcode = 'CC009';
  end if;
  if coalesce(array_length(p_cuentas, 1), 0) > 20 or coalesce(array_length(p_datafonos, 1), 0) > 20 then
    raise exception 'Una sede admite hasta veinte cuentas bancarias y veinte datáfonos.' using errcode = 'CC009';
  end if;
  select s.* into v_origen from public.sedes s where s.id = p_hereda_de and s.empresa_id = v_empresa and s.activa;
  if not found then
    raise exception 'Elige de qué sede hereda las reglas.' using errcode = 'CC009';
  end if;
  if exists (select 1 from public.sedes s where s.empresa_id = v_empresa and lower(s.nombre) = lower(v_nombre)) then
    raise exception 'Ya hay una sede con ese nombre.' using errcode = 'CC010';
  end if;

  insert into public.sedes (empresa_id, nombre, municipio, codigo_municipio, centro_costo_wo, bodega_wo, cuentas_bancarias, datafonos, hereda_de)
  values (v_empresa, v_nombre, v_municipio, p_codigo_municipio, v_centro, v_bodega, coalesce(p_cuentas, '{}'), coalesce(p_datafonos, '{}'), v_origen.id)
  returning id into v_sede;

  -- Las reglas propias de la sede de origen, ahora también para la nueva. Empiezan sin confirmaciones: en la
  -- sede nueva nadie las ha confirmado todavía.
  insert into public.reglas (empresa_id, modulo, condicion, resultado, origen, confirmaciones, activa, creada_por)
  select r.empresa_id, r.modulo, jsonb_set(r.condicion, '{sede}', to_jsonb(v_sede::text)), r.resultado, 'manual', 0, true, v_quien
  from public.reglas r
  where r.empresa_id = v_empresa and r.activa and r.condicion ->> 'sede' = v_origen.id::text
  order by r.creada_en, r.id;
  get diagnostics v_reglas = row_count;
  select count(*) into v_generales from public.reglas r
  where r.empresa_id = v_empresa and r.activa and coalesce(r.condicion ->> 'sede', '') = '';

  -- Sus periodos: los meses que la sede de origen tiene abiertos, módulo por módulo. Si no tiene ninguno, el mes en curso.
  insert into public.periodos (empresa_id, sede_id, modulo, mes, estado)
  select v_empresa, v_sede, p.modulo, p.mes, 'abierto'
  from public.periodos p where p.sede_id = v_origen.id and p.estado = 'abierto';
  if not found then
    insert into public.periodos (empresa_id, sede_id, modulo, mes, estado)
    select v_empresa, v_sede, m, public.periodo_de(now()), 'abierto'
    from unnest(array['compras', 'egresos', 'nomina', 'planeacion', 'inventarios', 'conciliacion', 'impuestos']) as m;
  end if;
  select coalesce(array_agg(distinct p.mes::text order by p.mes::text), '{}') into v_meses from public.periodos p where p.sede_id = v_sede;

  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_empresa, v_quien, 'sede.abrir', 'sedes', v_sede::text, jsonb_build_object(
    'sede', v_nombre, 'municipio', v_municipio || ' (' || p_codigo_municipio || ')', 'centro_de_costo', v_centro, 'bodega', v_bodega,
    'hereda_de', v_origen.nombre, 'reglas_copiadas', v_reglas, 'meses_abiertos', array_to_string(v_meses, ', ')));

  return jsonb_build_object('id', v_sede, 'nombre', v_nombre, 'reglas_copiadas', v_reglas, 'reglas_generales', v_generales, 'meses', to_jsonb(v_meses));
end $$;

revoke all on function sede_abrir(text, text, text, text, text, text[], text[], uuid) from public, anon;
grant execute on function sede_abrir(text, text, text, text, text, text[], text[], uuid) to authenticated, service_role;

-- Comentarios por documento. La tabla y sus políticas vienen de B1 y B2: lee y escribe quien puede ver el
-- documento, y nadie edita ni borra. Falta el nombre de quien escribió: un colaborador no lee los perfiles de los
-- demás, pero sí debe saber con quién habla. Esta función da solo eso (identificador y nombre), y solo de quienes
-- comentaron un documento que quien pregunta puede ver.
create function autores_de_comentarios(p_documento uuid) returns table (id uuid, nombre text)
  language sql stable security definer
  set search_path = ''
  as $$
    select distinct p.id, p.nombre
    from public.comentarios c
    join public.perfiles p on p.id = c.autor
    where c.documento_id = p_documento and public.puede_en_documento(p_documento, 'ver')
  $$;

revoke all on function autores_de_comentarios(uuid) from public, anon;
grant execute on function autores_de_comentarios(uuid) to authenticated, service_role;

create index comentarios_por_documento on comentarios (documento_id, creado_en);
