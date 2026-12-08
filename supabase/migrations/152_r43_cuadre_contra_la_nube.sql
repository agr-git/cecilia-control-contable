-- R43 · El cuadre del histórico contra los saldos iniciales de World Office Cloud (módulo 8;
-- tasks/r43-migracion-cuadre-y-prueba-con-datos-ficticios.md; D124 [S]).
--   1. La dueña o el contador cargan el archivo de saldos iniciales de la nube (tipo «saldos_iniciales_nube», con las
--      columnas del archivo de saldos de R23) como fuente del módulo migración, de toda la empresa, como las otras
--      exportaciones del escritorio (150).
--   2. saldos_nube_guardar: guarda esos saldos en la tabla de R25 (saldos_iniciales_nube, migración 125). Un archivo
--      nuevo con el mismo corte reemplaza los saldos de ese corte [S]: la nube tiene un solo documento SI por corte, y
--      si se corrige, se corrige entero. Nadie más escribe en la tabla.
--   3. historico_por_cuenta_y_tercero(p_corte): el saldo del histórico por cuenta y tercero hasta el corte, sin anulados.
--   4. historico_numeracion(): los números de cada tipo y prefijo por mes, para contar por tipo y mes y ver los huecos.
--   Las dos lecturas van con la sesión de quien consulta: la seguridad por fila decide (ve_toda_la_empresa, 128).

-- 1. Quién carga: el mismo permiso de las exportaciones del escritorio (150), con el tipo nuevo.
drop policy fuentes_cargar on fuentes;
create policy fuentes_cargar on fuentes for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and cargada_por = (select auth.uid())
              and (
                (tipo not in ('planilla_pila', 'auxiliar_cuenta', 'historico_movimiento', 'historico_saldos', 'historico_partidas_abiertas', 'saldos_iniciales_nube')
                 and tiene_permiso(modulo, sede_id, 'cargar'))
                or (tipo = 'planilla_pila' and modulo = 'nomina' and sede_id is not null
                    and (select mi_rol()) in ('dueno', 'contador')
                    and (tiene_permiso('nomina', sede_id, 'cargar') or tiene_permiso('nomina', sede_id, 'aprobar')))
                or (tipo = 'auxiliar_cuenta' and modulo = 'impuestos' and sede_id is null
                    and (select mi_rol()) <> 'colaborador'
                    and (tiene_permiso('impuestos', null, 'cargar') or tiene_permiso('impuestos', null, 'aprobar')))
                or (tipo in ('historico_movimiento', 'historico_saldos', 'historico_partidas_abiertas', 'saldos_iniciales_nube') and modulo = 'migracion' and sede_id is null
                    and (select mi_rol()) in ('dueno', 'contador') and ve_toda_la_empresa('migracion')
                    and (tiene_permiso('migracion', null, 'cargar') or tiene_permiso('migracion', null, 'aprobar')))
              ));

-- 2. Guardar los saldos de la nube. p_saldos: [{fecha_corte, cuenta, tercero_nit, centro_costo, saldo_debito_centavos,
-- saldo_credito_centavos}], el dinero en centavos como texto; el mismo par (cuenta, tercero, centro) una sola vez.
create function saldos_nube_guardar(p_carga uuid, p_saldos jsonb) returns jsonb
  language plpgsql
  security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid;
  v_s jsonb;
  v_reemplazados integer := 0;
  v_guardados integer := 0;
begin
  select f.empresa_id into v_empresa from public.fuentes f
    where f.id = p_carga and f.modulo = 'migracion' and f.tipo = 'saldos_iniciales_nube';
  if v_empresa is null then
    raise exception 'La carga no es un archivo de saldos iniciales de la nube.' using errcode = 'CC028';
  end if;
  if (select auth.uid()) is not null and not (
       v_empresa = (select public.mi_empresa()) and (select public.mi_rol()) in ('dueno', 'contador')
       and public.ve_toda_la_empresa('migracion')
       and (public.tiene_permiso('migracion', null, 'cargar') or public.tiene_permiso('migracion', null, 'aprobar'))) then
    raise exception 'Solo la dueña o el contador cargan los saldos iniciales de la nube.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_saldos) <> 'array' or jsonb_array_length(p_saldos) > 20000 then
    raise exception 'Los saldos son una lista de hasta 20000 filas.' using errcode = '22023';
  end if;

  delete from public.saldos_iniciales_nube s
    where s.empresa_id = v_empresa
      and s.fecha_corte in (select distinct (x->>'fecha_corte')::date from jsonb_array_elements(p_saldos) x);
  get diagnostics v_reemplazados = row_count;
  for v_s in select * from jsonb_array_elements(p_saldos) loop
    insert into public.saldos_iniciales_nube
      (empresa_id, carga_id, fecha_corte, cuenta, tercero_nit, centro_costo, saldo_debito_centavos, saldo_credito_centavos)
    values (
      v_empresa, p_carga, (v_s->>'fecha_corte')::date, v_s->>'cuenta', coalesce(v_s->>'tercero_nit', ''), coalesce(v_s->>'centro_costo', ''),
      (v_s->>'saldo_debito_centavos')::bigint, (v_s->>'saldo_credito_centavos')::bigint);
    v_guardados := v_guardados + 1;
  end loop;
  return jsonb_build_object('guardados', v_guardados, 'reemplazados', v_reemplazados);
end $$;
revoke all on function saldos_nube_guardar(uuid, jsonb) from public, anon;
grant execute on function saldos_nube_guardar(uuid, jsonb) to authenticated, service_role;

-- 3. El saldo del histórico por cuenta y tercero hasta el corte, sin anulados.
create function historico_por_cuenta_y_tercero(p_corte date) returns table (cuenta text, tercero_nit text, saldo_centavos bigint)
  language sql
  stable
  security invoker
  set search_path = ''
  as $$
  select r.cuenta, coalesce(r.tercero_nit, ''), sum(r.debito_centavos - r.credito_centavos)::bigint
    from public.historico_renglones r join public.historico_documentos d on d.id = r.documento_id
    where not d.anulado and d.fecha <= p_corte
    group by r.cuenta, coalesce(r.tercero_nit, '')
    order by 1, 2
$$;
revoke all on function historico_por_cuenta_y_tercero(date) from public, anon;
grant execute on function historico_por_cuenta_y_tercero(date) to authenticated, service_role;

-- 4. Los números de cada tipo y prefijo, por mes (los anulados también son documentos y cuentan).
create function historico_numeracion() returns table (tipo_documento text, prefijo text, mes text, numeros text[])
  language sql
  stable
  security invoker
  set search_path = ''
  as $$
  select d.tipo_documento, d.prefijo, to_char(d.fecha, 'YYYY-MM'), array_agg(d.numero order by d.numero)
    from public.historico_documentos d
    group by d.tipo_documento, d.prefijo, to_char(d.fecha, 'YYYY-MM')
    order by 1, 2, 3
$$;
revoke all on function historico_numeracion() from public, anon;
grant execute on function historico_numeracion() to authenticated, service_role;
