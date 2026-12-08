-- Diseño, fase 3 · «Deshacer» de 5 s al aprobar en la bandeja y al cargar un soporte (decisión 0004).
-- Una aprobación puede pedir una ventana para deshacerse (hasta 10 s). Mientras corre:
--   · el documento queda «aprobado» y no entra a la cola de salida: la puerta está en el disparador de la cola,
--     así que vale para la función del ciclo y para cualquier escritura directa (CC011);
--   · quien aprobó puede deshacerla: el documento vuelve exactamente a como estaba (por revisar, sin aprobación,
--     con el prefijo y el número que tenía, la marca «Sugerido» intacta, las confirmaciones de sus reglas y sus
--     sugerencias sin aceptar), y queda en la bitácora.
-- Después de la ventana la base no deja deshacer. Sin ventana (el demo, las pruebas, la aprobación automática),
-- todo sigue como en B3: entra a la cola enseguida.
-- Una carga de un soporte se retira dentro de los 6 s siguientes a cargarla (5 en pantalla y uno de margen), si
-- todavía no se procesó y la retira quien la cargó.
-- Código propio nuevo:
--   CC011 la ventana para deshacer no deja hacer esto todavía, o ya venció

alter table documentos
  add column deshacer_lote uuid,
  add column deshacer_hasta timestamptz,
  add column antes_de_aprobar jsonb;

-- ---------------------------------------------------------------------------------------------
-- 1. Transiciones: «aprobado → por revisar» solo dentro de la ventana
-- ---------------------------------------------------------------------------------------------

-- La de 80_confianza.sql, con tres cambios: la transición de deshacer, el número que vuelve a como estaba al
-- deshacer, y que las columnas de la ventana solo se escriben al aprobar (o se borran al deshacer).
create or replace function documentos_transicion() returns trigger
  language plpgsql
  set search_path = ''
  as $$
declare
  v_motivo text;
  v_deshace boolean := old.estado = 'aprobado' and new.estado = 'en_revision';
begin
  if v_deshace then
    if old.deshacer_hasta is null or old.deshacer_hasta < now() or old.aprobacion_automatica then
      raise exception 'Pasaron los 5 segundos: la aprobación ya no se deshace.' using errcode = 'CC011';
    end if;
    if old.aprobado_por is distinct from (select auth.uid()) then
      raise exception 'Solo quien aprobó puede deshacerlo.' using errcode = '42501';
    end if;
    if new.aprobado_por is not null or new.aprobado_en is not null or new.aprobacion_automatica
       or new.deshacer_lote is not null or new.deshacer_hasta is not null or new.antes_de_aprobar is not null
       or (new.prefijo, new.numero) is distinct from (old.antes_de_aprobar ->> 'prefijo', (old.antes_de_aprobar ->> 'numero')::bigint) then
      raise exception 'Deshacer deja el documento como estaba antes de aprobarlo.' using errcode = 'CC011';
    end if;
  end if;

  -- Las columnas de la ventana: una aprobación nueva las fija (o las deja vacías, sin ventana); mientras corre
  -- nadie las toca; vencida, solo se pueden vaciar.
  if (new.deshacer_lote, new.deshacer_hasta, new.antes_de_aprobar) is distinct from (old.deshacer_lote, old.deshacer_hasta, old.antes_de_aprobar)
     and not v_deshace then
    if old.estado = 'en_revision' and new.estado = 'aprobado' then
      if not ((new.deshacer_lote is null and new.deshacer_hasta is null and new.antes_de_aprobar is null)
              or (not new.aprobacion_automatica and new.deshacer_lote is not null and new.antes_de_aprobar is not null
                  and new.deshacer_hasta > now() and new.deshacer_hasta <= now() + interval '10 seconds')) then
        raise exception 'La ventana para deshacer va de 0 a 10 segundos y solo la pide una persona al aprobar.' using errcode = 'CC011';
      end if;
    elsif old.deshacer_hasta is not null and old.deshacer_hasta >= now() then
      raise exception 'Mientras corre la ventana para deshacer, no cambia.' using errcode = 'CC011';
    elsif not (new.deshacer_lote is null and new.deshacer_hasta is null and new.antes_de_aprobar is null) then
      raise exception 'La ventana para deshacer se fija al aprobar y no cambia después.' using errcode = 'CC011';
    end if;
  end if;

  if old.estado <> 'en_revision' and (
       new.empresa_id, new.sede_id, new.modulo, new.periodo, new.fecha, new.clase, new.tipo_documento, new.tercero, new.llave_origen, new.total_centavos
     ) is distinct from (
       old.empresa_id, old.sede_id, old.modulo, old.periodo, old.fecha, old.clase, old.tipo_documento, old.tercero, old.llave_origen, old.total_centavos
     ) then
    raise exception 'Un documento que ya salió de revisión no se edita: se corrige en una versión nueva o se reversa.' using errcode = 'CC005';
  end if;

  if old.numero is not null and not v_deshace and (new.numero is distinct from old.numero or new.prefijo is distinct from old.prefijo) then
    raise exception 'El prefijo y el número de un documento no cambian una vez asignados.' using errcode = 'CC005';
  end if;

  -- La marca de sugerencia no se quita: aprobar, corregir, deshacer o reenviar el documento la conserva.
  if old.sugerido and not new.sugerido then
    raise exception 'Un documento con una sugerencia del modelo queda marcado: la marca no se quita.' using errcode = 'CC009';
  end if;

  if old.estado = 'rechazado' and new.estado = 'en_revision' then
    new.validado_por := null;
    new.validado_en := null;
    new.politica_id := null;
  elsif (new.validado_por, new.validado_en) is distinct from (old.validado_por, old.validado_en) then
    if old.estado <> 'en_revision' then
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

  if new.politica_id is distinct from old.politica_id and new.politica_id is not null
     and not (old.estado = 'en_revision' and new.estado = 'aprobado' and new.aprobacion_automatica) then
    raise exception 'La política de un documento solo se anota cuando se aprueba solo.' using errcode = 'CC009';
  end if;

  if new.estado is distinct from old.estado then
    if not (
         (old.estado = 'en_revision' and new.estado in ('aprobado', 'descartado'))
      or (old.estado = 'aprobado' and new.estado in ('en_cola', 'en_revision'))
      or (old.estado = 'en_cola' and new.estado in ('confirmado', 'rechazado', 'incierto'))
      or (old.estado = 'incierto' and new.estado in ('confirmado', 'en_cola', 'rechazado'))
      or (old.estado = 'rechazado' and new.estado = 'en_revision')
      or (old.estado = 'confirmado' and new.estado = 'reversado')
    ) then
      raise exception 'Un documento no pasa de % a %.', old.estado, new.estado using errcode = 'CC005';
    end if;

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

-- Lo que deja una aprobación (81_confirmaciones.sql), y lo que deshacer devuelve: la confirmación que sumó cada
-- regla y las sugerencias que quedaron aceptadas.
create or replace function documentos_tras_aprobar() returns trigger
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_correcciones integer := coalesce(jsonb_array_length(case when jsonb_typeof(new.explicacion -> 'correcciones') = 'array' then new.explicacion -> 'correcciones' end), 0);
begin
  if old.estado = 'en_revision' and new.estado = 'aprobado' then
    if not new.aprobacion_automatica and new.version = 1 and v_correcciones = 0 then
      update public.reglas set confirmaciones = confirmaciones + 1
        where empresa_id = new.empresa_id and id = any (public.reglas_del_documento(new));
    end if;
    update public.sugerencias set aceptada = true where documento_id = new.id and aceptada is null;
  elsif old.estado = 'aprobado' and new.estado = 'en_revision' then
    if not old.aprobacion_automatica and old.version = 1 and v_correcciones = 0 then
      update public.reglas set confirmaciones = greatest(confirmaciones - 1, 0)
        where empresa_id = new.empresa_id and id = any (public.reglas_del_documento(new));
    end if;
    update public.sugerencias set aceptada = null where documento_id = new.id and aceptada;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 2. La cola no recibe lo que está en su ventana (puerta 5, con una condición más)
-- ---------------------------------------------------------------------------------------------

create or replace function cola_exige_aprobacion() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  if not exists (
    select 1 from public.documentos d
    where d.id = new.documento_id
      and d.empresa_id = new.empresa_id
      and d.estado in ('aprobado', 'en_cola', 'incierto')
      and d.aprobado_en is not null
      and (d.aprobado_por is not null or d.aprobacion_automatica)
  ) then
    raise exception 'El documento no tiene una aprobación registrada: no entra a la cola de salida.'
      using errcode = 'CC002';
  end if;
  if exists (select 1 from public.documentos d where d.id = new.documento_id and d.deshacer_hasta is not null and d.deshacer_hasta >= now()) then
    raise exception 'Todavía corre la ventana para deshacer su aprobación: entra a la cola cuando venza.'
      using errcode = 'CC011';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 3. Aprobar con ventana y deshacer
-- ---------------------------------------------------------------------------------------------

-- La de 30_columna.sql, con la ventana: p_deshacer_s segundos (0 a 10; 0 es sin ventana). Todos los documentos
-- de la llamada comparten un lote, que es lo que se deshace.
drop function ciclo_aprobar(uuid[]);
create function ciclo_aprobar(p_documentos uuid[], p_deshacer_s integer default 0) returns jsonb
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
  v_lote uuid;
  v_hasta timestamptz;
begin
  if (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if p_deshacer_s is null or p_deshacer_s < 0 or p_deshacer_s > 10 then
    raise exception 'La ventana para deshacer va de 0 a 10 segundos.' using errcode = 'CC007';
  end if;
  if p_deshacer_s > 0 then
    v_lote := gen_random_uuid();
    v_hasta := now() + make_interval(secs => p_deshacer_s);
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
            prefijo = coalesce(prefijo, 'PLT'), numero = v_numero,
            deshacer_lote = v_lote, deshacer_hasta = v_hasta,
            antes_de_aprobar = case when v_lote is null then null else jsonb_build_object('prefijo', v_doc.prefijo, 'numero', v_doc.numero) end
        where id = v_id
        returning * into v_doc;
      perform public.ciclo_anotar('documento.aprobar', v_doc, case when v_lote is null then '{}'::jsonb else jsonb_build_object('se_puede_deshacer_hasta', v_hasta) end);
      v_aprobados := v_aprobados || jsonb_build_object('id', v_id, 'prefijo', v_doc.prefijo, 'numero', v_doc.numero);
    exception when others then
      v_fallidos := v_fallidos || jsonb_build_object('id', v_id, 'motivo', sqlerrm, 'codigo', sqlstate);
    end;
  end loop;

  return jsonb_build_object('aprobados', v_aprobados, 'fallidos', v_fallidos, 'lote', v_lote, 'hasta', v_hasta);
end $$;

-- Deshace un lote aprobado con ventana. Solo quien aprobó, y solo mientras corre la ventana. Cada documento va
-- en su subtransacción; el que otra llamada ya deshizo no se cuenta ni da error.
create function ciclo_deshacer_aprobacion(p_lote uuid) returns jsonb
  language plpgsql
  set search_path = ''
  as $$
declare
  v_doc public.documentos;
  v_revertidos jsonb := '[]'::jsonb;
  v_fallidos jsonb := '[]'::jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  for v_doc in select d.* from public.documentos d where d.deshacer_lote = p_lote order by d.id for update loop
    begin
      if v_doc.aprobado_por is distinct from (select auth.uid()) then
        raise exception 'Solo quien aprobó puede deshacerlo.' using errcode = '42501';
      end if;
      if v_doc.estado <> 'aprobado' or v_doc.deshacer_hasta < now() then
        raise exception 'Pasaron los 5 segundos: la aprobación ya no se deshace. Si hace falta corregirlo, ábrelo desde «Por enviar a World Office».' using errcode = 'CC011';
      end if;
      update public.documentos
        set estado = 'en_revision', aprobado_por = null, aprobado_en = null,
            prefijo = v_doc.antes_de_aprobar ->> 'prefijo', numero = (v_doc.antes_de_aprobar ->> 'numero')::bigint,
            deshacer_lote = null, deshacer_hasta = null, antes_de_aprobar = null
        where id = v_doc.id
        returning * into v_doc;
      perform public.ciclo_anotar('documento.deshacer_aprobacion', v_doc);
      v_revertidos := v_revertidos || to_jsonb(v_doc.id);
    exception when others then
      v_fallidos := v_fallidos || jsonb_build_object('id', v_doc.id, 'motivo', sqlerrm, 'codigo', sqlstate);
    end;
  end loop;
  return jsonb_build_object('revertidos', v_revertidos, 'fallidos', v_fallidos);
end $$;

-- ---------------------------------------------------------------------------------------------
-- 4. Retirar una carga recién hecha
-- ---------------------------------------------------------------------------------------------

-- «security definer»: la API no borra fuentes. Solo quien la cargó, sin procesar y dentro de los 6 s.
create function ciclo_retirar_fuente(p_fuente uuid) returns void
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
  if v_fuente.cargada_en > now() or v_fuente.cargada_en < now() - interval '6 seconds' then
    raise exception 'Pasaron los 5 segundos: el archivo ya no se retira. Si era otro, avísale al contador.' using errcode = 'CC011';
  end if;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_fuente.empresa_id, (select auth.uid()), 'fuente.retirar', 'fuentes', v_fuente.id::text,
          jsonb_build_object('modulo', v_fuente.modulo, 'archivo', v_fuente.nombre,
                             'sede', (select s.nombre from public.sedes s where s.id = v_fuente.sede_id)));
  delete from public.fuentes where id = v_fuente.id;
end $$;

revoke all on function ciclo_aprobar(uuid[], integer), ciclo_deshacer_aprobacion(uuid), ciclo_retirar_fuente(uuid) from public, anon;
grant execute on function ciclo_aprobar(uuid[], integer), ciclo_deshacer_aprobacion(uuid), ciclo_retirar_fuente(uuid) to authenticated, service_role;
