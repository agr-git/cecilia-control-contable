-- B9 · Robustez de la salida y archivo histórico.
--   1. El doble: fallas inyectadas (solo las arma la conexión de migraciones, desde las pruebas), consulta por
--      prefijo y número, y una edición a mano simulada para el demo.
--   2. Verificaciones contra World Office: antes de reintentar un incierto se consulta; nunca se reenvía a ciegas.
--      Al superar el tope, excepción «World Office no responde». Lo confirmado que cambió allá abre
--      «cambiado en World Office».
--   3. Reverso de un documento confirmado, fechado en el periodo abierto salvo que se reabra el original.
--   4. Reabrir un periodo: pide motivo, avisa a la dueña y queda en la bitácora.
-- Todo formato de World Office sigue siendo SUPUESTO (docs/contrato-wo.md).

-- ---------------------------------------------------------------------------------------------
-- 1. Servidor doble
-- ---------------------------------------------------------------------------------------------

-- Fallas de red armadas por una prueba. Nadie de la API llega a esta tabla: ni la lee ni la escribe. El doble
-- solo puede tomar la siguiente (y la consume) con la llave de servicio.
create table doble_wo.fallas (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('tiempo_agotado', 'corte', 'ilegible')),
  guardar boolean not null,
  demora_ms integer not null default 0 check (demora_ms between 0 and 120000),
  en text not null default 'crear' check (en in ('crear', 'consultar')),
  creada_en timestamptz not null default now()
);
alter table doble_wo.fallas enable row level security;
revoke all on table doble_wo.fallas from public, anon, authenticated;

-- Cuándo se editó a mano un documento en el doble (solo la ruta del demo lo hace).
alter table doble_wo.documentos add column editado_en timestamptz;

create function doble_wo_tomar_falla(p_en text) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_falla jsonb;
begin
  delete from doble_wo.fallas f
    where f.id = (select x.id from doble_wo.fallas x where x.en = p_en order by x.id limit 1 for update skip locked)
    returning jsonb_build_object('tipo', f.tipo, 'guardar', f.guardar, 'demora_ms', f.demora_ms, 'en', f.en) into v_falla;
  return v_falla;
end $$;

create function doble_wo_buscar(p_id_empresa integer, p_prefijo text, p_numero bigint, p_tipo text) returns jsonb
  language sql stable security definer
  set search_path = ''
  as $$
    select jsonb_build_object('id', d.id, 'cuerpo', d.cuerpo)
    from doble_wo.documentos d
    where d.id_empresa = p_id_empresa and d.prefijo = p_prefijo and d.numero = p_numero and d.tipo_documento = p_tipo
  $$;

-- Simula que alguien cambió el concepto o borró el documento a mano en World Office. Devuelve false si no existe.
create function doble_wo_editar_a_mano(p_id_empresa integer, p_prefijo text, p_numero bigint, p_tipo text, p_accion text) returns boolean
  language plpgsql security definer
  set search_path = ''
  as $$
begin
  if p_accion = 'borrar' then
    delete from doble_wo.documentos d
      where d.id_empresa = p_id_empresa and d.prefijo = p_prefijo and d.numero = p_numero and d.tipo_documento = p_tipo;
  elsif p_accion = 'editar' then
    update doble_wo.documentos d
      set cuerpo = jsonb_set(d.cuerpo, '{concepto}', to_jsonb(coalesce(d.cuerpo ->> 'concepto', '') || ' (editado a mano en World Office)')), editado_en = now()
      where d.id_empresa = p_id_empresa and d.prefijo = p_prefijo and d.numero = p_numero and d.tipo_documento = p_tipo;
  else
    raise exception 'Acción desconocida: %.', p_accion;
  end if;
  return found;
end $$;

revoke all on function doble_wo_tomar_falla(text), doble_wo_buscar(integer, text, bigint, text), doble_wo_editar_a_mano(integer, text, bigint, text, text) from public, anon, authenticated;
grant execute on function doble_wo_tomar_falla(text), doble_wo_buscar(integer, text, bigint, text), doble_wo_editar_a_mano(integer, text, bigint, text, text) to service_role;

-- ---------------------------------------------------------------------------------------------
-- 2. Verificaciones contra World Office
-- ---------------------------------------------------------------------------------------------

-- Cada vez que la plataforma pregunta a World Office por un documento, y lo que supo.
--   existe · no_existe · incierto (la consulta tampoco tuvo respuesta) · agotado (se dejó de insistir)
--   cambiado · desaparecido (un documento confirmado que alguien tocó a mano allá)
create table verificaciones_wo (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  documento_id uuid not null references documentos (id) on delete cascade,
  version integer not null,
  resultado text not null check (resultado in ('existe', 'no_existe', 'incierto', 'agotado', 'cambiado', 'desaparecido')),
  detalle jsonb not null default '{}'::jsonb,
  quien uuid references perfiles (id) on delete set null,
  creado_en timestamptz not null default now()
);
create index verificaciones_por_documento on verificaciones_wo (documento_id, version, creado_en);
alter table verificaciones_wo enable row level security;
revoke all on table verificaciones_wo from anon;
grant all on table verificaciones_wo to service_role;
grant select, insert on table verificaciones_wo to authenticated;
create policy verificaciones_leer on verificaciones_wo for select to authenticated
  using (puede_en_documento(documento_id, 'ver'));
create policy verificaciones_anotar on verificaciones_wo for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and puede_en_documento(documento_id, 'aprobar') and quien = (select auth.uid()));

-- Registra lo que respondió World Office al consultar un documento, y actúa:
--   existe (incierto): queda confirmado con el identificador de World Office, sin reenviarlo.
--   no_existe (incierto): queda anotado; solo con esto puede volver a la cola (ciclo_encolar lo exige).
--   incierto: queda anotado; cuenta como una falla más.
--   agotado (incierto): se abre la excepción «World Office no responde» y no se insiste.
--   cambiado / desaparecido (confirmado): se abre la excepción «cambiado en World Office». El documento no cambia.
-- Corre con la identidad de quien llama.
create function ciclo_verificar(p_documento uuid, p_resultado text, p_id_wo text default null, p_detalle jsonb default '{}'::jsonb) returns void
  language plpgsql
  set search_path = ''
  as $$
declare
  v_doc public.documentos;
  v_numero text;
  v_detalle jsonb := coalesce(p_detalle, '{}'::jsonb);
begin
  select d.* into v_doc from public.documentos d where d.id = p_documento for update;
  if not found or not public.tiene_permiso(v_doc.modulo, v_doc.sede_id, 'aprobar') then
    raise exception 'No tienes permiso sobre este documento.' using errcode = '42501';
  end if;
  if p_resultado not in ('existe', 'no_existe', 'incierto', 'agotado', 'cambiado', 'desaparecido') then
    raise exception 'Resultado desconocido: %.', p_resultado using errcode = 'CC007';
  end if;
  if p_resultado in ('existe', 'no_existe', 'incierto', 'agotado') and v_doc.estado <> 'incierto' then
    raise exception 'Solo se verifica antes de reintentar un documento sin confirmar.' using errcode = 'CC005';
  end if;
  if p_resultado in ('cambiado', 'desaparecido') and v_doc.estado <> 'confirmado' then
    raise exception 'Solo se compara con World Office un documento confirmado.' using errcode = 'CC005';
  end if;
  v_numero := v_doc.tipo_documento || ' ' || coalesce(v_doc.prefijo || '-' || v_doc.numero::text, 'sin número');

  insert into public.verificaciones_wo (empresa_id, documento_id, version, resultado, detalle, quien)
  values (v_doc.empresa_id, v_doc.id, v_doc.version, p_resultado, v_detalle || jsonb_strip_nulls(jsonb_build_object('id_en_world_office', p_id_wo)), (select auth.uid()));

  if p_resultado = 'existe' then
    if nullif(trim(coalesce(p_id_wo, '')), '') is null then
      raise exception 'Para confirmar hace falta el identificador que dio World Office.' using errcode = 'CC007';
    end if;
    update public.documentos set estado = 'confirmado', id_wo = trim(p_id_wo) where id = v_doc.id returning * into v_doc;
    perform public.ciclo_anotar('documento.verificar', v_doc, jsonb_build_object('resultado', 'World Office ya lo tenía: quedó confirmado sin enviarlo otra vez', 'id_en_world_office', trim(p_id_wo)));
  elsif p_resultado = 'agotado' then
    insert into public.excepciones (empresa_id, sede_id, modulo, periodo, documento_id, motivo, detalle, siguiente_accion, llave)
    values (v_doc.empresa_id, v_doc.sede_id, v_doc.modulo, v_doc.periodo, v_doc.id, 'world_office_no_responde',
            jsonb_build_object('documento', v_numero, 'intentos', v_detalle -> 'fallos'),
            'Revise si World Office está en servicio y si la conexión funciona. Cuando responda, oprima «procesar otra vez»: la plataforma preguntará primero si ya tiene el documento y solo lo enviará si no lo tiene.',
            'world_office_no_responde:' || v_doc.id::text || ':v' || v_doc.version::text)
    on conflict (empresa_id, llave) where llave is not null and estado = 'abierta' do nothing;
    if found then
      perform public.ciclo_anotar('documento.no_responde', v_doc, jsonb_build_object('intentos', v_detalle -> 'fallos'));
    end if;
  elsif p_resultado in ('cambiado', 'desaparecido') then
    insert into public.excepciones (empresa_id, sede_id, modulo, periodo, documento_id, motivo, detalle, siguiente_accion, llave)
    values (v_doc.empresa_id, v_doc.sede_id, v_doc.modulo, v_doc.periodo, v_doc.id, 'cambiado_en_world_office',
            jsonb_strip_nulls(jsonb_build_object(
              'documento', v_numero,
              'id_en_world_office', v_doc.id_wo,
              'que_paso', case p_resultado when 'desaparecido' then 'Ya no está en World Office: alguien lo borró a mano' else 'Alguien lo cambió a mano en World Office' end,
              'campos', v_detalle -> 'campos')),
            case p_resultado
              when 'desaparecido' then 'Averigüe en World Office quién lo borró y por qué. Si fue un error, se recrea allá a mano; si el documento sobra, reverse este documento en la plataforma. Después descarte esta alerta con el motivo.'
              else 'Compare el documento en World Office con el de la plataforma y averigüe quién lo cambió. La plataforma conserva lo que envió. Si el cambio fue correcto, reverse el documento y apruebe uno nuevo; si no, devuélvalo allá a como estaba. Después descarte esta alerta con el motivo.'
            end,
            'cambiado_en_world_office:' || v_doc.id::text)
    on conflict (empresa_id, llave) where llave is not null and estado = 'abierta' do nothing;
    if found then
      perform public.ciclo_anotar('documento.divergencia', v_doc, jsonb_build_object('que_paso', p_resultado, 'campos', v_detalle -> 'campos'));
    end if;
  end if;
end $$;

-- ciclo_encolar de B3, con una puerta más: un documento sin confirmar solo vuelve a la cola si, después de su
-- último intento, World Office respondió que no lo tiene. Nunca se reenvía a ciegas.
create or replace function ciclo_encolar(p_items jsonb) returns jsonb
  language plpgsql
  set search_path = ''
  as $$
declare
  v_item jsonb;
  v_id uuid;
  v_doc public.documentos;
  v_intento integer;
  v_ultimo timestamptz;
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
      if v_doc.estado = 'incierto' then
        select max(coalesce(c.respondido_en, c.enviado_en, c.creado_en)) into v_ultimo
          from public.cola_salida c where c.documento_id = v_id and c.version = v_doc.version;
        if not exists (
          select 1 from public.verificaciones_wo v
          where v.documento_id = v_id and v.version = v_doc.version and v.resultado = 'no_existe'
            and (v_ultimo is null or v.creado_en > v_ultimo)
        ) then
          raise exception 'Antes de reintentar hay que consultar a World Office si ya tiene este documento: no se reenvía a ciegas.' using errcode = 'CC010';
        end if;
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

-- ---------------------------------------------------------------------------------------------
-- 3. Reverso
-- ---------------------------------------------------------------------------------------------

-- Un documento que ya está en World Office no se edita: se corrige con un documento de reverso, con las mismas
-- líneas y el débito y el crédito cambiados, que recorre el mismo ciclo (por revisar, aprobado, cola, World Office).
-- Se fecha el mismo día del original si su mes está abierto (porque nunca se cerró o porque el contador lo reabrió);
-- si está cerrado, el primer día del siguiente mes abierto de esa sede y ese módulo. El original queda «reversado».
-- El tipo del reverso es un comprobante contable (CC): SUPUESTO, no se sabe cómo lo pide World Office.
create function ciclo_reversar(p_documento uuid, p_motivo text) returns uuid
  language plpgsql
  set search_path = ''
  as $$
declare
  v_doc public.documentos;
  v_fecha date;
  v_mes text;
  v_cerrado boolean;
  v_id uuid;
  v_numero text;
  v_proveedor jsonb;
begin
  if length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Reversar pide un motivo.' using errcode = 'CC007';
  end if;
  select d.* into v_doc from public.documentos d where d.id = p_documento for update;
  if not found or not public.tiene_permiso(v_doc.modulo, v_doc.sede_id, 'aprobar') then
    raise exception 'No tienes permiso de reversar este documento.' using errcode = '42501';
  end if;
  if v_doc.estado <> 'confirmado' then
    raise exception 'Solo se reversa un documento que ya está en World Office.' using errcode = 'CC005';
  end if;
  if v_doc.clase <> 'contable' then
    raise exception 'Solo se reversa un documento contable.' using errcode = 'CC005';
  end if;

  v_cerrado := exists (select 1 from public.periodos p where p.sede_id = v_doc.sede_id and p.modulo = v_doc.modulo and p.mes = v_doc.periodo and p.estado = 'cerrado');
  if not v_cerrado then
    v_fecha := v_doc.fecha;
  else
    select min(p.mes) into v_mes from public.periodos p
      where p.sede_id = v_doc.sede_id and p.modulo = v_doc.modulo and p.mes > v_doc.periodo and p.estado = 'abierto';
    if v_mes is null then
      raise exception 'El mes del documento está cerrado y no hay un mes abierto después. Reabre el mes del documento, con su motivo, o abre el siguiente.' using errcode = 'CC006';
    end if;
    v_fecha := (v_mes || '-01')::date;
  end if;

  v_numero := v_doc.tipo_documento || ' ' || coalesce(v_doc.prefijo || '-' || v_doc.numero::text, 'sin número');
  select c into v_proveedor from jsonb_array_elements(case when jsonb_typeof(v_doc.explicacion -> 'campos') = 'array' then v_doc.explicacion -> 'campos' else '[]'::jsonb end) c
    where c ->> 'campo' = 'Proveedor' limit 1;

  insert into public.documentos (empresa_id, sede_id, modulo, periodo, fecha, clase, tipo_documento, tercero, estado, llave_origen, explicacion, total_centavos, reversa_a, creado_por)
  values (
    v_doc.empresa_id, v_doc.sede_id, v_doc.modulo, to_char(v_fecha, 'YYYY-MM'), v_fecha, 'contable', 'CC', v_doc.tercero, 'en_revision',
    'reverso:' || v_doc.llave_origen,
    jsonb_build_object(
      'campos', jsonb_build_array(
        jsonb_build_object('campo', 'Reversa', 'valor', v_numero, 'origen', 'correccion', 'detalle', 'Las mismas líneas del original, con el débito y el crédito cambiados'),
        jsonb_build_object('campo', 'Motivo del reverso', 'valor', trim(p_motivo), 'origen', 'correccion', 'detalle', 'Lo escribió quien pidió el reverso')
      ) || case when v_proveedor is null then '[]'::jsonb else jsonb_build_array(v_proveedor) end || jsonb_build_array(
        jsonb_build_object('campo', 'Fecha', 'valor', v_fecha::text, 'origen', 'calculo',
          'detalle', case when v_cerrado then format('El mes del original (%s) está cerrado: el reverso va el primer día del siguiente mes abierto', v_doc.periodo)
                          else 'El mes del original está abierto: el reverso va el mismo día' end)
      ),
      'alertas', jsonb_build_array(format('Es un reverso de %s: anula en World Office lo que ese documento registró.', v_numero)),
      'datos', jsonb_build_object('reversa', v_doc.id::text, 'motivo', trim(p_motivo))
    ),
    v_doc.total_centavos, v_doc.id, (select auth.uid())
  )
  returning id into v_id;

  insert into public.lineas (empresa_id, documento_id, orden, cuenta, tercero, centro_costo, descripcion, debito_centavos, credito_centavos, explicacion)
  select l.empresa_id, v_id, l.orden, l.cuenta, l.tercero, l.centro_costo, 'Reverso: ' || coalesce(l.descripcion, ''), l.credito_centavos, l.debito_centavos,
         jsonb_build_object('origen', 'calculo', 'detalle', format('Línea %s de %s con el débito y el crédito cambiados', l.orden, v_numero))
  from public.lineas l where l.documento_id = v_doc.id order by l.orden;

  update public.documentos set estado = 'reversado' where id = v_doc.id returning * into v_doc;
  perform public.ciclo_anotar('documento.reversar', v_doc, jsonb_build_object('motivo', trim(p_motivo), 'reverso', v_id::text, 'fecha_del_reverso', v_fecha::text));
  return v_id;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 4. Reabrir un periodo y avisar a la dueña
-- ---------------------------------------------------------------------------------------------

-- Avisos para un rol: hoy, a la dueña cuando alguien reabre un mes. Se leen en el panel. Nadie los escribe por la
-- API: los deja la función que hace la acción.
create table avisos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  para_rol text not null check (para_rol in ('dueno', 'contador')),
  texto text not null,
  entidad text not null,
  entidad_id text,
  creado_en timestamptz not null default now()
);
create index avisos_por_fecha on avisos (empresa_id, para_rol, creado_en desc);
alter table avisos enable row level security;
revoke all on table avisos from anon;
grant all on table avisos to service_role;
grant select on table avisos to authenticated;
create policy avisos_leer on avisos for select to authenticated
  using (empresa_id = (select mi_empresa()) and para_rol = (select mi_rol()));

-- «security definer» para poder dejar el aviso, que nadie escribe por la API. Por eso comprueba todo adentro:
-- sesión, que no sea la vista como otra persona, el permiso de cerrar sobre esa sede y ese módulo, y el motivo.
create function ciclo_reabrir_periodo(p_sede uuid, p_modulo text, p_mes text, p_motivo text) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_periodo public.periodos;
  v_quien text;
  v_sede text;
  v_meses text[] := array['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  v_mes_en_palabras text;
begin
  if v_empresa is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Reabrir un mes pide un motivo.' using errcode = 'CC007';
  end if;
  if not public.tiene_permiso(p_modulo, p_sede, 'cerrar') or not exists (select 1 from public.sedes s where s.id = p_sede and s.empresa_id = v_empresa) then
    raise exception 'No tienes permiso de reabrir el mes de esta sede.' using errcode = '42501';
  end if;

  update public.periodos p
    set estado = 'abierto', reabierto_por = (select auth.uid()), reabierto_en = now(), motivo_reapertura = trim(p_motivo)
    where p.empresa_id = v_empresa and p.sede_id = p_sede and p.modulo = p_modulo and p.mes = p_mes and p.estado = 'cerrado'
    returning * into v_periodo;
  if not found then
    raise exception 'Ese mes no está cerrado.' using errcode = 'CC006';
  end if;

  select pf.nombre into v_quien from public.perfiles pf where pf.id = (select auth.uid());
  select s.nombre into v_sede from public.sedes s where s.id = p_sede;
  v_mes_en_palabras := v_meses[split_part(p_mes, '-', 2)::integer] || ' de ' || split_part(p_mes, '-', 1);

  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_empresa, (select auth.uid()), 'periodo.reabrir', 'periodos', v_periodo.id::text,
          jsonb_build_object('sede', v_sede, 'modulo', p_modulo, 'mes', p_mes, 'motivo', trim(p_motivo)));
  insert into public.avisos (empresa_id, para_rol, texto, entidad, entidad_id)
  values (v_empresa, 'dueno',
          format('%s reabrió %s de %s en la sede %s. Motivo: %s', coalesce(v_quien, 'Alguien'), v_mes_en_palabras, p_modulo, v_sede, trim(p_motivo)),
          'periodos', v_periodo.id::text);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Permisos y vista como otra persona
-- ---------------------------------------------------------------------------------------------

revoke all on function ciclo_verificar(uuid, text, text, jsonb), ciclo_reversar(uuid, text), ciclo_reabrir_periodo(uuid, text, text, text) from public, anon;
grant execute on function ciclo_verificar(uuid, text, text, jsonb), ciclo_reversar(uuid, text), ciclo_reabrir_periodo(uuid, text, text, text) to authenticated, service_role;

-- B8: toda tabla nueva lleva sus tres políticas restrictivas para la vista como otra persona.
create policy sin_insertar_en_vista on verificaciones_wo as restrictive for insert to authenticated with check (not (select en_vista()));
create policy sin_cambiar_en_vista on verificaciones_wo as restrictive for update to authenticated using (not (select en_vista()));
create policy sin_borrar_en_vista on verificaciones_wo as restrictive for delete to authenticated using (not (select en_vista()));
create policy sin_insertar_en_vista on avisos as restrictive for insert to authenticated with check (not (select en_vista()));
create policy sin_cambiar_en_vista on avisos as restrictive for update to authenticated using (not (select en_vista()));
create policy sin_borrar_en_vista on avisos as restrictive for delete to authenticated using (not (select en_vista()));
