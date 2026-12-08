-- R32 · Encontrado por el recorrido del demo: un reporte reemplazaba a cualquier otro del mismo módulo, sede y mes.
-- Conciliación tiene ahora dos de toda la empresa (sede nula) en el mismo mes: «Tarjeta de crédito» (R31) y «Créditos»
-- (R32). En la misma corrida, el segundo borraba al primero. Desde aquí cada reporte reemplaza solo al de su mismo
-- título. Supuesto: un motor no cambia el título de un reporte dentro del mismo mes y sede (inventarios elige uno de dos
-- títulos por sede según su punto de venta, que no cambia a mitad de mes).

create or replace function ciclo_guardar_reportes(p_modulo text, p_reportes jsonb) returns integer
  language plpgsql
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_item jsonb;
  v_sede uuid;
  v_guardados integer := 0;
begin
  if v_empresa is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_reportes, '[]'::jsonb)) loop
    v_sede := nullif(v_item ->> 'sede_id', '')::uuid;
    delete from public.reportes r
      where r.empresa_id = v_empresa and r.modulo = p_modulo and r.sede_id is not distinct from v_sede and r.periodo = v_item ->> 'periodo'
        and r.titulo = v_item ->> 'titulo';
    insert into public.reportes (empresa_id, sede_id, modulo, periodo, titulo, nota, filas, generado_por)
    values (v_empresa, v_sede, p_modulo, v_item ->> 'periodo', v_item ->> 'titulo', coalesce(v_item ->> 'nota', ''),
            coalesce(v_item -> 'filas', '[]'::jsonb), (select auth.uid()));
    v_guardados := v_guardados + 1;
  end loop;

  return v_guardados;
end $$;

