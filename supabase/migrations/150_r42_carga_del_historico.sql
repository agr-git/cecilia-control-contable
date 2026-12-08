-- R42 · La carga del histórico de la migración (módulo 8; tasks/r42-migracion-carga-e-historico.md; D124 [S]).
-- La plataforma lee la exportación del escritorio con el contrato de R23 (nucleo/historico.ts) y la guarda por lotes en
-- las tablas de R25. Es de solo lectura después de guardada: nadie la edita ni la borra desde la aplicación, y no se
-- sube a World Office Cloud (no gasta el tope).
--   1. La carga queda como fuente del módulo migración, de toda la empresa (sin sede). La carga la dueña o el contador
--      con «cargar» o «aprobar» en Migración de toda la empresa: el contador no tiene «cargar» (su plantilla es ver,
--      aprobar y cerrar), como la PILA (144) y el auxiliar (147). La auxiliar y la sede, nunca.
--   2. historico_guardar_lote: un lote de documentos enteros (encabezado y renglones) en una transacción, para que el
--      disparador del cuadre (CC023) vea cada documento completo. Lo que ya estaba (la misma llave) no se repite ni se
--      reemplaza: se cuenta como «ya estaba».
--   3. historico_terceros: un renglón por tercero, para buscar por nombre sin recorrer el histórico; con el NIT, la
--      búsqueda va por el índice de documentos.
--   4. Índices de la consulta: por tercero y fecha, y por número de documento.
--   5. historico_por_cuenta: la suma del movimiento por cuenta (sin anulados), para el control de saldos.

-- 1. Quién carga las exportaciones del escritorio.
drop policy fuentes_cargar on fuentes;
create policy fuentes_cargar on fuentes for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and cargada_por = (select auth.uid())
              and (
                (tipo not in ('planilla_pila', 'auxiliar_cuenta', 'historico_movimiento', 'historico_saldos', 'historico_partidas_abiertas')
                 and tiene_permiso(modulo, sede_id, 'cargar'))
                or (tipo = 'planilla_pila' and modulo = 'nomina' and sede_id is not null
                    and (select mi_rol()) in ('dueno', 'contador')
                    and (tiene_permiso('nomina', sede_id, 'cargar') or tiene_permiso('nomina', sede_id, 'aprobar')))
                or (tipo = 'auxiliar_cuenta' and modulo = 'impuestos' and sede_id is null
                    and (select mi_rol()) <> 'colaborador'
                    and (tiene_permiso('impuestos', null, 'cargar') or tiene_permiso('impuestos', null, 'aprobar')))
                or (tipo in ('historico_movimiento', 'historico_saldos', 'historico_partidas_abiertas') and modulo = 'migracion' and sede_id is null
                    and (select mi_rol()) in ('dueno', 'contador') and ve_toda_la_empresa('migracion')
                    and (tiene_permiso('migracion', null, 'cargar') or tiene_permiso('migracion', null, 'aprobar')))
              ));

-- 3. Los terceros del histórico.
create table historico_terceros (
  empresa_id uuid not null references empresas (id) on delete cascade,
  tercero_nit text not null,
  tercero_nombre text not null default '',
  primary key (empresa_id, tercero_nit)
);
alter table historico_terceros enable row level security;
revoke all on table historico_terceros from anon, authenticated;
grant select on table historico_terceros to authenticated;
grant all on table historico_terceros to service_role;
create policy historico_terceros_leer on historico_terceros for select to authenticated
  using (empresa_id = (select mi_empresa()) and ve_toda_la_empresa('migracion'));

-- 4. Índices de la consulta.
drop index historico_documentos_por_tercero;
create index historico_documentos_por_tercero on historico_documentos (empresa_id, tercero_nit, fecha) where tercero_nit is not null;
create index historico_documentos_por_numero on historico_documentos (empresa_id, numero);

-- 2. Guardar un lote. p_documentos es la salida de documentosParaGuardar (nucleo/historico.ts): dinero en centavos como
-- texto. La sede de cada documento y renglón se acepta solo si es de la empresa de la carga.
create function historico_guardar_lote(p_carga uuid, p_documentos jsonb) returns jsonb
  language plpgsql
  security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid;
  v_doc jsonb;
  v_ren jsonb;
  v_id uuid;
  v_nuevos integer := 0;
  v_ya integer := 0;
begin
  select f.empresa_id into v_empresa from public.fuentes f
    where f.id = p_carga and f.modulo = 'migracion' and f.tipo = 'historico_movimiento';
  if v_empresa is null then
    raise exception 'La carga no es una exportación de movimiento del histórico.' using errcode = 'CC024';
  end if;
  -- Quien llama con sesión: la dueña o el contador de esa empresa, con permiso de cargar o aprobar en Migración de
  -- toda la empresa. Sin sesión solo llega el servidor (service_role o el dueño de la base): anon no la ejecuta.
  if (select auth.uid()) is not null and not (
       v_empresa = (select public.mi_empresa()) and (select public.mi_rol()) in ('dueno', 'contador')
       and public.ve_toda_la_empresa('migracion')
       and (public.tiene_permiso('migracion', null, 'cargar') or public.tiene_permiso('migracion', null, 'aprobar'))) then
    raise exception 'Solo la dueña o el contador cargan el histórico.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_documentos) <> 'array' or jsonb_array_length(p_documentos) > 1000 then
    raise exception 'Un lote es una lista de hasta 1000 documentos.' using errcode = '22023';
  end if;

  for v_doc in select * from jsonb_array_elements(p_documentos) loop
    insert into public.historico_documentos
      (empresa_id, carga_id, tipo_documento, prefijo, numero, fecha, tercero_nit, tercero_nombre, centro_costo, sede_id, documento_externo, anulado)
    values (
      v_empresa, p_carga, v_doc->>'tipo_documento', coalesce(v_doc->>'prefijo', ''), v_doc->>'numero', (v_doc->>'fecha')::date,
      v_doc->>'tercero_nit', v_doc->>'tercero_nombre', v_doc->>'centro_costo',
      (select s.id from public.sedes s where s.id = (v_doc->>'sede_id')::uuid and s.empresa_id = v_empresa),
      v_doc->>'documento_externo', coalesce((v_doc->>'anulado')::boolean, false))
    on conflict (empresa_id, tipo_documento, prefijo, numero) do nothing
    returning id into v_id;
    if v_id is null then
      v_ya := v_ya + 1;
      continue;
    end if;
    v_nuevos := v_nuevos + 1;
    for v_ren in select * from jsonb_array_elements(v_doc->'renglones') loop
      insert into public.historico_renglones
        (empresa_id, documento_id, orden, fecha, cuenta, tercero_nit, tercero_nombre, centro_costo, sede_id, detalle,
         debito_centavos, credito_centavos, documento_cruce, vencimiento)
      values (
        v_empresa, v_id, (v_ren->>'orden')::integer, (v_ren->>'fecha')::date, v_ren->>'cuenta', v_ren->>'tercero_nit', v_ren->>'tercero_nombre',
        v_ren->>'centro_costo', (select s.id from public.sedes s where s.id = (v_ren->>'sede_id')::uuid and s.empresa_id = v_empresa),
        coalesce(v_ren->>'detalle', ''), (v_ren->>'debito_centavos')::bigint, (v_ren->>'credito_centavos')::bigint,
        v_ren->>'documento_cruce', (v_ren->>'vencimiento')::date);
      if v_ren->>'tercero_nit' is not null then
        insert into public.historico_terceros (empresa_id, tercero_nit, tercero_nombre)
          values (v_empresa, v_ren->>'tercero_nit', coalesce(v_ren->>'tercero_nombre', ''))
          on conflict (empresa_id, tercero_nit) do nothing;
      end if;
    end loop;
  end loop;
  return jsonb_build_object('nuevos', v_nuevos, 'ya_estaban', v_ya);
end $$;
revoke all on function historico_guardar_lote(uuid, jsonb) from public, anon;
grant execute on function historico_guardar_lote(uuid, jsonb) to authenticated, service_role;

-- 5. La suma del movimiento por cuenta, sin anulados. Con la sesión de quien consulta: la seguridad por fila decide.
create function historico_por_cuenta() returns table (cuenta text, saldo_centavos bigint, renglones bigint)
  language sql
  stable
  security invoker
  set search_path = ''
  as $$
  select r.cuenta, sum(r.debito_centavos - r.credito_centavos)::bigint, count(*)
    from public.historico_renglones r join public.historico_documentos d on d.id = r.documento_id
    where not d.anulado
    group by r.cuenta
    order by r.cuenta
$$;
revoke all on function historico_por_cuenta() from public, anon;
grant execute on function historico_por_cuenta() to authenticated, service_role;
