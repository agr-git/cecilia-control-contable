-- B2 · Accesos: quién lee y quién escribe cada fila. Los permisos se hacen cumplir aquí, no en la pantalla.
-- Regla uniforme: cada fila de negocio tiene módulo y sede, y cada acción exige un permiso sobre ese par.
--   leer → ver · cargar una fuente → cargar · aprobar o corregir → aprobar · cerrar un periodo → cerrar
-- No hay excepción por rol para los datos: la nómina la lee quien tenga permiso sobre el módulo nomina,
-- sea quien sea. El rol solo decide dos cosas: la dueña administra perfiles y permisos, y la bitácora la
-- leen la dueña y el contador.
-- Un usuario desactivado (perfiles.activo = false) no tiene ningún permiso desde la consulta siguiente.

-- ---------------------------------------------------------------------------------------------
-- Funciones de identidad. «security definer» para que las políticas no se llamen a sí mismas.
-- ---------------------------------------------------------------------------------------------

-- El perfil de quien consulta, si está activo. Nulo si no ha ingresado o fue desactivado.
create function mi_perfil() returns perfiles
  language sql stable security definer
  set search_path = ''
  as $$ select p from public.perfiles p where p.id = (select auth.uid()) and p.activo $$;

create function mi_empresa() returns uuid
  language sql stable security definer
  set search_path = ''
  as $$ select p.empresa_id from public.perfiles p where p.id = (select auth.uid()) and p.activo $$;

create function mi_rol() returns text
  language sql stable security definer
  set search_path = ''
  as $$ select p.rol from public.perfiles p where p.id = (select auth.uid()) and p.activo $$;

-- ¿Quien consulta puede hacer `accion` en `modulo` para la sede de la fila?
-- Un permiso con sede nula vale para todas las sedes.
-- Una fila sin sede (de toda la empresa, como las recetas) la lee quien tenga «ver» sobre el módulo en
-- cualquier sede; para cargarla, aprobarla o cerrarla hace falta el permiso sobre todas las sedes.
create function tiene_permiso(modulo text, sede uuid, accion text) returns boolean
  language sql stable security definer
  set search_path = ''
  as $$
    select exists (
      select 1
      from public.permisos pe
      join public.perfiles pf on pf.id = pe.perfil_id
      where pe.perfil_id = (select auth.uid())
        and pf.activo
        and pe.empresa_id = pf.empresa_id
        and pe.modulo = tiene_permiso.modulo
        and pe.accion = tiene_permiso.accion
        and (pe.sede_id is null
          or pe.sede_id = tiene_permiso.sede
          or (tiene_permiso.sede is null and tiene_permiso.accion = 'ver'))
    )
  $$;

-- ¿Quien consulta tiene algún permiso en esa sede? Decide qué sedes ve.
create function trabaja_en(sede uuid) returns boolean
  language sql stable security definer
  set search_path = ''
  as $$
    select exists (
      select 1
      from public.permisos pe
      join public.perfiles pf on pf.id = pe.perfil_id
      where pe.perfil_id = (select auth.uid()) and pf.activo
        and (pe.sede_id is null or pe.sede_id = trabaja_en.sede)
    )
  $$;

-- El mismo permiso, visto desde lo que cuelga de un documento: líneas, cola, comentarios y sugerencias.
create function puede_en_documento(documento uuid, accion text) returns boolean
  language sql stable security definer
  set search_path = ''
  as $$
    select coalesce((
      select d.empresa_id = public.mi_empresa() and public.tiene_permiso(d.modulo, d.sede_id, puede_en_documento.accion)
      from public.documentos d where d.id = puede_en_documento.documento
    ), false)
  $$;

-- Quien carga puede proponer sobre un documento mientras siga por revisar; después, solo quien aprueba.
create function puede_proponer_en(documento uuid) returns boolean
  language sql stable security definer
  set search_path = ''
  as $$
    select coalesce((
      select d.empresa_id = public.mi_empresa() and d.estado = 'en_revision'
         and public.tiene_permiso(d.modulo, d.sede_id, 'cargar')
      from public.documentos d where d.id = puede_proponer_en.documento
    ), false)
  $$;

-- Lista de usuarios para la pantalla de ingreso del demo: es lo único que se lee sin sesión.
-- Solo usuarios activos con correo ficticio (.test). No trae nada con qué entrar: la contraseña del demo
-- vive en el servidor y nunca viaja al navegador.
create function usuarios_del_demo() returns table (id uuid, nombre text, correo text, rol text, sede text)
  language sql stable security definer
  set search_path = ''
  as $$
    select p.id, p.nombre, p.correo, p.rol, s.nombre
    from public.perfiles p
    left join public.sedes s on s.id = p.sede_id
    where p.activo and p.correo like '%.test'
    order by case p.rol when 'dueno' then 1 when 'contador' then 2 else 3 end, p.creado_en, p.nombre
  $$;

revoke all on function mi_perfil(), mi_empresa(), mi_rol(), tiene_permiso(text, uuid, text), trabaja_en(uuid),
  puede_en_documento(uuid, text), puede_proponer_en(uuid), usuarios_del_demo() from public, anon;
grant execute on function mi_perfil(), mi_empresa(), mi_rol(), tiene_permiso(text, uuid, text), trabaja_en(uuid),
  puede_en_documento(uuid, text), puede_proponer_en(uuid), usuarios_del_demo() to authenticated, service_role;
grant execute on function usuarios_del_demo() to anon;

-- ---------------------------------------------------------------------------------------------
-- Empresa, sedes, perfiles y permisos
-- ---------------------------------------------------------------------------------------------

create policy empresas_leer on empresas for select to authenticated
  using (id = (select mi_empresa()));

create policy sedes_leer on sedes for select to authenticated
  using (empresa_id = (select mi_empresa()) and trabaja_en(id));
create policy sedes_abrir on sedes for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and (select mi_rol()) = 'dueno');
create policy sedes_cambiar on sedes for update to authenticated
  using (empresa_id = (select mi_empresa()) and (select mi_rol()) = 'dueno')
  with check (empresa_id = (select mi_empresa()) and (select mi_rol()) = 'dueno');

-- Cada quien lee su perfil; la dueña y el contador leen los de la empresa (la bitácora muestra nombres).
-- Solo la dueña escribe. Un perfil no se borra: se desactiva.
create policy perfiles_leer on perfiles for select to authenticated
  using (id = (select auth.uid()) or (empresa_id = (select mi_empresa()) and (select mi_rol()) in ('dueno', 'contador')));
create policy perfiles_crear on perfiles for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and (select mi_rol()) = 'dueno');
create policy perfiles_cambiar on perfiles for update to authenticated
  using (empresa_id = (select mi_empresa()) and (select mi_rol()) = 'dueno')
  with check (empresa_id = (select mi_empresa()) and (select mi_rol()) = 'dueno');

-- Cada quien lee sus permisos; solo la dueña lee y escribe los de todos.
create policy permisos_leer on permisos for select to authenticated
  using (perfil_id = (select auth.uid()) or (empresa_id = (select mi_empresa()) and (select mi_rol()) = 'dueno'));
create policy permisos_dar on permisos for insert to authenticated
  with check (
    empresa_id = (select mi_empresa()) and (select mi_rol()) = 'dueno'
    and exists (select 1 from perfiles pf where pf.id = perfil_id and pf.empresa_id = permisos.empresa_id)
    and (sede_id is null or exists (select 1 from sedes s where s.id = sede_id and s.empresa_id = permisos.empresa_id))
  );
create policy permisos_cambiar on permisos for update to authenticated
  using (empresa_id = (select mi_empresa()) and (select mi_rol()) = 'dueno')
  with check (
    empresa_id = (select mi_empresa()) and (select mi_rol()) = 'dueno'
    and exists (select 1 from perfiles pf where pf.id = perfil_id and pf.empresa_id = permisos.empresa_id)
    and (sede_id is null or exists (select 1 from sedes s where s.id = sede_id and s.empresa_id = permisos.empresa_id))
  );
create policy permisos_quitar on permisos for delete to authenticated
  using (empresa_id = (select mi_empresa()) and (select mi_rol()) = 'dueno');

-- ---------------------------------------------------------------------------------------------
-- Catálogo, parámetros y reglas
-- ---------------------------------------------------------------------------------------------

create policy catalogo_leer on catalogo_wo for select to authenticated
  using (empresa_id = (select mi_empresa()));
create policy catalogo_crear on catalogo_wo for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and (select mi_rol()) in ('dueno', 'contador'));
create policy catalogo_cambiar on catalogo_wo for update to authenticated
  using (empresa_id = (select mi_empresa()) and (select mi_rol()) in ('dueno', 'contador'))
  with check (empresa_id = (select mi_empresa()) and (select mi_rol()) in ('dueno', 'contador'));

-- Un parámetro no se edita ni se borra (B1): solo se agrega una vigencia nueva, a nombre de quien la agrega.
create policy parametros_leer on parametros for select to authenticated
  using (empresa_id = (select mi_empresa()));
create policy parametros_agregar on parametros for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and (select mi_rol()) in ('dueno', 'contador') and creado_por = (select auth.uid()));

create policy reglas_leer on reglas for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, null, 'ver'));
create policy reglas_crear on reglas for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, null, 'aprobar'));
create policy reglas_cambiar on reglas for update to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, null, 'aprobar'))
  with check (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, null, 'aprobar'));

-- ---------------------------------------------------------------------------------------------
-- Fuentes, documentos, líneas y periodos
-- ---------------------------------------------------------------------------------------------

create policy fuentes_leer on fuentes for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, sede_id, 'ver'));
create policy fuentes_cargar on fuentes for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, sede_id, 'cargar') and cargada_por = (select auth.uid()));
create policy fuentes_procesar on fuentes for update to authenticated
  using (empresa_id = (select mi_empresa()) and (tiene_permiso(modulo, sede_id, 'cargar') or tiene_permiso(modulo, sede_id, 'aprobar')))
  with check (empresa_id = (select mi_empresa()) and (tiene_permiso(modulo, sede_id, 'cargar') or tiene_permiso(modulo, sede_id, 'aprobar')));
-- De una fuente cargada solo cambia su estado: el contenido y su huella no se tocan.
revoke update on table fuentes from authenticated;
grant update (estado, procesada_en) on table fuentes to authenticated;

create policy documentos_leer on documentos for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, sede_id, 'ver'));
-- Quien carga puede dejar un documento por revisar, nunca uno ya aprobado.
create policy documentos_proponer on documentos for insert to authenticated
  with check (
    empresa_id = (select mi_empresa())
    and (tiene_permiso(modulo, sede_id, 'aprobar')
      or (tiene_permiso(modulo, sede_id, 'cargar') and estado = 'en_revision'
          and aprobado_por is null and aprobado_en is null and not aprobacion_automatica))
  );
create policy documentos_aprobar on documentos for update to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, sede_id, 'aprobar'))
  with check (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, sede_id, 'aprobar'));

create policy lineas_leer on lineas for select to authenticated
  using (puede_en_documento(documento_id, 'ver'));
create policy lineas_proponer on lineas for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and (puede_en_documento(documento_id, 'aprobar') or puede_proponer_en(documento_id)));
create policy lineas_corregir on lineas for update to authenticated
  using (puede_en_documento(documento_id, 'aprobar'))
  with check (empresa_id = (select mi_empresa()) and puede_en_documento(documento_id, 'aprobar'));
create policy lineas_quitar on lineas for delete to authenticated
  using (puede_en_documento(documento_id, 'aprobar'));

create policy periodos_leer on periodos for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, sede_id, 'ver'));
create policy periodos_abrir on periodos for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, sede_id, 'cerrar'));
create policy periodos_cerrar on periodos for update to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, sede_id, 'cerrar'))
  with check (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, sede_id, 'cerrar'));

-- ---------------------------------------------------------------------------------------------
-- Excepciones, cola de salida, comentarios, políticas y sugerencias
-- ---------------------------------------------------------------------------------------------

create policy excepciones_leer on excepciones for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, sede_id, 'ver'));
create policy excepciones_abrir on excepciones for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and (tiene_permiso(modulo, sede_id, 'cargar') or tiene_permiso(modulo, sede_id, 'aprobar')));
create policy excepciones_resolver on excepciones for update to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, sede_id, 'aprobar'))
  with check (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, sede_id, 'aprobar'));

-- A la cola solo llega quien aprueba; la puerta 5 (B1) exige además la aprobación registrada.
create policy cola_leer on cola_salida for select to authenticated
  using (puede_en_documento(documento_id, 'ver'));
create policy cola_encolar on cola_salida for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and puede_en_documento(documento_id, 'aprobar'));
create policy cola_actualizar on cola_salida for update to authenticated
  using (puede_en_documento(documento_id, 'aprobar'))
  with check (empresa_id = (select mi_empresa()) and puede_en_documento(documento_id, 'aprobar'));

create policy comentarios_leer on comentarios for select to authenticated
  using (puede_en_documento(documento_id, 'ver'));
create policy comentarios_escribir on comentarios for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and puede_en_documento(documento_id, 'ver') and autor = (select auth.uid()));

-- La política la propone quien aprueba en todas las sedes (el contador) y la activa la dueña.
create policy politicas_leer on politicas_aprobacion for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, null, 'ver'));
create policy politicas_proponer on politicas_aprobacion for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, null, 'aprobar') and not activa and propuesta_por = (select auth.uid()));
create policy politicas_activar on politicas_aprobacion for update to authenticated
  using (empresa_id = (select mi_empresa()) and (select mi_rol()) = 'dueno')
  with check (empresa_id = (select mi_empresa()) and (select mi_rol()) = 'dueno');

create policy sugerencias_leer on sugerencias for select to authenticated
  using (documento_id is not null and puede_en_documento(documento_id, 'ver'));
create policy sugerencias_guardar on sugerencias for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and documento_id is not null
    and (puede_en_documento(documento_id, 'aprobar') or puede_proponer_en(documento_id)));
create policy sugerencias_responder on sugerencias for update to authenticated
  using (documento_id is not null and puede_en_documento(documento_id, 'aprobar'))
  with check (empresa_id = (select mi_empresa()) and documento_id is not null and puede_en_documento(documento_id, 'aprobar'));

-- ---------------------------------------------------------------------------------------------
-- Bitácora
-- ---------------------------------------------------------------------------------------------

-- Cualquier sesión deja su rastro, solo a su propio nombre. La leen la dueña y el contador.
-- Nadie la actualiza ni la borra: esos permisos se quitaron en B1, también a la llave de servicio.
create policy bitacora_anotar on bitacora for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and quien = (select auth.uid()));
create policy bitacora_leer on bitacora for select to authenticated
  using (empresa_id = (select mi_empresa()) and (select mi_rol()) in ('dueno', 'contador'));

-- Cada cambio de accesos deja bitácora desde la base, para que no dependa de que la pantalla se acuerde.
-- Solo anota cuando hay una sesión: la siembra y las migraciones no dejan rastro.
create function rastro_de_accesos() returns trigger
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  quien uuid := (select auth.uid());
  accion text;
begin
  if quien is null then return null; end if;

  if tg_table_name = 'permisos' then
    if tg_op = 'DELETE' then
      insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
      values (old.empresa_id, quien, 'permiso.quitar', 'permisos', old.id::text, jsonb_build_object(
        'usuario', (select p.nombre from public.perfiles p where p.id = old.perfil_id), 'perfil_id', old.perfil_id,
        'modulo', old.modulo, 'sede', coalesce((select s.nombre from public.sedes s where s.id = old.sede_id), 'Todas las sedes'),
        'permiso', old.accion));
    else
      insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
      values (new.empresa_id, quien, case tg_op when 'INSERT' then 'permiso.dar' else 'permiso.cambiar' end, 'permisos', new.id::text, jsonb_build_object(
        'usuario', (select p.nombre from public.perfiles p where p.id = new.perfil_id), 'perfil_id', new.perfil_id,
        'modulo', new.modulo, 'sede', coalesce((select s.nombre from public.sedes s where s.id = new.sede_id), 'Todas las sedes'),
        'permiso', new.accion));
    end if;
    return null;
  end if;

  -- perfiles
  if tg_op = 'INSERT' then
    accion := 'usuario.crear';
  elsif old.activo and not new.activo then
    accion := 'usuario.desactivar';
  elsif not old.activo and new.activo then
    accion := 'usuario.reactivar';
  else
    accion := 'usuario.cambiar';
  end if;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (new.empresa_id, quien, accion, 'perfiles', new.id::text, jsonb_build_object(
    'usuario', new.nombre, 'correo', new.correo, 'rol', new.rol,
    'sede', (select s.nombre from public.sedes s where s.id = new.sede_id)));
  return null;
end $$;

revoke all on function rastro_de_accesos() from public, anon, authenticated;

create trigger permisos_dejan_rastro after insert or update or delete on permisos
  for each row execute function rastro_de_accesos();
create trigger perfiles_dejan_rastro after insert or update on perfiles
  for each row execute function rastro_de_accesos();
