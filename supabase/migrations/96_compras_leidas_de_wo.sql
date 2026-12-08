-- R2 · Compras leídas de World Office (decisión 0005, b; tasks/r2-compras-leidas-de-wo.md).
--   1. compras_wo: la lectura de lo que World Office causó desde la DIAN, una fila por compra (su id de World
--      Office). Leer otra vez actualiza la fila y no duplica; la primera vez deja una fuente «compra_wo» por procesar.
--      La fila guarda también la sede que le quedó cuando una persona la aprobó: es el historial del motor.
--   2. Tres motivos nuevos de excepción: sin_sede, cuenta_distinta_a_la_regla y compra_fuera_de_tolerancia.
--   3. Una compra causada que se aprueba sin cambios queda «en World Office» (confirmado) sin pasar por la cola ni
--      gastar cupo: World Office ya la tiene. Solo la que cambia de sede, centro de costo o bodega sale, por la cola
--      (puerta 5 y tope), como corrección con editarCompra.
--   4. El doble: sus compras causadas traen su tipo, la numeración del proveedor y sus renglones en `cuerpo`.

-- ---------------------------------------------------------------------------------------------
-- 1. La lectura
-- ---------------------------------------------------------------------------------------------

create table compras_wo (
  empresa_id uuid not null references empresas (id) on delete cascade,
  id_wo bigint not null,
  tipo text not null check (tipo in ('FC', 'NCC')),
  periodo mes_contable not null,
  fecha date not null,
  proveedor text not null, -- identificación
  prefijo_externo text not null,
  numero_externo text not null,
  valor_total_centavos bigint not null check (valor_total_centavos >= 0),
  modo text not null,
  fecha_modificacion text not null default '',
  datos jsonb not null, -- la compra leída completa (CompraLeida, motores/tipos.ts)
  fuente_id uuid references fuentes (id) on delete set null,
  sede_id uuid references sedes (id) on delete set null, -- la que quedó cuando una persona la aprobó
  revisada_por uuid references perfiles (id) on delete set null,
  revisada_en timestamptz,
  leida_en timestamptz not null default now(),
  primary key (empresa_id, id_wo),
  constraint compras_wo_periodo_de_la_fecha check (periodo = to_char(fecha, 'YYYY-MM')),
  constraint compras_wo_revision_completa check ((revisada_por is null) = (revisada_en is null))
);
create index compras_wo_historial on compras_wo (empresa_id, proveedor) where revisada_por is not null;

alter table compras_wo enable row level security;
revoke all on table compras_wo from anon, authenticated;
grant select on table compras_wo to authenticated;
grant all on table compras_wo to service_role;
-- La ve quien ve compras de toda la empresa. Nadie la escribe por la API: solo la lectura y el ciclo.
create policy compras_wo_leer on compras_wo for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso('compras', null, 'ver'));

-- Guarda una lectura. p_compras: lista de CompraLeida. La compra que ya estaba se actualiza (fecha de
-- modificación, total y datos) y no deja otra fuente; la nueva deja su fuente «compra_wo» pendiente.
-- Leer no cuenta contra el tope: no escribe nada en World Office.
create function compras_wo_guardar_lectura(p_compras jsonb) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_item jsonb;
  v_id bigint;
  v_contenido text;
  v_fuente uuid;
  v_nuevas integer := 0;
  v_actualizadas integer := 0;
begin
  if v_empresa is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  if not public.tiene_permiso('compras', null, 'aprobar') then
    raise exception 'Leer las compras de World Office lo hace quien revisa las compras de todas las sedes.' using errcode = '42501';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_compras, '[]'::jsonb)) loop
    v_id := (v_item ->> 'id_wo')::bigint;
    update public.compras_wo c
      set datos = v_item, fecha_modificacion = coalesce(v_item ->> 'fecha_modificacion', ''),
          valor_total_centavos = (v_item ->> 'valor_total')::bigint, leida_en = now()
      where c.empresa_id = v_empresa and c.id_wo = v_id;
    if found then
      v_actualizadas := v_actualizadas + 1;
      continue;
    end if;

    v_contenido := v_item::text;
    insert into public.fuentes (empresa_id, sede_id, modulo, periodo, tipo, nombre, formato, contenido, huella, ocurrencia, estado, cargada_por)
    values (v_empresa, null, 'compras', left(v_item ->> 'fecha', 7), 'compra_wo',
            format('%s %s-%s · %s', v_item ->> 'tipo', v_item ->> 'prefijo_externo', v_item ->> 'numero_externo', v_item -> 'proveedor' ->> 'nombre'),
            'json', v_contenido, encode(sha256(convert_to(v_contenido, 'UTF8')), 'hex'), 1, 'pendiente', (select auth.uid()))
    returning id into v_fuente;

    insert into public.compras_wo (empresa_id, id_wo, tipo, periodo, fecha, proveedor, prefijo_externo, numero_externo, valor_total_centavos, modo, fecha_modificacion, datos, fuente_id)
    values (v_empresa, v_id, v_item ->> 'tipo', left(v_item ->> 'fecha', 7), (v_item ->> 'fecha')::date, v_item -> 'proveedor' ->> 'identificacion',
            coalesce(v_item ->> 'prefijo_externo', ''), coalesce(v_item ->> 'numero_externo', ''), (v_item ->> 'valor_total')::bigint,
            coalesce(v_item ->> 'modo', ''), coalesce(v_item ->> 'fecha_modificacion', ''), v_item, v_fuente);
    v_nuevas := v_nuevas + 1;
  end loop;

  if v_nuevas + v_actualizadas > 0 then
    insert into public.bitacora (empresa_id, quien, accion, entidad, detalle)
    values (v_empresa, (select auth.uid()), 'compras_wo.leer', 'compras_wo', jsonb_build_object('nuevas', v_nuevas, 'actualizadas', v_actualizadas));
  end if;
  return jsonb_build_object('nuevas', v_nuevas, 'actualizadas', v_actualizadas);
end $$;

revoke all on function compras_wo_guardar_lectura(jsonb) from public, anon;
grant execute on function compras_wo_guardar_lectura(jsonb) to authenticated, service_role;

-- El historial: al aprobar una persona una compra causada, su fila de lectura guarda la sede que le quedó. Si la
-- aprobación se deshace, se borra. Una aprobación automática no cuenta: el historial es de lo que vio una persona.
create function documentos_al_revisar_compra_wo() returns trigger
  language plpgsql security definer
  set search_path = ''
  as $$
begin
  if new.modulo <> 'compras' or new.llave_origen not like 'wo:%' then return null; end if;
  if old.estado = 'en_revision' and new.estado = 'aprobado' and new.aprobado_por is not null then
    update public.compras_wo c set sede_id = new.sede_id, revisada_por = new.aprobado_por, revisada_en = coalesce(new.aprobado_en, now())
      where c.empresa_id = new.empresa_id and c.id_wo = substring(new.llave_origen from 4)::bigint;
  elsif old.estado = 'aprobado' and new.estado = 'en_revision' then
    update public.compras_wo c set sede_id = null, revisada_por = null, revisada_en = null
      where c.empresa_id = new.empresa_id and c.id_wo = substring(new.llave_origen from 4)::bigint;
  end if;
  return null;
end $$;
create trigger documentos_al_revisar_compra_wo after update of estado on documentos
  for each row execute function documentos_al_revisar_compra_wo();

-- ---------------------------------------------------------------------------------------------
-- 2. Motivos de excepción
-- ---------------------------------------------------------------------------------------------

alter table excepciones drop constraint excepciones_motivo_check;
alter table excepciones add constraint excepciones_motivo_check check (motivo in (
  'proveedor_nuevo', 'sin_regla', 'factura_duplicada', 'total_distinto_a_renglones',
  'pago_sin_factura', 'factura_ya_pagada', 'diferencia_fuera_de_tolerancia',
  'novedad_incompleta', 'empleado_sin_parametros', 'parametro_sin_vigencia',
  'receta_sin_ingrediente', 'sede_sin_historia_de_ventas', 'conteo_incompleto',
  'linea_sin_cruce', 'deposito_datafono_con_diferencia',
  'municipio_sin_tarifa', 'ingreso_distinto_al_libro', 'diferencia_de_retenciones',
  'world_office_no_responde', 'cambiado_en_world_office', 'saldo_migrado_no_cuadra',
  'fuente_ilegible',
  -- R2: compras leídas de World Office
  'sin_sede', 'cuenta_distinta_a_la_regla', 'compra_fuera_de_tolerancia'
));

-- ---------------------------------------------------------------------------------------------
-- 3. Una compra causada sin cambios queda en World Office sin salir
-- ---------------------------------------------------------------------------------------------

-- La de 92_deshacer.sql, con una transición más: «aprobado → confirmado» sin cola, solo para una compra que causó
-- World Office (llave wo:<id>) y con ese mismo id de World Office. Lo demás, igual.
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
    if old.llave_origen not like 'wo:%' or new.id_wo is distinct from substring(old.llave_origen from 4) then
      raise exception 'Solo una compra que World Office ya causó queda en World Office sin enviarse.' using errcode = 'CC005';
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

-- Deja «en World Office» las compras causadas aprobadas que no cambiaron (lo decide quien arma la salida:
-- conector-wo/cuerpos.ts, SinCambiosEnWo). Sin cola y sin cupo. Cada una en su subtransacción.
create function ciclo_revisar_en_wo(p_documentos uuid[]) returns jsonb
  language plpgsql
  set search_path = ''
  as $$
declare
  v_id uuid;
  v_doc public.documentos;
  v_revisados jsonb := '[]'::jsonb;
  v_fallidos jsonb := '[]'::jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  foreach v_id in array coalesce(p_documentos, '{}'::uuid[]) loop
    begin
      select d.* into v_doc from public.documentos d where d.id = v_id for update;
      if not found or not public.tiene_permiso(v_doc.modulo, v_doc.sede_id, 'aprobar') then
        raise exception 'No tienes permiso sobre este documento.' using errcode = '42501';
      end if;
      if v_doc.estado <> 'aprobado' then
        raise exception 'El documento no está aprobado.' using errcode = 'CC005';
      end if;
      update public.documentos set estado = 'confirmado', id_wo = substring(v_doc.llave_origen from 4)
        where id = v_id returning * into v_doc;
      perform public.ciclo_anotar('documento.revisar_en_wo', v_doc, jsonb_build_object('nota', 'World Office ya la tenía causada: no se envió nada.'));
      v_revisados := v_revisados || to_jsonb(v_id);
    exception when others then
      v_fallidos := v_fallidos || jsonb_build_object('id', v_id, 'motivo', sqlerrm, 'codigo', sqlstate);
    end;
  end loop;
  return jsonb_build_object('revisados', v_revisados, 'fallidos', v_fallidos);
end $$;

revoke all on function ciclo_revisar_en_wo(uuid[]) from public, anon;
grant execute on function ciclo_revisar_en_wo(uuid[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 4. El doble: tipo, numeración del proveedor y renglones de lo causado desde la DIAN
-- ---------------------------------------------------------------------------------------------

create or replace function doble_wo_registros(p_familia text) returns jsonb
  language sql stable security definer
  set search_path = ''
  as $$
    select coalesce(jsonb_agg(r order by (r ->> 'id')::bigint), '[]'::jsonb) from (
      select jsonb_build_object(
        'id', d.id, 'familia', d.familia, 'tipo', d.tipo_documento, 'numero', d.numero, 'prefijo', d.prefijo, 'fecha', d.fecha, 'concepto', d.concepto,
        'idTercero', d.id_tercero, 'prefijoExterno', d.prefijo_externo, 'numeroExterno', d.numero_externo, 'valorTotal', d.valor_total, 'modo', 'API',
        'creado', d.recibido_en, 'modificado', d.modificado_en, 'cufe', null, 'cuerpo', d.cuerpo) as r
      from doble_wo.documentos d where d.familia = p_familia
      union all
      select jsonb_build_object(
        'id', c.id, 'familia', 'compra', 'tipo', coalesce(c.cuerpo ->> 'tipo', c.cuerpo ->> 'documentoTipo', 'FC'), 'numero', c.numero, 'prefijo', c.prefijo, 'fecha', c.fecha,
        'concepto', c.concepto, 'idTercero', c.id_tercero, 'prefijoExterno', c.cuerpo ->> 'prefijoExterno', 'numeroExterno', c.cuerpo ->> 'numeroExterno',
        'valorTotal', c.valor_total, 'modo', 'AUTOMATICO', 'creado', c.creado_en, 'modificado', c.modificado_en, 'cufe', c.cufe, 'cuerpo', c.cuerpo)
      from doble_wo.compras_dian c where p_familia = 'compra' and c.estado = 'causada'
    ) x
  $$;

-- editarCompra sobre una compra causada suma lo editado a lo que traía: la numeración del proveedor no se pierde.
create or replace function doble_wo_editar(p_familia text, p_id bigint, p_concepto text, p_fecha date, p_cuerpo jsonb) returns boolean
  language plpgsql security definer
  set search_path = ''
  as $$
begin
  update doble_wo.documentos d
    set concepto = coalesce(p_concepto, d.concepto), fecha = coalesce(p_fecha, d.fecha), cuerpo = coalesce(p_cuerpo, d.cuerpo),
        modificado_en = clock_timestamp(), editado_en = clock_timestamp()
    where d.familia = p_familia and d.id = p_id;
  if found then return true; end if;
  if p_familia = 'compra' then
    update doble_wo.compras_dian c
      set concepto = coalesce(p_concepto, c.concepto), fecha = coalesce(p_fecha, c.fecha),
          cuerpo = coalesce(c.cuerpo, '{}'::jsonb) || coalesce(p_cuerpo, '{}'::jsonb), modificado_en = clock_timestamp()
      where c.id = p_id and c.estado = 'causada';
    return found;
  end if;
  return false;
end $$;
