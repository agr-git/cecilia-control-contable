-- B3 · Columna vertebral: el ciclo del documento, la cola de salida y las tablas propias del servidor doble.
-- Las funciones `ciclo_*` son las únicas que cambian el estado de un documento. Corren con la identidad de
-- quien las llama (security invoker): la seguridad por fila de B2 sigue decidiendo qué filas toca cada quien.
-- Cada una valida permiso, estado, cuadre y periodo abierto, y deja su rastro en la bitácora en la misma transacción.
-- Códigos propios nuevos:
--   CC005 un documento ya enviado no se edita, o la transición de estado no existe
--   CC006 el periodo no se puede cerrar todavía
--   CC007 a una transición le falta un dato o trae uno que no sirve

-- ---------------------------------------------------------------------------------------------
-- Puertas del ciclo
-- ---------------------------------------------------------------------------------------------

-- Numeración determinista: un prefijo que solo usa la plataforma y un número que no se repite por tipo.
-- Es lo que hace que un reenvío choque con DUPLICATE_KEY en World Office (supuesto: que la API deje fijarlos).
create unique index documentos_numeracion on documentos (empresa_id, tipo_documento, prefijo, numero) where numero is not null;

-- Un documento no se borra desde la API, en ningún estado: se descarta o se reversa.
-- Solo la conexión de migraciones puede borrar (la siembra y la limpieza de las pruebas).
revoke delete, truncate on table documentos from anon, authenticated, service_role;

-- Las transiciones de docs/tecnico.md, «Ciclo del documento y cola de salida». Cualquier otra se rechaza.
-- Fuera de «por revisar», el contenido contable del documento no cambia; confirmado, solo puede reversarse.
create function documentos_transicion() returns trigger
  language plpgsql
  set search_path = ''
  as $$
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
  elsif old.estado in ('confirmado', 'reversado', 'descartado')
        and (to_jsonb(new) - 'actualizado_en') is distinct from (to_jsonb(old) - 'actualizado_en') then
    raise exception 'Un documento ya enviado no se edita ni se borra: solo se reversa.' using errcode = 'CC005';
  end if;
  return new;
end $$;

-- Corre después de «documentos_en_periodo_abierto» (orden alfabético): un periodo cerrado manda primero.
create trigger documentos_transiciones before update on documentos
  for each row execute function documentos_transicion();

-- Las líneas solo cambian mientras el documento está por revisar.
-- Un borrado que llega en cascada desde el documento o la empresa (profundidad mayor que 1) sí pasa: quien
-- puede borrar al padre es solo la conexión de migraciones.
create function lineas_solo_en_revision() returns trigger
  language plpgsql
  set search_path = ''
  as $$
declare
  v_documento uuid := case when tg_op = 'DELETE' then old.documento_id else new.documento_id end;
  v_estado text;
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;
  select d.estado into v_estado from public.documentos d where d.id = v_documento;
  if v_estado is not null and v_estado <> 'en_revision' then
    raise exception 'Las líneas de un documento que ya salió de revisión no cambian.' using errcode = 'CC005';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger lineas_solo_si_en_revision before insert or update or delete on lineas
  for each row execute function lineas_solo_en_revision();

-- ---------------------------------------------------------------------------------------------
-- Piezas comunes del ciclo
-- ---------------------------------------------------------------------------------------------

-- El siguiente número de un tipo de documento. «security definer» porque debe ver los números de todas las
-- sedes, también las que quien aprueba no ve. No devuelve nada más que un número.
create function ciclo_siguiente_numero(p_empresa uuid, p_tipo text, p_prefijo text) returns bigint
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_numero bigint;
begin
  if p_empresa is distinct from public.mi_empresa() then
    raise exception 'Sin permiso.' using errcode = '42501';
  end if;
  -- Un candado por empresa y tipo, hasta el final de la transacción: dos aprobaciones a la vez no toman el mismo número.
  perform pg_advisory_xact_lock(hashtextextended(p_empresa::text || ':' || p_tipo || ':' || p_prefijo, 0));
  select coalesce(max(d.numero), 0) + 1 into v_numero
    from public.documentos d
    where d.empresa_id = p_empresa and d.tipo_documento = p_tipo and d.prefijo = p_prefijo;
  return v_numero;
end $$;

-- Rastro de una transición, a nombre de quien la hace.
create function ciclo_anotar(p_accion text, p_doc public.documentos, p_extra jsonb default '{}'::jsonb) returns void
  language sql
  set search_path = ''
  as $$
    insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
    values (p_doc.empresa_id, (select auth.uid()), p_accion, 'documentos', p_doc.id::text,
      jsonb_build_object(
        'modulo', p_doc.modulo,
        'sede', (select s.nombre from public.sedes s where s.id = p_doc.sede_id),
        'documento', p_doc.tipo_documento || ' ' || coalesce(p_doc.prefijo || '-' || p_doc.numero::text, 'sin número'),
        'tercero', p_doc.tercero,
        'total_centavos', p_doc.total_centavos::text,
        'version', p_doc.version
      ) || coalesce(p_extra, '{}'::jsonb))
  $$;

-- ---------------------------------------------------------------------------------------------
-- De la fuente al documento por revisar
-- ---------------------------------------------------------------------------------------------

-- Guarda lo que devolvió un motor: documentos por revisar con sus líneas, excepciones y el estado de cada fuente.
-- Cada propuesta va en su propia subtransacción: una que falla (periodo cerrado, llave repetida) no frena al resto.
create function ciclo_guardar_resultado(p_modulo text, p_propuestas jsonb, p_excepciones jsonb) returns jsonb
  language plpgsql
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_item jsonb;
  v_id uuid;
  v_fuente uuid;
  v_debitos numeric;
  v_propuestas integer := 0;
  v_excepciones integer := 0;
  v_avisos jsonb := '[]'::jsonb;
  v_nombre text;
begin
  if v_empresa is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_propuestas, '[]'::jsonb)) loop
    v_fuente := nullif(v_item ->> 'fuente_id', '')::uuid;
    select f.nombre into v_nombre from public.fuentes f where f.id = v_fuente;
    begin
      v_id := gen_random_uuid();
      insert into public.documentos (id, empresa_id, sede_id, modulo, periodo, fecha, clase, tipo_documento, tercero, estado,
                                     llave_origen, fuente_id, regla_id, explicacion, total_centavos, creado_por)
      values (v_id, v_empresa, (v_item ->> 'sede_id')::uuid, p_modulo, v_item ->> 'periodo', (v_item ->> 'fecha')::date,
              v_item ->> 'clase', v_item ->> 'tipo_documento', v_item ->> 'tercero', 'en_revision',
              v_item ->> 'llave_origen', v_fuente, nullif(v_item ->> 'regla_id', '')::uuid,
              coalesce(v_item -> 'explicacion', '{}'::jsonb), (v_item ->> 'total_centavos')::bigint, (select auth.uid()));

      insert into public.lineas (empresa_id, documento_id, orden, cuenta, tercero, centro_costo, descripcion, debito_centavos, credito_centavos, explicacion)
      select v_empresa, v_id, l.orden::integer, l.linea ->> 'cuenta', l.linea ->> 'tercero', l.linea ->> 'centro_costo', l.linea ->> 'descripcion',
             (l.linea ->> 'debito_centavos')::bigint, (l.linea ->> 'credito_centavos')::bigint, coalesce(l.linea -> 'explicacion', '{}'::jsonb)
      from jsonb_array_elements(coalesce(v_item -> 'lineas', '[]'::jsonb)) with ordinality as l(linea, orden);

      -- Puerta 3, sin esperar al final de la transacción: un documento contable descuadrado no se guarda.
      perform public.comprobar_cuadre(v_id);
      if v_item ->> 'clase' = 'contable' then
        select coalesce(sum(l.debito_centavos), 0) into v_debitos from public.lineas l where l.documento_id = v_id;
        if v_debitos <> (v_item ->> 'total_centavos')::bigint or v_debitos = 0 then
          raise exception 'El total del documento no es la suma de sus débitos.' using errcode = 'CC001';
        end if;
      end if;

      update public.fuentes set estado = 'procesada', procesada_en = now() where id = v_fuente;
      v_propuestas := v_propuestas + 1;
    exception
      when unique_violation then
        -- La llave de origen ya tiene documento: no se propone otra vez.
        update public.fuentes set estado = 'procesada', procesada_en = now() where id = v_fuente;
        v_avisos := v_avisos || to_jsonb(format('%s ya tenía un documento con el mismo origen: no se propuso otra vez.', coalesce(v_nombre, 'Una fuente')));
      when sqlstate 'CC003' then
        v_avisos := v_avisos || to_jsonb(format('%s no se propuso: el periodo %s está cerrado para esta sede.', coalesce(v_nombre, 'Una fuente'), v_item ->> 'periodo'));
      when sqlstate 'CC001' then
        update public.fuentes set estado = 'con_error', procesada_en = now() where id = v_fuente;
        v_avisos := v_avisos || to_jsonb(format('%s no se guardó: el documento propuesto no cuadra.', coalesce(v_nombre, 'Una fuente')));
    end;
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(p_excepciones, '[]'::jsonb)) loop
    v_fuente := nullif(v_item ->> 'fuente_id', '')::uuid;
    if not exists (select 1 from public.excepciones x where x.empresa_id = v_empresa and x.llave = v_item ->> 'llave' and x.estado = 'abierta') then
      insert into public.excepciones (empresa_id, sede_id, modulo, periodo, fuente_id, motivo, detalle, siguiente_accion, llave)
      values (v_empresa, nullif(v_item ->> 'sede_id', '')::uuid, p_modulo, v_item ->> 'periodo', v_fuente, v_item ->> 'motivo',
              coalesce(v_item -> 'detalle', '{}'::jsonb), v_item ->> 'siguiente_accion', v_item ->> 'llave');
      v_excepciones := v_excepciones + 1;
    end if;
    update public.fuentes set estado = 'con_error', procesada_en = now() where id = v_fuente;
  end loop;

  if v_propuestas + v_excepciones > 0 then
    insert into public.bitacora (empresa_id, quien, accion, entidad, detalle)
    values (v_empresa, (select auth.uid()), 'fuentes.procesar', 'fuentes',
            jsonb_build_object('modulo', p_modulo, 'por_revisar', v_propuestas, 'necesitan_atencion', v_excepciones));
  end if;

  return jsonb_build_object('propuestas', v_propuestas, 'excepciones', v_excepciones, 'avisos', v_avisos);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Aprobar, encolar, enviar y registrar la respuesta
-- ---------------------------------------------------------------------------------------------

-- Aprueba un lote. Cada documento va en su subtransacción: el que no se puede aprobar dice por qué y no frena al resto.
-- Al aprobar, el documento recibe su prefijo y su número (si no los tenía de una versión anterior).
create function ciclo_aprobar(p_documentos uuid[]) returns jsonb
  language plpgsql
  set search_path = ''
  as $$
declare
  v_id uuid;
  v_doc public.documentos;
  v_debitos numeric;
  v_creditos numeric;
  v_lineas integer;
  v_numero bigint;
  v_aprobados jsonb := '[]'::jsonb;
  v_fallidos jsonb := '[]'::jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;

  foreach v_id in array coalesce(p_documentos, '{}'::uuid[]) loop
    begin
      select d.* into v_doc from public.documentos d where d.id = v_id for update;
      if not found or not public.tiene_permiso(v_doc.modulo, v_doc.sede_id, 'aprobar') then
        raise exception 'No tienes permiso de aprobar este documento.' using errcode = '42501';
      end if;
      if v_doc.estado <> 'en_revision' then
        raise exception 'El documento ya no está por revisar.' using errcode = 'CC005';
      end if;
      if exists (select 1 from public.periodos p where p.sede_id = v_doc.sede_id and p.modulo = v_doc.modulo and p.mes = v_doc.periodo and p.estado = 'cerrado') then
        raise exception 'El periodo % está cerrado para esta sede.', v_doc.periodo using errcode = 'CC003';
      end if;
      if v_doc.clase = 'contable' then
        select coalesce(sum(l.debito_centavos), 0), coalesce(sum(l.credito_centavos), 0), count(*)
          into v_debitos, v_creditos, v_lineas from public.lineas l where l.documento_id = v_id;
        if v_lineas = 0 or v_debitos <> v_creditos or v_debitos <> v_doc.total_centavos then
          raise exception 'El documento no cuadra: débitos %, créditos % y total %, en centavos.', v_debitos, v_creditos, v_doc.total_centavos using errcode = 'CC001';
        end if;
      end if;

      v_numero := v_doc.numero;
      if v_numero is null then
        v_numero := public.ciclo_siguiente_numero(v_doc.empresa_id, v_doc.tipo_documento, 'PLT');
      end if;

      update public.documentos
        set estado = 'aprobado', aprobado_por = (select auth.uid()), aprobado_en = now(), aprobacion_automatica = false,
            prefijo = coalesce(prefijo, 'PLT'), numero = v_numero
        where id = v_id
        returning * into v_doc;
      perform public.ciclo_anotar('documento.aprobar', v_doc);
      v_aprobados := v_aprobados || jsonb_build_object('id', v_id, 'prefijo', v_doc.prefijo, 'numero', v_doc.numero);
    exception when others then
      v_fallidos := v_fallidos || jsonb_build_object('id', v_id, 'motivo', sqlerrm, 'codigo', sqlstate);
    end;
  end loop;

  return jsonb_build_object('aprobados', v_aprobados, 'fallidos', v_fallidos);
end $$;

-- Pone en la cola de salida el cuerpo exacto que saldrá. El cambio de estado y la fila de la cola van juntos.
-- Sirve para el primer envío (aprobado → en cola) y para el reenvío de un incierto (incierto → en cola, intento nuevo).
create function ciclo_encolar(p_items jsonb) returns jsonb
  language plpgsql
  set search_path = ''
  as $$
declare
  v_item jsonb;
  v_id uuid;
  v_doc public.documentos;
  v_intento integer;
  v_encolados jsonb := '[]'::jsonb;
  v_fallidos jsonb := '[]'::jsonb;
begin
  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_id := (v_item ->> 'documento')::uuid;
    begin
      select d.* into v_doc from public.documentos d where d.id = v_id for update;
      if not found or not public.tiene_permiso(v_doc.modulo, v_doc.sede_id, 'aprobar') then
        raise exception 'No tienes permiso de enviar este documento.' using errcode = '42501';
      end if;
      if v_doc.estado not in ('aprobado', 'incierto') then
        raise exception 'Solo entra a la cola un documento aprobado o uno que quedó sin confirmar.' using errcode = 'CC005';
      end if;
      if jsonb_typeof(v_item -> 'cuerpo') is distinct from 'object' then
        raise exception 'Falta el cuerpo que saldrá hacia World Office.' using errcode = 'CC007';
      end if;

      select coalesce(max(c.intento), 0) + 1 into v_intento from public.cola_salida c where c.documento_id = v_id and c.version = v_doc.version;
      insert into public.cola_salida (empresa_id, documento_id, version, intento, cuerpo)
      values (v_doc.empresa_id, v_id, v_doc.version, v_intento, v_item -> 'cuerpo');
      update public.documentos set estado = 'en_cola' where id = v_id returning * into v_doc;
      if v_intento > 1 then
        perform public.ciclo_anotar('documento.reenviar', v_doc, jsonb_build_object('intento', v_intento));
      end if;
      v_encolados := v_encolados || to_jsonb(v_id);
    exception when others then
      v_fallidos := v_fallidos || jsonb_build_object('id', v_id, 'motivo', sqlerrm, 'codigo', sqlstate);
    end;
  end loop;
  return jsonb_build_object('encolados', v_encolados, 'fallidos', v_fallidos);
end $$;

-- Marca una fila de la cola como enviada, justo antes de la llamada. Si otro la tomó primero, devuelve null.
create function ciclo_iniciar_envio(p_cola uuid) returns jsonb
  language plpgsql
  set search_path = ''
  as $$
declare
  v_cola public.cola_salida;
begin
  update public.cola_salida c set estado = 'enviado', enviado_en = now()
    where c.id = p_cola and c.estado = 'pendiente'
      and exists (select 1 from public.documentos d where d.id = c.documento_id and d.estado = 'en_cola' and d.version = c.version)
    returning * into v_cola;
  if not found then return null; end if;
  return jsonb_build_object('documento', v_cola.documento_id, 'version', v_cola.version, 'intento', v_cola.intento, 'cuerpo', v_cola.cuerpo);
end $$;

-- Registra lo que respondió World Office y mueve el documento. La respuesta se guarda sin el token: el conector no lo entrega.
--   confirmado · rechazado (devuelto, con su código) · incierto (tiempo agotado o respuesta ilegible)
--   pendiente: el documento no salió (token inválido); la fila vuelve a quedar pendiente y el documento no se mueve.
create function ciclo_registrar_respuesta(p_cola uuid, p_resultado text, p_respuesta jsonb, p_codigo text default null, p_id_wo text default null) returns void
  language plpgsql
  set search_path = ''
  as $$
declare
  v_cola public.cola_salida;
  v_doc public.documentos;
begin
  select c.* into v_cola from public.cola_salida c where c.id = p_cola for update;
  if not found or v_cola.estado <> 'enviado' then
    raise exception 'Esa fila de la cola no está en envío.' using errcode = 'CC007';
  end if;
  if p_resultado not in ('confirmado', 'rechazado', 'incierto', 'pendiente') then
    raise exception 'Resultado desconocido: %.', p_resultado using errcode = 'CC007';
  end if;

  update public.cola_salida
    set estado = p_resultado, respuesta = p_respuesta, codigo_error = p_codigo,
        respondido_en = case when p_resultado = 'pendiente' then null else now() end
    where id = p_cola;
  if p_resultado = 'pendiente' then return; end if;

  update public.documentos
    set estado = p_resultado, id_wo = case when p_resultado = 'confirmado' then p_id_wo else id_wo end
    where id = v_cola.documento_id
    returning * into v_doc;
  if not found then
    raise exception 'No tienes permiso sobre ese documento.' using errcode = '42501';
  end if;
  perform public.ciclo_anotar(
    case p_resultado when 'confirmado' then 'documento.confirmar' when 'rechazado' then 'documento.devolver' else 'documento.incierto' end,
    v_doc, jsonb_strip_nulls(jsonb_build_object('codigo', p_codigo, 'id_en_world_office', p_id_wo, 'intento', v_cola.intento)));
end $$;

-- ---------------------------------------------------------------------------------------------
-- Descartar, reabrir un devuelto y corregir
-- ---------------------------------------------------------------------------------------------

create function ciclo_descartar(p_documento uuid, p_motivo text) returns void
  language plpgsql
  set search_path = ''
  as $$
declare
  v_doc public.documentos;
begin
  if length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Descartar pide un motivo.' using errcode = 'CC007';
  end if;
  select d.* into v_doc from public.documentos d where d.id = p_documento for update;
  if not found or not public.tiene_permiso(v_doc.modulo, v_doc.sede_id, 'aprobar') then
    raise exception 'No tienes permiso de descartar este documento.' using errcode = '42501';
  end if;
  if v_doc.estado <> 'en_revision' then
    raise exception 'Solo se descarta un documento por revisar.' using errcode = 'CC005';
  end if;
  update public.documentos set estado = 'descartado', motivo_descarte = trim(p_motivo) where id = p_documento returning * into v_doc;
  perform public.ciclo_anotar('documento.descartar', v_doc, jsonb_build_object('motivo', trim(p_motivo)));
end $$;

-- Un documento devuelto por World Office vuelve a revisión como versión nueva, con la misma llave de origen
-- y el mismo número. La versión anterior queda en la cola con su respuesta.
create function ciclo_reabrir(p_documento uuid) returns void
  language plpgsql
  set search_path = ''
  as $$
declare
  v_doc public.documentos;
begin
  select d.* into v_doc from public.documentos d where d.id = p_documento for update;
  if not found or not public.tiene_permiso(v_doc.modulo, v_doc.sede_id, 'aprobar') then
    raise exception 'No tienes permiso de corregir este documento.' using errcode = '42501';
  end if;
  if v_doc.estado <> 'rechazado' then
    raise exception 'Solo vuelve a revisión un documento devuelto por World Office.' using errcode = 'CC005';
  end if;
  update public.documentos set estado = 'en_revision', version = version + 1, aprobado_por = null, aprobado_en = null, aprobacion_automatica = false
    where id = p_documento returning * into v_doc;
  perform public.ciclo_anotar('documento.reabrir', v_doc);
end $$;

-- Corrige el tercero del documento o la cuenta de alguna línea. Solo identificadores del catálogo; nunca un monto.
-- p_cuentas: [{"linea": uuid, "cuenta": "519525"}]
create function ciclo_corregir(p_documento uuid, p_tercero text default null, p_cuentas jsonb default '[]'::jsonb) returns void
  language plpgsql
  set search_path = ''
  as $$
declare
  v_doc public.documentos;
  v_item jsonb;
  v_antes text;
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
    if not exists (select 1 from public.catalogo_wo c where c.empresa_id = v_doc.empresa_id and c.tipo = 'cuenta' and c.codigo = v_item ->> 'cuenta') then
      raise exception 'La cuenta % no está en el catálogo.', v_item ->> 'cuenta' using errcode = 'CC007';
    end if;
    select l.cuenta into v_antes from public.lineas l where l.id = (v_item ->> 'linea')::uuid and l.documento_id = p_documento;
    if not found then
      raise exception 'Esa línea no es de este documento.' using errcode = 'CC007';
    end if;
    if v_antes <> v_item ->> 'cuenta' then
      update public.lineas
        set cuenta = v_item ->> 'cuenta',
            explicacion = jsonb_build_object('origen', 'correccion', 'detalle', format('Cuenta cambiada de %s a %s por %s', v_antes, v_item ->> 'cuenta', coalesce(v_quien, 'un usuario')))
        where id = (v_item ->> 'linea')::uuid;
      v_cambios := v_cambios || jsonb_build_object('campo', 'Cuenta', 'antes', v_antes, 'despues', v_item ->> 'cuenta', 'quien', v_quien, 'cuando', now());
    end if;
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

-- ---------------------------------------------------------------------------------------------
-- Excepciones y cierre de periodo
-- ---------------------------------------------------------------------------------------------

-- El dato que faltaba ya está: la excepción se cierra y su fuente vuelve a quedar pendiente para que el motor corra de nuevo.
create function ciclo_resolver_excepcion(p_excepcion uuid) returns void
  language plpgsql
  set search_path = ''
  as $$
declare
  v_x public.excepciones;
begin
  update public.excepciones set estado = 'resuelta', resuelta_por = (select auth.uid()), resuelta_en = now()
    where id = p_excepcion and estado = 'abierta' returning * into v_x;
  if not found then
    raise exception 'La excepción no existe, ya está cerrada o no tienes permiso de resolverla.' using errcode = '42501';
  end if;
  update public.fuentes set estado = 'pendiente', procesada_en = null where id = v_x.fuente_id;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_x.empresa_id, (select auth.uid()), 'excepcion.resolver', 'excepciones', v_x.id::text,
          jsonb_build_object('modulo', v_x.modulo, 'sede', (select s.nombre from public.sedes s where s.id = v_x.sede_id), 'motivo_de_atencion', v_x.motivo));
end $$;

-- No hay nada que hacer con ella (por ejemplo, la misma factura cargada dos veces): se cierra con motivo.
create function ciclo_descartar_excepcion(p_excepcion uuid, p_motivo text) returns void
  language plpgsql
  set search_path = ''
  as $$
declare
  v_x public.excepciones;
begin
  if length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Descartar pide un motivo.' using errcode = 'CC007';
  end if;
  update public.excepciones
    set estado = 'descartada', resuelta_por = (select auth.uid()), resuelta_en = now(), detalle = detalle || jsonb_build_object('motivo_de_descarte', trim(p_motivo))
    where id = p_excepcion and estado = 'abierta' returning * into v_x;
  if not found then
    raise exception 'La excepción no existe, ya está cerrada o no tienes permiso de descartarla.' using errcode = '42501';
  end if;
  update public.fuentes set estado = 'procesada', procesada_en = now() where id = v_x.fuente_id and estado = 'con_error';
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_x.empresa_id, (select auth.uid()), 'excepcion.descartar', 'excepciones', v_x.id::text,
          jsonb_build_object('modulo', v_x.modulo, 'sede', (select s.nombre from public.sedes s where s.id = v_x.sede_id), 'motivo_de_atencion', v_x.motivo, 'motivo', trim(p_motivo)));
end $$;

-- El contador cierra un módulo de una sede cuando no queda nada pendiente. Un periodo cerrado no acepta documentos (B1).
create function ciclo_cerrar_periodo(p_sede uuid, p_modulo text, p_mes text) returns void
  language plpgsql
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_por_revisar integer;
  v_en_camino integer;
  v_atencion integer;
  v_fuentes integer;
  v_id uuid;
begin
  if v_empresa is null or not public.tiene_permiso(p_modulo, p_sede, 'cerrar')
     or not exists (select 1 from public.sedes s where s.id = p_sede and s.empresa_id = v_empresa) then
    raise exception 'No tienes permiso de cerrar el mes de esta sede.' using errcode = '42501';
  end if;
  if exists (select 1 from public.periodos p where p.sede_id = p_sede and p.modulo = p_modulo and p.mes = p_mes and p.estado = 'cerrado') then
    raise exception 'Ese mes ya está cerrado.' using errcode = 'CC006';
  end if;

  select count(*) filter (where d.estado = 'en_revision'), count(*) filter (where d.estado in ('aprobado', 'en_cola', 'incierto', 'rechazado'))
    into v_por_revisar, v_en_camino
    from public.documentos d where d.sede_id = p_sede and d.modulo = p_modulo and d.periodo = p_mes;
  select count(*) into v_atencion from public.excepciones x where x.sede_id = p_sede and x.modulo = p_modulo and x.periodo = p_mes and x.estado = 'abierta';
  select count(*) into v_fuentes from public.fuentes f where f.sede_id = p_sede and f.modulo = p_modulo and f.periodo = p_mes and f.estado = 'pendiente';
  if v_por_revisar + v_en_camino + v_atencion + v_fuentes > 0 then
    raise exception 'Todavía no se puede cerrar: % por revisar, % por enviar o devueltos por World Office, % que necesitan atención y % fuentes sin procesar.',
      v_por_revisar, v_en_camino, v_atencion, v_fuentes using errcode = 'CC006';
  end if;

  insert into public.periodos (empresa_id, sede_id, modulo, mes, estado, cerrado_por, cerrado_en)
  values (v_empresa, p_sede, p_modulo, p_mes, 'cerrado', (select auth.uid()), now())
  on conflict (sede_id, modulo, mes) do update set estado = 'cerrado', cerrado_por = excluded.cerrado_por, cerrado_en = excluded.cerrado_en
  returning id into v_id;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_empresa, (select auth.uid()), 'periodo.cerrar', 'periodos', v_id::text,
          jsonb_build_object('sede', (select s.nombre from public.sedes s where s.id = p_sede), 'modulo', p_modulo, 'mes', p_mes));
end $$;

revoke all on function ciclo_siguiente_numero(uuid, text, text), ciclo_anotar(text, documentos, jsonb), ciclo_guardar_resultado(text, jsonb, jsonb),
  ciclo_aprobar(uuid[]), ciclo_encolar(jsonb), ciclo_iniciar_envio(uuid), ciclo_registrar_respuesta(uuid, text, jsonb, text, text),
  ciclo_descartar(uuid, text), ciclo_reabrir(uuid), ciclo_corregir(uuid, text, jsonb),
  ciclo_resolver_excepcion(uuid), ciclo_descartar_excepcion(uuid, text), ciclo_cerrar_periodo(uuid, text, text) from public, anon;
grant execute on function ciclo_siguiente_numero(uuid, text, text), ciclo_anotar(text, documentos, jsonb), ciclo_guardar_resultado(text, jsonb, jsonb),
  ciclo_aprobar(uuid[]), ciclo_encolar(jsonb), ciclo_iniciar_envio(uuid), ciclo_registrar_respuesta(uuid, text, jsonb, text, text),
  ciclo_descartar(uuid, text), ciclo_reabrir(uuid), ciclo_corregir(uuid, text, jsonb),
  ciclo_resolver_excepcion(uuid), ciclo_descartar_excepcion(uuid, text), ciclo_cerrar_periodo(uuid, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Servidor doble de World Office: esquema y tablas propias
-- ---------------------------------------------------------------------------------------------
-- El doble no lee las tablas de la plataforma ni la plataforma las del doble. Su catálogo lo llena la siembra
-- desde el simulador. Solo se llega a él por cuatro funciones que únicamente ejecuta la llave de servicio,
-- que es la que usa la ruta /api/doble-wo. Todo lo que guarda es SUPUESTO (docs/contrato-wo.md).

create schema doble_wo;
revoke all on schema doble_wo from public, anon, authenticated;

create table doble_wo.catalogo (
  tipo text not null check (tipo in ('tercero', 'cuenta', 'centro_costo', 'bodega', 'tipo_documento')),
  codigo text not null,
  nombre text not null,
  datos jsonb not null default '{}'::jsonb,
  creado_en timestamptz not null default now(),
  primary key (tipo, codigo)
);

create table doble_wo.documentos (
  id bigint generated always as identity (start with 98001) primary key,
  id_empresa integer not null,
  prefijo text not null,
  numero bigint not null,
  tipo_documento text not null,
  ruta text not null,
  cuerpo jsonb not null,
  recibido_en timestamptz not null default now(),
  -- Los cuatro datos que nombra DUPLICATE_KEY en la guía de World Office.
  unique (id_empresa, prefijo, numero, tipo_documento)
);

alter table doble_wo.catalogo enable row level security;
alter table doble_wo.documentos enable row level security;
revoke all on all tables in schema doble_wo from public, anon, authenticated;

create function doble_wo_catalogo() returns jsonb
  language sql stable security definer
  set search_path = ''
  as $$
    select coalesce(jsonb_object_agg(t.tipo, t.codigos), '{}'::jsonb)
    from (select c.tipo, jsonb_agg(c.codigo order by c.codigo) as codigos from doble_wo.catalogo c group by c.tipo) t
  $$;

create function doble_wo_terceros() returns jsonb
  language sql stable security definer
  set search_path = ''
  as $$
    select coalesce(jsonb_agg(jsonb_build_object('identificacion', c.codigo, 'nombre', c.nombre, 'dv', c.datos ->> 'dv') order by c.codigo), '[]'::jsonb)
    from doble_wo.catalogo c where c.tipo = 'tercero'
  $$;

-- Devuelve el identificador nuevo, o null si ya existe un documento con el mismo número, prefijo, empresa y tipo.
create function doble_wo_guardar(p_id_empresa integer, p_prefijo text, p_numero bigint, p_tipo text, p_ruta text, p_cuerpo jsonb) returns bigint
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_id bigint;
begin
  insert into doble_wo.documentos (id_empresa, prefijo, numero, tipo_documento, ruta, cuerpo)
  values (p_id_empresa, p_prefijo, p_numero, p_tipo, p_ruta, p_cuerpo)
  on conflict (id_empresa, prefijo, numero, tipo_documento) do nothing
  returning id into v_id;
  return v_id;
end $$;

-- Devuelve false si el tercero ya existía.
create function doble_wo_crear_tercero(p_identificacion text, p_nombre text, p_dv text default null) returns boolean
  language plpgsql security definer
  set search_path = ''
  as $$
begin
  insert into doble_wo.catalogo (tipo, codigo, nombre, datos)
  values ('tercero', p_identificacion, p_nombre, jsonb_strip_nulls(jsonb_build_object('dv', p_dv)))
  on conflict (tipo, codigo) do nothing;
  return found;
end $$;

revoke all on function doble_wo_catalogo(), doble_wo_terceros(), doble_wo_guardar(integer, text, bigint, text, text, jsonb),
  doble_wo_crear_tercero(text, text, text) from public, anon, authenticated;
grant execute on function doble_wo_catalogo(), doble_wo_terceros(), doble_wo_guardar(integer, text, bigint, text, text, jsonb),
  doble_wo_crear_tercero(text, text, text) to service_role;
