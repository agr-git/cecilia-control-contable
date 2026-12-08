-- B6 · Nómina: dos pasos antes de la cola de salida.
-- «En nómina el contador valida y el dueño autoriza el total» (docs/tecnico.md, «Ciclo del documento y cola de
-- salida»; docs/prd.md, «Quién aprueba qué»: es dinero que sale). Un comprobante de nómina solo pasa de «por
-- revisar» a «aprobado» si antes lo validó alguien con permiso de aprobar, y lo autoriza una dueña que no sea
-- quien lo validó. La puerta está en el disparador de transiciones: vale para las funciones del ciclo y para
-- cualquier escritura directa por la API.
-- Código propio nuevo:
--   CC008 a la nómina le falta un paso, o lo da quien no debe

alter table documentos
  add column validado_por uuid references perfiles (id) on delete set null,
  add column validado_en timestamptz;

-- Las transiciones de B3, más los dos pasos de la nómina y el cuidado de la validación.
create or replace function documentos_transicion() returns trigger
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

  -- La validación. Se pone mientras el documento está por revisar, a nombre de quien la da; se pierde si el
  -- documento cambia después (otro tercero, otra explicación por una corrección) o si vuelve de World Office.
  if old.estado = 'rechazado' and new.estado = 'en_revision' then
    new.validado_por := null;
    new.validado_en := null;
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
  elsif old.estado in ('confirmado', 'reversado', 'descartado')
        and (to_jsonb(new) - 'actualizado_en') is distinct from (to_jsonb(old) - 'actualizado_en') then
    raise exception 'Un documento ya enviado no se edita ni se borra: solo se reversa.' using errcode = 'CC005';
  end if;
  return new;
end $$;

-- Si cambian las líneas de un documento ya validado, la validación se pierde: se validó otra cosa.
-- El borrado en cascada (profundidad mayor que 1) no toca al documento, que se está borrando.
create function lineas_quitan_validacion() returns trigger
  language plpgsql
  set search_path = ''
  as $$
declare
  v_documento uuid := case when tg_op = 'DELETE' then old.documento_id else new.documento_id end;
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return null; end if;
  update public.documentos set validado_por = null, validado_en = null
    where id = v_documento and estado = 'en_revision' and validado_en is not null;
  return null;
end $$;

create trigger lineas_cambian_tras_validar after insert or update or delete on lineas
  for each row execute function lineas_quitan_validacion();

-- Paso 1 de la nómina: validar. Corre con la identidad de quien la llama; cada documento va en su subtransacción.
create function ciclo_validar(p_documentos uuid[]) returns jsonb
  language plpgsql
  set search_path = ''
  as $$
declare
  v_id uuid;
  v_doc public.documentos;
  v_debitos numeric;
  v_creditos numeric;
  v_lineas integer;
  v_validados jsonb := '[]'::jsonb;
  v_fallidos jsonb := '[]'::jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;

  foreach v_id in array coalesce(p_documentos, '{}'::uuid[]) loop
    begin
      select d.* into v_doc from public.documentos d where d.id = v_id for update;
      if not found or not public.tiene_permiso(v_doc.modulo, v_doc.sede_id, 'aprobar') then
        raise exception 'No tienes permiso de validar este documento.' using errcode = '42501';
      end if;
      if v_doc.modulo <> 'nomina' then
        raise exception 'Solo la nómina pide validación antes de aprobarse.' using errcode = 'CC008';
      end if;
      if v_doc.estado <> 'en_revision' then
        raise exception 'El documento ya no está por revisar.' using errcode = 'CC005';
      end if;
      if v_doc.validado_en is not null then
        raise exception 'Este comprobante ya está validado: falta que la dueña lo autorice.' using errcode = 'CC008';
      end if;
      if exists (select 1 from public.periodos p where p.sede_id = v_doc.sede_id and p.modulo = v_doc.modulo and p.mes = v_doc.periodo and p.estado = 'cerrado') then
        raise exception 'El periodo % está cerrado para esta sede.', v_doc.periodo using errcode = 'CC003';
      end if;
      select coalesce(sum(l.debito_centavos), 0), coalesce(sum(l.credito_centavos), 0), count(*)
        into v_debitos, v_creditos, v_lineas from public.lineas l where l.documento_id = v_id;
      if v_lineas = 0 or v_debitos <> v_creditos or v_debitos <> v_doc.total_centavos then
        raise exception 'El documento no cuadra: débitos %, créditos % y total %, en centavos.', v_debitos, v_creditos, v_doc.total_centavos using errcode = 'CC001';
      end if;

      update public.documentos set validado_por = (select auth.uid()), validado_en = now() where id = v_id returning * into v_doc;
      perform public.ciclo_anotar('documento.validar', v_doc);
      v_validados := v_validados || to_jsonb(v_id);
    exception when others then
      v_fallidos := v_fallidos || jsonb_build_object('id', v_id, 'motivo', sqlerrm, 'codigo', sqlstate);
    end;
  end loop;

  return jsonb_build_object('validados', v_validados, 'fallidos', v_fallidos);
end $$;

revoke all on function ciclo_validar(uuid[]) from public, anon;
grant execute on function ciclo_validar(uuid[]) to authenticated, service_role;
