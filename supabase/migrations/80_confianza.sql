-- B8 · Confianza, modelo y comunicación.
--   1. Vista como otro rol: la dueña mira con los permisos de otra persona, sin cambiar de sesión y sin poder actuar.
--   2. Sugerencias del modelo: la marca «sugerido» no se quita, y cada sugerencia queda guardada.
--   3. Corrección que enseña: corregir también el centro de costo, guardar cómo estaba la línea y devolver
--      documentos por revisar a su archivo para procesarlos otra vez.
--   4. Aprobación automática: política por módulo, que propone el contador y activa la dueña.
--   5. Primer uso guiado: quién ya lo vio.
-- Código propio nuevo:
--   CC009 la aprobación automática o la marca de sugerencia no cumplen su regla

-- ---------------------------------------------------------------------------------------------
-- 1. Vista como otro rol
-- ---------------------------------------------------------------------------------------------
-- La aplicación manda el encabezado «x-ver-como» con el identificador de la persona. La base lo atiende solo
-- si quien tiene la sesión es una dueña activa y la otra persona es un contador o un colaborador activo de su
-- misma empresa. Desde ahí, todo lo que se lee se decide con los permisos de esa persona, y nada se escribe.
-- Un encabezado puesto por quien no es dueña no cambia nada. Uno de la dueña hacia alguien que no vale deja
-- la consulta sin identidad: no lee nada.

create function quien_mira() returns uuid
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
    where yo.id = v_real and otro.id = v_otro and otro.activo and otro.rol in ('contador', 'colaborador')
  ) then
    return v_otro;
  end if;
  return null;
end $$;

create function en_vista() returns boolean
  language sql stable security definer
  set search_path = ''
  as $$ select (select auth.uid()) is not null and public.quien_mira() is distinct from (select auth.uid()) $$;

revoke all on function quien_mira(), en_vista() from public, anon;
grant execute on function quien_mira(), en_vista() to authenticated, service_role;

-- Las funciones de identidad de B2, ahora con «quién mira» en lugar de «quién tiene la sesión».
create or replace function mi_perfil() returns perfiles
  language sql stable security definer
  set search_path = ''
  as $$ select p from public.perfiles p where p.id = (select public.quien_mira()) and p.activo $$;

create or replace function mi_empresa() returns uuid
  language sql stable security definer
  set search_path = ''
  as $$ select p.empresa_id from public.perfiles p where p.id = (select public.quien_mira()) and p.activo $$;

create or replace function mi_rol() returns text
  language sql stable security definer
  set search_path = ''
  as $$ select p.rol from public.perfiles p where p.id = (select public.quien_mira()) and p.activo $$;

create or replace function tiene_permiso(modulo text, sede uuid, accion text) returns boolean
  language sql stable security definer
  set search_path = ''
  as $$
    select exists (
      select 1
      from public.permisos pe
      join public.perfiles pf on pf.id = pe.perfil_id
      where pe.perfil_id = (select public.quien_mira())
        and pf.activo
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
      where pe.perfil_id = (select public.quien_mira()) and pf.activo
        and (pe.sede_id is null or pe.sede_id = trabaja_en.sede)
    )
  $$;

-- Las dos lecturas que miraban la sesión directamente.
drop policy perfiles_leer on perfiles;
create policy perfiles_leer on perfiles for select to authenticated
  using (id = (select quien_mira()) or (empresa_id = (select mi_empresa()) and (select mi_rol()) in ('dueno', 'contador')));
drop policy permisos_leer on permisos;
create policy permisos_leer on permisos for select to authenticated
  using (perfil_id = (select quien_mira()) or (empresa_id = (select mi_empresa()) and (select mi_rol()) = 'dueno'));

-- ---------------------------------------------------------------------------------------------
-- 2. Sugerencias del modelo
-- ---------------------------------------------------------------------------------------------

alter table documentos
  add column sugerido boolean not null default false,
  add column politica_id uuid references politicas_aprobacion (id) on delete set null;

-- Cada sugerencia guarda qué se pidió y qué respondió el modelo, también la que no pasó la validación
-- (esa no llega a ningún documento). Con proveedor e ítem se reutiliza sin llamar otra vez al modelo.
alter table sugerencias
  add column modulo clave_modulo,
  add column sede_id uuid references sedes (id) on delete cascade,
  add column fuente_id uuid references fuentes (id) on delete cascade,
  add column proveedor text,
  add column item text,
  add column valida boolean not null default true,
  add column razon text,
  add column pedida_por uuid references perfiles (id) on delete set null;
create index sugerencias_por_renglon on sugerencias (empresa_id, proveedor, item);

create policy sugerencias_leer_por_modulo on sugerencias for select to authenticated
  using (empresa_id = (select mi_empresa()) and modulo is not null and tiene_permiso(modulo, sede_id, 'ver'));
create policy sugerencias_guardar_por_modulo on sugerencias for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and modulo is not null
    and (tiene_permiso(modulo, sede_id, 'cargar') or tiene_permiso(modulo, sede_id, 'aprobar')));

-- La marca nace con el documento: si su explicación trae sugerencias del modelo, queda sugerido.
create function documentos_marca_sugerido() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  if jsonb_typeof(new.explicacion -> 'sugerencias') = 'array' and jsonb_array_length(new.explicacion -> 'sugerencias') > 0 then
    new.sugerido := true;
  end if;
  return new;
end $$;

create trigger documentos_nacen_marcados before insert on documentos
  for each row execute function documentos_marca_sugerido();

-- Guarda las sugerencias de una corrida y las enlaza con el documento y la línea que salieron de ellas.
-- Corre con la identidad de quien procesa.
create function ciclo_guardar_sugerencias(p_modulo text, p_sugerencias jsonb) returns integer
  language plpgsql
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_item jsonb;
  v_fuente uuid;
  v_doc uuid;
  v_linea uuid;
  v_guardadas integer := 0;
begin
  if v_empresa is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_sugerencias, '[]'::jsonb)) loop
    v_fuente := nullif(v_item ->> 'fuente_id', '')::uuid;
    v_doc := null;
    v_linea := null;
    if coalesce((v_item ->> 'valida')::boolean, false) then
      select d.id into v_doc from public.documentos d
        where d.fuente_id = v_fuente and d.estado <> 'descartado' and d.sugerido order by d.creado_en desc limit 1;
      select l.id into v_linea from public.lineas l
        where l.documento_id = v_doc and l.descripcion = v_item ->> 'item' and l.explicacion ->> 'origen' = 'sugerencia' order by l.orden limit 1;
    end if;
    insert into public.sugerencias (empresa_id, modulo, sede_id, fuente_id, documento_id, linea_id, proveedor, item, modelo, version_prompt, candidatos, respuesta, valida, razon, pedida_por)
    values (v_empresa, p_modulo, nullif(v_item ->> 'sede_id', '')::uuid, v_fuente, v_doc, v_linea, v_item ->> 'proveedor', v_item ->> 'item',
            v_item ->> 'modelo', v_item ->> 'version_prompt', coalesce(v_item -> 'candidatos', '{}'::jsonb), coalesce(v_item -> 'respuesta', 'null'::jsonb),
            coalesce((v_item ->> 'valida')::boolean, false), v_item ->> 'razon', (select auth.uid()));
    v_guardadas := v_guardadas + 1;
  end loop;
  return v_guardadas;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 3. Corrección que enseña
-- ---------------------------------------------------------------------------------------------

-- Corrige el tercero del documento, o la cuenta o el centro de costo de alguna línea. Solo identificadores del
-- catálogo; nunca un monto. Cada línea corregida guarda cómo estaba antes de la primera corrección: de ahí
-- sale la regla que se ofrece guardar.
-- p_cuentas: [{"linea": uuid, "cuenta": "519525", "centro_costo": "CC-02"}] (cuenta y centro de costo, opcionales)
create or replace function ciclo_corregir(p_documento uuid, p_tercero text default null, p_cuentas jsonb default '[]'::jsonb) returns void
  language plpgsql
  set search_path = ''
  as $$
declare
  v_doc public.documentos;
  v_item jsonb;
  v_linea public.lineas;
  v_cuenta text;
  v_centro text;
  v_partes text[];
  v_quien text := (select p.nombre from public.perfiles p where p.id = (select auth.uid()));
  v_cambios jsonb := '[]'::jsonb;
begin
  select d.* into v_doc from public.documentos d where d.id = p_documento for update;
  if not found or not public.tiene_permiso(v_doc.modulo, v_doc.sede_id, 'aprobar') then
    raise exception 'No tienes permiso de corregir este documento.' using errcode = '42501';
  end if;
  if v_doc.estado <> 'en_revision' then
    raise exception 'Solo se corrige un documento por revisar.' using errcode = 'CC005';
  end if;

  if nullif(trim(coalesce(p_tercero, '')), '') is not null and trim(p_tercero) is distinct from v_doc.tercero then
    if not exists (select 1 from public.catalogo_wo c where c.empresa_id = v_doc.empresa_id and c.tipo = 'tercero' and c.codigo = trim(p_tercero)) then
      raise exception 'El tercero % no está en el catálogo.', trim(p_tercero) using errcode = 'CC007';
    end if;
    update public.lineas set tercero = trim(p_tercero) where documento_id = p_documento and tercero is not distinct from v_doc.tercero;
    v_cambios := v_cambios || jsonb_build_object('campo', 'Proveedor', 'antes', v_doc.tercero, 'despues', trim(p_tercero), 'quien', v_quien, 'cuando', now());
    update public.documentos set tercero = trim(p_tercero) where id = p_documento;
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_cuentas, '[]'::jsonb)) loop
    select l.* into v_linea from public.lineas l where l.id = (v_item ->> 'linea')::uuid and l.documento_id = p_documento;
    if not found then
      raise exception 'Esa línea no es de este documento.' using errcode = 'CC007';
    end if;
    v_cuenta := coalesce(nullif(v_item ->> 'cuenta', ''), v_linea.cuenta);
    v_centro := coalesce(nullif(v_item ->> 'centro_costo', ''), v_linea.centro_costo);
    if v_cuenta is not distinct from v_linea.cuenta and v_centro is not distinct from v_linea.centro_costo then continue; end if;
    v_partes := '{}';
    if v_cuenta is distinct from v_linea.cuenta then
      if not exists (select 1 from public.catalogo_wo c where c.empresa_id = v_doc.empresa_id and c.tipo = 'cuenta' and c.codigo = v_cuenta) then
        raise exception 'La cuenta % no está en el catálogo.', v_cuenta using errcode = 'CC007';
      end if;
      v_partes := v_partes || format('cuenta cambiada de %s a %s', v_linea.cuenta, v_cuenta);
      v_cambios := v_cambios || jsonb_build_object('campo', 'Cuenta', 'antes', v_linea.cuenta, 'despues', v_cuenta, 'quien', v_quien, 'cuando', now());
    end if;
    if v_centro is distinct from v_linea.centro_costo then
      if not exists (select 1 from public.catalogo_wo c where c.empresa_id = v_doc.empresa_id and c.tipo = 'centro_costo' and c.codigo = v_centro) then
        raise exception 'El centro de costo % no está en el catálogo.', v_centro using errcode = 'CC007';
      end if;
      v_partes := v_partes || format('centro de costo cambiado de %s a %s', coalesce(v_linea.centro_costo, 'ninguno'), v_centro);
      v_cambios := v_cambios || jsonb_build_object('campo', 'Centro de costo', 'antes', v_linea.centro_costo, 'despues', v_centro, 'quien', v_quien, 'cuando', now());
    end if;
    update public.lineas
      set cuenta = v_cuenta, centro_costo = v_centro,
          explicacion = jsonb_build_object(
            'origen', 'correccion',
            'detalle', format('%s por %s', upper(left(array_to_string(v_partes, ' y '), 1)) || substr(array_to_string(v_partes, ' y '), 2), coalesce(v_quien, 'un usuario')),
            -- Cómo estaba antes de la primera corrección: una segunda corrección no lo pisa.
            'antes', coalesce(v_linea.explicacion -> 'antes',
              jsonb_build_object('origen', v_linea.explicacion ->> 'origen', 'cuenta', v_linea.cuenta, 'centro_costo', v_linea.centro_costo)))
      where id = v_linea.id;
    -- La sugerencia del modelo para esa línea no se aceptó.
    update public.sugerencias set aceptada = false where linea_id = v_linea.id and aceptada is null;
  end loop;

  if jsonb_array_length(v_cambios) = 0 then
    raise exception 'No hay ningún cambio que guardar.' using errcode = 'CC007';
  end if;

  update public.documentos
    set explicacion = jsonb_set(explicacion, '{correcciones}', coalesce(explicacion -> 'correcciones', '[]'::jsonb) || v_cambios, true)
    where id = p_documento
    returning * into v_doc;
  perform public.ciclo_anotar('documento.corregir', v_doc, jsonb_build_object(
    'cambios', (select string_agg(format('%s: de %s a %s', c ->> 'campo', c ->> 'antes', c ->> 'despues'), '; ') from jsonb_array_elements(v_cambios) c)));
end $$;

-- Una regla nueva cambia lo que el motor propondría: los documentos por revisar que toca se descartan y su
-- archivo vuelve a quedar pendiente, para procesarlo otra vez. No entra lo que ya tiene número para World Office.
create function ciclo_devolver_a_fuente(p_documentos uuid[], p_motivo text) returns jsonb
  language plpgsql
  set search_path = ''
  as $$
declare
  v_id uuid;
  v_doc public.documentos;
  v_devueltos jsonb := '[]'::jsonb;
  v_fallidos jsonb := '[]'::jsonb;
begin
  if length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Falta el motivo.' using errcode = 'CC007';
  end if;
  foreach v_id in array coalesce(p_documentos, '{}'::uuid[]) loop
    begin
      select d.* into v_doc from public.documentos d where d.id = v_id for update;
      if not found or not public.tiene_permiso(v_doc.modulo, v_doc.sede_id, 'aprobar') then
        raise exception 'No tienes permiso sobre este documento.' using errcode = '42501';
      end if;
      if v_doc.estado <> 'en_revision' or v_doc.numero is not null or v_doc.fuente_id is null then
        raise exception 'Solo se procesa otra vez un documento por revisar que viene de un archivo y todavía no tiene número.' using errcode = 'CC005';
      end if;
      update public.documentos set estado = 'descartado', motivo_descarte = trim(p_motivo) where id = v_id returning * into v_doc;
      update public.fuentes set estado = 'pendiente', procesada_en = null where id = v_doc.fuente_id;
      perform public.ciclo_anotar('documento.reprocesar', v_doc, jsonb_build_object('motivo', trim(p_motivo)));
      v_devueltos := v_devueltos || to_jsonb(v_id);
    exception when others then
      v_fallidos := v_fallidos || jsonb_build_object('id', v_id, 'motivo', sqlerrm, 'codigo', sqlstate);
    end;
  end loop;
  return jsonb_build_object('devueltos', v_devueltos, 'fallidos', v_fallidos);
end $$;

-- ---------------------------------------------------------------------------------------------
-- 4. Aprobación automática por política
-- ---------------------------------------------------------------------------------------------

-- Una sola política activa por módulo.
create unique index politicas_una_activa on politicas_aprobacion (empresa_id, modulo) where activa;

-- Lo que se propuso no cambia: solo se activa o se desactiva. Activar una apaga la anterior del mismo módulo.
create function politicas_cambio() returns trigger
  language plpgsql security definer
  set search_path = ''
  as $$
begin
  if tg_op = 'INSERT' then
    if new.modulo = 'nomina' then
      raise exception 'La nómina no se aprueba sola: pide dos pasos y dos personas.' using errcode = 'CC009';
    end if;
    return new;
  end if;
  if (new.empresa_id, new.modulo, new.confirmaciones_minimas, new.tope_centavos, new.propuesta_en) is distinct from
     (old.empresa_id, old.modulo, old.confirmaciones_minimas, old.tope_centavos, old.propuesta_en)
     or (new.propuesta_por is distinct from old.propuesta_por and new.propuesta_por is not null) then
    raise exception 'Una propuesta de aprobación automática no se edita: se propone otra.' using errcode = 'CC009';
  end if;
  if new.activa and not old.activa then
    if (select auth.uid()) is not null and (new.activada_por is distinct from (select auth.uid()) or new.activada_en is null) then
      raise exception 'La activación queda a nombre de quien la hace, con su fecha.' using errcode = 'CC009';
    end if;
    update public.politicas_aprobacion set activa = false where empresa_id = new.empresa_id and modulo = new.modulo and activa and id <> new.id;
  end if;
  return new;
end $$;

create trigger politicas_no_se_editan before insert or update on politicas_aprobacion
  for each row execute function politicas_cambio();

create function politicas_rastro() returns trigger
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_quien uuid := (select auth.uid());
  v_accion text;
begin
  if v_quien is null then return null; end if;
  if tg_op = 'INSERT' then
    v_accion := 'politica.proponer';
  elsif new.activa and not old.activa then
    v_accion := 'politica.activar';
  elsif old.activa and not new.activa then
    v_accion := 'politica.desactivar';
  else
    return null;
  end if;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (new.empresa_id, v_quien, v_accion, 'politicas_aprobacion', new.id::text,
          jsonb_build_object('modulo', new.modulo, 'confirmaciones_minimas', new.confirmaciones_minimas, 'tope_centavos', new.tope_centavos::text));
  return null;
end $$;

create trigger politicas_dejan_rastro after insert or update on politicas_aprobacion
  for each row execute function politicas_rastro();

revoke all on function politicas_cambio(), politicas_rastro() from public, anon, authenticated;

-- Las reglas de las que salió un documento: las que su explicación nombra, o la suya.
create function reglas_del_documento(p_doc public.documentos) returns uuid[]
  language sql stable
  set search_path = ''
  as $$
    select case
      when jsonb_typeof(p_doc.explicacion -> 'reglas') = 'array' and jsonb_array_length(p_doc.explicacion -> 'reglas') > 0
        then array(select r::uuid from jsonb_array_elements_text(p_doc.explicacion -> 'reglas') r)
      when p_doc.regla_id is not null then array[p_doc.regla_id]
      else '{}'::uuid[]
    end
  $$;

-- Por qué un documento NO se aprueba solo. Nulo: cumple la política activa de su módulo.
-- «security definer» porque mira las reglas, el catálogo y los documentos de todas las sedes.
create function politica_motivo(p_doc public.documentos) returns text
  language plpgsql stable security definer
  set search_path = ''
  as $$
declare
  v_politica public.politicas_aprobacion;
  v_reglas uuid[];
  v_menos integer;
begin
  if p_doc.modulo = 'nomina' then return 'La nómina no se aprueba sola: pide dos pasos y dos personas.'; end if;
  select p.* into v_politica from public.politicas_aprobacion p where p.empresa_id = p_doc.empresa_id and p.modulo = p_doc.modulo and p.activa;
  if not found then return 'Este módulo no tiene activa la aprobación automática.'; end if;
  if p_doc.clase <> 'contable' then return 'No es un documento contable.'; end if;
  -- Una sugerencia del modelo nunca cumple la política.
  if p_doc.sugerido
     or (jsonb_typeof(p_doc.explicacion -> 'sugerencias') = 'array' and jsonb_array_length(p_doc.explicacion -> 'sugerencias') > 0)
     or exists (select 1 from public.lineas l where l.documento_id = p_doc.id and l.explicacion ->> 'origen' = 'sugerencia') then
    return 'Trae una cuenta sugerida por el modelo: la revisa una persona.';
  end if;
  if p_doc.version > 1 or p_doc.numero is not null then return 'Volvió de World Office: lo revisa una persona.'; end if;
  if p_doc.tipo_documento = 'NC' then return 'Es una nota crédito: la revisa una persona.'; end if;
  if jsonb_typeof(p_doc.explicacion -> 'alertas') = 'array' and jsonb_array_length(p_doc.explicacion -> 'alertas') > 0 then
    return 'Trae algo distinto: lo revisa una persona.';
  end if;
  if jsonb_typeof(p_doc.explicacion -> 'correcciones') = 'array' and jsonb_array_length(p_doc.explicacion -> 'correcciones') > 0 then
    return 'Tiene correcciones hechas a mano.';
  end if;
  if p_doc.total_centavos > v_politica.tope_centavos then return 'Su total pasa del tope.'; end if;

  v_reglas := public.reglas_del_documento(p_doc);
  if coalesce(array_length(v_reglas, 1), 0) = 0 then return 'No salió de una regla.'; end if;
  select count(*) into v_menos from unnest(v_reglas) as u(id)
    where not exists (select 1 from public.reglas r where r.id = u.id and r.empresa_id = p_doc.empresa_id and r.activa and r.confirmaciones >= v_politica.confirmaciones_minimas);
  if v_menos > 0 then return format('Su regla todavía no se ha confirmado %s veces a mano.', v_politica.confirmaciones_minimas); end if;

  -- Proveedor conocido: está en el catálogo y una persona ya le aprobó al menos un documento.
  if p_doc.tercero is null
     or not exists (select 1 from public.catalogo_wo c where c.empresa_id = p_doc.empresa_id and c.tipo = 'tercero' and c.codigo = p_doc.tercero)
     or not exists (select 1 from public.documentos d where d.empresa_id = p_doc.empresa_id and d.tercero = p_doc.tercero and d.id <> p_doc.id
                      and d.aprobado_por is not null and not d.aprobacion_automatica and d.estado not in ('en_revision', 'descartado')) then
    return 'El proveedor no es conocido: nadie le ha aprobado todavía un documento.';
  end if;
  return null;
end $$;

-- Las transiciones de B3 y B6, más la puerta de la aprobación automática y la marca de sugerencia.
create or replace function documentos_transicion() returns trigger
  language plpgsql
  set search_path = ''
  as $$
declare
  v_motivo text;
begin
  if old.estado <> 'en_revision' and (
       new.empresa_id, new.sede_id, new.modulo, new.periodo, new.fecha, new.clase, new.tipo_documento, new.tercero, new.llave_origen, new.total_centavos
     ) is distinct from (
       old.empresa_id, old.sede_id, old.modulo, old.periodo, old.fecha, old.clase, old.tipo_documento, old.tercero, old.llave_origen, old.total_centavos
     ) then
    raise exception 'Un documento que ya salió de revisión no se edita: se corrige en una versión nueva o se reversa.' using errcode = 'CC005';
  end if;

  if old.numero is not null and (new.numero is distinct from old.numero or new.prefijo is distinct from old.prefijo) then
    raise exception 'El prefijo y el número de un documento no cambian una vez asignados.' using errcode = 'CC005';
  end if;

  -- La marca de sugerencia no se quita: aprobar, corregir o reenviar el documento la conserva.
  if old.sugerido and not new.sugerido then
    raise exception 'Un documento con una sugerencia del modelo queda marcado: la marca no se quita.' using errcode = 'CC009';
  end if;

  -- La validación (B6). Se pone mientras el documento está por revisar, a nombre de quien la da; se pierde si el
  -- documento cambia después (otro tercero, otra explicación por una corrección) o si vuelve de World Office.
  if old.estado = 'rechazado' and new.estado = 'en_revision' then
    new.validado_por := null;
    new.validado_en := null;
    new.politica_id := null;
  elsif (new.validado_por, new.validado_en) is distinct from (old.validado_por, old.validado_en) then
    if old.estado <> 'en_revision' then
      -- Lo único que puede cambiar después es el autor, cuando su perfil se borra (on delete set null).
      if not (new.validado_por is null and new.validado_en is not distinct from old.validado_en) then
        raise exception 'La validación de un documento que ya salió de revisión no cambia.' using errcode = 'CC005';
      end if;
    elsif new.validado_por is not null then
      if new.validado_en is null or new.validado_por is distinct from (select auth.uid()) then
        raise exception 'Una validación queda a nombre de quien la da, con su fecha.' using errcode = 'CC008';
      end if;
    elsif new.validado_en is not null then
      raise exception 'Una validación queda a nombre de quien la da, con su fecha.' using errcode = 'CC008';
    end if;
  elsif old.estado = 'en_revision' and new.estado = 'en_revision' and old.validado_en is not null
        and (new.tercero is distinct from old.tercero or new.explicacion is distinct from old.explicacion or new.total_centavos is distinct from old.total_centavos) then
    new.validado_por := null;
    new.validado_en := null;
  end if;

  -- Bajo qué política se aprobó solo: se escribe únicamente al aprobarse solo, y después no cambia.
  if new.politica_id is distinct from old.politica_id and new.politica_id is not null
     and not (old.estado = 'en_revision' and new.estado = 'aprobado' and new.aprobacion_automatica) then
    raise exception 'La política de un documento solo se anota cuando se aprueba solo.' using errcode = 'CC009';
  end if;

  if new.estado is distinct from old.estado then
    if not (
         (old.estado = 'en_revision' and new.estado in ('aprobado', 'descartado'))
      or (old.estado = 'aprobado' and new.estado = 'en_cola')
      or (old.estado = 'en_cola' and new.estado in ('confirmado', 'rechazado', 'incierto'))
      or (old.estado = 'incierto' and new.estado in ('confirmado', 'en_cola', 'rechazado'))
      or (old.estado = 'rechazado' and new.estado = 'en_revision')
      or (old.estado = 'confirmado' and new.estado = 'reversado')
    ) then
      raise exception 'Un documento no pasa de % a %.', old.estado, new.estado using errcode = 'CC005';
    end if;

    -- Nómina: dos pasos. Primero la valida quien revisa; después la autoriza la dueña, que no puede ser la misma persona.
    if new.modulo = 'nomina' and old.estado = 'en_revision' and new.estado = 'aprobado' then
      if new.validado_por is null or new.validado_en is null then
        raise exception 'La nómina pide dos pasos: primero la valida el contador y después la autoriza la dueña. A este comprobante le falta la validación.' using errcode = 'CC008';
      end if;
      if new.aprobacion_automatica or new.aprobado_por is null then
        raise exception 'La nómina no se aprueba sola: la autoriza la dueña.' using errcode = 'CC008';
      end if;
      if not exists (select 1 from public.perfiles p where p.id = new.aprobado_por and p.rol = 'dueno' and p.activo) then
        raise exception 'La nómina ya está validada: el segundo paso, autorizarla, lo da la dueña.' using errcode = 'CC008';
      end if;
      if new.aprobado_por = new.validado_por then
        raise exception 'Quien autoriza la nómina no puede ser quien la validó: hacen falta dos personas.' using errcode = 'CC008';
      end if;
    end if;

    -- Aprobación automática: solo lo que cumple la política activa de su módulo, y queda dicho bajo cuál.
    -- Vale para la función del ciclo y para cualquier escritura directa por la API.
    if old.estado = 'en_revision' and new.estado = 'aprobado' then
      if new.aprobacion_automatica then
        v_motivo := public.politica_motivo(new);
        if v_motivo is not null then
          raise exception 'Este documento no se aprueba solo. %', v_motivo using errcode = 'CC009';
        end if;
        if new.aprobado_por is not null or new.aprobado_en is null
           or new.politica_id is distinct from (select p.id from public.politicas_aprobacion p where p.empresa_id = new.empresa_id and p.modulo = new.modulo and p.activa) then
          raise exception 'Una aprobación automática no lleva el nombre de nadie y dice bajo qué política se dio.' using errcode = 'CC009';
        end if;
      elsif new.politica_id is not null then
        raise exception 'Solo una aprobación automática nombra una política.' using errcode = 'CC009';
      end if;
    end if;
  elsif old.estado in ('confirmado', 'reversado', 'descartado')
        and (to_jsonb(new) - 'actualizado_en') is distinct from (to_jsonb(old) - 'actualizado_en') then
    raise exception 'Un documento ya enviado no se edita ni se borra: solo se reversa.' using errcode = 'CC005';
  end if;
  return new;
end $$;

-- Lo que deja una aprobación: si la dio una persona y el documento no traía correcciones, cada regla de la que
-- salió gana una confirmación (la política exige un mínimo de confirmaciones a mano); y las sugerencias del
-- modelo que seguían en el documento quedan como aceptadas.
create function documentos_tras_aprobar() returns trigger
  language plpgsql security definer
  set search_path = ''
  as $$
begin
  if old.estado = 'en_revision' and new.estado = 'aprobado' then
    if not new.aprobacion_automatica and new.version = 1
       and not (jsonb_typeof(new.explicacion -> 'correcciones') = 'array' and jsonb_array_length(new.explicacion -> 'correcciones') > 0) then
      update public.reglas set confirmaciones = confirmaciones + 1
        where empresa_id = new.empresa_id and id = any (public.reglas_del_documento(new));
    end if;
    update public.sugerencias set aceptada = true where documento_id = new.id and aceptada is null;
  end if;
  return null;
end $$;

create trigger documentos_al_aprobar after update of estado on documentos
  for each row execute function documentos_tras_aprobar();

revoke all on function documentos_tras_aprobar() from public, anon, authenticated;

-- Aprueba solo lo que cumple la política activa del módulo. La llama el servidor después de procesar y cuando
-- la dueña activa una política. «security definer»: la aprobación es del sistema, no de quien oprime el botón;
-- por eso no deja pasar nada que `politica_motivo` no deje, y solo toca documentos de sedes donde quien llama
-- carga o aprueba. Cada documento va en su subtransacción.
create function ciclo_aprobar_por_politica(p_modulo text) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_politica public.politicas_aprobacion;
  v_doc public.documentos;
  v_numero bigint;
  v_aprobados jsonb := '[]'::jsonb;
  v_total bigint := 0;
begin
  if v_empresa is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  select p.* into v_politica from public.politicas_aprobacion p where p.empresa_id = v_empresa and p.modulo = p_modulo and p.activa;
  if not found then
    return jsonb_build_object('aprobados', v_aprobados, 'total_centavos', '0');
  end if;

  for v_doc in
    select d.* from public.documentos d
    where d.empresa_id = v_empresa and d.modulo = p_modulo and d.estado = 'en_revision'
      and (public.tiene_permiso(d.modulo, d.sede_id, 'cargar') or public.tiene_permiso(d.modulo, d.sede_id, 'aprobar'))
    order by d.fecha, d.id
    for update skip locked
  loop
    begin
      if public.politica_motivo(v_doc) is not null then continue; end if;
      v_numero := public.ciclo_siguiente_numero(v_doc.empresa_id, v_doc.tipo_documento, 'PLT');
      update public.documentos
        set estado = 'aprobado', aprobado_por = null, aprobado_en = now(), aprobacion_automatica = true, politica_id = v_politica.id,
            prefijo = coalesce(prefijo, 'PLT'), numero = v_numero
        where id = v_doc.id
        returning * into v_doc;
      perform public.ciclo_anotar('documento.aprobar_solo', v_doc, jsonb_build_object(
        'confirmaciones_minimas', v_politica.confirmaciones_minimas, 'tope_centavos', v_politica.tope_centavos::text));
      v_aprobados := v_aprobados || to_jsonb(v_doc.id);
      v_total := v_total + v_doc.total_centavos;
    exception when others then
      null; -- el que no se pudo aprobar solo (periodo cerrado, por ejemplo) queda por revisar
    end;
  end loop;
  return jsonb_build_object('aprobados', v_aprobados, 'total_centavos', v_total::text);
end $$;

-- Cuántos documentos por revisar cumplirían una política con estos números, sin aprobar nada: es lo que ve la
-- dueña antes de activarla. Solo cuenta lo que quien pregunta puede ver.
create function politica_cuantos_cumplen(p_politica uuid) returns integer
  language plpgsql stable security definer
  set search_path = ''
  as $$
declare
  v_politica public.politicas_aprobacion;
  v_cuantos integer := 0;
  v_doc public.documentos;
  v_reglas uuid[];
begin
  select p.* into v_politica from public.politicas_aprobacion p where p.id = p_politica and p.empresa_id = public.mi_empresa();
  if not found or not public.tiene_permiso(v_politica.modulo, null, 'ver') then return 0; end if;
  for v_doc in select d.* from public.documentos d where d.empresa_id = v_politica.empresa_id and d.modulo = v_politica.modulo and d.estado = 'en_revision' loop
    v_reglas := public.reglas_del_documento(v_doc);
    if v_doc.clase = 'contable' and not v_doc.sugerido and v_doc.version = 1 and v_doc.numero is null and v_doc.tipo_documento <> 'NC'
       and coalesce(jsonb_array_length(case when jsonb_typeof(v_doc.explicacion -> 'alertas') = 'array' then v_doc.explicacion -> 'alertas' end), 0) = 0
       and coalesce(jsonb_array_length(case when jsonb_typeof(v_doc.explicacion -> 'correcciones') = 'array' then v_doc.explicacion -> 'correcciones' end), 0) = 0
       and v_doc.total_centavos <= v_politica.tope_centavos
       and coalesce(array_length(v_reglas, 1), 0) > 0
       and not exists (select 1 from unnest(v_reglas) as u(id) where not exists (
             select 1 from public.reglas r where r.id = u.id and r.activa and r.confirmaciones >= v_politica.confirmaciones_minimas))
       and exists (select 1 from public.catalogo_wo c where c.empresa_id = v_doc.empresa_id and c.tipo = 'tercero' and c.codigo = v_doc.tercero)
       and exists (select 1 from public.documentos d where d.empresa_id = v_doc.empresa_id and d.tercero = v_doc.tercero and d.id <> v_doc.id
                     and d.aprobado_por is not null and not d.aprobacion_automatica and d.estado not in ('en_revision', 'descartado')) then
      v_cuantos := v_cuantos + 1;
    end if;
  end loop;
  return v_cuantos;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 5. Primer uso guiado
-- ---------------------------------------------------------------------------------------------

-- Quién ya vio su primer uso guiado. Sin fila: todavía no. Cada quien escribe solo la suya.
create table primeros_usos (
  perfil_id uuid primary key references perfiles (id) on delete cascade,
  visto_en timestamptz not null default now()
);
alter table primeros_usos enable row level security;
revoke all on table primeros_usos from anon;
grant all on table primeros_usos to service_role;
grant select, insert, update, delete on table primeros_usos to authenticated;

create policy primeros_usos_leer on primeros_usos for select to authenticated
  using (perfil_id = (select quien_mira()));
create policy primeros_usos_marcar on primeros_usos for insert to authenticated
  with check (perfil_id = (select auth.uid()));
create policy primeros_usos_cambiar on primeros_usos for update to authenticated
  using (perfil_id = (select auth.uid())) with check (perfil_id = (select auth.uid()));
create policy primeros_usos_repetir on primeros_usos for delete to authenticated
  using (perfil_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- En la vista como otra persona no se escribe nada, en ninguna tabla
-- ---------------------------------------------------------------------------------------------
-- Políticas restrictivas: se suman con «y» a las de cada tabla. Las funciones «security definer» que escriben
-- (abrir una sede, aprobar por política) se niegan por su cuenta: la primera exige el rol de dueña, que en la
-- vista no se tiene; la segunda lo comprueba al entrar.
do $$
declare
  tabla text;
begin
  for tabla in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
  loop
    execute format('create policy sin_insertar_en_vista on public.%I as restrictive for insert to authenticated with check (not (select public.en_vista()))', tabla);
    execute format('create policy sin_cambiar_en_vista on public.%I as restrictive for update to authenticated using (not (select public.en_vista()))', tabla);
    execute format('create policy sin_borrar_en_vista on public.%I as restrictive for delete to authenticated using (not (select public.en_vista()))', tabla);
  end loop;
end $$;

revoke all on function documentos_marca_sugerido(), ciclo_guardar_sugerencias(text, jsonb), ciclo_devolver_a_fuente(uuid[], text),
  reglas_del_documento(documentos), politica_motivo(documentos), ciclo_aprobar_por_politica(text), politica_cuantos_cumplen(uuid) from public, anon;
grant execute on function ciclo_guardar_sugerencias(text, jsonb), ciclo_devolver_a_fuente(uuid[], text),
  reglas_del_documento(documentos), politica_motivo(documentos), ciclo_aprobar_por_politica(text), politica_cuantos_cumplen(uuid) to authenticated, service_role;
