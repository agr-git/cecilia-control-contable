-- Encargo del 24/11/2026 (D93): guardar la lectura de ventas en lote. La versión de la migración 100 recorría las
-- ventas una por una (un permiso y un insert por venta, unas 200 por mes y sede); con la instancia de pruebas lenta se
-- pasaba del tope de tiempo del rol de la aplicación (57014) y detenía `pnpm demo`. La regla es la misma:
--   · sin sesión o en la vista como otra persona, nada;
--   · el permiso se mira una vez por sede de las ventas (procesar conciliación o inventarios), antes de escribir;
--   · lo ya guardado (la misma llave) no se guarda ni se cuenta otra vez; una llave repetida cuenta una vez;
--   · una fuente de inventarios solo nace con llaves que esta misma lectura guardó (CC015 si no).
-- Prueba: tests/ventas-en-lote.test.ts.

create or replace function ventas_guardar_lectura(p_ventas jsonb, p_fuentes jsonb) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_item jsonb;
  v_fuente uuid;
  v_nuevas text[] := '{}';
  v_llaves text[];
  v_fuentes integer := 0;
begin
  if v_empresa is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;

  -- Un permiso por sede, no por venta.
  if exists (
    select 1
    from (select distinct nullif(x ->> 'sede_id', '')::uuid as sede from jsonb_array_elements(coalesce(p_ventas, '[]'::jsonb)) as x) s
    where not (public.tiene_permiso('conciliacion', s.sede, 'aprobar') or public.tiene_permiso('inventarios', s.sede, 'aprobar'))
  ) then
    raise exception 'Leer las ventas lo hace quien procesa conciliación o inventarios de esa sede.' using errcode = '42501';
  end if;

  -- Una sola inserción, en el orden en que llegaron (con una llave repetida, gana la primera, como antes).
  with nuevas as (
    insert into public.ventas_pos (empresa_id, llave, origen, id_wo, sede_id, periodo, fecha, numero, terminal, forma_pago,
                                   base_centavos, impoconsumo_centavos, propina_centavos, total_centavos, renglones, fuente_id)
    select v_empresa, x ->> 'llave', x ->> 'origen', nullif(x ->> 'id_wo', '')::bigint, nullif(x ->> 'sede_id', '')::uuid, left(x ->> 'fecha', 7), (x ->> 'fecha')::date,
           coalesce(x ->> 'numero', ''), coalesce(x ->> 'terminal', ''), coalesce(x ->> 'forma_pago', ''),
           (x ->> 'base')::bigint, (x ->> 'impoconsumo')::bigint, (x ->> 'propina')::bigint, (x ->> 'total')::bigint,
           coalesce(x -> 'renglones', '[]'::jsonb), nullif(x ->> 'fuente_id', '')::uuid
    from jsonb_array_elements(coalesce(p_ventas, '[]'::jsonb)) with ordinality as e (x, n)
    order by e.n
    on conflict (empresa_id, llave) do nothing
    returning llave
  )
  select coalesce(array_agg(llave), '{}') into v_nuevas from nuevas;

  -- Las fuentes son pocas (una por sede de World Office POS): siguen una por una.
  for v_item in select * from jsonb_array_elements(coalesce(p_fuentes, '[]'::jsonb)) loop
    select coalesce(array_agg(x), '{}') into v_llaves from jsonb_array_elements_text(coalesce(v_item -> 'llaves', '[]'::jsonb)) as x;
    if cardinality(v_llaves) = 0 then continue; end if;
    if not (v_llaves <@ v_nuevas) then
      raise exception 'Otra lectura de ventas se adelantó: lea otra vez.' using errcode = 'CC015';
    end if;
    insert into public.fuentes (empresa_id, sede_id, modulo, periodo, tipo, nombre, formato, contenido, huella, ocurrencia, estado, cargada_por)
    values (v_empresa, (v_item ->> 'sede_id')::uuid, 'inventarios', v_item ->> 'periodo', 'ventas', v_item ->> 'nombre', 'csv', v_item ->> 'contenido',
            encode(sha256(convert_to(v_item ->> 'contenido', 'UTF8')), 'hex'), 1, 'pendiente', (select auth.uid()))
    returning id into v_fuente;
    update public.ventas_pos set fuente_id = v_fuente where empresa_id = v_empresa and llave = any (v_llaves);
    v_fuentes := v_fuentes + 1;
  end loop;

  if cardinality(v_nuevas) > 0 then
    insert into public.bitacora (empresa_id, quien, accion, entidad, detalle)
    values (v_empresa, (select auth.uid()), 'ventas.leer', 'ventas_pos', jsonb_build_object('nuevas', cardinality(v_nuevas), 'fuentes_de_inventarios', v_fuentes));
  end if;
  return jsonb_build_object('nuevas', cardinality(v_nuevas), 'fuentes', v_fuentes);
end $$;

revoke all on function ventas_guardar_lectura(jsonb, jsonb) from public, anon;
grant execute on function ventas_guardar_lectura(jsonb, jsonb) to authenticated, service_role;
