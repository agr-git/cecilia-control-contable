-- R30 · La puerta de documentos_transicion (la de la 96) deja pasar «aprobado → confirmado» sin cola también al egreso
-- que World Office ya tenía (explicacion.datos.ya_en_world_office), con el id que se leyó allá (id_wo_existente). Lo
-- encontró el recorrido de robustez: ciclo_revisar_en_wo (migración 134) chocaba con esta puerta. Lo demás, igual.

create or replace function documentos_transicion() returns trigger
  language plpgsql
  set search_path = ''
  as $$
declare
  v_motivo text;
  v_deshace boolean := old.estado = 'aprobado' and new.estado = 'en_revision';
  v_revisada_en_wo boolean := old.estado = 'aprobado' and new.estado = 'confirmado';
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

  if v_revisada_en_wo then
    -- R30: o un egreso que World Office ya tenía (D128, 2e), con el id que se leyó allá.
    if not ((old.llave_origen like 'wo:%' and new.id_wo is not distinct from substring(old.llave_origen from 4))
            or (old.modulo = 'egresos' and old.tipo_documento = 'CE' and old.explicacion -> 'datos' ->> 'ya_en_world_office' is not null
                and new.id_wo is not distinct from nullif(old.explicacion -> 'datos' ->> 'id_wo_existente', ''))) then
      raise exception 'Solo una compra que World Office ya causó, o un egreso que ya tenía, queda en World Office sin enviarse.' using errcode = 'CC005';
    end if;
    if old.deshacer_hasta is not null and old.deshacer_hasta >= now() then
      raise exception 'Todavía corre la ventana para deshacer su aprobación.' using errcode = 'CC011';
    end if;
    if exists (select 1 from public.cola_salida c where c.documento_id = old.id) then
      raise exception 'Este documento ya pasó por la cola de salida: su estado lo da la respuesta de World Office.' using errcode = 'CC005';
    end if;
  end if;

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
      or v_revisada_en_wo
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
